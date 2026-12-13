import { round2, valueAt } from './money'
import type { Trade } from './portfolio'
import type { Series } from './types'

/** Months after the trade date at which a manual trade is reviewed [R32]. */
const REVIEW_MONTHS = 6
/** Days before a sale over which the preceding fall is measured [R30]. */
const PANIC_WINDOW_DAYS = 28
/** A fall from the window maximum larger than this fraction makes a sale a possible panic sale [R30]. */
const PANIC_FALL = 0.1

const DAY_MS = 86_400_000

/** ISO date `months` calendar months after `date`, clamped to the last day of a shorter month (31 Aug + 6 -> 28 Feb). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number)
  const index = y * 12 + (m - 1) + months
  const year = Math.floor(index / 12)
  const month = (index % 12) + 1
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date.slice(0, 10)}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

/**
 * Review of a manual trade [R32]. Series are in the base currency (the caller converts). BUY: the bought amount grown
 * with the own series (`decisionValue`) against the same amount in the benchmark (`alternativeValue`). SELL: the
 * proceeds against the value had the position been kept. `due` is true from six calendar months after the trade, for
 * manual trades only; plan trades are never reviewed. When a series has no value at the trade date or at `asOf`, the
 * review is not due, both values equal the traded amount and the label says the comparison is unavailable.
 */
export function reviewDecision(
  t: Trade,
  ownSeries: Series,
  benchmarkSeries: Series,
  asOf: string,
): { due: boolean; decisionValue: number; alternativeValue: number; label: string } {
  const amountBase = t.qty * t.price * t.fxToBase
  const day = t.date.slice(0, 10)
  const end = asOf.slice(0, 10)
  const own0 = valueAt(ownSeries, day)
  const own1 = valueAt(ownSeries, end)
  const bench0 = valueAt(benchmarkSeries, day)
  const bench1 = valueAt(benchmarkSeries, end)
  if (own0 === null || own1 === null || bench0 === null || bench1 === null || own0 <= 0 || bench0 <= 0) {
    return { due: false, decisionValue: amountBase, alternativeValue: amountBase, label: 'Confronto non disponibile' }
  }

  const kept = (amountBase * own1) / own0
  const isBuy = t.side === 'BUY'
  const decisionValue = isBuy ? kept : amountBase
  const alternativeValue = isBuy ? (amountBase * bench1) / bench0 : kept
  const due = t.source === 'manual' && end >= addMonths(day, REVIEW_MONTHS)

  let label: string
  if (t.source !== 'manual') label = isBuy ? 'Acquisto del piano: nessun confronto' : 'Vendita per il ribilanciamento: nessun confronto'
  else if (!due) label = 'Il confronto sarà pronto dopo sei mesi'
  else if (round2(decisionValue) === round2(alternativeValue)) label = 'Risultato simile'
  else if (isBuy) label = decisionValue > alternativeValue ? 'Hai fatto meglio del mondo intero' : 'Il mondo intero avrebbe reso di più'
  else label = decisionValue > alternativeValue ? 'Vendere ha reso più che tenere' : 'Tenere avrebbe reso di più'
  return { due, decisionValue, alternativeValue, label }
}

/**
 * A SELL after the own series fell more than 10% from its maximum over the 28 calendar days before the trade date
 * (including the price in force when the window opens) to the value at the trade date [R30]. False for buys and when
 * the series has no value at the trade date.
 */
export function isPossiblePanicSale(t: Trade, ownSeries: Series): boolean {
  if (t.side !== 'SELL') return false
  const day = t.date.slice(0, 10)
  const now = valueAt(ownSeries, day)
  if (now === null) return false
  const start = addDays(day, -PANIC_WINDOW_DAYS)
  let max = valueAt(ownSeries, start) ?? now
  for (const [d, v] of ownSeries) if (d > start && d <= day && v > max) max = v
  return max > 0 && (max - now) / max > PANIC_FALL
}
