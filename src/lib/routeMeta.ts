/**
 * The document metadata for a route, in one place.
 *
 * Two consumers read this: `applyRouteSeo` writes it into `document.head` at
 * runtime, and the build writes the same values into a static HTML file per
 * route and language (owner decision 2026-12-21, ق١٤). They must agree exactly,
 * or the head a crawler is served would change under hydration — so the strings
 * live here once and both readers use them.
 *
 * Every title below is the string the page itself already sets on `document`,
 * which is why some differ from the older map entries: the page's own title is
 * what a visitor sees, so it is the one the served document has to carry.
 */

export type SiteLocale = 'ar' | 'en';

export const SITE_NAME = 'TKA Egypt';

interface Copy {
  ar: string;
  en: string;
}

const PAGE_TITLES: Record<string, Copy> = {
  '/': { ar: 'TKA Egypt | تعلّم، أبدع، انمو', en: 'TKA Egypt | Learn, Make, Grow' },
  '/about': { ar: 'من نحن | TKA Egypt', en: 'About Us | TKA Egypt' },
  '/programs': { ar: 'البرامج التعليمية | TKA Egypt', en: 'Programs | TKA Egypt' },
  '/tech-makers': { ar: 'تك ميكرز | TKA Egypt', en: 'Tech Makers | TKA Egypt' },
  '/techno-math': { ar: 'تكنو ماث | TKA Egypt', en: 'Techno Math | TKA Egypt' },
  '/tech-english': { ar: 'تك إنجلش | TKA Egypt', en: 'Tech English | TKA Egypt' },
  '/admissions': { ar: 'القبول والتسجيل | TKA Egypt', en: 'Admissions | TKA Egypt' },
  '/contact-request': { ar: 'اطلب مكالمة | TKA Egypt', en: 'Request a call | TKA Egypt' },
  '/gallery': { ar: 'لقطات من أنشطتنا | TKA Egypt', en: 'Moments from our activities | TKA Egypt' },
  '/privacy': { ar: 'سياسة الخصوصية | TKA Egypt', en: 'Privacy Policy | TKA Egypt' },
  '/certificate': { ar: 'التحقق من الشهادات | TKA Egypt', en: 'Certificate Verification | TKA Egypt' },
  '/placement-test': { ar: 'اختبار تحديد المستوى | TKA Egypt', en: 'English placement test | TKA Egypt' },
  '/login': { ar: 'تسجيل الدخول | TKA Egypt', en: 'Login | TKA Egypt' },
};

const PAGE_DESCRIPTIONS: Record<string, Copy> = {
  '/gallery': {
    ar: 'صور من داخل الفروع، والاختبارات ومراجعة المشاريع، ومبادرة قادة الغد.',
    en: 'Photographs from inside the branches, from exams and project review, and from Tomorrow\u2019s Leaders.',
  },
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
  '/tech-makers': {
    ar: 'استكشف التكنولوجيا من خلال الممارسة العملية وحل المشكلات الإبداعي والمشاريع الواقعية.',
    en: 'Explore technology through guided practice, creative problem-solving, and projects.',
  },
  '/techno-math': {
    ar: 'اكتشف المفاهيم الرياضية عبر مسار تعليمي تطبيقي مرتبط بالتقنية والحوسبة.',
    en: 'Discover mathematical ideas through a practical, technology-connected learning path.',
  },
  '/tech-english': {
    ar: 'ابنِ مهارات التواصل باللغة الإنجليزية في سياق تقني وعملي متقدم.',
    en: 'Build English communication skills through a learning path connected to technology.',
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

export interface RouteMetadataInput {
  /** Route path without the locale prefix, e.g. "/programs". */
  path: string;
  locale: SiteLocale;
  /** The published origin, without a trailing slash. */
  siteUrl: string;
  /**
   * The not-found screen. An address that shows it is not a page: a canonical
   * link there tells a crawler that the address is the one true address of a
   * document, and there is no document. Empty, so the caller removes the link.
   */
  notFound?: boolean;
}

export interface RouteMetadata {
  title: string;
  /** Empty when the page has no description of its own. */
  description: string;
  /** Empty on the not-found screen, which has no canonical address. */
  canonical: string;
  alternates: { hreflang: string; href: string }[];
  ogType: string;
  ogSiteName: string;
  ogLocale: string;
  ogImage: string;
}

/**
 * The strings for one route and language. The index/noindex rule is not here:
 * it stays in src/lib/robots.ts, applied by whoever knows whether the route is
 * private or hidden.
 */
export function routeMetadata({ path, locale, siteUrl, notFound }: RouteMetadataInput): RouteMetadata {
  const normalized = path === '' ? '/' : path;

  const title = PAGE_TITLES[normalized]?.[locale] ?? SITE_NAME;
  const description = PAGE_DESCRIPTIONS[normalized]?.[locale] ?? '';
  const url = `${siteUrl}/${locale}${normalized === '/' ? '' : normalized}`;
  const alternateBase = normalized === '/' ? '' : normalized;

  return {
    title,
    description,
    // The not-found screen has no address of its own to be canonical for. The
    // status is what keeps it out of an index on a static host; this keeps the
    // head from claiming otherwise once the application is running.
    canonical: notFound ? '' : url,
    alternates: [
      { hreflang: 'en', href: `${siteUrl}/en${alternateBase}` },
      { hreflang: 'ar', href: `${siteUrl}/ar${alternateBase}` },
      { hreflang: 'x-default', href: `${siteUrl}/en${alternateBase}` },
    ],
    ogType: 'website',
    ogSiteName: SITE_NAME,
    ogLocale: locale === 'ar' ? 'ar_EG' : 'en_US',
    ogImage: `${siteUrl}/og-image.png`,
  };
}
