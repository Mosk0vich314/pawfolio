import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { terCostOverHorizon } from '../domain/costs'
import { FundCard } from './FundCard'
import { roundedAmount } from './format'
import type { AppData } from './model'
import { buildFundCard } from './models/fund'
import {
  AGGS,
  IMID,
  NOW,
  SWDA,
  VALL,
  VWRL,
  catalog,
  history,
  moves,
  quotes,
  settings,
  shortFx,
  shortHistories,
  trades,
} from './test-fixtures'

// A fall of 34% from 31 January to 23 March 2020, back above the peak on 12 August 2020.
const crash = history('VWRL.SW', 'CHF', [
  ['2020-01-31', 100],
  ['2020-03-23', 66],
  ['2020-08-12', 101],
  ['2026-12-11', 150],
])

const data = (over: Partial<AppData> = {}): AppData => ({
  now: NOW,
  settings: settings(),
  trades,
  moves,
  listings: catalog,
  quotes,
  quotesProblem: null,
  histories: { ...shortHistories, 'VWRL.SW': crash },
  fx: shortFx,
  ...over,
})

const renderCard = (entry = VWRL, d = data(), onTrade = vi.fn(), loading = false) => {
  render(<FundCard card={buildFundCard(entry, d, { loading })} onTrade={onTrade} />)
  return onTrade
}

describe('FundCard', () => {
  it('shows what the fund holds and its TER with the cost over the chosen horizon in CHF [R7]', () => {
    renderCard(VWRL, data({ settings: settings({ horizonYears: 30 }) }))
    expect(screen.getByText(VWRL.holdings)).toBeInTheDocument()
    expect(screen.getByText("TER 0.14% l'anno")).toBeInTheDocument()
    const cost = terCostOverHorizon({ monthly: 500, initial: 0, years: 30, grossReturn: 0.05, ter: 0.0014 })
    expect(
      screen.getByText(
        `Con il piano di CHF 500 al mese tutto in questo fondo, in 30 anni il TER costerebbe circa CHF ${roundedAmount(cost, 10)}, con un rendimento lordo ipotizzato del 5% l'anno.`,
      ),
    ).toBeInTheDocument()
  })

  it('without a plan shows the TER cost on CHF 10\'000 invested today', () => {
    renderCard(VWRL, data({ settings: null }))
    expect(screen.getByText(/^Su CHF 10'000 investiti oggi, in 20 anni il TER costerebbe circa CHF /)).toBeInTheDocument()
  })

  it('shows the domicile note from the country profile [R38]', () => {
    renderCard()
    expect(screen.getByText('Domicilio: Irlanda')).toBeInTheDocument()
    expect(screen.getByText(/15% di ritenuta/)).toBeInTheDocument()
  })

  it('tells the trading currency apart from the currency exposure and hedging [R34]', () => {
    renderCard(SWDA)
    expect(screen.getByText('Si compra in USD alla borsa SIX.')).toBeInTheDocument()
    expect(screen.getByText(/le valute dei paesi delle aziende nel fondo.*non è una classe coperta in franchi/)).toBeInTheDocument()
  })

  it('says when a bond class is hedged to francs [R34]', () => {
    renderCard(AGGS)
    expect(screen.getByText(/classe coperta in franchi/)).toBeInTheDocument()
  })

  it('shows the history start and the worst fall in CHF with dates, basis and recovery [R6]', () => {
    renderCard()
    expect(screen.getByText('Storico dal 31.01.2020')).toBeInTheDocument()
    expect(screen.getByText('Calo peggiore nella storia di questo fondo, in CHF: −34.0%, dal 31.01.2020 al 23.03.2020.')).toBeInTheDocument()
    expect(screen.getByText('Recuperato in 5 mesi, il 12.08.2020.')).toBeInTheDocument()
    expect(screen.getByText(/dividendi reinvestiti/)).toBeInTheDocument()
  })

  it('names the other listing of the same fund when the history comes from it', () => {
    const d = data({ histories: { 'SPYI.DE': history('SPYI.DE', 'EUR', [['2011-05-10', 50], ['2026-12-11', 120]]) }, fx: { EURCHF: [['2011-01-03', 1.3], ['2026-12-11', 0.93]] } })
    renderCard(IMID, d)
    expect(screen.getByText('Storico dal 10.05.2011, dalla quotazione SPYI.DE dello stesso fondo')).toBeInTheDocument()
  })

  it('says when the history is loading or missing', () => {
    renderCard(SWDA, data({ histories: {} }), vi.fn(), true)
    expect(screen.getByText('Storico in caricamento…')).toBeInTheDocument()
  })

  it('marks new funds and links the sources with their date', () => {
    renderCard(VALL, data({ histories: {} }))
    expect(screen.getByText('nuovo')).toBeInTheDocument()
    expect(screen.getByText('Storico non disponibile.')).toBeInTheDocument()
    const links = screen.getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(VALL.sources.map((s) => s.url))
    expect(screen.getAllByText(/consultata il 13.12.2026/).length).toBeGreaterThan(0)
  })

  it('offers buy, and sell only for a held fund', () => {
    const onTrade = renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'Compra' }))
    expect(onTrade).toHaveBeenCalledWith('BUY')
    fireEvent.click(screen.getByRole('button', { name: 'Vendi' }))
    expect(onTrade).toHaveBeenCalledWith('SELL')
  })

  it('has no sell button for a fund not held', () => {
    renderCard(VALL)
    expect(screen.queryByRole('button', { name: 'Vendi' })).toBeNull()
  })
})
