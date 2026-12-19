import { randomBytes } from "node:crypto";
import { handle, send, readJson, sameSite } from "./_lib/http.js";
import { requireSignIn } from "./_lib/auth.js";
import { getStore } from "./_lib/storage.js";

/* POST { name, files: [{ variant: "large" | "small", type: "image/webp" | "image/jpeg", data: base64 }] }
   The browser has already resized the photo (and removed its hidden location data).
   Stores each file in the repository as a blob; it only becomes part of the website when the editor publishes. */
const MAX_BYTES = 2_500_000;

function kind(buf) {
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  return null;
}

export default handle(async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "Not allowed." });
  requireSignIn(req);
  if (!sameSite(req)) return send(res, 403, { error: "Please use the editor page." });

  const body = await readJson(req, 4_000_000);
  const files = Array.isArray(body.files) ? body.files.slice(0, 2) : [];
  if (!files.length) return send(res, 400, { error: "No photo was received." });

  const slug = String(body.name || "photo").toLowerCase().normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "photo";
  const id = randomBytes(3).toString("hex");
  const year = new Date().getFullYear();
  const store = getStore();

  const out = [];
  for (const f of files) {
    const variant = f.variant === "small" ? "small" : "large";
    const buf = Buffer.from(String(f.data || ""), "base64");
    if (!buf.length || buf.length > MAX_BYTES) return send(res, 413, { error: "That photo is too large. Please try a smaller one." });
    const ext = kind(buf);
    if (!ext) return send(res, 400, { error: "That file is not a photo the website can use. Please choose a JPG or WebP photo." });
    const path = `assets/uploads/${year}/${slug}-${id}-${variant === "small" ? "sm" : "lg"}.${ext}`;
    out.push({ variant, path, sha: await store.putBlob(buf) });
  }
  send(res, 200, { files: out });
});
