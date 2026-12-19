#!/usr/bin/env node
/* Local preview of the website and the editor:   npm run dev
   Opens http://localhost:3000 (site) and http://localhost:3000/admin (editor).
   Local settings such as ADMIN_PASSWORD can go in .env.local (never committed or deployed); the password is "dev" if none is set.
   Changes made in the editor are written straight to the files in this folder (nothing goes to GitHub). */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, extname, normalize, sep } from "node:path";
import { brotliCompressSync } from "node:zlib";

const project = join(dirname(fileURLToPath(import.meta.url)), "..");
// settings already set in the terminal win over .env.local
if (existsSync(join(project, ".env.local"))) process.loadEnvFile(join(project, ".env.local"));
process.env.CMS_STORAGE ||= "local";
process.env.CMS_ROOT ||= project; // set CMS_ROOT to preview and edit a copy of the site instead
const root = process.env.CMS_ROOT;
process.env.ADMIN_PASSWORD ||= "dev";
const port = Number(process.env.PORT || 3000);

const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml",
  ".webmanifest": "application/manifest+json", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon",
};
const HIDDEN = /^(\.|api\/|scripts\/|tests\/|content\/|node_modules\/)/; // same idea as .vercelignore

// apply the same headers as Vercel (vercel.json), so problems show up here first
const vercel = JSON.parse(await readFile(join(project, "vercel.json"), "utf8"));
const headerRules = (vercel.headers || []).map((r) => ({ re: new RegExp(`^${r.source}$`), headers: r.headers }));
function vercelHeaders(pathname) {
  const out = {};
  for (const r of headerRules) if (r.re.test(pathname)) for (const { key, value } of r.headers) out[key] = value;
  return out;
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    const api = url.pathname.match(/^\/api\/([a-z-]+)$/);
    if (api) {
      const mod = await import(pathToFileURL(join(project, "api", `${api[1]}.js`)).href);
      return await mod.default(req, res);
    }
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (rel === "" || rel.endsWith("/")) rel += "index.html";
    const file = normalize(join(root, rel));
    if (!file.startsWith(root + sep) || HIDDEN.test(rel)) throw Object.assign(new Error(), { code: "ENOENT" });
    let path = file;
    if ((await stat(path).catch(() => null))?.isDirectory()) path = join(path, "index.html");
    let body = await readFile(path);
    const type = TYPES[extname(path)] || "application/octet-stream";
    const headers = { ...vercelHeaders(url.pathname), "Content-Type": type, "Cache-Control": "no-store" };
    // compress text like Vercel does, so speed tests here are fair
    if (/text|json|javascript|xml|manifest/.test(type) && /\bbr\b/.test(req.headers["accept-encoding"] || "")) {
      body = brotliCompressSync(body);
      headers["Content-Encoding"] = "br";
    }
    res.writeHead(200, headers);
    res.end(body);
  } catch (err) {
    if (err.code === "ENOENT" || err.code === "ERR_MODULE_NOT_FOUND") {
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(await readFile(join(root, "404.html")).catch(() => "Not found"));
    }
    console.error(err);
    res.writeHead(500).end("Server error");
  }
}).listen(port, () => {
  console.log(`Website:  http://localhost:${port}`);
  console.log(`Editor:   http://localhost:${port}/admin   (password: ${process.env.ADMIN_PASSWORD === "dev" ? "dev" : "from ADMIN_PASSWORD"})`);
});
