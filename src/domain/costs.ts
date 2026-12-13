import { round2 } from './money'
import type { BrokerPreset, CountryProfile } from './types'

/** Costs of one trade, in the base currency, each part rounded to cents. */
export interface CostBreakdown {
  commission: number
  fxSpread: number
  stampDuty: number
  total: number
}

/** ISO country code of the only profile so far (`ch`); funds domiciled there pay the domestic stamp duty rate. */
const HOME_DOMICILE = 'CH'

/** Stamp duty rate on a trade: none through a foreign broker, else the domestic or foreign rate by fund domicile. */
export function stampDutyRate(domicile: string, preset: BrokerPreset, profile: CountryProfile): number {
  if (preset.foreignBroker) return 0
  return domicile === HOME_DOMICILE ? profile.stampDuty.domestic : profile.stampDuty.foreign
}

/** Commission, FX spread (only when the trading currency differs from the base currency) and stamp duty of one trade. */
export function tradeCost(a: {
  amountBase: number
  tradeCurrency: string
  baseCurrency: string
  domicile: string
  preset: BrokerPreset
  profile: CountryProfile
}): CostBreakdown {
  const { commission: c } = a.preset
  const commission = round2(Math.max(c.min, c.fixed + c.pct * a.amountBase))
  const fxSpread = a.tradeCurrency === a.baseCurrency ? 0 : round2(a.preset.fxSpreadPct * a.amountBase)
  const stampDuty = round2(stampDutyRate(a.domicile, a.preset, a.profile) * a.amountBase)
  return { commission, fxSpread, stampDuty, total: round2(commission + fxSpread + stampDuty) }
}

/** Yearly custody fee on the portfolio value, in the base currency. */
export function yearlyCustodyFee(portfolioValueBase: number, preset: BrokerPreset): number {
  return round2(portfolioValueBase * preset.custodyPctYear)
}

/** Final value of a plan with monthly contributions at the start of each month; the annual return is compounded monthly. */
function finalValue(a: { monthly: number; initial: number; years: number; annualReturn: number }): number {
  const r = Math.pow(1 + a.annualReturn, 1 / 12) - 1
  let value = a.initial
  for (let m = 0; m < Math.round(a.years * 12); m++) value = (value + a.monthly) * (1 + r)
  return value
}

/**
 * How much smaller the final value is because of the TER: final value without TER minus final value with the
 * TER taken off the gross annual return. Deterministic, not rounded [R7].
 */
export function terCostOverHorizon(a: {
  monthly: number
  initial: number
  years: number
  grossReturn: number
  ter: number
}): number {
  const plan = { monthly: a.monthly, initial: a.initial, years: a.years }
  return finalValue({ ...plan, annualReturn: a.grossReturn }) - finalValue({ ...plan, annualReturn: a.grossReturn - a.ter })
}
