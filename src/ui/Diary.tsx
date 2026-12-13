import { formatMoney } from '../domain/money'
import { shares } from './format'
import type { DiaryEntry } from './models/diary'

const amount = (v: number) => formatMoney(v, '').trim()

/**
 * Decision diary [R32]: each buy or sale outside the plan with its reason; after six months a buy is compared with the
 * same money in the benchmark and a sale with keeping the position. Never with other people.
 */
export function Diary({ entries, base }: { entries: DiaryEntry[]; base: string }) {
  return (
    <>
      <header className="title">
        <h1>Diario</h1>
        <p className="muted">
          Qui finiscono gli acquisti e le vendite fuori dal piano, con il loro perché. Dopo sei mesi ogni scelta si confronta con il
          fondo di riferimento, o con l'aver tenuto la posizione.
        </p>
      </header>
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
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
