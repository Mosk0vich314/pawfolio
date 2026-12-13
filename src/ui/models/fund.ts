// What the catalog screen and its fund cards show (R1-R7, R34, R38), built from the catalog entry, the data and the
// country profile. Pure: tested with fixtures.
import { terCostOverHorizon } from '../../domain/costs'
import { worstDrawdown } from '../../domain/history'
import type { CatalogEntry, CountryProfile, Role, Source } from '../../domain/types'
import { DEFAULT_SETTINGS } from '../defaults'
import { percent, roundedAmount, shortDate, shortMoney, signedPct } from '../format'
import { baseHistory, effectiveSettings, isCustom, planConfigured, portfolioNow, tickerOf } from '../model'
import type { AppData } from '../model'
import { PROFILE } from '../profile'

/** Amount invested once for the TER example when there is no plan yet. */
const TER_EXAMPLE_INITIAL = 10_000

const COUNTRY: Record<string, string> = { IE: 'Irlanda', CH: 'Svizzera', LU: 'Lussemburgo' }

export type HistoryView =
  | { state: 'loading' }
  | { state: 'missing' }
  | {
      state: 'ok'
      since: string
      /** Sentence on the worst fall, or that the series never fell. */
      worst: string
      recovery: string | null
      basis: string
    }

export interface FundCardView {
  id: string
  ticker: string
  name: string
  isNew: boolean
  custom: boolean
  holdings: string
  ter: string | null
  terCost: string | null
  domicile: { title: string; note: { title: string; body: string } | null } | null
  currency: string
  exposure: string
  history: HistoryView
  sources: Source[]
  /** Quantity held now; 0 when not held. */
  held: number
}

export interface HoldingRow {
  listingId: string
  ticker: string
  name: string
  qty: number
  /** Value in the base currency, null without a usable price. */
  value: number | null
}

export interface CatalogView {
  holdings: HoldingRow[]
  groups: { role: Role; title: string; cards: FundCardView[] }[]
  /** Symbols added by the user still waiting for their first prices. */
  pending: string[]
}

const ROLE_TITLES: [Role, string][] = [
  ['equity_global', 'Azioni di tutto il mondo'],
  ['equity_em', 'Azioni dei paesi emergenti'],
  ['equity_ch', 'Azioni svizzere'],
  ['bond_chf', 'Obbligazioni in franchi'],
  ['bond_global_chf_hedged', 'Obbligazioni globali coperte in franchi'],
  ['other', 'Titoli aggiunti da te'],
]

/** Currency exposure by role [R34]: the trading currency of a line says nothing about it. */
function exposure(e: CatalogEntry, base: string): string {
  switch (e.role) {
    case 'equity_global':
    case 'equity_em':
      return "Esposizione valutaria: le valute dei paesi delle aziende nel fondo, qualunque sia la valuta in cui lo compri; non è una classe coperta in franchi."
    case 'equity_ch':
      return 'Esposizione valutaria: franco svizzero, perché il fondo tiene azioni svizzere quotate in franchi.'
    case 'bond_chf':
      return 'Esposizione valutaria: franco svizzero, perché il fondo tiene obbligazioni in franchi.'
    case 'bond_global_chf_hedged':
      return 'Esposizione valutaria: obbligazioni di molti paesi in una classe coperta in franchi, che neutralizza gran parte delle oscillazioni dei cambi.'
    case 'other':
      return e.currency === base
        ? `Quotato in ${base}: il valore segue il prezzo del titolo.`
        : `Quotato in ${e.currency}: il valore in ${base} segue anche il cambio.`
  }
}

function historyView(e: CatalogEntry, d: AppData, base: string, loading: boolean): HistoryView {
  const series = baseHistory(e, d, base)
  if (!series) return loading ? { state: 'loading' } : { state: 'missing' }
  const other = e.historyYahoo !== e.yahoo ? `, dalla quotazione ${e.historyYahoo} dello stesso fondo` : ''
  const dd = worstDrawdown(series)
  const what = isCustom(e) ? 'di questo titolo' : 'di questo fondo'
  return {
    state: 'ok',
    since: `Storico dal ${shortDate(series[0][0])}${other}`,
    worst: dd
      ? `Calo peggiore nella storia ${what}, in ${base}: ${signedPct(dd.fall)}, dal ${shortDate(dd.peak)} al ${shortDate(dd.trough)}.`
      : `Nessun calo nella storia ${what}.`,
    recovery: !dd
      ? null
      : dd.recovery === null
        ? 'Non ancora recuperato.'
        : `Recuperato in ${months(dd.recoveryMonths ?? 0)}, il ${shortDate(dd.recovery)}.`,
    basis: `Base: prezzi di chiusura con i dividendi reinvestiti, convertiti in ${base}.`,
  }
}

/** "5 mesi", "1 mese", "meno di un mese". */
export function months(n: number): string {
  if (n <= 0) return 'meno di un mese'
  return n === 1 ? '1 mese' : `${n} mesi`
}

/** The card of one fund (or of a ticker added by the user). */
export function buildFundCard(e: CatalogEntry, d: AppData, o: { loading: boolean; profile?: CountryProfile }): FundCardView {
  const profile = o.profile ?? PROFILE
  const s = effectiveSettings(d.settings)
  const custom = isCustom(e)
  const held = portfolioNow(d).positions.get(e.id)?.qty ?? 0

  let terCost: string | null = null
  if (!custom) {
    const plan = planConfigured(s.plan) ? s.plan : null
    const cost = terCostOverHorizon({
      monthly: plan?.monthly ?? 0,
      initial: plan ? 0 : TER_EXAMPLE_INITIAL,
      years: s.horizon,
      grossReturn: DEFAULT_SETTINGS.terGrossReturn,
      ter: e.ter,
    })
    const lead = plan
      ? `Con il piano di ${shortMoney(plan.monthly, s.base)} al mese tutto in questo fondo`
      : `Su ${shortMoney(TER_EXAMPLE_INITIAL, s.base)} investiti oggi`
    terCost = `${lead}, in ${s.horizon} anni il TER costerebbe circa ${s.base} ${roundedAmount(cost, 10)}, con un rendimento lordo ipotizzato del ${percent(DEFAULT_SETTINGS.terGrossReturn)} l'anno.`
  }

  const note = profile.notes.find((n) => n.id === `domicile-${e.domicile.toLowerCase()}`)
  return {
    id: e.id,
    ticker: tickerOf(e),
    name: e.name,
    isNew: e.isNew,
    custom,
    holdings: e.holdings,
    ter: custom ? null : `TER ${percent(e.ter, 2)} l'anno`,
    terCost,
    domicile: custom
      ? null
      : { title: `Domicilio: ${COUNTRY[e.domicile] ?? e.domicile}`, note: note ? { title: note.title, body: note.body } : null },
    currency: custom ? `Si compra in ${e.currency}.` : `Si compra in ${e.currency} alla borsa ${e.exchange}.`,
    exposure: exposure(e, s.base),
    history: historyView(e, d, s.base, o.loading),
    sources: e.sources,
    held,
  }
}

/** The catalog screen: what is held, then every fund by role, the user's tickers last. */
export function buildCatalog(d: AppData, o: { loading: boolean }): CatalogView {
  const now = portfolioNow(d)
  const valueOf = new Map(now.valuation?.items.filter((i) => i.asOf !== '').map((i) => [i.listingId, i.valueBase]) ?? [])
  const holdings = [...now.positions].map(([id, p]) => {
    const l = now.byId.get(id)!
    return { listingId: id, ticker: tickerOf(l), name: l.name, qty: p.qty, value: valueOf.get(id) ?? null }
  })
  const groups = ROLE_TITLES.map(([role, title]) => ({
    role,
    title,
    cards: d.listings.filter((l) => l.role === role).map((l) => buildFundCard(l, d, o)),
  })).filter((g) => g.cards.length > 0)
  return { holdings, groups, pending: d.pendingTickers ?? [] }
}
