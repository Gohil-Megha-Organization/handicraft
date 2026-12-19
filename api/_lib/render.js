/* =========================================================
   Builds the parts of the website that come from content/site.json:
   index.html (between <!-- cms:name --> markers), 404.html (its WhatsApp link), sitemap.xml and llms.txt.
   Used by the website editor (/admin) and by `npm run render`.
   No dependencies, so it runs the same on Vercel and on a laptop.
   ========================================================= */
import {
  esc, rich, plain, visibleProducts as visible, seoTexts, waLink,
  DEFAULT_WHATSAPP, DEFAULT_SECTIONS, SECTION_FIELDS, DEFAULT_CARD,
} from "../../admin/shared.js";

export { esc };

const LIMITS = {
  products: 40, gallery: 200, faq: 30, paragraphs: 6, steps: 6, strip: 6, keywords: 40, knows: 12,
  name: 60, label: 40, description: 300, alt: 250, caption: 40, paragraph: 1200, q: 200, a: 1500,
};

export const IMAGE_PATH = /^assets\/(photos|uploads)\/[a-z0-9][a-z0-9/_-]*\.(webp|jpe?g|png)$/;
const INSTAGRAM = /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._\-/?=&]*$/;
const FACEBOOK = /^https:\/\/(www\.|m\.)?facebook\.com\/[A-Za-z0-9._\-/?=&]*$/;
const VERIFY = /^[A-Za-z0-9_\-+=/.]{8,120}$/;
// which part of a photo stays visible when it is cut to a fixed shape
const FOCUS = { top: "50% 0%", bottom: "50% 100%", left: "0% 50%", right: "100% 50%" };

/* ---------- small helpers ---------- */
const abs = (site, path) => `${site.url}/${path}`;
const focusStyle = (img) => (FOCUS[img.focus] ? ` style="object-position: ${FOCUS[img.focus]}"` : "");

function srcAttrs(img, sizes) {
  if (!img.small) return `src="${esc(img.src)}"`;
  return `src="${esc(img.small.src)}" srcset="${esc(img.small.src)} ${img.small.w}w, ${esc(img.src)} ${img.w}w" sizes="${sizes}"`;
}

/* ---------- validation ---------- */
class ContentError extends Error {
  constructor(message) { super(message); this.status = 400; }
}

function text(value, max, where, { multiline = false, required = true } = {}) {
  let s = typeof value === "string" ? value : "";
  // drop control characters; keep line breaks only where allowed
  s = s.replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, " ");
  s = s.replace(/[ \t]+/g, " ").trim();
  if (required && !s) throw new ContentError(`${where} is empty.`);
  if (s.length > max) throw new ContentError(`${where} is too long (${s.length} characters, the limit is ${max}).`);
  return s;
}

function image(value, where, { altRequired = true, caption = false, focus = false } = {}) {
  if (!value || typeof value !== "object") throw new ContentError(`${where} needs a photo.`);
  const src = String(value.src || "");
  if (!IMAGE_PATH.test(src)) throw new ContentError(`${where} has a photo with an unexpected file name.`);
  const w = Number(value.w), h = Number(value.h);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > 10000 || h > 10000)
    throw new ContentError(`${where} has a photo with an unexpected size.`);
  const out = { src, w, h, alt: text(value.alt, LIMITS.alt, `The photo description in ${where}`, { required: altRequired }) };
  if (value.small) {
    const ss = String(value.small.src || ""), sw = Number(value.small.w);
    if (!IMAGE_PATH.test(ss) || !Number.isInteger(sw) || sw < 1 || sw > 10000)
      throw new ContentError(`${where} has a small photo with an unexpected file name.`);
    out.small = { src: ss, w: sw };
  }
  if (caption) out.caption = text(value.caption, LIMITS.caption, `The caption in ${where}`, { required: false });
  if (focus && FOCUS[value.focus]) out.focus = value.focus;
  return out;
}

function list(value, max, where, { min = 0 } = {}) {
  if (!Array.isArray(value)) throw new ContentError(`${where} is missing.`);
  if (value.length > max) throw new ContentError(`${where} has too many entries (the limit is ${max}).`);
  if (value.length < min) throw new ContentError(`${where} needs at least ${min}.`);
  return value;
}

/** A short line of text with no line breaks (WhatsApp messages that must stay on one line). */
const line = (value, max, where, opts) => text(String(value ?? "").replace(/\s*\n\s*/g, " "), max, where, opts);

const SECTION_NAMES = { collections: "Collections", gallery: "Gallery", about: "Meet the artist", process: "How to order (steps)", order: "How to order (form)", faq: "Questions", contact: "Contact" };
const FIELD_NAMES = { menu: "menu name", eyebrow: "small title", heading: "heading", intro: "introduction", signature: "signature", button: "button text", note: "note" };

function sections(input) {
  const s = input && typeof input === "object" ? input : {};
  const out = {};
  for (const [key, fields] of Object.entries(SECTION_FIELDS)) {
    const given = s[key] && typeof s[key] === "object" ? s[key] : DEFAULT_SECTIONS[key];
    out[key] = {};
    for (const [f, max] of Object.entries(fields)) {
      const where = `The ${FIELD_NAMES[f]} in ${SECTION_NAMES[key]}`;
      out[key][f] = line(given[f] ?? DEFAULT_SECTIONS[key][f], max, where);
    }
  }
  return out;
}

function whatsapp(input) {
  const w = { ...DEFAULT_WHATSAPP, ...(input && typeof input === "object" ? input : {}) };
  const out = {
    general: line(w.general, 400, "The first WhatsApp message"),
    item: line(w.item, 400, "The product WhatsApp message"),
    orderGreeting: line(w.orderGreeting, 60, "The first line of the order message"),
    orderIntro: line(w.orderIntro, 200, "The order message introduction", { required: false }),
    orderOutro: line(w.orderOutro, 200, "The order message closing line", { required: false }),
    orderThanks: line(w.orderThanks, 60, "The last line of the order message"),
    bubble: line(w.bubble, 90, "The pop-up text next to the WhatsApp button"),
    askButton: line(w.askButton, 30, "The button text on each product"),
  };
  if (!out.item.includes("{item}"))
    throw new ContentError("The product WhatsApp message needs {item} where the product name goes, for example: I am interested in your *{item}*.");
  return out;
}

function card(input) {
  const c = { ...DEFAULT_CARD, ...(input && typeof input === "object" ? input : {}) };
  const src = (v) => (IMAGE_PATH.test(String(v || "")) ? String(v) : "");
  const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 1000) / 1000)) : d; };
  const p = c.photo && typeof c.photo === "object" ? c.photo : {};
  return {
    style: c.style === "photo" ? "photo" : "card",
    script: line(c.script, 40, "The hand-written line on the link preview", { required: false }),
    strip: (Array.isArray(c.strip) ? c.strip : []).slice(0, 3).map((x, i) => line(x, 20, `Word ${i + 1} on the link preview`, { required: false })).filter(Boolean),
    tagline: line(c.tagline, 60, "The bottom line on the link preview", { required: false }),
    photos: (Array.isArray(c.photos) ? c.photos : []).slice(0, 2).map((x, i) => ({
      src: src(x?.src),
      caption: line(x?.caption, 24, `The caption of link preview photo ${i + 1}`, { required: false }),
    })),
    photo: { src: src(p.src), x: num(p.x, -1, 1, 0), y: num(p.y, -1, 1, 0), zoom: num(p.zoom, 1, 4, 1), showName: p.showName !== false },
  };
}

function seo(input) {
  const o = input && typeof input === "object" ? input : {};
  const img = o.shareImage;
  if (!img || typeof img !== "object") throw new ContentError("The link preview needs an image.");
  const shareImage = image(img, "the link preview", { altRequired: false });
  delete shareImage.small;
  if (/\.webp$/.test(shareImage.src)) throw new ContentError("The link preview image must be a JPG, because WhatsApp does not always show WebP images.");
  const ratio = shareImage.w / shareImage.h;
  if (shareImage.w < 600 || ratio < 1.85 || ratio > 1.97)
    throw new ContentError("The link preview image should be 1200 × 630 pixels. Please make it again in the editor.");
  const verify = (v, name) => {
    let s = String(v || "").trim();
    const m = s.match(/content=["']([^"']+)["']/); // a whole <meta> tag was pasted
    if (m) s = m[1];
    if (s && !VERIFY.test(s)) throw new ContentError(`The ${name} code does not look right. Paste only the code from the content="…" part.`);
    return s;
  };
  return {
    title: line(o.title, 90, "The Google title", { required: false }),
    description: line(o.description, 300, "The Google description", { required: false }),
    shareTitle: line(o.shareTitle, 90, "The link preview title", { required: false }),
    shareDescription: line(o.shareDescription, 300, "The link preview description", { required: false }),
    businessDescription: line(o.businessDescription, 600, "The business description for Google", { required: false }),
    keywords: list(o.keywords ?? [], LIMITS.keywords, "Search words").map((k, i) => line(k, 60, `Search word ${i + 1}`, { required: false })).filter(Boolean),
    shareImage,
    card: card(o.card),
    googleVerification: verify(o.googleVerification, "Google Search Console"),
    bingVerification: verify(o.bingVerification, "Bing Webmaster"),
  };
}

/** Checks and cleans the parts of the content that the website editor may change. */
export function validateEditable(input) {
  const c = input && typeof input === "object" ? input : {};
  const links = c.links || {};
  const instagram = text(links.instagram, 200, "The Instagram link", { required: false });
  const facebook = text(links.facebook, 200, "The Facebook link", { required: false });
  if (instagram && !INSTAGRAM.test(instagram)) throw new ContentError("The Instagram link should start with https://instagram.com/ or https://www.instagram.com/");
  if (facebook && !FACEBOOK.test(facebook)) throw new ContentError("The Facebook link should start with https://facebook.com/ or https://www.facebook.com/");

  const hero = list(c.hero, 2, "Banner photos");
  if (hero.length !== 2) throw new ContentError("The banner needs exactly two photos.");

  const b = c.banner || {};
  const banner = {
    slogan: line(b.slogan, 50, "The hand-written line on the banner"),
    subtitle: line(b.subtitle, 160, "The line under your name on the banner"),
    strip: list(b.strip ?? [], LIMITS.strip, "The words on the pink strip").map((w, i) => line(w, 24, `Word ${i + 1} on the pink strip`, { required: false })).filter(Boolean),
    scrollHint: line(b.scrollHint, 30, "The text at the bottom of the banner", { required: false }) || "See her work",
  };

  const names = new Set();
  const products = list(c.products, LIMITS.products, "Products").map((p, i) => {
    const where = `product ${i + 1}`;
    const name = line(p?.name, LIMITS.name, `The name of ${where}`);
    const key = name.toLowerCase();
    if (names.has(key)) throw new ContentError(`There are two products called "${name}". Please give each product its own name.`);
    names.add(key);
    const out = {
      name,
      label: line(p.label, LIMITS.label, `The short name of ${name}`, { required: false }) || name,
      description: text(p.description, LIMITS.description, `The description of ${name}`),
    };
    if (p.image) out.image = image(p.image, name, { altRequired: false, focus: true });
    else if (p.art === "embroidery" || p.art === "latkan") out.art = p.art;
    if (p.dark) out.dark = true;
    if (p.hidden) out.hidden = true;
    return out;
  });
  if (!visible({ products }).length) throw new ContentError("At least one product must be shown on the website.");

  const about = c.about || {};
  const paragraphs = list(about.paragraphs, LIMITS.paragraphs, "The About text")
    .map((p, i) => text(p, LIMITS.paragraph, `About paragraph ${i + 1}`))
    .filter(Boolean);
  if (!paragraphs.length) throw new ContentError("The Meet the artist section needs at least one paragraph.");
  const values = list(about.values, 3, "The three highlights", { min: 3 }).map((v, i) => ({
    title: line(v?.title, 40, `The title of highlight ${i + 1}`),
    text: line(v?.text, 80, `The text of highlight ${i + 1}`),
  }));

  const f = c.footer || {};
  return {
    links: { instagram, facebook },
    banner,
    hero: hero.map((h, i) => image(h, `banner photo ${i + 1}`, { caption: true, focus: true })),
    sections: sections(c.sections),
    about: {
      photo: image(about.photo, "the Meet the artist photo", { caption: true, focus: true }),
      paragraphs,
      values,
      bio: line(about.bio, 400, "The short bio for Google"),
      knowsAbout: list(about.knowsAbout ?? [], LIMITS.knows, "Crafts you are known for").map((k, i) => line(k, 50, `Craft ${i + 1}`, { required: false })).filter(Boolean),
    },
    products,
    gallery: list(c.gallery, LIMITS.gallery, "The gallery").map((g, i) => image(g, `gallery photo ${i + 1}`)),
    steps: list(c.steps, LIMITS.steps, "The steps", { min: 2 }).map((s, i) => ({
      title: line(s?.title, 50, `The title of step ${i + 1}`),
      text: line(s?.text, 160, `The text of step ${i + 1}`),
    })),
    faq: list(c.faq, LIMITS.faq, "Questions").map((q, i) => ({
      q: line(q?.q, LIMITS.q, `Question ${i + 1}`),
      a: text(q?.a, LIMITS.a, `The answer to question ${i + 1}`, { multiline: true }),
    })),
    footer: {
      thanks: line(f.thanks, 30, "The big thank-you in the footer"),
      sub: line(f.sub, 60, "The line under the thank-you", { required: false }),
      copy: line(f.copy, 80, "The last line of the footer", { required: false }),
    },
    whatsapp: whatsapp(c.whatsapp),
    seo: seo(c.seo),
  };
}

/** Every image file the content needs on the website. */
export function imagePaths(content) {
  const out = new Set();
  const add = (img) => { if (!img) return; out.add(img.src); if (img.small) out.add(img.small.src); };
  (content.hero || []).forEach(add);
  add(content.about?.photo);
  (content.products || []).forEach((p) => add(p.image));
  (content.gallery || []).forEach(add);
  add(content.seo?.shareImage);
  return out;
}

/* ---------- <head>: Google and link preview ---------- */
function seoTags(c) {
  const t = seoTexts(c), s = c.site;
  return [
    `<title>${esc(t.title)}</title>`,
    `<meta name="description" content="${esc(t.description)}" />`,
    `<meta name="keywords" content="${esc(t.keywords.join(", "))}" />`,
    `<meta name="author" content="${esc(s.artist)}" />`,
    `<link rel="canonical" href="${esc(s.url)}/" />`,
    c.seo.googleVerification ? `<meta name="google-site-verification" content="${esc(c.seo.googleVerification)}" />` : null,
    c.seo.bingVerification ? `<meta name="msvalidate.01" content="${esc(c.seo.bingVerification)}" />` : null,
  ].filter(Boolean).join("\n");
}

function shareTags(c) {
  const t = seoTexts(c), s = c.site, img = c.seo.shareImage;
  const url = esc(abs(s, img.src));
  const type = /\.png$/.test(img.src) ? "image/png" : "image/jpeg";
  return [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${esc(s.name)}" />`,
    `<meta property="og:title" content="${esc(t.shareTitle)}" />`,
    `<meta property="og:description" content="${esc(t.shareDescription)}" />`,
    `<meta property="og:url" content="${esc(s.url)}/" />`,
    `<meta property="og:image" content="${url}" />`,
    `<meta property="og:image:secure_url" content="${url}" />`,
    `<meta property="og:image:type" content="${type}" />`,
    `<meta property="og:image:width" content="${img.w}" />`,
    `<meta property="og:image:height" content="${img.h}" />`,
    `<meta property="og:image:alt" content="${esc(t.shareAlt)}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(t.shareTitle)}" />`,
    `<meta name="twitter:description" content="${esc(t.shareDescription)}" />`,
    `<meta name="twitter:image" content="${url}" />`,
    `<meta name="twitter:image:alt" content="${esc(t.shareAlt)}" />`,
  ].join("\n");
}

/* ---------- index.html regions ---------- */
const CARD_ART = {
  embroidery: `<svg viewBox="0 0 200 200"><rect x="92" y="10" width="16" height="16" rx="3" fill="#b08d6e"/><circle cx="100" cy="106" r="80" fill="#fffaf3" stroke="#c9a27e" stroke-width="9"/><circle cx="100" cy="106" r="72" fill="none" stroke="#e3cbb0" stroke-width="2"/><rect x="72" y="74" width="56" height="64" rx="6" fill="#fde1cc" stroke="#e07fa0" stroke-width="3"/><circle cx="100" cy="98" r="11" fill="#e3b8a0"/><path d="M80 138 c4 -18 36 -18 40 0" fill="#e3b8a0"/><g stroke="#e07fa0" stroke-width="4" stroke-linecap="round"><path d="M52 92 l-8 -6 M52 92 l-10 2 M52 92 l-4 -9"/><path d="M148 120 l8 -6 M148 120 l10 2 M148 120 l4 -9"/></g><g fill="#5fb7bd"><circle cx="58" cy="128" r="4"/><circle cx="66" cy="140" r="3"/><circle cx="140" cy="84" r="4"/><circle cx="132" cy="74" r="3"/></g><path d="M60 154 q40 22 80 0" stroke="#8fb39a" stroke-width="3" fill="none" stroke-dasharray="6 5"/><g fill="#f29ab6"><circle cx="62" cy="160" r="5"/><circle cx="100" cy="171" r="5"/><circle cx="138" cy="160" r="5"/></g></svg>`,
  latkan: `<svg viewBox="0 0 200 200"><g><path d="M70 8 V70" stroke="#b9a48f" stroke-width="2"/><g fill="#f6c453"><circle cx="70" cy="22" r="4"/><circle cx="70" cy="44" r="4"/></g><g fill="#5fb7bd"><circle cx="70" cy="33" r="5"/><circle cx="70" cy="56" r="5"/></g><path d="M56 84 q14 -26 28 0 z" fill="#d6b25e"/><path d="M56 84 h28" stroke="#b08d3e" stroke-width="3"/><g fill="#e07fa0"><path d="M58 86 h24 l6 70 h-36 z"/></g><g stroke="#fff" stroke-opacity=".5"><path d="M64 92 v62 M70 92 v64 M76 92 v62"/></g><g fill="#f6c453"><circle cx="60" cy="96" r="2.5"/><circle cx="80" cy="96" r="2.5"/></g></g><g transform="translate(64 20)"><path d="M70 8 V60" stroke="#b9a48f" stroke-width="2"/><g fill="#f29ab6"><circle cx="70" cy="22" r="4"/><circle cx="70" cy="40" r="4"/></g><g fill="#f6c453"><circle cx="70" cy="31" r="5"/><circle cx="70" cy="50" r="5"/></g><path d="M58 72 q12 -22 24 0 z" fill="#d6b25e"/><path d="M58 72 h24" stroke="#b08d3e" stroke-width="3"/><path d="M60 74 h20 l5 60 h-30 z" fill="#5fb7bd"/><g stroke="#fff" stroke-opacity=".5"><path d="M65 80 v52 M70 80 v54 M75 80 v52"/></g></g></svg>`,
  feather: `<svg viewBox="0 0 40 132" style="width:22%"><use href="#feather" fill="url(#gPink)"/></svg>`,
};

// how wide each photo is really shown, so phones download the smallest file that still looks sharp
const HERO_SIZES = ["(min-width: 960px) 420px, (min-width: 640px) 340px, 56vw", "(min-width: 960px) 270px, (min-width: 640px) 210px, 34vw"];

function heroPreload(c) {
  const img = c.hero[0];
  if (!img.small) return `<link rel="preload" as="image" href="${esc(img.src)}" fetchpriority="high" />`;
  return `<link rel="preload" as="image" href="${esc(img.small.src)}" imagesrcset="${esc(img.small.src)} ${img.small.w}w, ${esc(img.src)} ${img.w}w" imagesizes="${HERO_SIZES[0]}" fetchpriority="high" />`;
}

const NAV = [["collections", "collections"], ["gallery", "gallery"], ["about", "about"], ["custom", "order"], ["faq", "faq"], ["contact", "contact"]];
const navLinks = (c) => NAV.map(([id, key], i) => `<a href="#${id}"><span>${String(i + 1).padStart(2, "0")}</span>${esc(c.sections[key].menu)}</a>`).join("\n");

function bannerText(c) {
  const b = c.banner, s = c.site;
  return [
    `<p class="script-note" aria-hidden="true">${esc(b.slogan)}</p>`,
    `<h1>`,
    `  <span class="brand-title">${esc(s.name)}</span>`,
    `  <span class="by-line">by ${esc(s.artist)}</span>`,
    `  <span class="h1-sub">${esc(b.subtitle)}</span>`,
    `</h1>`,
    b.strip.length ? `\n<p class="brush-strip">${b.strip.map((w) => `<span>${esc(w)}</span>`).join("<i>|</i>")}</p>` : null,
  ].filter((x) => x !== null).join("\n");
}

function heroPhotos(c) {
  return c.hero.map((img, i) => [
    `<figure class="polaroid ${i ? "p-b" : "p-a"}">`,
    `  <img ${srcAttrs(img, HERO_SIZES[i])} width="${img.w}" height="${img.h}" alt="${esc(img.alt)}"${i ? ' decoding="async"' : ' fetchpriority="high"'}${focusStyle(img)} />`,
    img.caption ? `  <figcaption>${esc(img.caption)}</figcaption>` : null,
    `</figure>`,
  ].filter(Boolean).join("\n")).join("\n");
}

const scrollHint = (c) => `<a href="#collections" class="scroll-hint">${esc(c.banner.scrollHint)} <span aria-hidden="true">↓</span></a>`;

const INSTA_ICON = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="#fff" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="#fff" stroke="none"/></svg>`;
function instagramButton(c) {
  const inner = `${INSTA_ICON}\n  <span><small>Follow on</small>Instagram</span>`;
  return c.links.instagram
    ? `<a class="pbtn pbtn-insta" href="${esc(c.links.instagram)}" target="_blank" rel="noopener">\n  ${inner}\n</a>`
    : `<button class="pbtn pbtn-insta" id="instaBtn" type="button">\n  ${inner}\n</button>`;
}

/** The small title, heading and introduction at the top of a section. */
function sectionHead(sec) {
  return [
    `<div class="section-head reveal">`,
    `  <p class="eyebrow">${esc(sec.eyebrow)}</p>`,
    `  <h2>${rich(sec.heading)}</h2>`,
    sec.intro ? `  <p>${rich(sec.intro, "strong")}</p>` : null,
    `</div>`,
  ].filter(Boolean).join("\n");
}

function productCards(c) {
  return visible(c).map((p) => {
    let art;
    if (p.image) {
      const alt = p.image.alt || `${p.name}, handmade by ${c.site.artist}`;
      art = `<div class="card-art card-photo${p.dark ? " photo-dark" : ""}"><img ${srcAttrs(p.image, "(min-width: 960px) 340px, (min-width: 640px) 45vw, 112px")} width="${p.image.w}" height="${p.image.h}" loading="lazy" alt="${esc(alt)}"${focusStyle(p.image)} /></div>`;
    } else {
      art = `<div class="card-art art-${p.art || "latkan"}" aria-hidden="true">${CARD_ART[p.art] || CARD_ART.feather}</div>`;
    }
    return [
      `<article class="card">`,
      `  ${art}`,
      `  <div class="card-body"><h3>${esc(p.name)}</h3><p>${esc(p.description)}</p>`,
      `    <button class="ask" type="button" data-item="${esc(p.name)}">${esc(c.whatsapp.askButton)}</button></div>`,
      `</article>`,
    ].join("\n");
  }).join("\n");
}

function galleryItems(c) {
  return c.gallery.map((g) =>
    `<button class="g-item reveal" type="button" data-full="${esc(g.src)}"><img ${srcAttrs(g, "(min-width: 1100px) 270px, (min-width: 960px) 25vw, (min-width: 640px) 32vw, 48vw")} width="${g.w}" height="${g.h}" loading="lazy" alt="${esc(g.alt)}" /></button>`
  ).join("\n");
}

function aboutPhoto(c) {
  const img = c.about.photo;
  return [
    `<figure class="polaroid about-photo reveal">`,
    `  <img ${srcAttrs(img, "(min-width: 960px) 300px, 240px")} width="${img.w}" height="${img.h}" loading="lazy" alt="${esc(img.alt)}"${focusStyle(img)} />`,
    img.caption ? `  <figcaption>${esc(img.caption)}</figcaption>` : null,
    `</figure>`,
  ].filter(Boolean).join("\n");
}

const aboutHead = (c) => `<p class="eyebrow reveal">${esc(c.sections.about.eyebrow)}</p>\n<h2 class="reveal">${rich(c.sections.about.heading)}</h2>`;
const aboutText = (c) => c.about.paragraphs.map((p) => `<p class="reveal">${esc(p)}</p>`).join("\n");

const VALUE_ICONS = [
  `<svg viewBox="0 0 40 132" width="12" height="28"><use href="#feather" fill="url(#gPink)"/></svg>`,
  `<svg viewBox="0 0 24 22" width="22" height="20"><use href="#heart" fill="#e07fa0"/></svg>`,
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#5fb7bd" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/></svg>`,
];
function aboutValues(c) {
  return [
    `<ul class="values">`,
    ...c.about.values.map((v, i) => `  <li class="reveal"><span aria-hidden="true">${VALUE_ICONS[i % VALUE_ICONS.length]}</span><div><strong>${esc(v.title)}</strong>${esc(v.text)}</div></li>`),
    `</ul>`,
    `<p class="signature reveal" aria-hidden="true">${esc(c.sections.about.signature)}</p>`,
  ].join("\n");
}

const processHead = (c) => sectionHead(c.sections.process);
function steps(c) {
  return [
    `<ol class="steps"${c.steps.length === 4 ? "" : ` style="--steps: ${c.steps.length}"`}>`,
    ...c.steps.map((s, i) => `  <li class="reveal"><span class="step-no">${i + 1}</span><div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div></li>`),
    `</ol>`,
  ].join("\n");
}

function orderHead(c) {
  const o = c.sections.order;
  return [
    `<p class="eyebrow">${esc(o.eyebrow)}</p>`,
    `<h2 class="script-title"><span>${esc(plain(o.heading))}</span></h2>`,
    `<p>${rich(o.intro, "strong")}</p>`,
  ].join("\n");
}

const orderItems = (c) => visible(c).map((p, i) =>
  `<label><input type="radio" name="item" value="${esc(p.name)}"${i ? "" : " checked"} /><span>${esc(p.label || p.name)}</span></label>`
).join("\n");

const orderButton = (c) => [
  `<button class="btn btn-wa btn-full" type="submit">`,
  `  <svg viewBox="0 0 32 32" width="20" height="20" fill="currentColor" aria-hidden="true"><use href="#wa-icon"/></svg>`,
  `  ${esc(c.sections.order.button)}`,
  `</button>`,
].join("\n");

const faqHead = (c) => sectionHead(c.sections.faq);
const faqItems = (c) => c.faq.map((f, i) =>
  `<details class="reveal"${i ? "" : " open"}><summary>${esc(f.q)}</summary><p>${esc(f.a).replace(/\n+/g, "<br />")}</p></details>`
).join("\n");

function contactHead(c) {
  const k = c.sections.contact;
  return [
    `<p class="eyebrow reveal">${esc(k.eyebrow)}</p>`,
    `<h2 class="reveal">${rich(k.heading)}</h2>`,
    `<p class="contact-note reveal">${rich(k.note, "strong")}</p>`,
  ].join("\n");
}

function footerThanks(c) {
  return [
    `<div class="thanks"><span>${esc(c.footer.thanks)}</span></div>`,
    c.footer.sub ? `<p class="thanks-sub">${esc(c.footer.sub)}</p>` : null,
  ].filter(Boolean).join("\n");
}

function footerLinks(c) {
  const sec = c.sections;
  const links = [
    `<a href="#collections">${esc(sec.collections.menu)}</a><a href="#custom">${esc(sec.order.menu)}</a><a href="#faq">${esc(sec.faq.menu)}</a>`,
    `<a href="${esc(c.site.googleProfile)}" target="_blank" rel="noopener">Google reviews</a>`,
  ];
  if (c.links.instagram) links.push(`<a href="${esc(c.links.instagram)}" target="_blank" rel="noopener">Instagram</a>`);
  if (c.links.facebook) links.push(`<a href="${esc(c.links.facebook)}" target="_blank" rel="noopener">Facebook</a>`);
  return links.join("\n");
}

const footerCopy = (c) => esc([c.site.name + ".", c.footer.copy].filter(Boolean).join(" "));

const generalLink = (c) => waLink(c.site.whatsapp, c.whatsapp.general);
function waFloat(c) {
  const href = esc(generalLink(c));
  return [
    `<a class="wa-bubble js-wa" id="waBubble" href="${href}" target="_blank" rel="noopener" tabindex="-1">${rich(c.whatsapp.bubble, "b")}</a>`,
    `<a class="wa-float js-wa" href="${href}" target="_blank" rel="noopener" aria-label="Chat with ${esc(c.site.artist.split(" ")[0])} on WhatsApp">`,
    `  <svg viewBox="0 0 32 32" width="30" height="30" fill="#fff" aria-hidden="true"><use href="#wa-icon"/></svg>`,
    `</a>`,
  ].join("\n");
}

/** Settings for script.js: the WhatsApp number and messages. JSON is never run as a script. */
function siteConfig(c) {
  const w = c.whatsapp;
  const data = {
    whatsapp: c.site.whatsapp,
    messages: { general: w.general, item: w.item, orderGreeting: w.orderGreeting, orderIntro: w.orderIntro, orderOutro: w.orderOutro, orderThanks: w.orderThanks },
  };
  return `<script type="application/json" id="siteConfig">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

function jsonLd(c) {
  const s = c.site, t = seoTexts(c), id = (frag) => `${s.url}/#${frag}`;
  const products = visible(c);
  const images = [abs(s, c.seo.shareImage.src)];
  for (const img of [c.hero[0], ...products.map((p) => p.image), ...c.gallery]) {
    if (img && !images.includes(abs(s, img.src)) && images.length < 12) images.push(abs(s, img.src));
  }
  const sameAs = [s.googleProfile, s.maps, c.links.instagram, c.links.facebook].filter(Boolean);
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["LocalBusiness", "Store"],
        "@id": id("business"),
        name: s.name,
        alternateName: `${s.name} by ${s.artist}`,
        slogan: c.banner.slogan,
        description: t.businessDescription,
        url: `${s.url}/`,
        image: images,
        logo: abs(s, s.logo),
        telephone: s.phone,
        founder: { "@id": id("megha") },
        address: { "@type": "PostalAddress", addressLocality: s.city, addressRegion: s.region, addressCountry: s.country },
        geo: { "@type": "GeoCoordinates", latitude: s.geo.lat, longitude: s.geo.lng },
        hasMap: s.maps,
        areaServed: [
          { "@type": "City", name: s.city },
          { "@type": "State", name: s.region },
          { "@type": "Country", name: "India" },
        ],
        sameAs,
        contactPoint: { "@type": "ContactPoint", telephone: s.phone, contactType: "customer service", availableLanguage: ["English", "Hindi", "Gujarati"] },
        knowsAbout: [...products.map((p) => p.name), "Handicraft"],
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: "Handmade collections",
          itemListElement: products.map((p) => ({
            "@type": "Offer",
            itemOffered: { "@type": "Product", name: p.name, description: p.description, ...(p.image ? { image: abs(s, p.image.src) } : {}) },
          })),
        },
      },
      {
        "@type": "Person",
        "@id": id("megha"),
        name: s.artist,
        alternateName: [s.artist.split(" ")[0], `${s.artist} ${s.name}`],
        url: `${s.url}/#about`,
        jobTitle: "Artist and founder",
        description: c.about.bio,
        knowsAbout: c.about.knowsAbout,
        sameAs: [s.googleProfile, c.links.instagram].filter(Boolean),
        worksFor: { "@id": id("business") },
        homeLocation: { "@type": "City", name: s.city },
      },
      {
        "@type": "WebSite",
        "@id": id("website"),
        url: `${s.url}/`,
        name: s.name,
        alternateName: s.alternateNames,
        inLanguage: "en-IN",
        publisher: { "@id": id("business") },
      },
      {
        "@type": "FAQPage",
        "@id": id("faq"),
        mainEntity: c.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };
  // "</" can never appear inside the script element
  return `<script type="application/ld+json">\n${pretty(data).replace(/<\//g, "<\\/")}\n</script>`;
}

/** JSON with short objects and lists kept on one line, so the page source stays readable. */
function pretty(v, ind = "") {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  const isArr = Array.isArray(v);
  const parts = isArr
    ? v.map((x) => pretty(x, ind + "  "))
    : Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${pretty(x, ind + "  ")}`);
  if (!parts.length) return isArr ? "[]" : "{}";
  const flat = isArr ? `[${parts.join(", ")}]` : `{ ${parts.join(", ")} }`;
  if (!flat.includes("\n") && flat.length + ind.length <= 120) return flat;
  const lines = parts.map((p) => `${ind}  ${p}`).join(",\n");
  return isArr ? `[\n${lines}\n${ind}]` : `{\n${lines}\n${ind}}`;
}

const REGIONS = {
  seo: seoTags,
  share: shareTags,
  "hero-preload": heroPreload,
  jsonld: jsonLd,
  nav: navLinks,
  "banner-text": bannerText,
  instagram: instagramButton,
  "hero-photos": heroPhotos,
  "scroll-hint": scrollHint,
  "collections-head": (c) => sectionHead(c.sections.collections),
  products: productCards,
  "gallery-head": (c) => sectionHead(c.sections.gallery),
  gallery: galleryItems,
  "about-photo": aboutPhoto,
  "about-head": aboutHead,
  "about-text": aboutText,
  "about-values": aboutValues,
  "process-head": processHead,
  steps,
  "order-head": orderHead,
  "order-items": orderItems,
  "order-button": orderButton,
  "faq-head": faqHead,
  faq: faqItems,
  "contact-head": contactHead,
  "footer-thanks": footerThanks,
  "footer-links": footerLinks,
  "footer-copy": footerCopy,
  "wa-float": waFloat,
  config: siteConfig,
};

function replaceRegion(html, name, inner) {
  const re = new RegExp(`([ \\t]*)<!-- cms:${name} -->[\\s\\S]*?<!-- /cms:${name} -->`);
  const m = html.match(re);
  if (!m) throw new Error(`The page is missing the <!-- cms:${name} --> markers`);
  const pad = m[1];
  const body = inner.split("\n").map((l) => (l ? pad + l : l)).join("\n");
  return html.replace(re, () => `${pad}<!-- cms:${name} -->\n${body}\n${pad}<!-- /cms:${name} -->`);
}

/** Every WhatsApp link written into a page (used when JavaScript is off) carries the current first message. */
const WA_LINK = /https:\/\/wa\.me\/\d+\?text=[^"\s<>]*/g;
const updateWaLinks = (html, c) => html.replace(WA_LINK, () => esc(generalLink(c)));

export function renderIndex(html, content) {
  let out = html;
  for (const [name, fn] of Object.entries(REGIONS)) out = replaceRegion(out, name, fn(content));
  return updateWaLinks(out, content);
}

export const render404 = (html, content) => updateWaLinks(html, content);

/* ---------- sitemap.xml ---------- */
export function renderSitemap(content, isoDate) {
  const s = content.site;
  const images = [];
  for (const img of [content.seo.shareImage, ...content.hero, ...visible(content).map((p) => p.image), ...content.gallery, content.about.photo]) {
    if (img && !images.includes(img.src)) images.push(img.src);
  }
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">`,
    `  <url>`,
    `    <loc>${esc(s.url)}/</loc>`,
    `    <lastmod>${isoDate}</lastmod>`,
    ...images.map((src) => `    <image:image><image:loc>${esc(abs(s, src))}</image:loc></image:image>`),
    `  </url>`,
    `</urlset>`,
    ``,
  ].join("\n");
}

/* ---------- llms.txt (plain summary for AI assistants) ---------- */
export function renderLlms(content) {
  const s = content.site, l = content.links;
  const lines = [
    `# ${s.name}`,
    ``,
    `> ${s.name} is a small handmade-craft business in ${s.city}, ${s.region}, India, run by artist ${s.artist}. Every piece is handmade to order. Motto: "${content.banner.slogan}".`,
    ``,
    `## About the artist`,
    `- ${content.about.bio}`,
    ``,
    `## What she makes`,
    ...visible(content).map((p) => `- ${p.name}: ${p.description}`),
    ``,
    `## How to order`,
    `- WhatsApp or phone: ${s.phoneDisplay} (https://wa.me/${s.whatsapp})`,
    ...content.steps.map((st, i) => `- Step ${i + 1}, ${st.title}: ${st.text}`),
    `- Prices depend on size, design and quantity, so they are given on request.`,
    ``,
    `## Questions`,
    ...content.faq.flatMap((f) => [`- **${f.q}** ${f.a.replace(/\s*\n+\s*/g, " ")}`]),
    ``,
    `## Location`,
    `- ${s.city}, ${s.region}, India`,
    `- Google Maps: ${s.maps}`,
    `- Google Business Profile and reviews: ${s.googleProfile}`,
    ``,
    `## Links`,
    `- Website: ${s.url}/`,
    ...(l.instagram ? [`- Instagram: ${l.instagram}`] : []),
    ...(l.facebook ? [`- Facebook: ${l.facebook}`] : []),
    ``,
  ];
  return lines.join("\n");
}

/** Builds every generated file from the content. `pages` holds the current index.html and 404.html. */
export function renderAll(pages, content, isoDate = new Date().toISOString().slice(0, 10)) {
  const out = {
    "index.html": renderIndex(pages.index, content),
    "sitemap.xml": renderSitemap(content, isoDate),
    "llms.txt": renderLlms(content),
  };
  if (pages.notFound) out["404.html"] = render404(pages.notFound, content);
  return out;
}
