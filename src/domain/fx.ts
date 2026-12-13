import { valueAt } from './money'
import type { QuotesFile, Series } from './types'

/**
 * Converts a price series to the base currency with an FX series: the rate for each price date is the
 * latest FX value on or before it, and dates before the first FX value use the first FX value.
 * Port of investorEasy `to_base`.
 */
export function convertSeries(prices: Series, fx: Series): Series {
  if (prices.length === 0) return []
  if (fx.length === 0) throw new Error('convertSeries: empty FX series')
  return prices.map(([date, price]) => [date, price * (valueAt(fx, date) ?? fx[0][1])])
}

const usable = (price: number | undefined): price is number => typeof price === 'number' && Number.isFinite(price) && price > 0

/**
 * Today's rate to convert one unit of `from` into `to`, from the `<FROM><TO>=X` quotes (inverse if only the reverse
 * exists). A quote that is not a finite positive number is ignored, so a rate of 0 never values a holding at 0.
 */
export function fxRate(from: string, to: string, quotes: QuotesFile): { rate: number; asOf: string; stale: boolean } {
  if (from === to) return { rate: 1, asOf: quotes.generatedAt.slice(0, 10), stale: false }
  const direct = quotes.quotes[`${from}${to}=X`]
  if (direct && usable(direct.price)) return { rate: direct.price, asOf: direct.asOf, stale: direct.stale }
  const inverse = quotes.quotes[`${to}${from}=X`]
  if (inverse && usable(inverse.price)) return { rate: 1 / inverse.price, asOf: inverse.asOf, stale: inverse.stale }
  throw new Error(`No FX quote for ${from}${to}=X (nor ${to}${from}=X)`)
}
