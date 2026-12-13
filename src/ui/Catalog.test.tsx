import { fireEvent, render, screen, within } from '@testing-library/react'
import { vi } from 'vitest'
import { Catalog } from './Catalog'
import type { AppData } from './model'
import { customEntry } from './model'
import { buildCatalog } from './models/fund'
import { NOW, SWDA, VWRL, catalog, moves, quotes, settings, shortFx, shortHistories, trades } from './test-fixtures'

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

describe('buildCatalog', () => {
  it('lists the holdings with their value and groups the funds by role', () => {
    const v = buildCatalog(data(), { loading: false })
    expect(v.holdings.map((h) => [h.ticker, h.qty])).toEqual([
      ['VWRL', 10],
      ['SWDA', 5],
    ])
    expect(v.holdings[1].value).toBeCloseTo(440, 6)
    expect(v.groups.map((g) => g.title)).toEqual([
      'Azioni di tutto il mondo',
      'Azioni dei paesi emergenti',
      'Azioni svizzere',
      'Obbligazioni in franchi',
      'Obbligazioni globali coperte in franchi',
    ])
    expect(v.groups[0].cards.map((c) => c.ticker)).toContain('VWRL')
  })

  it('adds the tickers the user added, and lists the pending ones', () => {
    const v = buildCatalog(data({ listings: [...catalog, customEntry('AAPL', 'USD')], pendingTickers: ['NESN.SW'] }), { loading: false })
    expect(v.groups.at(-1)?.title).toBe('Titoli aggiunti da te')
    expect(v.groups.at(-1)?.cards[0].ticker).toBe('AAPL')
    expect(v.pending).toEqual(['NESN.SW'])
  })
})

describe('Catalog', () => {
  const renderCatalog = (d = data()) => {
    const onTrade = vi.fn()
    render(<Catalog view={buildCatalog(d, { loading: false })} base="CHF" onTrade={onTrade} />)
    return onTrade
  }

  it('opens the trade screen from a holding', () => {
    const onTrade = renderCatalog()
    const held = screen.getByRole('region', { name: 'Nel portafoglio' })
    const swda = within(held).getByText('SWDA').closest('li')!
    expect(within(swda).getByText('440.00')).toBeInTheDocument()
    fireEvent.click(within(swda).getByRole('button', { name: 'Vendi SWDA' }))
    expect(onTrade).toHaveBeenCalledWith(SWDA.id, 'SELL')
  })

  it('opens a fund card from the list and buys from it', () => {
    const onTrade = renderCatalog()
    expect(screen.queryByText(VWRL.holdings)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^VWRL/ }))
    expect(screen.getByText(VWRL.holdings)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Compra' }))
    expect(onTrade).toHaveBeenCalledWith(VWRL.id, 'BUY')
  })

  it('shows the added tickers still waiting for prices', () => {
    renderCatalog(data({ pendingTickers: ['NESN.SW'] }))
    expect(screen.getByText('NESN.SW: in attesa dei primi prezzi.')).toBeInTheDocument()
  })
})
