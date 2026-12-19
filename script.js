/* =========================================================
   Settings
   Photos, texts, products, questions, links and the WhatsApp messages
   are edited at /admin (stored in content/site.json). The page carries
   the WhatsApp number and messages in a small JSON block (#siteConfig).
   ========================================================= */
const CONFIG = (() => {
  try { return JSON.parse(document.getElementById("siteConfig").textContent); } catch { return {}; }
})();
const WHATSAPP_NUMBER = CONFIG.whatsapp || "919737652115";

/* =========================================================
   WhatsApp messages (line breaks + *bold* render in WhatsApp)
   ========================================================= */
const MSG = {
  general: "Hello Megha, I came across your handicrafts and would love to see more designs. Thank you.",
  item: "Hello Megha, I am interested in your *{item}*. Could you please share the designs, prices and time needed? Thank you.",
  orderGreeting: "Hello Megha,",
  orderIntro: "I would like to place a custom order.",
  orderOutro: "Please let me know the price and timeline.",
  orderThanks: "Thank you.",
  ...CONFIG.messages,
};

const waLink = (text) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
const itemMessage = (item) => MSG.item.split("{item}").join(item);

document.querySelectorAll(".js-wa").forEach((a) => {
  a.href = waLink(MSG.general);
  a.target = "_blank";
  a.rel = "noopener";
});

document.querySelectorAll(".ask").forEach((btn) =>
  btn.addEventListener("click", () => window.open(waLink(itemMessage(btn.dataset.item)), "_blank", "noopener"))
);

/* ---------- toast ---------- */
const toastEl = document.getElementById("toast");
let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2400);
}

/* ---------- Instagram button (a plain button until a link is added in /admin) ---------- */
document.getElementById("instaBtn")?.addEventListener("click", () => toast("Instagram page coming soon!"));

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const SVG_NS = "http://www.w3.org/2000/svg";
const PALETTE = ["#e07fa0", "#5fb7bd", "#f6b98f", "#f29ab6", "#8a5fb0", "#4aa8b0"];

/* ---------- bead string in the footer ---------- */
(function buildBeads() {
  const g = document.getElementById("beadRow");
  if (!g) return;
  for (let i = 1; i < 20; i++) {
    const x = i * 20;
    const t = x / 400;
    const y = (1 - t) * (1 - t) * 10 + 2 * (1 - t) * t * 50 + t * t * 10; // on the quadratic curve
    g.insertAdjacentHTML("beforeend", `<circle cx="${x}" cy="${y}" r="${i % 5 === 0 ? 5 : 3.2}" fill="${PALETTE[i % PALETTE.length]}"/>`);
  }
})();

/* ---------- top bar + menu ---------- */
const nav = document.getElementById("nav");
const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 20);
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

const burger = document.getElementById("burger");
const navLinks = document.getElementById("navLinks");
let lockedY = 0;
function setMenu(open) {
  if (open === navLinks.classList.contains("open")) return;
  burger.classList.toggle("open", open);
  navLinks.classList.toggle("open", open);
  // freeze the page behind the menu so it can't scroll, then put it back exactly where it was
  if (open) {
    lockedY = window.scrollY;
    document.body.style.top = `-${lockedY}px`;
  } else {
    document.body.style.top = "";
  }
  document.documentElement.classList.toggle("menu-open", open);
  document.body.classList.toggle("menu-open", open);
  if (!open) window.scrollTo({ top: lockedY, behavior: "instant" });
  burger.setAttribute("aria-expanded", open);
  burger.setAttribute("aria-label", open ? "Close menu" : "Open menu");
}
burger.addEventListener("click", () => setMenu(!navLinks.classList.contains("open")));
navLinks.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => setMenu(false)));
document.addEventListener("keydown", (e) => e.key === "Escape" && setMenu(false));

/* ---------- reveal on scroll ---------- */
const revealIO = new IntersectionObserver(
  (entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); revealIO.unobserve(e.target); }
  }),
  { threshold: 0.15 }
);
document.querySelectorAll(".reveal").forEach((el) => revealIO.observe(el));

/* ---------- gallery: tap a photo to see it bigger, then swipe or use the arrows ---------- */
const lightbox = document.getElementById("lightbox");
const lightboxImg = document.getElementById("lightboxImg");
const lightboxCaption = document.getElementById("lightboxCaption");
const galleryItems = [...document.querySelectorAll(".g-item")];
let current = 0;
function showPhoto(i) {
  current = (i + galleryItems.length) % galleryItems.length;
  const item = galleryItems[current];
  const img = item.querySelector("img");
  lightboxImg.src = item.dataset.full || img.currentSrc || img.src;
  lightboxImg.alt = img.alt;
  lightboxCaption.textContent = img.alt;
  // fetch the next photo early so swiping feels instant
  const next = galleryItems[(current + 1) % galleryItems.length];
  if (next?.dataset.full) new Image().src = next.dataset.full;
}
galleryItems.forEach((item, i) =>
  item.addEventListener("click", () => { showPhoto(i); lightbox.showModal(); })
);
document.getElementById("lightboxClose").addEventListener("click", () => lightbox.close());
document.getElementById("lightboxPrev").addEventListener("click", () => showPhoto(current - 1));
document.getElementById("lightboxNext").addEventListener("click", () => showPhoto(current + 1));
lightbox.addEventListener("click", (e) => { if (e.target === lightbox) lightbox.close(); });
lightbox.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft") showPhoto(current - 1);
  if (e.key === "ArrowRight") showPhoto(current + 1);
});
let touchX = null;
lightbox.addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
lightbox.addEventListener("touchend", (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  touchX = null;
  if (Math.abs(dx) > 40) showPhoto(current + (dx < 0 ? 1 : -1));
}, { passive: true });

/* ---------- hide the floating button where it would cover a form or its own buttons ---------- */
const waWrap = document.querySelector(".wa-wrap");
const coverZones = new Set();
const zoneIO = new IntersectionObserver((entries) => {
  entries.forEach((e) => (e.isIntersecting ? coverZones.add(e.target) : coverZones.delete(e.target)));
  waWrap.classList.toggle("away", coverZones.size > 0);
}, { rootMargin: "0px 0px -35% 0px" });
["orderForm", "contact"].forEach((id) => zoneIO.observe(document.getElementById(id)));

/* ---------- WhatsApp bubble pops up once ---------- */
const bubble = document.getElementById("waBubble");
if (window.innerWidth >= 360) {
  setTimeout(() => {
    bubble.classList.add("show");
    setTimeout(() => bubble.classList.remove("show"), 6000);
  }, 3500);
}

/* ---------- custom order form ---------- */
const form = document.getElementById("orderForm");
const qty = form.elements.qty;
form.querySelectorAll("[data-step]").forEach((b) =>
  b.addEventListener("click", () => {
    qty.value = Math.max(1, (parseInt(qty.value, 10) || 1) + Number(b.dataset.step));
  })
);
const today = new Date();
form.elements.date.min = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = new FormData(form);
  if (!f.get("name").trim()) {
    toast("Please enter your name");
    form.elements.name.focus();
    return;
  }
  const lines = [MSG.orderGreeting, ""];
  if (MSG.orderIntro) lines.push(MSG.orderIntro, "");
  lines.push(
    `*Name:* ${f.get("name").trim()}`,
    `*Item:* ${f.get("item")}`,
    `*Quantity:* ${f.get("qty")}`,
  );
  if (f.get("date")) {
    const d = new Date(f.get("date") + "T00:00");
    lines.push(`*Needed by:* ${d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`);
  }
  if (f.get("notes").trim()) lines.push(`*Details:* ${f.get("notes").trim()}`);
  lines.push("");
  if (MSG.orderOutro) lines.push(MSG.orderOutro, "");
  lines.push(MSG.orderThanks);
  window.open(waLink(lines.join("\n")), "_blank", "noopener");
});

/* ---------- little hearts on tap ---------- */
if (!reduceMotion) {
  document.addEventListener("pointerdown", (e) => {
    if (e.target.closest("input, textarea, iframe, select")) return;
    for (let i = 0; i < 6; i++) {
      const s = document.createElement("span");
      s.className = "sparkle";
      s.textContent = i % 2 ? "♥" : "•";
      s.style.color = PALETTE[i % PALETTE.length];
      const ang = (Math.PI * 2 * i) / 6 + Math.random() * 0.5;
      const dist = 26 + Math.random() * 22;
      s.style.left = `${e.clientX - 6}px`;
      s.style.top = `${e.clientY - 10}px`;
      s.style.setProperty("--dx", `${Math.cos(ang) * dist}px`);
      s.style.setProperty("--dy", `${Math.sin(ang) * dist}px`);
      document.body.appendChild(s);
      s.addEventListener("animationend", () => s.remove());
    }
  });
}

document.getElementById("year").textContent = new Date().getFullYear();
