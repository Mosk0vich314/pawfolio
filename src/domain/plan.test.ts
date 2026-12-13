import { allocateContribution, monthKey, monthStatus, plannedAmount, rebalanceSuggestion, streak } from './plan'
import type { PlanSettings } from './plan'
import type { CashMove, Valuation } from './portfolio'
import type { BrokerPreset, CatalogEntry, CountryProfile, QuotesFile, Role } from './types'

const src = [{ url: 'https://example.test', accessed: '2026-12-13' }]

function preset(over: Partial<BrokerPreset> = {}): BrokerPreset {
  return {
    id: 't',
    label: 'Test',
    commission: { fixed: 0, pct: 0, min: 0 },
    fxSpreadPct: 0,
    custodyPctYear: 0,
    fractional: false,
    foreignBroker: true,
    sources: src,
    ...over,
  }
}

const profile: CountryProfile = {
  id: 'ch',
  currency: 'CHF',
  domicile: 'CH',
  stampDuty: { domestic: 0.00075, foreign: 0.0015, sources: src },
  brokers: [],
  benchmarkListingId: '',
  worldWeightOfHome: { value: 0.03, sources: src },
  notes: [],
}

function listing(id: string, role: Role = 'equity_global'): CatalogEntry {
  return {
    id,
    isin: id,
    exchange: 'SIX',
    currency: 'CHF',
    yahoo: id,
    historyYahoo: id,
    historyCurrency: 'CHF',
    name: id,
    issuer: 'Test',
    role,
    breadth: 'broad',
    index: 'Test',
    domicile: 'IE',
    ter: 0.002,
    distribution: 'acc',
    inception: '2020-01-01',
    isNew: false,
    holdings: 'Test',
    sources: src,
  }
}

function quotes(prices: Record<string, number>): QuotesFile {
  return {
    generatedAt: '2026-12-13T00:00:00Z',
    quotes: Object.fromEntries(
      Object.entries(prices).map(([k, price]) => [k, { price, prevClose: null, currency: 'CHF', asOf: '2026-12-12', stale: false }]),
    ),
  }
}

function val(values: Record<string, number>, cash = 0): Valuation {
  const total = Object.values(values).reduce((s, v) => s + v, cash)
  return {
    total,
    cash,
    items: Object.entries(values).map(([listingId, valueBase]) => ({ listingId, valueBase, weight: valueBase / total, stale: false, asOf: '2026-12-12' })),
  }
}

const plan = (targets: Record<string, number>): PlanSettings => ({ monthly: 500, targets, yearlyIncreasePct: 0, startMonth: '2026-01' })

describe('allocateContribution', () => {
  const listings = [listing('A'), listing('B')]
  const common = { quotes: quotes({ A: 10, B: 10 }), listings, base: 'CHF', preset: preset(), profile }

  it('skips a fund that gets no money before looking up its listing or quote', () => {
    // C is far above its target, so the whole amount goes to A; C has no quote and is not in the listings.
    const r = allocateContribution({
      ...common,
      quotes: quotes({ A: 10 }),
      amount: 100,
      cash: 0,
      plan: plan({ A: 0.5, C: 0.5 }),
      valuation: val({ C: 1000 }),
    })
    expect(r.orders.map((o) => o.listingId)).toEqual(['A'])
    expect(r.orders[0].qty).toBe(10)
    expect(r.leftoverCash).toBe(0)
  })

  it('puts the whole amount into the most underweight fund (targets 60/40, current 70/30)', () => {
    const r = allocateContribution({ ...common, amount: 10, cash: 0, plan: plan({ A: 0.6, B: 0.4 }), valuation: val({ A: 70, B: 30 }) })
    expect(r.orders.map((o) => [o.listingId, o.qty])).toEqual([['B', 1]])
    expect(r.leftoverCash).toBe(0)
  })

  it('fills each deficit in order of underweight until the amount is used', () => {
    // 100 held + 200 to invest: targets 180 / 120, deficits 110 (A) and 90 (B) use the amount exactly.
    const r = allocateContribution({ ...common, amount: 200, cash: 0, plan: plan({ A: 0.6, B: 0.4 }), valuation: val({ A: 70, B: 30 }) })
    expect(Object.fromEntries(r.orders.map((o) => [o.listingId, o.qty]))).toEqual({ A: 11, B: 9 })
    expect(r.leftoverCash).toBe(0)
  })

  it('uses cash already in the portfolio as part of the investable amount', () => {
    const r = allocateContribution({ ...common, amount: 5, cash: 5, plan: plan({ A: 0.6, B: 0.4 }), valuation: val({ A: 70, B: 30 }, 5) })
    expect(r.orders.map((o) => [o.listingId, o.qty])).toEqual([['B', 1]])
  })

  it('leaves the money as cash when the amount is below one share (whole shares)', () => {
    const r = allocateContribution({ ...common, quotes: quotes({ A: 120, B: 120 }), amount: 100, cash: 0, plan: plan({ A: 0.5, B: 0.5 }), valuation: val({ A: 100, B: 100 }) })
    expect(r.orders).toEqual([])
    expect(r.leftoverCash).toBe(100)
  })

  it('buys fractional shares, rounded down to 4 decimals, with a fractional preset', () => {
    const r = allocateContribution({
      ...common,
      quotes: quotes({ A: 120, B: 120 }),
      preset: preset({ fractional: true }),
      amount: 100,
      cash: 0,
      plan: plan({ A: 1 }),
      valuation: val({ A: 100 }),
      listings: [listing('A')],
    })
    expect(r.orders).toHaveLength(1)
    expect(r.orders[0].qty).toBeCloseTo(0.83, 2)
    expect(r.orders[0].qty).toBe(0.8333)
  })

  it('includes fees so that total spend never exceeds amount plus cash', () => {
    const p = preset({ foreignBroker: false, commission: { fixed: 0, pct: 0.01, min: 5 } })
    const r = allocateContribution({ ...common, preset: p, amount: 100, cash: 3, plan: plan({ A: 0.5, B: 0.5 }), valuation: val({ A: 100, B: 100 }) })
    const spent = r.orders.reduce((s, o) => s + o.amountBase + o.estCost.total, 0)
    expect(spent).toBeLessThanOrEqual(103)
    // 51.50 each: 4 shares + 5.00 minimum commission + 0.06 stamp duty fit (45.06), a fifth (55) does not.
    expect(r.orders.map((o) => [o.listingId, o.qty, o.amountBase, o.estCost.total])).toEqual([['A', 4, 40, 5.06], ['B', 4, 40, 5.06]])
    expect(r.leftoverCash).toBe(12.88)
  })

  it('throws when the targets do not sum to 1', () => {
    expect(() => allocateContribution({ ...common, amount: 10, cash: 0, plan: plan({ A: 0.5, B: 0.4 }), valuation: val({ A: 70, B: 30 }) })).toThrow(/sum/)
  })

  it('funds a fund that is not held yet', () => {
    const r = allocateContribution({ ...common, amount: 30, cash: 0, plan: plan({ A: 0.5, B: 0.5 }), valuation: val({ A: 100 }) })
    expect(r.orders.map((o) => [o.listingId, o.qty])).toEqual([['B', 3]])
  })
})

describe('rebalanceSuggestion', () => {
  const classOf = (id: string): Role => (id === 'S' ? 'equity_global' : 'bond_chf')
  const p = plan({ S: 0.6, B: 0.4 })

  it('suggests trades at 6 points off target', () => {
    const r = rebalanceSuggestion(val({ S: 660, B: 340 }), p, classOf, '2026-12-13', null)
    expect(r).toEqual({ sells: [{ listingId: 'S', amountBase: 60 }], buys: [{ listingId: 'B', amountBase: 60 }] })
  })

  it('does not suggest at 4 points off target', () => {
    expect(rebalanceSuggestion(val({ S: 640, B: 360 }), p, classOf, '2026-12-13', null)).toBeNull()
  })

  it('does not suggest at exactly 5 points off target', () => {
    expect(rebalanceSuggestion(val({ S: 650, B: 350 }), p, classOf, '2026-12-13', null)).toBeNull()
  })

  it('does not suggest twice within 12 months, but does after', () => {
    const v = val({ S: 660, B: 340 })
    expect(rebalanceSuggestion(v, p, classOf, '2026-12-13', '2026-01-15')).toBeNull()
    expect(rebalanceSuggestion(v, p, classOf, '2026-12-13', '2025-12-14')).toBeNull()
    expect(rebalanceSuggestion(v, p, classOf, '2026-12-13', '2025-12-13')).not.toBeNull()
  })

  it('ignores cash when measuring weights', () => {
    expect(rebalanceSuggestion(val({ S: 600, B: 400 }, 500), p, classOf, '2026-12-13', null)).toBeNull()
  })

  it('compares by role, not by listing', () => {
    const c = (id: string): Role => (id === 'B' ? 'bond_chf' : 'equity_global')
    // S1 + S2 are both equity: 62% vs 60% target, within tolerance although S2 has no target.
    expect(rebalanceSuggestion(val({ S1: 300, S2: 320, B: 380 }), plan({ S1: 0.6, B: 0.4 }), c, '2026-12-13', null)).toBeNull()
  })
})

describe('monthKey and monthStatus', () => {
  const move = (date: string, kind: CashMove['kind'] = 'contribution'): CashMove => ({ id: date, date, amountBase: 100, kind })

  it('uses Europe/Zurich: 2026-03-31T22:30:00Z is April', () => {
    expect(monthKey('2026-03-31T22:30:00Z')).toBe('2026-04')
    expect(monthKey('2026-03-31T21:30:00Z')).toBe('2026-03')
  })

  it('takes a plain date as the local date', () => {
    expect(monthKey('2026-03-31')).toBe('2026-03')
  })

  it('monthStatus is done when a contribution falls in the current Zurich month', () => {
    expect(monthStatus([move('2026-03-31T22:30:00Z')], '2026-04-10T10:00:00Z')).toBe('done')
    expect(monthStatus([move('2026-03-31T22:30:00Z')], '2026-03-31T10:00:00Z')).toBe('pending')
  })

  it('monthStatus ignores other kinds of moves', () => {
    expect(monthStatus([move('2026-04-02', 'custody_fee'), move('2026-04-03', 'withdrawal')], '2026-04-10')).toBe('pending')
  })

  it('monthStatus stays pending after a deposit outside the plan', () => {
    expect(monthStatus([move('2026-04-02', 'deposit')], '2026-04-10')).toBe('pending')
  })
})

describe('streak', () => {
  const c = (date: string): CashMove => ({ id: date, date, amountBase: 100, kind: 'contribution' })

  it('counts consecutive months and is not paused', () => {
    expect(streak([c('2026-01-05'), c('2026-02-05'), c('2026-03-05')], '2026-03-20')).toEqual({ months: 3, paused: false })
  })

  it('counts a month once however many contributions it holds', () => {
    expect(streak([c('2026-01-05'), c('2026-01-25')], '2026-01-30')).toEqual({ months: 1, paused: false })
  })

  it('pauses on a gap, keeps the count, and a late contribution does not refill the gap', () => {
    // January and February done, March missed, now April.
    expect(streak([c('2026-01-05'), c('2026-02-05')], '2026-04-10')).toEqual({ months: 2, paused: true })
  })

  it('resumes after a catch-up contribution in the current month, which counts for that month only', () => {
    const past = [c('2026-09-05'), c('2026-10-05')]
    expect(streak([...past, c('2026-12-05')], '2026-12-10')).toEqual({ months: 3, paused: false })
    expect(streak(past, '2026-12-10')).toEqual({ months: 2, paused: true })
  })

  it('does not pause a brand-new user', () => {
    expect(streak([], '2026-04-10')).toEqual({ months: 0, paused: false })
    expect(streak([c('2026-04-02')], '2026-04-10')).toEqual({ months: 1, paused: false })
  })

  it('ignores moves that are not contributions', () => {
    const fee: CashMove = { id: 'f', date: '2026-01-05', amountBase: 1, kind: 'custody_fee' }
    expect(streak([fee], '2026-02-10')).toEqual({ months: 0, paused: false })
  })

  it('does not count or extend the streak with deposits outside the plan', () => {
    const dep = (date: string): CashMove => ({ id: date, date, amountBase: 50, kind: 'deposit' })
    expect(streak([dep('2026-01-05')], '2026-01-10')).toEqual({ months: 0, paused: false })
    expect(streak([c('2026-01-05'), dep('2026-02-05')], '2026-03-10')).toEqual({ months: 1, paused: true })
  })

  it('handles the year boundary when looking at the last complete month', () => {
    expect(streak([c('2025-12-05')], '2026-01-10')).toEqual({ months: 1, paused: false })
    expect(streak([c('2025-11-05')], '2026-01-10')).toEqual({ months: 1, paused: true })
  })
})

describe('plannedAmount', () => {
  const p: PlanSettings = { monthly: 500, targets: {}, yearlyIncreasePct: 3, startMonth: '2026-03' }

  it('is the base amount until the first January after the start', () => {
    expect(plannedAmount(p, '2026-03')).toBe(500)
    expect(plannedAmount(p, '2026-12')).toBe(500)
  })

  it('grows by yearlyIncreasePct percent each January only', () => {
    expect(plannedAmount(p, '2027-01')).toBe(515)
    expect(plannedAmount(p, '2027-12')).toBe(515)
    expect(plannedAmount(p, '2028-01')).toBe(530.45)
  })

  it('does not count a January that is the start month', () => {
    expect(plannedAmount({ ...p, startMonth: '2026-01' }, '2026-06')).toBe(500)
  })
})
