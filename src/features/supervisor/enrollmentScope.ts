/**
 * Which enrollment-management controls a supervisor may use.
 *
 * The write RPCs check course scope: `enroll_student_in_course` on the course id
 * it is handed, `set_enrollment_status` on the enrollment's course. A
 * group-scoped `enrollments.manage` grant therefore cannot complete either
 * action, so the desk must not render controls it already knows the server will
 * refuse. Reading is unaffected: the same grant still shows the students placed
 * in that group, and the page says so instead of showing an empty scope.
 *
 * Owner decision 2026-12-21: the grant stays creatable at group scope; the
 * controls are the part that narrows.
 */
export function grantAllowsEnrollmentManage(scopes: string[], isAdmin: boolean): boolean {
  if (isAdmin) return true;
  return scopes.includes('all') || scopes.includes('course');
}

/** True when the only manage grant is group-scoped, so the desk is view-only. */
export function isGroupOnlyManageScope(scopes: string[], isAdmin: boolean): boolean {
  if (isAdmin) return false;
  return scopes.length > 0 && !scopes.includes('all') && !scopes.includes('course');
}
