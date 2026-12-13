import { catMood, concentrationIssues, milestones } from './cat'
import type { HabitState, MilestoneId } from './cat'
import type { CashMove, Trade, Valuation } from './portfolio'
import type { CatalogEntry, Role, Series } from './types'

const noCosts = { commission: 0, fxSpread: 0, stampDuty: 0, total: 0 }

function trade(p: Partial<Trade> & Pick<Trade, 'side' | 'date'>): Trade {
  return { id: `${p.side}-${p.date}`, listingId: 'A', qty: 10, price: 100, currency: 'CHF', fxToBase: 1, costs: noCosts, source: 'plan', ...p }
}

function contribution(month: string, day = '05'): CashMove {
  return { id: `c-${month}`, date: `${month}-${day}`, amountBase: 500, kind: 'contribution' }
}

/** Contributions in consecutive months, starting at `from` (YYYY-MM), `n` of them. */
function contributions(from: string, n: number): CashMove[] {
  const [y, m] = from.split('-').map(Number)
  return Array.from({ length: n }, (_, i) => {
    const idx = y * 12 + (m - 1) + i
    return contribution(`${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`)
  })
}

function entry(breadth: CatalogEntry['breadth'], role: Role = 'equity_global'): CatalogEntry {
  return { breadth, role } as CatalogEntry
}

function valuation(weights: Record<string, number>): Valuation {
  const items = Object.entries(weights).map(([listingId, weight]) => ({ listingId, valueBase: weight * 1000, weight, stale: false, asOf: '2026-12-12' }))
  return { total: 1000, cash: 1000 * (1 - Object.values(weights).reduce((a, b) => a + b, 0)), items }
}

function state(p: Partial<HabitState> = {}): HabitState {
  return { trades: [], moves: [], planHistory: [], rebalances: [], valuation: null, entries: new Map(), series: new Map(), now: '2026-12-13', ...p }
}

const unlocked = (p: Partial<HabitState>): MilestoneId[] => milestones(state(p))

describe('concentrationIssues', () => {
  const entries = new Map<string, CatalogEntry | { breadth: 'single' }>([
    ['STOCK', { breadth: 'single' }],
    ['NARROW', entry('narrow', 'other')],
    ['WORLD', entry('broad')],
  ])

  it('flags a single stock above 10%', () => {
    expect(concentrationIssues(valuation({ STOCK: 0.12 }), entries)).toEqual(['single:STOCK'])
  })

  it('does not flag a single stock at 10% or below', () => {
    expect(concentrationIssues(valuation({ STOCK: 0.1 }), entries)).toEqual([])
  })

  it('flags a narrow fund above 20% but not at 20%', () => {
    expect(concentrationIssues(valuation({ NARROW: 0.21 }), entries)).toEqual(['narrow:NARROW'])
    expect(concentrationIssues(valuation({ NARROW: 0.2 }), entries)).toEqual([])
  })

  it('never flags a broad ETF, even at 60%', () => {
    expect(concentrationIssues(valuation({ WORLD: 0.6 }), entries)).toEqual([])
  })

  it('lists every issue and skips listings with no catalog entry', () => {
    const v = valuation({ STOCK: 0.15, NARROW: 0.25, WORLD: 0.3, UNKNOWN: 0.3 })
    expect(concentrationIssues(v, entries)).toEqual(['single:STOCK', 'narrow:NARROW'])
  })
})

describe('catMood', () => {
  const base = { monthStatus: 'done' as const, issues: [] as string[], recentPanicSale: false, hasPortfolio: true }

  it('is proud when the month is done and the portfolio is calm', () => {
    expect(catMood(base)).toBe('proud')
  })

  it('is waiting when the contribution is pending', () => {
    expect(catMood({ ...base, monthStatus: 'pending' })).toBe('waiting')
  })

  it('is dozing when there is no portfolio and nothing is pending', () => {
    expect(catMood({ ...base, hasPortfolio: false })).toBe('dozing')
  })

  it('is thoughtful on concentration issues, over every other state', () => {
    expect(catMood({ ...base, issues: ['single:X'] })).toBe('thoughtful')
    expect(catMood({ ...base, issues: ['single:X'], monthStatus: 'pending' })).toBe('thoughtful')
    expect(catMood({ ...base, issues: ['single:X'], hasPortfolio: false })).toBe('thoughtful')
  })

  it('is thoughtful after a possible panic sale, over every other state', () => {
    expect(catMood({ ...base, recentPanicSale: true })).toBe('thoughtful')
    expect(catMood({ ...base, recentPanicSale: true, monthStatus: 'pending' })).toBe('thoughtful')
  })

  it('puts waiting before proud and dozing', () => {
    expect(catMood({ ...base, monthStatus: 'pending', hasPortfolio: false })).toBe('waiting')
  })
})

describe('milestones', () => {
  it('unlocks nothing for an empty state', () => {
    expect(unlocked({})).toEqual([])
  })

  it('a deposit outside the plan unlocks nothing, whatever the months it covers', () => {
    const deposits: CashMove[] = contributions('2024-01', 24).map((m) => ({ ...m, kind: 'deposit' }))
    expect(unlocked({ moves: deposits, now: '2026-12-13' })).toEqual([])
  })

  it('first_contribution: at the first contribution', () => {
    expect(unlocked({ moves: [contribution('2026-12')] })).toEqual(['first_contribution'])
  })

  it('months_3, months_6, months_12, months_24 unlock exactly at their month counts', () => {
    const at = (n: number) => unlocked({ moves: contributions('2024-01', n), now: '2026-12-13' })
    expect(at(2)).not.toContain('months_3')
    expect(at(3)).toContain('months_3')
    expect(at(5)).not.toContain('months_6')
    expect(at(6)).toContain('months_6')
    expect(at(11)).not.toContain('months_12')
    expect(at(12)).toContain('months_12')
    expect(at(23)).not.toContain('months_24')
    expect(at(24)).toContain('months_24')
  })

  it('counts distinct months, so a second contribution in a month adds nothing', () => {
    const moves = [contribution('2026-10'), contribution('2026-10', '20'), contribution('2026-11')]
    expect(unlocked({ moves })).not.toContain('months_3')
  })

  it('first_diversified: two broad funds of different roles', () => {
    const entries = new Map([['W', entry('broad', 'equity_global')], ['B', entry('broad', 'bond_chf')], ['N', entry('narrow', 'equity_ch')]])
    expect(unlocked({ entries, valuation: valuation({ W: 0.5, B: 0.5 }) })).toContain('first_diversified')
    // Two broad funds of the same role qualify only through the global-equity rule; a narrow fund is never a broad one.
    const twice = new Map([['W', entry('broad', 'equity_global')], ['W2', entry('broad', 'equity_global')]])
    expect(unlocked({ entries: twice, valuation: valuation({ W: 0.5, W2: 0.5 }) })).toContain('first_diversified')
    const bondsOnly = new Map([['B', entry('broad', 'bond_chf')], ['N', entry('narrow', 'equity_ch')]])
    expect(unlocked({ entries: bondsOnly, valuation: valuation({ B: 0.5, N: 0.5 }) })).not.toContain('first_diversified')
  })

  it('first_diversified: one broad global equity fund is enough', () => {
    const entries = new Map([['W', entry('broad', 'equity_global')]])
    expect(unlocked({ entries, valuation: valuation({ W: 1 }) })).toContain('first_diversified')
  })

  it('first_diversified: a single bond fund, a single stock or no portfolio is not', () => {
    const entries = new Map<string, CatalogEntry | { breadth: 'single' }>([['B', entry('broad', 'bond_chf')], ['S', { breadth: 'single' }]])
    expect(unlocked({ entries, valuation: valuation({ B: 1 }) })).not.toContain('first_diversified')
    expect(unlocked({ entries, valuation: valuation({ S: 1 }) })).not.toContain('first_diversified')
    expect(unlocked({ entries, valuation: null })).not.toContain('first_diversified')
  })

  it('first_reason: a manual trade with a non-empty reason', () => {
    const t = (p: Partial<Trade>) => trade({ side: 'BUY', date: '2026-03-01', source: 'manual', ...p })
    expect(unlocked({ trades: [t({ reason: 'Ho letto un libro' })] })).toContain('first_reason')
    expect(unlocked({ trades: [t({ reason: '   ' })] })).not.toContain('first_reason')
    expect(unlocked({ trades: [t({})] })).not.toContain('first_reason')
    expect(unlocked({ trades: [t({ source: 'plan', reason: 'x' })] })).not.toContain('first_reason')
  })

  it('held_6_months: a position held continuously for six calendar months', () => {
    const buy = trade({ side: 'BUY', date: '2026-06-13' })
    expect(unlocked({ trades: [buy], now: '2026-12-12' })).not.toContain('held_6_months')
    expect(unlocked({ trades: [buy], now: '2026-12-13' })).toContain('held_6_months')
  })

  it('held_6_months: a sale before six months resets the clock; a later buy starts a new holding', () => {
    const trades = [
      trade({ side: 'BUY', date: '2026-01-10' }),
      trade({ side: 'SELL', date: '2026-05-10' }),
      trade({ side: 'BUY', date: '2026-06-01' }),
    ]
    expect(unlocked({ trades, now: '2026-11-30' })).not.toContain('held_6_months')
    expect(unlocked({ trades, now: '2026-12-01' })).toContain('held_6_months')
  })

  it('held_6_months: a partial sale keeps the holding going, and a long closed holding still counts', () => {
    const partial = [trade({ side: 'BUY', date: '2026-01-10' }), trade({ side: 'SELL', date: '2026-03-10', qty: 4 })]
    expect(unlocked({ trades: partial, now: '2026-07-10' })).toContain('held_6_months')
    const closed = [trade({ side: 'BUY', date: '2025-01-10' }), trade({ side: 'SELL', date: '2025-08-10' })]
    expect(unlocked({ trades: closed, now: '2026-12-13' })).toContain('held_6_months')
  })

  it('rebalanced_once: after one rebalancing suggestion was acted on', () => {
    expect(unlocked({ rebalances: [] })).not.toContain('rebalanced_once')
    expect(unlocked({ rebalances: ['2026-06-01'] })).toContain('rebalanced_once')
  })

  it('plan_increase: the plan amount later rises above the first one', () => {
    const h = (...monthly: number[]) => monthly.map((m, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, monthly: m }))
    expect(unlocked({ planHistory: h(500) })).not.toContain('plan_increase')
    expect(unlocked({ planHistory: h(500, 500) })).not.toContain('plan_increase')
    expect(unlocked({ planHistory: h(500, 400) })).not.toContain('plan_increase')
    expect(unlocked({ planHistory: h(500, 600) })).toContain('plan_increase')
    // Order of the entries does not matter: the earliest month is the first amount.
    expect(unlocked({ planHistory: [{ month: '2026-05', monthly: 600 }, { month: '2026-01', monthly: 500 }] })).toContain('plan_increase')
  })

  it('year_complete: contributions in all twelve months of one calendar year', () => {
    expect(unlocked({ moves: contributions('2025-01', 11) })).not.toContain('year_complete')
    expect(unlocked({ moves: contributions('2025-01', 12) })).toContain('year_complete')
    // Twelve consecutive months that straddle two calendar years are not one calendar year.
    expect(unlocked({ moves: contributions('2025-07', 12) })).not.toContain('year_complete')
  })

  describe('year_no_panic', () => {
    const moves = [contribution('2025-12', '13'), ...contributions('2026-01', 11)]
    // The own series falls from 100 to 80 in March 2026.
    const series = new Map<string, Series>([['A', [['2026-02-01', 100], ['2026-03-01', 100], ['2026-03-20', 80], ['2026-12-01', 100]]]])

    it('unlocks twelve months after the first contribution when no sale was a possible panic sale', () => {
      expect(unlocked({ moves, series, now: '2026-12-12' })).not.toContain('year_no_panic')
      expect(unlocked({ moves, series, now: '2026-12-13' })).toContain('year_no_panic')
    })

    it('does not unlock if a sale in that year followed a fall of more than 10%', () => {
      const trades = [trade({ side: 'SELL', date: '2026-03-25' })]
      expect(unlocked({ moves, series, trades, now: '2026-12-13' })).not.toContain('year_no_panic')
    })

    it('ignores calm sales and sales after the first year', () => {
      const calm = [trade({ side: 'SELL', date: '2026-02-20' })]
      expect(unlocked({ moves, series, trades: calm, now: '2026-12-13' })).toContain('year_no_panic')
      const later = [trade({ side: 'SELL', date: '2026-12-20' })]
      const falling = new Map<string, Series>([['A', [['2026-11-20', 100], ['2026-12-20', 70]]]])
      expect(unlocked({ moves, series: falling, trades: later, now: '2026-12-21' })).toContain('year_no_panic')
    })

    it('counts a sale of a listing with no price series as a possible panic sale', () => {
      const trades = [trade({ side: 'SELL', date: '2026-03-25', listingId: 'NOSERIES' })]
      expect(unlocked({ moves, series, trades, now: '2026-12-13' })).not.toContain('year_no_panic')
    })

    it('needs a first contribution', () => {
      expect(unlocked({ now: '2030-01-01' })).not.toContain('year_no_panic')
    })
  })

  it('lists unlocked milestones in a fixed order', () => {
    const moves = contributions('2025-01', 12)
    const got = milestones(state({ moves, rebalances: ['2025-12-01'], now: '2026-12-13' }))
    expect(got).toEqual(['first_contribution', 'months_3', 'months_6', 'months_12', 'year_no_panic', 'rebalanced_once', 'year_complete'])
  })
})
