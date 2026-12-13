import { getSettings } from './db'
import { OWNER, REPO } from './prices'

const API = 'https://api.github.com'
const BRANCH = 'main'
const TICKERS_PATH = 'data/tickers.json'
const WORKFLOW = 'prices.yml'
const YAHOO_SYMBOL = /^[A-Z0-9^][A-Z0-9.^=_-]{0,19}$/

/** Reads the token from the local settings. */
export async function requireToken(): Promise<string> {
  const token = (await getSettings())?.githubToken
  if (!token) throw new Error('Token GitHub mancante: inseriscilo nelle impostazioni.')
  return token
}

function hintFor(status: number): string {
  if (status === 401) return ' Il token non è valido o è scaduto.'
  if (status === 403) return ' Il token non ha i permessi necessari.'
  if (status === 404) return ' Risorsa non trovata o permessi del token insufficienti.'
  if (status === 409) return ' Qualcun altro ha aggiornato il file nel frattempo: riprova.'
  return ''
}

/**
 * Calls the GitHub API with the token; throws an Italian error naming `action` and the HTTP status when the
 * answer is not 2xx. A failed request (offline, or blocked by the browser) has no status and says so.
 * `url` may be absolute or a path starting with "/".
 */
export async function githubRequest(token: string, url: string, init: RequestInit, action: string): Promise<Response> {
  let res: Response
  try {
    res = await fetch(url.startsWith('/') ? API + url : url, {
      ...init,
      // Always ask GitHub: a cached answer could carry an old sha (and then a 409) or old data.
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${token}`,
      },
    })
  } catch {
    throw new Error(`${action}: impossibile contattare GitHub (rete assente o richiesta bloccata dal browser).`)
  }
  if (!res.ok) throw new Error(`${action}: GitHub ha risposto con errore ${res.status}.${hintFor(res.status)}`)
  return res
}

const encodeUtf8 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
const decodeUtf8 = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))

/** Starts the price download workflow now (needs "Actions: write"). */
export async function dispatchPrices(): Promise<void> {
  const token = await requireToken()
  await githubRequest(
    token,
    `/repos/${OWNER}/${REPO}/actions/workflows/${WORKFLOW}/dispatches`,
    { method: 'POST', body: JSON.stringify({ ref: BRANCH }) },
    'Aggiornamento dei prezzi',
  )
}

/** The tickers file read from GitHub; an Italian error when it is not JSON with a list of symbols. */
function parseTickers(raw: string): { tickers: string[] } {
  let doc: unknown = null
  try {
    doc = JSON.parse(raw)
  } catch {
    // not JSON: reported below
  }
  const tickers = typeof doc === 'object' && doc !== null ? (doc as { tickers?: unknown }).tickers : undefined
  if (!Array.isArray(tickers) || !tickers.every((t) => typeof t === 'string')) {
    throw new Error('Elenco dei titoli non valido: il file data/tickers.json su GitHub non ha il formato atteso.')
  }
  return doc as { tickers: string[] }
}

/**
 * Adds a Yahoo symbol to data/tickers.json (needs "Contents: write") unless it is already there, then starts the
 * price workflow so the new symbol gets its data. Resolves `added: false` when it was already listed.
 */
export async function requestTicker(yahoo: string): Promise<{ added: boolean }> {
  const symbol = yahoo.trim().toUpperCase()
  if (!YAHOO_SYMBOL.test(symbol)) throw new Error('Simbolo non valido: usa il codice Yahoo, per esempio VWRL.SW.')
  const token = await requireToken()

  const path = `/repos/${OWNER}/${REPO}/contents/${TICKERS_PATH}`
  const current = await githubRequest(token, `${path}?ref=${BRANCH}`, { method: 'GET' }, 'Lettura dell\'elenco dei titoli')
  const file = (await current.json()) as { sha: string; content: string }
  const raw = decodeUtf8(file.content)
  const doc = parseTickers(raw)

  const present = doc.tickers.some((t) => t.toUpperCase() === symbol)
  if (!present) {
    doc.tickers.push(symbol)
    // Keep the file's layout: one line when it was one line, indented otherwise.
    const pretty = raw.trim().includes('\n')
    const text = JSON.stringify(doc, null, pretty ? 2 : undefined) + (raw.endsWith('\n') ? '\n' : '')
    await githubRequest(
      token,
      path,
      {
        method: 'PUT',
        body: JSON.stringify({
          message: `Add ${symbol} to tickers`,
          content: encodeUtf8(text),
          sha: file.sha,
          branch: BRANCH,
        }),
      },
      'Aggiunta del titolo',
    )
  }
  await dispatchPrices()
  return { added: !present }
}
