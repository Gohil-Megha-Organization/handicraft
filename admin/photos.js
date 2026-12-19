/* =========================================================
   Photos in the website editor: making them smaller before upload, and downloading them again.
   Everything happens in the browser; nothing is sent anywhere except the website's own server.
   ========================================================= */

export const slug = (s, max = 50) =>
  String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/, "") || "photo";

/* ---------- opening photos ---------- */
export async function loadFile(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      return await loadUrl(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export function loadUrl(url) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("This photo could not be opened."));
    img.src = url;
  });
}

/* ---------- making photos smaller ---------- */
function drawScaled(src, width, height) {
  // halve step by step for a sharper result on big phone photos
  let cur = src, cw = src.naturalWidth || src.width, ch = src.naturalHeight || src.height;
  while (cw / 2 >= width) {
    const c = document.createElement("canvas");
    c.width = Math.round(cw / 2); c.height = Math.round(ch / 2);
    const x = c.getContext("2d");
    x.imageSmoothingQuality = "high";
    x.drawImage(cur, 0, 0, c.width, c.height);
    cur = c; cw = c.width; ch = c.height;
  }
  const out = document.createElement("canvas");
  out.width = width; out.height = height;
  const ctx = out.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff"; // photos with transparency get a white background
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(cur, 0, 0, width, height);
  return out;
}

const toBlob = (canvas, type, q) => new Promise((res) => canvas.toBlob(res, type, q));
async function encode(canvas) {
  // a new file is made from the pixels only, so hidden details such as the phone's GPS location are not published
  const webp = await toBlob(canvas, "image/webp", 0.82);
  if (webp && webp.type === "image/webp") return webp;
  return toBlob(canvas, "image/jpeg", 0.85);
}

export const toBase64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1]);
  r.onerror = rej;
  r.readAsDataURL(blob);
});

/** A phone photo made ready for the website: 1200 px on the long side, plus a 480 px copy for phones. */
export async function prepareUpload(file) {
  let img;
  try { img = await loadFile(file); } catch {
    throw new Error("This photo could not be opened. Please try a JPG photo, or take a screenshot of it and upload that.");
  }
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  const scale = Math.min(1, 1200 / Math.max(w0, h0));
  const w = Math.round(w0 * scale), h = Math.round(h0 * scale);
  const large = await encode(drawScaled(img, w, h));
  const files = [{ variant: "large", type: large.type, data: await toBase64(large) }];
  let small = null;
  if (w > 560) {
    const sw = 480, sh = Math.round(h * (480 / w));
    const sb = await encode(drawScaled(img, sw, sh));
    files.push({ variant: "small", type: sb.type, data: await toBase64(sb) });
    small = { w: sw };
  }
  if (img.close) img.close();
  return { files, w, h, small };
}

/* ---------- downloading ---------- */
/** Any photo as a JPG, which opens everywhere (phone gallery, WhatsApp, Instagram, computers). */
async function asJpeg(url) {
  let img;
  if (url.startsWith("blob:")) {
    // a photo added in this visit and not published yet (the page may only fetch from the website itself, so draw it instead)
    img = await loadUrl(url);
  } else {
    const r = await fetch(url, { cache: "force-cache" });
    if (!r.ok) throw new Error("not found");
    const blob = await r.blob();
    if (blob.type === "image/jpeg") return blob;
    img = await loadFile(blob);
  }
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0);
  if (img.close) img.close();
  return toBlob(c, "image/jpeg", 0.92);
}

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Downloads one photo as a JPG. `url` is the photo on the website (or a preview of a photo not yet published). */
export async function downloadPhoto(url, name) {
  saveBlob(await asJpeg(url), `${slug(name)}.jpg`);
}

/** Downloads many photos in one ZIP file. `items` = [{ url, name }]. `progress(done, total)` is called after each one. */
export async function downloadZip(items, zipName, progress = () => {}) {
  const files = [];
  const failed = [];
  const used = new Set();
  for (const [i, it] of items.entries()) {
    try {
      let name = `${slug(it.name, 60)}.jpg`;
      for (let n = 2; used.has(name); n++) name = `${slug(it.name, 56)}-${n}.jpg`;
      used.add(name);
      // a photo that does not load within 30 seconds (very slow internet) is skipped and reported, so the rest still download
      const blob = await Promise.race([asJpeg(it.url), new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), 30_000))]);
      files.push({ name, blob });
    } catch {
      failed.push(it.name);
    }
    progress(i + 1, items.length);
  }
  if (files.length) saveBlob(await zip(files), zipName);
  return { saved: files.length, failed };
}

/* ---------- a small ZIP writer (photos are already compressed, so they are stored as they are) ---------- */
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export async function zip(files) {
  const enc = new TextEncoder();
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const data = new Uint8Array(await f.blob.arrayBuffer());
    const name = enc.encode(f.name);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint16(10, time, true); local.setUint16(12, date, true); local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, name.length, true);
    parts.push(local, name, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
    cen.setUint16(12, time, true); cen.setUint16(14, date, true); cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true); cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(cen, name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((a, p) => a + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: "application/zip" });
}
