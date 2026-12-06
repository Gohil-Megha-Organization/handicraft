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
  else toast("📸 Instagram page coming soon!");
});

/* ---------- hero mandala ---------- */
(function buildMandala() {
  const ns = "http://www.w3.org/2000/svg";
  const petals = document.getElementById("petals");
  const dots = document.getElementById("mandalaDots");
  const inner = document.getElementById("inner");
  for (let i = 0; i < 16; i++) {
    const a = (360 / 16) * i;
    const p = document.createElementNS(ns, "use");
    p.setAttribute("href", "#petal");
    p.setAttribute("transform", `rotate(${a} 100 100)`);
    petals.appendChild(p);
    const d = document.createElementNS(ns, "use");
    d.setAttribute("href", "#dot");
    d.setAttribute("transform", `rotate(${a + 11.25} 100 100)`);
    dots.appendChild(d);
  }
  for (let i = 0; i < 8; i++) {
    const c = document.createElementNS(ns, "circle");
    const rad = (45 * i * Math.PI) / 180;
    c.setAttribute("cx", 100 + Math.cos(rad) * 29);
    c.setAttribute("cy", 100 + Math.sin(rad) * 29);
    c.setAttribute("r", 5);
    inner.appendChild(c);
  }
})();

/* ---------- arch tilts with mouse (desktop) or phone tilt ---------- */
const arch = document.getElementById("arch");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function tilt(x, y) { // x, y in -1..1
  arch.style.transform = `perspective(700px) rotateY(${x * 10}deg) rotateX(${-y * 10}deg)`;
}
if (!reduceMotion) {
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    tilt((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  });
  window.addEventListener("deviceorientation", (e) => {
    if (e.gamma == null) return;
    tilt(Math.max(-1, Math.min(1, e.gamma / 30)), Math.max(-1, Math.min(1, (e.beta - 45) / 30)));
  });
}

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
const dotsWrap = document.getElementById("dots");
const dotBtns = cards.map((card, i) => {
  const b = document.createElement("button");
  b.setAttribute("aria-label", `Show item ${i + 1}`);
  b.addEventListener("click", () => card.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", inline: "center", block: "nearest" }));
  dotsWrap.appendChild(b);
  return b;
});
const cardIO = new IntersectionObserver(
  (entries) => entries.forEach((e) => {
    e.target.classList.toggle("in-view", e.isIntersecting);
    if (e.isIntersecting) {
      const i = cards.indexOf(e.target);
      dotBtns.forEach((d, j) => d.classList.toggle("active", i === j));
    }
  }),
  { root: carousel, threshold: 0.7 }
);
cards.forEach((c) => cardIO.observe(c));

/* ---------- WhatsApp bubble pops up once ---------- */
const bubble = document.getElementById("waBubble");
setTimeout(() => {
  bubble.classList.add("show");
  setTimeout(() => bubble.classList.remove("show"), 6000);
}, 3500);
bubble.addEventListener("click", () => window.open(waLink(GENERAL_MESSAGE), "_blank", "noopener"));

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

/* ---------- golden sparkles on tap ---------- */
if (!reduceMotion) {
  document.addEventListener("pointerdown", (e) => {
    if (e.target.closest("input, textarea, iframe")) return;
    for (let i = 0; i < 6; i++) {
      const s = document.createElement("span");
      s.className = "sparkle";
      s.textContent = i % 2 ? "✦" : "•";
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
