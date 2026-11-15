"""Live audit: no internal database/provider names reach any workspace screen."""
import json, os, re, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE_URL", "http://127.0.0.1:5173").rstrip("/")
ROLES = [("admin@tka.test", "/admin"), ("supervisor@tka.test", "/supervisor"),
         ("trainer@tka.test", "/trainer"), ("student@tka.test", "/student"),
         ("guardian@tka.test", "/guardian")]
TERMS = re.compile(
    r"\b(trainer_assignments|guardian_links|supervisor_grants|group_memberships|"
    r"attendance_records|student_private_data|notification_outbox|waitlist_requests|"
    r"trainer_applications|financial_holds|audit_events|enrollments|lessons|"
    r"demo_hold|Supabase|PostgreSQL|RLS|RPCs?)\b"
)

failures = []
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    for email, path in ROLES:
        page = browser.new_page()
        page.set_viewport_size({"width": 1280, "height": 900})
        page.goto(f"{BASE}/ar/login", wait_until="networkidle")
        page.fill("input[type=email]", email)
        page.fill("input[type=password]", os.environ.get("TKA_TEST_PASSWORD", "TkaAdmin2026!"))
        page.click("form button[type=submit]")
        page.wait_for_timeout(3000)
        page.goto(f"{BASE}/ar{path}", wait_until="networkidle")
        page.wait_for_timeout(600)
        text = page.inner_text("main")
        leaked = sorted(set(TERMS.findall(text)))
        # A user's own address shown back to them as account data is not a leak.
        # What matters is whether an address is used as the display NAME in the
        # hero heading (the defect fixed in plan item 1.5).
        hero_heading = page.evaluate(
            "document.querySelector('h1, .sp-hero-student-name')?.textContent?.trim() ?? ''"
        )
        raw_email = email in hero_heading
        print(json.dumps({"path": path, "leaked": leaked, "emailAsHeroName": raw_email, "hero": hero_heading}, ensure_ascii=False))
        if leaked or raw_email:
            failures.append(path)
        page.close()
    browser.close()

print(f"\n{len(ROLES) - len(failures)} / {len(ROLES)} workspaces clean")
sys.exit(1 if failures else 0)
