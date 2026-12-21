import { StatusPanel } from '../../components/shared/StatusPanel';
import { IconUser } from '../student/icons';
import type { GuardianPhase } from './guardianLoadState';

export interface LinkedStudent {
  link_id: string;
  student_id: string;
  display_name: string;
  verified_at: string | null;
}

interface GuardianStudentListProps {
  phase: GuardianPhase;
  students: LinkedStudent[];
  selectedStudentId: string;
  errorMessage: string | null;
  locale: 'ar' | 'en';
  onSelect: (studentId: string) => void;
  onRetry: () => void;
}

/**
 * The linked-student block of the guardian desk.
 *
 * Each state says one thing: a read is in flight, the read failed and can be
 * retried, there is genuinely no linked student, or here are the students.
 * Failure and loading are never rendered as "no student" (QA defect D-T11).
 */
export function GuardianStudentList({
  phase,
  students,
  selectedStudentId,
  errorMessage,
  locale,
  onSelect,
  onRetry,
}: GuardianStudentListProps) {
  const ar = locale === 'ar';

  if (phase === 'loading') {
    return (
      <div style={{ marginBottom: 20 }}>
        <StatusPanel
          kind="loading"
          message={ar ? 'جارٍ تحميل الطلاب المرتبطين بحسابك…' : 'Loading your linked students…'}
        />
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <div style={{ marginBottom: 20 }}>
        <StatusPanel
          kind="error"
          message={
            errorMessage ||
            (ar
              ? 'تعذر تحميل بيانات الطالب المرتبط. لم نفترض عدم وجود ربط؛ أعد المحاولة.'
              : 'Could not load the linked student. This is not a statement that no student is linked; try again.')
          }
        />
        <div style={{ marginTop: 12 }}>
          <button type="button" className="button button-light" onClick={onRetry} style={{ minHeight: 38, fontSize: 13 }}>
            {ar ? 'إعادة المحاولة' : 'Try again'}
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'empty') {
    return (
      <div style={{ marginBottom: 20 }}>
        <StatusPanel
          kind="empty"
          message={
            ar
              ? 'لا يوجد طلاب مرتبطون بحسابك حالياً. يتم ربط الطلاب عبر إدارة القبول والتحقق الأكاديمي.'
              : 'No linked students found. Students are linked via admissions verification.'
          }
        />
      </div>
    );
  }

  return (
    <div
      className="guardian-student-switcher"
      style={{
        background: 'var(--paper)',
        border: '1px solid var(--line)',
        borderRadius: 8,
        padding: '14px 16px',
        marginBottom: 20,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 12,
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>
          {ar ? 'الطلاب المرتبطون بحسابك (اختر للمتابعة):' : 'Linked Students (Select to view):'}
        </span>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
          {ar ? `${students.length} طالب موثق رسمياً` : `${students.length} verified student(s)`}
        </span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {students.map((student) => {
          const isSelected = student.student_id === selectedStudentId;
          return (
            <button
              key={student.student_id}
              type="button"
              onClick={() => onSelect(student.student_id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 16px',
                borderRadius: 8,
                border: isSelected ? '2px solid var(--blue)' : '1px solid var(--line)',
                background: isSelected ? 'var(--paper)' : '#ffffff',
                color: isSelected ? 'var(--blue)' : 'var(--ink)',
                fontWeight: isSelected ? 800 : 600,
                cursor: 'pointer',
                textAlign: 'start',
                transition: 'all 0.15s ease',
              }}
            >
              <IconUser width={18} height={18} style={{ color: isSelected ? 'var(--blue)' : 'var(--muted)' }} />
              <div>
                <div style={{ fontSize: 14 }}>{student.display_name}</div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                  <code>TKA-STU-{student.student_id.slice(0, 8).toUpperCase()}</code>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
