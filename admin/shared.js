/* =========================================================
   Shared by the website editor (in the browser) and the page builder (api/_lib/render.js),
   so the automatic Google and link-preview texts are the same in both places.
   No dependencies.
   ========================================================= */

/* ---------- recommended texts (also used when a part of the content is missing) ---------- */
export const DEFAULT_WHATSAPP = {
  general: "Hello Megha, I came across your handicrafts and would love to see more designs. Thank you.",
  item: "Hello Megha, I am interested in your *{item}*. Could you please share the designs, prices and time needed? Thank you.",
  orderGreeting: "Hello Megha,",
  orderIntro: "I would like to place a custom order.",
  orderOutro: "Please let me know the price and timeline.",
  orderThanks: "Thank you.",
  bubble: "Hello! Looking for something handmade? *Chat with Megha*",
  askButton: "Ask on WhatsApp",
};

export const DEFAULT_SECTIONS = {
  collections: { menu: "Collections", eyebrow: "Collections", heading: "Handmade *with love*", intro: "Tap *Ask on WhatsApp* on any piece. Prices and sizes are shared there, because every order is made for you." },
  gallery: { menu: "Gallery", eyebrow: "Gallery", heading: "From Megha's *worktable*", intro: "Tap a photo to see it bigger, then swipe for the next one." },
  about: { menu: "About Megha", eyebrow: "Meet the artist", heading: "Hi, I'm *Megha*", signature: "Megha" },
  process: { eyebrow: "How to order", heading: "Four *simple* steps" },
  order: { menu: "Custom order", eyebrow: "Custom order", heading: "Order", intro: "Fill this in and WhatsApp opens with your request ready to send. No sign-up and no payment now.", button: "Send on WhatsApp" },
  faq: { menu: "Questions", eyebrow: "Questions", heading: "Frequently asked *questions*" },
  contact: { menu: "Contact", eyebrow: "Contact", heading: "Order Your Handicraft, *Ahmedabad*", note: "Orders by WhatsApp or phone. Pick-up by arrangement." },
};

/* Which texts each section has, with the longest each may be. Also drives the editor's "Titles" box. */
export const SECTION_FIELDS = {
  collections: { menu: 24, eyebrow: 40, heading: 80, intro: 300 },
  gallery: { menu: 24, eyebrow: 40, heading: 80, intro: 300 },
  about: { menu: 24, eyebrow: 40, heading: 80, signature: 30 },
  process: { eyebrow: 40, heading: 80 },
  order: { menu: 24, eyebrow: 40, heading: 20, intro: 300, button: 30 },
  faq: { menu: 24, eyebrow: 40, heading: 80 },
  contact: { menu: 24, eyebrow: 40, heading: 80, note: 200 },
};

export const DEFAULT_CARD = {
  style: "card",
  script: "Good things are handmade",
  strip: ["Dream catchers", "Keychains", "Mobile covers"],
  tagline: "Handmade in Ahmedabad · Order on WhatsApp",
  photos: [
    { src: "assets/photos/glass-urli.webp", caption: "Glass art" },
    { src: "assets/photos/gallery/dreamcatcher-wicker-rose.webp", caption: "Wall hanging" },
  ],
  photo: { src: "", x: 0, y: 0, zoom: 1, showName: true },
};

/* ---------- text helpers ---------- */
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** *stars* around words make them stand out: pink script in headings, bold in other text. Everything else is escaped. */
export const rich = (s, tag = "em") => esc(s).replace(/\*([^*\n]+)\*/g, `<${tag}>$1</${tag}>`);
/** The same text without the stars, for Google, link previews and screen readers. */
export const plain = (s) => String(s ?? "").replace(/\*([^*\n]+)\*/g, "$1");

export const visibleProducts = (c) => (c.products || []).filter((p) => !p.hidden);

// words that keep their capital letter inside a sentence
const PROPER = /^(Lippan|Kutch|Kutchi|Ahmedabad|Gujarat|Gujarati|India|Indian|Megha|Diwali|Rakhi|Navratri|Holi|Ganesh|Ganpati|Krishna|Radha|Shiva|Om|Christmas|Eid)$/;
export const lowerName = (s) =>
  String(s).split(/(\s+)/).map((w) => (PROPER.test(w) || (w.length > 1 && /[A-Z]/.test(w) && w === w.toUpperCase()) ? w : w.toLowerCase())).join("");

export const joinList = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
const phrase = (names, n) => (n >= names.length ? joinList(names) : `${names.slice(0, n).join(", ")} and more`);
/** The longest sentence that still fits in `max` characters, naming as many products as possible. */
function fit(names, make, max) {
  for (let n = names.length; n > 1; n--) {
    const t = make(phrase(names, n));
    if (t.length <= max) return t;
  }
  return make(phrase(names, 1));
}

/* ---------- automatic Google and link-preview texts ---------- */
/** What the website uses when a Google or link-preview text is left on "automatic".
    Built from the business details and the products that are shown, so it stays right when products change. */
export function autoTexts(c) {
  const s = c.site;
  const products = visibleProducts(c);
  const names = products.map((p) => lowerName(p.name));
  if (!names.length) names.push("gifts");
  const first = products[0]?.name || "Gifts";
  const keywords = [];
  const seen = new Set();
  const add = (k) => { const t = String(k || "").trim(); if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); keywords.push(t); } };
  [s.name, s.artist, ...names, `handicraft ${s.city}`, `handmade gifts ${s.city}`, ...(c.seo?.keywords || [])].forEach(add);
  return {
    title: /gift/i.test(first)
      ? `${s.name} by ${s.artist} | Handmade ${first}, ${s.city}`
      : `${s.name} by ${s.artist} | Handmade ${first} & Gifts, ${s.city}`,
    description: fit(names, (list) => `${s.name} by artist ${s.artist}, ${s.city}. Handmade ${list}, made to order. Order on WhatsApp.`, 160),
    shareTitle: s.name,
    shareDescription: fit(names, (list) => `Handmade ${list}, made to order by artist ${s.artist} in ${s.city}.`, 155),
    businessDescription: `Handmade ${joinList(names)}, made to order by artist ${s.artist} in ${s.city}, ${s.region}.`,
    shareAlt: `${s.name}: handmade ${names.slice(0, 3).join(", ")} and more by ${s.artist}, ${s.city}`,
    keywords: keywords.slice(0, 40),
  };
}

/** The Google and link-preview texts the website really uses: the owner's own text where there is one, otherwise automatic. */
export function seoTexts(c) {
  const a = autoTexts(c);
  const o = c.seo || {};
  return {
    title: o.title || a.title,
    description: o.description || a.description,
    shareTitle: o.shareTitle || a.shareTitle,
    shareDescription: o.shareDescription || a.shareDescription,
    businessDescription: o.businessDescription || a.businessDescription,
    shareAlt: o.shareImage?.alt || a.shareAlt,
    keywords: a.keywords,
  };
}

/* ---------- WhatsApp ---------- */
export const waLink = (number, text) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
export const itemMessage = (template, item) => String(template).split("{item}").join(item);
/** The custom order message, built the same way as on the website (one field per line). */
export function orderMessage(m, f) {
  const lines = [m.orderGreeting, ""];
  if (m.orderIntro) lines.push(m.orderIntro, "");
  lines.push(`*Name:* ${f.name}`, `*Item:* ${f.item}`, `*Quantity:* ${f.qty}`);
  if (f.date) lines.push(`*Needed by:* ${f.date}`);
  if (f.notes) lines.push(`*Details:* ${f.notes}`);
  lines.push("");
  if (m.orderOutro) lines.push(m.orderOutro, "");
  lines.push(m.orderThanks);
  return lines.join("\n");
}

/* ---------- Instagram ---------- */
// first parts of Instagram links that are not a profile page
const NOT_PROFILE = /^(p|reel|reels|tv|stories|explore|accounts|direct|share)$/i;
/** Turns whatever is pasted (a link from the Instagram app, "instagram.com/name", "@name" or "name")
    into a clean link to the profile page: https://www.instagram.com/name/
    Returns "" for nothing, or null if it is not a link to an Instagram profile. */
export function instagramUrl(input) {
  const s = String(input ?? "").trim();
  if (!s) return "";
  let name;
  const link = s.match(/^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([^?#]*)/i);
  if (link) {
    const parts = link[1].split("/").filter(Boolean);
    if (parts.length !== 1 || NOT_PROFILE.test(parts[0])) return null;
    name = parts[0];
  } else {
    const handle = s.match(/^@?([A-Za-z0-9._]+)$/);
    if (!handle || /\.(com|in|net|org)$/i.test(handle[1])) return null;
    name = handle[1];
  }
  if (!/^[A-Za-z0-9._]{1,30}$/.test(name) || /^\.|\.$|\.\./.test(name)) return null;
  return `https://www.instagram.com/${name}/`;
}
