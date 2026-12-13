// The decision diary [R32]: trades with a reason and, six months later, the comparison with the benchmark (buys) or
// with having kept the position (sales). Pure: tested with fixtures.
import { addMonths, reviewDecision } from '../../domain/diary'
import { positions } from '../../domain/portfolio'
import type { Trade } from '../../domain/portfolio'
import { localDate, shortDate } from '../format'
import { baseHistory, effectiveSettings, tickerOf } from '../model'
import type { AppData } from '../model'
import { PROFILE } from '../profile'

export interface DiaryEntry {
  id: string
  date: string
  side: 'BUY' | 'SELL'
  ticker: string
  name: string
  qty: number
  /** Value traded in the base currency, before costs. */
  amountBase: number
  reason: string
  /** A plan trade (a rebalancing opened from the plan): never compared, so it has no review date. */
  plan: boolean
  /** The last trade recorded from the trade screen, which can be undone (deleted) to fix a mistaken entry. */
  undoable: boolean
  /** dd.mm.yyyy from which the comparison is due. */
  reviewFrom: string
  /** Null when a series is missing and no comparison can be made. */
  review: null | {
    due: boolean
    label: string
    /** What the decision is worth now: the bought amount grown, or the sale proceeds. */
    mine: number
    /** The same money in the benchmark, or the position kept. */
    other: number
    otherName: string
  }
}

/** Listing ids whose histories the diary needs: the traded ones and the benchmark. */
export function diaryListingIds(d: AppData): string[] {
  return [...new Set([...d.trades.filter(inDiary).map((t) => t.listingId), PROFILE.benchmarkListingId])]
}

const inDiary = (t: AppData['trades'][number]) => t.source === 'manual' || (t.reason ?? '').trim() !== ''

/** When a trade was recorded, from an id made by newId ('t-<ms in base 36>-<random>'); null for other ids. */
function recordedAt(id: string): number | null {
  const m = /^[a-z]+-([0-9a-z]+)-[0-9a-z]+$/.exec(id)
  const ms = m ? parseInt(m[1], 36) : NaN
  return Number.isFinite(ms) ? ms : null
}

const replays = (trades: Trade[]) => {
  try {
    positions(trades)
    return true
  } catch {
    return false
  }
}

/**
 * Id of the diary trade that can be undone: the last one recorded (by the time in its id; ids without one count as
 * older, in stored order). None when deleting it would leave a later sale without enough shares.
 */
function undoableId(trades: Trade[]): string | null {
  let last: { id: string; at: number; i: number } | null = null
  trades.forEach((t, i) => {
    if (!inDiary(t)) return
    const at = recordedAt(t.id) ?? -Infinity
    if (!last || at > last.at || (at === last.at && i > last.i)) last = { id: t.id, at, i }
  })
  if (!last) return null
  const id = (last as { id: string }).id
  const rest = trades.filter((t) => t.id !== id)
  // Deleting a buy can break a later sale; deleting a sale never does. Already broken data can always be fixed.
  return replays(rest) || !replays(trades) ? id : null
}

/** Trades that are manual or carry a reason, newest first; plain plan contributions stay out. */
export function buildDiary(d: AppData): DiaryEntry[] {
  const { base } = effectiveSettings(d.settings)
  const byId = new Map(d.listings.map((l) => [l.id, l]))
  const bench = byId.get(PROFILE.benchmarkListingId)
  const benchSeries = bench ? baseHistory(bench, d, base) : null
  const asOf = localDate(d.now)
  const undo = undoableId(d.trades)
  return d.trades
    .filter(inDiary)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((t) => {
      const l = byId.get(t.listingId)
      const own = l ? baseHistory(l, d, base) : null
      const r = own && benchSeries ? reviewDecision(t, own, benchSeries, asOf) : null
      return {
        id: t.id,
        date: shortDate(t.date.slice(0, 10)),
        side: t.side,
        ticker: l ? tickerOf(l) : t.listingId,
        name: l?.name ?? '',
        qty: t.qty,
        amountBase: t.qty * t.price * t.fxToBase,
        reason: (t.reason ?? '').trim(),
        plan: t.source === 'plan',
        undoable: t.id === undo,
        reviewFrom: shortDate(addMonths(t.date, 6)),
        review:
          r && r.label !== 'Confronto non disponibile'
            ? {
                due: r.due,
                label: r.label,
                mine: r.decisionValue,
                other: r.alternativeValue,
                otherName: t.side === 'BUY' ? `Con ${bench!.yahoo}` : 'Tenendo',
              }
            : null,
      }
    })
}
