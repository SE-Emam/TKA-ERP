// Rendered-state test for the administrator's additional-link queue (decision 10).
//
// It fails if the queue ever draws an unactivated service as an empty queue, if
// approval is offered before a student is resolved, or if a refusal draws the
// approval line.
//
// Bundled and run by tests/unit/adminLinkRequestsRender.test.mjs.
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdminLinkRequestsList } from '../../../src/features/admin/AdminLinkRequestsQueue.tsx';
import type { AdminQueueRead } from '../../../src/features/admin/adminLinkRequestForm.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const noop = () => {};

const READY: AdminQueueRead = {
  state: 'ready',
  message: null,
  rows: [
    {
      id: 'req-1',
      guardianName: 'Guardian One',
      reference: 'Mona Ahmed — TKA-STU-1A2B3C4D',
      status: 'pending',
      statusLabel: 'بانتظار القرار',
      requestedAt: '2026-12-22T01:00:00Z',
      decidedAt: null,
      note: null,
    },
    {
      id: 'req-2',
      guardianName: 'Guardian Two',
      reference: 'Omar Ali',
      status: 'rejected',
      statusLabel: 'مرفوض',
      requestedAt: '2026-12-20T01:00:00Z',
      decidedAt: '2026-12-21T09:00:00Z',
      note: 'المرجع مش مطابق لسجلات الأكاديمية.',
    },
  ],
};

function render(overrides: Partial<Parameters<typeof AdminLinkRequestsList>[0]> = {}) {
  return renderToStaticMarkup(
    <AdminLinkRequestsList
      locale="ar"
      loading={false}
      read={READY}
      notice={null}
      openRowId={null}
      code=""
      note=""
      resolvedId={null}
      resolving={false}
      deciding={false}
      onOpen={noop}
      onCode={noop}
      onNote={noop}
      onResolve={noop}
      onDecide={noop}
      {...overrides}
    />,
  );
}

test('the queue shows who asked, what they gave, and the status', () => {
  const html = render();
  assert.match(html, /Guardian One/);
  assert.match(html, /Mona Ahmed — TKA-STU-1A2B3C4D/);
  assert.match(html, /بانتظار القرار/);
  assert.match(html, /مرفوض/);
});

test('the heading says every step is audited and nothing is automatic', () => {
  const html = render();
  assert.match(html, /كل خطوة بتتسجل في سجل التدقيق/);
  assert.match(html, /مفيش ربط بيتم تلقائيًا/);
});

test('a pending row offers review, a decided one does not', () => {
  const html = render();
  assert.equal((html.match(/>مراجعة</g) ?? []).length, 1);
});

test('approval is not offered before a student is resolved', () => {
  const html = render({ openRowId: 'req-1' });
  assert.match(html, /مفيش طالب محدد لحد الآن/);
  assert.match(html, /الاعتماد لازم طالب محدد/);
  const before = html.slice(0, html.indexOf('اعتماد الربط'));
  const approveTag = before.slice(before.lastIndexOf('<button'));
  assert.match(approveTag, /disabled=""/, 'approval must be disabled without a resolved student');
});

test('once a student is resolved the approval becomes available', () => {
  const html = render({
    openRowId: 'req-1',
    code: 'TKA-STU-1A2B3C4D',
    resolvedId: '55555555-5555-4555-8555-555555555555',
  });
  assert.match(html, /55555555-5555-4555-8555-555555555555/);
  assert.ok(!/الاعتماد لازم طالب محدد/.test(html));
  const before = html.slice(0, html.indexOf('اعتماد الربط'));
  const tag = before.slice(before.lastIndexOf('<button'));
  assert.ok(!/disabled=""/.test(tag), 'the approve button must not be disabled');
});

test('a refusal shows its own message and never the approval line', () => {
  const html = render({ notice: { kind: 'error', message: 'الطلب ده اتقرر خلاص.' } });
  assert.match(html, /الطلب ده اتقرر خلاص/);
  assert.ok(!/تم اعتماد الربط/.test(html));
});

test('an approval line names the audit trail', () => {
  const html = render({
    notice: {
      kind: 'success',
      message: 'تم اعتماد الربط وتسجيله في سجل التدقيق. ولي الأمر هيلاقي الطالب في حسابه.',
    },
  });
  assert.match(html, /سجل التدقيق/);
});

test('an unactivated queue never reads as an empty queue', () => {
  const html = render({
    read: { state: 'unavailable', rows: [], message: 'طابور طلبات الربط لسه مش مفعّل على الخادم. مش معناها إن مفيش طلبات.' },
  });
  assert.match(html, /لسه مش مفعّل على الخادم/);
  assert.ok(!/مفيش طلبات ربط في الحالة دي/.test(html));
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
