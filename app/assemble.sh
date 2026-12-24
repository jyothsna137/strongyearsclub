#!/usr/bin/env bash
# Collects only the public files into _site. Database files, prompts and tests are never published.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf _site && mkdir _site
cp -r index.html CNAME photos brand _site/
if grep -q 'url: "https://' app/public/config.js; then
  (cd app && npm run build -- --base-href /app/)
  cp -r app/dist/syc-app/browser _site/app
  echo "Published the website and the app"
else
  echo "Published the website only. app/public/config.js has no Supabase address yet."
fi
