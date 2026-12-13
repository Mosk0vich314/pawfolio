import { useState } from 'react'
import { formatMoney } from '../domain/money'
import { shares } from './format'
import type { DiaryEntry } from './models/diary'

const amount = (v: number) => formatMoney(v, '').trim()


/** Undo of the last recorded trade, behind a confirmation: a mistaken entry (a wrong date or quantity) can be removed. */
function Undo({ id, onUndo }: { id: string; onUndo: (id: string) => Promise<void> }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const undo = async () => {
    setAsking(false)
    setFailure(null)
    setBusy(true)
    try {
      // The parent says it is done: this entry leaves the list.
      await onUndo(id)
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'Operazione non cancellata.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {!asking && (
        <button type="button" className="mini" disabled={busy} onClick={() => setAsking(true)}>
          Annulla questa operazione
        </button>
      )}
      {asking && (
        <div className="confirm">
          <p>L'operazione sarà cancellata dal portafoglio e dal diario: quote e liquidità tornano come prima.</p>
          <div className="actions">
            <button type="button" className="cta" onClick={() => void undo()}>
              Sì, cancellala
            </button>
            <button type="button" className="cta ghost" onClick={() => setAsking(false)}>
              No, tienila
            </button>
          </div>
        </div>
      )}
      {failure && (
        <p className="warn" role="status">
          {failure}
        </p>
      )}
    </>
  )
}

/**
 * Decision diary [R32]: each buy or sale outside the plan with its reason; after six months a buy is compared with the
 * same money in the benchmark and a sale with keeping the position. Never with other people. The last trade recorded
 * can be undone, to fix a mistaken entry.
 */
export function Diary({ entries, base, onUndo }: { entries: DiaryEntry[]; base: string; onUndo?: (id: string) => Promise<void> }) {
  const [undone, setUndone] = useState<string | null>(null)
  return (
    <>
      <header className="title">
        <h1>Diario</h1>
        <p className="muted">
          Qui finiscono gli acquisti e le vendite fuori dal piano, con il loro perché. Dopo sei mesi ogni scelta si confronta con il
          fondo di riferimento, o con l'aver tenuto la posizione.
        </p>
      </header>
      {undone && (
        <p className="note" role="status">
          {undone}
        </p>
      )}
      {entries.length === 0 ? (
        <p className="sec note">Ancora nessuna voce: i versamenti del piano non hanno bisogno di un motivo.</p>
      ) : (
        <ul className="diary">
          {entries.map((e) => (
            <li key={e.id}>
              <p className="lab">{`${e.side === 'BUY' ? 'Acquisto' : 'Vendita'} · ${e.date} · ${e.ticker} · ${shares(e.qty)} · ${base} ${amount(e.amountBase)}`}</p>
              {e.reason ? <p className="reason">{e.reason}</p> : <p className="muted">Nessun motivo scritto.</p>}
              {e.review === null && <p className="note">Storico non disponibile: il confronto non si può fare.</p>}
              {e.review && !e.review.due && <p className="note">{e.plan ? `${e.review.label}.` : `${e.review.label}, dal ${e.reviewFrom}.`}</p>}
              {e.review?.due && (
                <>
                  <dl className="costs">
                    <dt>{e.side === 'BUY' ? 'La tua scelta' : 'Vendendo'}</dt>
                    <dd>{amount(e.review.mine)}</dd>
                    <dt>{e.review.otherName}</dt>
                    <dd>{amount(e.review.other)}</dd>
                  </dl>
                  <p>
                    <b>{e.review.label}</b>
                  </p>
                </>
              )}
              {e.undoable && onUndo && (
                <Undo
                  id={e.id}
                  onUndo={async (id) => {
                    await onUndo(id)
                    setUndone('Operazione cancellata.')
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
