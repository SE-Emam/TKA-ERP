import { Fragment } from 'react';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { IconCheckCircle, IconHourglass, IconX } from '../student/icons';
import { notificationDeliveryNotice, type QueueRead, type SupervisorExcuseRow } from './absenceExcuseReview';

export interface ExcuseNotice {
  kind: 'success' | 'error';
  message: string;
}

interface SupervisorExcuseListProps {
  locale: 'ar' | 'en';
  loading: boolean;
  read: QueueRead | null;
  notice: ExcuseNotice | null;
  openRowId: string | null;
  note: string;
  deciding: string | null;
  filter: 'submitted' | 'all';
  onFilter: (filter: 'submitted' | 'all') => void;
  onToggle: (excuseId: string) => void;
  onNote: (note: string) => void;
  onDecide: (row: SupervisorExcuseRow, decision: 'approved' | 'rejected') => void;
}

/**
 * The absence-excuse review list (owner decisions 1-3, 2026-12-22).
 *
 * Presentational on purpose: it draws the state it is given and never decides
 * anything itself, so the honest states can be rendered and asserted without a
 * database. The container owns the calls; the database owns the authority.
 */
export function SupervisorExcuseList({
  locale,
  loading,
  read,
  notice,
  openRowId,
  note,
  deciding,
  filter,
  onFilter,
  onToggle,
  onNote,
  onDecide,
}: SupervisorExcuseListProps) {
  const ar = locale === 'ar';

  const sessionLabel = (row: SupervisorExcuseRow) => {
    const session =
      row.sessionNumber === null
        ? ar
          ? 'جلسة غير مجدولة'
          : 'Unscheduled session'
        : ar
          ? `الجلسة ${row.sessionNumber}`
          : `Session ${row.sessionNumber}`;
    const date = row.lessonStartsAt
      ? new Date(row.lessonStartsAt).toLocaleDateString(ar ? 'ar-EG' : 'en-US')
      : null;
    return date ? `${session} • ${date}` : session;
  };
  const studentLabel = (row: SupervisorExcuseRow) =>
    row.studentName ?? `TKA-STU-${row.studentId.slice(0, 8).toUpperCase()}`;

  return (
    <div>
      <div className="supervisor-tab-header">
        <div>
          <h3 className="supervisor-tab-title">{ar ? 'مراجعة أعذار الغياب' : 'Absence Excuse Review'}</h3>
          <p className="supervisor-tab-desc">
            {ar
              ? 'طلبات الأعذار المقدمة من أولياء الأمور داخل نطاق صلاحيتك، مرتبة من الأقدم للأحدث.'
              : 'Excuse requests submitted by guardians inside your scope, oldest first.'}
          </p>
        </div>
      </div>

      <div className="supervisor-notice-honest" style={{ marginBottom: 20 }}>
        <IconHourglass width={20} height={20} style={{ color: 'var(--blue)' }} />
        <div>
          <strong>{ar ? 'قواعد الاعتماد:' : 'Decision rules:'}</strong>{' '}
          {ar
            ? 'الاعتماد بيتسجل على العذر نفسه، وسجل الحضور بيفضل زي ما المدرب سجله. الحد 3 أعذار معتمدة لكل طالب في المجموعة، والقرار نهائي مش بيتعاد من الشاشة دي.'
            : 'The decision is recorded on the excuse itself, and the attendance record stays as the trainer recorded it. The cap is three approved excuses per student per group, and a decision is final: it is not taken again from this screen.'}
        </div>
      </div>

      <div className="supervisor-notice-honest" style={{ marginBottom: 20 }}>
        <IconHourglass width={20} height={20} style={{ color: 'var(--blue)' }} />
        <div>{notificationDeliveryNotice(locale)}</div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {(['submitted', 'all'] as const).map((value) => (
          <button
            key={value}
            type="button"
            className={`supervisor-tab-button ${filter === value ? 'active' : ''}`}
            onClick={() => onFilter(value)}
          >
            {value === 'submitted' ? (ar ? 'بانتظار المراجعة' : 'Waiting for review') : ar ? 'الكل' : 'All'}
          </button>
        ))}
      </div>

      {notice && (
        <div style={{ marginBottom: 16 }}>
          <StatusPanel kind={notice.kind} message={notice.message} />
        </div>
      )}

      {loading && <StatusPanel kind="loading" message={ar ? 'جارٍ تحميل طلبات الأعذار…' : 'Loading excuse requests…'} />}

      {!loading && read && (read.state === 'error' || read.state === 'unavailable' || read.state === 'empty') && (
        <StatusPanel kind={read.state === 'error' ? 'error' : 'empty'} message={read.message ?? ''} />
      )}

      {!loading && read && read.state === 'ready' && (
        <div className="supervisor-data-table-wrap">
          <table className="supervisor-data-table">
            <thead>
              <tr>
                <th>{ar ? 'الطالب' : 'Student'}</th>
                <th>{ar ? 'المقرر والمجموعة' : 'Course & Group'}</th>
                <th>{ar ? 'الجلسة' : 'Session'}</th>
                <th>{ar ? 'سبب العذر' : 'Reason'}</th>
                <th>{ar ? 'أُرسل في' : 'Submitted'}</th>
                <th>{ar ? 'الحالة' : 'Status'}</th>
                <th>{ar ? 'القرار' : 'Decision'}</th>
              </tr>
            </thead>
            <tbody>
              {read.rows.map((row) => {
                const pending = row.status === 'submitted';
                const open = openRowId === row.excuseId;
                return (
                  <Fragment key={row.excuseId}>
                  <tr>
                    <td>
                      <strong>{studentLabel(row)}</strong>
                      {!row.studentName && (
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                          {ar ? 'الاسم مش متاح لصلاحيتك' : 'Name not available in your scope'}
                        </div>
                      )}
                    </td>
                    <td>
                      {row.courseTitle} ({row.groupCode})
                    </td>
                    <td>{sessionLabel(row)}</td>
                    <td style={{ maxWidth: 320, whiteSpace: 'normal' }}>{row.reason}</td>
                    <td>
                      {row.submittedAt ? new Date(row.submittedAt).toLocaleDateString(ar ? 'ar-EG' : 'en-US') : '—'}
                    </td>
                    <td>
                      <span className={row.status === 'approved' ? 'supervisor-chip-approved' : 'supervisor-doc-tag'}>
                        {row.statusLabel ?? row.status}
                      </span>
                    </td>
                    <td>
                      {pending ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => onToggle(row.excuseId)}
                          style={{ minHeight: 32, fontSize: 12, padding: '0 14px' }}
                        >
                          {open ? (ar ? 'إغلاق' : 'Close') : ar ? 'مراجعة' : 'Review'}
                        </button>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {row.reviewedAt ? new Date(row.reviewedAt).toLocaleDateString(ar ? 'ar-EG' : 'en-US') : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                  {open && pending && (
                    <tr>
                      <td colSpan={7} style={{ background: 'var(--paper)' }}>
                        <div style={{ display: 'grid', gap: 8, maxWidth: 720 }}>
                          <label
                            htmlFor={`excuse-note-${row.excuseId}`}
                            style={{ display: 'block', fontSize: 12, fontWeight: 700 }}
                          >
                            {ar ? 'ملاحظة داخلية (اختياري)' : 'Internal note (optional)'}
                          </label>
                          <textarea
                            id={`excuse-note-${row.excuseId}`}
                            rows={2}
                            value={note}
                            onChange={(e) => onNote(e.target.value)}
                            placeholder={
                              ar
                                ? 'ملاحظتك للمراجعة الداخلية، مش بتظهر لولي الأمر.'
                                : 'Your note stays internal and is not shown to the guardian.'
                            }
                            style={{
                              width: '100%',
                              padding: '8px 10px',
                              borderRadius: 6,
                              border: '1px solid var(--line)',
                              fontSize: 12,
                              fontFamily: 'inherit',
                            }}
                          />
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button
                              type="button"
                              className="btn btn-primary"
                              disabled={deciding !== null}
                              onClick={() => onDecide(row, 'approved')}
                              style={{ minHeight: 34, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                            >
                              <IconCheckCircle width={14} height={14} /> {ar ? 'اعتماد العذر' : 'Approve the excuse'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              disabled={deciding !== null}
                              onClick={() => onDecide(row, 'rejected')}
                              style={{ minHeight: 34, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                            >
                              <IconX width={14} height={14} /> {ar ? 'رفض العذر' : 'Reject the excuse'}
                            </button>
                          </div>
                          <p style={{ margin: 0, fontSize: 11, color: 'var(--muted)' }}>
                            {ar
                              ? 'الاعتماد بيتسجل على العذر فقط، وسجل الحضور ما بيتغيرش.'
                              : 'The decision is recorded on the excuse only; the attendance record does not change.'}
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
