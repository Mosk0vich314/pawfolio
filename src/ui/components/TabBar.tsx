import type { ReactNode } from 'react'

export interface Tab<T extends string> {
  id: T
  label: string
  icon: ReactNode
}

/** Full-width anthracite tab bar; the active tab has a marmalade marker on top. */
export function TabBar<T extends string>({ tabs, active, onSelect }: { tabs: Tab<T>[]; active: T; onSelect: (id: T) => void }) {
  return (
    <nav className="tabs" aria-label="Sezioni">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className={t.id === active ? 'on' : undefined}
          aria-current={t.id === active ? 'page' : undefined}
          onClick={() => onSelect(t.id)}
        >
          {t.icon}
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  )
}
