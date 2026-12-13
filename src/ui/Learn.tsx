import { useId } from 'react'
import type { ReactNode } from 'react'
import type { CountryProfile } from '../domain/types'
import { Sources } from './components/Sources'
import { percent } from './format'
import type { SwissShare } from './models/learn'

function Note({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section className="sec" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  )
}

const GROUPS: [string, (id: string) => boolean][] = [
  ['Tasse in Svizzera', (id) => id.startsWith('tax-')],
  ['Domicilio dei fondi', (id) => id.startsWith('domicile-')],
  ['Protezione', (id) => id === 'protection'],
]

/**
 * Learn screen: the simulated-losses note [R10], the Swiss share of the equities next to Switzerland's world weight
 * [R35], and the profile's notes on taxes [R36], fund domicile [R38] and protection [R39], each with its sources.
 */
export function Learn({ profile, swiss }: { profile: CountryProfile; swiss: SwissShare }) {
  const grouped = GROUPS.map(([title, test]) => [title, profile.notes.filter((n) => test(n.id))] as const)
  const rest = profile.notes.filter((n) => !GROUPS.some(([, test]) => test(n.id)))
  return (
    <>
      <header className="title">
        <h1>Impara</h1>
        <p className="muted">Note brevi, con le fonti. Non sono consulenza fiscale né finanziaria.</p>
      </header>
      <Note title="Soldi finti, emozioni vere?">
        <p>
          Le perdite simulate non fanno male come quelle vere. Con soldi tuoi la stessa discesa pesa di più e la voglia di vendere
          è più forte: usa la simulazione per conoscere le tue reazioni, non per sentirti al sicuro.
        </p>
      </Note>
      <hr className="rule" />
      <Note title="Quanta Svizzera nelle tue azioni">
        {swiss.share === null ? (
          <p>Ancora nessuna azione nel portafoglio.</p>
        ) : (
          <div className="two">
            <div>
              <span className="lab">Fondi di azioni svizzere sulle tue azioni</span>
              <b>{percent(swiss.share)}</b>
            </div>
            <div>
              <span className="lab">Peso della Svizzera nelle azioni del mondo</span>
              <b>{percent(swiss.world, 1)}</b>
            </div>
          </div>
        )}
        <p className="note">
          Conta solo i fondi di azioni svizzere: anche i fondi globali contengono una piccola parte di aziende svizzere.
        </p>
        <Sources sources={swiss.sources} />
      </Note>
      {[...grouped, ['Altro', rest] as const].map(([group, notes]) =>
        notes.length === 0 ? null : (
          <div key={group}>
            <hr className="rule" />
            <p className="group-title">{group}</p>
            {notes.map((n) => (
              <Note key={n.id} title={n.title}>
                <p>{n.body}</p>
                <Sources sources={n.sources} />
              </Note>
            ))}
          </div>
        ),
      )}
    </>
  )
}
