import { exportAll, importAll } from './backup'
import { getSettings, setMeta, updateSettings } from './db'
import { githubRequest } from './github'

// Sync through a private gist, as in movieDatabase/js/sync.js: the token lives in the local settings, the first
// push creates the gist (POST), later pushes update it (PATCH), pull replaces local data through importAll.
// Note: the gist API is a separate GitHub permission from the repository ones used in github.ts.
const GIST_API = 'https://api.github.com/gists'
const FILENAME = 'pawfolio.json'

async function credentials(): Promise<{ token: string; gistId?: string }> {
  const s = await getSettings()
  if (!s?.githubToken) throw new Error('Sincronizzazione non configurata: manca il token GitHub nelle impostazioni.')
  return { token: s.githubToken, gistId: s.gistId }
}

/** Uploads the local data (without the token) to the gist, creating it on first use. */
export async function push(): Promise<void> {
  const { token, gistId } = await credentials()
  const content = await exportAll()
  const files = { [FILENAME]: { content } }

  if (gistId) {
    await githubRequest(
      token,
      `${GIST_API}/${gistId}`,
      { method: 'PATCH', body: JSON.stringify({ files }) },
      'Salvataggio nel cloud',
    )
  } else {
    const res = await githubRequest(
      token,
      GIST_API,
      { method: 'POST', body: JSON.stringify({ description: 'Pawfolio sync', public: false, files }) },
      'Creazione del backup nel cloud',
    )
    const created = (await res.json()) as { id: string }
    await updateSettings({ gistId: created.id })
  }
  await setMeta('lastSync', new Date().toISOString())
}

/** Replaces the local data with the gist's content; invalid content is rejected and local data is kept. */
export async function pull(): Promise<void> {
  const { token, gistId } = await credentials()
  if (!gistId) throw new Error('Sincronizzazione non configurata: nessun backup nel cloud da leggere.')

  const res = await githubRequest(token, `${GIST_API}/${gistId}`, { method: 'GET' }, 'Lettura dal cloud')
  const data = (await res.json()) as { files?: Record<string, { content?: string; truncated?: boolean; raw_url?: string }> }
  const file = data.files?.[FILENAME]
  if (!file) throw new Error('Nel backup cloud non ci sono dati di Pawfolio.')

  let content = file.content ?? ''
  if (file.truncated) {
    let raw: URL
    try {
      raw = new URL(file.raw_url ?? '')
    } catch {
      raw = new URL('about:blank')
    }
    if (raw.protocol !== 'https:' || raw.hostname !== 'gist.githubusercontent.com') {
      throw new Error('Indirizzo del backup cloud non valido.')
    }
    // Public raw URL: no token is sent to it.
    let download: Response
    try {
      download = await fetch(raw.href)
    } catch {
      throw new Error('Lettura dal cloud: impossibile scaricare il backup.')
    }
    if (!download.ok) throw new Error(`Lettura dal cloud: download non riuscito (errore ${download.status}).`)
    content = await download.text()
  }
  await importAll(content)
  await setMeta('lastSync', new Date().toISOString())
}
