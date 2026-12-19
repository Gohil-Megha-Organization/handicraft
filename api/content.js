import { handle, send, readJson, sameSite } from "./_lib/http.js";
import { requireSignIn } from "./_lib/auth.js";
import { getStore, Conflict, gitBlobSha } from "./_lib/storage.js";
import { validateEditable, imagePaths, renderAll, IMAGE_PATH } from "./_lib/render.js";

/* GET: the current content (always the latest saved version, even before the site has redeployed).
   POST { version, content, uploads: [{ path, sha }] }: publish. Makes one commit with
   content/site.json, the rebuilt index.html, 404.html, sitemap.xml, llms.txt, any new photos,
   and removes uploaded photos that are no longer used. */
const CONTENT = "content/site.json";
const SECTIONS = {
  banner: "banner", hero: "banner photos", sections: "section titles", products: "collections", gallery: "gallery",
  about: "meet the artist", steps: "how to order", faq: "questions", links: "social links", footer: "footer",
  whatsapp: "WhatsApp messages", seo: "link preview and Google",
};

function describe(before, after) {
  const changed = Object.keys(SECTIONS).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  const parts = changed.map((k) => {
    if (k === "gallery") {
      const d = after.gallery.length - before.gallery.length;
      return d > 0 ? `add ${d} gallery photo${d > 1 ? "s" : ""}` : d < 0 ? `remove ${-d} gallery photo${d < -1 ? "s" : ""}` : "update gallery";
    }
    return `update ${SECTIONS[k]}`;
  });
  return parts.length ? parts.join(", ") : "no changes";
}

export default handle(async (req, res) => {
  requireSignIn(req);
  const store = getStore();

  if (req.method === "GET") {
    const head = await store.head();
    const file = await store.read(CONTENT, head);
    if (!file) return send(res, 500, { error: `${CONTENT} is missing from the repository.` });
    return send(res, 200, { content: JSON.parse(file.text), version: file.sha, storage: store.kind });
  }

  if (req.method !== "POST") return send(res, 405, { error: "Not allowed." });
  if (!sameSite(req)) return send(res, 403, { error: "Please use the editor page." });

  const body = await readJson(req);
  const editable = validateEditable(body.content);
  const uploads = (Array.isArray(body.uploads) ? body.uploads : []).slice(0, 400).filter(
    (u) => u && IMAGE_PATH.test(u.path) && u.path.startsWith("assets/uploads/") && /^[0-9a-f]{40}$/.test(u.sha)
  );

  for (let attempt = 0; ; attempt++) {
    const head = await store.head();
    const file = await store.read(CONTENT, head);
    if (!file || file.sha !== body.version) throw new Conflict();
    const current = JSON.parse(file.text);
    const next = { ...current, ...editable };
    const json = JSON.stringify(next, null, 2) + "\n";
    if (json === file.text) return send(res, 200, { ok: true, unchanged: true, version: file.sha, storage: store.kind });

    // every photo must already be on the site or have just been uploaded
    const before = imagePaths(current), after = imagePaths(next);
    const uploaded = new Map(uploads.map((u) => [u.path, u.sha]));
    for (const p of after) {
      if (!before.has(p) && !uploaded.has(p)) return send(res, 400, { error: "One of the photos did not finish uploading. Please add it again." });
    }

    const index = await store.read("index.html", head);
    const notFound = await store.read("404.html", head);
    const generated = renderAll({ index: index.text, notFound: notFound?.text }, next);
    const files = [
      { path: CONTENT, text: json },
      ...Object.entries(generated).map(([path, text]) => ({ path, text })),
      ...[...after].filter((p) => !before.has(p)).map((p) => ({ path: p, blobSha: uploaded.get(p) })),
      ...[...before].filter((p) => p.startsWith("assets/uploads/") && !after.has(p)).map((p) => ({ path: p, delete: true })),
    ];

    try {
      await store.commit(head, files, `Website editor: ${describe(current, next)}`);
      return send(res, 200, { ok: true, version: gitBlobSha(json), storage: store.kind });
    } catch (e) {
      // someone else saved at the same moment: try again on top of their change
      if (e instanceof Conflict && attempt < 2) continue;
      throw e;
    }
  }
});
