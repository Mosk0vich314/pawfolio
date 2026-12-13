import { render, screen, within } from '@testing-library/react'
import { Learn } from './Learn'
import type { AppData } from './model'
import { swissShare } from './models/learn'
import { PROFILE } from './profile'
import { CHSPI, NOW, catalog, moves, quotes, settings, shortFx, shortHistories, trades } from './test-fixtures'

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

const chspiQuote = { price: 100, prevClose: 100, currency: 'CHF', asOf: '2026-12-11', stale: false }
const withSwiss = data({
  trades: [...trades, { ...trades[0], id: 't3', listingId: CHSPI.id, qty: 5, price: 100 }],
  quotes: { ...quotes, quotes: { ...quotes.quotes, 'CHSPI.SW': chspiQuote } },
})

describe('swissShare [R35]', () => {
  it('is the share of Swiss equity funds in the equities, next to the world weight', () => {
    // CHSPI 500 of equities 1500 (VWRL) + 440 (SWDA) + 500.
    expect(swissShare(withSwiss).share).toBeCloseTo(500 / 2440, 6)
    expect(swissShare(withSwiss).world).toBe(PROFILE.worldWeightOfHome.value)
  })

  it('is null without equities', () => {
    expect(swissShare(data({ trades: [] })).share).toBeNull()
  })
})

describe('Learn', () => {
  const renderLearn = (d = withSwiss) => render(<Learn profile={PROFILE} swiss={swissShare(d)} />)

  it('shows the Swiss tax notes, the domicile notes and the protection card from the profile [R36][R38][R39]', () => {
    renderLearn()
    for (const n of PROFILE.notes) {
      const card = screen.getByRole('region', { name: n.title })
      expect(within(card).getByText(n.body)).toBeInTheDocument()
      expect(within(card).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(n.sources.map((s) => s.url))
    }
    expect(document.body.textContent).not.toMatch(/accumulazione fa risparmiare/i)
  })

  it('says once that simulated losses do not hurt like real ones [R10]', () => {
    renderLearn()
    expect(screen.getAllByText(/Le perdite simulate non fanno male come quelle vere/)).toHaveLength(1)
  })

  it('shows the Swiss share of the equities next to the world weight of Switzerland [R35]', () => {
    renderLearn()
    const card = screen.getByRole('region', { name: 'Quanta Svizzera nelle tue azioni' })
    expect(within(card).getByText('20%')).toBeInTheDocument()
    expect(within(card).getByText('2.1%')).toBeInTheDocument()
    expect(within(card).getByRole('link')).toHaveAttribute('href', PROFILE.worldWeightOfHome.sources[0].url)
  })

  it('without equities says there is nothing to compare yet', () => {
    renderLearn(data({ trades: [] }))
    expect(screen.getByText('Ancora nessuna azione nel portafoglio.')).toBeInTheDocument()
  })
})
