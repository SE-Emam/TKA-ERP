/**
 * Runtime SEO for the React application.
 *
 * The shell is a single HTML document, so the canonical URL, the social
 * preview and the language alternates have to be applied per route at
 * runtime. All titles and descriptions below are existing copy from the site
 * (the static pages' own metadata and the program summaries), not new
 * marketing text.
 */

import { robotsDirective } from './robots';

export const SITE_URL = (import.meta.env.VITE_SITE_URL || 'https://tka-egypt.com').replace(/\/+$/, '');
export const SITE_NAME = 'TKA Egypt';
export const OG_IMAGE = `${SITE_URL}/og-image.png`;

export type SiteLocale = 'ar' | 'en';

interface Copy {
  ar: string;
  en: string;
}

const PAGE_TITLES: Record<string, Copy> = {
  '/': { ar: 'TKA Egypt | تعلّم، أبدع، انمو', en: 'TKA Egypt | Learn, Make, Grow' },
  '/about': { ar: 'عن TKA Egypt', en: 'About TKA Egypt' },
  '/programs': { ar: 'البرامج | TKA Egypt', en: 'Programs | TKA Egypt' },
  '/admissions': { ar: 'القبول | TKA Egypt', en: 'Admissions | TKA Egypt' },
  '/contact-request': { ar: 'اطلب مكالمة | TKA Egypt', en: 'Request a call | TKA Egypt' },
  '/privacy': { ar: 'الخصوصية | TKA Egypt', en: 'Privacy | TKA Egypt' },
  '/certificate': { ar: 'التحقق من الشهادة | TKA Egypt', en: 'Certificate Verification | TKA Egypt' },
  '/login': { ar: 'تسجيل الدخول | TKA Egypt', en: 'Login | TKA Egypt' },
};

const PAGE_DESCRIPTIONS: Record<string, Copy> = {
  '/': {
    ar: 'استكشف برامج التعلم والمسارات العملية في TKA Egypt.',
    en: "Explore TKA Egypt's learning programs and practical pathways.",
  },
  '/about': {
    ar: 'تعرّف على TKA Egypt ونهجنا في التعلم العملي.',
    en: 'Learn about TKA Egypt and our approach to practical learning.',
  },
  '/programs': {
    ar: 'استكشف مسارات التعلم من TKA Egypt.',
    en: 'Explore learning pathways from TKA Egypt.',
  },
  '/admissions': {
    ar: 'ابدأ التسجيل في دورة TKA Egypt.',
    en: 'Start a TKA Egypt course registration.',
  },
  '/contact-request': {
    ar: 'سيب اسمك ورقمك واطلب مكالمة من أكاديمية TKA Egypt.',
    en: 'Leave your name and number and ask TKA Egypt to call you back.',
  },
  '/privacy': {
    ar: 'معلومات الخصوصية لموقع TKA Egypt.',
    en: 'Privacy information for the TKA Egypt website preview.',
  },
  '/certificate': {
    ar: 'معلومات التحقق العام من شهادات TKA Egypt.',
    en: 'Public certificate verification information for TKA Egypt.',
  },
  '/login': {
    ar: 'سجّل الدخول إلى حسابك في TKA Egypt.',
    en: 'Sign in to your TKA Egypt account.',
  },
};

/** Routes that must never be indexed: the authenticated workspaces. */
const PRIVATE_PREFIXES = ['/admin', '/student', '/trainer', '/guardian', '/supervisor', '/preview'];

export function isPrivatePath(path: string): boolean {
  return PRIVATE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

function upsertMeta(attribute: 'name' | 'property', key: string, content: string): void {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function upsertLink(rel: string, href: string, hreflang?: string): void {
  const selector = hreflang ? `link[rel="${rel}"][hreflang="${hreflang}"]` : `link[rel="${rel}"]`;
  let element = document.head.querySelector<HTMLLinkElement>(selector);
  if (!element) {
    element = document.createElement('link');
    element.setAttribute('rel', rel);
    if (hreflang) element.setAttribute('hreflang', hreflang);
    document.head.appendChild(element);
  }
  element.setAttribute('href', href);
}

export interface RouteSeoInput {
  /** Route path without the locale prefix, e.g. "/programs". */
  path: string;
  locale: SiteLocale;
  /** Optional program title and summary for the program detail routes. */
  program?: { title: string; summary: string; hidden?: boolean };
}

/**
 * Applies the document metadata for the current route.
 *
 * `path` is the app path without the locale prefix; the published URL is
 * `/{locale}{path}` (for example /en/programs and /ar/programs).
 */
export function applyRouteSeo({ path, locale, program }: RouteSeoInput): void {
  const normalized = path === '' ? '/' : path;
  // The sign-in page and the authenticated workspaces must stay out of the
  // index; the workspace routes redirect to /login when no session exists.
  const privateRoute =
    isPrivatePath(normalized) || normalized === '/dashboard' || normalized === '/login';

  const title = program
    ? `${program.title} | ${SITE_NAME}`
    : PAGE_TITLES[normalized]?.[locale] ?? SITE_NAME;
  const description = program
    ? program.summary
    : PAGE_DESCRIPTIONS[normalized]?.[locale] ?? '';

  const url = `${SITE_URL}/${locale}${normalized === '/' ? '' : normalized}`;

  document.title = title;

  if (description) upsertMeta('name', 'description', description);
  upsertMeta('property', 'og:type', 'website');
  upsertMeta('property', 'og:site_name', SITE_NAME);
  upsertMeta('property', 'og:title', title);
  if (description) upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', url);
  upsertMeta('property', 'og:image', OG_IMAGE);
  upsertMeta('property', 'og:locale', locale === 'ar' ? 'ar_EG' : 'en_US');
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', title);
  if (description) upsertMeta('name', 'twitter:description', description);
  upsertMeta('name', 'twitter:image', OG_IMAGE);

  // Authenticated screens must stay out of the index, and a programme the owner
  // has hidden from the public lists stays reachable but out of the index too.
  upsertMeta('name', 'robots', robotsDirective({ privateRoute, hidden: program?.hidden === true }));

  upsertLink('canonical', url);
  const alternateBase = normalized === '/' ? '' : normalized;
  upsertLink('alternate', `${SITE_URL}/en${alternateBase}`, 'en');
  upsertLink('alternate', `${SITE_URL}/ar${alternateBase}`, 'ar');
  upsertLink('alternate', `${SITE_URL}/en${alternateBase}`, 'x-default');
}
