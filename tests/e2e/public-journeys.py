"""End-to-end smoke suite for the public journeys (gap V7: no e2e tests existed).

Covers: every public route in both locales, the closed programme addresses, the
programs dropdown destinations, the Tech Makers page contract, the certificate
verification states, the contact-request states, the placement test form,
accessibility basics, and responsive layout at the three approved breakpoints.

Updated 2026-12-21 (owner decision D-02): /digitalization and /free-courses are
closed addresses, not pages. They are asserted as the site's not-found screen
here; the full closed-address contract (no registration button, language
switcher, sitemap) stays in tests/verify-hidden-programme-routes.ts, which needs
a built site rather than the server this suite runs against.

Run through scripts/with_server.py or against an already-running server:
    BASE_URL=http://127.0.0.1:5173 python tests/e2e/public-journeys.py
"""
import os
import re
import sys

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE_URL", "http://127.0.0.1:5173").rstrip("/")
VIEWPORTS = [(390, 844, "phone"), (800, 1000, "tablet"), (1280, 900, "desktop")]

# The public pages the site serves (src/app/publicRoutePaths.ts), locale-free.
# The empty path is the home page of the language in the URL prefix.
PUBLIC_PAGES = [
    "",
    "/about",
    "/programs",
    "/tech-makers",
    "/techno-math",
    "/tech-english",
    "/admissions",
    "/contact-request",
    "/gallery",
    "/placement-test",
    "/certificate",
    "/privacy",
    "/login",
]

# The two hidden programmes: no address of their own (owner decision
# 2026-12-21). A visitor holding an old link gets the not-found screen.
CLOSED_ADDRESSES = ["/digitalization", "/free-courses"]

NOT_FOUND = {"ar": "الصفحة غير موجودة", "en": "Page not found"}

# The programmes the owner has made visible; the only ones any list may carry.
VISIBLE_PROGRAMS = ["/tech-makers", "/techno-math", "/tech-english"]

results: list[tuple[bool, str, str]] = []


def check(name: str, condition: bool, detail: str = "") -> None:
    results.append((bool(condition), name, detail))


def open_page(page, path: str, settle_ms: int = 120) -> None:
    """Load one address and wait for the page itself, not for idle sockets.

    Waiting on `networkidle` made the suite slow enough to time out and tied it
    to whatever background polling a page happens to do. `load` plus the page's
    own heading is the same guarantee with a bounded wait.
    """
    page.goto(f"{BASE}{path}", wait_until="load")
    page.wait_for_selector("main h1", state="attached", timeout=15000)
    page.wait_for_timeout(settle_ms)


def unlabelled_controls(page) -> int:
    """Controls a screen reader cannot name: no label, no aria-label, no wrapper label."""
    return page.evaluate(
        """() => Array.from(document.querySelectorAll('main input:not([type=hidden]), main select, main textarea'))
            .filter((el) => !(el.getAttribute('aria-label')
                || (el.id && document.querySelector(`label[for='${el.id}']`))
                || el.closest('label')))
            .length"""
    )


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

        # 1. Every public route renders in both locales with a single h1, in
        #    the language and direction of its prefix.
        for locale in ("ar", "en"):
            page.set_viewport_size({"width": 1280, "height": 900})
            for path in PUBLIC_PAGES:
                open_page(page, f"/{locale}{path}", 150)
                h1s = page.locator("main h1").count()
                title = page.title()
                direction = page.evaluate("({lang: document.documentElement.lang, dir: document.documentElement.dir})")
                expected_dir = "rtl" if locale == "ar" else "ltr"
                check(
                    f"{locale}: {path or '/'} renders",
                    h1s == 1 and bool(title),
                    f"h1={h1s} title={title[:40]}",
                )
                check(
                    f"{locale}: {path or '/'} is in {locale}",
                    direction["lang"] == locale and direction["dir"] == expected_dir,
                    str(direction),
                )

        # 2. The closed programme addresses answer with the not-found screen in
        #    both languages, offer no way to register, and link to no closed
        #    programme (owner decision 2026-12-21, D-02).
        for locale in ("ar", "en"):
            page.set_viewport_size({"width": 1280, "height": 900})
            for path in CLOSED_ADDRESSES:
                open_page(page, f"/{locale}{path}", 200)
                heading = page.inner_text("main h1") if page.locator("main h1").count() else ""
                check(
                    f"{locale}: closed {path} shows the not-found screen",
                    heading.strip() == NOT_FOUND[locale],
                    heading[:40],
                )
                links = page.eval_on_selector_all(
                    "main a", "els => els.map((a) => a.getAttribute('href') || '')"
                )
                check(
                    f"{locale}: closed {path} links to no closed programme",
                    not any(slug in href for href in links for slug in CLOSED_ADDRESSES),
                    str(links[:6]),
                )
                check(
                    f"{locale}: closed {path} offers no form",
                    page.locator("main form").count() == 0,
                )

        # 3. The not-found screen offers the visible programmes and only those.
        for locale in ("ar", "en"):
            page.set_viewport_size({"width": 1280, "height": 900})
            open_page(page, f"/{locale}/this-page-does-not-exist-xyz", 150)
            offered = page.eval_on_selector_all(
                "main .hero-actions a",
                "els => els.map((a) => (a.getAttribute('href') || '').replace(/^\\/(ar|en)/, ''))",
            )
            check(
                f"{locale}: not-found screen lists the visible programmes",
                sorted(offered) == sorted(VISIBLE_PROGRAMS),
                str(offered),
            )

        # 4. Programs dropdown reaches each visible programme page (owner
        #    directive: React routes), and lists nothing closed.
        page.set_viewport_size({"width": 1280, "height": 900})
        open_page(page, "/ar", 200)
        page.click(".dropdown-trigger")
        page.wait_for_timeout(200)
        targets = page.eval_on_selector_all(
            "#programs-menu a", "els => els.map(a => a.getAttribute('href'))"
        )
        check("dropdown lists the three visible programmes", len(targets) == 3, str(targets))
        check(
            "dropdown lists no closed programme",
            not any(slug in (href or "") for href in targets for slug in CLOSED_ADDRESSES),
            str(targets),
        )
        for href in targets:
            open_page(page, href, 100)
            check(f"dropdown target {href} loads", page.locator("main h1").count() == 1)

        # 5. Tech Makers content contract: the owner-supplied copy, three age
        #    tracks, and two actions in every card — explore the track, and
        #    register in it (the register link carries the track).
        open_page(page, "/ar/tech-makers", 250)
        body = page.inner_text("main")
        check("tech makers: three track cards", page.locator(".program-grid .program-card").count() == 3)
        check(
            "tech makers: two actions in every card",
            page.locator(".program-card .inline-link").count() == 6,
            f"{page.locator('.program-card .inline-link').count()} actions",
        )
        check(
            "tech makers: every card registers in its own track",
            page.locator(".program-card a.inline-link[href*='program=tech-makers'][href*='track=']").count() == 3,
        )
        check("tech makers: evaluators age band", "8 – 10" in body)
        check("tech makers: no section eyebrow labels", page.locator("main .eyebrow").count() == 0)
        check("tech makers: problem section removed", "من مستخدم للتكنولوجيا" not in body)

        # 6. Certificate verification. The page has two honest states and the
        #    suite asserts whichever this build serves: the search form when the
        #    verification service is connected, and the plain unavailability
        #    card with the WhatsApp route when it is not (a build without
        #    VITE_SUPABASE_* credentials serves the second). Neither state may
        #    pretend to be the other.
        page.set_viewport_size({"width": 1280, "height": 900})
        open_page(page, "/ar/certificate", 250)
        has_form = page.locator("main form").count() > 0
        if has_form:
            check("certificate: both search modes", page.locator("fieldset input[type=radio]").count() == 2)
            page.click("fieldset label:nth-of-type(2)")
            page.wait_for_timeout(150)
            check(
                "certificate: mode switch relabels the field",
                "الرقم القومي" in page.inner_text("form"),
            )
            # An empty submit is answered by the page itself, in its own words.
            page.fill("input[type=text]", "")
            page.click("form button")
            page.wait_for_timeout(250)
            check(
                "certificate: empty submit answers on the field",
                page.locator("form .form-message.is-error").count() >= 1,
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
        else:
            check("certificate: says the service is unavailable", page.locator("main .panel-form").count() == 1)
            check(
                "certificate: offers the academy WhatsApp route",
                page.locator("main a[href*='wa.me'], main a[href*='whatsapp']").count() >= 1,
            )

        # 7. Contact request: either the intake form or the closed panel, never
        #    both, and never a form whose button records nothing.
        for locale in ("ar", "en"):
            open_page(page, f"/{locale}/contact-request", 250)
            form = page.locator("main form.panel-form").count()
            closed = page.locator("main .contact-request-closed").count()
            check(
                f"{locale}: contact request shows one honest state",
                form + closed == 1,
                f"form={form} closed={closed}",
            )
            if form:
                check(
                    f"{locale}: contact request asks for two fields",
                    page.locator(
                        "main form.panel-form input[type=text], main form.panel-form input[type=tel]"
                    ).count() >= 2,
                )
                check(f"{locale}: contact request fields are labelled", unlabelled_controls(page) == 0)

        # 8. Placement test: the free test is public and its form is usable.
        page.set_viewport_size({"width": 1280, "height": 900})
        open_page(page, "/ar/placement-test", 250)
        check("placement test: the entry form is present", page.locator("main form").count() >= 1)
        check("placement test: every field is labelled", unlabelled_controls(page) == 0)

        # 9. Responsive layout: every public page, in both languages, at the
        #    three approved breakpoints, without horizontal overflow.
        for locale in ("ar", "en"):
            for path in PUBLIC_PAGES:
                for width, height, label in VIEWPORTS:
                    page.set_viewport_size({"width": width, "height": height})
                    open_page(page, f"/{locale}{path}", 80)
                    overflow = page.evaluate("document.documentElement.scrollWidth > innerWidth + 1")
                    check(f"no horizontal overflow {locale}{path or '/'} @{label}", not overflow)

        # 10. Header contract: hamburger below 900px, full navigation above it.
        page.set_viewport_size({"width": 800, "height": 1000})
        open_page(page, "/ar", 200)
        hamburger = page.locator(".nav-toggle, .menu-toggle, [aria-label*='قائمة'], .hamburger")
        check("header: hamburger present below 900px", hamburger.count() > 0)
        check("header: navigation collapsed below 900px", not page.locator(".primary-nav").is_visible())
        page.set_viewport_size({"width": 1280, "height": 900})
        open_page(page, "/ar", 200)
        check("header: full navigation visible at desktop width", page.locator(".primary-nav").is_visible())

        # 11. Content hygiene: no internal database or provider names may reach a
        #     visitor (remediation plan 1.1/1.2; this guard keeps the defect out).
        internal_terms = re.compile(
            r"\b(trainer_assignments|guardian_links|supervisor_grants|group_memberships|"
            r"attendance_records|student_private_data|notification_outbox|"
            r"waitlist_requests|trainer_applications|financial_holds|audit_events|"
            r"demo_hold|Supabase|PostgreSQL|RLS)\b"
        )
        open_page(page, "/ar", 150)
        public_text = page.inner_text("main")
        leaked_public = sorted(set(internal_terms.findall(public_text)))
        check("content: no internal names on the public page", not leaked_public, str(leaked_public))

        # 12. Accessibility basics. The viewport is set explicitly here: the line
        #     used to sit inside the comment above it, so these checks ran at
        #     whatever width the previous section left behind.
        page.set_viewport_size({"width": 1280, "height": 900})
        open_page(page, "/ar", 150)
        missing_alt = page.eval_on_selector_all("img:not([alt])", "els => els.length")
        check("a11y: every image has an alt attribute", missing_alt == 0, f"{missing_alt} missing")
        lang_dir = page.evaluate("({lang: document.documentElement.lang, dir: document.documentElement.dir})")
        check("a11y: html lang/dir correct", lang_dir["lang"] == "ar" and lang_dir["dir"] == "rtl", str(lang_dir))
        unlabelled = unlabelled_controls(page)
        check("a11y: inputs are labelled", unlabelled == 0, f"{unlabelled} unlabelled")

        # The certificate page probes the reviewed (gated) RPC first and falls
        # back to the deployed legacy signature while the migration is
        # deferred. That first 404 is the designed fallback path, not a defect,
        # so it is excluded here and asserted separately by the certificate
        # outcome checks above and by the unit suite.
        unexpected = [r for r in bad_responses if "rpc/public_certificate_lookup" not in r]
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
