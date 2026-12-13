# Visual direction

Three directions for the home and forecast screens, drawn as static mockups for the user to choose from
(Task 13, Step 2). Each mockup shows both screens side by side at phone width (390 px each), with the same
fixture data, so only the visual language differs.

Chosen: **B, Tigrato** (the user's choice, 2026-12-13). Tasks 14 and 15 build every screen in this direction; A and C
stay here as the record of what was compared.

## Shared across all three

- Content: cat card with the `mood-proud` placeholder, portfolio value with month and since-1-January change,
  the time prices were downloaded, "Cosa ha mosso il portafoglio" (month by default, "Oggi" one tap away), a small
  fan linking to the forecast; forecast screen with horizon and today's-money/nominal toggles, the inflation
  assumption, a p10/p50/p90 fan in inline SVG with plain labels ("1 su 10 sopra", "metà sopra e sotto",
  "1 su 10 sotto") and the contributed line, the FinSO text, the method line
  "Storico 2012-2026 · 5000 percorsi · seme 42" plus the method itself, the four figures next to the fan, and the
  footer "Simulazione a scopo didattico, non è consulenza finanziaria.".
- Losses are never red and gains never green; nothing flashes or moves. Movers use the same text colour for every
  amount, with only a calm second hue (or a hatch) marking the losing side of a bar.
- Fixture numbers are illustrative: CHF 12'480.35, CHF 500 a month, 20 years. The fan comes from a toy
  log-normal simulation (5000 paths, seed 42, real drift 3.8% and volatility 12.5% a year), not from the app's
  block bootstrap; they only need to look plausible.
- Numbers are written with an ASCII apostrophe as the thousands separator (12'480.35). `Intl.NumberFormat('de-CH')`
  emits a right single quotation mark (U+2019) instead. Settled: the app uses the ASCII apostrophe of `formatMoney`
  (`src/domain/money.ts`).
- Fonts are embedded in each HTML file (latin subset, base64 woff2 from Google Fonts, SIL Open Font License), so
  the mockups render offline. The app would ship the chosen fonts as local woff2 files.

## A: Davanzale (windowsill)

A sunny afternoon on the windowsill: hazy blue, one sunbeam yellow as the only accent, the cat photo framed in an
arched window resting on a sill.

| Role | Hex |
|---|---|
| Background (haze) | `#E6EDF3` |
| Surface (paper) | `#FFFFFF` |
| Text (ink) | `#1D2B45` |
| Secondary text (slate) | `#52607A` |
| Accent (sun), fills only | `#F2C14E` |
| Sill | `#C7B08A` |
| Fan band / band edge | `#D3E0EC` / `#8AA4C2` |
| Losing side of a mover bar (dusk) | `#A9B3CF` |

Fonts: Young Serif (titles, big numbers, old-style figures) and Atkinson Hyperlegible (text, labels; slashed zero).

Components: white rounded cards (22 px) on the haze background; the cat card's arch (160 px top radius) with a
wooden sill bar; pill segmented controls with the active option in sun yellow; movers as a diverging bar from a
centre line (gains right in yellow, losses left in dusk); floating rounded tab bar. Contrast: ink on haze 12.0:1,
slate on white 6.3:1, ink on sun 8.4:1.

## B: Tigrato (tabby)

Swiss graphic design in a ginger cat's coat: cool white, anthracite and marmalade, with tabby stripes as the one
motif (the cat's caption tag and the fan band).

| Role | Hex |
|---|---|
| Background (paper) | `#F7F8F6` |
| Text (anthracite) | `#23262B` |
| Accent (marmalade), fills only | `#EBA13A` |
| Stripe and fan edge (tabby) | `#C27A1E` |
| Rules and empty bar ticks (stone) | `#DEDAD2` |
| Secondary text (graphite) | `#5A5F67` |
| Losing bar hatch | `#B5B0A6` |

Fonts: Archivo only, as a variable font: condensed (62-75% width) and heavy for numbers, wide (112-125%) for
headings and the brand, normal width for text.

Components: no cards; full-bleed sections divided by 3 px anthracite rules; the photo edge to edge with a
marmalade caption tag overlapping it, striped along its top edge; movers as left-anchored bars on a tick track
(gains marmalade, losses a grey hatch); square-cornered (4 px) boxed segmented controls with an anthracite active
option; forecast figures in a 2x2 grid with big condensed numbers; full-width anthracite tab bar with a marmalade
marker. Contrast: graphite on paper 6.0:1, anthracite on marmalade 7.0:1, tab labels on anthracite 9.4:1.

## C: Notturno (night)

The evening, when the cat sleeps and the plan is looked at calmly: night blue, a golden moonlight accent and
lilac for the fan band and the losing side. The cat photo is a round moon.

| Role | Hex |
|---|---|
| Background (night) | `#141E27` |
| Surface (dusk) | `#1E2A35` |
| Raised surface and rules | `#283746` |
| Text (moon) | `#EFE6D2` |
| Secondary text (mist) | `#A9B5C1` |
| Accent (glow) | `#F2D49B` |
| Fan band and losses (lilac) | `#B4ACE6` (band at 26% opacity) |

Fonts: Bricolage Grotesque (titles and big numbers, optical size 36-96, slightly condensed) and Figtree (text).

Components: dark rounded panels (26 px) on the night background; a circular photo with a thin gold ring and a
dusk halo; value changes as label/value rows; movers as lollipops from a centre line (gold right, lilac left);
outlined pill toggles with a gold active option; the method in a raised box; forecast figures as label left,
value right; floating pill tab bar with the active tab in gold. Contrast: moon on night 13.6:1, mist on dusk
7.0:1, mist on raised 5.8:1, gold on raised 8.5:1.

## Files

- `docs/design/mockups/direction-a.html`, `direction-b.html`, `direction-c.html`: self-contained mockups (open
  from this folder; the cat photo is `../../../public/cats/mood-proud.jpg`).
- `docs/design/mockups/direction-a.png`, `direction-b.png`, `direction-c.png`: the same rendered with Playwright
  (Chromium) at device scale 2.
