// Rendered-state test for the absence-excuse review list (decisions 1-3).
//
// It fails if a failed read or an unactivated service ever draws an empty list,
// if a refused decision draws the approval line, or if the screen ever claims
// that approving an excuse changed the attendance record.
//
// Bundled and run by tests/unit/supervisorExcuseListRender.test.mjs.
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { SupervisorExcuseList } from '../../../src/features/supervisor/SupervisorExcuseList.tsx';
import type { QueueRead } from '../../../src/features/supervisor/absenceExcuseReview.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const noop = () => {};

const READY: QueueRead = {
  state: 'ready',
  message: null,
  rows: [
    {
      excuseId: 'exc-1',
      status: 'submitted',
      statusLabel: 'قيد المراجعة',
      reason: 'ظرف عائلي طارئ، تم إبلاغ المدرب',
      submittedAt: '2026-12-21T18:00:00Z',
      reviewedAt: null,
      reviewNote: null,
      studentId: '33333333-3333-4333-8333-333333333333',
      studentName: 'Ahmed Student',
      groupCode: 'TE-A1',
      courseTitle: 'Tech English',
      lessonStartsAt: '2026-12-14T16:00:00Z',
      sessionNumber: 3,
      attendanceStatus: 'absent',
    },
    {
      excuseId: 'exc-2',
      status: 'approved',
      statusLabel: 'معتمد',
      reason: 'التزام مدرسي',
      submittedAt: '2026-12-20T18:00:00Z',
      reviewedAt: '2026-12-21T09:00:00Z',
      reviewNote: null,
      studentId: '44444444-4444-4444-8444-444444444444',
      studentName: null,
      groupCode: 'TE-A1',
      courseTitle: 'Tech English',
      lessonStartsAt: '2026-12-07T16:00:00Z',
      sessionNumber: 2,
      attendanceStatus: 'absent',
    },
  ],
};

function render(overrides: Partial<Parameters<typeof SupervisorExcuseList>[0]> = {}) {
  return renderToStaticMarkup(
    <SupervisorExcuseList
      locale="ar"
      loading={false}
      read={READY}
      notice={null}
      openRowId={null}
      note=""
      deciding={null}
      filter="submitted"
      onFilter={noop}
      onToggle={noop}
      onNote={noop}
      onDecide={noop}
      {...overrides}
    />,
  );
}

test('the list draws the requests, their sessions and the student code fallback', () => {
  const html = render();
  assert.match(html, /Ahmed Student/);
  assert.match(html, /TKA-STU-44444444/);
  assert.match(html, /الجلسة 3/);
  assert.match(html, /Tech English \(TE-A1\)/);
  assert.match(html, /ظرف عائلي طارئ/);
  assert.match(html, /قيد المراجعة/);
  assert.match(html, /معتمد/);
});

test('the screen states the rules: cap of three, decision final, attendance untouched', () => {
  const html = render();
  assert.match(html, /3 أعذار معتمدة/);
  assert.match(html, /سجل الحضور بيفضل زي ما المدرب سجله/);
  assert.match(html, /القرار نهائي/);
});

test('loading says loading and never "nothing waiting"', () => {
  const html = render({ loading: true, read: null });
  assert.match(html, /جارٍ تحميل طلبات الأعذار/);
  assert.ok(!/مفيش طلبات أعذار/.test(html));
});

test('a failed read is a failure, not an empty list', () => {
  const html = render({ read: { state: 'error', rows: [], message: 'مراجعة الأعذار متاحة للمشرف الممنوح attendance.approve' } });
  assert.match(html, /attendance\.approve/);
  assert.ok(!/مفيش طلبات أعذار/.test(html));
});

test('an unactivated service is its own state', () => {
  const html = render({ read: { state: 'unavailable', rows: [], message: 'شاشة مراجعة الأعذار لسه مش مفعّلة على الخادم.' } });
  assert.match(html, /لسه مش مفعّلة/);
  assert.ok(!/مفيش طلبات أعذار/.test(html));
});

test('a recorded approval says the attendance record did not change', () => {
  const html = render({
    notice: {
      kind: 'success',
      message:
        'تم اعتماد العذر وتسجيله باسمك. سجل الحضور ما اتغيرش: الغياب بيفضل زي ما المدرب سجله، والتقارير اللي بتحسب الأعذار المعتمدة بتقرا من جدول الأعذار.',
    },
  });
  assert.match(html, /سجل الحضور ما اتغيرش/);
});

test('only a pending request offers the decision controls', () => {
  const html = render({ openRowId: 'exc-1' });
  assert.match(html, /اعتماد/);
  assert.match(html, /رفض/);
  assert.equal((html.match(/ملاحظة داخلية/g) ?? []).length, 1, 'one open row, one note field');
});

test('a refused decision never draws the approval line', () => {
  const html = render({ notice: { kind: 'error', message: 'الطالب وصل حد 3 أعذار معتمدة في المجموعة دي. الطلب الرابع مينفعش يتعتمد.' } });
  assert.match(html, /حد 3 أعذار معتمدة/);
  assert.ok(!/تم اعتماد العذر/.test(html));
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
