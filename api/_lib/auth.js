/* Password sign-in for the website editor.
   ADMIN_PASSWORD is set in Vercel (Project → Settings → Environment Variables).
   The session is a signed, HttpOnly cookie; changing the password signs everyone out. */
import { createHmac, createHash, timingSafeEqual } from "node:crypto";

const COOKIE = "oyh_editor";
const DAYS = 30;

function secret() {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) throw Object.assign(new Error("The editor is not set up yet: ADMIN_PASSWORD is missing in Vercel."), { status: 503 });
  return createHash("sha256").update(`${process.env.SESSION_SECRET || ""}|${pw}|oyh-editor`).digest();
}

const sign = (payload) => createHmac("sha256", secret()).update(payload).digest("base64url");

function safeEqual(a, b) {
  const x = createHash("sha256").update(String(a)).digest();
  const y = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(x, y);
}

export function checkPassword(given) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) secret(); // throws the "not set up" message
  return typeof given === "string" && given.length > 0 && safeEqual(given, pw);
}

function isLocal(req) {
  const host = String(req.headers.host || "");
  return host.startsWith("localhost") || host.startsWith("127.0.0.1");
}

export function sessionCookie(req) {
  const exp = Date.now() + DAYS * 864e5;
  const value = `${exp}.${sign(String(exp))}`;
  return `${COOKIE}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${DAYS * 86400}${isLocal(req) ? "" : "; Secure"}`;
}

export function clearCookie(req) {
  return `${COOKIE}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${isLocal(req) ? "" : "; Secure"}`;
}

export function isSignedIn(req) {
  const raw = String(req.headers.cookie || "")
    .split(/;\s*/)
    .find((c) => c.startsWith(`${COOKIE}=`));
  if (!raw) return false;
  const [exp, sig] = raw.slice(COOKIE.length + 1).split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, sign(exp));
}

export function requireSignIn(req) {
  if (!isSignedIn(req)) throw Object.assign(new Error("Please sign in again."), { status: 401 });
}
