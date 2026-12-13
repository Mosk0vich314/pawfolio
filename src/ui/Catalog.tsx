import { useId, useState } from 'react'
import { formatMoney } from '../domain/money'
import { FundCard } from './FundCard'
import { shares } from './format'
import type { CatalogView } from './models/fund'

/** Catalog screen: the holdings (each one opens a trade), then every fund by role with its card [R1]-[R7]. */
export function Catalog({ view, base, onTrade }: { view: CatalogView; base: string; onTrade: (listingId: string, side: 'BUY' | 'SELL') => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const heldId = useId()
  return (
    <>
      <header className="title">
        <h1>Catalogo</h1>
        <p className="muted">Fondi verificati sui documenti degli emittenti, con le fonti.</p>
      </header>
      {view.holdings.length > 0 && (
        <section className="sec" aria-labelledby={heldId}>
          <h2 id={heldId}>Nel portafoglio</h2>
          <ul className="rows">
            {view.holdings.map((h) => (
              <li key={h.listingId}>
                <span className="t">
                  <b>{h.ticker}</b>
                  <span>{shares(h.qty)}</span>
                </span>
                <span className="a">
                  {h.value === null ? '—' : formatMoney(h.value, '').trim()}
                  <small>{base}</small>
                </span>
                <span className="row-actions">
                  <button type="button" className="mini" aria-label={`Compra ${h.ticker}`} onClick={() => onTrade(h.listingId, 'BUY')}>
                    Compra
                  </button>
                  <button type="button" className="mini" aria-label={`Vendi ${h.ticker}`} onClick={() => onTrade(h.listingId, 'SELL')}>
                    Vendi
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.groups.map((g) => (
        <section className="sec" key={g.role}>
          <hr className="rule flush" />
          <h2>{g.title}</h2>
          <ul className="funds">
            {g.cards.map((c) => (
              <li key={c.id}>
                <button type="button" className="fund-row" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
                  <b>{c.ticker}</b>
                  <span>{c.name}</span>
                  {c.ter && <small>{c.ter}</small>}
                </button>
                {open === c.id && <FundCard card={c} onTrade={(side) => onTrade(c.id, side)} />}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {view.pending.length > 0 && (
        <section className="sec">
          {view.pending.map((p) => (
            <p className="note" key={p}>{`${p}: in attesa dei primi prezzi.`}</p>
          ))}
        </section>
      )}
    </>
  )
}
