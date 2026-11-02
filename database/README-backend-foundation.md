# Backend/Data foundation

## Migration baseline

`0001_core_schema.sql` is retained unchanged as the historical design draft.
The first executable migration is
`supabase/migrations/20261101000000_initial_data_foundation.sql`. It carries
the initial table design forward and adds PostgreSQL-enforced relationship and
finance constraints, immutable-row guards for approved/final records, and a
default-deny database privilege/RLS baseline.

`supabase/migrations/20261102000000_scope_and_lifecycle_hardening.sql` is the
second, additive migration. It closes the four open backend findings: grant
scopes must name an existing target, attendance has an explicit approval
lifecycle, assessments record an explicit approval actor/time, and
`profiles.preferred_locale` no longer defaults to `ar`.

The migration intentionally creates no RLS policies, client grants, RPCs, or
Edge Functions. The local Supabase Data API, Auth service, and Storage service
are disabled in `supabase/config.toml` pending their respective owner decisions.
`anon`, `authenticated`, and `service_role` receive no direct schema/table/
sequence/function privileges. Every public table has RLS enabled and forced;
there are no policies, so no row is accessible through a direct client query.
Superusers and explicitly privileged database operators remain outside the
ordinary RLS threat boundary and must be controlled operationally.

## Enforced invariants

- A group membership's group and enrollment must have the same course, and its
  student must be the enrollment owner.
- A lesson's trainer assignment must belong to that lesson's group.
- Attendance must reference a lesson and the same student's membership in
  that lesson's group.
- An assessment must reference the enrollment owner/course, that student's
  group membership, and a trainer assignment for that group and trainer.
- A certificate row must reference the same enrollment/student/course and a
  final assessment scoring at least 75.
- Currency is limited to `EGP`, `SAR`, and `AED`; each due must exactly match
  its subscription's amount/currency and each payment its due's amount/currency.
- A due records its creating actor and is manually inserted; no schedule,
  cron, or trigger generates dues.
- A `course`/`group` supervisor grant must name an existing target; `all` and
  `admissions` grants must not carry one. The `admissions` scope semantics are
  still awaiting owner approval.
- Attendance may be corrected while unapproved; approval records actor/time
  and freezes the row. Attendance rows cannot be deleted.
- An assessment attempt is insert-only. The single allowed update is the
  approval transition, which records actor/time; approved rows are immutable.
- Subscriptions, dues, payments, and audit events cannot be updated or
  deleted; corrections require a separately approved, linked-event design.

## Deliberately blocked decisions

No policy/function is supplied for identity bootstrap, role grants, account
state transitions, supervisor scopes, guardian verification/projections, PII
encryption/HMAC keys or retention, public certificate lookup/projection and
rate limits, Storage provider/bucket policy, or Auth/SMTP/recovery. These remain
`decision-needed` in the Security review. Until approved, even intended owners
and administrators have no direct Data API access. The `service_role` is also
not granted database access by this migration; a future server-only execution
path requires a separately reviewed least-privilege contract.

No certificate issuance or lookup function is implemented; certificates are
present only as a closed integrity-protected table because the owner placed
that feature last in the functional sequence.

## Local verification

Run from `/new`:

```sh
sh database/tests/run-local.sh
```

The script creates a disposable native PostgreSQL 16 cluster under `/new`, adds
only synthetic `auth.users` rows and Supabase role stubs, applies every
`supabase/migrations/*.sql` in filename order, executes positive and negative
integrity assertions, checks the
catalog privilege/RLS posture, verifies that anon/authenticated/service_role
queries are denied, and removes the temporary cluster. It does not contact a
remote project or use real data/secrets. It is a PostgreSQL migration test,
not a substitute for Supabase Auth/PostgREST/Storage integration tests. The
checked-in Supabase CLI config targets PostgreSQL 17 (the CLI template's
supported local major); the native server available here is PostgreSQL 16.14.
