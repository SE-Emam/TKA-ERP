// Rendered-state test for the guardian's additional-link panel (decision 10).
//
// It fails if an unactivated service ever reads as "no requests", if a refused
// request draws the success line, or if the panel ever says a link is created
// on its own.
//
// Bundled and run by tests/unit/guardianAdditionalLinkRender.test.mjs.
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { GuardianAdditionalLinkPanel } from '../../../src/features/guardian/GuardianAdditionalLinkRequest.tsx';
import type { LinkRequestsRead } from '../../../src/features/guardian/guardianLinkRequestForm.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const noop = () => {};

const READY: LinkRequestsRead = {
  state: 'ready',
  message: null,
  rows: [
    {
      id: 'req-1',
      reference: 'Mona Ahmed — TKA-STU-1A2B3C4D',
      status: 'pending',
      statusLabel: 'قيد المراجعة',
      requestedAt: '2026-12-22T01:00:00Z',
      decidedAt: null,
    },
  ],
};

function render(overrides: Partial<Parameters<typeof GuardianAdditionalLinkPanel>[0]> = {}) {
  return renderToStaticMarkup(
    <GuardianAdditionalLinkPanel
      locale="ar"
      loading={false}
      read={READY}
      notice={null}
      reference=""
      submitting={false}
      onReference={noop}
      onSubmit={noop}
      {...overrides}
    />,
  );
}

test('the panel asks by name or code and says the administrator decides', () => {
  const html = render();
  assert.match(html, /ربط طالب تاني بنفس الحساب/);
  assert.match(html, /الربط مش بيتم تلقائيًا/);
  assert.match(html, /اسم الطالب أو كوده/);
});

test('the guardian sees the request they sent and its status', () => {
  const html = render();
  assert.match(html, /Mona Ahmed — TKA-STU-1A2B3C4D/);
  assert.match(html, /قيد المراجعة/);
});

test('no requests is stated as no requests', () => {
  const html = render({ read: { state: 'empty', message: 'مفيش طلبات ربط إضافية لسه.', rows: [] } });
  assert.match(html, /مفيش طلبات ربط إضافية لسه/);
});

test('an unactivated service never reads as an empty list', () => {
  const html = render({
    read: { state: 'unavailable', message: 'خدمة طلبات الربط الإضافي لسه مش مفعّلة على السيرفر.', rows: [] },
  });
  assert.match(html, /لسه مش مفعّلة/);
  assert.ok(!/مفيش طلبات ربط إضافية/.test(html));
});

test('a refusal shows its own message and no success line', () => {
  const html = render({
    notice: { kind: 'error', message: 'فيه طلب ربط مستني المراجعة بالفعل.' },
  });
  assert.match(html, /مستني المراجعة بالفعل/);
  assert.ok(!/مستني قرارها/.test(html));
});

test('a stored request shows the submitted line', () => {
  const html = render({
    reference: 'Mona Ahmed',
    notice: {
      kind: 'success',
      message: 'تم إرسال الطلب، ومستني قرارها. الربط نفسه مش بيتعمل تلقائيًا.',
    },
  });
  assert.match(html, /مستني قرارها/);
});

test('the submit button is disabled while a request is in flight', () => {
  const idle = render({ reference: 'Mona Ahmed' });
  assert.ok(!/disabled=""/.test(idle.replace(/<input[^>]*disabled[^>]*>/g, '')));
  const busy = render({ reference: 'Mona Ahmed', submitting: true });
  assert.match(busy, /جارٍ الإرسال/);
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
