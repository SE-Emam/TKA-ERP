# 01: Migration order for a hosted Supabase project

Status: **prepared, not applied.** No migration in this list has been applied to a
hosted project. The order below was read from the repository at commit `708e27b`
(main, 2026-12-15), not from a plan document.

## The rule that matters most

**The synthetic seed is no longer a migration.** As of the finish pass
(2026-12-16) `20261104000000_synthetic_seed_data.sql` lives in `database/seed/`,
outside `supabase/migrations/`, so no tool that walks the migrations directory can
apply it: not `supabase db push`, not `supabase migration up`, not the applier. It
also refuses to run without an explicit opt-in
(`PGOPTIONS='-c tka.allow_synthetic_seed=on'`), which only the local harness and
local dev set. It inserts fake students, enrollments, payments and synthetic
`auth.users` / `auth.instances` rows; on a hosted project that would mean fake
accounts in real Auth and fake money in real tables.

The directory is safe to walk now. Two other scripts still need care:

| Do not run against a hosted project | Why |
|---|---|
| `scripts/bootstrap-supabase-project.sh` | Applies every `supabase/migrations/*.sql`, then runs `scripts/create-test-accounts.mjs`, which creates five test logins deliberately, and the live authorization matrix. It is a local bootstrap. The seed no longer comes from the migrations directory, but the test logins still do. |
| `supabase db push` | It applies everything in `supabase/migrations/`; the seed is no longer there, so the logins are no longer at risk. It still records a migration history the repository does not maintain, so a later push would try to re-apply files already applied. |
| `database/tests/bootstrap.sql` | Creates local `anon` / `authenticated` / `service_role` role stubs and an `auth` schema. On a hosted project the roles and schema already exist; the file would fail or collide. |

Use `scripts/apply-hosted-migrations.sh` (added with this document) or apply the files
by hand in the order below.

## How the order is decided

Every file is named `<14-digit timestamp>_<name>.sql` and every timestamp is unique,
so filename order is the order. That is exactly how the local harness applies them
(`database/tests/run-local.sh` loops over `supabase/migrations/*.sql` in shell glob
order, which is byte order), and it is the order the migrations themselves reference
in their headers.

### Added after the table below was read

The table was read at `708e27b`. Migrations that landed after it are listed here
rather than renumbering the table:

| File | What it does |
|---|---|
| `20261227000000_national_id_trusted_path.sql` | **A11** trusted path: HMAC-only read function, sealed-value write, per-source counter. |
| `20261228000000_contact_request_intake_guard.sql` | Per-source counter for the contact intake's edge function. |
| `20261229000000_program_age_correction.sql` | Program age correction (main, Emam's commit 01874a8). |
| `20261230000000_hide_unready_programs.sql` | Hides programs that are not ready to show (main). |
| `20261231000000_pgcrypto_schema.sql` | pgcrypto resolution: `search_path = public, extensions` and unqualified `digest()` on every hashing function. |
| `20261239000000_admissions_registration_model.sql` | Registration model (approved plan rev 7, 2026-12-20): `admissions.study_mode`/`study_privacy`/`school_grade`/`duplicate_key_hmac`, `profiles.display_name_ar`, `groups.mode`, the `admissions_config.offline_open` gate, `student_media`, the private `student-photos` bucket, and `students_sheet_outbox`. Creates no client write path and opens no gate. |
| `20261240000000_tech_english_age_band.sql` | Data only: Tech English carries ages 7-18 (owner decision 2026-12-19), superseding the null-band migration. |
| `20261241000000_admissions_public_intake.sql` | Per-source counter for the public admissions intake (`admissions_source_hit`), the control a row policy cannot express. Opens no gate and grants nothing to a client role. |
| `20261242000000_admission_approval_transaction.sql` | Approval is one transaction (owner decision D6): bind the invited account, grant the student role, enrol. Replaces the two-argument `approve_and_enroll_admission`; adds the service-role-only `user_id_by_email`. |
| `20261243000000_students_sheet_events.sql` | The three moments that enqueue a students-sheet row: approved, withdrawn, and the national ID plus the photo both in. Triggers only; identifiers only. |

Migrations `20261232` to `20261238` also landed after the table was read; the rows
above are the ones this preparation added to.

## The real order (35 files)

Read from the directory on 2026-12-15. Nothing was merged to `main` after `708e27b`,
so this list is the whole set.

| # | File | What it does |
|---|---|---|
| 1 | `20261101000000_initial_data_foundation.sql` | Enums, tables, integrity constraints, default-deny RLS baseline. Creates `pgcrypto`. |
| 2 | `20261102000000_scope_and_lifecycle_hardening.sql` | Grant scope targets, attendance lifecycle, assessment approval actor/time, locale default. |
| 3 | `20261103000000_profiles_rls_own_read.sql` | A user reads only their own profile row. |
| 5 | `20261105000000_rls_read_policies.sql` | Read policies for the testing phase. |
| 6 | `20261106000000_rls_write_policies.sql` | Write policies; direct writes stay denied. |
| 7 | `20261107000000_rpcs_sensitive_operations.sql` | `SECURITY DEFINER` RPCs for sensitive multi-row operations. |
| 8 | `20261108000000_certificates_eligibility_and_rls.sql` | Certificate eligibility, RLS, issuance RPCs. Also grants the legacy single-argument lookup that later migrations retire. |
| 9 | `20261109000000_schema_privileges_and_rls_grants.sql` | Schema usage and table grants: `anon` select on programs/courses, insert on admissions/waitlist/trainer applications. |
| 10 | `20261110000000_mutative_workflow_rpcs.sql` | Workflow RPCs. |
| 11 | `20261111000000_admin_operations_rpcs.sql` | Admin operation RPCs. |
| 12 | `20261112000000_public_program_catalog.sql` | Public program catalog. |
| 13 | `20261113000000_public_certificate_lookup.sql` | The gated two-argument lookup plus `certificate_lookup_config` (closed). Drops the legacy one-argument signature if it exists. |
| 14 | `20261114000000_security_hardening_grants_and_numbering.sql` | `has_grant` refuses other users' ids; `issue_certificate` takes the Google-issued number instead of minting one. |
| 15 | `20261115000000_rpc_schema_drift_fixes.sql` | RPC schema drift fixes. |
| 16 | `20261201000000_group_teams_meeting_links.sql` | Group Teams meeting links. |
| 17 | `20261205000000_supervisor_scoped_access.sql` | Supervisor read paths matching the grant matrix. |
| 18 | `20261206000000_supervisor_operations.sql` | Trainer assignment, student transfer. |
| 19 | `20261207000000_supervisor_owner_expansion.sql` | Owner decisions of 2026-12-05. |
| 20 | `20261214000000_supervisor_read_paths.sql` | Remaining supervisor read paths. |
| 21 | `20261215000000_supervisor_students_enrollments.sql` | Students and enrollments delegation. |
| 22 | `20261216000000_supervisor_audit_events.sql` | Append-only audit helper used by later RPCs. |
| 23 | `20261217000000_create_subscription_rpc.sql` | Manual subscription creation. |
| 24 | `20261218000000_role_helpers_respect_revocation.sql` | **A1** role helpers ignore revoked role rows. |
| 25 | `20261219000000_assessment_approval_requires_assignment.sql` | **A2** approving an assessment follows the trainer's assignment. |
| 26 | `20261220000000_lessons_read_scoped_to_assignment.sql` | **A8** a trainer reads only assigned groups' lessons. |
| 27 | `20261221000000_trainer_application_insert_bound_to_applicant.sql` | **A12** an application can only be filed for the caller. |
| 28 | `20261222000000_suspended_accounts_lose_access.sql` | **A5** suspended/disabled/closed accounts lose access. Adds `public.is_current_account_active()`. |
| 29 | `20261223000000_guardian_contact_requests.sql` | Guardian contact intake, `contact_requests_config` (closed), `contact_requests_accepting()`. Requires A5. |
| 30 | `20261224000000_privileged_action_audit.sql` | **A9** privileged actions write an audit event. |
| 31 | `20261225000000_trainer_role_revoke_audit.sql` | **A9b** callable trainer role revocation that writes an audit event. |
| 32 | `20261226000000_certificate_lookup_throttle.sql` | **G1** per-value attempt throttle on the lookup; replaces the function body. |

Order dependencies that would break if a file were moved:

- 13 and 32 both replace `public_certificate_lookup`. 32 must come after 13; it is the
  version that carries the throttle.
- 29 reads `public.is_current_account_active()`, which only exists after 28.
- 30 and 31 use the audit helper added by 22.
- 14 replaces `has_grant` and `issue_certificate`, both first defined in 7, 8 and 11.
- 9 grants `EXECUTE` on `public_certificate_lookup(text)`, a signature no migration
  ever created. 13 and 32 define the real two-argument function and grant it again.

## How to apply

### Option A: the script (recommended)

```sh
# 1. Put the connection string in the shell, never in a file in the repository:
#    Supabase dashboard -> Project Settings -> Database -> Connection string -> URI
#    (the password is the one chosen when the project was created)
export DATABASE_URL='postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres'

# 2. Look at the plan. This touches nothing.
sh scripts/apply-hosted-migrations.sh --check

# 3. Confirm the plan does not contain the seed file, then apply.
sh scripts/apply-hosted-migrations.sh --apply
```

The script refuses to run if the seed file cannot be found (the exclusion stopped
matching), if `DATABASE_URL` is unset, if any file name does not look like a migration,
or if `public` already contains tables and `--allow-non-empty` was not passed. It
stops at the first error (`psql -v ON_ERROR_STOP=1`) and prints the file it stopped on.

### Option B: by hand

```sh
for f in supabase/migrations/*.sql; do
  case "$f" in *synthetic_seed_data.sql) echo "skip $f"; continue;; esac
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$f" || break
done
```

### Preflight (before either option)

1. The project is empty. `select count(*) from information_schema.tables where
   table_schema = 'public';` returns `0`.
2. The Postgres major version matches what the repository targets. `supabase/config.toml`
   sets `major_version = 17`. Create the project on Postgres 17 if the dashboard offers
   it; another major is not verified.
3. `psql` is available and `DATABASE_URL` connects: `psql "$DATABASE_URL" -c 'select 1'`.

### Postflight

Run `scripts/verify-hosted-catalogue.sql` in the SQL editor (it is read-only) and keep
the output. It checks the anonymous-executable function set, both gates, the absence of
the legacy lookup, table privileges and the `pgcrypto` question below.

### No rollback

There are no down migrations. If a file fails half way, the project is in a partial
state that no script in this repository can repair. Recreate the project rather than
patching it by hand. This is the reason to rehearse on a throwaway project first if a
second project is available on the plan.

## One known risk to check after applying

The first migration runs `create extension if not exists pgcrypto;` and the certificate
lookup calls `public.digest(...)` and `public.hmac(...)` with `set search_path = public`.
On a local cluster the extension lands in `public` and that resolves. On a hosted
Supabase project `pgcrypto` is normally installed in the `extensions` schema, so
`create extension if not exists` does nothing and `public.digest` may not resolve.

What that would look like: nothing while the certificate gate is closed, because the
gate check runs first and raises "not enabled". Once the gate is opened, a certificate
number lookup would fail with a database error instead of returning a row, and the page
would show its generic "could not be completed" message.

**Resolved in migration `20261231000000`.** Every hashing function now declares
`set search_path = public, extensions` and calls `digest()` unqualified, so it resolves
whether the extension sits in `public` (the local harness) or in `extensions` (Supabase).
Nothing depends on where the platform installs it.

`scripts/verify-hosted-catalogue.sql` asserts the property that matters, not the schema:
every public function that hashes declares the extension's schema in its `search_path`,
and no live definition uses a schema-qualified call. The row reports the extension's
schema in its detail line and reads correctly on a local cluster and on a hosted project.
`database/tests/pgcrypto_schema.sql` guards the same property in the repository suite,
and the harness is run in both layouts.
