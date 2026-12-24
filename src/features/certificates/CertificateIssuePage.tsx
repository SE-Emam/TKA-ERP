// Issuing a certificate, from the assessment to the printed page.
//
// Owner-approved 2026-12-24, relayed by Rodaina. What this screen may and may
// not do is decided by the database, not here:
//   * the number is minted by public.issue_certificate, from the series, inside
//     the issuing transaction. The screen never sees or sends a number;
//   * an assessment appears here only when it is approved, final, at or above
//     the pass mark and carries a complete set of component scores for the
//     active evaluation scale (public.certificate_candidates);
//   * one certificate per student, course and level; a re-issue is a documented
//     replacement that keeps the original, and it needs a reason.
//
// The printed certificate is English only, because the certificate is English:
// the name is the name as printed, the level and the course are the academy's,
// and the signatory block carries the approved wording.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import logo from '../../assets/logo-blue-header.webp';
import { formatIssueDate, printableNameFrom } from './certificateIssue';
import './certificate-lookup.css';
import '../placement-test/placement-test.css';

interface Candidate {
  assessment_id: string;
  student_id: string;
  student_name: string;
  course_id: string;
  course_title: string;
  level_name: string;
  score: number;
  approved_at: string | null;
  certificate_id: string | null;
  certificate_number: string | null;
  certificate_status: string | null;
}

interface PrintableCertificate {
  certificate_number: string;
  printed_name: string;
  course_title: string;
  level_name: string;
  score: number;
  issued_at: string | null;
  status: string;
  replaced_by_number: string | null;
}

interface RowState {
  name: string;
  reason: string;
  busy: boolean;
  error: string | null;
  notice: string | null;
}

const EMPTY_ROW: RowState = { name: '', reason: '', busy: false, error: null, notice: null };

export function CertificateIssuePage() {
  const { t, locale } = useLocale();
  const isAr = locale === 'ar';

  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [printing, setPrinting] = useState<PrintableCertificate | null>(null);

  const load = useCallback(async () => {
    if (!supabase) {
      setError(t('خدمة المنصة غير متاحة حالياً.'));
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('certificate_candidates');
    if (rpcError) {
      setError(rpcError.message);
    } else {
      const list = (data ?? []) as Candidate[];
      setCandidates(list);
      setRows((current) => {
        const next = { ...current };
        for (const candidate of list) {
          const key = candidate.assessment_id;
          if (!next[key]) {
            next[key] = { ...EMPTY_ROW, name: printableNameFrom(candidate.student_name) };
          }
        }
        return next;
      });
    }
    setLoading(false);
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  function patchRow(key: string, patch: Partial<RowState>) {
    setRows((current) => ({ ...current, [key]: { ...(current[key] ?? EMPTY_ROW), ...patch } }));
  }

  async function showCertificate(number: string) {
    if (!supabase) return;
    const { data, error: rpcError } = await supabase.rpc('certificate_for_print', {
      p_certificate_number: number,
    });
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const row = Array.isArray(data) ? (data[0] as PrintableCertificate | undefined) : undefined;
    if (row) setPrinting(row);
  }

  async function issue(candidate: Candidate) {
    if (!supabase) return;
    const key = candidate.assessment_id;
    const state = rows[key] ?? EMPTY_ROW;
    const printedName = state.name.trim();
    if (printedName === '') {
      patchRow(key, { error: t('اكتب الاسم كما سيُطبع على الشهادة، بالحروف الإنجليزية.') });
      return;
    }

    patchRow(key, { busy: true, error: null, notice: null });
    const { data, error: rpcError } = await supabase.rpc('issue_certificate', {
      p_assessment_id: key,
      p_printed_name: printedName,
    });
    if (rpcError) {
      patchRow(key, { busy: false, error: rpcError.message });
      return;
    }
    const issued = Array.isArray(data) ? data[0] : data;
    const number = issued?.certificate_number ?? '';
    patchRow(key, { busy: false, notice: number });
    await load();
    if (number) await showCertificate(number);
  }

  async function reissue(candidate: Candidate) {
    if (!supabase || !candidate.certificate_id) return;
    const key = candidate.assessment_id;
    const state = rows[key] ?? EMPTY_ROW;
    const reason = state.reason.trim();
    if (reason === '') {
      patchRow(key, { error: t('سبب إعادة الإصدار مطلوب، ويُكتب في سجل التدقيق.') });
      return;
    }

    patchRow(key, { busy: true, error: null, notice: null });
    const { data, error: rpcError } = await supabase.rpc('reissue_certificate', {
      p_certificate_id: candidate.certificate_id,
      p_reason: reason,
      p_printed_name: state.name.trim() === '' ? null : state.name.trim(),
    });
    if (rpcError) {
      patchRow(key, { busy: false, error: rpcError.message });
      return;
    }
    const issued = Array.isArray(data) ? data[0] : data;
    const number = issued?.certificate_number ?? '';
    patchRow(key, { busy: false, notice: number, reason: '' });
    await load();
    if (number) await showCertificate(number);
  }

  if (printing) {
    return (
      <div className="pt-cert-page">
        <div className="pt-print-actions" style={{ display: 'flex', gap: 12, justifyContent: 'center', marginBottom: 16 }}>
          <button className="button button-blue" type="button" onClick={() => window.print()}>
            {t('اطبع الشهادة')}
          </button>
          <button className="button pt-ghost" type="button" onClick={() => setPrinting(null)}>
            {t('رجوع إلى القائمة')}
          </button>
        </div>

        <article className="pt-certificate" lang="en" dir="ltr">
          <header className="pt-cert-head">
            <img src={logo} alt="TKA Egypt" className="pt-cert-logo" />
            <p className="pt-cert-org">TKA Egypt</p>
          </header>

          <h1 className="pt-cert-title">Certificate of Completion</h1>
          <p className="pt-cert-lead">This certifies that</p>
          <p className="pt-cert-name">{printing.printed_name}</p>
          <p className="pt-cert-lead">has completed the requirements of</p>
          <p className="pt-cert-level-name">{printing.course_title}</p>
          <p className="pt-cert-level" dir="ltr">{printing.level_name}</p>

          <dl className="pt-cert-meta">
            <div>
              <dt>Certificate number</dt>
              <dd dir="ltr">{printing.certificate_number}</dd>
            </div>
            <div>
              <dt>Issued</dt>
              <dd>{formatIssueDate(printing.issued_at, 'en')}</dd>
            </div>
            <div>
              <dt>Total score</dt>
              <dd>{printing.score} / 100</dd>
            </div>
          </dl>

          <div className="pt-cert-sign">
            <div className="pt-cert-sign-line" />
            <p className="pt-cert-sign-name">Eng. Emam Abdullaziz</p>
            <p className="pt-cert-sign-role">Founder and Executive Director</p>
          </div>

          <footer className="pt-cert-foot">
            <p>
              This certificate is issued by TKA Egypt and can be checked on the academy
              website with the certificate number printed above.
            </p>
            <p dir="ltr" className="pt-cert-verify">
              tka-egypt.com/certificate/{printing.certificate_number}
            </p>
          </footer>
        </article>
      </div>
    );
  }

  return (
    <div className="admin-certificates-page" style={{ display: 'grid', gap: 24 }}>
      <article className="program-card admin-info-card">
        <p className="eyebrow eyebrow-blue">{t('وحدة إدارة الشهادات')}</p>
        <h3>{t('إصدار الشهادات المعتمدة')}</h3>
        <p>
          {t(
            'تُصدر الشهادة من تقييم معتمد ونهائي بدرجة 75 فأكثر، وبعد استكمال درجات كل مكونات التقييم. رقم الشهادة يتولّد تلقائياً من تسلسل الشهادات، ويستمر من آخر رقم مستخدم فعلياً.',
          )}
        </p>
      </article>

      <article className="program-card admin-info-card">
        <h3>{t('التقييمات المؤهلة للإصدار')}</h3>
        {loading && <StatusPanel kind="loading" message={t('جارٍ التحقق من التقييمات المؤهلة…')} />}
        {error && <StatusPanel kind="error" message={error} />}
        {!loading && !error && candidates.length === 0 && (
          <StatusPanel kind="empty" message={t('لا توجد تقييمات مؤهلة جديدة للإصدار حالياً.')} />
        )}

        {!loading && candidates.length > 0 && (
          <div className="admin-table-scroll" style={{ marginTop: 14 }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('الطالب')}</th>
                  <th>{t('المقرر')}</th>
                  <th>{t('المستوى')}</th>
                  <th>{t('الدرجة')}</th>
                  <th>{t('الاسم على الشهادة (إنجليزي)')}</th>
                  <th>{t('الحالة')}</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((candidate) => {
                  const key = candidate.assessment_id;
                  const state = rows[key] ?? EMPTY_ROW;
                  const issued = candidate.certificate_status === 'issued';
                  return (
                    <tr key={key}>
                      <td><strong>{candidate.student_name}</strong></td>
                      <td>{candidate.course_title}</td>
                      <td>{candidate.level_name}</td>
                      <td><strong>{candidate.score} / 100</strong></td>
                      <td>
                        <input
                          type="text"
                          value={state.name}
                          onChange={(e) => patchRow(key, { name: e.target.value, error: null, notice: null })}
                          disabled={state.busy}
                          placeholder="Ahmed Mohamed"
                          style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--line)', fontSize: 13, width: '100%' }}
                        />
                      </td>
                      <td style={{ display: 'grid', gap: 8 }}>
                        {issued ? (
                          <>
                            <span style={{ color: 'var(--success)', fontWeight: 700, fontSize: 12 }}>
                              {t('صادرة')} — <span dir="ltr">{candidate.certificate_number}</span>
                            </span>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="button button-light"
                                style={{ minHeight: 32, fontSize: 12 }}
                                onClick={() => showCertificate(candidate.certificate_number ?? '')}
                              >
                                {t('عرض وطباعة')}
                              </button>
                            </div>
                            <input
                              type="text"
                              value={state.reason}
                              onChange={(e) => patchRow(key, { reason: e.target.value, error: null })}
                              disabled={state.busy}
                              placeholder={t('سبب إعادة الإصدار')}
                              style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--line)', fontSize: 12 }}
                            />
                            <button
                              type="button"
                              className="button button-light"
                              style={{ minHeight: 32, fontSize: 12 }}
                              disabled={state.busy || state.reason.trim() === ''}
                              onClick={() => reissue(candidate)}
                            >
                              {t('إعادة إصدار')}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="button button-blue"
                            style={{ minHeight: 34, fontSize: 12 }}
                            disabled={state.busy}
                            onClick={() => issue(candidate)}
                          >
                            {state.busy ? t('جارٍ الإصدار…') : t('إصدار الشهادة')}
                          </button>
                        )}
                        {state.notice && (
                          <span style={{ color: 'var(--success)', fontSize: 12, fontWeight: 700 }}>
                            {t('رقم الشهادة')}: <span dir="ltr">{state.notice}</span>
                          </span>
                        )}
                        {state.error && (
                          <span style={{ color: 'var(--danger)', fontSize: 12 }}>{state.error}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </div>
  );
}
