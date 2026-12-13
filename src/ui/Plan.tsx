import { useId, useState } from 'react'
import { formatMoney } from '../domain/money'
import type { PlanSettings } from '../domain/plan'
import { monthYear, parseNumber, shares, shortMoney } from './format'
import { checkPlanForm } from './models/plan'
import type { ContributionPreview, PlanView } from './models/plan'

const amount = (v: number) => formatMoney(v, '').trim()

function PlanEditor({ view, onSave, onCancel }: { view: PlanView; onSave: (p: PlanSettings) => Promise<void>; onCancel?: () => void }) {
  const ids = { monthly: useId(), increase: useId(), head: useId() }
  const p = view.plan && view.configured ? view.plan : null
  // The amount shown is this month's, with the yearly increases so far [R14].
  const [monthly, setMonthly] = useState(p ? String(view.planned) : '')
  const [increase, setIncrease] = useState(p ? String(p.yearlyIncreasePct) : '0')
  const [weights, setWeights] = useState<Record<string, string>>(
    p ? Object.fromEntries(Object.entries(p.targets).map(([id, w]) => [id, String(Math.round(w * 10000) / 100)])) : {},
  )
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const sum = Object.values(weights).reduce((a, w) => a + (parseNumber(w) || 0), 0)

  const save = async () => {
    const r = checkPlanForm({ monthly, increase, weights, startMonth: view.monthKey, current: p ? { plan: p, planned: view.planned } : undefined })
    setErrors(r.errors)
    if (!r.plan) return
    setBusy(true)
    try {
      await onSave(r.plan)
    } catch (e) {
      setErrors([e instanceof Error ? e.message : 'Piano non salvato.'])
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="sec form" aria-labelledby={ids.head}>
      <h2 id={ids.head}>{p ? 'Modifica il piano' : 'Imposta il piano'}</h2>
      <p className="note">Scegli quanto versare ogni mese e come dividerlo tra i fondi. Puoi cambiarlo quando vuoi.</p>
      <label htmlFor={ids.monthly}>{`Importo mensile (${view.base})`}</label>
      <input id={ids.monthly} inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} />
      <label htmlFor={ids.increase}>Aumento ogni gennaio (%)</label>
      <input id={ids.increase} inputMode="decimal" value={increase} onChange={(e) => setIncrease(e.target.value)} />
      <p className="note">Un aumento deciso adesso scatta da solo ogni gennaio: è più facile che deciderlo ogni anno.</p>
      <fieldset className="weights">
        <legend>Pesi dei fondi (%)</legend>
        {view.funds.map((f) => (
          <div className="weight" key={f.id}>
            <label htmlFor={`w-${f.id}`}>
              <b>{f.ticker}</b> <span>{f.name}</span>
            </label>
            <input
              id={`w-${f.id}`}
              inputMode="decimal"
              value={weights[f.id] ?? ''}
              onChange={(e) => setWeights({ ...weights, [f.id]: e.target.value })}
            />
          </div>
        ))}
        <p className="note">{`Totale: ${Math.round(sum * 100) / 100}%`}</p>
      </fieldset>
      {errors.length > 0 && (
        <ul className="errors" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="actions">
        <button type="button" className="cta" disabled={busy} onClick={() => void save()}>
          Salva il piano
        </button>
        {onCancel && (
          <button type="button" className="cta ghost" onClick={onCancel}>
            Annulla
          </button>
        )}
      </div>
    </section>
  )
}

function Contribution({
  view,
  preview,
  onConfirm,
}: {
  view: PlanView
  preview: (amount: number) => ContributionPreview
  onConfirm: (amount: number) => Promise<string>
}) {
  const ids = { amount: useId(), head: useId() }
  const [text, setText] = useState(String(view.planned))
  const [busy, setBusy] = useState(false)
  const [line, setLine] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const value = parseNumber(text)
  const p = view.status === 'pending' ? preview(value) : null

  const confirm = async () => {
    setBusy(true)
    setFailure(null)
    try {
      setLine(await onConfirm(value))
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'Versamento non registrato.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="sec form" aria-labelledby={ids.head}>
      <h2 id={ids.head}>{`Versamento di ${view.month}`}</h2>
      {line && <p role="status">{line}</p>}
      {view.status === 'done' && !line && <p>{`Il versamento di ${view.month} è fatto.`}</p>}
      {p && (
        <>
          <label htmlFor={ids.amount}>{`Importo di ${view.month} (${view.base})`}</label>
          <input id={ids.amount} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
          {p.error ? (
            <p className="warn">{p.error}</p>
          ) : (
            <>
              <ul className="rows" aria-label="Ordini del piano">
                {p.orders.map((o) => (
                  <li key={o.listingId}>
                    <span className="t">
                      <b>{o.ticker}</b>
                      <span>{shares(o.qty)}</span>
                    </span>
                    <span className="a">
                      {amount(o.amountBase)}
                      <small>{`costi ${amount(o.estCost.total)}`}</small>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="note">{`Resta in cassa: ${formatMoney(p.leftover, view.base)}`}</p>
              <p className="note">Si usa anche la liquidità già in cassa. Prima si comprano i fondi sotto il loro peso, così il piano si ribilancia senza vendere.</p>
            </>
          )}
          {failure && <p className="warn">{failure}</p>}
          <button type="button" className="cta" disabled={busy || !!p.error} onClick={() => void confirm()}>
            Conferma il versamento
          </button>
        </>
      )}
    </section>
  )
}

function Cash({ view, onDeposit }: { view: PlanView; onDeposit: (amount: number) => Promise<string> }) {
  const ids = { head: useId(), amount: useId() }
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null)
  const deposit = async () => {
    const v = parseNumber(text)
    if (!(Number.isFinite(v) && v > 0)) {
      setMessage({ error: true, text: "L'importo deve essere maggiore di zero." })
      return
    }
    setBusy(true)
    try {
      setMessage({ error: false, text: await onDeposit(v) })
      setText('')
    } catch (e) {
      setMessage({ error: true, text: e instanceof Error ? e.message : 'Versamento non registrato.' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="sec form" aria-labelledby={ids.head}>
      <h2 id={ids.head}>Liquidità</h2>
      <p>{`In cassa: ${formatMoney(Math.max(0, view.cash), view.base)}`}</p>
      <p className="note">
        Per comprare fuori dal piano puoi versare in cassa senza investire subito. È liquidità in più: non conta come versamento del piano del mese.
      </p>
      <label htmlFor={ids.amount}>{`Versa in cassa (${view.base})`}</label>
      <input id={ids.amount} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="actions">
        <button type="button" className="cta ghost" disabled={busy} onClick={() => void deposit()}>
          Versa
        </button>
      </div>
      {message && (
        <p className={message.error ? 'warn' : 'note'} role="status">
          {message.text}
        </p>
      )}
    </section>
  )
}

/**
 * Plan screen [R11]-[R15]: the month's contribution prefilled and confirmed with one tap, its orders and the cash left,
 * the yearly rebalance when there is one, and the plan itself.
 */
export function Plan({
  view,
  preview,
  onConfirm,
  onSavePlan,
  onRebalance,
  onTrade,
  onDeposit,
}: {
  view: PlanView
  preview: (amount: number) => ContributionPreview
  onConfirm: (amount: number) => Promise<string>
  onSavePlan: (p: PlanSettings) => Promise<void>
  onRebalance: (acted: boolean) => Promise<void>
  onTrade: (listingId: string, side: 'BUY' | 'SELL', amountBase: number) => void
  /** Puts money in cash without buying; resolves the line to show. */
  onDeposit: (amount: number) => Promise<string>
}) {
  const [editing, setEditing] = useState(false)
  const [rebalanceBusy, setRebalanceBusy] = useState(false)
  const [rebalanceStatus, setRebalanceStatus] = useState<{ error: boolean; text: string } | null>(null)
  const rebalanceId = useId()
  const chooseRebalance = async (acted: boolean) => {
    setRebalanceBusy(true)
    setRebalanceStatus(null)
    try {
      await onRebalance(acted)
      setRebalanceStatus({
        error: false,
        text: acted ? 'Ribilanciamento registrato: il prossimo controllo fra un anno.' : 'Va bene: il prossimo controllo fra un anno.',
      })
    } catch (e) {
      setRebalanceStatus({ error: true, text: e instanceof Error ? e.message : 'Scelta non salvata.' })
    } finally {
      setRebalanceBusy(false)
    }
  }
  const planId = useId()
  const plan = view.plan
  return (
    <>
      <header className="title">
        <h1>Piano</h1>
        <p className="muted">Investi i soldi appena li guadagni: ogni mese la stessa cifra, senza aspettare il momento giusto.</p>
      </header>
      {!view.configured || editing ? (
        <PlanEditor
          view={view}
          onSave={async (p) => {
            await onSavePlan(p)
            setEditing(false)
          }}
          onCancel={view.configured ? () => setEditing(false) : undefined}
        />
      ) : (
        <>
          <Contribution key={`${view.monthKey}-${view.planned}`} view={view} preview={preview} onConfirm={onConfirm} />
          {view.rebalance && (
            <>
              <hr className="rule" />
              <section className="sec" aria-labelledby={rebalanceId}>
                <h2 id={rebalanceId}>Ribilanciamento annuale</h2>
                <p className="note">
                  Una classe del portafoglio si è allontanata di più di 5 punti dal suo peso. Una volta l'anno conviene riportarla
                  al peso del piano.
                </p>
                <ul className="rows">
                  {[...view.rebalance.sells.map((r) => ['SELL', r] as const), ...view.rebalance.buys.map((r) => ['BUY', r] as const)].map(
                    ([side, r]) => (
                      <li key={`${side}-${r.listingId}`}>
                        <span>{`${side === 'SELL' ? 'Vendi' : 'Compra'} ${r.ticker} per ${formatMoney(r.amountBase, view.base)}`}</span>
                        <button type="button" className="mini" onClick={() => onTrade(r.listingId, side, r.amountBase)}>
                          Apri
                        </button>
                      </li>
                    ),
                  )}
                </ul>
                <div className="actions">
                  <button type="button" className="cta" disabled={rebalanceBusy} onClick={() => void chooseRebalance(true)}>
                    Ho ribilanciato
                  </button>
                  <button type="button" className="cta ghost" disabled={rebalanceBusy} onClick={() => void chooseRebalance(false)}>
                    Non quest'anno
                  </button>
                </div>
              </section>
            </>
          )}
          {rebalanceStatus && (
            <p className={rebalanceStatus.error ? 'sec warn' : 'sec note'} role="status">
              {rebalanceStatus.text}
            </p>
          )}
          <hr className="rule" />
          <section className="sec" aria-labelledby={planId}>
            <h2 id={planId}>Il tuo piano</h2>
            {plan && (
              <p>
                {view.planned === plan.monthly
                  ? `${shortMoney(plan.monthly, view.base)} al mese, da ${monthYear(`${plan.startMonth}-01`)}.`
                  : `${shortMoney(view.planned, view.base)} al mese a ${view.month}: il piano è partito con ${shortMoney(plan.monthly, view.base)} a ${monthYear(`${plan.startMonth}-01`)}, più gli aumenti di gennaio.`}
              </p>
            )}
            <ul className="rows">
              {view.targets.map((t) => (
                <li key={t.listingId}>
                  <span className="t">
                    <b>{t.ticker}</b>
                    <span>{t.name}</span>
                  </span>
                  <span className="a">{`${Math.round(t.weight * 1000) / 10}%`}</span>
                </li>
              ))}
            </ul>
            <p className="note">
              {plan && plan.yearlyIncreasePct > 0 ? `Ogni gennaio l'importo cresce del ${plan.yearlyIncreasePct}%.` : 'Nessun aumento annuale.'}
            </p>
            <button type="button" className="cta ghost" onClick={() => setEditing(true)}>
              Modifica il piano
            </button>
          </section>
        </>
      )}
      <hr className="rule" />
      <Cash view={view} onDeposit={onDeposit} />
    </>
  )
}

/** The monthly contribution reminder: once a month, only about the contribution, never about prices [R29]. */
export function ReminderBanner({ month, amount, onOpen, onClose }: { month: string; amount: string; onOpen: () => void; onClose: () => void }) {
  return (
    <div className="reminder" role="status">
      <p>{`Promemoria: il versamento di ${month} (${amount}) ti aspetta.`}</p>
      <div className="actions">
        <button type="button" className="mini" onClick={onOpen}>
          Vai al piano
        </button>
        <button type="button" className="mini" onClick={onClose}>
          Chiudi
        </button>
      </div>
    </div>
  )
}
