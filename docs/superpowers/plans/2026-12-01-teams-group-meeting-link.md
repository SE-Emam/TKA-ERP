# Teams Group Meeting Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace Microsoft Teams with a fixed Microsoft Teams meeting link per group, scoped to authorized supervisors and assigned trainers, while preserving lesson scheduling and manual attendance.

**Architecture:** Add a provider-aware group meeting configuration and server-side RPCs. Lessons no longer create or store meeting links; the UI resolves the authorized group link. Keep the legacy lesson column only during the migration phase, but remove all application/runtime references to it and document its later removal.

**Tech Stack:** PostgreSQL/Supabase migrations and SECURITY DEFINER RPCs, React/TypeScript, Supabase JS, Markdown documentation, shell/Node/Python tests.

**Spec:** `docs/superpowers/specs/2026-12-01-teams-group-meeting-link-design.md`

## Global Constraints

- Provider value is `teams` in the current release; schema remains provider-aware.
- Only admins, scoped supervisors, or actively assigned trainers may update a group link.
- Students/guardians may read the link only through authorized group access.
- No automatic attendance from Teams; trainer records attendance manually.
- Do not modify protected `design-preview/`, `web/`, assets, `17-visual-baseline.sha256`, or `src/app/App.tsx`.
- Synthetic data only; no claim of Microsoft Graph integration.

## Review Focus

- Invalid/non-Teams URLs must be rejected server-side — test RPC validation.
- Unassigned trainers and out-of-scope supervisors must be denied — test negative authorization.
- Students outside the group must not receive the URL — test access projection/RLS.
- Scheduling must not generate a new provider link — test lesson RPC and UI payload.
- Missing group link must produce an honest disabled/empty state — test UI/e2e copy.

---

### Task 1: Database model and group-link RPCs

**Files:**
- Create: `supabase/migrations/20261201000000_group_teams_meeting_links.sql`
- Modify: `database/tests/rpc_happy_path.sql`
- Modify: `database/tests/run-local.sh`

**Interfaces:**
- Produce `public.set_group_meeting_link(p_group_id uuid, p_provider text, p_meeting_url text) returns void`.
- Produce `public.get_group_meeting_link(p_group_id uuid) returns table(provider text, meeting_url text, updated_at timestamptz, updated_by uuid)` or the repository’s established equivalent access function.
- Add `groups.meeting_provider`, `groups.meeting_url`, `groups.meeting_updated_at`, `groups.meeting_updated_by`.

- [ ] Write failing SQL assertions for schema, valid Teams URLs, invalid schemes/domains, assigned trainer success, unassigned trainer denial, and scoped supervisor denial.
- [ ] Run the local SQL test and confirm failure before implementation.
- [ ] Implement the migration, constraints, grants, and SECURITY DEFINER authorization.
- [ ] Ensure the getter never exposes the link to an unauthorized/non-member student.
- [ ] Add the fixed-link lifecycle to `rpc_happy_path.sql`; verify update, read, and denial cases.
- [ ] Run `sh database/tests/run-local.sh`; expected: full PASS.

### Task 2: Remove Microsoft Teams and per-lesson link behavior from application code

**Files:**
- Modify: `supabase/migrations/20261201000000_group_teams_meeting_links.sql` or a follow-up migration for RPC replacement
- Modify: `src/features/trainer/TrainerLessonsManager.tsx`
- Modify: `src/features/admin/AdminWorkspace.tsx` if group/lesson controls mention Microsoft Teams
- Modify: related student/guardian lesson components discovered by grep

**Interfaces:**
- `schedule_group_lesson` accepts scheduling data only and must not generate a Microsoft Teams/other URL.
- UI reads the authorized group Teams link and uses it for launch/copy.
- UI exposes link editing only to the permitted roles.

- [ ] Add/adjust tests proving `schedule_group_lesson` does not create a meeting URL.
- [ ] Replace lesson-link creation/edit controls with group-link controls.
- [ ] Replace all Microsoft Teams copy, comments, generated URLs, and fallback behavior with Teams/group-link terminology.
- [ ] Show a clear unavailable state when a group has no link.
- [ ] Run `grep -RniE 'Microsoft Teams|meet\.jit\.si|meeting_url' src supabase` and inspect every remaining match; only intentional migration compatibility comments may remain.
- [ ] Run typecheck and relevant e2e tests.

### Task 3: Update project documentation and traceability

**Files:**
- Modify: `02-user-stories.md`
- Modify: `07-domain-data-model.md`
- Modify: `08-security-and-rls.md`
- Modify: `11-operations-and-quality.md`
- Modify: `12-implementation-backlog.md`
- Modify: `14-handoff-checklist.md`
- Modify: `16-agent-work-orders.md`
- Modify: `18-story-traceability.md`
- Modify: `20-agent-execution-ledger.md`
- Modify: `35-publish-readiness-review.md` when recording publish-readiness evidence
- Modify: `35-publish-readiness-review.md`
- Modify: `src/i18n/dictionary.en.ts`

- [ ] Replace Microsoft Teams references with Microsoft Teams and fixed group-link behavior.
- [ ] Document manual Lobby acceptance by trainer/supervisor and manual TKA attendance.
- [ ] Document no Microsoft Graph automation in the current release.
- [ ] Document the temporary database compatibility column and the follow-up removal gate.
- [ ] Run a repository-wide case-insensitive search for Microsoft Teams and remove unintended references.

### Task 4: Verification and delivery record

**Files:**
- Modify: `20-agent-execution-ledger.md`
- Modify: `35-publish-readiness-review.md`

- [ ] Run `npm run typecheck`.
- [ ] Run `npm run verify:build`.
- [ ] Run `sh database/tests/run-local.sh`.
- [ ] Run `npm run test:rls` against the local stack.
- [ ] Run the Playwright e2e suite using the project Playwright environment.
- [ ] Run `shasum -c 17-visual-baseline.sha256` and confirm protected files are unchanged.
- [ ] Record exact outputs, limitations, and remaining production prerequisites in the ledger and report.
