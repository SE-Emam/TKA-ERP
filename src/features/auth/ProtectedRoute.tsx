import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthProvider';
import { useLocale } from '../../i18n/locale';
import { IconShieldCheck } from '../student/icons';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: string[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, userRole, userRoles, loading } = useAuth();
  const { href, locale } = useLocale();
  const location = useLocation();

  if (loading) {
    return (
      <section className="section">
        <div className="wrap">
          <p>{locale === 'ar' ? 'جارٍ التحقق من الجلسة والصلاحيات…' : 'Checking session and permissions…'}</p>
        </div>
      </section>
    );
  }

  if (!user) {
    const alertMessage =
      locale === 'ar'
        ? 'يرجى تسجيل الدخول أولاً للوصول إلى هذه الصفحة.'
        : 'Please sign in first to access this page.';
    return (
      <Navigate
        to={href('/login')}
        replace
        state={{ from: location.pathname, alert: alertMessage }}
      />
    );
  }

  if (allowedRoles && allowedRoles.length > 0) {
    const hasAllowedRole =
      userRole === 'admin' ||
      (userRole && allowedRoles.includes(userRole)) ||
      (userRoles && userRoles.some((r) => allowedRoles.includes(r)));
    if (!hasAllowedRole) {
      return (
        <section className="section">
          <div className="wrap" style={{ maxWidth: 600, textAlign: 'center', padding: '40px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
              <IconShieldCheck width={48} height={48} style={{ color: 'var(--blue)' }} />
            </div>
            <h1 style={{ fontSize: '36px', fontWeight: 700, margin: 0 }}>{locale === 'ar' ? 'غير مصرح بالوصول' : 'Access Restricted'}</h1>
            <p style={{ marginTop: 12, color: 'var(--muted)' }}>
              {locale === 'ar'
                ? 'ليس لديك الصلاحية الكافية للوصول إلى مساحة العمل هذه.'
                : 'You do not have the required permissions to access this workspace.'}
            </p>
            <div style={{ marginTop: 24 }}>
              <a className="button button-blue" href={href('/')}>
                {locale === 'ar' ? 'العودة إلى الرئيسية' : 'Return Home'}
              </a>
            </div>
          </div>
        </section>
      );
    }
  }

  return <>{children}</>;
}
