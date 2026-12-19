import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { renderIndex, render404, renderSitemap, renderLlms, validateEditable, imagePaths } from "../api/_lib/render.js";
import { autoTexts } from "../admin/shared.js";

const root = new URL("../", import.meta.url);
const content = JSON.parse(await readFile(new URL("content/site.json", root), "utf8"));
const index = await readFile(new URL("index.html", root), "utf8");
const notFound = await readFile(new URL("404.html", root), "utf8");
const full = () => structuredClone({ ...content, ...validateEditable(content) });

test("the saved content is valid and index.html and 404.html are up to date with it", () => {
  assert.equal(renderIndex(index, full()), index);
  assert.equal(render404(notFound, full()), notFound);
});

test("rendering twice gives the same page", () => {
  const once = renderIndex(index, full());
  assert.equal(renderIndex(once, full()), once);
});

test("structured data is valid JSON and matches the visible FAQ", () => {
  const c = full();
  const html = renderIndex(index, c);
  const json = JSON.parse(html.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n\s*<\/script>/)[1]);
  const faq = json["@graph"].find((g) => g["@type"] === "FAQPage");
  assert.deepEqual(faq.mainEntity.map((q) => q.name), c.faq.map((f) => f.q));
  for (const f of c.faq) assert.ok(html.includes(`<summary>${f.q.replace(/'/g, "&#39;")}</summary>`), f.q);
});

test("text is escaped everywhere it appears", () => {
  const c = full();
  c.products[0].name = `Dream <b>"Catchers"</b>`;
  c.gallery[0].alt = `x" onerror="alert(1)`;
  c.faq[0].a = `See </script><script>alert(1)</script>`;
  const html = renderIndex(index, c);
  assert.ok(!html.includes(`onerror="alert(1)`));
  assert.ok(!html.includes(`<b>"Catchers"</b>`));
  assert.ok(html.includes(`Dream &lt;b&gt;&quot;Catchers&quot;&lt;/b&gt;`));
  const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  assert.ok(!ld.includes("</script>"), "the closing tag cannot appear inside the JSON-LD");
  assert.ok(ld.includes("<\\/script>"));
});

test("hidden products are left out of the page, form, structured data and llms.txt", () => {
  const c = full();
  c.products[1].hidden = true;
  const name = c.products[1].name;
  const html = renderIndex(index, c);
  assert.ok(!html.includes(`data-item="${name}"`));
  assert.ok(!html.includes(`value="${name}"`));
  assert.ok(!html.includes(`"name": "${name}"`));
  assert.ok(!renderLlms(c).includes(`- ${name}:`));
});

test("the Instagram button becomes a real link once a link is saved", () => {
  const c = full();
  assert.ok(renderIndex(index, c).includes('id="instaBtn"'));
  c.links.instagram = "https://www.instagram.com/orderyourhandicraft";
  const html = renderIndex(index, c);
  assert.ok(html.includes('<a class="pbtn pbtn-insta" href="https://www.instagram.com/orderyourhandicraft"'));
  assert.ok(!html.includes('id="instaBtn"'));
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n\s*<\/script>/)[1]);
  assert.ok(ld["@graph"][0].sameAs.includes("https://www.instagram.com/orderyourhandicraft"));
  assert.ok(html.includes('<a href="https://www.instagram.com/orderyourhandicraft" target="_blank" rel="noopener">Instagram</a>'), "footer link");
});

test("validation catches mistakes with a readable message", () => {
  const bad = (mutate, re) => {
    const c = structuredClone(content);
    mutate(c);
    assert.throws(() => validateEditable(c), re);
  };
  bad((c) => (c.products[1].name = c.products[0].name), /two products called/);
  bad((c) => (c.links.instagram = "javascript:alert(1)"), /Instagram link/);
  bad((c) => (c.gallery[0].src = "../../etc/passwd"), /unexpected file name/);
  bad((c) => (c.gallery[0].src = "https://evil.example/x.webp"), /unexpected file name/);
  bad((c) => (c.gallery[0].alt = "  "), /description/);
  bad((c) => (c.faq[0].a = ""), /answer/);
  bad((c) => c.hero.pop(), /two photos/);
  bad((c) => (c.banner.subtitle = ""), /under your name/);
  bad((c) => (c.sections.gallery.heading = " "), /heading in Gallery/);
  bad((c) => (c.whatsapp.item = "Hello Megha, tell me more. Thank you."), /\{item\}/);
  bad((c) => (c.whatsapp.general = ""), /first WhatsApp message/);
  bad((c) => (c.seo.shareImage = { ...c.seo.shareImage, src: "assets/photos/glass-urli.webp" }), /must be a JPG/);
  bad((c) => (c.seo.shareImage = { ...c.seo.shareImage, w: 640, h: 640 }), /1200 × 630/);
  bad((c) => (c.seo.googleVerification = "<script>x</script>"), /Search Console code/);
  bad((c) => c.steps.splice(1), /at least 2/);
  bad((c) => c.about.values.pop(), /needs at least 3/);
  bad((c) => c.products.forEach((p) => (p.hidden = true)), /At least one product/);
});

test("the sitemap lists every photo once", () => {
  const c = full();
  const xml = renderSitemap(c, "2026-12-19");
  const locs = [...xml.matchAll(/<image:loc>(.*?)<\/image:loc>/g)].map((m) => m[1]);
  assert.equal(new Set(locs).size, locs.length);
  for (const g of c.gallery) assert.ok(locs.includes(`${c.site.url}/${g.src}`));
  assert.ok(xml.includes("<lastmod>2026-12-19</lastmod>"));
});

test("every photo in the content exists on disk", async () => {
  for (const p of imagePaths(full())) await readFile(new URL(p, root));
});

test("automatic Google texts fit, name the business and city, and follow the products", () => {
  const c = full();
  const a = autoTexts(c);
  assert.ok(a.description.length <= 160, a.description);
  assert.ok(a.shareDescription.length <= 160, a.shareDescription);
  assert.ok(a.title.startsWith(`${c.site.name} by ${c.site.artist}`));
  for (const t of [a.title, a.description, a.businessDescription]) assert.ok(t.includes(c.site.city), t);
  assert.equal(a.shareTitle, c.site.name, "the link preview title stays the business name");
  assert.ok(a.businessDescription.includes("Lippan art chakla"), "proper names keep their capital letter");

  c.products.find((p) => p.name === "Torans").hidden = true;
  const b = autoTexts(c);
  assert.ok(!b.businessDescription.includes("torans"));
  assert.ok(!b.keywords.includes("torans"), "hidden products leave the search words (extra words the owner typed stay)");
  const html = renderIndex(index, c);
  assert.ok(html.includes(`<meta name="description" content="${b.description}" />`));
});

test("the owner's own Google and link-preview texts win over the automatic ones", () => {
  const c = full();
  c.seo.title = "Handmade gifts by Megha";
  c.seo.shareDescription = `Dream catchers & "gifts"`;
  c.seo.googleVerification = `<meta name="google-site-verification" content="abcDEF123_-xyz" />`;
  const v = { ...c, ...validateEditable(c) };
  assert.equal(v.seo.googleVerification, "abcDEF123_-xyz", "a whole pasted tag is reduced to its code");
  const html = renderIndex(index, v);
  assert.ok(html.includes("<title>Handmade gifts by Megha</title>"));
  assert.ok(html.includes(`<meta property="og:description" content="Dream catchers &amp; &quot;gifts&quot;" />`));
  assert.ok(html.includes(`<meta name="google-site-verification" content="abcDEF123_-xyz" />`));
});

test("the link preview image is used everywhere and its old upload is removed when replaced", () => {
  const c = full();
  const url = `${c.site.url}/${c.seo.shareImage.src}`;
  const html = renderIndex(index, c);
  assert.ok(html.includes(`<meta property="og:image" content="${url}" />`));
  assert.ok(html.includes(`<meta name="twitter:image" content="${url}" />`));
  assert.ok(renderSitemap(c, "2026-12-19").includes(url));
  assert.ok(imagePaths(c).has(c.seo.shareImage.src), "kept while in use");
  c.seo.shareImage = { src: "assets/uploads/2027/link-preview-abc123-lg.jpg", w: 1200, h: 630, alt: "" };
  assert.ok(!imagePaths(c).has("assets/uploads/2026/link-preview-gohil-lg.jpg"), "the old one is no longer needed");
  assert.ok(renderIndex(index, c).includes(`content="${autoTexts(c).shareAlt}"`), "an empty description falls back to the automatic one");
});

test("WhatsApp messages reach every button, the page settings and the 404 page", () => {
  const c = full();
  c.whatsapp.general = "Hello Megha, I would like to know more about your work. Thank you.";
  c.whatsapp.item = "Hello Megha, please tell me about *{item}*. Thank you.";
  c.whatsapp.askButton = "Ask Megha";
  const html = renderIndex(index, c);
  const encoded = encodeURIComponent(c.whatsapp.general);
  const links = [...html.matchAll(/https:\/\/wa\.me\/\d+\?text=([^"]*)/g)].map((m) => m[1]);
  assert.ok(links.length >= 3, "floating button, bubble and contact tile");
  for (const l of links) assert.equal(l, encoded);
  assert.ok(render404(notFound, c).includes(`?text=${encoded}`));
  const cfg = JSON.parse(html.match(/<script type="application\/json" id="siteConfig">(.*?)<\/script>/)[1]);
  assert.equal(cfg.whatsapp, c.site.whatsapp);
  assert.equal(cfg.messages.item, c.whatsapp.item);
  assert.ok(html.includes(`data-item="Dream Catchers">Ask Megha</button>`));
});

test("messages that must stay on one line lose their line breaks, and the settings block cannot be broken out of", () => {
  const c = structuredClone(content);
  c.whatsapp.general = "Hello Megha,\nI love your work.\nThank you.";
  c.whatsapp.orderIntro = "</script><script>alert(1)</script>";
  const v = { ...c, ...validateEditable(c) };
  assert.equal(v.whatsapp.general, "Hello Megha, I love your work. Thank you.");
  const html = renderIndex(index, v);
  const block = html.match(/<script type="application\/json" id="siteConfig">(.*?)<\/script>/)[1];
  assert.ok(!block.includes("<"), "no tag can start inside the settings");
  assert.equal(JSON.parse(block).messages.orderIntro, "</script><script>alert(1)</script>");
});

test("section texts: *stars* become pink words or bold words, and stay escaped", () => {
  const c = full();
  c.sections.gallery.heading = `From my *worktable* & "home"`;
  c.sections.gallery.intro = `Tap *a photo*`;
  c.sections.contact.heading = `*<img src=x onerror=alert(1)>*`;
  c.sections.collections.menu = "Shop";
  c.banner.strip = [];
  const html = renderIndex(index, c);
  assert.ok(html.includes(`<h2>From my <em>worktable</em> &amp; &quot;home&quot;</h2>`));
  assert.ok(html.includes(`<p>Tap <strong>a photo</strong></p>`));
  assert.ok(html.includes(`<em>&lt;img src=x onerror=alert(1)&gt;</em>`));
  assert.ok(!html.includes("<img src=x"));
  assert.ok(html.includes(`<a href="#collections"><span>01</span>Shop</a>`), "menu");
  assert.ok(html.includes(`<a href="#collections">Shop</a>`), "footer");
  assert.ok(!html.includes(`class="brush-strip"`), "an empty strip is left out");
});

test("steps, highlights and photo focus", () => {
  const c = full();
  c.steps.push({ title: "Share a photo", text: "Send us a photo of it in your home." });
  c.hero[0].focus = "top";
  const v = { ...c, ...validateEditable(c) };
  const html = renderIndex(index, v);
  assert.ok(html.includes(`<ol class="steps" style="--steps: 5">`));
  assert.ok(html.includes(`<span class="step-no">5</span><div><h3>Share a photo</h3>`));
  assert.match(html, /fetchpriority="high" style="object-position: 50% 0%" \/>/);
  assert.ok(renderIndex(index, full()).includes(`<ol class="steps">`), "four steps need no extra style");
  assert.equal(validateEditable({ ...structuredClone(content), hero: content.hero.map((x) => ({ ...x, focus: "sideways" })) }).hero[0].focus, undefined);
});

test("the banner Instagram button: pasted links and @names become a clean profile link; other links are refused", () => {
  const check = (typed) => validateEditable({ ...structuredClone(content), links: { instagram: typed, facebook: "" } }).links.instagram;
  const clean = "https://www.instagram.com/order.your.handicraft/";
  assert.equal(check("@order.your.handicraft"), clean);
  assert.equal(check("order.your.handicraft"), clean);
  assert.equal(check("instagram.com/order.your.handicraft"), clean);
  assert.equal(check("https://www.instagram.com/order.your.handicraft?igsh=MWx3dGZ4cnl6"), clean, "the app's tracking part is dropped");
  assert.equal(check(""), "");
  for (const bad of ["https://www.instagram.com/p/C1x2y3/", "https://evil.example/instagram.com/x", "javascript:alert(1)", "instagram.com", "@a..b"])
    assert.throws(() => check(bad), /Instagram link does not look right/, bad);

  const c = full();
  c.links.instagram = check("@order.your.handicraft");
  const html = renderIndex(index, c);
  assert.ok(html.includes(`<a class="pbtn pbtn-insta" href="${clean}" target="_blank" rel="noopener">`));
  assert.ok(!html.includes(`id="instaBtn"`), "no more 'coming soon' button");
});
