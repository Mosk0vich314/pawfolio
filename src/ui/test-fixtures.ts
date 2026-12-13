// Shared test fixtures for the UI: catalog listings, quotes, histories and a hand-made projection.
import catalogJson from '../../catalog/ch.json'
import { validateCatalog } from '../domain/catalog'
import type { CashMove, Trade } from '../domain/portfolio'
import type { ProjectionResult } from '../domain/projection'
import type { CatalogEntry, HistoryFile, QuotesFile, Series } from '../domain/types'
import type { Settings } from '../data/db'

export const catalog: CatalogEntry[] = validateCatalog(catalogJson)
export const byYahoo = (yahoo: string): CatalogEntry => {
  const e = catalog.find((c) => c.yahoo === yahoo)
  if (!e) throw new Error(`no catalog entry ${yahoo}`)
  return e
}
export const VWRL = byYahoo('VWRL.SW')
export const SWDA = byYahoo('SWDA.SW')
export const IMID = byYahoo('IMID.SW')
export const CHSPI = byYahoo('CHSPI.SW')
export const AGGS = byYahoo('AGGS.SW')
export const VALL = byYahoo('VALL.SW')

/** Friday 11 December 2026, 18:00 in Zurich. */
export const NOW = '2026-12-11T17:00:00Z'

export const quotes: QuotesFile = {
  generatedAt: '2026-12-11T16:47:00Z',
  quotes: {
    'VWRL.SW': { price: 150, prevClose: 148, currency: 'CHF', asOf: '2026-12-11', stale: false },
    'SWDA.SW': { price: 110, prevClose: 111, currency: 'USD', asOf: '2026-12-11', stale: false },
    'USDCHF=X': { price: 0.8, prevClose: 0.79, currency: 'CHF', asOf: '2026-12-11', stale: false },
  },
}

export const history = (yahoo: string, currency: string, closes: Series): HistoryFile => ({
  yahoo,
  currency,
  adjusted: true,
  closes,
})

/** Short histories: the close before 1 January, before 1 December and today. */
export const shortHistories: Record<string, HistoryFile> = {
  'VWRL.SW': history('VWRL.SW', 'CHF', [['2025-12-31', 120], ['2026-11-30', 140], ['2026-12-11', 150]]),
  'SWDA.SW': history('SWDA.SW', 'USD', [['2025-12-31', 100], ['2026-11-30', 105], ['2026-12-11', 110]]),
}
export const shortFx: Record<string, Series> = {
  USDCHF: [['2025-12-31', 0.9], ['2026-11-30', 0.82], ['2026-12-11', 0.8]],
}

export const trades: Trade[] = [
  {
    id: 't1',
    date: '2026-11-03',
    listingId: VWRL.id,
    side: 'BUY',
    qty: 10,
    price: 138,
    currency: 'CHF',
    fxToBase: 1,
    costs: { commission: 1.5, stampDuty: 0.18, fxSpread: 0, total: 1.68 },
    source: 'plan',
  },
  {
    id: 't2',
    date: '2026-12-05',
    listingId: SWDA.id,
    side: 'BUY',
    qty: 5,
    price: 108,
    currency: 'USD',
    fxToBase: 0.81,
    costs: { commission: 1.5, stampDuty: 0.5, fxSpread: 0, total: 2 },
    source: 'plan',
  },
]
export const moves: CashMove[] = [
  { id: 'c1', date: '2026-11-01', amountBase: 2000, kind: 'contribution' },
  { id: 'c2', date: '2026-12-02', amountBase: 500, kind: 'contribution' },
]

export const settings = (over: Partial<Settings> = {}): Settings => ({
  base: 'CHF',
  profileId: 'ch',
  presetId: 'neo',
  plan: { monthly: 500, targets: { [VWRL.id]: 1 }, yearlyIncreasePct: 0, startMonth: '2026-11' },
  real: true,
  inflation: 0.01,
  ...over,
})

/** Month-end closes from `from` to `to` (YYYY-MM), growing by `growth` a month with a small wobble. */
export function monthlyCloses(from: string, to: string, start = 100, growth = 0.005): Series {
  const out: Series = []
  let [y, m] = from.split('-').map(Number)
  let v = start
  let i = 0
  const key = () => `${y}-${String(m).padStart(2, '0')}`
  while (key() <= to) {
    out.push([`${key()}-28`, Math.round(v * (1 + 0.04 * Math.sin(i)) * 1e4) / 1e4])
    v *= 1 + growth
    i++
    m++
    if (m === 13) {
      m = 1
      y++
    }
  }
  return out
}

/** A hand-made projection over `years` years (values in CHF), for screen tests. */
export function fakeProjection(years = 20, over: Partial<ProjectionResult['meta']> = {}): ProjectionResult {
  const months = Array.from({ length: Math.round(years * 12) + 1 }, (_, t) => t)
  const contributed = months.map((t) => 10_000 + 500 * t)
  return {
    months,
    p10: months.map((t) => contributed[t] * (1 - 0.0005 * t)),
    p50: months.map((t) => contributed[t] * (1 + 0.002 * t)),
    p90: months.map((t) => contributed[t] * (1 + 0.005 * t)),
    contributed,
    probBelowContributed: 0.16,
    oneYearFallP10: -0.156,
    worstLastYear: 160_400,
    meta: {
      method: 'block-bootstrap',
      blockMonths: 12,
      nPaths: 5000,
      seed: 42,
      historyStart: '2012-05-31',
      historyYears: 14.5,
      limiting: ['VWRL'],
      warning: 'short',
      ...over,
    },
  }
}
