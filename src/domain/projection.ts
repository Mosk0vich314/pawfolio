import { mulberry32 } from './random'
import type { Series } from './types'

export interface ProjectionResult {
  /** 0..years*12 */
  months: number[]
  p10: number[]
  p50: number[]
  p90: number[]
  /** Cumulative amount paid in (initial + monthly), in the same money as the percentiles. */
  contributed: number[]
  /** Fraction of simulated paths ending below the final contributed total. */
  probBelowContributed: number
  /** 10th percentile of all historical rolling 12-month returns of the input, as a fraction. */
  oneYearFallP10: number
  /** Median path, with the worst historical 12-month run applied in the last year. */
  worstLastYear: number
  meta: {
    method: 'block-bootstrap'
    blockMonths: number
    nPaths: number
    seed: number
    historyStart: string
    historyYears: number
    limiting: string[]
    warning: 'none' | 'short' | 'too_short'
  }
}

export interface SimulateInput {
  initial: number
  monthly: number
  years: number
  /** Monthly returns as fractions, oldest first. */
  returns: number[]
  blockMonths?: number
  nPaths?: number
  seed: number
  /** Yearly inflation as a fraction. */
  inflation: number
  /** Express values in today's money. */
  real: boolean
  /** The commonWindow of the series behind `returns`, copied into `meta`. */
  window?: { start: string; years: number; limiting: string[] }
  /** Yearly custody fee as a fraction of the value; a twelfth of it is taken off the value every month. Default 0. */
  custodyPctYear?: number
  /** Yearly raise of the monthly contribution as a fraction (0.03 = 3% more each January). Default 0. */
  yearlyIncrease?: number
  /**
   * Index (0-based) of the first simulated month whose contribution is raised, the first January: month t pays
   * `monthly` raised once from this index, twice from 12 months later, and so on. Default 0.
   */
  firstIncreaseMonth?: number
}

const monthKey = (iso: string): number => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1

/**
 * Monthly returns of a mix rebalanced to the weights every month. Series are aligned by calendar month;
 * a month's return needs both that month and the previous calendar month in every series.
 */
export function mixMonthlyReturns(monthlyBase: Record<string, Series>, weights: Record<string, number>): number[] {
  const ids = Object.keys(weights)
  const total = ids.reduce((s, id) => s + weights[id], 0)
  if (ids.length === 0 || !(total > 0)) throw new Error('mixMonthlyReturns needs weights with a positive total')
  const byMonth = ids.map((id) => {
    const series = monthlyBase[id]
    if (!series) throw new Error(`mixMonthlyReturns: no series for ${id}`)
    const m = new Map<number, number>()
    for (const [date, value] of series) m.set(monthKey(date), value)
    return m
  })
  const months = [...byMonth[0].keys()].sort((a, b) => a - b)
  const out: number[] = []
  for (const month of months) {
    let ret = 0
    let ok = true
    for (let i = 0; i < ids.length; i++) {
      const now = byMonth[i].get(month)
      const prev = byMonth[i].get(month - 1)
      if (now === undefined || prev === undefined) {
        ok = false
        break
      }
      ret += (weights[ids[i]] / total) * (now / prev - 1)
    }
    if (ok) out.push(ret)
  }
  return out
}

/** Percentile with linear interpolation between ranks (numpy default); `sorted` is ascending. */
function percentile(sorted: ArrayLike<number>, q: number): number {
  const pos = q * (sorted.length - 1)
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (pos - lo) * (sorted[hi] - sorted[lo])
}

/** Compounded return of every 12 consecutive monthly returns (no wrapping). */
function rolling12(returns: number[]): { values: number[]; worstStart: number } {
  const values: number[] = []
  let worstStart = 0
  for (let i = 0; i + 12 <= returns.length; i++) {
    let growth = 1
    for (let k = 0; k < 12; k++) growth *= 1 + returns[i + k]
    values.push(growth - 1)
    if (growth - 1 < values[worstStart]) worstStart = i
  }
  return { values, worstStart }
}

export function simulate(o: SimulateInput): ProjectionResult {
  const blockMonths = o.blockMonths ?? 12
  const nPaths = o.nPaths ?? 5000
  const n = o.returns.length
  if (!(blockMonths >= 1) || !Number.isInteger(blockMonths)) throw new Error('simulate: blockMonths must be a positive integer')
  if (!(nPaths >= 1) || !Number.isInteger(nPaths)) throw new Error('simulate: nPaths must be a positive integer')
  if (n < blockMonths) throw new Error(`simulate: ${n} returns are fewer than blockMonths (${blockMonths})`)
  if (n < 12) throw new Error(`simulate: at least 12 monthly returns are needed for the 12-month figures, got ${n}`)
  if (!o.returns.every((r) => Number.isFinite(r) && r > -1)) throw new Error('simulate: every return must be a finite number above -100%')
  if (!(Number.isFinite(o.years) && o.years > 0)) throw new Error('simulate: years must be a positive finite number')
  const custody = o.custodyPctYear ?? 0
  const increase = o.yearlyIncrease ?? 0
  const firstIncrease = o.firstIncreaseMonth ?? 0
  if (!(Number.isFinite(custody) && custody >= 0 && custody < 1)) throw new Error('simulate: custodyPctYear must be a fraction in [0, 1)')
  if (!(Number.isFinite(increase) && increase >= 0)) throw new Error('simulate: the yearly increase must be a non-negative fraction')
  if (!(Number.isInteger(firstIncrease) && firstIncrease >= 0)) throw new Error('simulate: firstIncreaseMonth for the yearly increase must be a non-negative integer')

  const months = Math.max(0, Math.round(o.years * 12))
  const returns = Float64Array.from(o.returns)
  const rng = mulberry32(o.seed)
  // Contribution paid in simulated month t (0-based), with the yearly raises so far [R14].
  const payment = Float64Array.from({ length: Math.max(months, 12) }, (_, t) =>
    t < firstIncrease ? o.monthly : o.monthly * (1 + increase) ** (Math.floor((t - firstIncrease) / 12) + 1),
  )
  // What is left of the value after a month's custody fee.
  const keep = 1 - custody / 12

  // values[t * nPaths + p]: month-major, so each month's cross-section is contiguous for sorting.
  // They stay nominal; deflating by a per-month constant commutes with the percentiles.
  const values = new Float64Array((months + 1) * nPaths)
  values.fill(o.initial, 0, nPaths)
  for (let p = 0; p < nPaths; p++) {
    let v = o.initial
    let t = 0
    while (t < months) {
      const start = Math.floor(rng() * n)
      for (let k = 0; k < blockMonths && t < months; k++, t++) {
        v = (v + payment[t]) * (1 + returns[(start + k) % n]) * keep
        values[(t + 1) * nPaths + p] = v
      }
    }
  }

  const deflator = (t: number): number => (o.real ? (1 + o.inflation) ** (t / 12) : 1)
  const p10: number[] = []
  const p50: number[] = []
  const p90: number[] = []
  const nominalP50: number[] = []
  const contributed: number[] = []
  const monthIdx: number[] = []
  let paid = 0
  let finalSorted: Float64Array = new Float64Array(0)
  for (let t = 0; t <= months; t++) {
    const col = values.slice(t * nPaths, (t + 1) * nPaths)
    col.sort()
    const d = deflator(t)
    p10.push(percentile(col, 0.1) / d)
    const med = percentile(col, 0.5)
    nominalP50.push(med)
    p50.push(med / d)
    p90.push(percentile(col, 0.9) / d)
    paid += (t === 0 ? o.initial : payment[t - 1]) / d
    contributed.push(paid)
    monthIdx.push(t)
    if (t === months) finalSorted = col
  }

  // Paths ending below what was paid in (same tiny tolerance as investorEasy, so a flat path is not "below").
  const limit = contributed[months] * (1 - 1e-9) * deflator(months)
  let below = 0
  while (below < nPaths && finalSorted[below] < limit) below++

  const { values: windows, worstStart } = rolling12(o.returns)
  const sortedWindows = Float64Array.from(windows).sort()
  const oneYearFallP10 = percentile(sortedWindows, 0.1)

  const lastYear = Math.max(0, months - 12)
  let w = months >= 12 ? nominalP50[months - 12] : o.initial
  for (let k = 0; k < 12; k++) w = (w + payment[lastYear + k]) * (1 + o.returns[worstStart + k]) * keep
  const worstLastYear = w / deflator(Math.max(months, 12))

  const historyYears = o.window ? o.window.years : n / 12
  const warning = historyYears < 10 ? 'too_short' : historyYears < 20 ? 'short' : 'none'

  return {
    months: monthIdx,
    p10,
    p50,
    p90,
    contributed,
    probBelowContributed: below / nPaths,
    oneYearFallP10,
    worstLastYear,
    meta: {
      method: 'block-bootstrap',
      blockMonths,
      nPaths,
      seed: o.seed,
      historyStart: o.window ? o.window.start : '',
      historyYears,
      limiting: o.window ? [...o.window.limiting] : [],
      warning,
    },
  }
}
