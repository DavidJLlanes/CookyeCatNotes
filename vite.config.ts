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
      registerType: 'autoUpdate',
      injectRegister: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        // Only Spanish-relevant font subsets are cached offline.
        globIgnores: ['**/*-vietnamese-*.woff2', '**/*-cyrillic*.woff2', '**/*-greek*.woff2'],
      },
      manifest: {
        id: base,
        name: 'CookyeCat Notes',
        short_name: 'Notas',
        description: 'Tus notas, recordatorios y listas con un diseño delicioso.',
        lang: 'es',
        start_url: base,
        scope: base,
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone'],
        orientation: 'any',
        background_color: '#F8F8F5',
        theme_color: '#F8F8F5',
        categories: ['productivity'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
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
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2022',
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@tiptap') || id.includes('node_modules/prosemirror')) return 'editor';
          if (id.includes('node_modules/motion') || id.includes('node_modules/framer-motion')) return 'motion';
          if (id.includes('node_modules/react')) return 'react';
          return undefined;
        },
      },
    },
  },
});
