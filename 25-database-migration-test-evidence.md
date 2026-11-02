# 25 — Database Migration Test Evidence

## Runtime environment

- Native PostgreSQL 16.14.
- Isolated cluster at `/new/.tmp/architect-pg`, port `55433`.
- Database: `tka_migration_test`.
- Synthetic `auth.users` schema and synthetic roles only.
- No external Supabase project or real records were used.

## Migration execution

- `supabase/migrations/20261101000000_initial_data_foundation.sql` applied to a fresh database.
- Result: exit code `0`; PostgreSQL accepted all statements and created the objects/triggers.
- Supabase Docker stack was not tested; Docker daemon unavailable.

## Verified catalog results

- Public tables: `29`.
- RLS enabled: `29/29`.
- FORCE RLS: `29/29`.
- `anon` has no `USAGE` on schema `public`.
- `authenticated` has no `SELECT` on `public.subscriptions`.
- `service_role` has no `SELECT` on `public.subscriptions`.

## Corrected review finding

The earlier static concern that currency might be nullable was a false positive. The applied migration has `NOT NULL` on all three currency columns (`subscriptions`, `dues`, `payments`). Catalog inspection confirmed `attnotnull=true` for each. A trial insert of a subscription with NULL currency failed with a PostgreSQL not-null violation.

## Reproduced issue (resolved 2026-11-02)

A direct insert of a supervisor grant with `scope_type='group'` and `scope_id=NULL` succeeded against the initial migration. This confirmed the scope CHECK did not fully constrain object scope. It is now rejected by `supervisor_grants_scope_target_check`; see the hardening run below.

## Scope and lifecycle hardening run — 2026-11-02

- New migration: `supabase/migrations/20261102000000_scope_and_lifecycle_hardening.sql` (additive; no policies, grants, RPCs or functions exposed to clients).
- Findings addressed: DB-02 grant scope, DB-03 attendance lifecycle, DB-05 locale default, DB-06 assessment approval lifecycle.
- `database/tests/run-local.sh` now applies every `supabase/migrations/*.sql` in filename order to a fresh database before running verification.
- Command: `sh database/tests/run-local.sh` → **exit 0**.
- Output included `database verification passed`, `PASS: concurrent payment race produced exactly one payment`, direct query denied for `anon`/`authenticated`/`service_role`, and the final PASS line.

New regression coverage in `database/tests/verification.sql`:

- course/group grant with no `scope_id` rejected; unknown course/group target rejected; `all` with a target rejected; `admissions` grant without a target accepted; admissions grant retargeted to `course` without a target rejected.
- `profiles.preferred_locale` has no default and is nullable; a new profile stores NULL.
- attendance: approval actor without time rejected at insert; identity rewrite rejected; draft status correction succeeds; partial approval rejected; approval succeeds; post-approval edit and delete rejected.
- assessments: attempt is unapproved at insert; non-approval edit rejected before approval; approval succeeds; post-approval edit and delete rejected; approval without actor rejected at insert.
- the three new `private` trigger functions expose no `EXECUTE` to `anon`, `authenticated` or `service_role`.

## Not yet tested

- Actual Supabase JWT claims, `auth.uid()`, Storage, Edge Functions, or service role behavior.
- Browser application, since Node/npm are absent.

## Full repeatable test run

`sh database/tests/run-local.sh` completed with **exit 0** on the isolated native PostgreSQL runner. It applied the migration to a fresh temporary database, ran `database/tests/verification.sql`, then ran the two-session payment race. Output included:

- `database verification passed`
- `PASS: concurrent payment race produced exactly one payment`
- direct query denied for `anon`, `authenticated`, and `service_role`
- final `PASS: migration, synthetic integrity tests, immutability, RLS and privilege verification`

The suite tests cross-student assessment-letter rejection, cross-course membership, lesson/assignment group mismatch, foreign-student attendance, assessment trainer/group mismatch, subscription/due amount mismatch, due/payment amount mismatch, unsupported currency, certificate pass mark, payment/audit immutability, attendance and assessment approval lifecycles, grant scope validation, and the locale default. It does **not** verify Supabase JWT/RLS policy behavior, because no policies exist yet, nor certificate eligibility against an approved assessment (open finding 7 in `24-backend-review-notes.md`).
