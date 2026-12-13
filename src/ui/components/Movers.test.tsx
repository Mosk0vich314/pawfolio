import { fireEvent, render, screen, within } from '@testing-library/react'
import { Movers } from './Movers'
import type { MoverRow } from '../model'

const row = (ticker: string, impactBase: number, pct: number): MoverRow => ({
  listingId: ticker,
  ticker,
  name: `${ticker} fund`,
  impactBase,
  pct,
})

const month = [row('VWRL', 96.4, 0.014), row('AGGS', -12.85, -0.013)]
const day = [row('CHSPI', 4.1, 0.002)]

describe('Movers', () => {
  it('shows the month by default, with Oggi one tap away', () => {
    render(<Movers month={month} day={day} base="CHF" />)
    expect(screen.getByRole('button', { name: 'Questo mese' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Oggi' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('+96.40')).toBeInTheDocument()
    expect(screen.queryByText('CHSPI')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Oggi' }))
    expect(screen.getByText('CHSPI')).toBeInTheDocument()
    expect(screen.getByText('+4.10')).toBeInTheDocument()
    expect(screen.queryByText('VWRL')).not.toBeInTheDocument()
  })

  it('draws bars from the left, scaled to the largest impact, losses hatched', () => {
    render(<Movers month={month} day={day} base="CHF" />)
    const items = screen.getAllByRole('listitem')
    const bar = (li: HTMLElement) => li.querySelector('.bar i') as HTMLElement
    expect(bar(items[0]).style.width).toBe('100%')
    expect(bar(items[0])).not.toHaveClass('neg')
    expect(parseFloat(bar(items[1]).style.width)).toBeCloseTo((12.85 / 96.4) * 100, 1)
    expect(bar(items[1])).toHaveClass('neg')
    expect(within(items[1]).getByText('−12.85')).toBeInTheDocument()
    expect(screen.getByText('Impatto in CHF: peso nel portafoglio per variazione del prezzo.')).toBeInTheDocument()
  })

  it('says so when there is nothing to show for the period', () => {
    render(<Movers month={[]} day={[]} base="CHF" />)
    expect(screen.getByText('Nessun dato per questo periodo.')).toBeInTheDocument()
  })
})
