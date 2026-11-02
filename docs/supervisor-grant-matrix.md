# Supervisor grant matrix (owner-approved 2026-11-02)

Approved by the product owner ("أنا المالك، استكمل المشروع"). Revisable; changes require a PR.

## Grants (scope_type → scope_id semantics)
| grant_key | scope_type | scope_id | Meaning |
|---|---|---|---|
| admissions.review | admissions | NULL | Domain-wide admission queue review |
| groups.view | group | group_id | Read a specific group |
| groups.manage | group | group_id | Manage a specific group |
| trainers.view | trainer | trainer_id | Read a specific trainer |
| finance.view | course | course_id | Read finance for a course |
| finance.manage | course | course_id | Manage finance for a course |
| operations.view | all | NULL | Domain-wide operations view |
| archive.view | all | NULL | Domain-wide archive view |
| reports.view | all | NULL | Domain-wide reports view |
| permissions.view | all | NULL | View own grants |

## Roles
- admin: all grants implicitly (is_admin()).
- supervisor: only explicitly granted keys within scope.
- trainer: no grants; limited by trainer_assignments.
- student/guardian: no grants.

## Enforcement
- Every sensitive action checks `has_grant(user, key, scope_type, scope_id)` server-side (RLS or RPC).
- Grant revocation takes effect on the next request.
- All grant changes are audited (audit_events).

## Status
Owner-approved 2026-11-02. Subject to revision via PR.
