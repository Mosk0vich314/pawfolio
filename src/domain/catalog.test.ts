import catalogJson from '../../catalog/ch.json'
import profileJson from '../../profiles/ch.json'
import tickersJson from '../../data/tickers.json'
import { isinIsValid, validateCatalog, validateProfile } from './catalog'

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T

describe('isinIsValid', () => {
  it('accepts a valid ISIN and rejects a wrong check digit', () => {
    expect(isinIsValid('IE00B3RBWM25')).toBe(true)
    expect(isinIsValid('IE00B3RBWM26')).toBe(false)
  })

  it('accepts a Swiss ISIN and rejects malformed input', () => {
    expect(isinIsValid('CH0237935652')).toBe(true)
    expect(isinIsValid('ie00b3rbwm25')).toBe(false)
    expect(isinIsValid('IE00B3RBWM2')).toBe(false)
    expect(isinIsValid('')).toBe(false)
  })
})

describe('Swiss catalog', () => {
  const catalog = validateCatalog(catalogJson)

  it('passes validation', () => {
    expect(catalog.length).toBeGreaterThan(0)
  })

  it('gives every entry at least one source', () => {
    for (const e of catalog) expect(e.sources.length).toBeGreaterThan(0)
  })

  it('has unique listing ids built from ISIN, exchange and currency', () => {
    const ids = catalog.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const e of catalog) expect(e.id).toBe(`${e.isin}:${e.exchange}:${e.currency}`)
  })

  it('treats every catalog fund as broad (only single stocks added by the user are not)', () => {
    for (const e of catalog) expect({ id: e.id, breadth: e.breadth }).toEqual({ id: e.id, breadth: 'broad' })
  })

  it('lists every Yahoo symbol in data/tickers.json', () => {
    for (const e of catalog) {
      expect(tickersJson.tickers).toContain(e.yahoo)
      expect(tickersJson.tickers).toContain(e.historyYahoo)
    }
  })

  it('throws on a missing field, a missing source or an invalid ISIN', () => {
    const noName = clone(catalogJson) as Record<string, unknown>[]
    delete noName[0].name
    expect(() => validateCatalog(noName)).toThrow()

    const noSource = clone(catalogJson) as Record<string, unknown>[]
    noSource[0].sources = []
    expect(() => validateCatalog(noSource)).toThrow()

    const badIsin = clone(catalogJson) as Record<string, unknown>[]
    badIsin[0].isin = 'IE00B3RBWM26'
    badIsin[0].id = 'IE00B3RBWM26:SIX:CHF'
    expect(() => validateCatalog(badIsin)).toThrow()
  })

  it('throws on duplicate ids', () => {
    const dup = clone(catalogJson) as unknown[]
    dup.push(clone(dup[0]))
    expect(() => validateCatalog(dup)).toThrow()
  })
})

describe('Swiss country profile', () => {
  const profile = validateProfile(profileJson)
  const catalog = validateCatalog(catalogJson)

  it('passes validation', () => {
    expect(profile.id).toBe('ch')
    expect(profile.currency).toBe('CHF')
    expect(profile.domicile).toBe('CH')
  })

  it('throws on a missing or malformed home domicile', () => {
    const none = clone(profileJson) as Record<string, unknown>
    delete none.domicile
    expect(() => validateProfile(none)).toThrow(/domicile/)
    const bad = clone(profileJson) as Record<string, unknown>
    bad.domicile = 'ch'
    expect(() => validateProfile(bad)).toThrow(/domicile/)
  })

  it('uses a benchmark listing from the catalog, VWRL.SW', () => {
    const bench = catalog.find((e) => e.id === profile.benchmarkListingId)
    expect(bench).toBeDefined()
    expect(bench?.yahoo).toBe('VWRL.SW')
  })

  it('has the stamp duty rates per party', () => {
    expect(profile.stampDuty.domestic).toBe(0.00075)
    expect(profile.stampDuty.foreign).toBe(0.0015)
  })

  it('has the three broker presets, one fractional and one foreign', () => {
    expect(profile.brokers).toHaveLength(3)
    expect(profile.brokers.filter((b) => b.fractional)).toHaveLength(1)
    expect(profile.brokers.filter((b) => b.foreignBroker)).toHaveLength(1)
  })

  it('throws on a missing source', () => {
    const noSource = clone(profileJson) as { brokers: { sources: unknown[] }[] }
    noSource.brokers[0].sources = []
    expect(() => validateProfile(noSource)).toThrow()
  })
})
