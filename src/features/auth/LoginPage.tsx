import { useState, type FormEvent } from 'react';
import { useAuth } from './AuthProvider';
import { useLocale } from '../../i18n/locale';
import { ui } from '../../i18n/ui';

export function LoginPage() {
  const { t, tr, href } = useLocale();
  const { configured, loading, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    const result = await signIn(email, password);
    setSubmitting(false);
    if (result.error) setError(result.error);
  }

  if (loading) {
    return <section className="section"><div className="wrap"><p>{t('جارٍ التحقق من الجلسة…')}</p></div></section>;
  }

  if (!configured) {
    return (
      <section className="page-banner">
        <div className="wrap">
          <h1>{tr(ui.login)}</h1>
          <p>{t('الدخول غير موصول: لم تُضبط VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY. لا توجد مصادقة فعلية في هذه المعاينة.')}</p>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="page-banner">
        <div className="wrap">
          <h1>{tr(ui.login)}</h1>
          <p>{t('استخدم حساب Supabase Auth. الدور والصلاحيات تُفرض في قاعدة البيانات، لا في هذا النموذج.')}</p>
        </div>
      </section>
      <section className="section">
        <div className="wrap">
          <form className="panel-form" onSubmit={onSubmit}>
            <label>
              {t('البريد الإلكتروني')}
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
            </label>
            <label>
              {t('كلمة المرور')}
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
            </label>
            {error && <p className="form-message" role="alert">{error}</p>}
            <button className="button button-blue" type="submit" disabled={submitting}>
              {submitting ? t('جارٍ الدخول…') : tr(ui.login)}
            </button>
          </form>
        </div>
      </section>
    </>
  );
}
