import { cash, movers, positions, valuation } from './portfolio'
import type { CashMove, PricesAt, Trade, Valuation } from './portfolio'
import type { Listing, QuotesFile } from './types'

const noCosts = { commission: 0, fxSpread: 0, stampDuty: 0, total: 0 }

function trade(p: Partial<Trade> & Pick<Trade, 'side' | 'qty' | 'price'>): Trade {
  return {
    id: 't',
    date: '2026-01-02',
    listingId: 'A',
    currency: 'CHF',
    fxToBase: 1,
    costs: noCosts,
    source: 'manual',
    ...p,
  }
}

function listing(id: string, currency: string): Listing {
  return { id, isin: id, exchange: 'X', currency, yahoo: `${id}.Y`, historyYahoo: `${id}.Y`, historyCurrency: currency }
}

function quotes(q: QuotesFile['quotes']): QuotesFile {
  return { generatedAt: '2026-12-13T10:00:00Z', quotes: q }
}

const fresh = (price: number, currency = 'CHF') => ({ price, prevClose: null, currency, asOf: '2026-12-12', stale: false })

describe('positions and cash', () => {
  it('buy then partial sell gives the right quantity, average cost and cash, with costs deducted', () => {
    const trades = [
      trade({ id: '1', side: 'BUY', qty: 10, price: 100, costs: { ...noCosts, commission: 9, total: 9 } }),
      trade({ id: '2', date: '2026-02-01', side: 'SELL', qty: 4, price: 110, costs: { ...noCosts, commission: 9, total: 9 } }),
    ]
    const pos = positions(trades).get('A')!
    expect(pos.qty).toBe(4 + 2)
    // cost 1009 reduced to 6/10 on the sale
    expect(pos.costBase).toBeCloseTo(1009 * 0.6, 8)
    const moves: CashMove[] = [{ id: 'c', date: '2026-01-01', amountBase: 2000, kind: 'contribution' }]
    // 2000 - (1000 + 9) + (440 - 9)
    expect(cash(trades, moves)).toBeCloseTo(1422, 8)
  })

  it('converts the trade currency to base with fxToBase', () => {
    const trades = [trade({ side: 'BUY', qty: 10, price: 100, currency: 'USD', fxToBase: 0.9, costs: { ...noCosts, total: 5 } })]
    expect(positions(trades).get('A')!.costBase).toBeCloseTo(905, 8)
    expect(cash(trades, [])).toBeCloseTo(-905, 8)
  })

  it('subtracts custody fees and withdrawals and adds contributions', () => {
    const moves: CashMove[] = [
      { id: '1', date: '2026-01-01', amountBase: 500, kind: 'contribution' },
      { id: '2', date: '2026-01-02', amountBase: 20, kind: 'custody_fee' },
      { id: '3', date: '2026-01-03', amountBase: 100, kind: 'withdrawal' },
    ]
    expect(cash([], moves)).toBe(380)
  })

  it('adds deposits outside the plan like contributions', () => {
    const moves: CashMove[] = [
      { id: '1', date: '2026-01-01', amountBase: 500, kind: 'contribution' },
      { id: '2', date: '2026-01-02', amountBase: 50, kind: 'deposit' },
    ]
    expect(cash([], moves)).toBe(550)
  })

  it('removes a position sold to zero', () => {
    const trades = [
      trade({ id: '1', side: 'BUY', qty: 3, price: 10 }),
      trade({ id: '2', date: '2026-01-05', side: 'SELL', qty: 3, price: 12 }),
    ]
    expect(positions(trades).has('A')).toBe(false)
  })

  it('rejects selling more than is held', () => {
    expect(() => positions([trade({ side: 'SELL', qty: 1, price: 10 })])).toThrow(/more than/)
  })
})

describe('valuation', () => {
  const pos = new Map([['A', { qty: 10, costBase: 900 }]])
  const listings = [listing('A', 'CHF')]

  it('uses a stale quote without NaN and flags it', () => {
    const q = quotes({ 'A.Y': { ...fresh(100), stale: true, asOf: '2026-12-01' } })
    const v = valuation(pos, q, listings, 'CHF')
    expect(v.items[0]).toMatchObject({ listingId: 'A', valueBase: 1000, stale: true, asOf: '2026-12-01' })
    expect(Number.isNaN(v.total)).toBe(false)
  })

  it('values a listing with no quote at average cost, stale, with empty asOf', () => {
    const v = valuation(pos, quotes({}), listings, 'CHF')
    expect(v.items[0]).toEqual({ listingId: 'A', valueBase: 900, weight: 1, stale: true, asOf: '' })
    expect(v.total).toBe(900)
  })

  it('converts a foreign listing with the FX quote and flags a stale rate', () => {
    const q = quotes({
      'A.Y': fresh(100, 'USD'),
      'USDCHF=X': { price: 0.8, prevClose: null, currency: 'CHF', asOf: '2026-12-10', stale: true },
    })
    const v = valuation(pos, q, [listing('A', 'USD')], 'CHF')
    expect(v.items[0].valueBase).toBeCloseTo(800, 8)
    expect(v.items[0].stale).toBe(true)
    expect(v.items[0].asOf).toBe('2026-12-10')
  })

  it('does not value a USD holding at 0 as fresh when USDCHF is quoted at 0', () => {
    const pos = positions([trade({ side: 'BUY', qty: 10, price: 100, currency: 'USD', fxToBase: 0.9 })])
    const v = valuation(pos, quotes({ 'A.Y': fresh(110, 'USD'), 'USDCHF=X': fresh(0) }), [listing('A', 'USD')], 'CHF')
    expect(v.items[0]).toMatchObject({ valueBase: 900, stale: true, asOf: '' })
  })

  it('falls back to average cost when the FX pair is missing', () => {
    const v = valuation(pos, quotes({ 'A.Y': fresh(100, 'USD') }), [listing('A', 'USD')], 'CHF')
    expect(v.items[0]).toMatchObject({ valueBase: 900, stale: true, asOf: '' })
  })

  it('weights sum to 1 including cash', () => {
    const two = new Map([...pos, ['B', { qty: 5, costBase: 400 }]])
    const q = quotes({ 'A.Y': fresh(100), 'B.Y': fresh(60) })
    const v: Valuation = valuation(two, q, [...listings, listing('B', 'CHF')], 'CHF', 700)
    expect(v.total).toBe(2000)
    expect(v.items.map((i) => i.weight)).toEqual([0.5, 0.15])
    expect(v.items.reduce((s, i) => s + i.weight, v.cash / v.total)).toBeCloseTo(1, 12)
  })

  it('puts the cash in the total and the weights', () => {
    const v = valuation(pos, quotes({ 'A.Y': fresh(100) }), listings, 'CHF', 1000)
    expect(v.cash).toBe(1000)
    expect(v.total).toBe(2000)
    expect(v.items[0].weight).toBeCloseTo(0.5, 10)
  })

  it('has zero weights when the total is zero', () => {
    const v = valuation(new Map(), quotes({}), listings, 'CHF')
    expect(v).toEqual({ total: 0, cash: 0, items: [] })
    const z = valuation(new Map([['A', { qty: 1, costBase: 0 }]]), quotes({}), listings, 'CHF')
    expect(z.items[0].weight).toBe(0)
  })
})

describe('movers', () => {
  const prices = (p: Record<string, number>, fx: Record<string, number> = {}): PricesAt => ({
    price: (id) => p[id],
    fx: (ccy) => fx[ccy] ?? 1,
  })

  it('splits a USD fund flat in USD while USD/CHF falls 5% into currency only', () => {
    const pos = new Map([['U', { qty: 10, costBase: 900 }]])
    const out = movers(pos, [listing('U', 'USD')], prices({ U: 100 }, { USD: 0.855 }), prices({ U: 100 }, { USD: 0.9 }), 'CHF')
    expect(out[0].marketBase).toBe(0)
    expect(out[0].currencyBase).toBeCloseTo(-45, 8)
    expect(out[0].impactBase).toBeCloseTo(-45, 8)
  })

  it('has no currency effect for a base-currency listing', () => {
    const pos = new Map([['A', { qty: 10, costBase: 900 }]])
    const out = movers(pos, [listing('A', 'CHF')], prices({ A: 11 }, { CHF: 1.2 }), prices({ A: 10 }, { CHF: 1 }), 'CHF')
    expect(out[0]).toEqual({ listingId: 'A', impactBase: 10, marketBase: 10, currencyBase: 0 })
  })

  it('puts a 60% ETF down 1% before a 2% stock up 10%', () => {
    // start value 1000: ETF 60 x 10 = 600, stock 2 x 10 = 20 (2%), rest elsewhere
    const pos = new Map([['S', { qty: 2, costBase: 20 }], ['E', { qty: 60, costBase: 600 }]])
    const ls = [listing('S', 'CHF'), listing('E', 'CHF')]
    const out = movers(pos, ls, prices({ S: 11, E: 9.9 }), prices({ S: 10, E: 10 }), 'CHF')
    expect(out.map((m) => m.listingId)).toEqual(['E', 'S'])
    expect(out[0].impactBase / 1000).toBeCloseTo(-0.006, 10)
    expect(out[1].impactBase / 1000).toBeCloseTo(0.002, 10)
  })
})
