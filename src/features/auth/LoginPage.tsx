import { humanizeErrorMessage } from '../../lib/errors';
import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthProvider';
import { useLocale } from '../../i18n/locale';
import { ui } from '../../i18n/ui';
import { IconAlertTriangle, IconCheckCircle, IconWhatsApp } from '../student/icons';
import './login.css';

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
  const isAr = locale === 'ar';

  useEffect(() => {
    document.title = isAr ? 'تسجيل الدخول | TKA Egypt' : 'Login | TKA Egypt';
    document.body.classList.add('login-page-active');
    return () => {
      document.body.classList.remove('login-page-active');
    };
  }, [locale, isAr]);

  const phone = (import.meta.env.VITE_WHATSAPP_PHONE as string | undefined)?.replace(/\D/g, '') || '';
  const defaultMsg = isAr
    ? 'السلام عليكم، أحتاج مساعدة بخصوص استعادة كلمة المرور لحسابي في منصة TKA Egypt.'
    : 'Hello, I need assistance recovering the password for my TKA Egypt account.';
  const whatsappUrl = `https://wa.me/${phone ? phone : ''}?text=${encodeURIComponent(defaultMsg)}`;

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
    let result;
    try {
      result = await signIn(email, password);
    } catch (thrown) {
      // The provider already converts failures into an error result; this
      // catch keeps the form usable if anything else rejects.
      result = {
        error: thrown instanceof Error ? thrown.message : String(thrown),
        role: null,
        userRole: null,
      };
    }
    setSubmitting(false);

    if (result.error) {
      if (result.error.toLowerCase().includes('invalid login credentials')) {
        setError(
          isAr
            ? 'بيانات الدخول غير صحيحة. يرجى التحقق من البريد وكلمة المرور.'
            : 'Invalid login credentials. Please check your email and password.',
        );
      } else {
        // Technical payloads (network failure, service errors) must reach the
        // visitor as a readable message, never as a raw backend string.
        setError(humanizeErrorMessage(result.error, isAr ? 'ar' : 'en'));
      }
      return;
    }

    const effectiveRole = result.userRole ?? result.role;
    const destination = getDestination(effectiveRole);
    setSuccessMessage(
      isAr
        ? 'تم تسجيل الدخول بنجاح! جارٍ توجيهك إلى مساحة العمل…'
        : 'Signed in successfully! Redirecting to your workspace…',
    );
    setTimeout(() => {
      navigate(destination, { replace: true });
    }, 400);
  }

  if (loading) {
    return (
      <div className="auth-login-page" dir={isAr ? 'rtl' : 'ltr'} lang={locale}>
        <div className="auth-login-window" style={{ textAlign: 'center' }}>
          <p className="auth-login-desc">{t('جارٍ التحقق من الجلسة…')}</p>
        </div>
      </div>
    );
  }

  if (session) {
    const dest = getDestination(userRole);
    return (
      <div className="auth-login-page" dir={isAr ? 'rtl' : 'ltr'} lang={locale}>
        <div className="auth-login-window">
          <header className="auth-login-header">
            <h1 className="auth-login-title">{tr(ui.login)}</h1>
            <p className="auth-login-desc" style={{ marginTop: 8 }}>
              {isAr ? 'أنت مسجل الدخول بالفعل في المنظومة.' : 'You are already signed in.'}
            </p>
          </header>
          <div className="auth-login-btn-row">
            <button className="auth-login-btn" type="button" onClick={() => navigate(dest, { replace: true })}>
              {isAr ? 'الانتقال إلى مساحة العمل ←' : 'Go to Workspace →'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!configured) {
    return (
      <div className="auth-login-page" dir={isAr ? 'rtl' : 'ltr'} lang={locale}>
        <div className="auth-login-window">
          <header className="auth-login-header">
            <h1 className="auth-login-title">{tr(ui.login)}</h1>
            <p className="auth-login-desc" style={{ marginTop: 8 }}>
              {t('الدخول غير موصول: لم تُضبط VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY. لا توجد مصادقة فعلية في هذه المعاينة.')}
            </p>
          </header>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-login-page" dir={isAr ? 'rtl' : 'ltr'} lang={locale}>
      <div className="auth-login-window">
        <header className="auth-login-header">
          <h1 className="auth-login-title">{tr(ui.login)}</h1>
        </header>

        {routeAlert && !error && !successMessage && (
          <div role="alert" className="auth-login-alert auth-login-alert-warn">
            <IconAlertTriangle width={18} height={18} />
            <span>{routeAlert}</span>
          </div>
        )}

        {error && (
          <div role="alert" aria-live="assertive" className="auth-login-alert auth-login-alert-error">
            <IconAlertTriangle width={18} height={18} />
            <span>{error}</span>
          </div>
        )}

        {successMessage && (
          <div role="status" aria-live="polite" className="auth-login-alert auth-login-alert-success">
            <IconCheckCircle width={18} height={18} />
            <span>{successMessage}</span>
          </div>
        )}

        <form className="auth-login-form" onSubmit={onSubmit}>
          <label className="auth-login-label">
            <span>{t('البريد الإلكتروني')}</span>
            <input
              type="email"
              className="auth-login-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              required
              autoComplete="username"
            />
          </label>

          <label className="auth-login-label">
            <span>{t('كلمة المرور')}</span>
            <input
              type="password"
              className="auth-login-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              autoComplete="current-password"
            />
          </label>

          <div className="auth-login-btn-row">
            <button
              className="auth-login-btn"
              type="submit"
              disabled={submitting || Boolean(successMessage)}
            >
              {submitting ? t('جارٍ الدخول…') : tr(ui.login)}
            </button>
          </div>
        </form>

        <div className="auth-login-recovery">
          <span className="auth-recovery-text">
            {isAr
              ? 'في حال فقد كلمة المرور يرجى التواصل مع الإدارة'
              : 'In case of lost password, please contact administration'}
          </span>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="auth-whatsapp-link"
            title={isAr ? 'تواصل مع الإدارة عبر WhatsApp' : 'Contact Administration via WhatsApp'}
          >
            <IconWhatsApp width={16} height={16} />
            <span>{isAr ? 'تواصل مع الإدارة' : 'Contact Administration'}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
