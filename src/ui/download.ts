import { exportAll } from '../data/backup'
import { localDate } from './format'

/** Offers `json` as a file download named `name`. */
export function download(json: string, name: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Exports the whole local data as pawfolio-<date>.json. */
export async function downloadExport(): Promise<void> {
  download(await exportAll(), `pawfolio-${localDate(new Date().toISOString())}.json`)
}
