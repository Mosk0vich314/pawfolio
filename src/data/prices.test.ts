import { afterEach, describe, expect, it, vi } from 'vitest'
import { DATA_URL, isStale, loadFxHistory, loadHistory, loadQuotes } from './prices'

afterEach(() => vi.unstubAllGlobals())

const jsonResponse = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), init)

describe('loadQuotes / loadHistory', () => {
  it('fetches quotes.json from DATA_URL', async () => {
    const quotes = { generatedAt: '2026-12-11T20:00:00Z', quotes: {} }
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(quotes))
    vi.stubGlobal('fetch', fetchMock)
    expect(await loadQuotes()).toEqual(quotes)
    expect(fetchMock).toHaveBeenCalledWith(`${DATA_URL}/quotes.json`)
  })

  it('fetches history by yahoo symbol', async () => {
    const hist = { yahoo: 'VWRL.SW', currency: 'CHF', adjusted: true, closes: [['2026-12-11', 120]] }
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(hist))
    vi.stubGlobal('fetch', fetchMock)
    expect(await loadHistory('VWRL.SW')).toEqual(hist)
    expect(fetchMock).toHaveBeenCalledWith(`${DATA_URL}/history/VWRL.SW.json`)
  })

  it('fetches FX history by pair', async () => {
    const fx = { yahoo: 'USDCHF=X', currency: 'CHF', adjusted: true, closes: [['2026-12-11', 0.8]] }
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(fx))
    vi.stubGlobal('fetch', fetchMock)
    expect(await loadFxHistory('USDCHF')).toEqual(fx)
    expect(fetchMock).toHaveBeenCalledWith(`${DATA_URL}/fx/USDCHF.json`)
  })

  it('throws an Italian error with the HTTP status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 404 })))
    await expect(loadQuotes()).rejects.toThrow(/404/)
    await expect(loadHistory('XXXX')).rejects.toThrow(/Impossibile caricare/)
  })

  it('throws an Italian error when offline and nothing is cached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(loadQuotes()).rejects.toThrow(/Impossibile caricare/)
  })
})

describe('isStale', () => {
  it('is false on Monday morning for Friday prices', () => {
    expect(isStale('2026-12-11', '2026-12-14T08:00:00+01:00')).toBe(false)
  })
  it('is true on Wednesday for Monday prices', () => {
    expect(isStale('2026-12-07', '2026-12-09T10:00:00+01:00')).toBe(true)
  })
  it('is false for prices of today and of the previous weekday', () => {
    expect(isStale('2026-12-09', '2026-12-09T10:00:00+01:00')).toBe(false)
    expect(isStale('2026-12-08', '2026-12-09T10:00:00+01:00')).toBe(false)
  })
  it('is true on Tuesday for Friday prices (Monday and Tuesday both passed)', () => {
    expect(isStale('2026-12-11', '2026-12-15T10:00:00+01:00')).toBe(true)
  })
  it('does not count the weekend', () => {
    expect(isStale('2026-12-11', '2026-12-13T12:00:00+01:00')).toBe(false)
  })
  it('uses the Zurich calendar day, not UTC', () => {
    // 23:30 UTC on Monday is already Tuesday in Zurich.
    expect(isStale('2026-12-11', '2026-12-14T23:30:00Z')).toBe(true)
    expect(isStale('2026-12-11', '2026-12-14T22:30:00Z')).toBe(false)
  })
  it('accepts a plain date as now', () => {
    expect(isStale('2026-12-11', '2026-12-14')).toBe(false)
    expect(isStale('2026-12-07', '2026-12-09')).toBe(true)
  })
  it('is true for an empty or invalid date', () => {
    expect(isStale('', '2026-12-09T10:00:00+01:00')).toBe(true)
    expect(isStale('not a date', '2026-12-09T10:00:00+01:00')).toBe(true)
  })
  it('is false for a date in the future', () => {
    expect(isStale('2026-12-20', '2026-12-09T10:00:00+01:00')).toBe(false)
  })
})
