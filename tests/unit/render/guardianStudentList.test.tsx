// Rendered-state test for the guardian desk's linked-student block (D-T11).
// The real component is rendered to static markup, so this fails if a loading
// or failed read is ever shown as "no linked student".
//
// Bundled and run by tests/unit/guardianStudentListRender.test.mjs.
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { GuardianStudentList } from '../../../src/features/guardian/GuardianStudentList.tsx';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const AR_EMPTY = 'لا يوجد طلاب مرتبطون بحسابك';
const EN_EMPTY = 'No linked students found';

const student = {
  link_id: 'link-1',
  student_id: '1d5f363c-0000-0000-0000-000000000001',
  display_name: 'طالب تجريبي',
  verified_at: '2026-12-20T00:00:00Z',
};

function render(props: Partial<Parameters<typeof GuardianStudentList>[0]> = {}) {
  return renderToStaticMarkup(
    <GuardianStudentList
      phase="empty"
      students={[]}
      selectedStudentId=""
      errorMessage={null}
      locale="ar"
      onSelect={() => {}}
      onRetry={() => {}}
      {...props}
    />,
  );
}

test('loading shows a loading message and never the no-student sentence', () => {
  const ar = render({ phase: 'loading' });
  assert.match(ar, /جارٍ تحميل الطلاب المرتبطين/);
  assert.ok(!ar.includes(AR_EMPTY), 'Arabic loading state must not say no student is linked');
  assert.ok(!render({ phase: 'loading', locale: 'en' }).includes(EN_EMPTY));
});

test('a failed read shows an error with a retry action and no no-student sentence', () => {
  const ar = render({ phase: 'error', errorMessage: 'permission denied for table guardian_links' });
  // StatusPanel humanises the raw error, so the assertion is on the error
  // surface (role="alert") and the recovery action, not the raw text.
  assert.match(ar, /role="alert"/);
  assert.match(ar, /إعادة المحاولة/);
  assert.ok(!ar.includes(AR_EMPTY), 'error state must not read as an empty student list');
  const en = render({ phase: 'error', locale: 'en' });
  assert.match(en, /Try again/);
  assert.ok(!en.includes(EN_EMPTY));
});

test('a genuinely empty read still says there is no linked student', () => {
  assert.match(render({ phase: 'empty' }), new RegExp(AR_EMPTY));
  assert.match(render({ phase: 'empty', locale: 'en' }), new RegExp(EN_EMPTY));
});

test('a ready list renders the linked student', () => {
  const html = render({ phase: 'ready', students: [student], selectedStudentId: student.student_id });
  assert.match(html, /طالب تجريبي/);
  assert.ok(!html.includes(AR_EMPTY));
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
