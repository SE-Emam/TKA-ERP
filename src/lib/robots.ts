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
}

export function robotsDirective({ privateRoute, hidden }: RobotsInput): string {
  if (privateRoute) return 'noindex, nofollow';
  if (hidden) return 'noindex, follow';
  return 'index, follow';
}
