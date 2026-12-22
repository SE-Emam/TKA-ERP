// Rendered-state test for the guardian attendance tab (QA defect D-T5, and
// item 1a of the 2026-12-21 request).
// The real component is rendered to static markup and the markup is asserted,
// so this fails if demo rows, a fabricated excuse count, or a phase that claims
// the wrong thing come back.
//
// Bundled and run by tests/unit/guardianAttendanceRender.test.mjs.
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { GuardianAttendanceTab } from '../../../src/features/guardian/GuardianAttendanceTab.tsx';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const noop = () => {};

test('no demo rows and no fabricated excuse count reach the guardian', () => {
  const ar = renderToStaticMarkup(
    <GuardianAttendanceTab phase="empty" rows={[]} message={null} locale="ar" onRetry={noop} onSubmitExcuse={noop} />,
  );
  assert.ok(!ar.includes('DEMO-G1'), 'demo course must not render');
  assert.ok(!ar.includes('Demo Course'), 'demo course name must not render');
  assert.ok(!ar.includes('2026-11-01'), 'demo dates must not render');
  assert.ok(!/الأعذار المستخدمة/.test(ar), 'the excuse usage counter must not render');
  assert.match(ar, /مفيش جلسات مسجلة/);

  const en = renderToStaticMarkup(
    <GuardianAttendanceTab phase="empty" rows={[]} message={null} locale="en" onRetry={noop} onSubmitExcuse={noop} />,
  );
  assert.ok(!en.includes('DEMO-G1'));
  assert.ok(!en.includes('Excuses used so far'));
  assert.match(en, /No sessions are recorded/);
});

test('the D-36 excuse rule stays visible as policy', () => {
  const ar = renderToStaticMarkup(
    <GuardianAttendanceTab phase="empty" rows={[]} message={null} locale="ar" onRetry={noop} onSubmitExcuse={noop} />,
  );
  assert.match(ar, /D-36/);
  assert.match(ar, /3 أعذار/);
});

test('real rows render when the tab is given them', () => {
  const html = renderToStaticMarkup(
    <GuardianAttendanceTab
      phase="ready"
      rows={[
        {
          id: 'att-1',
          sessionNumber: 3,
          courseTitle: 'Tech English',
          groupCode: 'TE-1',
          date: '2026-12-21T16:00:00Z',
          status: 'absent',
          hasExcuseOnFile: false,
          approvedAt: '2026-12-21T18:00:00Z',
        },
        {
          id: 'att-2',
          sessionNumber: null,
          courseTitle: 'Tech English',
          groupCode: 'TE-1',
          date: null,
          status: 'present',
          hasExcuseOnFile: true,
          approvedAt: null,
        },
      ]}
      message={null}
      locale="en"
      onRetry={noop}
      onSubmitExcuse={noop}
    />,
  );
  assert.match(html, /Tech English \(TE-1\)/);
  assert.match(html, /Session 3/);
  assert.match(html, /Absent/);
  assert.match(html, /Present/);
  assert.match(html, /Unscheduled session/);
  assert.match(html, /Excuse on file/);
  assert.ok(!/No sessions are recorded/.test(html));
});

test('loading says loading, and never empty', () => {
  for (const phase of ['loading', 'idle'] as const) {
    const html = renderToStaticMarkup(
      <GuardianAttendanceTab phase={phase} rows={[]} message={null} locale="ar" onRetry={noop} onSubmitExcuse={noop} />,
    );
    assert.match(html, /جارٍ تحميل سجل الحضور/);
    assert.ok(!/مفيش جلسات مسجلة/.test(html), `${phase} must not read as an empty record`);
    assert.ok(!html.includes('supervisor-data-table'), `${phase} must not draw a table`);
  }
});

test('a failed read offers a retry and never claims there is no attendance', () => {
  const html = renderToStaticMarkup(
    <GuardianAttendanceTab phase="error" rows={[]} message={null} locale="ar" onRetry={noop} onSubmitExcuse={noop} />,
  );
  assert.match(html, /تعذر تحميل سجل الحضور/);
  assert.match(html, /إعادة المحاولة/);
  assert.ok(!/مفيش جلسات مسجلة/.test(html));
});

test('an unactivated service is its own state, not an error and not an empty record', () => {
  const ar = renderToStaticMarkup(
    <GuardianAttendanceTab phase="unavailable" rows={[]} message={null} locale="ar" onRetry={noop} onSubmitExcuse={noop} />,
  );
  assert.match(ar, /مش مفعّل/);
  assert.ok(!/مفيش جلسات مسجلة/.test(ar), 'unavailable must not read as an empty record');
  assert.ok(!/تعذر تحميل/.test(ar), 'unavailable must not read as a failure');

  const en = renderToStaticMarkup(
    <GuardianAttendanceTab phase="unavailable" rows={[]} message={null} locale="en" onRetry={noop} onSubmitExcuse={noop} />,
  );
  assert.match(en, /not switched on/);
  assert.ok(!/No sessions are recorded/.test(en));
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
