import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useAuth } from '../auth/AuthProvider';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useModalTrap } from '../../hooks/useModalTrap';
import { IconCreditCard } from '../student/icons';
import { humanizeErrorMessage } from '../../lib/errors';

interface EnrollmentOption {
  id: string;
  student_id: string;
  student_name: string;
  course_title: string;
}

interface DueRecord {
  id: string;
  subscription_id: string;
  due_on: string;
  amount_minor: number;
  currency: 'EGP' | 'SAR' | 'AED' | string;
  created_at: string;
  subscription?: {
    enrollment?: {
      student_id: string;
      course?: { title: string } | null;
    } | null;
  } | null;
  payment?: {
    id: string;
    amount_minor: number;
    currency: string;
    method: string;
    paid_at: string;
    idempotency_key: string;
  } | null;
}

export function FinanceDuesManager() {
  const { user } = useAuth();
  const { t, locale } = useLocale();

  const [dues, setDues] = useState<DueRecord[]>([]);
  const [enrollments, setEnrollments] = useState<EnrollmentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submittingDue, setSubmittingDue] = useState(false);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toastNotice, setToastNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Manual Due Form States
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState<string>('');
  const [amountUnits, setAmountUnits] = useState<string>('500');
  const [currency, setCurrency] = useState<'EGP' | 'SAR' | 'AED'>('EGP');
  const [dueDate, setDueDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [period, setPeriod] = useState<string>('monthly');

  // Payment Modal States
  const [paymentDue, setPaymentDue] = useState<DueRecord | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'branch_cash' | 'bank_transfer' | 'instapay' | 'wallet'>('instapay');
  const [receiptNumber, setReceiptNumber] = useState<string>('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');

  // WP-5 modal accessibility (Escape close, focus trap, focus return)
  const paymentModal = useModalTrap(Boolean(paymentDue), () => setPaymentDue(null));

  async function loadData() {
    if (!supabase) return;
    setLoading(true);
    setError(null);

    try {
      // 1. Fetch active enrollments with student profile and course title
      const [eRes, pRes] = await Promise.all([
        supabase
          .from('enrollments')
          .select('id, student_id, status, course:courses(id, title)')
          .in('status', ['active', 'pending']),
        supabase.from('profiles').select('id, display_name'),
      ]);

      if (eRes.error) throw eRes.error;
      if (pRes.error) throw pRes.error;

      const profMap = new Map((pRes.data ?? []).map((p) => [p.id, p.display_name]));

      const optList: EnrollmentOption[] = (eRes.data ?? []).map((e: any) => ({
        id: e.id,
        student_id: e.student_id,
        student_name: profMap.get(e.student_id) || e.student_id.slice(0, 8),
        course_title: e.course?.title || t('كورس عام'),
      }));

      setEnrollments(optList);
      if (optList.length > 0 && !selectedEnrollmentId) {
        setSelectedEnrollmentId(optList[0].id);
      }

      // 2. Fetch dues and existing payments
      const [duesRes, payRes] = await Promise.all([
        supabase
          .from('dues')
          .select('id, subscription_id, due_on, amount_minor, currency, created_at, subscription:subscriptions(id, enrollment_id, enrollment:enrollments(id, student_id, course:courses(title)))')
          .order('due_on', { ascending: false }),
        supabase.from('payments').select('id, due_id, amount_minor, currency, method, paid_at, idempotency_key'),
      ]);

      if (duesRes.error) throw duesRes.error;
      if (payRes.error) throw payRes.error;

      const paymentMap = new Map((payRes.data ?? []).map((pay) => [pay.due_id, pay]));

      const combinedDues: DueRecord[] = (duesRes.data ?? []).map((d: any) => ({
        ...d,
        payment: paymentMap.get(d.id) || null,
      }));

      setDues(combinedDues);
    } catch (err: unknown) {
      setError(humanizeErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  // 1. Create Manual Due
  async function handleCreateManualDue(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !selectedEnrollmentId) return;

    const parsedUnits = parseFloat(amountUnits);
    if (isNaN(parsedUnits) || parsedUnits <= 0) {
      setToastNotice({
        kind: 'error',
        message: locale === 'ar' ? 'يرجى إدخال مبلغ صحيح أكبر من الصفر.' : 'Please enter a valid positive amount.',
      });
      return;
    }

    // Convert units to minor (e.g. 100 minor units = 1 unit)
    const amountMinor = Math.round(parsedUnits * 100);

    setSubmittingDue(true);
    setToastNotice(null);

    try {
      const { data, error: rpcErr } = await supabase.rpc('create_manual_due', {
        p_enrollment_id: selectedEnrollmentId,
        p_amount_minor: amountMinor,
        p_currency: currency,
        p_due_on: dueDate,
        p_subscription_period: period,
      });

      if (rpcErr) throw rpcErr;

      setToastNotice({
        kind: 'success',
        message: locale === 'ar'
          ? `تم إنشاء الاستحقاق اليدوي بنجاح بقيمة (${parsedUnits} ${currency}).`
          : `Manual due created successfully (${parsedUnits} ${currency}).`,
      });

      await loadData();
    } catch (err: unknown) {
      setToastNotice({
        kind: 'error',
        // Keep the specific action wording, and append the humanised cause.
        message:
          (locale === 'ar' ? 'فشل إنشاء الاستحقاق. ' : 'Failed to create manual due. ') +
          humanizeErrorMessage(err),
      });
    } finally {
      setSubmittingDue(false);
    }
  }

  // 2. Open Payment Dialog
  function openPaymentDialog(due: DueRecord) {
    setPaymentDue(due);
    setPaymentMethod('instapay');
    setReceiptNumber(`REC-${Date.now().toString().slice(-6)}`);
    // Unique idempotency key to prevent double charging
    setIdempotencyKey(`pay_${due.id.slice(0, 8)}_${Date.now()}`);
  }

  // 3. Record Payment
  async function handleRecordPayment() {
    if (!supabase || !paymentDue) return;

    setSubmittingPayment(true);
    setToastNotice(null);

    try {
      // Map client method string
      const methodForRpc = paymentMethod;

      const { data, error: rpcErr } = await supabase.rpc('record_payment', {
        p_due_id: paymentDue.id,
        p_amount_minor: paymentDue.amount_minor,
        p_currency: paymentDue.currency,
        p_method: methodForRpc,
        p_idempotency_key: idempotencyKey,
      });

      if (rpcErr) throw rpcErr;

      setToastNotice({
        kind: 'success',
        message: locale === 'ar'
          ? `تم تسجيل السداد الكامل بنجاح بموجب إيصال (${receiptNumber}) ومفتاح فريد.`
          : `Full payment recorded successfully.`,
      });

      setPaymentDue(null);
      await loadData();
    } catch (err: unknown) {
      setToastNotice({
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
      {toastNotice && (
        <div
          role={toastNotice.kind === 'error' ? 'alert' : 'status'}
          style={{
            padding: '14px 18px',
            borderRadius: 8,
            background: toastNotice.kind === 'error' ? '#fdf2f2' : '#f3faf7',
            border: `1px solid ${toastNotice.kind === 'error' ? '#f8b4b4' : '#84e1bc'}`,
            color: toastNotice.kind === 'error' ? 'var(--danger)' : 'var(--success)',
            fontSize: 13,
            fontWeight: 700,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{toastNotice.message}</span>
          <button
            type="button"
            onClick={() => setToastNotice(null)}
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

      {/* Form: Create Manual Due */}
      <article className="program-card admin-info-card">
        <p className="eyebrow eyebrow-blue">{t('الاستحقاقات المالية اليدوية')}</p>
        <h3 style={{ margin: '0 0 10px' }}>{t('إنشاء استحقاق يدوي جديد (Manual Due)')}</h3>
        <p style={{ margin: '0 0 20px', color: 'var(--muted)', fontSize: 13 }}>
          {t('وفق قرار المالك ADR-Financial-E0-04: لا يوجد تسعير آلي في V1. المشرف أو المدير ينشئ الاستحقاق يدويًا بعملة معتمدة فقط (EGP, SAR, AED).')}
        </p>

        <form onSubmit={handleCreateManualDue} style={{ display: 'grid', gap: 16, maxWidth: 680 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
            {/* Student / Enrollment */}
            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700, gridColumn: '1 / -1' }}>
              <span>{t('الطالب والتسجيل المستهدف:')}</span>
              <select
                value={selectedEnrollmentId}
                onChange={(e) => setSelectedEnrollmentId(e.target.value)}
                disabled={submittingDue || loading}
                style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 13 }}
              >
                {enrollments.length === 0 ? (
                  <option value="">{t('لا توجد تسجيلات نشطة')}</option>
                ) : (
                  enrollments.map((enr) => (
                    <option key={enr.id} value={enr.id}>
                      {enr.student_name} — {enr.course_title} ({enr.id.slice(0, 8)})
                    </option>
                  ))
                )}
              </select>
            </label>

            {/* Amount */}
            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
              <span>{t('المبلغ:')}</span>
              <input
                type="number"
                min="1"
                step="any"
                value={amountUnits}
                onChange={(e) => setAmountUnits(e.target.value)}
                disabled={submittingDue}
                placeholder="500"
                style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 13 }}
                required
              />
            </label>

            {/* Currency (Restricted strictly to EGP, SAR, AED) */}
            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
              <span>{t('العملة (معتمدة حصراً):')}</span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as any)}
                disabled={submittingDue}
                style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 13 }}
              >
                <option value="EGP">{t('EGP — جنيه مصري')}</option>
                <option value="SAR">{t('SAR — ريال سعودي')}</option>
                <option value="AED">{t('AED — درهم إماراتي')}</option>
              </select>
            </label>

            {/* Due date */}
            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
              <span>{t('تاريخ الاستحقاق:')}</span>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                disabled={submittingDue}
                style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 13 }}
                required
              />
            </label>

            {/* Period */}
            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
              <span>{t('دورية الاشتراك:')}</span>
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                disabled={submittingDue}
                style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 13 }}
              >
                <option value="monthly">{t('شهري (Monthly)')}</option>
                <option value="quarterly">{t('ربع سنوي (Quarterly)')}</option>
                <option value="one_time">{t('دفعة كاملة للمقرر (One-time)')}</option>
              </select>
            </label>
          </div>

          <button
            type="submit"
            className="button button-blue"
            disabled={submittingDue || !selectedEnrollmentId}
            style={{ width: 'fit-content', minHeight: 38, padding: '0 20px', fontWeight: 700, fontSize: 13 }}
          >
            {submittingDue ? t('جارٍ إنشاء الاستحقاق…') : t('إنشاء الاستحقاق اليدوي')}
          </button>
        </form>
      </article>

      {/* Dues & Payments Ledger Table */}
      <div className="admin-table-card">
        <div className="admin-table-toolbar" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <strong>{t('سجل الاستحقاقات والمدفوعات')}</strong>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted)' }}>
              {t('متابعة سداد الاستحقاقات وإجراء السداد الكامل الذري.')}
            </p>
          </div>
          <button
            type="button"
            className="button button-light"
            onClick={loadData}
            disabled={loading}
            style={{ fontSize: 11, minHeight: 32, padding: '0 12px' }}
          >
            {loading ? t('جارٍ التحديث…') : t('تحديث البيانات ⟳')}
          </button>
        </div>

        <div className="admin-table-scroll" role="region" aria-label={t('سجل الاستحقاقات والمدفوعات')} tabIndex={0}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>{t('رقم الاستحقاق')}</th>
                <th>{t('تاريخ الاستحقاق')}</th>
                <th>{t('المبلغ المطلوب')}</th>
                <th>{t('العملة')}</th>
                <th>{t('حالة السداد')}</th>
                <th>{t('بيانات التحصيل')}</th>
                <th style={{ textAlign: 'center' }}>{t('الإجراء')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1, 2, 3].map((idx) => (
                  <tr key={`due-sk-${idx}`} className="table-skeleton-row">
                    <td colSpan={7}>
                      <div className="table-skeleton-bar" style={{ width: '85%' }} />
                    </td>
                  </tr>
                ))
              ) : dues.length === 0 ? (
                <tr>
                  <td colSpan={7} className="table-empty-cell">
                    <span className="table-empty-icon" aria-hidden="true">
                      <IconCreditCard width={36} height={36} style={{ color: 'var(--muted)' }} />
                    </span>
                    <p className="table-empty-title">{t('لا توجد استحقاقات مسجلة حالياً')}</p>
                  </td>
                </tr>
              ) : (
                dues.map((d) => {
                  const isPaid = !!d.payment;
                  const displayAmount = (d.amount_minor / 100).toFixed(2);

                  return (
                    <tr key={d.id}>
                      <td>
                        <code style={{ fontSize: 12, fontWeight: 700 }}>{d.id.slice(0, 8)}</code>
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {d.due_on ? new Date(d.due_on).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—'}
                      </td>
                      <td>
                        <strong>{displayAmount}</strong>
                      </td>
                      <td>
                        <span style={{ fontWeight: 700 }}>{d.currency}</span>
                      </td>
                      <td>
                        <span className={isPaid ? 'badge-success' : 'badge-warn'}>
                          {isPaid ? (locale === 'ar' ? 'مدفوع بالكامل' : 'Paid in Full') : (locale === 'ar' ? 'مستحق غير مسدد' : 'Unpaid')}
                        </span>
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {isPaid && d.payment ? (
                          <div>
                            <span style={{ fontWeight: 600 }}>{d.payment.method}</span>
                            <div style={{ fontSize: 10, color: 'var(--muted)' }}>
                              {new Date(d.payment.paid_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US')}
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--muted)' }}>—</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {isPaid ? (
                          <span style={{ fontSize: 11, color: 'var(--success)', fontWeight: 700 }}>
                            {t('مقفل')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="button button-blue"
                            onClick={() => openPaymentDialog(d)}
                            style={{ minHeight: 30, padding: '0 12px', fontSize: 11, fontWeight: 700 }}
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
      {paymentDue && (
        <div
          ref={paymentModal.dialogRef}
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
            <h3 style={{ margin: '0 0 12px', fontSize: 18 }}>{t('تسجيل سداد كامل')}</h3>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--muted)' }}>
              {t('السداد كامل وذري للمبلغ المستحق. يتم قفل الاستحقاق ومنع تكرار السداد عبر مفتاح فريد.')}
            </p>

            <div style={{ background: 'var(--paper)', padding: 14, borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
              <div><strong>{t('رقم الاستحقاق:')}</strong> {paymentDue.id}</div>
              <div><strong>{t('المبلغ المطلوب:')}</strong> {(paymentDue.amount_minor / 100).toFixed(2)} {paymentDue.currency}</div>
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
                onClick={() => setPaymentDue(null)}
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
