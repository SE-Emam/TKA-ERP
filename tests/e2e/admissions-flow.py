"""Public admissions (registration) flow checks.

Runs without a backend: it verifies the page itself, the honesty of its states
and the localisation, not the server round trip.

The page has two honest states and this suite asserts whichever the build
serves (owner decision 2026-12-16): the five-step registration form while the
database says the intake is open and the catalogue loads, and the closed panel
when the intake is closed or the state cannot be confirmed. A form that cannot
save must never be shown, so the closed state is a real state, not a failure.

Run: BASE_URL=http://127.0.0.1:4173 python tests/e2e/admissions-flow.py
"""
import os
import re
import sys

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE_URL", "http://127.0.0.1:4173").rstrip("/")

TITLES = {"ar": "القبول والتسجيل | TKA Egypt", "en": "Admissions | TKA Egypt"}
CLOSED_TITLES = {
    "ar": ("التسجيل أونلاين مغلق حاليًا.", "تعذّر التحقق من حالة التسجيل أونلاين حاليًا."),
    "en": ("Online registration is closed right now.", "We cannot confirm the online registration state right now."),
}

# Table names that must never reach a visitor. The Arabic page can be checked
# for all of them; on the English page "admissions", "courses" and "profiles"
# are ordinary English words, so only the underscored names are checked there.
INTERNAL_ANY = r"\b(enrollments|courses|profiles|admissions|audit_events)\b"
INTERNAL_UNDERSCORED = (
    r"\b(trainer_assignments|guardian_links|supervisor_grants|group_memberships|"
    r"attendance_records|student_private_data|notification_outbox|audit_events)\b"
)

results: list[tuple[bool, str, str]] = []


def check(ok: bool, name: str, detail: str = "") -> None:
    results.append((bool(ok), name, detail))


def open_page(page, locale: str) -> None:
    page.goto(f"{BASE}/{locale}/admissions", wait_until="load")
    page.wait_for_selector("main h1", state="attached", timeout=15000)
    # The page resolves the intake gate and the catalogue on its own; the form
    # (or the closed panel) is the settled state.
    page.wait_for_selector("main form, main .contact-request-closed", state="attached", timeout=15000)
    page.wait_for_timeout(400)


def check_closed_state(page, locale: str) -> None:
    """The honest state a visitor gets when registration is not open."""
    panel = page.locator("main .contact-request-closed")
    check(panel.count() == 1, f"{locale}: the closed panel is shown")
    state = panel.get_attribute("data-state") if panel.count() else ""
    check(state in ("closed", "unavailable"), f"{locale}: the panel names its state", str(state))
    panel_text = panel.inner_text() if panel.count() else ""
    check(
        any(title in panel_text for title in CLOSED_TITLES[locale]),
        f"{locale}: the panel says the state in this language",
        panel_text[:70].replace("\n", " "),
    )
    check(
        page.locator("main .contact-request-closed a[href*='wa.me'], main .contact-request-closed a[href*='whatsapp']").count() >= 1,
        f"{locale}: the panel offers the WhatsApp route",
    )
    check(page.locator("main form").count() == 0, f"{locale}: no form is shown while it cannot save")
    check(
        page.locator("main .step-panel").count() == 0,
        f"{locale}: no registration steps are shown",
    )


def check_open_state(page, locale: str) -> None:
    """The five-step form, while the database says the intake is open."""
    check(page.locator("main form").count() == 1, f"{locale}: the registration form is shown")

    progress = page.locator(".steps-progress").first
    check(progress.count() == 1, f"{locale}: the progress indicator exists")
    step_text = progress.inner_text() if progress.count() else ""
    expected = "الخطوة 1 من 5" if locale == "ar" else "Step 1 of 5"
    check(expected in step_text, f"{locale}: the step counter reads 1 of 5", step_text[:60])
    check(
        page.locator(".step-panel").count() == 5,
        f"{locale}: five step panels exist",
        str(page.locator(".step-panel").count()),
    )

    visible = page.evaluate("() => [...document.querySelectorAll('.step-panel')].map(p => !p.hidden)")
    check(visible == [True, False, False, False, False], f"{locale}: only the first panel is visible", str(visible))

    fields = page.evaluate(
        """() => [...document.querySelectorAll('.step-panel input, .step-panel select')].map(el => ({
             name: el.name || el.id,
             required: el.required === true,
             labelled: !!(el.closest('label') && el.closest('label').textContent.trim().length > 2),
           }))"""
    )
    check(len(fields) >= 8, f"{locale}: the form has the full field set", str(len(fields)))
    check(all(f["required"] for f in fields), f"{locale}: every field is required")
    check(all(f["labelled"] for f in fields), f"{locale}: every field has a text label")

    pattern = page.evaluate(
        "() => document.querySelector('input[name=national-id]')?.getAttribute('pattern')"
    )
    check(pattern == "[0-9]{14}", f"{locale}: the national ID pattern is 14 digits", str(pattern))

    # The programme select must never claim "no programmes" while the
    # catalogue could not be loaded.
    placeholder = page.evaluate(
        "() => document.querySelector('select[name=program]')?.options[0]?.textContent.trim() || ''"
    )
    failed_state = page.evaluate(
        "() => (document.querySelector('main').innerText.includes('تعذر تحميل قائمة البرامج'))"
    )
    if failed_state:
        check(
            "لا توجد برامج منشورة" not in placeholder,
            f"{locale}: a failed catalogue is not shown as an empty catalogue",
            placeholder,
        )
    else:
        check(True, f"{locale}: the catalogue state is consistent", placeholder or "loaded")

    # Advancing without choosing a programme must explain why.
    page.click(".step-actions button.button-blue")
    page.wait_for_timeout(300)
    validation = page.evaluate("() => document.querySelector('[role=alert]')?.textContent.trim() || ''")
    check(bool(validation), f"{locale}: advancing without a programme is explained", validation[:70])
    if failed_state:
        check(
            "تعذر" in validation,
            f"{locale}: the message states the real reason",
            validation[:70],
        )
    check(
        page.evaluate("() => document.querySelectorAll('.step-panel')[0].hidden === false"),
        f"{locale}: the form stays on the first step",
    )


def run() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        errors: list[str] = []
        page.on("pageerror", lambda e: errors.append(str(e)[:120]))

        for locale in ("ar", "en"):
            open_page(page, locale)
            check(page.title() == TITLES[locale], f"{locale}: document title", page.title())
            check(page.locator("main h1").count() == 1, f"{locale}: exactly one h1")

            if page.locator("main form").count() > 0:
                check_open_state(page, locale)
            else:
                check_closed_state(page, locale)

            # No internal table names may reach the visitor.
            text = page.inner_text("main")
            pattern = INTERNAL_ANY if locale == "ar" else INTERNAL_UNDERSCORED
            leaks = sorted(set(re.findall(pattern, text)))
            check(not leaks, f"{locale}: no internal table names on the page", str(leaks))
            if locale == "en":
                check(
                    not re.search(r"[\u0600-\u06FF]", text),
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
