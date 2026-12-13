import type { Series } from './types'

/** Rounds to cents, half away from zero. The epsilon makes 1.005 round to 1.01 despite binary floating point. */
export function round2(v: number): number {
  const r = Math.round((Math.abs(v) + Number.EPSILON) * 100) / 100
  return v < 0 ? -r : r
}

/**
 * Formats an amount as "CHF 1'234.56": ASCII apostrophe as thousands separator and a dot for decimals,
 * built by hand so the result does not depend on the runtime's Intl data.
 */
export function formatMoney(v: number, ccy: string): string {
  const r = round2(v)
  const [int, dec] = Math.abs(r).toFixed(2).split('.')
  const grouped = int.replace(/\B(?=(\d{3})+$)/g, "'")
  return `${ccy} ${r < 0 ? '-' : ''}${grouped}.${dec}`
}

/** Last value on or before `date` (ISO strings compare chronologically), or null if the series starts later. */
export function valueAt(series: Series, date: string): number | null {
  let lo = 0
  let hi = series.length - 1
  let found: number | null = null
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (series[mid][0] <= date) {
      found = series[mid][1]
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return found
}
