import { useCallback, useEffect, useId, useState } from 'react';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useLocale } from '../../i18n/locale';
import {
  CONTACT_REQUEST_QUEUE_SELECT,
  CONTACT_REQUEST_STATUSES,
  countContactRequestsByStatus,
  filterContactRequests,
  formatContactRequestDate,
  mapContactRequestRow,
  type ContactRequestFilter,
  type ContactRequestQueueRow,
  type ContactRequestStatus,
} from '../../lib/contactRequest';
import { readContactRequestGate, type ContactRequestGate } from '../../lib/contactRequestGate';
import { supabase } from '../../lib/supabase/client';
import './contact-requests.css';

type Notice = { kind: 'success' | 'error'; message: string } | null;

/**
 * The staff queue for guardian contact requests.
 *
 * Reads public.contact_requests, which the policies open to an administrator or
 * an account holding an active admissions.review grant, and to nobody else. The
 * screen only moves a request through new -> contacted -> closed; it cannot
 * rewrite the contact details, delete a row, or open the intake gate. Opening
 * the gate stays a separate, approved decision.
 */
export function ContactRequestsQueue() {
  const { t, locale } = useLocale();
  const filterId = useId();

  const [rows, setRows] = useState<ContactRequestQueueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ContactRequestFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [gate, setGate] = useState<ContactRequestGate | 'checking'>('checking');

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      setError(t('الواجهة الخلفية غير موصولة؛ لا يمكن قراءة طلبات المكالمات.'));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data, error: queryError } = await supabase
        .from('contact_requests')
        .select(CONTACT_REQUEST_QUEUE_SELECT)
        .order('created_at', { ascending: false })
        .limit(200);
      if (queryError) throw queryError;
      const mapped = (data ?? [])
        .map(mapContactRequestRow)
        .filter((row): row is ContactRequestQueueRow => row !== null);
      setRows(mapped);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    readContactRequestGate().then((next) => {
      if (!cancelled) setGate(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function moveStatus(row: ContactRequestQueueRow, next: ContactRequestStatus) {
    if (!supabase) return;
    setBusyId(row.id);
    setNotice(null);
    try {
      const { error: updateError } = await supabase
        .from('contact_requests')
        .update({ status: next })
        .eq('id', row.id);
      if (updateError) throw updateError;
      setRows((previous) => previous.map((item) => (item.id === row.id ? { ...item, status: next } : item)));
      setNotice({ kind: 'success', message: t('تم تحديث حالة الطلب.') });
    } catch (err: unknown) {
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyId(null);
    }
  }

  const statusLabels: Record<ContactRequestStatus, string> = {
    new: t('جديد'),
    contacted: t('تم التواصل'),
    closed: t('مغلق'),
  };

  const counts = countContactRequestsByStatus(rows);
  const visibleRows = filterContactRequests(rows, filter);

  const gateLabel =
    gate === 'open'
      ? t('الاستمارة مفتوحة')
      : gate === 'closed'
        ? t('الاستمارة مغلقة')
        : gate === 'unavailable'
          ? t('تعذر التحقق من حالة الاستمارة')
          : t('جارٍ التحقق من حالة الاستمارة…');

  return (
    <div className="contact-requests-queue">
      <div className="admin-table-card">
        <div className="admin-table-toolbar">
          <label htmlFor={filterId}>
            {t('تصفية بالحالة')}
            <select
              id={filterId}
              value={filter}
              onChange={(event) => setFilter(event.target.value as ContactRequestFilter)}
            >
              <option value="all">{t('كل الطلبات')}</option>
              {CONTACT_REQUEST_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {statusLabels[status]}
                </option>
              ))}
            </select>
          </label>
          <span>
            {t('عدد الطلبات')}: {visibleRows.length} {t('من أصل')} {rows.length}
          </span>
        </div>

        <div className="contact-requests-summary">
          <span className={`contact-requests-gate is-${gate}`} data-state={gate}>
            {gateLabel}
          </span>
          <span>
            {statusLabels.new}: {counts.new} · {statusLabels.contacted}: {counts.contacted} ·{' '}
            {statusLabels.closed}: {counts.closed}
          </span>
          <button className="button-secondary" type="button" onClick={() => void load()} disabled={loading}>
            {t('تحديث')}
          </button>
        </div>

        {notice && <StatusPanel kind={notice.kind === 'error' ? 'error' : 'success'} message={notice.message} />}

        {loading ? (
          <div className="contact-requests-state">
            <StatusPanel kind="loading" message={t('جارٍ قراءة طلبات المكالمات…')} />
          </div>
        ) : error ? (
          <div className="contact-requests-state">
            <StatusPanel kind="error" message={error} />
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="contact-requests-state">
            <StatusPanel
              kind="empty"
              message={filter === 'all' ? t('لا توجد طلبات مكالمات بعد.') : t('لا توجد طلبات بهذه الحالة.')}
            />
          </div>
        ) : (
          <div className="admin-table-scroll" tabIndex={0} aria-label={t('طلبات المكالمات')}>
            <table className="admin-table">
              <caption>{t('طلبات المكالمات')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('التاريخ')}</th>
                  <th scope="col">{t('ولي الأمر')}</th>
                  <th scope="col">{t('رقم التواصل')}</th>
                  <th scope="col">{t('البرنامج')}</th>
                  <th scope="col">{t('الحالة')}</th>
                  <th scope="col">{t('الإجراء')}</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.id}>
                    <td>{formatContactRequestDate(row.createdAt, locale)}</td>
                    <td>{row.guardianName}</td>
                    <td>
                      <a className="contact-requests-phone" href={`tel:${row.phone}`} dir="ltr">
                        {row.phone}
                      </a>
                    </td>
                    <td>{row.programmeTitle ?? t('غير محدد')}</td>
                    <td>
                      <span className={`contact-requests-status is-${row.status}`}>{statusLabels[row.status]}</span>
                    </td>
                    <td>
                      <div className="contact-requests-actions">
                        {row.status === 'new' && (
                          <button
                            className="button-secondary"
                            type="button"
                            disabled={busyId === row.id}
                            onClick={() => void moveStatus(row, 'contacted')}
                          >
                            {t('تم التواصل')}
                          </button>
                        )}
                        {row.status !== 'closed' && (
                          <button
                            className="button-secondary"
                            type="button"
                            disabled={busyId === row.id}
                            onClick={() => void moveStatus(row, 'closed')}
                          >
                            {t('إغلاق الطلب')}
                          </button>
                        )}
                        {row.status === 'closed' && <span aria-hidden="true">—</span>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="contact-requests-note">
        {t(
          'الطلبات تُقرأ مباشرة من قاعدة البيانات، ولا يصل تنبيه تلقائي عند وصول طلب جديد. فتح الاستمارة للجمهور قرار منفصل غير متاح من هذه الشاشة.',
        )}
      </p>
    </div>
  );
}
