# Launch checklist — Order Your Handicraft

## 1. Before going live
- [x] Hosted on Vercel: https://handicraft-nine.vercel.app (deploys from `main`).
- [ ] Buy a domain, add it in Vercel (Project → Settings → Domains), then run `./set-domain.sh https://your-real-domain.com`. It moves every file to the new address (link previews, canonical link, structured data, `robots.txt`, `sitemap.xml`, `llms.txt`, `content/site.json`).
- [ ] Set up the website editor once (`EDITOR-SETUP.md`), so Megha can add photos herself.
- [ ] Ask Megha to confirm the product list, pick-up and delivery, and the FAQ answers (they are also in the structured data in `index.html`).
- [ ] When the Instagram page is ready, add it in the editor under **Links**. The Instagram button, footer link and structured data update together.

## 2. Check the link preview
- [ ] Paste the live link into https://developers.facebook.com/tools/debug/ and press "Scrape Again". WhatsApp and Instagram use the same preview.
- [ ] Send the link to yourself on WhatsApp. It should show the pink "Order Your Handicraft" image, title and description.
- [ ] Test the structured data at https://search.google.com/test/rich-results.

## 3. Google (the biggest effect on local ranking)
- [ ] **Google Search Console** (https://search.google.com/search-console): add the site, choose "HTML tag", paste the code in the editor (**Link preview & Google → Google tools**) and publish, then submit `sitemap.xml`.
- [ ] **Google Business Profile**: add the website link, choose accurate categories (for example "Handicraft" and "Gift shop"), upload 10 or more real photos of her work, and post new work regularly.
- [ ] Ask happy customers to leave a Google review. Real reviews are the strongest local ranking signal. Never buy or write fake ones.
- [ ] Keep the name and phone exactly the same everywhere: **Order Your Handicraft**, **+91 97376 52115**.

## 4. Other places
- [ ] **Bing Webmaster Tools** (https://www.bing.com/webmasters): import from Search Console. Bing also feeds ChatGPT and Copilot search.
- [ ] Put the website link in the Instagram bio and the WhatsApp Business profile.
- [ ] Optional free listings with the same name and phone: Justdial, IndiaMART, Apple Business Connect (for Apple Maps).

## What the site already does
- Title, description and keywords for "handmade dream catchers, keychains, mobile cover decoration and gifts in Ahmedabad", written automatically from the products (and editable in the editor).
- Link previews with a 1200×630 picture for WhatsApp, Facebook, Instagram, LinkedIn and X. Megha can remake it in the editor (**Link preview & Google**).
- Structured data for Google, Maps and AI assistants: business, founder, location and map pin, products, and FAQ (built from `content/site.json`, so it always matches the page).
- Every photo is listed in `sitemap.xml` for Google Images, with a description (alt text) on each one.
- Self-hosted fonts, phone-sized copies of the photos, caching and security headers (`vercel.json`), and a branded 404 page.
- A visible FAQ section, `robots.txt` that allows search and AI crawlers, `sitemap.xml`, and `llms.txt` (a plain summary for AI assistants).
- Fast, mobile-first page with no heavy images, and icons for phones and browser tabs.

No website can guarantee a top ranking. Real photos, regular Google posts and genuine reviews make the biggest difference over time.
