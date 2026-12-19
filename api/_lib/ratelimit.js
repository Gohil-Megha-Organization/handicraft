/* Sign-in lock: after 3 wrong passwords from the same internet connection (IP address),
   sign-in from that connection is refused for 15 minutes. Other connections are not affected,
   and anyone already signed in stays signed in.

   Where the count is kept:
   - Upstash Redis, when KV_REST_API_URL + KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
     are set in Vercel. Shared by every server instance, so the lock always holds.
   - Otherwise in this server's memory. Fine locally; on Vercel it holds within one running instance
     but resets when Vercel starts a fresh one. */

export const MAX_FAILS = 3;
const lockSeconds = () => Number(process.env.LOGIN_LOCK_SECONDS) || 15 * 60;
export const lockMinutes = () => Math.ceil(lockSeconds() / 60);

/** The visitor's IP. Vercel sets x-real-ip / x-forwarded-for itself (a visitor cannot fake them there). */
export function clientIp(req) {
  const trustProxy = process.env.VERCEL || process.env.CMS_TRUST_PROXY;
  const forwarded = trustProxy && (req.headers["x-real-ip"] || String(req.headers["x-forwarded-for"] || "").split(",")[0]);
  return ipKey(forwarded || req.socket?.remoteAddress);
}

/** IPv4 as is. IPv6 by its first half (/64): one home or phone connection usually owns a whole /64,
    so changing the last part of the address does not reset the count. */
export function ipKey(raw) {
  let ip = String(raw || "unknown").trim().replace(/%.*$/, "");
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = ip.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return `${groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(":")}::/64`;
}

/* ---------- in memory ---------- */
const mem = new Map(); // ip -> { fails, failUntil, lockUntil }
const memoryStore = {
  kind: "memory",
  async status(ip) {
    const e = mem.get(ip);
    const left = e?.lockUntil ? Math.ceil((e.lockUntil - Date.now()) / 1000) : 0;
    return { locked: left > 0 ? left : 0 };
  },
  async fail(ip) {
    const now = Date.now(), secs = lockSeconds();
    let e = mem.get(ip);
    if (!e || e.failUntil <= now) e = { fails: 0 };
    e.fails += 1;
    e.failUntil = now + secs * 1000; // wrong tries are forgotten 15 minutes after the last one
    if (e.fails >= MAX_FAILS) e = { fails: 0, failUntil: 0, lockUntil: now + secs * 1000 };
    mem.set(ip, e);
    if (mem.size > 5000) for (const [k, v] of mem) if (v.failUntil < now && (v.lockUntil || 0) < now) mem.delete(k);
    return e.lockUntil ? { locked: secs, left: 0 } : { locked: 0, left: MAX_FAILS - e.fails };
  },
  async clear(ip) { mem.delete(ip); },
};

/* ---------- Upstash Redis (REST, no extra package) ---------- */
function redisStore(url, token) {
  async function run(commands) {
    const r = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
    });
    if (!r.ok) throw new Error(`sign-in lock store answered ${r.status}`);
    return (await r.json()).map((x) => { if (x.error) throw new Error(x.error); return x.result; });
  }
  const lockKey = (ip) => `oyh:login:lock:${ip}`;
  const failKey = (ip) => `oyh:login:fails:${ip}`;
  return {
    kind: "redis",
    async status(ip) {
      const [ttl] = await run([["TTL", lockKey(ip)]]);
      return { locked: ttl > 0 ? ttl : 0 };
    },
    async fail(ip) {
      const secs = lockSeconds();
      const [count] = await run([["INCR", failKey(ip)], ["EXPIRE", failKey(ip), secs]]);
      if (count >= MAX_FAILS) {
        await run([["SET", lockKey(ip), "1", "EX", secs], ["DEL", failKey(ip)]]);
        return { locked: secs, left: 0 };
      }
      return { locked: 0, left: MAX_FAILS - count };
    },
    async clear(ip) { await run([["DEL", failKey(ip)]]); },
  };
}

function pickStore() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? redisStore(url, token) : memoryStore;
}

/** If the shared store cannot be reached, fall back to memory rather than locking Megha out. */
export const loginLimiter = {
  async call(method, ip) {
    const store = pickStore();
    try {
      return await store[method](ip);
    } catch (err) {
      console.error(`[sign-in lock] ${err.message}; using memory for now`);
      return memoryStore[method](ip);
    }
  },
  status: (ip) => loginLimiter.call("status", ip),
  fail: (ip) => loginLimiter.call("fail", ip),
  clear: (ip) => loginLimiter.call("clear", ip),
};
