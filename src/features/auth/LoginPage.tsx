import { humanizeErrorMessage } from '../../lib/errors';
import {
  describeAttempts,
  emptyAttemptState,
  readAttemptState,
  registerFailure,
  registerSuccess,
  waitRemainingMs,
  writeAttemptState,
  type AttemptState,
} from '../../lib/loginThrottle';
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
  // Repeated-failure pacing. The count lives in this browser only; the real
  // rate limit is Supabase Auth's own, set on the project.
  const [attempts, setAttempts] = useState<AttemptState>(() =>
    readAttemptState(typeof window === 'undefined' ? null : window.localStorage, Date.now()),
  );
  const [clock, setClock] = useState(() => Date.now());
  const attemptView = describeAttempts(attempts, clock);
  const waitMs = waitRemainingMs(attempts, clock);
  const blocked = waitMs > 0;

  const routeAlert = (location.state as { alert?: string } | null)?.alert ?? null;
  const isAr = locale === 'ar';

  useEffect(() => {
    if (waitMs <= 0) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [waitMs]);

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
    if (waitMs > 0) return;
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
      const next = registerFailure(attempts, Date.now());
      writeAttemptState(typeof window === 'undefined' ? null : window.localStorage, next);
      setAttempts(next);
      setClock(Date.now());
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

    const cleared = registerSuccess();
    writeAttemptState(typeof window === 'undefined' ? null : window.localStorage, cleared);
    setAttempts(cleared);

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
              {t('تسجيل الدخول غير متاح حاليًا، برجاء التواصل معنا عبر واتساب.')}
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

        {!error && attemptView.notice !== 'none' && (
          <div role="status" aria-live="polite" className="auth-login-alert auth-login-alert-warn">
            <IconAlertTriangle width={18} height={18} />
            <span>
              {blocked
                ? isAr
                  ? `محاولات دخول كثيرة. انتظر ${attemptView.seconds} ثانية قبل المحاولة مرة أخرى.`
                  : `Too many attempts. Please wait ${attemptView.seconds} seconds before trying again.`
                : isAr
                  ? 'تأكد من بيانات الدخول. لو نسيت كلمة المرور، تواصل مع الإدارة.'
                  : 'Please check your details. If you have forgotten your password, contact administration.'}
            </span>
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
              maxLength={254}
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
              maxLength={72}
              autoComplete="current-password"
            />
          </label>

          <div className="auth-login-btn-row">
            <button
              className="auth-login-btn"
              type="submit"
              disabled={submitting || Boolean(successMessage) || blocked}
            >
              {blocked
                ? isAr
                  ? `انتظر ${attemptView.seconds} ثانية`
                  : `Wait ${attemptView.seconds}s`
                : submitting
                  ? t('جارٍ الدخول…')
                  : tr(ui.login)}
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
