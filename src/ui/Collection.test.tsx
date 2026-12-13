import { render, screen, within } from '@testing-library/react'
import { MILESTONE_IDS } from '../domain/cat'
import { Collection } from './Collection'
import type { AppData } from './model'
import { buildCollection } from './models/collection'
import { NOW, catalog, moves, quotes, settings, shortFx, shortHistories, trades } from './test-fixtures'

const data = (over: Partial<AppData> = {}): AppData => ({
  now: NOW,
  settings: settings(),
  trades,
  moves,
  listings: catalog,
  quotes,
  quotesProblem: null,
  histories: shortHistories,
  fx: shortFx,
  ...over,
})

describe('buildCollection', () => {
  it('has the 7 milestones in order, unlocked by the habit rules', () => {
    const slots = buildCollection(data())
    expect(slots.map((s) => s.id)).toEqual([...MILESTONE_IDS])
    expect(slots.filter((s) => s.unlocked).map((s) => s.id)).toEqual(['first_contribution', 'first_diversified'])
  })

  it('unlocks nothing for an empty portfolio', () => {
    expect(buildCollection(data({ trades: [], moves: [], settings: null })).some((s) => s.unlocked)).toBe(false)
  })

  it('gives milestones of the same group the same photo', () => {
    const reasoned = trades.map((t, i) => (i === 0 ? { ...t, source: 'manual' as const, reason: 'Diversificare' } : t))
    const slots = buildCollection(data({ trades: reasoned }))
    const choices = slots.filter((s) => s.id === 'first_diversified' || s.id === 'first_reason')
    expect(choices.map((s) => s.unlocked)).toEqual([true, true])
    for (const s of choices) expect(s.image).toMatch(/cats\/milestone-choices\.jpg$/)
    expect(new Set(slots.map((s) => s.image)).size).toBe(3)
  })
})

describe('Collection', () => {
  it('shows 7 slots: photos for the unlocked ones, the announced rule for the locked ones [R26]', () => {
    render(<Collection slots={buildCollection(data())} />)
    const slots = screen.getAllByRole('listitem')
    expect(slots).toHaveLength(7)
    const first = slots[0]
    expect(within(first).getByRole('img')).toHaveAttribute('src', expect.stringMatching(/cats\/milestone-steady\.jpg$/))
    expect(within(first).getByText('Primo versamento')).toBeInTheDocument()
    const three = slots[1]
    expect(within(three).queryByRole('img')).toBeNull()
    expect(within(three).getByText('Da sbloccare')).toBeInTheDocument()
    expect(within(three).getByText('Versa in 6 mesi diversi del piano.')).toBeInTheDocument()
    expect(screen.getByText(/nessuna sorpresa a caso/)).toBeInTheDocument()
  })
})
