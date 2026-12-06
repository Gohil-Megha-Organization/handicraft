/* =========================================================
   Settings — edit these two lines when needed
   ========================================================= */
const WHATSAPP_NUMBER = "919737652115";
const INSTAGRAM_URL = ""; // paste the Instagram profile link here, e.g. "https://instagram.com/orderyourhandicraft"

/* =========================================================
   WhatsApp messages (line breaks + *bold* render in WhatsApp)
   ========================================================= */
const waLink = (text) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;

const GENERAL_MESSAGE = [
  "Hello Megha,",
  "",
  "I found Order Your Handicraft online and I am interested in your handmade products.",
  "",
  "Could you please share:",
  "- Available designs",
  "- Prices",
  "- Custom order details",
  "",
  "Thank you.",
].join("\n");

const itemMessage = (item) => [
  "Hello Megha,",
  "",
  `I am interested in your *${item}*.`,
  "",
  "Could you please share:",
  "- Designs or photos",
  "- Sizes and prices",
  "- Time needed to make it",
  "",
  "Thank you.",
].join("\n");

document.querySelectorAll(".js-wa").forEach((a) => {
  a.href = waLink(GENERAL_MESSAGE);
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

/* ---------- Instagram button (no link yet) ---------- */
document.getElementById("instaBtn").addEventListener("click", () => {
  if (INSTAGRAM_URL) window.open(INSTAGRAM_URL, "_blank", "noopener");
  else toast("Instagram page coming soon!");
});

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
function setMenu(open) {
  burger.classList.toggle("open", open);
  navLinks.classList.toggle("open", open);
  document.body.classList.toggle("menu-open", open);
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

/* ---------- collections carousel: dots + active card ---------- */
const carousel = document.getElementById("carousel");
const cards = [...carousel.querySelectorAll(".card")];
const dotsWrap = document.getElementById("carouselDots");
const dotBtns = cards.map((card, i) => {
  const b = document.createElement("button");
  b.setAttribute("aria-label", `Show item ${i + 1}`);
  b.tabIndex = -1;
  b.addEventListener("click", () => card.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", inline: "start", block: "nearest" }));
  dotsWrap.appendChild(b);
  return b;
});
function updateDots() {
  const step = cards[1] ? cards[1].offsetLeft - cards[0].offsetLeft : 1;
  const atEnd = carousel.scrollLeft + carousel.clientWidth >= carousel.scrollWidth - 4;
  const i = atEnd ? cards.length - 1 : Math.round(carousel.scrollLeft / step);
  dotBtns.forEach((d, j) => d.classList.toggle("active", i === j));
}
carousel.addEventListener("scroll", () => requestAnimationFrame(updateDots), { passive: true });
updateDots();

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
  const lines = [
    "Hello Megha,",
    "",
    "I would like to place a custom order.",
    "",
    `*Name:* ${f.get("name").trim()}`,
    `*Item:* ${f.get("item")}`,
    `*Quantity:* ${f.get("qty")}`,
  ];
  if (f.get("date")) {
    const d = new Date(f.get("date") + "T00:00");
    lines.push(`*Needed by:* ${d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`);
  }
  if (f.get("notes").trim()) lines.push(`*Details:* ${f.get("notes").trim()}`);
  lines.push("", "Please let me know the price and timeline.", "", "Thank you.");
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
