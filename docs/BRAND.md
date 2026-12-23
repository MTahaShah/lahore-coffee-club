# Three Pours: Brand rules (for building)

Rewritten from `docs/three-pours/DESIGN.md` (the design handoff of 23 Dec 2026), which is the source of truth for the look and wins over this file where they ever differ. This replaces The Round's brand rules; `brand/` keeps The Round's assets as an archive, and `docs/archive/LCC-Brand-Book.pdf` is the older Lahore Coffee Club book (layout ideas only).

Pictures of every screen: `docs/three-pours/screens/` (Coffee) and `docs/three-pours/screens/matcha/`; exact sizes in `docs/three-pours/screens/source/*.html` (read them, don't copy their runtime). The cafés, people and prices in the pictures are placeholders: the repo's demo data stays.

## Name and words
- **Three Pours**. The café app is **Three Pours Cafés**, the admin **Three Pours Admin**, the passes **Three Pours Pass** and **Three Pours Pass Plus** (just "Pass" inside the app).
- Descriptor where context helps (titles, link previews): "Three Pours — coffee club".
- Slogan: **Stay for the third.** On the welcome screen and the share image only, never on working screens.
- Story, if a line is needed: three rounds of coffee, as in the Ethiopian ceremony. The first is yours, the second is for a friend, the third is shared. Never use the word "tona".
- Member numbers stay "No. 42" (card "No. 0042").
- Internal names stay: the `LCC` namespace, `lcc:` keys and events, `lcc-` classes and ids, the `LCC-0042` and `LCC-TKT:` codes, file names.
- Possessives: "the Three Pours team", "the Three Pours ledger", never "Three Pours’s".

## Direction
Extremely minimal, quietly premium. Ink and Paper do the main work in both modes, Stone separates things, the accent (Cortado, or green in Matcha) is small things only. No brown backgrounds anywhere.

## Logos (`src/logos/`, use as-is: never redraw, retype or re-generate)
The SVGs take their colours from CSS variables, so one file works in light, dark and Matcha, each with a Cortado fallback inside:
`--logo-face` (the accent centre and ring lines), `--logo-base` (the cup: Ink in both themes), `--logo-cream` (the pours: Stone in both themes), `--logo-ink` (the wordmark's letters). `--logo-side` and `--logo-top` are retired.

| File | What | Use |
|---|---|---|
| `mark.svg` | The centre alone: the Ink cup with three pours | Headers, sidebars, the Pass, wallet, member and gift cards, the ticket, anything under about 120px |
| `mark-full.svg` | The centre with its three sets of ring lines | Welcome, the offer screen, sign-in screens, the DOM and 3D passport covers, print. 120px or wider |
| `wordmark.svg` | THREE POURS on one line, already in Juliett (outlined) | Console sign-in and setup screens, the passport cover, print. 160px or wider |
| `mark-animated.svg` | mark-full with groups for the loading screen: `.mark-rings` (3, `--i` 0–2), `.mark-cup`, `.mark-pour` (3, `--i` 0–2) | The loading screen only |
| `docs/three-pours/logos/mark-full_light.svg`, `_dark.svg` | Fixed colours | Outside the app only (not inlined) |

`build.sh` inlines the first four as `<template id="logo-NAME">`; render with `ui.logo(name)`.

App icons (`src/logos/`, same names and sizes as before): `app-icon-1024.png`, `-512`, `-192`, `app-icon-maskable-512.png`, `apple-touch-icon-180.png`, `favicon-32.png`; `og.png` (1200×630) in the repo root. Always Cortado.

## Colour (`src/base.css`)
Ink `#0B0B0B`, Paper `#FAF8F4`, Stone `#E9E5DD`. White `#FFFFFF` for cards on Paper. Secondary text `#5F5E5D` on light, `#C9C6C0` on Ink. Hairlines: Stone on light, `#353533` on Ink. Outline buttons and dashed lines `#B9B1A1`.
Status: quiet `#4E7D5B`, moderate `#C9962B`, packed `#B5503C`, always with a word (Quiet is green too, so the word is never dropped).

Neutral tokens are unchanged (`--bg`, `--surface`, `--surface-2`, `--ink`…`--ink-4`, `--line`, `--line-strong`, `--primary`, `--on-primary`, `--primary-soft`); see base.css sections 1–2.

### Coffee: Cortado (default; always for the app icon, favicon, share image, counter, business and admin)

| Token | Light (`:root`) | Dark, and on Ink |
|---|---|---|
| `--accent` (icons, rings, lines) | `#8C5A2E` | `#C8945E` |
| `--accent-deep` (pressed) | `#6E4422` | `#6E4422` |
| `--accent-text` (words, and fills with words on them) | `#8C5A2E` | `#C8945E` |
| `--logo-face` | `#8C5A2E` | `#C8945E` |
| `--logo-base` / `--logo-cream` | `#0B0B0B` / `#E9E5DD` | same |
| `--pour-1` / `-2` / `-3` / `--pour-track` (always on Ink) | `#E9E5DD` / `#C8945E` / `#8C5A2E` / `#353533` | same |
| `--card-bg` / `--card-ring` | `#0B0B0B` / `#C8945E` | same |

### Matcha (member app only, `[data-flavour="matcha"]`; `.kit-matcha` scopes it on `#/kit`)
A designed mode, not a leftover: every screen and piece is built in both. Same layout, same neutrals; only the accent changes.

| Token | Light | Dark, and on Ink |
|---|---|---|
| `--accent` | `#6E8B3D` | `#A6C46A` |
| `--accent-text` | `#4E6A25` | `#A6C46A` |
| `--accent-deep` | `#3F5A22` | `#3F5A22` |
| `--logo-face` | `#6E8B3D` | `#A6C46A` |
| `--pour-1` / `-2` / `-3` / `--pour-track` | `#E9E5DD` / `#A6C46A` / `#6E8B3D` / `#353533` | same |
| `--card-bg` / text on it | `#0C100D` / `#EEF1E6` | same |

- Calendar cups: `#4E6A25` on light (the day number sits on them); on dark `#A6C46A` with an Ink number.
- Matcha drinks come first on café menus; cafés with matcha are tagged.
- Drawings keep their own colours; only our mark on them turns green.
- No screen holds an accent as a fixed hex: read the tokens, so the switch in Appearance changes everything at once (the 300ms fade).

Never: `#C8945E` as text on light (2.5:1); use `--accent-text`. Accent backgrounds in the product UI. Gold (`#C2A878`, `#775C38`, `#4A341E`) is retired.

### Where accents are allowed
- The pour rings (`ui.pourTimer`, `ui.pourLoader`), filled seats (`ui.seatRing`) and coffee days (`ui.cupMonth`).
- The mark's centre.
- The active tab indicator.
- Small uppercase labels and eyebrows (`--accent-text`).
- At most one highlighted number or word per screen.

## The ring pieces (the bricks are gone)
| Piece | What |
|---|---|
| `ui.pourTimer({ values })` | Three thin rings, 4-unit lines, radii 178 / 161 / 144 in a 366 box, `--pour-1/2/3` over `--pour-track`, from 12 o'clock clockwise. Around a QR, or as a countdown (`ui.setPourTimer(el, values)`) |
| `ui.pourLoader()` | The same three rings lighting one after another (the only loader; no spinners). All visible with reduced motion |
| `ui.seatRing({ total, filled })` | Small round seats in a circle: Circle members, cups in a pack. Filled in the accent, empty ones outlined |
| `ui.cupMonth({ year, month, cups })` | A real calendar, weeks from Monday. A coffee day is an `--accent-text` circle with a thin Stone ring inside; past days Stone; days to come dashed |

## Type
| Font | File | Job |
|---|---|---|
| **Juliett** | `src/fonts/Juliett-Regular.ttf`, `Juliett-Bold.ttf` (SIL OFL 1.1, free for commercial use; keep `Juliett-License.txt` with the fonts) | Display: screen titles, section headings, names, dates and big numbers. **Capitals only** (the font has none other; keep `text-transform: uppercase`), tracked 0.01–0.03em (`--track-display` 0.02em), five words at most. Regular 400 from 26px up, Bold 700 for 19–24px headings. Never paragraphs, buttons, labels, table cells or the counter's charge amount. |
| **Montserrat** | `src/fonts/Montserrat-{Light,Regular,Medium,SemiBold}.woff2` | Everything else. No weight above 600. Tabular figures for prices, counts and codes. |

| Use | Font | Size |
|---|---|---|
| Name on Pass and Profile, console page title | Juliett 400 | 40–44 |
| Screen title | Juliett 400 | 36–38 |
| Big figure (what we owe) | Juliett 400 | 64 |
| Figure in a stat row | Juliett 400 | 42 |
| Section heading | Juliett 700 | 20–22 |
| Card title | Juliett 700 | 19–20 |
| Body / row title | Montserrat 400 / 600 | 14–16 |
| Small text | Montserrat 400 | 13 (12 for tab labels) |

"Rs" beside a Juliett number is Montserrat Medium at 0.42em of its size, 13px at least (`.t-rs`); in Juliett it would read "RS".

```
--font-display: "Juliett", "Montserrat", system-ui, sans-serif;
--font-sans: "Montserrat", system-ui, -apple-system, "Segoe UI", sans-serif;
```
Urdu: no Urdu font; `--font-urdu` is `"Noto Sans Arabic", sans-serif`.

## Shape
Cards 16px radius, white, 1px Stone border, no shadow. Sheets 20px top corners. Buttons are pills: 56px main, 44–48px small. Chips 44px. Segmented control: Stone track, 4px padding, white selected pill. Sides 20px on phones. Tap targets 44px or more. Hairlines, no shadows (exceptions: the card, passport and gift card lifted in dark mode; the 3D passport's contact shadow).
Motion 200–300ms, transform and opacity only, reduced motion respected.

## Two rules that beat the pictures
1. **No savings figures for members.** Menu prices come from public menus. No "You saved Rs X", no member price beside a menu price, no "pays for itself", no "Rs X a cup". The counter still shows the list price, member price and amount to charge.
2. **The discount belongs to the café.** Read it from `select.memberOffer`. Never write 20% as fixed text.

## Voice
Warm, short, specific, a little Lahori. No hype words, no emojis as icons, no exclamation marks.
