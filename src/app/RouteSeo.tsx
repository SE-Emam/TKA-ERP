import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useLocale } from '../i18n/locale';
import { applyRouteSeo } from '../lib/seo';
import { programs } from './publicPages';

/**
 * Applies the per-route document metadata (title, description, canonical,
 * social preview, language alternates and the index/noindex rule).
 *
 * Rendered inside the locale provider so it can read the active language and
 * the locale-free route path.
 */
export function RouteSeo({ notFoundPath }: { notFoundPath: string | null }) {
  const { appPath, locale } = useLocale();
  const { pathname } = useLocation();
  // The address that rendered the not-found screen, compared with the live
  // address, so leaving the screen needs no reset (the same comparison the
  // language switcher makes).
  const notFound = notFoundPath !== null && notFoundPath === pathname;

  useEffect(() => {
    const path = appPath === '' ? '/' : appPath;
    const program = programs.find((item) => item.id === path.slice(1));

    applyRouteSeo({
      path,
      locale,
      notFound,
      program: program
        ? {
            title: program.title[locale],
            summary: (program.metaDescription ?? program.summary)[locale],
            // Owner decision 2026-12-21: a programme marked not visible has no
            // route at all, so this rule cannot match one today. It stays for a
            // page that must remain live while staying out of the index.
            hidden: program.visible === false,
          }
        : undefined,
    });
  }, [appPath, locale, notFound]);

  return null;
}
