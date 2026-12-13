# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

Pawfolio is a phone PWA for simulated long-term investing with a cat theme. It is a
static single-page app (no backend) deployed to GitHub Pages; data lives in the
browser (IndexedDB via `idb`). Spec: `docs/superpowers/specs/2026-12-13-pawfolio-design.md`.

## Commands

```bash
npm run dev          # Vite dev server (service worker disabled)
npm test             # Vitest, jsdom, Testing Library
npm run typecheck    # tsc -b --noEmit
npm run build        # tsc -b, then vite build -> dist/ (manifest.webmanifest, sw.js)
npm run preview      # serve the production build
```

## Layout

- `src/main.tsx` mounts `<App />`; `src/App.tsx` is the root component.
- `src/test-setup.ts` loads jest-dom matchers for Vitest; tests sit next to the code as `*.test.tsx`.
- `vite.config.ts` holds Vite, the PWA plugin (autoUpdate) and the Vitest config.
- `public/` static assets; `.github/workflows/deploy.yml` publishes `dist/` to GitHub Pages.
- `.superpowers/` is local planning scratch space, git-ignored; never commit it.

## Deployment

Push to `main` runs the deploy workflow. The base path `/pawfolio/` is hard-coded in
`vite.config.ts` and in the absolute URLs of `index.html`; it must match the repo name.
Do not add a manual service worker: `vite-plugin-pwa` generates it.
Pushing, creating the GitHub repository or enabling Pages/Actions requires asking the user first.

## Global constraints

- Interface text in Italian; code, comments and commits in English.
- Visible note on every main screen footer: "Simulazione a scopo didattico, non è consulenza finanziaria."
- Base currency default CHF, country profile default `ch`; numbers formatted `de-CH` style (1'234.56).
- No push notifications; reminder only for the monthly contribution, at most once a month, never about prices [R29].
- No reward, animation, sound or confetti after a buy or sell; no trade counters; no leaderboards; no random rewards [R24][R26].
- The cat never reacts to market gains or losses [R25].
- Every catalog fact, broker tariff and tax/legal value is data with `source` URL and `accessed` date; nothing from memory [R41].
- Every projection shows history window, method, number of paths and seed [R17]; values in today's money by default [R20].
- Python is run as `py -3.13` on this PC; tests must not touch the network.
