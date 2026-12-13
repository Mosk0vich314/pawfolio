import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { exportAll, importAll } from './backup'
import { getMeta, getSettings, listCash, listTrades, putCash, putTrade, saveSettings, setMeta } from './db'
import { cashMove, resetDb, settings, trade } from './test-helpers'

beforeEach(async () => {
  vi.restoreAllMocks()
  await resetDb()
})

describe('exportAll / importAll', () => {
  it('round-trips trades, cash and settings', async () => {
    await putTrade(trade('t1'))
    await putTrade(trade('t2', { side: 'SELL', qty: 1 }))
    await putCash(cashMove('c1'))
    await saveSettings(settings({ lastRebalanceSuggestion: '2026-06-01' }))
    const json = await exportAll()

    await resetDb()
    expect(await listTrades()).toEqual([])
    await importAll(json)

    expect((await listTrades()).map((t) => t.id).sort()).toEqual(['t1', 't2'])
    expect(await listTrades()).toContainEqual(trade('t2', { side: 'SELL', qty: 1 }))
    expect(await listCash()).toEqual([cashMove('c1')])
    expect(await getSettings()).toEqual(settings({ lastRebalanceSuggestion: '2026-06-01' }))
  })

  it('accepts trades dated with an ISO instant and a sale of everything held', async () => {
    const json = JSON.stringify({
      schemaVersion: 1,
      exportedAt: 'x',
      trades: [trade('b', { date: '2026-11-03T09:30:00.000Z' }), trade('s', { date: '2026-11-04', side: 'SELL', qty: 2 })],
      cash: [cashMove('c', { amountBase: 0 })],
      settings: null,
    })
    await importAll(json)
    expect((await listTrades()).map((t) => t.id)).toEqual(['b', 's'])
  })

  it('round-trips a deposit outside the plan', async () => {
    await putCash(cashMove('d1', { kind: 'deposit', amountBase: 50 }))
    const json = await exportAll()
    await resetDb()
    await importAll(json)
    expect(await listCash()).toEqual([cashMove('d1', { kind: 'deposit', amountBase: 50 })])
  })

  it('writes schemaVersion and exportedAt', async () => {
    const doc = JSON.parse(await exportAll())
    expect(doc.schemaVersion).toBe(1)
    expect(new Date(doc.exportedAt).toISOString()).toBe(doc.exportedAt)
    expect(doc.trades).toEqual([])
    expect(doc.cash).toEqual([])
    expect(doc.settings).toBeNull()
  })

  it('never exports the GitHub token', async () => {
    await saveSettings(settings({ githubToken: 'github_pat_SECRET', gistId: 'abc123' }))
    const json = await exportAll()
    expect(json).not.toContain('github_pat_SECRET')
    expect(JSON.parse(json).settings.githubToken).toBeUndefined()
  })

  it('keeps the local token and gist when importing settings', async () => {
    await saveSettings(settings({ githubToken: 'local-token', gistId: 'local-gist', real: true }))
    const incoming = JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-12-01T10:00:00.000Z',
      trades: [],
      cash: [],
      settings: settings({ real: false, gistId: 'other-gist' }),
    })
    await importAll(incoming)
    const s = await getSettings()
    expect(s?.real).toBe(false)
    expect(s?.githubToken).toBe('local-token')
    expect(s?.gistId).toBe('local-gist')
  })

  it('leaves the local settings alone when the file has none', async () => {
    await saveSettings(settings({ githubToken: 'local-token' }))
    await importAll(JSON.stringify({ schemaVersion: 1, exportedAt: 'x', trades: [], cash: [], settings: null }))
    expect((await getSettings())?.githubToken).toBe('local-token')
  })

  it('keeps an automatic copy of the previous data in meta.lastAutoBackup', async () => {
    await putTrade(trade('old'))
    await saveSettings(settings({ githubToken: 'local-token' }))
    const incoming = JSON.stringify({ schemaVersion: 1, exportedAt: 'x', trades: [trade('new')], cash: [], settings: null })
    await importAll(incoming)

    const backup = await getMeta<{ at: string; json: string }>('lastAutoBackup')
    expect(backup).toBeDefined()
    const doc = JSON.parse(backup!.json)
    expect(doc.schemaVersion).toBe(1)
    expect(doc.trades.map((t: { id: string }) => t.id)).toEqual(['old'])
    expect(backup!.json).not.toContain('local-token')
    expect((await listTrades()).map((t) => t.id)).toEqual(['new'])
  })

  it('carries the user data kept in meta: added tickers, plan history and rebalances', async () => {
    const custom = [{ yahoo: 'NESN.SW', addedAt: '2026-12-01T10:00:00.000Z' }]
    const history = [{ month: '2026-11', monthly: 500 }]
    await setMeta('customListings', custom)
    await setMeta('planHistory', history)
    await setMeta('rebalances', ['2026-06-01'])
    await setMeta('lastQuotes', { generatedAt: 'x', quotes: {} })
    const json = await exportAll()
    expect(JSON.parse(json).meta).toEqual({ customListings: custom, planHistory: history, rebalances: ['2026-06-01'] })

    await resetDb()
    await importAll(json)
    expect(await getMeta('customListings')).toEqual(custom)
    expect(await getMeta('planHistory')).toEqual(history)
    expect(await getMeta('rebalances')).toEqual(['2026-06-01'])
    expect(await getMeta('lastQuotes')).toBeUndefined()
  })

  it('exports empty user meta when there is none and keeps the local one for files without meta', async () => {
    expect(JSON.parse(await exportAll()).meta).toEqual({ customListings: [], planHistory: [], rebalances: [] })
    await setMeta('customListings', [{ yahoo: 'NESN.SW', addedAt: 'x' }])
    await importAll(JSON.stringify({ schemaVersion: 1, exportedAt: 'x', trades: [], cash: [], settings: null }))
    expect(await getMeta('customListings')).toEqual([{ yahoo: 'NESN.SW', addedAt: 'x' }])
  })

  it('keeps the projection horizon in the settings', async () => {
    await saveSettings(settings({ horizonYears: 30 }))
    const json = await exportAll()
    await resetDb()
    await importAll(json)
    expect((await getSettings())?.horizonYears).toBe(30)
  })

  it('does not overwrite the automatic copy with an empty database', async () => {
    await putTrade(trade('old'))
    await importAll(JSON.stringify({ schemaVersion: 1, exportedAt: 'x', trades: [], cash: [], settings: null }))
    await resetDb()
    await importAll(JSON.stringify({ schemaVersion: 1, exportedAt: 'x', trades: [trade('n')], cash: [], settings: null }))
    expect(await getMeta('lastAutoBackup')).toBeUndefined()
  })
})

describe('import rejects invalid file and keeps data', () => {
  const valid = () => ({ schemaVersion: 1, exportedAt: 'x', trades: [trade('new')], cash: [], settings: null })
  const bad: Array<[string, string]> = [
    ['not JSON', '{oops'],
    ['not an object', '[1,2]'],
    ['wrong schemaVersion', JSON.stringify({ ...valid(), schemaVersion: 2 })],
    ['missing schemaVersion', JSON.stringify({ ...valid(), schemaVersion: undefined })],
    ['missing trades', JSON.stringify({ ...valid(), trades: undefined })],
    ['missing cash', JSON.stringify({ ...valid(), cash: undefined })],
    ['missing settings', JSON.stringify({ ...valid(), settings: undefined })],
    ['trades not an array', JSON.stringify({ ...valid(), trades: {} })],
    ['trade with bad side', JSON.stringify({ ...valid(), trades: [trade('x', { side: 'HOLD' as 'BUY' })] })],
    ['trade with NaN-like qty', JSON.stringify({ ...valid(), trades: [{ ...trade('x'), qty: 'two' }] })],
    ['duplicate trade ids', JSON.stringify({ ...valid(), trades: [trade('x'), trade('x')] })],
    ['cash with bad kind', JSON.stringify({ ...valid(), cash: [{ ...cashMove('c'), kind: 'gift' }] })],
    ['trade with a date that is not ISO', JSON.stringify({ ...valid(), trades: [trade('x', { date: '03.11.2026' })] })],
    ['trade with an impossible date', JSON.stringify({ ...valid(), trades: [trade('x', { date: '2026-02-30' })] })],
    ['trade with zero quantity', JSON.stringify({ ...valid(), trades: [trade('x', { qty: 0 })] })],
    ['trade with a negative quantity', JSON.stringify({ ...valid(), trades: [trade('x', { qty: -2 })] })],
    ['trade with zero price', JSON.stringify({ ...valid(), trades: [trade('x', { price: 0 })] })],
    ['trade with zero FX rate', JSON.stringify({ ...valid(), trades: [trade('x', { fxToBase: 0 })] })],
    ['trade with negative costs', JSON.stringify({ ...valid(), trades: [trade('x', { costs: { commission: -1, stampDuty: 0, fxSpread: 0, total: -1 } })] })],
    ['cash with a negative amount', JSON.stringify({ ...valid(), cash: [cashMove('c', { amountBase: -5 })] })],
    [
      'a sale of more than was held on its date',
      JSON.stringify({ ...valid(), trades: [trade('b', { date: '2026-11-03', qty: 2 }), trade('s', { date: '2026-11-01', side: 'SELL', qty: 1 })] }),
    ],
    ['settings without plan', JSON.stringify({ ...valid(), settings: { ...settings(), plan: undefined } })],
    ['settings with a text horizon', JSON.stringify({ ...valid(), settings: { ...settings(), horizonYears: '20' } })],
    ['meta not an object', JSON.stringify({ ...valid(), meta: [] })],
    ['added ticker without symbol', JSON.stringify({ ...valid(), meta: { customListings: [{ addedAt: 'x' }] } })],
    ['plan history with a text amount', JSON.stringify({ ...valid(), meta: { planHistory: [{ month: '2026-11', monthly: '500' }] } })],
    ['rebalances not dates', JSON.stringify({ ...valid(), meta: { rebalances: [3] } })],
  ]

  it.each(bad)('%s', async (_name, json) => {
    await putTrade(trade('keep'))
    await saveSettings(settings({ githubToken: 'tok' }))

    const err = await importAll(json).then(
      () => null,
      (e: unknown) => e,
    )
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toMatch(/non valido|non supportat/i)

    expect((await listTrades()).map((t) => t.id)).toEqual(['keep'])
    expect((await getSettings())?.githubToken).toBe('tok')
    expect(await getMeta('lastAutoBackup')).toBeUndefined()
  })

  it('rolls everything back when a write fails midway', async () => {
    await putTrade(trade('keep'))
    await putCash(cashMove('keepc'))
    const json = JSON.stringify({
      ...valid(),
      trades: [trade('a'), trade('b')],
      cash: [cashMove('c')],
    })
    let calls = 0
    const orig = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof orig>) {
      if (++calls === 2) throw new Error('disk full')
      return orig.apply(this, args)
    })

    await expect(importAll(json)).rejects.toThrow(/intatti/)
    vi.restoreAllMocks()

    expect((await listTrades()).map((t) => t.id)).toEqual(['keep'])
    expect((await listCash()).map((c) => c.id)).toEqual(['keepc'])
    expect(await getMeta('lastAutoBackup')).toBeUndefined()
  })
})
