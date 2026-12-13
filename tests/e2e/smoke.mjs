// End-to-end smoke check of the production build on a phone viewport (Task 16).
//
// Starts `vite preview` on dist/ (run `npm run build` first; `npm run e2e` does both), then in headless Chromium:
// opens the app, puts cash in, buys a fund from the catalog, sets the plan and confirms the month's contribution,
// opens the forecast, exports a backup, and reloads offline to check that the service worker still shows the
// portfolio, the holding and the cached prices. A screenshot is saved after every step.
//
// Environment:
//   PAWFOLIO_E2E_LIVE=1     read prices from the published repository instead of this repo's data/ folder
//   PAWFOLIO_E2E_SHOTS=dir  where screenshots and the exported backup go (default: <os tmp>/pawfolio-e2e)
//   PAWFOLIO_E2E_URL=url    test an already running server instead of starting vite preview
//   PAWFOLIO_E2E_PORT=n     port for the preview server started here (default 4173)
// The GitHub API is always answered with 503: token, gist and workflow dispatch flows are not exercised.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

// Chromium only routes requests made by service workers with this flag; it must be set before Playwright loads.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS ??= '1'
const { chromium } = await import('playwright')

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DATA_DIR = join(ROOT, 'data')
// Same address as DATA_URL in src/data/prices.ts.
const DATA_URL = 'https://raw.githubusercontent.com/Mosk0vich314/pawfolio/main/data/'
const LIVE = process.env.PAWFOLIO_E2E_LIVE === '1'
const SHOTS = resolve(process.env.PAWFOLIO_E2E_SHOTS || join(tmpdir(), 'pawfolio-e2e'))
const PORT = Number(process.env.PAWFOLIO_E2E_PORT || 4173)
const APP_URL = process.env.PAWFOLIO_E2E_URL || `http://127.0.0.1:${PORT}/pawfolio/`
const FOOT = 'Simulazione a scopo didattico, non è consulenza finanziaria.'
const TIMEOUT = 30_000

class Failure extends Error {}
const check = (ok, what) => {
  if (!ok) throw new Failure(what)
}

/** Starts vite preview on dist/ and resolves once it answers; null when PAWFOLIO_E2E_URL points elsewhere. */
async function startPreview() {
  if (process.env.PAWFOLIO_E2E_URL) return null
  check(existsSync(join(ROOT, 'dist', 'index.html')), 'dist/ is missing: run npm run build first (npm run e2e does)')
  const vite = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  const child = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', (b) => (output += b))
  child.stderr.on('data', (b) => (output += b))
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Failure(`vite preview exited early:\n${output}`)
    try {
      if ((await fetch(APP_URL)).ok) return child
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  child.kill()
  throw new Failure(`vite preview did not answer on ${APP_URL}:\n${output}`)
}

/** Serves data/ for every request under DATA_URL (page and service worker alike); counts what the worker asked. */
async function routeData(context, stats) {
  await context.route(DATA_URL + '**', async (route) => {
    const req = route.request()
    if (req.serviceWorker()) stats.fromWorker++
    else stats.fromPage++
    const rel = decodeURIComponent(new URL(req.url()).pathname.split('/main/data/')[1] ?? '')
    const path = resolve(DATA_DIR, rel)
    const headers = { 'access-control-allow-origin': '*', 'content-type': 'application/json; charset=utf-8' }
    if (!path.startsWith(DATA_DIR + sep) || !existsSync(path)) {
      stats.missing.add(rel)
      return route.fulfill({ status: 404, headers, body: '404: Not Found' })
    }
    return route.fulfill({ status: 200, headers, body: await readFile(path) })
  })
}

async function main() {
  let preview = null
  let browser = null
  const stats = { fromPage: 0, fromWorker: 0, missing: new Set() }
  const results = []
  const shots = []
  const pageErrors = []
  const foreign = new Set()
  try {
    await mkdir(SHOTS, { recursive: true })
    preview = await startPreview()
    browser = await chromium.launch().catch((e) => {
      console.log('Chromium could not start; if it is not installed, run: npx playwright install chromium')
      throw e
    })
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: 'it-CH',
      timezoneId: 'Europe/Zurich',
      acceptDownloads: true,
      serviceWorkers: 'allow',
    })
    context.setDefaultTimeout(TIMEOUT)
    await context.route('https://api.github.com/**', (route) => route.fulfill({ status: 503, body: 'blocked by the e2e check' }))
    if (!LIVE) await routeData(context, stats)
    context.on('request', (req) => {
      const host = new URL(req.url()).host
      if (!['127.0.0.1:' + PORT, new URL(APP_URL).host, 'raw.githubusercontent.com'].includes(host) && !req.url().startsWith('data:') && !req.url().startsWith('blob:')) {
        foreign.add(host)
      }
    })

    const page = await context.newPage()
    page.on('pageerror', (e) => pageErrors.push(e.message))
    const tabs = page.locator('nav.tabs')
    const tab = (name) => tabs.getByRole('button', { name, exact: true }).click()
    const visible = (locator) => locator.first().waitFor({ state: 'visible' })
    const foot = () => visible(page.getByText(FOOT))

    let n = 0
    const step = async (name, fn) => {
      const started = Date.now()
      try {
        await fn()
        results.push({ name, ok: true, ms: Date.now() - started })
      } catch (e) {
        results.push({ name, ok: false, ms: Date.now() - started, error: e.message.split('\n')[0] })
        throw e
      } finally {
        const file = join(SHOTS, `${String(++n).padStart(2, '0')}-${name}.png`)
        await page.screenshot({ path: file, fullPage: true }).catch(() => {})
        shots.push(file)
      }
    }

    await step('open', async () => {
      await page.goto(APP_URL)
      await visible(page.locator('.brand', { hasText: 'Pawfolio' }))
      await foot()
      // The service worker installs on the first visit; once it controls the page, reload so that the price files
      // are fetched through it and land in its runtime cache.
      const controlled = await page.evaluate(async () => {
        await navigator.serviceWorker.ready
        if (!navigator.serviceWorker.controller) {
          await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }))
        }
        return !!navigator.serviceWorker.controller
      })
      check(controlled, 'no service worker controls the page')
      await page.reload()
      await foot()
    })

    await step('cash-deposit', async () => {
      await tab('Piano')
      await page.getByLabel('Versa in cassa (CHF)').fill('2000')
      await page.getByRole('button', { name: 'Versa', exact: true }).click()
      await visible(page.getByText(/versati in cassa/))
      await foot()
    })

    await step('catalog-buy', async () => {
      await tab('Catalogo')
      await page.locator('button.fund-row', { hasText: 'VWRL' }).click()
      const card = page.getByRole('article', { name: /VWRL/ })
      await visible(card)
      await card.getByRole('button', { name: 'Compra', exact: true }).click()
      await visible(page.getByRole('heading', { name: /Compra VWRL/ }))
      check((await page.getByLabel(/^Prezzo/).inputValue()) !== '', 'the trade screen has no price prefilled from quotes.json')
      await page.getByLabel('Quantità').fill('3')
      await page.getByRole('button', { name: 'Mostra i costi' }).click()
      await visible(page.getByRole('definition').first())
      await page.getByLabel(/^Perché/).fill('Base globale del portafoglio')
      await page.getByRole('button', { name: "Conferma l'acquisto" }).click()
      await visible(page.getByRole('status').filter({ hasText: 'Acquisto registrato' }))
      await foot()
    })

    await step('plan-contribution', async () => {
      await page.getByRole('button', { name: /Indietro/ }).click()
      await tab('Piano')
      await page.getByLabel('Importo mensile (CHF)').fill('500')
      await page.locator('fieldset.weights').getByLabel(/VWRL/).fill('100')
      await page.getByRole('button', { name: 'Salva il piano' }).click()
      await page.getByRole('button', { name: 'Conferma il versamento' }).click()
      await visible(page.getByRole('status').filter({ hasText: /Versamento di .* registrato/ }))
      await foot()
    })

    await step('forecast', async () => {
      await tab('Proiezione')
      const method = page.locator('.method')
      await method.first().waitFor({ state: 'visible', timeout: 90_000 })
      const text = await method.first().innerText()
      check(/Storico \d{4}-\d{4} · \d+ percorsi · seme \d+/.test(text), `method line incomplete: ${text}`)
      await visible(page.locator('svg').filter({ has: page.locator('path') }))
      await foot()
    })

    await step('backup-export', async () => {
      await tab('Altro')
      await page.getByRole('button', { name: /^Impostazioni/ }).click()
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Esporta i dati' }).click()])
      const file = join(SHOTS, download.suggestedFilename())
      await download.saveAs(file)
      const backup = JSON.parse(await readFile(file, 'utf8'))
      check(backup.trades?.length >= 2, `backup has ${backup.trades?.length} trades, expected the manual buy and the plan order`)
      check(backup.cash?.length >= 2, `backup has ${backup.cash?.length} cash moves, expected the deposit and the contribution`)
      check(backup.settings?.plan?.monthly === 500, 'backup lacks the plan')
      check(!('githubToken' in (backup.settings ?? {})), 'backup holds a token')
      await visible(page.getByText('File esportato.'))
      shots.push(file)
    })

    let homeValue = ''
    await step('home-online', async () => {
      await tab('Casa')
      await visible(page.getByText('Valore del portafoglio'))
      homeValue = (await page.locator('.value .big').innerText()).trim()
      await foot()
      const cached = await page.evaluate(async () => (await (await caches.open('pawfolio-data')).keys()).map((r) => r.url))
      check(cached.some((u) => u.endsWith('/quotes.json')), `quotes.json is not in the service worker cache: ${cached.join(', ')}`)
      check(cached.some((u) => u.includes('/history/VWRL.SW.json')), 'the VWRL history is not in the service worker cache')
    })

    await step('offline-home', async () => {
      await context.setOffline(true)
      await page.reload()
      await visible(page.getByText('Valore del portafoglio'))
      check(!(await page.evaluate(() => navigator.onLine)), 'the page still reports being online')
      const value = (await page.locator('.value .big').innerText()).trim()
      check(value === homeValue, `offline value ${value} differs from online value ${homeValue}`)
      await visible(page.locator('.value .upd'))
      check((await page.getByText('Sei offline').count()) === 0, 'the prices were not served from the service worker cache (offline notice shown)')
      await foot()
    })

    await step('offline-catalog', async () => {
      await tab('Catalogo')
      const row = page.locator('ul.rows li', { hasText: 'VWRL' })
      await visible(row)
      const amount = (await row.locator('.a').innerText()).trim()
      check(/\d/.test(amount), `the holding has no value offline: ${amount}`)
      await foot()
    })
    await context.setOffline(false)
    await context.close()
  } catch (e) {
    // A failing step has recorded itself; anything else failed while setting up.
    if (!results.some((r) => !r.ok)) results.push({ name: 'setup', ok: false, error: e.message.split('\n')[0] })
  } finally {
    // Close the browser first, but never let a failing close skip stopping the preview server.
    await browser?.close().catch(() => {})
    preview?.kill()
  }

  const report = {
    app: APP_URL,
    data: LIVE ? 'live (' + DATA_URL + ')' : 'routed from ' + DATA_DIR,
    steps: results,
    dataRequests: { fromPage: stats.fromPage, fromServiceWorker: stats.fromWorker, notInDataFolder: [...stats.missing].sort() },
    otherHosts: [...foreign].sort(),
    pageErrors,
    shots,
  }
  await writeFile(join(SHOTS, 'report.json'), JSON.stringify(report, null, 2))
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name} (${r.ms ?? 0} ms)${r.ok ? '' : `: ${r.error}`}`)
  console.log(JSON.stringify({ ...report, steps: undefined }, null, 2))
  const ok = results.length === 9 && results.every((r) => r.ok) && pageErrors.length === 0 && (LIVE || stats.fromWorker > 0)
  if (!LIVE && stats.fromWorker === 0) console.log('FAIL  no data request from the service worker was routed')
  if (pageErrors.length) console.log('FAIL  uncaught errors in the page')
  console.log(ok ? 'e2e: all steps passed' : 'e2e: FAILED')
  process.exitCode = ok ? 0 : 1
}

await main()
