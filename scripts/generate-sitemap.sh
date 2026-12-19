#!/bin/sh
# Generates public/sitemap.xml for the published site (the React application)
# and points public/robots.txt at it.
#
# The production domain is the owner's: tka-egypt.com.
#
# Usage: sh scripts/generate-sitemap.sh [base-url]
#
# The site is a single-language-prefixed React application:
#   /en/... and /ar/...
# Authenticated workspaces are deliberately excluded — they must never be
# indexed.
set -eu

BASE=${1:-https://tka-egypt.com}
BASE=$(printf '%s' "$BASE" | sed 's|/*$||')

ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT="$ROOT/public/sitemap.xml"
ROBOTS="$ROOT/public/robots.txt"

TODAY=$(date +%Y-%m-%d)

# Visible public routes only. The hidden programme pages (/digitalization and
# /free-courses) are live and reachable by direct URL but stay out of the
# sitemap, and they carry a noindex directive at runtime
# (src/lib/robots.ts). Owner decision 2026-12-17.
PATHS="/ /about /programs /tech-makers /techno-math /tech-english /placement-test /admissions /certificate /privacy"

{
  printf '<?xml version="1.0" encoding="UTF-8"?>\n'
  printf '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
  for lang in en ar; do
    for path in $PATHS; do
      if [ "$path" = "/" ]; then
        url="$BASE/$lang"
      else
        url="$BASE/$lang$path"
      fi
      printf '  <url>\n    <loc>%s</loc>\n    <lastmod>%s</lastmod>\n  </url>\n' "$url" "$TODAY"
    done
  done
  printf '</urlset>\n'
} > "$OUT"

# Point robots.txt at the generated sitemap.
if [ -f "$ROBOTS" ]; then
  if grep -q '^Sitemap:' "$ROBOTS"; then
    sed "s|^Sitemap:.*|Sitemap: $BASE/sitemap.xml|" "$ROBOTS" > "$ROBOTS.tmp" && mv "$ROBOTS.tmp" "$ROBOTS"
  else
    printf 'Sitemap: %s/sitemap.xml\n' "$BASE" >> "$ROBOTS"
  fi
fi

printf 'Wrote %s for %s\n' "$OUT" "$BASE"
