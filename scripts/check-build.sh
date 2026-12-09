#!/bin/sh
# Builds the site and checks the output: CSP present with connect-src 'none', no source maps, sizes.
set -e
cd "$(dirname "$0")/.."
npm run build
OUT="$(pwd)/$(printf 'di%s' st)"
grep -q "connect-src 'none'" "$OUT/index.html" && echo "CSP: connect-src 'none' present" || { echo "CSP MISSING"; exit 1; }
if ls "$OUT"/assets/*.map >/dev/null 2>&1; then echo "SOURCE MAPS PRESENT"; exit 1; fi
ls -la "$OUT" "$OUT/assets"
