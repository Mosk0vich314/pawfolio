import { allocateContribution, plannedAmount } from '../../domain/plan'
import type { AppData } from '../model'
import { portfolioNow } from '../model'
import { PROFILE, presetOf } from '../profile'
import { AGGS, NOW, VWRL, catalog, moves, quotes, settings, shortFx, shortHistories, trades } from '../test-fixtures'
import { buildPlanView, checkPlanForm, contributionRecords, previewContribution, shouldRemind } from './plan'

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
const pendingMonth = { moves: moves.slice(0, 1) }
const ids = (() => {
  let n = 0
  return (p: string) => `${p}${++n}`
})

describe('unreadable portfolio data', () => {
  it('does not blame the prices when a sale sells more than was held', () => {
    const bad = { ...trades[0], id: 'bad', date: '2026-10-01', side: 'SELL' as const, qty: 3 }
    const p = previewContribution(data({ trades: [...trades, bad], ...pendingMonth }), 500)
    expect(p.error).toMatch(/Dati del portafoglio non leggibili/)
  })
})

describe('buildPlanView', () => {
  it('without a plan offers the catalog to set one up', () => {
    const v = buildPlanView(data({ settings: null }))
    expect(v.configured).toBe(false)
    expect(v.funds.map((f) => f.ticker)).toContain('VWRL')
  })

  it("shows this month's status, the planned amount and the targets", () => {
    const v = buildPlanView(data(pendingMonth))
    expect(v).toMatchObject({ configured: true, month: 'dicembre', status: 'pending', planned: 500, base: 'CHF' })
    // 2000 paid in, 10 x 138 + 1.68 and 5 x 108 x 0.81 + 2 spent.
    expect(v.cash).toBeCloseTo(178.92, 6)
    expect(v.targets).toEqual([{ listingId: VWRL.id, ticker: 'VWRL', name: VWRL.name, weight: 1 }])
    expect(buildPlanView(data()).status).toBe('done')
  })

  it('stays pending after a deposit outside the plan, which goes into the cash', () => {
    const deposit = { id: 'd1', date: '2026-12-10', amountBase: 50, kind: 'deposit' as const }
    const v = buildPlanView(data({ moves: [...pendingMonth.moves, deposit] }))
    expect(v.status).toBe('pending')
    expect(v.cash).toBeCloseTo(228.92, 6)
  })

  it('suggests a rebalance only when a class is more than 5 points off and a year has passed [R13]', () => {
    expect(buildPlanView(data()).rebalance).toBeNull()
    const plan = { ...settings().plan, targets: { [VWRL.id]: 0.6, [AGGS.id]: 0.4 } }
    const v = buildPlanView(data({ settings: settings({ plan }) }))
    expect(v.rebalance?.sells.map((r) => [r.ticker, r.amountBase])).toEqual([
      ['SWDA', 440],
      ['VWRL', 336],
    ])
    expect(v.rebalance?.buys.map((r) => [r.ticker, r.amountBase])).toEqual([['AGGS', 776]])
    expect(buildPlanView(data({ settings: settings({ plan, lastRebalanceSuggestion: '2026-03-01' }) })).rebalance).toBeNull()
  })
})

describe('previewContribution', () => {
  it('spends the amount and the idle cash on the plan, leaving the rest in cash [R12]', () => {
    const d = data(pendingMonth)
    const p = previewContribution(d, 500)
    const { valuation, cash } = portfolioNow(d)
    const direct = allocateContribution({
      amount: 500,
      cash,
      plan: settings().plan,
      valuation: valuation!,
      quotes,
      listings: catalog,
      base: 'CHF',
      preset: presetOf('neo'),
      profile: PROFILE,
    })
    expect(p.error).toBeNull()
    expect(p.leftover).toBe(direct.leftoverCash)
    expect(p.orders).toEqual(direct.orders.map((o) => ({ ...o, ticker: 'VWRL' })))
  })

  it('names the funds without a price instead of failing', () => {
    const plan = { ...settings().plan, targets: { [VWRL.id]: 0.5, [AGGS.id]: 0.5 } }
    const p = previewContribution(data({ settings: settings({ plan }) }), 500)
    expect(p.error).toBe('Mancano i prezzi di AGGS: il versamento si potrà confermare quando arrivano.')
    expect(p.orders).toEqual([])
  })

  it('needs a positive amount', () => {
    expect(previewContribution(data(), 0).error).toBe("L'importo deve essere maggiore di zero.")
  })
})

describe('contributionRecords', () => {
  it('records the contribution and the plan purchases, without a reason', () => {
    const d = data(pendingMonth)
    const p = previewContribution(d, 500)
    const r = contributionRecords(d, 500, p, ids())
    expect(r.move).toEqual({ id: 'c1', date: '2026-12-11', amountBase: 500, kind: 'contribution' })
    expect(r.trades).toEqual(
      p.orders.map((o, i) => ({
        id: `t${i + 2}`,
        date: '2026-12-11',
        listingId: o.listingId,
        side: 'BUY',
        qty: o.qty,
        price: 150,
        currency: 'CHF',
        fxToBase: 1,
        costs: o.estCost,
        source: 'plan',
      })),
    )
    expect(r.planChange).toBeUndefined()
  })

  it('records the planned amount raised by the yearly increase [R14]', () => {
    const plan = { ...settings().plan, startMonth: '2025-06', yearlyIncreasePct: 10 }
    const d = data({ ...pendingMonth, settings: settings({ plan }), planHistory: [{ month: '2025-06', monthly: 500 }] })
    const r = contributionRecords(d, 550, previewContribution(d, 550), ids())
    expect(r.planChange).toEqual({ month: '2026-12', monthly: 550 })
    expect(contributionRecords(d, 700, previewContribution(d, 700), ids()).planChange).toBeUndefined()
  })
})

describe('shouldRemind [R29]', () => {
  it('reminds once a month while the contribution is pending', () => {
    expect(shouldRemind(data(pendingMonth))).toBe(true)
    expect(shouldRemind(data({ ...pendingMonth, reminderMonth: '2026-12' }))).toBe(false)
    expect(shouldRemind(data({ ...pendingMonth, reminderMonth: '2026-11' }))).toBe(true)
    expect(shouldRemind(data())).toBe(false)
    expect(shouldRemind(data({ ...pendingMonth, settings: null }))).toBe(false)
  })
})

describe('checkPlanForm', () => {
  const form = { monthly: '300', increase: '0', weights: { [VWRL.id]: '100' }, startMonth: '2026-12' }

  it('turns the form into a plan with weights as fractions', () => {
    expect(checkPlanForm({ ...form, weights: { [VWRL.id]: '60', [AGGS.id]: '40', x: '' } })).toEqual({
      errors: [],
      plan: { monthly: 300, targets: { [VWRL.id]: 0.6, [AGGS.id]: 0.4 }, yearlyIncreasePct: 0, startMonth: '2026-12' },
    })
  })

  it("re-anchors the plan to this month when the amount or the increase changes, so increases do not stack", () => {
    const current = { plan: { monthly: 500, targets: { [VWRL.id]: 1 }, yearlyIncreasePct: 10, startMonth: '2025-06' }, planned: 550 }
    const f = { ...form, monthly: '550', increase: '10', weights: { [VWRL.id]: '60', [AGGS.id]: '40' }, current }
    // Same amount and increase: only the weights change.
    expect(checkPlanForm(f).plan).toMatchObject({ monthly: 500, yearlyIncreasePct: 10, startMonth: '2025-06' })
    // New amount: it is this month's amount, raised from next January.
    const raised = checkPlanForm({ ...f, monthly: '600' }).plan!
    expect(raised).toMatchObject({ monthly: 600, startMonth: '2026-12' })
    expect(plannedAmount(raised, '2026-12')).toBe(600)
    expect(plannedAmount(raised, '2027-01')).toBe(660)
    // New increase only: today's amount is kept.
    expect(checkPlanForm({ ...f, increase: '5' }).plan).toMatchObject({ monthly: 550, yearlyIncreasePct: 5, startMonth: '2026-12' })
  })

  it('explains what is wrong', () => {
    const r = checkPlanForm({ ...form, monthly: '0', increase: '-1', weights: { [VWRL.id]: '90' } })
    expect(r.plan).toBeNull()
    expect(r.errors).toEqual([
      "L'importo mensile deve essere maggiore di zero.",
      "L'aumento annuale deve essere tra 0% e 50%.",
      'I pesi devono sommare a 100% (ora 90%).',
    ])
  })
})
