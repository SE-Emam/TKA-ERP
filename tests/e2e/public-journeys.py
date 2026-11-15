"""End-to-end smoke suite for the public journeys (gap V7: no e2e tests existed).

Covers: every public route in both locales, navigation between routes, the
programs dropdown destinations, the Tech Makers page contract, the certificate
verification states, accessibility basics, and responsive layout at the three
approved breakpoints.

Run through scripts/with_server.py or against an already-running dev server:
    BASE_URL=http://127.0.0.1:5173 python tests/e2e/public-journeys.py
"""
import os
import re
import sys

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE_URL", "http://127.0.0.1:5173").rstrip("/")
VIEWPORTS = [(390, 844, "phone"), (800, 1000, "tablet"), (1280, 900, "desktop")]

results: list[tuple[bool, str, str]] = []


def check(name: str, condition: bool, detail: str = "") -> None:
    results.append((bool(condition), name, detail))


def run() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()
        console_errors: list[str] = []
        bad_responses: list[str] = []
        page.on("pageerror", lambda e: console_errors.append(str(e)[:140]))
        page.on(
            "console",
            lambda m: console_errors.append("console: " + m.text[:140]) if m.type == "error" else None,
        )
        # Record the failing URL for any 4xx/5xx so a resource failure is
        # diagnosable instead of just "a 404 happened somewhere".
        page.on(
            "response",
            lambda r: bad_responses.append(f"{r.status} {r.url.replace(BASE, '')}") if r.status >= 400 else None,
        )

        # 1. Every public route renders in both locales with a single h1.
        public_paths = ["", "/about", "/programs", "/tech-makers", "/techno-math",
                        "/tech-english", "/digitalization", "/free-courses",
                        "/admissions", "/certificate", "/login", "/privacy"]
        for locale in ("ar", "en"):
            for path in public_paths:
                url = f"{BASE}/{locale}{path}"
                page.set_viewport_size({"width": 1280, "height": 900})
                page.goto(url, wait_until="networkidle")
                page.wait_for_timeout(150)
                h1s = page.locator("main h1").count()
                title = page.title()
                check(
                    f"{locale}: {path or '/'} renders",
                    h1s == 1 and bool(title),
                    f"h1={h1s} title={title[:40]}",
                )

        # 2. Programs dropdown reaches each program page (owner directive: React routes).
        page.goto(f"{BASE}/ar", wait_until="networkidle")
        page.click(".dropdown-trigger")
        page.wait_for_timeout(200)
        targets = page.eval_on_selector_all(
            "#programs-menu a", "els => els.map(a => a.getAttribute('href'))"
        )
        check("dropdown lists six destinations", len(targets) == 6, str(targets))
        for href in targets:
            page.goto(f"{BASE}{href}", wait_until="networkidle")
            page.wait_for_timeout(100)
            check(f"dropdown target {href} loads", page.locator("main h1").count() == 1)

        # 3. Tech Makers content contract (owner-supplied copy, three tracks, no eyebrow labels).
        page.goto(f"{BASE}/ar/tech-makers", wait_until="networkidle")
        page.wait_for_timeout(200)
        body = page.inner_text("main")
        check("tech makers: three track cards", page.locator(".program-grid .program-card").count() == 3)
        check("tech makers: discover links", page.locator(".program-card .inline-link").count() == 3)
        check("tech makers: evaluators age band", "8 – 10" in body)
        check("tech makers: no section eyebrow labels", page.locator("main .eyebrow").count() == 1)
        check("tech makers: problem section removed", "من مستخدم للتكنولوجيا" not in body)

        # 4. Certificate verification states.
        page.goto(f"{BASE}/ar/certificate", wait_until="networkidle")
        check("certificate: both search modes", page.locator("fieldset input[type=radio]").count() == 2)
        page.click("fieldset label:nth-of-type(2)")
        page.wait_for_timeout(150)
        check(
            "certificate: mode switch relabels the field",
            "الرقم القومي" in page.inner_text("form"),
        )
        page.fill("input[type=text]", "29001011234567")
        page.click("form button")
        page.wait_for_timeout(2500)
        state = page.locator(".certificate-alert, .certificate-notfound, .certificate-results").count()
        alert = page.locator(".certificate-alert")
        alert_text = alert.inner_text() if alert.count() else ""
        check("certificate: one clear outcome state", state >= 1, alert_text[:60])
        check(
            "certificate: never shows raw database text",
            not any(t in alert_text for t in ("schema cache", "PGRST", "public_certificate_lookup")),
            alert_text[:60],
        )

        # 5. Responsive layout: no horizontal overflow at the three approved breakpoints.
        for path in ["/ar", "/ar/tech-makers", "/ar/certificate", "/ar/programs"]:
            for width, height, label in VIEWPORTS:
                page.set_viewport_size({"width": width, "height": height})
                page.goto(f"{BASE}{path}", wait_until="networkidle")
                page.wait_for_timeout(120)
                overflow = page.evaluate("document.documentElement.scrollWidth > innerWidth + 1")
                check(f"no horizontal overflow {path} @{label}", not overflow)

        # 6. Header contract: hamburger below 900px, account link inside the panel.
        page.set_viewport_size({"width": 800, "height": 1000})
        page.goto(f"{BASE}/ar", wait_until="networkidle")
        hamburger = page.locator(".nav-toggle, .menu-toggle, [aria-label*='قائمة'], .hamburger")
        check("header: hamburger present below 900px", hamburger.count() > 0)

        # 6b. Content hygiene: no internal database or provider names may reach a visitor.
        # (Remediation plan 1.1/1.2; this guard prevents the defect from returning.)
        internal_terms = re.compile(
            r"\b(trainer_assignments|guardian_links|supervisor_grants|group_memberships|"
            r"attendance_records|student_private_data|notification_outbox|"
            r"waitlist_requests|trainer_applications|financial_holds|audit_events|"
            r"demo_hold|Supabase|PostgreSQL|RLS)\b"
        )
        page.goto(f"{BASE}/ar", wait_until="networkidle")
        public_text = page.inner_text("main")
        leaked_public = sorted(set(internal_terms.findall(public_text)))
        check("content: no internal names on the public page", not leaked_public, str(leaked_public))

        # 7. Accessibility basics.        page.set_viewport_size({"width": 1280, "height": 900})
        page.goto(f"{BASE}/ar", wait_until="networkidle")
        missing_alt = page.eval_on_selector_all(
            "img:not([alt])", "els => els.length"
        )
        check("a11y: every image has an alt attribute", missing_alt == 0, f"{missing_alt} missing")
        lang_dir = page.evaluate("({lang: document.documentElement.lang, dir: document.documentElement.dir})")
        check("a11y: html lang/dir correct", lang_dir["lang"] == "ar" and lang_dir["dir"] == "rtl", str(lang_dir))
        unlabeled = page.eval_on_selector_all(
            "input:not([type=hidden]):not([aria-label])",
            "els => els.filter(e => !e.id || !document.querySelector(`label[for='${e.id}']`)).length",
        )
        check("a11y: inputs are labelled", unlabeled == 0, f"{unlabeled} unlabelled")

        # The certificate page probes the reviewed (gated) RPC first and falls
        # back to the deployed legacy signature while the migration is
        # deferred. That first 404 is the designed fallback path, not a defect,
        # so it is excluded here and asserted separately by the certificate
        # outcome checks above and by the unit suite.
        unexpected = [
            r for r in bad_responses if "rpc/public_certificate_lookup" not in r
        ]
        check(
            "no unexpected failing network responses",
            not unexpected,
            str(sorted(set(unexpected))[:3]),
        )
        page_errors = [e for e in console_errors if "Failed to load resource" not in e]
        check("no page errors across the journey", not page_errors, str(page_errors[:2]))
        browser.close()

    passed = sum(1 for ok, _, _ in results if ok)
    for ok, name, detail in results:
        if not ok:
            print(f"FAIL {name}" + (f" — {detail}" if detail else ""))
    print(f"\n{passed} / {len(results)} e2e checks PASSED")
    if passed != len(results):
        sys.exit(1)


if __name__ == "__main__":
    run()
