import { useMemo, useState } from 'react'
import { monthKey } from './domain/plan'
import { TabBar } from './ui/components/TabBar'
import type { Tab } from './ui/components/TabBar'
import { DEFAULT_SETTINGS } from './ui/defaults'
import { Forecast } from './ui/Forecast'
import { Home } from './ui/Home'
import { buildForecastInput, buildHome, effectiveSettings } from './ui/model'
import { useAppData } from './ui/useAppData'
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

type TabId = 'home' | 'forecast'

// Task 15 adds the other screens here.
const TABS: Tab<TabId>[] = [
  { id: 'home', label: 'Casa', icon: icon(['M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z']) },
  { id: 'forecast', label: 'Proiezione', icon: icon(['M4 19h16', 'M4 16c5-1 9-5 16-9', 'M4 16c5 0 10-2 16-3']) },
]

export function App() {
  const data = useAppData()
  const [tab, setTab] = useState<TabId>('home')
  const [horizon, setHorizon] = useState<number>(DEFAULT_SETTINGS.horizonYears)
  const [realChoice, setRealChoice] = useState<boolean | null>(null)

  const s = effectiveSettings(data?.settings ?? null)
  const real = realChoice ?? s.real
  const home = useMemo(() => (data ? buildHome(data) : null), [data])
  const input = useMemo(() => (data ? buildForecastInput(data) : null), [data])
  const projection = useProjection(input, {
    years: horizon,
    real,
    inflation: s.inflation,
    nPaths: DEFAULT_SETTINGS.nPaths,
    seed: DEFAULT_SETTINGS.seed,
  })
  const startYear = Number(monthKey(data?.now ?? new Date().toISOString()).slice(0, 4))

  return (
    <div className="app">
      <main className="screen">
        {tab === 'home' &&
          (home ? (
            <Home
              view={home}
              projection={projection}
              horizon={horizon}
              real={real}
              base={s.base}
              startYear={startYear}
              onOpenForecast={() => setTab('forecast')}
            />
          ) : (
            <p className="loading">Caricamento…</p>
          ))}
        {tab === 'forecast' && (
          <Forecast
            base={s.base}
            monthly={s.plan?.monthly ?? 0}
            horizon={horizon}
            horizonChoices={DEFAULT_SETTINGS.horizonChoices}
            onHorizon={setHorizon}
            real={real}
            onReal={setRealChoice}
            inflation={s.inflation}
            startYear={startYear}
            state={projection}
          />
        )}
        <p className="foot">Simulazione a scopo didattico, non è consulenza finanziaria.</p>
      </main>
      <TabBar tabs={TABS} active={tab} onSelect={setTab} />
    </div>
  )
}
