# Three Pours: design handoff (23 Dec 2026)

This folder is the source of truth for the look. It overrides `docs/BRAND.md` and the Design section of `CLAUDE.md` wherever they differ. Product rules, ledger logic and demo data in `CLAUDE.md` stay as they are.

- `screens/*.png`: what each screen should look like.
- `screens/source/*.html`: the same screens as markup, for exact sizes, colours and spacing. Read them, don't copy their runtime (`x-dc`, `sc-for`, `{{ }}`, `/_blob/` font links).
- `screens/matcha/*.png`: the member screens in Matcha mode.
- `logos/`: finished files. Never redraw, retype or re-generate them.
- `fonts/`: Juliett Regular and Bold, with the licence (SIL OFL 1.1, free for commercial use; keep the licence file with the fonts).

The cafés, people and prices in the screens are placeholders. Keep the repo's own demo data.

## Name and words
- Name: **Three Pours**. Café app: **Three Pours Cafés**. Admin: **Three Pours Admin**. Passes: **Three Pours Pass**, **Three Pours Pass Plus** (just "Pass" inside the app).
- Slogan: **Stay for the third.** Welcome screen, share image. Not on working screens.
- Story, if a line is needed: three rounds of coffee, as in the Ethiopian ceremony. The first is yours, the second is for a friend, the third is shared. Never use the word "tona".
- Member numbers stay "No. 42".
- Internal names stay: the `LCC` namespace, `lcc:` keys and events, `lcc-` classes, `LCC-0042` and `LCC-TKT:` codes, file names.

## Colour (unchanged values)
Ink `#0B0B0B`, Paper `#FAF8F4`, Stone `#E9E5DD`. White `#FFFFFF` for cards on Paper. Secondary text `#5F5E5D` on light, `#C9C6C0` on Ink. Hairlines: Stone on light, `#353533` on Ink. Outline buttons and dashed lines `#B9B1A1`.
Accent: Cortado `#8C5A2E` on light, `#C8945E` on Ink. Matcha mode: see below.
Status: quiet `#4E7D5B`, moderate `#C9962B`, packed `#B5503C`, always with a word.

## Matcha mode (member app only)
Pictures: `screens/matcha/`. Same layout, same neutrals; only the accent changes. It is a designed mode, not a leftover: every new screen and piece must be built in both.

| Token | Light | Dark, and on Ink |
|---|---|---|
| `--accent` (icons, rings, lines) | `#6E8B3D` | `#A6C46A` |
| `--accent-text` (words, and any fill with words on it) | `#4E6A25` | `#A6C46A` |
| `--accent-deep` (pressed) | `#3F5A22` | `#3F5A22` |
| `--logo-face` (the mark inside the app) | `#6E8B3D` | `#A6C46A` |
| `--card-bg` / text on it (the Pass screen) | `#0C100D` / `#EEF1E6` | same |

- Pass rings: Stone, `#A6C46A`, `#6E8B3D` over the `#353533` track.
- Calendar cups: `#4E6A25`, because the day number sits on them. On dark, `#A6C46A` with an Ink number.
- Matcha drinks come first on café menus, and cafés with matcha are tagged, as today.
- Drawings keep their own colours. Only our mark on them turns green.
- Status colours never change. "Quiet" is also green, so it always keeps its word.
- Always Cortado: app icon, favicon, share image, counter, business, admin.
- No screen may hold an accent as a fixed hex. Read the tokens, so the switch in Appearance changes everything at once, with today's 300ms fade.

## Type
- **Juliett** replaces Versailles everywhere (`--font-display`). It only has capitals. Regular 400 from 26px up, Bold 700 for 19 to 24px headings. Tracking 0.01 to 0.03em (not the old 0.12 to 0.16em).
- Use it for screen titles, section headings, names, dates and big numbers. Five words at most.
- Never for paragraphs, buttons, labels, table cells, or the counter's charge amount.
- "Rs" next to a Juliett number is Montserrat Medium at 0.42em of its size, 13px at least. In Juliett it would read "RS".
- **Montserrat** for everything else, as now. Tabular figures for prices.

| Use | Font | Size |
|---|---|---|
| Name on Pass and Profile, console page title | Juliett 400 | 40 to 44 |
| Screen title | Juliett 400 | 36 to 38 |
| Big figure (what we owe) | Juliett 400 | 64 |
| Figure in a stat row | Juliett 400 | 42 |
| Section heading | Juliett 700 | 20 to 22 |
| Card title | Juliett 700 | 19 to 20 |
| Body / row title | Montserrat 400 / 600 | 14 to 16 |
| Small text | Montserrat 400 | 13 (12 for tab labels) |

## Shape
Cards 16px radius, white, 1px Stone border, no shadow. Sheets 20px top corners. Buttons are pills: 56px main, 44 to 48px small. Chips 44px. Segmented control: Stone track, 4px padding, white selected pill. Sides 20px on phones. Tap targets 44px or more.

## Logo files
| File | Use |
|---|---|
| `mark.svg` | The centre alone. Headers, sidebars, app icon, anything under about 120px |
| `mark-full.svg` | The centre with its ring lines. Welcome, offer screen, sign-in screens, print. 120px or wider |
| `wordmark.svg` | THREE POURS on one line, already in Juliett. 160px or wider |
| `mark-animated.svg` | Loading screen. Groups: `.mark-rings` (3, `--i` 0 to 2), `.mark-cup`, `.mark-pour` (3, `--i` 0 to 2) |
| `mark-full_light.svg`, `mark-full_dark.svg` | Fixed colours, for use outside the app |
| PNGs | Same names and sizes as the old icons, so they drop straight in. `og.png` goes in the repo root |

The SVGs read `--logo-face` (accent), `--logo-base` (Ink, both themes), `--logo-cream` (Stone, both themes) and `--logo-ink` (the wordmark). `--logo-side` and `--logo-top` are retired.

## The bricks are gone
| Was | Now |
|---|---|
| Brick ring around a QR or as a countdown | `ui.pourTimer()`: three thin rings, 4px lines, radii 178 / 161 / 144 in a 366 box, Stone / `#C8945E` / `#8C5A2E` over a `#353533` track (Matcha colours above) |
| Brick ring as a loader | `ui.pourLoader()`: the same three rings fading in one after another; all visible with reduced motion |
| Brick ring for Circle members | `ui.seatRing({ total, filled })`: small round seats in a circle, filled in the accent, empty ones outlined |
| Cups-left ring | `ui.seatRing` with one seat per cup |
| Cups in a month | `ui.cupMonth()`: a real calendar, weeks starting Monday. A day with a coffee is a Cortado circle (green in Matcha) with a thin Stone ring inside; past days are Stone; days to come are dashed |

## Two rules that beat the pictures
1. **No savings figures for members.** Menu prices come from public menus. No "You saved Rs X", no member price beside a menu price. The counter still shows the list price, member price and amount to charge.
2. **The discount belongs to the café.** Read it from `select.memberOffer`. Never write 20% as fixed text.

## Screens and where they live
| Screen | Picture | Files |
|---|---|---|
| Welcome | `0-welcome.png` | `app-welcome.js`, `explore.css` |
| Explore | `1-explore.png` | `app-explore.js`, `explore.css` |
| Gathering, booking sheet | `2-gathering.png` | `app-gatherings.js`, `app.css` |
| Tickets, ticket | `3-ticket.png` | `app-gatherings.js`, `ticket-image.js`, `app.css` |
| Café | `4-cafe.png` | `app-cafes.js`, `app-brand.js`, `app.css` |
| Pass | `5-pass.png` | `app.js`, `app.css` |
| Profile | `6-profile.png` | `app.js`, `app.css` |
| Counter | `7-counter.png` | `cafe.js`, `cafe.css` |
| Business | `8-business.png` | `partner.js`, `partner.css` |
| Admin | `9-admin.png` | `admin.js`, `admin.css` |
