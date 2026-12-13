import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import type { Settings as StoredSettings } from '../data/db'
import type { BrokerPreset } from '../domain/types'
import { Segmented } from './components/Segmented'
import { Sources } from './components/Sources'
import { dateTime, parseNumber, percent } from './format'

export interface SettingsProps {
  base: string
  baseChoices: readonly string[]
  /** The base currency can change only before the first movement: stored amounts stay in the currency they were made in. */
  canChangeBase: boolean
  presetId: string
  presets: BrokerPreset[]
  inflation: number
  real: boolean
  horizon: number
  horizonChoices: readonly number[]
  hasToken: boolean
  lastSync: string | null
  pendingTickers: string[]
  onPatch: (patch: Partial<StoredSettings>) => Promise<void>
  onSaveToken: (token: string | null) => Promise<void>
  onPush: () => Promise<void>
  onPull: () => Promise<void>
  /** Resolves the message to show. */
  onAddTicker: (symbol: string) => Promise<string>
  onDispatch: () => Promise<void>
  onExport: () => Promise<void>
  onImport: (json: string) => Promise<void>
}

type Status = { kind: 'ok' | 'error'; text: string } | null

/** Runs an action and keeps its outcome as a message; errors show their own (Italian) message. */
function useAction(): [Status, boolean, (fn: () => Promise<string | void>, ok?: string) => Promise<void>] {
  const [status, setStatus] = useState<Status>(null)
  const [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<string | void>, ok?: string) => {
    setBusy(true)
    setStatus(null)
    try {
      const text = (await fn()) || ok
      setStatus(text ? { kind: 'ok', text } : null)
    } catch (e) {
      setStatus({ kind: 'error', text: e instanceof Error ? e.message : 'Operazione non riuscita.' })
    } finally {
      setBusy(false)
    }
  }
  return [status, busy, run]
}

function Message({ status }: { status: Status }) {
  if (!status) return null
  return (
    <p className={status.kind === 'error' ? 'warn' : 'note'} role="status">
      {status.text}
    </p>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <>
      <hr className="rule" />
      <section className="sec form" aria-labelledby={id}>
        <h2 id={id}>{title}</h2>
        {children}
      </section>
    </>
  )
}

function presetLine(p: BrokerPreset): string {
  const c = p.commission
  const commission = c.fixed > 0 ? `${c.fixed} + ${percent(c.pct, 2)}` : percent(c.pct, 2)
  return `Commissione ${commission} (minimo ${c.min}), spread di cambio ${percent(p.fxSpreadPct, 2)}, custodia ${percent(p.custodyPctYear, 2)} l'anno, ${p.fractional ? 'frazioni di quota' : 'solo quote intere'}${p.foreignBroker ? ', niente tassa di bollo svizzera' : ''}.`
}

/** Settings: base currency, broker, projection defaults, GitHub token, gist sync, extra tickers, backup. */
export function Settings(p: SettingsProps) {
  const ids = { inflation: useId(), token: useId(), symbol: useId(), file: useId() }
  const [inflation, setInflation] = useState((p.inflation * 100).toFixed(1))
  const [token, setToken] = useState('')
  const [symbol, setSymbol] = useState('')
  const [confirmPull, setConfirmPull] = useState(false)
  const [pendingImport, setPendingImport] = useState<string | null>(null)
  const [general, , runGeneral] = useAction()
  const [inflationStatus, setInflationStatus] = useState<Status>(null)
  const [tokenStatus, tokenBusy, runToken] = useAction()
  const [syncStatus, syncBusy, runSync] = useAction()
  const [tickerStatus, tickerBusy, runTicker] = useAction()
  const [dispatchStatus, dispatchBusy, runDispatch] = useAction()
  const [backupStatus, backupBusy, runBackup] = useAction()

  const saveInflation = () => {
    const v = parseNumber(inflation)
    if (!(Number.isFinite(v) && v >= 0 && v <= 10)) {
      setInflationStatus({ kind: 'error', text: "L'inflazione deve essere un numero tra 0 e 10." })
      return
    }
    setInflationStatus(null)
    p.onPatch({ inflation: Math.round(v * 1000) / 100000 }).then(
      () => setInflationStatus({ kind: 'ok', text: 'Inflazione salvata.' }),
      (e: unknown) => setInflationStatus({ kind: 'error', text: e instanceof Error ? e.message : 'Inflazione non salvata.' }),
    )
  }

  const readFile = (f: File | undefined) => {
    if (!f) return
    const reader = new FileReader()
    reader.onload = () => setPendingImport(typeof reader.result === 'string' ? reader.result : null)
    reader.onerror = () => setPendingImport(null)
    reader.readAsText(f)
  }

  const noToken = !p.hasToken
  return (
    <>
      <header className="title">
        <h1>Impostazioni</h1>
      </header>
      <Message status={general} />

      <Section title="Valuta di base">
        <Segmented
          label="Valuta"
          options={p.baseChoices.map((c) => ({ value: c, label: c }))}
          value={p.base}
          disabled={!p.canChangeBase}
          onChange={(base) => void runGeneral(() => p.onPatch({ base }))}
        />
        {!p.canChangeBase && (
          <p className="note">
            La valuta di base si può cambiare solo prima del primo versamento: i movimenti registrati restano nella valuta in cui sono
            stati fatti.
          </p>
        )}
      </Section>

      <Section title="Broker">
        <p className="note">Le tariffe vengono dai listini ufficiali, con la data in cui sono state lette.</p>
        <ul className="presets">
          {p.presets.map((b) => (
            <li key={b.id}>
              <label>
                <input type="radio" name="preset" checked={b.id === p.presetId} onChange={() => void runGeneral(() => p.onPatch({ presetId: b.id }))} />
                <span>
                  <b>{b.label}</b>
                  <br />
                  <span className="note">{presetLine(b)}</span>
                </span>
              </label>
              <Sources sources={b.sources} />
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Proiezioni">
        <Segmented
          label="Valori"
          options={[
            { value: 'real', label: p.base === 'CHF' ? 'Franchi di oggi' : 'Valori di oggi' },
            { value: 'nominal', label: 'Nominali' },
          ]}
          value={p.real ? 'real' : 'nominal'}
          onChange={(v) => void runGeneral(() => p.onPatch({ real: v === 'real' }))}
        />
        <Segmented
          label="Orizzonte"
          options={p.horizonChoices.map((y) => ({ value: y, label: `${y} anni` }))}
          value={p.horizon}
          onChange={(horizonYears) => void runGeneral(() => p.onPatch({ horizonYears }))}
        />
        <label htmlFor={ids.inflation}>Inflazione ipotizzata (% l'anno)</label>
        <input id={ids.inflation} inputMode="decimal" value={inflation} onChange={(e) => setInflation(e.target.value)} />
        <button type="button" className="cta ghost" onClick={saveInflation}>
          Salva l'inflazione
        </button>
        <Message status={inflationStatus} />
      </Section>

      <Section title="GitHub">
        <p className="note">
          Serve un solo token fine-grained di GitHub con accesso al repository pawfolio e questi permessi: nel repository{' '}
          <b>Contents: read and write</b> e <b>Actions: read and write</b> (per aggiungere titoli e aggiornare i prezzi);
          nell'account <b>Gists: read and write</b> (per la sincronizzazione). Il token resta solo su questo dispositivo: non entra
          nei backup né nella sincronizzazione.
        </p>
        {p.hasToken && <p>Un token è salvato su questo dispositivo.</p>}
        <label htmlFor={ids.token}>Token GitHub</label>
        <input id={ids.token} type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} />
        <div className="actions">
          <button
            type="button"
            className="cta"
            disabled={tokenBusy || token.trim() === ''}
            onClick={() =>
              void runToken(async () => {
                await p.onSaveToken(token.trim())
                setToken('')
              }, 'Token salvato su questo dispositivo.')
            }
          >
            Salva il token
          </button>
          {p.hasToken && (
            <button type="button" className="cta ghost" disabled={tokenBusy} onClick={() => void runToken(() => p.onSaveToken(null), 'Token rimosso.')}>
              Rimuovi il token
            </button>
          )}
        </div>
        <Message status={tokenStatus} />
      </Section>

      <Section title="Sincronizzazione">
        <p className="note">Copia dei dati in un gist privato di GitHub, per usarli su un altro dispositivo.</p>
        {noToken && <p className="note">Serve il token GitHub.</p>}
        {p.lastSync && <p className="note">{`Ultima sincronizzazione: ${dateTime(p.lastSync)}.`}</p>}
        <div className="actions">
          <button type="button" className="cta" disabled={noToken || syncBusy} onClick={() => void runSync(p.onPush, 'Dati salvati nel cloud.')}>
            Salva nel cloud
          </button>
          <button type="button" className="cta ghost" disabled={noToken || syncBusy} onClick={() => setConfirmPull(true)}>
            Recupera dal cloud
          </button>
        </div>
        {confirmPull && (
          <div className="confirm">
            <p>I dati del cloud sostituiranno quelli di questo dispositivo; prima viene tenuta una copia automatica.</p>
            <div className="actions">
              <button
                type="button"
                className="cta"
                onClick={() => {
                  setConfirmPull(false)
                  void runSync(p.onPull, 'Dati recuperati dal cloud.')
                }}
              >
                Sì, sostituisci i dati
              </button>
              <button type="button" className="cta ghost" onClick={() => setConfirmPull(false)}>
                Annulla
              </button>
            </div>
          </div>
        )}
        <Message status={syncStatus} />
      </Section>

      <Section title="Titoli fuori catalogo">
        <p className="note">
          Puoi seguire anche un altro titolo con il suo simbolo Yahoo (per esempio NESN.SW). Conta come una singola azione: non ha
          dati verificati come i fondi del catalogo.
        </p>
        {noToken && <p className="note">Serve il token GitHub.</p>}
        {p.pendingTickers.map((t) => (
          <p className="note" key={t}>{`${t}: in attesa dei primi prezzi.`}</p>
        ))}
        <label htmlFor={ids.symbol}>Simbolo Yahoo</label>
        <input id={ids.symbol} autoCapitalize="characters" spellCheck={false} value={symbol} onChange={(e) => setSymbol(e.target.value)} />
        <div className="actions">
          <button
            type="button"
            className="cta"
            disabled={noToken || tickerBusy || symbol.trim() === ''}
            onClick={() =>
              void runTicker(async () => {
                const msg = await p.onAddTicker(symbol.trim())
                setSymbol('')
                return msg
              })
            }
          >
            Aggiungi
          </button>
          <button type="button" className="cta ghost" disabled={noToken || dispatchBusy} onClick={() => void runDispatch(p.onDispatch, 'Aggiornamento dei prezzi avviato: i nuovi dati arrivano in qualche minuto.')}>
            Aggiorna ora
          </button>
        </div>
        <Message status={tickerStatus} />
        <Message status={dispatchStatus} />
      </Section>

      <Section title="Backup">
        <p className="note">Un file JSON con tutti i dati, senza il token. Importarlo sostituisce i dati di questo dispositivo.</p>
        <button type="button" className="cta" disabled={backupBusy} onClick={() => void runBackup(p.onExport, 'File esportato.')}>
          Esporta i dati
        </button>
        <label htmlFor={ids.file}>Importa da un file</label>
        <input
          id={ids.file}
          type="file"
          accept="application/json,.json"
          onChange={(e) => {
            readFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        {pendingImport !== null && (
          <div className="confirm">
            <p>I dati del file sostituiranno quelli di questo dispositivo; prima viene tenuta una copia automatica.</p>
            <div className="actions">
              <button
                type="button"
                className="cta"
                onClick={() => {
                  const json = pendingImport
                  setPendingImport(null)
                  void runBackup(() => p.onImport(json), 'Dati importati.')
                }}
              >
                Sì, sostituisci i dati
              </button>
              <button type="button" className="cta ghost" onClick={() => setPendingImport(null)}>
                Annulla
              </button>
            </div>
          </div>
        )}
        <Message status={backupStatus} />
      </Section>
    </>
  )
}
