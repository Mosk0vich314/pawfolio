import { useId } from 'react'
import { formatMoney } from '../domain/money'
import { CatCard } from './components/CatCard'
import { FanChart } from './components/FanChart'
import { MethodLine } from './components/MethodLine'
import { Movers } from './components/Movers'
import { roundedAmount, signedAmount, signedPct, valuesLabel } from './format'
import { UNREADABLE_MESSAGE } from './model'
import type { Change, HomeView, ProjectionState } from './model'

const PROBLEM = {
  offline: {
    image: 'empty-offline',
    alt: 'Nessuna connessione',
    text: 'Sei offline: i prezzi non si possono aggiornare.',
  },
  'no-prices': {
    image: 'empty-no-prices',
    alt: 'Prezzi non disponibili',
    text: 'Non è stato possibile scaricare i prezzi.',
  },
} as const

function ChangeFigure({ label, change }: { label: string; change: Change | null }) {
  return (
    <div>
      <span className="lab">{label}</span>
      <b>{change ? signedAmount(change.amount) : '—'}</b>
      {change?.pct != null && <span className="lab">{signedPct(change.pct)}</span>}
    </div>
  )
}

/** Home screen [R25][R28], top to bottom: cat card, value and its change, what moved it, the small fan. */
export function Home({
  view,
  projection,
  horizon,
  real,
  base,
  startYear,
  onOpenForecast,
}: {
  view: HomeView
  projection: ProjectionState
  horizon: number
  real: boolean
  base: string
  startYear: number
  onOpenForecast: () => void
}) {
  const valueId = useId()
  const moversId = useId()
  const problem = view.priceProblem ? PROBLEM[view.priceProblem] : null
  const fan = projection.kind === 'ready' ? projection.result : null
  const end = fan ? fan.months.length - 1 : 0

  return (
    <>
      <header className="hd">
        <span className="brand">Pawfolio</span>
        <span className="muted">{view.monthLabel}</span>
      </header>
      <CatCard cat={view.cat} />

      {view.unreadable && (
        <section className="sec warn" role="alert">
          <p>{UNREADABLE_MESSAGE}</p>
          <p>
            Esporta i dati da Altro › Impostazioni › Backup per conservarli, poi apri Altro › Diario: lì puoi annullare l'ultima
            operazione registrata.
          </p>
        </section>
      )}

      {problem && (
        <section className="problem">
          <img src={`${import.meta.env.BASE_URL}cats/${problem.image}.jpg`} alt={problem.alt} />
          <p>
            {problem.text}
            {view.value ? ' Qui sotto gli ultimi dati disponibili.' : ''}
          </p>
        </section>
      )}

      {view.value && (
        <section className="value" aria-labelledby={valueId}>
          <p className="lab" id={valueId}>
            Valore del portafoglio
          </p>
          <p className="big">
            <small>{view.value.base}</small>
            {formatMoney(view.value.total, '').trim()}
          </p>
          <div className="two">
            <ChangeFigure label="Questo mese" change={view.value.month} />
            <ChangeFigure label="Dal 1° gennaio" change={view.value.ytd} />
          </div>
          {view.pricesNote && <p className="upd">{view.pricesNote}</p>}
          {view.staleWarning && (
            <p className="warn" role="status">
              {view.staleWarning}
            </p>
          )}
        </section>
      )}

      {view.movers && (
        <>
          <hr className="rule" />
          <section className="sec" aria-labelledby={moversId}>
            <h2 id={moversId}>Cosa ha mosso il portafoglio</h2>
            <Movers month={view.movers.month} day={view.movers.day} base={base} />
          </section>
        </>
      )}

      {fan && (
        <>
          <hr className="rule" />
          <section className="sec">
            <h2>{`Fra ${horizon} anni, ${valuesLabel(base, real)}`}</h2>
            <p className="range">
              Tra{' '}
              <b>
                {base} {roundedAmount(fan.p10[end], 100)}
              </b>{' '}
              e <b>{roundedAmount(fan.p90[end], 100)}</b>; metà dei percorsi sopra <b>{roundedAmount(fan.p50[end], 100)}</b>.
            </p>
            <FanChart result={fan} startYear={startYear} label={`Ventaglio della proiezione a ${horizon} anni`} compact />
            {projection.kind === 'ready' && <MethodLine meta={fan.meta} historyEnd={projection.historyEnd} base={base} />}
            <button type="button" className="cta" onClick={onOpenForecast}>
              Apri la proiezione
            </button>
          </section>
        </>
      )}
    </>
  )
}
