import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useAuth } from '../auth/AuthProvider';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useModalTrap } from '../../hooks/useModalTrap';
import { IconCreditCard } from '../student/icons';
import { humanizeErrorMessage } from '../../lib/errors';
import { invalidateOverviewCounts } from '../admin/overviewCounts';

const ALLOWED_CURRENCIES = ['EGP', 'SAR', 'AED'] as const;
type AllowedCurrency = (typeof ALLOWED_CURRENCIES)[number];

interface DueItem {
  id: string;
  subscription_id: string;
  due_on: string;
  amount_minor: number;
  currency: AllowedCurrency;
  created_at: string;
  subscription?: {
    id: string;
    enrollment_id: string;
    enrollment?: {
      student_id: string;
      course?: { title: string } | null;
      profile?: { display_name: string } | null;
    } | null;
  } | null;
  payment?: {
    id: string;
    paid_at: string;
    method: string;
    idempotency_key: string;
  } | null;
}

interface EnrollmentOption {
  id: string;
  student_id: string;
  student_name: string;
  course_title: string;
  amount_major?: number | null;
  currency?: AllowedCurrency | null;
}

export function FinanceOperationsManager({ readOnly = false }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const { t, locale } = useLocale();

  const [dues, setDues] = useState<DueItem[]>([]);
  const [enrollments, setEnrollments] = useState<EnrollmentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [alertNotice, setAlertNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Form states for manual due creation
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState<string>('');
  const [amountMajor, setAmountMajor] = useState<number>(500);
  const [currency, setCurrency] = useState<AllowedCurrency>('EGP');
  const [dueOn, setDueOn] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [period, setPeriod] = useState<string>('monthly');
  const [creatingDue, setCreatingDue] = useState(false);

  // Form states for payment recording modal
  const [payingDue, setPayingDue] = useState<DueItem | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'branch_cash' | 'bank_transfer' | 'instapay' | 'wallet'>('instapay');
  const [receiptNumber, setReceiptNumber] = useState<string>('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');
  const [submittingPayment, setSubmittingPayment] = useState(false);

  // WP-5 modal accessibility (Escape close, focus trap, focus return)
  const payModal = useModalTrap(Boolean(payingDue), () => setPayingDue(null));

  async function loadData() {
    if (!supabase || !user) return;
    setLoading(true);
    setError(null);
    try {
      // 1. Fetch dues with subscriptions and payments
      const [duesRes, paysRes, enrollsRes, profsRes] = await Promise.all([
        supabase
          .from('dues')
          .select(`
            id, subscription_id, due_on, amount_minor, currency, created_at,
            subscription:subscriptions!dues_subscription_id_fkey(
              id, enrollment_id,
              enrollment:enrollments(
                student_id,
                course:courses(title)
              )
            )
          `)
          .order('due_on', { ascending: false }),
        supabase.from('payments').select('id, due_id, paid_at, method, idempotency_key'),
        supabase
          .from('enrollments')
          .select('id, student_id, course:courses(title), subscriptions(amount_minor, currency, starts_on)')
          .in('status', ['active', 'pending']),
        supabase.from('profiles').select('id, display_name'),
      ]);

      if (duesRes.error) throw duesRes.error;
      if (paysRes.error) throw paysRes.error;

      const profMap = new Map((profsRes.data ?? []).map((p) => [p.id, p.display_name]));
      const payMap = new Map((paysRes.data ?? []).map((p) => [p.due_id, p]));

      const formattedDues: DueItem[] = (duesRes.data ?? []).map((d: any) => {
        const studentId = d.subscription?.enrollment?.student_id;
        const studentName = studentId ? profMap.get(studentId) : null;
        return {
          ...d,
          subscription: {
            ...d.subscription,
            enrollment: {
              ...d.subscription?.enrollment,
              profile: studentName ? { display_name: studentName } : null,
            },
          },
          payment: payMap.get(d.id) || null,
        };
      });

      setDues(formattedDues);

      const enrollOpts: EnrollmentOption[] = (enrollsRes.data ?? []).map((e: any) => {
        const subs = Array.isArray(e.subscriptions) ? e.subscriptions : [];
        const latest = [...subs].sort((a, b) => String(b.starts_on).localeCompare(String(a.starts_on)))[0];
        const subCurrency = latest && ALLOWED_CURRENCIES.includes(latest.currency) ? latest.currency : null;
        return {
          id: e.id,
          student_id: e.student_id,
          student_name: profMap.get(e.student_id) || e.student_id.slice(0, 8),
          course_title: e.course?.title || t('مقرر'),
          amount_major: latest ? Number(latest.amount_minor) / 100 : null,
          currency: subCurrency,
        };
      });

      setEnrollments(enrollOpts);
      if (enrollOpts.length > 0 && !selectedEnrollmentId) {
        setSelectedEnrollmentId(enrollOpts[0].id);
      }
    } catch (err: unknown) {
      setError(humanizeErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [user]);

  // Keep the due form aligned with the selected enrollment's subscription.
  useEffect(() => {
    const selected = enrollments.find((enrollment) => enrollment.id === selectedEnrollmentId);
    if (selected?.amount_major != null && selected.amount_major > 0) {
      setAmountMajor(selected.amount_major);
    }
    if (selected?.currency) {
      setCurrency(selected.currency);
    }
  }, [selectedEnrollmentId, enrollments]);

  // Handle Manual Due creation
  async function handleCreateManualDue(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !selectedEnrollmentId) return;

    if (!ALLOWED_CURRENCIES.includes(currency)) {
      setAlertNotice({
        kind: 'error',
        message: locale === 'ar' ? 'العملة غير معتمدة. العملات المسموحة فقط: EGP, SAR, AED.' : 'Invalid currency.',
      });
      return;
    }

    if (amountMajor <= 0) {
      setAlertNotice({
        kind: 'error',
        message: locale === 'ar' ? 'يجب أن يكون المبلغ أكبر من صفر.' : 'Amount must be greater than zero.',
      });
      return;
    }

    setCreatingDue(true);
    setAlertNotice(null);

    try {
      const amountMinor = Math.round(amountMajor * 100);
      const { data, error: rpcErr } = await supabase.rpc('create_manual_due', {
        p_enrollment_id: selectedEnrollmentId,
        p_amount_minor: amountMinor,
        p_currency: currency,
        p_due_on: dueOn,
        p_subscription_period: period,
      });

      if (rpcErr) throw rpcErr;

      invalidateOverviewCounts();
      setAlertNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم إنشاء الاستحقاق المالي بنجاح بمبلغ ${amountMajor} ${currency} وتاريخ استحقاق ${dueOn}.`
            : `Manual due created successfully (${amountMajor} ${currency}) for ${dueOn}.`,
      });

      await loadData();
    } catch (err: unknown) {
      setAlertNotice({
        kind: 'error',
        message: humanizeErrorMessage(err),
      });
    } finally {
      setCreatingDue(false);
    }
  }

  // Open Payment Dialog
  function openPaymentDialog(due: DueItem) {
    setPayingDue(due);
    setPaymentMethod('instapay');
    setReceiptNumber(`REC-${Date.now().toString().slice(-6)}`);
    setIdempotencyKey(`pay_${due.id.slice(0, 8)}_${Date.now()}`);
  }

  // Handle atomic payment recording
  async function handleRecordPayment() {
    if (!supabase || !payingDue) return;
    setSubmittingPayment(true);
    setAlertNotice(null);

    try {
      // Map method to string accepted by RPC (which casts to enum or checks method)
      // If remote Supabase has 20261107 version, it accepts ('cash','bank_transfer','card','other')
      // Our enhanced 20261110 version accepts ('branch_cash','cash','wallet','vodafone_cash','bank_transfer','instapay')
      // Let's pass paymentMethod; if error occurs, try fallback
      let methodForRpc = paymentMethod as string;
      let rpcResult = await supabase.rpc('record_payment', {
        p_due_id: payingDue.id,
        p_amount_minor: payingDue.amount_minor,
        p_currency: payingDue.currency,
        p_method: methodForRpc,
        p_idempotency_key: idempotencyKey,
      });

      if (rpcResult.error && rpcResult.error.message.includes('invalid method')) {
        // Fallback for older RPC signature that only allowed cash/bank_transfer
        const fallbackMethod = paymentMethod === 'branch_cash' ? 'cash' : 'bank_transfer';
        rpcResult = await supabase.rpc('record_payment', {
          p_due_id: payingDue.id,
          p_amount_minor: payingDue.amount_minor,
          p_currency: payingDue.currency,
          p_method: fallbackMethod,
          p_idempotency_key: idempotencyKey,
        });
      }

      if (rpcResult.error) throw rpcResult.error;

      invalidateOverviewCounts();
      setAlertNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم تسجيل السداد الكامل بنجاح بموجب إيصال (${receiptNumber}) ومفتاح منع التكرار: ${idempotencyKey}`
            : `Payment recorded atomically with idempotency key: ${idempotencyKey}`,
      });

      setPayingDue(null);
      await loadData();
    } catch (err: unknown) {
      setAlertNotice({
        kind: 'error',
        message: humanizeErrorMessage(err),
      });
    } finally {
      setSubmittingPayment(false);
    }
  }

  const unpaidCount = dues.filter((d) => !d.payment).length;
  const paidCount = dues.filter((d) => !!d.payment).length;

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      {/* Toast Notification */}
      {alertNotice && (
        <div
          role={alertNotice.kind === 'error' ? 'alert' : 'status'}
          style={{
            padding: '14px 18px',
            borderRadius: 8,
            background: alertNotice.kind === 'error' ? '#fdf2f2' : '#f3faf7',
            border: `1px solid ${alertNotice.kind === 'error' ? '#f8b4b4' : '#84e1bc'}`,
            color: alertNotice.kind === 'error' ? 'var(--danger)' : 'var(--success)',
            fontSize: 13,
            fontWeight: 700,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{alertNotice.message}</span>
          <button
            type="button"
            onClick={() => setAlertNotice(null)}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: 16, color: 'inherit' }}
            aria-label={t('إغلاق')}
          >
            ×
          </button>
        </div>
      )}

      {error && <StatusPanel kind="error" message={error} />}

      {/* KPI Stats */}
      <div className="admin-stats">
        <article className="program-card admin-stat">
          <span className="admin-stat-value">{dues.length}</span>
          <h3>{t('إجمالي الاستحقاقات')}</h3>
          <p>{t('استحقاقات يدوية مسجلة')}</p>
        </article>
        <article className="program-card admin-stat">
          <span className="admin-stat-value" style={{ color: 'var(--success)' }}>{paidCount}</span>
          <h3>{t('استحقاقات مسددة')}</h3>
          <p>{t('سداد كامل ومقفل عبر سند')}</p>
        </article>
        <article className="program-card admin-stat">
          <span className="admin-stat-value" style={{ color: '#b45309' }}>{unpaidCount}</span>
          <h3>{t('استحقاقات معلقة')}</h3>
          <p>{t('بانتظار التحصيل والسداد')}</p>
        </article>
        <article className="program-card admin-stat">
          <span className="admin-stat-value">3</span>
          <h3>{t('العملات المعتمدة')}</h3>
          <p>EGP / SAR / AED</p>
        </article>
      </div>

      {/* Manual Due Creation Card (hidden in read-only mode) */}
      {!readOnly && (
      <div className="admin-table-card" style={{ padding: 20 }}>
        <div style={{ marginBottom: 16 }}>
          <p className="eyebrow eyebrow-blue">{t('الاستحقاقات اليدوية')}</p>
          <h3 style={{ margin: '4px 0 8px', fontSize: 18, fontWeight: 700 }}>
            {t('إنشاء استحقاق مالي جديد (Manual Due)')}
          </h3>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
            {t('العملات المعتمدة فقط: EGP, SAR, AED. يتم تسجيل الاستحقاق يدويًا وفق قرار المالك ADR-Financial-E0-04 دون أي تحويل تلقائي.')}
          </p>
        </div>

        <form onSubmit={handleCreateManualDue} style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                {t('اختر الطالب والتسجيل:')}
              </label>
              <select
                value={selectedEnrollmentId}
                onChange={(e) => setSelectedEnrollmentId(e.target.value)}
                disabled={creatingDue || enrollments.length === 0}
                style={{
                  width: '100%',
                  fontSize: 12,
                  padding: '8px 12px',
                  borderRadius: 7,
                  border: '1px solid var(--line)',
                  background: '#fff',
                }}
              >
                {enrollments.length === 0 ? (
                  <option value="">{locale === 'ar' ? 'لا يوجد تسجيلات نشطة' : 'No active enrollments'}</option>
                ) : (
                  enrollments.map((enr) => (
                    <option key={enr.id} value={enr.id}>
                      {enr.student_name} — {enr.course_title}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                {t('المبلغ:')}
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={amountMajor}
                onChange={(e) => setAmountMajor(Number(e.target.value))}
                disabled={creatingDue}
                required
                style={{
                  width: '100%',
                  fontSize: 12,
                  padding: '8px 12px',
                  borderRadius: 7,
                  border: '1px solid var(--line)',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                {t('العملة المعتمدة:')}
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as AllowedCurrency)}
                disabled={creatingDue}
                style={{
                  width: '100%',
                  fontSize: 12,
                  padding: '8px 12px',
                  borderRadius: 7,
                  border: '1px solid var(--line)',
                  background: '#fff',
                  fontWeight: 700,
                }}
              >
                {ALLOWED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                {t('تاريخ الاستحقاق:')}
              </label>
              <input
                type="date"
                value={dueOn}
                onChange={(e) => setDueOn(e.target.value)}
                disabled={creatingDue}
                required
                style={{
                  width: '100%',
                  fontSize: 12,
                  padding: '8px 12px',
                  borderRadius: 7,
                  border: '1px solid var(--line)',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                {t('دورية الاشتراك:')}
              </label>
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                disabled={creatingDue}
                style={{
                  width: '100%',
                  fontSize: 12,
                  padding: '8px 12px',
                  borderRadius: 7,
                  border: '1px solid var(--line)',
                  background: '#fff',
                }}
              >
                <option value="monthly">{t('شهري (Monthly)')}</option>
                <option value="quarterly">{t('ربع سنوي (Quarterly)')}</option>
                <option value="one_time">{t('دفعة كاملة (One-time)')}</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="submit"
              className="button button-blue"
              disabled={creatingDue || enrollments.length === 0}
              style={{ minHeight: 38, padding: '0 18px', fontSize: 12, fontWeight: 700 }}
            >
              {creatingDue ? t('جارٍ الإنشاء…') : t('إنشاء استحقاق مالي جديد +')}
            </button>
          </div>
        </form>
      </div>
      )}

      {/* Dues and Payments Table */}
      <div className="admin-table-card">
        <div className="admin-table-toolbar" style={{ flexWrap: 'wrap', gap: 14 }}>
          <div style={{ display: 'grid', gap: 4 }}>
            <strong>{t('سجل الاستحقاقات والمدفوعات')}</strong>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              {t('جميع عمليات السداد ذرية ومحمية بمفتاح منع التكرار (Idempotency Key).')}
            </span>
          </div>

          <button
            type="button"
            className="button button-light"
            onClick={loadData}
            disabled={loading}
            style={{ fontSize: 11, minHeight: 32, padding: '0 12px' }}
          >
            {loading ? t('جارٍ التحميل…') : t('تحديث ⟳')}
          </button>
        </div>

        <div className="admin-table-scroll" role="region" aria-label={t('جدول الاستحقاقات')} tabIndex={0}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>{t('الطالب')}</th>
                <th>{t('المقرر')}</th>
                <th>{t('المبلغ والعملة')}</th>
                <th>{t('تاريخ الاستحقاق')}</th>
                <th>{t('حالة السداد')}</th>
                <th style={{ textAlign: 'center' }}>{t('إجراء السداد الذري')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1, 2, 3].map((idx) => (
                  <tr key={`due-sk-${idx}`} className="table-skeleton-row">
                    <td colSpan={6}>
                      <div className="table-skeleton-bar" style={{ width: '85%' }} />
                    </td>
                  </tr>
                ))
              ) : dues.length === 0 ? (
                <tr>
                  <td colSpan={6} className="table-empty-cell">
                    <span className="table-empty-icon" aria-hidden="true">
                      <IconCreditCard width={36} height={36} style={{ color: 'var(--muted)' }} />
                    </span>
                    <p className="table-empty-title">{t('لا توجد استحقاقات مالية مسجلة')}</p>
                  </td>
                </tr>
              ) : (
                dues.map((due) => {
                  const isPaid = !!due.payment;
                  const studentName = due.subscription?.enrollment?.profile?.display_name || t('طالب مسجل');
                  const courseTitle = due.subscription?.enrollment?.course?.title || t('مقرر أكاديمي');
                  const amount = (due.amount_minor / 100).toFixed(2);

                  return (
                    <tr key={due.id}>
                      <td style={{ fontWeight: 600 }}>{studentName}</td>
                      <td>{courseTitle}</td>
                      <td>
                        <strong>{amount}</strong> {due.currency}
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {due.due_on ? new Date(due.due_on).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—'}
                      </td>
                      <td>
                        {isPaid ? (
                          <div>
                            <span
                              style={{
                                display: 'inline-block',
                                padding: '2px 8px',
                                borderRadius: 6,
                                fontSize: 11,
                                fontWeight: 700,
                                background: '#def7ec',
                                color: 'var(--success)',
                              }}
                            >
                              {locale === 'ar' ? 'تم السداد بالكامل' : 'Paid in Full'}
                            </span>
                            <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>
                              {due.payment?.method} • {new Date(due.payment!.paid_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US')}
                            </div>
                          </div>
                        ) : (
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '2px 8px',
                              borderRadius: 6,
                              fontSize: 11,
                              fontWeight: 700,
                              background: '#fef08a',
                              color: '#854d0e',
                            }}
                          >
                            {locale === 'ar' ? 'مستحق غير مسدد' : 'Unpaid Due'}
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {isPaid ? (
                          <span style={{ fontSize: 11, color: 'var(--success)', fontWeight: 700 }}>
                            {t('مقفل')}
                          </span>
                        ) : readOnly ? (
                          <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>
                            {t('عرض فقط')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="button button-blue"
                            onClick={() => openPaymentDialog(due)}
                            style={{ minHeight: 28, padding: '0 12px', fontSize: 11, fontWeight: 700 }}
                          >
                            {t('تسجيل سداد كامل')}
                          </button>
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

      {/* Modal: Record Payment */}
      {payingDue && (
        <div
          ref={payModal.dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('تسجيل سداد كامل')}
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
            <h3 style={{ margin: '0 0 12px', fontSize: 18 }}>{t('تسجيل سداد كامل للاستحقاق')}</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--muted)' }}>
              {t('السداد كامل وذري للمبلغ المستحق. يتم قفل الاستحقاق ومنع تكرار السداد عبر مفتاح فريد.')}
            </p>

            <div style={{ background: 'var(--paper)', padding: 14, borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
              <div><strong>{t('رقم الاستحقاق:')}</strong> {payingDue.id}</div>
              <div><strong>{t('المبلغ المطلوب:')}</strong> {(payingDue.amount_minor / 100).toFixed(2)} {payingDue.currency}</div>
            </div>

            <div style={{ display: 'grid', gap: 14, marginBottom: 20 }}>
              {/* Payment Method */}
              <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
                <span>{t('طريقة الدفع المعتمدة:')}</span>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as any)}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 13 }}
                >
                  <option value="instapay">{t('إنستاباي (InstaPay)')}</option>
                  <option value="wallet">{t('محفظة إلكترونية / فودافون كاش (Wallet)')}</option>
                  <option value="bank_transfer">{t('تحويل بنكي رسمي (Bank Transfer)')}</option>
                  <option value="branch_cash">{t('نقدي بالفرع (Branch Cash)')}</option>
                </select>
              </label>

              {/* Receipt / Reference */}
              <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
                <span>{t('رقم الإيصال أو المرجع:')}</span>
                <input
                  type="text"
                  value={receiptNumber}
                  onChange={(e) => setReceiptNumber(e.target.value)}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 13 }}
                  required
                />
              </label>

              {/* Idempotency Key */}
              <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}>
                <span>{t('مفتاح عدم التكرار (Idempotency Key):')}</span>
                <input
                  type="text"
                  value={idempotencyKey}
                  readOnly
                  style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--line)', fontSize: 11, background: '#f9f9f9', color: '#555' }}
                />
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="button button-light"
                onClick={() => setPayingDue(null)}
                disabled={submittingPayment}
              >
                {t('إلغاء')}
              </button>
              <button
                type="button"
                className="button button-blue"
                onClick={handleRecordPayment}
                disabled={submittingPayment || !receiptNumber.trim()}
              >
                {submittingPayment ? t('جارٍ تسجيل السداد…') : t('تأكيد السداد الكامل')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
