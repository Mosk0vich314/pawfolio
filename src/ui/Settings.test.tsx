import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { vi } from 'vitest'
import { PROFILE } from './profile'
import { Settings } from './Settings'
import type { SettingsProps } from './Settings'

const renderSettings = (over: Partial<SettingsProps> = {}) => {
  const props: SettingsProps = {
    base: 'CHF',
    baseChoices: ['CHF', 'EUR', 'USD'],
    canChangeBase: true,
    presetId: 'neobroker',
    presets: PROFILE.brokers,
    inflation: 0.01,
    real: true,
    horizon: 20,
    horizonChoices: [10, 20, 30],
    hasToken: false,
    lastSync: null,
    pendingTickers: [],
    onPatch: vi.fn().mockResolvedValue(undefined),
    onSaveToken: vi.fn().mockResolvedValue(undefined),
    onPush: vi.fn().mockResolvedValue(undefined),
    onPull: vi.fn().mockResolvedValue(undefined),
    onAddTicker: vi.fn().mockResolvedValue('NESN.SW aggiunto.'),
    onDispatch: vi.fn().mockResolvedValue(undefined),
    onExport: vi.fn().mockResolvedValue(undefined),
    onImport: vi.fn().mockResolvedValue(undefined),
    ...over,
  }
  render(<Settings {...props} />)
  return props
}

const section = (name: string) => screen.getByRole('region', { name })
/** Lets the actions started by a click finish, so their state updates happen inside act. */
const settle = () => act(async () => {})

describe('Settings', () => {
  it('changes the base currency while the portfolio is empty', async () => {
    const p = renderSettings()
    fireEvent.click(within(section('Valuta di base')).getByRole('button', { name: 'EUR' }))
    expect(p.onPatch).toHaveBeenCalledWith({ base: 'EUR' })
    await settle()
  })

  it('keeps the base currency once there are movements, and says why', () => {
    renderSettings({ canChangeBase: false })
    const sec = section('Valuta di base')
    expect(within(sec).getByRole('button', { name: 'EUR' })).toBeDisabled()
    expect(within(sec).getByText(/solo prima del primo versamento/)).toBeInTheDocument()
  })

  it('picks a broker preset, with its sources', async () => {
    const p = renderSettings()
    const sec = section('Broker')
    fireEvent.click(within(sec).getByLabelText(/Banca tradizionale/))
    expect(p.onPatch).toHaveBeenCalledWith({ presetId: 'bank' })
    await settle()
    expect(within(sec).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(
      PROFILE.brokers.flatMap((b) => b.sources.map((s) => s.url)),
    )
  })

  it('edits the inflation as a percentage and stores a fraction', async () => {
    const p = renderSettings()
    const input = screen.getByLabelText("Inflazione ipotizzata (% l'anno)")
    expect(input).toHaveValue('1.0')
    fireEvent.change(input, { target: { value: 'tanta' } })
    fireEvent.click(screen.getByRole('button', { name: "Salva l'inflazione" }))
    expect(screen.getByText("L'inflazione deve essere un numero tra 0 e 10.")).toBeInTheDocument()
    fireEvent.change(input, { target: { value: '1,5' } })
    fireEvent.click(screen.getByRole('button', { name: "Salva l'inflazione" }))
    expect(p.onPatch).toHaveBeenCalledWith({ inflation: 0.015 })
    await within(section('Proiezioni')).findByText('Inflazione salvata.')
  })

  it('says the inflation is saved only when saving worked', async () => {
    renderSettings({ onPatch: vi.fn().mockRejectedValue(new Error('Impostazioni non salvate.')) })
    fireEvent.change(screen.getByLabelText("Inflazione ipotizzata (% l'anno)"), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: "Salva l'inflazione" }))
    await settle()
    expect(within(section('Proiezioni')).getByText('Impostazioni non salvate.')).toBeInTheDocument()
    expect(screen.queryByText('Inflazione salvata.')).toBeNull()
  })

  it('sets the default values and horizon of the projection', async () => {
    const p = renderSettings()
    const sec = section('Proiezioni')
    fireEvent.click(within(sec).getByRole('button', { name: 'Nominali' }))
    expect(p.onPatch).toHaveBeenCalledWith({ real: false })
    fireEvent.click(within(sec).getByRole('button', { name: '30 anni' }))
    expect(p.onPatch).toHaveBeenCalledWith({ horizonYears: 30 })
    await settle()
  })

  it('stores the GitHub token without showing it, and explains the permissions it needs', async () => {
    const p = renderSettings()
    const sec = section('GitHub')
    const input = within(sec).getByLabelText('Token GitHub')
    expect(input).toHaveAttribute('type', 'password')
    expect(within(sec).getByText(/Contents: read and write/)).toBeInTheDocument()
    expect(within(sec).getByText(/Actions: read and write/)).toBeInTheDocument()
    expect(within(sec).getByText(/Gists: read and write/)).toBeInTheDocument()
    expect(within(sec).getByText(/solo su questo dispositivo/)).toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'github_pat_SECRET' } })
    fireEvent.click(within(sec).getByRole('button', { name: 'Salva il token' }))
    expect(p.onSaveToken).toHaveBeenCalledWith('github_pat_SECRET')
    await within(sec).findByText('Token salvato su questo dispositivo.')
    expect(document.body.textContent).not.toContain('github_pat_SECRET')
    expect(input).toHaveValue('')
  })

  it('syncs with the private gist, asking before replacing the local data', async () => {
    const p = renderSettings({ hasToken: true, lastSync: '2026-12-10T08:00:00.000Z' })
    const sec = section('Sincronizzazione')
    expect(within(sec).getByText(/Ultima sincronizzazione: 10.12.2026/)).toBeInTheDocument()
    fireEvent.click(within(sec).getByRole('button', { name: 'Salva nel cloud' }))
    expect(p.onPush).toHaveBeenCalled()
    await within(sec).findByText('Dati salvati nel cloud.')
    fireEvent.click(within(sec).getByRole('button', { name: 'Recupera dal cloud' }))
    expect(p.onPull).not.toHaveBeenCalled()
    fireEvent.click(within(sec).getByRole('button', { name: 'Sì, sostituisci i dati' }))
    expect(p.onPull).toHaveBeenCalled()
    await within(sec).findByText('Dati recuperati dal cloud.')
  })

  it('shows the error of a failed sync', async () => {
    renderSettings({ hasToken: true, onPush: vi.fn().mockRejectedValue(new Error('Salvataggio nel cloud: GitHub ha risposto con errore 401.')) })
    fireEvent.click(screen.getByRole('button', { name: 'Salva nel cloud' }))
    await screen.findByText('Salvataggio nel cloud: GitHub ha risposto con errore 401.')
  })

  it('adds a ticker and offers to update the prices now', async () => {
    const p = renderSettings({ hasToken: true, pendingTickers: ['AAPL'] })
    const sec = section('Titoli fuori catalogo')
    expect(within(sec).getByText('AAPL: in attesa dei primi prezzi.')).toBeInTheDocument()
    fireEvent.change(within(sec).getByLabelText('Simbolo Yahoo'), { target: { value: 'NESN.SW' } })
    fireEvent.click(within(sec).getByRole('button', { name: 'Aggiungi' }))
    expect(p.onAddTicker).toHaveBeenCalledWith('NESN.SW')
    await within(sec).findByText('NESN.SW aggiunto.')
    fireEvent.click(within(sec).getByRole('button', { name: 'Aggiorna ora' }))
    expect(p.onDispatch).toHaveBeenCalled()
    await within(sec).findByText(/Aggiornamento dei prezzi avviato/)
  })

  it('exports and imports a backup file', async () => {
    const p = renderSettings()
    const sec = section('Backup')
    fireEvent.click(within(sec).getByRole('button', { name: 'Esporta i dati' }))
    expect(p.onExport).toHaveBeenCalled()
    await within(sec).findByText('File esportato.')
    const file = new File(['{"schemaVersion":1}'], 'pawfolio.json', { type: 'application/json' })
    fireEvent.change(within(sec).getByLabelText('Importa da un file'), { target: { files: [file] } })
    fireEvent.click(await within(sec).findByRole('button', { name: 'Sì, sostituisci i dati' }))
    await within(sec).findByText('Dati importati.')
    expect(p.onImport).toHaveBeenCalledWith('{"schemaVersion":1}')
  })
})
