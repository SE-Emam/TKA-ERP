// The guardian attendance read: what the database answer is allowed to become
// on the guardian's screen (item 1a, 2026-12-21).
//
// Why this exists: the tab used to draw demo rows, then only an empty state.
// Connecting the real read makes a new mistake possible - turning a failed read
// or an unapplied migration into "no attendance". These tests fail if that
// happens, and if an unknown status is mapped to a plausible word.
//
// Run with: node --experimental-strip-types tests/unit/guardianAttendanceRead.test.ts
import assert from 'node:assert/strict';
import {
  classifyAttendanceRead,
  isMissingFunctionError,
  mapAttendanceRecord,
  mapAttendanceRecords,
} from '../../src/features/guardian/guardianAttendanceMapping.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const RECORD = {
  attendance_id: 'att-1',
  student_id: 'stu-1',
  lesson_id: 'les-1',
  lesson_starts_at: '2026-12-14T16:00:00Z',
  lesson_status: 'ended',
  session_number: 2,
  course_title: 'Tech English',
  group_code: 'TE-A1',
  level_name: 'A1',
  attendance_status: 'absent',
  approved_at: '2026-12-15T09:00:00Z',
  submitted_at: '2026-12-14T17:00:00Z',
  has_excuse_on_file: true,
};

test('a real row maps to the shape the tab draws', () => {
  const row = mapAttendanceRecord(RECORD);
  assert.equal(row.id, 'att-1');
  assert.equal(row.sessionNumber, 2);
  assert.equal(row.courseTitle, 'Tech English');
  assert.equal(row.groupCode, 'TE-A1');
  assert.equal(row.date, '2026-12-14T16:00:00Z');
  assert.equal(row.status, 'absent');
  assert.equal(row.hasExcuseOnFile, true);
  assert.equal(row.approvedAt, '2026-12-15T09:00:00Z');
});

test('a session with no date keeps its nulls instead of inventing a date', () => {
  const row = mapAttendanceRecord({ ...RECORD, lesson_starts_at: null, session_number: null, approved_at: null });
  assert.equal(row.date, null);
  assert.equal(row.sessionNumber, null);
  assert.equal(row.approvedAt, null);
});

test('an unknown status throws rather than becoming a plausible word', () => {
  assert.throws(() => mapAttendanceRecord({ ...RECORD, attendance_status: 'late' }), /unknown attendance status/);
  assert.throws(() => mapAttendanceRecord({ ...RECORD, attendance_status: '' }), /unknown attendance status/);
});

test('a row with no identity throws rather than rendering a blank key', () => {
  assert.throws(() => mapAttendanceRecord({ ...RECORD, attendance_id: '' }), /missing attendance_id/);
  assert.throws(() => mapAttendanceRecord({ ...RECORD, course_title: undefined }), /missing course_title/);
  assert.throws(() => mapAttendanceRecord(null), /not an object/);
});

test('a non-array answer is an empty answer', () => {
  assert.deepEqual(mapAttendanceRecords(null), []);
  assert.deepEqual(mapAttendanceRecords(undefined), []);
  assert.deepEqual(mapAttendanceRecords({}), []);
});

test('rows in, ready out, and no message to explain away', () => {
  const read = classifyAttendanceRead({ data: [RECORD], error: null, locale: 'ar' });
  assert.equal(read.phase, 'ready');
  assert.equal(read.rows.length, 1);
  assert.equal(read.message, null);
});

test('an empty answer is empty, and says only that', () => {
  const ar = classifyAttendanceRead({ data: [], error: null, locale: 'ar' });
  assert.equal(ar.phase, 'empty');
  assert.match(ar.message ?? '', /مفيش جلسات مسجلة/);

  const en = classifyAttendanceRead({ data: [], error: null, locale: 'en' });
  assert.match(en.message ?? '', /No sessions are recorded/);
});

test('a function that is not applied yet is unavailable, not empty and not a failure', () => {
  const missing = { code: 'PGRST202', message: 'Could not find the function public.guardian_attendance(p_student_id)' };
  assert.equal(isMissingFunctionError(missing), true);
  assert.equal(isMissingFunctionError({ message: 'Failed to fetch' }), false);
  assert.equal(isMissingFunctionError(null), false);

  for (const locale of ['ar', 'en'] as const) {
    const read = classifyAttendanceRead({ data: null, error: missing, locale });
    assert.equal(read.phase, 'unavailable');
    assert.equal(read.rows.length, 0);
    const message = read.message ?? '';
    if (locale === 'ar') {
      assert.match(message, /مش مفعّل/);
      assert.ok(!/مفيش جلسات مسجلة/.test(message), 'unavailable must not read as an empty record');
    } else {
      assert.match(message, /not switched on/);
      assert.ok(!/No sessions are recorded/.test(message), 'unavailable must not read as an empty record');
    }
  }
});

test('a guardian who is not linked to the student is told that, not "no attendance"', () => {
  for (const error of [{ code: '42501', message: 'not_linked' }, { message: 'ERROR: not_authorized' }]) {
    const read = classifyAttendanceRead({ data: null, error, locale: 'ar' });
    assert.equal(read.phase, 'error');
    assert.match(read.message ?? '', /مش مرتبط بالطالب/);
    assert.ok(!/مفيش جلسات مسجلة/.test(read.message ?? ''));
  }
});

test('any other failure keeps its own text so the panel can translate it', () => {
  const read = classifyAttendanceRead({ data: null, error: { message: 'Failed to fetch' }, locale: 'ar' });
  assert.equal(read.phase, 'error');
  assert.equal(read.message, 'Failed to fetch');
});

test('a row that cannot be read honestly is a failure, not an empty record', () => {
  const read = classifyAttendanceRead({ data: [{ ...RECORD, attendance_status: 'late' }], error: null, locale: 'ar' });
  assert.equal(read.phase, 'error');
  assert.match(read.message ?? '', /تعذر قراءة سجل الحضور/);
});

test('the caller decides how a message is marked final', () => {
  const mark = (message: string) => `MARKED:${message}`;
  const read = classifyAttendanceRead({ data: [], error: null, locale: 'ar', mark });
  assert.ok((read.message ?? '').startsWith('MARKED:'));
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
