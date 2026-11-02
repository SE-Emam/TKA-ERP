import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useLocale } from '../../i18n/locale';

interface CertificateResult {
  certificate_number: string;
  issued_at: string;
  student_name: string;
  course_name: string;
  score?: number;
}

export function CertificateLookupPage() {
  const { t, locale } = useLocale();
  const [number, setNumber] = useState('');
  const [result, setResult] = useState<CertificateResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    document.title =
      locale === 'ar' ? 'التحقق من الشهادات | TKA Egypt' : 'Certificate Verification | TKA Egypt';
  }, [locale]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setResult(null);
    setSearched(true);
    setBusy(true);

    try {
      if (!supabase) throw new Error(t('خدمة Supabase غير متاحة حالياً.'));
      const { data, error: rpcErr } = await supabase.rpc('public_certificate_lookup', {
        p_certificate_number: number.trim(),
      });
      if (rpcErr) throw new Error(rpcErr.message);

      const cert = Array.isArray(data) ? data[0] : data;
      if (!cert || !cert.certificate_number) {
        setError(
          locale === 'ar'
            ? 'لم يتم العثور على شهادة بهذا الرقم. يرجى التحقق من صحة الرقم وإعادة المحاولة.'
            : 'No certificate found with this number. Please check the number and try again.',
        );
      } else {
        setResult(cert);
      }
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="page-banner">
        <div className="wrap">
          <p className="eyebrow">
            <span /> {locale === 'ar' ? 'الاستعلام العام' : 'PUBLIC VERIFICATION'}
          </p>
          <h1>{locale === 'ar' ? 'التحقق من صحة الشهادة' : 'Certificate Verification'}</h1>
          <p>
            {locale === 'ar'
              ? 'خدمة عامة تتيح التحقق الفوري من صحة وموثوقية الشهادات الصادرة عن TKA Egypt.'
              : 'A public service to instantly verify the authenticity of certificates issued by TKA Egypt.'}
          </p>
        </div>
      </section>

      <section className="section">
        <div className="wrap" style={{ maxWidth: 640 }}>
          <form className="panel-form" onSubmit={onSubmit}>
            <label>
              {locale === 'ar' ? 'رقم الشهادة المعتمد' : 'Certificate Number'}
              <input
                type="text"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder={locale === 'ar' ? 'مثال: TKA-2026-0001 أو 400123' : 'e.g., TKA-2026-0001 or 400123'}
                required
                autoComplete="off"
              />
            </label>

            {error && (
              <div
                role="alert"
                style={{
                  padding: '14px 18px',
                  borderRadius: 8,
                  background: '#fdf2f2',
                  border: '1px solid #f8b4b4',
                  color: '#9b1c1c',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                ⚠️ {error}
              </div>
            )}

            <button className="button button-blue" type="submit" disabled={busy}>
              {busy ? (locale === 'ar' ? 'جارٍ التحقق…' : 'Verifying…') : locale === 'ar' ? 'تحقق الآن' : 'Verify Now'}
            </button>
          </form>

          {result && (
            <div
              className="program-card"
              style={{
                marginTop: 28,
                padding: '28px 32px',
                border: '2px solid #84e1bc',
                background: '#ffffff',
                boxShadow: '0 8px 24px rgba(14, 159, 110, 0.08)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: '#def7ec',
                    color: '#0e9f6e',
                    fontSize: 18,
                    fontWeight: 800,
                  }}
                >
                  ✓
                </span>
                <span style={{ color: '#0e9f6e', fontWeight: 800, fontSize: 15 }}>
                  {locale === 'ar' ? 'شهادة معتمدة وموثقة' : 'Verified & Accredited Certificate'}
                </span>
              </div>

              <div style={{ display: 'grid', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
                  <span style={{ color: 'var(--muted)', fontSize: 13 }}>{locale === 'ar' ? 'اسم الطالب:' : 'Student Name:'}</span>
                  <strong style={{ color: 'var(--ink)', fontSize: 14 }}>{result.student_name}</strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
                  <span style={{ color: 'var(--muted)', fontSize: 13 }}>{locale === 'ar' ? 'البرنامج / الدورة:' : 'Program / Course:'}</span>
                  <strong style={{ color: 'var(--ink)', fontSize: 14 }}>{result.course_name}</strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
                  <span style={{ color: 'var(--muted)', fontSize: 13 }}>{locale === 'ar' ? 'رقم الشهادة:' : 'Certificate Number:'}</span>
                  <strong style={{ color: 'var(--blue)', fontSize: 14, fontFamily: 'monospace' }}>{result.certificate_number}</strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
                  <span style={{ color: 'var(--muted)', fontSize: 13 }}>{locale === 'ar' ? 'تاريخ الإصدار:' : 'Issue Date:'}</span>
                  <strong style={{ color: 'var(--ink)', fontSize: 14 }}>
                    {result.issued_at ? new Date(result.issued_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—'}
                  </strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--muted)', fontSize: 13 }}>{locale === 'ar' ? 'حالة الاعتماد:' : 'Status:'}</span>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '3px 10px',
                      borderRadius: 12,
                      background: '#def7ec',
                      color: '#0e9f6e',
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    {locale === 'ar' ? 'معتمدة وصالحة' : 'Valid & Verified'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
