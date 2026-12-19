/* =========================================================
   Link preview image (1200 × 630), drawn in the browser.
   This is the picture WhatsApp, Facebook, Instagram and X show when someone shares the website.
   Two styles:
   - "card": the pink card with the business name, her words and two polaroid photos (matches the website);
   - "photo": one photo filling the picture, with the business name along the bottom if wanted.
   ========================================================= */

export const W = 1200;
export const H = 630;

const C = { blush: "#fdeef3", pink: "#f7c9d6", rose: "#e07fa0", roseDeep: "#b0476c", wine: "#7b2f3b", muted: "#6f5a5e" };
const FEATHER = "M20 2 C33 18 39 46 35 76 C32 96 26 110 20 118 C14 110 8 96 5 76 C1 46 7 18 20 2 Z";
const VEINS = "M20 22 L31 14 M20 32 L34 24 M20 42 L36 35 M20 52 L36 46 M20 62 L35 57 M20 72 L34 68 M20 82 L32 79 M20 92 L29 90 M20 22 L9 14 M20 32 L6 24 M20 42 L4 35 M20 52 L4 46 M20 62 L5 57 M20 72 L6 68 M20 82 L8 79 M20 92 L11 90";
const GRADS = {
  pink: [[0, "#fbd3df"], [0.55, "#f29ab6"], [1, "#e07fa0"]],
  pinkTeal: [[0, "#f6a9c1"], [0.5, "#f7c9d6"], [1, "#6cc3c8"]],
  teal: [[0, "#bfe6e8"], [1, "#4aa8b0"]],
  peach: [[0, "#fde1cc"], [1, "#f3a77a"]],
};

/** Waits for the website fonts, so the picture uses them and not a plain system font. */
export async function loadFonts() {
  if (!document.fonts) return;
  await Promise.all(["500 76px Jost", "400 24px Jost", "54px Allura", "500 30px Caveat"].map((f) => document.fonts.load(f).catch(() => {})));
}

/* ---------- drawing helpers ---------- */
const size = (img) => [img.naturalWidth || img.width, img.naturalHeight || img.height];

/** Draws `img` to fill the box, cutting what does not fit. fx/fy (0..1) choose which part stays; zoom > 1 goes closer. */
export function drawCover(ctx, img, x, y, w, h, fx = 0.5, fy = 0.5, zoom = 1) {
  const [iw, ih] = size(img);
  const scale = Math.max(w / iw, h / ih) * zoom;
  const sw = w / scale, sh = h / scale;
  const sx = (iw - sw) * fx, sy = (ih - sh) * fy;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function spaced(ctx, text, cx, y, spacing) {
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let x = cx - total / 2;
  ctx.textAlign = "left";
  chars.forEach((ch, i) => { ctx.fillText(ch, x, y); x += widths[i] + spacing; });
  return total;
}
const spacedWidth = (ctx, text, spacing) => [...text].reduce((a, ch) => a + ctx.measureText(ch).width, 0) + spacing * ([...text].length - 1);

/** Font size that makes the text fit `maxW` (never bigger than `px`). */
function fitFont(ctx, text, font, px, maxW, spacing = 0) {
  let s = px;
  for (; s > 12; s -= 1) {
    ctx.font = font.replace("{px}", s);
    if (spacedWidth(ctx, text, spacing * (s / px)) <= maxW) break;
  }
  return s;
}

/** Splits a name into one or two lines of similar length. */
function splitName(name) {
  const words = name.split(/\s+/);
  if (words.length < 2 || name.length <= 12) return [name];
  let best = [name], bestScore = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
    const score = Math.max(a.length, b.length);
    if (score < bestScore) { bestScore = score; best = [a, b]; }
  }
  return best;
}

function feather(ctx, x, y, w, h, grad, angle = 0) {
  const s = Math.min(w / 40, h / 132);
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.scale(s, s);
  ctx.translate(-20, -66);
  const g = ctx.createLinearGradient(0, 2, 0, 118);
  GRADS[grad].forEach(([o, col]) => g.addColorStop(o, col));
  ctx.fillStyle = g;
  ctx.fill(new Path2D(FEATHER));
  ctx.strokeStyle = "rgba(255,255,255,.55)";
  ctx.lineWidth = 0.8;
  ctx.stroke(new Path2D(VEINS));
  ctx.strokeStyle = "#9c7b63";
  ctx.lineWidth = 1.4;
  ctx.lineCap = "round";
  ctx.stroke(new Path2D("M20 4 L20 130"));
  ctx.restore();
}

function circle(ctx, x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); }
function poly(ctx, pts) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) (i ? ctx.lineTo : ctx.moveTo).call(ctx, pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.stroke();
}

/** The dream catcher from the website artwork (240 × 470 units), at position x, y and the given scale. */
function dreamcatcher(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineCap = "butt";
  ctx.strokeStyle = "#b9a48f"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(120, 0); ctx.lineTo(120, 40); ctx.stroke();
  ctx.beginPath(); ctx.arc(120, 120, 78, 0, Math.PI * 2); ctx.strokeStyle = "#d9bfa3"; ctx.lineWidth = 9; ctx.stroke();
  ctx.save(); ctx.setLineDash([2, 6]); ctx.globalAlpha = 0.7; ctx.strokeStyle = "#b08d6e"; ctx.stroke(); ctx.restore();
  ctx.strokeStyle = "#c8a98c"; ctx.lineWidth = 1;
  poly(ctx, [120, 44, 174, 66, 196, 120, 174, 174, 120, 196, 66, 174, 44, 120, 66, 66]);
  poly(ctx, [147, 55, 185, 93, 185, 147, 147, 185, 93, 185, 55, 147, 55, 93, 93, 55]);
  poly(ctx, [120, 72, 154, 86, 168, 120, 154, 154, 120, 168, 86, 154, 72, 120, 86, 86]);
  poly(ctx, [138, 82, 158, 102, 158, 138, 138, 158, 102, 158, 82, 138, 82, 102, 102, 82]);
  circle(ctx, 120, 120, 9, "#e07fa0");
  [[120, 120, 4.5], [174, 66, 4], [66, 174, 4]].forEach(([a, b, r]) => circle(ctx, a, b, r, "#6cc3c8"));
  [[66, 66, 4], [174, 174, 4], [120, 72, 3.5], [120, 168, 3.5]].forEach(([a, b, r]) => circle(ctx, a, b, r, "#f29ab6"));
  [[196, 120], [44, 120]].forEach(([a, b]) => circle(ctx, a, b, 4, "#f6b98f"));
  ctx.strokeStyle = "#b9a48f"; ctx.lineWidth = 1.5;
  [[70, 178, 300], [120, 198, 360], [170, 178, 300]].forEach(([a, b, c]) => { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a, c); ctx.stroke(); });
  [[70, 215, 6, "#6cc3c8"], [120, 240, 6, "#6cc3c8"], [170, 215, 6, "#6cc3c8"], [70, 232, 5, "#f29ab6"], [120, 257, 5, "#f29ab6"], [170, 232, 5, "#f29ab6"],
    [70, 246, 4, "#f6b98f"], [120, 290, 7, "#f6b98f"], [170, 246, 4, "#f6b98f"]].forEach(([a, b, r, col]) => circle(ctx, a, b, r, col));
  feather(ctx, 52, 262, 36, 120, "pinkTeal");
  feather(ctx, 100, 320, 40, 140, "pink");
  feather(ctx, 152, 262, 36, 120, "teal");
  ctx.restore();
}

function polaroid(ctx, img, caption, cx, cy, pw, ph, angle) {
  const pad = Math.round(pw * 0.04), capH = caption ? Math.round(pw * 0.19) : pad;
  const w = pw + pad * 2, h = ph + pad + capH;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.shadowColor = "rgba(123,47,59,.3)";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = "#fff";
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#f3e6ea"; ctx.lineWidth = 1;
  ctx.strokeRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1);
  const x = -w / 2 + pad, y = -h / 2 + pad;
  if (img) drawCover(ctx, img, x, y, pw, ph);
  else { ctx.fillStyle = C.blush; ctx.fillRect(x, y, pw, ph); }
  if (caption) {
    ctx.fillStyle = C.wine;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    fitFont(ctx, caption, "500 {px}px Caveat, cursive", Math.round(pw * 0.09), pw - 10);
    ctx.fillText(caption, 0, y + ph + capH / 2 + 1);
    ctx.textBaseline = "alphabetic";
  }
  ctx.restore();
}

/* ---------- the two styles ---------- */
function background(ctx) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#fde9f0");
  g.addColorStop(0.5, "#fffafc");
  g.addColorStop(1, "#ffffff");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const r = ctx.createRadialGradient(450, 300, 40, 450, 300, 520);
  r.addColorStop(0, "rgba(253,238,243,.0)");
  r.addColorStop(1, "rgba(253,238,243,.35)");
  ctx.fillStyle = r;
  ctx.fillRect(0, 0, W, H);
}

function brushStroke(ctx, cx, cy, w, h) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, h / w);
  const g = ctx.createRadialGradient(0, 0, w * 0.1, 0, 0, w / 2);
  g.addColorStop(0, "rgba(247,201,214,.95)");
  g.addColorStop(0.72, "rgba(247,201,214,.85)");
  g.addColorStop(1, "rgba(247,201,214,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDesigned(ctx, d) {
  background(ctx);
  dreamcatcher(ctx, -33, -13, 0.9);
  feather(ctx, 735, -12, 46, 150, "peach", 32);

  const cx = 450, maxW = 540;
  ctx.textBaseline = "alphabetic";
  let y = 150;
  if (d.script) {
    ctx.fillStyle = C.roseDeep;
    ctx.textAlign = "center";
    fitFont(ctx, d.script, "{px}px Allura, cursive", 56, 500);
    ctx.fillText(d.script, cx, y);
  }
  const lines = splitName(d.name.toUpperCase());
  const namePx = Math.min(...lines.map((l) => fitFont(ctx, l, "500 {px}px Jost, sans-serif", 70, 480, 7)));
  ctx.font = `500 ${namePx}px Jost, sans-serif`;
  ctx.fillStyle = C.wine;
  y = lines.length > 1 ? 243 : 268;
  lines.forEach((l, i) => spaced(ctx, l, cx, y + i * namePx * 1.02, 7 * (namePx / 70)));
  y += (lines.length - 1) * namePx * 1.02 + 44;
  if (d.artist) {
    const by = `BY ${d.artist.toUpperCase()}`;
    fitFont(ctx, by, "400 {px}px Jost, sans-serif", 24, maxW, 7);
    ctx.fillStyle = C.muted;
    spaced(ctx, by, cx, y, 7);
  }
  y += 58;
  const words = (d.strip || []).filter(Boolean);
  if (words.length) {
    const sep = "  |  ";
    const joined = words.join(sep);
    const px = fitFont(ctx, joined, "500 {px}px Caveat, cursive", 32, 440);
    const tw = ctx.measureText(joined).width;
    brushStroke(ctx, cx, y - px * 0.3, tw + 90, px * 1.9);
    // words in wine, separators in rose
    let x = cx - tw / 2;
    ctx.textAlign = "left";
    words.forEach((w, i) => {
      ctx.fillStyle = C.wine; ctx.fillText(w, x, y); x += ctx.measureText(w).width;
      if (i < words.length - 1) { ctx.fillStyle = C.rose; ctx.fillText(sep, x, y); x += ctx.measureText(sep).width; }
    });
    y += 80;
  } else y += 30;
  if (d.tagline) {
    ctx.fillStyle = C.wine;
    ctx.textAlign = "center";
    fitFont(ctx, d.tagline, "400 {px}px Jost, sans-serif", 25, maxW);
    ctx.fillText(d.tagline, cx, Math.min(y, 560));
  }

  const photos = (d.photos || []).filter((p) => p && p.img);
  if (photos.length >= 2) {
    polaroid(ctx, photos[1].img, photos[1].caption, 1075, 250, 170, 215, 4);
    polaroid(ctx, photos[0].img, photos[0].caption, 895, 330, 300, 300, -3);
  } else if (photos.length === 1) {
    polaroid(ctx, photos[0].img, photos[0].caption, 945, 315, 320, 320, -3);
  } else {
    feather(ctx, 900, 120, 70, 240, "pink", -12);
    feather(ctx, 990, 160, 60, 210, "teal", 10);
  }
}

function drawPhoto(ctx, d) {
  const p = d.photo || {};
  ctx.fillStyle = C.blush;
  ctx.fillRect(0, 0, W, H);
  if (p.img) drawCover(ctx, p.img, 0, 0, W, H, (Number(p.x) + 1) / 2, (Number(p.y) + 1) / 2, Number(p.zoom) || 1);
  if (p.showName) {
    const g = ctx.createLinearGradient(0, 400, 0, H);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.55, "rgba(255,255,255,.86)");
    g.addColorStop(1, "rgba(255,255,255,.96)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 400, W, H - 400);
    ctx.fillStyle = C.wine;
    const name = d.name.toUpperCase();
    const px = fitFont(ctx, name, "500 {px}px Jost, sans-serif", 50, W - 120, 7);
    ctx.font = `500 ${px}px Jost, sans-serif`;
    spaced(ctx, name, W / 2, 568, 7 * (px / 50));
    if (d.artist) {
      const by = `BY ${d.artist.toUpperCase()}${d.city ? ` · ${d.city.toUpperCase()}` : ""}`;
      fitFont(ctx, by, "400 {px}px Jost, sans-serif", 22, W - 120, 6);
      ctx.fillStyle = C.muted;
      spaced(ctx, by, W / 2, 606, 6);
    }
  }
}

/** Draws the link preview into a 1200 × 630 canvas context.
    d = { style, name, artist, city, script, strip, tagline, photos: [{ img, caption }], photo: { img, x, y, zoom, showName } } */
export function drawCard(ctx, d) {
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (d.style === "photo") drawPhoto(ctx, d);
  else drawDesigned(ctx, d);
  ctx.restore();
}

/** The finished picture as a JPG small enough for WhatsApp (it skips previews over about 300 KB). */
export async function cardJpeg(canvas) {
  let q = 0.9, blob;
  do {
    blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", q));
    q -= 0.07;
  } while (blob && blob.size > 290_000 && q > 0.5);
  return blob;
}
