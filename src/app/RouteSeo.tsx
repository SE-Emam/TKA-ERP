import { useEffect } from 'react';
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
export function RouteSeo() {
  const { appPath, locale } = useLocale();

  useEffect(() => {
    const path = appPath === '' ? '/' : appPath;
    const program = programs.find((item) => item.id === path.slice(1));

    applyRouteSeo({
      path,
      locale,
      program: program
        ? {
            title: program.title[locale],
            summary: (program.metaDescription ?? program.summary)[locale],
            // Owner decision 2026-12-17: a programme marked not visible stays
            // reachable by direct URL but is kept out of the search index.
            hidden: program.visible === false,
          }
        : undefined,
    });
  }, [appPath, locale]);

  return null;
}
