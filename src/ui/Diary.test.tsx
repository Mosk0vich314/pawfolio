import { fireEvent, render, screen, within } from '@testing-library/react'
import { vi } from 'vitest'
import { reviewDecision } from '../domain/diary'
import type { Trade } from '../domain/portfolio'
import { Diary } from './Diary'
import type { AppData } from './model'
import { buildDiary } from './models/diary'
import { NOW, catalog, history, moves, quotes, settings, trades } from './test-fixtures'

const manualBuy: Trade = {
  ...trades[1],
  id: 'm1',
  date: '2026-05-04',
  source: 'manual',
  qty: 2,
  price: 100,
  fxToBase: 0.9,
  reason: 'Più peso ai paesi sviluppati',
}
const manualSell: Trade = { ...trades[0], id: 'm2', date: '2026-11-20', side: 'SELL', qty: 1, price: 145, source: 'manual', reason: 'Mi servono i soldi' }

const histories = {
  'VWRL.SW': history('VWRL.SW', 'CHF', [['2026-01-02', 120], ['2026-05-04', 130], ['2026-11-20', 145], ['2026-12-11', 150]]),
  'SWDA.SW': history('SWDA.SW', 'USD', [['2026-01-02', 90], ['2026-05-04', 100], ['2026-12-11', 110]]),
}
const fx = { USDCHF: [['2026-01-02', 0.9], ['2026-05-04', 0.9], ['2026-12-11', 0.8]] as [string, number][] }

const data = (over: Partial<AppData> = {}): AppData => ({
  now: NOW,
  settings: settings(),
  trades: [...trades, manualBuy, manualSell],
  moves,
  listings: catalog,
  quotes,
  quotesProblem: null,
  histories,
  fx,
  ...over,
})

describe('buildDiary', () => {
  it('lists the trades with a reason, newest first, leaving out plain plan trades', () => {
    expect(buildDiary(data()).map((e) => e.id)).toEqual(['m2', 'm1'])
  })

  it('compares a buy after six months with the same money in VWRL.SW [R32]', () => {
    const e = buildDiary(data()).find((x) => x.id === 'm1')!
    const swdaChf: [string, number][] = [['2026-01-02', 81], ['2026-05-04', 90], ['2026-12-11', 88]]
    const r = reviewDecision(manualBuy, swdaChf, histories['VWRL.SW'].closes, '2026-12-11')
    expect(e.review).toEqual({ due: true, label: r.label, mine: r.decisionValue, other: r.alternativeValue, otherName: 'Con VWRL.SW' })
    expect(e.reviewFrom).toBe('04.11.2026')
  })

  it('compares a sale with having kept the position, once six months have passed', () => {
    const e = buildDiary(data()).find((x) => x.id === 'm2')!
    expect(e.review).toMatchObject({ due: false, label: 'Il confronto sarà pronto dopo sei mesi', otherName: 'Tenendo' })
    expect(e.reviewFrom).toBe('20.05.2027')
  })

  it('labels a rebalancing sale from the plan as such, with no review date', () => {
    const rebalance: Trade = { ...manualSell, id: 'r1', source: 'plan', reason: 'Ribilanciamento annuale' }
    render(<Diary entries={buildDiary(data({ trades: [...trades, rebalance] }))} base="CHF" />)
    expect(screen.getByText('Vendita per il ribilanciamento: nessun confronto.')).toBeInTheDocument()
    expect(screen.queryByText(/Acquisto del piano/)).not.toBeInTheDocument()
  })

  it('offers to undo only the last trade recorded from the trade screen', () => {
    expect(buildDiary(data()).map((e) => [e.id, e.undoable])).toEqual([
      ['m2', true],
      ['m1', false],
    ])
    // Ids made by newId carry the time they were recorded: a back-dated sale recorded last is the one to undo.
    const at = (ms: number) => `t-${ms.toString(36)}-abcd1234`
    const late = { ...manualSell, id: at(Date.UTC(2026, 11, 11)), date: '2026-11-20' }
    const early = { ...manualBuy, id: at(Date.UTC(2026, 11, 12)), date: '2026-05-04' }
    expect(buildDiary(data({ trades: [...trades, early, late] })).find((e) => e.undoable)?.id).toBe(early.id)
  })

  it('does not offer to undo a buy whose removal would leave a later sale without shares', () => {
    const sell = { ...manualSell, id: 's', listingId: manualBuy.listingId, date: '2026-06-01', qty: 2, reason: '' , source: 'plan' as const }
    const entries = buildDiary(data({ trades: [manualBuy, sell] }))
    expect(entries.find((e) => e.id === manualBuy.id)?.undoable).toBe(false)
  })

  it('says when the comparison cannot be made', () => {
    const e = buildDiary(data({ histories: {} })).find((x) => x.id === 'm1')!
    expect(e.review).toBeNull()
  })
})

describe('Diary', () => {
  it('shows each entry with its reason and its review', () => {
    render(<Diary entries={buildDiary(data())} base="CHF" />)
    const items = screen.getAllByRole('listitem')
    expect(within(items[0]).getByText('Mi servono i soldi')).toBeInTheDocument()
    expect(within(items[0]).getByText(/Vendita · 20.11.2026/)).toBeInTheDocument()
    expect(within(items[0]).getByText('Il confronto sarà pronto dopo sei mesi, dal 20.05.2027.')).toBeInTheDocument()
    expect(within(items[1]).getByText('Più peso ai paesi sviluppati')).toBeInTheDocument()
    expect(within(items[1]).getByText(/Acquisto · 04.05.2026 · SWDA/)).toBeInTheDocument()
    expect(within(items[1]).getByText('Con VWRL.SW')).toBeInTheDocument()
    expect(within(items[1]).getByText('La tua scelta')).toBeInTheDocument()
  })

  it('asks for confirmation before undoing the last trade, then says it is done', async () => {
    const onUndo = vi.fn().mockResolvedValue(undefined)
    render(<Diary entries={buildDiary(data())} base="CHF" onUndo={onUndo} />)
    expect(screen.getAllByRole('button', { name: 'Annulla questa operazione' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Annulla questa operazione' }))
    expect(screen.getByText(/sarà cancellata/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'No, tienila' }))
    expect(onUndo).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Annulla questa operazione' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sì, cancellala' }))
    expect(onUndo).toHaveBeenCalledWith('m2')
    expect(await screen.findByText('Operazione cancellata.')).toBeInTheDocument()
  })

  it('shows why an undo failed', async () => {
    const onUndo = vi.fn().mockRejectedValue(new Error('Disco pieno.'))
    render(<Diary entries={buildDiary(data())} base="CHF" onUndo={onUndo} />)
    fireEvent.click(screen.getByRole('button', { name: 'Annulla questa operazione' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sì, cancellala' }))
    expect(await screen.findByText('Disco pieno.')).toBeInTheDocument()
  })

  it('explains the diary when it is empty', () => {
    render(<Diary entries={[]} base="CHF" />)
    expect(screen.getByText(/Qui finiscono gli acquisti e le vendite fuori dal piano/)).toBeInTheDocument()
  })
})
