import { useId } from 'react'

/** Boxed segmented control (4 px corners, anthracite active option) with a label on its left. */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: {
  label: string
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="ctrl">
      <span className="k" id={id}>
        {label}
      </span>
      <span className="box" role="group" aria-labelledby={id}>
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            className={o.value === value ? 'on' : undefined}
            aria-pressed={o.value === value}
            disabled={disabled}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </span>
    </div>
  )
}
