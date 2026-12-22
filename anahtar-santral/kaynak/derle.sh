#!/usr/bin/env bash
# Telefon motorunu (SIP.js dahil) tek bir tarayıcı dosyasına derler: public/js/santral-telefon-motoru.js
# Gerekenler: xrecrm klasöründe pnpm install yapılmış olmalı (sip.js ve esbuild oradan alınır).
set -euo pipefail
cd "$(dirname "$0")"
XRE=../../xrecrm
"$XRE/node_modules/.bin/esbuild" telefon-motoru.ts --bundle --format=esm --target=es2020 --minify --legal-comments=eof \
  --alias:sip.js="$XRE/node_modules/sip.js" --outfile=../public/js/santral-telefon-motoru.js
