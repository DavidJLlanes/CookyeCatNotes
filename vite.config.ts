import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';
import pkg from './package.json' with { type: 'json' };

/**
 * Ships the ONNX runtime used by voice transcription with the app (dist/ort/),
 * so the transcription worker never loads code from a CDN. The .mjs glue is
 * served as .js: some nginx versions don't know the .mjs type and a module
 * served as octet-stream is refused.
 */
function ortAssets(): Plugin {
  const dist = dirname(createRequire(import.meta.url).resolve('@huggingface/transformers'));
  const files = [
    ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.js'],
    ['ort-wasm-simd-threaded.jsep.wasm', 'ort-wasm-simd-threaded.jsep.wasm'],
  ] as const;
  return {
    name: 'ort-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const hit = files.find(([, out]) => req.url?.endsWith(`/ort/${out}`));
        if (!hit) return next();
        res.setHeader('Content-Type', hit[1].endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        res.end(readFileSync(join(dist, hit[0])));
      });
    },
    generateBundle() {
      for (const [src, out] of files) this.emitFile({ type: 'asset', fileName: `ort/${out}`, source: readFileSync(join(dist, src)) });
    },
  };
}

/**
 * The app is served from the /notas/ sub-path — every asset, the service
 * worker scope and the manifest are resolved relative to this base.
 * Override with APP_BASE=/ for a root deployment.
 */
const base = process.env.APP_BASE ?? '/notas/';

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [
    react(),
    ortAssets(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // Not 'autoUpdate': with our own sw.ts that mode never calls onNeedRefresh
      // and turns update() into a no-op, so a new version waited until the app
      // was closed. registerServiceWorker.ts decides when to switch.
      registerType: 'prompt',
      injectRegister: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,avif,webp,mp3,mp4,ico,woff2,webmanifest}'],
        // Only Spanish-relevant font subsets are cached offline.
        // Store screenshots are only for the install sheet: never downloaded for offline use.
        globIgnores: ['**/*-vietnamese-*.woff2', '**/*-cyrillic*.woff2', '**/*-greek*.woff2', 'screenshots/**', 'splash/**', 'icons/icon-1024.png'],
      },
      manifest: {
        id: base,
        name: 'KookyeCat Notes',
        short_name: 'Notas',
        description: 'Tus notas, recordatorios y listas con un diseño delicioso.',
        lang: 'es',
        start_url: base,
        scope: base,
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone'],
        orientation: 'any',
        // Same paper as --bg and the <meta name="theme-color">: no colour jump between splash and app.
        background_color: '#F6F2EC',
        theme_color: '#F6F2EC',
        categories: ['productivity'],
        // any: every launcher size; maskable: Android adaptive icons (cat inside the safe circle);
        // monochrome: Android 13+ themed icons.
        icons: [
          { src: 'icons/icon-48.png', sizes: '48x48', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-72.png', sizes: '72x72', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-96.png', sizes: '96x96', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-128.png', sizes: '128x128', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-144.png', sizes: '144x144', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-152.png', sizes: '152x152', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-256.png', sizes: '256x256', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-384.png', sizes: '384x384', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-48.png', sizes: '48x48', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-maskable-72.png', sizes: '72x72', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-maskable-96.png', sizes: '96x96', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-maskable-128.png', sizes: '128x128', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-maskable-384.png', sizes: '384x384', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-monochrome-192.png', sizes: '192x192', type: 'image/png', purpose: 'monochrome' },
          { src: 'icons/icon-monochrome-512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
        ],
        shortcuts: [
          {
            name: 'Nueva nota',
            short_name: 'Nueva',
            url: `${base}?new=1`,
            icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }],
          },
          {
            name: 'Nueva lista',
            short_name: 'Lista',
            url: `${base}?new=list`,
            icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }],
          },
          {
            name: 'Agenda',
            short_name: 'Agenda',
            url: `${base}?section=agenda`,
            icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }],
          },
          {
            name: 'Lista de la compra',
            short_name: 'Compra',
            url: `${base}?section=shopping`,
            icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }],
          },
        ],
        // Shown by Chrome and Android in the richer install sheet.
        screenshots: [
          { src: 'screenshots/notas-escritorio.png', sizes: '1920x1200', type: 'image/png', form_factor: 'wide', label: 'Notas en el muro' },
          { src: 'screenshots/agenda-escritorio.png', sizes: '1920x1200', type: 'image/png', form_factor: 'wide', label: 'Agenda en el cuaderno de anillas' },
          { src: 'screenshots/compra-movil-productos.png', sizes: '780x1688', type: 'image/png', form_factor: 'narrow', label: 'Lista de la compra' },
          { src: 'screenshots/agenda-movil-dia-oscuro.png', sizes: '780x1688', type: 'image/png', form_factor: 'narrow', label: 'Un día de la agenda, en modo oscuro' },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2022',
    cssCodeSplit: true,
    rolldownOptions: {
      output: {
        // Named vendor chunks. React has the highest priority and is matched
        // by exact package: with the old manualChunks, '@tiptap/react' pulled
        // React itself into the editor chunk, so every page load (even the
        // lock screen) downloaded the whole editor.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|use-sync-external-store)[\\/]/, priority: 3 },
            { name: 'editor', test: /node_modules[\\/](@tiptap|prosemirror-[^\\/]+|orderedmap|rope-sequence|w3c-keyname|linkifyjs)[\\/]/, priority: 2 },
            { name: 'motion', test: /node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/, priority: 1 },
          ],
        },
      },
    },
  },
});
