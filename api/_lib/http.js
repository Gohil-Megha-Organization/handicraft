/* Small helpers shared by the /api functions (plain Node request/response, so they run on Vercel and in scripts/dev.mjs). */

export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

export async function readJson(req, limitBytes = 4_000_000) {
  // Vercel already parses JSON bodies; the local dev server does not
  if (req.body !== undefined && req.body !== null && req.body !== "") {
    if (typeof req.body === "string") return JSON.parse(req.body);
    if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString("utf8"));
    return req.body;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limitBytes) throw Object.assign(new Error("That upload is too large."), { status: 413 });
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

/** Mutating requests must come from the editor page itself (blocks cross-site form posts). */
export function sameSite(req) {
  return req.headers["x-requested-with"] === "oyh-editor";
}

export function handle(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      const status = err.status || (err instanceof SyntaxError ? 400 : 500);
      if (status >= 500) console.error(err);
      send(res, status, { error: status >= 500 ? "Something went wrong on the server. Please try again in a minute." : err.message });
    }
  };
}
