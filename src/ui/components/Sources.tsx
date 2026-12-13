import type { Source } from '../../domain/types'
import { shortDate } from '../format'

/** "yuh.com/en/pricing": host and path, shortened, so two pages of the same site can be told apart. */
function label(url: string): string {
  const u = new URL(url)
  const text = `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}`
  return text.length > 48 ? `${text.slice(0, 47)}…` : text
}

/** The sources of a fact, each a link with the date it was consulted [R41]. */
export function Sources({ sources, title = 'Fonti' }: { sources: Source[]; title?: string }) {
  if (sources.length === 0) return null
  return (
    <div className="sources">
      <span className="lab">{title}</span>
      <ul>
        {sources.map((s) => (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noreferrer">
              {label(s.url)}
            </a>
            {`, consultata il ${shortDate(s.accessed)}`}
          </li>
        ))}
      </ul>
    </div>
  )
}
