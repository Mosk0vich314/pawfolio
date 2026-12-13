import { FanChart } from './components/FanChart'
import { Segmented } from './components/Segmented'
import { percent, roundedAmount, shortMoney, signedPct, valuesLabel } from './format'
import type { ProjectionState } from './model'

const LEGEND = {
  p90: '1 percorso simulato su 10 finisce sopra questa linea',
  p50: 'Metà dei percorsi simulati finisce sopra questa linea, metà sotto',
  p10: '1 percorso simulato su 10 finisce sotto questa linea',
  contributed: 'Quanto hai versato',
} as const

const years = (y: number) => `${y} ${y === 1 ? 'anno' : 'anni'}`

function Body({ state, base, horizon, real, startYear }: { state: ProjectionState; base: string; horizon: number; real: boolean; startYear: number }) {
  switch (state.kind) {
    case 'pending':
      return <p className="note">Calcolo della proiezione…</p>
    case 'empty':
      return <p className="note">Ancora niente da proiettare: fai il primo versamento o imposta il piano mensile.</p>
    case 'failed':
      return <p className="warn">Proiezione non disponibile.</p>
    case 'no-history':
      return (
        <p className="warn">
          {state.missing.length
            ? `Manca lo storico dei prezzi di ${state.missing.join(', ')}: la proiezione non è disponibile.`
            : 'Manca lo storico dei prezzi: la proiezione non è disponibile.'}
        </p>
      )
    case 'too_short':
      return (
        <p className="warn">
          {state.years > 0
            ? `Storico troppo breve: i prezzi in comune coprono solo ${state.years.toFixed(1)} anni, limitati da ${state.limiting.join(', ')}. Servono almeno 10 anni per una proiezione.`
            : `Storico troppo breve: gli storici di ${state.limiting.join(', ')} non si sovrappongono al resto del mix.`}
        </p>
      )
    case 'ready':
      break
  }

  const r = state.result
  const end = r.months.length - 1
  const { meta } = r
  const yearsOfHistory = Math.floor(meta.historyYears)
  const fig = (k: string, v: string, s: string) => (
    <div>
      <p className="k">{k}</p>
      <p className="v">{v}</p>
      <p className="s">{s}</p>
    </div>
  )
  return (
    <>
      <section className="sec">
        {meta.warning === 'short' && (
          <p className="warn">
            {`Storico breve: ${yearsOfHistory} anni di prezzi in comune, limitati da ${meta.limiting.join(', ')}. Con meno di 20 anni gli estremi possono essere sottostimati.`}
          </p>
        )}
        <FanChart result={r} startYear={startYear} label={`Ventaglio dei percorsi simulati a ${years(horizon)}`} />
        <ul className="legend">
          {(['p90', 'p50', 'p10'] as const).map((k) => (
            <li key={k}>
              <i className={`sw sw-${k}`} aria-hidden="true" />
              <span>{LEGEND[k]}</span>
              <b>{roundedAmount(r[k][end], 100)}</b>
            </li>
          ))}
          <li>
            <i className="sw sw-contributed" aria-hidden="true" />
            <span>{LEGEND.contributed}</span>
          </li>
        </ul>
        <p className="note">
          {`Intervallo plausibile ricavato da ${yearsOfHistory} anni di rendimenti passati del tuo mix, in ${base}, al netto dei costi. Non è una previsione: il futuro può essere peggiore della banda più bassa.`}
        </p>
        <p className="method">
          <b>{`Storico ${meta.historyStart.slice(0, 4)}-${state.historyEnd.slice(0, 4)} · ${meta.nPaths} percorsi · seme ${meta.seed}`}</b>
          <br />
          {`Bootstrap a blocchi di ${meta.blockMonths} mesi dei rendimenti mensili del tuo mix, in ${base}.`}
        </p>
      </section>
      <div className="grid">
        {fig('Versato in totale', roundedAmount(r.contributed[end]), `${base}, in ${years(horizon)}`)}
        {fig('Probabilità di finire sotto il versato', percent(r.probBelowContributed), `Fra ${years(horizon)}, ${valuesLabel(base, real)}`)}
        {fig('Quanto potrebbe scendere in un anno', signedPct(r.oneYearFallP10), 'In 1 periodo di 12 mesi su 10 dello storico è andata peggio')}
        {/* The scenario replaces the last 12 months, so it needs a horizon of at least a year (ruling R-23). */}
        {end >= 12 &&
          fig(
            `Ultimo anno come il calo peggiore dello storico (${signedPct(state.worst12)})`,
            roundedAmount(r.worstLastYear, 100),
            `${base}, a metà dei percorsi`,
          )}
      </div>
    </>
  )
}

/** Forecast screen [R16]-[R22]: horizon and today's-money toggles, the fan with plain labels, method and figures. */
export function Forecast({
  base,
  monthly,
  horizon,
  horizonChoices,
  onHorizon,
  real,
  onReal,
  inflation,
  startYear,
  state,
}: {
  base: string
  monthly: number
  horizon: number
  horizonChoices: readonly number[]
  onHorizon: (years: number) => void
  real: boolean
  onReal: (real: boolean) => void
  inflation: number
  startYear: number
  state: ProjectionState
}) {
  return (
    <>
      <header className="title">
        <h1>Proiezione</h1>
        <p className="muted">
          {monthly > 0 ? `Il tuo mix con il piano di ${shortMoney(monthly, base)} al mese.` : 'Il tuo mix, senza versamenti mensili.'}
        </p>
      </header>
      <div className="ctrls">
        <Segmented
          label="Orizzonte"
          options={horizonChoices.map((y) => ({ value: y, label: years(y) }))}
          value={horizon}
          onChange={onHorizon}
        />
        <Segmented
          label="Valori"
          options={[
            { value: 'real', label: base === 'CHF' ? 'Franchi di oggi' : 'Valori di oggi' },
            { value: 'nominal', label: 'Nominali' },
          ]}
          value={real ? 'real' : 'nominal'}
          onChange={(v) => onReal(v === 'real')}
        />
        <p className="note">
          {real ? `Inflazione ipotizzata: ${percent(inflation, 1)} l'anno.` : "Valori nominali: l'inflazione non è tolta."}
        </p>
      </div>
      <hr className="rule" />
      <Body state={state} base={base} horizon={horizon} real={real} startYear={startYear} />
    </>
  )
}
