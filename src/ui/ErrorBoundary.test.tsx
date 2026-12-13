import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

function Broken(): never {
  throw new Error('boom')
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    // React logs the caught error; keep the test output clean.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it('renders its children when nothing fails', () => {
    render(
      <ErrorBoundary onExport={vi.fn()}>
        <p>Tutto bene</p>
      </ErrorBoundary>,
    )
    expect(screen.getByText('Tutto bene')).toBeInTheDocument()
  })

  it('shows an Italian fallback with the footer and the JSON export when a screen crashes', async () => {
    const onExport = vi.fn().mockResolvedValue(undefined)
    render(
      <ErrorBoundary onExport={onExport}>
        <Broken />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('heading', { name: 'Qualcosa è andato storto' })).toBeInTheDocument()
    expect(screen.getByText(/I tuoi dati restano salvati su questo dispositivo/)).toBeInTheDocument()
    expect(screen.getByText('Simulazione a scopo didattico, non è consulenza finanziaria.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Esporta i dati (JSON)' }))
    expect(onExport).toHaveBeenCalledOnce()
    expect(await screen.findByText('File esportato.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: "Ricarica l'app" })).toBeInTheDocument()
  })

  it('says when the export itself fails', async () => {
    render(
      <ErrorBoundary onExport={vi.fn().mockRejectedValue(new Error('Archivio non disponibile.'))}>
        <Broken />
      </ErrorBoundary>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Esporta i dati (JSON)' }))
    expect(await screen.findByText('Archivio non disponibile.')).toBeInTheDocument()
  })
})
