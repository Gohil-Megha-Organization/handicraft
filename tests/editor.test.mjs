/* The whole editor flow against a throw-away copy of the site, using local storage instead of GitHub. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, cp, readFile, rm, access, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let dir, server, base, cookie = "";

before(async () => {
  dir = await mkdtemp(join(tmpdir(), "oyh-editor-"));
  for (const f of ["index.html", "404.html", "sitemap.xml", "llms.txt", "content", "assets"]) await cp(join(root, f), join(dir, f), { recursive: true });
  process.env.CMS_STORAGE = "local";
  process.env.CMS_ROOT = dir;
  process.env.ADMIN_PASSWORD = "correct horse battery staple";
  process.env.CMS_TRUST_PROXY = "1"; // lets each test pretend to come from its own IP address
  process.env.LOGIN_LOCK_SECONDS = "2"; // 15 minutes on the real site
  const handlers = {
    login: (await import("../api/login.js")).default,
    content: (await import("../api/content.js")).default,
    upload: (await import("../api/upload.js")).default,
  };
  server = createServer((req, res) => handlers[req.url.replace("/api/", "")](req, res));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://localhost:${server.address().port}/api`;
});
after(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

async function call(path, { method = "GET", body, header = true, ip = "192.0.2.10" } = {}) {
  const r = await fetch(`${base}/${path}`, {
    method,
    headers: { ...(header ? { "X-Requested-With": "oyh-editor" } : {}), ...(body ? { "Content-Type": "application/json" } : {}), Cookie: cookie, "X-Forwarded-For": ip },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = r.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  return { status: r.status, data: await r.json() };
}

// smallest files the server accepts as a WebP or JPEG (it checks the file signature)
const fakeWebp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(32)]).toString("base64");
const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]).toString("base64");

test("signing in", async () => {
  assert.equal((await call("login")).data.signedIn, false);
  assert.equal((await call("content")).status, 401);
  assert.equal((await call("login", { method: "POST", body: { password: "wrong" } })).status, 401);
  assert.equal((await call("login", { method: "POST", body: { password: "correct horse battery staple" }, header: false })).status, 403);
  const ok = await call("login", { method: "POST", body: { password: "correct horse battery staple" } });
  assert.equal(ok.status, 200);
  assert.match(cookie, /^oyh_editor=\d+\./);
  assert.equal((await call("login")).data.signedIn, true);
});

const login = (password, ip) => call("login", { method: "POST", body: { password }, ip });
const RIGHT = "correct horse battery staple";

async function lockFlow(a, b) {
  const first = await login("wrong-1", a);
  assert.equal(first.status, 401);
  assert.equal(first.data.attemptsLeft, 2);
  assert.match(first.data.error, /2 tries left/);
  assert.equal((await login("wrong-2", a)).data.attemptsLeft, 1);
  const third = await login("wrong-3", a);
  assert.equal(third.status, 429, "the third wrong password locks sign-in");
  assert.ok(third.data.retryAfter > 0);
  const during = await login(RIGHT, a);
  assert.equal(during.status, 429, "even the right password waits until the lock ends");
  assert.equal((await login(RIGHT, b)).status, 200, "another internet connection can still sign in");
  assert.equal((await call("content", { ip: a })).status, 200, "someone already signed in is not thrown out");
  await new Promise((r) => setTimeout(r, 2200));
  assert.equal((await login(RIGHT, a)).status, 200, "after the lock time, sign-in works again");
}

test("3 wrong passwords lock sign-in for that IP only (memory)", async () => {
  await lockFlow("203.0.113.7", "198.51.100.4");
});

test("a right password resets the count of wrong ones", async () => {
  const ip = "203.0.113.50";
  await login("nope", ip);
  await login("nope", ip);
  assert.equal((await login(RIGHT, ip)).status, 200);
  assert.equal((await login("nope", ip)).data.attemptsLeft, 2);
});

test("IPv6: changing the last part of the address does not reset the count", async () => {
  const { ipKey } = await import("../api/_lib/ratelimit.js");
  assert.equal(ipKey("2401:4900:1c2a:8f00:1111:2222:3333:4444"), ipKey("2401:4900:1c2a:8f00::abcd"));
  assert.notEqual(ipKey("2401:4900:1c2a:8f00::1"), ipKey("2401:4900:1c2a:8f01::1"));
  assert.equal(ipKey("::ffff:203.0.113.9"), "203.0.113.9");
  await login("nope", "2401:4900:1c2a:8f00::1");
  await login("nope", "2401:4900:1c2a:8f00::2");
  assert.equal((await login("nope", "2401:4900:1c2a:8f00::3")).status, 429);
  assert.equal((await login(RIGHT, "2401:4900:1c2a:9999::1")).status, 200);
});

test("3 wrong passwords lock sign-in for that IP only (shared Upstash store)", async () => {
  // a tiny stand-in for Upstash's REST API: INCR, EXPIRE, TTL, SET … EX, DEL
  const db = new Map();
  const live = (k) => { const e = db.get(k); if (e && e.exp && e.exp <= Date.now()) db.delete(k); return db.get(k); };
  let calls = 0;
  const fake = createServer(async (req, res) => {
    calls++;
    assert.equal(req.headers.authorization, "Bearer test-token");
    let body = "";
    for await (const c of req) body += c;
    const out = JSON.parse(body).map(([cmd, key, ...rest]) => {
      const e = live(key);
      if (cmd === "INCR") { const v = (e ? Number(e.v) : 0) + 1; db.set(key, { v, exp: e?.exp }); return { result: v }; }
      if (cmd === "EXPIRE") { if (e) e.exp = Date.now() + Number(rest[0]) * 1000; return { result: e ? 1 : 0 }; }
      if (cmd === "TTL") return { result: !e ? -2 : e.exp ? Math.ceil((e.exp - Date.now()) / 1000) : -1 };
      if (cmd === "SET") { db.set(key, { v: rest[0], exp: Date.now() + Number(rest[2]) * 1000 }); return { result: "OK" }; }
      if (cmd === "DEL") return { result: db.delete(key) ? 1 : 0 };
      return { error: `unknown ${cmd}` };
    });
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(out));
  });
  await new Promise((r) => fake.listen(0, "127.0.0.1", r));
  process.env.KV_REST_API_URL = `http://127.0.0.1:${fake.address().port}`;
  process.env.KV_REST_API_TOKEN = "test-token";
  try {
    await lockFlow("203.0.113.80", "198.51.100.80");
    assert.ok(calls > 5, "the shared store was used");
    assert.ok(![...db.keys()].some((k) => k.includes("198.51.100.80") && k.includes("lock")));
  } finally {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    fake.close();
  }
});

test("if the shared store is down, sign-in still works and still locks (memory fallback)", async () => {
  process.env.KV_REST_API_URL = "http://127.0.0.1:9"; // nothing listens here
  process.env.KV_REST_API_TOKEN = "x";
  const quiet = console.error;
  console.error = () => {};
  try {
    await lockFlow("203.0.113.90", "198.51.100.90");
  } finally {
    console.error = quiet;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
  }
});

test("a forged cookie is refused", async () => {
  const real = cookie;
  cookie = `oyh_editor=${Date.now() + 1e9}.forged`;
  assert.equal((await call("content")).status, 401);
  cookie = real;
});

test("uploads only accept real photos", async () => {
  const svg = Buffer.from("<svg onload=alert(1)>").toString("base64");
  assert.equal((await call("upload", { method: "POST", body: { name: "x", files: [{ variant: "large", data: svg }] } })).status, 400);
});

let uploaded;
test("add a gallery photo and publish", async () => {
  const { data: start } = await call("content");
  const up = await call("upload", { method: "POST", body: { name: "Pink Dream Catcher!", files: [{ variant: "large", data: fakeWebp }, { variant: "small", data: fakeWebp }] } });
  assert.equal(up.status, 200);
  const [lg, sm] = up.data.files;
  assert.match(lg.path, /^assets\/uploads\/\d{4}\/pink-dream-catcher-[0-9a-f]{6}-lg\.webp$/);
  uploaded = lg.path;

  const content = structuredClone(start.content);
  content.gallery.unshift({ src: lg.path, w: 1200, h: 900, alt: `Pink dream catcher <script>`, small: { src: sm.path, w: 480 } });
  const pub = await call("content", { method: "POST", body: { version: start.version, content, uploads: up.data.files } });
  assert.equal(pub.status, 200, JSON.stringify(pub.data));

  await access(join(dir, lg.path));
  await access(join(dir, sm.path));
  const html = await readFile(join(dir, "index.html"), "utf8");
  assert.ok(html.includes(`data-full="${lg.path}"`));
  assert.ok(html.includes("Pink dream catcher &lt;script&gt;"));
  assert.ok((await readFile(join(dir, "sitemap.xml"), "utf8")).includes(lg.path));
  const saved = JSON.parse(await readFile(join(dir, "content/site.json"), "utf8"));
  assert.equal(saved.gallery[0].src, lg.path);
  assert.equal(saved.site.url, start.content.site.url, "site settings are kept");

  // publishing from the old version again is refused instead of overwriting
  const stale = await call("content", { method: "POST", body: { version: start.version, content: start.content } });
  assert.equal(stale.status, 409);
});

test("the editor cannot change site settings or point at files it did not upload", async () => {
  const { data } = await call("content");
  const content = structuredClone(data.content);
  content.site = { ...content.site, url: "https://evil.example" };
  content.gallery[0] = { ...content.gallery[0], src: "assets/uploads/2026/never-uploaded-abc123-lg.webp" };
  const r = await call("content", { method: "POST", body: { version: data.version, content } });
  assert.equal(r.status, 400);
  const saved = JSON.parse(await readFile(join(dir, "content/site.json"), "utf8"));
  assert.notEqual(saved.site.url, "https://evil.example");
});

test("removing an uploaded photo deletes its files", async () => {
  const { data } = await call("content");
  const content = structuredClone(data.content);
  const removed = content.gallery.shift();
  const r = await call("content", { method: "POST", body: { version: data.version, content } });
  assert.equal(r.status, 200);
  await assert.rejects(access(join(dir, removed.src)));
  await assert.rejects(access(join(dir, removed.small.src)));
  // photos that came with the site are never deleted automatically
  for (const f of ["assets/photos/glass-urli.webp", "assets/photos/gallery/glass-urli.webp"]) await access(join(dir, f));
});

test("a new link preview picture and new texts are published together; the old picture is removed", async () => {
  const { data } = await call("content");
  const oldImage = data.content.seo.shareImage.src;
  await access(join(dir, oldImage));
  const up = await call("upload", { method: "POST", body: { name: "link-preview", files: [{ variant: "large", data: fakeJpeg }] } });
  assert.equal(up.status, 200);
  const [img] = up.data.files;
  assert.match(img.path, /^assets\/uploads\/\d{4}\/link-preview-[0-9a-f]{6}-lg\.jpg$/);

  const content = structuredClone(data.content);
  content.seo.shareImage = { src: img.path, w: 1200, h: 630, alt: "" };
  content.whatsapp.general = "Hello Megha, I saw your website and would like to order. Thank you.";
  content.sections.faq.heading = "Your *questions*";
  const pub = await call("content", { method: "POST", body: { version: data.version, content, uploads: up.data.files } });
  assert.equal(pub.status, 200, JSON.stringify(pub.data));

  const html = await readFile(join(dir, "index.html"), "utf8");
  assert.ok(html.includes(`<meta property="og:image" content="${data.content.site.url}/${img.path}" />`));
  assert.ok(html.includes("<h2>Your <em>questions</em></h2>"));
  const encoded = encodeURIComponent(content.whatsapp.general);
  assert.ok(html.includes(`?text=${encoded}`));
  assert.ok((await readFile(join(dir, "404.html"), "utf8")).includes(`?text=${encoded}`), "the 404 page is updated in the same publish");
  await assert.rejects(access(join(dir, oldImage)), "the replaced link preview picture is deleted");
});

test("signing out", async () => {
  await call("login", { method: "DELETE" });
  assert.equal((await call("content")).status, 401);
});
