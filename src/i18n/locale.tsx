import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { setActiveLocale } from './activeLocale';
import { enDictionary } from './dictionary.en';

export type Locale = 'ar' | 'en';

export const LOCALES: readonly Locale[] = ['ar', 'en'] as const;

const STORAGE_KEY = 'tka.locale';

export function isLocale(value: string | null | undefined): value is Locale {
  return value === 'ar' || value === 'en';
}

export function readStoredLocale(): Locale | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isLocale(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function rememberLocale(locale: Locale) {
  try {
    window.localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Private browsing or blocked storage: the URL still carries the locale.
  }
}

export function detectLocale(): Locale {
  const stored = readStoredLocale();
  if (stored) return stored;

  const candidates = [navigator.language, ...(navigator.languages ?? [])]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.toLowerCase());

  if (candidates.some((value) => value.startsWith('ar'))) return 'ar';
  if (candidates.some((value) => value.startsWith('en'))) return 'en';
  return 'ar';
}

export interface LocalePair {
  ar: string;
  en: string;
}

interface LocaleContextValue {
  locale: Locale;
  dir: 'rtl' | 'ltr';
  appPath: string;
  href: (to: string) => string;
  /** Translates Arabic source copy through the English dictionary. */
  t: (source: string, vars?: Record<string, string | number>) => string;
  /** Selects a shell string that is authored in both languages. */
  tr: (pair: LocalePair) => string;
}

export const LocaleContext = createContext<LocaleContextValue | null>(null);

interface LocaleProviderProps {
  locale: Locale;
  appPath: string;
  children: ReactNode;
}

export function LocaleProvider({ locale, appPath, children }: LocaleProviderProps) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
    setActiveLocale(locale);
  }, [locale, dir]);

  const value = useMemo<LocaleContextValue>(() => {
    const t = (source: string, vars?: Record<string, string | number>) => {
      let text = locale === 'ar' ? source : enDictionary[source] ?? source;
      if (vars) {
        for (const [key, val] of Object.entries(vars)) {
          text = text.split(`{${key}}`).join(String(val));
        }
      }
      return text;
    };

    return {
      locale,
      dir,
      appPath,
      // The root must stay inside the active locale: returning a bare '/' sent
      // every logo and home link on an /ar page back through LocaleGate, which
      // re-detected the locale from storage or the browser and could land the
      // visitor on the English site.
      href: (to: string) => (to === '/' ? `/${locale}` : `/${locale}${to}`),
      t,
      tr: (pair: LocalePair) => (locale === 'ar' ? pair.ar : pair.en),
    };
  }, [locale, dir, appPath]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const value = useContext(LocaleContext);
  if (!value) throw new Error('useLocale must be used inside LocaleProvider');
  return value;
}

export function useT() {
  return useLocale().t;
}
