/**
 * The robots directive for a route.
 *
 * The site applies its document metadata at runtime (src/lib/seo.ts), so the
 * index/noindex rule lives here, in one place, and is covered by
 * tests/unit/robots.test.ts.
 *
 * Owner decision 2026-12-21 closed the addresses of the two hidden programmes,
 * so no page uses the `hidden` branch today: a programme the owner has not made
 * visible has no route at all. The branch stays because it is the site's index
 * policy for any future page that must be live and out of the index, and
 * tests/unit/robots.test.ts still holds it.
 */

export interface RobotsInput {
  /** An authenticated workspace, the dashboard router or the sign-in page. */
  privateRoute: boolean;
  /** A live page that is deliberately kept out of the index. */
  hidden: boolean;
  /**
   * The not-found screen. It says a thing is not there, so it must not be
   * offered to an index, and there is nothing under it to follow.
   */
  notFound?: boolean;
}

export function robotsDirective({ privateRoute, hidden, notFound }: RobotsInput): string {
  if (privateRoute) return 'noindex, nofollow';
  if (notFound) return 'noindex, nofollow';
  if (hidden) return 'noindex, follow';
  return 'index, follow';
}

/** The states the placement certificate page can be in. */
export type CertificatePageState = 'loading' | 'ready' | 'missing' | 'error';

/**
 * The robots directive for the placement certificate page in each of its states.
 *
 * Only `missing` is a not-found: the code names no certificate, so the page must
 * not be offered to a crawler as a valid page. `error` is not absence — the
 * lookup could not answer and the certificate may well exist — so it stays
 * indexable, as do `ready` and `loading`.
 *
 * The status stays 200 in every state: a static host cannot know whether a code
 * exists before the page asks the database. This directive is a mitigation, not
 * a status fix, and it is described that way wherever it is reported.
 */
export function certificateRobotsDirective(state: CertificatePageState): string {
  return robotsDirective({ privateRoute: false, hidden: state === 'missing' });
}
