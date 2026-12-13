import { IDBFactory } from 'fake-indexeddb'
import { closeDb } from './db'
import type { Settings } from './db'
import type { CashMove, Trade } from '../domain/portfolio'

/** Test helper: gives the next openDb() a fresh, empty database. */
export async function resetDb(): Promise<void> {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
}

export const trade = (id: string, over: Partial<Trade> = {}): Trade => ({
  id,
  date: '2026-11-03',
  listingId: 'IE00B3RBWM25:SWX:CHF',
  side: 'BUY',
  qty: 2,
  price: 120.5,
  currency: 'CHF',
  fxToBase: 1,
  costs: { commission: 1.5, stampDuty: 0.18, fxSpread: 0, total: 1.68 },
  source: 'plan',
  ...over,
})

export const cashMove = (id: string, over: Partial<CashMove> = {}): CashMove => ({
  id,
  date: '2026-11-01',
  amountBase: 500,
  kind: 'contribution',
  ...over,
})

export const settings = (over: Partial<Settings> = {}): Settings => ({
  base: 'CHF',
  profileId: 'ch',
  presetId: 'test-broker',
  plan: { monthly: 500, targets: { 'IE00B3RBWM25:SWX:CHF': 1 }, yearlyIncreasePct: 0, startMonth: '2026-11' },
  real: true,
  inflation: 0.01,
  ...over,
})
