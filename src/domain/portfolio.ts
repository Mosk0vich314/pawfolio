import type { CostBreakdown } from './costs'
import { fxRate } from './fx'
import type { Listing, QuotesFile } from './types'

export interface Trade {
  id: string
  date: string
  listingId: string
  side: 'BUY' | 'SELL'
  qty: number
  /** In `currency`, the listing's trading currency. */
  price: number
  currency: string
  /** Rate converting `currency` to the base currency at trade time. */
  fxToBase: number
  /** In the base currency. */
  costs: CostBreakdown
  source: 'plan' | 'manual'
  reason?: string
}

/** A cash movement in the base currency; `amountBase` is always positive and the kind gives the sign. */
export interface CashMove {
  id: string
  date: string
  amountBase: number
  /** 'deposit' is money put in outside the plan: cash like a contribution, but it never counts as the month's plan contribution, for the streak or for milestones. */
  kind: 'contribution' | 'deposit' | 'custody_fee' | 'withdrawal'
}

export interface ValuationItem {
  listingId: string
  valueBase: number
  /** Share of the total including cash. */
  weight: number
  stale: boolean
  /** Date of the quote used; '' when valued at average cost because no usable quote exists. */
  asOf: string
}

export interface Valuation {
  total: number
  cash: number
  items: ValuationItem[]
}

/** Prices and FX at one moment: `fx(currency)` is the rate converting that currency to the base currency. */
export interface PricesAt {
  price(listingId: string): number
  fx(currency: string): number
}

export interface Mover {
  listingId: string
  impactBase: number
  marketBase: number
  currencyBase: number
}

/** Quantities below this are treated as sold out, to absorb floating point residue from fractional shares. */
const QTY_EPSILON = 1e-9

/**
 * Open positions from the trades, in date order (stable for equal dates). `costBase` is the base-currency cost
 * including trading costs, reduced proportionally (average cost) on sells. A position sold to zero is removed.
 */
export function positions(trades: Trade[]): Map<string, { qty: number; costBase: number }> {
  const out = new Map<string, { qty: number; costBase: number }>()
  const ordered = trades.map((t, i) => ({ t, i })).sort((a, b) => a.t.date.localeCompare(b.t.date) || a.i - b.i)
  for (const { t } of ordered) {
    const held = out.get(t.listingId) ?? { qty: 0, costBase: 0 }
    if (t.side === 'BUY') {
      out.set(t.listingId, { qty: held.qty + t.qty, costBase: held.costBase + t.qty * t.price * t.fxToBase + t.costs.total })
      continue
    }
    if (t.qty > held.qty + QTY_EPSILON) {
      throw new Error(`Trade ${t.id}: selling ${t.qty} of ${t.listingId} but only ${held.qty} held (more than held)`)
    }
    const left = held.qty - t.qty
    if (left <= QTY_EPSILON) out.delete(t.listingId)
    else out.set(t.listingId, { qty: left, costBase: held.costBase * (left / held.qty) })
  }
  return out
}

/** Cash in the base currency: contributions, deposits and sale proceeds in, purchases, costs, custody fees and withdrawals out. */
/** True for the moves that bring money in: plan contributions and deposits outside the plan. */
export function moneyIn(m: CashMove): boolean {
  return m.kind === 'contribution' || m.kind === 'deposit'
}

export function cash(trades: Trade[], moves: CashMove[]): number {
  let c = 0
  for (const t of trades) {
    const gross = t.qty * t.price * t.fxToBase
    c += t.side === 'BUY' ? -(gross + t.costs.total) : gross - t.costs.total
  }
  for (const m of moves) c += moneyIn(m) ? m.amountBase : -m.amountBase
  return c
}

function listingOf(id: string, listings: Listing[]): Listing {
  const l = listings.find((x) => x.id === id)
  if (!l) throw new Error(`Unknown listing ${id}`)
  return l
}

/**
 * Values the positions in the base currency. A stale quote is used as is, flagged stale. A listing with no usable
 * quote (or no FX pair) is valued at its average cost per share, flagged stale with `asOf` '', so the value is never
 * NaN or zero. `cashBase` is added to the total; weights are over that total (all 0 when it is 0).
 */
export function valuation(
  pos: Map<string, { qty: number; costBase: number }>,
  quotes: QuotesFile,
  listings: Listing[],
  base: string,
  cashBase = 0,
): Valuation {
  const raw = [...pos].map(([listingId, p]) => {
    const l = listingOf(listingId, listings)
    const q = quotes.quotes[l.yahoo]
    if (q && Number.isFinite(q.price) && q.price > 0) {
      try {
        const fx = fxRate(l.currency, base, quotes)
        return {
          listingId,
          valueBase: p.qty * q.price * fx.rate,
          stale: q.stale || fx.stale,
          // The older of the two dates; ISO dates compare chronologically.
          asOf: l.currency === base || q.asOf < fx.asOf ? q.asOf : fx.asOf,
        }
      } catch {
        // Missing FX pair: fall through to average cost.
      }
    }
    return { listingId, valueBase: p.costBase, stale: true, asOf: '' }
  })
  const total = raw.reduce((s, i) => s + i.valueBase, cashBase)
  return { total, cash: cashBase, items: raw.map((i) => ({ ...i, weight: total === 0 ? 0 : i.valueBase / total })) }
}

/**
 * Impact of each current position over a period, in the base currency [R33]. Market effect is the price change at
 * the starting FX rate; currency effect is the FX change on today's value. Base-currency listings have no
 * currency effect. Sorted by absolute impact, largest first.
 */
export function movers(
  pos: Map<string, { qty: number; costBase: number }>,
  listings: Listing[],
  now: PricesAt,
  start: PricesAt,
  base: string,
): Mover[] {
  return [...pos]
    .map(([listingId, p]) => {
      const { currency } = listingOf(listingId, listings)
      const fxNow = currency === base ? 1 : now.fx(currency)
      const fxStart = currency === base ? 1 : start.fx(currency)
      const priceNow = now.price(listingId)
      const marketBase = p.qty * (priceNow - start.price(listingId)) * fxStart
      const currencyBase = p.qty * priceNow * (fxNow - fxStart)
      return { listingId, impactBase: marketBase + currencyBase, marketBase, currencyBase }
    })
    .sort((a, b) => Math.abs(b.impactBase) - Math.abs(a.impactBase))
}
