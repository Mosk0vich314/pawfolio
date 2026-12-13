import { formatMoney, round2, valueAt } from './money'
import type { Series } from './types'

describe('formatMoney', () => {
  it('uses the Swiss apostrophe and two decimals', () => {
    expect(formatMoney(1234.5, 'CHF')).toBe("CHF 1'234.50")
    expect(formatMoney(1234567.891, 'CHF')).toBe("CHF 1'234'567.89")
    expect(formatMoney(0, 'EUR')).toBe('EUR 0.00')
    expect(formatMoney(999.999, 'CHF')).toBe("CHF 1'000.00")
  })

  it('puts the sign after the currency code', () => {
    expect(formatMoney(-1234.5, 'CHF')).toBe("CHF -1'234.50")
    expect(formatMoney(-0.001, 'CHF')).toBe('CHF 0.00')
  })
})

describe('round2', () => {
  it('rounds to cents, half away from zero', () => {
    expect(round2(1.005)).toBe(1.01)
    expect(round2(-1.005)).toBe(-1.01)
    expect(round2(2.344)).toBe(2.34)
  })
})

describe('valueAt', () => {
  const s: Series = [
    ['2026-01-02', 10],
    ['2026-01-05', 11],
    ['2026-01-09', 12],
  ]

  it('returns the last value on or before the date', () => {
    expect(valueAt(s, '2026-01-02')).toBe(10)
    expect(valueAt(s, '2026-01-07')).toBe(11)
    expect(valueAt(s, '2027-01-01')).toBe(12)
  })

  it('returns null before the first date or for an empty series', () => {
    expect(valueAt(s, '2026-01-01')).toBeNull()
    expect(valueAt([], '2026-01-01')).toBeNull()
  })
})
