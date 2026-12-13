import { formatMoney } from '../domain/money'
import { monthKey } from '../domain/plan'

// Display helpers. Amounts use the ASCII apostrophe of formatMoney (1'234.56); signed figures use a true minus sign.

const MINUS = '−'

const MONTHS = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
]

/** "+1'032.80", "−12.85", "0.00": an amount without currency, with its sign. */
export function signedAmount(v: number): string {
  const digits = formatMoney(Math.abs(v), '').trim()
  if (digits === '0.00') return digits
  return `${v > 0 ? '+' : MINUS}${digits}`
}

/** "+1.2%", "−15.6%": a fraction as a signed percentage with one decimal. */
export function signedPct(f: number): string {
  const p = Math.round(f * 1000) / 10
  if (p === 0) return '0.0%'
  return `${p > 0 ? '+' : MINUS}${Math.abs(p).toFixed(1)}%`
}

/** "16%": a fraction as a percentage. */
export function percent(f: number, digits = 0): string {
  return `${(f * 100).toFixed(digits)}%`
}

/** "132'480": an amount rounded to `step`, without decimals, for simulated values that have no cents to speak of. */
export function roundedAmount(v: number, step = 1): string {
  const r = Math.round(v / step) * step
  return formatMoney(r, '').trim().replace(/\.\d\d$/, '').replace('-', MINUS)
}

/** "CHF 500" for whole amounts, "CHF 512.50" otherwise. */
export function shortMoney(v: number, ccy: string): string {
  return Number.isInteger(v) ? `${ccy} ${roundedAmount(v)}` : formatMoney(v, ccy)
}

/** Axis labels: "0", "200k", "1.5M". */
export function compactAmount(v: number): string {
  if (v >= 1e6) return `${+(v / 1e6).toFixed(1)}M`
  if (v >= 1e3) return `${+(v / 1e3).toFixed(1)}k`
  return String(Math.round(v))
}

/** Italian name of the Zurich month of an instant, e.g. "dicembre". */
export function monthName(now: string): string {
  return MONTHS[Number(monthKey(now).slice(5, 7)) - 1]
}

/** "dicembre 2026" for the Zurich month of an instant. */
export function monthYear(now: string): string {
  return `${monthName(now)} ${monthKey(now).slice(0, 4)}`
}

/** "11.12.2026" from an ISO date. */
export function shortDate(iso: string): string {
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`
}

/** Italian elides the article before a day read with a vowel (1, 8, 11): "l'11.12.2026", "il 12.12.2026". */
function elides(iso: string): boolean {
  return ['01', '08', '11'].includes(iso.slice(8, 10))
}

/** "dell'11.12.2026" or "del 12.12.2026". */
export function ofDate(iso: string): string {
  return elides(iso) ? `dell'${shortDate(iso)}` : `del ${shortDate(iso)}`
}

const zurich = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Zurich',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function zurichParts(instant: string): { date: string; time: string } | null {
  const d = new Date(instant)
  if (Number.isNaN(d.getTime())) return null
  const p = Object.fromEntries(zurich.formatToParts(d).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}

/** "Prezzi scaricati oggi alle 17:47" or "Prezzi scaricati l'11.12.2026 alle 21:50", in Zurich time. */
export function downloadedLine(generatedAt: string, now: string): string | null {
  const at = zurichParts(generatedAt)
  const today = zurichParts(now)
  if (!at || !today) return null
  if (at.date === today.date) return `Prezzi scaricati oggi alle ${at.time}`
  return `Prezzi scaricati ${elides(at.date) ? "l'" : 'il '}${shortDate(at.date)} alle ${at.time}`
}

/** YYYY-MM-DD of an instant in Zurich (a plain date is returned as it is); the date the app records trades on. */
export function localDate(now: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(now)) return now
  return zurichParts(now)?.date ?? now.slice(0, 10)
}

/** "2.5" from 2.5 and "3" from 3: a quantity without trailing zeros, up to 4 decimals. */
export function quantity(q: number): string {
  return String(Math.round(q * 1e4) / 1e4)
}

/** "1 quota", "3.3507 quote". */
export function shares(q: number): string {
  const n = quantity(q)
  return `${n} ${n === '1' ? 'quota' : 'quote'}`
}

/** Reads a number typed by the user, with a dot or a comma as decimal separator; NaN when it is not one. */
export function parseNumber(s: string): number {
  const t = s.trim().replace(',', '.')
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN
}

/** "10.12.2026 alle 09:00", in Zurich time; the input itself when unreadable. */
export function dateTime(instant: string): string {
  const p = zurichParts(instant)
  return p ? `${shortDate(p.date)} alle ${p.time}` : instant
}

/** "in franchi di oggi" / "in franchi nominali" (other currencies by their code). */
export function valuesLabel(base: string, real: boolean): string {
  const unit = base === 'CHF' ? 'franchi' : base
  return real ? `in ${unit} di oggi` : `in ${unit} nominali`
}
