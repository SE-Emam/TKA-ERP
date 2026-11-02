import { readdir, readFile } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));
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
            /<script src="(app|pages)\.js" defer><\/script>/g,
            '<script type="module" src="$1.js"></script>',
          );
        },
      },
    },
    {
      name: 'emit-original-web-assets',
      async generateBundle() {
        const assetsDirectory = resolve(projectRoot, 'web/assets');
        const directories = [assetsDirectory];

        while (directories.length > 0) {
          const directory = directories.pop();
          if (!directory) continue;

          for (const entry of await readdir(directory, { withFileTypes: true })) {
            if (entry.name === '.DS_Store') continue;

            const entryPath = resolve(directory, entry.name);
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
      input: [
        'index.html',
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
      ],
    },
  },
});
