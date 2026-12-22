// The absence-excuse form: what it accepts, and what it is allowed to claim
// (item 1b, 2026-12-21).
//
// The rule that matters: a request that was not stored is never reported as
// sent. These tests fail if a failed call, a missing function or an empty
// answer becomes a success line on a guardian's screen.
//
// Run with: node --experimental-strip-types tests/unit/guardianExcuseForm.test.ts
import assert from 'node:assert/strict';
import {
  EXCUSE_MAX_LENGTH,
  EXCUSE_MIN_LENGTH,
  classifyExcuseSubmit,
  excuseStatusLabel,
  excuseSubmittedMessage,
  isMissingExcuseFunction,
  normalizeExcuseReason,
  validateExcuseReason,
} from '../../src/features/guardian/guardianExcuseForm.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

test('the reason is trimmed before it is measured or stored', () => {
  assert.equal(normalizeExcuseReason('   ظرف عائلي طارئ   '), 'ظرف عائلي طارئ');
  assert.equal(validateExcuseReason('   ', 'ar'), `اكتب سبب الغياب في ${EXCUSE_MIN_LENGTH} حرف على الأقل.`);
});

test('a reason shorter than the minimum is refused in the open language', () => {
  assert.equal(validateExcuseReason('short', 'en'), `Write at least ${EXCUSE_MIN_LENGTH} characters for the reason.`);
  assert.equal(validateExcuseReason('a'.repeat(EXCUSE_MIN_LENGTH - 1), 'en') !== null, true);
  assert.equal(validateExcuseReason('a'.repeat(EXCUSE_MIN_LENGTH), 'en'), null);
});

test('a reason longer than the maximum is refused', () => {
  assert.equal(validateExcuseReason('a'.repeat(EXCUSE_MAX_LENGTH), 'en'), null);
  assert.equal(validateExcuseReason('a'.repeat(EXCUSE_MAX_LENGTH + 1), 'ar') !== null, true);
});

test('an id back from the database is the only success', () => {
  const ok = classifyExcuseSubmit({ data: 'excuse-1', error: null, locale: 'ar' });
  assert.equal(ok.state, 'submitted');
  assert.equal(ok.message, null);

  for (const data of [null, undefined, '', 0, {}]) {
    const bad = classifyExcuseSubmit({ data, error: null, locale: 'ar' });
    assert.equal(bad.state, 'error', `data=${JSON.stringify(data)} must not be a success`);
    assert.match(bad.message ?? '', /ما اتحفظش/);
  }
});

test('a function that is not applied yet says nothing was saved', () => {
  const missing = { code: 'PGRST202', message: 'Could not find the function public.submit_absence_excuse(p_attendance_id, p_reason)' };
  assert.equal(isMissingExcuseFunction(missing), true);
  assert.equal(isMissingExcuseFunction({ message: 'Failed to fetch' }), false);
  assert.equal(isMissingExcuseFunction(null), false);

  const ar = classifyExcuseSubmit({ data: null, error: missing, locale: 'ar' });
  assert.equal(ar.state, 'unavailable');
  assert.match(ar.message ?? '', /ما اتحفظش/);
  assert.match(ar.message ?? '', /مش مفعّلة/);

  const en = classifyExcuseSubmit({ data: null, error: missing, locale: 'en' });
  assert.equal(en.state, 'unavailable');
  assert.match(en.message ?? '', /nothing was saved/);
});

test('each refusal the database can raise reaches the guardian in words', () => {
  const cases: Array<[string, RegExp]> = [
    ['not_linked', /مش مرتبط بالطالب/],
    ['not_absent', /مسجلة حضور/],
    ['already_excused', /معتذر بالفعل/],
    ['lesson_cancelled', /ملغاة/],
    ['excuse_already_submitted', /طلب عذر مفتوح/],
    ['attendance_not_found', /مش موجودة في سجل الطالب/],
    ['reason_length', /بين 10 و600/],
  ];
  for (const [code, pattern] of cases) {
    const read = classifyExcuseSubmit({ data: null, error: { code: '22023', message: `ERROR: ${code}` }, locale: 'ar' });
    assert.equal(read.state, 'error', `${code} must be an error`);
    assert.match(read.message ?? '', pattern, `${code} must be explained`);
  }
});

test('an unknown failure keeps its own text for the panel to translate', () => {
  const read = classifyExcuseSubmit({ data: null, error: { message: 'Failed to fetch' }, locale: 'ar' });
  assert.equal(read.state, 'error');
  assert.equal(read.message, 'Failed to fetch');
});

test('the success line promises a review, never a time', () => {
  const ar = excuseSubmittedMessage('ar');
  assert.match(ar, /مستني اعتماد المشرف الأكاديمي/);
  assert.ok(!/ساعة|يوم|خلال/.test(ar), 'no review time may be promised');
  const en = excuseSubmittedMessage('en');
  assert.match(en, /waiting for the academic supervisor/);
});

test('statuses are named, and an unknown status is not given a name', () => {
  assert.equal(excuseStatusLabel('submitted', 'ar'), 'قيد المراجعة');
  assert.equal(excuseStatusLabel('approved', 'ar'), 'معتمد');
  assert.equal(excuseStatusLabel('rejected', 'en'), 'Rejected');
  assert.equal(excuseStatusLabel('pending_review', 'ar'), null);
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
