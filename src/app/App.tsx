import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import logo from '../../web/assets/logo-blue-header.png';
import footerLogo from '../../web/assets/logo-white-header.png';
import { AdminWorkspace } from '../features/admin/AdminWorkspace';
import { CertificateIssuePage } from '../features/certificates/CertificateIssuePage';
import { AuthProvider } from '../features/auth/AuthProvider';
import { LoginPage } from '../features/auth/LoginPage';
import { RoleWorkspace } from '../features/workspaces/RoleWorkspace';
import { detectLocale, isLocale, LocaleProvider, LOCALES, rememberLocale, useLocale } from '../i18n/locale';
import { ui } from '../i18n/ui';
import { authenticatedRoutes, programRoutes, publicRoutes } from './routeRegistry';
import '../i18n/language-switcher.css';

const STATIC_PATHS = new Set(['/', '/about']);

/** Hands the home and about routes back to the protected static design pages. */
function StaticRedirect({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return null;
}

function NotFound() {
  const { tr, href } = useLocale();
  return (
    <section className="page-banner">
      <div className="wrap">
        <h1>{tr(ui.pageNotFound)}</h1>
        <p>
          <Link className="button button-light" to={href('/')}>{tr(ui.backHome)}</Link>
        </p>
      </div>
    </section>
  );
}

function AppShell() {
  const location = useLocation();
  const { locale, appPath, href, tr } = useLocale();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [programsOpen, setProgramsOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const programsButtonRef = useRef<HTMLButtonElement>(null);

  function closeNavigation() {
    setNavigationOpen(false);
    setProgramsOpen(false);
  }

  const languageTarget = (next: (typeof LOCALES)[number]) => {
    if (appPath === '/') return '/';
    return `/${next}${appPath}`;
  };

  return (
    <>
      <a className="skip-link" href="#main-content">{tr(ui.skip)}</a>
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
        <div className="header-inner wrap">
          <Link className="brand" to={href('/')} aria-label={tr(ui.brandHome)}>
            <img src={logo} alt="TKA Egypt" />
          </Link>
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
                <a href="/web/programs.html">{tr(ui.allPrograms)}</a>
                {programRoutes.map((route) => (
                  <a key={route.path} href={`/web${route.path}.html`} onClick={closeNavigation}>{route.label}</a>
                ))}
              </div>
            </div>
            <a className="nav-link" href="/web/admissions.html">{tr(ui.admissions)}</a>
            <a className="nav-link" href="/web/certificate.html">{tr(ui.certificate)}</a>
          </nav>
          <a className="login-button" href="/web/login.html" onClick={closeNavigation}>{tr(ui.login)}</a>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        <Routes location={{ ...location, pathname: appPath }}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/certificate" element={<CertificateIssuePage />} />
          {publicRoutes.filter((r) => r.path !== '/login' && r.path !== '/certificate').map((route) => (
            <Route key={route.path} path={route.path} element={route.element} />
          ))}
          {authenticatedRoutes.map((route) => (
            <Route key={route.path} path={route.path} element={route.element} />
          ))}
          <Route path="/admin/*" element={<AdminWorkspace />} />
          <Route path="/student/*" element={<RoleWorkspace />} />
          <Route path="/trainer/*" element={<RoleWorkspace />} />
          <Route path="/guardian/*" element={<RoleWorkspace />} />
          <Route path="/supervisor/*" element={<RoleWorkspace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>

      <div className="home-footer-frame">
        <footer className="site-footer">
          <div className="wrap footer-main">
            <div className="footer-brand">
              <Link to={href('/')} aria-label={tr(ui.brandHome)} onClick={closeNavigation}>
                <img src={footerLogo} alt="TKA Egypt" />
              </Link>
              <p>{tr(ui.tagline)}</p>
            </div>
            <div className="footer-links">
              <div>
                <p className="footer-label">{tr(ui.explore)}</p>
                <Link to={href('/')} onClick={closeNavigation}>{tr(ui.home)}</Link>
                <Link to={href('/about')} onClick={closeNavigation}>{tr(ui.about)}</Link>
                <a href="/web/programs.html">{tr(ui.programs)}</a>
              </div>
              <div>
                <p className="footer-label">{tr(ui.quickLinks)}</p>
                <a href="/web/admissions.html">{tr(ui.admissions)}</a>
                <a href="/web/certificate.html">{tr(ui.certificate)}</a>
                <a href="/web/login.html">{tr(ui.login)}</a>
              </div>
            </div>
          </div>
          <div className="wrap footer-bottom">
            <span>© {new Date().getFullYear()} TKA Egypt</span>
            <span>{tr(ui.tagline)}</span>
            <nav className="footer-language" aria-label={tr(ui.language)}>
              {LOCALES.map((next) => (
                next === locale ? (
                  <span key={next} aria-current="true">{next === 'ar' ? tr(ui.swatchArabic) : tr(ui.swatchEnglish)}</span>
                ) : (
                  <Link
                    key={next}
                    to={languageTarget(next)}
                    onClick={() => rememberLocale(next)}
                  >
                    {next === 'ar' ? tr(ui.swatchArabic) : tr(ui.swatchEnglish)}
                  </Link>
                )
              ))}
            </nav>
            <a href="/web/privacy.html">{tr(ui.privacy)}</a>
          </div>
        </footer>
      </div>
    </>
  );
}

function LocaleGate() {
  const { pathname, search, hash } = useLocation();
  const segment = pathname.split('/')[1];

  if (!isLocale(segment)) {
    return <Navigate to={`/${detectLocale()}${pathname === '/' ? '' : pathname}${search}${hash}`} replace />;
  }

  const appPath = `/${pathname.split('/').slice(2).join('/')}`.replace(/\/$/, '') || '/';

  if (STATIC_PATHS.has(appPath)) {
    return <StaticRedirect to={appPath} />;
  }

  return (
    <LocaleProvider locale={segment} appPath={appPath}>
      <AppShell />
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
