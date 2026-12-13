import type { Slot } from './models/collection'

/** The collection: 12 slots, each unlocked by an announced habit; locked slots say how [R23][R26]. */
export function Collection({ slots }: { slots: Slot[] }) {
  return (
    <>
      <header className="title">
        <h1>Collezione</h1>
        <p className="muted">Ogni foto si sblocca con un'abitudine, scritta qui sotto: nessuna sorpresa a caso.</p>
      </header>
      <ul className="slots">
        {slots.map((s) => (
          <li key={s.id} className={s.unlocked ? 'open' : 'locked'}>
            {s.unlocked ? <img src={s.image} alt={s.title} width="800" height="800" /> : <div className="slot-empty" aria-hidden="true" />}
            <p className="slot-title">{s.title}</p>
            {!s.unlocked && <p className="lab">Da sbloccare</p>}
            {!s.unlocked && <p className="slot-how">{s.how}</p>}
          </li>
        ))}
      </ul>
    </>
  )
}
