// Writes to IndexedDB on behalf of the screens. The screens never touch storage themselves: App calls these and
// then reloads the data (ruling R-20).
import { deleteTrade, getMeta, getSettings, openDb, saveSettings, setMeta, updateSettings } from '../data/db'
import type { CustomListing, PlanChange, Settings } from '../data/db'
import { monthKey, plannedAmount } from '../domain/plan'
import type { PlanSettings } from '../domain/plan'
import type { CashMove, Trade } from '../domain/portfolio'
import { DEFAULT_SETTINGS } from './defaults'

/** A fresh id for a trade or a cash movement. */
export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** Settings before the user has chosen anything: the defaults and an empty plan (no amount, no funds). */
export function initialSettings(now: string): Settings {
  return {
    base: DEFAULT_SETTINGS.base,
    profileId: DEFAULT_SETTINGS.profileId,
    presetId: DEFAULT_SETTINGS.presetId,
    plan: { monthly: 0, targets: {}, yearlyIncreasePct: 0, startMonth: monthKey(now) },
    real: DEFAULT_SETTINGS.real,
    inflation: DEFAULT_SETTINGS.inflation,
  }
}

/** Merges `patch` into the saved settings, creating them from the defaults the first time. */
export async function patchSettings(patch: Partial<Settings>, now: string): Promise<Settings> {
  if (!(await getSettings())) await saveSettings(initialSettings(now))
  return updateSettings(patch)
}

/** Adds a plan amount to the history; a second change in the same month replaces the first. */
function withChange(history: PlanChange[], change: PlanChange): PlanChange[] {
  const last = history[history.length - 1]
  if (last?.month === change.month) return [...history.slice(0, -1), change]
  if (last?.monthly === change.monthly) return history
  return [...history, change]
}

/** Saves the plan and records this month's planned amount when it changed (kept in the history and the backup). */
export async function savePlan(plan: PlanSettings, now: string): Promise<void> {
  await patchSettings({ plan }, now)
  const history = (await getMeta<PlanChange[]>('planHistory')) ?? []
  const month = monthKey(now)
  await setMeta('planHistory', withChange(history, { month, monthly: plannedAmount(plan, month) }))
}

/**
 * Writes a monthly contribution and the plan's purchases in one transaction. `planChange` records a planned amount
 * raised by the yearly increase [R14].
 */
export async function recordContribution(r: { move: CashMove; trades: Trade[]; planChange?: PlanChange }): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(['cash', 'trades', 'meta'], 'readwrite')
  await tx.objectStore('cash').put(r.move)
  for (const t of r.trades) await tx.objectStore('trades').put(t)
  if (r.planChange) {
    const history = ((await tx.objectStore('meta').get('planHistory')) as PlanChange[] | undefined) ?? []
    await tx.objectStore('meta').put(withChange(history, r.planChange), 'planHistory')
  }
  await tx.done
}

/** Money put in cash without buying, for trades outside the plan; it is not the month's plan contribution. */
export async function recordDeposit(amount: number, date: string): Promise<void> {
  await (await openDb()).put('cash', { id: newId('c'), date, amountBase: Math.round(amount * 100) / 100, kind: 'deposit' })
}

export async function recordTrade(t: Trade): Promise<void> {
  await (await openDb()).put('trades', t)
}

/** Deletes a mistaken trade (the diary offers it for the last one recorded). */
export async function undoTrade(id: string): Promise<void> {
  await deleteTrade(id)
}

/** Remembers a Yahoo symbol added by the user (upper case, once) [R-27]. */
export async function addCustomListing(yahoo: string, now: string): Promise<void> {
  const symbol = yahoo.trim().toUpperCase()
  const list = (await getMeta<CustomListing[]>('customListings')) ?? []
  if (list.some((c) => c.yahoo === symbol)) return
  await setMeta('customListings', [...list, { yahoo: symbol, addedAt: now }])
}

/**
 * Closes this year's rebalancing suggestion [R13]: the next one comes 12 months after `today`. `acted` records that
 * the user rebalanced (kept in the history and the backup).
 */
export async function recordRebalance(today: string, acted: boolean): Promise<void> {
  await patchSettings({ lastRebalanceSuggestion: today }, today)
  if (acted) await setMeta('rebalances', [...((await getMeta<string[]>('rebalances')) ?? []), today])
}

/** The contribution reminder was shown for `month` (YYYY-MM); it is not shown again that month [R29]. */
export async function markReminderShown(month: string): Promise<void> {
  await setMeta('reminderMonth', month)
}

/** Stores the GitHub token on this device only (backup and sync strip it), or removes it with null. */
export async function saveToken(token: string | null, now: string): Promise<void> {
  const s = await patchSettings({}, now)
  const next = { ...s }
  if (token) next.githubToken = token
  else delete next.githubToken
  await saveSettings(next)
}
