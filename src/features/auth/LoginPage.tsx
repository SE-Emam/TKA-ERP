import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthProvider';
import { useLocale } from '../../i18n/locale';
import { ui } from '../../i18n/ui';
import { IconAlertTriangle, IconCheckCircle } from '../student/icons';

export function LoginPage() {
  const { t, tr, href, locale } = useLocale();
  const navigate = useNavigate();
  const location = useLocation();
  const { configured, loading, signIn, session, userRole } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const routeAlert = (location.state as { alert?: string } | null)?.alert ?? null;

  useEffect(() => {
    document.title = locale === 'ar' ? 'تسجيل الدخول | TKA Egypt' : 'Login | TKA Egypt';
  }, [locale]);

  function getDestination(role: string | null): string {
    if (role === 'admin') return href('/admin');
    if (role === 'supervisor') return href('/supervisor');
    if (role === 'student') return href('/student');
    if (role === 'trainer') return href('/trainer');
    if (role === 'guardian') return href('/guardian');
    return href('/');
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setSubmitting(true);
    const result = await signIn(email, password);
    setSubmitting(false);

    if (result.error) {
      if (result.error.toLowerCase().includes('invalid login credentials')) {
        setError(
          locale === 'ar'
            ? 'بيانات الدخول غير صحيحة. يرجى التحقق من البريد وكلمة المرور.'
            : 'Invalid login credentials. Please check your email and password.',
        );
      } else {
        setError(result.error);
      }
      return;
    }

    const effectiveRole = result.userRole ?? result.role;
    const destination = getDestination(effectiveRole);
    setSuccessMessage(
      locale === 'ar'
        ? 'تم تسجيل الدخول بنجاح! جارٍ توجيهك إلى مساحة العمل…'
        : 'Signed in successfully! Redirecting to your workspace…',
    );
    setTimeout(() => {
      navigate(destination, { replace: true });
    }, 400);
  }

  if (loading) {
    return (
      <section className="section">
        <div className="wrap">
          <p>{t('جارٍ التحقق من الجلسة…')}</p>
        </div>
      </section>
    );
  }

  if (session) {
    const dest = getDestination(userRole);
    return (
      <section className="page-banner">
        <div className="wrap">
          <h1>{tr(ui.login)}</h1>
          <p>{locale === 'ar' ? 'أنت مسجل الدخول بالفعل.' : 'You are already signed in.'}</p>
          <div style={{ marginTop: 24 }}>
            <button className="button button-light" type="button" onClick={() => navigate(dest, { replace: true })}>
              {locale === 'ar' ? 'الانتقال إلى مساحة العمل ←' : 'Go to Workspace →'}
            </button>
          </div>
        </div>
      </section>
    );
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
        <div className="wrap" style={{ maxWidth: 520 }}>
          {routeAlert && !error && !successMessage && (
            <div
              role="alert"
              style={{
                marginBottom: 20,
                padding: '12px 16px',
                borderRadius: 8,
                background: '#fff8e6',
                border: '1px solid #ffd56b',
                color: '#8f6100',
                fontSize: 13,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <IconAlertTriangle width={16} height={16} />
              <span>{routeAlert}</span>
            </div>
          )}
          <form className="panel-form" onSubmit={onSubmit}>
            <label>
              {t('البريد الإلكتروني')}
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
            </label>
            <label>
              {t('كلمة المرور')}
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
            </label>
            {error && (
              <div
                role="alert"
                style={{
                  padding: '12px 16px',
                  borderRadius: 8,
                  background: '#fdf2f2',
                  border: '1px solid #f8b4b4',
                  color: '#9b1c1c',
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <IconAlertTriangle width={16} height={16} />
                <span>{error}</span>
              </div>
            )}
            {successMessage && (
              <div
                role="status"
                style={{
                  padding: '12px 16px',
                  borderRadius: 8,
                  background: '#f3faf7',
                  border: '1px solid #84e1bc',
                  color: '#0e9f6e',
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <IconCheckCircle width={16} height={16} />
                <span>{successMessage}</span>
              </div>
            )}
            <button className="button button-blue" type="submit" disabled={submitting || Boolean(successMessage)}>
              {submitting ? t('جارٍ الدخول…') : tr(ui.login)}
            </button>
          </form>
        </div>
      </section>
    </>
  );
}
