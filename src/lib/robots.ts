/**
 * The robots directive for a route.
 *
 * The site applies its document metadata at runtime (src/lib/seo.ts), so the
 * index/noindex rule lives here, in one place, and is covered by
 * tests/unit/robots.test.ts.
 *
 * Owner decision 2026-12-17: a programme page can be live for direct visitors
 * while staying out of the search index. Those pages keep their links
 * followable, so the directive is "noindex, follow" rather than "noindex,
 * nofollow".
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
