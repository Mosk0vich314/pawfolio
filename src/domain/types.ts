// Shared domain types. Rates and costs are fractions (0.0014 = 0.14%); dates are ISO YYYY-MM-DD.

export type Source = { url: string; accessed: string }

/** Dated values `[ISO date, value]`, ascending by date. */
export type Series = Array<[string, number]>

export type Role =
  | 'equity_global'
  | 'equity_em'
  | 'equity_ch'
  | 'bond_chf'
  | 'bond_global_chf_hedged'
  | 'other'

/** One tradable line of a fund: the same ISIN can trade on several exchanges and currencies. */
export interface Listing {
  /** `${isin}:${exchange}:${currency}` */
  id: string
  isin: string
  exchange: string
  /** Trading currency of this line, not the fund's base currency. */
  currency: string
  yahoo: string
  /** Oldest Yahoo listing of the same ISIN, used for price history; may equal `yahoo`. */
  historyYahoo: string
  historyCurrency: string
}

export interface CatalogEntry extends Listing {
  name: string
  issuer: string
  role: Role
  breadth: 'broad' | 'narrow' | 'single'
  index: string
  /** ISO 3166 alpha-2 country code, e.g. 'IE', 'CH'. */
  domicile: string
  ter: number
  distribution: 'acc' | 'dist'
  /** Share class launch date. */
  inception: string
  isNew: boolean
  /** Italian one-liner on what the fund holds. */
  holdings: string
  sources: Source[]
}

export interface BrokerPreset {
  id: string
  label: string
  /** Per trade: max(min, fixed + pct x amount), in the profile currency. */
  commission: { fixed: number; pct: number; min: number }
  /** Charged on the traded amount when the trading currency differs from the base currency. */
  fxSpreadPct: number
  custodyPctYear: number
  fractional: boolean
  foreignBroker: boolean
  sources: Source[]
}

export interface Quote {
  price: number
  prevClose: number | null
  currency: string
  asOf: string
  stale: boolean
}

export interface QuotesFile {
  generatedAt: string
  quotes: Record<string, Quote>
}

export interface HistoryFile {
  yahoo: string
  currency: string
  adjusted: true
  closes: Array<[string, number]>
}

export interface CountryProfile {
  id: 'ch'
  currency: 'CHF'
  /** ISO 3166 alpha-2 code of the profile's country: funds domiciled there pay the domestic stamp duty rate. */
  domicile: string
  /** Stamp duty per party on each trade through a domestic securities dealer. */
  stampDuty: { domestic: number; foreign: number; sources: Source[] }
  brokers: BrokerPreset[]
  benchmarkListingId: string
  /** Home country's weight in a global equity index. */
  worldWeightOfHome: { value: number; sources: Source[] }
  notes: { id: string; title: string; body: string; sources: Source[] }[]
}
