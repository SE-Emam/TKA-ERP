import { StatusPanel } from '../../components/shared/StatusPanel';
import { humanMessage } from '../../lib/humanMessage';
import { IconHourglass, IconPlus } from '../student/icons';
import type {
  GuardianAttendancePhase,
  GuardianAttendanceRow,
  GuardianAttendanceStatus,
} from './guardianAttendanceMapping';
import type { GuardianExcuseRow } from './guardianExcuses';

// The row and phase types live with the mapping rules so those can be tested on
// their own; they are re-exported here for the desk that renders them.
export type { GuardianAttendancePhase, GuardianAttendanceRow, GuardianAttendanceStatus };

interface GuardianAttendanceTabProps {
  phase: GuardianAttendancePhase;
  rows: GuardianAttendanceRow[];
  /** The one message this phase carries, already written for a person. */
  message: string | null;
  /**
   * The guardian's own excuse request, by attendance id. A stored request is
   * shown as "under review"; nothing here says a request was approved.
   */
  excuseLabels?: Record<string, string>;
  /**
   * The guardian's own stored requests (decision 7, 2026-12-22): the status, the
   * date and the text they wrote. Internal review notes never reach this list.
   */
  excuses?: GuardianExcuseRow[];
  locale: 'ar' | 'en';
  onRetry: () => void;
  onSubmitExcuse: () => void;
}

const STATUS_LABEL: Record<GuardianAttendanceStatus, { ar: string; en: string }> = {
  present: { ar: 'حاضر', en: 'Present' },
  absent: { ar: 'غائب', en: 'Absent' },
  excused: { ar: 'معتذر', en: 'Excused' },
};

/** Semantic tokens only - the brand contract allows no raw colour literals. */
const STATUS_STYLE: Record<GuardianAttendanceStatus, { color: string; background: string; border: string }> = {
  present: { color: 'var(--success)', background: 'var(--success-bg)', border: 'rgba(4, 120, 87, 0.25)' },
  absent: { color: 'var(--danger)', background: 'var(--danger-bg)', border: 'rgba(185, 28, 28, 0.25)' },
  excused: { color: 'var(--warn)', background: 'var(--warn-bg)', border: 'rgba(180, 83, 9, 0.25)' },
};

/**
 * Weekly attendance tab of the guardian desk.
 *
 * The tab used to render three hard-coded rows for "Demo Course 001 (DEMO-G1)"
 * with fixed November 2026 dates and a fixed "0 of 3 excuses used" line, shown
 * as if they were the linked student's record (QA defect D-T5). It then
 * rendered only an empty state, because no attendance source was connected.
 *
 * It now draws the linked student's own sessions, read through
 * `public.guardian_attendance` (item 1a, 2026-12-21), and says one thing at a
 * time: a read is in flight, the read failed and can be retried, the service is
 * not switched on yet, there is genuinely no session, or here are the sessions.
 * Nothing here invents a session, a date or an excuse count. The D-36 excuse
 * rule stays as a statement of policy; a usage counter returns only when an
 * approved excuse exists to count.
 */
export function GuardianAttendanceTab({
  phase,
  rows,
  message,
  excuseLabels,
  excuses,
  locale,
  onRetry,
  onSubmitExcuse,
}: GuardianAttendanceTabProps) {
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

      {(phase === 'idle' || phase === 'loading') && (
        <StatusPanel
          kind="loading"
          message={ar ? 'جارٍ تحميل سجل الحضور المعتمد…' : 'Loading the approved attendance record…'}
        />
      )}

      {phase === 'error' && (
        <div>
          <StatusPanel
            kind="error"
            message={
              message ||
              humanMessage(
                ar
                  ? 'تعذر تحميل سجل الحضور. ده مش معناه إن مفيش حضور؛ جرّب تاني.'
                  : 'Could not load the attendance record. This is not a statement that there is no attendance; try again.',
              )
            }
          />
          <div style={{ marginTop: 12 }}>
            <button type="button" className="button button-light" onClick={onRetry} style={{ minHeight: 38, fontSize: 13 }}>
              {ar ? 'إعادة المحاولة' : 'Try again'}
            </button>
          </div>
        </div>
      )}

      {phase === 'unavailable' && (
        <StatusPanel
          kind="empty"
          message={
            message ||
            humanMessage(
              ar
                ? 'سجل الحضور الرسمي لسه مش مفعّل في مساحة ولي الأمر. الحضور المعتمد بيوصلكم في خطاب الأكاديمية.'
                : 'The official attendance record is not switched on for the guardian desk yet. Approved attendance reaches you in the academy letter.',
            )
          }
        />
      )}

      {phase === 'empty' && (
        <StatusPanel
          kind="empty"
          message={
            message ||
            humanMessage(ar ? 'مفيش جلسات مسجلة للطالب لحد الآن.' : 'No sessions are recorded for this student yet.')
          }
        />
      )}

      {phase === 'ready' && (
        <div className="supervisor-data-table-wrap">
          <table className="supervisor-data-table">
            <thead>
              <tr>
                <th>{ar ? 'الجلسة' : 'Session'}</th>
                <th>{ar ? 'المقرر والمجموعة' : 'Course & Group'}</th>
                <th>{ar ? 'تاريخ المحاضرة' : 'Date'}</th>
                <th>{ar ? 'حالة الحضور' : 'Status'}</th>
                <th>{ar ? 'الاعتماد والملاحظات' : 'Approval / Notes'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <strong>
                      {row.sessionNumber === null
                        ? ar
                          ? 'جلسة غير مجدولة'
                          : 'Unscheduled session'
                        : ar
                          ? `الجلسة ${row.sessionNumber}`
                          : `Session ${row.sessionNumber}`}
                    </strong>
                  </td>
                  <td>
                    {row.courseTitle} ({row.groupCode})
                  </td>
                  <td>
                    {row.date ? new Date(row.date).toLocaleDateString(ar ? 'ar-EG' : 'en-US') : '—'}
                  </td>
                  <td>
                    {row.lessonStatus === 'cancelled' ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '2px 8px',
                          borderRadius: 4,
                          fontSize: 12,
                          fontWeight: 700,
                          border: '1px solid var(--line)',
                          background: 'var(--paper)',
                          color: 'var(--muted)',
                        }}
                      >
                        {ar ? 'ملغاة' : 'Cancelled'}
                      </span>
                    ) : (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '2px 8px',
                          borderRadius: 4,
                          fontSize: 12,
                          fontWeight: 700,
                          border: `1px solid ${STATUS_STYLE[row.status].border}`,
                          background: STATUS_STYLE[row.status].background,
                          color: STATUS_STYLE[row.status].color,
                        }}
                      >
                        {STATUS_LABEL[row.status][ar ? 'ar' : 'en']}
                      </span>
                    )}
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {row.approvedAt
                      ? ar
                        ? 'معتمد ومقفل'
                        : 'Approved'
                      : ar
                        ? 'قيد اعتماد المدرب'
                        : 'Awaiting approval'}
                    {row.hasExcuseOnFile ? ` • ${ar ? 'عذر مسجل' : 'Excuse on file'}` : ''}
                    {excuseLabels?.[row.id] ? ` • ${ar ? 'طلبك:' : 'Your request:'} ${excuseLabels[row.id]}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {excuses && excuses.length > 0 && (
        <section style={{ marginTop: 24 }}>
          <h4 style={{ margin: '0 0 6px', fontSize: 15, fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
            {ar ? 'طلبات الأعذار اللي قدمتها' : 'Your excuse requests'}
          </h4>
          <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--muted)' }}>
            {ar
              ? 'الحالة وتاريخ الإرسال والنص اللي كتبته. ملاحظات المراجعة الداخلية مش بتظهر هنا.'
              : 'The status, the date you sent it and the text you wrote. Internal review notes are not shown here.'}
          </p>
          <div className="supervisor-data-table-wrap">
            <table className="supervisor-data-table">
              <thead>
                <tr>
                  <th>{ar ? 'الجلسة' : 'Session'}</th>
                  <th>{ar ? 'الحالة' : 'Status'}</th>
                  <th>{ar ? 'أُرسل في' : 'Sent on'}</th>
                  <th>{ar ? 'نص العذر' : 'Your reason'}</th>
                </tr>
              </thead>
              <tbody>
                {excuses.map((excuse) => {
                  const session = rows.find((row) => row.id === excuse.attendanceId);
                  const sessionLabel = session
                    ? session.sessionNumber === null
                      ? ar
                        ? 'جلسة غير مجدولة'
                        : 'Unscheduled session'
                      : ar
                        ? `الجلسة ${session.sessionNumber}`
                        : `Session ${session.sessionNumber}`
                    : ar
                      ? 'جلسة محذوفة من السجل'
                      : 'Session no longer in the record';
                  return (
                    <tr key={excuse.id}>
                      <td>{sessionLabel}</td>
                      <td>
                        <span className={excuse.status === 'approved' ? 'supervisor-chip-approved' : 'supervisor-doc-tag'}>
                          {excuse.statusLabel ?? excuse.status}
                        </span>
                      </td>
                      <td>
                        {excuse.submittedAt
                          ? new Date(excuse.submittedAt).toLocaleDateString(ar ? 'ar-EG' : 'en-US')
                          : '—'}
                      </td>
                      <td style={{ maxWidth: 320, whiteSpace: 'normal' }}>{excuse.reason || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
