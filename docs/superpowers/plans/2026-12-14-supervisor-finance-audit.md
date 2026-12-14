# Supervisor Audit, Subscription, and RLS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement trusted audit events for supervisor operations, an explicit manual subscription RPC, and verify the authorization matrix against local Supabase.

**Architecture:** Use transaction-local SQL audit helper calls from sensitive SECURITY DEFINER RPCs, preserve admin-only event reads and append-only client access, and create a separate scoped subscription RPC without implicit dues. Run the existing RLS matrix against local Supabase after database-native test coverage passes.

**Tech Stack:** Supabase PostgreSQL migrations/RLS/RPC, SQL test suites, TypeScript RLS matrix, Supabase CLI, existing npm verification scripts.

**Spec:** `docs/superpowers/specs/2026-12-14-supervisor-finance-audit-decisions.md`

## Global Constraints

- Admin alone grants/revokes supervisor permissions; each operation must check account state, grant, and scope server-side.
- Finance currencies are exactly `EGP`, `SAR`, and `AED`; subscription and due creation are explicit and manual; no automatic recurrence or due generation.
- Audit records must not contain PII, before/after values, or full payloads; actor identity is derived from `auth.uid()`.
- No service-role secret in browser code; do not connect to production or send real messages.
- Student transfer stays within the same course and does not rewrite historical attendance, assessment, or finance rows.
- Do not edit `web/`, `design-preview/`, protected shared assets, or `17-visual-baseline.sha256`.
- Correct only the stale reference comment in `src/app/App.tsx`; keep this limited edit separate from database concerns if necessary.
- Record actual outcomes in `20-agent-execution-ledger.md`; never describe an unavailable Supabase/RLS run as passed.

## Review Focus

- Caller spoofing: client-supplied actor ID must not be accepted; assert event actor is `auth.uid()`.
- PII leakage: event metadata must exclude names, email, phone, national ID, amount, and before/after values.
- Transaction atomicity: if the domain RPC fails, its audit event must also roll back.
- Revoked/out-of-scope finance grant: subscription creation must fail immediately after revoke or on a foreign enrollment.
- Existing implicit subscription behavior in `create_manual_due`: ensure compatibility while new code can create subscription first and does not generate a due.

---

### Task 1: Record the approved owner decisions and fix the stale source comment

**Files:**
- Modify: `06-architecture-decisions.md`
- Modify: `docs/supervisor-capabilities-execution-plan.md`
- Modify: `src/app/App.tsx` (comment only)
- Modify: `20-agent-execution-ledger.md`
- Test: `17-visual-baseline.sha256` (check only; do not edit)

**Interfaces:**
- Produces: durable SUP-05 outcome and baseline exception explanation for later tasks.

- [ ] **Step 1: Add a regression check for baseline state**

Run: `shasum -a 256 -c 17-visual-baseline.sha256`
Expected: all entries pass except the known pre-existing `src/app/App.tsx` mismatch.

- [ ] **Step 2: Record SUP-05 in the decision log**

Add an approved decision that transfer remains within a course, historical attendance/assessment/finance rows remain unchanged and attached to their original records, and no automatic reassignment occurs.

- [ ] **Step 3: Correct only the stale comment in `src/app/App.tsx`**

Change the comment reference to `19-visual-system-contract.md`; do not alter runtime code.

- [ ] **Step 4: Update plan and ledger with actual baseline evidence**

Document SUP-05 as approved. State that the source-comment correction intentionally changes the `App.tsx` checksum and the baseline file remains untouched; do not claim every checksum passes.

- [ ] **Step 5: Verify the limited change**

Run: `git diff --check && npm run typecheck`
Expected: both pass; `git diff -- src/app/App.tsx` contains only the comment change.

### Task 2: Add append-only audit writes to supervisor RPCs

**Files:**
- Create: `supabase/migrations/20261216000000_supervisor_audit_events.sql`
- Modify: `database/tests/supervisor_capabilities.sql`
- Modify: `database/tests/run-local.sh` only if the test file is separately introduced
- Test: `database/tests/supervisor_capabilities.sql`

**Interfaces:**
- Produces: private helper `public.log_audit_event(p_action_key text, p_subject_type text, p_subject_id uuid, p_metadata jsonb default '{}'::jsonb) returns void`, executable only by trusted database functions/roles.
- Consumes: authenticated caller identity via `auth.uid()`; existing audit table and admin-read policy.

- [ ] **Step 1: Add failing SQL assertions**

Cover an allowed supervisor operation writes exactly one row with expected `actor_id`, action key and subject identifier; caller cannot spoof actor, insert/update/delete directly; failed operation leaves no audit row; metadata excludes PII and before/after values.

- [ ] **Step 2: Run the native DB suite to verify the new assertions fail**

Run: `sh database/tests/run-local.sh`
Expected: failure only at the newly added audit assertions.

- [ ] **Step 3: Implement restricted audit helper and RPC calls**

Derive actor from `auth.uid()`, reject null actor, constrain metadata keys/values to non-sensitive identifiers, revoke direct execute from `public`/`anon`/`authenticated`, and grant only to trusted functions/owner execution context. Add writes inside the same transaction to supervisor RPCs for admissions, groups/transfers, trainer role/assignment, course creation, attendance approval, student enrollment/status/placement, and finance actions as supported by schema. Use stable action keys and no amount or free-text PII.

- [ ] **Step 4: Run DB suite to verify assertions pass**

Run: `sh database/tests/run-local.sh`
Expected: all migrations and existing test files pass, including audit allow/deny/atomicity assertions.

- [ ] **Step 5: Inspect privileges and diff**

Run: `git diff --check`
Expected: no whitespace errors; helper has no client-granted execution and audit table remains append-only for clients.

### Task 3: Create a separate manual subscription RPC

**Files:**
- Create: `supabase/migrations/20261217000000_create_subscription_rpc.sql`
- Modify: `database/tests/supervisor_capabilities.sql`
- Modify: `src/features/finance/FinanceOperationsManager.tsx` only if the existing UI needs the new explicit call
- Test: `database/tests/supervisor_capabilities.sql`

**Interfaces:**
- Produces: `public.create_subscription(p_enrollment_id uuid, p_amount_minor bigint, p_currency text, p_period public.subscription_period, p_starts_on date, p_ends_on date default null) returns uuid`.
- Consumes: existing supervisor finance grant helper, enrollment/course relationships, `subscriptions` schema, and audit helper from Task 2.

- [ ] **Step 1: Add failing database tests**

Assert authorized admin and in-scope supervisor can create a subscription; missing/revoked/out-of-scope grants, foreign enrollment, invalid/non-positive amount, unsupported currency, and invalid date range fail; one subscription is created with actor attribution; no due is created; audit event is atomic.

- [ ] **Step 2: Run native DB suite to confirm new assertions fail**

Run: `sh database/tests/run-local.sh`
Expected: new RPC assertions fail before implementation.

- [ ] **Step 3: Implement the RPC**

Check active account and admin-or-`finance.manage` grant on the enrollment's course; enforce currencies exactly `EGP/SAR/AED`, positive amount, matching enrollment, and valid dates; insert subscription with `created_by=auth.uid()`; create no due; emit one audit event. Revoke direct table writes and function execution from unauthorized roles.

- [ ] **Step 4: Run database and existing finance tests**

Run: `sh database/tests/run-local.sh`
Expected: all existing finance flows pass and the explicit subscription tests pass.

- [ ] **Step 5: Connect UI only if an existing subscribe flow can call it without redesign**

Use the current finance UI patterns and error states. Do not report success until RPC returns an ID; do not invent defaults.

### Task 4: Run and close the local RLS matrix

**Files:**
- Modify: `tests/rls-matrix.md` if matrix expectations need expansion
- Modify: `tests/run-rls-matrix.ts` only for actual gaps in test coverage
- Modify: `20-agent-execution-ledger.md`
- Test: `tests/run-rls-matrix.ts`

**Interfaces:**
- Consumes: local Supabase stack and migrations through Tasks 2–3.
- Produces: recorded pass/fail evidence for actual Supabase Auth/JWT/RLS behavior.

- [ ] **Step 1: Inspect local Supabase status and configured runner requirements**

Run: `npx supabase status`
Expected: identify whether the configured local stack is running; do not use remote project linking.

- [ ] **Step 2: Start local stack only if unavailable and tooling/configuration support it**

Run the documented local command from project scripts; do not expose or print local secrets. If Docker/tooling is unavailable, stop and document the precise blocker.

- [ ] **Step 3: Apply migrations and run RLS matrix**

Run: `npm run test:rls`
Expected: all listed role/scope/foreign-owner/revocation assertions pass against the local Supabase API.

- [ ] **Step 4: Run final verification**

Run: `npm run typecheck && npm run verify:build && npm run test:unit && npm run test:contrast && sh database/tests/run-local.sh && git diff --check`
Expected: all commands exit 0; record exact outputs/counts, and distinguish native PostgreSQL from local Supabase evidence.

- [ ] **Step 5: Commit the implementation in reviewable units**

Create one commit per completed stage; do not include unrelated workspace changes.
