import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useLocale } from '../../i18n/locale';

export function CertificateLookupPage() {
  const { t, tr, dir } = useLocale();
  const [number, setNumber] = useState('');
  const [result, setResult] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      if (!supabase) throw new Error(t('خدمة Supabase غير متاحة حالياً.'));
      const { data, error: rpcErr } = await supabase.rpc('public_certificate_lookup', {
        p_certificate_number: number.trim(),
      });
      if (rpcErr) throw new Error(rpcErr.message);
      if (!data) {
        setError(t('لم يتم العثور على شهادة بهذا الرقم.'));
      } else {
        setResult(data);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section">
      <div className="wrap">
        <h1>{t('التحقق من شهادة')}</h1>
        <form className="panel-form" onSubmit={onSubmit} style={{ maxWidth: 480 }}>
          <label>
            {t('رقم الشهادة')}
            <input value={number} onChange={(e) => setNumber(e.target.value)} required />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="button button-blue" type="submit" disabled={busy}>
            {busy ? t('جارٍ البحث…') : t('بحث')}
          </button>
        </form>
        {result && (
          <div className="role-table-card" style={{ marginTop: 18 }}>
            <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{JSON.stringify(result, null, 2)}</pre>
          </div>
        )}
      </div>
    </section>
  );
}
