import { isPossiblePanicSale, reviewDecision } from './diary'
import type { Trade } from './portfolio'
import type { Series } from './types'

const noCosts = { commission: 0, fxSpread: 0, stampDuty: 0, total: 0 }

function trade(p: Partial<Trade> & Pick<Trade, 'side'>): Trade {
  return {
    id: 't',
    date: '2026-01-15',
    listingId: 'A',
    qty: 10,
    price: 100,
    currency: 'CHF',
    fxToBase: 1,
    costs: noCosts,
    source: 'manual',
    ...p,
  }
}

describe('reviewDecision', () => {
  const own: Series = [['2026-01-15', 100], ['2026-07-15', 120]]
  const bench: Series = [['2026-01-15', 50], ['2026-07-15', 55]]

  it('compares a buy with the same base amount put in the benchmark', () => {
    const r = reviewDecision(trade({ side: 'BUY' }), own, bench, '2026-07-15')
    expect(r.due).toBe(true)
    expect(r.decisionValue).toBeCloseTo(1200, 8)
    expect(r.alternativeValue).toBeCloseTo(1100, 8)
    expect(r.label).toBe('Hai fatto meglio del mondo intero')
  })

  it('says so, neutrally, when the benchmark would have done better', () => {
    const r = reviewDecision(trade({ side: 'BUY' }), [['2026-01-15', 100], ['2026-07-15', 105]], bench, '2026-07-15')
    expect(r.decisionValue).toBeCloseTo(1050, 8)
    expect(r.alternativeValue).toBeCloseTo(1100, 8)
    expect(r.label).toBe('Il mondo intero avrebbe reso di più')
  })

  it('converts the amount with fxToBase', () => {
    const r = reviewDecision(trade({ side: 'BUY', currency: 'USD', fxToBase: 0.9 }), own, bench, '2026-07-15')
    expect(r.decisionValue).toBeCloseTo(1080, 8)
    expect(r.alternativeValue).toBeCloseTo(990, 8)
  })

  it('compares a sale with having kept the position', () => {
    const r = reviewDecision(trade({ side: 'SELL' }), own, bench, '2026-07-15')
    expect(r.due).toBe(true)
    expect(r.decisionValue).toBeCloseTo(1000, 8)
    expect(r.alternativeValue).toBeCloseTo(1200, 8)
    expect(r.label).toBe('Tenere avrebbe reso di più')
  })

  it('says the sale did better when the holding fell afterwards', () => {
    const r = reviewDecision(trade({ side: 'SELL' }), [['2026-01-15', 100], ['2026-07-15', 80]], bench, '2026-07-15')
    expect(r.decisionValue).toBeCloseTo(1000, 8)
    expect(r.alternativeValue).toBeCloseTo(800, 8)
    expect(r.label).toBe('Vendere ha reso più che tenere')
  })

  it('reports a tie when both values agree to the cent', () => {
    const r = reviewDecision(trade({ side: 'BUY' }), [['2026-01-15', 100], ['2026-07-15', 110]], bench, '2026-07-15')
    expect(r.decisionValue).toBeCloseTo(r.alternativeValue, 8)
    expect(r.label).toBe('Risultato simile')
  })

  it('is not due before six calendar months have passed', () => {
    expect(reviewDecision(trade({ side: 'BUY' }), own, bench, '2026-07-14').due).toBe(false)
    expect(reviewDecision(trade({ side: 'BUY' }), own, bench, '2026-07-15').due).toBe(true)
  })

  it('clamps the six-month mark to the end of a shorter month', () => {
    const t = trade({ side: 'BUY', date: '2026-08-31' })
    const o: Series = [['2026-08-31', 100], ['2027-02-28', 100]]
    expect(reviewDecision(t, o, o, '2027-02-27').due).toBe(false)
    expect(reviewDecision(t, o, o, '2027-02-28').due).toBe(true)
  })

  it('never makes plan trades due', () => {
    const r = reviewDecision(trade({ side: 'BUY', source: 'plan' }), own, bench, '2027-01-15')
    expect(r.due).toBe(false)
  })

  it('labels a plan sale (a rebalancing) as a sale, not as a plan purchase', () => {
    const sale = reviewDecision(trade({ side: 'SELL', source: 'plan' }), own, bench, '2027-01-15')
    expect(sale.due).toBe(false)
    expect(sale.label).toBe('Vendita per il ribilanciamento: nessun confronto')
    expect(reviewDecision(trade({ side: 'BUY', source: 'plan' }), own, bench, '2027-01-15').label).toBe('Acquisto del piano: nessun confronto')
  })

  it('is not due, and says so, when a series cannot be read at the trade date', () => {
    const r = reviewDecision(trade({ side: 'BUY' }), [['2026-03-01', 100]], bench, '2026-07-15')
    expect(r.due).toBe(false)
    expect(r.decisionValue).toBe(1000)
    expect(r.alternativeValue).toBe(1000)
    expect(r.label).toBe('Confronto non disponibile')
  })
})

describe('isPossiblePanicSale', () => {
  const sell = trade({ side: 'SELL', date: '2026-03-30' })

  it('flags a sale after a fall of more than 10% over the previous 28 days', () => {
    const s: Series = [['2026-03-02', 100], ['2026-03-09', 100], ['2026-03-20', 90], ['2026-03-30', 85]]
    expect(isPossiblePanicSale(sell, s)).toBe(true)
  })

  it('does not flag a sale after a fall of 5%', () => {
    const s: Series = [['2026-03-02', 100], ['2026-03-30', 95]]
    expect(isPossiblePanicSale(sell, s)).toBe(false)
  })

  it('needs a fall of strictly more than 10%', () => {
    expect(isPossiblePanicSale(sell, [['2026-03-02', 100], ['2026-03-30', 90]])).toBe(false)
    expect(isPossiblePanicSale(sell, [['2026-03-02', 100], ['2026-03-30', 89.9]])).toBe(true)
  })

  it('measures from the maximum in the window, not from the first day', () => {
    const s: Series = [['2026-03-02', 80], ['2026-03-12', 100], ['2026-03-30', 88]]
    expect(isPossiblePanicSale(sell, s)).toBe(true)
  })

  it('ignores peaks older than 28 days, but uses the price in force at the start of the window', () => {
    // Peak on 2026-02-20 is outside the window; the last price before the window start (03-02) is 100.
    const old: Series = [['2026-02-20', 150], ['2026-03-01', 100], ['2026-03-30', 95]]
    expect(isPossiblePanicSale(sell, old)).toBe(false)
  })

  it('never flags a buy', () => {
    const s: Series = [['2026-03-02', 100], ['2026-03-30', 50]]
    expect(isPossiblePanicSale(trade({ side: 'BUY', date: '2026-03-30' }), s)).toBe(false)
  })

  it('does not flag a sale when the series has no data at the trade date', () => {
    expect(isPossiblePanicSale(sell, [['2026-04-01', 100]])).toBe(false)
  })
})
