import { fireEvent, render, screen, within } from '@testing-library/react'
import { Home } from './Home'
import type { HomeView, ProjectionState } from './model'
import { fakeProjection } from './test-fixtures'

const view = (over: Partial<HomeView> = {}): HomeView => ({
  monthLabel: 'dicembre 2026',
  cat: {
    mood: 'proud',
    image: '/pawfolio/cats/mood-proud.jpg',
    alt: 'Il tuo gatto, fiero',
    line: 'Il versamento di dicembre è fatto.',
    detail: '14 mesi di piano. Prossimo traguardo: 24 mesi.',
  },
  empty: false,
  unreadable: false,
  priceProblem: null,
  value: { base: 'CHF', total: 12480.35, month: { amount: 146.55, pct: 0.012 }, ytd: { amount: 1032.8, pct: 0.09 } },
  pricesNote: 'Prezzi scaricati oggi alle 17:47',
  staleWarning: null,
  movers: {
    month: [{ listingId: 'a', ticker: 'VWRL', name: 'Vanguard FTSE All-World', impactBase: 96.4, pct: 0.014, split: null }],
    day: [{ listingId: 'a', ticker: 'VWRL', name: 'Vanguard FTSE All-World', impactBase: -3.2, pct: -0.0005, split: null }],
  },
  ...over,
})

const ready: ProjectionState = { kind: 'ready', result: fakeProjection(20), historyEnd: '2026-11-28', worst12: -0.164 }

const renderHome = (v: HomeView = view(), projection: ProjectionState = ready, onOpenForecast = () => {}) =>
  render(
    <Home view={v} projection={projection} horizon={20} real base="CHF" startYear={2026} onOpenForecast={onOpenForecast} />,
  )

describe('Home', () => {
  it('says plainly when the portfolio data cannot be read, and how to keep and fix them', () => {
    renderHome(view({ unreadable: true, value: null, movers: null }), { kind: 'unreadable' })
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(/dati del portafoglio non leggibili/i)
    expect(alert).toHaveTextContent(/Esporta i dati/)
    expect(alert).toHaveTextContent(/Diario/)
  })

  it('shows the cat card with the mood photo and its line', () => {
    renderHome()
    expect(screen.getByRole('img', { name: 'Il tuo gatto, fiero' })).toHaveAttribute('src', '/pawfolio/cats/mood-proud.jpg')
    expect(screen.getByText('Il versamento di dicembre è fatto.')).toBeInTheDocument()
    expect(screen.getByText('dicembre 2026')).toBeInTheDocument()
  })

  it('shows the value with the change over the month and since 1 January', () => {
    renderHome()
    const value = screen.getByRole('region', { name: 'Valore del portafoglio' })
    expect(within(value).getByText("12'480.35")).toBeInTheDocument()
    expect(within(value).getByText('Questo mese')).toBeInTheDocument()
    expect(within(value).getByText('+146.55')).toBeInTheDocument()
    expect(within(value).getByText('+1.2%')).toBeInTheDocument()
    expect(within(value).getByText('Dal 1° gennaio')).toBeInTheDocument()
    expect(within(value).getByText("+1'032.80")).toBeInTheDocument()
    expect(within(value).getByText('+9.0%')).toBeInTheDocument()
    expect(within(value).getByText('Prezzi scaricati oggi alle 17:47')).toBeInTheDocument()
  })

  it('shows what moved the portfolio over the month by default, with Oggi one tap away', () => {
    renderHome()
    const movers = screen.getByRole('region', { name: 'Cosa ha mosso il portafoglio' })
    expect(within(movers).getByRole('button', { name: 'Questo mese' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(movers).getByText('+96.40')).toBeInTheDocument()
    fireEvent.click(within(movers).getByRole('button', { name: 'Oggi' }))
    expect(within(movers).getByText('−3.20')).toBeInTheDocument()
  })

  it('warns when the prices are stale', () => {
    renderHome(view({ staleWarning: "Prezzi non aggiornati: gli ultimi sono dell'11.12.2026." }))
    expect(screen.getByText("Prezzi non aggiornati: gli ultimi sono dell'11.12.2026.")).toBeInTheDocument()
  })

  it('shows no stale warning when the prices are fresh', () => {
    renderHome()
    expect(screen.queryByText(/Prezzi non aggiornati/)).not.toBeInTheDocument()
  })

  it('shows a small fan linking to the forecast', () => {
    const open = vi.fn()
    renderHome(view(), ready, open)
    expect(screen.getByRole('heading', { name: 'Fra 20 anni, in franchi di oggi' })).toBeInTheDocument()
    expect(screen.getByText(/metà dei percorsi sopra/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Apri la proiezione' }))
    expect(open).toHaveBeenCalledOnce()
  })

  it('shows the history window, method, paths and seed under the small fan [R17]', () => {
    renderHome()
    expect(screen.getByText('Storico 2012-2026 · 5000 percorsi · seme 42')).toBeInTheDocument()
    expect(screen.getByText('Bootstrap a blocchi di 12 mesi dei rendimenti mensili del tuo mix, in CHF.')).toBeInTheDocument()
  })

  it('shows no method line when the history is too short to project', () => {
    renderHome(view(), { kind: 'too_short', limiting: ['SWDA'], years: 7.8 })
    expect(screen.queryByText(/percorsi · seme/)).not.toBeInTheDocument()
  })

  it('invites the first contribution when there is no portfolio', () => {
    renderHome(
      view({
        empty: true,
        value: null,
        movers: null,
        cat: {
          mood: 'dozing',
          image: '/pawfolio/cats/empty-no-portfolio.jpg',
          alt: 'Il tuo gatto sonnecchia',
          line: "Il gatto sonnecchia: non c'è ancora niente da fare.",
          detail: 'Fai il primo versamento per iniziare il piano.',
        },
      }),
      { kind: 'empty' },
    )
    expect(screen.getByRole('img', { name: 'Il tuo gatto sonnecchia' })).toHaveAttribute(
      'src',
      '/pawfolio/cats/empty-no-portfolio.jpg',
    )
    expect(screen.getByText('Fai il primo versamento per iniziare il piano.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Valore del portafoglio' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apri la proiezione' })).not.toBeInTheDocument()
  })

  it('shows the offline image and keeps the last known data', () => {
    renderHome(view({ priceProblem: 'offline' }))
    expect(screen.getByRole('img', { name: 'Nessuna connessione' })).toHaveAttribute(
      'src',
      expect.stringMatching(/cats\/empty-offline\.jpg$/),
    )
    expect(screen.getByText(/Sei offline/)).toBeInTheDocument()
    expect(screen.getByText("12'480.35")).toBeInTheDocument()
  })

  it('shows the no-prices image when prices could not be loaded and none are known', () => {
    renderHome(view({ priceProblem: 'no-prices', value: null, movers: null }))
    expect(screen.getByRole('img', { name: 'Prezzi non disponibili' })).toHaveAttribute(
      'src',
      expect.stringMatching(/cats\/empty-no-prices\.jpg$/),
    )
  })
})
