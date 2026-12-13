import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import type { Trade as TradeRecord } from '../domain/portfolio'
import type { Series } from '../domain/types'
import { Trade } from './Trade'
import type { TradeContext } from './models/trade'
import { PROFILE, presetOf } from './profile'
import { SWDA, VWRL } from './test-fixtures'

const buy = (entry: TradeContext['entry'], qty: number, date: string, id = `b-${date}`): TradeRecord => ({
  id,
  date,
  listingId: entry.id,
  side: 'BUY',
  qty,
  price: 100,
  currency: entry.currency,
  fxToBase: 1,
  costs: { commission: 0, fxSpread: 0, stampDuty: 0, total: 0 },
  source: 'plan',
})

/** A context whose trades hold `held` shares of the entry, bought on 5 January 2026, unless trades are given. */
const ctx = (over: Partial<TradeContext> = {}): TradeContext => {
  const c = {
    entry: VWRL,
    side: 'BUY' as const,
    base: 'CHF',
    fxToBase: 1,
    cash: 1000,
    held: 10,
    preset: presetOf('neobroker'),
    profile: PROFILE,
    today: '2026-12-11',
    ...over,
  }
  return { ...c, trades: over.trades ?? [buy(c.entry, c.held, '2026-01-05')] }
}

const renderTrade = (c = ctx(), series: Series | null = null, onConfirm = vi.fn().mockResolvedValue(undefined)) => {
  render(<Trade ctx={c} quotePrice={150} series={series} onConfirm={onConfirm} />)
  return onConfirm
}

const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('Trade', () => {
  it('shows the cost breakdown before confirming, then a plain confirmation line', async () => {
    const onConfirm = renderTrade()
    expect(screen.getByLabelText('Prezzo (CHF)')).toHaveValue('150')
    type('Quantità', '2')
    expect(screen.queryByText('Commissione')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Mostra i costi' }))
    // Neobroker: 0.5% of CHF 300 = 1.50 commission, no FX spread, 0.15% stamp duty on an Irish fund = 0.45.
    expect(screen.getByText('Commissione').nextSibling).toHaveTextContent('1.50')
    expect(screen.getByText('Spread di cambio').nextSibling).toHaveTextContent('0.00')
    expect(screen.getByText('Tassa di bollo').nextSibling).toHaveTextContent('0.45')
    expect(screen.getByText('Totale costi').nextSibling).toHaveTextContent('1.95')
    expect(screen.getByText('Totale da pagare').nextSibling).toHaveTextContent("301.95")

    const confirm = screen.getByRole('button', { name: 'Conferma l\'acquisto' })
    expect(confirm).toBeDisabled()
    type(/Perché/, 'Voglio più azioni globali')
    fireEvent.click(confirm)
    await screen.findByText('Acquisto registrato: 2 VWRL a CHF 150.00, costi CHF 1.95.')
    const t: TradeRecord = onConfirm.mock.calls[0][0]
    expect(t).toMatchObject({
      date: '2026-12-11',
      listingId: VWRL.id,
      side: 'BUY',
      qty: 2,
      price: 150,
      currency: 'CHF',
      fxToBase: 1,
      costs: { commission: 1.5, fxSpread: 0, stampDuty: 0.45, total: 1.95 },
      source: 'manual',
      reason: 'Voglio più azioni globali',
    })
    // No reward: no picture, no animation, no extra message.
    expect(document.querySelector('img')).toBeNull()
    expect(document.querySelector('[class*="anim"]')).toBeNull()
    expect(screen.queryByRole('button', { name: /Conferma/ })).toBeNull()
  })

  it('checks the inputs with plain Italian messages', () => {
    renderTrade(ctx({ cash: 100 }))
    type('Quantità', '0')
    type('Data', '2027-01-05')
    type('Prezzo (CHF)', 'abc')
    fireEvent.click(screen.getByRole('button', { name: 'Mostra i costi' }))
    expect(screen.getByText('La quantità deve essere un numero maggiore di zero.')).toBeInTheDocument()
    expect(screen.getByText('La data non può essere nel futuro.')).toBeInTheDocument()
    expect(screen.getByText('Il prezzo deve essere un numero maggiore di zero.')).toBeInTheDocument()
    expect(screen.queryByText('Commissione')).toBeNull()

    type('Quantità', '2')
    type('Data', '2026-12-10')
    type('Prezzo (CHF)', '150')
    fireEvent.click(screen.getByRole('button', { name: 'Mostra i costi' }))
    expect(screen.getByText("Liquidità insufficiente: servono CHF 301.95, ne hai CHF 100.00. Puoi versare in cassa dal Piano.")).toBeInTheDocument()
  })

  it('buys only whole shares with a broker without fractions', () => {
    renderTrade(ctx({ preset: presetOf('bank') }))
    type('Quantità', '1,5')
    fireEvent.click(screen.getByRole('button', { name: 'Mostra i costi' }))
    expect(screen.getByText('Con questo broker si comprano solo quote intere.')).toBeInTheDocument()
  })

  it('does not sell more than held and asks for a reason before confirming a sale', () => {
    renderTrade(ctx({ side: 'SELL', held: 3 }))
    type('Quantità', '4')
    fireEvent.click(screen.getByRole('button', { name: 'Mostra i costi' }))
    expect(screen.getByText('Ne possiedi solo 3: non puoi venderne di più.')).toBeInTheDocument()

    type('Quantità', '2')
    fireEvent.click(screen.getByRole('button', { name: 'Mostra i costi' }))
    expect(screen.getByText('Totale incassato').nextSibling).toHaveTextContent('298.05')
    const confirm = screen.getByRole('button', { name: 'Conferma la vendita' })
    expect(confirm).toBeDisabled()
    type(/Perché/, '   ')
    expect(confirm).toBeDisabled()
    type(/Perché/, 'Mi servono i soldi')
    expect(confirm).toBeEnabled()
  })

  it('checks a back-dated sale against what was held on that date', () => {
    renderTrade(ctx({ side: 'SELL', held: 10, trades: [buy(VWRL, 10, '2026-12-01')] }))
    type('Quantità', '5')
    type('Data', '2026-11-20')
    fireEvent.click(screen.getByRole('button', { name: 'Mostra i costi' }))
    expect(screen.getByText('Il 20.11.2026 ne possedevi solo 0: non puoi venderne di più.')).toBeInTheDocument()
    expect(screen.queryByText('Commissione')).toBeNull()

    type('Data', '2026-12-02')
    fireEvent.click(screen.getByRole('button', { name: 'Mostra i costi' }))
    expect(screen.getByText('Commissione')).toBeInTheDocument()
  })

  it('refuses a back-dated sale that would leave a later sale without enough shares', () => {
    const sold: TradeRecord = { ...buy(VWRL, 9, '2026-11-20', 's1'), side: 'SELL' }
    const trades = [buy(VWRL, 10, '2026-11-01'), sold, buy(VWRL, 5, '2026-12-01')]
    renderTrade(ctx({ side: 'SELL', held: 6, trades }))
    type('Quantità', '3')
    type('Data', '2026-11-10')
    fireEvent.click(screen.getByRole('button', { name: 'Mostra i costi' }))
    expect(
      screen.getByText('Con questa vendita, quella del 20.11.2026 venderebbe più quote di quante ne possedevi: riduci la quantità o cambia la data.'),
    ).toBeInTheDocument()
  })

  it('converts a foreign currency line and charges the FX spread', () => {
    renderTrade(ctx({ entry: SWDA, fxToBase: 0.8 }))
    type('Quantità', '2')
    fireEvent.click(screen.getByRole('button', { name: 'Mostra i costi' }))
    // 2 x 150 USD x 0.80 = CHF 240; spread 0.95% = 2.28.
    expect(screen.getByText('Controvalore').nextSibling).toHaveTextContent('240.00')
    expect(screen.getByText('Spread di cambio').nextSibling).toHaveTextContent('2.28')
  })

  it('after a fall, shows how long the past falls of the fund took to recover [R30]', () => {
    const series: Series = [
      ['2020-01-31', 100],
      ['2020-03-23', 66],
      ['2020-08-12', 101],
      ['2026-11-20', 170],
      ['2026-12-10', 150],
    ]
    renderTrade(ctx({ side: 'SELL' }), series)
    type('Quantità', '1')
    fireEvent.click(screen.getByRole('button', { name: 'Mostra i costi' }))
    expect(screen.getByText(/Il prezzo è sceso di oltre il 10% nelle quattro settimane prima di questa data/)).toBeInTheDocument()
    expect(
      screen.getByText('Il calo peggiore nella storia di questo fondo, in CHF, è stato del −34.0% (dal 31.01.2020 al 23.03.2020): è stato recuperato in 5 mesi.'),
    ).toBeInTheDocument()
  })

  it('shows no fall note for a sale after a calm month', () => {
    renderTrade(ctx({ side: 'SELL' }), [
      ['2026-11-20', 150],
      ['2026-12-10', 149],
    ])
    type('Quantità', '1')
    fireEvent.click(screen.getByRole('button', { name: 'Mostra i costi' }))
    expect(screen.queryByText(/Il prezzo è sceso/)).toBeNull()
  })
})
