import { stampDutyRate, tradeCost, yearlyCustodyFee, terCostOverHorizon } from './costs'
import type { BrokerPreset, CountryProfile } from './types'

const src = [{ url: 'https://example.test', accessed: '2026-12-13' }]

// Test presets and profile, independent of the real tariffs in profiles/ch.json.
function preset(over: Partial<BrokerPreset> = {}): BrokerPreset {
  return {
    id: 't',
    label: 'Test',
    commission: { fixed: 0, pct: 0.005, min: 1 },
    fxSpreadPct: 0.01,
    custodyPctYear: 0.0035,
    fractional: false,
    foreignBroker: false,
    sources: src,
    ...over,
  }
}

const profile: CountryProfile = {
  id: 'ch',
  currency: 'CHF',
  domicile: 'CH',
  stampDuty: { domestic: 0.00075, foreign: 0.0015, sources: src },
  brokers: [],
  benchmarkListingId: '',
  worldWeightOfHome: { value: 0.03, sources: src },
  notes: [],
}

const base = { amountBase: 1000, tradeCurrency: 'CHF', baseCurrency: 'CHF', preset: preset(), profile }

describe('stampDutyRate', () => {
  it('charges the foreign rate on an Irish fund bought through a Swiss broker', () => {
    expect(stampDutyRate('IE', preset(), profile)).toBe(0.0015)
  })

  it('charges the domestic rate on a Swiss fund', () => {
    expect(stampDutyRate('CH', preset(), profile)).toBe(0.00075)
  })

  it("takes the home domicile from the profile, not from a fixed 'CH'", () => {
    const other = { ...profile, id: 'de' as CountryProfile['id'], domicile: 'DE' }
    expect(stampDutyRate('DE', preset(), other)).toBe(0.00075)
    expect(stampDutyRate('CH', preset(), other)).toBe(0.0015)
  })

  it('charges nothing through a foreign broker', () => {
    expect(stampDutyRate('IE', preset({ foreignBroker: true }), profile)).toBe(0)
    expect(stampDutyRate('CH', preset({ foreignBroker: true }), profile)).toBe(0)
  })
})

describe('tradeCost', () => {
  it('adds 1.50 stamp duty on 1000 CHF of an Irish ETF in a CHF line', () => {
    const c = tradeCost({ ...base, domicile: 'IE' })
    expect(c.stampDuty).toBe(1.5)
    expect(c.fxSpread).toBe(0)
    expect(c.commission).toBe(5)
    expect(c.total).toBe(6.5)
  })

  it('adds 0.75 stamp duty on 1000 CHF of a Swiss ETF', () => {
    expect(tradeCost({ ...base, domicile: 'CH' }).stampDuty).toBe(0.75)
  })

  it('adds no stamp duty through a foreign broker', () => {
    const c = tradeCost({ ...base, domicile: 'IE', preset: preset({ foreignBroker: true }) })
    expect(c.stampDuty).toBe(0)
    expect(c.total).toBe(c.commission)
  })

  it('adds fxSpreadPct x amount when the trading currency differs from the base currency', () => {
    const c = tradeCost({ ...base, domicile: 'IE', tradeCurrency: 'USD' })
    expect(c.fxSpread).toBe(10)
    expect(c.total).toBe(c.commission + c.fxSpread + c.stampDuty)
  })

  it('respects the minimum commission', () => {
    expect(tradeCost({ ...base, domicile: 'IE', amountBase: 100 }).commission).toBe(1)
    expect(tradeCost({ ...base, domicile: 'IE', amountBase: 10_000 }).commission).toBe(50)
  })

  it('adds the fixed part to the percentage part', () => {
    const p = preset({ commission: { fixed: 2, pct: 0.001, min: 0 } })
    expect(tradeCost({ ...base, domicile: 'IE', preset: p }).commission).toBe(3)
  })

  it('rounds each part to cents and sums the rounded parts', () => {
    const c = tradeCost({ ...base, domicile: 'IE', amountBase: 333.33, tradeCurrency: 'USD' })
    expect(c.commission).toBe(1.67)
    expect(c.fxSpread).toBe(3.33)
    expect(c.stampDuty).toBe(0.5)
    expect(c.total).toBe(5.5)
  })

  it('costs nothing for a zero amount with no minimum', () => {
    const p = preset({ commission: { fixed: 0, pct: 0.005, min: 0 } })
    expect(tradeCost({ ...base, domicile: 'IE', amountBase: 0, preset: p }).total).toBe(0)
  })
})

describe('yearlyCustodyFee', () => {
  it('applies custodyPctYear to the portfolio value', () => {
    expect(yearlyCustodyFee(10_000, preset())).toBe(35)
    expect(yearlyCustodyFee(10_000, preset({ custodyPctYear: 0 }))).toBe(0)
  })
})

describe('terCostOverHorizon', () => {
  const args = { monthly: 500, initial: 0, years: 30, grossReturn: 0.05 }

  // Independent re-implementation of the final value, contributions at the start of each month.
  function finalValue(ter: number): number {
    const r = Math.pow(1 + args.grossReturn - ter, 1 / 12) - 1
    let v = args.initial
    for (let m = 0; m < args.years * 12; m++) v = (v + args.monthly) * (1 + r)
    return v
  }

  it('is the difference between the final values without and with the TER', () => {
    expect(terCostOverHorizon({ ...args, ter: 0.01 })).toBeCloseTo(finalValue(0) - finalValue(0.01), 6)
  })

  it('is zero without a TER', () => {
    expect(terCostOverHorizon({ ...args, ter: 0 })).toBe(0)
  })

  it('makes a 1% TER about 13% of the final value worse than a 0.2% TER', () => {
    const expensive = terCostOverHorizon({ ...args, ter: 0.01 })
    const cheap = terCostOverHorizon({ ...args, ter: 0.002 })
    const finalCheap = finalValue(0) - cheap
    expect(Math.abs((expensive - cheap) / finalCheap - 0.13)).toBeLessThan(0.01)
  })

  it('includes the initial amount', () => {
    const withInitial = terCostOverHorizon({ ...args, initial: 10_000, ter: 0.01 })
    expect(withInitial).toBeGreaterThan(terCostOverHorizon({ ...args, ter: 0.01 }))
  })
})
