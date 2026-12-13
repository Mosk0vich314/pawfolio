import { fireEvent, render, screen } from '@testing-library/react'
import { Forecast } from './Forecast'
import type { ProjectionState } from './model'
import { fakeProjection } from './test-fixtures'

const ready = (years = 20, meta = {}): ProjectionState => ({
  kind: 'ready',
  result: fakeProjection(years, meta),
  historyEnd: '2026-11-28',
  worst12: -0.164,
})

function renderForecast(state: ProjectionState = ready(), over: { real?: boolean; horizon?: number } = {}) {
  const onHorizon = vi.fn()
  const onReal = vi.fn()
  render(
    <Forecast
      base="CHF"
      monthly={500}
      horizon={over.horizon ?? 20}
      horizonChoices={[10, 20, 30]}
      onHorizon={onHorizon}
      real={over.real ?? true}
      onReal={onReal}
      inflation={0.01}
      startYear={2026}
      state={state}
    />,
  )
  return { onHorizon, onReal }
}

describe('Forecast', () => {
  it('labels p10, p50 and p90 in plain Italian', () => {
    renderForecast()
    expect(screen.getByText('1 percorso simulato su 10 finisce sotto questa linea')).toBeInTheDocument()
    expect(screen.getByText('1 percorso simulato su 10 finisce sopra questa linea')).toBeInTheDocument()
    expect(screen.getByText('Metà dei percorsi simulati finisce sopra questa linea, metà sotto')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Ventaglio/ })).toBeInTheDocument()
  })

  it('shows the contributed total, the probability below it, the one-year fall and the worst-last-year scenario', () => {
    renderForecast()
    expect(screen.getByText('Versato in totale')).toBeInTheDocument()
    expect(screen.getByText("130'000")).toBeInTheDocument()
    expect(screen.getByText('Probabilità di finire sotto il versato')).toBeInTheDocument()
    expect(screen.getByText('16%')).toBeInTheDocument()
    expect(screen.getByText('Fra 20 anni, in franchi di oggi')).toBeInTheDocument()
    expect(screen.getByText('Quanto potrebbe scendere in un anno')).toBeInTheDocument()
    expect(screen.getByText('−15.6%')).toBeInTheDocument()
    expect(screen.getByText('Ultimo anno come il calo peggiore dello storico (−16.4%)')).toBeInTheDocument()
    expect(screen.getByText("160'400")).toBeInTheDocument()
  })

  it('shows the method line with window, paths and seed, and the FinSO caption', () => {
    renderForecast()
    expect(screen.getByText('Storico 2012-2026 · 5000 percorsi · seme 42')).toBeInTheDocument()
    expect(screen.getByText('Bootstrap a blocchi di 12 mesi dei rendimenti mensili del tuo mix, in CHF.')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Intervallo plausibile ricavato da 14 anni di rendimenti passati del tuo mix, in CHF, al netto dei costi. ' +
          'Non è una previsione: il futuro può essere peggiore della banda più bassa.',
      ),
    ).toBeInTheDocument()
  })

  it("defaults to today's money, shows the inflation assumption and offers the nominal toggle", () => {
    const { onReal } = renderForecast()
    expect(screen.getByRole('button', { name: 'Franchi di oggi' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Nominali' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText("Inflazione ipotizzata: 1.0% l'anno.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Nominali' }))
    expect(onReal).toHaveBeenCalledWith(false)
  })

  it('labels nominal values as such', () => {
    renderForecast(ready(), { real: false })
    expect(screen.getByText('Fra 20 anni, in franchi nominali')).toBeInTheDocument()
  })

  it('switches the horizon', () => {
    const { onHorizon } = renderForecast()
    expect(screen.getByRole('button', { name: '20 anni' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '30 anni' }))
    expect(onHorizon).toHaveBeenCalledWith(30)
  })

  it('warns above the fan when the history is 10 to 20 years, naming the limiting holdings', () => {
    renderForecast(ready(20, { warning: 'short', limiting: ['VWRL', 'EIMI'] }))
    expect(screen.getByText(/Storico breve: 14 anni di prezzi in comune, limitati da VWRL, EIMI\./)).toBeInTheDocument()
  })

  it('shows no warning with 20 years or more', () => {
    renderForecast(ready(20, { warning: 'none', historyYears: 25 }))
    expect(screen.queryByText(/Storico breve/)).not.toBeInTheDocument()
  })

  it('shows only the too-short message, without numbers or fan, under 10 years', () => {
    renderForecast({ kind: 'too_short', limiting: ['SWDA', 'EIMI'], years: 7.8 })
    expect(screen.getByText(/Storico troppo breve/)).toBeInTheDocument()
    expect(screen.getByText(/SWDA, EIMI/)).toBeInTheDocument()
    expect(screen.queryByText('Versato in totale')).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /Ventaglio/ })).not.toBeInTheDocument()
  })

  it('hides the worst-last-year scenario for a horizon under 12 months', () => {
    renderForecast(ready(0.5))
    expect(screen.queryByText(/Ultimo anno come il calo peggiore/)).not.toBeInTheDocument()
    expect(screen.getByText('Versato in totale')).toBeInTheDocument()
  })

  it('tells what is missing instead of crashing', () => {
    renderForecast({ kind: 'no-history', missing: ['CHSPI'] })
    expect(screen.getByText(/CHSPI/)).toBeInTheDocument()
  })

  it('says the portfolio data cannot be read instead of projecting cash only', () => {
    renderForecast({ kind: 'unreadable' })
    expect(screen.getByText(/Dati del portafoglio non leggibili/)).toBeInTheDocument()
  })

  it('invites a first contribution when there is nothing to project', () => {
    renderForecast({ kind: 'empty' })
    expect(screen.getByText(/primo versamento/)).toBeInTheDocument()
  })

  it('says it is computing while the simulation runs', () => {
    renderForecast({ kind: 'pending' })
    expect(screen.getByText('Calcolo della proiezione…')).toBeInTheDocument()
  })
})
