import { useId } from 'react'
import type { ProjectionResult } from '../../domain/projection'
import { compactAmount } from '../format'

const INK = '#23262B'
const GRAPHITE = '#5A5F67'
const STONE = '#DEDAD2'
const TABBY = '#C27A1E'

interface Box {
  width: number
  height: number
  left: number
  right: number
  top: number
  bottom: number
}

const FULL: Box = { width: 350, height: 280, left: 34, right: 266, top: 14, bottom: 256 }
const COMPACT: Box = { width: 350, height: 96, left: 1, right: 349, top: 6, bottom: 90 }

/** A round step giving three to five gridlines, and the axis top it implies. */
function niceScale(max: number): { step: number; top: number } {
  if (!(max > 0)) return { step: 1, top: 1 }
  const raw = max / 3
  const mag = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / mag
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag
  return { step, top: Math.ceil(max / step) * step }
}

/** Moves end labels apart (top to bottom) so two lines of text never overlap. */
function spread(ys: number[], gap: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y)
  for (let k = 1; k < order.length; k++) order[k].y = Math.max(order[k].y, order[k - 1].y + gap)
  const out = [...ys]
  for (const o of order) out[o.i] = o.y
  return out
}

/**
 * Fan of the simulated paths [R18]: the p10-p90 band in tabby stripes, the median thin and labelled but not
 * dominant, the contributed amount dashed. Inline SVG, no chart library. `compact` drops axes and labels (home).
 */
export function FanChart({
  result,
  startYear,
  label,
  compact = false,
}: {
  result: ProjectionResult
  startYear: number
  label: string
  compact?: boolean
}) {
  const pattern = `tabby-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const b = compact ? COMPACT : FULL
  const n = result.months.length - 1
  const sample = n <= 24 ? 1 : 3
  const ts = result.months.filter((t) => t % sample === 0 || t === n)
  const { step, top } = niceScale(Math.max(...result.p90, ...result.contributed))
  const x = (t: number) => b.left + (n > 0 ? t / n : 0) * (b.right - b.left)
  const y = (v: number) => b.bottom - (Math.max(0, v) / top) * (b.bottom - b.top)
  const line = (vs: number[]) => ts.map((t, k) => `${k ? 'L' : 'M'}${x(t).toFixed(1)},${y(vs[t]).toFixed(1)}`).join(' ')
  const band =
    line(result.p90) +
    ' ' +
    [...ts]
      .reverse()
      .map((t) => `L${x(t).toFixed(1)},${y(result.p10[t]).toFixed(1)}`)
      .join(' ') +
    ' Z'

  const years = n / 12
  const every = years <= 10 ? 2 : years <= 20 ? 5 : 10
  const yearTicks: number[] = []
  for (let k = every; k * 12 <= n; k += every) yearTicks.push(k)
  const gridValues: number[] = []
  for (let v = 0; v <= top + step / 2; v += step) gridValues.push(v)
  const [y90, y50, y10] = spread([y(result.p90[n]), y(result.p50[n]), y(result.p10[n])], 28)
  const tVersato = Math.round(n * 0.35)

  return (
    <svg
      className="fan"
      viewBox={`0 0 ${b.width} ${b.height}`}
      role="img"
      aria-label={label}
      preserveAspectRatio={compact ? 'none' : undefined}
    >
      <defs>
        <pattern id={pattern} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
          <rect width="8" height="8" fill="#F6DDB4" />
          <rect width="2.5" height="8" fill="#EDC17D" />
        </pattern>
      </defs>
      {!compact &&
        gridValues.map((v) => (
          <g key={v}>
            <line x1={b.left} x2={b.right} y1={y(v)} y2={y(v)} stroke={STONE} strokeWidth="1" />
            <text x={b.left - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill={GRAPHITE}>
              {compactAmount(v)}
            </text>
          </g>
        ))}
      <path data-line="band" d={band} fill={`url(#${pattern})`} stroke="none" />
      <path data-line="p90" d={line(result.p90)} fill="none" stroke={TABBY} strokeWidth="1.5" />
      <path data-line="p10" d={line(result.p10)} fill="none" stroke={TABBY} strokeWidth="1.5" />
      <path
        data-line="contributed"
        d={line(result.contributed)}
        fill="none"
        stroke={GRAPHITE}
        strokeWidth="1.25"
        strokeDasharray="4 4"
      />
      <path data-line="p50" d={line(result.p50)} fill="none" stroke={INK} strokeWidth="1.25" strokeLinecap="round" />
      {!compact && (
        <g fontSize="11" fill={INK}>
          <text x={b.left} y={b.height - 6} fill={GRAPHITE}>
            oggi
          </text>
          {yearTicks.map((k) => (
            <text
              key={k}
              x={x(k * 12)}
              y={b.height - 6}
              textAnchor={k * 12 === n ? 'end' : 'middle'}
              fill={GRAPHITE}
            >
              {startYear + k}
            </text>
          ))}
          <text x={b.right + 8} y={y90}>
            <tspan x={b.right + 8}>1 su 10</tspan>
            <tspan x={b.right + 8} dy="13">
              sopra
            </tspan>
          </text>
          <text x={b.right + 8} y={y50}>
            <tspan x={b.right + 8}>metà</tspan>
            <tspan x={b.right + 8} dy="13">
              sopra e sotto
            </tspan>
          </text>
          <text x={b.right + 8} y={y10}>
            <tspan x={b.right + 8}>1 su 10</tspan>
            <tspan x={b.right + 8} dy="13">
              sotto
            </tspan>
          </text>
          <text x={x(tVersato)} y={y(result.contributed[tVersato]) + 16}>
            versato
          </text>
        </g>
      )}
    </svg>
  )
}
