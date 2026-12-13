import { useState } from 'react'
import { signedAmount, signedPct } from '../format'
import type { MoverRow } from '../model'

type Period = 'month' | 'day'

/**
 * What moved the portfolio [R28]: the month by default, the day one tap away. Bars start at the left of a tick
 * track, scaled to the largest impact; gains marmalade, losses a grey hatch, every amount in the same text colour.
 * A holding in another currency gets a small line splitting its impact into market and currency [R33], in the same
 * neutral grey. Nothing is red or green, nothing flashes.
 */
export function Movers({ month, day, base }: { month: MoverRow[]; day: MoverRow[]; base: string }) {
  const [period, setPeriod] = useState<Period>('month')
  const rows = period === 'month' ? month : day
  const max = rows.reduce((m, r) => Math.max(m, Math.abs(r.impactBase)), 0)
  const option = (value: Period, label: string) => (
    <button type="button" className={period === value ? 'on' : undefined} aria-pressed={period === value} onClick={() => setPeriod(value)}>
      {label}
    </button>
  )
  return (
    <>
      <div className="toggle" role="group" aria-label="Periodo">
        {option('month', 'Questo mese')}
        {option('day', 'Oggi')}
      </div>
      {rows.length === 0 ? (
        <p className="note">Nessun dato per questo periodo.</p>
      ) : (
        <ul className="movers">
          {rows.map((r) => (
            <li key={r.listingId}>
              <div className="t">
                <b>{r.ticker}</b>
                <span>{r.name}</span>
              </div>
              <div className="bar" aria-hidden="true">
                <i
                  className={r.impactBase < 0 ? 'neg' : undefined}
                  style={{ width: max > 0 ? `${(Math.abs(r.impactBase) / max) * 100}%` : '0%' }}
                />
              </div>
              <div className="a">
                {signedAmount(r.impactBase)}
                {r.pct !== null && <small>{signedPct(r.pct)}</small>}
              </div>
              {r.split && <p className="split">{`mercato ${signedAmount(r.split.market)} · valuta ${signedAmount(r.split.currency)}`}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="note">Impatto in {base}: peso nel portafoglio per variazione del prezzo.</p>
      {rows.some((r) => r.split) && (
        <p className="note">{`Per i titoli in un'altra valuta: quanto viene dal mercato e quanto dal cambio verso ${base}.`}</p>
      )}
    </>
  )
}
