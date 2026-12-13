import { useEffect, useState } from 'react'
import catalogJson from '../../catalog/ch.json'
import { validateCatalog } from '../domain/catalog'
import type { HistoryFile, QuotesFile, Series } from '../domain/types'
import { getMeta, getSettings, listCash, listTrades, setMeta } from '../data/db'
import { loadFxHistory, loadHistory, loadQuotes } from '../data/prices'
import { neededData } from './model'
import type { AppData } from './model'

const LISTINGS = validateCatalog(catalogJson)
const LAST_QUOTES = 'lastQuotes'

const orElse = <T>(p: Promise<T>, fallback: T): Promise<T> => p.catch(() => fallback)

/**
 * Loads everything the home and forecast screens need. Never rejects: missing storage gives empty data, a failed
 * quotes download falls back to the last quotes kept in IndexedDB, failed histories are simply absent.
 */
export async function loadAppData(now: string): Promise<AppData> {
  const [settings, trades, moves] = await Promise.all([
    orElse(getSettings(), undefined),
    orElse(listTrades(), []),
    orElse(listCash(), []),
  ])

  let quotes: QuotesFile | null = null
  let quotesProblem: AppData['quotesProblem'] = null
  try {
    quotes = await loadQuotes()
    await orElse(setMeta(LAST_QUOTES, quotes), undefined)
  } catch {
    quotesProblem = typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'no-prices'
    quotes = (await orElse(getMeta<QuotesFile>(LAST_QUOTES), undefined)) ?? null
  }

  const need = neededData({ settings: settings ?? null, trades, listings: LISTINGS })
  const [hs, fs] = await Promise.all([
    Promise.allSettled(need.histories.map((y) => loadHistory(y))),
    Promise.allSettled(need.fxPairs.map((p) => loadFxHistory(p))),
  ])
  const histories: Record<string, HistoryFile> = {}
  hs.forEach((r, i) => {
    if (r.status === 'fulfilled' && Array.isArray(r.value?.closes)) histories[need.histories[i]] = r.value
  })
  const fx: Record<string, Series> = {}
  fs.forEach((r, i) => {
    if (r.status === 'fulfilled' && Array.isArray(r.value?.closes)) fx[need.fxPairs[i]] = r.value.closes
  })

  return { now, settings: settings ?? null, trades, moves, listings: LISTINGS, quotes, quotesProblem, histories, fx }
}

/** The app's data, loaded once on mount; null while loading. */
export function useAppData(): AppData | null {
  const [data, setData] = useState<AppData | null>(null)
  useEffect(() => {
    let alive = true
    void loadAppData(new Date().toISOString()).then((d) => {
      if (alive) setData(d)
    })
    return () => {
      alive = false
    }
  }, [])
  return data
}
