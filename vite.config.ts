import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vite';

// PWA — spec 10.1: precache the app shell, latin woff2 fonts, models, the
// used MediaPipe wasm binary (vision_wasm_internal.wasm — the only variant
// FilesetResolver loads for this app) and data, so the offline core
// (fingerspelling, signs, avatar, TTS, Emergency) works with no network
// after the first load. /api/* stays network-only.
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // registered manually in src/main.tsx
      filename: 'sw.js',
      manifest: false, // public/manifest.webmanifest is the source of truth
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2,task,json,wasm}'],
        globIgnores: ['**/signs-backup*.json'],
        // 16 MiB: the precached vision_wasm_internal.wasm alone is ~14 MiB.
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /^\/api\//,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
});
