// Swiss share of the equities next to the world weight of Switzerland [R35]. Pure: tested with fixtures.
import type { Role, Source } from '../../domain/types'
import { portfolioNow } from '../model'
import type { AppData } from '../model'
import { PROFILE } from '../profile'

const EQUITY: Role[] = ['equity_global', 'equity_em', 'equity_ch']

export interface SwissShare {
  /** Value of Swiss equity funds over all equity funds; null without equities. */
  share: number | null
  /** Switzerland's weight in a global equity index, from the profile. */
  world: number
  sources: Source[]
}

export function swissShare(d: AppData): SwissShare {
  const now = portfolioNow(d)
  let equity = 0
  let swiss = 0
  for (const i of now.valuation?.items ?? []) {
    const role = now.byId.get(i.listingId)?.role
    if (!role || !EQUITY.includes(role)) continue
    equity += i.valueBase
    if (role === 'equity_ch') swiss += i.valueBase
  }
  return { share: equity > 0 ? swiss / equity : null, world: PROFILE.worldWeightOfHome.value, sources: PROFILE.worldWeightOfHome.sources }
}
