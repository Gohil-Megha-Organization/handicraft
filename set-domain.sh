#!/usr/bin/env bash
# Usage: ./set-domain.sh https://www.example.com
# Puts the real website address into every file that needs it (link previews, Google, sitemap).
set -euo pipefail
new="${1:?Give the full address, e.g. ./set-domain.sh https://www.example.com}"
new="${new%/}"
cd "$(dirname "$0")"
grep -rl "https://your-domain.com" index.html robots.txt sitemap.xml llms.txt \
  | xargs sed -i "s#https://your-domain.com#${new}#g"
echo "Done. Domain set to ${new}"
