# Pawfolio (working name): design

Date: 2026-12-13. Status: draft for the user's approval. The name is provisional; the user will pick the final one.

## Intent and why

A training ground for long-term investing with simulated money. The user wants to understand how to invest for the
long term before putting real money in, probably as a fixed monthly amount (a savings plan). The app should teach the
habits that matter for that (investing every month, staying diversified, not reacting to daily swings) and show
honest long-range projections.

It is a phone PWA in the style of the user's best apps (gomuTrainer, movieDatabase): something they use every week
and show to friends. It must look cared-for and playful, with a cat theme built on the user's own cat photos.

The user lives in Switzerland and invests in CHF for now, but may move: country and currency are settings, not
assumptions baked into the code.

## Goals

1. **Simulated portfolio.** Buy and sell at downloaded market prices, in the base currency, with a cash balance.
2. **Simulated monthly savings plan.** The user sets a monthly amount and target weights. Each month the app asks for
   "this month's contribution"; confirming buys at current prices by the target weights, and the user may deviate.
3. **Home screen**, top to bottom:
   - the cat card: a cat photo and one line that react to the user's habits (not to the market);
   - portfolio value and change since 1 January;
   - "what moved you today": holdings sorted by their impact on the portfolio in base currency (weight x price change),
     not by percentage change;
   - a small fan chart of the long-range projection, linking to the forecast screen.
4. **Forecast screen.** Monte Carlo fan chart (pessimistic p10, median p50, optimistic p90) of the current mix with the
   monthly plan, over a chosen number of years, with the total contributed and the probability of ending below it, in
   nominal or today's money. Port of `investorEasy/investoreasy/projection.py` (`simulate`, bootstrap of historical
   monthly returns of the mix). The wording must say it is a plausible range drawn from the past, not a prediction.
5. **Starter catalog.** About ten broad, low-cost ETFs suited to the country profile (Switzerland first): global
   equity, emerging markets, bonds, home market. Each has a card: what it holds, yearly cost (TER), domicile, trading
   currency and exchange, and its worst fall in past crises computed from the price history. The user can also add any
   other ticker (see Data pipeline).
6. **Decision diary.** Each buy or sell can carry a one-line reason. After six months the app shows how each decision
   did against putting the same money in a simple global ETF (the benchmark).
7. **Cats.** The cat card has a few moods driven by habits, and milestones unlock new photos into a collection
   (details below). The user supplies all photos; the build ships labelled placeholders at the right resolution.
8. **Settings.** Country profile and base currency (default Switzerland, CHF); changing them converts displayed values
   and switches the catalog and the tax notes. Transactions keep their original currency and FX rate, so history stays
   correct.
9. **Data safety and sync.** Data lives on the device (IndexedDB) with `navigator.storage.persist()`, JSON export and
   import from day one, and sync to a private GitHub gist as in movieDatabase (`js/sync.js`).
10. **Italian interface**, with a visible note that this is a simulation, not financial advice.

## Non-goals (for the first version)

Real money or broker connections; tax calculation (only short explanatory notes per country); individual bonds,
options and structured products; push notifications (they need a server); the historical "what if" backtest page of
investorEasy (a good later addition: `backtest.py` can be ported the same way).

## Anti-goals (failure even if it works)

- Anything that pushes short-term trading: flashing red/green tickers, alerts on daily moves, rewards for trading often.
  The cat rewards consistency and diversification, never activity or market gains.
- A forecast shown as a single line or a promise.
- Prices that silently stop updating: every price shows when it was downloaded, and the app warns when prices are more
  than one day old on a weekday.
- Losing the user's data.
- Ticker facts written from memory: every catalog fact comes from the issuer's official page, with the source and date
  recorded in the catalog file.

## Constraints

Static PWA on GitHub Pages, no server of our own. Prices come from Yahoo Finance through the unofficial `yfinance`
library: free, delayed, and it can fail or change without notice. Solo hobby project built with Claude Code in
evenings; low maintenance matters more than features.

## Approaches considered

1. **Prices downloaded into the repository by a scheduled GitHub Action (chosen).** A Python job reusing
   investorEasy's tested data code writes price files that the app reads. No server, no key on the phone, free, and
   the history for projections is ready. Cost: prices update about hourly, and a newly added ticker appears at the next
   run (or on an "update now" request).
2. **A small Cloudflare Worker that fetches Yahoo on demand.** Any ticker instantly, about 15 minutes delayed. Rejected:
   one more service to maintain, data code rewritten in JavaScript, and Yahoo's unofficial endpoints can break.
3. **A free finance API called from the phone (Twelve Data, Finnhub and similar).** Rejected: the key would be
   visible in the app, free limits are tight, and coverage of Swiss-listed ETFs is unverified.

The user picked approach 1.

## Decisions taken

- **Schedule** (agreed with the user): hourly on weekdays from 09:00 to 22:00 Europe/Zurich, at an odd minute (for
  example :17) because GitHub warns that scheduled runs are delayed at the start of each hour, plus one run after the
  US close for final closing prices. Use the workflow `timezone:` key (cron defaults to UTC). The builder verifies
  the SIX and US trading hours before fixing the times.
- **Update now:** a button that triggers the workflow via `workflow_dispatch` with the user's GitHub token (the same
  token setup as the gist sync).
- **Repository is public:** it holds only prices and the ticker list; the portfolio stays on the device and in the
  private gist. GitHub disables scheduled workflows in public repositories after 60 days without activity; the price
  commits probably count as activity (unverified), and the staleness warning covers the case where they don't.
- **Stack (my call):** React + TypeScript + Vite + `vite-plugin-pwa` + `idb`, as in budgetAnalyzer; deployed by a
  GitHub Actions build to Pages.

## Data pipeline

- `data/tickers.json`: catalog tickers plus tickers the user added. The app adds a ticker by committing to this file
  through the GitHub API, then triggering the workflow.
- `scripts/fetch_prices.py` (adapted from `investorEasy/investoreasy/data.py`, with its tests): writes
  `data/quotes.json` (last price, currency, timestamp per ticker), `data/history/<ticker>.json` (daily closes, as
  much history as Yahoo gives) and `data/fx.json` (FX rates to the supported base currencies). It handles pence
  quotes and failures as investorEasy does: a failed ticker keeps its last good price and is flagged.
- The workflow commits only when files changed. The app fetches these files from the Pages site and caches them for
  offline use.

## Cats

Moods of the cat card (default rules, thresholds left to the builder to tune):

| Mood | When |
|---|---|
| proud | this month's contribution is done |
| waiting | the month's contribution is still pending |
| thoughtful | one holding exceeds a concentration threshold, or a sale followed a sharp drop (possible panic sale) |
| dozing | nothing to do |

Milestones that unlock collection photos: first contribution, 3, 6 and 12 months of contributions in a row, first
diversified portfolio, a whole year without panic sales, and similar.

Placeholder images, each a flat image with its slot name and pixel size written on it, in `public/cats/`:

| Slot | Count | Size (px) |
|---|---|---|
| Cat card, one per mood | 4 | 1080 x 1080 |
| Milestone collection | 12 | 800 x 800 |
| Empty states (no portfolio, no prices, offline) | 3 | 1200 x 800 |
| App icon (regular and maskable) | 2 | 512 x 512 |
| App icon small | 1 | 192 x 192 |
| Apple touch icon | 1 | 180 x 180 |

## Left to the builder

The chart library; the visual style within "cared-for, playful, cats" (use the frontend design skills and show the
user mockups before building screens); the exact mood thresholds; the list of catalog ETFs (verified from official
sources, then shown to the user); how the math from investorEasy is ported and tested in TypeScript (port the existing
pytest cases as golden values); the set of supported base currencies beyond CHF, EUR and USD.
