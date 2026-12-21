import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useModalTrap } from '../../hooks/useModalTrap';
import { IconFileText } from '../student/icons';
import { invalidateOverviewCounts } from '../admin/overviewCounts';

interface AdmissionRecord {
  id: string;
  applicant_user_id: string | null;
  kind: string;
  course_id: string | null;
  status: string;
  created_at: string;
  rejection_reason_code?: string | null;
  course?: { id: string; title: string } | null;
}

interface GroupRecord {
  id: string;
  code: string;
  level_name: string;
  course_id: string;
}

export function AdmissionsActionManager({ title }: { title?: string }) {
  const { t, locale } = useLocale();
  const [admissions, setAdmissions] = useState<AdmissionRecord[]>([]);
  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Modals state
  const [enrollModalAdm, setEnrollModalAdm] = useState<AdmissionRecord | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [rejectModalAdm, setRejectModalAdm] = useState<AdmissionRecord | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('academic_criteria_not_met');
  const [correctionModalAdm, setCorrectionModalAdm] = useState<AdmissionRecord | null>(null);
  // Applicant details come from the admissions-read function: the register holds
  // only a sealed blob, so the browser never decrypts anything itself.
  const [applicantFor, setApplicantFor] = useState<AdmissionRecord | null>(null);
  const [applicant, setApplicant] = useState<Record<string, string> | null>(null);
  const [applicantKeyVersion, setApplicantKeyVersion] = useState<number | null>(null);
  const [applicantBusy, setApplicantBusy] = useState(false);
  const [applicantError, setApplicantError] = useState<string | null>(null);
  const [correctionNotes, setCorrectionNotes] = useState<string>('');

  // WP-5 modal accessibility (Escape close, focus trap, focus return)
  const enrollModal = useModalTrap(Boolean(enrollModalAdm), () => setEnrollModalAdm(null));
  const rejectModal = useModalTrap(Boolean(rejectModalAdm), () => setRejectModalAdm(null));
  const correctionModal = useModalTrap(Boolean(correctionModalAdm), () => setCorrectionModalAdm(null));

  async function loadData() {
    if (!supabase) return;
    setLoading(true);
    setError(null);
    try {
      const [admRes, grpRes] = await Promise.all([
        supabase
          .from('admissions')
          .select('id, applicant_user_id, kind, course_id, status, rejection_reason_code, created_at, course:courses(id, title)')
          .order('created_at', { ascending: false }),
        supabase
          .from('groups')
          .select('id, code, level_name, course_id')
          .in('status', ['open', 'in_progress']),
      ]);

      if (admRes.error) throw admRes.error;
      if (grpRes.error) throw grpRes.error;

      const parsedAdmissions: AdmissionRecord[] = (admRes.data ?? []).map((a: any) => ({
        id: a.id,
        applicant_user_id: a.applicant_user_id,
        kind: a.kind,
        course_id: a.course_id,
        status: a.status,
        rejection_reason_code: a.rejection_reason_code,
        created_at: a.created_at,
        course: Array.isArray(a.course) ? a.course[0] : a.course,
      }));
      setAdmissions(parsedAdmissions);
      setGroups(grpRes.data ?? []);
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  // 1. Approve & Enroll
  function openEnrollModal(admission: AdmissionRecord) {
    setEnrollModalAdm(admission);
    const matching = groups.filter((g) => !admission.course_id || g.course_id === admission.course_id);
    setSelectedGroupId(matching.length > 0 ? matching[0].id : (groups[0]?.id || ''));
  }

  async function handleConfirmApproveAndEnroll() {
    if (!supabase || !enrollModalAdm) return;
    if (!selectedGroupId) {
      setActionNotice({
        kind: 'error',
        message: locale === 'ar' ? 'يرجى اختيار مجموعة دراسية لتسكين الطالب بها.' : 'Please select a study group for placement.',
      });
      return;
    }

    setProcessingId(enrollModalAdm.id);
    setActionNotice(null);

    try {
      if (enrollModalAdm.applicant_user_id) {
        // An application that already has an account: the database function
        // approves, grants the student role and enrols in one transaction.
        const { error: rpcErr } = await supabase.rpc('approve_and_enroll_admission', {
          p_admission_id: enrollModalAdm.id,
          p_group_id: selectedGroupId,
        });

        if (rpcErr) {
          // Do not silently downgrade to a placement-less approval: surface the
          // real error so the operator can fix the group/course mismatch.
          throw rpcErr;
        }
      } else {
        // A public application has no account. The function invites the email on
        // the application, binds the account, grants the student role and enrols,
        // and it is the only place that can read the email: it is sealed.
        const { data, error: fnErr } = await supabase.functions.invoke('admission-approve', {
          body: { admissionId: enrollModalAdm.id, groupId: selectedGroupId },
          headers: { 'x-locale': locale },
        });
        if (fnErr) {
          let serverMessage: string | null = null;
          try {
            const context = (fnErr as { context?: { json?: () => Promise<unknown> } }).context;
            if (context && typeof context.json === 'function') {
              const parsed = (await context.json()) as { message?: unknown };
              if (typeof parsed?.message === 'string') serverMessage = parsed.message;
            }
          } catch {
            serverMessage = null;
          }
          throw new Error(serverMessage ?? fnErr.message);
        }
        if (!(data as { enrollmentId?: string } | null)?.enrollmentId) {
          throw new Error(
            locale === 'ar'
              ? 'تعذّر اعتماد الطلب. راجع المجموعة المختارة وحاول مرة أخرى.'
              : 'The application could not be approved. Check the selected group and try again.',
          );
        }
      }

      invalidateOverviewCounts();
      setActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم اعتماد طلب القبول (${enrollModalAdm.id.slice(0, 8)}) وتسكين الطالب بنجاح.`
            : `Admission (${enrollModalAdm.id.slice(0, 8)}) approved and student enrolled successfully.`,
      });
      setEnrollModalAdm(null);
      await loadData();
    } catch (e: any) {
      setActionNotice({
        kind: 'error',
        message: e?.message || (locale === 'ar' ? 'فشلت معالجة قبول وتسكين الطلب.' : 'Failed to process admission approval.'),
      });
    } finally {
      setProcessingId(null);
    }
  }

  // 2. Reject
  function openRejectModal(admission: AdmissionRecord) {
    setRejectModalAdm(admission);
    setRejectReason('academic_criteria_not_met');
  }

  async function handleConfirmReject() {
    if (!supabase || !rejectModalAdm) return;
    setProcessingId(rejectModalAdm.id);
    setActionNotice(null);

    try {
      const { error: rpcErr } = await supabase.rpc('approve_admission', {
        p_admission_id: rejectModalAdm.id,
        p_decision: 'rejected',
        p_reason_code: rejectReason,
      });

      if (rpcErr) throw rpcErr;

      setActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم رفض الطلب (${rejectModalAdm.id.slice(0, 8)}) وتحديث الحالة بنجاح.`
            : `Admission (${rejectModalAdm.id.slice(0, 8)}) rejected successfully.`,
      });
      setRejectModalAdm(null);
      await loadData();
    } catch (e: any) {
      setActionNotice({
        kind: 'error',
        message: e?.message || (locale === 'ar' ? 'فشل رفض الطلب.' : 'Failed to reject admission.'),
      });
    } finally {
      setProcessingId(null);
    }
  }

  // 3. Request Correction
  function openCorrectionModal(admission: AdmissionRecord) {
    setCorrectionModalAdm(admission);
    setCorrectionNotes(
      locale === 'ar'
        ? 'يرجى مراجعة وتحديث مستندات التحقق أو بيانات الاتصال لاستكمال القبول.'
        : 'Please update required documents or contact details to proceed.',
    );
  }

  async function handleConfirmCorrection() {
    if (!supabase || !correctionModalAdm) return;
    setProcessingId(correctionModalAdm.id);
    setActionNotice(null);

    try {
      const { error: rpcErr } = await supabase.rpc('request_admission_correction', {
        p_admission_id: correctionModalAdm.id,
        p_notes: correctionNotes,
      });

      if (rpcErr) throw rpcErr;

      setActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم تسجيل طلب التصحيح وإشعار مقدم الطلب (${correctionModalAdm.id.slice(0, 8)}) مع تمديد 7 أيام.`
            : `Correction requested for applicant (${correctionModalAdm.id.slice(0, 8)}) with 7 days extension.`,
      });
      setCorrectionModalAdm(null);
      await loadData();
    } catch (e: any) {
      setActionNotice({
        kind: 'error',
        message: e?.message || (locale === 'ar' ? 'فشل طلب التصحيح.' : 'Failed to request correction.'),
      });
    } finally {
      setProcessingId(null);
    }
  }

  async function openApplicantDetails(adm: AdmissionRecord) {
    setApplicantFor(adm);
    setApplicant(null);
    setApplicantKeyVersion(null);
    setApplicantError(null);
    setApplicantBusy(true);
    try {
      if (!supabase) {
        setApplicantError(
          locale === 'ar' ? 'خدمة عرض البيانات مش متاحة دلوقتي.' : 'The details service is not available right now.',
        );
        return;
      }
      const { data, error } = await supabase.functions.invoke('admissions-read', {
        body: { admissionId: adm.id },
        headers: { 'x-locale': locale },
      });
      if (error) {
        let serverMessage: string | null = null;
        try {
          const context = (error as { context?: { json?: () => Promise<unknown> } }).context;
          if (context && typeof context.json === 'function') {
            const parsed = (await context.json()) as { message?: unknown };
            if (typeof parsed?.message === 'string') serverMessage = parsed.message;
          }
        } catch {
          serverMessage = null;
        }
        setApplicantError(
          serverMessage ??
            (locale === 'ar'
              ? 'تعذر عرض بيانات مقدم الطلب.'
              : 'The applicant details could not be shown.'),
        );
        return;
      }
      const payload = data as { admission?: { applicant?: Record<string, string>; keyVersion?: number } } | null;
      setApplicant(payload?.admission?.applicant ?? null);
      setApplicantKeyVersion(payload?.admission?.keyVersion ?? null);
    } catch {
      setApplicantError(
        locale === 'ar' ? 'تعذر عرض بيانات مقدم الطلب.' : 'The applicant details could not be shown.',
      );
    } finally {
      setApplicantBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {/* Toast Notification */}
      {actionNotice && (
        <div
          role={actionNotice.kind === 'error' ? 'alert' : 'status'}
          style={{
            padding: '14px 18px',
            borderRadius: 8,
            background: actionNotice.kind === 'error' ? '#fdf2f2' : '#f3faf7',
            border: `1px solid ${actionNotice.kind === 'error' ? '#f8b4b4' : '#84e1bc'}`,
            color: actionNotice.kind === 'error' ? 'var(--danger)' : 'var(--success)',
            fontSize: 13,
            fontWeight: 700,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{actionNotice.message}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: 16, color: 'inherit' }}
            aria-label={t('إغلاق')}
          >
            ×
          </button>
        </div>
      )}

      {error && <StatusPanel kind="error" message={error} />}

      <div className="admin-table-card">
        <div className="admin-table-toolbar" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <strong>{title || t('طلبات القبول والتسكين الأكاديمي')}</strong>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted)' }}>
              {t('مراجعة الطلبات وتسكين المجموعات عبر إجراءات الخادم المعتمدة.')}
            </p>
          </div>
          <button
            type="button"
            className="button button-light"
            onClick={loadData}
            disabled={loading}
            style={{ fontSize: 11, minHeight: 32, padding: '0 14px' }}
          >
            {loading ? t('جارٍ التحميل…') : t('تحديث القائمة ⟳')}
          </button>
        </div>

        <div className="admin-table-scroll" role="region" aria-label={t('طلبات القبول')} tabIndex={0}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>{t('رقم الطلب')}</th>
                <th>{t('المقرر المطلوب')}</th>
                <th>{t('الحالة')}</th>
                <th>{t('تاريخ التقديم')}</th>
                <th style={{ textAlign: 'center' }}>{t('الإجراءات المتاحة')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1, 2, 3].map((idx) => (
                  <tr key={`adm-sk-${idx}`} className="table-skeleton-row">
                    <td colSpan={5}>
                      <div className="table-skeleton-bar" style={{ width: '85%' }} />
                    </td>
                  </tr>
                ))
              ) : admissions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="table-empty-cell">
                    <span className="table-empty-icon" aria-hidden="true">
                      <IconFileText width={36} height={36} style={{ color: 'var(--muted)' }} />
                    </span>
                    <p className="table-empty-title">{t('لا توجد طلبات قبول معلقة حالياً')}</p>
                  </td>
                </tr>
              ) : (
                admissions.map((adm) => {
                  const isPending = adm.status === 'pending';
                  const isBusy = processingId === adm.id;

                  return (
                    <tr key={adm.id}>
                      <td>
                        <code style={{ fontSize: 12, fontWeight: 700 }}>{adm.id.slice(0, 8)}</code>
                      </td>
                      <td>
                        <strong>{adm.course?.title || t('طلب عام')}</strong>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>{adm.kind === 'student_course' ? (locale === 'ar' ? 'التحاق طالب' : 'Student enrollment') : adm.kind === 'trainer_application' ? (locale === 'ar' ? 'طلب انضمام مدرب' : 'Trainer application') : (locale === 'ar' ? 'طلب' : 'Request')}</div>
                      </td>
                      <td>
                        <span
                          className={
                            adm.status === 'approved'
                              ? 'badge-success'
                              : adm.status === 'rejected'
                                ? 'badge-danger'
                                : 'badge-warn'
                          }
                        >
                          {adm.status === 'approved'
                            ? (locale === 'ar' ? 'مقبول ومسكن' : 'Approved')
                            : adm.status === 'rejected'
                              ? (locale === 'ar' ? 'مرفوض' : 'Rejected')
                              : (locale === 'ar' ? 'بانتظار المراجعة' : 'Pending')}
                        </span>
                        {adm.rejection_reason_code && (
                          <div style={{ fontSize: 10, color: 'var(--danger)', marginTop: 2 }}>
                            {adm.rejection_reason_code}
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {adm.created_at ? new Date(adm.created_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—'}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center', marginBottom: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openApplicantDetails(adm)}
                            disabled={applicantBusy}
                          >
                            {locale === 'ar' ? 'بيانات مقدم الطلب' : 'Applicant details'}
                          </button>
                        </div>
                        {isPending ? (
                          <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => openEnrollModal(adm)}
                              disabled={isBusy}
                            >
                              {locale === 'ar' ? 'قبول وتسكين' : 'Approve & Enroll'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openCorrectionModal(adm)}
                              disabled={isBusy}
                            >
                              {locale === 'ar' ? 'طلب تصحيح' : 'Correction'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => openRejectModal(adm)}
                              disabled={isBusy}
                            >
                              {locale === 'ar' ? 'رفض' : 'Reject'}
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                            {locale === 'ar' ? 'تم اتخاذ القرار' : 'Resolved'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal 1: Approve & Enroll */}
      {enrollModalAdm && (
        <div
          ref={enrollModal.dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('قبول وتسكين الطالب')}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: 16,
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 12,
              padding: 24,
              maxWidth: 480,
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
            }}
          >
            <h3 style={{ margin: '0 0 12px', fontSize: 18 }}>{t('قبول وتسكين الطالب')}</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--muted)' }}>
              {t('اختر المجموعة الدراسية المناسبة لتسكين الطالب بها واعتماد القبول.')}
            </p>

            <div style={{ background: 'var(--paper)', padding: 12, borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
              <div><strong>{t('رقم الطلب:')}</strong> {enrollModalAdm.id}</div>
              <div><strong>{t('المقرر المطلوب:')}</strong> {enrollModalAdm.course?.title || t('عام')}</div>
            </div>

            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700, marginBottom: 20 }}>
              <span>{t('المجموعة الدراسية:')}</span>
              <select
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 13 }}
              >
                {groups
                  .filter((g) => !enrollModalAdm.course_id || g.course_id === enrollModalAdm.course_id)
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.code} — {g.level_name}
                    </option>
                  ))}
                {groups.filter((g) => !enrollModalAdm.course_id || g.course_id === enrollModalAdm.course_id).length === 0 && (
                  <option value="">{t('لا توجد مجموعات مفتوحة لهذا الكورس')}</option>
                )}
              </select>
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setEnrollModalAdm(null)}
                disabled={processingId !== null}
              >
                {t('إلغاء')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmApproveAndEnroll}
                disabled={processingId !== null || !selectedGroupId}
              >
                {processingId ? t('جارٍ التسكين…') : t('تأكيد القبول والتسكين')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Reject Admission */}
      {rejectModalAdm && (
        <div
          ref={rejectModal.dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('رفض طلب القبول')}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: 16,
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 12,
              padding: 24,
              maxWidth: 480,
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
            }}
          >
            <h3 style={{ margin: '0 0 12px', fontSize: 18, color: 'var(--danger)' }}>{t('رفض طلب القبول')}</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--muted)' }}>
              {t('تنبيه: سيتم رفض طلب القبول وتسجيل سبب الرفض في سجل التدقيق.')}
            </p>

            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700, marginBottom: 20 }}>
              <span>{t('سبب الرفض المعتمد:')}</span>
              <select
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 13 }}
              >
                <option value="academic_criteria_not_met">{t('عدم استيفاء المعايير الأكاديمية')}</option>
                <option value="age_mismatch">{t('عدم ملاءمة الفئة العمرية للكورس')}</option>
                <option value="capacity_full">{t('اكتمال الطاقة الاستيعابية للمجموعات')}</option>
                <option value="prerequisites_missing">{t('نقص المتطلبات السابقة للكورس')}</option>
                <option value="duplicate_application">{t('طلب تقديم مكرر')}</option>
                <option value="other">{t('سبب تنظيمي آخر')}</option>
              </select>
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setRejectModalAdm(null)}
                disabled={processingId !== null}
              >
                {t('إلغاء')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmReject}
                disabled={processingId !== null}
              >
                {processingId ? t('جارٍ التنفيذ…') : t('تأكيد رفض الطلب')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Request Correction */}
      {correctionModalAdm && (
        <div
          ref={correctionModal.dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('طلب تصحيح / استكمال بيانات')}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: 16,
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 12,
              padding: 24,
              maxWidth: 480,
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
            }}
          >
            <h3 style={{ margin: '0 0 12px', fontSize: 18 }}>{t('طلب تصحيح / استكمال بيانات')}</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--muted)' }}>
              {t('إرسال ملاحظات التصحيح لمقدم الطلب مع منحه مهلة 7 أيام لاستكمال البيانات المطلوبة.')}
            </p>

            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700, marginBottom: 20 }}>
              <span>{t('الملاحظات والبيانات المطلوبة:')}</span>
              <textarea
                value={correctionNotes}
                onChange={(e) => setCorrectionNotes(e.target.value)}
                rows={4}
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--line)',
                  fontSize: 13,
                  resize: 'vertical',
                }}
              />
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCorrectionModalAdm(null)}
                disabled={processingId !== null}
              >
                {t('إلغاء')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmCorrection}
                disabled={processingId !== null || !correctionNotes.trim()}
              >
                {processingId ? t('جارٍ الإرسال…') : t('إرسال طلب التصحيح')}
              </button>
            </div>
          </div>
        </div>
      )}

      {applicantFor && (
        <div className="admin-table-card" style={{ marginTop: 16, padding: '20px 22px' }}>
          <div className="admin-table-toolbar" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <strong>{locale === 'ar' ? 'بيانات مقدم الطلب' : 'Applicant details'}</strong>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                <code style={{ fontSize: 12 }}>{applicantFor.id.slice(0, 8)}</code>
                {applicantKeyVersion !== null && (
                  <span> · {locale === 'ar' ? 'إصدار مفتاح التشفير' : 'key version'} {applicantKeyVersion}</span>
                )}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setApplicantFor(null);
                setApplicant(null);
                setApplicantKeyVersion(null);
                setApplicantError(null);
              }}
            >
              {t('إغلاق')}
            </button>
          </div>

          {applicantBusy && (
            <p className="form-message" role="status">
              {locale === 'ar' ? 'بنجهز البيانات…' : 'Preparing the details…'}
            </p>
          )}

          {applicantError && !applicantBusy && <StatusPanel kind="error" message={applicantError} />}

          {applicant && !applicantBusy && (
            <div className="admin-table-scroll" role="region" aria-label={locale === 'ar' ? 'بيانات مقدم الطلب' : 'Applicant details'} tabIndex={0}>
              <table className="admin-table">
                <tbody>
                  {([
                    ['studentName', locale === 'ar' ? 'اسم الطالب' : 'Student name'],
                    ['studentNameAr', locale === 'ar' ? 'اسم الطالب بالعربية' : 'Student name (Arabic)'],
                    ['dateOfBirth', locale === 'ar' ? 'تاريخ الميلاد' : 'Date of birth'],
                    ['country', locale === 'ar' ? 'الدولة' : 'Country'],
                    ['guardianPhone', locale === 'ar' ? 'هاتف ولي الأمر' : 'Guardian phone'],
                    ['whatsapp', locale === 'ar' ? 'واتساب' : 'WhatsApp'],
                    ['email', locale === 'ar' ? 'البريد الإلكتروني' : 'Email'],
                    ['address', locale === 'ar' ? 'العنوان' : 'Address'],
                    ['nationalId', locale === 'ar' ? 'الرقم القومي' : 'National ID'],
                    ['courseId', locale === 'ar' ? 'البرنامج' : 'Programme'],
                  ] as [string, string][]).map(([field, label]) => (
                    <tr key={field}>
                      <th scope="row" style={{ textAlign: 'start', fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                        {label}
                      </th>
                      <td
                        style={{ fontSize: 13, wordBreak: 'break-word', overflowWrap: 'anywhere' }}
                        dir={field === 'nationalId' || field === 'guardianPhone' || field === 'whatsapp' ? 'ltr' : undefined}
                      >
                        {field === 'courseId'
                          ? applicantFor.course?.title || (applicant[field] ? applicant[field].slice(0, 8) : '—')
                          : applicant[field] || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="form-footnote" style={{ marginTop: 12 }}>
            {locale === 'ar'
              ? 'كل عرض لبيانات مقدم الطلب بيتسجل في سجل التدقيق باسم الحساب ووقت العرض.'
              : 'Every view of applicant details is recorded in the audit log with the account and the time.'}
          </p>
        </div>
      )}
    </div>
  );
}
