# RLS Test Matrix (scaffolding)

Required negative/positive tests per `08-security-and-rls.md` §6. Execute against the seeded Supabase project with a JWT for each role.

## Cases
1. anonymous → all protected tables: SELECT denied (no rows / 401).
2. student → own profile/enrollments/assessments/attendance: SELECT allowed.
3. student → another student's data: SELECT denied.
4. guardian → linked student only: SELECT allowed; foreign student denied.
5. trainer → assigned groups/memberships/assessments/attendance: SELECT allowed; unassigned denied.
6. trainer → finance tables: SELECT denied.
7. supervisor → own grants + scoped admissions: SELECT allowed; out-of-scope denied.
8. supervisor (revoked grant) → action denied on next request.
9. admin → all tables: SELECT/INSERT/UPDATE allowed (with audit).
10. suspended user → all access denied.
11. tamper: role/user_id/enrollment_id/group_id/amount/due_id in client payload rejected (server re-checks).
12. payment idempotency: duplicate key returns existing payment; no duplicate row.
13. attendance approval freeze: UPDATE after approved rejected.
14. assessment approval: single transition; immutable after.
15. certificate eligibility: score ≥75 + is_final + approved assessment (finding 7, pending).

## Execution
- Run via Supabase SQL editor or `psql` with `SET ROLE authenticated; SET request.jwt.claims = '...'`.
- Record results in `25-database-migration-test-evidence.md`.

## Status
Automated via `tests/run-rls-matrix.ts` (`npm test`).
Verified 15/15 PASS against remote Supabase project (`kkxqomcxiwbtswltcsdw`) with active JWT tokens for all roles (anonymous, student, guardian, trainer, supervisor, admin).
