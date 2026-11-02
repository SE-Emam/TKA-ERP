import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useLocale } from '../../i18n/locale';

const PROGRAMS = ['MIT Scrath', 'MIT AppInventor', 'Python', 'AI Advanced', 'ICDL'];
const LEVELS = ['Level One', 'Level Two', 'Level Three', 'Beginner', 'Intermediate', 'Advanced'];
const MKS = ['AU', 'BT', 'CK', 'DA', 'TKA', 'Eg'];

export function CertificateIssuePage() {
  const { t } = useLocale();
  const [form, setForm] = useState({ Name: '', ID: '', Date: '', Program: '', Level: '', MK: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [lookupNumber, setLookupNumber] = useState('');
  const [lookupResult, setLookupResult] = useState<string | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);

  async function submitLookup(e: FormEvent) {
    e.preventDefault();
    setLookupBusy(true);
    setLookupResult(null);
    try {
      if (!supabase) throw new Error(t('خدمة Supabase غير متاحة حالياً.'));
      const { data, error: rpcErr } = await supabase.rpc('public_certificate_lookup', {
        p_certificate_number: lookupNumber.trim(),
      });
      if (rpcErr) throw new Error(rpcErr.message);
      if (!data) {
        setLookupResult(t('لم يتم العثور على شهادة بهذا الرقم.'));
      } else {
        setLookupResult(JSON.stringify(data, null, 2));
      }
    } catch (err) {
      setLookupResult(String(err));
    } finally {
      setLookupBusy(false);
    }
  }

  function validate(): boolean {
    if (!/^[A-Za-z\s]+$/.test(form.Name.trim())) return false;
    if (!/^\d{14}$/.test(form.ID)) return false;
    if (!form.Date || !form.Program || !form.Level || !form.MK) return false;
    return true;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!validate()) { setError(t('يرجى تصحيح الأخطاء في حقول الإدخال أولاً.')); return; }
    setBusy(true);
    try {
      if (!supabase) throw new Error(t('خدمة Supabase غير متاحة حالياً.'));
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
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  if (success) {
    return (
      <section className="section">
        <div className="wrap" style={{ maxWidth: 600, textAlign: 'center' }}>
          <div style={{ fontSize: '5rem', color: 'var(--color-success, #28a745)' }}>✓</div>
          <h2>{t('تم إرسال طلب الشهادة بنجاح!')}</h2>
          <p>{t('تم استلام بيانات الطالب بنجاح وسيتم معالجة طلب الشهادة في أقرب وقت ممكن.')}</p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 15, flexWrap: 'wrap', marginTop: 30 }}>
            <button className="button button-blue" onClick={() => { setSuccess(false); setForm({ Name: '', ID: '', Date: '', Program: '', Level: '', MK: '' }); }}>{t('إنشاء طلب شهادة جديد')}</button>
            <button className="button button-blue" onClick={() => (window.location.href = '/')}>{t('العودة إلى الموقع الرئيسي')}</button>
          </div>
          <div style={{ marginTop: 40, paddingTop: 20, borderTop: '2px solid var(--line)' }}>
            <h2>{t('التحقق من شهادة (Query)')}</h2>
            <form className="panel-form" onSubmit={submitLookup} style={{ maxWidth: 480 }}>
              <label>
                {t('رقم الشهادة')}
                <input value={lookupNumber} onChange={(e) => setLookupNumber(e.target.value)} required />
              </label>
              {lookupResult && <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: 'var(--paper)', padding: 12, borderRadius: 8 }}>{lookupResult}</pre>}
              <button className="button button-blue" type="submit" disabled={lookupBusy}>{lookupBusy ? t('جارٍ البحث…') : t('بحث')}</button>
            </form>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section">
      <div className="wrap" style={{ maxWidth: 900 }}>
        <form className="panel-form" onSubmit={onSubmit}>
          <div style={{ textAlign: 'center', marginBottom: 30, paddingBottom: 15, borderBottom: '2px solid var(--line)' }}>
            <h2>{t('إدخال بيانات الطالب لطلب الشهادة')}</h2>
          </div>

          <div style={{ marginBottom: 25, padding: 20, background: 'var(--paper)', borderRadius: 10, borderRight: '4px solid var(--blue)' }}>
            <h3 style={{ marginTop: 0, color: 'var(--blue)' }}>{t('المعلومات الشخصية')}</h3>
            <label>
              {t('الاسم (Name - إنجليزي فقط):')}
              <input type="text" value={form.Name} onChange={(e) => setForm({ ...form, Name: e.target.value })} required placeholder={t('أدخل الاسم بالإنجليزية')} />
            </label>
            <label>
              {t('رقم الهوية (ID - 14 رقمًا فقط):')}
              <input type="text" inputMode="numeric" value={form.ID} onChange={(e) => setForm({ ...form, ID: e.target.value.replace(/[^\d]/g, '').slice(0, 14) })} required placeholder={t('أدخل 14 رقمًا للهوية')} />
            </label>
          </div>

          <div style={{ marginBottom: 25, padding: 20, background: 'var(--paper)', borderRadius: 10, borderRight: '4px solid var(--blue)' }}>
            <h3 style={{ marginTop: 0, color: 'var(--blue)' }}>{t('معلومات البرنامج')}</h3>
            <label>
              {t('التاريخ (شهر، سنة):')}
              <input type="month" value={form.Date} onChange={(e) => setForm({ ...form, Date: e.target.value })} required />
            </label>
            <label>
              {t('البرنامج:')}
              <select value={form.Program} onChange={(e) => setForm({ ...form, Program: e.target.value })} required>
                <option value="">{t('اختر برنامجًا...')}</option>
                {PROGRAMS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <label>
              {t('المستوى:')}
              <select value={form.Level} onChange={(e) => setForm({ ...form, Level: e.target.value })} required>
                <option value="">{t('اختر مستوى...')}</option>
                {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </label>
            <label>
              {t('MK (كود التسجيل):')}
              <select value={form.MK} onChange={(e) => setForm({ ...form, MK: e.target.value })} required>
                <option value="">{t('اختر قيمة MK...')}</option>
                {MKS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
          </div>

          {error && <p role="alert" style={{ color: 'var(--color-error, #dc3545)' }}>{error}</p>}

          <div style={{ marginTop: 30, textAlign: 'center' }}>
            <button className="button button-blue" type="submit" disabled={busy} style={{ minWidth: 200 }}>
              {busy ? t('جارٍ الإرسال…') : t('إرسال طلب الشهادة')}
            </button>
          </div>
        </form>

        <div style={{ marginTop: 40, paddingTop: 20, borderTop: '2px solid var(--line)' }}>
          <h2>{t('التحقق من شهادة (Query)')}</h2>
          <form className="panel-form" onSubmit={submitLookup} style={{ maxWidth: 480 }}>
            <label>
              {t('رقم الشهادة')}
              <input value={lookupNumber} onChange={(e) => setLookupNumber(e.target.value)} required />
            </label>
            {lookupResult && <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: 'var(--paper)', padding: 12, borderRadius: 8 }}>{lookupResult}</pre>}
            <button className="button button-blue" type="submit" disabled={lookupBusy}>{lookupBusy ? t('جارٍ البحث…') : t('بحث')}</button>
          </form>
        </div>
      </div>
    </section>
  );
}
