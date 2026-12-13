import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'
import type { CashMove, Trade } from '../domain/portfolio'
import type { PlanSettings } from '../domain/plan'

export const SCHEMA_VERSION = 1

export interface Settings {
  /** Base currency, e.g. 'CHF'. */
  base: string
  profileId: string
  presetId: string
  plan: PlanSettings
  /** Show values in today's money. */
  real: boolean
  /** Yearly inflation as a fraction. */
  inflation: number
  /** GitHub token; local only, never exported or synced. */
  githubToken?: string
  /** Private gist used by sync. */
  gistId?: string
  /** ISO date of the last rebalancing suggestion shown. */
  lastRebalanceSuggestion?: string
  /** Projection horizon chosen on the forecast screen, in years; DEFAULT_SETTINGS.horizonYears when absent. */
  horizonYears?: number
}

/** A Yahoo symbol the user added outside the catalog; the app treats it as a single stock (ruling R-27). */
export interface CustomListing {
  yahoo: string
  /** ISO instant. */
  addedAt: string
}

/** A change of the plan's monthly amount, kept in the history and the backup; `month` is YYYY-MM. */
export interface PlanChange {
  month: string
  monthly: number
}

/**
 * Meta keys that hold user data and travel with export, import and sync: customListings (CustomListing[]),
 * planHistory (PlanChange[]), rebalances (ISO dates on which a rebalancing suggestion was acted on).
 */
export const USER_META_KEYS = ['customListings', 'planHistory', 'rebalances'] as const
export type UserMetaKey = (typeof USER_META_KEYS)[number]
export type UserMeta = { customListings: CustomListing[]; planHistory: PlanChange[]; rebalances: string[] }

/** Last automatic copy of the data replaced by an import: `json` is a full export. */
export interface AutoBackup {
  at: string
  json: string
}

interface PawfolioDB extends DBSchema {
  trades: { key: string; value: Trade }
  cash: { key: string; value: CashMove }
  /** A single record under SETTINGS_KEY. */
  settings: { key: string; value: Settings }
  /**
   * Key/value: schemaVersion, lastAutoBackup, lastSync, lastQuotes, reminderMonth (YYYY-MM of the last contribution
   * reminder shown) and the user data in USER_META_KEYS.
   */
  meta: { key: string; value: unknown }
}

export type PawfolioDb = IDBPDatabase<PawfolioDB>

const DB_NAME = 'pawfolio'
export const SETTINGS_KEY = 'main'

let dbPromise: Promise<PawfolioDb> | null = null
let persistRequested = false

function requestPersistence(): void {
  if (persistRequested) return
  persistRequested = true
  // Best effort: asks the browser not to evict the data under storage pressure.
  try {
    void navigator.storage?.persist?.()?.catch(() => {})
  } catch {
    // no storage manager: nothing to do
  }
}

/** Opens (once) the database, creating the stores on first use. */
export function openDb(): Promise<PawfolioDb> {
  requestPersistence()
  dbPromise ??= openDB<PawfolioDB>(DB_NAME, SCHEMA_VERSION, {
    upgrade(db, _old, _new, tx) {
      db.createObjectStore('trades', { keyPath: 'id' })
      db.createObjectStore('cash', { keyPath: 'id' })
      db.createObjectStore('settings')
      db.createObjectStore('meta')
      void tx.objectStore('meta').put(SCHEMA_VERSION, 'schemaVersion')
    },
  })
  return dbPromise
}

/** Closes the connection; the next openDb() opens a new one. */
export async function closeDb(): Promise<void> {
  if (!dbPromise) return
  const p = dbPromise
  dbPromise = null
  try {
    ;(await p).close()
  } catch {
    // the open itself failed: nothing to close
  }
}

export async function listTrades(): Promise<Trade[]> {
  return (await openDb()).getAll('trades')
}
export async function putTrade(t: Trade): Promise<void> {
  await (await openDb()).put('trades', t)
}
export async function deleteTrade(id: string): Promise<void> {
  await (await openDb()).delete('trades', id)
}

export async function listCash(): Promise<CashMove[]> {
  return (await openDb()).getAll('cash')
}
export async function putCash(c: CashMove): Promise<void> {
  await (await openDb()).put('cash', c)
}
export async function deleteCash(id: string): Promise<void> {
  await (await openDb()).delete('cash', id)
}

export async function getSettings(): Promise<Settings | undefined> {
  return (await openDb()).get('settings', SETTINGS_KEY)
}
export async function saveSettings(s: Settings): Promise<void> {
  await (await openDb()).put('settings', s, SETTINGS_KEY)
}
/** Merges `patch` into the saved settings; fails when none are saved yet. */
export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const db = await openDb()
  const tx = db.transaction('settings', 'readwrite')
  const current = await tx.store.get(SETTINGS_KEY)
  if (!current) {
    tx.abort()
    await tx.done.catch(() => {})
    throw new Error('Impostazioni non ancora salvate.')
  }
  const next = { ...current, ...patch }
  await tx.store.put(next, SETTINGS_KEY)
  await tx.done
  return next
}

export async function getMeta<T = unknown>(key: string): Promise<T | undefined> {
  return (await (await openDb()).get('meta', key)) as T | undefined
}
export async function setMeta(key: string, value: unknown): Promise<void> {
  await (await openDb()).put('meta', value, key)
}
