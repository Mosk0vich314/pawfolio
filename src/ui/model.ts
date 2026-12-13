// Pure builders that turn the stored data, quotes and histories into what the screens show (ruling R-20).
// Screens take these plain values as props, so they are tested with fixtures, without IndexedDB or fetch.
import { catMood, concentrationIssues } from '../domain/cat'
import type { Mood } from '../domain/cat'
import { isPossiblePanicSale } from '../domain/diary'
import { convertSeries, fxRate } from '../domain/fx'
import { commonWindow, toMonthly } from '../domain/history'
import { valueAt } from '../domain/money'
import { monthKey, monthStatus, plannedAmount, streak } from '../domain/plan'
import type { PlanSettings } from '../domain/plan'
import { cash, moneyIn, movers, positions, valuation } from '../domain/portfolio'
import type { CashMove, PricesAt, Trade, Valuation } from '../domain/portfolio'
import { mixMonthlyReturns, simulate } from '../domain/projection'
import type { ProjectionResult } from '../domain/projection'
import type { CatalogEntry, HistoryFile, QuotesFile, Series } from '../domain/types'
import type { CustomListing, PlanChange, Settings } from '../data/db'
import { isStale } from '../data/prices'
import { DEFAULT_SETTINGS } from './defaults'
import { downloadedLine, monthName, monthYear, ofDate } from './format'
import { presetOf } from './profile'

/** Everything the home and forecast screens are built from. */
export interface AppData {
  /** ISO instant. */
  now: string
  settings: Settings | null
  trades: Trade[]
  moves: CashMove[]
  listings: CatalogEntry[]
  /** Latest quotes, or the last known ones when the download failed; null when none were ever loaded. */
  quotes: QuotesFile | null
  /** Why the quotes could not be downloaded this time. */
  quotesProblem: 'offline' | 'no-prices' | null
  /** Daily histories by Yahoo symbol (a listing's `historyYahoo`). */
  histories: Record<string, HistoryFile>
  /** Daily FX closes by pair, e.g. 'USDCHF' = one USD in CHF. */
  fx: Record<string, Series>
  /** Symbols added by the user that have no quote yet, so no listing (ruling R-27). */
  pendingTickers?: string[]
  /** Changes of the plan amount and acted-on rebalances, kept in the history and the backup; no milestone reads them. */
  planHistory?: PlanChange[]
  rebalances?: string[]
  /** YYYY-MM of the last contribution reminder shown. */
  reminderMonth?: string | null
  /** ISO instant of the last gist sync. */
  lastSync?: string | null
}

export interface EffectiveSettings {
  base: string
  real: boolean
  inflation: number
  plan: PlanSettings | null
  presetId: string
  /** Projection horizon in years. */
  horizon: number
}

export interface Change {
  amount: number
  /** Over the value at the start of the period plus the money paid in since; null when that is not positive. */
  pct: number | null
}

export interface MoverRow {
  listingId: string
  ticker: string
  name: string
  impactBase: number
  /** Price change of the holding in the base currency over the period. */
  pct: number | null
  /** For a holding traded in another currency: the impact split into market and currency effect [R33]; else null. */
  split: { market: number; currency: number } | null
}

export interface CatView {
  mood: Mood
  image: string
  alt: string
  line: string
  detail?: string
}

export interface HomeView {
  /** "dicembre 2026" */
  monthLabel: string
  cat: CatView
  /** No trades and no cash movements yet. */
  empty: boolean
  /** The trades cannot be replayed (a sale sells more than was held on its date): no value can be computed. */
  unreadable: boolean
  priceProblem: 'offline' | 'no-prices' | null
  value: null | { base: string; total: number; month: Change | null; ytd: Change | null }
  pricesNote: string | null
  staleWarning: string | null
  movers: null | { month: MoverRow[]; day: MoverRow[] }
}

export type ForecastInput =
  | { kind: 'empty' }
  | { kind: 'unreadable' }
  | { kind: 'no-history'; missing: string[] }
  | { kind: 'too_short'; limiting: string[]; years: number }
  | {
      kind: 'ok'
      /** Monthly returns of the mix in the base currency, oldest first. */
      returns: number[]
      initial: number
      monthly: number
      /** Common history window; `limiting` holds tickers. */
      window: { start: string; years: number; limiting: string[] }
      /** Last date covered by every history. */
      historyEnd: string
      /** Worst compounded 12-month return of the mix. */
      worst12: number
      /** The chosen broker's yearly custody fee, taken off the projected value month by month. */
      custodyPctYear: number
      /** The plan's yearly raise of the monthly amount, as a fraction [R14]. */
      yearlyIncrease: number
      /** Index of the first simulated month (the next January) whose contribution is raised. */
      firstIncreaseMonth: number
    }

export type ProjectionState =
  | Exclude<ForecastInput, { kind: 'ok' }>
  | { kind: 'pending' }
  | { kind: 'failed' }
  | { kind: 'ready'; result: ProjectionResult; historyEnd: string; worst12: number }

export interface ProjectionOptions {
  years: number
  real: boolean
  inflation: number
  nPaths: number
  seed: number
}

const EMPTY_QUOTES: QuotesFile = { generatedAt: '', quotes: {} }
const RECENT_SALE_DAYS = 30
const DAY_MS = 86_400_000
/** Month counts of the months_6 and months_12 milestones (src/domain/cat.ts), announced on the cat card. */
const STREAK_GOALS = [6, 12]

const CAT_ALT: Record<Mood, string> = {
  proud: 'Il tuo gatto, fiero',
  waiting: 'Il tuo gatto, in attesa',
  thoughtful: 'Il tuo gatto, pensieroso',
  dozing: 'Il tuo gatto sonnecchia',
}

const catImage = (name: string) => `${import.meta.env.BASE_URL}cats/${name}.jpg`

export function effectiveSettings(s: Settings | null): EffectiveSettings {
  return {
    base: s?.base ?? DEFAULT_SETTINGS.base,
    real: s?.real ?? DEFAULT_SETTINGS.real,
    inflation: s?.inflation ?? DEFAULT_SETTINGS.inflation,
    plan: s?.plan ?? null,
    presetId: s?.presetId ?? DEFAULT_SETTINGS.presetId,
    horizon: s?.horizonYears ?? DEFAULT_SETTINGS.horizonYears,
  }
}

/** A plan is set up once it has a monthly amount and at least one fund. */
export function planConfigured(plan: PlanSettings | null): plan is PlanSettings {
  return !!plan && plan.monthly > 0 && Object.keys(plan.targets).length > 0
}

/** Prefix of the listing id of a ticker added by the user ('yahoo:NESN.SW'). */
export const CUSTOM_PREFIX = 'yahoo:'

/**
 * A ticker the user added outside the catalog (ruling R-27): a single stock, for the cat's concentration rule
 * [R31], traded and valued in `currency`, with its own Yahoo history. It has no verified facts, so no ISIN, TER or
 * sources; the empty domicile makes trades pay the foreign stamp duty rate (the higher one).
 */
export function customEntry(yahoo: string, currency: string): CatalogEntry {
  return {
    id: `${CUSTOM_PREFIX}${yahoo}`,
    isin: '',
    exchange: '',
    currency,
    yahoo,
    historyYahoo: yahoo,
    historyCurrency: currency,
    name: yahoo,
    issuer: '',
    role: 'other',
    breadth: 'single',
    index: '',
    domicile: '',
    ter: 0,
    distribution: 'acc',
    inception: '',
    isNew: false,
    holdings: 'Titolo aggiunto da te: una singola azione o un altro titolo fuori dal catalogo verificato.',
    sources: [],
  }
}

export const isCustom = (l: { id: string }) => l.id.startsWith(CUSTOM_PREFIX)

/**
 * The catalog plus the user's tickers that have a currency: from the quotes, or else from their own trades.
 * Tickers already in the catalog are skipped; the others stay pending until their first quote arrives.
 */
export function withCustomListings(
  catalog: CatalogEntry[],
  custom: CustomListing[],
  quotes: QuotesFile | null,
  trades: Trade[],
): { listings: CatalogEntry[]; pending: string[] } {
  const known = new Set(catalog.map((l) => l.yahoo))
  const listings = [...catalog]
  const pending: string[] = []
  for (const { yahoo } of custom) {
    if (known.has(yahoo)) continue
    known.add(yahoo)
    const currency = quotes?.quotes[yahoo]?.currency ?? trades.find((t) => t.listingId === `${CUSTOM_PREFIX}${yahoo}`)?.currency
    if (currency) listings.push(customEntry(yahoo, currency))
    else pending.push(yahoo)
  }
  return { listings, pending }
}

/** Short name of a listing: the Yahoo symbol without its exchange suffix ("VWRL"). */
export function tickerOf(l: { yahoo: string }): string {
  return l.yahoo.split('.')[0]
}

const unique = (xs: string[]) => [...new Set(xs)].sort()

/** Histories (by Yahoo symbol) and FX pairs to download: every traded or planned listing. */
export function neededData(d: Pick<AppData, 'settings' | 'trades' | 'listings'>): { histories: string[]; fxPairs: string[] } {
  const { base, plan } = effectiveSettings(d.settings)
  const ids = new Set([...d.trades.map((t) => t.listingId), ...Object.keys(plan?.targets ?? {})])
  const ls = d.listings.filter((l) => ids.has(l.id))
  return {
    histories: unique(ls.map((l) => l.historyYahoo)),
    fxPairs: unique(ls.flatMap((l) => [l.currency, l.historyCurrency]).filter((c) => c !== base).map((c) => `${c}${base}`)),
  }
}

/** FX series converting `from` into `to`, from the direct pair or the inverse of the reverse one. */
function fxSeries(fx: Record<string, Series>, from: string, to: string): Series | null {
  const direct = fx[`${from}${to}`]
  if (direct?.length) return direct
  const inverse = fx[`${to}${from}`]
  if (inverse?.length) return inverse.map(([d, v]) => [d, 1 / v])
  return null
}

/** A listing's daily history in the base currency, or null when the history or its FX series is missing. */
export function baseHistory(l: CatalogEntry, d: AppData, base: string): Series | null {
  const closes = d.histories[l.historyYahoo]?.closes
  if (!Array.isArray(closes) || closes.length === 0) return null
  if (l.historyCurrency === base) return closes
  const fx = fxSeries(d.fx, l.historyCurrency, base)
  return fx ? convertSeries(closes, fx) : null
}

/**
 * Positions, cash and valuation now (with the last known quotes); null valuation without quotes or with bad trades,
 * flagged `unreadable` when the trades cannot be replayed.
 */
export function portfolioNow(d: AppData): {
  byId: Map<string, CatalogEntry>
  positions: Map<string, { qty: number; costBase: number }>
  cash: number
  valuation: Valuation | null
  unreadable: boolean
} {
  const { base } = effectiveSettings(d.settings)
  const byId = new Map(d.listings.map((l) => [l.id, l]))
  const pos = knownPositions(d.trades, byId)
  const c = cash(d.trades, d.moves)
  return {
    byId,
    positions: pos ?? new Map(),
    cash: c,
    valuation: d.quotes && pos ? valuation(pos, d.quotes, d.listings, base, c) : null,
    unreadable: pos === null,
  }
}

/** Why nothing can be computed when the trades cannot be replayed; points to the export and to the diary's undo. */
export const UNREADABLE_MESSAGE =
  "Dati del portafoglio non leggibili: un'operazione vende più quote di quante ne possedevi alla sua data, quindi valore, piano e proiezione non si possono calcolare."

/** Open positions on listings the app knows; unknown listings (no catalog entry) are left out instead of failing. */
function knownPositions(trades: Trade[], byId: Map<string, CatalogEntry>): Map<string, { qty: number; costBase: number }> | null {
  try {
    return new Map([...positions(trades)].filter(([id]) => byId.has(id)))
  } catch {
    return null
  }
}

/** Positions that have a usable quote and FX rate now. */
function quoted(pos: Map<string, { qty: number; costBase: number }>, byId: Map<string, CatalogEntry>, q: QuotesFile, base: string) {
  return new Map(
    [...pos].filter(([id]) => {
      const l = byId.get(id)!
      const price = q.quotes[l.yahoo]?.price
      if (!(Number.isFinite(price) && price > 0)) return false
      try {
        return Number.isFinite(fxRate(l.currency, base, q).rate)
      } catch {
        return false
      }
    }),
  )
}

/** Today's prices and rates; NaN when a quote or FX pair is missing. */
function pricesNow(q: QuotesFile, byId: Map<string, CatalogEntry>, base: string): PricesAt {
  return {
    price: (id) => q.quotes[byId.get(id)!.yahoo]?.price ?? NaN,
    fx: (c) => {
      try {
        return fxRate(c, base, q).rate
      } catch {
        return NaN
      }
    },
  }
}

/**
 * Previous close of each price and rate; NaN when it is unknown, so the holding is left out of the day's movers
 * instead of showing no change. The FX pair is the one fxRate uses (direct when its price is usable, else inverse).
 */
function pricesPrevClose(q: QuotesFile, byId: Map<string, CatalogEntry>, base: string): PricesAt {
  const usable = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
  const prev = (sym: string) => {
    const p = q.quotes[sym]?.prevClose
    return usable(p) ? p : NaN
  }
  return {
    price: (id) => prev(byId.get(id)!.yahoo),
    fx: (c) => {
      if (c === base) return 1
      const direct = q.quotes[`${c}${base}=X`]
      if (direct && usable(direct.price)) return prev(`${c}${base}=X`)
      return 1 / prev(`${base}${c}=X`)
    },
  }
}

/**
 * Prices and rates at the close of `date` (YYYY-MM-DD, may be a day past the month end such as 2026-11-31). The
 * price in the trading currency is today's price moved back by the history's change in the base currency, so a
 * history taken from another listing of the same fund (another exchange or currency) still gives the right change.
 * Unknown values are NaN.
 */
function pricesAtDate(date: string, now: PricesAt, d: AppData, byId: Map<string, CatalogEntry>, base: string): PricesAt {
  const fxAt = (c: string) => {
    if (c === base) return 1
    const s = fxSeries(d.fx, c, base)
    return (s && valueAt(s, date)) ?? NaN
  }
  return {
    price: (id) => {
      const l = byId.get(id)!
      const h = baseHistory(l, d, base)
      const then = h && valueAt(h, date)
      if (!h || then === null || then === undefined) return NaN
      const last = h[h.length - 1][1]
      return now.price(id) * (now.fx(l.currency) / fxAt(l.currency)) * (then / last)
    },
    fx: fxAt,
  }
}

function moverRows(
  pos: Map<string, { qty: number; costBase: number }>,
  byId: Map<string, CatalogEntry>,
  now: PricesAt,
  start: PricesAt,
  base: string,
): MoverRow[] {
  const known = new Map(
    [...pos].filter(([id]) => {
      const c = byId.get(id)!.currency
      return Number.isFinite(start.price(id)) && Number.isFinite(c === base ? 1 : start.fx(c))
    }),
  )
  return movers(known, [...byId.values()], now, start, base).map((m) => {
    const l = byId.get(m.listingId)!
    const valueNow = known.get(m.listingId)!.qty * now.price(m.listingId) * (l.currency === base ? 1 : now.fx(l.currency))
    const before = valueNow - m.impactBase
    return {
      listingId: m.listingId,
      ticker: tickerOf(l),
      name: l.name,
      impactBase: m.impactBase,
      pct: before > 0 ? m.impactBase / before : null,
      split: l.currency === base ? null : { market: m.marketBase, currency: m.currencyBase },
    }
  })
}

/**
 * Change of the whole portfolio over a period: today's value minus the value at the start of the period minus the
 * money paid in since (withdrawals count negative), so contributions are not counted as gains and trading costs and
 * custody fees are. Null when a holding at the start cannot be priced.
 */
function periodChange(
  d: AppData,
  inPeriod: (date: string) => boolean,
  start: PricesAt,
  nowTotal: number,
  byId: Map<string, CatalogEntry>,
  base: string,
): Change | null {
  const tradesBefore = d.trades.filter((t) => !inPeriod(t.date))
  const movesBefore = d.moves.filter((m) => !inPeriod(m.date))
  const pos = knownPositions(tradesBefore, byId)
  if (!pos) return null
  let startValue = cash(tradesBefore, movesBefore)
  for (const [id, p] of pos) {
    const c = byId.get(id)!.currency
    const v = p.qty * start.price(id) * (c === base ? 1 : start.fx(c))
    if (!Number.isFinite(v)) return null
    startValue += v
  }
  const flows = d.moves
    .filter((m) => inPeriod(m.date))
    .reduce((s, m) => s + (moneyIn(m) ? m.amountBase : m.kind === 'withdrawal' ? -m.amountBase : 0), 0)
  const amount = nowTotal - startValue - flows
  const invested = startValue + flows
  return { amount, pct: invested > 0 ? amount / invested : null }
}

function streakLine(moves: CashMove[], now: string): string {
  const { months, paused } = streak(moves, now)
  const count = `${months} ${months === 1 ? 'mese' : 'mesi'} di piano`
  if (paused) return `${count}, ora in pausa: puoi recuperare il versamento quando vuoi.`
  const next = STREAK_GOALS.find((g) => g > months)
  return next ? `${count}. Prossimo traguardo: ${next} mesi.` : `${count}.`
}

function catView(d: AppData, val: Valuation | null, byId: Map<string, CatalogEntry>, base: string): CatView {
  if (d.trades.length === 0 && d.moves.length === 0) {
    // Ruling R-22: no portfolio yet, the cat dozes and the card invites the first contribution.
    return {
      mood: 'dozing',
      image: catImage('empty-no-portfolio'),
      alt: CAT_ALT.dozing,
      line: "Il gatto sonnecchia: non c'è ancora niente da fare.",
      detail: 'Fai il primo versamento per iniziare il piano.',
    }
  }
  const issues = val ? concentrationIssues(val, byId) : []
  const nowMs = Date.parse(d.now)
  const panicSale = d.trades.some((t) => {
    if (t.side !== 'SELL') return false
    const age = (nowMs - Date.parse(t.date.length === 10 ? `${t.date}T12:00:00Z` : t.date)) / DAY_MS
    if (!(age >= 0 && age <= RECENT_SALE_DAYS)) return false
    const l = byId.get(t.listingId)
    const series = l && baseHistory(l, d, base)
    return !!series && isPossiblePanicSale(t, series)
  })
  const mood = catMood({ monthStatus: monthStatus(d.moves, d.now), issues, recentPanicSale: panicSale, hasPortfolio: true })
  const month = monthName(d.now)
  const view = (line: string, detail?: string): CatView => ({ mood, image: catImage(`mood-${mood}`), alt: CAT_ALT[mood], line, detail })
  if (mood === 'thoughtful') {
    if (panicSale) return view('Hai venduto dopo un calo.', 'Nel diario puoi scrivere perché: rileggerlo aiuta a decidere con calma.')
    const names = issues.map((i) => tickerOf(byId.get(i.slice(i.indexOf(':') + 1))!)).join(', ')
    return view('Una parte del portafoglio pesa molto.', `Il peso di ${names} è alto: diversificare protegge da un singolo crollo.`)
  }
  if (mood === 'waiting') return view(`Il versamento di ${month} ti aspetta.`, streakLine(d.moves, d.now))
  return view(`Il versamento di ${month} è fatto.`, streakLine(d.moves, d.now))
}

function staleWarning(q: QuotesFile, val: Valuation, byId: Map<string, CatalogEntry>, now: string): string | null {
  const latest = Object.values(q.quotes)
    .map((x) => x.asOf)
    .filter(Boolean)
    .sort()
    .pop()
  if (!latest) return 'Prezzi non aggiornati.'
  if (isStale(latest, now)) return `Prezzi non aggiornati: gli ultimi sono ${ofDate(latest)}.`
  const stale = val.items.filter((i) => i.stale).map((i) => tickerOf(byId.get(i.listingId)!))
  return stale.length ? `Prezzi non aggiornati per ${stale.join(', ')}: si usa l'ultimo prezzo disponibile.` : null
}

function previousMonthEnd(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return m === 1 ? `${y - 1}-12-31` : `${y}-${String(m - 1).padStart(2, '0')}-31`
}

export function buildHome(d: AppData): HomeView {
  const { base } = effectiveSettings(d.settings)
  const byId = new Map(d.listings.map((l) => [l.id, l]))
  const empty = d.trades.length === 0 && d.moves.length === 0
  const pos = knownPositions(d.trades, byId)
  const val = d.quotes && pos ? valuation(pos, d.quotes, d.listings, base, cash(d.trades, d.moves)) : null

  const home: HomeView = {
    monthLabel: monthYear(d.now),
    cat: catView(d, val, byId, base),
    empty,
    unreadable: pos === null,
    priceProblem: d.quotesProblem,
    value: null,
    pricesNote: d.quotes ? downloadedLine(d.quotes.generatedAt, d.now) : null,
    staleWarning: null,
    movers: null,
  }
  if (!d.quotes || !val || !pos || empty) return home

  const thisMonth = monthKey(d.now)
  const now = pricesNow(d.quotes, byId, base)
  const monthStart = pricesAtDate(previousMonthEnd(thisMonth), now, d, byId, base)
  const yearStart = pricesAtDate(`${Number(thisMonth.slice(0, 4)) - 1}-12-31`, now, d, byId, base)
  const priced = quoted(pos, byId, d.quotes, base)

  home.value = {
    base,
    total: val.total,
    month: periodChange(d, (date) => monthKey(date) === thisMonth, monthStart, val.total, byId, base),
    ytd: periodChange(d, (date) => monthKey(date).slice(0, 4) === thisMonth.slice(0, 4), yearStart, val.total, byId, base),
  }
  home.staleWarning = staleWarning(d.quotes, val, byId, d.now)
  home.movers = {
    month: moverRows(priced, byId, now, monthStart, base),
    day: moverRows(priced, byId, now, pricesPrevClose(d.quotes, byId, base), base),
  }
  return home
}

/** Worst compounded return over 12 consecutive months. */
function worstTwelveMonths(returns: number[]): number {
  let worst = Infinity
  for (let i = 0; i + 12 <= returns.length; i++) {
    let g = 1
    for (let k = 0; k < 12; k++) g *= 1 + returns[i + k]
    worst = Math.min(worst, g - 1)
  }
  return worst
}

/**
 * What to project: the current mix (holdings by value, cash left out of the weights) or, before the first purchase,
 * the plan's target weights; the current value (cash included) as the start and the plan's monthly amount.
 */
export function buildForecastInput(d: AppData): ForecastInput {
  const { base, plan, presetId } = effectiveSettings(d.settings)
  const byId = new Map(d.listings.map((l) => [l.id, l]))
  const known = knownPositions(d.trades, byId)
  if (!known) return { kind: 'unreadable' }
  const pos = known
  const val = valuation(pos, d.quotes ?? EMPTY_QUOTES, d.listings, base, cash(d.trades, d.moves))

  let weights: Record<string, number> = Object.fromEntries(val.items.filter((i) => i.valueBase > 0).map((i) => [i.listingId, i.valueBase]))
  if (Object.keys(weights).length === 0) weights = Object.fromEntries(Object.entries(plan?.targets ?? {}).filter(([id, w]) => byId.has(id) && w > 0))
  const initial = Math.max(0, val.total)
  // This month's amount, after the yearly increases so far; simulate raises it again every January [R14].
  const thisMonth = monthKey(d.now)
  const monthly = plan ? plannedAmount(plan, thisMonth) : 0
  if (Object.keys(weights).length === 0 || (initial <= 0 && monthly <= 0)) return { kind: 'empty' }

  const monthlyBase: Record<string, Series> = {}
  const missing: string[] = []
  for (const id of Object.keys(weights)) {
    const l = byId.get(id)!
    const h = baseHistory(l, d, base)
    if (h) monthlyBase[id] = toMonthly(h)
    else missing.push(tickerOf(l))
  }
  if (missing.length) return { kind: 'no-history', missing: missing.sort() }

  const w = commonWindow(monthlyBase)
  const limiting = w.limiting.map((id) => tickerOf(byId.get(id)!))
  // Disjoint histories give a negative window: as short as it gets.
  if (!(w.years >= 10)) return { kind: 'too_short', limiting, years: w.years }
  const returns = mixMonthlyReturns(monthlyBase, weights)
  if (returns.length < 12) return { kind: 'too_short', limiting, years: w.years }

  const historyEnd = Object.values(monthlyBase)
    .map((s) => s[s.length - 1][0])
    .sort()[0]
  return {
    kind: 'ok',
    returns,
    initial,
    monthly,
    window: { ...w, limiting },
    historyEnd,
    worst12: worstTwelveMonths(returns),
    custodyPctYear: presetOf(presetId).custodyPctYear,
    yearlyIncrease: plan ? plan.yearlyIncreasePct / 100 : 0,
    // Simulated month 0 is next month, so the next January is (12 - this month's number) months away, mod 12.
    firstIncreaseMonth: (12 - Number(thisMonth.slice(5, 7))) % 12,
  }
}

export function runProjection(input: Extract<ForecastInput, { kind: 'ok' }>, o: ProjectionOptions): ProjectionState {
  try {
    const result = simulate({
      initial: input.initial,
      monthly: input.monthly,
      years: o.years,
      returns: input.returns,
      nPaths: o.nPaths,
      seed: o.seed,
      inflation: o.inflation,
      real: o.real,
      window: input.window,
      custodyPctYear: input.custodyPctYear,
      yearlyIncrease: input.yearlyIncrease,
      firstIncreaseMonth: input.firstIncreaseMonth,
    })
    return { kind: 'ready', result, historyEnd: input.historyEnd, worst12: input.worst12 }
  } catch {
    return { kind: 'failed' }
  }
}
