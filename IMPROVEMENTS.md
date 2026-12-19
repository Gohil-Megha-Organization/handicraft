# Site review: findings, changes and next steps (19 Dec 2026)

**What was reviewed:** the live site at https://handicraft-nine.vercel.app (response headers, every public path, Lighthouse mobile run) and the code in this repository.

## What was wrong on the live site

| # | Finding | Evidence | Impact |
|---|---|---|---|
| 1 | Internal files were public: the client notes for the `site-steward` agent, the SEO checklist and the domain script | `/.claude/agents/site-steward.md`, `/SEO-LAUNCH.md` and `/set-domain.sh` all returned **200** | Private notes about the client could be read by anyone |
| 2 | The hero photo was downloaded twice | The preload fetched the 640 px file, then the image chose the 1200 px file | Slower main photo (LCP 3.4 s) |
| 3 | Google Fonts blocked the first paint | Lighthouse: render-blocking about 870 ms | Slower first paint on mobile data |
| 4 | Oversized images | Lighthouse: about **1,022 KB** wasted. Thumbnails shown 112 px wide were loading 640–900 px photos | 1.4 MB page on a phone |
| 5 | No browser caching for photos | Every photo sent `cache-control: max-age=0, must-revalidate` | Every repeat visit re-checks about 40 photos |
| 6 | Only one security header (HSTS) | No `nosniff`, referrer policy, content security policy or frame protection | Weaker protection; best-practice gap |
| 7 | Plain-text 404 page | `/nope` showed Vercel's default text | Lost visitors from old or typed links |
| 8 | The same photo appeared twice in the gallery | `keychains-dreamcatcher.webp` and `-metal.webp` were identical files with different captions | Looked careless; wasted 150 KB |
| 9 | `set-domain.sh` no longer worked | It searched for `https://your-domain.com`, which is gone | Moving to a real domain would have missed every file |
| 10 | The sitemap listed only the link-preview image | No gallery or product photos | Google Images finds her work more slowly |
| 11 | The structured data used a dream catcher photo as Megha's picture | `Person.image` | Google could show it as her photo |
| 12 | The brand link's spoken name didn't match its visible text | Lighthouse accessibility audit | Screen-reader mismatch |
| 13 | The gallery had no next / previous control | You had to close and reopen for each photo | Clumsy on phones |
| 14 | Six unused photo files in the repository | Not referenced anywhere | Clutter |
| 15 | Every photo or text change needed the developer | Static HTML only | Megha couldn't keep the site fresh |

## What was changed

- **Website editor at `/admin`** for Megha: gallery, products, home and About photos and text, FAQ, and Instagram and Facebook links. Password protected, mobile-first, in the site's colours. Publishing makes one GitHub commit and Vercel redeploys. See `EDITOR-SETUP.md`, and `EDITOR-GUIDE-FOR-MEGHA.md` for Megha.
- **One source of truth:** `content/site.json` drives the gallery, product cards, order-form choices, FAQ, structured data, sitemap and `llms.txt`. That keeps the FAQ structured data matching the visible FAQ word for word, and hidden products disappear from the page, the order form and the structured data together.
- **Speed:**
  - fonts are self-hosted (3 files, about 128 KB);
  - the hero preload is correct and the main photo loads with high priority;
  - 480 px versions of 26 photos are used through `srcset`;
  - the size hints match how wide each photo really shows;
  - the gallery loads the large photo only when it is opened.
- **Caching and security** in `vercel.json`:
  - one-year caching for fonts and uploaded photos (their names are unique), one week for the existing photos;
  - added `nosniff`, a referrer policy, a permissions policy, frame protection and a content security policy (tested in Chrome with no blocks).
- **Hidden from the public website** by `.vercelignore`: internal notes, scripts, tests, `content/` and all `.md` files.
- **Branded 404 page** with buttons to go home or chat on WhatsApp.
- **Gallery:** next and previous arrows, swipe, and the arrow keys.
- **Clean-up:**
  - removed the duplicate gallery photo and six unused files;
  - fixed `set-domain.sh`;
  - added every photo to the sitemap;
  - removed the wrong `Person.image`;
  - fixed the brand link's accessible name;
  - the web manifest icon is now marked "any";
  - the no-JavaScript WhatsApp links use the current one-line message;
  - `robots.txt` blocks only `/admin` and `/api/`.
- **Tests:** `npm run check` runs 16 automated tests. A 32-step browser test also passed in headless Chrome. It covered phone and desktop layout, the lightbox and swipe, the 404 page, and the editor flow: sign-in, upload of a 12 MP photo with GPS data (the published file had no location data), publish, hide a product, and links.

### Before and after (Lighthouse, mobile)

| | Live site before | After (local server with Brotli) |
|---|---|---|
| Performance | 90 | **94** |
| First Contentful Paint | 1.9 s | **1.5 s** |
| Largest Contentful Paint | 3.4 s | **3.1 s** |
| Page weight | 1,393 KB | **829 KB** |
| Accessibility / Best practices / SEO | 100 / 100 / 100 | 100 / 100 / 100 |

The "after" run is local, so run Lighthouse again on Vercel after deploying.

## Before going live with these changes

1. Read the changes (`git status`, `git diff`), then commit and push.
2. Set up the editor once: a GitHub token plus four Vercel environment variables (`EDITOR-SETUP.md`, about 10 minutes).
3. After deploying, check:
   - `/admin` loads;
   - `/.claude/agents/site-steward.md` and `/SEO-LAUNCH.md` now return 404;
   - the Google Map still shows;
   - a test publish appears on the site.

## Recommended next steps (not done, because they need a decision, money or Megha)

1. **Buy a domain** (for example `orderyourhandicraft.in`), then run `./set-domain.sh`. This is the only way to stop Google labelling the result "Vercel", and a brand domain ranks better.
2. **Google Search Console and Bing Webmaster Tools:** submit `sitemap.xml` (now with every photo).
3. **Megha adds real photos for Photo Embroidery and Saree Latkans** through the editor. These two still show drawings.
4. **Instagram link** through the editor once her page is live. It also adds the link to the structured data automatically.
5. **Google reviews:** ask happy customers to mention the item, the finishing and her name. This helps local ranking and the AI overview more than anything on the page.
6. **Optional, needs Megha's approval:** a photo of Megha at work for the About section. It builds trust and lets her `Person` entry have a real picture.
7. **Optional SEO growth:** one page per craft (for example "Lippan art in Ahmedabad", "Mobile cover decoration in Ahmedabad"). Each would carry its own gallery, text and FAQ, generated from `content/site.json`. This is the biggest remaining step towards ranking for individual crafts. It needs a little unique text from Megha per craft so the pages aren't thin.
8. **Optional:** Search Console may list "Product snippets" warnings (no price) for the products in the structured data. They are harmless, since prices are on request, and they don't affect ranking.
9. **Minor:** the Google Maps embed loads heavy Google scripts when scrolled near. A click-to-load map would save data on phones.

## Update: the editor follows the website, plus link preview and downloads (19 Dec 2026)

- **Wrong surname in the link preview, fixed.** The picture WhatsApp and Facebook showed (`assets/og-image.jpg`) still said "BY MEGHA CHAUHAN". It was redrawn with "BY MEGHA GOHIL" in the same design and the old file was removed.
- **Editor tabs in website order:** Banner, Collections, Gallery, Meet the artist, How to order, Questions, Contact, plus WhatsApp messages and Link preview & Google. Every visible text is now editable, including the menu names, section headings (with `*stars*` for the pink handwriting), steps, highlights and footer.
- **Link preview maker:** Megha can make a new 1200 × 630 picture in the editor (the pink card with two of her photos, or one photo with the business name), preview it as a WhatsApp card, and publish it.
- **Automatic SEO texts:** the title, meta description (now kept within about 160 characters, so Google does not cut it), link-preview texts, business description and keywords are written from the products and update when a product is added or hidden. She can still write her own. A checklist shows what is done and what would help.
- **WhatsApp messages** are editable with a live preview, a "Try it in WhatsApp" link and "Use the recommended text". `{item}` is checked, and messages that must be one line stay one line. Every WhatsApp link, including the 404 page, uses the current message.
- **Photo focus:** for banner, product and About photos she can choose which part stays visible when the photo is cut to shape.
- **Downloads:** every photo has a Download button (saved as JPG), and the Gallery tab downloads every website photo as one ZIP.
- **Locked on purpose:** business name, her name, phone, city and map links, so they always match the Google Business Profile.
- Tests: 29 automated tests (`npm run check`). A browser run covered every tab at phone size with no sideways scrolling or console errors, a new link preview made with the photo picker and published (the old picture was deleted), and the single and ZIP downloads (the ZIP was checked with `unzip -t`).
