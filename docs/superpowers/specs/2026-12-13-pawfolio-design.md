# Pawfolio (working name): design

Date: 2026-12-13. Status: approved by the user on 2026-12-13. The name is provisional; the user will pick the final one.

Evidence base: the research report `claude-skills/reports/Investire a lungo termine dalla Svizzera.md` (sibling repository), Part B, decisions 1-42. Numbers in brackets like
[R12] point to those decisions, which carry the sources. Items marked *judgement* have no source behind them.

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
2. **Simulated monthly savings plan.** The user sets a monthly amount and target weights. Each month the app shows a
   prefilled contribution that one tap confirms [R11]; it goes first to the holdings below their target weight, so the
   portfolio rebalances without selling [R12]. Once a year, and only if an asset class is more than 5 points off
   target, the app suggests a rebalancing sale; never monthly [R13]. Optional pre-committed yearly increase of the
   amount ("raise my plan by X% every January") [R14]. Wording: "invest money as soon as you earn it", never "buy
   cheaper" or "beat lump sum" [R15].
3. **Home screen**, top to bottom:
   - the cat card: a cat photo and one line that react to the user's habits, never to market gains or losses [R25];
   - portfolio value and its change over the month and since 1 January (default view) [R28];
   - "what moved you": holdings sorted by their impact on the portfolio in base currency (weight x price change), for
     the month by default (confirmed by the user); the day's view is one tap away, in neutral colours, amounts in CHF, no flashing arrows [R28];
   - a small fan chart of the long-range projection, linking to the forecast screen.
4. **Forecast screen.** Monte Carlo fan chart of the current mix with the monthly plan over a chosen number of years.
   - Method: block bootstrap (12-month blocks, *judgement* on the length) of the mix's monthly returns computed in the
     base currency [R16], replacing investorEasy's plain monthly bootstrap; the rest of `simulate` (contributions,
     inflation, percentiles, probability below contributed) is ported from `investorEasy/investoreasy/projection.py`.
   - Shown on the same screen: history window, method, number of paths and random seed, so a run is reproducible [R17].
   - Bands p10/p50/p90, median labelled but not dominant, plain labels such as "1 simulated path in 10 ends below this
     line", never "worst case" [R18].
   - Next to the fan: total contributed, probability of ending below it (with basis and horizon), "how much it could
     fall in one year", and a scenario repeating the worst historical 12-month fall in the last year [R19].
   - Values in today's money by default with the inflation assumption visible and a nominal toggle [R20] (confirmed by
     the user).
   - Text under the chart, following FinSO principles [R21]: "Plausible range drawn from [N] years of past returns of
     your mix, in CHF, after costs. Not a forecast: the future can be worse than the lowest band." Never call the
     projection prudent or optimistic [R22].
   - Holdings with less than 10 years of history are excluded from the bootstrap unless a declared index proxy is
     used; 10-20 years shows a warning [R5] (*judgement*).
5. **Starter catalog.** The verified Swiss shortlist of the report's Part A table: VWRL, SSAC, IMID, SWDA (global
   equity), EIMI, VFEM (emerging), CHSPI (Swiss equity), CHCORP, CSBGC7 (CHF bonds), AGGS, VAGX (global bonds hedged to
   CHF), with VALL/VALLD labelled "new" [R2]. UBS and Xtrackers funds stay out until verified on issuer documents. Each
   fund is identified by ISIN, exchange and trading currency, with the Yahoo symbol a separate verified field [R1]
   (SWDA, EIMI and IMID trade in USD on SIX). Each card shows what it holds, TER and its cost in CHF over the projection
   horizon [R7], domicile with the withholding-tax note [R38], trading currency versus currency exposure and hedging
   [R34], "history since <date>", and the worst fall in CHF from the fund's own series, with dates, basis and recovery
   time [R6]. The user can also add any other ticker (see Data pipeline).
6. **Decision diary.** Buys and sells that deviate from the plan carry a one-line reason; routine plan contributions do
   not. After six months the app compares each buy with putting the same money in VWRL.SW (the benchmark [R3]) and each
   sale with having kept the position; never with other users [R32]. A sale asks for its reason before confirming and,
   if it follows a fall, shows how long past crashes took to recover [R30].
7. **Cats.** The cat card has a few moods driven by habits, and announced, deterministic milestones unlock new photos
   into a collection [R26] (details below). The user supplies all photos; the build ships labelled placeholders.
8. **Country profile and currency.** Default Switzerland, CHF. The profile is data with source and date for each item
   [R41]: stamp duty (0.15% foreign ETFs, 0.075% Swiss ETFs, 0% foreign broker) [R8], broker cost presets, short tax
   notes (fund income taxed yearly even if reinvested, private capital gains exempt, wealth valued at the ICTax
   31 December price; never "accumulating saves tax") [R36], domicile notes, a protection card [R39]. Changing country
   or currency converts displayed values and switches catalog and notes; transactions keep their original currency and
   FX rate. Each holding's change in CHF is split into "market" and "currency" [R33], and the Swiss share of equities is
   shown next to Switzerland's world weight [R35].
9. **Data safety and sync.** Data lives on the device (IndexedDB) with `navigator.storage.persist()`, JSON export and
   import from day one, and sync to a private GitHub gist as in movieDatabase (`js/sync.js`).
10. **Costs and realism.** Every trade pays commission, FX spread and stamp duty from the chosen broker preset
   ("neobroker with savings plan", "traditional bank", "foreign broker"), plus a yearly custody fee; preset values come
   from the brokers' official tariffs at build time, with source and date [R8]. Trades happen in the real trading
   currency with conversion. Fractional shares follow the preset (on for the neobroker savings plan, off otherwise) so
   the user sees idle cash with small amounts [R9]. One clear note that simulated losses do not hurt like real ones
   [R10].
11. **Italian interface**, with a visible note that this is a simulation, not financial advice. In-app reminder only for
   the monthly contribution, at most once a month, never about prices [R29].

## Non-goals (for the first version)

Real money or broker connections; tax calculation (only short explanatory notes per country); individual bonds,
options and structured products; push notifications (they need a server); the historical "what if" backtest page of
investorEasy (a good later addition: `backtest.py` can be ported the same way); the pillar 3a account as a second
optional pot, planned for a later version with its yearly limits stored as data [R40].

## Anti-goals (failure even if it works)

- Anything that pushes short-term trading: flashing red/green tickers, alerts on daily moves, rewards, animations or
  sounds after a trade, scores tied to the number of trades, leaderboards [R24]. The cat rewards consistency and
  diversification, never activity or market gains.
- Random rewards or "jackpot" language [R26].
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

Price history: built from the oldest listing of the same ISIN, converted to CHF; never another share class or
fund [R4]. Only if that is shorter than 10 years may a declared index history be used, labelled "index history, not
the fund's", with the fund's own start date marked on charts.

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

Moods of the cat card (default rules; thresholds are *judgement* and tunable):

| Mood | When |
|---|---|
| proud | this month's contribution is done |
| waiting | the month's contribution is still pending |
| thoughtful | concentration: over 10% in a single stock or over 20-25% in a narrow fund (sector, single country other than the intended Swiss share, theme), never for a broad global ETF [R31]; or a sale after the holding fell more than 10-15% in the preceding weeks (possible panic sale) [R30] |
| dozing | nothing to do |

Streaks count months with a contribution, never app openings; a skipped month pauses the streak instead of resetting
it, and the contribution can be caught up later at current prices [R27]. Good-habit signals the cat may appreciate:
holdings kept at least six months and a yearly trading volume far below five times the portfolio, without ever
telling the user whether they are a professional trader [R37].

Milestones (announced in advance, deterministic): first contribution, 6 and 12 contribution months, first
diversified portfolio, first reason written in the diary, a position held six months, a whole year without panic
sales [R23]. They share three photos by group: steady (contributions), choices (diversified, reason), patience (six
months held, year without panic sales); see `docs/superpowers/specs/2026-12-13-fewer-milestones-design.md`.

Placeholder images, each a flat image with its slot name and pixel size written on it, in `public/cats/`:

| Slot | Count | Size (px) |
|---|---|---|
| Cat card, one per mood | 4 | 1080 x 1080 |
| Milestone collection, one per group | 3 | 800 x 800 |
| Empty states (no portfolio, no prices, offline) | 3 | 1200 x 800 |
| App icon (regular and maskable) | 2 | 512 x 512 |
| App icon small | 1 | 192 x 192 |
| Apple touch icon | 1 | 180 x 180 |

## Settled after the builder check

- Single user: friends only see the app; "update now" and adding tickers use the owner's token.
- First version supports only the Swiss profile; the structure accepts more countries.
- Costs and fractional shares: see goal 10. Short histories: see Approaches.
- Diary: see goal 6. Skipped months: see Cats.

## Left to the builder

The chart library; the visual style within "cared-for, playful, cats" (use the frontend design skills and show the
user mockups before building screens); the exact mood thresholds; the list of catalog ETFs (verified from official
sources, then shown to the user); how the math from investorEasy is ported and tested in TypeScript (port the existing
pytest cases as golden values); the set of supported base currencies beyond CHF, EUR and USD.
