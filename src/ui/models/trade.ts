// Checks and costs of a manual trade before it is confirmed (ruling R-29), and the note shown when a sale follows a
// fall [R30]. Pure: tested with fixtures.
import { tradeCost } from '../../domain/costs'
import type { CostBreakdown } from '../../domain/costs'
import { isPossiblePanicSale } from '../../domain/diary'
import { worstDrawdown } from '../../domain/history'
import { formatMoney, round2 } from '../../domain/money'
import type { Trade } from '../../domain/portfolio'
import type { BrokerPreset, CatalogEntry, CountryProfile, Series } from '../../domain/types'
import { parseNumber, quantity, shortDate, signedPct } from '../format'
import { months } from './fund'

export interface TradeContext {
  entry: CatalogEntry
  side: 'BUY' | 'SELL'
  base: string
  /** Today's rate from the trading currency to the base currency; null when unknown. */
  fxToBase: number | null
  /** Cash available, in the base currency. */
  cash: number
  /** Quantity held now. */
  held: number
  /** Every recorded trade: a sale is checked against what was held on its date, and against the later sales. */
  trades: Trade[]
  preset: BrokerPreset
  profile: CountryProfile
  /** YYYY-MM-DD, Zurich. */
  today: string
}

export interface TradeInput {
  date: string
  qty: string
  price: string
}

export interface CheckedTrade {
  date: string
  qty: number
  price: number
  fxToBase: number
  /** Value traded in the base currency, before costs. */
  amountBase: number
  costs: CostBreakdown
  /** Paid for a buy (amount plus costs), received for a sale (amount minus costs). */
  totalBase: number
}

const QTY_EPSILON = 1e-9
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function validDate(s: string): boolean {
  if (!ISO_DATE.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/**
 * Replays the listing's trades with a sale of `qty` on `date` added after the trades of that day: what was held just
 * before it, and the first sale that would sell more than was held: this one (`later` null) or a later one.
 */
function replaySale(trades: Trade[], listingId: string, date: string, qty: number): { heldThen: number; fails: boolean; later: Trade | null } {
  const sale = { date, listingId, side: 'SELL', qty } as Trade
  const ordered = [...trades.filter((t) => t.listingId === listingId), sale]
    .map((t, i) => ({ t, i }))
    .sort((a, b) => a.t.date.slice(0, 10).localeCompare(b.t.date.slice(0, 10)) || a.i - b.i)
  let held = 0
  let heldThen = 0
  for (const { t } of ordered) {
    if (t === sale) heldThen = held
    if (t.side === 'BUY') {
      held += t.qty
      continue
    }
    if (t.qty > held + QTY_EPSILON) return { heldThen, fails: true, later: t === sale ? null : t }
    held = Math.max(0, held - t.qty)
  }
  return { heldThen, fails: false, later: null }
}

/** Validates the inputs (Italian messages) and, when they are fine, computes the amounts and costs. */
export function checkTrade(input: TradeInput, ctx: TradeContext): { errors: string[]; ok: CheckedTrade | null } {
  const errors: string[] = []
  const money = (v: number) => formatMoney(v, ctx.base)
  if (!validDate(input.date)) errors.push('Inserisci una data valida.')
  else if (input.date > ctx.today) errors.push('La data non può essere nel futuro.')
  const qty = parseNumber(input.qty)
  const price = parseNumber(input.price)
  if (!(Number.isFinite(qty) && qty > 0)) errors.push('La quantità deve essere un numero maggiore di zero.')
  else if (ctx.side === 'BUY' && !ctx.preset.fractional && !Number.isInteger(qty)) {
    errors.push('Con questo broker si comprano solo quote intere.')
  } else if (ctx.side === 'SELL' && qty > ctx.held + QTY_EPSILON) {
    errors.push(`Ne possiedi solo ${quantity(ctx.held)}: non puoi venderne di più.`)
  } else if (ctx.side === 'SELL' && validDate(input.date)) {
    // A back-dated sale must fit what was held on its date and leave enough for the sales after it.
    const r = replaySale(ctx.trades, ctx.entry.id, input.date, qty)
    if (r.fails && !r.later) {
      errors.push(`Il ${shortDate(input.date)} ne possedevi solo ${quantity(r.heldThen)}: non puoi venderne di più.`)
    } else if (r.later) {
      errors.push(
        `Con questa vendita, quella del ${shortDate(r.later.date.slice(0, 10))} venderebbe più quote di quante ne possedevi: riduci la quantità o cambia la data.`,
      )
    }
  }
  if (!(Number.isFinite(price) && price > 0)) errors.push('Il prezzo deve essere un numero maggiore di zero.')
  const fx = ctx.fxToBase
  if (!(fx !== null && Number.isFinite(fx) && fx > 0)) {
    errors.push(`Manca il cambio da ${ctx.entry.currency} a ${ctx.base}: riprova quando i prezzi sono aggiornati.`)
  }
  if (errors.length || fx === null) return { errors, ok: null }

  const amountBase = round2(qty * price * fx)
  const costs = tradeCost({
    amountBase,
    tradeCurrency: ctx.entry.currency,
    baseCurrency: ctx.base,
    domicile: ctx.entry.domicile,
    preset: ctx.preset,
    profile: ctx.profile,
  })
  const totalBase = round2(ctx.side === 'BUY' ? amountBase + costs.total : amountBase - costs.total)
  if (ctx.side === 'BUY' && totalBase > round2(ctx.cash) + 0.005) {
    return { errors: [`Liquidità insufficiente: servono ${money(totalBase)}, ne hai ${money(Math.max(0, ctx.cash))}. Puoi versare in cassa dal Piano.`], ok: null }
  }
  return { errors: [], ok: { date: input.date, qty, price, fxToBase: fx, amountBase, costs, totalBase } }
}

/** The trade to store. Manual trades carry the user's reason; trades opened from the plan's rebalance are 'plan'. */
export function makeTrade(c: CheckedTrade, ctx: TradeContext, reason: string, source: Trade['source'], id: string): Trade {
  return {
    id,
    date: c.date,
    listingId: ctx.entry.id,
    side: ctx.side,
    qty: c.qty,
    price: c.price,
    currency: ctx.entry.currency,
    fxToBase: c.fxToBase,
    costs: c.costs,
    source,
    reason: reason.trim(),
  }
}

/**
 * For a sale after a fall of more than 10% in the four weeks before its date [R30]: the worst fall in the history
 * of the fund's own series (in the base currency) and how long it took to recover. Null otherwise.
 */
export function fallNote(series: Series | null, date: string, ctx: TradeContext): string[] | null {
  if (!series || ctx.side !== 'SELL') return null
  const probe = { side: 'SELL', date } as Trade
  if (!isPossiblePanicSale(probe, series)) return null
  const what = ctx.entry.id.startsWith('yahoo:') ? 'di questo titolo' : 'di questo fondo'
  const lines = ['Il prezzo è sceso di oltre il 10% nelle quattro settimane prima di questa data. Prima di vendere, guarda i cali passati.']
  const dd = worstDrawdown(series)
  if (dd) {
    const fall = `Il calo peggiore nella storia ${what}, in ${ctx.base}, è stato del ${signedPct(dd.fall)} (dal ${shortDate(dd.peak)} al ${shortDate(dd.trough)})`
    lines.push(dd.recovery === null ? `${fall}: non è ancora stato recuperato.` : `${fall}: è stato recuperato in ${months(dd.recoveryMonths ?? 0)}.`)
  }
  return lines
}
