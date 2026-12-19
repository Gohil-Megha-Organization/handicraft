#!/usr/bin/env node
/* Rebuilds index.html (between the cms markers), 404.html (its WhatsApp link), sitemap.xml and llms.txt from content/site.json.
   Run after editing content/site.json by hand:   npm run render
   Check only (exit 1 if files are out of date):  npm run render -- --check */
import { readFile, writeFile, access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { renderAll, validateEditable, imagePaths } from "../api/_lib/render.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");

const content = JSON.parse(await readFile(join(root, "content/site.json"), "utf8"));
const editable = validateEditable(content); // throws with a readable message if something is wrong
const full = { ...content, ...editable };

const missing = [];
for (const p of imagePaths(full)) {
  try { await access(join(root, p)); } catch { missing.push(p); }
}
if (missing.length) {
  console.error("These photos are listed in content/site.json but the files are missing:\n  " + missing.join("\n  "));
  process.exit(1);
}

const index = await readFile(join(root, "index.html"), "utf8");
const notFound = await readFile(join(root, "404.html"), "utf8");
// keep the sitemap date unless something actually changed
const oldSitemap = await readFile(join(root, "sitemap.xml"), "utf8").catch(() => "");
const oldDate = oldSitemap.match(/<lastmod>([\d-]+)<\/lastmod>/)?.[1];
let out = renderAll({ index, notFound }, full, oldDate || undefined);
const changed = out["index.html"] !== index || out["sitemap.xml"] !== oldSitemap;
if (changed && oldDate) out = renderAll({ index, notFound }, full); // today's date

let stale = 0;
for (const [file, text] of Object.entries(out)) {
  const before = await readFile(join(root, file), "utf8").catch(() => "");
  if (before === text) continue;
  stale++;
  if (check) console.log(`out of date: ${file}`);
  else { await writeFile(join(root, file), text); console.log(`updated ${file}`); }
}
if (!stale) console.log("Everything is up to date.");
if (check && stale) process.exit(1);
