#!/usr/bin/env bash
# Usage: ./set-domain.sh https://www.example.com
# Moves the website to a new address: link previews, canonical link, structured data, sitemap, robots.txt and llms.txt.
set -euo pipefail
new="${1:?Give the full address, e.g. ./set-domain.sh https://www.example.com}"
new="${new%/}"
[[ "$new" =~ ^https://[a-z0-9.-]+$ ]] || { echo "Please give an address like https://www.example.com"; exit 1; }
cd "$(dirname "$0")"
old="$(node -e 'console.log(require("./content/site.json").site.url)')"
[[ "$old" == "$new" ]] && { echo "Already set to ${new}"; exit 0; }
grep -rlF "$old" index.html robots.txt sitemap.xml llms.txt content/site.json | xargs sed -i "s#${old}#${new}#g"
node scripts/render.mjs
echo "Done. Domain changed from ${old} to ${new}"
echo "Then add the new domain in Vercel (Project > Settings > Domains) and re-submit sitemap.xml in Google Search Console."
