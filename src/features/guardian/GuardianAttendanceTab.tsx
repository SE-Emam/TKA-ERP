import { StatusPanel } from '../../components/shared/StatusPanel';
import { IconHourglass, IconPlus } from '../student/icons';

export type GuardianAttendanceStatus = 'present' | 'absent' | 'excused' | 'scheduled';

export interface GuardianAttendanceRow {
  id: string;
  lessonTitle: string;
  courseTitle: string;
  groupCode: string;
  /** ISO date of the session, or null when the session has no date yet. */
  date: string | null;
  status: GuardianAttendanceStatus;
  note?: string;
}

interface GuardianAttendanceTabProps {
  rows: GuardianAttendanceRow[];
  locale: 'ar' | 'en';
  onSubmitExcuse: () => void;
}

const STATUS_LABEL: Record<GuardianAttendanceStatus, { ar: string; en: string }> = {
  present: { ar: 'حاضر', en: 'Present' },
  absent: { ar: 'غائب', en: 'Absent' },
  excused: { ar: 'معتذر', en: 'Excused' },
  scheduled: { ar: 'مجدولة قادمة', en: 'Scheduled' },
};

/**
 * Weekly attendance tab of the guardian desk.
 *
 * The tab used to render three hard-coded rows for "Demo Course 001 (DEMO-G1)"
 * with fixed November 2026 dates and a fixed "0 of 3 excuses used" line, shown
 * as if they were the linked student's record (QA defect D-T5). Nothing here
 * invents a session: the tab renders the rows it is given, and an explicit
 * empty state when it is given none. The D-36 excuse rule stays as a statement
 * of policy; the usage count returns only when excuse storage exists.
 */
export function GuardianAttendanceTab({ rows, locale, onSubmitExcuse }: GuardianAttendanceTabProps) {
  const ar = locale === 'ar';

  return (
    <div>
      <div
        className="supervisor-tab-header"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}
      >
        <div>
          <h3 className="supervisor-tab-title">
            {ar ? 'سجل الحضور الأسبوعي والانضباط' : 'Weekly Attendance & Discipline'}
          </h3>
          <p className="supervisor-tab-desc">
            {ar
              ? 'متابعة تفصيلية لحضور المحاضرات الأسبوعية وجلسات المعمل العملي وفق توثيق المدرب.'
              : 'Detailed monitoring of weekly classroom and lab attendance verified by the trainer.'}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={onSubmitExcuse}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
        >
          <IconPlus width={16} height={16} />
          <span>{ar ? 'تقديم عذر غياب رسمي' : 'Submit Official Excuse'}</span>
        </button>
      </div>

      <div className="supervisor-notice-honest" style={{ marginBottom: 20 }}>
        <IconHourglass width={20} height={20} style={{ color: 'var(--blue)' }} />
        <div>
          <strong>{ar ? 'ضوابط الغياب والأعذار (لائحة D-36)' : 'Attendance Policy (D-36)'}:</strong>{' '}
          {ar
            ? 'يُسمح بحد أقصى 3 أعذار مقبولة رسمياً خلال المستوى الدراسي الواحد. يتم فحص كل عذر واعتماده من المشرف الأكاديمي المختص.'
            : 'A maximum of 3 formal excuses are permitted per course level, audited and approved by the academic supervisor.'}
        </div>
      </div>

      {rows.length === 0 ? (
        <StatusPanel
          kind="empty"
          message={
            ar
              ? 'لم يُوصل سجل الحضور الرسمي بمساحة ولي الأمر بعد، لذلك لا توجد جلسات لعرضها. الحضور المعتمد يصلك في خطاب الأكاديمية.'
              : 'The official attendance record is not connected to the guardian desk yet, so there are no sessions to show. Approved attendance reaches you in the academy letter.'
          }
        />
      ) : (
        <div className="supervisor-data-table-wrap">
          <table className="supervisor-data-table">
            <thead>
              <tr>
                <th>{ar ? 'الأسبوع / الجلسة' : 'Week / Session'}</th>
                <th>{ar ? 'المقرر والمجموعة' : 'Course & Group'}</th>
                <th>{ar ? 'تاريخ المحاضرة' : 'Date'}</th>
                <th>{ar ? 'حالة الحضور' : 'Status'}</th>
                <th>{ar ? 'بيان العذر والاعتماد' : 'Excuse / Notes'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <strong>{row.lessonTitle}</strong>
                  </td>
                  <td>
                    {row.courseTitle} ({row.groupCode})
                  </td>
                  <td>
                    {row.date ? new Date(row.date).toLocaleDateString(ar ? 'ar-EG' : 'en-US') : '—'}
                  </td>
                  <td>
                    <span className="supervisor-chip-approved">
                      {STATUS_LABEL[row.status][ar ? 'ar' : 'en']}
                    </span>
                  </td>
                  <td>{row.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
