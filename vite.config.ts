import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { prerenderedPages } from './src/app/publicRoutePaths';
import { routeMetadata, type SiteLocale } from './src/lib/routeMeta';
import { robotsDirective } from './src/lib/robots';

// The published product is the React application (owner decision, Nov 2026).
// The legacy static site that used to live under web/ was removed on
// 2026-12-14; its referenced images, fonts and stylesheets moved to
// src/assets/ and src/styles/ and are imported by the React application. The
// retired static URLs are still redirected to the React routes by the
// "redirects" in vercel.json, which is also where the security headers and the
// SPA fallback rewrite live: Vercel is the host and reads no other routing
// file.
// The design reference under design-preview/ was removed in the same cleanup,
// so PUBLISH_LEGACY_STATIC_PAGES stays false and its remaining inputs are left
// for a separate change.
const PUBLISH_LEGACY_STATIC_PAGES = false;

const LEGACY_STATIC_INPUTS = [
  'design-preview/about.html',
  'design-preview/index.html',
];

/**
 * Publishes the built shell as dist/404.html.
 *
 * Vercel answers a request that matches no file and no rewrite with `404.html`
 * and a 404 status (vercel.com/docs/routing/custom-404-pages). The site's
 * not-found screen lives in the application, so the shell is published under
 * that name too: a visitor sees the site's own screen in their language, and a
 * crawler gets a real 404 instead of a 200 that carries a not-found view.
 * vercel.json lists the addresses the site does serve
 * (src/app/publicRoutePaths.ts); everything else lands here.
 *
 * closeBundle, not writeBundle: the font preload links above are written into
 * index.html by another plugin's writeBundle, and the 404 page must carry them
 * too. closeBundle runs after every writeBundle hook.
 */
function emitNotFoundPage(): Plugin {
  let outDir = '';
  return {
    name: 'emit-404-page',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      if (!outDir) return;
      try {
        const html = await readFile(resolve(outDir, 'index.html'), 'utf8');
        await writeFile(resolve(outDir, '404.html'), html, 'utf8');
      } catch {
        // index.html is written by every build; when it is missing the build has
        // already failed for its own reason.
      }
    },
  };
}

/**
 * Writes one HTML file per route and language, with the head already in it.
 *
 * Owner decision 2026-12-21 (ق١٤), option A. Until now every address was served
 * the same shell, so a crawler that does not run the application — and most of
 * the ones that preview a link — read the home page's title and description on
 * every page. The build now writes the eleven public pages and the two locale
 * home pages twice, once per language, from the same strings the application
 * writes at runtime
 * (src/lib/routeMeta.ts), so the served head and the hydrated head are the same
 * values rather than two copies that can drift.
 *
 * What is written is the same shell with a different head: same scripts, same
 * styles, same body. Nothing is prerendered that must not exist — the hidden
 * programmes, the sign-in page, the workspaces and the certificate by code keep
 * the shell, and the table's own test fails if a prerendered address is not a
 * public page.
 *
 * closeBundle, not writeBundle: the font preload links are written into
 * index.html by another plugin's writeBundle, and these pages must carry them
 * too. The 404 page is copied from the same final shell.
 */
function prerenderRoutePages(): Plugin {
  const siteUrl = (process.env.VITE_SITE_URL || 'https://tka-egypt.com').replace(/\/+$/, '');
  let outDir = '';
  return {
    name: 'prerender-route-pages',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      if (!outDir) return;
      const shell = await readFile(resolve(outDir, 'index.html'), 'utf8');
      for (const page of prerenderedPages()) {
        const html = renderRoutePage(shell, page.path, page.locale as SiteLocale, siteUrl);
        const file = resolve(outDir, `.${page.file}`);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, html, 'utf8');
      }
    },
  };
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Sets a meta tag's content, or adds the tag when the shell has no such tag. */
function setMeta(html: string, attribute: 'name' | 'property', key: string, content: string): string {
  const escaped = escapeAttribute(content);
  const existing = new RegExp(`(<meta ${attribute}="${key}" content=")[^"]*(")`);
  if (existing.test(html)) return html.replace(existing, `$1${escaped}$2`);
  return html.replace('</head>', `    <meta ${attribute}="${key}" content="${escaped}" />\n  </head>`);
}

/** Sets a link's href, or adds the link when the shell has no such link. */
function setLink(html: string, rel: string, href: string, hreflang?: string): string {
  const escaped = escapeAttribute(href);
  const selector = hreflang
    ? new RegExp(`(<link rel="${rel}" hreflang="${hreflang}" href=")[^"]*(")`)
    : new RegExp(`(<link rel="${rel}" href=")[^"]*(")`);
  if (selector.test(html)) return html.replace(selector, `$1${escaped}$2`);
  const attributes = `rel="${rel}"${hreflang ? ` hreflang="${hreflang}"` : ''} href="${escaped}"`;
  return html.replace('</head>', `    <link ${attributes} />\n  </head>`);
}

/** The shell with this route's head, and nothing else changed. */
export function renderRoutePage(shell: string, path: string, locale: SiteLocale, siteUrl: string): string {
  const meta = routeMetadata({ path, locale, siteUrl });
  let html = shell;

  html = html.replace(/<html lang="[^"]*" dir="[^"]*">/, `<html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}">`);
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeAttribute(meta.title)}</title>`);
  if (meta.description) {
    html = setMeta(html, 'name', 'description', meta.description);
    html = setMeta(html, 'property', 'og:description', meta.description);
    html = setMeta(html, 'name', 'twitter:description', meta.description);
  }
  html = setMeta(html, 'property', 'og:type', meta.ogType);
  html = setMeta(html, 'property', 'og:site_name', meta.ogSiteName);
  html = setMeta(html, 'property', 'og:title', meta.title);
  html = setMeta(html, 'property', 'og:url', meta.canonical);
  html = setMeta(html, 'property', 'og:image', meta.ogImage);
  html = setMeta(html, 'property', 'og:locale', meta.ogLocale);
  html = setMeta(html, 'name', 'twitter:card', 'summary_large_image');
  html = setMeta(html, 'name', 'twitter:title', meta.title);
  html = setMeta(html, 'name', 'twitter:image', meta.ogImage);
  // A prerendered page is a public page: the sign-in page, the workspaces and
  // the hidden programmes are never written here, and the table's test says so.
  html = setMeta(html, 'name', 'robots', robotsDirective({ privateRoute: false, hidden: false }));
  html = setLink(html, 'canonical', meta.canonical);
  for (const alternate of meta.alternates) {
    html = setLink(html, 'alternate', alternate.href, alternate.hreflang);
  }
  return html;
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'enable-existing-page-scripts',
      transformIndexHtml: {
        order: 'pre',
        handler(html, context) {
          if (!context.path.startsWith('/design-preview/')) {
            return html;
          }

          return html.replace(
            /<script src="((?:\.\.\/)?)(app|pages)\.js" defer><\/script>/g,
            '<script type="module" src="$1$2.js"></script>',
          );
        },
      },
    },
{
      name: 'preload-primary-fonts',
      // The Arabic and English headings and body text wait for the webfonts,
      // which caused small layout shifts (CLS 0.097 on /ar) and delayed the
      // first text paint. Preload the two families used above the fold.
      // The HTML file only exists once the bundle is written, so the links
      // are injected afterwards.
      async writeBundle(options, bundle) {
        const directory = options.dir;
        if (!directory) return;

        // The interface and display fonts differ per direction: the Latin UI
        // uses Parkinsans + HostGrotesk, the RTL UI uses Readex Pro +
        // El Messiri (see src/styles/typography.css). The shell is shared
        // between both languages, so all four families are preloaded to keep
        // the first paint stable whichever locale is opened.
        const wanted = ['parkinsans', 'host-grotesk', 'readex-pro', 'el-messiri'];
        const fonts = Object.keys(bundle)
          .filter((fileName) => fileName.endsWith('.woff2'))
          .filter((fileName) => wanted.some((family) => fileName.includes(family)))
          .sort();
        if (!fonts.length) return;

        // The home hero is a CSS background, so the browser only discovers it
        // after the CSS and the application bundle are parsed. Preloading it
        // lets the image download in parallel with the scripts.
        const hero = Object.keys(bundle).find(
          (fileName) => fileName.includes('hero-tka') && fileName.endsWith('.webp'),
        );

        const htmlPath = resolve(directory, 'index.html');
        let html: string;
        try {
          html = await readFile(htmlPath, 'utf8');
        } catch {
          return;
        }
        if (html.includes('.woff2')) return;

        const links = fonts
          .map((fileName) => `    <link rel="preload" href="/${fileName}" as="font" type="font/woff2" crossorigin>`)
          .concat(
            hero ? [`    <link rel="preload" href="/${hero}" as="image" type="image/webp">`] : [],
          )
          .join('\n');

        await writeFile(htmlPath, html.replace('  </head>', `${links}\n  </head>`), 'utf8');
      },
    },
    emitNotFoundPage(),
    prerenderRoutePages(),
  ],
  build: {
    // Never publish source maps: a map hands a reader the original modules and
    // any comment in them. Vite's default is already false; stating it keeps a
    // later flag or a debug build from turning maps on unnoticed.
    // scripts/verify-build-output.py fails the build if a .map file or a
    // sourceMappingURL reaches dist/.
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-supabase': ['@supabase/supabase-js'],
        },
      },
      input: PUBLISH_LEGACY_STATIC_PAGES
        ? ['index.html', ...LEGACY_STATIC_INPUTS]
        : ['index.html'],
    },
  },
});
