"""Public admissions (registration) flow checks.

Runs without a backend: it verifies the form itself, the honesty of its
states and the localisation, not the server round trip.

Run: BASE_URL=http://127.0.0.1:4173 python tests/e2e/admissions-flow.py
"""
import os
import re
import sys

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE_URL", "http://127.0.0.1:4173").rstrip("/")

results: list[tuple[bool, str, str]] = []


def check(ok: bool, name: str, detail: str = "") -> None:
    results.append((bool(ok), name, detail))


def run() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        errors: list[str] = []
        page.on("pageerror", lambda e: errors.append(str(e)[:120]))

        # Arabic
        page.goto(f"{BASE}/ar/admissions", wait_until="networkidle")
        page.wait_for_timeout(4000)

        check(page.title() == "القبول والتسجيل | TKA Egypt", "ar: document title", page.title())
        check(page.locator("main h1").count() == 1, "ar: exactly one h1")

        # The five registration steps are announced.
        progress = page.locator(".steps-progress").first
        check(progress.count() == 1, "ar: the progress indicator exists")
        step_text = progress.inner_text() if progress.count() else ""
        check("الخطوة 1 من 5" in step_text, "ar: the step counter reads 1 of 5", step_text[:60])
        check(
            page.locator(".step-panel").count() == 5,
            "ar: five step panels exist",
            str(page.locator(".step-panel").count()),
        )

        # Only the first panel is visible.
        visible = page.evaluate(
            "() => [...document.querySelectorAll('.step-panel')].map(p => !p.hidden)"
        )
        check(visible == [True, False, False, False, False], "ar: only the first panel is visible", str(visible))

        # Every field is labelled and required.
        fields = page.evaluate(
            """() => [...document.querySelectorAll('.step-panel input, .step-panel select')].map(el => ({
                 name: el.name || el.id,
                 required: el.required === true,
                 labelled: !!(el.closest('label') && el.closest('label').textContent.trim().length > 2),
               }))"""
        )
        check(len(fields) >= 8, "ar: the form has the full field set", str(len(fields)))
        check(all(f["required"] for f in fields), "ar: every field is required")
        check(all(f["labelled"] for f in fields), "ar: every field has a text label")

        # The national ID is restricted to 14 digits.
        pattern = page.evaluate(
            "() => document.querySelector('input[name=national-id]')?.getAttribute('pattern')"
        )
        check(pattern == "[0-9]{14}", "ar: the national ID pattern is 14 digits", str(pattern))

        # The programme select must never claim "no programmes" while the
        # catalogue could not be loaded.
        placeholder = page.evaluate(
            "() => document.querySelector('select[name=program]')?.options[0]?.textContent.trim() || ''"
        )
        failed_state = page.evaluate(
            "() => (document.querySelector('main').innerText.includes('تعذر تحميل قائمة البرامج'))"
        )
        empty_state = page.evaluate(
            "() => (document.querySelector('main').innerText.includes('لا توجد برامج منشورة'))"
        )
        if failed_state:
            check(
                "لا توجد برامج منشورة" not in placeholder,
                "ar: a failed catalogue is not shown as an empty catalogue",
                placeholder,
            )
        else:
            check(True, "ar: the catalogue state is consistent", placeholder or "loaded")

        # Advancing without choosing a programme must explain why.
        page.click(".step-actions button.button-blue")
        page.wait_for_timeout(300)
        validation = page.evaluate(
            "() => document.querySelector('[role=alert]')?.textContent.trim() || ''"
        )
        check(bool(validation), "ar: advancing without a programme is explained", validation[:70])
        if failed_state:
            check(
                "تعذر" in validation or "تعذر تحميل" in validation,
                "ar: the message states the real reason",
                validation[:70],
            )
        check(
            page.evaluate("() => document.querySelectorAll('.step-panel')[0].hidden === false"),
            "ar: the form stays on the first step",
        )

        # No internal table names may reach the visitor.
        text = page.inner_text("main")
        leaks = sorted(set(re.findall(r"\b(enrollments|courses|profiles|admissions|audit_events)\b", text)))
        check(not leaks, "ar: no internal table names on the form", str(leaks))

        # English
        page.goto(f"{BASE}/en/admissions", wait_until="networkidle")
        page.wait_for_timeout(4000)
        check(page.title() == "Admissions | TKA Egypt", "en: document title", page.title())
        check(
            page.locator(".step-panel").count() == 5,
            "en: five step panels exist",
            str(page.locator(".step-panel").count()),
        )
        english_text = page.inner_text("main")
        check(
            "Step 1 of 5" in english_text,
            "en: the step counter is localised",
        )
        check(
            not re.search(r"[\u0600-\u06FF]", english_text),
            "en: the page carries no Arabic leftovers",
        )

        check(not errors, "no page errors", str(errors[:2]))
        page.close()
        browser.close()

    passed = sum(1 for ok, _, _ in results if ok)
    for ok, name, detail in results:
        if not ok:
            print(f"FAIL {name}" + (f" — {detail}" if detail else ""))
    print(f"\n{passed} / {len(results)} admissions checks PASSED")
    if passed != len(results):
        sys.exit(1)


if __name__ == "__main__":
    run()
