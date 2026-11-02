# Backend review notes

Static findings recorded before runtime validation (see `25-database-migration-test-evidence.md`). Status updated after `supabase/migrations/20261102000000_scope_and_lifecycle_hardening.sql` and its regression tests.

1. **Withdrawn (false positive):** currency is already NOT NULL on subscriptions, dues and payments. A NULL subscription insert was rejected and catalog checks confirm all three columns.
2. **Resolved (DB-02):** `supervisor_grants` now requires `scope_id` for `course`/`group` scopes and forbids it for `all`/`admissions`. A trigger also rejects course/group targets that do not exist, because a polymorphic scope id cannot use a foreign key.
3. **Resolved (DB-03):** attendance records carry `approved_by`/`approved_at`, are editable while unapproved, freeze on approval, never allow delete, and never allow the record identity (lesson, group, membership, student, submitter/time) to be rewritten.
4. **Resolved in current migration:** `assessment_letters(assessment_id,student_id)` references `assessments(id,student_id)`; the PostgreSQL suite confirms a cross-student insert is rejected. Keep this test in regression coverage.
5. **Resolved (DB-05):** `profiles.preferred_locale` has no default and allows NULL, meaning "no locale chosen". `ar` is no longer written implicitly while ADR-012 remains an assumption.
6. **Resolved (DB-06):** `assessments.approved_at` no longer defaults to `now()`, and `approved_by` records the approving trainer. Attempts are insert-only; the single permitted update is the approval transition, after which the row is immutable.

## Still open

7. **P1 certificate eligibility vs approval:** `certificates` proves score >= 75 and `is_final`, but does not verify that the referenced assessment is approved. Certificates are the last functional module, so this must be closed before issue queries exist; it was deliberately not changed here to avoid inventing an issue rule.
8. **Owner decision:** the meaning of `scope_type='admissions'` (domain-wide versus a queue subset) is unapproved. The schema currently stores it with `scope_id = NULL`, matching a domain-wide queue scope; this must be confirmed with the supervisor grant matrix.

Preserve `database/0001_core_schema.sql`. No policies/grants is safe default-deny, but no client feature can work until narrowly scoped policies/RPC are approved and tested. Native PostgreSQL is available; Docker/Supabase stack and Node/npm are not.

Validation: see `25-database-migration-test-evidence.md`. Local migration and repeatable tests passed; DB-01 withdrawn, DB-02/03/05/06 resolved.
