import type { CatView } from '../model'

/** The cat photo edge to edge with the striped marmalade caption tag; its line reacts to habits only [R25]. */
export function CatCard({ cat }: { cat: CatView }) {
  return (
    <section className="cat" aria-label="Il tuo gatto">
      <img className="cat-photo" src={cat.image} alt={cat.alt} />
      <div className="tag">
        <p className="tag-line">{cat.line}</p>
        {cat.detail && <p className="tag-detail">{cat.detail}</p>}
      </div>
    </section>
  )
}
