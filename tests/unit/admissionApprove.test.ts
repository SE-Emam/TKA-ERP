// Unit tests for admission-approve: one approval, one action.
//
// Owner decision D6 (2026-12-20): approval invites the email on the application,
// binds the account, grants the student role and enrols, in one transaction.
// The function is the only place that can read the email, because it is sealed.
//
// Run with: node --experimental-strip-types tests/unit/admissionApprove.test.ts
import assert from 'node:assert/strict';
import {
  APPROVE_FAILED,
  GROUP_CONFLICT,
  NOT_PENDING,
  createAdmissionApproveHandler,
  type AdmissionRow,
} from '../../supabase/functions/admission-approve/handler.ts';

const ADMISSION = '11111111-1111-4111-8111-111111111111';
const GROUP = '22222222-2222-4222-8222-222222222222';
const STUDENT = '33333333-3333-4333-8333-333333333333';
const INVITED = '44444444-4444-4444-8444-444444444444';
const EMAIL = 'guardian@example.test';

const ROW: AdmissionRow = {
  id: ADMISSION,
  status: 'pending',
  applicantUserId: null,
  kind: 'student_course',
  courseId: '55555555-5555-4555-8555-555555555555',
  keyVersion: 1,
  sealed: new Uint8Array([1, 2, 3]),
};

let pass = 0;
const ok = (label: string) => { pass += 1; console.log('PASS', label); };

interface Calls {
  emails: number;
  invites: string[];
  approved: { admissionId: string; groupId: string; studentUserId: string | null; token: string }[];
  logged: string[];
}

function harness(overrides: Partial<Parameters<typeof createAdmissionApproveHandler>[0]> = {}) {
  const calls: Calls = { emails: 0, invites: [], approved: [], logged: [] };
  const handle = createAdmissionApproveHandler({
    configured: true,
    authenticate: async () => ({ id: 'admin-1', token: 'token-1' }),
    readAdmission: async () => ROW,
    applicantEmail: async () => { calls.emails += 1; return EMAIL; },
    findUserByEmail: async () => null,
    invite: async (email) => { calls.invites.push(email); return { userId: INVITED }; },
    approve: async (args) => { calls.approved.push(args); return { enrollmentId: 'enr-1' }; },
    logCode: (code) => calls.logged.push(code),
    ...overrides,
  });
  return { handle, calls };
}

const post = (body: unknown, url = 'https://fn.test/admission-approve') =>
  new Request(url, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', Authorization: 'Bearer token-1' },
  });

// 1. a public application: the email is read once, the account is invited once
{
  const { handle, calls } = harness();
  const res = await handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.enrollmentId, 'enr-1');
  assert.equal(calls.emails, 1);
  assert.deepEqual(calls.invites, [EMAIL]);
  assert.equal(calls.approved[0].studentUserId, INVITED);
  assert.equal(calls.approved[0].token, 'token-1', 'the database call carries the operator token');
  assert.equal(JSON.stringify(body).includes(EMAIL), false, 'the response never carries the email');
  ok('a public application invites the account once and approves with it');
}

// 2. an email that already has an account is reused, never invited twice
{
  const { handle, calls } = harness({ findUserByEmail: async () => STUDENT });
  const res = await handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(res.status, 200);
  assert.deepEqual(calls.invites, [], 'an existing account is not invited again');
  assert.equal(calls.approved[0].studentUserId, STUDENT);
  ok('an email that already has an account is reused');
}

// 3. an application that already has an account is not opened at all
{
  const { handle, calls } = harness({ readAdmission: async () => ({ ...ROW, applicantUserId: STUDENT }) });
  const res = await handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(res.status, 200);
  assert.equal(calls.emails, 0, 'the sealed data is not opened when the account is known');
  assert.deepEqual(calls.invites, []);
  assert.equal(calls.approved[0].studentUserId, STUDENT);
  ok('an application with an account approves without opening the sealed data');
}

// 4. an invite that fails approves nothing
{
  const { handle, calls } = harness({ invite: async () => null });
  const res = await handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.error, 'invite_failed');
  assert.equal(body.message, APPROVE_FAILED.ar);
  assert.equal(calls.approved.length, 0);
  ok('a failed invite approves nothing and says so');
}

// 5. sealed data that cannot be opened refuses, rather than approving blind
{
  const { handle, calls } = harness({ applicantEmail: async () => null });
  const res = await handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(res.status, 503);
  assert.deepEqual(calls.logged, ['applicant_email_unreadable']);
  assert.equal(calls.approved.length, 0);
  ok('an application whose email cannot be read is refused');
}

// 6. only a pending application can be approved
{
  const { handle, calls } = harness({ readAdmission: async () => ({ ...ROW, status: 'approved' }) });
  const res = await handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.message, NOT_PENDING.ar);
  assert.equal(calls.approved.length, 0);
  ok('an application that is no longer pending is refused');
}

// 7. an unknown application
{
  const { handle } = harness({ readAdmission: async () => null });
  const res = await handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(res.status, 404);
  ok('an unknown application is a 404');
}

// 8. no operator, no approval
{
  const { handle, calls } = harness({ authenticate: async () => null });
  const res = await handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(res.status, 401);
  assert.equal(calls.approved.length, 0);
  ok('an anonymous caller cannot approve anything');
}

// 9. the database refusals keep their meaning
{
  const groupConflict = harness({
    approve: async () => { throw new Error('student_already_in_group: الطالب مسكَّن بالفعل في مجموعة أخرى'); },
  });
  const r1 = await groupConflict.handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(r1.status, 409);
  assert.equal((await r1.json()).message, GROUP_CONFLICT.ar);

  const notAuthorized = harness({ approve: async () => { throw new Error('not authorized'); } });
  const r2 = await notAuthorized.handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(r2.status, 403);

  const notPending = harness({ approve: async () => { throw new Error('admission not pending'); } });
  const r3 = await notPending.handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(r3.status, 409);
  ok('group conflict, missing authority and a stale status each keep their own answer');
}

// 10. a database failure never echoes a value
{
  const { handle } = harness({
    approve: async () => { throw new Error('duplicate key value violates unique constraint "enrollments_pkey"'); },
  });
  const res = await handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.message, APPROVE_FAILED.ar);
  assert.equal(JSON.stringify(body).includes('enrollments_pkey'), false);
  ok('a database failure returns the operator sentence, not the database message');
}

// 11. body and method guards
{
  const { handle } = harness();
  const bad = await handle(post({ admissionId: 'not-a-uuid', groupId: GROUP }));
  assert.equal(bad.status, 400);
  const get = await handle(new Request('https://fn.test/admission-approve', { method: 'GET' }));
  assert.equal(get.status, 405);
  const notConfigured = harness({ configured: false });
  const r = await notConfigured.handle(post({ admissionId: ADMISSION, groupId: GROUP }));
  assert.equal(r.status, 503);
  ok('a malformed body, a GET and a missing configuration are each refused');
}

// 12. English operators get the English sentences
{
  const { handle } = harness({ readAdmission: async () => ({ ...ROW, status: 'withdrawn' }) });
  const res = await handle(post({ admissionId: ADMISSION, groupId: GROUP }, 'https://fn.test/admission-approve?locale=en'));
  assert.equal((await res.json()).message, NOT_PENDING.en);
  ok('the English operator gets the English sentence');
}

console.log(`${pass} admission-approve cases PASSED`);
