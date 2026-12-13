import { describe, expect, it } from 'vitest'
import { commonWindow, toMonthly, worst12MonthReturn, worstDrawdown } from './history'
import type { Series } from './types'

describe('toMonthly', () => {
  it('keeps the last observation of each calendar month with its actual date', () => {
    const daily: Series = [
      ['2024-01-02', 10],
      ['2024-01-31', 11],
      ['2024-02-01', 12],
      ['2024-02-28', 13],
      ['2024-02-29', 14],
      ['2024-03-15', 15],
    ]
    expect(toMonthly(daily)).toEqual([
      ['2024-01-31', 11],
      ['2024-02-29', 14],
      ['2024-03-15', 15],
    ])
  })

  it('returns an empty series for an empty input', () => {
    expect(toMonthly([])).toEqual([])
  })
})

describe('worstDrawdown', () => {
  it('finds a -50% fall from the 120 peak, recovered at 121', () => {
    const s: Series = [
      ['2020-01-31', 100],
      ['2020-02-29', 120],
      ['2020-03-31', 60],
      ['2020-04-30', 90],
      ['2020-06-30', 121],
    ]
    expect(worstDrawdown(s)).toEqual({
      fall: -0.5,
      peak: '2020-02-29',
      trough: '2020-03-31',
      recovery: '2020-06-30',
      recoveryMonths: 3,
    })
  })

  it('reports recovery as null when the peak is never regained', () => {
    const s: Series = [
      ['2020-01-31', 100],
      ['2020-02-29', 50],
      ['2020-03-31', 99],
    ]
    expect(worstDrawdown(s)).toEqual({
      fall: -0.5,
      peak: '2020-01-31',
      trough: '2020-02-29',
      recovery: null,
      recoveryMonths: null,
    })
  })

  it('counts a recovery that exactly equals the previous peak', () => {
    const s: Series = [
      ['2020-01-31', 100],
      ['2020-02-29', 80],
      ['2020-03-31', 100],
    ]
    expect(worstDrawdown(s)?.recovery).toBe('2020-03-31')
  })

  it('picks the deepest of several falls', () => {
    const s: Series = [
      ['2020-01-31', 100],
      ['2020-02-29', 90],
      ['2020-03-31', 110],
      ['2020-04-30', 55],
      ['2020-05-31', 110],
    ]
    const dd = worstDrawdown(s)
    expect(dd?.fall).toBe(-0.5)
    expect(dd?.peak).toBe('2020-03-31')
    expect(dd?.trough).toBe('2020-04-30')
    expect(dd?.recovery).toBe('2020-05-31')
    expect(dd?.recoveryMonths).toBe(1)
  })

  it('returns null for fewer than two points or when there is no fall', () => {
    expect(worstDrawdown([])).toBeNull()
    expect(worstDrawdown([['2020-01-31', 100]])).toBeNull()
    expect(
      worstDrawdown([
        ['2020-01-31', 100],
        ['2020-02-29', 100],
        ['2020-03-31', 110],
      ]),
    ).toBeNull()
  })
})

describe('commonWindow', () => {
  const a: Series = [
    ['2010-01-04', 1],
    ['2024-06-28', 2],
  ]
  const b: Series = [
    ['2015-01-02', 1],
    ['2024-12-31', 2],
  ]
  const c: Series = [
    ['2012-03-01', 1],
    ['2024-09-30', 2],
  ]

  it('starts at the latest first date and lists the limiting ids', () => {
    const w = commonWindow({ a, b, c })
    expect(w.start).toBe('2015-01-02')
    expect(w.limiting).toEqual(['b'])
  })

  it('ends at the earliest last date and rounds years to one decimal', () => {
    // 2015-01-02 to 2024-06-28 is 3466 days = 9.49 years.
    expect(commonWindow({ a, b, c }).years).toBe(9.5)
  })

  it('lists every id that shares the latest first date, sorted', () => {
    const d: Series = [
      ['2015-01-02', 5],
      ['2024-12-31', 6],
    ]
    expect(commonWindow({ z: d, b, a }).limiting).toEqual(['b', 'z'])
  })

  it('throws on an empty record', () => {
    expect(() => commonWindow({})).toThrow()
  })
})

describe('worst12MonthReturn', () => {
  function monthly(values: number[]): Series {
    return values.map((v, i) => [`${2020 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-28`, v])
  }

  it('returns the minimum 12-month rolling return', () => {
    // Windows: 100 -> 80 (-20%), 110 -> 60 (-45.45%), 90 -> 99 (+10%).
    const s = monthly([100, 110, 90, 1, 1, 1, 1, 1, 1, 1, 1, 1, 80, 60, 99])
    expect(worst12MonthReturn(s)).toBeCloseTo(60 / 110 - 1, 10)
  })

  it('works with exactly 13 points', () => {
    const s = monthly([100, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 150])
    expect(worst12MonthReturn(s)).toBeCloseTo(0.5, 10)
  })

  it('throws with fewer than 13 points', () => {
    expect(() => worst12MonthReturn(monthly(Array(12).fill(100)))).toThrow()
  })
})
