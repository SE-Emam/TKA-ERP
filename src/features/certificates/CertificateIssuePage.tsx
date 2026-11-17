import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { IconCheckCircle } from '../student/icons';

const PROGRAMS = ['MIT Scrath', 'MIT AppInventor', 'Python', 'AI Advanced', 'ICDL'];
const LEVELS = ['Level One', 'Level Two', 'Level Three', 'Beginner', 'Intermediate', 'Advanced'];
const MKS = ['AU', 'BT', 'CK', 'DA', 'TKA', 'Eg'];

export function CertificateIssuePage() {
  const { t, locale } = useLocale();
  const [form, setForm] = useState({ Name: '', ID: '', Date: '', Program: '', Level: '', MK: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  function validate(): boolean {
    if (!/^[A-Za-z\s]+$/.test(form.Name.trim())) return false;
    if (!/^\d{14}$/.test(form.ID)) return false;
    if (!form.Date || !form.Program || !form.Level || !form.MK) return false;
    return true;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!validate()) {
      setError(
        locale === 'ar'
          ? 'يرجى التأكد من كتابة الاسم باللغة الإنجليزية ورقم الهوية 14 رقماً واختيار كافة الحقول.'
          : 'Please ensure name is English letters only, ID is exactly 14 digits, and all fields are selected.',
      );
      return;
    }
    setBusy(true);
    try {
      if (!supabase) throw new Error(t('خدمة المنصة غير متاحة حالياً.'));
      const { data, error: fnError } = await supabase.functions.invoke('issue-certificate-google', {
        body: form,
      });
      if (fnError) {
        throw new Error(fnError.message || t('فشل إرسال طلب الشهادة عبر الخادم.'));
      }
      if (data && data.ok === false) {
        throw new Error(data.error || t('فشل إصدار الشهادة في الخدمة الخارجية.'));
      }
      setSuccess(true);
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  }

  if (success) {
    return (
      <div className="program-card admin-info-card" style={{ textAlign: 'center', padding: '32px 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
          <IconCheckCircle width={56} height={56} style={{ color: 'var(--success)' }} />
        </div>
        <h2>{locale === 'ar' ? 'تم إرسال طلب الشهادة بنجاح!' : 'Certificate Request Submitted!'}</h2>
        <p style={{ color: 'var(--muted)', marginTop: 8 }}>
          {locale === 'ar'
            ? 'تم استلام بيانات الشهادة وإرسالها إلى خدمة Google AutoCrat بنجاح.'
            : 'Certificate details were sent to Google AutoCrat service successfully.'}
        </p>
        <div style={{ marginTop: 24 }}>
          <button
            className="button button-blue"
            type="button"
            onClick={() => {
              setSuccess(false);
              setForm({ Name: '', ID: '', Date: '', Program: '', Level: '', MK: '' });
            }}
          >
            {locale === 'ar' ? 'إصدار شهادة أخرى' : 'Issue Another Certificate'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <article className="program-card admin-info-card">
      <p className="eyebrow eyebrow-blue">
        <span></span> {locale === 'ar' ? 'إصدار شهادة جديدة (Google AutoCrat)' : 'Issue New Certificate'}
      </p>
      <h3>{locale === 'ar' ? 'نموذج إصدار الشهادات الأكاديمية' : 'Certificate Issuance Form'}</h3>
      <p>
        {locale === 'ar'
          ? 'إرسال بيانات الطالب لاكتمال متطلبات الشهادة وتوليدها تلقائياً عبر الخدمة الآمنة.'
          : 'Submit student details to generate accredited certificates via secure server function.'}
      </p>

      {error && <StatusPanel kind="error" message={error} />}

      <form className="panel-form" onSubmit={onSubmit} style={{ marginTop: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
          <label>
            {locale === 'ar' ? 'الاسم (Name - إنجليزي فقط):' : 'Full Name (English only):'}
            <input
              type="text"
              value={form.Name}
              onChange={(e) => setForm({ ...form, Name: e.target.value })}
              required
              placeholder={locale === 'ar' ? 'مثال: Ahmed Mohamed' : 'e.g. Ahmed Mohamed'}
            />
          </label>
          <label>
            {locale === 'ar' ? 'رقم الهوية (ID - 14 رقماً):' : 'National ID (14 digits):'}
            <input
              type="text"
              inputMode="numeric"
              value={form.ID}
              onChange={(e) => setForm({ ...form, ID: e.target.value.replace(/[^\d]/g, '').slice(0, 14) })}
              required
              placeholder="29901011234567"
            />
          </label>
          <label>
            {locale === 'ar' ? 'التاريخ (شهر / سنة):' : 'Date (Month / Year):'}
            <input
              type="month"
              value={form.Date}
              onChange={(e) => setForm({ ...form, Date: e.target.value })}
              required
            />
          </label>
          <label>
            {locale === 'ar' ? 'البرنامج:' : 'Program:'}
            <select
              value={form.Program}
              onChange={(e) => setForm({ ...form, Program: e.target.value })}
              required
            >
              <option value="">{locale === 'ar' ? 'اختر برنامجاً...' : 'Choose a program...'}</option>
              {PROGRAMS.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            {locale === 'ar' ? 'المستوى:' : 'Level:'}
            <select
              value={form.Level}
              onChange={(e) => setForm({ ...form, Level: e.target.value })}
              required
            >
              <option value="">{locale === 'ar' ? 'اختر مستوى...' : 'Choose a level...'}</option>
              {LEVELS.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </label>
          <label>
            {locale === 'ar' ? 'كود التسجيل (MK):' : 'Registration Code (MK):'}
            <select
              value={form.MK}
              onChange={(e) => setForm({ ...form, MK: e.target.value })}
              required
            >
              <option value="">{locale === 'ar' ? 'اختر كود MK...' : 'Choose MK code...'}</option>
              {MKS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ marginTop: 20 }}>
          <button className="button button-blue" type="submit" disabled={busy}>
            {busy
              ? (locale === 'ar' ? 'جارٍ الإرسال إلى Google…' : 'Submitting…')
              : (locale === 'ar' ? 'إصدار الشهادة الآن' : 'Issue Certificate Now')}
          </button>
        </div>
      </form>
    </article>
  );
}
