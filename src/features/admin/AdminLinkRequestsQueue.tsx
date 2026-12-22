import { Fragment, useCallback, useEffect, useState } from 'react';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { humanMessage } from '../../lib/humanMessage';
import { IconCheckCircle, IconX } from '../student/icons';
import { decideLinkRequest, readLinkRequestQueue, resolveStudentCode } from './guardianLinkRequestsAdmin';
import {
  adminDecisionDoneMessage,
  type AdminLinkRequestRow,
  type AdminQueueRead,
} from './adminLinkRequestForm';

export interface AdminQueueNotice {
  kind: 'success' | 'error';
  message: string;
}

interface ListProps {
  locale: 'ar' | 'en';
  loading: boolean;
  read: AdminQueueRead | null;
  notice: AdminQueueNotice | null;
  openRowId: string | null;
  code: string;
  note: string;
  resolvedId: string | null;
  resolving: boolean;
  deciding: boolean;
  onOpen: (id: string) => void;
  onCode: (code: string) => void;
  onNote: (note: string) => void;
  onResolve: () => void;
  onDecide: (row: AdminLinkRequestRow, decision: 'approved' | 'rejected') => void;
}

/**
 * The administrator's additional-link queue (decision 10, on since 2026-12-22).
 *
 * Presentational: it draws the state it is given and calls back. The decision
 * itself is the database's: `approve_guardian_link_request` re-checks the
 * administrator role and the policy switch, and audits the step.
 */
export function AdminLinkRequestsList({
  locale,
  loading,
  read,
  notice,
  openRowId,
  code,
  note,
  resolvedId,
  resolving,
  deciding,
  onOpen,
  onCode,
  onNote,
  onResolve,
  onDecide,
}: ListProps) {
  const ar = locale === 'ar';

  return (
    <section style={{ marginTop: 24 }}>
      <h3 className="admin-card-title" style={{ marginBottom: 6 }}>
        {ar ? 'طلبات ربط طالب إضافي' : 'Additional student link requests'}
      </h3>
      <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
        {ar
          ? 'ولي الأمر بيطلب الربط باسم الطالب أو كوده، والإدارة هي اللي تحدد الطالب وتعتمد. كل خطوة بتتسجل في سجل التدقيق، ومفيش ربط بيتم تلقائيًا.'
          : 'The guardian asks by name or code; the administrator names the student and decides. Every step is audited, and no link is created automatically.'}
      </p>

      {notice && (
        <div style={{ marginBottom: 12 }}>
          <StatusPanel kind={notice.kind} message={notice.message} />
        </div>
      )}

      {loading && <StatusPanel kind="loading" message={ar ? 'جارٍ تحميل الطلبات…' : 'Loading requests…'} />}
      {!loading && read && read.state === 'unavailable' && <StatusPanel kind="empty" message={read.message ?? ''} />}
      {!loading && read && read.state === 'error' && <StatusPanel kind="error" message={read.message ?? ''} />}
      {!loading && read && read.state === 'empty' && <StatusPanel kind="empty" message={read.message ?? ''} />}

      {!loading && read && read.state === 'ready' && (
        <div className="supervisor-data-table-wrap" style={{ width: '100%', overflowX: 'auto' }}>
          <table className="supervisor-data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th>{ar ? 'ولي الأمر' : 'Guardian'}</th>
                <th>{ar ? 'المرجع اللي كتبه' : 'Reference given'}</th>
                <th>{ar ? 'أُرسل في' : 'Sent'}</th>
                <th>{ar ? 'الحالة' : 'Status'}</th>
                <th>{ar ? 'القرار' : 'Decision'}</th>
              </tr>
            </thead>
            <tbody>
              {read.rows.map((row) => {
                const pending = row.status === 'pending';
                const open = openRowId === row.id;
                return (
                  <Fragment key={row.id}>
                    <tr>
                      <td>
                        <strong>{row.guardianName || '—'}</strong>
                      </td>
                      <td style={{ maxWidth: 280, whiteSpace: 'normal' }}>{row.reference}</td>
                      <td>{row.requestedAt ? new Date(row.requestedAt).toLocaleDateString(ar ? 'ar-EG' : 'en-US') : '—'}</td>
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
                            onClick={() => onOpen(row.id)}
                            style={{ minHeight: 32, fontSize: 12, padding: '0 14px' }}
                          >
                            {open ? (ar ? 'إغلاق' : 'Close') : ar ? 'مراجعة' : 'Review'}
                          </button>
                        ) : (
                          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                            {row.decidedAt ? new Date(row.decidedAt).toLocaleDateString(ar ? 'ar-EG' : 'en-US') : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                    {open && pending && (
                      <tr>
                        <td colSpan={5} style={{ background: 'var(--surface, #fbfbfd)' }}>
                          <div style={{ maxWidth: 520 }}>
                            <label
                              htmlFor={`link-code-${row.id}`}
                              style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}
                            >
                              {ar ? 'كود الطالب (TKA-STU-…) أو أول 8 حروف' : 'Student code (TKA-STU-…) or its first 8 characters'}
                            </label>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <input
                                id={`link-code-${row.id}`}
                                type="text"
                                value={code}
                                onChange={(e) => onCode(e.target.value)}
                                style={{
                                  flex: 1,
                                  padding: '8px 10px',
                                  borderRadius: 6,
                                  border: '1px solid var(--line)',
                                  fontSize: 12,
                                }}
                              />
                              <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={resolving}
                                onClick={onResolve}
                                style={{ minHeight: 32, fontSize: 12 }}
                              >
                                {resolving ? (ar ? 'جارٍ البحث…' : 'Looking…') : ar ? 'تحديد الطالب' : 'Find the student'}
                              </button>
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>
                              {resolvedId
                                ? `${ar ? 'الطالب المحدد:' : 'Resolved student:'} ${resolvedId}`
                                : ar
                                  ? 'مفيش طالب محدد لحد الآن.'
                                  : 'No student resolved yet.'}
                            </div>
                            <label
                              htmlFor={`link-note-${row.id}`}
                              style={{ display: 'block', fontSize: 12, fontWeight: 700, margin: '10px 0 4px' }}
                            >
                              {ar ? 'ملاحظة داخلية (اختياري)' : 'Internal note (optional)'}
                            </label>
                            <textarea
                              id={`link-note-${row.id}`}
                              rows={2}
                              value={note}
                              onChange={(e) => onNote(e.target.value)}
                              style={{
                                width: '100%',
                                padding: '8px 10px',
                                borderRadius: 6,
                                border: '1px solid var(--line)',
                                fontSize: 12,
                                fontFamily: 'inherit',
                              }}
                            />
                            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={deciding || !resolvedId}
                                onClick={() => onDecide(row, 'approved')}
                                style={{ minHeight: 34, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                              >
                                <IconCheckCircle width={14} height={14} /> {ar ? 'اعتماد الربط' : 'Approve the link'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={deciding}
                                onClick={() => onDecide(row, 'rejected')}
                                style={{ minHeight: 34, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                              >
                                <IconX width={14} height={14} /> {ar ? 'رفض' : 'Reject'}
                              </button>
                            </div>
                            {!resolvedId && (
                              <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--muted)' }}>
                                {ar
                                  ? 'الاعتماد لازم طالب محدد: مفيش ربط بيتعمل على مرجع نصي.'
                                  : 'Approval needs a resolved student: no link is created from a text reference.'}
                              </p>
                            )}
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
    </section>
  );
}

/** The container: one read, one resolve, one decision. */
export function AdminLinkRequestsQueue({ locale }: { locale: 'ar' | 'en' }) {
  const [read, setRead] = useState<AdminQueueRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<AdminQueueNotice | null>(null);
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [resolvedId, setResolvedId] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await readLinkRequestQueue('pending', locale);
    setRead(result);
    setLoading(false);
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load, reloadToken]);

  async function resolve() {
    setResolving(true);
    setNotice(null);
    const result = await resolveStudentCode(code, locale);
    setResolving(false);
    setResolvedId(result.id);
    if (result.message) setNotice({ kind: 'error', message: result.message });
  }

  async function decide(row: AdminLinkRequestRow, decision: 'approved' | 'rejected') {
    setDeciding(true);
    setNotice(null);
    const result = await decideLinkRequest({
      requestId: row.id,
      studentId: decision === 'approved' ? resolvedId : null,
      decision,
      note,
      locale,
    });
    setDeciding(false);
    if (result.state === 'done') {
      setNotice({ kind: 'success', message: humanMessage(adminDecisionDoneMessage(decision, locale)) });
      setOpenRowId(null);
      setCode('');
      setNote('');
      setResolvedId(null);
      setReloadToken((token) => token + 1);
      return;
    }
    setNotice({ kind: 'error', message: result.message ?? '' });
  }

  return (
    <AdminLinkRequestsList
      locale={locale}
      loading={loading}
      read={read}
      notice={notice}
      openRowId={openRowId}
      code={code}
      note={note}
      resolvedId={resolvedId}
      resolving={resolving}
      deciding={deciding}
      onOpen={(id) => {
        setOpenRowId(openRowId === id ? null : id);
        setCode('');
        setNote('');
        setResolvedId(null);
        setNotice(null);
      }}
      onCode={setCode}
      onNote={setNote}
      onResolve={() => {
        void resolve();
      }}
      onDecide={(row, decision) => {
        void decide(row, decision);
      }}
    />
  );
}
