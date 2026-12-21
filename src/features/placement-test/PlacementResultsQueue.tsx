// The staff queue for placement tests.
//
// Reads public.placement_attempts, which the policies open to an administrator
// and to nobody else, and moves a lead through new -> contacted -> closed. It
// cannot rewrite the contact details, delete a row or re-score a test: the score
// is written once by the edge function when the attempt completes.
import { useCallback, useEffect, useId, useState } from 'react';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useLocale } from '../../i18n/locale';
import { supabase } from '../../lib/supabase/client';
import { LEVEL_NAMES, type AchievedBand } from './placementTestApi';
// The queue's own rules (.pt-queue-*) live in this stylesheet, and only the public
// placement pages imported it, so on the admin route none of them applied: the
// sub-line was not a block and the cells had no spacing or wrapping (D6a, and the
// real cause behind D4).
import './placement-test.css';

type LeadStatus = 'new' | 'contacted' | 'closed';

interface QueueRow {
  id: string;
  createdAt: string;
  name: string;
  age: number;
  ageBand: string;
  phone: string;
  email: string;
  score: number | null;
  achieved: AchievedBand | null;
  startLevel: number | null;
  leadStatus: LeadStatus;
  certificateCode: string | null;
}

const SELECT =
  'id,created_at,full_name,age,age_band,phone,email,score_percent,achieved_band,start_level,lead_status,placement_certificates(code)';

function mapRow(raw: Record<string, unknown>): QueueRow {
  const certificate = raw.placement_certificates as { code: string } | { code: string }[] | null;
  const code = Array.isArray(certificate) ? certificate[0]?.code : certificate?.code;
  return {
    id: String(raw.id),
    createdAt: String(raw.created_at ?? ''),
    name: String(raw.full_name ?? ''),
    age: Number(raw.age ?? 0),
    ageBand: String(raw.age_band ?? ''),
    phone: String(raw.phone ?? ''),
    email: String(raw.email ?? ''),
    score: raw.score_percent === null || raw.score_percent === undefined ? null : Number(raw.score_percent),
    achieved: (raw.achieved_band as AchievedBand | null) ?? null,
    startLevel: raw.start_level === null || raw.start_level === undefined ? null : Number(raw.start_level),
    leadStatus: (raw.lead_status as LeadStatus) ?? 'new',
    certificateCode: code ?? null,
  };
}

export function PlacementResultsQueue() {
  const { t, locale } = useLocale();
  const isAr = locale === 'ar';
  const filterId = useId();
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | LeadStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      setError(t('الخدمة غير متاحة حاليًا؛ لا يمكن قراءة نتائج الاختبار.'));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data, error: queryError } = await supabase
        .from('placement_attempts')
        .select(SELECT)
        .order('created_at', { ascending: false })
        .limit(200);
      if (queryError) throw queryError;
      setRows((data ?? []).map((row) => mapRow(row as Record<string, unknown>)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function moveLead(row: QueueRow, next: LeadStatus) {
    if (!supabase) return;
    setBusyId(row.id);
    try {
      const { error: updateError } = await supabase
        .from('placement_attempts')
        .update({ lead_status: next })
        .eq('id', row.id);
      if (updateError) throw updateError;
      setRows((previous) => previous.map((item) => (item.id === row.id ? { ...item, leadStatus: next } : item)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  const statusLabels: Record<LeadStatus, string> = {
    new: t('جديد'),
    contacted: t('تم التواصل'),
    closed: t('مغلق'),
  };

  const visible = filter === 'all' ? rows : rows.filter((row) => row.leadStatus === filter);
  const dateFormat = new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="pt-queue">
      <div className="admin-table-card">
        <div className="admin-table-toolbar">
          <label htmlFor={filterId}>
            {t('تصفية بالحالة')}
            <select id={filterId} value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
              <option value="all">{t('كل النتائج')}</option>
              <option value="new">{statusLabels.new}</option>
              <option value="contacted">{statusLabels.contacted}</option>
              <option value="closed">{statusLabels.closed}</option>
            </select>
          </label>
          <button type="button" className="button pt-ghost" onClick={() => void load()} disabled={loading}>
            {loading ? t('جارٍ التحديث…') : t('تحديث')}
          </button>
        </div>

        {error && (
          <div className="pt-queue-message">
            <StatusPanel kind="error" message={error} />
          </div>
        )}

        {loading && !rows.length ? (
          <div className="pt-queue-message">
            <StatusPanel kind="loading" message={t('جارٍ تحميل نتائج الاختبار…')} />
          </div>
        ) : visible.length === 0 ? (
          <div className="pt-queue-message">
            <StatusPanel kind="empty" message={t('لا توجد نتائج اختبار مسجّلة بعد.')} />
          </div>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('التاريخ')}</th>
                  <th>{t('الاسم')}</th>
                  <th>{t('العمر')}</th>
                  <th>{t('النتيجة')}</th>
                  <th>{t('المستوى')}</th>
                  <th>{t('الشهادة')}</th>
                  <th>{t('التواصل')}</th>
                  <th>{t('الحالة')}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id}>
                    <td>{row.createdAt ? dateFormat.format(new Date(row.createdAt)) : '—'}</td>
                    <td>{row.name}</td>
                    <td dir="ltr">{row.age}</td>
                    <td dir="ltr">{row.score === null ? '—' : `${row.score}%`}</td>
                    <td>
                      {row.achieved
                        ? row.achieved === 'pre-a1'
                          ? t('تأسيس')
                          : `${row.achieved} · ${LEVEL_NAMES[row.achieved][isAr ? 'ar' : 'en']}`
                        : '—'}
                      {/* A block, not an inline span: rendered inline the phrase ran
                          straight into the level name ("تأسيسstarts at level 1"), in
                          both languages, because the sub-line had no separator and no
                          line break of its own (D4). */}
                      {row.startLevel ? (
                        <div className="pt-queue-sub">{isAr ? `يبدأ من المستوى ${row.startLevel}` : `starts at level ${row.startLevel}`}</div>
                      ) : null}
                    </td>
                    <td dir="ltr">{row.certificateCode ?? '—'}</td>
                    <td>
                      <a href={`tel:${row.phone}`} dir="ltr">
                        {row.phone}
                      </a>
                      <span className="pt-queue-sub" dir="ltr">
                        {row.email}
                      </span>
                    </td>
                    <td>
                      <div className="pt-queue-actions">
                        {(['new', 'contacted', 'closed'] as LeadStatus[]).map((status) => (
                          <button
                            key={status}
                            type="button"
                            className={`pt-queue-chip${row.leadStatus === status ? ' is-active' : ''}`}
                            onClick={() => void moveLead(row, status)}
                            disabled={busyId === row.id || row.leadStatus === status}
                          >
                            {statusLabels[status]}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
