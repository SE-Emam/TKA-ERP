# Supervisor grant matrix (owner-approved 2026-11-02; expanded 2026-12-05 and 2026-12-14)

Approved by the product owner ("أنا المالك، استكمل المشروع"). Revisable; changes require a PR.

**Owner decision 2026-12-05:** attendance approval may be performed by an admin, the assigned trainer, or a supervisor holding `attendance.approve`; and the supervisor may create groups, courses, and trainer accounts when granted the matching keys. The administrator remains the only actor who grants or revokes permissions.

**Owner decision 2026-12-14:** the administrator chooses, per supervisor, whether access is global (`all`) or limited to a course, group, trainer, or the admissions queue. A global grant covers narrower checks; a narrow grant never widens. The catalog now also covers students and enrollments: read students/enrollments, enroll an existing student account in a course, change the enrollment status, and place it in a grant-covered group. No key grants permission management, an admin role, or creation of a new login account.

## Grants (scope_type → scope_id semantics)
| grant_key | scope_type | scope_id | Meaning |
|---|---|---|---|
| admissions.review | admissions | NULL | Domain-wide admission queue review |
| groups.view | group / course / all | group_id / course_id / NULL | Read one group, every group in a course, or all groups |
| groups.manage | group / course / all | group_id / course_id / NULL | Manage one group, every group in a course, or all groups |
| students.view | course / group / all | course_id / group_id / NULL | Read students enrolled in a course, the students placed in one group, or all students |
| enrollments.view | course / group / all | course_id / group_id / NULL | Read enrollments in a course, the enrollments placed in one group, or all enrollments |
| enrollments.manage | course / group / all | course_id / group_id / NULL | Enroll an existing student and change enrollment status in a course, or in the enrollments placed in one group |
| courses.view | all | NULL | Read every course, published or not |
| trainers.view | trainer / all | trainer_id / NULL | Read a specific trainer or all trainers |
| trainers.manage | all | NULL | Grant the trainer role to an existing account (never to self) |
| courses.manage | all | NULL | Create courses; no user-permission management |
| attendance.approve | group / course / all | group_id / course_id / NULL | Approve lesson attendance in that scope |
| finance.view | course / all | course_id / NULL | Read finance for a course, or all finance |
| finance.manage | course / all | course_id / NULL | Manage finance for a course, or all finance |
| operations.view | all | NULL | Domain-wide operations view |
| archive.view | all | NULL | Domain-wide archive view |
| reports.view | all | NULL | Domain-wide reports view |
| permissions.view | all | NULL | View own grants |

## Roles
- admin: all grants implicitly (is_admin()).
- supervisor: only explicitly granted keys within scope.
- trainer: no grants; limited by trainer_assignments.
- student/guardian: no grants.

## Owner decision 2026-12-21: group scope for students and enrollments

Defect S-1: a supervisor whose `students.view` grant was recorded against a group saw no student at all, because the read path accepted only `course` or `all`. The owner approved the group scope for `students.view`, `enrollments.view` and `enrollments.manage`, resolved through the enrollment's active membership, and approved that the manage controls narrow to a course or global grant because the write RPCs check course scope. The server change that implements this ships with the merge and is not applied to the hosted database before it.

- A group scope is resolved through the enrollment's active membership in that group: the supervisor sees the students currently placed there, and nothing from another group or another course.
- A student who is enrolled but not yet placed is outside a group scope. Seeing or placing them needs a course scope (or an administrator), and the students tab says so instead of showing an empty scope.
- A group-scoped grant is refused at creation if the group does not exist, so no grant can be created that silently matches nothing.
- A group-scoped manager is view-only on the students tab. Managing enrollments needs course scope, because both write RPCs check it (`enroll_student_in_course` on the course id, `set_enrollment_status` on the enrollment's course), so that grant renders no enroll form and no status controls, and the page says why instead of hiding them silently.

## Enforcement
- Every sensitive action checks `has_grant(user, key, scope_type, scope_id)` server-side (RLS or RPC).
- A global (`all`) grant satisfies narrower course/group/trainer checks; a narrow grant never widens.
- Grant revocation takes effect on the next request.
- Grant history lives in `supervisor_grants` (`granted_by`, `granted_at`, `revoked_at`). No separate `audit_events` row is written for grant changes yet.

## Admin scope editor (2026-12-14)
- The admin console grants a key globally (`all`) or restricted to one course, group, trainer, or the admissions queue, matching the key's allowed scopes.
- One key may hold several active scopes (e.g. `groups.manage` on course A and on course B); each is revoked independently.
- Keys that act on global objects accept only `all`: `trainers.manage`, `courses.manage`, `courses.view`, `operations.view`, `archive.view`, `reports.view`, `permissions.view`.
- The server rejects a scope a key cannot enforce (for example `enrollments.manage` on a single group), so the UI cannot create a grant that silently matches nothing.
- “Grant all approved permissions” grants every catalog key at its default global scope; it never creates an admin role, a self-grant, or a permission-management right.

## Status
Owner-approved 2026-11-02; expanded 2026-12-05 (attendance approval, course creation, trainer-role grant); scope editor and student/enrollment keys 2026-12-14; group scope for students and enrollments approved 2026-12-21, with enrollment management restricted to a course or global grant. Subject to revision via PR.
