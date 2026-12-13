import 'fake-indexeddb/auto'
import { afterEach, beforeEach, vi } from 'vitest'
import { getMeta, putCash, putTrade, saveSettings } from '../data/db'
import { DATA_URL } from '../data/prices'
import { resetDb } from '../data/test-helpers'
import { loadAppData } from './useAppData'
import { NOW, moves, quotes, settings, shortFx, shortHistories, trades } from './test-fixtures'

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
