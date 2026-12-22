// Rendered-state test for the absence-excuse dialog (item 1b, 2026-12-21).
//
// The dialog used to ask for a free date and then answer "not connected". It
// now names a recorded absence and stores a request. These tests fail if a
// state other than "saved" ever draws the saved line, or if the dialog offers
// a session the academy has no record of.
//
// Bundled and run by tests/unit/guardianExcuseModalRender.test.mjs.
import assert from 'node:assert/strict';
import { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GuardianExcuseModal } from '../../../src/features/guardian/GuardianExcuseModal.tsx';
import type { GuardianAttendanceRow } from '../../../src/features/guardian/guardianAttendanceMapping.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const noop = () => {};

const ABSENCES: GuardianAttendanceRow[] = [
  {
    id: 'att-3',
    sessionNumber: 3,
    courseTitle: 'Tech English',
    groupCode: 'TE-A1',
    date: '2026-12-14T16:00:00Z',
    status: 'absent',
    hasExcuseOnFile: false,
    approvedAt: '2026-12-15T09:00:00Z',
  },
  {
    id: 'att-2',
    sessionNumber: 2,
    courseTitle: 'Tech English',
    groupCode: 'TE-A1',
    date: '2026-12-07T16:00:00Z',
    status: 'absent',
    hasExcuseOnFile: false,
    approvedAt: null,
  },
];

function render(overrides: Partial<Parameters<typeof GuardianExcuseModal>[0]> = {}) {
  return renderToStaticMarkup(
    <GuardianExcuseModal
      locale="ar"
      dialogRef={createRef<HTMLDivElement>()}
      studentLabel="Student • TKA-STU-33333333"
      sessions={ABSENCES}
      selectedSessionId="att-3"
      onSelectSession={noop}
      reason="ظرف عائلي طارئ"
      onReasonChange={noop}
      phase="idle"
      message={null}
      onClose={noop}
      onSubmit={noop}
      {...overrides}
    />,
  );
}

test('the dialog names recorded absences, not a free date', () => {
  const html = render();
  assert.match(html, /الجلسة 3/);
  assert.match(html, /الجلسة 2/);
  assert.match(html, /Tech English \(TE-A1\)/);
  assert.ok(!/type="date"/.test(html), 'a free date field must not come back');
});

test('no recorded absence means an empty dialog and no submit button', () => {
  const html = render({ sessions: [], selectedSessionId: '' });
  assert.match(html, /مفيش غياب مسجل يحتاج عذر/);
  assert.ok(!/إرسال الطلب/.test(html));
});

test('an empty reason cannot be sent', () => {
  const html = render({ reason: '   ' });
  assert.match(html, /disabled/, 'the submit button must be disabled while the reason is empty');
  assert.match(html, /إرسال الطلب/);
});

test('sending says it is saving, and the fields are locked', () => {
  const html = render({ phase: 'submitting' });
  assert.match(html, /جارٍ الحفظ/);
  assert.match(html, /disabled/);
  assert.ok(!/تم حفظ طلب العذر/.test(html));
});

test('a refusal never draws the saved line', () => {
  const html = render({ phase: 'error', message: 'فيه طلب عذر مفتوح بالفعل للجلسة دي، ومستني المراجعة.' });
  assert.match(html, /طلب عذر مفتوح/);
  assert.ok(!/تم حفظ طلب العذر/.test(html), 'a refusal must not look saved');
  assert.match(html, /إرسال الطلب/);
});

test('an unactivated service never draws the saved line', () => {
  const html = render({
    phase: 'unavailable',
    message: 'خدمة الأعذار لسه مش مفعّلة، والطلب ما اتحفظش. لحد ما تتفعّل، ابعت العذر للأكاديمية عبر القنوات المنشورة.',
  });
  assert.match(html, /ما اتحفظش/);
  assert.ok(!/تم حفظ طلب العذر/.test(html));
});

test('a stored request draws the saved line, offers no second send, and promises no time', () => {
  const html = render({
    phase: 'success',
    message: 'تم حفظ طلب العذر، ومستني اعتماد المشرف الأكاديمي. مش بيتحسب رسميًا قبل الاعتماد.',
  });
  assert.match(html, /تم حفظ طلب العذر/);
  assert.match(html, /مستني اعتماد المشرف الأكاديمي/);
  assert.ok(!/إرسال الطلب/.test(html), 'a saved request must not offer a second send');
  assert.ok(!/خلال \d|في غضون|within \d/.test(html), 'no review time may be promised');
});

test('the form tells the guardian where medical papers go', () => {
  const html = render();
  assert.match(html, /التقارير الطبية والأوراق الرسمية تتبعت لمكتب الأكاديمية/);
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
