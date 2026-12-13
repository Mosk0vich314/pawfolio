import { SCHEMA_VERSION, SETTINGS_KEY, USER_META_KEYS, openDb } from './db'
import type { Settings, UserMeta } from './db'
import { positions } from '../domain/portfolio'
import type { CashMove, Trade } from '../domain/portfolio'

interface Snapshot {
  trades: Trade[]
  cash: CashMove[]
  settings: Settings | null
  /** User data kept in meta (USER_META_KEYS); absent in files exported before it existed. */
  meta?: UserMeta
}

/** Settings as written to a file: the GitHub token never leaves the device. */
function stripSecrets(s: Settings | undefined): Settings | null {
  if (!s) return null
  const { githubToken: _token, ...rest } = s
  return rest
}

function serialize(snap: Snapshot, exportedAt: string): string {
  return JSON.stringify({ schemaVersion: SCHEMA_VERSION, exportedAt, ...snap }, null, 2)
}

type MetaStore = { get(key: string): Promise<unknown> }

/** The user data kept in meta, with empty lists for keys never written. */
async function readUserMeta(store: MetaStore): Promise<UserMeta> {
  const [customListings, planHistory, rebalances] = await Promise.all(USER_META_KEYS.map((k) => store.get(k)))
  return {
    customListings: (customListings as UserMeta['customListings'] | undefined) ?? [],
    planHistory: (planHistory as UserMeta['planHistory'] | undefined) ?? [],
    rebalances: (rebalances as UserMeta['rebalances'] | undefined) ?? [],
  }
}

/**
 * The whole local data as one JSON document: schemaVersion, exportedAt, trades, cash, settings without the token,
 * and meta with the user data of USER_META_KEYS.
 */
export async function exportAll(): Promise<string> {
  const db = await openDb()
  const tx = db.transaction(['trades', 'cash', 'settings', 'meta'])
  const [trades, cash, settings, meta] = await Promise.all([
    tx.objectStore('trades').getAll(),
    tx.objectStore('cash').getAll(),
    tx.objectStore('settings').get(SETTINGS_KEY),
    readUserMeta(tx.objectStore('meta')),
  ])
  return serialize({ trades, cash, settings: stripSecrets(settings), meta }, new Date().toISOString())
}

const invalid = (what: string) => new Error(`File non valido: ${what}.`)
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isString = (v: unknown): v is string => typeof v === 'string'
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isPositive = (v: unknown): v is number => isNumber(v) && v > 0
const isNonNegative = (v: unknown): v is number => isNumber(v) && v >= 0
const ISO_DATE = /^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/

/** A real calendar date as YYYY-MM-DD, or an ISO instant starting with one. */
function isIsoDate(v: unknown): v is string {
  if (!isString(v)) return false
  const m = ISO_DATE.exec(v)
  if (!m || Number.isNaN(Date.parse(v))) return false
  const day = new Date(`${m[1]}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === m[1]
}

function checkTrade(t: unknown): asserts t is Trade {
  if (
    !isObject(t) ||
    !isString(t.id) ||
    !isIsoDate(t.date) ||
    !isString(t.listingId) ||
    (t.side !== 'BUY' && t.side !== 'SELL') ||
    !isPositive(t.qty) ||
    !isPositive(t.price) ||
    !isString(t.currency) ||
    !isPositive(t.fxToBase) ||
    !isObject(t.costs) ||
    !['commission', 'fxSpread', 'stampDuty', 'total'].every((k) => isNonNegative((t.costs as Record<string, unknown>)[k])) ||
    (t.source !== 'plan' && t.source !== 'manual') ||
    (t.reason !== undefined && !isString(t.reason))
  ) {
    throw invalid('un\'operazione non ha il formato atteso')
  }
}

function checkCash(c: unknown): asserts c is CashMove {
  if (
    !isObject(c) ||
    !isString(c.id) ||
    !isString(c.date) ||
    !isNonNegative(c.amountBase) ||
    !['contribution', 'deposit', 'custody_fee', 'withdrawal'].includes(c.kind as string)
  ) {
    throw invalid('un movimento di cassa non ha il formato atteso')
  }
}

function checkSettings(s: unknown): asserts s is Settings {
  const plan = isObject(s) ? s.plan : undefined
  if (
    !isObject(s) ||
    !isString(s.base) ||
    !isString(s.profileId) ||
    !isString(s.presetId) ||
    typeof s.real !== 'boolean' ||
    !isNumber(s.inflation) ||
    !isObject(plan) ||
    !isNumber(plan.monthly) ||
    !isObject(plan.targets) ||
    !Object.values(plan.targets).every(isNumber) ||
    !isNumber(plan.yearlyIncreasePct) ||
    !isString(plan.startMonth) ||
    (s.gistId !== undefined && !isString(s.gistId)) ||
    (s.lastRebalanceSuggestion !== undefined && !isString(s.lastRebalanceSuggestion)) ||
    (s.horizonYears !== undefined && !isNumber(s.horizonYears))
  ) {
    throw invalid('le impostazioni non hanno il formato atteso')
  }
}

function checkMeta(m: unknown): asserts m is Partial<UserMeta> {
  const listOf = (v: unknown, ok: (x: unknown) => boolean) => v === undefined || (Array.isArray(v) && v.every(ok))
  if (
    !isObject(m) ||
    !listOf(m.customListings, (x) => isObject(x) && isString(x.yahoo) && isString(x.addedAt)) ||
    !listOf(m.planHistory, (x) => isObject(x) && isString(x.month) && isNumber(x.monthly)) ||
    !listOf(m.rebalances, isString)
  ) {
    throw invalid('i dati aggiuntivi non hanno il formato atteso')
  }
}

function checkUniqueIds(rows: Array<{ id: string }>, what: string): void {
  if (new Set(rows.map((r) => r.id)).size !== rows.length) throw invalid(`${what} con identificativo ripetuto`)
}

/** Parses and fully validates an export; throws an Italian Error before anything is written. */
function parseExport(json: string): Snapshot {
  let doc: unknown
  try {
    doc = JSON.parse(json)
  } catch {
    throw invalid('non è un JSON leggibile')
  }
  if (!isObject(doc)) throw invalid('il contenuto non è un oggetto')
  if (doc.schemaVersion !== SCHEMA_VERSION) {
    throw new Error('File non supportato: la versione dei dati non è quella attesa.')
  }
  const { trades, cash, settings, meta } = doc
  if (!Array.isArray(trades)) throw invalid('mancano le operazioni')
  if (!Array.isArray(cash)) throw invalid('manca la cassa')
  if (!('settings' in doc)) throw invalid('mancano le impostazioni')
  trades.forEach(checkTrade)
  cash.forEach(checkCash)
  checkUniqueIds(trades as Trade[], 'operazioni')
  checkUniqueIds(cash as CashMove[], 'movimenti di cassa')
  try {
    positions(trades as Trade[])
  } catch {
    throw invalid('una vendita supera le quote possedute alla sua data')
  }
  if (settings !== null) checkSettings(settings)
  if (meta !== undefined) checkMeta(meta)
  return {
    trades: trades as Trade[],
    cash: cash as CashMove[],
    settings: settings as Settings | null,
    meta: meta === undefined ? undefined : { customListings: [], planHistory: [], rebalances: [], ...meta },
  }
}

/**
 * Replaces the local data with an export. The file is validated completely first; then, in one transaction, a
 * copy of the current data is kept in meta.lastAutoBackup and the stores are rewritten, so a failure leaves the
 * previous data untouched. The local GitHub token and gist id are kept; a file without settings leaves the local
 * settings as they are, and a file without meta (exported before it existed) leaves the local user meta as it is.
 */
export async function importAll(json: string): Promise<void> {
  const incoming = parseExport(json)
  const db = await openDb()
  const tx = db.transaction(['trades', 'cash', 'settings', 'meta'], 'readwrite')
  tx.done.catch(() => {})
  try {
    const [trades, cash, settings, meta] = await Promise.all([
      tx.objectStore('trades').getAll(),
      tx.objectStore('cash').getAll(),
      tx.objectStore('settings').get(SETTINGS_KEY),
      readUserMeta(tx.objectStore('meta')),
    ])
    if (trades.length || cash.length || settings) {
      const at = new Date().toISOString()
      await tx.objectStore('meta').put(
        { at, json: serialize({ trades, cash, settings: stripSecrets(settings), meta }, at) },
        'lastAutoBackup',
      )
    }
    await tx.objectStore('trades').clear()
    await tx.objectStore('cash').clear()
    for (const t of incoming.trades) await tx.objectStore('trades').put(t)
    for (const c of incoming.cash) await tx.objectStore('cash').put(c)
    if (incoming.settings) {
      const merged: Settings = { ...incoming.settings }
      delete merged.githubToken
      if (settings?.githubToken) merged.githubToken = settings.githubToken
      if (settings?.gistId) merged.gistId = settings.gistId
      await tx.objectStore('settings').put(merged, SETTINGS_KEY)
    }
    if (incoming.meta) for (const k of USER_META_KEYS) await tx.objectStore('meta').put(incoming.meta[k], k)
    await tx.done
  } catch {
    try {
      tx.abort()
    } catch {
      // already finished
    }
    throw new Error('Importazione non riuscita: i dati precedenti sono rimasti intatti.')
  }
}
