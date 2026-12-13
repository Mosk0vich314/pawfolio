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
  it('has the 12 milestones in order, unlocked by the habit rules', () => {
    const slots = buildCollection(data())
    expect(slots.map((s) => s.id)).toEqual([...MILESTONE_IDS])
    expect(slots.filter((s) => s.unlocked).map((s) => s.id)).toEqual(['first_contribution', 'first_diversified'])
  })

  it('reads the plan history and the rebalances', () => {
    const slots = buildCollection(
      data({
        planHistory: [
          { month: '2026-11', monthly: 500 },
          { month: '2026-12', monthly: 600 },
        ],
        rebalances: ['2026-12-01'],
      }),
    )
    const unlocked = slots.filter((s) => s.unlocked).map((s) => s.id)
    expect(unlocked).toContain('plan_increase')
    expect(unlocked).toContain('rebalanced_once')
  })

  it('unlocks nothing for an empty portfolio', () => {
    expect(buildCollection(data({ trades: [], moves: [], settings: null })).some((s) => s.unlocked)).toBe(false)
  })
})

describe('Collection', () => {
  it('shows 12 slots: photos for the unlocked ones, the announced rule for the locked ones [R26]', () => {
    render(<Collection slots={buildCollection(data())} />)
    const slots = screen.getAllByRole('listitem')
    expect(slots).toHaveLength(12)
    const first = slots[0]
    expect(within(first).getByRole('img')).toHaveAttribute('src', expect.stringMatching(/cats\/milestone-first_contribution\.jpg$/))
    expect(within(first).getByText('Primo versamento')).toBeInTheDocument()
    const three = slots[1]
    expect(within(three).queryByRole('img')).toBeNull()
    expect(within(three).getByText('Da sbloccare')).toBeInTheDocument()
    expect(within(three).getByText('Versa in 3 mesi diversi del piano.')).toBeInTheDocument()
    expect(screen.getByText(/nessuna sorpresa a caso/)).toBeInTheDocument()
  })
})
