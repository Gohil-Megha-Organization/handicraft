# Launch checklist — Order Your Handicraft

## 1. Before going live
- [ ] Buy the domain and host the folder (Netlify, Vercel, GitHub Pages or Hostinger all work; HTTPS must be on).
- [ ] Run `./set-domain.sh https://your-real-domain.com` once. It writes the real address into the link preview tags, the canonical link, the structured data, `robots.txt`, `sitemap.xml` and `llms.txt`.
- [ ] Ask Megha to confirm the product list, pick-up and delivery, and the FAQ answers (they are also in the structured data in `index.html`).
- [ ] When the Instagram page is ready, set `INSTAGRAM_URL` in `script.js` and add the same link to `"sameAs"` in the structured data in `index.html`.

## 2. Check the link preview
- [ ] Paste the live link into https://developers.facebook.com/tools/debug/ and press "Scrape Again". WhatsApp and Instagram use the same preview.
- [ ] Send the link to yourself on WhatsApp. It should show the pink "Order Your Handicraft" image, title and description.
- [ ] Test the structured data at https://search.google.com/test/rich-results.

## 3. Google (the biggest effect on local ranking)
- [ ] **Google Search Console** (https://search.google.com/search-console): add the site, paste the verification tag into `index.html` where the comment says, then submit `sitemap.xml`.
- [ ] **Google Business Profile**: add the website link, choose accurate categories (for example "Handicraft" and "Gift shop"), upload 10 or more real photos of her work, and post new work regularly.
- [ ] Ask happy customers to leave a Google review. Real reviews are the strongest local ranking signal. Never buy or write fake ones.
- [ ] Keep the name and phone exactly the same everywhere: **Order Your Handicraft**, **+91 97376 52115**.

## 4. Other places
- [ ] **Bing Webmaster Tools** (https://www.bing.com/webmasters): import from Search Console. Bing also feeds ChatGPT and Copilot search.
- [ ] Put the website link in the Instagram bio and the WhatsApp Business profile.
- [ ] Optional free listings with the same name and phone: Justdial, IndiaMART, Apple Business Connect (for Apple Maps).

## What the site already does
- Title, description and keywords for "handmade dream catchers, keychains, mobile cover decoration and gifts in Ahmedabad".
- Link previews with a 1200×630 image (`assets/og-image.jpg`) for WhatsApp, Facebook, Instagram, LinkedIn and X.
- Structured data for Google, Maps and AI assistants: business, founder, location and map pin, products, and FAQ.
- A visible FAQ section, `robots.txt` that allows search and AI crawlers, `sitemap.xml`, and `llms.txt` (a plain summary for AI assistants).
- Fast, mobile-first page with no heavy images, and icons for phones and browser tabs.

No website can guarantee a top ranking. Real photos, regular Google posts and genuine reviews make the biggest difference over time.
