/* Where the website files live.
   - On Vercel: the GitHub repository. Saving makes one commit, and Vercel redeploys the site from it.
     Needs GITHUB_TOKEN (fine-grained token with "Contents: read and write" on this repository only)
     and GITHUB_REPO ("owner/name"); GITHUB_BRANCH defaults to "main".
   - Locally (CMS_STORAGE=local, used by `npm run dev`): the files on this computer. */
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, unlink, copyFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

export class Conflict extends Error {
  constructor() {
    super("The website was changed somewhere else while you were editing. Please reload the editor and make your change again.");
    this.status = 409;
  }
}

export const gitBlobSha = (buf) => {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf, "utf8");
  return createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex");
};

export function getStore() {
  return process.env.CMS_STORAGE === "local" ? localStore(process.env.CMS_ROOT || process.cwd()) : githubStore();
}

/* ---------- GitHub ---------- */
function githubStore() {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO;
  const branch = process.env.GITHUB_BRANCH || "main";
  if (!token || !repo || !/^[\w.-]+\/[\w.-]+$/.test(repo))
    throw Object.assign(new Error("The editor is not set up yet: GITHUB_TOKEN or GITHUB_REPO is missing in Vercel."), { status: 503 });

  async function call(method, path, body) {
    const r = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "site-editor",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) {
      const detail = (await r.text()).slice(0, 300);
      throw Object.assign(new Error(`GitHub ${method} ${path} failed with ${r.status}: ${detail}`), { githubStatus: r.status });
    }
    return r.status === 204 ? null : r.json();
  }
  const encodePath = (p) => p.split("/").map(encodeURIComponent).join("/");

  return {
    kind: "github",
    async head() {
      return (await call("GET", `/git/ref/heads/${encodeURIComponent(branch)}`)).object.sha;
    },
    async read(path, ref) {
      try {
        const r = await call("GET", `/contents/${encodePath(path)}?ref=${ref}`);
        return { text: Buffer.from(r.content, "base64").toString("utf8"), sha: r.sha };
      } catch (e) {
        if (e.githubStatus === 404) return null;
        throw e;
      }
    },
    async putBlob(buf) {
      return (await call("POST", "/git/blobs", { content: buf.toString("base64"), encoding: "base64" })).sha;
    },
    async commit(base, files, message) {
      const parent = await call("GET", `/git/commits/${base}`);
      const tree = await call("POST", "/git/trees", {
        base_tree: parent.tree.sha,
        tree: files.map((f) =>
          f.delete ? { path: f.path, mode: "100644", type: "blob", sha: null }
          : f.blobSha ? { path: f.path, mode: "100644", type: "blob", sha: f.blobSha }
          : { path: f.path, mode: "100644", type: "blob", content: f.text }
        ),
      });
      const commit = await call("POST", "/git/commits", { message, tree: tree.sha, parents: [base] });
      try {
        await call("PATCH", `/git/refs/heads/${encodeURIComponent(branch)}`, { sha: commit.sha, force: false });
      } catch (e) {
        if (e.githubStatus === 422 || e.githubStatus === 409) throw new Conflict();
        throw e;
      }
      return commit.sha;
    },
  };
}

/* ---------- files on this computer (development) ---------- */
function localStore(root) {
  const base = resolve(root);
  const inRoot = (p) => {
    const full = resolve(base, p);
    if (full !== base && !full.startsWith(base + sep)) throw new Error(`Refusing to touch a file outside the project: ${p}`);
    return full;
  };
  const tmp = join(base, ".cms-tmp");
  const head = async () => gitBlobSha(await readFile(inRoot("content/site.json")));

  return {
    kind: "local",
    head,
    async read(path) {
      try {
        const buf = await readFile(inRoot(path));
        return { text: buf.toString("utf8"), sha: gitBlobSha(buf) };
      } catch (e) {
        if (e.code === "ENOENT") return null;
        throw e;
      }
    },
    async putBlob(buf) {
      const sha = gitBlobSha(buf);
      await mkdir(tmp, { recursive: true });
      await writeFile(join(tmp, sha), buf);
      return sha;
    },
    async commit(baseSha, files, message) {
      if ((await head()) !== baseSha) throw new Conflict();
      for (const f of files) {
        const full = inRoot(f.path);
        if (f.delete) { await unlink(full).catch(() => {}); continue; }
        await mkdir(dirname(full), { recursive: true });
        if (f.blobSha) await copyFile(join(tmp, f.blobSha), full);
        else await writeFile(full, f.text);
      }
      console.log(`[editor] saved locally: ${message}`);
      return head();
    },
  };
}
