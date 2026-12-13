import 'fake-indexeddb/auto'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { App } from './App'
import { getMeta, saveSettings } from './data/db'
import { resetDb, settings } from './data/test-helpers'
import { monthKey } from './domain/plan'

const FOOTER = 'Simulazione a scopo didattico, non è consulenza finanziaria.'

beforeEach(async () => {
  await resetDb()
  // No network in tests: every download fails as if offline with nothing cached.
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
})
afterEach(() => vi.unstubAllGlobals())

const TABS = ['Casa', 'Proiezione', 'Piano', 'Catalogo', 'Altro']

describe('App', () => {
  it('shows the educational disclaimer in the footer', async () => {
    render(<App />)
    expect(screen.getByText(FOOTER)).toBeInTheDocument()
    await screen.findByText('Fai il primo versamento per iniziare il piano.')
  })

  it('switches between home and forecast with the tab bar, keeping the footer', async () => {
    render(<App />)
    await screen.findByText('Fai il primo versamento per iniziare il piano.')
    expect(screen.getByRole('button', { name: 'Casa' })).toHaveAttribute('aria-current', 'page')

    fireEvent.click(screen.getByRole('button', { name: 'Proiezione' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Proiezione' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Proiezione' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText(FOOTER)).toBeInTheDocument()
  })

  it('has five tabs and reaches every screen, with a back control on sub-screens and the footer everywhere', async () => {
    render(<App />)
    await screen.findByText('Fai il primo versamento per iniziare il piano.')
    expect(screen.getAllByRole('button').filter((b) => b.closest('nav')).map((b) => b.textContent)).toEqual(TABS)

    fireEvent.click(screen.getByRole('button', { name: 'Piano' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Piano' })).toBeInTheDocument()
    expect(screen.getByText(FOOTER)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Catalogo' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Catalogo' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^VWRL/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Compra' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Compra VWRL' })).toBeInTheDocument()
    expect(screen.getByText(FOOTER)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Indietro' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Catalogo' })).toBeInTheDocument()

    for (const [item, title] of [
      ['Diario', 'Diario'],
      ['Collezione', 'Collezione'],
      ['Impostazioni', 'Impostazioni'],
      ['Impara', 'Impara'],
    ]) {
      fireEvent.click(screen.getByRole('button', { name: 'Altro' }))
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${item}`) }))
      expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
      expect(screen.getByText(FOOTER)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Indietro' }))
      expect(screen.getByRole('heading', { level: 1, name: 'Altro' })).toBeInTheDocument()
    }
  })
})

describe('App projection choices', () => {
  it('drops the horizon chosen in this session when a file is imported, using the imported one', async () => {
    await saveSettings(settings({ horizonYears: 20 }))
    render(<App />)
    await screen.findByRole('button', { name: 'Casa' })
    fireEvent.click(screen.getByRole('button', { name: 'Proiezione' }))
    fireEvent.click(await screen.findByRole('button', { name: '30 anni' }))
    expect(screen.getByRole('button', { name: '30 anni' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Altro' }))
    fireEvent.click(screen.getByRole('button', { name: /^Impostazioni/ }))
    const file = JSON.stringify({ schemaVersion: 1, exportedAt: 'x', trades: [], cash: [], settings: settings({ horizonYears: 10 }) })
    fireEvent.change(screen.getByLabelText('Importa da un file'), { target: { files: [new File([file], 'b.json', { type: 'application/json' })] } })
    fireEvent.click(await screen.findByRole('button', { name: 'Sì, sostituisci i dati' }))
    await screen.findByText('Dati importati.')

    fireEvent.click(screen.getByRole('button', { name: 'Proiezione' }))
    expect(await screen.findByRole('button', { name: '10 anni' })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('App reminder [R29]', () => {
  it('reminds of a pending contribution once a month, then not again', async () => {
    await saveSettings(settings())
    const first = render(<App />)
    const banner = await screen.findByText(/^Promemoria: il versamento di \w+ \(CHF 500\) ti aspetta\.$/)
    expect(banner).toBeInTheDocument()
    await vi.waitFor(async () => expect(await getMeta('reminderMonth')).toBe(monthKey(new Date().toISOString())))
    first.unmount()

    render(<App />)
    await screen.findByText('Fai il primo versamento per iniziare il piano.')
    expect(screen.queryByText(/^Promemoria/)).toBeNull()
  })
})
