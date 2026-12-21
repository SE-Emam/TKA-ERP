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
import { routeMetadata, SITE_NAME, type SiteLocale } from './routeMeta';

export const SITE_URL = (import.meta.env.VITE_SITE_URL || 'https://tka-egypt.com').replace(/\/+$/, '');
export { SITE_NAME };
export const OG_IMAGE = `${SITE_URL}/og-image.png`;

export type { SiteLocale };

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

/**
 * Re-applies the robots directive after the route has already rendered.
 *
 * A page whose content is decided by a database lookup (the placement
 * certificate) only learns that its record does not exist once it has asked.
 * The status cannot change on a static host, so the page's one lever is the
 * directive: it stops offering a not-found state to a crawler. This is a
 * mitigation, not a status fix.
 */
export function setRobotsDirective(directive: string): void {
  upsertMeta('name', 'robots', directive);
}

export interface RouteSeoInput {
  /** Route path without the locale prefix, e.g. "/programs". */
  path: string;
  locale: SiteLocale;
  /** Optional program title and summary for the program detail routes. */
  program?: { title: string; summary: string; hidden?: boolean };
  /**
   * Whether the address is showing the not-found screen. It carries noindex and
   * no canonical link: a canonical there would name an address as the home of a
   * document that does not exist.
   */
  notFound?: boolean;
}

/** Removes a link element the page must not carry. */
function removeLink(rel: string): void {
  document.head.querySelector(`link[rel="${rel}"]`)?.remove();
}

/**
 * Applies the document metadata for the current route.
 *
 * `path` is the app path without the locale prefix; the published URL is
 * `/{locale}{path}` (for example /en/programs and /ar/programs).
 */
export function applyRouteSeo({ path, locale, program, notFound }: RouteSeoInput): void {
  const normalized = path === '' ? '/' : path;
  // The sign-in page and the authenticated workspaces must stay out of the
  // index; the workspace routes redirect to /login when no session exists.
  const privateRoute =
    isPrivatePath(normalized) || normalized === '/dashboard' || normalized === '/login';

  // A programme page carries its own title and summary, which the catalogue
  // owns; every other route takes its strings from the one map the build reads
  // too (src/lib/routeMeta.ts), so the served head and this one cannot drift.
  const meta = routeMetadata({ path: normalized, locale, siteUrl: SITE_URL, notFound });
  const title = program ? `${program.title} | ${SITE_NAME}` : meta.title;
  const description = program ? program.summary : meta.description;
  const url = meta.canonical;

  document.title = title;

  if (description) upsertMeta('name', 'description', description);
  upsertMeta('property', 'og:type', 'website');
  upsertMeta('property', 'og:site_name', SITE_NAME);
  upsertMeta('property', 'og:title', title);
  if (description) upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', url);
  upsertMeta('property', 'og:image', OG_IMAGE);
  upsertMeta('property', 'og:locale', meta.ogLocale);
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', title);
  if (description) upsertMeta('name', 'twitter:description', description);
  upsertMeta('name', 'twitter:image', meta.ogImage);

  // Authenticated screens must stay out of the index, and a programme the owner
  // has hidden from the public lists stays reachable but out of the index too.
  // The not-found screen is neither: it says an address is not there.
  upsertMeta('name', 'robots', robotsDirective({ privateRoute, hidden: program?.hidden === true, notFound }));

  if (meta.canonical) upsertLink('canonical', meta.canonical);
  else removeLink('canonical');
  for (const alternate of meta.alternates) {
    upsertLink('alternate', alternate.href, alternate.hreflang);
  }
}
