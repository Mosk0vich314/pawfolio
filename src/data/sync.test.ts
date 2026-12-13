import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getMeta, getSettings, listTrades, putTrade, saveSettings } from './db'
import { pull, push } from './sync'
import { resetDb, settings, trade } from './test-helpers'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

beforeEach(async () => {
  await resetDb()
})
afterEach(() => vi.unstubAllGlobals())

describe('push', () => {
  it('creates a private gist the first time and remembers its id', async () => {
    await saveSettings(settings({ githubToken: 'tok' }))
    await putTrade(trade('t1'))
    const fetchMock = vi.fn().mockResolvedValue(json({ id: 'gist42' }, 201))
    vi.stubGlobal('fetch', fetchMock)

    await push()

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.github.com/gists')
    expect(init.method).toBe('POST')
    const body = JSON.parse(init.body)
    expect(body.public).toBe(false)
    const content = body.files['pawfolio.json'].content as string
    expect(JSON.parse(content).trades[0].id).toBe('t1')
    expect(content).not.toContain('"tok"')
    expect((await getSettings())?.gistId).toBe('gist42')
    expect(typeof (await getMeta('lastSync'))).toBe('string')
  })

  it('PATCHes the existing gist', async () => {
    await saveSettings(settings({ githubToken: 'tok', gistId: 'g1' }))
    const fetchMock = vi.fn().mockResolvedValue(json({}))
    vi.stubGlobal('fetch', fetchMock)
    await push()
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.github.com/gists/g1')
    expect(fetchMock.mock.calls[0][1].method).toBe('PATCH')
  })

  it('needs a token', async () => {
    await saveSettings(settings())
    vi.stubGlobal('fetch', vi.fn())
    await expect(push()).rejects.toThrow(/token/i)
  })

  it('surfaces the HTTP status', async () => {
    await saveSettings(settings({ githubToken: 'tok', gistId: 'g1' }))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 401)))
    await expect(push()).rejects.toThrow(/401/)
  })
})

describe('pull', () => {
  const remote = (trades: unknown[]) =>
    JSON.stringify({ schemaVersion: 1, exportedAt: 'x', trades, cash: [], settings: null })

  it('replaces local data through importAll and keeps the token', async () => {
    await saveSettings(settings({ githubToken: 'tok', gistId: 'g1' }))
    await putTrade(trade('local'))
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(json({ files: { 'pawfolio.json': { content: remote([trade('remote')]) } } })),
    )
    await pull()
    expect((await listTrades()).map((t) => t.id)).toEqual(['remote'])
    expect((await getSettings())?.githubToken).toBe('tok')
  })

  it('downloads a truncated file from its raw url', async () => {
    await saveSettings(settings({ githubToken: 'tok', gistId: 'g1' }))
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json({ files: { 'pawfolio.json': { truncated: true, raw_url: 'https://gist.githubusercontent.com/x/raw/pawfolio.json' } } }),
      )
      .mockResolvedValueOnce(new Response(remote([trade('big')])))
    vi.stubGlobal('fetch', fetchMock)
    await pull()
    expect(fetchMock.mock.calls[1][0]).toBe('https://gist.githubusercontent.com/x/raw/pawfolio.json')
    expect((await listTrades()).map((t) => t.id)).toEqual(['big'])
  })

  it('refuses a raw url on another host', async () => {
    await saveSettings(settings({ githubToken: 'tok', gistId: 'g1' }))
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ files: { 'pawfolio.json': { truncated: true, raw_url: 'https://evil.example/x' } } }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(pull()).rejects.toThrow(/indirizzo/i)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects an invalid gist and keeps local data', async () => {
    await saveSettings(settings({ githubToken: 'tok', gistId: 'g1' }))
    await putTrade(trade('local'))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ files: { 'pawfolio.json': { content: '{bad' } } })))
    await expect(pull()).rejects.toThrow(/non valido/i)
    expect((await listTrades()).map((t) => t.id)).toEqual(['local'])
  })

  it('fails when the gist has no pawfolio file', async () => {
    await saveSettings(settings({ githubToken: 'tok', gistId: 'g1' }))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ files: {} })))
    await expect(pull()).rejects.toThrow(/pawfolio/i)
  })

  it('needs a gist id', async () => {
    await saveSettings(settings({ githubToken: 'tok' }))
    vi.stubGlobal('fetch', vi.fn())
    await expect(pull()).rejects.toThrow(/non configurata/i)
  })
})
