// The decision diary [R32]: trades with a reason and, six months later, the comparison with the benchmark (buys) or
// with having kept the position (sales). Pure: tested with fixtures.
import { addMonths, reviewDecision } from '../../domain/diary'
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

/** Trades that are manual or carry a reason, newest first; plain plan contributions stay out. */
export function buildDiary(d: AppData): DiaryEntry[] {
  const { base } = effectiveSettings(d.settings)
  const byId = new Map(d.listings.map((l) => [l.id, l]))
  const bench = byId.get(PROFILE.benchmarkListingId)
  const benchSeries = bench ? baseHistory(bench, d, base) : null
  const asOf = localDate(d.now)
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
