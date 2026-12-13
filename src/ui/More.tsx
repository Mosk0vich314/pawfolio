export type SubScreen = 'diary' | 'collection' | 'settings' | 'learn'

const ITEMS: { id: SubScreen; title: string; text: string }[] = [
  { id: 'diary', title: 'Diario', text: 'Le scelte fuori dal piano, con il loro perché e il confronto dopo sei mesi.' },
  { id: 'collection', title: 'Collezione', text: 'Le foto del gatto che si sbloccano con le buone abitudini.' },
  { id: 'settings', title: 'Impostazioni', text: 'Valuta, broker, inflazione, token GitHub, sincronizzazione e backup.' },
  { id: 'learn', title: 'Impara', text: 'Tasse, domicilio dei fondi e protezione in Svizzera, con le fonti.' },
]

/** "Altro": a plain list leading to the screens that are not in the tab bar (ruling R-25). */
export function More({ onOpen }: { onOpen: (s: SubScreen) => void }) {
  return (
    <>
      <header className="title">
        <h1>Altro</h1>
      </header>
      <ul className="more">
        {ITEMS.map((i) => (
          <li key={i.id}>
            <button type="button" onClick={() => onOpen(i.id)}>
              <b>{i.title}</b>
              <span>{i.text}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
