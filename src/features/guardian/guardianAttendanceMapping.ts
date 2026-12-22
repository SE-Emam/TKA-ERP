/**
 * Pure mapping for the guardian attendance read (item 1a, 2026-12-21).
 *
 * The database answers through `public.guardian_attendance(p_student_id)`, a
 * function that returns only the columns the desk renders. This module turns
 * that answer into the row shape the tab draws, and decides which of the honest
 * states a read is in. It holds no import at all - no Supabase, no React - so
 * the rules are tested directly. The caller passes in how a message is marked as
 * final for the shared error panel (the data module passes `humanMessage`),
 * which keeps that wiring visible at the call site.
 *
 * Two rules it enforces:
 *   * an unknown attendance status is never mapped to a plausible one - it
 *     throws, and the read becomes an error instead of a wrong word on screen;
 *   * "the service is not switched on yet" is its own state, not an error and
 *     not an empty record. Before the migration is applied the function does
 *     not exist, and the desk must say exactly that.
 */

/** The statuses the database enum can hold for an attendance record. */
export type GuardianAttendanceStatus = 'present' | 'absent' | 'excused';

/**
 * What the attendance tab is allowed to say right now.
 *
 * `unavailable` is the state of a project where the read function has not been
 * applied yet. It is deliberately not `error` and not `empty`: neither "the
 * read failed" nor "there is no attendance" is true in that case.
 */
export type GuardianAttendancePhase = 'idle' | 'loading' | 'error' | 'empty' | 'ready' | 'unavailable';

export interface GuardianAttendanceRow {
  id: string;
  /** The session's place in the group's dated schedule; null when undated. */
  sessionNumber: number | null;
  courseTitle: string;
  groupCode: string;
  /** ISO timestamp of the session, or null when the session has no date yet. */
  date: string | null;
  status: GuardianAttendanceStatus;
  /** The lesson's own state: a cancelled session keeps its number and says so. */
  lessonStatus: string;
  /** The trainer recorded an excuse on file. The note itself is not shown here. */
  hasExcuseOnFile: boolean;
  /** Set once the session's attendance was approved and frozen. */
  approvedAt: string | null;
}

/** One row exactly as `public.guardian_attendance` returns it. */
export interface GuardianAttendanceRecord {
  attendance_id: string;
  student_id: string;
  lesson_id: string;
  lesson_starts_at: string | null;
  lesson_status: string;
  session_number: number | null;
  course_title: string;
  group_code: string;
  level_name: string;
  attendance_status: string;
  approved_at: string | null;
  submitted_at: string | null;
  has_excuse_on_file: boolean;
}

export interface GuardianAttendanceRead {
  phase: Exclude<GuardianAttendancePhase, 'idle' | 'loading'>;
  rows: GuardianAttendanceRow[];
  /** Present on every phase except `ready`; written for a person. */
  message: string | null;
}

/** How a caller marks a message as final for the shared error panel. */
export type MarkMessage = (message: string) => string;

const identity: MarkMessage = (message) => message;

const RECORDED_STATUSES: GuardianAttendanceStatus[] = ['present', 'absent', 'excused'];

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`guardian attendance row is missing ${field}`);
  }
  return value;
}

function optionalString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Maps one database row. Throws when the row cannot be read honestly. */
export function mapAttendanceRecord(raw: unknown): GuardianAttendanceRow {
  if (!raw || typeof raw !== 'object') throw new Error('guardian attendance row is not an object');
  const record = raw as Record<string, unknown>;
  const status = String(record.attendance_status ?? '');
  if (!RECORDED_STATUSES.includes(status as GuardianAttendanceStatus)) {
    // A status outside the enum means the projection changed. Guessing a label
    // here would put a word on a guardian's screen that the database never said.
    throw new Error(`unknown attendance status: ${status || '(empty)'}`);
  }
  const sessionNumber =
    typeof record.session_number === 'number' && Number.isFinite(record.session_number)
      ? record.session_number
      : null;

  return {
    id: requireString(record.attendance_id, 'attendance_id'),
    sessionNumber,
    courseTitle: requireString(record.course_title, 'course_title'),
    groupCode: requireString(record.group_code, 'group_code'),
    date: optionalString(record.lesson_starts_at),
    status: status as GuardianAttendanceStatus,
    lessonStatus: typeof record.lesson_status === 'string' ? record.lesson_status : '',
    hasExcuseOnFile: record.has_excuse_on_file === true,
    approvedAt: optionalString(record.approved_at),
  };
}

/** Maps a whole answer. A non-array answer is an empty one. */
export function mapAttendanceRecords(raw: unknown): GuardianAttendanceRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(mapAttendanceRecord);
}

/**
 * True when the function itself is absent: the migration that creates it has
 * not been applied to this project yet. PostgREST answers PGRST202 for an
 * unknown function; some paths answer 404 with the function name in the text.
 */
export function isMissingFunctionError(error: unknown): boolean {
  if (!error) return false;
  const code = String((error as { code?: unknown }).code ?? '');
  if (code === 'PGRST202') return true;
  const message = String((error as { message?: unknown }).message ?? error).toLowerCase();
  return (
    message.includes('could not find the function') ||
    message.includes('function public.guardian_attendance') ||
    (message.includes('does not exist') && message.includes('guardian_attendance'))
  );
}

function notLinkedMessage(locale: 'ar' | 'en'): string {
  return locale === 'ar'
    ? 'حسابك مش مرتبط بالطالب المطلوب، فمفيش سجل حضور يتعرض هنا.'
    : 'This account is not linked to that student, so no attendance record is shown here.';
}

function unavailableMessage(locale: 'ar' | 'en'): string {
  return locale === 'ar'
    ? 'سجل الحضور الرسمي لسه مش مفعّل في مساحة ولي الأمر. ده مش معناه إن مفيش حضور — الحضور المعتمد بيوصلكم في خطاب الأكاديمية لحد ما يتفعّل.'
    : 'The official attendance record is not switched on for the guardian desk yet. This is not a statement that there is no attendance; approved attendance reaches you in the academy letter until it is.';
}

function unreadableMessage(locale: 'ar' | 'en'): string {
  return locale === 'ar'
    ? 'تعذر قراءة سجل الحضور. جرّب تاني، ولو المشكلة استمرت كلّم الأكاديمية.'
    : 'Could not read the attendance record. Try again, and contact the academy if it keeps failing.';
}

/**
 * Decides the state of one read. Order matters: a failure is never allowed to
 * look like an empty record, and an unactivated service is never an error.
 */
export function classifyAttendanceRead(input: {
  data: unknown;
  error: unknown;
  locale: 'ar' | 'en';
  mark?: MarkMessage;
}): GuardianAttendanceRead {
  const { data, error, locale } = input;
  const mark = input.mark ?? identity;

  if (error) {
    if (isMissingFunctionError(error)) {
      return { phase: 'unavailable', rows: [], message: mark(unavailableMessage(locale)) };
    }
    const code = String((error as { code?: unknown }).code ?? '');
    const message = String((error as { message?: unknown }).message ?? error);
    if (code === '42501' || message.includes('not_linked') || message.includes('not_authorized')) {
      return { phase: 'error', rows: [], message: mark(notLinkedMessage(locale)) };
    }
    // Anything else keeps its own text: the panel humanizes technical payloads.
    return { phase: 'error', rows: [], message };
  }

  let rows: GuardianAttendanceRow[];
  try {
    rows = mapAttendanceRecords(data);
  } catch {
    return { phase: 'error', rows: [], message: mark(unreadableMessage(locale)) };
  }

  if (rows.length === 0) {
    return {
      phase: 'empty',
      rows: [],
      message: mark(
        locale === 'ar' ? 'مفيش جلسات مسجلة للطالب لحد الآن.' : 'No sessions are recorded for this student yet.',
      ),
    };
  }

  return { phase: 'ready', rows, message: null };
}
