import type { BrokerPreset, CatalogEntry, CountryProfile, Source } from './types'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** ISO 6166 check: 2 letters, 9 alphanumerics, 1 check digit (Luhn over letters mapped to 10-35). */
export function isinIsValid(isin: string): boolean {
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) return false
  const digits = [...isin].map((c) => parseInt(c, 36).toString()).join('')
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 === 0
}

type Obj = Record<string, unknown>

function fail(path: string, msg: string): never {
  throw new Error(`${path}: ${msg}`)
}

function obj(v: unknown, path: string): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(path, 'expected an object')
  return v as Obj
}

function str(o: Obj, key: string, path: string): string {
  const v = o[key]
  if (typeof v !== 'string' || v.trim() === '') fail(`${path}.${key}`, 'expected a non-empty string')
  return v
}

function num(o: Obj, key: string, path: string, min: number, max: number): number {
  const v = o[key]
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
    fail(`${path}.${key}`, `expected a number in [${min}, ${max}]`)
  }
  return v
}

function bool(o: Obj, key: string, path: string): boolean {
  const v = o[key]
  if (typeof v !== 'boolean') fail(`${path}.${key}`, 'expected a boolean')
  return v
}

function oneOf<T extends string>(o: Obj, key: string, path: string, allowed: readonly T[]): T {
  const v = str(o, key, path)
  if (!(allowed as readonly string[]).includes(v)) fail(`${path}.${key}`, `expected one of ${allowed.join(', ')}`)
  return v as T
}

function date(o: Obj, key: string, path: string): string {
  const v = str(o, key, path)
  if (!ISO_DATE.test(v)) fail(`${path}.${key}`, 'expected YYYY-MM-DD')
  return v
}

function sources(o: Obj, path: string): Source[] {
  const v = o.sources
  if (!Array.isArray(v) || v.length === 0) fail(`${path}.sources`, 'expected at least one source')
  return v.map((s, i) => {
    const p = `${path}.sources[${i}]`
    const so = obj(s, p)
    const url = str(so, 'url', p)
    if (!url.startsWith('https://')) fail(`${p}.url`, 'expected an https URL')
    return { url, accessed: date(so, 'accessed', p) }
  })
}

const ROLES = ['equity_global', 'equity_em', 'equity_ch', 'bond_chf', 'bond_global_chf_hedged', 'other'] as const

function catalogEntry(v: unknown, path: string): CatalogEntry {
  const o = obj(v, path)
  const isin = str(o, 'isin', path)
  if (!isinIsValid(isin)) fail(`${path}.isin`, `invalid ISIN ${isin}`)
  const exchange = str(o, 'exchange', path)
  const currency = str(o, 'currency', path)
  const id = str(o, 'id', path)
  if (id !== `${isin}:${exchange}:${currency}`) fail(`${path}.id`, 'expected isin:exchange:currency')
  return {
    id,
    isin,
    exchange,
    currency,
    yahoo: str(o, 'yahoo', path),
    historyYahoo: str(o, 'historyYahoo', path),
    historyCurrency: str(o, 'historyCurrency', path),
    name: str(o, 'name', path),
    issuer: str(o, 'issuer', path),
    role: oneOf(o, 'role', path, ROLES),
    breadth: oneOf(o, 'breadth', path, ['broad', 'narrow', 'single'] as const),
    index: str(o, 'index', path),
    domicile: str(o, 'domicile', path),
    ter: num(o, 'ter', path, 0, 0.05),
    distribution: oneOf(o, 'distribution', path, ['acc', 'dist'] as const),
    inception: date(o, 'inception', path),
    isNew: bool(o, 'isNew', path),
    holdings: str(o, 'holdings', path),
    sources: sources(o, path),
  }
}

/** Validates the catalog file; throws on any missing field, missing source, invalid ISIN or duplicate id. */
export function validateCatalog(entries: unknown): CatalogEntry[] {
  if (!Array.isArray(entries)) fail('catalog', 'expected an array')
  const out = entries.map((e, i) => catalogEntry(e, `catalog[${i}]`))
  const seen = new Set<string>()
  for (const e of out) {
    if (seen.has(e.id)) fail('catalog', `duplicate id ${e.id}`)
    seen.add(e.id)
  }
  return out
}

function brokerPreset(v: unknown, path: string): BrokerPreset {
  const o = obj(v, path)
  const c = obj(o.commission, `${path}.commission`)
  const cp = `${path}.commission`
  return {
    id: str(o, 'id', path),
    label: str(o, 'label', path),
    commission: { fixed: num(c, 'fixed', cp, 0, 1000), pct: num(c, 'pct', cp, 0, 0.1), min: num(c, 'min', cp, 0, 1000) },
    fxSpreadPct: num(o, 'fxSpreadPct', path, 0, 0.1),
    custodyPctYear: num(o, 'custodyPctYear', path, 0, 0.1),
    fractional: bool(o, 'fractional', path),
    foreignBroker: bool(o, 'foreignBroker', path),
    sources: sources(o, path),
  }
}

/** Validates a country profile file; throws on any missing field or missing source. */
export function validateProfile(p: unknown): CountryProfile {
  const o = obj(p, 'profile')
  if (o.id !== 'ch') fail('profile.id', "expected 'ch'")
  if (o.currency !== 'CHF') fail('profile.currency', "expected 'CHF'")
  const sd = obj(o.stampDuty, 'profile.stampDuty')
  const ww = obj(o.worldWeightOfHome, 'profile.worldWeightOfHome')
  if (!Array.isArray(o.brokers) || o.brokers.length === 0) fail('profile.brokers', 'expected at least one preset')
  if (!Array.isArray(o.notes)) fail('profile.notes', 'expected an array')
  const domicile = str(o, 'domicile', 'profile')
  if (!/^[A-Z]{2}$/.test(domicile)) fail('profile.domicile', 'expected an ISO 3166 alpha-2 code such as CH')
  return {
    id: 'ch',
    currency: 'CHF',
    domicile,
    stampDuty: {
      domestic: num(sd, 'domestic', 'profile.stampDuty', 0, 0.1),
      foreign: num(sd, 'foreign', 'profile.stampDuty', 0, 0.1),
      sources: sources(sd, 'profile.stampDuty'),
    },
    brokers: o.brokers.map((b, i) => brokerPreset(b, `profile.brokers[${i}]`)),
    benchmarkListingId: str(o, 'benchmarkListingId', 'profile'),
    worldWeightOfHome: { value: num(ww, 'value', 'profile.worldWeightOfHome', 0, 1), sources: sources(ww, 'profile.worldWeightOfHome') },
    notes: o.notes.map((n, i) => {
      const path = `profile.notes[${i}]`
      const no = obj(n, path)
      return { id: str(no, 'id', path), title: str(no, 'title', path), body: str(no, 'body', path), sources: sources(no, path) }
    }),
  }
}
