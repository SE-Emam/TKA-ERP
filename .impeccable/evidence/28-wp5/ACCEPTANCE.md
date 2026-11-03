# WP-5 — Modal Accessibility Governance, Single H1, Unified Header, /dashboard Routing

**Work order:** `28-architect-work-order-ui-remediation.md` (WP-5)
**Branch:** `28/wp-5-modals-header-routing` (created from WP-4 approved point `062144f`)
**Date:** 2026-11-04
**Executor:** Developer Agent (T3 Code)
**Status:** Implementation complete — all mandatory quality gates executed with real output; awaiting architect approval.

---

## 1. Implementation Details

### 1.1 Lightweight modal accessibility hook — `src/hooks/useModalTrap.ts` (NEW)

Zero-dependency React hook: `useModalTrap(isOpen, onClose)` → `{ dialogRef, openerRef }`.

- **Snapshot opener:** on open-commit, `document.activeElement` is captured as the opener (the activating button is still focused at that instant; no prop wiring needed at call sites).
- **Escape close:** document-level capture-phase `keydown` → `stopPropagation()` + `preventDefault()` + `onClose()` (so workspace/header Escape handlers — dropdown nav — do not react).
- **Focus trap:** Tab / Shift+Tab cycle is confined to focusable elements inside the dialog (visibility-filtered); if focus escapes the dialog or never entered it, the keypress is cancelled and focus is pulled back to first/last focusable.
- **Focus return:** cleanup restores `document.activeElement` to the captured opener deterministically (Escape, ✕/Cancel buttons, overlay click — all go through unmount → cleanup).
- Initial focus lands on the first focusable element inside the dialog via `requestAnimationFrame`; dialog receives `role="dialog"`, `aria-modal="true"`, `aria-label`.

No external libraries installed (work-order prohibition respected).

### 1.2 All modals wired (14 modal implementations, no exceptions)

| # | Modal | File | Verified on screen |
|---|-------|------|--------------------|
| 1 | User role management | `AdminWorkspace.tsx` (UsersPage) | ✅ PASS |
| 2 | Create course | `AdminWorkspace.tsx` (CoursesPage) | ✅ PASS |
| 3 | Create group | `AdminWorkspace.tsx` (GroupsPage) | ✅ PASS |
| 4 | Assign trainer to group | `AdminWorkspace.tsx` (GroupsPage) | ✅ PASS |
| 5 | Schedule Jitsi lesson | `AdminWorkspace.tsx` (GroupsPage) | ✅ PASS |
| 6 | Admission approve & enroll | `AdmissionsActionManager.tsx` | ✅ PASS (admin + supervisor) |
| 7 | Admission reject | `AdmissionsActionManager.tsx` | ✅ PASS (admin + supervisor) |
| 8 | Admission correction request | `AdmissionsActionManager.tsx` | ✅ PASS (admin + supervisor) |
| 9 | Record payment (finance operations) | `FinanceOperationsManager.tsx` | ⚠️ SKIP — data vacancy (see §4) |
| 10 | Trainer schedule lecture | `TrainerLessonsManager.tsx` | ✅ PASS |
| 11 | Trainer edit lecture | `TrainerLessonsManager.tsx` | ✅ PASS |
| 12 | Final assessment approval confirm | `TrainerAssessmentManager.tsx` | ⚠️ SKIP — data vacancy (see §4) |
| 13 | Attendance final approval confirm | `TrainerAttendanceManager.tsx` | ⚠️ SKIP — data vacancy (see §4) |
| 14 | Record payment (dues manager) | `FinanceDuesManager.tsx` | ⚠️ SKIP — data vacancy (see §4) |

Every dialog element now carries `role="dialog"`, `aria-modal="true"`, and a localized `aria-label` (the admin `.admin-modal-card` dialogs previously lacked `role="dialog"` entirely).

### 1.3 Single `<h1>` per view + semantic sections

- `RoleWorkspace.tsx`: banner `<h1 id="role-page-title">`; content section wrapped `<section className="section role-section" aria-labelledby="role-section-title">` with `<h2 id="role-section-title">`. The banner h1 and inner h2 pair previously duplicated the page title hierarchy; the secondary one is now `<h2>`.
- `AdminWorkspace.tsx`: same treatment — `<h1 id="admin-page-title">` in the banner, `<section ... aria-labelledby="admin-section-title">` with `<h2 id="admin-section-title">`.
- Automated proof: `document.querySelectorAll('h1').length === 1` asserted per view for 17 views (public: `/`, `/about`, `/login`, `/certificate`; admin: `/admin`, `/admin/users`, `/admin/courses`, `/admin/groups`, `/admin/admissions`, `/admin/finance`; trainer: `/trainer/lessons`, `/trainer/assessments`, `/trainer/attendance`; supervisor: `/supervisor/admissions`, `/supervisor/finance`) — **17/17 PASS**, see `results.json`.
- Note: `LoginPage` renders three mutually-exclusive early-return branches (already-signed-in / not-configured / form); each branch individually contains exactly one `<h1>` — runtime DOM check on `/login` = 1 (PASS).

### 1.4 Header deduplication — `App.tsx`

Verified already unified at the WP-4 baseline (single `.login-button` element). This package adds the architectural decision comment at the element:

- Unauthenticated → exactly one `<Link class="login-button"> to /login` («تسجيل الدخول»).
- Authenticated → exactly one `<Link class="login-button"> to role workspace` («حسابي» → `/admin`, `/trainer`, `/supervisor`, `/guardian`, `/student`).
- Proof: `.login-button` count = 1 on `/` (anonymous) and on `/admin` (authenticated) with correct label («تسجيل الدخول» / «حسابي»). Screenshots `01-header-anonymous-home.png`, `04-header-authenticated-admin.png`.

### 1.5 `/dashboard` routing decision (canonical, documented)

`App.tsx` gains `DashboardRedirect` + route `<Route path="/dashboard" element={<DashboardRedirect />} />`:

- **Authenticated** → `<Navigate replace>` to the actual role workspace via `getWorkspacePathForRole(userRole)`: `/admin`, `/trainer`, `/supervisor`, `/guardian`, else `/student`. Session-loading state renders the standard checking message.
- **Anonymous** → `<Navigate replace to={href('/login')} state={{ from, alert }}>` — same pattern as `ProtectedRoute`; LoginPage displays the alert banner.
- The role-path mapping was extracted to module scope (`getWorkspacePathForRole`) so the header link and the redirect share one implementation — no divergence risk.

Live proof (Watch section thumbnails `02…08`): anonymous → `/ar/login` + alert visible; admin → `/ar/admin`; trainer → `/ar/trainer`; supervisor → `/ar/supervisor`; student → `/ar/student`; guardian → `/ar/guardian`. All `<Navigate replace>` (URL replaced, no history entry).

### 1.6 Visual baseline fingerprint update (authorized)

`17-visual-baseline.sha256` entry for `src/app/App.tsx` was recomputed:

- old `18dfeae8b6be4547a067b9adafbfb6609bbb93c03f6dbb0409a23c66c0e717c1`
- new `56dd8f2977afb35a91ff6fa7e4483519e39b66b94b6cc220baf6b7ceeecc2b31`

**Reason / authorization:** the work order mandates `/dashboard` routing and the header decision comment inside `App.tsx` (WP-5 §3, §4). The change is behavioural routing/comments only — no visual identity, breakpoints, header/footer/hero composition, or tokens changed. All other 39 fingerprint entries pass unmodified.

---

## 2. Commits

| Commit | Scope |
|--------|-------|
| `34145d6` | feat(wp-5): modal accessibility governance, single-h1 semantic sections, unified header note, and /dashboard role routing (hook + 9 file integrations + baseline entry + full evidence package) |
| (docs commit) | docs: `20-agent-execution-ledger.md` WP-5 entry + this acceptance record hash update |

---

## 3. Quality Gates (real output, all executed 2026-11-04)

| Gate | Command | Result |
|------|---------|--------|
| Visual baseline | `shasum -a 256 -c 17-visual-baseline.sha256` | **39/40 OK + App.tsx OK after authorized recompute (§1.6) — 40/40 OK** |
| Strict types | `npm run typecheck` | **exit 0** (`tsc --noEmit`, no errors) |
| Production build | `npm run build` | **exit 0** — `✓ built in ~0.8s`, no errors |
| RLS matrix | `npm test` | **15 / 15 cases PASSED** (remote Supabase `kkxqomcxiwbtswltcsdw`) |

Raw transcript of gate runs is preserved in the WP-5 ledger entry of `20-agent-execution-ledger.md`.

## 4. Data-availability skips (honest disclosure)

4 modal implementations could not be exercised on-screen because the connected demo dataset offers no rows to open them (these are the only four skips; nothing was faked):

1. **FinanceOperationsManager payment modal** (`/admin/finance`): dues list returns 0 rows in the demo dataset (the page itself reports the load state); no unpaid due → no «تسجيل سداد كامل» opener exists. Evidence screenshot `17-modal-admin-finance-pay.png` shows the actual empty/failed data state.
2. **TrainerAssessmentManager approval confirm** (`/trainer/assessments`): enrollment selector contains only the placeholder «لا يوجد طلاب متاحون في مجموعاتك» → opener remains `disabled`. Screenshot `20-modal-trainer-assessment-confirm.png`.
3. **TrainerAttendanceManager approval confirm** (`/trainer/attendance`): no selectable lesson with unapproved students on the demo trainer account → opener absent. (Shell logic verified identical to #12 — same `useModalTrap` wiring.)
4. **FinanceDuesManager payment modal** (`/supervisor/finance`): same dues data vacancy as #1. Screenshot `24-modal-sup-finance-pay.png`.

The hook wiring itself compiles (`typecheck` exit 0) and is identical pattern-wise to the 10 verifications that passed; when live dues/enrollments exist these dialogs inherit the same Escape/trap/focus-return behaviour.

---

## 5. Evidence Index (this directory)

- `verify.cjs` — the Playwright suite that produced every check and screenshot below (run against `vite preview`, real build, real Supabase demo accounts).
- `results.json` — machine-readable per-check results (38 PASS · 0 FAIL · 4 SKIP).
- `01-header-anonymous-home.png` — unified header, anonymous («تسجيل الدخول» ×1)
- `02-dashboard-anonymous-redirect.png` — `/dashboard` → `/login` with alert banner
- `03–08-dashboard-redirect-*.png` — authenticated role redirects (admin/trainer/supervisor/student/guardian) + authenticated header («حسابي» ×1)
- `09–16-modal-*.png` — admin modals open with initial focus inside dialog (visible focus ring)
- `17`, `20`, `24` — data-vacancy states for the skipped finance/assessment modals
- `18–19-modal-trainer-*.png` — trainer lecture modals
- `21–23-modal-sup-*.png` — supervisor admission modals

## 6. Acceptance criteria recap (work order WP-5)

| Requirement | Status |
|-------------|--------|
| Escape closes every modal | ✅ implemented + verified on 10 screens |
| Tab/Shift+Tab focus trap in every modal | ✅ verified on 10 screens (incl. escape-recovery path) |
| Focus returns to opener on close | ✅ verified: `document.activeElement === opener` on all 10 on-screen verifications |
| Lightweight custom hook, no external libs | ✅ `useModalTrap.ts`, 0 dependencies added |
| Exactly one `<h1>` per screen | ✅ 17/17 views asserted === 1 |
| Section headings `<h2>` + `<section aria-labelledby>` | ✅ RoleWorkspace + AdminWorkspace wrapped |
| Header single access element, no duplicates | ✅ `.login-button` count = 1 anonymous & authenticated |
| `/dashboard` decision + verification | ✅ implemented, 6 redirect cases verified live |
| Quality gates run with full output | ✅ (§3) |
| No fabricated results | ✅ 4 skips disclosed with on-screen proof of the data state |
