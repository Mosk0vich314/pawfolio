# Pawfolio

Un'app per il telefono (PWA) per simulare un investimento a lungo termine, con un gatto come compagnia. Si versa
ogni mese una cifra fissa in pochi fondi indicizzati, si vede quanto costa ogni operazione e si guarda una proiezione
del futuro con le sue incertezze. Il gatto premia le buone abitudini (versare con regolarità, tenere il piano), mai i
guadagni o le perdite del mercato.

> Simulazione a scopo didattico, non è consulenza finanziaria.

Tutti i dati restano sul dispositivo (IndexedDB del browser). Il backup è un file JSON da esportare dalle
Impostazioni; la sincronizzazione facoltativa usa un gist privato di GitHub.

## Sviluppo

```bash
npm install
npm run dev        # http://localhost:5173/pawfolio/ (service worker spento)
npm test           # Vitest (jsdom)
npm run typecheck
npm run build && npm run preview   # build di produzione con service worker
npm run e2e        # build, poi il controllo end-to-end (vedi sotto)
py -3.13 -m pytest pipeline -q     # test della pipeline dei prezzi, senza rete
```

## Pubblicazione

Ogni push su `main` esegue i test, costruisce l'app e la pubblica su GitHub Pages con
`.github/workflows/deploy.yml`. Nelle impostazioni del repository, Pages deve avere come sorgente
**GitHub Actions** (Settings, Pages).

## Come si aggiornano i prezzi

L'app non scarica i prezzi da Yahoo: legge file JSON già pronti nella cartella `data/` di questo repository,
dall'indirizzo `https://raw.githubusercontent.com/Mosk0vich314/pawfolio/main/data` (`DATA_URL` in
`src/data/prices.ts`).

- `pipeline/fetch.py` legge `data/tickers.json` e scrive `data/quotes.json` (ultimo prezzo di ogni titolo),
  `data/history/<simbolo>.json` (storico giornaliero) e `data/fx/<coppia>.json` (cambi). Riscrive un file solo
  se il contenuto cambia.
- `.github/workflows/prices.yml` lo esegue dal lunedì al venerdì, ogni ora da 9:17 a 21:17 ora svizzera
  (fuso `Europe/Zurich`) più una volta alle 22:47 dopo la chiusura di New York, e fa il commit dei file cambiati.
  GitHub può ritardare le esecuzioni programmate e le sospende in un repository pubblico dopo 60 giorni senza
  attività.
- Dalle Impostazioni, con il token, "Aggiorna ora" avvia subito il workflow e "Aggiungi" mette un nuovo simbolo
  Yahoo in `data/tickers.json`.
- Offline l'app mostra l'ultima copia: il service worker tiene i file dei prezzi (strategia network first) e l'app
  conserva l'ultimo `quotes.json` in IndexedDB.

Oggi `data/` contiene solo un campione (prezzi e storico di VWRL e i cambi): il primo giro del workflow, dopo la
pubblicazione del repository, scarica il resto.

### Il token GitHub

Serve un solo token fine-grained, limitato al repository pawfolio, con questi permessi:

- nel repository: **Contents** in lettura e scrittura e **Actions** in lettura e scrittura (aggiungere titoli e
  avviare l'aggiornamento dei prezzi);
- nell'account: **Gists** in lettura e scrittura (sincronizzazione).

Il token resta solo sul dispositivo dove lo inserisci: non entra nei backup né nella sincronizzazione.

## Le foto del gatto

L'elenco da spuntare delle foto da trovare, con le scene suggerite, è in `docs/cat-photos.md`.

Le immagini in `public/cats/` sono segnaposto: rettangoli a tinta unita con scritto il nome e la misura. Per
metterci le tue foto, sostituisci ogni file con una foto JPEG **con lo stesso nome e la stessa misura in pixel**,
poi `npm run build` (il service worker le mette in cache per l'uso offline).

| File | Misura (px) | Dove compare |
| --- | --- | --- |
| `mood-proud.jpg`, `mood-waiting.jpg`, `mood-thoughtful.jpg`, `mood-dozing.jpg` | 1080 × 1080 | scheda del gatto nella home, secondo l'umore |
| `milestone-steady.jpg` (costanza: primo versamento, 6 e 12 mesi di piano), `milestone-choices.jpg` (scelte: portafoglio diversificato, primo motivo nel diario), `milestone-patience.jpg` (pazienza: sei mesi di pazienza, un anno senza vendite affrettate) | 800 × 800 | traguardi della Collezione; i traguardi dello stesso gruppo condividono la foto |
| `empty-no-portfolio.jpg`, `empty-no-prices.jpg`, `empty-offline.jpg` | 1200 × 800 | portafoglio vuoto, prezzi non disponibili, offline |

Anche le icone dell'app in `public/` sono segnaposto con la zampa: `icon-512.png` (512 × 512),
`icon-maskable-512.png` (512 × 512; il disegno deve stare nel cerchio centrale, raggio 40%, perché i launcher
tagliano il resto), `icon-192.png` (192 × 192) e `apple-touch-icon.png` (180 × 180).

Per rigenerare i segnaposto (serve Pillow, `py -3.13 -m pip install pillow`):

```bash
py -3.13 scripts/make_placeholders.py
```

Attenzione: lo script riscrive **tutti** i file qui sopra, comprese le foto che hai già sostituito.

## Revisione annuale dei dati

Ogni fatto sui fondi, ogni tariffa e ogni valore fiscale è un dato con la sua fonte (`url`) e la data in cui è
stato letto (`accessed`); l'app li mostra accanto ai valori. Una volta l'anno (per esempio a gennaio) vanno
ricontrollati alla fonte, aggiornando il valore e la data `accessed`:

- **TER dei fondi**: `catalog/ch.json`, campo `ter` di ogni fondo, con il factsheet o il KID dell'emittente
  elencato nelle sue `sources`. Lì ci sono anche nome, indice, domicilio e distribuzione.
- **Tariffe dei broker**: `profiles/ch.json`, `brokers` (commissione `commission`, spread di cambio
  `fxSpreadPct`, custodia `custodyPctYear`, frazioni di quota). Fonti: per Yuh
  https://www.yuh.com/en/pricing/ e https://www.yuh.com/en/app/invest/etf-savings-plan/; per UBS key4 trading
  https://www.ubs.com/ch/de/services/investments/products/key4-trading.html e
  https://www.ubs.com/ch/de/help/key4/trading.html; per Interactive Brokers le tre pagine di
  interactivebrokers.com elencate nel file.
- **Tassa di bollo**: `profiles/ch.json`, `stampDuty` (aliquota per titoli svizzeri `domestic` ed esteri
  `foreign`), fonte AFC (https://www.estv.admin.ch/de/umsatzabgabe-kurz-erklaert).
- **Peso della Svizzera nel mondo**: `profiles/ch.json`, `worldWeightOfHome`, dal factsheet FTSE All-World
  di FTSE Russell.
- **Note fiscali e di protezione** della schermata Impara: `profiles/ch.json`, `notes`, ognuna con le sue fonti.
- **Limiti del pilastro 3a**: il profilo oggi non ne contiene e l'app non li usa. Se si aggiungono, vanno nel
  profilo con fonte e data come gli altri valori.

Dopo le modifiche, `npm test` controlla che il catalogo e il profilo siano completi: un fondo o una tariffa senza
fonte fa fallire i test.

## Ipotesi da confermare

Due valori provvisori, in `src/ui/defaults.ts`, aspettano la tua approvazione:

- **inflazione all'1% l'anno** (`inflation`), usata per mostrare le proiezioni in franchi di oggi; si può
  cambiare dalle Impostazioni;
- **rendimento lordo del 5% l'anno** (`terGrossReturn`), usato solo per tradurre il TER di un fondo in un costo
  in franchi sull'orizzonte, nella scheda del fondo.

## Controllo end-to-end

`npm run e2e` costruisce l'app, avvia `vite preview` e, con Chromium senza finestra su uno schermo da telefono
(390 × 844, densità 2), apre l'app, versa liquidità, compra un fondo dal catalogo, imposta il piano e conferma il
versamento del mese, apre la proiezione, esporta il backup e ricarica offline per verificare che portafoglio, fondo
e prezzi restino visibili grazie al service worker. Alla fine chiude il server che ha avviato.

- I prezzi arrivano dalla cartella `data/` di questo repository, servita al posto dell'indirizzo di GitHub;
  con `PAWFOLIO_E2E_LIVE=1` si usano invece i file pubblicati.
- L'API di GitHub risponde sempre 503: token, gist e aggiornamento dei prezzi non vengono provati.
- Le schermate e il backup finiscono in `PAWFOLIO_E2E_SHOTS` (di default `pawfolio-e2e` nella cartella
  temporanea), insieme a `report.json`.
- La prima volta serve il browser: `npx playwright install chromium`.

## Stack

Vite, React, TypeScript, `vite-plugin-pwa` (Workbox, autoUpdate), `idb`, Vitest e Testing Library, Playwright
per il controllo end-to-end; Python con `yfinance` per la pipeline dei prezzi. Le regole del progetto sono in
[CLAUDE.md](./CLAUDE.md).
