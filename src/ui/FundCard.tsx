import { Sources } from './components/Sources'
import type { FundCardView } from './models/fund'

/**
 * One fund [R6][R7][R34][R38]: what it holds, TER and its cost over the horizon, domicile, trading currency versus
 * exposure, history and worst fall, sources; buy, and sell when held.
 */
export function FundCard({ card, onTrade }: { card: FundCardView; onTrade: (side: 'BUY' | 'SELL') => void }) {
  const h = card.history
  return (
    <article className="fund" aria-label={`Scheda di ${card.ticker}`}>
      <p className="fund-name">
        {card.name}
        {card.isNew && <span className="badge">nuovo</span>}
      </p>
      <p>{card.holdings}</p>
      {card.ter && (
        <div className="fact">
          <p className="fact-k">{card.ter}</p>
          {card.terCost && <p>{card.terCost}</p>}
        </div>
      )}
      {card.domicile && (
        <div className="fact">
          <p className="fact-k">{card.domicile.title}</p>
          {card.domicile.note && <p>{card.domicile.note.body}</p>}
        </div>
      )}
      <div className="fact">
        <p className="fact-k">{card.currency}</p>
        <p>{card.exposure}</p>
      </div>
      <div className="fact">
        {h.state === 'loading' && <p className="muted">Storico in caricamento…</p>}
        {h.state === 'missing' && <p className="muted">Storico non disponibile.</p>}
        {h.state === 'ok' && (
          <>
            <p className="fact-k">{h.since}</p>
            <p>{h.worst}</p>
            {h.recovery && <p>{h.recovery}</p>}
            <p className="note">{h.basis}</p>
          </>
        )}
      </div>
      {card.custom && <p className="note">Nessun dato verificato: è un titolo aggiunto da te, non fa parte del catalogo.</p>}
      <Sources sources={card.sources} />
      <div className="actions">
        <button type="button" className="cta" onClick={() => onTrade('BUY')}>
          Compra
        </button>
        {card.held > 0 && (
          <button type="button" className="cta ghost" onClick={() => onTrade('SELL')}>
            Vendi
          </button>
        )}
      </div>
    </article>
  )
}
