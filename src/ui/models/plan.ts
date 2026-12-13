// The monthly plan screen [R11]-[R15] and the contribution reminder [R29]. Pure: tested with fixtures.
import { fxRate } from '../../domain/fx'
import { round2 } from '../../domain/money'
import { allocateContribution, monthKey, monthStatus, plannedAmount, rebalanceSuggestion } from '../../domain/plan'
import type { PlanSettings, PlannedOrder } from '../../domain/plan'
import type { CashMove, Trade } from '../../domain/portfolio'
import type { PlanChange } from '../../data/db'
import { localDate, monthName, parseNumber } from '../format'
import { UNREADABLE_MESSAGE, effectiveSettings, planConfigured, portfolioNow, tickerOf } from '../model'
import type { AppData } from '../model'
import { PROFILE, presetOf } from '../profile'

export interface RebalanceRow {
  listingId: string
  ticker: string
  amountBase: number
}

export interface PlanView {
  configured: boolean
  base: string
  /** "dicembre" */
  month: string
  /** YYYY-MM */
  monthKey: string
  status: 'done' | 'pending'
  /** This month's planned amount, with the yearly increases so far [R14]; 0 without a plan. */
  planned: number
  plan: PlanSettings | null
  targets: { listingId: string; ticker: string; name: string; weight: number }[]
  /** Listings that can go in the plan. */
  funds: { id: string; ticker: string; name: string }[]
  rebalance: { sells: RebalanceRow[]; buys: RebalanceRow[] } | null
  /** Cash in the base currency now. */
  cash: number
}

export interface OrderRow extends PlannedOrder {
  ticker: string
}

export interface ContributionPreview {
  orders: OrderRow[]
  leftover: number
  error: string | null
}

export function buildPlanView(d: AppData): PlanView {
  const s = effectiveSettings(d.settings)
  const now = portfolioNow(d)
  const configured = planConfigured(s.plan)
  const key = monthKey(d.now)
  let rebalance: PlanView['rebalance'] = null
  if (configured && now.valuation) {
    const r = rebalanceSuggestion(
      now.valuation,
      s.plan!,
      (id) => now.byId.get(id)?.role ?? 'other',
      localDate(d.now),
      d.settings?.lastRebalanceSuggestion ?? null,
    )
    const row = (x: { listingId: string; amountBase: number }) => ({ ...x, ticker: now.byId.has(x.listingId) ? tickerOf(now.byId.get(x.listingId)!) : x.listingId })
    if (r) rebalance = { sells: r.sells.map(row), buys: r.buys.map(row) }
  }
  return {
    configured,
    base: s.base,
    month: monthName(d.now),
    monthKey: key,
    status: monthStatus(d.moves, d.now),
    planned: configured ? plannedAmount(s.plan!, key) : 0,
    plan: s.plan,
    targets: configured
      ? Object.entries(s.plan!.targets)
          .filter(([id]) => now.byId.has(id))
          .map(([id, weight]) => ({ listingId: id, ticker: tickerOf(now.byId.get(id)!), name: now.byId.get(id)!.name, weight }))
      : [],
    funds: d.listings.map((l) => ({ id: l.id, ticker: tickerOf(l), name: l.name })),
    rebalance,
    cash: now.cash,
  }
}

/** The orders a contribution of `amount` would place now, with the idle cash added [R12]; or why it cannot. */
export function previewContribution(d: AppData, amount: number): ContributionPreview {
  const fail = (error: string): ContributionPreview => ({ orders: [], leftover: 0, error })
  const s = effectiveSettings(d.settings)
  if (!planConfigured(s.plan)) return fail('Imposta prima il piano.')
  if (!(Number.isFinite(amount) && amount > 0)) return fail("L'importo deve essere maggiore di zero.")
  const now = portfolioNow(d)
  if (now.unreadable) return fail(`${UNREADABLE_MESSAGE} Nel Diario puoi annullare l'ultima operazione registrata.`)
  if (!d.quotes || !now.valuation) return fail('Prezzi non disponibili: il versamento si potrà confermare quando arrivano.')
  const missing = Object.keys(s.plan.targets)
    .filter((id) => {
      const l = now.byId.get(id)
      if (!l) return true
      try {
        return !(d.quotes!.quotes[l.yahoo]?.price > 0) || !(fxRate(l.currency, s.base, d.quotes!).rate > 0)
      } catch {
        return true
      }
    })
    .map((id) => (now.byId.has(id) ? tickerOf(now.byId.get(id)!) : id))
  if (missing.length) return fail(`Mancano i prezzi di ${missing.join(', ')}: il versamento si potrà confermare quando arrivano.`)
  try {
    const r = allocateContribution({
      amount,
      cash: Math.max(0, now.cash),
      plan: s.plan,
      valuation: now.valuation,
      quotes: d.quotes,
      listings: d.listings,
      base: s.base,
      preset: presetOf(s.presetId),
      profile: PROFILE,
    })
    return { orders: r.orders.map((o) => ({ ...o, ticker: tickerOf(now.byId.get(o.listingId)!) })), leftover: r.leftoverCash, error: null }
  } catch {
    return fail('Il versamento non si può calcolare: controlla i pesi del piano.')
  }
}

/**
 * The records of a confirmed contribution: the cash movement and one plan purchase per order, without a reason
 * (plan contributions carry none [R32]). When `amount` is this month's planned amount raised by the yearly increase,
 * the new amount joins the plan history [R14].
 */
export function contributionRecords(
  d: AppData,
  amount: number,
  p: ContributionPreview,
  makeId: (prefix: string) => string,
): { move: CashMove; trades: Trade[]; planChange?: PlanChange } {
  const s = effectiveSettings(d.settings)
  const date = localDate(d.now)
  const byId = new Map(d.listings.map((l) => [l.id, l]))
  const move: CashMove = { id: makeId('c'), date, amountBase: round2(amount), kind: 'contribution' }
  const trades: Trade[] = p.orders.map((o) => {
    const l = byId.get(o.listingId)!
    return {
      id: makeId('t'),
      date,
      listingId: o.listingId,
      side: 'BUY',
      qty: o.qty,
      price: d.quotes!.quotes[l.yahoo].price,
      currency: l.currency,
      fxToBase: fxRate(l.currency, s.base, d.quotes!).rate,
      costs: o.estCost,
      source: 'plan',
    }
  })
  const key = monthKey(d.now)
  const planned = s.plan ? plannedAmount(s.plan, key) : 0
  const last = d.planHistory?.at(-1)?.monthly ?? s.plan?.monthly
  const raised = s.plan && amount === planned && planned !== last
  return raised ? { move, trades, planChange: { month: key, monthly: planned } } : { move, trades }
}

/** The contribution reminder: a set-up plan, this month still pending, and no reminder shown yet this month [R29]. */
export function shouldRemind(d: AppData): boolean {
  const { plan } = effectiveSettings(d.settings)
  return planConfigured(plan) && monthStatus(d.moves, d.now) === 'pending' && d.reminderMonth !== monthKey(d.now)
}

export interface PlanForm {
  monthly: string
  increase: string
  /** Percent per listing id; empty strings are left out. */
  weights: Record<string, string>
  /** This month (YYYY-MM): a new amount or increase starts from here. */
  startMonth: string
  /** The saved plan and this month's planned amount, which the form shows as its amount. */
  current?: { plan: PlanSettings; planned: number }
}

/**
 * Turns the plan form into PlanSettings (weights as fractions summing to 1), or lists what is wrong. The amount in
 * the form is this month's amount: when it and the increase are unchanged the plan keeps its base amount and start
 * month; otherwise the plan starts again from this month with that amount, so the yearly increases do not stack [R14].
 */
export function checkPlanForm(f: PlanForm): { errors: string[]; plan: PlanSettings | null } {
  const errors: string[] = []
  const monthly = parseNumber(f.monthly)
  const increase = f.increase.trim() === '' ? 0 : parseNumber(f.increase)
  if (!(Number.isFinite(monthly) && monthly > 0)) errors.push("L'importo mensile deve essere maggiore di zero.")
  if (!(Number.isFinite(increase) && increase >= 0 && increase <= 50)) errors.push("L'aumento annuale deve essere tra 0% e 50%.")
  const weights = Object.entries(f.weights)
    .filter(([, w]) => w.trim() !== '')
    .map(([id, w]) => [id, parseNumber(w)] as const)
  const bad = weights.some(([, w]) => !(Number.isFinite(w) && w >= 0 && w <= 100))
  const used = weights.filter(([, w]) => w > 0)
  const sum = Math.round(used.reduce((a, [, w]) => a + w, 0) * 100) / 100
  if (bad) errors.push('Ogni peso deve essere un numero tra 0 e 100.')
  else if (used.length === 0) errors.push('Scegli almeno un fondo.')
  else if (Math.abs(sum - 100) > 0.001) errors.push(`I pesi devono sommare a 100% (ora ${sum}%).`)
  if (errors.length) return { errors, plan: null }
  const targets = Object.fromEntries(used.map(([id, w]) => [id, w / sum]))
  const c = f.current
  if (c && round2(monthly) === round2(c.planned) && increase === c.plan.yearlyIncreasePct) {
    return { errors: [], plan: { monthly: c.plan.monthly, targets, yearlyIncreasePct: increase, startMonth: c.plan.startMonth } }
  }
  return { errors: [], plan: { monthly: round2(monthly), targets, yearlyIncreasePct: increase, startMonth: f.startMonth } }
}
