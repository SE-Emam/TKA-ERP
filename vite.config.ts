import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

// The published product is the React application (owner decision, Nov 2026).
// The legacy static pages under web/ and the design reference under
// design-preview/ stay in the repository as the protected visual contract,
// but they are not published, and their URLs are redirected to the React
// routes by public/_redirects (Cloudflare Pages). Security headers live in public/_headers.
// Set PUBLISH_LEGACY_STATIC_PAGES = true to build them again.
const PUBLISH_LEGACY_STATIC_PAGES = false;

const LEGACY_STATIC_INPUTS = [
  'design-preview/about.html',
  'design-preview/index.html',
  'web/index.html',
  'web/about.html',
  'web/programs.html',
  'web/tech-makers.html',
  'web/techno-math.html',
  'web/tech-english.html',
  'web/digitalization.html',
  'web/free-courses.html',
  'web/admissions.html',
  'web/certificate.html',
  'web/login.html',
  'web/privacy.html',
  'web/ar/index.html',
  'web/ar/about.html',
  'web/ar/programs.html',
  'web/ar/tech-makers.html',
  'web/ar/techno-math.html',
  'web/ar/tech-english.html',
  'web/ar/digitalization.html',
  'web/ar/free-courses.html',
  'web/ar/admissions.html',
  'web/ar/certificate.html',
  'web/ar/login.html',
  'web/ar/privacy.html',
];


// WebP equivalents exist and are referenced everywhere; these PNG originals
// are kept in the repository but are not published.
const UNREFERENCED_ORIGINALS = new Set([
  'web/assets/hero-tka.png',
  'web/assets/about-hero.png',
  'web/assets/logo-blue-header.png',
  'web/assets/logo-white-header.png',
]);

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'enable-existing-page-scripts',
      transformIndexHtml: {
        order: 'pre',
        handler(html, context) {
          if (!context.path.startsWith('/design-preview/') && !context.path.startsWith('/web/')) {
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
      name: 'inject-header-responsive-contract',
      transformIndexHtml(html, context) {
        if (!context.path.startsWith('/web/')) return html;

        // Owner directive 2026-11-04: the hamburger header contract applies
        // to all pages. Injected as presentation-only additions so the
        // protected files (web/*.html, web/styles.css, web/pages.js)
        // stay untouched — see public/web/header-responsive[css|-bridge.js].
        return {
          html,
          tags: [
            {
              tag: 'link',
              attrs: { rel: 'stylesheet', href: '/web/header-responsive.css' },
              injectTo: 'head',
            },
            // WCAG AA contrast correction for the static pages (protected
            // stylesheets stay untouched).
            {
              tag: 'link',
              attrs: { rel: 'stylesheet', href: '/web/a11y-contrast.css' },
              injectTo: 'head',
            },
            // Feature-scoped styles for the Tech Makers track cards
            // (src/styles/tech-makers.css is the single source; web/
            // styles.css stays protected and untouched).
            {
              tag: 'link',
              attrs: { rel: 'stylesheet', href: '/src/styles/tech-makers.css' },
              injectTo: 'head',
            },
            {
              tag: 'script',
              attrs: { type: 'module', src: '/web/header-bridge.js' },
              injectTo: 'head',
            },
          ],
        };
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
    {
      name: 'emit-original-web-assets',
      // Only the legacy static pages reference /web/assets/* by path; the
      // React application imports its assets, so the bundler emits them.
      apply: 'build',
      async generateBundle() {
        if (!PUBLISH_LEGACY_STATIC_PAGES) return;
        const assetsDirectory = resolve(projectRoot, 'web/assets');
        const directories = [assetsDirectory];

        while (directories.length > 0) {
          const directory = directories.pop();
          if (!directory) continue;

          for (const entry of await readdir(directory, { withFileTypes: true })) {
            if (entry.name === '.DS_Store') continue;


            const entryPath = resolve(directory, entry.name);
            if (UNREFERENCED_ORIGINALS.has(`${relative(projectRoot, entryPath).split(sep).join('/')}`)) {
              continue;
            }
            if (entry.isDirectory()) {
              directories.push(entryPath);
              continue;
            }

            const fileName = relative(projectRoot, entryPath).split(sep).join('/');
            this.emitFile({
              type: 'asset',
              fileName,
              source: await readFile(entryPath),
            });
          }
        }

        for (const assetName of ['header-wing-blue.png', 'header-wing-white.png']) {
          const fileName = `design-preview/assets/${assetName}`;
          this.emitFile({
            type: 'asset',
            fileName,
            source: await readFile(resolve(projectRoot, fileName)),
          });
        }
      },
    },
  ],
  build: {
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
