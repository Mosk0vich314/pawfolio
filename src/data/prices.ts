import type { HistoryFile, QuotesFile } from '../domain/types'

/** The GitHub repository that holds the app and the downloaded prices. */
export const OWNER = 'Mosk0vich314'
export const REPO = 'pawfolio'

/** Where the scheduled workflow publishes quotes.json, history/<yahoo>.json and tickers.json. */
export const DATA_URL = `https://raw.githubusercontent.com/${OWNER}/${REPO}/main/data`

// Offline reading of these files is provided by Workbox runtime caching (NetworkFirst, see vite.config.ts);
// the loaders themselves only use fetch.
async function getJson<T>(url: string, what: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(url)
  } catch {
    throw new Error(`Impossibile caricare ${what}: nessuna connessione e nessuna copia salvata.`)
  }
  if (!res.ok) throw new Error(`Impossibile caricare ${what} (errore ${res.status}).`)
  return (await res.json()) as T
}

export function loadQuotes(): Promise<QuotesFile> {
  return getJson<QuotesFile>(`${DATA_URL}/quotes.json`, 'i prezzi')
}

export function loadHistory(yahoo: string): Promise<HistoryFile> {
  return getJson<HistoryFile>(`${DATA_URL}/history/${encodeURIComponent(yahoo)}.json`, `lo storico di ${yahoo}`)
}

/** Daily FX closes of a pair such as 'USDCHF' (one unit of USD in CHF), same format as a price history. */
export function loadFxHistory(pair: string): Promise<HistoryFile> {
  return getJson<HistoryFile>(`${DATA_URL}/fx/${encodeURIComponent(pair)}.json`, `il cambio ${pair}`)
}

const zurichDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Zurich',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const PLAIN_DATE = /^\d{4}-\d{2}-\d{2}$/

/** YYYY-MM-DD of an instant in Europe/Zurich; a plain date is taken as that local date; null if unreadable. */
function zurichDate(now: string): string | null {
  if (PLAIN_DATE.test(now)) return now
  const t = new Date(now)
  return Number.isNaN(t.getTime()) ? null : zurichDay.format(t)
}

function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86_400_000
}

/**
 * True when more than one weekday (Mon-Fri, Europe/Zurich calendar) lies between `asOf` (the market date of the
 * prices) and today: Friday prices are still fresh on Monday, Monday prices are stale on Wednesday. Market
 * holidays are not known here and count as weekdays. An empty or unreadable `asOf` is stale.
 */
export function isStale(asOf: string, now: string): boolean {
  const today = zurichDate(now)
  if (!PLAIN_DATE.test(asOf) || today === null) return true
  const from = dayNumber(asOf)
  const to = dayNumber(today)
  if (Number.isNaN(from)) return true
  // Any gap of four or more days holds at least two weekdays.
  const gap = to - from
  if (gap >= 4) return true
  let weekdays = 0
  for (let day = from + 1; day <= to; day++) {
    const dow = new Date(day * 86_400_000).getUTCDay()
    if (dow !== 0 && dow !== 6) weekdays++
  }
  return weekdays > 1
}
