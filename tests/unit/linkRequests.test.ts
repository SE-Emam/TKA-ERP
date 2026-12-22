// The additional-link flow's states and wording (decision 10, on 2026-12-22).
//
// Two rules matter: a stored request is the only success, and a refused or
// unactivated service never reads as one. The same file covers the guardian's
// request and the administrator's queue.
//
// Run with: node --experimental-strip-types tests/unit/linkRequests.test.ts
import assert from 'node:assert/strict';
import {
  classifyLinkRequestSubmit,
  classifyLinkRequests,
  linkRequestStatusLabel,
  linkRequestSubmittedMessage,
  validateLinkReference,
} from '../../src/features/guardian/guardianLinkRequestForm.ts';
import {
  adminDecisionDoneMessage,
  adminLinkStatusLabel,
  classifyAdminDecision,
  classifyAdminQueue,
} from '../../src/features/admin/adminLinkRequestForm.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const OWN_ROW = {
  request_id: 'req-1',
  student_reference: 'Mona Ahmed — TKA-STU-1A2B3C4D',
  status: 'pending',
  requested_at: '2026-12-22T01:00:00Z',
  decided_at: null,
};

test('the guardian sees their own requests with a named status', () => {
  const read = classifyLinkRequests({ data: [OWN_ROW], error: null, locale: 'ar' });
  assert.equal(read.state, 'ready');
  assert.equal(read.rows[0].reference, 'Mona Ahmed — TKA-STU-1A2B3C4D');
  assert.equal(read.rows[0].statusLabel, 'قيد المراجعة');
  assert.equal(read.message, null);
});

test('an unknown status is not given a name', () => {
  const read = classifyLinkRequests({ data: [{ ...OWN_ROW, status: 'escalated' }], error: null, locale: 'ar' });
  assert.equal(read.rows[0].statusLabel, null);
});

test('no request is empty, not a failure', () => {
  const read = classifyLinkRequests({ data: [], error: null, locale: 'ar' });
  assert.equal(read.state, 'empty');
  assert.match(read.message ?? '', /مفيش طلبات ربط إضافية/);
});

test('a project without the migration is unavailable, never empty', () => {
  const read = classifyLinkRequests({
    data: null,
    error: { code: 'PGRST202', message: 'Could not find the function public.guardian_link_requests_own()' },
    locale: 'ar',
  });
  assert.equal(read.state, 'unavailable');
  assert.match(read.message ?? '', /لسه مش مفعّل/);
  assert.ok(!/مفيش طلبات ربط إضافية/.test(read.message ?? ''));
});

test('the reference is what the guardian knows, with a length rule', () => {
  assert.match(validateLinkReference('ab', 'ar') ?? '', /اكتب اسم الطالب/);
  assert.equal(validateLinkReference('Mona Ahmed', 'ar'), null);
  assert.match(validateLinkReference('x'.repeat(121), 'en') ?? '', /longer than 120/);
});

test('only a stored request is a success', () => {
  assert.equal(classifyLinkRequestSubmit({ data: 'req-9', error: null, locale: 'ar' }).state, 'submitted');
  for (const data of [null, undefined, '', 7]) {
    const bad = classifyLinkRequestSubmit({ data, error: null, locale: 'ar' });
    assert.equal(bad.state, 'error');
    assert.match(bad.message ?? '', /ما اتحفظش/);
  }
});

test('each refusal reaches the guardian in words', () => {
  const cases: Array<[string, RegExp]> = [
    ['request_already_pending', /طلب ربط مستني المراجعة/],
    ['reference_length', /قصير أو طويل/],
    ['not_authorized', /لحساب ولي أمر فقط/],
    ['additional_link_policy_not_approved', /مش مفعّل حاليًا/],
  ];
  for (const [code, pattern] of cases) {
    const read = classifyLinkRequestSubmit({ data: null, error: { message: `ERROR: ${code}` }, locale: 'ar' });
    assert.equal(read.state, 'error');
    assert.match(read.message ?? '', pattern);
  }
});

test('the success line promises a decision, not a link', () => {
  const ar = linkRequestSubmittedMessage('ar');
  assert.match(ar, /مستني قرارها/);
  assert.match(ar, /مش بيتعمل تلقائيًا/);
});

test('the administrator queue maps and names its states', () => {
  const read = classifyAdminQueue({
    data: [
      {
        request_id: 'req-1',
        guardian_id: 'g-1',
        guardian_name: 'Guardian One',
        student_reference: 'Mona Ahmed',
        status: 'pending',
        requested_at: '2026-12-22T01:00:00Z',
        decided_at: null,
        note: null,
      },
    ],
    error: null,
    locale: 'en',
  });
  assert.equal(read.state, 'ready');
  assert.equal(read.rows[0].guardianName, 'Guardian One');
  assert.equal(read.rows[0].statusLabel, 'Waiting for a decision');
});

test('an empty queue is empty, and an unactivated one is unavailable', () => {
  assert.equal(classifyAdminQueue({ data: [], error: null, locale: 'ar' }).state, 'empty');
  const unavailable = classifyAdminQueue({
    data: null,
    error: { code: 'PGRST202', message: 'Could not find the function public.admin_guardian_link_requests(p_status)' },
    locale: 'ar',
  });
  assert.equal(unavailable.state, 'unavailable');
  assert.ok(!/مفيش طلبات ربط في الحالة دي/.test(unavailable.message ?? ''));
});

test('a decision counts only when the call came back clean', () => {
  assert.equal(classifyAdminDecision({ error: null, locale: 'ar' }).state, 'done');
  const pending = classifyAdminDecision({ error: { message: 'request_not_pending' }, locale: 'ar' });
  assert.equal(pending.state, 'error');
  assert.match(pending.message ?? '', /اتقرر خلاص/);
  const missingStudent = classifyAdminDecision({ error: { message: 'student_required' }, locale: 'ar' });
  assert.match(missingStudent.message ?? '', /لازم تحدد الطالب/);
});

test('the approval line says the link was created and audited', () => {
  assert.match(adminDecisionDoneMessage('approved', 'ar'), /سجل التدقيق/);
  assert.match(adminDecisionDoneMessage('approved', 'ar'), /إنشاء الربط/);
  assert.match(adminDecisionDoneMessage('rejected', 'en'), /no link was created/);
});

test('status labels are named in both languages', () => {
  assert.equal(linkRequestStatusLabel('approved', 'ar'), 'تم الربط');
  assert.equal(adminLinkStatusLabel('rejected', 'en'), 'Rejected');
  assert.equal(linkRequestStatusLabel('whatever', 'en'), null);
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
