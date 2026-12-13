# Pawfolio

A phone PWA for simulated long-term investing, with a cat theme. Everything is a
simulation for educational purposes; it is not financial advice. All data stays
on the device.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173/pawfolio/
npm test           # Vitest (jsdom)
npm run typecheck
npm run build && npm run preview   # production build with service worker
```

## Deploy

Pushes to `main` build and publish to GitHub Pages through
`.github/workflows/deploy.yml`. Pages must be set to the **GitHub Actions**
source (Settings, Pages).

## Stack

Vite, React, TypeScript, `vite-plugin-pwa` (Workbox, autoUpdate), `idb`,
Vitest and Testing Library. See [CLAUDE.md](./CLAUDE.md) for project rules.
