import 'fake-indexeddb/auto'
import { afterEach, beforeEach, vi } from 'vitest'
import { getMeta, putCash, putTrade, saveSettings, setMeta } from '../data/db'
import { DATA_URL } from '../data/prices'
import { resetDb } from '../data/test-helpers'
import { loadAppData, loadHistories } from './useAppData'
import { NOW, SWDA, VWRL, moves, quotes, settings, shortFx, shortHistories, trades } from './test-fixtures'

const files: Record<string, unknown> = {
  [`${DATA_URL}/quotes.json`]: quotes,
  [`${DATA_URL}/history/VWRL.SW.json`]: shortHistories['VWRL.SW'],
  [`${DATA_URL}/history/SWDA.SW.json`]: shortHistories['SWDA.SW'],
  [`${DATA_URL}/fx/USDCHF.json`]: { yahoo: 'USDCHF=X', currency: 'CHF', adjusted: true, closes: shortFx.USDCHF },
}

const serve = (url: string) =>
  url in files ? Promise.resolve(new Response(JSON.stringify(files[url]))) : Promise.resolve(new Response('', { status: 404 }))

beforeEach(async () => {
  await resetDb()
  await saveSettings(settings())
  for (const t of trades) await putTrade(t)
  for (const m of moves) await putCash(m)
})
afterEach(() => vi.unstubAllGlobals())

describe('loadAppData', () => {
  it('loads the stored data, the quotes and the histories the screens need', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => serve(url)))
    const d = await loadAppData(NOW)
    expect(d.settings?.plan.monthly).toBe(500)
    expect(d.trades).toHaveLength(2)
    expect(d.moves).toHaveLength(2)
    expect(d.quotes).toEqual(quotes)
    expect(d.quotesProblem).toBeNull()
    expect(Object.keys(d.histories).sort()).toEqual(['SWDA.SW', 'VWRL.SW'])
    expect(d.fx.USDCHF).toEqual(shortFx.USDCHF)
    expect(await getMeta('lastQuotes')).toEqual(quotes)
  })

  it('falls back to the last known quotes when the download fails', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => serve(url)))
    await loadAppData(NOW)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const d = await loadAppData(NOW)
    expect(d.quotes).toEqual(quotes)
    expect(d.quotesProblem).toBe('no-prices')
    expect(d.histories).toEqual({})
  })

  it('reports offline when the browser says so', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const d = await loadAppData(NOW)
    expect(d.quotes).toBeNull()
    expect(d.quotesProblem).toBe('offline')
    vi.restoreAllMocks()
  })
})

describe('loadAppData with the user data in meta', () => {
  it('adds the tickers the user added, keeps unquoted ones pending and reads the habit history', async () => {
    const q = { ...quotes, quotes: { ...quotes.quotes, AAPL: { price: 200, prevClose: 199, currency: 'USD', asOf: '2026-12-11', stale: false } } }
    vi.stubGlobal('fetch', vi.fn((url: string) => (url.endsWith('quotes.json') ? Promise.resolve(new Response(JSON.stringify(q))) : serve(url))))
    await setMeta('customListings', [{ yahoo: 'AAPL', addedAt: NOW }, { yahoo: 'NESN.SW', addedAt: NOW }])
    await setMeta('planHistory', [{ month: '2026-11', monthly: 500 }])
    await setMeta('rebalances', ['2026-06-01'])
    await setMeta('reminderMonth', '2026-12')
    await setMeta('lastSync', '2026-12-10T08:00:00.000Z')
    const d = await loadAppData(NOW)
    expect(d.listings.find((l) => l.yahoo === 'AAPL')).toMatchObject({ id: 'yahoo:AAPL', currency: 'USD', breadth: 'single' })
    expect(d.pendingTickers).toEqual(['NESN.SW'])
    expect(d.planHistory).toEqual([{ month: '2026-11', monthly: 500 }])
    expect(d.rebalances).toEqual(['2026-06-01'])
    expect(d.reminderMonth).toBe('2026-12')
    expect(d.lastSync).toBe('2026-12-10T08:00:00.000Z')
  })

  it('reloads the stored data without downloading the quotes or known histories again', async () => {
    const fetch = vi.fn((url: string) => serve(url))
    vi.stubGlobal('fetch', fetch)
    const first = await loadAppData(NOW)
    fetch.mockClear()
    await putCash({ id: 'c3', date: '2026-12-11', amountBase: 100, kind: 'contribution' })
    const again = await loadAppData(NOW, first)
    expect(fetch).not.toHaveBeenCalled()
    expect(again.moves).toHaveLength(3)
    expect(again.quotes).toEqual(quotes)
    expect(Object.keys(again.histories).sort()).toEqual(['SWDA.SW', 'VWRL.SW'])
  })
})

describe('loadHistories', () => {
  it('downloads only the missing histories and FX pairs of the given listings', async () => {
    const fetch = vi.fn((url: string) => serve(url))
    vi.stubGlobal('fetch', fetch)
    const d = await loadAppData(NOW)
    const base = { ...d, histories: { 'VWRL.SW': d.histories['VWRL.SW'] }, fx: {} }
    fetch.mockClear()
    const more = await loadHistories(base, [VWRL.id, SWDA.id])
    expect(fetch.mock.calls.map(([u]) => u).sort()).toEqual([`${DATA_URL}/fx/USDCHF.json`, `${DATA_URL}/history/SWDA.SW.json`])
    expect(Object.keys(more.histories)).toEqual(['SWDA.SW'])
    expect(more.fx.USDCHF).toEqual(shortFx.USDCHF)
    expect(more.failed).toEqual([])
  })
})
