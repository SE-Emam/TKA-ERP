/**
 * The addresses the site serves.
 *
 * The application answers every path with the same shell, so the host cannot
 * tell a real page from a mistyped one on its own. Until 2026-12-21 vercel.json
 * sent every path to /index.html with a catch-all rewrite, and the result was
 * that /en/this-page-does-not-exist-xyz answered 200 with the shell — a soft
 * 404 by Vercel's own description (vercel.com/docs/routing/custom-404-pages).
 *
 * This module is the list the host configuration is checked against: the
 * rewrites in vercel.json are exactly `expectedRewrites()` below, and
 * tests/unit/vercelRoutes.test.ts fails when the two drift apart. The build
 * publishes the shell as dist/404.html, so a path that matches no file and no
 * rewrite is answered from that page with a real 404 status.
 *
 * Adding a page therefore means adding it here, to the router, and to
 * vercel.json; the test names the missing address rather than letting a new
 * page answer 404 to a visitor.
 */

export interface RouteShape {
  /** The locale-free path, as the router registers it. */
  path: string;
  /** Whether the address carries a language prefix (/en, /ar). */
  localized: boolean;
  /**
   * Whether this address also serves everything under it. The address itself is
   * always served; this flag adds the children.
   */
  subpaths?: boolean;
  /**
   * Where this address sends a visitor when it is not a page of its own. The
   * destination is locale-free: each language is redirected to its own page.
   * A shape with a redirect keeps its children when it has any, and loses only
   * its own address from the rewrites.
   */
  redirect?: { to: string; permanent: boolean };
}

export const SERVED_ROUTE_SHAPES: RouteShape[] = [
  // The locale-free root: the application forwards it to /en or /ar.
  { path: '/', localized: false },
  // Public pages.
  { path: '/about', localized: true },
  { path: '/programs', localized: true },
  { path: '/tech-makers', localized: true },
  { path: '/techno-math', localized: true },
  { path: '/tech-english', localized: true },
  // The two hidden programmes are deliberately absent: their addresses are
  // closed (owner decision 2026-12-21, 404 form, decision memo D-02) and the
  // application registers no route for them either, so a visitor holding the
  // link gets the site's not-found screen with a 404 status. If the owner picks
  // 410 or a redirect instead, the host rule changes and this patch is re-cut
  // together with the D-02 patch.
  { path: '/admissions', localized: true },
  { path: '/contact-request', localized: true },
  { path: '/gallery', localized: true },
  { path: '/privacy', localized: true },
  // The sign-in page, the canonical dashboard alias and the administrator-only
  // registration preview.
  { path: '/login', localized: true },
  { path: '/dashboard', localized: true },
  { path: '/preview/registration', localized: true },
  // The certificate lookup, and a printed certificate read by its code.
  { path: '/certificate', localized: true },
  { path: '/placement-test', localized: true },
  {
    path: '/placement-test/certificate',
    localized: true,
    subpaths: true,
    // The address without a code is not a page: a certificate lives at
    // /placement-test/certificate/<CODE>. It answered with the site's not-found
    // screen inside a 200, so it redirects to the test instead of becoming a
    // 404 nobody asked for (owner decision 2026-12-21). The redirect matches
    // this path exactly, so the coded address underneath keeps rendering the
    // certificate; vercel.json's redirects run before its rewrites, which is
    // what makes that ordering safe.
    //
    // 307, not 301/308: a permanent redirect is cached by browsers and
    // intermediaries for as long as they choose, and undoing it is not in our
    // hands. This address has never been a page, but the site could still give
    // it a meaning later (a verification landing page next to /certificate).
    // One line flips it to permanent once the owner is sure.
    redirect: { to: '/placement-test', permanent: false },
  },
  // The five signed-in workspaces: one family per role, with the inner pages
  // under it (/student/courses, /student/lessons, …).
  { path: '/admin', localized: true, subpaths: true },
  { path: '/student', localized: true, subpaths: true },
  { path: '/trainer', localized: true, subpaths: true },
  { path: '/guardian', localized: true, subpaths: true },
  { path: '/supervisor', localized: true, subpaths: true },
];

export const LOCALE_PREFIXES = ['en', 'ar'] as const;

/** The rewrites vercel.json must carry, in the order it must carry them. */
export function expectedRewrites(): { source: string; destination: string }[] {
  const rewrites: { source: string; destination: string }[] = [];
  for (const shape of SERVED_ROUTE_SHAPES) {
    if (shape.path === '/') {
      // The locale-free root, then each language root: the application forwards
      // the first to one of the others.
      rewrites.push({ source: '/', destination: '/index.html' });
      for (const locale of LOCALE_PREFIXES) {
        rewrites.push({ source: `/${locale}`, destination: '/index.html' });
      }
      continue;
    }
    if (!shape.localized) {
      rewrites.push({ source: shape.path, destination: '/index.html' });
      continue;
    }
    for (const locale of LOCALE_PREFIXES) {
      // The shape's own address first, then everything under it. A role family
      // has to answer at its root: /en/student is where a signed-in student
      // lands on a direct load or a refresh, not only /en/student/courses.
      // Listing the children alone left every bare root answering 404 (found in
      // verification, 2026-12-21). A shape that redirects its own address is the
      // exception: it is served by expectedRedirects() instead.
      if (!shape.redirect) {
        rewrites.push({ source: `/${locale}${shape.path}`, destination: '/index.html' });
      }
      if (shape.subpaths) {
        rewrites.push({ source: `/${locale}${shape.path}/(.*)`, destination: '/index.html' });
      }
    }
  }
  return rewrites;
}

/**
 * The redirects vercel.json must carry for the addresses that are not pages.
 *
 * Vercel evaluates `redirects` before the filesystem and before `rewrites`, so
 * an exact redirect here wins over the rewrite that serves the same path's
 * children. That order is the whole behaviour: the bare address redirects, and
 * the coded address under it still renders.
 */
export function expectedRedirects(): { source: string; destination: string; permanent: boolean }[] {
  const redirects: { source: string; destination: string; permanent: boolean }[] = [];
  for (const shape of SERVED_ROUTE_SHAPES) {
    if (!shape.redirect) continue;
    if (!shape.localized) {
      redirects.push({ source: shape.path, destination: shape.redirect.to, permanent: shape.redirect.permanent });
      continue;
    }
    for (const locale of LOCALE_PREFIXES) {
      redirects.push({
        source: `/${locale}${shape.path}`,
        destination: `/${locale}${shape.redirect.to}`,
        permanent: shape.redirect.permanent,
      });
    }
  }
  return redirects;
}
