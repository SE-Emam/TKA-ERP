"""Deployment-output verification for the published React site.

Checks the built site in dist/ so a missing page, a missing redirect rule or a
heavy asset cannot slip into a release again. Real defects found this way:
  1. the Arabic static pages were never part of the Vite inputs;
  2. the static pages referenced the 7 MB hero PNG while a 214 KB WebP existed;
  3. the published output still contained the legacy duplicate pages.

Run: python3 scripts/verify-build-output.py [dist-dir]
"""
import json
import re
import sys
from pathlib import Path

DIST = Path(sys.argv[1] if len(sys.argv) > 1 else "dist")

# The published product is the React application (owner decision, Nov 2026).
LEGACY_STATIC_DIRS = ("web", "design-preview")
REACT_ROUTES = [
    "/", "/about", "/programs", "/tech-makers", "/techno-math", "/tech-english",
    "/digitalization", "/free-courses", "/admissions", "/certificate", "/privacy",
]

failures: list[str] = []


def require(condition: bool, message: str) -> None:
    if not condition:
        failures.append(message)


# 1. The React shell and the files served to visitors.
require((DIST / "index.html").is_file(), "missing dist/index.html (React shell)")
for asset in ("favicon.ico", "favicon.svg", "apple-touch-icon.png", "og-image.png",
              "robots.txt", "sitemap.xml", "_redirects"):
    require((DIST / asset).is_file(), f"missing dist/{asset}")

# 2. The legacy duplicate pages must not be published: the React application
#    serves the same routes, and publishing both would duplicate the content.
for folder in LEGACY_STATIC_DIRS:
    published = list((DIST / folder).rglob("*.html")) if (DIST / folder).exists() else []
    require(not published, f"legacy pages are published: {[str(p) for p in published[:3]]}")

# 3. The sitemap must list the React routes of both languages and no protected
#    route.
sitemap = (DIST / "sitemap.xml").read_text(encoding="utf-8") if (DIST / "sitemap.xml").is_file() else ""
for route in REACT_ROUTES:
    for lang in ("en", "ar"):
        suffix = "" if route == "/" else route
        expected = f"https://tka-egypt.com/{lang}{suffix}"
        require(expected in sitemap, f"sitemap is missing {expected}")
for forbidden in ("/admin", "/trainer", "/guardian", "/supervisor", "/student", "/dashboard"):
    require(forbidden not in sitemap, f"sitemap exposes a protected route: {forbidden}")

# 4. robots.txt must point at the sitemap and must not block the public pages.
robots = (DIST / "robots.txt").read_text(encoding="utf-8") if (DIST / "robots.txt").is_file() else ""
require("Sitemap: https://tka-egypt.com/sitemap.xml" in robots, "robots.txt does not point at the sitemap")
require("Disallow: /" not in robots, "robots.txt blocks the whole site")

# 5. The redirect rules must cover the legacy static URLs.
redirects = (DIST / "_redirects").read_text(encoding="utf-8") if (DIST / "_redirects").is_file() else ""
for legacy in ("/web/index.html", "/web/tech-makers.html", "/web/ar/index.html",
               "/web/ar/tech-makers.html", "/web/admissions.html", "/web/ar/privacy.html"):
    require(legacy in redirects, f"_redirects does not cover {legacy}")
require("/*" in redirects and "/index.html" in redirects, "_redirects has no React application fallback")

# 5b. Vercel does not read _headers or _redirects, so the same rules must exist
#     in vercel.json. Keep the two in step: a header or a redirect that only
#     reaches the Netlify/Cloudflare file does not reach the current host.
headers_file = Path("public/_headers")
vercel_file = Path("vercel.json")
require(vercel_file.is_file(), "missing vercel.json (the host does not read _headers or _redirects)")
if vercel_file.is_file() and headers_file.is_file():
    vercel = json.loads(vercel_file.read_text(encoding="utf-8"))
    vercel_rules = {rule["source"]: {h["key"]: h["value"] for h in rule.get("headers", [])}
                    for rule in vercel.get("headers", [])}
    source = None
    for raw in headers_file.read_text(encoding="utf-8").splitlines():
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        if not raw.startswith((" ", "\t")):
            source = raw.strip()
            # Vercel source patterns use (.*) where _headers uses *.
            source = source.replace("/*", "/(.*)")
            require(source in vercel_rules, f"vercel.json has no header rule for {source}")
            continue
        key, _, value = raw.strip().partition(":")
        key, value = key.strip(), value.strip()
        require(vercel_rules.get(source, {}).get(key) == value,
                f"vercel.json does not repeat {key} for {source} exactly as _headers has it")
    vercel_redirects = {rule["source"] for rule in vercel.get("redirects", [])}
    for legacy in ("/web/index.html", "/web/tech-makers.html", "/web/ar/index.html",
                   "/web/admissions.html", "/web/ar/privacy.html"):
        require(legacy in vercel_redirects, f"vercel.json does not redirect {legacy}")
    require(any(r.get("source") in ("/*", "/(.*)") and r.get("destination") == "/index.html"
                for r in vercel.get("rewrites", [])),
            "vercel.json has no React application fallback rewrite")

# 6. No built page may point at the oversized PNG assets.
heavy = {"hero-tka.png", "about-hero.png", "logo-blue-header.png", "logo-white-header.png"}
for html in DIST.rglob("*.html"):
    text = html.read_text(encoding="utf-8", errors="ignore")
    for name in heavy:
        require(name not in text, f"{html} still references the heavy asset {name}")

# 7. Every built HTML must reference files that exist.
for html in DIST.rglob("*.html"):
    text = html.read_text(encoding="utf-8", errors="ignore")
    for match in re.findall(r'<script[^>]+src="([^"]+)"', text):
        if match.startswith("/") and match.endswith(".js"):
            require((DIST / match.lstrip("/")).is_file(), f"{html} references missing script {match}")
    for match in re.findall(r'<link[^>]+href="([^"]+)"', text):
        if match.startswith("/") and not match.startswith("//"):
            require((DIST / match.lstrip("/")).is_file(), f"{html} references missing file {match}")

# 8. No asset served to the public pages may be oversized.
public_html = [DIST / "index.html"]
referenced: set[Path] = set()
for html in public_html:
    text = html.read_text(encoding="utf-8", errors="ignore")
    for match in re.findall(r'(?:src|href)="([^"]+\.(?:js|css|png|webp|jpg|jpeg|svg|ico))"', text):
        target = DIST / match.lstrip("/")
        if target.is_file():
            referenced.add(target)

require(referenced, "no public asset could be resolved from the built pages")
largest_public = max(referenced, key=lambda p: p.stat().st_size)
largest_kb = largest_public.stat().st_size / 1024
require(largest_kb < 1200, f"largest asset on the public pages is {largest_kb:.0f} KB ({largest_public.name})")

# 9. The application bundle must stay split: the workspace code is loaded on
#    demand, so it must not be part of the entry chunk.
entry = DIST / "index.html"
entry_text = entry.read_text(encoding="utf-8", errors="ignore")
entry_scripts = re.findall(r'<script[^>]+src="/assets/([^"]+\.js)"', entry_text)
require(entry_scripts, "the React entry script was not found")
entry_size = sum((DIST / "assets" / name).stat().st_size for name in entry_scripts) / 1024
require(entry_size < 800, f"the entry bundle is {entry_size:.0f} KB — the workspaces are not split out")

if failures:
    for item in failures:
        print(f"FAIL {item}")
    sys.exit(1)

print("build output verified: React shell only, "
      f"{len(REACT_ROUTES) * 2} sitemap routes, redirects present, "
      f"entry bundle {entry_size:.0f} KB, largest public asset {largest_kb:.0f} KB")
