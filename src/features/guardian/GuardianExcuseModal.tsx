import type { RefObject } from 'react';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { IconX } from '../student/icons';
import type { GuardianAttendanceRow } from './guardianAttendanceMapping';
import { EXCUSE_MAX_LENGTH } from './guardianExcuseForm';

/**
 * The absence-excuse dialog (item 1b, 2026-12-21).
 *
 * It used to ask for a free date and a reason and then answer "the channel is
 * not connected", because nothing was stored. The excuse belongs to a session
 * the trainer already recorded as absent, so the dialog now picks one of those
 * sessions and nothing else: a guardian cannot excuse a date the academy has no
 * record for.
 *
 * One state at a time, and no state is borrowed from another: choosing a
 * session, sending, sent, refused, or not switched on. The success line says
 * the request is waiting for approval and promises no review time.
 */
export type GuardianExcusePhase = 'idle' | 'submitting' | 'success' | 'error' | 'unavailable';

interface GuardianExcuseModalProps {
  locale: 'ar' | 'en';
  dialogRef: RefObject<HTMLDivElement>;
  /** The linked student the request is for, already formatted for the header. */
  studentLabel: string;
  /** The student's recorded absences - the only sessions an excuse can name. */
  sessions: GuardianAttendanceRow[];
  selectedSessionId: string;
  onSelectSession: (attendanceId: string) => void;
  reason: string;
  onReasonChange: (reason: string) => void;
  phase: GuardianExcusePhase;
  message: string | null;
  onClose: () => void;
  onSubmit: () => void;
}

function sessionLabel(row: GuardianAttendanceRow, locale: 'ar' | 'en'): string {
  const ar = locale === 'ar';
  const session =
    row.sessionNumber === null
      ? ar
        ? 'جلسة غير مجدولة'
        : 'Unscheduled session'
      : ar
        ? `الجلسة ${row.sessionNumber}`
        : `Session ${row.sessionNumber}`;
  const date = row.date ? new Date(row.date).toLocaleDateString(ar ? 'ar-EG' : 'en-US') : null;
  const course = `${row.courseTitle} (${row.groupCode})`;
  return date ? `${session} • ${date} • ${course}` : `${session} • ${course}`;
}

export function GuardianExcuseModal({
  locale,
  dialogRef,
  studentLabel,
  sessions,
  selectedSessionId,
  onSelectSession,
  reason,
  onReasonChange,
  phase,
  message,
  onClose,
  onSubmit,
}: GuardianExcuseModalProps) {
  const ar = locale === 'ar';
  const sending = phase === 'submitting';
  const sent = phase === 'success';
  const reasonLength = reason.trim().length;

  return (
    <div className="supervisor-modal-overlay" onClick={onClose}>
      <div
        ref={dialogRef}
        className="supervisor-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={ar ? 'تقديم طلب عذر غياب رسمي' : 'Submit Absence Excuse'}
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 560 }}
      >
        <div className="supervisor-modal-header">
          <div>
            <h3 className="supervisor-modal-title">
              {ar ? 'تقديم طلب عذر غياب رسمي' : 'Submit Absence Excuse'}
            </h3>
            <p className="supervisor-modal-sub">{studentLabel}</p>
          </div>
          <button
            type="button"
            className="supervisor-btn-tool"
            onClick={onClose}
            aria-label={ar ? 'إغلاق' : 'Close'}
          >
            <IconX width={16} height={16} />
          </button>
        </div>

        {sessions.length === 0 ? (
          <div>
            <StatusPanel
              kind="empty"
              message={
                ar
                  ? 'مفيش غياب مسجل يحتاج عذر للطالب ده. لو الغياب مش ظاهر في السجل، كلّم الأكاديمية قبل ما تبعت عذر.'
                  : 'No recorded absence needs an excuse for this student. If an absence is missing from the record, contact the academy before sending one.'
              }
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                {ar ? 'إغلاق' : 'Close'}
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (sending || sent) return;
              onSubmit();
            }}
          >
            <div style={{ marginBottom: 16 }}>
              <label
                htmlFor="guardian-excuse-session"
                style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6, color: 'var(--ink)' }}
              >
                {ar ? 'الجلسة اللي حصل فيها الغياب *' : 'The session you are excusing *'}
              </label>
              <select
                id="guardian-excuse-session"
                required
                value={selectedSessionId}
                onChange={(e) => onSelectSession(e.target.value)}
                disabled={sending || sent}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--line)',
                  fontSize: 14,
                  background: '#ffffff',
                }}
              >
                {sessions.map((row) => (
                  <option key={row.id} value={row.id}>
                    {sessionLabel(row, locale)}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: 16 }}>
              <label
                htmlFor="guardian-excuse-reason"
                style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6, color: 'var(--ink)' }}
              >
                {ar ? 'سبب الغياب بالتفصيل *' : 'Reason for the absence *'}
              </label>
              <textarea
                id="guardian-excuse-reason"
                rows={4}
                required
                maxLength={EXCUSE_MAX_LENGTH}
                value={reason}
                onChange={(e) => onReasonChange(e.target.value)}
                disabled={sending || sent}
                placeholder={
                  ar
                    ? 'اكتب سبب الغياب في سطرين (عذر مرضي، التزام مدرسي، ظرف عائلي طارئ)…'
                    : 'Describe the reason in a couple of lines (illness, school commitment, family emergency)…'
                }
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--line)',
                  fontSize: 13,
                  lineHeight: 1.5,
                  fontFamily: 'inherit',
                  resize: 'vertical',
                }}
              />
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                {ar
                  ? `${reasonLength} من ${EXCUSE_MAX_LENGTH} حرف. التقارير الطبية والأوراق الرسمية تتبعت لمكتب الأكاديمية، مش من هنا.`
                  : `${reasonLength} of ${EXCUSE_MAX_LENGTH} characters. Medical reports and official papers go to the academy office, not through this form.`}
              </div>
            </div>

            <div
              style={{
                padding: '10px 14px',
                background: 'var(--paper)',
                borderRadius: 6,
                fontSize: 12,
                color: 'var(--muted)',
                marginBottom: 16,
              }}
            >
              {ar
                ? 'الطلب بيتحفظ باسمك ويتراجع من المشرف الأكاديمي. الغياب مش بيتحول لمعتذر إلا بعد الاعتماد.'
                : 'The request is saved in your name and reviewed by the academic supervisor. The absence does not become excused before that approval.'}
            </div>

            {phase === 'error' && message && <StatusPanel kind="error" message={message} />}
            {phase === 'unavailable' && message && <StatusPanel kind="empty" message={message} />}
            {sent && message && (
              <div style={{ marginBottom: 16 }}>
                <StatusPanel kind="success" message={message} />
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={sending}>
                {sent ? (ar ? 'إغلاق' : 'Close') : ar ? 'إلغاء' : 'Cancel'}
              </button>
              {!sent && (
                <button type="submit" className="btn btn-primary" disabled={sending || reasonLength === 0}>
                  {sending ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : ar ? 'إرسال الطلب' : 'Send the request'}
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
