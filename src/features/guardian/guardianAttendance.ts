/**
 * The guardian attendance read (item 1a, 2026-12-21).
 *
 * One call to `public.guardian_attendance(p_student_id)`. The function is
 * SECURITY DEFINER and checks the caller: an active guardian role and an active
 * guardian link to that student. It returns the linked student's own sessions
 * and nothing else, so this module never reads attendance_records, lessons,
 * groups or profiles directly - those table paths stay closed to a guardian.
 *
 * A read that fails, or a function the project does not have yet, comes back as
 * its own state. Nothing here turns a failure into "no attendance".
 */
import { supabase } from '../../lib/supabase/client';
import { humanMessage } from '../../lib/humanMessage';
import { classifyAttendanceRead, type GuardianAttendanceRead } from './guardianAttendanceMapping';

export async function readGuardianAttendance(
  studentId: string,
  locale: 'ar' | 'en',
): Promise<GuardianAttendanceRead> {
  if (!studentId) {
    return {
      phase: 'empty',
      rows: [],
      message:
        locale === 'ar'
          ? humanMessage('اختر الطالب المرتبط أولاً لعرض سجل حضوره.')
          : humanMessage('Select a linked student first to see their attendance.'),
    };
  }

  if (!supabase) {
    return {
      phase: 'error',
      rows: [],
      message:
        locale === 'ar'
          ? humanMessage('الاتصال بالخدمة غير مهيأ في هذه النسخة، لذلك مفيش قراءة للسجل.')
          : humanMessage('The service connection is not configured in this build, so the record cannot be read.'),
    };
  }

  const { data, error } = await supabase.rpc('guardian_attendance', { p_student_id: studentId });
  return classifyAttendanceRead({ data, error, locale, mark: humanMessage });
}
