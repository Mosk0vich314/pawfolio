// The milestone collection [R23][R26]: 7 announced, deterministic milestones; each unlocks its group's photo (3 photos).
import { MILESTONE_GROUP, MILESTONE_IDS, milestones } from '../../domain/cat'
import type { MilestoneId } from '../../domain/cat'
import type { Series } from '../../domain/types'
import { baseHistory, effectiveSettings, portfolioNow } from '../model'
import type { AppData } from '../model'

export interface Slot {
  id: MilestoneId
  title: string
  /** How to unlock it, announced in advance. */
  how: string
  unlocked: boolean
  image: string
}

const TEXT: Record<MilestoneId, [string, string]> = {
  first_contribution: ['Primo versamento', 'Fai il primo versamento del piano.'],
  months_6: ['6 mesi di piano', 'Versa in 6 mesi diversi del piano.'],
  months_12: ['12 mesi di piano', 'Versa in 12 mesi diversi del piano.'],
  first_diversified: [
    'Portafoglio diversificato',
    'Tieni un fondo azionario globale ampio, oppure due fondi ampi di tipo diverso.',
  ],
  year_no_panic: [
    'Un anno senza vendite affrettate',
    'Lascia passare 12 mesi dal primo versamento senza vendere un titolo sceso di oltre il 10% nelle quattro settimane prima.',
  ],
  first_reason: ['Primo motivo nel diario', 'Scrivi il motivo di un acquisto o di una vendita fuori dal piano.'],
  held_6_months: ['Sei mesi di pazienza', 'Tieni una posizione aperta per almeno sei mesi.'],
}

export function buildCollection(d: AppData): Slot[] {
  const { base } = effectiveSettings(d.settings)
  const now = portfolioNow(d)
  const series = new Map<string, Series>()
  for (const id of new Set(d.trades.map((t) => t.listingId))) {
    const l = now.byId.get(id)
    const s = l && baseHistory(l, d, base)
    if (s) series.set(id, s)
  }
  const unlocked = new Set(
    milestones({
      trades: d.trades,
      moves: d.moves,
      valuation: now.valuation,
      entries: now.byId,
      series,
      now: d.now,
    }),
  )
  return MILESTONE_IDS.map((id) => ({
    id,
    title: TEXT[id][0],
    how: TEXT[id][1],
    unlocked: unlocked.has(id),
    image: `${import.meta.env.BASE_URL}cats/milestone-${MILESTONE_GROUP[id]}.jpg`,
  }))
}
