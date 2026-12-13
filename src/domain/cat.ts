import { addMonths, isPossiblePanicSale } from './diary'
import type { CashMove, Trade, Valuation } from './portfolio'
import { monthKey, streak } from './plan'
import type { CatalogEntry, Series } from './types'

export type Mood = 'proud' | 'waiting' | 'thoughtful' | 'dozing'

/** Milestones in the order of the 12 collection slots. */
export const MILESTONE_IDS = [
  'first_contribution',
  'months_3',
  'months_6',
  'months_12',
  'months_24',
  'first_diversified',
  'year_no_panic',
  'first_reason',
  'held_6_months',
  'rebalanced_once',
  'plan_increase',
  'year_complete',
] as const

export type MilestoneId = (typeof MILESTONE_IDS)[number]

type EntryLike = CatalogEntry | { breadth: 'single' }

/** Everything the milestone rules read; each rule is a pure function of this state. */
export interface HabitState {
  trades: Trade[]
  moves: CashMove[]
  /** Plan amount changes, one entry per change, `month` as YYYY-MM. */
  planHistory: { month: string; monthly: number }[]
  /** Dates (ISO) on which a rebalancing suggestion was acted on. */
  rebalances: string[]
  valuation: Valuation | null
  /** Catalog entry per listing id; a single stock has no catalog entry and is `{ breadth: 'single' }`. */
  entries: Map<string, EntryLike>
  /** Own price series in the base currency per listing id, to recognise possible panic sales. */
  series: Map<string, Series>
  now: string
}

/** A single stock above this weight is a concentration issue [R31]. */
const SINGLE_STOCK_LIMIT = 0.1
/** A narrow fund above this weight is a concentration issue [R31]. */
const NARROW_FUND_LIMIT = 0.2
/** Tolerance for comparing weights, to absorb floating point noise. */
const EPS = 1e-9
/** Quantities below this are treated as sold out, as in the portfolio module. */
const QTY_EPSILON = 1e-9

/**
 * Concentration issues of a valuation [R31], as `single:<listingId>` and `narrow:<listingId>`, in valuation order.
 * Weights are those of the valuation (over the total including cash). Broad funds never count; listings without an
 * entry are skipped.
 */
export function concentrationIssues(valuation: Valuation, entries: Map<string, EntryLike>): string[] {
  const issues: string[] = []
  for (const { listingId, weight } of valuation.items) {
    const breadth = entries.get(listingId)?.breadth
    if (breadth === 'single' && weight > SINGLE_STOCK_LIMIT + EPS) issues.push(`single:${listingId}`)
    else if (breadth === 'narrow' && weight > NARROW_FUND_LIMIT + EPS) issues.push(`narrow:${listingId}`)
  }
  return issues
}

/** Mood of the cat card; driven by habits only, never by market moves [R25]. Precedence: thoughtful, waiting, proud, dozing. */
export function catMood(s: {
  monthStatus: 'done' | 'pending'
  issues: string[]
  recentPanicSale: boolean
  hasPortfolio: boolean
}): Mood {
  if (s.issues.length > 0 || s.recentPanicSale) return 'thoughtful'
  if (s.monthStatus === 'pending') return 'waiting'
  if (s.hasPortfolio) return 'proud'
  return 'dozing'
}

function contributionDates(moves: CashMove[]): string[] {
  return moves.filter((m) => m.kind === 'contribution').map((m) => m.date.slice(0, 10)).sort()
}

function roleOf(e: EntryLike | undefined): string | null {
  return e && 'role' in e ? e.role : null
}

function isDiversified(s: HabitState): boolean {
  if (!s.valuation) return false
  const broadRoles = new Set<string>()
  for (const { listingId } of s.valuation.items) {
    const e = s.entries.get(listingId)
    const role = roleOf(e)
    if (e?.breadth === 'broad' && role !== null) broadRoles.add(role)
  }
  return broadRoles.size >= 2 || broadRoles.has('equity_global')
}

/** Start dates of each continuous holding of one listing, with its end date or null while it is still open. */
function holdings(trades: Trade[]): { start: string; end: string | null }[] {
  const byListing = new Map<string, { qty: number; start: string }>()
  const out: { start: string; end: string | null }[] = []
  const ordered = trades.map((t, i) => ({ t, i })).sort((a, b) => a.t.date.localeCompare(b.t.date) || a.i - b.i)
  for (const { t } of ordered) {
    const day = t.date.slice(0, 10)
    const held = byListing.get(t.listingId)
    if (t.side === 'BUY') {
      byListing.set(t.listingId, { qty: (held?.qty ?? 0) + t.qty, start: held ? held.start : day })
      continue
    }
    if (!held) continue
    const left = held.qty - t.qty
    if (left <= QTY_EPSILON) {
      out.push({ start: held.start, end: day })
      byListing.delete(t.listingId)
    } else {
      byListing.set(t.listingId, { qty: left, start: held.start })
    }
  }
  for (const { start } of byListing.values()) out.push({ start, end: null })
  return out
}

const rules: Record<MilestoneId, (s: HabitState) => boolean> = {
  // At least one contribution was made.
  first_contribution: (s) => streak(s.moves, s.now).months >= 1,
  // Contributions in at least 3 / 6 / 12 / 24 distinct months.
  months_3: (s) => streak(s.moves, s.now).months >= 3,
  months_6: (s) => streak(s.moves, s.now).months >= 6,
  months_12: (s) => streak(s.moves, s.now).months >= 12,
  months_24: (s) => streak(s.moves, s.now).months >= 24,
  // Held: one broad global equity fund, or two broad funds of different roles.
  first_diversified: isDiversified,
  // Twelve months have passed since the first contribution and no sale within them was a possible panic sale. A sale
  // of a listing with no price series cannot be cleared, so it counts as a possible one.
  year_no_panic: (s) => {
    const [first] = contributionDates(s.moves)
    if (first === undefined) return false
    const end = addMonths(first, 12)
    if (end > s.now.slice(0, 10)) return false
    return !s.trades.some((t) => {
      const day = t.date.slice(0, 10)
      const series = s.series.get(t.listingId)
      return t.side === 'SELL' && day >= first && day <= end && (series === undefined || isPossiblePanicSale(t, series))
    })
  },
  // A manual trade has a reason that is not blank.
  first_reason: (s) => s.trades.some((t) => t.source === 'manual' && (t.reason ?? '').trim() !== ''),
  // Some position stayed open (partial sales allowed) for six calendar months, up to now or until it was closed.
  held_6_months: (s) => {
    const today = s.now.slice(0, 10)
    return holdings(s.trades).some((h) => (h.end ?? today) >= addMonths(h.start, 6))
  },
  // At least one rebalancing suggestion was acted on.
  rebalanced_once: (s) => s.rebalances.length >= 1,
  // Some later plan amount is higher than the first (earliest) one.
  plan_increase: (s) => {
    const sorted = [...s.planHistory].sort((a, b) => a.month.localeCompare(b.month))
    return sorted.length > 1 && sorted.slice(1).some((p) => p.monthly > sorted[0].monthly)
  },
  // Contributions in all 12 months of one calendar year.
  year_complete: (s) => {
    const perYear = new Map<string, Set<string>>()
    for (const m of s.moves) {
      if (m.kind !== 'contribution') continue
      const key = monthKey(m.date)
      const months = perYear.get(key.slice(0, 4)) ?? new Set<string>()
      months.add(key)
      perYear.set(key.slice(0, 4), months)
    }
    return [...perYear.values()].some((months) => months.size >= 12)
  },
}

/** Unlocked milestones, in the order of `MILESTONE_IDS`. Announced and deterministic, never random [R23][R26]. */
export function milestones(s: HabitState): MilestoneId[] {
  return MILESTONE_IDS.filter((id) => rules[id](s))
}
