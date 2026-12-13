import { DEFAULT_SETTINGS } from './defaults'
import {
  buildForecastInput,
  buildHome,
  customEntry,
  effectiveSettings,
  neededData,
  planConfigured,
  runProjection,
  withCustomListings,
} from './model'
import type { AppData } from './model'
import {
  NOW,
  SWDA,
  catalog,
  history,
  monthlyCloses,
  moves,
  quotes,
  settings,
  shortFx,
  shortHistories,
  trades,
} from './test-fixtures'

const data = (over: Partial<AppData> = {}): AppData => ({
  now: NOW,
  settings: settings(),
  trades,
  moves,
  listings: catalog,
  quotes,
  quotesProblem: null,
  histories: shortHistories,
  fx: shortFx,
  ...over,
})

describe('effectiveSettings', () => {
  it('falls back to the defaults when nothing is stored', () => {
    const s = effectiveSettings(null)
    expect(s).toMatchObject({ base: 'CHF', real: true, inflation: 0.01, plan: null })
    expect(DEFAULT_SETTINGS).toMatchObject({
      base: 'CHF',
      profileId: 'ch',
      real: true,
      inflation: 0.01,
      horizonYears: 20,
      horizonChoices: [10, 20, 30],
      nPaths: 5000,
      seed: 42,
    })
  })

  it('uses the stored values when present', () => {
    expect(effectiveSettings(settings({ real: false, inflation: 0.02 }))).toMatchObject({ real: false, inflation: 0.02 })
  })

  it('carries the broker preset and the horizon, with defaults', () => {
    expect(effectiveSettings(null)).toMatchObject({ presetId: 'neobroker', horizon: 20 })
    expect(effectiveSettings(settings({ presetId: 'bank', horizonYears: 30 }))).toMatchObject({ presetId: 'bank', horizon: 30 })
  })

  it('tells whether a plan is set up: an amount and at least one fund', () => {
    expect(planConfigured(null)).toBe(false)
    expect(planConfigured({ monthly: 0, targets: {}, yearlyIncreasePct: 0, startMonth: '2026-12' })).toBe(false)
    expect(planConfigured(settings().plan)).toBe(true)
  })
})

describe('neededData', () => {
  it('asks for the history of every traded or planned listing and the FX pairs to the base currency', () => {
    const n = neededData({ settings: settings(), trades, listings: catalog })
    expect(n.histories.sort()).toEqual(['SWDA.SW', 'VWRL.SW'])
    expect(n.fxPairs).toEqual(['USDCHF'])
  })
})

describe('buildHome', () => {
  it('values the portfolio with the change over the month and since 1 January, net of contributions', () => {
    const h = buildHome(data())
    expect(h.empty).toBe(false)
    expect(h.monthLabel).toBe('dicembre 2026')
    // 10 x 150 + 5 x 110 x 0.8 + cash 678.92
    expect(h.value?.total).toBeCloseTo(2618.92, 6)
    // VWRL +100 over the month, SWDA bought this month: +0.60 after its costs.
    expect(h.value?.month?.amount).toBeCloseTo(100.6, 6)
    expect(h.value?.month?.pct).toBeCloseTo(100.6 / 2518.32, 6)
    expect(h.value?.ytd?.amount).toBeCloseTo(118.92, 6)
    expect(h.value?.ytd?.pct).toBeCloseTo(118.92 / 2500, 6)
    expect(h.pricesNote).toBe('Prezzi scaricati oggi alle 17:47')
    expect(h.staleWarning).toBeNull()
  })

  it('lists the movers of the month by impact, split into market and currency', () => {
    const { movers } = buildHome(data())
    expect(movers?.month.map((m) => m.ticker)).toEqual(['VWRL', 'SWDA'])
    expect(movers?.month[0].impactBase).toBeCloseTo(100, 6)
    expect(movers?.month[0].pct).toBeCloseTo(100 / 1400, 6)
    // SWDA: 5 x (110 - 105) x 0.82 = 20.5 market, 5 x 110 x (0.80 - 0.82) = -11 currency.
    expect(movers?.month[1].impactBase).toBeCloseTo(9.5, 6)
    expect(movers?.month[1].name).toBe(SWDA.name)
    // The split is carried to the screen for a holding in another currency [R33], and absent for a CHF one.
    expect(movers?.month[1].split?.market).toBeCloseTo(20.5, 6)
    expect(movers?.month[1].split?.currency).toBeCloseTo(-11, 6)
    expect(movers?.month[0].split).toBeNull()
  })

  it('leaves a holding out of the day movers when its previous close is unknown, instead of showing no change', () => {
    const q = { ...quotes, quotes: { ...quotes.quotes, 'VWRL.SW': { ...quotes.quotes['VWRL.SW'], prevClose: null } } }
    const { movers } = buildHome(data({ quotes: q }))
    expect(movers?.day.map((m) => m.ticker)).toEqual(['SWDA'])
    expect(movers?.month.map((m) => m.ticker)).toEqual(['VWRL', 'SWDA'])
    const noFx = { ...quotes, quotes: { ...quotes.quotes, 'USDCHF=X': { ...quotes.quotes['USDCHF=X'], prevClose: null } } }
    expect(buildHome(data({ quotes: noFx })).movers?.day.map((m) => m.ticker)).toEqual(['VWRL'])
  })

  it('lists the movers of the day from the previous closes', () => {
    const { movers } = buildHome(data())
    expect(movers?.day[0]).toMatchObject({ ticker: 'VWRL' })
    expect(movers?.day[0].impactBase).toBeCloseTo(20, 6)
    // 5 x (110 - 111) x 0.79 + 5 x 110 x (0.80 - 0.79)
    expect(movers?.day[1].impactBase).toBeCloseTo(1.55, 6)
  })

  it('shows a proud cat with the streak once the month is done', () => {
    const { cat } = buildHome(data())
    expect(cat.mood).toBe('proud')
    expect(cat.image).toMatch(/cats\/mood-proud\.jpg$/)
    expect(cat.line).toBe('Il versamento di dicembre è fatto.')
    expect(cat.detail).toBe('2 mesi di piano. Prossimo traguardo: 6 mesi.')
  })

  it('shows a waiting cat while the month is pending', () => {
    const { cat } = buildHome(data({ moves: moves.slice(0, 1), trades: trades.slice(0, 1) }))
    expect(cat.mood).toBe('waiting')
    expect(cat.line).toBe('Il versamento di dicembre ti aspetta.')
  })

  it('shows a dozing cat and the no-portfolio image when there is nothing yet', () => {
    const h = buildHome(data({ trades: [], moves: [], settings: null }))
    expect(h.empty).toBe(true)
    expect(h.cat.mood).toBe('dozing')
    expect(h.cat.image).toMatch(/cats\/empty-no-portfolio\.jpg$/)
    expect(h.cat.detail).toMatch(/primo versamento/)
    expect(h.movers).toBeNull()
  })

  it('warns when the prices are stale', () => {
    const h = buildHome(data({ now: '2026-12-15T10:00:00+01:00' }))
    expect(h.staleWarning).toBe('Prezzi non aggiornati: gli ultimi sono dell\'11.12.2026.')
  })

  it('without any prices shows the problem and no value, without crashing', () => {
    const h = buildHome(data({ quotes: null, quotesProblem: 'offline' }))
    expect(h.priceProblem).toBe('offline')
    expect(h.value).toBeNull()
    expect(h.movers).toBeNull()
    expect(h.cat.mood).toBe('proud')
  })

  it('with the last known prices still shows the value', () => {
    const h = buildHome(data({ quotesProblem: 'no-prices' }))
    expect(h.priceProblem).toBe('no-prices')
    expect(h.value?.total).toBeCloseTo(2618.92, 6)
  })

  it('does not crash when a held listing has no quote: valued at cost, left out of the movers', () => {
    const partial = { ...quotes, quotes: { ...quotes.quotes } }
    delete partial.quotes['VWRL.SW']
    const h = buildHome(data({ quotes: partial }))
    // VWRL at its cost (10 x 138 + 1.68), SWDA at today's price.
    expect(h.value?.total).toBeCloseTo(1381.68 + 440 + 678.92, 6)
    expect(h.value?.month).toBeNull()
    expect(h.movers?.month.map((m) => m.ticker)).toEqual(['SWDA'])
  })

  it('treats a deposit outside the plan as money in, not as a gain', () => {
    const deposit = { id: 'd1', date: '2026-12-10', amountBase: 50, kind: 'deposit' as const }
    const h = buildHome(data({ moves: [...moves, deposit] }))
    expect(h.value?.total).toBeCloseTo(2668.92, 6)
    expect(h.value?.month?.amount).toBeCloseTo(100.6, 6)
  })

  it('shows a visible error, not an empty value, when a sale sells more than was held on its date', () => {
    const bad = { ...trades[0], id: 'bad', date: '2026-10-01', side: 'SELL' as const, qty: 3 }
    const home = buildHome(data({ trades: [...trades, bad] }))
    expect(home.unreadable).toBe(true)
    expect(home.value).toBeNull()
    expect(buildHome(data()).unreadable).toBe(false)
    expect(buildForecastInput(data({ trades: [...trades, bad] }))).toEqual({ kind: 'unreadable' })
  })

  it('leaves the period change empty when a start price is unknown', () => {
    const h = buildHome(data({ histories: {} }))
    expect(h.value?.total).toBeCloseTo(2618.92, 6)
    expect(h.value?.month).toBeNull()
    expect(h.movers?.month).toEqual([])
    expect(h.movers?.day).toHaveLength(2)
  })
})

describe('buildForecastInput', () => {
  const longFx = { USDCHF: monthlyCloses('1999-01', '2026-11', 1.5, -0.001) }
  const longHistories = (vwrlFrom: string, swdaFrom: string) => ({
    'VWRL.SW': history('VWRL.SW', 'CHF', monthlyCloses(vwrlFrom, '2026-11')),
    'SWDA.SW': history('SWDA.SW', 'USD', monthlyCloses(swdaFrom, '2026-11', 80, 0.006)),
  })

  it('is empty with no portfolio and no plan', () => {
    expect(buildForecastInput(data({ trades: [], moves: [], settings: null }))).toEqual({ kind: 'empty' })
  })

  it('names holdings without any history', () => {
    const h = longHistories('2000-01', '2000-01')
    delete (h as Record<string, unknown>)['SWDA.SW']
    expect(buildForecastInput(data({ histories: h, fx: longFx }))).toEqual({ kind: 'no-history', missing: ['SWDA'] })
  })

  it('is too short under 10 years of common history, naming the limiting holdings', () => {
    const input = buildForecastInput(data({ histories: longHistories('2000-01', '2019-01'), fx: longFx }))
    expect(input).toMatchObject({ kind: 'too_short', limiting: ['SWDA'] })
  })

  it('treats disjoint histories as too short', () => {
    const h = {
      'VWRL.SW': history('VWRL.SW', 'CHF', monthlyCloses('2000-01', '2005-12')),
      'SWDA.SW': history('SWDA.SW', 'USD', monthlyCloses('2010-01', '2026-11')),
    }
    expect(buildForecastInput(data({ histories: h, fx: longFx }))).toMatchObject({ kind: 'too_short' })
  })

  it('projects the current mix with the plan, warning between 10 and 20 years', () => {
    const input = buildForecastInput(data({ histories: longHistories('2000-01', '2012-05'), fx: longFx }))
    if (input.kind !== 'ok') throw new Error(`expected ok, got ${input.kind}`)
    expect(input.initial).toBeCloseTo(2618.92, 6)
    expect(input.monthly).toBe(500)
    expect(input.window.limiting).toEqual(['SWDA'])
    expect(input.historyEnd).toBe('2026-11-28')
    expect(input.worst12).toBeLessThan(0.1)
    const state = runProjection(input, { years: 20, real: true, inflation: 0.01, nPaths: 200, seed: 42 })
    expect(state.kind).toBe('ready')
    if (state.kind !== 'ready') return
    expect(state.result.p50).toHaveLength(241)
    expect(state.result.meta).toMatchObject({ warning: 'short', limiting: ['SWDA'], seed: 42, nPaths: 200 })
  })

  it("uses this month's planned amount, raised by the yearly increase [R14]", () => {
    const plan = { ...settings().plan, startMonth: '2025-06', yearlyIncreasePct: 10 }
    const input = buildForecastInput(data({ settings: settings({ plan }), histories: longHistories('2000-01', '2000-01'), fx: longFx }))
    expect(input).toMatchObject({ kind: 'ok', monthly: 550 })
  })

  it("carries the chosen broker's custody fee and the plan's yearly increase into the projection [R14]", () => {
    // 11 December 2026: the next simulated month is January 2027, the first raised one.
    const plan = { ...settings().plan, yearlyIncreasePct: 10 }
    const d = data({ settings: settings({ plan, presetId: 'bank' }), histories: longHistories('2000-01', '2000-01'), fx: longFx })
    const input = buildForecastInput(d)
    if (input.kind !== 'ok') throw new Error(`expected ok, got ${input.kind}`)
    expect(input).toMatchObject({ custodyPctYear: 0.0035, yearlyIncrease: 0.1, firstIncreaseMonth: 0 })
    const state = runProjection({ ...input, initial: 0, returns: new Array(240).fill(0) }, { years: 2, real: false, inflation: 0, nPaths: 10, seed: 1 })
    if (state.kind !== 'ready') throw new Error(`expected ready, got ${state.kind}`)
    // 12 months at 550, then 12 at 605, all paid in; the fee keeps the value below what was paid
    expect(state.result.contributed[24]).toBeCloseTo(12 * 550 + 12 * 605, 6)
    expect(state.result.p50[24]).toBeLessThan(state.result.contributed[24])
    // in June the first raise is seven months away; without a raise, no increase
    const june = buildForecastInput({ ...d, now: '2026-06-15T10:00:00Z' })
    expect(june).toMatchObject({ kind: 'ok', firstIncreaseMonth: 6 })
    const none = buildForecastInput(data({ histories: longHistories('2000-01', '2000-01'), fx: longFx }))
    expect(none).toMatchObject({ kind: 'ok', custodyPctYear: 0, yearlyIncrease: 0 })
  })

  it('includes a user-added ticker in the value and the mix', () => {
    const nesn = customEntry('NESN.SW', 'CHF')
    const t = { ...trades[0], id: 't3', listingId: nesn.id, qty: 4, price: 80 }
    const q = { ...quotes, quotes: { ...quotes.quotes, 'NESN.SW': { price: 90, prevClose: 89, currency: 'CHF', asOf: '2026-12-11', stale: false } } }
    const h = { ...longHistories('2000-01', '2000-01'), 'NESN.SW': history('NESN.SW', 'CHF', monthlyCloses('2000-01', '2026-11', 50)) }
    const d = data({ trades: [...trades, t], quotes: q, listings: [...catalog, nesn], histories: h, fx: longFx })
    const input = buildForecastInput(d)
    if (input.kind !== 'ok') throw new Error(`expected ok, got ${input.kind}`)
    expect(input.initial).toBeCloseTo(2618.92 - 4 * 80 - 1.68 + 4 * 90, 6)
    expect(buildHome(d).value?.total).toBeCloseTo(input.initial, 6)
  })

  it('projects the plan alone when nothing is held yet', () => {
    const input = buildForecastInput(
      data({ trades: [], moves: [], histories: longHistories('2000-01', '2000-01'), fx: longFx }),
    )
    expect(input).toMatchObject({ kind: 'ok', initial: 0, monthly: 500 })
  })
})

describe('custom listings [R-27]', () => {
  it('builds a single-stock entry in the quoted currency', () => {
    expect(customEntry('AAPL', 'USD')).toMatchObject({
      id: 'yahoo:AAPL',
      yahoo: 'AAPL',
      historyYahoo: 'AAPL',
      currency: 'USD',
      historyCurrency: 'USD',
      breadth: 'single',
      role: 'other',
      name: 'AAPL',
    })
  })

  it('adds the quoted tickers and keeps the others pending', () => {
    const q = { ...quotes, quotes: { ...quotes.quotes, AAPL: { price: 200, prevClose: 199, currency: 'USD', asOf: '2026-12-11', stale: false } } }
    const custom = [
      { yahoo: 'AAPL', addedAt: NOW },
      { yahoo: 'NESN.SW', addedAt: NOW },
      { yahoo: 'VWRL.SW', addedAt: NOW },
    ]
    const r = withCustomListings(catalog, custom, q, [])
    expect(r.listings).toHaveLength(catalog.length + 1)
    expect(r.listings.at(-1)).toMatchObject({ id: 'yahoo:AAPL', currency: 'USD' })
    expect(r.pending).toEqual(['NESN.SW'])
  })

  it('keeps a traded ticker without a quote, in the currency of its trades', () => {
    const t = { ...trades[0], listingId: 'yahoo:NESN.SW', currency: 'CHF' }
    const r = withCustomListings(catalog, [{ yahoo: 'NESN.SW', addedAt: NOW }], null, [t])
    expect(r.listings.at(-1)).toMatchObject({ id: 'yahoo:NESN.SW', currency: 'CHF' })
    expect(r.pending).toEqual([])
  })
})
