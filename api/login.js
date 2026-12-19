import { handle, send, readJson, sameSite } from "./_lib/http.js";
import { checkPassword, sessionCookie, clearCookie, isSignedIn } from "./_lib/auth.js";
import { loginLimiter, clientIp, lockMinutes } from "./_lib/ratelimit.js";

/* GET: am I signed in?  POST {password}: sign in.  DELETE: sign out.
   3 wrong passwords from one internet connection lock sign-in there for 15 minutes (see _lib/ratelimit.js). */

function locked(res, seconds) {
  const minutes = Math.ceil(seconds / 60);
  return send(res, 429, {
    error: `Too many wrong passwords. For safety, sign-in is locked on this internet connection for ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    retryAfter: seconds,
  }, { "Retry-After": String(seconds) });
}

export default handle(async (req, res) => {
  if (req.method === "GET") return send(res, 200, { signedIn: isSignedIn(req) });
  if (!sameSite(req)) return send(res, 403, { error: "Please use the editor page to sign in." });

  if (req.method === "DELETE") return send(res, 200, { ok: true }, { "Set-Cookie": clearCookie(req) });
  if (req.method !== "POST") return send(res, 405, { error: "Not allowed." });

  const ip = clientIp(req);
  const status = await loginLimiter.status(ip);
  if (status.locked) return locked(res, status.locked); // even the right password waits until the lock ends

  const { password } = await readJson(req, 10_000);
  if (!checkPassword(password)) {
    await new Promise((r) => setTimeout(r, 800)); // slows down guessing
    const result = await loginLimiter.fail(ip);
    if (result.locked) return locked(res, result.locked);
    return send(res, 401, {
      error: `That password is not right. ${result.left} ${result.left === 1 ? "try" : "tries"} left before sign-in is locked for ${lockMinutes()} minute${lockMinutes() === 1 ? "" : "s"}.`,
      attemptsLeft: result.left,
    });
  }
  await loginLimiter.clear(ip);
  send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(req) });
});
