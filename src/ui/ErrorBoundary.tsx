import { Component, useState } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { downloadExport } from './download'

function Fallback({ onExport }: { onExport: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null)
  const exportData = async () => {
    setBusy(true)
    setStatus(null)
    try {
      await onExport()
      setStatus({ error: false, text: 'File esportato.' })
    } catch (e) {
      setStatus({ error: true, text: e instanceof Error ? e.message : 'Esportazione non riuscita.' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="app">
      <main className="screen">
        <header className="title">
          <h1>Qualcosa è andato storto</h1>
          <p className="muted">
            Questa schermata non si è potuta mostrare. I tuoi dati restano salvati su questo dispositivo: puoi esportarli in un file
            JSON per conservarli, poi ricaricare l'app.
          </p>
        </header>
        <section className="sec form">
          <div className="actions">
            <button type="button" className="cta" disabled={busy} onClick={() => void exportData()}>
              Esporta i dati (JSON)
            </button>
            <button type="button" className="cta ghost" onClick={() => window.location.reload()}>
              Ricarica l'app
            </button>
          </div>
          {status && (
            <p className={status.error ? 'warn' : 'note'} role="status">
              {status.text}
            </p>
          )}
        </section>
        <p className="foot">Simulazione a scopo didattico, non è consulenza finanziaria.</p>
      </main>
    </div>
  )
}

/**
 * Catches a crash anywhere in the app and shows an Italian fallback that keeps the footer and offers the JSON export,
 * so the data can always be saved.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; onExport?: () => Promise<void> }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Pawfolio crashed', error, info.componentStack)
  }

  render(): ReactNode {
    if (this.state.failed) return <Fallback onExport={this.props.onExport ?? downloadExport} />
    return this.props.children
  }
}
