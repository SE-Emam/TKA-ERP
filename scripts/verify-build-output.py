import re
"""Deployment-output verification for the published React site.

Checks the built site in dist/ so a missing page, a missing redirect rule or a
heavy asset cannot slip into a release again. Real defects found this way:
  1. the Arabic static pages were never part of the Vite inputs;
  2. the static pages referenced the 7 MB hero PNG while a 214 KB WebP existed;
  3. the published output still contained the legacy duplicate pages.

Run: python3 scripts/verify-build-output.py [dist-dir]
"""
import base64
import json
import re
import sys
from pathlib import Path

DIST = Path(sys.argv[1] if len(sys.argv) > 1 else "dist")

# The published product is the React application (owner decision, Nov 2026).
LEGACY_STATIC_DIRS = ("web", "design-preview")
REACT_ROUTES = [
    "/", "/about", "/programs", "/tech-makers", "/techno-math", "/tech-english",
    "/admissions", "/certificate", "/privacy",
]
# Hidden programme pages: their addresses were closed on 2026-12-21 (owner
# decision, superseding 2026-12-17), so they must never come back into the
# sitemap even though their content stays in the repository.
HIDDEN_ROUTES = ["/digitalization", "/free-courses"]
# Pages the build prerenders, one file per language (owner decision 2026-12-21,
# ق١٤), plus the two locale homes (owner request 2026-12-21, item 4). Written
# out here rather than read from src/app/publicRoutePaths.ts so a page dropped
# from the table still fails this check. "/" is the two locale homes: the
# locale-free root forwards, so it keeps the shell and has no file.
PRERENDERED_ROUTES = [
    "/", "/about", "/programs", "/tech-makers", "/techno-math", "/tech-english",
    "/admissions", "/contact-request", "/gallery", "/privacy", "/certificate",
    "/placement-test",
]


def prerendered_file(lang: str, route: str) -> str:
    """Where a prerendered page is written, relative to dist/."""
    return f"{lang}{'' if route == '/' else route}/index.html"


def prerendered_address(lang: str, route: str) -> str:
    """The address a prerendered page answers, which is its canonical link."""
    return f"https://tka-egypt.com/{lang}{'' if route == '/' else route}"

failures: list[str] = []


def require(condition: bool, message: str) -> None:
    if not condition:
        failures.append(message)


# 1. The React shell and the files served to visitors.
require((DIST / "index.html").is_file(), "missing dist/index.html (React shell)")
for asset in ("favicon.ico", "favicon.svg", "apple-touch-icon.png", "og-image.png",
              "robots.txt", "sitemap.xml"):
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
for route in HIDDEN_ROUTES:
    for lang in ("en", "ar"):
        unexpected = f"https://tka-egypt.com/{lang}{route}"
        require(unexpected not in sitemap, f"sitemap lists the hidden programme {unexpected}")

# 4. robots.txt must point at the sitemap and must not block the public pages.
robots = (DIST / "robots.txt").read_text(encoding="utf-8") if (DIST / "robots.txt").is_file() else ""
require("Sitemap: https://tka-egypt.com/sitemap.xml" in robots, "robots.txt does not point at the sitemap")
# Precise, not a substring: "Disallow: /" alone blocks the whole site, while
# "Disallow: /preview/" is a single private path and is wanted.
require(
    not re.search(r"(?m)^\s*Disallow:\s*/\s*$", robots),
    "robots.txt blocks the whole site",
)
require("Disallow: /preview/" in robots, "robots.txt does not exclude the preview route")

# 5. Routing and headers are declared in vercel.json, and only there. Vercel is
#    the host; it never read public/_headers or public/_redirects, and both files
#    were removed on 2026-12-19 instead of staying in the tree as rules that do
#    not apply. The checks therefore run against vercel.json itself, and they run
#    whether or not any other routing file exists (before this change they were
#    nested under "if _headers exists", so losing that file would have silently
#    dropped them too).
vercel_file = Path("vercel.json")
require(vercel_file.is_file(), "missing vercel.json: the host reads no other routing file")
if vercel_file.is_file():
    vercel = json.loads(vercel_file.read_text(encoding="utf-8"))

    vercel_redirects = {rule["source"] for rule in vercel.get("redirects", [])}
    for legacy in ("/web/index.html", "/web/tech-makers.html", "/web/ar/index.html",
                   "/web/ar/privacy.html", "/web/admissions.html"):
        require(legacy in vercel_redirects, f"vercel.json does not redirect {legacy}")

    # D-01 (2026-12-21): the catch-all rewrite this check used to require sent
    # every path to the shell, so an unknown address answered 200 — a soft 404 by
    # Vercel's own description. The application's addresses are listed instead,
    # and the host answers everything else from dist/404.html with a real 404.
    rewrites = vercel.get("rewrites", [])
    require(
        not any(rule.get("source") in ("/*", "/(.*)") for rule in rewrites),
        "vercel.json has a catch-all rewrite: an unknown path would answer 200 again",
    )
    require(rewrites, "vercel.json lists no rewrite for the application addresses")
    prerendered_files = {
        f"/{prerendered_file(lang, route)}" for route in PRERENDERED_ROUTES for lang in ("en", "ar")
    }
    require(
        all(
            rule.get("destination") == "/index.html" or rule.get("destination") in prerendered_files
            for rule in rewrites
        ),
        "a rewrite in vercel.json points at neither /index.html nor a prerendered page",
    )
    sources = {rule.get("source") for rule in rewrites}
    for route in REACT_ROUTES + ["/login", "/contact-request", "/gallery", "/placement-test"]:
        for lang in ("en", "ar"):
            wanted = f"/{lang}{'' if route == '/' else route}"
            require(wanted in sources, f"vercel.json does not serve {wanted}")
    # 2026-12-22: the root has a head of its own. A link to "/" used to answer
    # the shell, so every preview of the root showed the application title; it
    # is now a permanent redirect to /en or /ar by Accept-Language, and no
    # rewrite may send "/" back to the shell.
    require(
        "/" not in {rule.get("source") for rule in rewrites},
        "vercel.json still rewrites / to the shell: the root would answer 200 without a head of its own",
    )
    root_redirects = [rule for rule in vercel.get("redirects", []) if rule.get("source") == "/"]
    require(root_redirects, "vercel.json has no redirect for /")
    require(
        all(rule.get("permanent") is True for rule in root_redirects),
        "the / redirect is not permanent: it must answer 308, not 307",
    )
    require(
        {rule.get("destination") for rule in root_redirects} == {"/en", "/ar"},
        "the / redirect does not send to both /en and /ar",
    )
    english_root = [rule for rule in root_redirects if rule.get("destination") == "/en"]
    require(english_root, "the / redirect has no English branch")
    english_has = english_root[0].get("has") or []
    require(
        any(
            condition.get("type") == "header"
            and condition.get("key") == "accept-language"
            and str(condition.get("value", "")).startswith("^")
            for condition in english_has
        ),
        "the English branch of the / redirect is not anchored on Accept-Language: an unanchored match sends ar,en;q=0.5 to /en",
    )
    require(
        all(rule.get("source") not in ("/en", "/ar") for rule in vercel.get("redirects", [])),
        "a redirect on /en or /ar would loop with the / redirect",
    )

    not_found = DIST / "404.html"
    require(not_found.is_file(), "missing dist/404.html: an unknown path would get the host's default 404 page")
    if not_found.is_file() and (DIST / "index.html").is_file():
        shell = (DIST / "index.html").read_text(encoding="utf-8")
        entry_script = next(iter(re.findall(r'<script[^>]+src="(/assets/[^"]+\.js)"', shell)), "")
        require(entry_script != "", "the built shell carries no entry script")
        require(
            entry_script in not_found.read_text(encoding="utf-8"),
            "dist/404.html is not the application shell: the not-found screen would not render",
        )

    catch_all = next((rule for rule in vercel.get("headers", [])
                      if rule.get("source") in ("/*", "/(.*)")), None)
    require(catch_all is not None, "vercel.json sends no catch-all header rule")
    served_headers = {header["key"].lower() for header in (catch_all or {}).get("headers", [])}
    for header in ("content-security-policy", "referrer-policy", "x-content-type-options",
                   "x-frame-options", "strict-transport-security"):
        require(header in served_headers, f"vercel.json sends no {header} on every path")

# 5b. The prerendered pages (ق١٤, 2026-12-21). Each one must exist, carry its own
#     title and canonical link, keep the shell's body, and keep the gate: the
#     pages that must not exist have no file at all.
shell_html = (DIST / "index.html").read_text(encoding="utf-8") if (DIST / "index.html").is_file() else ""
if shell_html:
    shell_body = shell_html[shell_html.index("<body"):] if "<body" in shell_html else ""
    for route in PRERENDERED_ROUTES:
        for lang in ("en", "ar"):
            page = DIST / prerendered_file(lang, route)
            require(page.is_file(), f"missing prerendered page {prerendered_file(lang, route)}")
            if not page.is_file():
                continue
            text = page.read_text(encoding="utf-8")
            require(f'<html lang="{lang}" dir="{"rtl" if lang == "ar" else "ltr"}">' in text,
                    f"{lang}{route} does not carry its own language on <html>")
            require(re.search(r"<title>[^<]+</title>", text) is not None,
                    f"{lang}{route} has no title")
            require(f'<link rel="canonical" href="{prerendered_address(lang, route)}"' in text,
                    f"{lang}{route} has no canonical link of its own")
            require('property="og:title"' in text and 'property="og:locale"' in text,
                    f"{lang}{route} carries no social tags")
            require('name="robots" content="index, follow"' in text,
                    f"{lang}{route} is not offered to the index")
            # The same shell: same entry script, same empty root, same body.
            body = text[text.index("<body"):] if "<body" in text else ""
            require(body == shell_body, f"{lang}{route} changed the application shell, not only the head")

    # Nothing that must not exist got a file. The closed programmes and the
    # private surfaces keep the shell, which the routing table serves them.
    for route in HIDDEN_ROUTES + ["/login", "/dashboard", "/preview/registration",
                                  "/admin", "/student", "/trainer", "/guardian", "/supervisor"]:
        for lang in ("en", "ar"):
            require(not (DIST / f"{lang}{route}/index.html").exists(),
                    f"{lang}{route} was prerendered, and it must not be a page of its own")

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

# 10. Nothing published may carry a source map. A map hands a reader the
#     original modules, comments included, and defeats the point of minifying.
maps = list(DIST.rglob("*.map"))
require(not maps, f"source maps are published: {[str(p.relative_to(DIST)) for p in maps[:3]]}")
for asset in [*DIST.rglob("*.js"), *DIST.rglob("*.css")]:
    text = asset.read_text(encoding="utf-8", errors="ignore")
    require("sourceMappingURL" not in text, f"{asset.relative_to(DIST)} points at a source map")

# 11. No server-side secret may reach the browser. The anon key is public by
#     design: it is the browser client's key, and RLS is what protects the data.
#     A service_role key, a signing secret or a private key never is. This runs
#     in CI through `npm run verify:build`, so a leaked key fails the build
#     instead of reaching the domain.
JWT = re.compile(r"eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}")
SB_SECRET = re.compile(r"sb_secret_[A-Za-z0-9_-]{20,}")
SERVED_SUFFIXES = {".js", ".css", ".html", ".json", ".xml", ".txt", ".svg"}
ALLOWED_ROLES = {"anon", "authenticated"}


def jwt_role(token: str) -> str | None:
    payload = token.split(".")[1]
    payload += "=" * (-len(payload) % 4)
    try:
        claims = json.loads(base64.urlsafe_b64decode(payload))
    except Exception:
        return None
    return claims.get("role") if isinstance(claims, dict) else None


scanned = 0
for asset in DIST.rglob("*"):
    if not asset.is_file() or asset.suffix.lower() not in SERVED_SUFFIXES:
        continue
    scanned += 1
    text = asset.read_text(encoding="utf-8", errors="ignore")
    require("service_role" not in text, f"{asset.relative_to(DIST)} contains the service_role key name")
    require(not SB_SECRET.search(text), f"{asset.relative_to(DIST)} contains a Supabase secret key")
    require("PRIVATE KEY-----" not in text, f"{asset.relative_to(DIST)} contains a private key block")
    for token in set(JWT.findall(text)):
        role = jwt_role(token)
        require(role in ALLOWED_ROLES,
                f"{asset.relative_to(DIST)} carries a JWT whose role is {role!r}; only an anon or user token may reach a browser")
require(scanned > 0, "no served file was scanned for secrets")

# 12. The image policy must name the hosts the site actually uses, and must never
#     fall back to a scheme-wide allowance. The academy photographs are served
#     from the public Storage bucket on the Supabase project origin; a tightening
#     that drops that origin breaks every photograph on the site, and a policy
#     that allows `https:` allows an image from any host.
#
#     media-src is not checked as a requirement here: the gallery/video patch owns
#     that directive. When it is present, the same rules apply to it, so it cannot
#     be added as a wildcard either.
def csp_directives(policy: str) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for part in policy.split(";"):
        tokens = part.split()
        if tokens:
            out[tokens[0].lower()] = tokens[1:]
    return out


csp_value = None
if vercel_file.is_file():
    for rule in json.loads(vercel_file.read_text(encoding="utf-8")).get("headers", []):
        for header in rule.get("headers", []):
            if header["key"].lower() == "content-security-policy":
                csp_value = header["value"]
require(csp_value is not None, "vercel.json sends no Content-Security-Policy")
if csp_value:
    directives = csp_directives(csp_value)
    img_src = directives.get("img-src", [])
    media_src = directives.get("media-src")
    policies = [("img-src", img_src)] + ([("media-src", media_src)] if media_src is not None else [])
    for name, sources in policies:
        require("https:" not in sources,
                f"{name} falls back to the scheme-wide source https:, which allows a resource from any host")
        require("*" not in sources, f"{name} contains a wildcard")
        for source in sources:
            require(source in ("'self'", "data:") or source.startswith("https://"),
                    f"{name} contains an unexpected source {source!r}")

    supabase_origins: set[str] = set()
    for asset in DIST.rglob("*"):
        if asset.is_file() and asset.suffix.lower() in SERVED_SUFFIXES:
            text = asset.read_text(encoding="utf-8", errors="ignore")
            supabase_origins.update(re.findall(r"https://[a-z0-9]+\.supabase\.co", text))

    # connect-src names the Supabase wildcard, so the site talks to the project.
    # Even when the build carries no project URL (CI builds without env), the
    # image policy must still name an explicit project origin: the photographs
    # are served from there, and a tightening that drops it takes them down.
    connect_src = directives.get("connect-src", [])
    if any("supabase.co" in source for source in connect_src) and not supabase_origins:
        require(any("supabase.co" in source and source.startswith("https://") for source in img_src),
                "connect-src reaches Supabase but img-src names no Supabase origin, so Storage photographs would be blocked")

    for origin in sorted(supabase_origins):
        require(origin in img_src, f"img-src does not allow {origin}, which the built site loads images from")
        if media_src is not None:
            require(origin in media_src, f"media-src does not allow {origin}, which the built site loads media from")

if failures:
    for item in failures:
        print(f"FAIL {item}")
    sys.exit(1)

print("build output verified: React shell only, "
      f"{len(REACT_ROUTES) * 2} sitemap routes ({len(HIDDEN_ROUTES) * 2} hidden programmes excluded), redirects present, "
      f"entry bundle {entry_size:.0f} KB, largest public asset {largest_kb:.0f} KB, "
      f"{len(PRERENDERED_ROUTES) * 2} prerendered pages with their own head, "
      f"no source maps, {scanned} served files free of server-side secrets, "
      f"image policy names {len([s for s in directives.get('img-src', []) if s.startswith('https://')])} host(s) explicitly")
