import type { Series } from './types'

export interface Drawdown {
  /** Negative fraction: -0.5 means a 50% fall. */
  fall: number
  peak: string
  trough: string
  /** First date after the trough at or above the previous peak; null if never regained. */
  recovery: string | null
  /** Whole calendar months between the trough and the recovery date; null if not recovered. */
  recoveryMonths: number | null
}

const DAY_MS = 86_400_000

function dayNumber(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`) / DAY_MS
}

function monthsBetween(from: string, to: string): number {
  return (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + (Number(to.slice(5, 7)) - Number(from.slice(5, 7)))
}

/** Keeps the last observation of each calendar month, dated with that observation's actual date. */
export function toMonthly(daily: Series): Series {
  const out: Series = []
  for (const point of daily) {
    const last = out[out.length - 1]
    if (last && last[0].slice(0, 7) === point[0].slice(0, 7)) out[out.length - 1] = point
    else out.push(point)
  }
  return out
}

/** Deepest peak-to-trough fall of the series, or null with fewer than two points or no fall at all [R6]. */
export function worstDrawdown(s: Series): Drawdown | null {
  if (s.length < 2) return null
  let peakIdx = 0
  let worst = 0
  let worstPeak = 0
  let worstTrough = 0
  for (let i = 1; i < s.length; i++) {
    if (s[i][1] > s[peakIdx][1]) peakIdx = i
    const fall = s[i][1] / s[peakIdx][1] - 1
    if (fall < worst) {
      worst = fall
      worstPeak = peakIdx
      worstTrough = i
    }
  }
  if (worst >= 0) return null
  let recovery: string | null = null
  for (let i = worstTrough + 1; i < s.length; i++) {
    if (s[i][1] >= s[worstPeak][1]) {
      recovery = s[i][0]
      break
    }
  }
  return {
    fall: worst,
    peak: s[worstPeak][0],
    trough: s[worstTrough][0],
    recovery,
    recoveryMonths: recovery === null ? null : monthsBetween(s[worstTrough][0], recovery),
  }
}

/**
 * Period covered by every series: from the latest first date to the earliest last date.
 * `limiting` lists the ids whose history starts at that latest date.
 */
export function commonWindow(series: Record<string, Series>): { start: string; years: number; limiting: string[] } {
  const ids = Object.keys(series)
  if (ids.length === 0) throw new Error('commonWindow needs at least one series')
  for (const id of ids) if (series[id].length === 0) throw new Error(`commonWindow: series ${id} is empty`)
  const firsts = ids.map((id) => series[id][0][0])
  const lasts = ids.map((id) => series[id][series[id].length - 1][0])
  const start = firsts.reduce((a, b) => (b > a ? b : a))
  const end = lasts.reduce((a, b) => (b < a ? b : a))
  const years = Math.round(((dayNumber(end) - dayNumber(start)) / 365.25) * 10) / 10
  const limiting = ids.filter((id) => series[id][0][0] === start).sort()
  return { start, years, limiting }
}

/** Worst return over any 12-month rolling window of a monthly series. */
export function worst12MonthReturn(monthly: Series): number {
  if (monthly.length < 13) throw new Error('worst12MonthReturn needs at least 13 monthly points')
  let worst = Infinity
  for (let i = 0; i + 12 < monthly.length; i++) {
    worst = Math.min(worst, monthly[i + 12][1] / monthly[i][1] - 1)
  }
  return worst
}
