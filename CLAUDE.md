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
npm run e2e          # build, then tests/e2e/smoke.mjs (Playwright, phone viewport, offline reload)
py -3.13 -m pytest pipeline -q   # price pipeline tests (no network)
```

## Layout

- `src/main.tsx` mounts `<App />`; `src/App.tsx` holds navigation (five tabs, "Altro" sub-screens, trade screen).
- `src/domain/`: pure logic, no I/O (money, FX, costs, portfolio, history, block-bootstrap projection, plan,
  diary, cat rules, catalog/profile validation).
- `src/data/`: IndexedDB (`db.ts`), backup, price loaders (`prices.ts`, `DATA_URL`), GitHub API and gist sync.
- `src/ui/`: screens; `models/` builds their view data (pure, tested), `components/` shared pieces, `actions.ts`
  is the only place screens write to storage, `defaults.ts` the default settings.
- Tests sit next to the code as `*.test.ts(x)`; `src/test-setup.ts` loads jest-dom. `tests/e2e/smoke.mjs` is the
  end-to-end check: it serves `data/` in place of GitHub and answers the GitHub API with 503.
- `pipeline/`: `fetch.py` downloads prices (yfinance) into `data/`; `.github/workflows/prices.yml` runs it hourly.
- `catalog/ch.json` (funds) and `profiles/ch.json` (broker tariffs, stamp duty, notes): sourced data [R41].
- `data/`: published prices read by the app (`quotes.json`, `history/`, `fx/`, `tickers.json`).
- `public/cats/`: cat photo placeholders from `scripts/make_placeholders.py` (names and sizes in README).
- `docs/design/`: chosen visual direction (B) and mockups; `docs/superpowers/`: spec and plan.
- `vite.config.ts` holds Vite, the PWA plugin (autoUpdate, runtime cache of the data files) and the Vitest config.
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
