import { tradeCost } from './costs'
import type { CostBreakdown } from './costs'
import { fxRate } from './fx'
import { round2 } from './money'
import type { CashMove, Valuation } from './portfolio'
import type { BrokerPreset, CatalogEntry, CountryProfile, QuotesFile, Role } from './types'

export interface PlanSettings {
  monthly: number
  /** Target weight per listing id, summing to 1. */
  targets: Record<string, number>
  /** Percent, e.g. 3 means 3% more each January. */
  yearlyIncreasePct: number
  /** YYYY-MM of the first planned month. */
  startMonth: string
}

export interface PlannedOrder {
  listingId: string
  qty: number
  estCost: CostBreakdown
  /** Value bought in the base currency, excluding costs. */
  amountBase: number
}

/** Role weights further apart than this (as a fraction) trigger a rebalancing suggestion. */
const REBALANCE_THRESHOLD = 0.05
/** Tolerance for comparing weights and sums of weights, to absorb floating point noise. */
const EPS = 1e-9
/** Fractional quantities are rounded down to this step. */
const FRACTION_STEP = 1e-4

function assertTargetsSumToOne(targets: Record<string, number>): void {
  const sum = Object.values(targets).reduce((s, w) => s + w, 0)
  if (Math.abs(sum - 1) > 1e-6) throw new Error(`Plan targets must sum to 1, got ${sum}`)
}

/**
 * How to spend `amount + cash` on the plan's listings [R12]. Money goes first to the listings furthest below their
 * target weight (measured over the invested value plus the money to invest), each up to its deficit; anything left
 * after all deficits is split by target weights. Each allotment buys the largest quantity whose price plus costs fits
 * in it: whole shares unless the broker is fractional. A listing whose allotment buys nothing gets no order, and
 * its money stays in `leftoverCash`.
 */
export function allocateContribution(a: {
  amount: number
  cash: number
  plan: PlanSettings
  valuation: Valuation
  quotes: QuotesFile
  listings: CatalogEntry[]
  base: string
  preset: BrokerPreset
  profile: CountryProfile
}): { orders: PlannedOrder[]; leftoverCash: number } {
  const { targets } = a.plan
  assertTargetsSumToOne(targets)
  const budget = a.amount + a.cash
  const invested = a.valuation.total - a.valuation.cash
  const after = invested + budget
  const currentValue = (id: string) => a.valuation.items.find((i) => i.listingId === id)?.valueBase ?? 0

  const rows = Object.entries(targets).map(([id, weight]) => ({
    id,
    weight,
    deficit: Math.max(0, weight * after - currentValue(id)),
    gap: after === 0 ? weight : weight - currentValue(id) / after,
  }))
  rows.sort((x, y) => y.gap - x.gap)

  const allot = new Map<string, number>()
  let remaining = budget
  for (const r of rows) {
    const give = Math.min(r.deficit, remaining)
    allot.set(r.id, give)
    remaining -= give
  }
  if (remaining > EPS) for (const r of rows) allot.set(r.id, (allot.get(r.id) ?? 0) + remaining * r.weight)

  const orders: PlannedOrder[] = []
  let spent = 0
  for (const r of rows) {
    const money = allot.get(r.id) ?? 0
    // Nothing to buy: the listing and its quote are not needed.
    if (money <= EPS) continue
    const listing = a.listings.find((l) => l.id === r.id)
    if (!listing) throw new Error(`Unknown listing ${r.id}`)
    const quote = a.quotes.quotes[listing.yahoo]
    if (!quote || !(quote.price > 0)) throw new Error(`No usable quote for ${r.id}`)
    const unit = quote.price * fxRate(listing.currency, a.base, a.quotes).rate
    const step = a.preset.fractional ? FRACTION_STEP : 1
    const buy = (k: number) => {
      const amountBase = round2(k * step * unit)
      const estCost = tradeCost({
        amountBase,
        tradeCurrency: listing.currency,
        baseCurrency: a.base,
        domicile: listing.domicile,
        preset: a.preset,
        profile: a.profile,
      })
      return { amountBase, estCost, spend: amountBase + estCost.total }
    }
    // Spend only grows with the quantity, so binary search the largest number of steps that fits.
    let lo = 0
    let hi = Math.floor(money / (unit * step) + EPS)
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2)
      if (buy(mid).spend <= money + EPS) lo = mid
      else hi = mid - 1
    }
    if (lo === 0) continue
    const { amountBase, estCost, spend } = buy(lo)
    orders.push({ listingId: r.id, qty: Math.round(lo * step * 1e4) / 1e4, estCost, amountBase })
    spent += spend
  }
  return { orders, leftoverCash: round2(budget - spent) }
}

/**
 * Suggested trades to bring the portfolio back to the plan [R13], or null. Roles (from `classOf`) are compared
 * over the invested value, cash excluded; a suggestion needs a role more than 5 points off target and at least 12
 * months since `lastSuggested`. Each listing is taken to its own target value; amounts are positive, in the base currency.
 */
export function rebalanceSuggestion(
  valuation: Valuation,
  plan: PlanSettings,
  classOf: (id: string) => Role,
  today: string,
  lastSuggested: string | null,
): { sells: { listingId: string; amountBase: number }[]; buys: { listingId: string; amountBase: number }[] } | null {
  if (lastSuggested !== null) {
    const last = lastSuggested.slice(0, 10)
    const next = `${Number(last.slice(0, 4)) + 1}${last.slice(4)}`
    if (today.slice(0, 10) < next) return null
  }
  const invested = valuation.total - valuation.cash
  if (invested <= 0) return null

  const targetByRole = new Map<Role, number>()
  const currentByRole = new Map<Role, number>()
  const add = (m: Map<Role, number>, id: string, v: number) => m.set(classOf(id), (m.get(classOf(id)) ?? 0) + v)
  for (const [id, w] of Object.entries(plan.targets)) add(targetByRole, id, w)
  for (const i of valuation.items) add(currentByRole, i.listingId, i.valueBase / invested)
  const roles = new Set([...targetByRole.keys(), ...currentByRole.keys()])
  const off = [...roles].some((r) => Math.abs((targetByRole.get(r) ?? 0) - (currentByRole.get(r) ?? 0)) > REBALANCE_THRESHOLD + EPS)
  if (!off) return null

  const ids = new Set([...Object.keys(plan.targets), ...valuation.items.map((i) => i.listingId)])
  const sells: { listingId: string; amountBase: number }[] = []
  const buys: { listingId: string; amountBase: number }[] = []
  for (const id of ids) {
    const current = valuation.items.find((i) => i.listingId === id)?.valueBase ?? 0
    const diff = round2((plan.targets[id] ?? 0) * invested - current)
    if (diff > 0) buys.push({ listingId: id, amountBase: diff })
    else if (diff < 0) sells.push({ listingId: id, amountBase: -diff })
  }
  sells.sort((x, y) => y.amountBase - x.amountBase)
  buys.sort((x, y) => y.amountBase - x.amountBase)
  return { sells, buys }
}

const zurichMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit' })

/** YYYY-MM of an instant in Europe/Zurich; a plain YYYY-MM-DD date is taken as that local date. */
export function monthKey(isoInstant: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoInstant)) return isoInstant.slice(0, 7)
  const d = new Date(isoInstant)
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date ${isoInstant}`)
  const parts = zurichMonth.formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value
  return `${get('year')}-${get('month')}`
}

function contributionMonths(moves: CashMove[]): Set<string> {
  return new Set(moves.filter((m) => m.kind === 'contribution').map((m) => monthKey(m.date)))
}

/** 'done' once a contribution has been made in the current Zurich month. */
export function monthStatus(moves: CashMove[], now: string): 'done' | 'pending' {
  return contributionMonths(moves).has(monthKey(now)) ? 'done' : 'pending'
}

function previousMonth(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

/**
 * Months with a contribution, and whether the streak is paused [R27]: the last complete month had none while an
 * earlier one did, and the current month has none yet (a catch-up contribution resumes the streak). The count is kept; a late contribution counts for the month it is made in, never for the missed one.
 */
export function streak(moves: CashMove[], now: string): { months: number; paused: boolean } {
  const months = contributionMonths(moves)
  const lastComplete = previousMonth(monthKey(now))
  const paused = !months.has(lastComplete) && !months.has(monthKey(now)) && [...months].some((m) => m < lastComplete)
  return { months: months.size, paused }
}

/** Planned monthly amount for `month` (YYYY-MM): grows by `yearlyIncreasePct` percent at each January after the start month [R14]. */
export function plannedAmount(plan: PlanSettings, month: string): number {
  let januaries = 0
  for (let y = Number(plan.startMonth.slice(0, 4)) + 1; `${y}-01` <= month; y++) januaries++
  return round2(plan.monthly * Math.pow(1 + plan.yearlyIncreasePct / 100, januaries))
}
