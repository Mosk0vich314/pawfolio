import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dispatchPrices, requestTicker } from './github'
import { saveSettings } from './db'
import { resetDb, settings } from './test-helpers'

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)))
const FILE = '{"tickers":["VWRL.SW","SSAC.SW"],"fx":["USDCHF"]}\n'
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

beforeEach(async () => {
  await resetDb()
  await saveSettings(settings({ githubToken: 'github_pat_TEST' }))
})
afterEach(() => vi.unstubAllGlobals())

function mockApi(overrides: { put?: Response; file?: string } = {}) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (method === 'GET') return json({ sha: 'sha123', content: b64(overrides.file ?? FILE), encoding: 'base64' })
    if (method === 'PUT') return overrides.put ?? json({ content: { sha: 'sha456' } })
    if (method === 'POST') return new Response(null, { status: 204 })
    throw new Error('unexpected ' + method + ' ' + url)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('requestTicker', () => {
  it('PUTs the updated tickers.json, then dispatches the workflow', async () => {
    const fetchMock = mockApi()
    const result = await requestTicker('IWDA.AS')

    expect(result).toEqual({ added: true })
    const calls = fetchMock.mock.calls.map(([url, init]) => [init?.method ?? 'GET', url])
    expect(calls).toEqual([
      ['GET', 'https://api.github.com/repos/Mosk0vich314/pawfolio/contents/data/tickers.json?ref=main'],
      ['PUT', 'https://api.github.com/repos/Mosk0vich314/pawfolio/contents/data/tickers.json'],
      ['POST', 'https://api.github.com/repos/Mosk0vich314/pawfolio/actions/workflows/prices.yml/dispatches'],
    ])

    const put = fetchMock.mock.calls[1][1]!
    const putBody = JSON.parse(put.body as string)
    expect(putBody.sha).toBe('sha123')
    expect(putBody.branch).toBe('main')
    expect(JSON.parse(unb64(putBody.content))).toEqual({ tickers: ['VWRL.SW', 'SSAC.SW', 'IWDA.AS'], fx: ['USDCHF'] })
    expect((put.headers as Record<string, string>).Authorization).toBe('Bearer github_pat_TEST')

    const post = fetchMock.mock.calls[2][1]!
    expect(JSON.parse(post.body as string)).toEqual({ ref: 'main' })
  })

  it('does not PUT a ticker that is already present, but still dispatches', async () => {
    const fetchMock = mockApi()
    const result = await requestTicker('ssac.sw')
    expect(result).toEqual({ added: false })
    expect(fetchMock.mock.calls.map(([, init]) => init?.method ?? 'GET')).toEqual(['GET', 'POST'])
  })

  it('stops with an Italian error including the status when the PUT fails', async () => {
    const fetchMock = mockApi({ put: json({ message: 'Resource not accessible' }, 403) })
    await expect(requestTicker('IWDA.AS')).rejects.toThrow(/403/)
    expect(fetchMock.mock.calls.map(([, init]) => init?.method ?? 'GET')).toEqual(['GET', 'PUT'])
  })

  it('never answers from the browser cache', async () => {
    const fetchMock = mockApi()
    await requestTicker('IWDA.AS')
    for (const [, init] of fetchMock.mock.calls) expect(init?.cache).toBe('no-store')
  })

  it('explains a 409: someone else changed the file in the meantime', async () => {
    mockApi({ put: json({ message: 'sha does not match' }, 409) })
    await expect(requestTicker('IWDA.AS')).rejects.toThrow(/409.*aggiornato.*riprova/i)
  })

  it('says in Italian that the tickers list is not valid when the file cannot be read', async () => {
    mockApi({ file: '{not json' })
    await expect(requestTicker('IWDA.AS')).rejects.toThrow("Elenco dei titoli non valido")
    mockApi({ file: '{"tickers":"VWRL.SW"}' })
    await expect(requestTicker('IWDA.AS')).rejects.toThrow("Elenco dei titoli non valido")
    mockApi({ file: '{"tickers":["VWRL.SW",3]}' })
    await expect(requestTicker('IWDA.AS')).rejects.toThrow("Elenco dei titoli non valido")
  })

  it('reports a network or CORS failure without a status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(requestTicker('IWDA.AS')).rejects.toThrow(/impossibile contattare GitHub/i)
  })

  it('needs a token', async () => {
    await saveSettings(settings())
    vi.stubGlobal('fetch', vi.fn())
    await expect(requestTicker('IWDA.AS')).rejects.toThrow(/token/i)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('rejects an invalid symbol before calling GitHub', async () => {
    vi.stubGlobal('fetch', vi.fn())
    await expect(requestTicker('  ')).rejects.toThrow(/simbolo/i)
    await expect(requestTicker('A B/../C')).rejects.toThrow(/simbolo/i)
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('dispatchPrices', () => {
  it('surfaces the HTTP status on failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })))
    await expect(dispatchPrices()).rejects.toThrow(/404/)
  })
})
