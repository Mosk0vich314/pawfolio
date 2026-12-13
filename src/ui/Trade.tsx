import { useId, useState } from 'react'
import type { ChangeEvent } from 'react'
import { formatMoney } from '../domain/money'
import type { Trade as TradeRecord } from '../domain/portfolio'
import type { Series } from '../domain/types'
import { quantity, shares } from './format'
import { tickerOf } from './model'
import { checkTrade, fallNote, makeTrade } from './models/trade'
import type { CheckedTrade, TradeContext } from './models/trade'
import { newId } from './actions'

const amount = (v: number) => formatMoney(v, '').trim()

/**
 * Buy or sell one fund (ruling R-29): inputs are checked first, then the cost breakdown is shown, a one-line reason
 * is asked before the confirm button enables [R30], and a sale after a fall shows the fund's past falls. After
 * confirming there is one plain line: no picture, animation or reward [R24].
 */
export function Trade({
  ctx,
  quotePrice,
  series,
  prefill,
  onConfirm,
}: {
  ctx: TradeContext
  quotePrice: number | null
  /** The fund's own daily series in the base currency, for the fall note; null when unknown. */
  series: Series | null
  prefill?: { qty?: number; reason?: string; source?: TradeRecord['source'] }
  onConfirm: (t: TradeRecord) => Promise<void>
}) {
  const ids = { date: useId(), qty: useId(), price: useId(), reason: useId() }
  const [input, setInput] = useState({
    date: ctx.today,
    qty: prefill?.qty ? quantity(prefill.qty) : '',
    // The quote rounded to cents (Yahoo gives six decimals); the user can type the exact price.
    price: quotePrice ? String(Math.round(quotePrice * 100) / 100) : '',
  })
  const [reason, setReason] = useState(prefill?.reason ?? '')
  const [errors, setErrors] = useState<string[]>([])
  const [checked, setChecked] = useState<CheckedTrade | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const buy = ctx.side === 'BUY'
  const ticker = tickerOf(ctx.entry)
  const set = (k: keyof typeof input) => (e: ChangeEvent<HTMLInputElement>) => {
    setInput({ ...input, [k]: e.target.value })
    setChecked(null)
  }
  const check = () => {
    const r = checkTrade(input, ctx)
    setErrors(r.errors)
    setChecked(r.ok)
  }
  const confirm = async () => {
    if (!checked) return
    setBusy(true)
    setFailure(null)
    try {
      await onConfirm(makeTrade(checked, ctx, reason, prefill?.source ?? 'manual', newId('t')))
      const what = buy ? 'Acquisto registrato' : 'Vendita registrata'
      setDone(`${what}: ${quantity(checked.qty)} ${ticker} a ${formatMoney(checked.price, ctx.entry.currency)}, costi ${formatMoney(checked.costs.total, ctx.base)}.`)
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'Operazione non registrata.')
    } finally {
      setBusy(false)
    }
  }

  const fall = checked ? fallNote(series, checked.date, ctx) : null
  return (
    <>
      <header className="title">
        <h1>{`${buy ? 'Compra' : 'Vendi'} ${ticker}`}</h1>
        <p className="muted">{ctx.entry.name}</p>
      </header>
      {done ? (
        <section className="sec">
          <p role="status">{done}</p>
        </section>
      ) : (
        <section className="sec form">
          <p className="note">
            {buy
              ? `Liquidità disponibile: ${formatMoney(Math.max(0, ctx.cash), ctx.base)}.`
              : `Possiedi ${shares(ctx.held)}.`}
            {quotePrice ? ` Ultimo prezzo: ${formatMoney(quotePrice, ctx.entry.currency)}.` : ''}
          </p>
          <label htmlFor={ids.date}>Data</label>
          <input id={ids.date} type="date" value={input.date} max={ctx.today} onChange={set('date')} />
          <label htmlFor={ids.qty}>Quantità</label>
          <input id={ids.qty} inputMode="decimal" value={input.qty} onChange={set('qty')} />
          <label htmlFor={ids.price}>{`Prezzo (${ctx.entry.currency})`}</label>
          <input id={ids.price} inputMode="decimal" value={input.price} onChange={set('price')} />
          {errors.length > 0 && (
            <ul className="errors" role="alert">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          {!checked && (
            <button type="button" className="cta" onClick={check}>
              Mostra i costi
            </button>
          )}
          {checked && (
            <>
              <dl className="costs" aria-label="Costi dell'operazione">
                <dt>Controvalore</dt>
                <dd>{amount(checked.amountBase)}</dd>
                <dt>Commissione</dt>
                <dd>{amount(checked.costs.commission)}</dd>
                <dt>Spread di cambio</dt>
                <dd>{amount(checked.costs.fxSpread)}</dd>
                <dt>Tassa di bollo</dt>
                <dd>{amount(checked.costs.stampDuty)}</dd>
                <dt>Totale costi</dt>
                <dd>{amount(checked.costs.total)}</dd>
                <dt>{buy ? 'Totale da pagare' : 'Totale incassato'}</dt>
                <dd>
                  <b>{amount(checked.totalBase)}</b>
                </dd>
              </dl>
              <p className="note">{`Importi in ${ctx.base}, con la tariffa ${ctx.preset.label}.`}</p>
              {fall && (
                <div className="warn">
                  {fall.map((l) => (
                    <p key={l}>{l}</p>
                  ))}
                </div>
              )}
              <label htmlFor={ids.reason}>Perché? Una riga per il diario</label>
              <input id={ids.reason} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
              {failure && <p className="warn">{failure}</p>}
              <button type="button" className="cta" disabled={busy || reason.trim() === ''} onClick={() => void confirm()}>
                {buy ? "Conferma l'acquisto" : 'Conferma la vendita'}
              </button>
            </>
          )}
        </section>
      )}
    </>
  )
}
