import { describe, expect, it } from 'vitest'
import { mulberry32 } from './random'
import { mixMonthlyReturns, simulate } from './projection'
import type { Series } from './types'

const base = { initial: 1000, monthly: 100, years: 5, inflation: 0, real: false, seed: 1 }

function noisy(n: number): number[] {
  const rng = mulberry32(99)
  return Array.from({ length: n }, () => (rng() - 0.45) * 0.08)
}

describe('mulberry32', () => {
  it('is reproducible and stays in [0, 1)', () => {
    const a = mulberry32(5)
    const b = mulberry32(5)
    const xs = Array.from({ length: 1000 }, () => a())
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b()))
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true)
    expect(mulberry32(6)()).not.toBe(xs[0])
  })
})

describe('simulate', () => {
  it('zero returns equal the contributions', () => {
    const r = simulate({ ...base, years: 2, returns: new Array(24).fill(0), nPaths: 200 })
    expect(r.months).toHaveLength(25)
    expect(r.months[0]).toBe(0)
    expect(r.months[24]).toBe(24)
    expect(r.p10[24]).toBeCloseTo(3400, 6)
    expect(r.p90[24]).toBeCloseTo(3400, 6)
    expect(r.contributed[0]).toBe(1000)
    expect(r.contributed[24]).toBeCloseTo(3400, 6)
    expect(r.probBelowContributed).toBe(0)
  })

  it('keeps p10 <= p50 <= p90 at every month', () => {
    const r = simulate({ ...base, years: 10, returns: noisy(240), nPaths: 2000 })
    for (let t = 0; t < r.months.length; t++) {
      expect(r.p10[t]).toBeLessThanOrEqual(r.p50[t])
      expect(r.p50[t]).toBeLessThanOrEqual(r.p90[t])
    }
  })

  it('same seed gives the same result, a different seed a different one', () => {
    const returns = noisy(240)
    const a = simulate({ ...base, returns, nPaths: 500, seed: 7 })
    const b = simulate({ ...base, returns, nPaths: 500, seed: 7 })
    const c = simulate({ ...base, returns, nPaths: 500, seed: 8 })
    expect(a).toEqual(b)
    expect(c.p50).not.toEqual(a.p50)
  })

  it('real values are below nominal with inflation, by the final deflator at the median', () => {
    const returns = new Array(120).fill(0.004)
    const o = { ...base, years: 10, returns, nPaths: 100, inflation: 0.01 }
    const n = simulate(o)
    const r = simulate({ ...o, real: true })
    expect(r.p50[120]).toBeCloseTo(n.p50[120] / 1.01 ** 10, 6)
    expect(r.p50[120]).toBeLessThan(n.p50[120])
    expect(r.contributed[120]).toBeLessThan(n.contributed[120])
    // each payment is weighted at the moment it is made
    let paid = 1000
    for (let t = 1; t <= 12; t++) paid += 100 / 1.01 ** (t / 12)
    expect(r.contributed[12]).toBeCloseTo(paid, 9)
  })

  it('a constant history gives a deterministic path', () => {
    const r = simulate({ initial: 100, monthly: 0, years: 1, returns: new Array(60).fill(0.01), inflation: 0, real: false, seed: 1 })
    for (const p of [r.p10, r.p50, r.p90]) expect(p[12]).toBeCloseTo(100 * 1.01 ** 12, 9)
  })

  it('applies (value + monthly) * (1 + r) month by month', () => {
    const r = simulate({ initial: 100, monthly: 10, years: 1, returns: new Array(12).fill(0.1), inflation: 0, real: false, seed: 1, nPaths: 10 })
    expect(r.p50[1]).toBeCloseTo(110 * 1.1, 9)
    expect(r.p50[2]).toBeCloseTo((110 * 1.1 + 10) * 1.1, 9)
  })

  it('a block of 12 keeps a 12-month run of -3% intact in some path', () => {
    // 24 months: 12 of +1% then 12 of -3%. One path per seed; blocks start anywhere and wrap around,
    // so only the start at index 12 reproduces the whole -3% run, and seeds 1..300 are deterministic.
    const returns = [...new Array(12).fill(0.01), ...new Array(12).fill(-0.03)]
    const allDown = 100 * 0.97 ** 12
    const finals = new Set<number>()
    for (let seed = 1; seed <= 300; seed++) {
      const r = simulate({ initial: 100, monthly: 0, years: 1, returns, blockMonths: 12, nPaths: 1, seed, inflation: 0, real: false })
      finals.add(Math.round(r.p50[12] * 1e9))
      expect(r.p50[12]).toBeGreaterThanOrEqual(allDown - 1e-9)
    }
    expect(finals.has(Math.round(allDown * 1e9))).toBe(true)
  })

  it('computes probBelowContributed as the fraction of paths ending under what was paid in', () => {
    const lose = simulate({ ...base, returns: new Array(60).fill(-0.01), nPaths: 50 })
    expect(lose.probBelowContributed).toBe(1)
    const half = simulate({ initial: 100, monthly: 0, years: 1, returns: [...new Array(30).fill(0.2), ...new Array(30).fill(-0.2)], blockMonths: 12, nPaths: 2000, seed: 4, inflation: 0, real: false })
    expect(half.probBelowContributed).toBeGreaterThan(0.3)
    expect(half.probBelowContributed).toBeLessThan(0.7)
  })

  it('reports oneYearFallP10 from the historical rolling 12-month returns', () => {
    // 24 returns: the 13 rolling windows are known
    const returns = Array.from({ length: 24 }, (_, i) => (i % 2 === 0 ? 0.02 : -0.01))
    const wins: number[] = []
    for (let i = 0; i + 12 <= 24; i++) wins.push(returns.slice(i, i + 12).reduce((p, x) => p * (1 + x), 1) - 1)
    wins.sort((a, b) => a - b)
    const pos = 0.1 * (wins.length - 1)
    const expected = wins[Math.floor(pos)] + (pos - Math.floor(pos)) * (wins[Math.ceil(pos)] - wins[Math.floor(pos)])
    const r = simulate({ ...base, returns, nPaths: 50 })
    expect(r.oneYearFallP10).toBeCloseTo(expected, 12)
  })

  it('worstLastYear applies the worst historical 12 months to the median path one year before the end', () => {
    const returns = [...new Array(12).fill(0.01), ...new Array(12).fill(-0.02), ...new Array(12).fill(0.01)]
    const r = simulate({ initial: 1000, monthly: 50, years: 3, returns, blockMonths: 12, nPaths: 300, seed: 2, inflation: 0, real: false })
    let v = r.p50[24]
    for (let i = 0; i < 12; i++) v = (v + 50) * 0.98
    expect(r.worstLastYear).toBeCloseTo(v, 9)
    // real: deflated like the rest
    const real = simulate({ initial: 1000, monthly: 50, years: 3, returns, blockMonths: 12, nPaths: 300, seed: 2, inflation: 0.02, real: true })
    const nominal = simulate({ initial: 1000, monthly: 50, years: 3, returns, blockMonths: 12, nPaths: 300, seed: 2, inflation: 0.02, real: false })
    expect(real.worstLastYear).toBeCloseTo(nominal.worstLastYear / 1.02 ** 3, 9)
  })

  it('worstLastYear starts from the initial value when the horizon is under a year', () => {
    const r = simulate({ initial: 1000, monthly: 0, years: 0.5, returns: new Array(24).fill(-0.01), nPaths: 20, seed: 1, inflation: 0, real: false })
    expect(r.worstLastYear).toBeCloseTo(1000 * 0.99 ** 12, 9)
  })

  it('meta carries method, blocks, paths and seed; window is copied when given', () => {
    const returns = noisy(240)
    const plain = simulate({ ...base, returns, nPaths: 100, seed: 42 })
    expect(plain.meta).toEqual({ method: 'block-bootstrap', blockMonths: 12, nPaths: 100, seed: 42, historyStart: '', historyYears: 20, limiting: [], warning: 'none' })
    const w = simulate({ ...base, returns, nPaths: 100, window: { start: '2005-03-31', years: 15.2, limiting: ['abc'] } })
    expect(w.meta).toMatchObject({ historyStart: '2005-03-31', historyYears: 15.2, limiting: ['abc'], warning: 'short' })
    expect(simulate({ ...base, returns }).meta).toMatchObject({ blockMonths: 12, nPaths: 5000 })
  })

  it('maps history length to the warning level', () => {
    const run = (years: number) => simulate({ ...base, returns: noisy(240), nPaths: 20, window: { start: 'x', years, limiting: [] } }).meta.warning
    expect(run(-1)).toBe('too_short')
    expect(run(9.9)).toBe('too_short')
    expect(run(10)).toBe('short')
    expect(run(19.9)).toBe('short')
    expect(run(20)).toBe('none')
    expect(simulate({ ...base, returns: noisy(119), nPaths: 20 }).meta.warning).toBe('too_short')
  })

  it('throws on a return that is not finite or is -100% or worse, and on a horizon that is not a positive number', () => {
    const ok = noisy(24)
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -1, -1.5]) {
      const returns = [...ok]
      returns[5] = bad
      expect(() => simulate({ ...base, returns, nPaths: 5 })).toThrow(/return/)
    }
    for (const years of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => simulate({ ...base, years, returns: ok, nPaths: 5 })).toThrow(/years/)
    }
  })

  it('deducts the custody fee, a twelfth of the yearly rate each month, from the value', () => {
    const flat = new Array(24).fill(0)
    const r = simulate({ ...base, initial: 1200, monthly: 0, years: 1, returns: flat, nPaths: 10, custodyPctYear: 0.012 })
    expect(r.p50[1]).toBeCloseTo(1200 * 0.999, 9)
    expect(r.p50[12]).toBeCloseTo(1200 * 0.999 ** 12, 9)
    expect(r.contributed[12]).toBe(1200)
    expect(r.probBelowContributed).toBe(1)
    // with contributions: added, then the month passes, then the fee
    const c = simulate({ ...base, initial: 0, monthly: 100, years: 1, returns: flat, nPaths: 10, custodyPctYear: 0.012 })
    expect(c.p50[2]).toBeCloseTo((100 * 0.999 + 100) * 0.999, 9)
    // default: no fee
    expect(simulate({ ...base, initial: 1200, monthly: 0, years: 1, returns: flat, nPaths: 10 }).p50[12]).toBe(1200)
  })

  it('raises the monthly contribution every January from the given month, and counts the raises as paid in', () => {
    const flat = new Array(24).fill(0)
    const r = simulate({ ...base, initial: 0, monthly: 100, years: 2, returns: flat, nPaths: 10, yearlyIncrease: 0.1, firstIncreaseMonth: 3 })
    // months 1-3 pay 100, months 4-15 pay 110, months 16-24 pay 121
    const paid = 3 * 100 + 12 * 110 + 9 * 121
    expect(r.contributed[3]).toBeCloseTo(300, 9)
    expect(r.contributed[4]).toBeCloseTo(410, 9)
    expect(r.contributed[24]).toBeCloseTo(paid, 9)
    expect(r.p50[24]).toBeCloseTo(paid, 9)
    expect(r.probBelowContributed).toBe(0)
    // the worst-last-year figure pays the raised amounts too
    expect(r.worstLastYear).toBeCloseTo(paid, 9)
  })

  it('rejects a custody fee or a yearly increase that is not a sensible number', () => {
    const returns = noisy(24)
    expect(() => simulate({ ...base, returns, nPaths: 5, custodyPctYear: -0.01 })).toThrow(/custody/)
    expect(() => simulate({ ...base, returns, nPaths: 5, custodyPctYear: Number.NaN })).toThrow(/custody/)
    expect(() => simulate({ ...base, returns, nPaths: 5, yearlyIncrease: -1 })).toThrow(/increase/)
    expect(() => simulate({ ...base, returns, nPaths: 5, yearlyIncrease: 0.1, firstIncreaseMonth: -1 })).toThrow(/increase/)
    expect(() => simulate({ ...base, returns, nPaths: 5, yearlyIncrease: 0.1, firstIncreaseMonth: 1.5 })).toThrow(/increase/)
  })

  it('throws when there are fewer returns than blockMonths', () => {
    expect(() => simulate({ ...base, returns: noisy(11) })).toThrow(/blockMonths/)
    expect(() => simulate({ ...base, returns: noisy(5), blockMonths: 6 })).toThrow(/blockMonths/)
  })

  it('runs 5000 paths x 360 months well under a second', () => {
    const returns = noisy(240)
    const t0 = performance.now()
    const r = simulate({ ...base, years: 30, returns, nPaths: 5000 })
    const ms = performance.now() - t0
    expect(r.months).toHaveLength(361)
    expect(ms).toBeLessThan(1000)
  })
})

describe('mixMonthlyReturns', () => {
  it('rebalances to the weights every month', () => {
    const a: Series = []
    const b: Series = []
    for (let m = 1; m <= 12; m++) {
      const d = `2020-${String(m).padStart(2, '0')}-28`
      a.push([d, 1.02 ** (m - 1)])
      b.push([d, 1])
    }
    const r = mixMonthlyReturns({ A: a, B: b }, { A: 50, B: 50 })
    expect(r).toHaveLength(11)
    for (const x of r) expect(x).toBeCloseTo(0.01, 12)
  })

  it('aligns by calendar month even when the last trading dates differ', () => {
    const a: Series = [['2020-01-30', 100], ['2020-02-27', 110], ['2020-03-31', 121]]
    const b: Series = [['2020-01-31', 50], ['2020-02-28', 50], ['2020-03-31', 55]]
    const r = mixMonthlyReturns({ A: a, B: b }, { A: 1, B: 3 })
    expect(r[0]).toBeCloseTo(0.25 * 0.1, 12)
    expect(r[1]).toBeCloseTo(0.25 * 0.1 + 0.75 * 0.1, 12)
  })

  it('only uses months present in every series, and skips gaps instead of bridging them', () => {
    const a: Series = [['2020-01-31', 100], ['2020-02-28', 110], ['2020-03-31', 121], ['2020-04-30', 133.1]]
    const b: Series = [['2020-02-28', 10], ['2020-03-31', 10], ['2020-04-30', 11]]
    const r = mixMonthlyReturns({ A: a, B: b }, { A: 1, B: 1 })
    expect(r).toHaveLength(2)
    expect(r[0]).toBeCloseTo(0.05, 12)
    expect(r[1]).toBeCloseTo(0.1, 12)
  })

  it('throws for a weight without a series, or non-positive total weight', () => {
    expect(() => mixMonthlyReturns({ A: [] }, { A: 1, B: 1 })).toThrow(/B/)
    expect(() => mixMonthlyReturns({ A: [] }, { A: 0 })).toThrow()
  })
})
