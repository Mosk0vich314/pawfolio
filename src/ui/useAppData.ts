import { useCallback, useEffect, useMemo, useState } from 'react'
import catalogJson from '../../catalog/ch.json'
import { validateCatalog } from '../domain/catalog'
import type { HistoryFile, QuotesFile, Series } from '../domain/types'
import { getMeta, getSettings, listCash, listTrades, setMeta } from '../data/db'
import type { CustomListing, PlanChange } from '../data/db'
import { loadFxHistory, loadHistory, loadQuotes } from '../data/prices'
import { effectiveSettings, neededData, withCustomListings } from './model'
import type { AppData } from './model'

const CATALOG = validateCatalog(catalogJson)
const LAST_QUOTES = 'lastQuotes'

const orElse = <T,>(p: Promise<T>, fallback: T): Promise<T> => p.catch(() => fallback)

/** Downloads the given histories and FX pairs; the ones that fail are listed in `failed` instead of rejecting. */
async function download(symbols: string[], pairs: string[]): Promise<{ histories: Record<string, HistoryFile>; fx: Record<string, Series>; failed: string[] }> {
  const [hs, fs] = await Promise.all([
    Promise.allSettled(symbols.map((y) => loadHistory(y))),
    Promise.allSettled(pairs.map((p) => loadFxHistory(p))),
  ])
  const histories: Record<string, HistoryFile> = {}
  const fx: Record<string, Series> = {}
  const failed: string[] = []
  hs.forEach((r, i) => {
    if (r.status === 'fulfilled' && Array.isArray(r.value?.closes)) histories[symbols[i]] = r.value
    else failed.push(symbols[i])
  })
  fs.forEach((r, i) => {
    if (r.status === 'fulfilled' && Array.isArray(r.value?.closes)) fx[pairs[i]] = r.value.closes
    else failed.push(pairs[i])
  })
  return { histories, fx, failed }
}

/**
 * Loads everything the screens need. Never rejects: missing storage gives empty data, a failed quotes download
 * falls back to the last quotes kept in IndexedDB, failed histories are simply absent. With `prev` (a reload after
 * a write) the quotes and the histories already loaded are reused, so only the stored data is read again.
 */
export async function loadAppData(now: string, prev?: AppData): Promise<AppData> {
  const [settings, trades, moves, custom, planHistory, rebalances, reminderMonth, lastSync] = await Promise.all([
    orElse(getSettings(), undefined),
    orElse(listTrades(), []),
    orElse(listCash(), []),
    orElse(getMeta<CustomListing[]>('customListings'), undefined),
    orElse(getMeta<PlanChange[]>('planHistory'), undefined),
    orElse(getMeta<string[]>('rebalances'), undefined),
    orElse(getMeta<string>('reminderMonth'), undefined),
    orElse(getMeta<string>('lastSync'), undefined),
  ])

  let quotes: QuotesFile | null = null
  let quotesProblem: AppData['quotesProblem'] = null
  if (prev) {
    quotes = prev.quotes
    quotesProblem = prev.quotesProblem
  } else {
    try {
      quotes = await loadQuotes()
      await orElse(setMeta(LAST_QUOTES, quotes), undefined)
    } catch {
      quotesProblem = typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'no-prices'
      quotes = (await orElse(getMeta<QuotesFile>(LAST_QUOTES), undefined)) ?? null
    }
  }

  const { listings, pending } = withCustomListings(CATALOG, custom ?? [], quotes, trades)
  const need = neededData({ settings: settings ?? null, trades, listings })
  const got = await download(
    need.histories.filter((y) => !prev?.histories[y]),
    need.fxPairs.filter((p) => !prev?.fx[p]),
  )

  return {
    now,
    settings: settings ?? null,
    trades,
    moves,
    listings,
    quotes,
    quotesProblem,
    histories: { ...prev?.histories, ...got.histories },
    fx: { ...prev?.fx, ...got.fx },
    pendingTickers: pending,
    planHistory: planHistory ?? [],
    rebalances: rebalances ?? [],
    reminderMonth: reminderMonth ?? null,
    lastSync: lastSync ?? null,
  }
}

/**
 * Downloads the histories and FX pairs of `listingIds` that `d` does not hold yet (catalog cards, diary, trades),
 * except the symbols and pairs in `skip` (downloads that already failed).
 */
export function loadHistories(d: AppData, listingIds: string[], skip: ReadonlySet<string> = new Set()) {
  const { base } = effectiveSettings(d.settings)
  const ids = new Set(listingIds)
  const wanted = d.listings.filter((l) => ids.has(l.id))
  const missing = (have: Record<string, unknown>) => (k: string) => !have[k] && !skip.has(k)
  const symbols = [...new Set(wanted.map((l) => l.historyYahoo))].filter(missing(d.histories)).sort()
  const pairs = [...new Set(wanted.flatMap((l) => [l.currency, l.historyCurrency]))]
    .filter((c) => c !== base)
    .map((c) => `${c}${base}`)
    .filter(missing(d.fx))
    .sort()
  return download(symbols, pairs)
}

/** The app's data, loaded once on mount (null while loading), and `reload` to read the stored data again after a write. */
export function useAppData(): { data: AppData | null; reload: () => Promise<void> } {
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
  const reload = useCallback(async () => {
    const prev = data ?? undefined
    setData(await loadAppData(new Date().toISOString(), prev))
  }, [data])
  return { data, reload }
}

/**
 * `data` with the histories of `listingIds` added once downloaded; `loading` while a download runs. Histories that
 * fail are not asked again while the app is open.
 */
export function useHistories(data: AppData | null, listingIds: string[]): { data: AppData | null; loading: boolean } {
  const [extra, setExtra] = useState<{ histories: Record<string, HistoryFile>; fx: Record<string, Series>; failed: Set<string> }>({
    histories: {},
    fx: {},
    failed: new Set(),
  })
  const [loading, setLoading] = useState(false)
  const key = listingIds.join('|')
  const merged = useMemo(
    () => (data ? { ...data, histories: { ...extra.histories, ...data.histories }, fx: { ...extra.fx, ...data.fx } } : null),
    [data, extra],
  )

  useEffect(() => {
    if (!merged || !key) return
    let alive = true
    setLoading(true)
    void loadHistories(merged, key.split('|'), extra.failed).then((got) => {
      if (!alive) return
      setLoading(false)
      if (!Object.keys(got.histories).length && !Object.keys(got.fx).length && !got.failed.length) return
      setExtra((e) => ({
        histories: { ...e.histories, ...got.histories },
        fx: { ...e.fx, ...got.fx },
        failed: new Set([...e.failed, ...got.failed]),
      }))
    })
    return () => {
      alive = false
    }
    // `merged` changes when the extra data arrives; only the key and the stored data decide what to download.
  }, [key, data])
  return { data: merged, loading }
}
