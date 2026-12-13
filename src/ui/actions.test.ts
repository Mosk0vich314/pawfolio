import 'fake-indexeddb/auto'
import { beforeEach } from 'vitest'
import { getMeta, getSettings, listCash, listTrades, saveSettings } from '../data/db'
import { cashMove, resetDb, trade } from '../data/test-helpers'
import {
  addCustomListing,
  markReminderShown,
  patchSettings,
  recordContribution,
  recordDeposit,
  recordRebalance,
  recordTrade,
  savePlan,
  saveToken,
  undoTrade,
} from './actions'
import { NOW, VWRL, settings } from './test-fixtures'

beforeEach(async () => {
  await resetDb()
})

describe('patchSettings', () => {
  it('creates the settings from the defaults, with an empty plan, the first time', async () => {
    const s = await patchSettings({ inflation: 0.02 }, NOW)
    expect(s).toMatchObject({
      base: 'CHF',
      profileId: 'ch',
      presetId: 'neobroker',
      real: true,
      inflation: 0.02,
      plan: { monthly: 0, targets: {}, yearlyIncreasePct: 0, startMonth: '2026-12' },
    })
    expect(await getSettings()).toEqual(s)
  })

  it('merges into the saved settings', async () => {
    await saveSettings(settings({ githubToken: 'tok' }))
    await patchSettings({ horizonYears: 30, real: false }, NOW)
    expect(await getSettings()).toEqual(settings({ githubToken: 'tok', horizonYears: 30, real: false }))
  })
})

describe('savePlan', () => {
  const plan = (monthly: number) => ({ monthly, targets: { [VWRL.id]: 1 }, yearlyIncreasePct: 0, startMonth: '2026-12' })

  it("records this month's planned amount, with the yearly increases so far", async () => {
    await savePlan({ monthly: 500, targets: { [VWRL.id]: 1 }, yearlyIncreasePct: 10, startMonth: '2025-06' }, NOW)
    expect(await getMeta('planHistory')).toEqual([{ month: '2026-12', monthly: 550 }])
  })

  it('saves the plan and records each change of the monthly amount, one per month', async () => {
    await savePlan(plan(500), NOW)
    await savePlan(plan(400), NOW)
    expect((await getSettings())?.plan).toEqual(plan(400))
    expect(await getMeta('planHistory')).toEqual([{ month: '2026-12', monthly: 400 }])

    await savePlan(plan(600), '2027-02-03T10:00:00Z')
    await savePlan(plan(600), '2027-03-03T10:00:00Z')
    expect(await getMeta('planHistory')).toEqual([
      { month: '2026-12', monthly: 400 },
      { month: '2027-02', monthly: 600 },
    ])
  })
})

describe('recordContribution', () => {
  it('writes the contribution and its trades together, with a plan change when given', async () => {
    const move = cashMove('c1', { date: '2026-12-11' })
    const t = trade('t1', { date: '2026-12-11' })
    await recordContribution({ move, trades: [t], planChange: { month: '2027-01', monthly: 515 } })
    expect(await listCash()).toEqual([move])
    expect(await listTrades()).toEqual([t])
    expect(await getMeta('planHistory')).toEqual([{ month: '2027-01', monthly: 515 }])
  })
})

describe('recordDeposit', () => {
  it('records a deposit outside the plan, without trades', async () => {
    await recordDeposit(200.004, '2026-12-11')
    const [c] = await listCash()
    expect(c).toMatchObject({ date: '2026-12-11', amountBase: 200, kind: 'deposit' })
    expect(await listTrades()).toEqual([])
  })
})

describe('recordTrade', () => {
  it('stores the trade', async () => {
    await recordTrade(trade('t9', { side: 'SELL', reason: 'Serve liquidità' }))
    expect((await listTrades())[0].reason).toBe('Serve liquidità')
  })
})

describe('addCustomListing', () => {
  it('stores the symbol in upper case once', async () => {
    await addCustomListing(' nesn.sw ', NOW)
    await addCustomListing('NESN.SW', NOW)
    expect(await getMeta('customListings')).toEqual([{ yahoo: 'NESN.SW', addedAt: NOW }])
  })
})

describe('recordRebalance', () => {
  it('remembers the suggestion date, and the rebalance only when acted on', async () => {
    await saveSettings(settings())
    await recordRebalance('2026-12-11', false)
    expect((await getSettings())?.lastRebalanceSuggestion).toBe('2026-12-11')
    expect(await getMeta('rebalances')).toBeUndefined()
    await recordRebalance('2027-12-11', true)
    expect(await getMeta('rebalances')).toEqual(['2027-12-11'])
  })
})

describe('markReminderShown / saveToken', () => {
  it('remembers the month of the reminder', async () => {
    await markReminderShown('2026-12')
    expect(await getMeta('reminderMonth')).toBe('2026-12')
  })

  it('stores and removes the token', async () => {
    await saveToken('github_pat_X', NOW)
    expect((await getSettings())?.githubToken).toBe('github_pat_X')
    await saveToken(null, NOW)
    expect((await getSettings())?.githubToken).toBeUndefined()
  })
})

describe('undoTrade', () => {
  it('deletes one trade and leaves the others', async () => {
    await recordTrade(trade('a'))
    await recordTrade(trade('b'))
    await undoTrade('b')
    expect((await listTrades()).map((t) => t.id)).toEqual(['a'])
  })
})
