// Rendered-state test for the guardian attendance tab (QA defect D-T5).
// The real component is rendered to static markup and the markup is asserted,
// so this fails if demo rows or a fabricated excuse count come back.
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

test('no demo rows and no fabricated excuse count reach the guardian', () => {
  const ar = renderToStaticMarkup(<GuardianAttendanceTab rows={[]} locale="ar" onSubmitExcuse={() => {}} />);
  assert.ok(!ar.includes('DEMO-G1'), 'demo course must not render');
  assert.ok(!ar.includes('Demo Course'), 'demo course name must not render');
  assert.ok(!ar.includes('2026-11-01'), 'demo dates must not render');
  assert.ok(!/الأعذار المستخدمة/.test(ar), 'the excuse usage counter must not render');
  assert.match(ar, /لم يُوصل سجل الحضور الرسمي/);

  const en = renderToStaticMarkup(<GuardianAttendanceTab rows={[]} locale="en" onSubmitExcuse={() => {}} />);
  assert.ok(!en.includes('DEMO-G1'));
  assert.ok(!en.includes('Excuses used so far'));
  assert.match(en, /not connected to the guardian desk yet/);
});

test('the D-36 excuse rule stays visible as policy', () => {
  const ar = renderToStaticMarkup(<GuardianAttendanceTab rows={[]} locale="ar" onSubmitExcuse={() => {}} />);
  assert.match(ar, /D-36/);
  assert.match(ar, /3 أعذار/);
});

test('real rows render when the tab is given them', () => {
  const html = renderToStaticMarkup(
    <GuardianAttendanceTab
      rows={[
        {
          id: 'att-1',
          lessonTitle: 'Lesson 01',
          courseTitle: 'Tech English',
          groupCode: 'TE-1',
          date: '2026-12-21',
          status: 'present',
          note: 'On time',
        },
      ]}
      locale="en"
      onSubmitExcuse={() => {}}
    />,
  );
  assert.match(html, /Tech English \(TE-1\)/);
  assert.match(html, /Present/);
  assert.ok(!/not connected to the guardian desk yet/.test(html));
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
