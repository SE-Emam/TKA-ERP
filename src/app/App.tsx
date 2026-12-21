import { createContext, lazy, Suspense, useContext, useEffect, useCallback, useRef, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import logo from '../assets/logo-blue-header.webp';
import footerLogo from '../assets/logo-white-header.webp';
import headerWingWhite from '../assets/header-wing-white.webp';
import { StatusPanel } from '../components/shared/StatusPanel';
import { AuthProvider, useAuth } from '../features/auth/AuthProvider';
import { LoginPage } from '../features/auth/LoginPage';
import { ProtectedRoute } from '../features/auth/ProtectedRoute';
import { detectLocale, isLocale, LocaleProvider, LOCALES, rememberLocale, useLocale } from '../i18n/locale';
import { RouteSeo } from './RouteSeo';
import { ui } from '../i18n/ui';
import { HomePage } from '../pages/HomePage';
import { AboutPage } from '../pages/AboutPage';
import { authenticatedRoutes, programRoutes, publicRoutes } from './routeRegistry';
import { AdmissionsPage, programs, visiblePrograms } from './publicPages';
import { PREVIEW_REGISTRATION_PATH, mayUsePreviewRoute } from '../lib/previewRoute';
// Route-level code splitting: the five protected workspaces and the certificate
// lookup are separate chunks, so a visitor to the public pages never downloads
// the workspace code (admin, supervisor, trainer, guardian and student desks).
const AdminWorkspace = lazy(() =>
  import('../features/admin/AdminWorkspace').then((m) => ({ default: m.AdminWorkspace })),
);
const RoleWorkspace = lazy(() =>
  import('../features/workspaces/RoleWorkspace').then((m) => ({ default: m.RoleWorkspace })),
);
const CertificateLookupPage = lazy(() =>
  import('../features/certificates/CertificateLookupPage').then((m) => ({ default: m.CertificateLookupPage })),
);
const PlacementTestPage = lazy(() =>
  import('../features/placement-test/PlacementTestPage').then((m) => ({ default: m.PlacementTestPage })),
);
const PlacementCertificatePage = lazy(() =>
  import('../features/placement-test/PlacementCertificatePage').then((m) => ({
    default: m.PlacementCertificatePage,
  })),
);

import '../i18n/language-switcher.css';
import '../styles/header-responsive.css';
import '../styles/workspace-footer.css';
import '../styles/workspace-header.css';
import '../styles/tech-makers.css';
import '../styles/motion.css';
import { IconFacebook, IconGlobe, IconLogout, IconWhatsApp } from '../features/student/icons';
import {
  CONTACT_LABELS,
  FACEBOOK_URL,
  WHATSAPP_DISPLAY,
  WHATSAPP_NUMBER,
  whatsappUrlFor,
} from '../lib/contactChannels';

/**
 * The not-found marker (decision memo D-02.4, 2026-12-21).
 *
 * The header's language switcher builds the same path in the other language. On
 * an address that does not exist, that path is another address that does not
 * exist, so the switcher sends the visitor to that language's home instead. The
 * screen marks itself, so the rule also covers the preview route's refusal,
 * which deliberately shows the same screen.
 */
const NotFoundContext = createContext<() => void>(() => {});

/**
 * WP-5 §4 — Canonical /dashboard routing decision (19-visual-system-contract.md):
 * - Authenticated visitor: `Navigate replace` to their actual role workspace
 *   (/admin, /trainer, /supervisor, /guardian, /student).
 * - Anonymous visitor: redirect to /login with the standard alert state
 *   (same pattern as ProtectedRoute).
 */
function getWorkspacePathForRole(role: string | null): string {
  if (role === 'admin') return '/admin';
  if (role === 'supervisor') return '/supervisor';
  if (role === 'trainer') return '/trainer';
  if (role === 'guardian') return '/guardian';
  return '/student';
}

function DashboardRedirect() {
  const { user, userRole, loading } = useAuth();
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

  if (user) {
    return <Navigate to={href(getWorkspacePathForRole(userRole))} replace />;
  }

  const alertMessage =
    locale === 'ar'
      ? 'يرجى تسجيل الدخول أولاً للوصول إلى مساحة عملك.'
      : 'Please sign in first to reach your workspace.';
  return (
    <Navigate
      to={href('/login')}
      replace
      state={{ from: location.pathname, alert: alertMessage }}
    />
  );
}

function NotFound() {
  const { tr, href, locale } = useLocale();
  const noteNotFound = useContext(NotFoundContext);
  useEffect(() => {
    noteNotFound();
  }, [noteNotFound]);
  return (
    <section className="page-banner">
      <div className="wrap">
        <h1>{tr(ui.pageNotFound)}</h1>
        <p>
          <Link className="button button-light" to={href('/')}>{tr(ui.backHome)}</Link>
        </p>
        {/* Owner decision 2026-12-21 (D-10): the screen keeps its one back
            button and gains a row of the three visible programmes. The titles
            come from the catalogue and the row uses the existing inline-link
            class inside the existing hero-actions row, so no copy and no
            component is added, and a hidden programme can never appear here. */}
        <div className="hero-actions">
          {visiblePrograms.map((program) => (
            <Link key={program.id} className="inline-link" to={href(`/${program.id}`)}>
              {program.title[locale]}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * The gate in front of the registration preview (owner decision 2026-12-20).
 *
 * Unlike the workspace routes this one does not redirect an unauthorised visitor
 * to the sign-in page: a redirect would confirm that the address exists. Anyone
 * who is not an administrator sees the same page a mistyped address shows.
 */
function PreviewOnly({ children }: { children: React.ReactNode }) {
  const { user, userRole, userRoles, loading } = useAuth();
  if (loading) {
    return (
      <section className="section">
        <div className="wrap">
          <StatusPanel kind="loading" message="…" />
        </div>
      </section>
    );
  }
  const roles = [userRole, ...(userRoles ?? [])].filter((role): role is string => Boolean(role));
  if (!mayUsePreviewRoute({ signedIn: Boolean(user), roles })) return <NotFound />;
  return <>{children}</>;
}

function AppShell({
  notFoundPath,
  noteNotFound,
}: {
  notFoundPath: string | null;
  noteNotFound: () => void;
}) {
  const location = useLocation();
  const { locale, appPath, href, tr } = useLocale();
  const { user, userRole, signOut } = useAuth();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [programsOpen, setProgramsOpen] = useState(false);
  // D-09 (owner decision 2026-12-21): the header is fixed, so it needs to know
  // when the page has moved under it. One passive listener, one boolean, and it
  // only changes the frame's styling — nothing about the navigation changes.
  const [headerStuck, setHeaderStuck] = useState(false);

  useEffect(() => {
    const onScroll = () => setHeaderStuck(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const programsButtonRef = useRef<HTMLButtonElement>(null);

  /**
   * Motion (owner directive 2026-12-16): sections rise in the first time they
   * are seen, and the page fades in on a route change. Both are opt-in from
   * here rather than authored into the markup, so nothing is ever hidden by
   * CSS alone, and both are skipped outright when the visitor asked for
   * reduced motion. One observer per page, disconnected on the next route.
   */
  useEffect(() => {
    const main = document.getElementById('main-content');
    if (!main) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    main.classList.add('motion-page');
    const sections = Array.from(main.querySelectorAll<HTMLElement>('section'));
    sections.forEach((section) => section.classList.add('motion-reveal'));

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.04 },
    );
    sections.forEach((section) => observer.observe(section));

    return () => {
      observer.disconnect();
      main.classList.remove('motion-page');
      sections.forEach((section) => section.classList.remove('motion-reveal', 'is-revealed'));
    };
  }, [location.pathname]);

  async function handleLogout() {
    await signOut();
    closeNavigation();
  }

  function closeNavigation() {
    setNavigationOpen(false);
    setProgramsOpen(false);
  }

  const languageTarget = (next: (typeof LOCALES)[number]) => {
    // On the not-found screen the same path in the other language is another
    // not-found screen, so the switcher offers that language's home instead of
    // a dead address (decision memo D-02.4).
    if (notFoundPath === location.pathname) return `/${next}`;
    if (appPath === '/') return `/${next}`;
    return `/${next}${appPath}`;
  };

  const nextLocale = locale === 'ar' ? 'en' : 'ar';

  const getWorkspacePath = getWorkspacePathForRole;

  return (
    <>
      <a className="skip-link" href="#main-content">{tr(ui.skip)}</a>
      <div className="home-top-frame" data-stuck={headerStuck ? 'true' : 'false'}>
        <header
          className="site-header"
          id="top"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && programsOpen) {
              setProgramsOpen(false);
              programsButtonRef.current?.focus();
            } else if (event.key === 'Escape' && navigationOpen) {
              setNavigationOpen(false);
              menuButtonRef.current?.focus();
            }
          }}
          onBlur={(event) => {
            const nextTarget = event.relatedTarget as Node | null;
            if (!nextTarget || !event.currentTarget.contains(nextTarget)) closeNavigation();
          }}
        >
          <div className="header-inner wrap header-home">
            <Link className="brand" to={href('/')} aria-label={tr(ui.brandHome)}>
              <img src={logo} alt="TKA Egypt" />
            </Link>
          <div id="header-mobile-actions" className="header-mobile-actions" />
          <button
            ref={menuButtonRef}
            className="menu-toggle"
            type="button"
            aria-expanded={navigationOpen}
            aria-controls="primary-nav"
            aria-label={navigationOpen ? tr(ui.closeNav) : tr(ui.openNav)}
            onClick={() => setNavigationOpen((open) => !open)}
          >
            <span />
            <span />
            <span />
          </button>
          <nav
            className={`primary-nav${navigationOpen ? ' open' : ''}`}
            id="primary-nav"
            aria-label={tr(ui.mainNav)}
            onBlur={(event) => {
              const nextTarget = event.relatedTarget as Node | null;
              if (!nextTarget || !event.currentTarget.contains(nextTarget)) setProgramsOpen(false);
            }}
          >
            <Link className="nav-link" to={href('/')} onClick={closeNavigation}>{tr(ui.home)}</Link>
            <Link className="nav-link" to={href('/about')} onClick={closeNavigation}>{tr(ui.about)}</Link>
            <div className={`nav-dropdown${programsOpen ? ' open' : ''}`}>
              <button
                ref={programsButtonRef}
                className="nav-link dropdown-trigger"
                type="button"
                aria-expanded={programsOpen}
                aria-controls="programs-menu"
                onClick={() => setProgramsOpen((open) => !open)}
              >
                {tr(ui.programs)} <span aria-hidden="true">⌄</span>
              </button>
              <div className="dropdown-panel" id="programs-menu">
                {programRoutes.filter((route) => visiblePrograms.some((p) => `/${p.id}` === route.path)).map((route) => {
                  const program = programs.find((p) => `/${p.id}` === route.path);
                  // Owner directive (Nov 2026): Arabic dropdown labels for the
                  // programs nav — presentation-only map; English stays as-is
                  // (route.label). Programs without a custom label fall back to
                  // their reference Arabic title.
                  const navLabelAr =
                    program &&
                    {
                      'tech-makers': 'تك ميكرز',
                      'techno-math': 'تكنو ماث',
                      'tech-english': 'تك إنجلش',
                      'free-courses': 'دورات مجانية',
                      'digitalization': 'التحول الرقمي',
                    }[program.id];
                  const label = locale === 'ar' && program ? navLabelAr ?? program.title.ar : route.label;
                  return (
                    <Link key={route.path} to={href(route.path)} onClick={closeNavigation}>
                      {label}
                    </Link>
                  );
                })}
              </div>
            </div>
            <Link className="nav-link" to={href('/admissions')} onClick={closeNavigation}>{tr(ui.admissions)}</Link>
            <Link className="nav-link" to={href('/certificate')} onClick={closeNavigation}>{tr(ui.certificate)}</Link>
            {/* Responsive-only account link: rendered as a plain anchor-style link INSIDE
                the hamburger panel on collapsed layouts (<=900px); static hidden on desktop
                where the single account control stays the .login-button element (WP-5 §3).
                Pure JSX addition — sign-in redirection and role routing are untouched. */}
            <Link
              className="nav-link nav-account-link"
              to={user ? href(getWorkspacePath(userRole)) : href('/login')}
              onClick={closeNavigation}
            >
              {user ? (locale === 'ar' ? 'حسابي' : 'My Account') : tr(ui.login)}
            </Link>
          </nav>

          {/* WP-5 §3 — single unified header access element (architect decision):
              unauthenticated → exactly one «تسجيل الدخول» link to /login;
              authenticated → exactly one «حسابي» link to the user's role workspace.
              Accompanied by a transparent background language toggle icon. */}
          <div className="header-actions">
            <Link
              className="header-lang-btn"
              to={languageTarget(nextLocale)}
              onClick={() => {
                rememberLocale(nextLocale);
                closeNavigation();
              }}
              aria-label={locale === 'ar' ? 'التحويل إلى الإنجليزية' : 'Switch to Arabic'}
              title={locale === 'ar' ? 'English' : 'العربية'}
            >
              <IconGlobe width={18} height={18} />
            </Link>
            {user ? (
              <Link
                className="login-button"
                to={href(getWorkspacePath(userRole))}
                onClick={closeNavigation}
              >
                {locale === 'ar' ? 'حسابي' : 'My Account'}
              </Link>
            ) : (
              <Link className="login-button" to={href('/login')} onClick={closeNavigation}>
                {tr(ui.login)}
              </Link>
            )}
          </div>
          <img className="header-wing wing-left" src={headerWingWhite} alt="" aria-hidden="true" />
          <img className="header-wing wing-right" src={headerWingWhite} alt="" aria-hidden="true" />
        </div>
      </header>
    </div>

      <main id="main-content" tabIndex={-1}>
        <NotFoundContext.Provider value={noteNotFound}>
        <Suspense
          fallback={
            <div className="wrap" role="status" aria-live="polite">
              <StatusPanel
                kind="loading"
                message={locale === 'ar' ? 'جارٍ تحميل الصفحة…' : 'Loading the page…'}
              />
            </div>
          }
        >
        <Routes location={{ ...location, pathname: appPath }}>
          <Route path="/" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/certificate" element={<CertificateLookupPage />} />
          {/* The registration preview: administrators only, out of the index, and
              never a way round the public gate — it writes nothing (owner
              decision 2026-12-20). Removed on 23 December 2026. */}
          <Route
            path={PREVIEW_REGISTRATION_PATH}
            element={
              <PreviewOnly>
                <AdmissionsPage preview />
              </PreviewOnly>
            }
          />
          {/* Free English placement test: public, no account. The certificate
              page is the same record read by its code, so a printed certificate
              can be checked without a session. */}
          <Route path="/placement-test" element={<PlacementTestPage />} />
          <Route path="/placement-test/certificate/:code" element={<PlacementCertificatePage />} />
          {/* WP-5: /dashboard is a canonical alias — redirects to the visitor's role workspace or /login. */}
          <Route path="/dashboard" element={<DashboardRedirect />} />
          {publicRoutes.filter((r) => r.path !== '/login' && r.path !== '/certificate').map((route) => (
            <Route key={route.path} path={route.path} element={route.element} />
          ))}
          {authenticatedRoutes.map((route) => (
            <Route key={route.path} path={route.path} element={route.element} />
          ))}
          <Route
            path="/admin/*"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/*"
            element={
              <ProtectedRoute allowedRoles={['student', 'admin']}>
                <RoleWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/trainer/*"
            element={
              <ProtectedRoute allowedRoles={['trainer', 'admin']}>
                <RoleWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/guardian/*"
            element={
              <ProtectedRoute allowedRoles={['guardian', 'admin']}>
                <RoleWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/supervisor/*"
            element={
              <ProtectedRoute allowedRoles={['supervisor', 'admin']}>
                <RoleWorkspace />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </NotFoundContext.Provider>
      </main>

      <div className="home-footer-frame home-footer-frame--compact">
        <footer className="site-footer site-footer--compact">
          <div className="wrap footer-compact-main">
            <div className="footer-compact-brand">
              <Link to={href('/')} aria-label={tr(ui.brandHome)} onClick={closeNavigation}>
                <img src={footerLogo} alt="TKA Egypt" />
              </Link>
            </div>
            <div className="footer-compact-actions">
              {/* Owner directive 2026-12-16: both contact channels on every page. */}
              <a
                className="footer-compact-logout"
                href={whatsappUrlFor('general', locale)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={CONTACT_LABELS.whatsappAria[locale]}
              >
                <IconWhatsApp width={20} height={20} />
              </a>
              <a
                className="footer-compact-logout"
                href={FACEBOOK_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={CONTACT_LABELS.facebookAria[locale]}
              >
                <IconFacebook width={20} height={20} />
              </a>
              {user ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="footer-compact-logout"
                  aria-label={locale === 'ar' ? 'تسجيل الخروج' : 'Logout'}
                >
                  <IconLogout width={16} height={16} />
                  <span>{locale === 'ar' ? 'تسجيل الخروج' : 'Logout'}</span>
                </button>
              ) : (
                <Link to={href('/login')} onClick={closeNavigation} className="footer-compact-logout">
                  {tr(ui.login)}
                </Link>
              )}
            </div>
          </div>
          <div className="wrap footer-compact-bottom">
            <span dir="ltr">© {new Date().getFullYear()} TKA Egypt</span>
            {/* Owner decision 2026-12-21 (D-15): the number behind the WhatsApp
                link is readable as text and dials from a phone. It is the same
                number contactChannels.ts already holds and the same one the
                wa.me link opens, so the two cannot drift apart. No email, no
                address, no other contact detail is added. */}
            <a href={`tel:+${WHATSAPP_NUMBER}`} dir="ltr">
              {WHATSAPP_DISPLAY}
            </a>
            <Link to={href('/gallery')} onClick={closeNavigation}>
              {locale === 'ar' ? 'لقطات من أنشطتنا' : 'Moments from our activities'}
            </Link>
            <Link to={href('/certificate')} onClick={closeNavigation}>
              {tr(ui.certificateVerification)}
            </Link>
            {/* Owner decision 2026-12-21 (D-07): one privacy link, in the footer
                only. The wording is the label /placement-test already uses, so
                nothing new is written. The page behind it is still a draft
                awaiting content review: this link is prepared and held, not
                shipped — see the manifest. */}
            <Link to={href('/privacy')} onClick={closeNavigation}>
              {locale === 'ar' ? 'سياسة الخصوصية' : 'Privacy policy'}
            </Link>
          </div>
        </footer>
      </div>
    </>
  );
}

function LocaleGate() {
  const { pathname, search, hash } = useLocation();
  const segment = pathname.split('/')[1];
  // The address that showed the not-found screen. It lives here because two
  // readers need it: the shell (the language switcher offers the other
  // language's home there) and the document metadata (noindex, no canonical).
  const [notFoundPath, setNotFoundPath] = useState<string | null>(null);
  const noteNotFound = useCallback(() => setNotFoundPath(window.location.pathname), []);

  if (!isLocale(segment)) {
    return <Navigate to={`/${detectLocale()}${pathname === '/' ? '' : pathname}${search}${hash}`} replace />;
  }

  const appPath = `/${pathname.split('/').slice(2).join('/')}`.replace(/\/$/, '') || '/';

  return (
    <LocaleProvider locale={segment} appPath={appPath}>
      <RouteSeo notFoundPath={notFoundPath} />
      <AppShell notFoundPath={notFoundPath} noteNotFound={noteNotFound} />
    </LocaleProvider>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <LocaleGate />
      </AuthProvider>
    </BrowserRouter>
  );
}
