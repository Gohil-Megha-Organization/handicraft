# Website editor (/admin): setup and how it works

Megha can change the website from her phone at **https://handicraft-nine.vercel.app/admin**. The editor's sections follow the website from top to bottom:

| Section | What she can change |
|---|---|
| Banner | Hand-written line, the line under her name (part of the `<h1>`), the pink-strip words, the scroll text, the Instagram link for the banner button (also in Contact; pasted app links and `@names` are turned into `https://www.instagram.com/name/` by `instagramUrl()` in `admin/shared.js`, and post links are refused), both banner photos with captions, descriptions and focus |
| Collections | Section titles and menu name; products (photo, name, description, order-form name, photo focus, hide, add, reorder) |
| Gallery | Section titles and menu name; gallery photos and descriptions |
| Meet the artist | Section titles, signature, photo, paragraphs, the three highlights, the bio and skills used in the structured data |
| How to order | The steps (2 to 6) and the custom order form's titles and button |
| Questions | Section titles and the FAQ |
| Contact | Section titles and note, Instagram and Facebook links, footer texts |
| WhatsApp messages | The general, product and custom-order messages, the pop-up and the product button text |
| Link preview & Google | The link preview picture (made in the browser, 1200 × 630 JPG), its title, description and alt text, the Google title, description, business description and keywords, and Search Console / Bing verification codes |

Every photo has a **Download** button (saved as JPG), and the Gallery section can download every website photo as one ZIP.

### Built for her phone
- **Section list:** on a phone (below 900 px) the editor opens on a list of the sections. Opening one adds a history step, so the phone's Back button and "‹ All sections" both return to the list. On a computer the list stays on the left as a sidebar.
- **Tap to open:** products, questions, WhatsApp messages, section titles and other rarely changed parts are `<details>` rows. Their open state survives redraws. When Publish finds a problem it opens the row that holds the red box.
- **"Changed" labels:** each section in the list is compared with the published content (`TAB_KEYS` in `admin/admin.js`).
- **Kept changes:** unpublished changes are kept in the browser's `localStorage` (`oyh-editor-draft`), with the list of photos uploaded but not yet published. They come back after a reload only if the published content is still the same version. Otherwise they are dropped and she is told. Publish, Undo and Sign out clear them.
- **Keyboard:** the publish bar slides away while the on-screen keyboard is open (detected with `visualViewport`). Pull-to-refresh is turned off in the editor.
- **Home screen app:** `admin/manifest.webmanifest` (scope `/admin/`) lets her add the editor to her home screen as "Editor". The sign-in page has a Show button for the password.

She cannot change the business name, her name, the phone number, the website address, the city, the map links or the design. Those stay with the developer in the `site` block of `content/site.json`, so they always match the Google Business Profile.

### Automatic texts
The Google title, meta description, link-preview title and description, business description and keywords are **automatic** unless she writes her own. They are built from the business details and the visible products by `autoTexts()` in `admin/shared.js`. That file is used by both the editor (for previews) and `api/_lib/render.js` (for the page), so the two always agree. The meta description and link-preview description are kept within about 160 characters. The link-preview title is the business name by default.

## How it works

```
Megha's phone ──► /admin (password) ──► /api/content ──► one commit on GitHub (main)
                                                              │
                         Vercel sees the commit and redeploys ◄┘  (live in about a minute)
```

- All editable content lives in `content/site.json`.
- `api/_lib/render.js` builds these from it:
  - the parts of `index.html` between `<!-- cms:name -->` markers: the Google tags and link-preview tags in `<head>`, the menu, every section's titles, banner, products, gallery, About, steps, order form, FAQ, contact, footer, the floating WhatsApp button, structured data, hero preload, and a JSON block (`#siteConfig`) that gives `script.js` the WhatsApp number and messages;
  - every `wa.me` link in `index.html` and `404.html`, which carry the current general message for visitors without JavaScript;
  - `sitemap.xml`, including every photo;
  - `llms.txt`.
- Pressing **Publish** makes **one commit** containing everything that changed: the new photos, `content/site.json`, the rebuilt `index.html`, `404.html`, `sitemap.xml` and `llms.txt`. Uploaded photos that are no longer used, including a replaced link-preview picture, are deleted in the same commit. Photos under `assets/photos/` are never deleted automatically.
- The link preview picture is drawn in her browser by `admin/card.js` (the pink card with her photos, or one photo with the business name), saved as a JPG under 300 KB (WhatsApp skips bigger ones) and uploaded like any photo. The server only accepts a JPG or PNG at about 1.91 : 1 for it.
- Photos are resized in her browser before they are uploaded: 1200 px on the long side, plus a 480 px copy for phones. They are saved as WebP, or as JPEG if her browser can't make WebP. Because a new file is drawn from the pixels only, hidden data such as the phone's **GPS location** is not published.
- The page is still plain static HTML. Google sees exactly the same page as before, and the site needs no database.

## One-time setup (about 10 minutes)

1. **Create a GitHub token for this repository only.**
   GitHub → your profile → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
   - Resource owner: **Gohil-Megha-Organization**. If it isn't listed, an organization owner must first allow fine-grained tokens: Organization → Settings → Personal access tokens.
   - Repository access: **Only select repositories** → `handicraft`.
   - Permissions → Repository → **Contents: Read and write**. Metadata: read-only is added automatically.
   - Expiration: up to one year. Put a reminder in your calendar, because publishing stops working when the token expires (the editor then shows "Something went wrong on the server").
2. **Add the settings in Vercel.** Project → Settings → Environment Variables, for Production:

   | Name | Value |
   |---|---|
   | `ADMIN_PASSWORD` | A long password Megha can type on her phone, for example four random words |
   | `GITHUB_TOKEN` | The token from step 1 |
   | `GITHUB_REPO` | `Gohil-Megha-Organization/handicraft` |
   | `GITHUB_BRANCH` | `main` |
   | `SESSION_SECRET` | Optional: any long random text, for example the output of `openssl rand -hex 32` |

   **Sign-in lock (recommended):** in Vercel, open Project → Storage (or Marketplace), choose **Upstash for Redis** on the free plan and connect it to this project. Vercel then adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` by itself. Without them, the lock only lasts while the same Vercel instance is running (see Security notes).

3. Commit and push this code. Vercel redeploys.
4. Open `/admin`, sign in and publish one small change to test it, for example a word in an FAQ answer. Check that a commit called "Website editor: …" appears on GitHub and that the site updates within a minute or two.
5. Give Megha the password in person or on a call, not in a group chat. Send her `EDITOR-GUIDE-FOR-MEGHA.md` (or paste it into WhatsApp).

## Working on the code after this

- **Always `git pull` before you start.** Megha's edits are commits on `main`.
- Don't edit `index.html` between `cms:` markers by hand; the next publish replaces those parts. To change that content, either:
  - use `/admin`, or
  - edit `content/site.json` and run `npm run render`.
  To change how a section looks, edit the matching function in `api/_lib/render.js` and run `npm run render`.
- A new editable text needs four small changes: a default in `admin/shared.js` (if it belongs to a section), validation in `validateEditable()`, a render function and its `cms:` marker in `index.html`, and a field in `admin/admin.js`. Add a test in `tests/render.test.mjs`.
- Locally the sign-in lock is kept in memory. Restart `npm run dev` to clear it, or set `LOGIN_LOCK_SECONDS=20` to test with a short lock.
- `npm run dev` starts the site and the editor at http://localhost:3000. The editor password is `ADMIN_PASSWORD` from `.env.local`, a local-only file that is never committed or deployed, or `dev` if that file is missing. Use `PORT=3001 npm run dev` if port 3000 is busy. It writes straight to your local files and never touches GitHub. To try the editor without changing your working copy, run `CMS_ROOT=/some/copy npm run dev`.
- `npm run check` confirms `index.html`, `sitemap.xml` and `llms.txt` match `content/site.json`, then runs the tests. It covers rendering, escaping, validation and the full editor flow against a temporary copy.
- To move to a custom domain, run `./set-domain.sh https://www.example.com`. It updates every file, including `content/site.json`, and re-renders.

## Security notes

- **Sign-in:** a single password and a signed, HttpOnly, SameSite=Strict cookie valid for 30 days. Changing `ADMIN_PASSWORD` in Vercel signs everyone out.
- **Sign-in lock:** after **3 wrong passwords** from the same internet connection (IP address), sign-in from that connection is refused for **15 minutes**, even with the right password. Other connections are not affected, and anyone already signed in stays signed in. IPv6 addresses are grouped by their first half (/64), so changing the end of the address does not reset the count. A right password resets the count, and wrong tries are forgotten 15 minutes after the last one.
  - **With Upstash connected:** the count is shared by every Vercel instance, so the lock always holds. If Upstash is unreachable, the editor falls back to memory rather than locking Megha out.
  - **Without Upstash:** the count lives in the memory of one Vercel instance and resets when Vercel starts a fresh one. It still stops casual guessing, but not a determined attacker.
  - **If Megha locks herself out:** she can wait 15 minutes, or switch between Wi-Fi and mobile data, which gives her a different IP. With Upstash you can also delete the key `oyh:login:lock:<her IP>` in the Upstash console.
  - **Still use a long password:** the lock limits one connection, but someone with many IP addresses could still guess slowly.
- **Cross-site requests:** changes to the site are only accepted from the editor page itself, which sends a custom header plus the SameSite cookie.
- **What the server accepts:**
  - it re-checks everything (text lengths, photo file names, link formats, `{item}` in the product message, the link-preview picture's type and shape, verification codes);
  - it builds the HTML with escaping;
  - it accepts only JPEG and WebP files, checked by their file signature.
- **Token scope:** the GitHub token can only touch this one repository.
- **Undo:** every change is a normal git commit, so any change can be undone with `git revert`.
- **Search engines:** `/admin` and `/api/` are blocked in `robots.txt` and send `noindex`.

## Troubleshooting

| What Megha sees | Cause | Fix |
|---|---|---|
| "The editor is not set up yet: …" | An environment variable is missing | Add it in Vercel, then redeploy |
| "Something went wrong on the server" when publishing | Usually an expired or wrong GitHub token | Make a new token and update `GITHUB_TOKEN`; Vercel → Logs shows the exact GitHub error |
| "The website was changed somewhere else…" | Someone else published, or the developer pushed, while she was editing | Reload `/admin` and make the change again |
| Published, but the site hasn't changed | The Vercel deployment is still running or failed | Vercel → Deployments |
| A new photo shows "shows after the website updates" in the editor | Normal for the first minute after publishing | Wait for the deployment |
| WhatsApp still shows the old link preview | WhatsApp keeps previews of links it has seen | Facebook Sharing Debugger → paste the address → "Scrape Again" (the editor has a button for it) |
