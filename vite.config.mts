import {defineConfig} from 'vite';
import {resolve} from 'path';
import react from '@vitejs/plugin-react';
import {VitePWA} from 'vite-plugin-pwa';
import {execSync} from 'child_process';

let gitSha = '';
let gitTime = '';
try {
  gitSha = execSync('git rev-parse --short HEAD').toString().trim();
  gitTime = execSync('git log -1 --format=%ci').toString().trim();
} catch (e) {
  console.error('Failed to get git info', e);
}

export default defineConfig({
  // depending on your application, base can also be "/"
  base: '',
  define: {
    'import.meta.env.VITE_GIT_SHA': JSON.stringify(gitSha),
    'import.meta.env.VITE_GIT_TIME': JSON.stringify(gitTime),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Arbre familial',
        short_name: 'Arbre',
        description: 'Visualiser ses arbres généalogiques, même hors ligne.',
        lang: 'fr',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#ffffff',
        icons: [
          {src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png'},
          {src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png'},
          {
            src: 'maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        // Android: "Share" from another app (mail, messages, files) offers
        // Arbre familial; see public/recevoir-sw.js.
        share_target: {
          action: './recevoir',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            files: [
              {
                name: 'fichiers',
                accept: [
                  '.ged',
                  '.gdz',
                  'application/zip',
                  'application/octet-stream',
                  'text/plain',
                  'image/*',
                ],
              },
            ],
          },
        },
        // Windows, Mac, ChromeOS: "Open with" Arbre familial on .ged and
        // .gdz files, once the app is installed; see src/util/launch_files.ts.
        file_handlers: [
          {
            action: './',
            accept: {
              'application/x-gedcom': ['.ged'],
              'application/x-gedzip': ['.gdz'],
            },
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,jpg,svg,woff2,json}'],
        // The app bundle is large (charts, PDF export); cache it whole.
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
        navigateFallback: 'index.html',
        importScripts: ['recevoir-sw.js'],
      },
    }),
    {
      name: 'strip-fontsource-woff',
      enforce: 'pre' as const,
      transform(code: string, id: string) {
        const cleanId = id.split('?', 1)[0].replace(/\\/g, '/');
        if (!cleanId.includes('/@fontsource/') || !cleanId.endsWith('.css')) {
          return null;
        }
        const stripped = code.replace(
          /,\s*url\([^)]+\.woff\)\s*format\(['"]woff['"]\)/g,
          '',
        );
        return stripped === code ? null : {code: stripped, map: null};
      },
    },
    {
      name: 'transform-index-plugin',
      transformIndexHtml(html: string) {
        // Remove Google Analytics code if VITE_GOOGLE_ANALYTICS is set to 'false'
        if (process.env.VITE_GOOGLE_ANALYTICS?.trim() === 'false') {
          return html.replace(/<!-- GOOGLE_ANALYTICS_START -->[\s\S]*?<!-- GOOGLE_ANALYTICS_END -->/, '');
        }
      },
    },
  ],
  build: {
    assetsInlineLimit(filePath: string) {
      if (/\.(woff2?|ttf)$/i.test(filePath)) {
        return false;
      }
      return undefined;
    },
  },
  resolve: {
    tsconfigPaths: true,
    alias: [
      {
        // Remove Google Analytics code if VITE_GOOGLE_ANALYTICS is set to 'false'
        // Handles both formats of import statements used in this project
        find: /\.?\.\/util\/analytics/, replacement: process.env.VITE_GOOGLE_ANALYTICS?.trim() === 'false'
          ? resolve(import.meta.dirname, 'src/util/analytics_noop.ts')
          : resolve(import.meta.dirname, 'src/util/analytics.ts')
      },
    ],
  },
  server: {
    // this ensures that the browser opens upon server start
    open: true,
    // this sets a default port to 3000
    port: 3000,
  },
});
