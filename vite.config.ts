import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages project site is served from /<repo>/.
const base = '/pawfolio/'

// https://vite.dev/config/
export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      // Auto-update keeps the installed PWA in sync: Workbox content-hashes
      // every asset and swaps the service worker on each deploy.
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Pawfolio',
        short_name: 'Pawfolio',
        description: 'Simulazione di investimento a lungo termine, a scopo didattico.',
        theme_color: '#F7F8F6',
        background_color: '#F7F8F6',
        display: 'standalone',
        lang: 'it',
        // Scope/start_url must include the base path on a project Pages site.
        scope: base,
        start_url: base,
        // PNG placeholders from scripts/make_placeholders.py; Android and Chrome install prompts need 192 and 512.
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache the whole app shell, cat photos and the local Archivo font included, so it works fully offline.
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,ico,woff2}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        // Prices and history are read from raw.githubusercontent.com: network first, so they are fresh when online
        // and still readable offline from the last copy. The app fetches nothing else from this host (see DATA_URL in
        // src/data/prices.ts), so the host alone is matched.
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/raw\.githubusercontent\.com\//,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'pawfolio-data',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 80 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
  },
})
