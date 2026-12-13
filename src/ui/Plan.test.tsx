import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { vi } from 'vitest'
import { Plan, ReminderBanner } from './Plan'
import type { ContributionPreview, PlanView } from './models/plan'
import { AGGS, VWRL } from './test-fixtures'

const view = (over: Partial<PlanView> = {}): PlanView => ({
  configured: true,
  base: 'CHF',
  month: 'dicembre',
  monthKey: '2026-12',
  status: 'pending',
  planned: 500,
  plan: { monthly: 500, targets: { [VWRL.id]: 1 }, yearlyIncreasePct: 3, startMonth: '2026-11' },
  targets: [{ listingId: VWRL.id, ticker: 'VWRL', name: VWRL.name, weight: 1 }],
  funds: [
    { id: VWRL.id, ticker: 'VWRL', name: VWRL.name },
    { id: AGGS.id, ticker: 'AGGS', name: AGGS.name },
  ],
  rebalance: null,
  cash: 12.5,
  ...over,
})

const preview: ContributionPreview = {
  orders: [
    {
      listingId: VWRL.id,
      ticker: 'VWRL',
      qty: 3.3,
      amountBase: 495,
      estCost: { commission: 2.48, fxSpread: 0, stampDuty: 0.74, total: 3.22 },
    },
  ],
  leftover: 1.78,
  error: null,
}

const renderPlan = (v = view(), over: Partial<Parameters<typeof Plan>[0]> = {}) => {
  const props = {
    view: v,
    preview: vi.fn(() => preview),
    onConfirm: vi.fn().mockResolvedValue('Versamento di CHF 500.00 registrato.'),
    onSavePlan: vi.fn().mockResolvedValue(undefined),
    onRebalance: vi.fn().mockResolvedValue(undefined),
    onTrade: vi.fn(),
    onDeposit: vi.fn().mockResolvedValue('CHF 200.00 versati in cassa.'),
    ...over,
  }
  render(<Plan {...props} />)
  return props
}

describe('Plan', () => {
  it('uses the wording "Investi i soldi appena li guadagni" [R15]', () => {
    renderPlan()
    expect(screen.getByText(/Investi i soldi appena li guadagni/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/compr\w* a meno|batt\w* l'investimento/i)
  })

  it('prefills the contribution and confirms it with one tap [R11]', async () => {
    const p = renderPlan()
    expect(screen.getByLabelText('Importo di dicembre (CHF)')).toHaveValue('500')
    const orders = screen.getByRole('list', { name: 'Ordini del piano' })
    expect(within(orders).getByText('VWRL')).toBeInTheDocument()
    expect(within(orders).getByText('3.3 quote')).toBeInTheDocument()
    expect(within(orders).getByText('495.00')).toBeInTheDocument()
    expect(screen.getByText('Resta in cassa: CHF 1.78')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Conferma il versamento' }))
    expect(p.onConfirm).toHaveBeenCalledWith(500)
    await screen.findByText('Versamento di CHF 500.00 registrato.')
  })

  it('recomputes the orders when the amount changes and blocks a failing preview', () => {
    const p = renderPlan(view(), { preview: vi.fn((a: number) => (a > 0 ? preview : { orders: [], leftover: 0, error: "L'importo deve essere maggiore di zero." })) })
    fireEvent.change(screen.getByLabelText('Importo di dicembre (CHF)'), { target: { value: '0' } })
    expect(p.preview).toHaveBeenLastCalledWith(0)
    expect(screen.getByText("L'importo deve essere maggiore di zero.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Conferma il versamento' })).toBeDisabled()
  })

  it('says when the month is done and shows the yearly increase [R14]', () => {
    renderPlan(view({ status: 'done' }))
    expect(screen.getByText('Il versamento di dicembre è fatto.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Conferma il versamento' })).toBeNull()
    expect(screen.getByText("Ogni gennaio l'importo cresce del 3%.")).toBeInTheDocument()
  })

  it('shows the yearly rebalance only when there is a suggestion', () => {
    renderPlan()
    expect(screen.queryByText('Ribilanciamento annuale')).toBeNull()
  })

  it('shows the rebalance suggestion with its trades and records the choice', async () => {
    const p = renderPlan(
      view({
        rebalance: {
          sells: [{ listingId: VWRL.id, ticker: 'VWRL', amountBase: 336 }],
          buys: [{ listingId: AGGS.id, ticker: 'AGGS', amountBase: 776 }],
        },
      }),
    )
    const sec = screen.getByRole('region', { name: 'Ribilanciamento annuale' })
    expect(within(sec).getByText('Vendi VWRL per CHF 336.00')).toBeInTheDocument()
    expect(within(sec).getByText('Compra AGGS per CHF 776.00')).toBeInTheDocument()
    fireEvent.click(within(sec).getAllByRole('button', { name: 'Apri' })[0])
    expect(p.onTrade).toHaveBeenCalledWith(VWRL.id, 'SELL', 336)
    fireEvent.click(within(sec).getByRole('button', { name: 'Ho ribilanciato' }))
    expect(p.onRebalance).toHaveBeenCalledWith(true)
    // The buttons wait while the choice is saved.
    expect(within(sec).getByRole('button', { name: "Non quest'anno" })).toBeDisabled()
    await act(async () => {})
    fireEvent.click(within(sec).getByRole('button', { name: "Non quest'anno" }))
    expect(p.onRebalance).toHaveBeenCalledWith(false)
  })

  it('says what happened after a rebalance choice, and shows why it failed', async () => {
    const rebalance = { sells: [{ listingId: VWRL.id, ticker: 'VWRL', amountBase: 336 }], buys: [] }
    renderPlan(view({ rebalance }))
    fireEvent.click(screen.getByRole('button', { name: 'Ho ribilanciato' }))
    expect(await screen.findByText('Ribilanciamento registrato: il prossimo controllo fra un anno.')).toBeInTheDocument()
  })

  it('shows the error of a rebalance choice that could not be saved', async () => {
    const rebalance = { sells: [{ listingId: VWRL.id, ticker: 'VWRL', amountBase: 336 }], buys: [] }
    renderPlan(view({ rebalance }), { onRebalance: vi.fn().mockRejectedValue(new Error('Impostazioni non salvate.')) })
    fireEvent.click(screen.getByRole('button', { name: "Non quest'anno" }))
    expect(await screen.findByText('Impostazioni non salvate.')).toBeInTheDocument()
    expect(screen.queryByText(/prossimo controllo/)).toBeNull()
  })

  it("shows this month's amount and edits from it, so yearly increases do not stack [R14]", async () => {
    const plan = { monthly: 500, targets: { [VWRL.id]: 1 }, yearlyIncreasePct: 10, startMonth: '2025-06' }
    const p = renderPlan(view({ plan, planned: 550 }))
    expect(screen.getByText('CHF 550 al mese a dicembre: il piano è partito con CHF 500 a giugno 2025, più gli aumenti di gennaio.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Modifica il piano' }))
    const amount = screen.getByLabelText('Importo mensile (CHF)')
    expect(amount).toHaveValue('550')
    // Saved as it is: the plan does not change.
    fireEvent.click(screen.getByRole('button', { name: 'Salva il piano' }))
    expect(p.onSavePlan).toHaveBeenLastCalledWith(plan)
    await act(async () => {})
    // A new amount starts from this month.
    fireEvent.click(screen.getByRole('button', { name: 'Modifica il piano' }))
    fireEvent.change(screen.getByLabelText('Importo mensile (CHF)'), { target: { value: '600' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salva il piano' }))
    expect(p.onSavePlan).toHaveBeenLastCalledWith({ ...plan, monthly: 600, startMonth: '2026-12' })
    await act(async () => {})
  })

  it('sets up the plan from a form with weights in percent', async () => {
    const p = renderPlan(view({ configured: false, plan: null, targets: [], status: 'pending', planned: 0 }))
    fireEvent.change(screen.getByLabelText('Importo mensile (CHF)'), { target: { value: '300' } })
    fireEvent.change(screen.getByLabelText(/VWRL/), { target: { value: '70' } })
    fireEvent.change(screen.getByLabelText(/AGGS/), { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salva il piano' }))
    expect(screen.getByText('I pesi devono sommare a 100% (ora 90%).')).toBeInTheDocument()
    expect(p.onSavePlan).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/AGGS/), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salva il piano' }))
    expect(p.onSavePlan).toHaveBeenCalledWith({
      monthly: 300,
      targets: { [VWRL.id]: 0.7, [AGGS.id]: 0.3 },
      yearlyIncreasePct: 0,
      startMonth: '2026-12',
    })
    await act(async () => {})
  })
})

describe('Plan cash', () => {
  it('shows the cash and puts money in it without buying, for trades outside the plan', async () => {
    const p = renderPlan()
    const sec = screen.getByRole('region', { name: 'Liquidità' })
    expect(within(sec).getByText('In cassa: CHF 12.50')).toBeInTheDocument()
    expect(within(sec).getByText(/non conta come versamento del piano/)).toBeInTheDocument()
    fireEvent.change(within(sec).getByLabelText('Versa in cassa (CHF)'), { target: { value: '0' } })
    fireEvent.click(within(sec).getByRole('button', { name: 'Versa' }))
    expect(within(sec).getByText("L'importo deve essere maggiore di zero.")).toBeInTheDocument()
    fireEvent.change(within(sec).getByLabelText('Versa in cassa (CHF)'), { target: { value: '200' } })
    fireEvent.click(within(sec).getByRole('button', { name: 'Versa' }))
    expect(p.onDeposit).toHaveBeenCalledWith(200)
    await within(sec).findByText('CHF 200.00 versati in cassa.')
  })
})

describe('ReminderBanner', () => {
  it('reminds of the monthly contribution, never of prices [R29]', () => {
    const onOpen = vi.fn()
    const onClose = vi.fn()
    render(<ReminderBanner month="dicembre" amount="CHF 500" onOpen={onOpen} onClose={onClose} />)
    expect(screen.getByRole('status')).toHaveTextContent('Promemoria: il versamento di dicembre (CHF 500) ti aspetta.')
    fireEvent.click(screen.getByRole('button', { name: 'Vai al piano' }))
    expect(onOpen).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }))
    expect(onClose).toHaveBeenCalled()
  })
})
