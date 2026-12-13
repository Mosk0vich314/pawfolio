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
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Pawfolio',
        short_name: 'Pawfolio',
        description: 'Simulazione di investimento a lungo termine, a scopo didattico.',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        lang: 'it',
        // Scope/start_url must include the base path on a project Pages site.
        scope: base,
        start_url: base,
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        // Precache the whole app shell so it works fully offline.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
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
