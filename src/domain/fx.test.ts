import { convertSeries, fxRate } from './fx'
import type { QuotesFile, Series } from './types'

const quotes: QuotesFile = {
  generatedAt: '2026-12-13T14:50:26Z',
  quotes: {
    'USDCHF=X': { price: 0.8, prevClose: 0.79, currency: 'CHF', asOf: '2026-12-12', stale: false },
    'EURCHF=X': { price: 0.93, prevClose: null, currency: 'CHF', asOf: '2026-12-01', stale: true },
  },
}

describe('convertSeries', () => {
  it('aligns calendars: forward-fills FX on the price dates and back-fills the start', () => {
    const usd: Series = [['2026-01-02', 10], ['2026-01-05', 11]]
    const fx: Series = [['2026-01-01', 0.9]]
    const out = convertSeries(usd, fx)
    expect(out.map(([d]) => d)).toEqual(['2026-01-02', '2026-01-05'])
    expect(out.map(([, v]) => Math.round(v * 100) / 100)).toEqual([9, 9.9])
  })

  it('back-fills prices that precede the first FX date', () => {
    const out = convertSeries([['2026-01-01', 10], ['2026-01-04', 10]], [['2026-01-03', 0.5], ['2026-01-04', 0.6]])
    expect(out.map(([, v]) => v)).toEqual([5, 6])
  })

  it('uses the latest FX value on or before each price date', () => {
    const out = convertSeries(
      [['2026-01-02', 1], ['2026-01-06', 1], ['2026-01-08', 1]],
      [['2026-01-01', 0.8], ['2026-01-05', 0.9], ['2026-01-07', 1]],
    )
    expect(out.map(([, v]) => v)).toEqual([0.8, 0.9, 1])
  })

  it('is the identity for a constant 1.0 rate', () => {
    const p: Series = [['2026-01-01', 5], ['2026-01-02', 6.5]]
    expect(convertSeries(p, [['2025-12-01', 1]])).toEqual(p)
  })

  it('returns an empty series for empty prices and throws on empty FX', () => {
    expect(convertSeries([], [['2026-01-01', 1]])).toEqual([])
    expect(() => convertSeries([['2026-01-01', 1]], [])).toThrow()
  })
})

describe('fxRate', () => {
  it('reads the direct pair', () => {
    expect(fxRate('USD', 'CHF', quotes)).toEqual({ rate: 0.8, asOf: '2026-12-12', stale: false })
  })

  it('inverts the pair when only the reverse exists', () => {
    const r = fxRate('CHF', 'USD', quotes)
    expect(r.rate).toBeCloseTo(1.25, 10)
    expect(r.asOf).toBe('2026-12-12')
    expect(r.stale).toBe(false)
  })

  it('carries the stale flag', () => {
    expect(fxRate('EUR', 'CHF', quotes).stale).toBe(true)
    expect(fxRate('CHF', 'EUR', quotes).stale).toBe(true)
  })

  it('is 1 for the same currency', () => {
    expect(fxRate('CHF', 'CHF', quotes)).toEqual({ rate: 1, asOf: '2026-12-13', stale: false })
  })

  it('ignores a direct quote of 0 or not finite and uses the inverse when it is usable', () => {
    const q = (direct: number, inverse?: number): QuotesFile => ({
      generatedAt: '2026-12-13T00:00:00Z',
      quotes: {
        'USDCHF=X': { price: direct, prevClose: null, currency: 'CHF', asOf: '2026-12-12', stale: false },
        ...(inverse === undefined ? {} : { 'CHFUSD=X': { price: inverse, prevClose: null, currency: 'USD', asOf: '2026-12-11', stale: false } }),
      },
    })
    expect(() => fxRate('USD', 'CHF', q(0))).toThrow('USDCHF=X')
    expect(() => fxRate('USD', 'CHF', q(Number.NaN))).toThrow('USDCHF=X')
    expect(() => fxRate('USD', 'CHF', q(-1))).toThrow('USDCHF=X')
    expect(fxRate('USD', 'CHF', q(0, 1.25)).rate).toBeCloseTo(0.8, 12)
    expect(() => fxRate('USD', 'CHF', q(0, Number.POSITIVE_INFINITY))).toThrow('USDCHF=X')
  })

  it('throws naming the pair when neither direction exists', () => {
    expect(() => fxRate('GBP', 'CHF', quotes)).toThrow('GBPCHF=X')
  })
})
