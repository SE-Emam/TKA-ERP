"""Protected-workspace e2e matrix.

Covers every inner page of all five workspaces, in both languages, at the three
approved breakpoints, plus the authorization boundaries: a signed-in user must
never open another role's workspace, and the administrator must be able to open
all five (src/app/App.tsx grants admin every workspace).

The page inventory is not maintained by hand alone: `--plan` reads the two
workspace sources and fails when a page exists there that this file does not
cover. That is the check that would have caught /admin/contact-requests and
/admin/placement being absent from the matrix (2026-12-21).

Run: BASE_URL=http://127.0.0.1:5173 TKA_TEST_PASSWORD=… python tests/e2e/workspace-matrix.py
Plan only (no browser, no password): python tests/e2e/workspace-matrix.py --plan
Shard by role: --role trainer --locale ar
"""
import argparse
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

LOCALES = ("ar", "en")
VIEWPORTS = [(390, 844, "phone"), (800, 1000, "tablet"), (1280, 900, "desktop")]

# role -> its pages, in the order the workspace lists them.
ROLES = {
    "admin": {
        "email": "admin@tka.test",
        "prefix": "/admin",
        "pages": [
            "/admin",
            "/admin/users",
            "/admin/students",
            "/admin/admissions",
            "/admin/contact-requests",
            "/admin/placement",
            "/admin/courses",
            "/admin/groups",
            "/admin/finance",
            "/admin/certificates",
            "/admin/operations",
            "/admin/reports",
            "/admin/settings",
        ],
    },
    "supervisor": {
        "email": "supervisor@tka.test",
        "prefix": "/supervisor",
        "pages": [
            "/supervisor",
            "/supervisor/admissions",
            "/supervisor/students",
            "/supervisor/groups",
            "/supervisor/trainers",
            "/supervisor/finance",
            "/supervisor/operations",
        ],
    },
    "trainer": {
        "email": "trainer@tka.test",
        "prefix": "/trainer",
        "pages": [
            "/trainer",
            "/trainer/groups",
            "/trainer/lessons",
            "/trainer/attendance",
            "/trainer/assessments",
            "/trainer/tasks",
            "/trainer/notifications",
            "/trainer/profile",
        ],
    },
    "student": {
        "email": "student@tka.test",
        "prefix": "/student",
        "pages": [
            "/student",
            "/student/courses",
            "/student/lessons",
            "/student/progress",
            "/student/notifications",
            "/student/profile",
        ],
    },
    "guardian": {
        "email": "guardian@tka.test",
        "prefix": "/guardian",
        "pages": [
            "/guardian",
            "/guardian/student",
            "/guardian/courses",
            "/guardian/letters",
            "/guardian/notifications",
        ],
    },
}

# Inner pages of other workspaces this role must not open, beyond the roots of
# every other workspace (added below). The roots come from the router: each
# role family is guarded by ProtectedRoute with its own role plus admin.
FOREIGN_INNER = {
    "supervisor": ["/admin/finance", "/admin/users"],
    "trainer": ["/admin/users", "/supervisor/admissions", "/guardian/student"],
    "student": ["/admin/users", "/trainer/attendance", "/guardian/student", "/supervisor/groups"],
    "guardian": ["/admin/finance", "/student/progress", "/trainer/assessments"],
}

INTERNAL = re.compile(
    r"\b(trainer_assignments|guardian_links|supervisor_grants|group_memberships|"
    r"attendance_records|student_private_data|notification_outbox|waitlist_requests|"
    r"trainer_applications|financial_holds|audit_events|enrollments|lessons|"
    r"demo_hold|Supabase|PostgreSQL|RLS|RPCs?)\b"
)

LOADING = ("جارٍ جلب", "جارٍ تحميل", "Loading")

# The not-authorized screen ProtectedRoute renders (src/features/auth/ProtectedRoute.tsx),
# plus the sign-in redirect it uses when there is no session at all.
DENIED_MARKERS = ("غير مصرح", "Access Restricted", "تسجيل الدخول", "Sign in", "Please sign in")

results: list[tuple[bool, str, str]] = []


def check(ok: bool, name: str, detail: str = "") -> None:
    results.append((bool(ok), name, detail))


def foreign_pages(role: str) -> list[str]:
    """Every other workspace root, plus the inner pages recorded for this role."""
    if role == "admin":
        return []  # the administrator is granted every workspace by the router
    roots = [data["prefix"] for other, data in ROLES.items() if other != role]
    return roots + FOREIGN_INNER.get(role, [])


def source_pages() -> dict[str, list[str]]:
    """The pages the workspace sources actually register, by role family."""
    found: dict[str, list[str]] = {}
    for path in (
        os.path.join(ROOT, "src/features/workspaces/RoleWorkspace.tsx"),
        os.path.join(ROOT, "src/features/admin/AdminWorkspace.tsx"),
    ):
        with open(path, encoding="utf-8") as handle:
            for page in re.findall(r"path: '(/[a-z/-]+)'", handle.read()):
                role = page.strip("/").split("/")[0]
                found.setdefault(role, []).append(page)
    return {role: sorted(set(pages)) for role, pages in found.items()}


def plan() -> int:
    """Print the matrix and fail when the inventory has drifted from the sources."""
    source = source_pages()
    problems: list[str] = []
    for role, pages in source.items():
        if role not in ROLES:
            problems.append(f"workspace {role} has pages but no matrix role")
            continue
        missing = sorted(set(pages) - set(ROLES[role]["pages"]))
        extra = sorted(set(ROLES[role]["pages"]) - set(pages))
        if missing:
            problems.append(f"{role}: not in the matrix: {', '.join(missing)}")
        if extra:
            problems.append(f"{role}: in the matrix but not in the source: {', '.join(extra)}")
    for role in ROLES:
        if role not in source:
            problems.append(f"{role}: no pages found in the sources")

    pages = sum(len(data["pages"]) for data in ROLES.values())
    navigations = pages * len(LOCALES) * len(VIEWPORTS)
    denials = sum(len(foreign_pages(role)) for role in ROLES) * len(LOCALES)
    print(json.dumps({
        "roles": {role: len(data["pages"]) for role, data in ROLES.items()},
        "locales": list(LOCALES),
        "viewports": [label for _, _, label in VIEWPORTS],
        "page_navigations": navigations,
        "denial_navigations": denials,
        "total_navigations": navigations + denials,
        "inventory_drift": problems,
    }, ensure_ascii=False, indent=1))
    return 1 if problems else 0


def settle(page, timeout_ms: int = 4000) -> str:
    """Wait for a page to leave its loading state; return the text it shows."""
    waited = 0
    text = page.inner_text("main")
    while any(marker in text for marker in LOADING) and waited < timeout_ms:
        page.wait_for_timeout(400)
        waited += 400
        text = page.inner_text("main")
    return text


def sign_in(page, locale: str, email: str, password: str) -> None:
    try:
        page.goto(f"{BASE}/{locale}/login", wait_until="load")
    except Exception:
        print(f"ABORT: {BASE}/{locale}/login did not answer — is the server running?")
        sys.exit(2)
    page.wait_for_timeout(400)
    if page.locator("input[type=email]").count() == 0:
        print(f"ABORT: the sign-in form is not on /{locale}/login — is the backend configured?")
        sys.exit(2)
    page.fill("input[type=email]", email)
    page.fill("input[type=password]", password)
    page.click("form button[type=submit]")
    page.wait_for_timeout(3000)


def run(role_filter: str | None, locale_filter: str | None) -> None:
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        for role, data in ROLES.items():
            if role_filter and role != role_filter:
                continue
            for locale in LOCALES:
                if locale_filter and locale != locale_filter:
                    continue
                page = browser.new_page()
                errors: list[str] = []
                page.on("pageerror", lambda e: errors.append(str(e)[:120]))
                sign_in(page, locale, data["email"], PASSWORD)

                # Guard against a vacuous green: if sign-in silently failed (for
                # example the backend is unreachable), every protected page just
                # shows the login screen and even the denial checks pass for
                # free. That is not a valid matrix, so abort.
                page.goto(f"{BASE}/{locale}{data['prefix']}", wait_until="load")
                page.wait_for_timeout(600)
                if page.locator("input[type=password]").count() > 0:
                    print(f"ABORT: sign-in failed for {role} — backend unreachable? "
                          "The workspace matrix is not meaningful without a live session.")
                    sys.exit(2)

                # Every page of the role, at every breakpoint, in this language.
                for width, height, label in VIEWPORTS:
                    page.set_viewport_size({"width": width, "height": height})
                    for path in data["pages"]:
                        page.goto(f"{BASE}/{locale}{path}", wait_until="load")
                        page.wait_for_selector("main h1, main h2", state="attached", timeout=15000)
                        text = settle(page)
                        leaked = sorted(set(INTERNAL.findall(text)))
                        overflow = page.evaluate("document.documentElement.scrollWidth > innerWidth + 1")
                        direction = page.evaluate(
                            "({lang: document.documentElement.lang, dir: document.documentElement.dir})"
                        )
                        expected_dir = "rtl" if locale == "ar" else "ltr"
                        check(
                            page.locator("main h1, main h2").count() > 0,
                            f"{role} {locale}@{label}: {path} has a heading",
                        )
                        check(
                            not any(marker in text for marker in LOADING),
                            f"{role} {locale}@{label}: {path} settles",
                            text[:60].replace("\n", " "),
                        )
                        check(
                            page.locator("main .form-message.is-error").count() == 0,
                            f"{role} {locale}@{label}: {path} shows no error panel",
                        )
                        check(not leaked, f"{role} {locale}@{label}: {path} leaks no internal names", str(leaked))
                        check(not overflow, f"{role} {locale}@{label}: {path} does not overflow the {label} width")
                        check(
                            direction["lang"] == locale and direction["dir"] == expected_dir,
                            f"{role} {locale}@{label}: {path} is in {locale}",
                            str(direction),
                        )

                # The role cannot open another role's workspace, and the
                # administrator can open all five.
                page.set_viewport_size({"width": 1280, "height": 900})
                for path in foreign_pages(role):
                    page.goto(f"{BASE}/{locale}{path}", wait_until="load")
                    page.wait_for_timeout(500)
                    url = page.evaluate("location.pathname")
                    body = page.inner_text("body")
                    blocked = any(marker in body for marker in DENIED_MARKERS) or "login" in url
                    check(blocked, f"{role} {locale}: denied {path}", f"landed={url}")
                if role == "admin":
                    for other, other_data in ROLES.items():
                        if other == "admin":
                            continue
                        page.goto(f"{BASE}/{locale}{other_data['prefix']}", wait_until="load")
                        page.wait_for_timeout(600)
                        body = page.inner_text("main")
                        check(
                            not any(marker in body for marker in ("غير مصرح", "Access Restricted")),
                            f"admin {locale}: opens the {other} workspace",
                            body[:60].replace("\n", " "),
                        )

                check(not errors, f"{role} {locale}: no page errors", str(errors[:2]))
                print(json.dumps({
                    "role": role,
                    "locale": locale,
                    "pages": len(data["pages"]),
                    "viewports": len(VIEWPORTS),
                    "denied": len(foreign_pages(role)),
                }, ensure_ascii=False))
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
    parser = argparse.ArgumentParser(description="Protected-workspace e2e matrix")
    parser.add_argument("--plan", action="store_true", help="print the matrix and check the inventory only")
    parser.add_argument("--role", help="run one role only")
    parser.add_argument("--locale", help="run one language only")
    args = parser.parse_args()

    if args.plan:
        sys.exit(plan())

    BASE = os.environ.get("BASE_URL", "http://127.0.0.1:5173").rstrip("/")

    # Security review 2026-12-14, finding A4: the shared synthetic test password
    # is not stored in the repository. Check for it before loading the browser stack.
    PASSWORD = os.environ.get("TKA_TEST_PASSWORD", "")
    if not PASSWORD:
        print("TKA_TEST_PASSWORD must be set for the synthetic test accounts; it is not stored in the repository.",
              file=sys.stderr)
        sys.exit(2)

    run(args.role, args.locale)
