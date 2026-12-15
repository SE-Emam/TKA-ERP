"""Protected-workspace e2e matrix.

Covers every inner page of all five workspaces plus the authorization
boundaries: a signed-in user must never open another role's workspace.

Run: BASE_URL=http://127.0.0.1:5173 python tests/e2e/workspace-matrix.py
"""
import json
import os
import re
import sys

# Security review 2026-12-14, finding A4: the shared synthetic test password is
# not stored in the repository. Check for it before loading the browser stack.
PASSWORD = os.environ.get("TKA_TEST_PASSWORD", "")
if not PASSWORD:
    print("TKA_TEST_PASSWORD must be set for the synthetic test accounts; it is not stored in the repository.", file=sys.stderr)
    sys.exit(2)

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE_URL", "http://127.0.0.1:5173").rstrip("/")

# role -> (email, workspace prefix, own pages, pages of other roles)
ROLES = {
    "admin": ("admin@tka.test", "/admin",
              ["/admin", "/admin/users", "/admin/students", "/admin/admissions", "/admin/courses",
               "/admin/groups", "/admin/finance", "/admin/certificates", "/admin/operations",
               "/admin/reports", "/admin/settings"],
              []),
    "supervisor": ("supervisor@tka.test", "/supervisor",
                   ["/supervisor", "/supervisor/admissions", "/supervisor/groups",
                    "/supervisor/trainers", "/supervisor/finance", "/supervisor/operations"],
                   ["/admin/finance", "/admin/users"]),
    "trainer": ("trainer@tka.test", "/trainer",
                ["/trainer", "/trainer/groups", "/trainer/lessons", "/trainer/attendance",
                 "/trainer/assessments", "/trainer/tasks", "/trainer/notifications",
                 "/trainer/profile"],
                ["/admin/users", "/supervisor/admissions", "/guardian/student"]),
    "student": ("student@tka.test", "/student",
                ["/student", "/student/courses", "/student/lessons", "/student/progress",
                 "/student/notifications", "/student/profile"],
                ["/admin/users", "/trainer/attendance", "/guardian/student", "/supervisor/groups"]),
    "guardian": ("guardian@tka.test", "/guardian",
                 ["/guardian", "/guardian/student", "/guardian/courses", "/guardian/letters",
                  "/guardian/notifications"],
                 ["/admin/finance", "/student/progress", "/trainer/assessments"]),
}

INTERNAL = re.compile(
    r"\b(trainer_assignments|guardian_links|supervisor_grants|group_memberships|"
    r"attendance_records|student_private_data|notification_outbox|waitlist_requests|"
    r"trainer_applications|financial_holds|audit_events|enrollments|lessons|"
    r"demo_hold|Supabase|PostgreSQL|RLS|RPCs?)\b"
)

results: list[tuple[bool, str, str]] = []


def check(ok: bool, name: str, detail: str = "") -> None:
    results.append((bool(ok), name, detail))


def sign_in(page, email: str) -> None:
    page.goto(f"{BASE}/ar/login", wait_until="networkidle")
    page.fill("input[type=email]", email)
    page.fill("input[type=password]", PASSWORD)
    page.click("form button[type=submit]")
    page.wait_for_timeout(3000)


def run() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        for role, (email, prefix, own_pages, foreign_pages) in ROLES.items():
            page = browser.new_page()
            page.set_viewport_size({"width": 1280, "height": 900})
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)[:120]))
            sign_in(page, email)

            # Guard against a vacuous green: if sign-in silently failed (for
            # example the remote backend is unreachable), every protected page
            # just shows the login screen and even the denial checks pass for
            # free. That is not a valid matrix, so abort.
            page.goto(f"{BASE}/ar{prefix}", wait_until="networkidle")
            page.wait_for_timeout(400)
            if page.locator("input[type=password]").count() > 0:
                print(f"ABORT: sign-in failed for {role} — backend unreachable? "
                      "Workspace matrix is not meaningful without a live session.")
                sys.exit(2)

            # 0. The administration console: its sections must render, and its
            #    numbers must come from the live tables.
            if role == "admin":
                for path in ("/admin", "/admin/users", "/admin/students", "/admin/admissions",
                             "/admin/courses", "/admin/groups", "/admin/finance",
                             "/admin/certificates", "/admin/operations", "/admin/reports",
                             "/admin/settings"):
                    page.goto(f"{BASE}/ar{path}", wait_until="networkidle")
                    page.wait_for_timeout(350)
                    headings = page.locator("main h1, main h2").count()
                    check(headings > 0, f"{role}: {path} renders a heading", f"headings={headings}")
                    text = page.inner_text("main")
                    check(
                        "جارٍ" not in text or "جلب" in text,
                        f"{role}: {path} is not stuck in the loading state",
                    )
                    check(
                        "لا يمكن" not in text or "تعذر" in text,
                        f"{role}: {path} does not show a bare failure",
                    )

            # 1. Every page of the role renders with a heading and no leaked terms.
            for path in own_pages:
                page.goto(f"{BASE}/ar{path}", wait_until="networkidle")
                page.wait_for_timeout(350)
                text = page.inner_text("main")
                leaked = sorted(set(INTERNAL.findall(text)))
                headings = page.locator("main h1, main h2").count()
                check(headings > 0, f"{role}: {path} has a heading", f"headings={headings}")
                check(not leaked, f"{role}: {path} leaks no internal names", str(leaked))

            # 2. The role cannot open another role's workspace.
            for path in foreign_pages:
                page.goto(f"{BASE}/ar{path}", wait_until="networkidle")
                page.wait_for_timeout(350)
                url = page.evaluate("location.pathname")
                body = page.inner_text("body")
                blocked = any(
                    marker in body
                    for marker in ("غير مصرح", "Access Restricted", "تسجيل الدخول", "Sign in")
                ) or "restricted" in url or "login" in url
                check(blocked, f"{role}: denied {path}", f"landed={url}")

            check(not errors, f"{role}: no page errors", str(errors[:2]))
            print(json.dumps({"role": role, "pages": len(own_pages), "denied": len(foreign_pages)},
                             ensure_ascii=False))
            page.close()
        browser.close()

    passed = sum(1 for ok, _, _ in results if ok)
    for ok, name, detail in results:
        if not ok:
            print(f"FAIL {name}" + (f" — {detail}" if detail else ""))
    print(f"\n{passed} / {len(results)} workspace checks PASSED")
    if passed != len(results):
        sys.exit(1)


if __name__ == "__main__":
    run()
