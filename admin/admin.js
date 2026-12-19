/* =========================================================
   Website editor for Order Your Handicraft
   Megha signs in with a password, changes photos and text, and presses Publish.
   Publishing saves one new version of the website; it is live about a minute later.
   The sections follow the website from top to bottom. On a phone she sees the list of sections first,
   opens one, and goes back with the phone's Back button or "‹ All sections".
   ========================================================= */
import {
  DEFAULT_WHATSAPP, DEFAULT_SECTIONS, SECTION_FIELDS, DEFAULT_CARD,
  autoTexts, seoTexts, rich, plain, itemMessage, orderMessage, waLink, visibleProducts, instagramUrl,
} from "./shared.js";
import { W, H, drawCard, loadFonts, cardJpeg } from "./card.js";
import { prepareUpload, toBase64, downloadPhoto, downloadZip, loadFile, loadUrl, slug } from "./photos.js";

const $ = (sel, root = document) => root.querySelector(sel);
const panel = $("#panel");
const bar = $("#bar");
const statusEl = $("#status");
const publishBtn = $("#publish");
const discardBtn = $("#discard");

const EDITABLE = ["links", "banner", "hero", "sections", "products", "gallery", "about", "steps", "faq", "footer", "whatsapp", "seo"];

const S = {
  content: null,   // the whole content/site.json
  version: null,   // which saved version we started from
  saved: "",       // what was last saved, to know if anything changed
  uploads: [],     // photos uploaded since the last publish: { path, sha }
  pending: 0,      // photos still uploading
  storage: "github",
  tab: "banner",   // the section being edited
  home: true,      // on a phone: showing the list of sections
  open: new Set(), // folds she opened, so they stay open when the page is redrawn
  base: null,      // the published content, to mark sections with changes
  busy: false,
  designer: null,  // the link preview being made, while its panel is open
};
const meta = new WeakMap(); // per photo, only in this browser: { preview, state, message }
const m = (obj) => { if (!meta.has(obj)) meta.set(obj, {}); return meta.get(obj); };

/* ---------- tiny DOM helper ---------- */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "value") el.value = v;
    else if (k === "html") el.innerHTML = v; // only ever given text that went through rich(), which escapes it
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3600);
}

/* ---------- talking to the server ---------- */
async function api(path, { method = "GET", body } = {}) {
  const r = await fetch(`/api/${path}`, {
    method,
    headers: { "X-Requested-With": "oyh-editor", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  let data = {};
  try { data = await r.json(); } catch { /* not JSON */ }
  if (r.status === 401 && path !== "login") { showLogin("You were signed out. Please sign in again."); }
  if (!r.ok) throw Object.assign(new Error(data.error || "Something went wrong. Please check your internet and try again."), { status: r.status, data });
  return data;
}

/* ---------- sign in / out ---------- */
function showLogin(message = "") {
  $("#editor").hidden = true;
  $("#login").hidden = false;
  $("#loginError").textContent = message;
  $("#loginForm").password.focus();
}

let lockTimer = null;
/** After too many wrong passwords the server locks sign-in for a while; show until when, and keep the form off. */
function lockLogin(seconds) {
  const form = $("#loginForm");
  const until = new Date(Date.now() + seconds * 1000);
  const time = until.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  $("#loginError").textContent = `Too many wrong passwords. For safety, sign-in is locked for now. Please try again after ${time}.`;
  form.password.disabled = true;
  form.querySelector("button[type=submit]").disabled = true;
  clearTimeout(lockTimer);
  lockTimer = setTimeout(() => {
    lockTimer = null;
    form.password.disabled = false;
    form.querySelector("button[type=submit]").disabled = false;
    $("#loginError").textContent = "You can try again now.";
    form.password.focus();
  }, seconds * 1000 + 500);
}

// "Show" lets her check the password she typed on a small keyboard
$("#pwToggle").addEventListener("click", (e) => {
  const input = $("#loginForm").password;
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  e.currentTarget.textContent = show ? "Hide" : "Show";
  e.currentTarget.setAttribute("aria-pressed", String(show));
  input.focus();
});

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector("button[type=submit]");
  btn.disabled = true;
  $("#loginError").textContent = "";
  try {
    await api("login", { method: "POST", body: { password: e.target.password.value } });
    e.target.reset();
    e.target.password.type = "password";
    $("#pwToggle").textContent = "Show";
    await loadContent();
  } catch (err) {
    if (err.status === 429 && err.data?.retryAfter) {
      e.target.password.value = "";
      lockLogin(err.data.retryAfter);
    } else {
      $("#loginError").textContent = err.message;
      e.target.password.select();
    }
  } finally {
    if (!lockTimer) btn.disabled = false;
  }
});

async function signOut() {
  if (isDirty() && !confirm("You have changes that are not published yet. Sign out and lose them?")) return;
  await api("login", { method: "DELETE" }).catch(() => {});
  dropDraft();
  S.content = null;
  showLogin();
}

/* ---------- loading and state ---------- */
const editable = () => Object.fromEntries(EDITABLE.map((k) => [k, S.content[k]]));
const isDirty = () => !!S.content && JSON.stringify(editable()) !== S.saved;

/** Fills in anything an older content file does not have yet, with the texts the website already shows. */
function withDefaults(c) {
  c.links ||= { instagram: "", facebook: "" };
  c.banner ||= { slogan: "Good things are handmade", subtitle: "", strip: [], scrollHint: "See her work" };
  c.sections ||= {};
  for (const [k, v] of Object.entries(DEFAULT_SECTIONS)) c.sections[k] = { ...v, ...c.sections[k] };
  c.about.values ||= [{ title: "", text: "" }, { title: "", text: "" }, { title: "", text: "" }];
  c.about.bio ??= "";
  c.about.knowsAbout ||= [];
  c.steps ||= [];
  c.footer ||= { thanks: "Thank You!", sub: "Appreciating your visit", copy: "All pieces handmade." };
  c.whatsapp = { ...DEFAULT_WHATSAPP, ...c.whatsapp };
  c.seo ||= {};
  c.seo.keywords ||= [];
  c.seo.card = { ...structuredClone(DEFAULT_CARD), ...c.seo.card };
  for (const k of ["title", "description", "shareTitle", "shareDescription", "businessDescription", "googleVerification", "bingVerification"]) c.seo[k] ??= "";
  return c;
}

/* Unpublished changes are kept on this phone, so a refresh, a phone call or a closed tab does not lose them.
   Photos she uploaded are already stored online until she publishes; only their list is kept here. */
const DRAFT_KEY = "oyh-editor-draft";
let draftTimer = null;
function writeDraft() {
  draftTimer = null;
  try {
    if (!S.content || !isDirty()) localStorage.removeItem(DRAFT_KEY);
    else localStorage.setItem(DRAFT_KEY, JSON.stringify({ version: S.version, content: editable(), uploads: S.uploads, at: Date.now() }));
    S.noDraft = false;
  } catch { S.noDraft = true; } // private mode or full storage: the editor still works, and warns before the page closes
}
function saveDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(writeDraft, 400);
}
// the last letters typed are saved too when she switches app or the page closes
const flushDraft = () => { if (draftTimer) { clearTimeout(draftTimer); writeDraft(); } };
window.addEventListener("pagehide", flushDraft);
document.addEventListener("visibilitychange", () => { if (document.hidden) flushDraft(); });
function dropDraft() {
  clearTimeout(draftTimer);
  draftTimer = null;
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
}
function readDraft() {
  try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch { return null; }
}

async function loadContent({ keepDraft = true } = {}) {
  const data = await api("content");
  S.content = withDefaults(data.content);
  S.version = data.version;
  S.storage = data.storage;
  S.saved = JSON.stringify(editable());
  S.base = JSON.parse(S.saved);
  S.uploads = [];
  S.designer = null;
  const draft = keepDraft ? readDraft() : null;
  if (draft?.content && draft.version === S.version) {
    Object.assign(S.content, draft.content);
    withDefaults(S.content);
    S.uploads = Array.isArray(draft.uploads) ? draft.uploads : [];
    if (isDirty()) setTimeout(() => toast("Your unpublished changes are back. Tap Publish when you are ready."), 400);
  } else if (draft?.content) {
    dropDraft();
    setTimeout(() => toast("The website was updated since your last visit, so your unpublished changes from before were removed."), 400);
  } else if (!keepDraft) dropDraft();
  $("#login").hidden = true;
  $("#editor").hidden = false;
  show();
  setStatus();
}

/* ---------- the bar at the bottom ---------- */
function setStatus(text, kind = "") {
  const dirty = isDirty();
  bar.className = `publish-bar ${kind || (dirty ? "dirty" : "")}`;
  statusEl.textContent = text || (S.pending
    ? `Uploading ${S.pending} photo${S.pending > 1 ? "s" : ""}…`
    : dirty ? "Not published yet" : "All published ✓");
  publishBtn.disabled = S.busy || !dirty || S.pending > 0;
  discardBtn.disabled = S.busy || !dirty;
  markChanged();
  saveDraft();
}
const changed = () => setStatus();

window.addEventListener("beforeunload", (e) => {
  // a photo still uploading would be lost; other changes are kept on the phone (unless the browser does not allow it)
  if (S.pending || (S.noDraft && isDirty())) { e.preventDefault(); e.returnValue = ""; }
});

// the page leaves room for the bar, whatever its height (long messages wrap onto more lines)
new ResizeObserver(() => document.documentElement.style.setProperty("--bar", `${bar.offsetHeight}px`)).observe(bar);

/* While she types on a phone, the keyboard takes half the screen: the bar steps aside and comes back when the keyboard closes. */
const narrow = matchMedia("(max-width: 899px)");
const vv = window.visualViewport;
const viewHeight = () => (vv ? vv.height * vv.scale : window.innerHeight);
let fullHeight = viewHeight();
const isTextBox = (el) => !!el?.matches?.("textarea, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=button])");
function checkTyping() {
  const typingBox = isTextBox(document.activeElement);
  if (!typingBox) fullHeight = viewHeight();
  document.body.classList.toggle("typing", narrow.matches && typingBox && viewHeight() < fullHeight - 120);
}
document.addEventListener("focusin", () => setTimeout(checkTyping, 350));
document.addEventListener("focusout", () => setTimeout(checkTyping, 60));
vv?.addEventListener("resize", checkTyping);
window.addEventListener("resize", checkTyping);

/* ---------- sections (in the same order as the website) ---------- */
const TABS = [
  ["banner", "Banner", "Top of the page: words, photos, Instagram button", () => bannerView()],
  ["collections", "Collections", "Your products", () => collectionsView()],
  ["gallery", "Gallery", "Photos of your work", () => galleryView()],
  ["about", "Meet the artist", "Your photo and your story", () => aboutView()],
  ["order", "How to order", "The steps and the custom order form", () => orderView()],
  ["faq", "Questions", "Questions and answers", () => faqView()],
  ["contact", "Contact", "Social pages and the footer", () => contactView()],
  ["whatsapp", "WhatsApp messages", "The messages customers send you", () => whatsappView()],
  ["preview", "Link preview & Google", "The picture when your link is shared, and Google", () => previewView()],
];
const isTab = (id) => TABS.some(([t]) => t === id);
/** Which saved content each section shows, to mark the sections with unpublished changes. */
const TAB_KEYS = {
  banner: ["banner", "hero", "links.instagram"],
  collections: ["products", "sections.collections"],
  gallery: ["gallery", "sections.gallery"],
  about: ["about", "sections.about"],
  order: ["steps", "sections.process", "sections.order"],
  faq: ["faq", "sections.faq"],
  contact: ["links", "footer", "sections.contact"],
  whatsapp: ["whatsapp"],
  preview: ["seo"],
};
const pick = (obj, path) => path.split(".").reduce((x, k) => x?.[k], obj);
const tabChanged = (id) => TAB_KEYS[id].some((p) => JSON.stringify(pick(S.content, p)) !== JSON.stringify(pick(S.base, p)));

const editorEl = $("#editor");
const homeEl = $("#home");
const sectionRow = ([id, label, about]) => h("button", { class: "row", type: "button", "data-tab": id, onclick: () => openTab(id) },
  h("span", { class: "row-text" }, h("strong", {}, label), h("small", {}, about)),
  h("span", { class: "badge" }, "Changed"),
  h("span", { class: "chev", "aria-hidden": "true" }, "›"));
homeEl.replaceChildren(
  h("h2", { class: "home-title" }, "What would you like to change?"),
  h("p", { class: "home-group" }, "Your website, from top to bottom"),
  h("div", { class: "rows" }, TABS.slice(0, 7).map(sectionRow)),
  h("p", { class: "home-group" }, "Sharing"),
  h("div", { class: "rows" }, TABS.slice(7).map(sectionRow)),
  h("div", { class: "home-foot" },
    h("button", { class: "btn ghost small", type: "button", onclick: () => signOut() }, "Sign out"),
  ),
);

function markChanged() {
  if (!S.content) return;
  homeEl.querySelectorAll(".row").forEach((row) => {
    row.classList.toggle("changed", tabChanged(row.dataset.tab));
    if (row.dataset.tab === S.tab) row.setAttribute("aria-current", "page"); else row.removeAttribute("aria-current");
  });
}

/** On a phone, opening a section adds a step to the history, so the phone's Back button returns to the list. */
function openTab(id) {
  if (!isTab(id)) id = "banner";
  const fromHome = S.home && narrow.matches; // on a computer the list stays on the left, so no extra step
  S.tab = id;
  S.home = false;
  if (fromHome) history.pushState({ fromHome: true }, "", `#${id}`);
  else history.replaceState(history.state, "", `#${id}`);
  show();
  panel.focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
}
function goHome() {
  if (history.state?.fromHome) return history.back(); // the popstate below shows the list
  history.replaceState(null, "", location.pathname + location.search);
  S.home = true;
  show();
  window.scrollTo({ top: 0 });
}
window.addEventListener("popstate", () => {
  const id = location.hash.slice(1);
  if (isTab(id)) { S.tab = id; S.home = false; } else S.home = true;
  show();
  window.scrollTo({ top: 0 });
});
$("#back").addEventListener("click", goHome);

S.tab = isTab(location.hash.slice(1)) ? location.hash.slice(1) : "banner";
S.home = !isTab(location.hash.slice(1));

function show() {
  editorEl.classList.toggle("at-home", S.home);
  render();
  markChanged();
}

function render() {
  const view = TABS.find(([t]) => t === S.tab) || TABS[0];
  panel.replaceChildren(view[3]());
}

/* ---------- photos: upload ---------- */
async function uploadPhoto(file, name) {
  const p = await prepareUpload(file);
  const r = await api("upload", { method: "POST", body: { name, files: p.files } });
  for (const f of r.files) S.uploads.push({ path: f.path, sha: f.sha });
  const lg = r.files.find((f) => f.variant === "large");
  const sm = r.files.find((f) => f.variant === "small");
  const out = { src: lg.path, w: p.w, h: p.h };
  if (sm && p.small) out.small = { src: sm.path, w: p.small.w };
  return out;
}

/** Uploads one photo into `target` (an image object), showing progress on its thumbnail.
    `show` draws the page once at the start; afterwards only the thumbnail is refreshed, so typing is not interrupted. */
async function uploadInto(target, file, name, show) {
  const info = m(target);
  if (info.preview) URL.revokeObjectURL(info.preview);
  info.preview = URL.createObjectURL(file);
  info.state = "loading";
  info.message = "Uploading…";
  S.pending++;
  changed();
  show?.();
  try {
    const img = await uploadPhoto(file, name);
    delete target.small;
    Object.assign(target, img);
    info.state = "";
  } catch (err) {
    info.state = "error";
    info.message = "Upload failed";
    toast(err.message);
  } finally {
    S.pending--;
    const old = info.el;
    if (old?.isConnected) old.replaceWith(thumb(target, info.opts));
    changed();
  }
}

/* ---------- photos: show and download ---------- */
const FOCUS_POS = { center: "50% 50%", top: "50% 0%", bottom: "50% 100%", left: "0% 50%", right: "100% 50%" };
const photoUrl = (img, small = false) => m(img).preview || (img?.src ? `/${small && img.small ? img.small.src : img.src}` : "");

function thumb(img, opts = {}) {
  const info = img ? m(img) : {};
  if (img) info.opts = opts;
  const src = img ? photoUrl(img, true) : "";
  const el = h("div", { class: `thumb ${info.state || ""}`, style: opts.ratio ? { aspectRatio: opts.ratio } : null },
    src ? h("img", {
      src, alt: "", loading: "lazy",
      style: { objectPosition: FOCUS_POS[img.focus] || FOCUS_POS.center },
      onerror: (e) => e.target.replaceWith(h("span", { class: "ph" }, "New photo: shows after the website updates")),
    }) : h("span", { class: "ph" }, opts.empty || "No photo"),
    info.state ? h("span", { class: "state" }, info.message) : null,
  );
  if (img) info.el = el;
  return el;
}

function miniThumb(img, empty = "No photo") {
  const src = img ? photoUrl(img, true) : "";
  return h("span", { class: "mini-thumb", "aria-hidden": "true" },
    src ? h("img", { src, alt: "", loading: "lazy", style: { objectPosition: FOCUS_POS[img.focus] || FOCUS_POS.center }, onerror: (e) => e.target.replaceWith(h("span", {}, "New")) }) : h("span", {}, empty));
}

function downloadButton(img, name) {
  return h("button", {
    class: "btn small ghost", type: "button", title: "Save this photo on your phone or computer",
    onclick: async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try { await downloadPhoto(photoUrl(img), name); }
      catch { toast("This photo can be downloaded after the website updates (about a minute after you publish)."); }
      finally { b.disabled = false; }
    },
  }, "⤓ Download");
}

/** Every photo on the website, for “Download all” and for choosing photos for the link preview. */
function allPhotos() {
  const c = S.content;
  const out = [];
  const seen = new Set();
  const add = (img, name, group) => { if (!img?.src || seen.has(img.src)) return; seen.add(img.src); out.push({ img, name, group }); };
  c.hero.forEach((img, i) => add(img, `banner-${i + 1}-${img.caption || img.alt}`, "Banner"));
  c.products.forEach((p) => add(p.image, `collections-${p.name}`, "Collections"));
  c.gallery.forEach((g, i) => add(g, `gallery-${String(i + 1).padStart(2, "0")}-${g.alt}`, "Gallery"));
  add(c.about.photo, `meet-the-artist-${c.about.photo.caption || "photo"}`, "Meet the artist");
  return out;
}

async function downloadEverything(btn) {
  const items = [...allPhotos(), { img: S.content.seo.shareImage, name: "link-preview" }]
    .filter((x) => x.img?.src).map((x) => ({ url: photoUrl(x.img), name: x.name }));
  btn.disabled = true;
  try {
    const r = await downloadZip(items, `${slug(S.content.site.name)}-photos.zip`, (d, t) => setStatus(`Preparing photos for download… ${d} of ${t}`));
    setStatus(r.failed.length ? `Downloaded ${r.saved} photos. ${r.failed.length} new photo(s) can be downloaded after the website updates.` : `Downloaded all ${r.saved} photos in one ZIP file.`, "done");
  } catch {
    setStatus("The photos could not be downloaded. Please check your internet and try again.", "fail");
  } finally {
    btn.disabled = false;
  }
}

/* ---------- shared bits ---------- */
// text boxes grow with the text, so nothing is hidden on a small screen
function grow(el) {
  if (el.tagName !== "TEXTAREA") return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + 3}px`;
}

/** A labelled text box. Options: multiline, hint, rows, type, placeholder, max, required, preview ("em" | "strong" | "script"), ideal [min, max]. */
function field(label, value, onInput, opts = {}) {
  const { multiline = false, hint = "", rows = 3, type = "text", placeholder = "", max, required = false, preview, ideal, disabled = false } = opts;
  const input = multiline
    ? h("textarea", { rows, placeholder, maxlength: max, value, disabled })
    : h("input", { type, placeholder, maxlength: max, value, autocomplete: "off", disabled });
  if (required) input.dataset.req = "1";
  const pv = preview ? h("span", { class: `pv pv-${preview}`, "aria-hidden": "true" }) : null;
  const count = ideal || max ? h("small", { class: "count" }) : null;
  const update = () => {
    if (pv) pv.innerHTML = preview === "script" ? rich(input.value).replace(/<\/?em>/g, "") : rich(input.value, preview);
    if (count) {
      const n = input.value.length;
      count.textContent = ideal ? `${n} characters (best: ${ideal[0]}–${ideal[1]})` : `${n} / ${max}`;
      count.classList.toggle("warn", ideal ? n < ideal[0] || n > ideal[1] : n > max * 0.9);
      count.hidden = !ideal && n < max * 0.6;
    }
  };
  input.addEventListener("input", () => { input.classList.remove("invalid"); onInput(input.value); update(); changed(); grow(input); });
  if (multiline) requestAnimationFrame(() => grow(input));
  update();
  const el = h("label", {}, h("span", {}, label, hint ? h("small", {}, ` ${hint}`) : null), input, pv, count);
  el.input = input;
  el.refresh = update;
  return el;
}

/** A list of short words typed with commas between them. */
function wordsField(label, list, set, { hint = "(separate with commas)", max = 200, each = 24 } = {}) {
  const chips = h("span", { class: "chips", "aria-hidden": "true" });
  const draw = (words) => chips.replaceChildren(...words.map((w) => h("span", { class: w.length > each ? "chip warn" : "chip" }, w)));
  const f = field(label, list.join(", "), (v) => {
    const words = v.split(",").map((w) => w.trim()).filter(Boolean);
    set(words);
    draw(words);
  }, { hint, max });
  draw(list);
  f.append(chips);
  return f;
}

/** A text the website can write by itself. Empty means "automatic". */
function autoField(label, get, set, auto, opts = {}) {
  const isAuto = !get();
  const f = field(label, get() || auto, (v) => set(v), { ...opts, disabled: isAuto });
  const cb = h("input", { type: "checkbox", checked: isAuto });
  cb.addEventListener("change", () => {
    if (cb.checked) { set(""); f.input.value = auto; f.input.disabled = true; }
    else { set(f.input.value); f.input.disabled = false; f.input.focus(); }
    f.refresh(); grow(f.input); changed();
  });
  const wrap = h("div", { class: "auto-field" }, f, h("label", { class: "check small-check" }, cb, "Write it automatically from my details and products"));
  return wrap;
}

function box(title, intro, ...children) {
  return h("section", { class: "box" }, title ? h("h3", {}, title) : null, intro ? h("p", { class: "hint" }, intro) : null, ...children);
}

/** A box that opens with a tap, for things she changes rarely. `peek` shows what is inside while it is closed.
    It stays open or closed when the page is redrawn. */
function fold(title, peek, intro, ...children) {
  const key = `${S.tab}:${title}`;
  const d = h("details", { class: "box fold", open: S.open.has(key) },
    h("summary", {}, h("span", { class: "fold-text" }, h("strong", {}, title), peek ? h("small", {}, peek) : null)),
    h("div", { class: "fold-body" }, intro ? h("p", { class: "hint" }, intro) : null, ...children));
  d.addEventListener("toggle", () => (d.open ? S.open.add(key) : S.open.delete(key)));
  return d;
}
const short = (s, n = 60) => { const t = plain(s).replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** The titles at the top of a section, closed until she taps them. */
function titlesFold(key, title = "Titles on the website", intro = null) {
  const heading = short(S.content.sections[key].heading, 50);
  return fold(title, heading ? `“${heading}”` : "The heading is empty", intro, ...titleFields(key));
}

/** One product or question in a list: a row she taps to open. Remembers which ones are open. */
const openItems = new WeakSet();
function itemFold(obj, summary, ...body) {
  const d = h("details", { class: "item-fold", open: openItems.has(obj) }, h("summary", {}, ...summary), ...body);
  d.addEventListener("toggle", () => (d.open ? openItems.add(obj) : openItems.delete(obj)));
  return d;
}
/** Opens every fold that holds a field marked in red, so she sees what to fix. */
function openInvalid() {
  panel.querySelectorAll(".invalid").forEach((el) => {
    for (let d = el.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
  });
}

function moveTools(list, i, rerender, { label = "item" } = {}) {
  const move = (to) => { const [x] = list.splice(i, 1); list.splice(to, 0, x); rerender(); changed(); };
  return [
    h("button", { class: "icon-btn", type: "button", "aria-label": `Move ${label} up`, title: "Move up", disabled: i === 0, onclick: () => move(i - 1) }, "↑"),
    h("button", { class: "icon-btn", type: "button", "aria-label": `Move ${label} down`, title: "Move down", disabled: i === list.length - 1, onclick: () => move(i + 1) }, "↓"),
  ];
}

function fileButton(text, onFile, { multiple = false, cls = "btn small file-btn" } = {}) {
  const input = h("input", { type: "file", accept: "image/*", multiple });
  input.addEventListener("change", () => { const files = [...input.files]; input.value = ""; if (files.length) onFile(files); });
  return h("label", { class: cls }, text, input);
}

function focusPicker(img, onChange) {
  const sel = h("select", {},
    ...[["center", "The middle"], ["top", "The top"], ["bottom", "The bottom"], ["left", "The left side"], ["right", "The right side"]]
      .map(([v, t]) => h("option", { value: v, selected: (img.focus || "center") === v }, t)));
  sel.addEventListener("change", () => {
    if (sel.value === "center") delete img.focus; else img.focus = sel.value;
    onChange(); changed();
  });
  return h("label", {}, h("span", {}, "If the photo is cut, keep", h("small", {}, " (which part stays visible)")), sel);
}

/** The small title, heading and other texts at the top of a section. */
const SECTION_LABELS = {
  menu: ["Name in the menu", "(the menu at the top of the website)"],
  eyebrow: ["Small title", "(the small pink capitals above the heading)"],
  heading: ["Heading", "(put *stars* around words to show them in pink handwriting)"],
  intro: ["Introduction", "(put *stars* around words to make them bold)"],
  signature: ["Signature", "(hand-written under your text)"],
  button: ["Button text", ""],
  note: ["Note", "(put *stars* around words to make them bold)"],
};
function titleFields(key, only) {
  const sec = S.content.sections[key];
  return Object.entries(SECTION_FIELDS[key]).filter(([f]) => !only || only.includes(f)).map(([f, max]) => {
    let [label, hint] = SECTION_LABELS[f];
    let preview = f === "heading" ? "em" : f === "intro" || f === "note" ? "strong" : null;
    if (key === "order" && f === "heading") { label = "Big hand-written word"; hint = "(one or two words)"; preview = "script"; }
    return field(label, sec[f], (v) => (sec[f] = v), { max, hint, preview, required: true, multiline: f === "intro" || f === "note", rows: 2 });
  });
}

/* ---------- Instagram link (on the banner button, in the footer and for Google) ---------- */
function instagramField() {
  const l = S.content.links;
  const status = h("p", { class: "insta-status" });
  const test = h("a", { class: "btn small ghost", target: "_blank", rel: "noopener" }, "Test the link");
  const show = (raw) => {
    const url = instagramUrl(raw);
    status.className = `insta-status ${url ? "ok" : url === null ? "bad" : ""}`;
    status.textContent = url
      ? `✓ The Instagram button opens ${url.replace("https://www.", "")}`
      : url === null
        ? "This does not look like a link to an Instagram profile. Paste the link to your profile (not to a post), or type your Instagram name, such as @your.page"
        : "Until you add your page, the Instagram button says “Instagram page coming soon”.";
    test.hidden = !url;
    if (url) test.href = url;
  };
  const f = field("Your Instagram page", l.instagram, (v) => {
    const url = instagramUrl(v);
    l.instagram = url ?? v.trim(); // a clean link when it can be understood; otherwise kept as typed, so Publish can point at it
    show(v);
  }, { placeholder: "Paste the link, or type @your.page", max: 200, hint: "(the app's “Share profile → Copy link” works)" });
  f.input.type = "text";
  f.input.inputMode = "url";
  f.input.autocapitalize = "off";
  f.input.spellcheck = false;
  // show the clean link once she leaves the box
  f.input.addEventListener("blur", () => { const url = instagramUrl(f.input.value); if (url && url !== f.input.value) { f.input.value = url; show(url); } });
  show(l.instagram);
  return h("div", { class: "insta" }, f, status, test);
}

/* ---------- Banner ---------- */
function photoSlot(title, get, set, { caption = true, captionHint = "", ratio, shape = "" } = {}) {
  const img = get();
  const rerender = () => render();
  const opts = { ratio };
  return h("div", { class: "slot" },
    h("div", {}, thumb(img, opts), shape ? h("p", { class: "shape" }, shape) : null),
    h("div", { class: "item-body" },
      h("h4", {}, title),
      h("div", { class: "photo-tools" },
        fileButton("Change photo", ([file]) => {
          const target = { ...img, alt: "" }; // keeps the old photo if the upload fails; the old description was about the old photo
          delete target.focus;
          set(target);
          uploadInto(target, file, title, rerender);
        }),
        downloadButton(img, title),
      ),
      field("Describe the photo", img.alt, (v) => (get().alt = v), { multiline: true, rows: 2, max: 250, required: true, hint: "(Google reads this)" }),
      caption ? field("Caption", img.caption || "", (v) => (get().caption = v), { max: 40, hint: captionHint }) : null,
      focusPicker(img, () => { const t = m(img).el; if (t?.isConnected) t.replaceWith(thumb(img, opts)); }),
    ),
  );
}

function bannerView() {
  const c = S.content, b = c.banner, s = c.site;
  return h("div", {},
    h("h2", {}, "Banner"),
    h("p", { class: "intro" }, "The top of your website: the first thing people see on their phone."),
    box("Your name", null,
      h("div", { class: "locked" },
        h("p", { class: "brand-preview" }, h("strong", {}, s.name), h("span", {}, `by ${s.artist}`)),
        h("p", { class: "hint" }, "🔒 Your business name and your name stay exactly as they are on Google. To change them, ask your website developer."),
      ),
    ),
    box("Words on the banner", null,
      field("Hand-written line", b.slogan, (v) => (b.slogan = v), { max: 50, required: true, preview: "script", hint: "(above your name)" }),
      field("The line under your name", b.subtitle, (v) => (b.subtitle = v), {
        max: 160, required: true, multiline: true, rows: 2,
        hint: `(Google reads this first: say what you make and “${s.city}”)`,
      }),
      wordsField("Words on the pink strip", b.strip, (v) => (b.strip = v), { hint: "(separate with commas, up to 6)", max: 160 }),
      field("Text at the bottom of the banner", b.scrollHint, (v) => (b.scrollHint = v), { max: 30, hint: "(with an arrow pointing down)" }),
    ),
    box("Buttons on the banner", "The two round buttons under the pink strip. They open in a new tab, or in the Instagram app on a phone.",
      instagramField(),
      h("div", { class: "locked" },
        h("p", { class: "hint" }, "🔒 The Google Profile button opens your Google Business Profile, where customers see your reviews. It is set by your website developer."),
        h("a", { class: "btn small ghost", href: s.googleProfile, target: "_blank", rel: "noopener" }, "Test the Google button"),
      ),
    ),
    box("Banner photos", "Two photos like polaroids. If a photo is a different shape, it is cut to fit; choose which part stays visible.",
      photoSlot("Big photo", () => c.hero[0], (v) => (c.hero[0] = v), { ratio: "4 / 3", shape: "Shown wide (4 : 3)", captionHint: "(hand-written label under the photo)" }),
      photoSlot("Small photo", () => c.hero[1], (v) => (c.hero[1] = v), { ratio: "4 / 5", shape: "Shown tall (4 : 5)" }),
    ),
  );
}

/* ---------- Collections ---------- */
function collectionsView() {
  const list = S.content.products;
  const rerender = () => render();
  return h("div", {},
    h("h2", {}, "Collections"),
    h("p", { class: "intro" }, "The things you make. Tap a product to change it."),
    titlesFold("collections"),
    h("h3", { class: "list-title" }, `Your products (${list.length})`),
    h("ol", { class: "items" }, list.map((p, i) => {
      const nameEl = h("strong", {}, p.name || "New product");
      const photoTools = h("div", { class: "photo-tools" },
        fileButton(p.image ? "Change photo" : "Add photo", ([file]) => {
          // the old description was about the old photo; an empty one falls back to "<name>, handmade by Megha Gohil"
          const target = p.image ? { ...p.image, alt: "" } : { src: "", w: 1, h: 1, alt: "" };
          delete target.focus;
          if (p.image && meta.has(p.image)) meta.set(target, { ...meta.get(p.image) });
          p.image = target;
          uploadInto(target, file, p.name || "product", rerender);
        }),
        p.image?.src ? downloadButton(p.image, p.name) : null,
        p.image ? h("button", { class: "btn small ghost", type: "button", onclick: () => { delete p.image; rerender(); changed(); } }, "Remove photo") : null,
      );
      const opts = { ratio: "1", empty: p.art ? "Drawing" : "No photo" };
      return h("li", {}, itemFold(p, [
        miniThumb(p.image, p.art ? "Drawing" : "No photo"),
        h("span", { class: "fold-text" }, nameEl, h("small", {}, p.hidden ? "Hidden from the website" : short(p.description, 70))),
      ],
      h("div", { class: `item${p.hidden ? " is-hidden" : ""}` },
        thumb(p.image, opts),
        h("div", { class: "item-body" },
          photoTools,
          field("Name", p.name, (v) => { p.name = v; nameEl.textContent = v || "New product"; }, { max: 60, required: true }),
          field("Description", p.description, (v) => (p.description = v), { multiline: true, rows: 2, max: 300, required: true }),
          field("Name in the order form", p.label, (v) => (p.label = v), { max: 40, hint: "(short)" }),
          p.image ? field("Describe the photo", p.image.alt, (v) => (p.image.alt = v), { multiline: true, rows: 2, max: 250, hint: "(optional; Google reads this)" }) : null,
          p.image?.src ? focusPicker(p.image, () => { const t = m(p.image).el; if (t?.isConnected) t.replaceWith(thumb(p.image, opts)); }) : null,
          h("label", { class: "check" },
            h("input", { type: "checkbox", checked: !p.hidden, onchange: (e) => { if (e.target.checked) delete p.hidden; else p.hidden = true; rerender(); changed(); } }),
            "Show on website"),
          h("div", { class: "item-tools" },
            moveTools(list, i, rerender, { label: "product" }),
            h("span", { class: "spacer" }),
            h("button", {
              class: "btn small danger", type: "button",
              onclick: () => { if (confirm(`Delete “${p.name || "this product"}”? You can also just hide it.`)) { list.splice(i, 1); rerender(); changed(); } },
            }, "Delete"),
          ),
        ),
      )));
    })),
    h("div", { class: "add-row" },
      h("button", {
        class: "btn primary", type: "button",
        onclick: () => {
          const np = { name: "", label: "", description: "" };
          list.push(np);
          openItems.add(np);
          rerender(); changed();
          panel.querySelector(".items > li:last-child input[type=text]")?.focus();
        },
      }, "＋ Add a product"),
    ),
  );
}

/* ---------- Gallery ---------- */
function galleryView() {
  const list = S.content.gallery;
  const rerender = () => render();
  const input = h("input", { type: "file", accept: "image/*", multiple: true });
  input.addEventListener("change", () => {
    const files = [...input.files];
    input.value = "";
    files.reverse().forEach((file) => {
      const item = { src: "", w: 1, h: 1, alt: "" };
      list.unshift(item); // newest work first
      uploadInto(item, file, `handmade-${S.content.site.city}`, rerender);
    });
    if (files.length > 1) toast(`Adding ${files.length} photos. Please write a short description for each one.`);
  });
  const dlAll = h("button", { class: "btn small ghost", type: "button", onclick: (e) => downloadEverything(e.currentTarget) }, "⤓ Download all website photos (ZIP)");

  return h("div", {},
    h("h2", {}, "Gallery"),
    h("p", { class: "intro" }, "Shown in this order. New photos go to the top. A short description under each photo helps Google show your work."),
    titlesFold("gallery"),
    h("label", { class: "add-photos" }, "＋ Add photos", input),
    h("div", { class: "row-end" }, dlAll),
    list.length ? h("ol", { class: "items" }, list.map((g, i) =>
      h("li", { class: "item" },
        thumb(g),
        h("div", { class: "item-body" },
          h("span", { class: "pos" }, `PHOTO ${i + 1} OF ${list.length}`),
          field("Describe the photo", g.alt, (v) => (g.alt = v), { multiline: true, rows: 2, max: 250, required: true, placeholder: "e.g. Pink and white dream catcher with feathers and pearls" }),
          h("div", { class: "item-tools" },
            moveTools(list, i, rerender, { label: "photo" }),
            g.src ? downloadButton(g, g.alt || `gallery-${i + 1}`) : null,
            h("span", { class: "spacer" }),
            h("button", {
              class: "btn small danger", type: "button",
              onclick: () => { if (confirm("Remove this photo from the gallery?")) { list.splice(i, 1); rerender(); changed(); } },
            }, "Remove"),
          ),
        ),
      )
    )) : h("p", { class: "muted" }, "No photos yet. Tap “Add photos” to add your first one."),
  );
}

/* ---------- Meet the artist ---------- */
function aboutView() {
  const c = S.content, a = c.about;
  const paras = a.paragraphs;
  return h("div", {},
    h("h2", {}, "Meet the artist"),
    h("p", { class: "intro" }, "Your photo and your words, so customers get to know the person behind the work."),
    titlesFold("about"),
    box("Your photo", null,
      photoSlot("Photo", () => a.photo, (v) => (a.photo = v), { ratio: "4 / 5", shape: "Shown tall (4 : 5)", captionHint: "(hand-written label)" }),
    ),
    box("Your words", "Each paragraph is a block of text. Keep them short and easy to read on a phone.",
      h("div", { class: "items" }, paras.map((p, i) =>
        h("div", { class: "item wide" },
          h("div", { class: "item-body" },
            field(`Paragraph ${i + 1}`, p, (v) => (paras[i] = v), { multiline: true, rows: 5, max: 1200, required: true }),
            h("div", { class: "item-tools" },
              moveTools(paras, i, render, { label: "paragraph" }),
              h("span", { class: "spacer" }),
              paras.length > 1 ? h("button", { class: "btn small danger", type: "button", onclick: () => { if (confirm("Remove this paragraph?")) { paras.splice(i, 1); render(); changed(); } } }, "Remove") : null,
            ),
          ),
        )
      )),
      paras.length < 6 ? h("div", { class: "add-row" }, h("button", { class: "btn", type: "button", onclick: () => { paras.push(""); render(); changed(); } }, "＋ Add a paragraph")) : null,
    ),
    fold("Three highlights", a.values.map((v) => v.title).filter(Boolean).join(" · "), "The three small cards under your words. Each has its own little drawing.",
      ...a.values.map((v, i) => h("div", { class: "pair" },
        field(`Highlight ${i + 1}`, v.title, (x) => (v.title = x), { max: 40, required: true }),
        field("Text", v.text, (x) => (v.text = x), { max: 80, required: true }),
      )),
    ),
    fold("For Google and AI assistants", "Your short bio and crafts", "Not shown as a block on the website. Google and assistants such as ChatGPT use it to describe you.",
      field("Short bio (one or two sentences)", a.bio, (v) => (a.bio = v), { multiline: true, rows: 3, max: 400, required: true, ideal: [80, 300] }),
      wordsField("Crafts you are known for", a.knowsAbout, (v) => (a.knowsAbout = v), { max: 400, each: 50 }),
    ),
  );
}

/* ---------- How to order ---------- */
function orderView() {
  const list = S.content.steps;
  return h("div", {},
    h("h2", {}, "How to order"),
    h("p", { class: "intro" }, "The steps that explain how ordering works, and the custom order form."),
    titlesFold("process"),
    h("h3", { class: "list-title" }, `Steps (${list.length})`),
    h("ol", { class: "items" }, list.map((s, i) =>
      h("li", { class: "item wide" },
        h("div", { class: "item-body" },
          h("span", { class: "pos" }, `STEP ${i + 1}`),
          field("Title", s.title, (v) => (s.title = v), { max: 50, required: true }),
          field("Text", s.text, (v) => (s.text = v), { multiline: true, rows: 2, max: 160, required: true }),
          h("div", { class: "item-tools" },
            moveTools(list, i, render, { label: "step" }),
            h("span", { class: "spacer" }),
            list.length > 2 ? h("button", { class: "btn small danger", type: "button", onclick: () => { if (confirm("Remove this step?")) { list.splice(i, 1); render(); changed(); } } }, "Remove") : null,
          ),
        ),
      )
    )),
    list.length < 6 ? h("div", { class: "add-row" }, h("button", { class: "btn", type: "button", onclick: () => { list.push({ title: "", text: "" }); render(); changed(); } }, "＋ Add a step")) : null,
    titlesFold("order", "Custom order form", "The WhatsApp message this form sends is under “WhatsApp messages”. The choices in the form are your products (Collections)."),
  );
}

/* ---------- Questions ---------- */
function faqView() {
  const list = S.content.faq;
  return h("div", {},
    h("h2", {}, "Questions"),
    h("p", { class: "intro" }, "The first question is shown open on the website. Google and AI assistants read these too. Tap a question to change it."),
    titlesFold("faq"),
    h("ol", { class: "items" }, list.map((f, i) => {
      const qEl = h("strong", {}, f.q || "New question");
      return h("li", {}, itemFold(f, [h("span", { class: "fold-text" }, qEl, h("small", {}, short(f.a, 70) || "No answer yet"))],
        h("div", { class: "item wide" },
          h("div", { class: "item-body" },
            field(`Question ${i + 1}`, f.q, (v) => { f.q = v; qEl.textContent = v || "New question"; }, { max: 200, required: true }),
            field("Answer", f.a, (v) => (f.a = v), { multiline: true, rows: 3, max: 1500, required: true }),
            h("div", { class: "item-tools" },
              moveTools(list, i, render, { label: "question" }),
              h("span", { class: "spacer" }),
              h("button", { class: "btn small danger", type: "button", onclick: () => { if (confirm("Delete this question?")) { list.splice(i, 1); render(); changed(); } } }, "Delete"),
            ),
          ),
        )));
    })),
    h("div", { class: "add-row" }, h("button", {
      class: "btn primary", type: "button",
      onclick: () => {
        const nq = { q: "", a: "" };
        list.push(nq);
        openItems.add(nq);
        render(); changed();
        panel.querySelector(".items > li:last-child input")?.focus();
      },
    }, "＋ Add a question")),
  );
}

/* ---------- Contact ---------- */
function contactView() {
  const c = S.content, l = c.links, f = c.footer, s = c.site;
  return h("div", {},
    h("h2", {}, "Contact"),
    h("p", { class: "intro" }, "The contact section, your social pages and the footer at the very bottom."),
    titlesFold("contact"),
    box("Social pages", "Your Instagram page is used by the Instagram button on the banner, the footer and Google. Leave it empty until your page is ready.",
      instagramField(),
      field("Facebook page", l.facebook, (v) => (l.facebook = v.trim()), { type: "url", placeholder: "https://www.facebook.com/your.page", max: 200, hint: "(optional)" }),
    ),
    fold("Footer", `“${short(f.thanks)}”`, "The very bottom of the website.",
      field("Big thank-you", f.thanks, (v) => (f.thanks = v), { max: 30, required: true, preview: "script" }),
      field("Line under it", f.sub, (v) => (f.sub = v), { max: 60 }),
      field("Last line", f.copy, (v) => (f.copy = v), { max: 80, hint: `(after “© ${new Date().getFullYear()} ${s.name}.”)` }),
    ),
    fold("Phone, place and maps", "🔒 Locked", "These must match your Google listing exactly, so they are changed only by your website developer.",
      h("dl", { class: "fixed" },
        h("dt", {}, "Phone and WhatsApp"), h("dd", {}, s.phoneDisplay),
        h("dt", {}, "Place"), h("dd", {}, `${s.city}, ${s.region}`),
        h("dt", {}, "Google profile"), h("dd", {}, h("a", { href: s.googleProfile, target: "_blank", rel: "noopener" }, "Open")),
        h("dt", {}, "Google Maps"), h("dd", {}, h("a", { href: s.maps, target: "_blank", rel: "noopener" }, "Open")),
      ),
    ),
  );
}

/* ---------- WhatsApp messages ---------- */
const waHtml = (text) => rich(text, "b").replace(/\n/g, "<br />");

function waPreview(getText) {
  const bubble = h("div", { class: "wa-msg" });
  const tryLink = h("a", { class: "btn small ghost", target: "_blank", rel: "noopener" }, "Try it in WhatsApp");
  const update = () => {
    const t = getText();
    bubble.innerHTML = waHtml(t);
    tryLink.href = waLink(S.content.site.whatsapp, t);
  };
  update();
  const el = h("div", { class: "wa-preview" }, h("p", { class: "hint" }, "What you receive:"), h("div", { class: "wa-chat" }, bubble), tryLink);
  el.update = update;
  return el;
}

function styleNote(get) {
  const note = h("p", { class: "note-warn" });
  const update = () => {
    const t = get().trim();
    const tips = [];
    if (t && !/^hello\b/i.test(t)) tips.push("start with “Hello Megha,”");
    if (t && !/thank you\.?$/i.test(t)) tips.push("end with “Thank you.”");
    note.textContent = tips.length ? `Tip: polite messages ${tips.join(" and ")}.` : "";
    note.hidden = !tips.length;
  };
  update();
  note.update = update;
  return note;
}

function resetButton(keys, rerender) {
  return h("button", {
    class: "btn small ghost", type: "button",
    onclick: () => { keys.forEach((k) => (S.content.whatsapp[k] = DEFAULT_WHATSAPP[k])); rerender(); changed(); toast("The recommended text is back."); },
  }, "Use the recommended text");
}

function whatsappView() {
  const w = S.content.whatsapp;
  const firstItem = visibleProducts(S.content)[0]?.name || "Dream Catchers";
  const rerender = () => render();

  const gPrev = waPreview(() => w.general), gNote = styleNote(() => w.general);
  const iPrev = waPreview(() => itemMessage(w.item, firstItem)), iNote = styleNote(() => w.item);
  const sample = () => orderMessage(w, { name: "Priya Shah", item: firstItem, qty: 1, date: "", notes: "Pink and white, with the name Riya" });
  const oPrev = waPreview(sample);

  const itemField = field("Message", w.item, (v) => { w.item = v.replace(/\n/g, " "); iPrev.update(); iNote.update(); itemWarn.hidden = w.item.includes("{item}"); }, { multiline: true, rows: 3, max: 400, required: true });
  const itemWarn = h("p", { class: "note-warn", hidden: w.item.includes("{item}") }, "Please keep {item} in the message: it is replaced by the product name.");
  const insert = h("button", {
    class: "btn small", type: "button",
    onclick: () => {
      const el = itemField.input;
      const at = el.selectionStart ?? el.value.length;
      el.value = `${el.value.slice(0, at)}*{item}*${el.value.slice(el.selectionEnd ?? at)}`;
      el.dispatchEvent(new Event("input"));
      el.focus();
    },
  }, "Insert {item}");

  return h("div", {},
    h("h2", {}, "WhatsApp messages"),
    h("p", { class: "intro" }, "Ready to send when a customer taps a WhatsApp button; they can still change it. Put *stars* around words to make them bold. Tap a message to change it."),
    fold("First message", short(w.general), "Used by the green WhatsApp button, the WhatsApp tile in Contact and the “page not found” page.",
      field("Message", w.general, (v) => { w.general = v.replace(/\n/g, " "); gPrev.update(); gNote.update(); }, { multiline: true, rows: 3, max: 400, required: true }),
      gNote, gPrev, h("div", { class: "row-end" }, resetButton(["general"], rerender)),
    ),
    fold("Product message", short(itemMessage(w.item, firstItem)), `Used by the “${w.askButton}” button on each product. {item} is replaced by the product name, for example “${firstItem}”.`,
      itemField, itemWarn, h("div", { class: "photo-tools" }, insert), iNote, iPrev,
      h("div", { class: "row-end" }, resetButton(["item"], rerender)),
    ),
    fold("Custom order message", short(w.orderGreeting), "Sent by the custom order form. The customer's name, choice, quantity, date and details are added in the middle, one per line.",
      field("First line", w.orderGreeting, (v) => { w.orderGreeting = v; oPrev.update(); }, { max: 60, required: true }),
      field("Introduction", w.orderIntro, (v) => { w.orderIntro = v; oPrev.update(); }, { max: 200, hint: "(optional)" }),
      field("Closing line", w.orderOutro, (v) => { w.orderOutro = v; oPrev.update(); }, { max: 200, hint: "(optional)" }),
      field("Last line", w.orderThanks, (v) => { w.orderThanks = v; oPrev.update(); }, { max: 60, required: true }),
      oPrev, h("div", { class: "row-end" }, resetButton(["orderGreeting", "orderIntro", "orderOutro", "orderThanks"], rerender)),
    ),
    fold("Buttons", `“${short(w.askButton)}” and the pop-up`, null,
      field("Pop-up next to the green button", w.bubble, (v) => (w.bubble = v), { max: 90, required: true, preview: "strong", hint: "(*stars* = bold)" }),
      field("Button on each product", w.askButton, (v) => (w.askButton = v), { max: 30, required: true }),
      h("div", { class: "row-end" }, resetButton(["bubble", "askButton"], rerender)),
    ),
  );
}

/* ---------- Link preview & Google ---------- */
const host = () => S.content.site.url.replace(/^https?:\/\//, "");

function sharePreview() {
  const c = S.content, t = seoTexts(c);
  return h("div", { class: "share-mock" },
    h("div", { class: "share-img" }, h("img", { src: photoUrl(c.seo.shareImage), alt: "", width: W, height: H })),
    h("div", { class: "share-text" },
      h("strong", {}, t.shareTitle),
      h("span", {}, t.shareDescription),
      h("small", {}, host()),
    ),
  );
}

function googlePreview() {
  const t = seoTexts(S.content);
  return h("div", { class: "google-mock" },
    h("small", {}, `${S.content.site.name} · ${host()}`),
    h("strong", {}, t.title),
    h("span", {}, t.description),
  );
}

function checklist() {
  const c = S.content, t = seoTexts(c), s = c.site;
  const items = [];
  const add = (ok, text, tab) => items.push({ ok, text, tab });
  add(t.shareTitle.toLowerCase().includes(s.name.toLowerCase()), `Link preview title has your business name, “${s.name}”.`, "preview");
  add(t.title.toLowerCase().startsWith(s.name.toLowerCase()) || t.title.toLowerCase().startsWith(s.artist.toLowerCase()),
    `Google title starts with your business name (${t.title.length} characters; Google shows about 60, so the most important words come first).`, "preview");
  add(t.description.length >= 70 && t.description.length <= 165, `Google description is ${t.description.length} characters (best: 70–165).`, "preview");
  add(c.banner.subtitle.toLowerCase().includes(s.city.toLowerCase()), `The line under your name on the banner mentions “${s.city}”, so people nearby find you.`, "banner");
  add(c.gallery.every((g) => g.alt.trim()), "Every gallery photo has a description.", "gallery");
  const drawings = visibleProducts(c).filter((p) => !p.image);
  add(!drawings.length, drawings.length ? `${drawings.length} product${drawings.length > 1 ? "s" : ""} still show${drawings.length > 1 ? "" : "s"} a drawing instead of a real photo: ${drawings.map((p) => p.name).join(", ")}.` : "Every product has a real photo.", "collections");
  add(!!c.links.instagram, c.links.instagram ? "Your Instagram page is linked." : "Add your Instagram page when it is ready (Banner). The banner button then opens it, and Google uses it to connect your profiles.", "banner");
  add(c.faq.length >= 4, `${c.faq.length} questions and answers (4 or more is good).`, "faq");
  add(!!c.seo.googleVerification, c.seo.googleVerification ? "Google Search Console is connected." : "Optional: connect Google Search Console (see “Google tools” below).", "preview");
  return h("ul", { class: "checklist" }, items.map((i) => h("li", { class: i.ok ? "ok" : "todo" },
    h("span", { class: "mark", "aria-hidden": "true" }, i.ok ? "✓" : "!"),
    h("span", {}, i.text),
    !i.ok && i.tab !== "preview" ? h("button", { class: "linkish", type: "button", onclick: () => openTab(i.tab) }, "Go there") : null,
  )));
}

function previewView() {
  const c = S.content, o = c.seo, a = autoTexts(c);
  const debugUrl = `https://developers.facebook.com/tools/debug/?q=${encodeURIComponent(`${c.site.url}/`)}`;
  return h("div", {},
    h("h2", {}, "Link preview & Google"),
    h("p", { class: "intro" }, "How your website looks when its link is shared on WhatsApp, Facebook or Instagram, and in Google."),

    box("When someone shares your link", null,
      sharePreview(),
      h("div", { class: "photo-tools" },
        h("button", { class: "btn small primary", type: "button", onclick: () => openDesigner() }, "Change the picture"),
        downloadButton(o.shareImage, "link-preview"),
      ),
      S.designer ? designerView() : null,
    ),
    fold("Text in the link preview", o.shareTitle || o.shareDescription ? "Your own words" : "Written automatically", null,
      autoField("Title", () => o.shareTitle, (v) => (o.shareTitle = v), a.shareTitle, { max: 90, ideal: [15, 65] }),
      autoField("Description", () => o.shareDescription, (v) => (o.shareDescription = v), a.shareDescription, { max: 300, multiline: true, rows: 3, ideal: [60, 160] }),
      autoField("Describe the picture", () => o.shareImage.alt, (v) => (o.shareImage.alt = v), a.shareAlt, { max: 250, multiline: true, rows: 2, hint: "(for people who use screen readers)" }),
    ),
    fold("On Google", short(seoTexts(c).title), null,
      googlePreview(),
      autoField("Google title", () => o.title, (v) => (o.title = v), a.title, { max: 90, ideal: [30, 65] }),
      autoField("Google description", () => o.description, (v) => (o.description = v), a.description, { max: 300, multiline: true, rows: 3, ideal: [70, 165] }),
      autoField("Business description for Google and AI assistants", () => o.businessDescription, (v) => (o.businessDescription = v), a.businessDescription, { max: 600, multiline: true, rows: 4 }),
      wordsField("Extra search words", o.keywords, (v) => (o.keywords = v), { hint: "(what people might type, separated by commas; your name, city and products are added automatically)", max: 2000, each: 60 }),
      h("p", { class: "hint" }, "Automatic texts are written from your products, so they stay right when you add or hide a product."),
    ),
    box("Checklist", "Things that help people find you. Green is done.", checklist()),
    fold("Google tools", o.googleVerification ? "Connected" : "Optional", "Google Search Console and Bing Webmaster Tools show how people find your website. When they ask you to “verify with an HTML tag”, paste the code (or the whole tag) here and publish.",
      field("Google Search Console code", o.googleVerification, (v) => (o.googleVerification = v.trim()), { max: 300, placeholder: "e.g. 1a2B3c4D5e…" }),
      field("Bing Webmaster code", o.bingVerification, (v) => (o.bingVerification = v.trim()), { max: 300, placeholder: "e.g. 0A1B2C3D4E…" }),
    ),
    fold("WhatsApp still shows the old picture?", "How to refresh it", null,
      h("p", { class: "hint" }, "WhatsApp remembers the preview of a link for a while, so old chats may keep the old picture. New shares show the new one, usually within a day."),
      h("p", { class: "hint" }, "To refresh it straight away, open Facebook's Sharing Debugger and tap “Scrape Again”. WhatsApp and Instagram then use the new picture too."),
      h("a", { class: "btn small ghost", href: debugUrl, target: "_blank", rel: "noopener" }, "Open the Sharing Debugger"),
    ),
  );
}

/* ---------- making a new link preview picture ---------- */
const imgCache = new Map();
async function canvasImage(img) {
  const url = photoUrl(img);
  if (!imgCache.has(url)) imgCache.set(url, loadUrl(url).catch((e) => { imgCache.delete(url); throw e; }));
  return imgCache.get(url);
}
const findPhoto = (src) => allPhotos().find((p) => p.img.src === src)?.img;

async function openDesigner() {
  if (S.designer) return;
  const card = structuredClone(S.content.seo.card);
  S.designer = { card, imgs: [null, null], photoImg: null, busy: false };
  render();
  panel.querySelector(".designer")?.scrollIntoView({ behavior: "smooth", block: "start" });
  await loadFonts();
  // photos chosen last time (if they are still on the website)
  await Promise.all(card.photos.map(async (p, i) => {
    const img = findPhoto(p.src);
    if (img) S.designer.imgs[i] = await canvasImage(img).catch(() => null);
    else p.src = "";
  }));
  const pimg = findPhoto(card.photo.src);
  if (pimg) S.designer.photoImg = await canvasImage(pimg).catch(() => null);
  else card.photo.src = "";
  drawDesigner();
}

let canvasEl = null;
function drawDesigner() {
  const d = S.designer;
  if (!d || !canvasEl) return;
  const c = S.content;
  drawCard(canvasEl.getContext("2d"), {
    style: d.card.style, name: c.site.name, artist: c.site.artist, city: c.site.city,
    script: d.card.script, strip: d.card.strip, tagline: d.card.tagline,
    photos: d.card.photos.map((p, i) => ({ img: d.imgs[i], caption: p.caption })),
    photo: { ...d.card.photo, img: d.photoImg },
  });
}

function pickPhoto(title) {
  return new Promise((resolve) => {
    const dlg = h("dialog", { class: "picker" },
      h("div", { class: "picker-head" }, h("h3", {}, title), h("button", { class: "icon-btn", type: "button", "aria-label": "Close", onclick: () => { dlg.close(); } }, "×")),
      h("div", { class: "picker-grid" }, allPhotos().map((p) =>
        h("button", { type: "button", title: p.img.alt || p.name, onclick: () => { resolve(p.img); dlg.close(); } },
          h("img", { src: photoUrl(p.img, true), alt: p.img.alt || "", loading: "lazy" }),
          h("small", {}, p.group))
      )),
    );
    dlg.addEventListener("close", () => { resolve(null); dlg.remove(); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

function designerView() {
  const d = S.designer, card = d.card;
  canvasEl = h("canvas", { width: W, height: H, class: "designer-canvas" });
  requestAnimationFrame(drawDesigner);
  const redraw = () => requestAnimationFrame(drawDesigner);

  // in "one photo" style, drag the picture to move it
  let drag = null;
  canvasEl.addEventListener("pointerdown", (e) => {
    if (card.style !== "photo" || !d.photoImg) return;
    canvasEl.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, px: card.photo.x, py: card.photo.y };
  });
  canvasEl.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const k = W / canvasEl.getBoundingClientRect().width; // screen pixels to picture pixels
    const iw = d.photoImg.naturalWidth || d.photoImg.width, ih = d.photoImg.naturalHeight || d.photoImg.height;
    const scale = Math.max(W / iw, H / ih) * card.photo.zoom;
    const overX = iw * scale - W, overY = ih * scale - H;
    if (overX > 0) card.photo.x = Math.max(-1, Math.min(1, drag.px - (2 * (e.clientX - drag.x) * k) / overX));
    if (overY > 0) card.photo.y = Math.max(-1, Math.min(1, drag.py - (2 * (e.clientY - drag.y) * k) / overY));
    redraw();
  });
  const endDrag = () => { drag = null; };
  canvasEl.addEventListener("pointerup", endDrag);
  canvasEl.addEventListener("pointercancel", endDrag);

  const styleBtn = (id, text) => h("button", {
    type: "button", "aria-pressed": String(card.style === id),
    onclick: () => { card.style = id; render(); },
  }, text);

  const photoPick = (i) => {
    const p = card.photos[i] ||= { src: "", caption: "" };
    const t = h("div", { class: "mini-thumb" }, d.imgs[i] ? h("img", { src: d.imgs[i].src, alt: "" }) : h("span", {}, "No photo"));
    return h("div", { class: "pair pick-row" },
      h("div", { class: "pick" }, t,
        h("button", {
          class: "btn small", type: "button",
          onclick: async () => {
            const img = await pickPhoto(i ? "Choose the small photo" : "Choose the big photo");
            if (!img) return;
            p.src = img.src;
            p.caption = findCaption(img).slice(0, 24); // the old label was about the old photo
            d.imgs[i] = await canvasImage(img).catch(() => null);
            render();
            if (!p.caption) {
              const label = panel.querySelectorAll(".designer .pick-row input[type=text]")[i];
              label?.focus();
              toast("Write a short label for this photo, for example “Wall hanging”.");
            }
          },
        }, i ? "Small photo" : "Big photo"),
        d.imgs[i] ? h("button", { class: "btn small ghost", type: "button", onclick: () => { p.src = ""; d.imgs[i] = null; render(); } }, "Remove") : null,
      ),
      field("Label under it", p.caption, (v) => { p.caption = v; redraw(); }, { max: 24 }),
    );
  };

  const cardFields = [
    h("p", { class: "hint" }, "Your business name and your name are added for you."),
    photoPick(0), photoPick(1),
    field("Hand-written line", card.script, (v) => { card.script = v; redraw(); }, { max: 40, preview: "script" }),
    wordsField("Words on the pink strip", card.strip, (v) => { card.strip = v.slice(0, 3); redraw(); }, { hint: "(up to 3, separated by commas)", max: 70, each: 20 }),
    field("Bottom line", card.tagline, (v) => { card.tagline = v; redraw(); }, { max: 60 }),
  ];

  const zoom = h("input", { type: "range", min: 1, max: 3, step: 0.05, value: card.photo.zoom });
  zoom.addEventListener("input", () => { card.photo.zoom = Number(zoom.value); redraw(); });
  const photoFields = [
    h("div", { class: "photo-tools" },
      h("button", {
        class: "btn small", type: "button",
        onclick: async () => {
          const img = await pickPhoto("Choose a photo from your website");
          if (!img) return;
          Object.assign(card.photo, { src: img.src, x: 0, y: 0, zoom: 1 });
          d.photoImg = await canvasImage(img).catch(() => null);
          render();
        },
      }, "Choose from my website"),
      fileButton("Use a photo from my phone", async ([file]) => {
        try {
          d.photoImg = await loadFile(file);
          Object.assign(card.photo, { src: "", x: 0, y: 0, zoom: 1 });
          render();
        } catch { toast("This photo could not be opened. Please try a JPG photo."); }
      }, { cls: "btn small ghost file-btn" }),
    ),
    h("p", { class: "hint" }, d.photoImg ? "Drag the picture to move it. Use the slider to go closer." : "Choose a photo first."),
    h("label", {}, h("span", {}, "Closer"), zoom),
    h("label", { class: "check" },
      h("input", { type: "checkbox", checked: card.photo.showName, onchange: (e) => { card.photo.showName = e.target.checked; redraw(); } }),
      "Show my business name along the bottom"),
  ];

  const useBtn = h("button", { class: "btn primary", type: "button", disabled: d.busy, onclick: () => useDesign(useBtn) }, "Use this picture");
  return h("div", { class: "designer" },
    h("div", { class: "seg", role: "group", "aria-label": "Style" }, styleBtn("card", "Pink card with photos"), styleBtn("photo", "One photo")),
    canvasEl,
    h("div", { class: "designer-fields" }, ...(card.style === "photo" ? photoFields : cardFields)),
    h("div", { class: "item-tools" },
      useBtn,
      h("button", { class: "btn ghost", type: "button", onclick: () => { S.designer = null; render(); } }, "Cancel"),
    ),
  );
}

const findCaption = (img) => img.caption || S.content.products.find((p) => p.image === img)?.name || "";

async function useDesign(btn) {
  const d = S.designer, c = S.content, card = d.card;
  if (card.style === "photo" && !d.photoImg) return toast("Please choose a photo first.");
  btn.disabled = true;
  d.busy = true;
  S.pending++;
  changed();
  try {
    drawDesigner();
    const blob = await cardJpeg(canvasEl);
    const r = await api("upload", { method: "POST", body: { name: "link-preview", files: [{ variant: "large", type: "image/jpeg", data: await toBase64(blob) }] } });
    for (const f of r.files) S.uploads.push({ path: f.path, sha: f.sha });
    const captions = card.photos.map((p) => p.caption).filter(Boolean);
    const picked = card.style === "photo" ? findPhoto(card.photo.src) : null;
    const alt = card.style === "photo"
      ? (picked?.alt ? `${c.site.name}: ${picked.alt}` : "")
      : captions.length ? `${c.site.name}: handmade ${captions.join(", ").toLowerCase()} and more by ${c.site.artist}, ${c.site.city}` : "";
    const shareImage = { src: r.files[0].path, w: W, h: H, alt: alt.slice(0, 250) };
    m(shareImage).preview = URL.createObjectURL(blob);
    c.seo.shareImage = shareImage;
    c.seo.card = { ...card, photos: card.photos.map((p) => ({ src: p.src, caption: p.caption })) };
    S.designer = null;
    toast("New link preview ready. Tap Publish to put it on your website.");
  } catch (err) {
    toast(err.message);
  } finally {
    d.busy = false;
    S.pending--;
    render();
    changed();
  }
}

/* ---------- checking before publishing ---------- */
const SECTION_TAB = { collections: "collections", gallery: "gallery", about: "about", process: "order", order: "order", faq: "faq", contact: "contact" };
function problems() {
  const c = S.content;
  const out = [];
  const empty = (s) => !String(s ?? "").trim();
  const hasPhoto = (img) => img && img.src;
  if (empty(c.banner.slogan) || empty(c.banner.subtitle)) out.push(["banner", "Please fill in the words on the banner."]);
  if (c.hero.some((img) => !hasPhoto(img))) out.push(["banner", "A banner photo did not upload. Please change it again."]);
  if (c.hero.some((img) => empty(img.alt))) out.push(["banner", "Please describe both banner photos."]);
  for (const [k, sec] of Object.entries(c.sections)) {
    if (Object.keys(SECTION_FIELDS[k] || {}).some((f) => empty(sec[f]))) out.push([SECTION_TAB[k], "A title on this page is empty. Please fill it in."]);
  }
  if (c.products.some((p) => empty(p.name) || empty(p.description))) out.push(["collections", "Every product needs a name and a description."]);
  if (c.products.some((p) => p.image && !hasPhoto(p.image))) out.push(["collections", "A product photo did not upload. Change or remove it."]);
  const names = c.products.map((p) => p.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) out.push(["collections", "Two products have the same name. Please give each its own name."]);
  if (!c.products.some((p) => !p.hidden)) out.push(["collections", "At least one product must be shown on the website."]);
  if (c.gallery.some((g) => !hasPhoto(g))) out.push(["gallery", "A photo did not upload. Remove it or add it again."]);
  if (c.gallery.some((g) => empty(g.alt))) out.push(["gallery", "Please describe every gallery photo."]);
  if (!hasPhoto(c.about.photo)) out.push(["about", "Your photo did not upload. Please change it again."]);
  if (empty(c.about.photo.alt)) out.push(["about", "Please describe your photo."]);
  if (c.about.paragraphs.some(empty)) out.push(["about", "A paragraph is empty. Write something or remove it."]);
  if (c.about.values.some((v) => empty(v.title) || empty(v.text))) out.push(["about", "Please fill in all three highlights."]);
  if (empty(c.about.bio)) out.push(["about", "Please write a short bio for Google."]);
  if (c.steps.some((s) => empty(s.title) || empty(s.text))) out.push(["order", "Every step needs a title and a text."]);
  if (c.faq.some((f) => empty(f.q) || empty(f.a))) out.push(["faq", "Every question needs an answer."]);
  if (empty(c.footer.thanks)) out.push(["contact", "Please fill in the thank-you in the footer."]);
  if (c.links.instagram && !instagramUrl(c.links.instagram)) out.push(["banner", "The Instagram link does not look right. Paste the link to your Instagram profile, or type your Instagram name, such as @your.page"]);
  if (c.links.facebook && !/^https:\/\/(www\.|m\.)?facebook\.com\//.test(c.links.facebook)) out.push(["contact", "The Facebook link should start with https://www.facebook.com/"]);
  const w = c.whatsapp;
  if (["general", "item", "orderGreeting", "orderThanks", "bubble", "askButton"].some((k) => empty(w[k]))) out.push(["whatsapp", "A WhatsApp message is empty. Write it, or tap “Use the recommended text”."]);
  if (!w.item.includes("{item}")) out.push(["whatsapp", "The product message needs {item} where the product name goes."]);
  if (S.designer) out.push(["preview", "You are still making a new link preview. Tap “Use this picture” or “Cancel” first."]);
  return out;
}

function goTo(tab) {
  if (S.tab !== tab || S.home) openTab(tab);
  // highlight empty required fields in that section
  panel.querySelectorAll("[data-req]").forEach((el) => { if (!el.value.trim()) el.classList.add("invalid"); });
  panel.querySelectorAll(".insta input").forEach((el) => { if (instagramUrl(el.value) === null) el.classList.add("invalid"); });
  openInvalid();
  panel.querySelector(".invalid")?.scrollIntoView({ block: "center" });
}

/* ---------- publish / undo ---------- */
publishBtn.addEventListener("click", async () => {
  const issues = problems();
  if (issues.length) {
    goTo(issues[0][0]);
    setStatus(issues[0][1], "fail");
    return;
  }
  S.busy = true;
  setStatus("Publishing…");
  try {
    const content = JSON.parse(JSON.stringify(editable()));
    const r = await api("content", { method: "POST", body: { version: S.version, content, uploads: S.uploads } });
    S.version = r.version;
    S.saved = JSON.stringify(editable());
    S.uploads = [];
    S.busy = false;
    S.base = JSON.parse(S.saved);
    dropDraft();
    setStatus(r.storage === "local"
      ? "Saved on this computer (preview mode)."
      : r.unchanged ? "Nothing to publish." : "Published! Live in about a minute.", "done");
  } catch (err) {
    S.busy = false;
    setStatus(err.message, "fail");
    if (err.status === 409) toast("Tip: copy any long text you wrote, then reload this page.");
  }
});

discardBtn.addEventListener("click", async () => {
  if (!confirm("Undo all changes since you last published?")) return;
  dropDraft();
  await loadContent({ keepDraft: false });
  toast("Changes undone.");
});

/* ---------- start ---------- */
(async () => {
  try {
    const { signedIn } = await api("login");
    if (signedIn) await loadContent();
    else showLogin();
  } catch (err) {
    showLogin(err.message);
  }
})();
