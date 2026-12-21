// The students tab must not offer enrollment-management controls that the write
// RPCs will refuse.
//
// Why this exists: with a group-scoped enrollments.manage grant now creatable,
// the desk rendered the "enroll an existing student" form and the status
// dropdowns for that supervisor. Both write RPCs check course scope
// (enroll_student_in_course on the course id, set_enrollment_status on the
// enrollment's course), so every action failed after the click. Owner decision
// 2026-12-21: the grant stays, the controls narrow to course or all scope.
//
// What this covers: the decision itself, as a pure function. It does not render
// the component; the JSX still needs a browser or a renderer that is not in this
// repository, so the wiring checks below are the only guard that the component
// keeps using it.
//
// Run with: node --experimental-strip-types tests/unit/enrollmentManageScope.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  grantAllowsEnrollmentManage,
  isGroupOnlyManageScope,
} from '../../src/features/supervisor/enrollmentScope.ts';

let checks = 0;
function check(name: string, fn: () => void) {
  fn();
  checks += 1;
  console.log(`PASS ${name}`);
}

check('an administrator keeps every control', () => {
  assert.equal(grantAllowsEnrollmentManage([], true), true);
});

check('an all-scope grant keeps every control', () => {
  assert.equal(grantAllowsEnrollmentManage(['all'], false), true);
});

check('a course-scope grant keeps every control', () => {
  assert.equal(grantAllowsEnrollmentManage(['course'], false), true);
});

check('a course grant beside a group grant keeps the controls', () => {
  assert.equal(grantAllowsEnrollmentManage(['group', 'course'], false), true);
});

check('a group-scope grant alone renders no manage controls', () => {
  assert.equal(grantAllowsEnrollmentManage(['group'], false), false);
});

check('no manage grant at all renders no controls', () => {
  assert.equal(grantAllowsEnrollmentManage([], false), false);
});

check('the view-only state is named for a group-only grant', () => {
  assert.equal(isGroupOnlyManageScope(['group'], false), true);
});

check('the view-only state is not named when a course grant exists', () => {
  assert.equal(isGroupOnlyManageScope(['group', 'course'], false), false);
});

check('the view-only state is not named for an all grant', () => {
  assert.equal(isGroupOnlyManageScope(['all'], false), false);
});

check('the view-only state is not named without a manage grant', () => {
  assert.equal(isGroupOnlyManageScope([], false), false);
});

check('the view-only state is not named for an administrator', () => {
  assert.equal(isGroupOnlyManageScope([], true), false);
});

// Wiring guard: the desk must ask these helpers rather than testing the grant
// key alone, which is exactly the scope-blind condition this defect was.
const deskPath = fileURLToPath(
  new URL('../../src/features/supervisor/SupervisorOperationsDesk.tsx', import.meta.url),
);
const desk = readFileSync(deskPath, 'utf8');
check('the desk derives manage access from the scope helper', () => {
  assert.match(desk, /const canManageEnrollments = grantAllowsEnrollmentManage\(/);
});
check('the desk no longer tests the manage key alone', () => {
  assert.equal(/canManageEnrollments = has\('enrollments\.manage'\)/.test(desk), false);
});
check('the desk tells a group-scoped manager why the controls are absent', () => {
  assert.match(desk, /manageGroupScopeOnly &&/);
});

console.log(`\n${checks} unit cases PASSED`);
