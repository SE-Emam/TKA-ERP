// The absence-excuse review rules (owner decisions 1-3, 2026-12-22).
//
// The rule that matters: a refused decision is never reported as a decision, and
// a failed read is never reported as "nothing is waiting".
//
// Run with: node --experimental-strip-types tests/unit/absenceExcuseReview.test.ts
import assert from 'node:assert/strict';
import {
  classifyDecision,
  classifyQueueRead,
  decisionDoneMessage,
  excuseStatusLabel,
  isMissingReviewFunction,
  notificationDeliveryNotice,
} from '../../src/features/supervisor/absenceExcuseReview.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const ROW = {
  excuse_id: 'exc-1',
  status: 'submitted',
  reason: 'ظرف عائلي طارئ',
  submitted_at: '2026-12-21T18:00:00Z',
  reviewed_at: null,
  review_note: null,
  student_id: '33333333-3333-4333-8333-333333333333',
  student_display_name: 'Ahmed Student',
  group_id: 'g-1',
  group_code: 'TE-A1',
  course_id: 'c-1',
  course_title: 'Tech English',
  lesson_starts_at: '2026-12-14T16:00:00Z',
  session_number: 3,
  attendance_status: 'absent',
};

test('a queue row maps to what the screen draws', () => {
  const read = classifyQueueRead({ data: [ROW], error: null, locale: 'ar' });
  assert.equal(read.state, 'ready');
  assert.equal(read.rows.length, 1);
  const row = read.rows[0];
  assert.equal(row.excuseId, 'exc-1');
  assert.equal(row.studentName, 'Ahmed Student');
  assert.equal(row.sessionNumber, 3);
  assert.equal(row.courseTitle, 'Tech English');
  assert.equal(row.groupCode, 'TE-A1');
  assert.equal(row.statusLabel, 'قيد المراجعة');
  assert.equal(row.reviewNote, null);
  assert.equal(read.message, null);
});

test('a row without a name keeps the code fallback instead of inventing one', () => {
  const read = classifyQueueRead({ data: [{ ...ROW, student_display_name: null }], error: null, locale: 'ar' });
  assert.equal(read.rows[0].studentName, null);
});

test('an unknown status is not given a label', () => {
  const read = classifyQueueRead({ data: [{ ...ROW, status: 'escalated' }], error: null, locale: 'ar' });
  assert.equal(read.rows[0].statusLabel, null);
  assert.equal(read.rows[0].status, 'escalated');
});

test('an empty scope says so, and only then', () => {
  const empty = classifyQueueRead({ data: [], error: null, locale: 'ar' });
  assert.equal(empty.state, 'empty');
  assert.match(empty.message ?? '', /مفيش طلبات أعذار في نطاق صلاحيتك/);
});

test('a project without the migration is unavailable, not empty', () => {
  const missing = { code: 'PGRST202', message: 'Could not find the function public.supervisor_absence_excuses(p_status)' };
  assert.equal(isMissingReviewFunction(missing), true);
  assert.equal(isMissingReviewFunction({ message: 'Failed to fetch' }), false);
  const read = classifyQueueRead({ data: null, error: missing, locale: 'ar' });
  assert.equal(read.state, 'unavailable');
  assert.match(read.message ?? '', /لسه مش مفعّلة/);
  assert.ok(!/مفيش طلبات أعذار في نطاق صلاحيتك/.test(read.message ?? ''));
});

test('a reviewer outside the scope is told why, not shown an empty list', () => {
  const read = classifyQueueRead({ data: null, error: { code: '42501', message: 'not_authorized' }, locale: 'ar' });
  assert.equal(read.state, 'error');
  assert.match(read.message ?? '', /attendance\.approve/);
});

test('any other failure keeps its own text', () => {
  const read = classifyQueueRead({ data: null, error: { message: 'Failed to fetch' }, locale: 'ar' });
  assert.equal(read.state, 'error');
  assert.equal(read.message, 'Failed to fetch');
});

test('a decision counts only when the call came back clean', () => {
  assert.equal(classifyDecision({ error: null, locale: 'ar' }).state, 'done');
  for (const error of [
    { message: 'not_authorized' },
    { message: 'excuse_not_pending' },
    { message: 'max_excuses_exceeded' },
    { message: 'Failed to fetch' },
  ]) {
    assert.equal(classifyDecision({ error, locale: 'ar' }).state, 'error');
  }
});

test('the cap refusal is explained as the cap, not as a generic failure', () => {
  const read = classifyDecision({ error: { message: 'ERROR: max_excuses_exceeded' }, locale: 'ar' });
  assert.equal(read.state, 'error');
  assert.match(read.message ?? '', /3 أعذار معتمدة/);
});

test('a decision already taken is not silently retaken', () => {
  const read = classifyDecision({ error: { message: 'excuse_not_pending' }, locale: 'en' });
  assert.match(read.message ?? '', /already been decided/);
});

test('the approval confirmation says attendance did not change', () => {
  const ar = decisionDoneMessage('approved', 'ar');
  assert.match(ar, /سجل الحضور ما اتغيرش/);
  assert.match(ar, /جدول الأعذار/);
  const en = decisionDoneMessage('approved', 'en');
  assert.match(en, /attendance record did not change/);
  const rejected = decisionDoneMessage('rejected', 'ar');
  assert.match(rejected, /ملاحظتك الداخلية/);
});

test('the delivery notice names no variable and no provider', () => {
  // The office reads this line, not the code. It has to stay true when the
  // provider or the variable names change again (2026-12-23), so it may not
  // carry either: no GMAIL_*, no SMTP_*, no MESSAGING_*, no provider name.
  const TECHNICAL = /GMAIL|SMTP|MESSAGING_|_PASS|_USER|resend|gmail/i;
  for (const locale of ['ar', 'en'] as const) {
    const notice = notificationDeliveryNotice(locale);
    assert.equal(TECHNICAL.test(notice), false, `${locale} notice: ${notice}`);
    const done = decisionDoneMessage('approved', locale);
    assert.equal(TECHNICAL.test(done), false, `${locale} approval: ${done}`);
  }
});

test('the delivery notice still says a queued notification is not a sent one', () => {
  assert.match(notificationDeliveryNotice('ar'), /قائمة الإرسال/);
  assert.match(notificationDeliveryNotice('ar'), /مش بيتبعت/);
  assert.match(notificationDeliveryNotice('en'), /being queued/);
  assert.match(notificationDeliveryNotice('en'), /not going out yet/);
});

test('statuses are named in both languages', () => {
  assert.equal(excuseStatusLabel('approved', 'ar'), 'معتمد');
  assert.equal(excuseStatusLabel('rejected', 'en'), 'Rejected');
  assert.equal(excuseStatusLabel('whatever', 'en'), null);
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
