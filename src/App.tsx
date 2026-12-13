import { useEffect, useMemo, useState } from 'react'
import { importAll } from './data/backup'
import { dispatchPrices, requestTicker } from './data/github'
import { pull, push } from './data/sync'
import { fxRate } from './domain/fx'
import { formatMoney } from './domain/money'
import { monthKey } from './domain/plan'
import type { Trade as TradeRecord } from './domain/portfolio'
import {
  addCustomListing,
  markReminderShown,
  newId,
  patchSettings,
  recordContribution,
  recordDeposit,
  recordRebalance,
  recordTrade,
  savePlan,
  saveToken,
  undoTrade,
} from './ui/actions'
import { Catalog } from './ui/Catalog'
import { Collection } from './ui/Collection'
import { TabBar } from './ui/components/TabBar'
import type { Tab } from './ui/components/TabBar'
import { DEFAULT_SETTINGS } from './ui/defaults'
import { Diary } from './ui/Diary'
import { downloadExport } from './ui/download'
import { Forecast } from './ui/Forecast'
import { localDate, shortMoney } from './ui/format'
import { Home } from './ui/Home'
import { Learn } from './ui/Learn'
import { baseHistory, buildForecastInput, buildHome, effectiveSettings, isCustom, portfolioNow } from './ui/model'
import type { AppData } from './ui/model'
import { buildCollection } from './ui/models/collection'
import { buildDiary, diaryListingIds } from './ui/models/diary'
import { buildCatalog } from './ui/models/fund'
import { swissShare } from './ui/models/learn'
import { buildPlanView, contributionRecords, previewContribution, shouldRemind } from './ui/models/plan'
import { More } from './ui/More'
import type { SubScreen } from './ui/More'
import { Plan, ReminderBanner } from './ui/Plan'
import { PROFILE, presetOf } from './ui/profile'
import { Settings } from './ui/Settings'
import { Trade } from './ui/Trade'
import { useAppData, useHistories } from './ui/useAppData'
import { useProjection } from './ui/useProjection'

const icon = (paths: string[]) => (
  <svg
    viewBox="0 0 24 24"
    width="21"
    height="21"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {paths.map((d) => (
      <path key={d} d={d} />
    ))}
  </svg>
)

type TabId = 'home' | 'forecast' | 'plan' | 'catalog' | 'more'

// Ruling R-25: at most five tabs; the other screens are reached from "Altro", the trade screen from a fund or a holding.
const TABS: Tab<TabId>[] = [
  { id: 'home', label: 'Casa', icon: icon(['M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z']) },
  { id: 'forecast', label: 'Proiezione', icon: icon(['M4 19h16', 'M4 16c5-1 9-5 16-9', 'M4 16c5 0 10-2 16-3']) },
  { id: 'plan', label: 'Piano', icon: icon(['M5 6h14v14H5z', 'M5 10h14', 'M9 4v4', 'M15 4v4', 'M9 14h2', 'M13 14h2']) },
  { id: 'catalog', label: 'Catalogo', icon: icon(['M5 6h14', 'M5 12h14', 'M5 18h9']) },
  { id: 'more', label: 'Altro', icon: icon(['M6 12h.01', 'M12 12h.01', 'M18 12h.01']) },
]

interface TradeOpen {
  listingId: string
  side: 'BUY' | 'SELL'
  prefill?: { qty?: number; reason?: string; source?: TradeRecord['source'] }
}

interface Nav {
  tab: TabId
  sub?: SubScreen
  trade?: TradeOpen
}

/** Listings whose histories the current screen needs beyond what the home and forecast load. */
function extraListings(nav: Nav, d: AppData | null): string[] {
  if (!d) return []
  if (nav.trade) return [nav.trade.listingId]
  if (nav.tab === 'catalog') return d.listings.map((l) => l.id)
  if (nav.sub === 'diary') return diaryListingIds(d)
  return []
}

function BackBar({ onBack }: { onBack: () => void }) {
  return (
    <div className="backbar">
      <button type="button" className="back" onClick={onBack}>
        <span aria-hidden="true">← </span>Indietro
      </button>
    </div>
  )
}

export function App() {
  const { data: stored, reload } = useAppData()
  const [nav, setNav] = useState<Nav>({ tab: 'home' })
  const [horizonChoice, setHorizonChoice] = useState<number | null>(null)
  const [realChoice, setRealChoice] = useState<boolean | null>(null)
  const [reminder, setReminder] = useState<'unknown' | 'show' | 'hidden'>('unknown')
  const extraIds = useMemo(() => extraListings(nav, stored), [nav, stored])
  const { data: withExtra, loading: historiesLoading } = useHistories(stored, extraIds)
  const data = withExtra

  const s = effectiveSettings(stored?.settings ?? null)
  const real = realChoice ?? s.real
  const horizon = horizonChoice ?? s.horizon
  const home = useMemo(() => (stored ? buildHome(stored) : null), [stored])
  const input = useMemo(() => (stored ? buildForecastInput(stored) : null), [stored])
  const projection = useProjection(input, {
    years: horizon,
    real,
    inflation: s.inflation,
    nPaths: DEFAULT_SETTINGS.nPaths,
    seed: DEFAULT_SETTINGS.seed,
  })
  const startYear = Number(monthKey(stored?.now ?? new Date().toISOString()).slice(0, 4))

  // The contribution reminder appears at most once a month [R29]: it is recorded as shown when it first appears.
  useEffect(() => {
    if (!stored || reminder !== 'unknown') return
    if (shouldRemind(stored)) {
      setReminder('show')
      void markReminderShown(monthKey(stored.now)).catch(() => {})
    } else {
      setReminder('hidden')
    }
  }, [stored, reminder])

  useEffect(() => {
    document.documentElement.scrollTop = 0
  }, [nav])

  const now = () => new Date().toISOString()
  const after = async <T,>(p: Promise<T>): Promise<T> => {
    const r = await p
    await reload()
    return r
  }
  // Imported or pulled settings replace the horizon and values chosen in this session.
  const resetProjectionChoices = () => {
    setHorizonChoice(null)
    setRealChoice(null)
  }
  const persistProjection = (patch: { horizonYears?: number; real?: boolean }) => void after(patchSettings(patch, now())).catch(() => {})

  const openTrade = (listingId: string, side: 'BUY' | 'SELL', amountBase?: number) => {
    let prefill: TradeOpen['prefill']
    if (amountBase !== undefined && data?.quotes) {
      const l = data.listings.find((x) => x.id === listingId)
      const price = l ? data.quotes.quotes[l.yahoo]?.price : undefined
      let fx = NaN
      try {
        fx = l ? fxRate(l.currency, s.base, data.quotes).rate : NaN
      } catch {
        // unknown pair: no quantity to suggest
      }
      const step = presetOf(s.presetId).fractional ? 1e-4 : 1
      const qty = price && fx > 0 ? Math.floor(amountBase / (price * fx) / step) * step : 0
      prefill = { qty: qty > 0 ? qty : undefined, reason: 'Ribilanciamento annuale', source: 'plan' }
    }
    setNav({ ...nav, trade: { listingId, side, prefill } })
  }

  const screen = () => {
    if (!data) return <p className="loading">Caricamento…</p>
    if (nav.trade) {
      const now = portfolioNow(data)
      const entry = now.byId.get(nav.trade.listingId)
      if (!entry) return <p className="sec warn">Titolo non trovato.</p>
      let fxToBase: number | null = null
      try {
        fxToBase = data.quotes ? fxRate(entry.currency, s.base, data.quotes).rate : null
      } catch {
        fxToBase = null
      }
      return (
        <Trade
          key={`${nav.trade.listingId}-${nav.trade.side}`}
          ctx={{
            entry,
            side: nav.trade.side,
            base: s.base,
            fxToBase,
            cash: now.cash,
            held: now.positions.get(entry.id)?.qty ?? 0,
            trades: data.trades,
            preset: presetOf(s.presetId),
            profile: PROFILE,
            today: localDate(data.now),
          }}
          quotePrice={data.quotes?.quotes[entry.yahoo]?.price ?? null}
          series={baseHistory(entry, data, s.base)}
          prefill={nav.trade.prefill}
          onConfirm={(t) => after(recordTrade(t))}
        />
      )
    }
    if (nav.tab === 'more' && nav.sub) {
      switch (nav.sub) {
        case 'diary':
          return <Diary entries={buildDiary(data)} base={s.base} onUndo={(id) => after(undoTrade(id))} />
        case 'collection':
          return <Collection slots={buildCollection(data)} />
        case 'learn':
          return <Learn profile={PROFILE} swiss={swissShare(data)} />
        case 'settings':
          return (
            <Settings
              base={s.base}
              baseChoices={DEFAULT_SETTINGS.baseChoices}
              canChangeBase={data.trades.length === 0 && data.moves.length === 0}
              presetId={presetOf(s.presetId).id}
              presets={PROFILE.brokers}
              inflation={s.inflation}
              real={real}
              horizon={horizon}
              horizonChoices={DEFAULT_SETTINGS.horizonChoices}
              hasToken={!!data.settings?.githubToken}
              lastSync={data.lastSync ?? null}
              pendingTickers={data.pendingTickers ?? []}
              onPatch={async (patch) => {
                if (patch.horizonYears !== undefined) setHorizonChoice(patch.horizonYears)
                if (patch.real !== undefined) setRealChoice(patch.real)
                await after(patchSettings(patch, now()))
              }}
              onSaveToken={(token) => after(saveToken(token, now()))}
              onPush={() => after(push())}
              onPull={async () => {
                await after(pull())
                resetProjectionChoices()
              }}
              onAddTicker={async (symbol) => {
                const upper = symbol.trim().toUpperCase()
                if (data.listings.some((l) => l.yahoo === upper && !isCustom(l))) return `${upper} è già nel catalogo.`
                const { added } = await requestTicker(upper)
                await after(addCustomListing(upper, now()))
                return added
                  ? `${upper} aggiunto. Ho chiesto a GitHub di scaricarne i prezzi: arrivano in qualche minuto, poi il titolo compare nel catalogo.`
                  : `${upper} era già tra i titoli scaricati: compare nel catalogo appena ha un prezzo.`
              }}
              onDispatch={dispatchPrices}
              onExport={downloadExport}
              onImport={async (json) => {
                await after(importAll(json))
                resetProjectionChoices()
              }}
            />
          )
      }
    }
    switch (nav.tab) {
      case 'home': {
        const plan = reminder === 'show' ? buildPlanView(data) : null
        return home ? (
          <>
            {plan && (
              <ReminderBanner
                month={plan.month}
                amount={shortMoney(plan.planned, s.base)}
                onOpen={() => {
                  setReminder('hidden')
                  setNav({ tab: 'plan' })
                }}
                onClose={() => setReminder('hidden')}
              />
            )}
            <Home
              view={home}
              projection={projection}
              horizon={horizon}
              real={real}
              base={s.base}
              startYear={startYear}
              onOpenForecast={() => setNav({ tab: 'forecast' })}
            />
          </>
        ) : null
      }
      case 'forecast':
        return (
          <Forecast
            base={s.base}
            monthly={input?.kind === 'ok' ? input.monthly : (s.plan?.monthly ?? 0)}
            horizon={horizon}
            horizonChoices={DEFAULT_SETTINGS.horizonChoices}
            onHorizon={(y) => {
              setHorizonChoice(y)
              persistProjection({ horizonYears: y })
            }}
            real={real}
            onReal={(r) => {
              setRealChoice(r)
              persistProjection({ real: r })
            }}
            inflation={s.inflation}
            startYear={startYear}
            state={projection}
          />
        )
      case 'plan': {
        const view = buildPlanView(data)
        return (
          <Plan
            view={view}
            preview={(amount) => previewContribution(data, amount)}
            onConfirm={async (amount) => {
              const p = previewContribution(data, amount)
              if (p.error) throw new Error(p.error)
              await after(recordContribution(contributionRecords(data, amount, p, newId)))
              setReminder('hidden')
              const orders = p.orders.length === 1 ? '1 ordine' : `${p.orders.length} ordini`
              return `Versamento di ${formatMoney(amount, s.base)} registrato: ${orders}, ${formatMoney(p.leftover, s.base)} restano in cassa.`
            }}
            onSavePlan={(plan) => after(savePlan(plan, now()))}
            onRebalance={(acted) => after(recordRebalance(localDate(now()), acted))}
            onTrade={openTrade}
            onDeposit={async (amount) => {
              await after(recordDeposit(amount, localDate(now())))
              return `${formatMoney(amount, s.base)} versati in cassa.`
            }}
          />
        )
      }
      case 'catalog':
        return <Catalog view={buildCatalog(data, { loading: historiesLoading })} base={s.base} onTrade={(id, side) => openTrade(id, side)} />
      case 'more':
        return <More onOpen={(sub) => setNav({ tab: 'more', sub })} />
    }
  }

  const back = nav.trade ? () => setNav({ ...nav, trade: undefined }) : nav.sub ? () => setNav({ tab: 'more' }) : null
  return (
    <div className="app">
      <main className="screen">
        {back && <BackBar onBack={back} />}
        {screen()}
        <p className="foot">Simulazione a scopo didattico, non è consulenza finanziaria.</p>
      </main>
      <TabBar tabs={TABS} active={nav.tab} onSelect={(tab) => setNav({ tab })} />
    </div>
  )
}
