# Three Pours

**waitlist/ is the live waitlist site (lahorecoffeeclub.com). Never edit it in prototype passes.** (deploy/ stays as it is too.)

Three Pours (formerly The Round, and before that Lahore Coffee Club) is a clickable, high-fidelity prototype of a monthly coffee membership across
Lahore cafés. It is shown to café owners and potential members. There is no
backend: all data is fictional and all state is in memory. One approved
exception: live sync between devices over Supabase Realtime Broadcast
(Pass 4.5; messages only, nothing stored).
Full spec: `docs/spec.md` (verbatim; the source of truth for product and
behaviour).

## Design

**`docs/three-pours/DESIGN.md` is the design source of truth** (the Three
Pours handoff, 23 Dec 2026: pictures in `docs/three-pours/screens/`, the
finished logos and fonts beside it). `docs/BRAND.md` is the same rules for
building, rewritten from it; where they differ, DESIGN.md wins. `brand/`
keeps The Round's assets as an archive (never edited). The old Lahore
Coffee Club brand book is in `docs/archive/LCC-Brand-Book.pdf` (layout
ideas only).

- Name: people see "Three Pours", "Three Pours Cafés" (café app), "Three
  Pours Admin", "Three Pours Pass" / "Three Pours Pass Plus" (`PLAN_CONFIG`
  names; just "Pass" inside the app). Slogan "Stay for the third." on the
  welcome screen and share image only. Never "The Round", "LCC" or
  "Lahore Coffee Club" in visible text; possessives read "the Three Pours
  team". Member numbers read
  "No. 42" (`fmt.lcc`) and the card number "No. 0042"; the static pass QR
  still encodes "LCC-0042" (machine-read; `memberByNo` takes "42",
  "No. 42", "LCC 42" and "LCC-0042"). Internal names stay: the `LCC`
  namespace, `lcc:` events and keys, `lcc-` classes and ids, file names.
- Colour: Ink (#0B0B0B), Paper (#FAF8F4) and Stone (#E9E5DD) do the work
  in both modes; the accent is small things only (see "Where accents are
  allowed" in BRAND.md: the pour rings, seats and coffee days, the mark's
  centre, the active tab, eyebrows, one highlight per screen). No brown backgrounds anywhere. Two flavours,
  same neutrals, only the accent changes (tokens in `src/base.css`):

  | Coffee (Cortado) | Light (`:root`) | Dark |
  |---|---|---|
  | `--accent` | #8C5A2E | #C8945E |
  | `--accent-deep` | #6E4422 | #6E4422 |
  | `--accent-text` | #8C5A2E (5.5:1 on Paper) | #C8945E (7.4:1 on Ink) |
  | `--logo-face` | #8C5A2E | #C8945E |
  | `--logo-base` / `--logo-cream` (cup, pours) | #0B0B0B / #E9E5DD | same |
  | `--pour-1` / `-2` / `-3` / `--pour-track` (always on Ink) | #E9E5DD / #C8945E / #8C5A2E / #353533 | same |
  | `--card-ring` (card is Ink in both) | #C8945E | #C8945E |

  | Matcha (`[data-flavour="matcha"]` or `.kit-matcha`, base.css 2b) | Light | Dark |
  |---|---|---|
  | `--accent` | #6E8B3D | #A6C46A |
  | `--accent-deep` | #3F5A22 | #3F5A22 |
  | `--accent-text` | #4E6A25 | #A6C46A |
  | `--logo-face` | #6E8B3D | #A6C46A |
  | `--logo-base` / `--logo-cream` | #0B0B0B / #E9E5DD | same |
  | `--pour-1` / `-2` / `-3` / `--pour-track` | #E9E5DD / #A6C46A / #6E8B3D / #353533 | same |
  | `--card-bg` / `--card-ring` | #0C100D / #A6C46A | same |

  Never `--accent` (#C8945E dark Cortado) as text on light (2.5:1); use
  `--accent-text`. Gold (#C2A878 / #775C38 / #4A341E) is retired. Other
  tokens: neutrals (`--bg`, `--surface`, `--surface-2`, `--ink`…`--ink-4`,
  `--line`, `--primary` = Ink on light, Paper on dark), `--black`,
  `--cream` (Paper), `--stone`, status colours (the same in both modes).
  `--espresso`, `--mocha`, `--roast`, `--logo-side` and `--logo-top` are gone.
- No member-facing savings figures or per-cup estimates. Our prices come
  from public menus and may not match the counter, so members never see
  "You save Rs X", a member price next to a menu price, "Pays for itself
  after N", or "Rs X a cup" on packs. The counter (cashier) still sees list
  price, member price and the amount to charge.
- Dark mode is Ink with Paper text (`prefers-color-scheme`, the theme
  toggle, and `.theme-dark` for surfaces that are always dark, such as the
  pass screen).
- Type: Juliett (`--font-display`, `src/fonts/Juliett-Regular.ttf` 400 and
  `Juliett-Bold.ttf` 700, SIL OFL 1.1 with `Juliett-License.txt`; build.sh
  inlines them as `font/ttf`) for display only, through `.t-title` (and
  `.pd-title`): capitals only (keep `text-transform: uppercase`), tracked
  `--track-display` 0.02em, five words at most. Sizes from DESIGN.md's
  type table: screen title 36 (`.t-title`, the phone's `h1.t-title`),
  name on Profile and console page titles 40 (`.phero__name`, `.ct-name`),
  section headings Bold 22 (`.pd-title`), card titles Bold 20 (a phone
  `.t-title` that isn't the h1; the passport's foil title); Regular from
  26px up (a long Home greeting steps to 26), Bold for 19–24. "Rs" beside
  a Juliett number is `.t-rs` (Montserrat Medium, 0.42em, 13px at least).
  Never on buttons, prices, labels, paragraphs, table cells or the
  counter's working UI. Everything else is Montserrat (`--font-sans`;
  Light 300, Regular, Medium, SemiBold 600; no weight above 600; `b`,
  `strong`, `th` are 600). Tabular figures (`.num`) for prices, counts and
  codes. Small caps labels are Montserrat Medium 12px tracked 0.2em
  (`--track-caps`). No Urdu font: `--font-urdu` is "Noto Sans Arabic".
- Member app type: see the Calm-down pass (Montserrat sizes); Juliett
  sizes as above. The counter, partner and admin keep the base sizes.
- Logos: the SVGs in `src/logos/` (from `docs/three-pours/logos/`), never
  redrawn or retyped. `mark.svg` (the Ink cup with three pours) under about
  120px (app header, Explore top bar, Pass, wallet card, member card, gift
  card, ticket, offer screen, admin header); `mark-full.svg` (with its ring
  lines) at 120px or wider (welcome, the DOM and 3D passport covers);
  `wordmark.svg` (THREE POURS on one line) at 160px or wider (console
  sign-in and setup screens, passport cover, print); `mark-animated.svg`
  the loading screen. `build.sh` inlines them as
  `<template id="logo-NAME">`; render with `ui.logo(name)` (it drops the
  files' C2PA metadata). Colours come from `--logo-face` (the accent),
  `--logo-base` (the cup, Ink in both themes), `--logo-cream` (the pours,
  Stone in both themes) and `--logo-ink` (= `--ink`, the wordmark).
- Ring pieces (`ui.js`, styles in base.css; tokens only, never a hex):
  `ui.pourTimer({ values })` three thin rings (radii 178 / 161 / 144 in a
  366 box, 4-unit lines, `--pour-1/2/3` over `--pour-track`, from 12
  o'clock clockwise; `ui.setPourTimer(el, values)` updates it), around the
  ticket's QR; `ui.pourLoader()` the same rings lighting in turn, the only
  loader (`.ring-loader` sizes it); `ui.seatRing({ total, filled, size })`
  round seats in a circle (Circle members; the Home ring, one seat per cup,
  up to 30; Pass members at least 15 places); `ui.cupMonth({ year, month,
  cups, interactive })` a Monday-first calendar (coffee days
  `--accent-text` with a thin Stone ring inside, past Stone, future
  dashed; `data-cup-day` buttons when interactive). The Pass timer is on
  the Pass, the calendar on Profile (Three Pours member app pass).
- Calm (member app only, under `.phone__screen`): 20px sides, 32px between
  sections, 24px card padding, cards without borders, list rows without
  dividers. One primary action per screen; secondary things go behind a
  `.disclosure` (button with `aria-expanded`, a panel that opens in 250ms,
  none with reduced motion, `inert` while closed) or a "See all" sheet.
- Hairlines, no shadows (exceptions: the card, passport and gift card are lifted with depth in dark mode, club.css; and the 3D passport's one soft contact shadow on the ground, `createContactShadow` in `src/vendor/passport.js`). Status colours only for busy status, with text.
- Matcha mode (member app only): a second flavour, `[data-flavour="matcha"]`
  on `<html>` in `base.css`. It keeps the coffee neutrals (Ink, Paper,
  Stone) and changes only the accent (#6E8B3D rings and bars, #4E6A25 text
  on light, #A6C46A on dark), the member card tokens, the pour rings
  (#A6C46A / #6E8B3D) and the mark's centre (#6E8B3D light, #A6C46A dark).
  `router.js` owns flavour and Light / Dark / Auto (`LCC.theme`:
  `flavour()`, `mode()`, `setFlavour`, `setMode`), sets the attribute only
  while `#/app` shows (café view, consoles and kit stay coffee; `#/kit`
  shows Matcha beside Coffee through `.kit-matcha`),
  crossfades 300ms (`.theme-fading`, none with reduced motion) and sets
  the theme-color metas from `--bg`. Switch: Appearance in the profile
  drawer. In Matcha, menus list matcha first and the Cafés list tags
  cafés whose drinks include matcha (`lcc:flavour` DOM event repaints).

## Build and preview

```bash
./build.sh            # assemble src/ into one self-contained index.html
./build.sh --watch    # rebuild on every change in src/
open index.html       # file:// works
python3 -m http.server 8000   # or file://; phones need the deployed link
```

Live: https://lcc-omega.vercel.app (Vercel). The café
view's "Pair a phone" QR always points here (`LIVE_URL` in `sync.js`), with
`#/app/pass?room=XXXX`, even when the café window runs locally.

Routes: `#/` and any unknown route open `#/app` (Explore since the Explore pass; the landing page was
removed in the Round rebrand; its waitlist and partner forms went with
it), `#/app` member app (phone frame), `#/cafe` the counter
(`#/cafe/<branchId>` sets the device up for a branch), `#/partner` owner
dashboard, `#/admin` Three Pours Admin, `#/kit` component sheet (not in the
switcher; for review).
Any route can carry a sync room: `#/cafe?room=4821`, `#/app/pass?room=4821`.
`index.html` is generated (one self-contained file: fonts, logos and
favicon are inlined; `<title>` "Three Pours"; `cafe.html` "Three Pours Cafés"). Edit `src/`, never `index.html`.

## src/ layout

- `index.template.html` — page skeleton; `build.sh` replaces its
  `<!-- @favicon -->`, `<!-- @styles -->`, `<!-- @logos -->` and
  `<!-- @scripts -->` markers
- `base.css` — brand tokens, light/dark themes, `@font-face`,
  typography, components, shells
- `fonts/` — Juliett Regular and Bold (TTF, with `Juliett-License.txt`,
  from `docs/three-pours/fonts/`), Montserrat Light / Regular / Medium /
  SemiBold (woff2)
- `logos/` — `mark.svg`, `mark-full.svg`, `wordmark.svg`,
  `mark-animated.svg` (from `docs/three-pours/logos/`), app icons and
  favicon (`app-icon-1024/512/192.png`, `app-icon-maskable-512.png`,
  `apple-touch-icon-180.png`, `favicon-32.png`; Cortado, from the same
  folder). `ring.svg` is gone
- `vendor/passport.js` — the prototype's own 3D passport module, a
  rebranded copy of `waitlist/js/passport.js` (name, Cortado / Paper palette,
  Montserrat and Juliett, `mark-full.svg` and the one-line wordmark; the
  cover's chip is three ring lines, stamps read THREE POURS). The two are separate
  now: change this one, never the waitlist's
- `pours.css` — the Three Pours member app layer (loaded after explore.css)
- `dash.css` — the dashboards layer (counter, owner's dashboard, admin;
  loaded last, always Cortado; see "Dashboards pass")
- `drawings.js` — `LCC.drawings`: the source files' drawings (tote, book,
  skyline, café front) for gatherings and cafés without a photo; loads
  right after ui.js
- `vendor/qrcode-generator/` — qrcode-generator 1.4.4 and its MIT
  `LICENSE.txt`, inlined by build.sh (`VENDOR_JS`)
- `data.js` — seed: 12 real Lahore cafés plus 2 listed "Menu coming soon" (prototype demo data, see "Real cafés pass"), the Double Shot brand (7 branches,
  menu, plans), `BANDS` and `PLANS` (5 Explorer tiers), members with plans and
  member numbers, the ledger (Mumtaz's earlier months, and a month generated
  under the real rules), club rules (levels, badges, perks, gatherings)
- `state.js` — one store with pub-sub (`store.on`, `actions`, `select`), the
  ledger and derived balances, pricing, pass codes, redemption rules, the
  club (`select.club`, gatherings, RSVPs), Beans (`select.beans`),
  referrals (`select.invitations`), gifts, pickup orders (`state.orders`),
  group orders (`state.groups`), Circles (`state.circles`, `rounds`,
  `acks`, `member.privacy`), presenter sessions, `LCC.fmt` formatting
- `ledger.js` — `LCC.ledger`, the read side of the ledger by membership
  number: `cupsLeft`, `eligibleItems`, `ledgerFor`, `payoutFor`, and the
  admin-only `adjust`. Loads right after `state.js`
- `ui.js` — templating, icons, logos (`ui.logo`), the ring pieces
  (`ui.pourTimer`, `ui.setPourTimer`, `ui.pourLoader`, `ui.seatRing`,
  `ui.cupMonth`), toast, bottom sheet, steppers, live pills
- `router.js` — hash router, top switcher (Member app, Counter
  with a branch menu, Partner dashboard; the presenter Demo menu), theme
  toggle, Pass 1 shells
- `sync.js` — live sync per room: BroadcastChannel (same computer) and
  Supabase Realtime Broadcast (other devices), join handshake, `LCC.sync`
- `kit.js` — `#/kit` component sheet wired to the real store; on top, the
  Three Pours logo files, Juliett sizes and the four ring pieces, each in
  Coffee and Matcha side by side (`.kit-matcha`; light or dark follows the
  theme toggle), with a live pour timer
- `cafe.css`, `cafe.js` — the counter (`#/cafe`): device setup with a
  branch code, shift (tap your name), keypad and member number search,
  Scan pass, 6-digit code, member card, drink picker, Redeem, Done, Undo;
  Orders (pickup queue); Members (manager PIN). See "Café side"
- `partner.css`, `partner.js` — owner dashboard (`#/partner`): Live, Menu,
  Rules, Money, Insights, Members, Branches; `LCC.partnerMembers` (Your
  members, shared with the counter)
- `app.css`, `app.js` — member app (`#/app/…`): shell, in-app routing, tab
  bar (Explore · Tickets · Pass · Profile since the Explore pass), Pass, Home (the seat ring), the busy map (`ctx.busyMap`, drawn in the
  Cafés tab), café sheet, club milestone toasts. Old links redirect:
  `#/app/map` → Cafés with Map, `#/app/circle/…` → `#/app/circles/…`
- `app-cafes.js` — Cafés tab (one map + list screen, see "Cafés search
  pass") and café detail (`#/app/cafes/:id`)
- `app-brand.js` — a brand's page (`#/app/cafes/doubleshot`, also from any
  branch row or pin): your cups, menu with Hot / Iced, ordering ("Use a
  cup"), branches, "Add to my plan" (no plans section: Double Shot plans
  are legacy)
- `app-plan.js` — plan picker (Explorer / My cafés), simulated payment
  (`#/app/plan`, `#/app/plan/pay`); shares its payment helpers as
  `LCC.payKit`
- `app-order.js` — pickup orders (`#/app/order`, `#/app/order/pay`), group
  orders (`#/app/group/:id`), the order status card (Home, profile
  drawer); `LCC.appOrder`
- `app-history.js`, `history.css` — "My cups" (`#/app/cups`, Profile →
  My cups): every ledger entry plus paid pickups, month filter, "Download
  PDF" (a print-only `#print-root` and `window.print()`); the pickup
  confirmation's styles (`#/app/order/done/:id`, in app-order.js)
- `admin.js`, `admin.css` — the LCC admin panel (`#/admin`, desktop-first,
  any 4 digits): Cafés, Members, Ledger, Payouts. Uses partner.css's shell
- `passport3d.js` — the Club tab's passport as the real 3D object
  (`LCC.passport3d`: `place`, `open`, `close`, `turn`, `ready`). It runs
  `src/vendor/passport.js` (the prototype's own copy; the waitlist keeps
  its own, unchanged) on three.js r170 (read from `waitlist/vendor/`),
  which `build.sh` carries as inert text
  (`<!-- @modules -->`, `<script type="text/plain" id="mod-…">`, blob URLs
  on first use; works on file://). Pages come from the same club data as
  the DOM book (`passportContent` in app-club.js). The DOM book stays
  under it as the accessible text and as the fallback without WebGL
- `app-club.js` — Club tab (`#/app/club`, personal only: Beans at the top
  with their sheet, passport, member card, status, perks, badges, invite
  with statuses, Send a gift) and gifting (`#/app/gift`)
- `app-gatherings.js` — café gatherings: detail, booking, tickets (`LCC.appGatherings`)
- `wallet/ticket-pass.js` — a gathering ticket as wallet pass data
  (`LCC.walletPass`: `buildTicket`, `toAppleWalletPassJson`,
  `toGoogleWalletEventTicketObject` / `Class`, `addToAppleWallet`,
  `addToGoogleWallet`, `walletPlatforms`, `WALLET_ENABLED` false). No DOM
  in the builders; also `module.exports` for a server. Setup:
  `docs/wallet-setup.md`
- `ticket-image.js` — "Save image": draws the ticket card on a canvas at 3x
  from its `data-paint` marks (`LCC.ticketImage.render`, `save`: share
  sheet on phones, else a download). No libraries
- `logos/wallet/` — `add-to-apple-wallet.svg`, `add-to-google-wallet.svg`:
  PLACEHOLDERS for the official badges (never redraw them); `build.sh`
  inlines them as `<template id="badge-apple-wallet">` /
  `badge-google-wallet`
- `app-circles.js` — the Circles tab (`#/app/circles`: Upcoming, today's
  rounds from all your Circles and gatherings with an RSVP, soonest first;
  Your Circles; Recent, activity from all your Circles), a Circle
  (`#/app/circles/:id`) and its invitation link (`#/app/circles/:id/join`)
- `app-welcome.js` — onboarding (`#/app/welcome`: welcome, phone, code,
  name, area) and card issue (`#/app/welcome/card`); `LCC.onboarding`
  (`signedOut()` for "Look around first")
- `app-offer.js` — the Pass offer (`LCC.passOffer`, `#/app/offer(/:gatheringId)`)
- `app-explore.js`, `explore.css` — Explore, the home (`#/app`), and the
  welcome / sign-in styles; Explore without the phone frame from 744px
- `club.css` — styles for the Club tab, gifting and onboarding
- `manifest.json`, `sw.js` — installable app (PWA). `build.sh` copies them,
  and the icons (`logos/app-icon-192.png`, `-512`, `-maskable-512`,
  `apple-touch-icon-180.png`) into `icons/`, next to `index.html`. The service worker is network first; bump
  `CACHE_VERSION` to clear old caches
- `manifest-cafe.json` — the café app, "Three Pours Cafés" (short name
  "Pours Cafés") (id `./?app=cafe`; the
  member manifest is `./?app=member`, "Three Pours"). `build.sh` also writes `cafe.html`:
  the same page with this manifest, "Three Pours Cafés" titles, opening on
  `#/cafe` when there's no route. Installed, the café view keeps the screen
  awake (Wake Lock, re-requested on return, silent if unsupported)
- `persist.js` — the demo saved on this device (`LCC.persist`: `reset`,
  `save`, `restored`, `hasSaved`); loads last (see "App feel pass")
- `og.png` (repo root) — 1200×630 link-preview image (from `docs/three-pours/logos/og.png`);
  referenced by absolute URL in the template's OG tags

Script order matters: data → state → ledger → ui → router → surfaces. New files must
be added to the lists in `build.sh`. Mark API seams with `// BACKEND:` comments.

## Pass plan

This order overrides any order implied by the spec.

1. [x] Design system, data, state, router
2. [x] Café partner view (`#/cafe`)
3. [x] Member app: Pass (QR), Home, Map
4. [x] Member app: Cafés, plan builder, payment
4.5. [x] Cross-device live sync (Supabase Realtime Broadcast)
5. [x] Member app: Club, gifting, onboarding
6. [x] Landing page and waitlist (landing removed in the Round rebrand;
   the live waitlist is `waitlist/`)
7. [x] Explorer and My cafés plans, cups ledger
8. [x] Pickup orders: order ahead with a cup or online payment, café queue
9. [x] Club: Beans, referrals, group orders
10. [x] Club: Circles with rounds, activity and the brick-ring mark
11. [x] Café side: redeem by member number or scan, branch-ready counters,
    Your members, owner dashboard
12. [x] Plans pass: LCC Pass, cup packs, pass-sale ledger entry, old tiers
    retired (member app and ledger only; counter, dashboard and admin next)
13. [x] Café pass 2: Pass members at the counter, rate steps and the
    Pass / pack split on the dashboard (admin not yet)
14. [x] Payout pass: rate steps as the only payout model, old plan cups
    retired, undo copy, new-customer seed
15. [x] Static pass pass: static member pass with wallet option, Pass Plus,
    Rs 399 / 699 pricing, cross-café daily limit
16. [x] Real cafés pass: real Lahore cafés as demo data, no member savings
    or per-cup estimates
17. [x] The Round rebrand: new name, palette, logos and fonts (docs/BRAND.md);
    landing page removed
18. [x] Neatness pass: profile menu with sub-pages, one sheet style,
    activity grouped by day, member app declutter
19. [x] Profile page and map fit: full-page profile (#/app/profile), map
    fits the phone, three-line café rows, cache bumped for the new icons
20. [x] Loading screen: the brick ring builds clockwise, the R fades in
21. [x] Calm-down pass: one spacing / type / radius system, four tabs,
    large titles, detail sheets, one motion curve (demo/extraction)
22. [x] Gathering ticket: wallet-style ticket, Save image, wallet pass data
    (wallets off until there is a server)
23. [x] Explore pass: welcome, phone sign-in (+92, 6-digit code) and the
    airy Explore home, frameless from 744px (member app only)
24. [x] Accounts pass: the Pass offer after sign-up, free browse-only
    accounts ("Not now"), the membership number given with the Pass
25. [x] Three Pours rebrand (prompt 1 of docs/three-pours/PROMPTS.md):
    name, logo files, Juliett, tokens for all four looks, the ring pieces
    (`pourTimer`, `pourLoader`, `seatRing`, `cupMonth`) replace the bricks,
    loading screen, 3D passport, kit. On `main` (fast-forwarded from
    `demo/extraction`; tag `before-three-pours` is the old main). No
    screen layout changed
26. [x] Three Pours member app (prompt 2): Explore, gatherings, tickets,
    Pass timer, Profile calendar, café pages, welcome (see "Three Pours
    member app pass")
27. [x] Three Pours dashboards: counter, business, admin (prompt 3; see
    "Dashboards pass")
28. [x] App feel (prompt 4): installed-app mode, saved demo, first open,
    page motion, offline (see "App feel pass")

Build order was 1, 2, 3, 4, 4.5, 6, 7, 5, 8, 9, 10 (6 and 7 came first on request).
The user's "Pass E" is Pass 9 here.

**Rule: build one pass at a time, then stop and report. Do not start the
next pass until asked.**

## Sample names pass (after prompt 4; overrides the real café names everywhere)

- No screen names a real café. Every café but Extraction Coffee has an
  invented name in `data.js` itself (ids, PINs, prices and totals are
  unchanged): drip Kiln & Bean (KB), artisan Noon Café (NC), retrograde
  Brass & Bloom (BB), zyah Juniper House (JH), kite Slow Pour (SP),
  thirdculture Ember Coffee Co. (EC), brewtique Third Floor (TF),
  housespecialty Quiet Hours (QH), blank Maple Roastery (MR), luna Willow
  Lane (WL), nofilter Grind & Grain (GG), doubleshot Two Rivers Coffee
  (TR), slab Stone Mill, sixthree Half Moon Roasters. In the tables of
  older sections, read the old names as these.
- Two Rivers branches: Gulberg, Cantt, Model Town, DHA · Phase 6, DHA ·
  Phase 4 (ds-lalakjan), DHA · Phase 2 (ds-pine), DHA · Phase 5
  (ds-dolmen); pins "TR · …". Setup codes follow the monograms (KB-01,
  NC-01 … TR-GUL, TR-CAN, TR-MOD, TR-PH6, TR-PH4, TR-PH2, TR-PH5); the old
  ones still work (`OLD_SETUP_CODES`, `select.branchBySetupCode`). Menu
  notes read "Sample café and prices. Demo only." Drinks that named a café
  or a trademark are generic ("Espresso", "Mocha", "… Frappe", "Pistachio
  Pastry Frappe", "Coconut Chocolate", "Hazelnut Wafer Latte", "Malted
  Chocolate", "Vanilla Cloud Latte", "Ceremonial Matcha"…; ids kept).
  Extraction Coffee keeps its name, branches, addresses and menu.
- "Sample cafés and prices" (`.tp-sample`) sits quietly at the bottom of
  Explore and of the Cafés list.
- `actions.useSampleNames` and `data.sampleNames` are gone.

## App feel pass (prompt 4)

- Installed (`display-mode: standalone`, or iOS `navigator.standalone`):
  an inline script in `<head>` sets `html.is-standalone` before anything
  paints; `--proto-h` drops to 0 (base.css), so the Prototype bar is
  hidden and the page keeps only the safe-area insets (notch, home bar;
  body and the tab bar add them; pours.css's tab bar now keeps
  `max(18px, env(safe-area-inset-bottom))` on phones). Hidden way back: press and hold
  Profile's version line ("Three Pours 0.28", `APP_VERSION` in
  app.js) for 700ms (no long-press menu; the click after the hold is
  swallowed for 500ms so the menu stays open): `LCC.protoBar.toggle()` adds `html.show-proto` and
  opens the Demo menu (in a browser tab it just opens the menu); again
  hides it. `--bar-h` is the bar itself; `--proto-h` is what the page
  keeps clear at the top (bar + offline line).
- Saved on this device (`src/persist.js`, loads last; approved exception):
  localStorage `"lcc-demo"` = { v, savedAt, memberId, session, signedOut,
  readNotices, members (created here, `m.live`), numbers (seed members
  given a number here, such as Sana buying the Pass), membersIssued,
  snapshot }. `snapshot` is
  `store.roomSnapshot({ statuses: false })`, the same as a sync join
  (this session's ledger entries, so tickets, bookings and today's coffee;
  plan changes, RSVPs, orders, pickups, tables, Circles, photos, offers),
  so the dashboards' sample names never get saved. Restored at load,
  before the first render, through `store.applyRemote("snapshot")` (quiet,
  nothing re-sent). Saved 400ms after any store change but the tick, and
  on `visibilitychange` hidden and `pagehide`. Only the member app writes
  who is signed in; a counter or dashboard window on the same computer
  keeps the saved sign-in and adds its entries. Dropped (fresh start) when
  the schema version differs, it's from another calendar month (the seed
  is built around today), it can't be parsed, or applying it throws (then
  one reload, guarded by sessionStorage `lcc:restore-failed`).
  `LCC.onboarding.setSignedOut` keeps "Look around first" across reloads.
  Demo menu → "Reset demo" (`LCC.persist.reset`): stops saving, clears
  the key, reloads at `#/app` (the Coffee / Matcha choice stays).
- First open: only on a bare `#/app` (not a deep link, not opened with
  `?room=`; `OPENED_WITH` in router.js, read before sync.js adds the
  remembered room): signed out goes to Welcome, signed in to Explore. An
  installed app with nothing saved starts signed out (Welcome); a browser
  tab still starts as Mumtaz for the presenter. The splash is under 1.5 s
  (see "Loading screen").
- Motion (member app): pages pushed over a tab's own screen (keys other
  than `home`, `tickets`, `pass`, `profile`: profile pages, Club, Cafés,
  a Circle, flows) slide in from the right; Back (`trail.pop` in `show`)
  slides the page off to the right over the screen it returns to
  (`.app-ghost.is-leaving`, `.slide-under`, 300ms). Sheets close by
  dragging down (as before). `scrollMemo` keeps each screen's scroll:
  restored on Back and when you return to a tab. Pressed states on
  `.tp-btn`, `.tpx-card`, `.tpb-step__btn`, `.tp-row` (a passive
  `touchstart` listener so iOS applies `:active`). Reduced motion: no
  slides, pressed states fade instead of scaling.
- Offline: `sw.js` `CACHE_VERSION` "lcc-v17" (network first, the cached
  copy when there's none). While `navigator.onLine` is false the page
  shows one line, "You’re offline. What’s already open still works."
  (`#offline-line`, `html.is-offline` adds 28px to `--proto-h`). The
  dashboards' sync line ("Offline, this device only") is about live sync
  and stays as it was.
- The Prototype bar fits at 360px (tighter padding; "Member app" reads
  "App" under 400px).

## Dashboards pass (prompt 3; overrides the counter, dashboard and admin layout notes in earlier sections)

The pictures `docs/three-pours/screens/7-counter.png`, `8-business.png` and
`9-admin.png` decide the look; behaviour and numbers as before. Styles:
`src/dash.css` (loaded last; `.dash-*` shared pieces, `.ct-*` counter,
`.dsh-*` the sidebar shell, Overview and chart, `.ad-*` admin Cafés). All
three stay Cortado in every flavour (the Matcha attribute is only set on
`#/app`; dash.css reads no flavour).

- Counter (`#/cafe`): header with mark.svg, the branch name (Juliett Bold
  22; Montserrat over five words), the status line, the busy control
  (Quiet, Moderate, Packed, Auto; `data-busy-set` → `actions.setBusyMode`)
  and "<name>, lock" (switch staff) while someone is on. Footer: Pair a
  phone, Manager, Executive, and "End <name>’s shift" only while someone
  is on (the "End ’s shift" bug). Left: "Scan the member’s Pass" (or "Find
  the member" without BarcodeDetector) with the field and keypad; once a
  member is found, the member card (64px photo or initials, Juliett 28
  name, "No. 150 · Pass", today's state), "Which drink?" tiles (Ink when
  chosen; Pass: menu price; packs: band and Included / Cup + top-up),
  Hot | Iced, mods, "Extras, full price" tiles. Right: the charge card
  (`chargeCardHtml`): Pass members only see money (Charge in Montserrat
  Light 40, the drink and list price, "Member price, X% off", extras,
  Apply member price, "Tax is in the price."); packs see "1 cup" and
  "Redeem 1 cup", no Rs; refusals in words. After a cup: "Ring it up as /
  Three Pours, X% off" (the entry's own discount), the amount, Next
  member, Undo with its two-minute countdown; the keypad stays for the next
  member. Served today (`S.counterToday`): time, drink, member number, and
  Undo with the countdown on this cashier's cups; no totals. Phones: one
  column (find, member and drinks, charge, keypad, served today). Orders,
  Gathering, Today and Members keep their behaviour in the same style.
- Owner's dashboard (`#/partner`): Stone page, a 220px sidebar (mark,
  brand, "Showing" branch filter for owners, sections, role line, sync,
  Lock / Sign out) and a rounded Paper panel. Live is now Overview (id
  `live`). Overview: "<Month> so far"; the Ink "We owe you" card =
  `S.brandMoney(...).earned`, the same figure as Money and admin (pack
  cups at the rate step plus paid orders less the fee; gathering coffees
  are named as paid separately, they are not in Money); Member cups (Pass
  plus pack, "N Pass, N pack"), New customers, Discount you gave; "Member
  cups by day" (`cupsByDay`, from the ledger: Pass and pack in Ink,
  gathering coffees grey; All | Member cups | Gatherings; every bar a
  button with a label, read on hover, tap and focus into an aria-live
  line); Latest member cups (When, Member, Drink, Plan, Menu price, They
  paid, Served by); at the side the next gathering (drawing, seats
  progress) and the member offer ("Change the offer" opens the same
  selects, owner only). Below: rate step and payouts, gatherings (stats,
  table, Host a gathering here), Today and As it happens, as before.
- Admin (`#/admin`): the same sidebar (Cafés, Members, Ledger, Payouts).
  Cafés: "Find a café" (a dialog with a search box), a strip of what's
  waiting (cafés to review, last month's payouts not marked paid, “Not
  you” reports; only when there are some), All | Live | To review |
  Paused, and a table, one row per partner brand plus the two "Menu coming
  soon" cafés (To review): offer (`memberOffer().text`), status (tag with
  words), member cups this month (rate-step count), We owe (brandMoney,
  the same as Money). Choosing a row opens its panel: discount (5–30%,
  steps of 5), Which drinks (Any drink | Chosen = the Espresso section),
  When (All day | Quiet hours, 4–7 pm), "Members will read" (the café
  page's line for a Pass member, and the counter's), Save offer
  (`setMemberOffer`), Pause <café> (asks first, naming the café) or Restore
  <café>, and "Branches, staff, menu and PINs" (the old Cafés tools,
  under the table). Members, Ledger and Payouts keep their functions.
- New in-memory field: `brand.listing` ("live" | "paused", missing =
  live) with `listingAt`, `select.listing(id)`, `actions.setListing`
  (`// BACKEND`); travels in the `brand` message. A paused café: the
  counter refuses ("Paused by Three Pours"), `passStatus` with a branch
  says so, the café and brand pages read "Member offers are paused here
  for now. Menu prices apply.", and `pickupAvailable` refuses orders ahead
  ("<café> is paused by Three Pours. Ordering ahead is off for now.").
- `select.memberOffer(id, draft)` takes an unsaved offer for the preview.
  `ui.cellLabels(root)` copies column names onto cells (`data-th`) so
  tables read as cards under 900px.
- Under 900px: the sidebar is a Menu button (a panel from the left, scrim,
  Escape closes, `inert` while closed), tables become cards, the admin
  café panel opens as a bottom sheet with Close.
- Destructive actions name their target: "Pause Drip", "Remove Bilal",
  "Reset Drip’s PIN", "Pause Gulberg for 30 minutes", Mark paid labelled
  with branch and month.
- Dashboard fixes (after prompt 3): every screen now uses the sample
  names (see "Sample names pass" below; the dashboard-only swap is gone).
  Both sidebars say "Sample figures". The seed spreads background cups over the whole
  month (`SPAN`, `PACE` in data.js: the same number of cups as ten full
  days, days before the cycle began are an earlier pack, cycle "_prev"),
  so there is no jump on day 15. Offer wording: "any drink" when the offer
  covers every drink ("20% off any drink, all day"); the member line is
  one function, `select.offerMemberLine(id, { limit, draft })` ("20% off
  one drink a day with your Pass."), used by the café and brand pages and
  Admin's "Members will read"; `who: "free"` reads "… with the Pass." and
  `who: "guest"` (signed out) "Members: 20% off one drink a day."
- Left out (no data or no function behind them): statements as files,
  "Invite a café", refunds to approve, the picture's Office plans,
  Settings, Audit log and Gatherings / Payments / Statements nav items, a
  "See all" for Latest member cups, the counter's "Pass it to a friend".

## Three Pours member app pass (prompt 2; overrides earlier member app sections where they differ)

The pictures in `docs/three-pours/screens/` decide the look; behaviour is
as before unless written here. Styles: `src/pours.css` (loaded after
explore.css, the Three Pours layer for the member app: `.tp-*` shared
pieces, `.tpx` Explore, `.tpp` Pass, `.tpf` Profile, `.tpg` gathering,
`.tpb` booking sheet, `.tpt` tickets, `.tpc` café pages, welcome). Drawings:
`src/drawings.js` (`LCC.drawings.svg(kind)`, `picture(item)`, `kindFor(g)`;
tote, book, skyline, café front from the source files, plus latte, cupping,
pourover and sketch in the same style). `kindFor`: runs skyline, reading
and circles book, latte art latte, cuppings and tastings cupping, pour-over
and brew bars pourover, sketching sketch, painting tote (only), other
workshops latte, club evenings the café front. Their colours are
fixed `--draw-*` tokens (base.css), the same in every look; only the mark
inside the tote turns green in Matcha.

- Retired: the white Explore and its shadows, Montserrat sign-in titles,
  the dark pour-timer ticket, borderless cards with radius 20 (cards are
  now `--raised` white with a Stone hairline, radius 16, sheets 20), the
  static LCC-0042 Pass QR, the wallet links on the Pass, the welcome's
  terms line, the old Gatherings / My tickets list in the Circles page.
- Type and colour: `--ink-2` is #5F5E5D on light, #C9C6C0 on Ink; the dark
  `--line` is #353533; `--line-dash` #B9B1A1 (outline buttons, dashed
  lines); `--raised` (white / #161615). "Rs" comes before the number:
  `ui.money(n)` for a Juliett figure ("Rs" in Montserrat, `.t-rs`).
- Welcome: mark-full (300px), THREE POURS (Juliett 40, 0.08em), "Stay for
  the third.", a 56px Ink pill, "Look around first". Phone, code and name
  titles are Juliett 36.
- Explore (`#/app`, Paper): "Salam, [first name]" (34px, 28 when the name
  is long), a search icon button (the Search sheet) and the avatar; the
  Ink "Today's coffee" card (mark.svg; Pass status from `passStatus`,
  cups left on a pack, "Get the Pass" for a free account; nothing signed
  out) linking to the Pass; Gatherings: chips (This week, Workshops,
  Reading, Runs), then a sideways row of 292px cards (drawing, date tile,
  title, time and place, price, seats left); Cafés near you: three rows
  with busy status, "All cafés and the map". From 744px the frameless
  layout stays, the row becomes a grid.
- Gathering (`#/app/gatherings/:id`, full height in the detail sheet):
  drawing on top with a round back button, the page rising over it, the
  facts card (when and seats, the café and host, coffee included), "If
  plans change" (full refund until 24 hours before; demo policy; once that
  has passed: "Refunds have closed for this one."), the host,
  and a fixed bar (price, Book a seat; "Get the Pass to book" for free
  accounts). Booking opens `#book-sheet`: seats (one per member for now:
  `bookGathering` writes one ticket and the ledger was not changed),
  JazzCash / Easypaisa / card with the account number (wallets 03XXXXXXXXX,
  ending 0000 still fails), Pay, then the ticket.
- Tickets tab (`#/app/gatherings`, `REG.tickets` in app-gatherings.js):
  TICKETS, Coming up | Past. Coming up: the next ticket as the paper
  ticket, other booked ones as rows, then gatherings to book; Past: rows.
  Circles stay at `#/app/circles` (Profile → Around Lahore), titled
  Circles. The ticket (`#/app/tickets/:id`) is the paper ticket: a
  drawing strip, title, place, big date and time (Juliett 30), a dashed
  tear line with notches, the QR (132px) and Name / Seats / Coffee; paper
  in every look. Wallet badges stay hidden while `src/logos/wallet/` holds
  placeholders (they show once the official files replace them); "Save
  image" as before; ticket-image.js
  also paints `data-paint="drawing"`, `"tear"` and `"notch"`, and loads
  Juliett first. File name `three-pours-ticket-<gathering>-<date>.png`.
- Café and brand pages (full height): the café front drawing, name, "area
  · open until …", busy dot and word with "updated …" (live), Menu |
  Gatherings | About (`LCC.cafePage`, the tab kept per café). Menu: the
  café's offer as one line (`select.memberOffer`, never a fixed percent),
  menu prices only (Matcha drinks first in Matcha), a drink opens the
  pickup order (café) or the order sheet (brand, Hot | Iced). About: area,
  hours, usual busyness, your visits (brand: branches, your cups). Bar:
  Show my Pass (Get the Pass for free, Sign in signed out).
- Pass (`.phone__screen.is-pass`, `--card-bg` with the card tokens): name
  on two lines, "Pass No." and the number, the QR on Paper inside
  `ui.pourTimer`. Each ring is ten seconds, the outer one empties first;
  at zero they refill and the QR redraws. The QR is `select.passQr(id)`:
  "LCC-0042-NN", NN a two-digit ending from the 30-second window
  (`// BACKEND: signed 30-second token`). `memberByNo` and the counter's
  `STATIC_QR` accept the ending and ignore it, and still take "LCC-0042".
  Under it: Today's coffee (from `passStatus`) and "Coffees in <month>"
  (`select.memberCoffees`). No wallet links. Packs keep the six-digit code
  and their own rotating QR on the same rings.
- Profile (`#/app/profile`): name (Juliett 40, two lines), "No. 42 ·
  Gulberg", 80px photo or initials; "Your <month>" with `ui.cupMonth`
  from the ledger (tap a day: café and drink; Juliett 17 day numbers);
  Your cafés (top three this month with counts); then "Pass and settings"
  (Plan, Receipts and history → My cups, Pickup orders, Club,
  Appearance, Privacy), Around Lahore (Cafés, Circles), Help.
- Member copy names the café's offer, never a fixed 20% (plan picker,
  Profile → Plan, Help, the offer screen, the card screen).
- Other pages (Circles, Club, plan, payment, pickup, Profile pages): the
  same white cards, 56px pill buttons, titles; not redesigned.
- Focus outlines are `--accent-text` in the member app (green in Matcha).

## Accounts pass (overrides the Explore pass sign-up and "Member numbers" where they differ)

- Every person has an account (internal id, phone, name, plan). A free
  account has no plan (`select.isFree`): no membership number, nothing in
  the ledger. The number comes with the first paid plan
  (`actions.choosePlan` assigns `club.membersIssued + 1`; `checkout`
  returns `numbered`), with the usual `purchase` entry (`pass: true`,
  tier, price). Pack and legacy plan holders are paying members. Code
  that prints a number guards `memberNo == null` (Profile shows the
  phone; the pickup confirmation the name; the Club redirects to the
  offer). Counter, Admin and invite lookups already skip accounts without
  a number.
- Sign-in: Code → a phone we know (`select.memberByPhone`, last 10
  digits) signs in to that account and goes to Explore, never the offer.
  A new phone → "What should we call you?" (one field; "Have an
  invitation code?" behind a closed disclosure) → the account is created
  free → the Pass offer with "Not now" → Explore. The area step and the
  step counters are gone.
- The Pass offer (`app-offer.js`, `LCC.passOffer`, styles in
  `explore.css`): small mark (mark.svg), "Three Pours Pass", "20% off a coffee a
  day at every partner café, and the right to book every gathering.",
  three lines (20% off at the till, every day · Book workshops and
  gatherings · Cancel any time), Pass and Pass Plus rows from
  PLAN_CONFIG (Pass selected), "Get the Pass" (straight to the payment
  for that tier), "Not now" in sign-up only. Also on a free account's Pass
  tab (on Paper, no QR) and at `#/app/offer` / `#/app/offer/:gatheringId`.
  The Pass gives the right to book; tickets are still paid (a discount may
  come later). No savings figures (BRAND rule kept).
- After a payment that gave the number: the card screen
  (`#/app/welcome/card`): the card, "You’re in. You’re No. X.", then
  "Back to <gathering>" when bought from one (`appPlan.draft.returnTo`),
  else "Show my pass".
- A free account can browse everything; it can't book ("Get the Pass to
  book" on a gathering; the book route redirects to the offer), get member
  prices (café and brand pages: "20% off with the Pass · Get the Pass"),
  or show a pass. Tickets tab: "Your tickets will show here once you have
  the Pass." with Get the Pass. Profile: name, phone, "Your plan: Free ·
  Get the Pass", no Club row. Explore has no upsell.
- Counter: a number that isn't found reads "No member with this number"
  / "Charge the full price." (typed or scanned).
- Prices: Pass Rs 400, Pass Plus Rs 650 a month (PLAN_CONFIG).
- Demo: Sana Malik (`m_sana_free`, phone 0300 5550188), a free account;
  Demo menu → "Sana: free account". Signing in with Mumtaz's phone (0300
  1234567) or Sana's goes straight to Explore.

## Explore pass (member app; overrides Tabs, Home and the welcome intro where they differ)

- Explore (`app-explore.js`, `explore.css`) is the member app's home at
  `#/app` (the old Home stays at `#/app/home`). Search pill ("Find a café or
  gathering" over "Anywhere in Lahore · Any day") opens a Search sheet
  (`#explore-sheet`: What, Where, When; "Show N results"). Categories:
  This week (the week's gatherings, one then two cafés in turn), Workshops
  (workshop, cupping), Reading (reading, Book Circle), Runs, Quiet cafés
  (quiet now, then "All cafés and the map" → `#/app/cafes`). Cards: photo
  16:11 (20:19 wide), radius 16, a white pill ("Coffee included";
  a green dot + "Quiet now" only when the café really is quiet), title,
  place and time, price (gatherings), the café's own member offer or the
  latte's menu price. One card per café brand (its nearest branch).
- Photos: `photo` on cafés (`PHOTOS` map in data.js, by id) and on
  gatherings; null draws a Stone block labelled "Photo coming soon". No
  remote images.
- Tabs: Explore · Tickets · Pass · Profile (ids `home`, `circles`, `pass`,
  `profile`); the active tab's icon is `--accent-text`, no bar. Tickets is
  the gatherings screen (`#/app/gatherings`, title "Tickets"). Profile is
  a tab root (no back arrow) with a new "Around Lahore" group (Cafés,
  Circles). Cafés and the map have no tab; their routes highlight Explore.
- From 744px wide Explore drops the phone frame (`.stage.is-explore`):
  full width, content max 1760px, 40px sides, top bar (the mark and Three Pours; What /
  Where / When pill with an Ink search button, on its own row under 1128px;
  Your Pass, Tickets, avatar), grid `repeat(auto-fill, minmax(260px, 1fr))`,
  gaps 40 / 24, no tab bar, sheets 560px centred. Every other screen keeps
  the phone frame for now (all pages go responsive with the real app).
- Welcome (`#/app/welcome`): intro (mark-full settles in over 420ms, then
  the words rise 8px from 480ms; "Three Pours", "Continue with phone number", "Look
  around first", the terms line), phone (fixed +92, 10 digits starting 3,
  stored "+92 300 1234567"), code (six boxes over one
  `autocomplete="one-time-code"` input, any 6 digits, resend countdown
  from 0:30), then name, area, plan, payment and the card as before.
  "Look around first" browses signed out (`LCC.onboarding.signedOut()`):
  Explore shows "Sign in" instead of the account links; Tickets, Pass,
  Profile, a booking and other personal routes lead to the welcome screen.
  Ends when the new member is created or on "Back to Mumtaz's demo".
  Café, brand and gathering pages then show the plain offer ("Members:
  20% off coffee, one a day"), no visits, cups or booked ticket.
- Approved brief exceptions (these screens only): Explore is white
  (#FFFFFF, Ink in dark mode); the search pill and the wide What / Where /
  When pill have a soft shadow (0 3px 12px rgba(11,11,11,.08)); "The
  Round" on the welcome screen is Montserrat SemiBold 34 (not the
  wordmark), its line 17px at 65% ink; sign-in buttons are 54px Ink pills;
  sign-in titles are Montserrat SemiBold 28, not Juliett.
- Demo data: two more Extraction gatherings, "Quiet reading hour"
  (reading, Gulberg, next Monday 8 am) and "Saturday morning run" (run,
  DHA Phase 6, Saturday 7 am); `typeLabel` knows Reading and Run.

## Gathering ticket pass (overrides the Community-first ticket screen)

- After booking (`#/app/gatherings/:id/book`) the member lands on the
  ticket (`#/app/tickets/:id`, a detail sheet): "You’re in. See you
  there." (Montserrat SemiBold 20; "Checked in at …" after check-in), then
  the ticket card: `.gt-card.theme-dark` (Ink, Paper type, the dark-mode
  accent: Cortado #C8945E or Matcha #A6C46A), the mark and the type,
  boarding-pass fields in two columns (Gathering, Café, Date, Time, Seat,
  Name; labels 12px Medium caps at 45%, values 16px Regular), the QR on a
  Paper square inside `ui.pourTimer` (the three rings, full), "Turn your brightness up
  at the door." Seat = the order the ticket was booked in (open seating).
- Buttons (12px apart): the official wallet badges (Apple on iPhone, iPad
  and Mac Safari; Google on Android; both elsewhere), then "Save image"
  (PNG at 3x, `the-round-ticket-<gathering>-<yyyy-mm-dd>.png`; phones
  share the file so iPhone offers Save Image, else a download; the share
  needs https). Badge taps use `data-ticket-wallet` (the Pass screen owns
  `data-wallet`). While `WALLET_ENABLED` is false they open "Wallet passes
  are coming soon." with Save image.
- Keys and certificates never go in the repo (`.gitignore` refuses
  `*.p12`, `*.pem`, `*.cer`, `*.key`, `*.pkpass`, service-account JSON,
  `.env`). Pass locations use approximate area centres (`AREA_GEO`, DEMO).

## Calm-down pass (member app; overrides Type tuning, Cleaner layout, Calm and Tabs where they differ)

- One system (tokens in `base.css`, the sweep in `app.css`, `club.css`,
  `history.css`): spacing on the 4px grid (`--space-1`…`--space-8`),
  sides `--side` (20px), type only 12 / 14 / 16 / 20 / 28 / 40 / 64 (the
  `--fs-*` tokens, no remapping under `.phone__screen`), radius
  `--r-input` 12 (inputs, chips), `--r-card` 20 (cards, inset lists),
  `--r-sheet` 28 (sheets), `--r-pill` 999. Tap targets 44px or more.
  Desktop: the 390×844 phone frame, centred on Paper (scaled to fit).
- Motion: `--ease-ios` cubic-bezier(0.32, 0.72, 0, 1) is `--ease` under
  `.phone__screen`, 200–300ms; pressed buttons, chips and cards 0.98;
  reduced motion as before. One shadow: `--shadow-sheet`, sheets only.
- Tabs: four, Home · Cafés · Pass · Gatherings, plain 24px line icons, 12px
  labels, a 2px accent bar on the active tab (no raised Pass button). The
  Club (`#/app/club`) is a pushed page from Profile → Membership → Club
  (back to Profile, title "Club"; the "One of the first 500." line is gone).
- Large titles: a screen's `h1` is Juliett 36px, left (Three Pours rebrand); `largeTitle()`
  in `app.js` puts the same words, 16px SemiBold centred, in the bar above
  once it scrolls away (`.screen-bar`, Home's `.app-top`, or a 44px
  `.screen-bar--root` it adds on tab screens). Screens with their own
  `[data-screen-bar]` keep their logic.
- Detail sheets: café, brand, coming-soon café, gathering and ticket routes
  (`sheet: true` in `resolve`) open in `#detail-sheet` over the screen you
  were on (or the tab's root on a fresh load or after a flow); they draw
  with `sctx` (the ctx with `view` = `#detail-view`). Close: drag the
  handle or the sheet's top bar, tap outside, Escape or Close; closing
  steps back in history. Flows (`flow: true`) and profile pages slide in
  from the right.
- Lists: `.ilist` is the inset list card (café drinks: name left, menu
  price right; the band only when it isn't Classic). Fields are Stone
  wells without outlines (outlined on focus). Plan page has no repeated
  "Your plan" label.
- Loading: `ui.pourLoader({ cls: "ring-loader" })` (the three pour rings
  light in turn) replaces every spinner; `.skeleton` is a Stone
  block. No spinners.

## Cleaner layout pass (demo/extraction; overrides Type tuning, Calm and Home ring where they differ)

- Member app type (end of `app.css`): body 16px, secondary 14px, micro,
  eyebrows and tab labels 12px (`--track-caps` 0.12em); `--ink-3` darker
  for sunlight (#6A6966 light, #9D9C99 dark). Sides 16px, 24px between
  sections, cards 16px padding. Every tap target 44px or more (`.btn`
  min 44px, segmented options, chips, the Cafés sheet grip, which makes
  the peek 212px).
- Home fits one screen: greeting and "No. 42"; one Coming up card (next
  booked ticket, else the next gathering; "View ticket" / "Book a seat",
  the one main button); one offer row ("Extraction Coffee", "20% off
  coffee today", Show pass); one Circle row; "See all gatherings". Moved
  off Home: the ring and open pickups to the Pass tab; Order for pickup
  to Profile → Pickup orders; Change plan stays in Profile → Plan; Send a
  gift in Club; the date line is gone.
- The ring (`.ring`, a size container): the number is 25cqw (3 digits
  19cqw), the label max(12px, 7.5cqw), both inside the inner circle
  (about 80% of the width inside the seats). Under 150px the label hides (the number
  alone; the label sits under the ring and in aria-label). Labels: "this
  month", "cups left". On the Pass tab at 168px.
- Pass tab: wallet buttons are quiet links ("Google Wallet", "Apple
  Wallet"). Café names wrap instead of "…". Plan cards: two short lines.
- Juliett headings stay capitals (the font has no other case).

## Community-first Extraction pass (demo/extraction branch only)

- Gatherings: `brand.gatherings` in data.js (Extraction only; DEMO DATA):
  id, type (workshop / cupping / circle), title, host { name, bio },
  cafeId (branch), at, durationMin, seats, seatsTaken (seeded tickets),
  price (Rs, one coffee included), coffeeValue (the latte's menu price),
  line. "Latte art basics" is always today 5 pm (the counter demo); the
  rest fall on the next Tue / Wed / Thu; "Pour-over evening" is past
  (seeded check-ins). Selectors: `brandGathering`, `brandGatherings`,
  `ticketsOf`, `ticket`, `gatheringsToday`, `gatheringStats`.
- Tickets and check-ins are ledger entries (cups 0): `ticket` (price,
  payment, gatheringId; `actions.bookGathering`, simulated payment) and
  `event-cup` (`ec_<ticketId>`, value = what Three Pours pays the café;
  `actions.checkInTicket`). They sync as ledger entries. Not in Money /
  admin Payouts totals yet.
- Member offer: `brand.memberOffer` { percent, appliesTo: "all" | [ids],
  hours: "all day" | { from, to } } (Extraction 20%, all, all day; others
  default to PLAN_CONFIG.pass.discount). `select.memberOffer`,
  `offerDiscount`; `memberPrice(list, branchId, drinkId)` and
  `recordPassSale` use it (refused when the offer doesn't cover the drink
  or hour). Owner edits it on the dashboard (`actions.setMemberOffer`,
  travels in the `brand` message).
- Member app: the Circles tab is labelled Gatherings (`#/app/gatherings`;
  `#/app/circles` still works): My tickets, gatherings, then Circles.
  `#/app/gatherings/:id`, `/:id/book`, `#/app/tickets/:id` (QR
  `LCC-TKT:<id>`) in `app-gatherings.js`. Home: Coming up, Your Circle,
  then Your member offer with a 132px ring. Brand page lists upcoming
  gatherings above the menu. Plan picker leads with gatherings; the offer
  is "Also included".
- Counter: a Gathering tab (guest list, Check in; no money). Dashboard
  Live starts with Gatherings (stats, upcoming table), Your member offer
  (editable by the owner) and Host a gathering here (`actions.requestGathering`,
  demo, `state.hostRequests`).
- The landing page stays removed (Round rebrand decision).

## Loading screen

- `src/logos/mark-animated.svg` (from `docs/three-pours/logos/`: groups
  `.mark-rings` (3, `--i` 0–2), `.mark-cup`, `.mark-pour` (3, `--i` 0–2),
  and the cup's outline circle last), inlined into `<div id="splash" aria-hidden="true">`, the
  first thing in `<body>`, by `<!-- @splash -->` (also in `LOGO_FILES`).
  Its styles are `<style id="splash-css">` at the top of `<head>` (no web
  fonts, no JS files), so it paints before anything else.
- CSS only (App feel pass: the whole moment is under 1.5 s): the cup and
  its outline fade in (0–200ms), then the three pours one after another
  (scale 0.6 to 1 from the cup's centre, 250ms each, 150ms apart: from
  200, 350, 500ms), then the three sets of ring lines (from 650ms, 80ms
  apart, 220ms each, done by 1030ms, inside the 1050ms minimum). Mark 112px (96px under 380px). Colours: `--logo-face`
  (Cortado #8C5A2E light, #C8945E dark; Matcha #6E8B3D / #A6C46A),
  `--logo-base` Ink, `--logo-cream` Stone. Reduced motion: the whole mark
  at once.
- The inline script after it: once per tab (sessionStorage
  `lcc:splash-seen`), never with `?room=`. Colours: Paper on light, Ink
  on dark from `prefers-color-scheme` (Light / Dark / Auto isn't saved),
  a Matcha mark when `lcc-flavour` is matcha and the route is the member
  app. It hides when `router.js` calls `LCC_SPLASH.ready()` (two frames
  after the first render) and 1050ms have passed (500ms with reduced
  motion): fade 300ms, the mark to 1.04, then removed. A tap removes it at
  once. A 1150ms timer starts the fade whatever happens, so it is gone
  before 1500ms (measured: removed at about 1.4 s from navigation, 0.8 s
  with reduced motion).

## Profile page and map fit pass (overrides the Neatness pass drawer)

- Profile is a page, `#/app/profile` (`app.js` `profileScreen`), opened by
  the person icon on Home (a link). It slides in from the right over the
  screen it came from (300ms, transform only; `.slide-in`, the old screen
  stays under it as `.app-ghost` until the slide ends; none with reduced
  motion); the tab bar stays (tab Home). The back arrow and the browser's
  back both return where you came from (`back()` uses the trail).
- Hero: `ui.avatar` 72px (a button: the photo sheet `#photo-sheet` with
  Add / Change / Remove, the same photo logic), the name in Juliett
  40px tracked 0.02em, "No. 42 · Founding Member" (or the level) in
  muted 14px, 32px below. Groups, each an eyebrow and one Surface card
  (`.pgroup`, `.pcard`, radius 16, 28px apart): Membership (Plan, My cups
  → `#/app/cups`, Pickup orders), Settings (Privacy, Appearance with
  "Coffee · Auto"), Support (Help, Message us on WhatsApp). Rows 64px (one
  line) or 72px (two), 20px sides, a hairline inset 20px between rows.
- Sub-pages are routes: `#/app/profile/plan | pickups | privacy | look |
  help`, the same slide, back arrow, a Juliett title (focused on
  arrival), the same cards. The page repaints live through `active.on`
  (ledger, pickup, order, plan, member, profile, theme changes).
- The drawer is gone (`#profile-drawer`, `.sheet--drawer`, `drawer__*`,
  `ui.js` swipe-to-close).
- Cafés map: `.cs`, the map and the pins layer clip (`overflow: hidden`,
  `contain: paint`, `touch-action: none`), so the page never scrolls
  sideways (`scrollWidth` = screen width at 375 and 430). `fitCam` fits
  the cafés shown with 24px clear of every edge (plus half a pin); when
  they are too spread out for the map's smallest zoom (the map is always
  as wide as the screen; the cafés span most of Lahore's height) it fits
  the ones nearest the member that do, and never leaves a blank strip.
  Used on first open, after a search, a filter or "Show all". Pins near
  an edge are nudged 24px inside (`positionPins`). Overlapping pins: the
  selected, then the cheaper, then the closer one shows, with a "+N"
  bubble (`.cs-cluster`) that zooms in 2× on tap.
- Chips: one scrolling row, 20px in at both ends, a fade on the right.
  The search bar and chips sit on a soft `--bg` gradient.
- Café rows: three lines, 20px apart, the whole row the target (tap shows
  it on the map, again opens it; no chevron): name (one line) and the
  bookmark; "Gulberg · 0.8 km · Open till 11pm"; busy dot and word, then
  "Latte Rs 699" on the right. Tags and "updated" are on the café page.
  Sheet header: "9 cafés" and the sort as quiet text with a chevron (a
  native select underneath).
- Icons: `icons/` and the inlined favicon are the Three Pours icon
  (Cortado), from `docs/three-pours/logos/`; both manifests point at
  them. `sw.js` `CACHE_VERSION` "lcc-v17" (App feel pass).

## Neatness pass (member app layout; overrides earlier drawer and sheet notes)

- Profile: see "Profile page and map fit pass" (the drawer is gone).
- `ui.menuRow({ label, line, value, href, attrs, external, lineKey, cls })`:
  56px or taller, label left, a muted line or a value, chevron (or the
  external icon), the whole row the target, no dividers. `.mlist` stacks
  them in sheets.
- One sheet style: `ui.sheetPanel({ id, title, subtitle, body, foot, cls })`
  for every member app sheet (café, bands, wallet, brand drink, filters,
  Beans, badges, club events, recent activity): handle, header (title
  Montserrat SemiBold 20 left, close right, a subtitle only when useful),
  a body that scrolls (24px sides, 24px gap, no hairlines), a sticky
  footer only with a primary action. Radius 20, same scrim and motion.
  Sheet drag is delegated (works after a redraw); closing returns focus to
  the opener, or to its redrawn replacement (matched by its first data-
  attribute).
- Activity (`app-circles.js` `activityListHtml`): `ui.dayGroups` (Today,
  Yesterday, This week, Earlier; empty groups hidden) of
  `ui.activityRow`: initials (36px), one sentence ("Hira had an Iced
  Matcha", "Mahnoor earned the Explorer badge", "Usman got a Brewtique
  stamp", "You had a Cappuccino"), place and time below. Cheers (the
  acknowledgements) on the right: 44px, the cup and a count ("Cheer" at
  none), aria-label "Cheer Hira’s Iced Matcha, 2 cheers", filled in
  `--accent` once cheered. `circleActivity` rows carry `place`,
  `cafeName`, `badgeName` for this.
- My cups: grouped by day (`dayGroups` mode "day") within the month:
  drink, "Drip · 8:40 am · Three Pours Pass", a small note when there is
  more (mods, top-up, undone), the amount paid or cups on the right.
- Declutter: underlined links (`.btn--link`) only inside running text
  (onboarding's "Change number"); actions are `.btn--quiet` (no
  underline), menu rows or secondary buttons. No dividers in member app
  lists (menus, branches, Beans, ranking, Cafés cards). Secondary lines
  `--ink-2` (`.row__meta` too); `--ink-3` for timestamps and hints. The
  invite card has no card inside it, and Share and Copy have labels.

## Plans pass (launch model; overrides "Plan types" below where they differ)

- `data.js` `PLAN_CONFIG` (state: `state.planConfig`, `select.planConfig()`):
  `pass` { name "LCC Pass", price 399, discount 0.20, dailyLimit 1 } and `plus` { "LCC Pass Plus", 699, dailyLimit 2 },
  `packDays` 45, `packAutoRenew` false, `bandLimits` (classic 750,
  signature 1000, reserve 1500; BANDS read their `maxPrice` from it).
  // BACKEND: one admin-editable settings row.
- LCC Pass (`plan.type: "pass"`): 20% off one coffee a day, any drink, any
  partner café; the member pays the café the member price
  (`select.memberPrice`); no cups, no LCC payout. Its purchase entry has
  0 cups (`pass: true`, `price`). Each member coffee is a `pass-sale`
  ledger entry (cups 0; `drinkId`, `temp`, `listPrice`, `memberPrice`,
  `discount`, `staffId`, `method`), written by `actions.recordPassSale` /
  `LCC.ledger.passSale` (not wired to the counter yet). Pass sales count
  for the club, Beans (+10), Circles and visits like a cup
  (`isMemberCoffee`). Selectors: `passToday`, `passMonth` (savings in the
  pass month, from `cycleStartedAt`), `passVsPack` (after 10 coffees: a
  Classic 16 per cup plus top-ups vs member prices plus the Pass),
  `planDateLine` ("Renews on" / "Use by"). `counterCheck` refuses Pass
  members with "LCC Pass · 20% off one coffee today" (or "used today"),
  unless they hold complimentary cups.
- Cup packs ("At selected cafés", `data.js` `PLANS`): Trial 2 Rs 1,150
  (once per person, `select.trialUsed`), Classic 4 / 8 / 16, Signature 8 /
  16. Internally `plan.type: "explorer"` with `tierId` = pack id. No
  per-café limit (all of a pack can go at one café); one pack cup a day at
  any café (`PLAN_CONFIG.packDailyLimit` 1, `select.packCupsToday`, refusal
  "Today's pack cup is used"; `rules.explorerCapPerCafe` no longer read);
  purchase entries carry `packId`; `renewsAt` = start + 45 days (read as
  "Use by"). Starter / Regular / Enthusiast / Executive / Reserve are gone;
  seeded holders moved to Classic 8 / Classic 16 / Signature 16.
- My cafés is no longer sold (not in the picker, no "Add to my plan"
  links); legacy holders (Sana, Zara, regulars) keep working.
- Shared `.screen-bar` (back arrow): 64px, and the screen under it starts
  `--space-5` lower, so the first heading never sits under the arrow.
- Plan picker: LCC Pass (default) | Cup packs. Home for Pass members: a
  a ring of member coffees this month, "Today's member coffee: available /
  used, back tomorrow", the plain offer and the renewal (savings lines
  removed in the Real cafés pass); café and brand menus show menu prices
  only.
- Demo: Mumtaz LCC 42 is on the Pass (6 pass sales this cycle, one this
  morning at Drip; Rs 797 saved; Beans 160). Alina Mirza LCC 88
  (code 390514) is on Classic 8, 5 of 8 left; Demo menu → "Alina: Classic
  8 pack" (`actions.viewAsMember`), "Mumtaz: LCC Pass" goes back.

## Café pass 2 (counter and dashboard for the LCC Pass)

- Counter: a Pass member's card says "LCC Pass · 20% off · Today's member
  coffee: available" (or "used today, full price"). The cashier picks the
  drink (mods, extras as for cups; every drink, in plan or not) and sees
  the list price, member price and "Charge Rs X" (member price plus extras
  at full price). This is the one exception to "no money at the counter":
  no rates, payouts or totals. "Apply member price" writes the pass-sale
  (`actions.recordPassSale` with staff, method, mods, extras, `ref`);
  undo as for cups (2 minutes, same cashier; the undo entry has 0 cups and
  `passSale: true`). Used today: "Full price today", no button. Packs keep
  "Redeem 1 cup" (line: "Cup pack: N left, any café · X of 1 today"). Today
  tab labels rows Pass or Pack (`counterToday` rows have `label`).
- Dashboard (#/partner, Live, on top): "143 of 200 member cups this month"
  with a bar and "Next rate step at 200 cups: 65%", per branch (all
  branches: one bar each). `PLAN_CONFIG.rateSteps` (70% from 0, 65% from
  200, 60% from 500); pass sales and pack cups both count
  (`LCC.ledger.rateStep`). Then "Pass cups · Discount given · Paid by
  members" and "Pack cups · Payout owed (at current rate)" (rate × drink
  price capped at the plan's band; every cup redeemed counts as a pack cup,
  legacy plans included; `LCC.ledger.passPackSplit`), and "New customers
  this month" (`LCC.ledger.newCustomers`). Pass sales show in the live feed.
  Since the Payout pass this is the same figure as Money, "Payout today"
  and admin (see Payout pass).
- Seed: 60 background Pass members (`m_ps…`, separate PRNG) top Drip up to 143 member cups this month and Double Shot Gulberg to 236;
  other branches get a few. Danish Hashmi LCC 150 (code 552310), on the
  Pass with today's coffee available, for the counter demo.

## Payout pass (rate steps are the only payout model)

- `PLAN_CONFIG.rateSteps` is the only payout rule: a pack cup pays the
  branch's step for that calendar month (`select.rateStepAt`: 70% under
  200 member cups, 65% to 500, 60% above; pass sales and cups both count;
  the rate in force applies to every cup of the month) × the drink's price
  capped at the pack's band (`select.entryBand`: on the entry, else the
  plan of that cycle, else Classic), rounded per cup (`select.entryPayout`).
  Pass sales pay 0. Paid pickup orders stay separate (less the 5% fee).
  `monthPayout`, `brandMoney`, `brandToday`, `LCC.ledger.payoutFor` and
  `passPackSplit` all use it; `cafeRate` is gone from BANDS. Rules shows
  the steps; admin's Payouts has a "Rate step" column; admin's menu has no
  café-rate column.
- Retired plans: every seeded Double Shot plan and My cafés member is on a
  cup pack (Rabia, Nida, Sana, Zara, Faraz Classic 8; Iqra, Hira Classic
  16; Kamran Signature 16; Double Shot regulars Classic 8 / 16 /
  Signature 16; My cafés regulars Classic 8 or 16). Mumtaz's earlier
  months are a Classic 16 pack a month. Brand plan definitions stay in
  `data.js` only because they mark Double Shot as a chain; the code still
  reads the old types if a device sends one.
- Member app: a pass-sale undo says "Member coffee undone. Today's member
  coffee is back."; a cup undo keeps "Cup returned".
- Seed: `earlierHistory` gives most background members who came to a café
  this month one earlier coffee there, so "New customers this month" is
  about 15–25% per branch.

## Real cafés pass (overrides earlier café names, PINs and savings copy)

Prototype demo data: real Lahore cafés with menu prices from their public
menus (Nov 2026). Hours, busy patterns and tags follow the seed pattern and
are not the cafés' own; blurbs are neutral ("Specialty coffee in Gulberg.
Prototype listing."). A cup's list price at a café is its latte.

| Café | id (drink prefix) | Area | Latte | Old id it replaced |
|---|---|---|---|---|
| Drip (main demo café) | `drip` (dr-) | Gulberg | 699 | kiln |
| Artisan Coffee Roasters | `artisan` (ar-) | Gulberg | 690 | noon |
| Extraction | `extraction` (ex-) | Gulberg | 710 | new |
| Retrograde | `retrograde` (re-) | Gulberg | 750 | new |
| Zyah | `zyah` (zy-) | Gulberg | 820 | new |
| Kite | `kite` (ki-) | Liberty | 740 | slowpour |
| Third Culture | `thirdculture` (tc-) | Cantt | 630 | ember |
| Brewtique | `brewtique` (br-) | Cantt | 720 | thirdfloor |
| House Specialty Coffee | `housespecialty` (hs-) | Cantt | 595 | quiethours |
| Blank | `blank` (bl-) | DHA Phase 6 | 690 | maple |
| Luna | `luna` (lu-) | DHA Phase 6 | 680 | new |
| No Filter | `nofilter` (nf-) | DHA | 680 | grind |
| Double Shot | `doubleshot`, 7 branches | (Cantt) | 710 | unchanged |
| Slab Coffee | `slab` | DHA Phase 6 | Menu coming soon | new |
| 6.3 Coffee | `sixthree` | DHA Phase 8 | Menu coming soon | new |

- Menus (`data.js` `REAL`, built by `real()`): `-espresso`, `-capp`,
  `-latte`, `-flat` (none at Zyah and No Filter), `-spanish`, `-sig1..3`;
  bands by price (Classic up to 750, Signature to 1,000, Reserve to 1,500).
  Double Shot keeps its menu ("Kunafa" is now "Kunafa Super Frappe").
- Every seed reference to an old café moved to the café in the table (same
  members, staff names, PINs and Beans; old drink ids mapped to the new
  menus). Setup codes: DR-01, AC-01 (Artisan), EX-01, RG-01,
  ZY-01, KT-01 (Kite), TC-01, BW-01 (Brewtique), HS-01, BL-01, LN-01,
  NF-01. Owner PINs: Drip 1111, Blank 2222, Third Culture 3333, Brewtique
  4444, House Specialty 5555, Kite 6666, Artisan 7777, No Filter 8888,
  Extraction 9999, Retrograde 1212, Zyah 1313, Luna 1414 (executive PIN:
  the owner PIN repeated to six digits). Manager PINs: Drip 2468, then
  2678 … 9678, Retrograde 1278, Zyah 1378, Luna 1478.
- Slab Coffee and 6.3 Coffee are `data.js` `comingSoon`: not in the store,
  so never at the counter, in the ledger or the passport. The Cafés tab
  lists them last with "Menu coming soon" (a dashed "Soon" pin; only a
  name or area search and the area filter include them) and
  `#/app/cafes/slab` is a small page (`REG.soonDetail`).
- Perks and gatherings at real cafés are worded neutrally (no claims about
  the cafés' roasters or food).
- Member side has no savings figures (see Design): Home's Pass ring counts
  member coffees, café and brand menus show menu prices only, pins and
  cards show the latte's menu price, the plan picker shows the plain offer
  ("20% off one coffee a day" / "20% off two a day, same visit"; Plus keeps
  "A second coffee every day for Rs 300 more. Bring a friend.") and packs
  as "N cups · Any drink up to Rs 750 · Lasts 45 days". `paysBack` and the
  Home flip are gone. `passVsPack`, `tierSavings` and `quote().savings`
  stay in state.js unused by the member app.

## Static pass pass (overrides the Plans pass on Pass prices and the Pass QR)

- `PLAN_CONFIG.pass` Rs 400 (1 a day) and `PLAN_CONFIG.plus` "LCC Pass Plus"
  Rs 650 (2 a day; Rs 399 / 699 until the Accounts pass, the second at the same branch within `secondCupMinutes`
  30 of the first), tax included, `paysBack` lines. `member.plan.tier`
  "plus" (missing = "pass"); `select.passTier(member | plan | id)`. Purchase
  and pass-sale entries carry `tier`; pass sales also `cupNo` (1 | 2).
- Daily limit across all cafés: `LCC.ledger.passDay` (ledger.js, today's
  pass-sale entries); `select.passToday` delegates to it.
  `select.passStatus(memberId, branchId)`: available | second | visit
  ("Second cup is for the same visit only.") | used ("Used today at
  [café] · [time]") | ended (`renewsAt` passed) | suspended
  (`member.suspended`). counterCheck returns it as `chk.pass`.
- Member app, Pass tab for Pass members: a static card (name, LCC number,
  tier, QR of "LCC-0042", "Valid until"), today's line, "Add to Google /
  Apple Wallet" (a simulated wallet sheet, // BACKEND), no rotation or
  countdown. Packs keep the rotating QR and 6-digit code.
- Counter: a scanned static QR (camera, or a USB scanner typing "LCC-0042"
  + Enter in the field) opens the member; a typed number or name for a
  Pass member asks "Last 4 digits of their phone" (`select.phoneMatches`;
  a phone-digits search skips it). Plus: "Add their friend's cup" on the
  Done screen after cup 1 (no auto-reset while it shows).
- After every pass sale: `state.notices` (in-app alert "LCC Pass used at
  … Not you? Tap here."); "Not you?" → `actions.flagPassUse` adds to
  `state.flags` (reason "member reported") and reports the entry. No
  admin screen for flags yet.
- Seed: Danish LCC 150 (available), Ayaan Qureshi LCC 160 (Plus, first cup
  at Drip 5 min before load), Hassan Raza LCC 162 (used at Double
  Shot Gulberg this morning), Sara Malik LCC 171 (ended), Taimur Bajwa LCC
  168 (suspended). Phones end in their number (0150, 0160, …).

## Home ring (after the Payout pass)

- The Home ring is `ui.seatRing` (Three Pours rebrand; the bricks are
  gone): seats from 12 o'clock clockwise, filled in `--accent`, the rest a
  soft accent outline (`--seat-line` on `.ring--home`), so Matcha follows.
- Cup packs: one filled seat per cup left, outlined seats for cups used
  (the pack's size, up to 30); big number, "cups left" under it. Pass: one
  seat per member coffee this pass month (at least 15 places, up to 30),
  "member coffees this month" on two lines (the savings flip was removed in the Real
  cafés pass). With a pickup waiting the ring shrinks to 132px and the
  Pass caption is hidden.

## Cafés search pass (the Cafés tab)

- One screen: the Lahore schematic (`LCC.memberMap.svg`) fills the tab and
  pans (drag), zooms (pinch, wheel, double-click; arrows and +/− when the
  map has focus) by a CSS transform; it is always as wide as the screen and
  can be pulled up to half the visible area past its edges. Floating search
  bar ("Café, area or drink") and a scrolling row of toggle chips (Open now,
  Quiet now, Near me, Work-friendly, Pickup, Under Rs 750, Filters · N).
- Bottom sheet with three heights: peek (196px: handle, "N cafés in view",
  the top of the first card), half (default), full (list only; a "Map"
  pill drops back to half). Drag the grip, tap the handle (up a step; full
  goes to half) or use arrow keys on it. Reduced motion: no transitions.
- Pins: a pill with the menu price of the latte (no member price since the Real cafés pass),
  or of the drink searched for, and a busy dot; selected = primary
  background, accent border, 1.15×. Tap a pin: sheet to peek, its card
  first. Tap a card: its pin highlights and the map centres; tapping the
  selected card again opens the café detail.
- The list is the cafés of the search and filters that are in the visible
  map (under the chips, above the sheet; recomputed 300ms after the map
  stops), sorted Nearest (default), Quietest or Lowest price. Cards:
  name, area · distance, busy word + dot + "updated", hours in context
  ("Open · closes 11pm", "Closes in 40 min", "Opens 8am tomorrow"), "Latte
  Rs 700" (menu price only), up to
  2 tags, a save toggle (in memory). Busy words: Quiet now / Busy / Packed.
- Search (full screen dialog): Recent (last 3, in memory) and Try (areas,
  drinks, moods "Quiet to work" = Quiet + Work-friendly, "Open late" = Late
  night) before typing; then Cafés, Areas, Drinks with the matched letters
  marked. Area: the map flies there. Drink: filters to cafés serving it and
  prices pins and cards by it. Enter with no pick searches the text.
- Filter sheet: Area (multi), Open now, Busy (Quiet / Any), Tags
  (Work-friendly, Outdoor, Pickup, Late night), Price (Classic up to Rs
  750, Signature up to Rs 1,000; on the reference drink's counter price),
  "Clear all", and "Show N cafés" live. "Pickup" means taking pickup
  orders now (`select.pickupAvailable`), not a stored tag. Tags added in
  data.js: Outdoor (Artisan, Zyah, Third Culture, House Specialty Coffee); "Late hours" became "Late
  night". "Near me" recentres on a fake member location in Gulberg.
- State (search, filters, sort, sheet height, camera, recent, saved) is
  module-level in memory, so it survives a trip into a café and back.
  `#/app/map` opens the tab with the sheet at peek.

## Pricing: bands (Pricing pass; numbers and margins in `docs/pricing.md`)

- `data.js` `BANDS` and `PLANS` are the single source (state: `state.bands`,
  `state.tiers`). Bands by menu price before tax: Classic up to 750,
  Signature 751–1,000, Reserve 1,001–1,500; above 1,500 no band. Bands set
  what a pack covers; payouts are the rate steps (Payout pass).
- A plan covers up to a band (`select.planBand`: Explorer from the tier's
  `maxBand`, brand plans from theirs, My cafés Classic; `select.bandAt` for
  a member at a brand). Above it: "Cup + Rs X", X = price − the plan band's
  `maxPrice`, paid to the café. Payout per cup: see Payout pass. The old `economics` (`coverUpTo`,
  `payoutShare`) and `payoutPerCup` are gone; the dashboard's Rules shows
  the bands read-only.

## Plan types

- **Explorer** (tiers Starter 8 Rs 4,450, Regular 16 Rs 8,650, Enthusiast
  30 Rs 16,250, all Classic; Executive 16 Rs 11,500 up to Signature;
  Reserve 12 Rs 12,200 up to Reserve): one pool of cups for any partner
  café, at most `rules.explorerCapPerCafe` (2) at one café per plan cycle.
  Tier names stay; the type is called Explorer.
- **My cafés** (formerly Build your own): cups reserved per venue, usable
  only there, each venue with a band (`plan.bands[venueId]`, missing =
  Classic; draft in `state.builderBands`, `actions.setBuilderBand`). Price =
  sum(cups × the band's `myCafesPrice`: Rs 550 / 720 / 1,010); min 6 total,
  max 30 cups a month in total (any split across venues). A venue offers only the bands it serves
  (`select.venueBands`). Savings vs the counter: latte price for Classic
  (`cafe.price`, `cafe.latte` names the drink), else the average of the
  venue's drinks in that band (`select.venueRefPrice`).
- Venues (`select.venues`, `venueOf`, `venueName`): single cafés, and
  Double Shot as one (allocation key `doubleshot`; its purchase entries carry
  `cafeId: "doubleshot"`, redeems the serving branch, so payouts stay per
  branch). `balance().perCafe` is keyed by venue.
- Plan picker (`#/app/plan`): Explorer | My cafés. Explorer is one list in
  two groups ("Classic"; "More of the menu"), one line per tier. My cafés
  starts empty ("Pick the cafés you love. Choose cups for each."); "Add a
  café" opens a sheet (search, list) that adds 2 Classic cups; each row
  has the band control, a stepper (1–10) and Remove. One summary bar: plan,
  total (the savings line was removed in the Real cafés pass), Continue. "Add to my plan" (a quiet
  link on café pages and the Double Shot page) opens My cafés with that
  venue added.
- Both: max 2 cups per café per day (`rules.dailyLimitPerCafe`).
- Internal ids: `plan.type` is `"explorer"` (`tierId`) or `"mycafes"`
  (`allocation`), stored on each member (`member.plan`), with `member.cycle`.
- Refusal order at the counter: no cups → not reserved here (My cafés) →
  reserved cups here used up → Explorer cap here → daily limit → drink too big.
- Free cups (`reward` entries) join the Explorer pool. For My cafés they sit
  in `balance().bonus` and can be spent at any café once nothing reserved is
  left there (the redeem entry carries `bonus: true`).
- A new member has `plan: null` until they pay; selectors treat that as no
  cups and "No plan yet".
- **Brand** (`plan.type` `"brand"`, `brandId`, `planId`): legacy Double Shot
  plans, not for sale and not in the picker (held by Rabia, Kamran, Nida,
  Iqra, Hira, Faraz and the 90 Double Shot regulars), 8 cups Rs 5,600 · 15
  Rs 9,750 · 22 Rs 13,500. Cups belong to the brand, not
  a branch: one pool, any branch. A brand branch takes only its own brand's
  cups (`brand-only`); brand cups work nowhere else (`not-brand`). Explorer
  and My cafés cover the other cafés only (`select.clubCafes()`).

## Double Shot (demo partner)

- The one real brand, by name only: no logo, a neutral "DS" monogram
  (`.monogram`). Config in `data.js` `brands`: menu (drinks only; `hot` /
  `iced` prices, null if not served that way), `menuNote` ("Prices from
  Double Shot's public menu, Nov 2026. Demo only."), plans.
- Bands apply at every branch. Its plans have `maxBand` Classic, so drinks
  above Rs 750 are "Cup + Rs X" (`topUp`) on them.
- Branches are cafés with `brandId`, `branch`, `short`, `label`, `pinName`:
  Gulberg · Falcon Complex, Cantt · C Block, Model Town, DHA · Phase 6,
  DHA · Lalak Jan Chowk, Pine Avenue, DHA · Dolmen Mall. New area: Cantt.
- Brand redeem entries carry `brandId`, `drinkId`, `temp`, `price`, `topUp`.
- Ordering: the member picks a drink and taps "Use a cup"
  (`actions.placeOrder`; `member.order`, fresh for 3 hours). It syncs
  (`order` message, newest wins, in join snapshots) and shows on the Pass and
  the counter; nothing is spent until the counter redeems, which clears it.
- Club: a brand counts as one café (one passport stamp, any branch), so the
  passport has 13 stamps (Double Shot and the 12 priced cafés).
- Demo members: Rabia LCC 233 (5 of 8), Kamran LCC 311 (daily limit at
  Gulberg), Nida LCC 447 (no cups), Iqra LCC 64 (plan paused); their old
  static codes still work (341862, 905417, 274639). Explorer members can
  use Double Shot too now (any partner brand); My cafés codes are refused.
- Staff: two counter staff and a manager per branch (`cafe.staff`);
  manager PINs are the branch number then 678 (Gulberg 1678 … Dolmen 7678).
  Owner PIN 0000. Setup codes DS-GUL, DS-CAN, DS-MOD, DS-PH6, DS-LJC,
  DS-PIN, DS-DOL.
- 90 background Double Shot regulars generate the last 10 days under the
  real rules; three months of payout history per branch (amounts seeded).

## Ledger

- `state.ledger` is append-only: `{ id, type: purchase|redeem|gift|expire|reward|hold|release|cancel|undo|adjust|beans,
  memberId, cafeId|null, cups, at, cycle }`. `cups` is signed (purchase,
  reward and release +, the rest −). `hold` / `release` belong to pickup
  orders (they carry `orderId`, and `itemId` at a table; see Pickup
  orders). `beans` entries have 0 cups and carry `beans` (signed),
  `title`, `meta`: Beans spent on rewards (see Beans). Redeem entries also carry `drinkId`, `credits`,
  `firstVisit` (and `bonus` when a free cup is spent); the café's redemption
  list is read from them. Gift entries carry `giftCode` and `toName`; reward
  entries a `reason` (`passport-5`, `passport-all`, `invite`, `invited`).
- Ledger pass: `cancel` (+cups, `cancels` the hold; the member's pickup
  cancel), `adjust` (±cups, LCC admin only, `reason`, `adminId`;
  `actions.adjustCups`), `release` carries `releases`. Redeem entries carry
  `channel` (counter | pickup), and from the counter optional `mods`
  (only non-default choices), `extras` and `extrasPaid` (paid at the till;
  never in payouts). `LCC.ledger` (src/ledger.js) is how other surfaces
  read it; `select.memberByNo` takes 42, "LCC 42" or "LCC-0042".
- A month's `total` is purchases plus rewards; `left` is the sum of the
  cycle's entries.
- Balances are never stored. `select.balance`, `poolBalance`, `cafeBalance`,
  `usedHereThisCycle` and `canRedeemHere` derive everything from the entries
  of the member's current `cycle`. Write only through `appendEntries` (via
  actions), which is idempotent by id.
- A plan switch writes `expire` entries for whatever is left (per café for My
  cafés), then `purchase` entries in a new cycle. Works in both directions.
- The club is lifetime, not per cycle: `select.club` reads every redeem
  entry of the member (cups, cafés visited, cups before 9 am, cups per area).
- // BACKEND: the ledger becomes an insert-only Supabase table; balances stay
  derived (a view or query per member and cycle).

## Sync (`sync.js`, Pass 4.5)

- Per room (`?room=` in the hash). With no room, the browser reuses its last
  one (localStorage, optional) or makes a 4-digit one.
- Two transports carry the same messages: BroadcastChannel (windows on one
  computer) and Supabase Realtime Broadcast (other devices). Messages are
  de-duplicated by id; incoming ones go through `store.applyRemote`, which
  never re-sends.
- What travels: Circles (`circle`, newest `updatedAt` wins; `round`,
  answers merge per member; `ack`, add or undo, newest wins per member and entry; `privacy`,
  newest wins; all in join snapshots); tables (`group`, the whole table; drinks merge by id,
  header newest wins, sent / cancelled stay; in join snapshots); pickup orders (`pickup`, the whole order; status only moves
  forward, finished ones never change; in join snapshots); café status (`cafe:status`); ledger entries of every type
  with a plan header for members whose plan changed (`ledger`; newest
  `changedAt` wins; members who joined in this session also send their
  profile, so other devices can look them up); RSVPs (`rsvp`; newest answer
  per member wins).
- Join handshake: a new window says hello. A café window answers with
  statuses plus this session's entries, plan changes and RSVPs; other
  windows answer with their live data, if any. Snapshot entries apply
  quietly (no redeem events, toasts or success screens).
- If supabase-js can't load or connect, sync falls back to same-computer
  windows and shows "Offline, this device only".

## Pickup orders (Pass 8)

- Member app: "Order for pickup" is Home's primary button (Change plan and
  Send a gift are quiet links under it), on every café page and drink row,
  the brand menu's drink sheet ("Use a cup at the counter" is the old
  pass choice) and the map sheet. `#/app/order`: café or branch (defaults
  to the nearest one taking orders), drink, Hot / Iced, pickup time
  ("ASAP, about 10 min" or 15-minute slots until 15 min before closing,
  `select.pickupTimes`), and Use a cup or Pay the full price. A cup's
  top-up, or the full price, is paid online on `#/app/order/pay` (same
  simulated payment as plans; a wallet ending 0000 fails).
- One drink per order (the data is per order; place another for a second).
- `state.orders[id]`: `{ memberId, memberName, cafeId, brandId, drinkId,
  temp, price, credits, topUp, pay: "cup"|"paid", amount (paid online),
  payment, asap, pickupAt, status, placedAt, updatedAt, times, reason }`.
  Status: placed → preparing → ready → collected, or cancelled / rejected.
  A "ready" order still not collected at the café's closing time is closed
  as collected (`uncollected: true`; `select.closingAfter`, checked on
  every tick): the cup is used and the café is paid, no Beans.
  Pickup code and reference are derived from the id
  (`select.pickupCode`, `pickupRef`; cup orders reuse `redemptionRef` of
  their redeem entry `rd_<orderId>`).
- Cups: placing a cup order writes `hold` (−cups, `hd_<id>`); the member's
  cancel writes `cancel` (+cups, `cn_<id>`), the café's reject `release`
  (+cups, `rl_<id>`); Collected writes the release
  plus an ordinary `redeem` (with `orderId`, and `topUpOnline` when the
  top-up was paid in the app). So the counter's checks count held cups
  (`usedToday`, `usedHereThisCycle`, `cafeCupsToday`), and a collected cup
  pays out, stamps the passport and counts for the club like any other.
- Cancel: the member, while the order is placed (no time limit; writes a
  `cancel` entry). Reject: the café, before Ready, with
  "Out of stock" or "Closing soon"; the cup comes back, paid amounts are
  marked refunded. No new orders while the café is paused or closed.
- Café view Orders tab: this branch's queue, oldest first, big Start /
  Ready / Collected buttons, Reject with a reason, the till line and
  reference on every ticket; a badge counts new (placed) orders. Done
  today lists finished ones.
- Money: cup orders pay out exactly as redemptions. Paid orders and online
  top-ups: the café gets `amount × (1 − rules.orderFeeShare)` (5% LCC fee),
  when collected (`select.paidOrders`, `pickupPayout`). Payouts shows Cups
  and Paid orders separately, per branch and for all branches. Top-ups
  paid at the till stay out of the payout, as before.
- Seed: a few collected paid orders a day per café this month
  (`data.js` `orders`), so Payouts has a paid-orders figure.
- Toasts on the phone: "<café> is making your <drink>.", "Your <drink> is
  ready at <Double Shot Gulberg>." (`select.pickupPlace`), rejected (with
  the reason and the refund), collected. The café gets "New pickup order".
- // BACKEND: an orders table (Postgres Changes for the queue), holds and
  releases as ledger inserts in the same transaction, refunds through the
  payment provider.

## Club: Beans, referrals, group orders (Pass 9)

- Tone: understated. No exclamation marks; "complimentary", never "free"
  (all member-facing "free cup" copy was changed to "complimentary cup").
- The tab was already named Club (Pass 5); nothing to rename.
- Beans rules: one block in `data.js` `beans` (`launchedAt` = the 1st of
  this month; `perDrink` 10; `referral` 100; `hostPerFriend` 5;
  `groupJoinMinutes` 10; `rewards` 150 drink / 400 drinks for two / 600
  members' evening).
- Beans are derived, never stored (`select.beans`): +10 per counter
  redeem (no `orderId`), +10 per drink of a collected pickup order or
  table (cup, paid or covered), host +5 per friend at a collected table,
  +100 to both for a referral at the friend's first purchase or paid
  order. Only spends are written: a `beans` ledger entry (−cost), plus a
  `reward` entry (reason `beans`, +1 or +2 cups) so a complimentary drink
  is funded like any cup, or an RSVP for the evening. Drinks need a plan.
  Earned when collected, not when ordered (so cancelled orders earn none).
- Mumtaz starts on 130 Beans (four cups this month and Fatima's referral):
  20 to her first complimentary drink, so one more cup gets her there.
- The members' evening (`gather-members-evening`, Artisan, `inviteOnly`) is
  not listed under Gatherings; 1,500 Beans keeps a seat (synced RSVP).
- Club tab: Beans at the top (number, 2px progress line, the next reward
  in words) opening a sheet: the ladder, Redeem (two taps: Redeem, then
  "Use 500 Beans"), history. Success states show a quiet "+10 Beans"
  (pass after a counter cup, the Collected toast). The bean icon is
  `ui.icon("bean")`, in `--accent-text` (an accent use).
- Referrals: codes are first name + 3 letters from the member id
  (`select.inviteCode`, MUMTAZ-JB9), replacing MUMTAZ42. Onboarding's
  "Have an invitation code?" sets `member.invitedBy` when the member is
  created (Joined); Rewarded is derived (`select.invitations`). The old
  free-cup invite reward is gone (old `invite` reward entries still read).
  Seeded: Fatima (Double Shot regular, Rewarded) and Saad R. (no plan,
  Joined). `invitedBy` travels in the synced profile.
- Group orders ("For your Circle" on the order screen): the host picks café,
  branch and time, and optionally "I'll cover the table". `#/app/group/:id`
  is one screen for everyone: the share link (WhatsApp, copy; always the
  live site with the room), drinks so far with names, "Add your drink"
  (cup or pay online; nothing to pay when covered), and for the host
  (on the device that opened it) Send to the café (paying for covered
  drinks first) and Cancel. Joining closes after 10 minutes; the host
  sends by hand. A device whose member is the host but didn't open the
  table joins as a guest with a name (the demo's second phone). Cup drinks
  hold a cup on join (`hd_<itemId>`, `orderId` `o_<tableId>`).
- Sent tables are one pickup order (`o_<tableId>`, `pay: "group"`,
  `items[]` with `name`, `memberId|null`, `pay: cup|online|host`, `amount`).
  The café ticket shows a name on each drink, the total and "N of N paid".
  Collected writes release + redeem per cup drink; paid and covered
  amounts go to Payouts as one paid order (less the 5% fee).

## Circles (Pass 10)

- Small private groups in their own tab (moved out of Club; see "Tabs"
  below), up to `circleRules.maxMembers` (12)
  (`data.js` `circleRules`). "Start a Circle" names it (you host);
  "Add them to your circle" shares the invitation link on WhatsApp
  (`#/app/circles/:id/join`, always the live site with the room). The host
  can remove members; anyone can leave (a leaving host hands over to the
  longest-standing member; the last one out closes it).
- The mark: `ui.seatRing({ total: 12, filled: members })`, one seat per
  member slot, joined filled (accent), empty slots hairline outlines.
  Small (48px) in the Club list, large (200px, "5 of 12") on the page.
- Activity ("This week", `circleRules.activityDays` 7): drinks after the
  fact (counter cups, pickups, table drinks) as "Hira · Iced Matcha at
  Double Shot Phase 6 · 2 hr ago", new passport stamps and badges, all
  derived (`select.circleActivity`). One acknowledgement per member per
  entry (thin-line cup and a count; `state.acks[key][memberId]`); tapping
  again takes it back. Adding and undoing sync the same way (`ack` with
  `on`; the newest change per member and entry wins).
- Rounds (`state.rounds`): "Call a round" (café or branch, a time today).
  "I'll be there" / "Not this time"; who's coming. "Order together" turns
  it into a table (`LCC.appOrder.startTable`, `round.groupId`), so the
  others get "Add your drink to the table". Attending = said yes and had a
  drink there from an hour before to three hours after: +5 Beans
  (`beans.roundAttend`, derived in `select.beans`).
- This month: cafés explored together (a brand counts once), the streak
  (calendar weeks running with a round two or more came to), and "Most
  explored" by cafés, never by cups (`select.circleMonth`).
- Privacy (drawer): "Share my coffee with my Circles" (on by default) and
  "Hide which branch" (`member.privacy`, synced). No live location
  anywhere: only the café and the time, after the fact.
- Seed: The Gulberg Circle (Mumtaz hosts) with Hira, Usman, Mahnoor and
  Faraz (background members with codes-free plans and lifetime visits), a
  week of coffee, Mahnoor's fifth-café stamp and Explorer badge today, three
  past rounds a week apart (three weeks running), a round Hira called for
  later today (Double Shot Phase 6), a few acknowledgements. Faraz hides
  his branch. Mumtaz's Beans stay 130.

## Tabs (reorganised after Pass 10)

- Bottom bar: Home · Cafés · Pass · Circles · Club (five tabs). Map is a
  List | Map switch in Cafés (the busy map unchanged; pins follow the
  search and filters). Features work exactly as before.
- Circles tab (Calm pass): Your circles, then From the club, then Recent
  activity. A Circle card: name, area (where it drinks most,
  `select.circleArea`), members, one line ("Today 6:00 pm, Double Shot
  Phase 6", else "Last met Tue, Drip"), and an inline "I'll be
  there" while today's round is unanswered ("You're going" after; nothing
  after "Not this time"). Full round answers live on the Circle's page.
  From the club: the next club event as one card ("Hosted by Lahore Coffee
  Club", the members' evening included), "See all" opens a sheet. Recent
  activity: a collapsed row with a count; open shows the 5 latest, "See
  all" a sheet (7 days, deduplicated across Circles). With no Circles:
  "Coffee is better in company. Start a Circle, or ask a friend to add you
  to theirs."
- "Not this time" on a gathering you hadn't answered records a no (synced
  RSVP); on one you're going to it gives up the seat, as before.
- Club keeps the personal things: Beans, passport, member card, status,
  perks, badges, invite, Send a gift. Gatherings moved to Circles.

## Decisions

- Max 2 redemptions per café per member per day (`rules.dailyLimitPerCafe`).
- Pass codes stay valid for one extra 30s window after rotating.
- The demo member is Mumtaz Begum (initials MB), not the spec's "Ayesha".
  Her internal id stays `m_ayesha` (and the `ayesha` variable in data.js).
- Demo members for the café view (static codes): Bilal 615028 (Explorer, at
  the cap at Drip), Sana 207341 (My cafés: Drip 6, Blank 4;
  3 + 3 left), Omar 558190 (Explorer Starter, 2 left), Zara 482913 (My cafés,
  daily limit at Drip), Hamza 730215 (no cups left).
- Mumtaz: LCC 42. Explorer Regular, 11 of 16 left (Plans pass: her Double
  Shot and Explorer Starter plans merged). This cycle: Kite, Drip (8:20 am), Artisan Coffee Roasters twice (at the Explorer cap there), and Double
  Shot Phase 6 (her usual, an Iced Spanish Latte), so 1 more at Double
  Shot and at Drip. Beans 150, passport 4 of 9.
- Payout today (dashboard, Live) = today's pack cups at the month's rate
  step plus paid orders collected today, less the fee; "This month: Rs X" under it.
- 80 background regulars (mixed Explorer / My cafés) have no codes; the seed
  generates the last 10 days of their redemptions under the real rules,
  around each café's `avgDailyCups` (4–9 a day).
- PENDING business decision: `rules.reservedPayoutShare` (default 0) would
  pay cafés a share of unused reserved cups. Was computed in `cafeSummary`
  (`reservedPayout`), removed with the old café view; not computed now.
- Busy status uses the cup-level icon (`ui.cupIcon`) everywhere, in ink.
- Live sync (approved exception to "no backend"): Supabase Realtime
  Broadcast only. No tables, no database writes, nothing stored. Only the
  publishable key is in the code; never add a secret key.
- supabase-js 2.118.0 loads from jsDelivr (approved exception: it isn't on
  cdnjs), pinned with SRI.
- QR library: qrcode-generator 1.4.4 (MIT), bundled: the file is in
  `src/vendor/qrcode-generator/` with its `LICENSE.txt`, and build.sh
  inlines it (`VENDOR_JS`, the `<!-- @vendor -->` marker) with the licence
  as a comment above it, so every QR works offline. No CDN for it.
- three.js r170 (approved exception, for the 3D passport): self-hosted in
  `waitlist/vendor/three/`, inlined into index.html by build.sh as inert
  text, so no CDN. Only the Club tab's passport uses it.
- Approved exception to "all state is in memory": the Coffee / Matcha choice
  is remembered on the device in localStorage `"lcc-flavour"` (try/catch;
  if storage fails it defaults to Coffee). Light / Dark / Auto stays in
  memory.
- Approved exception to "all state is in memory" (App feel pass): the demo
  is saved on this device in localStorage `"lcc-demo"` (`src/persist.js`;
  see "App feel pass"). Nothing leaves the device.
- Plan changes apply immediately: leftover cups expire (ledger), new cups
  start fresh, renewal = one month from today.
- Wallet numbers ending in 0000 simulate a failed payment (presenter
  knowledge only, not shown on screen).
- "Add to my plan" adds the café with 2 cups (opens My cafés).
- (Removed with the landing page in the Round rebrand; kept for history.)
  Landing forms (waitlist, café partner) opened WhatsApp to 923100008242 via
  `wa.me` with the details pre-filled, then show a thank-you. Button label:
  "Send on WhatsApp". Mobile numbers must be 03XX XXXXXXX. Favourite café
  is optional; areas include "Somewhere else".
- (Removed with the landing page.) The landing teaser priced with `select.customPrice` and shares the store's
  builder; "Build your plan in the app" opens `#/app/plan` on My cafés
  with the same cups.
- (Removed with the landing page.) The café estimator was members × visits × rate (10–200, 1–8, Rs 300–700),
  showing only what the café enters.
- FAQ product answers (to confirm): unused cups don't roll over; cancel any
  time and keep cups until the month ends; billing on the day you joined.
- Pass 5 (reworked): the Rewards tab is now Club. Status (Member → Local
  30 cups → Connoisseur 100 cups and 10 different cafés, or every partner
  café while there are fewer than 10), passport, badges and perks are all
  derived from the ledger by `select.club`. Rules live in `data.js` `club`;
  the Connoisseur copy is written in `select.club` from the café count.
- Mumtaz: No. 0042, Founding Member, Local (40 cups), 4 of 9 cafés, 7 of 10
  morning cups. Three earlier months on My cafés (Drip 6, Artisan 4, Kite
  3) are seeded in the ledger. A cup at a fifth café gives a free cup.
- Ledger type `reward` (+cups, cafeId null): passport at 5 and at all cafés
  (fixed ids, so once only), Beans rewards (reason `beans`). Invites no
  longer give cups (Beans instead, Pass 9). Rewards count in the
  month's total; My cafés members spend them from `balance().bonus`
  (redeem entries carry `bonus: true`).
- Member numbers: first 500 are Founding; new members get
  `club.membersIssued + 1` (No. 0487 in the demo), since the Accounts pass
  only when they first pay for a plan (never at sign-up). Invite code = first name
  + three letters (MUMTAZ-JB9; see Pass 9).
- Club tab: the passport is the 3D passport (passport3d.js, realistic
  pass, `src/vendor/passport.js`): black leather, Cortado foil wordmark and
  mark-full (the cup itself leather), a light Stone deboss with "MEMBERSHIP PASSPORT" in Juliett
  and three ring lines for the chip, Paper pages,
  opens in 900ms, pages turn in 700ms, leans toward the mouse; reduced
  motion jumps. In Matcha it uses `MATCHA` from passport.js (the member
  card's colours: matcha foil and ring, foam deboss, matcha-green stamp
  ink, a green cast in the leather) and rebuilds on `lcc:flavour`. Without WebGL, the CSS book (Ink cover, the wordmark,
  mark-full, "Membership Passport" in Juliett Bold foil; 360ms rotateY flip, crossfade with reduced motion). Page 1 is an ID page, then 4 stamps a page from
  `select.club().passport`. Stamps are ink in `--accent-text` (an accent
  use added on request). Badges are one "Badges · X of Y" row that opens a
  sheet (Earned with dates, Still to earn with progress). Earned dates are
  replayed from redeem entries in `select.club` (`badge.earnedAt`).
  Badges added: DHA local, Familiar face (50 cups), First light (30 cups
  before 9 am).
- Club tab perks: one "Perks · N" row (the member's unlocked perks; locked
  ones are counted in its second line) that fans out a stack of ticket
  stubs (280ms, fade with reduced motion). Used / expired come from optional
  `member.perksUsed[perkId]` and `perk.expiresAt`; none are seeded.
- Gatherings (now in the Circles tab, Upcoming): next one is the second Saturday ahead (Blank, 9 am, 30 seats,
  19 taken); Founding Members and Connoisseurs RSVP before the general
  opening a week ahead. RSVPs sync (`rsvp` message, newest wins, in join
  snapshots). Members created in a session sync their profile in the plan
  header, so a café on another device can look them up.
- Gifts: Explorer from the pool (any café), My cafés from one café's cups
  (that café only). Max 3, expire in 60 days, open WhatsApp with a code.
- Presenter "Demo" menu in the switcher: "Start as a new member" and "Back
  to Mumtaz's demo" (`actions.beginNewMember` / `restoreDemo`; Mumtaz's
  data is never touched, except a free cup if her invite code is used).
- Member card (redesign, ref `docs/ref/member-card.png`): `LCC.memberCard`
  in `app-club.js`, built in code, 7:4, radius 16, no shadow in light; lifted face and shadow in dark. 22 hairline
  rings centred a little left, lit at top right and bottom left by a
  per-ring gradient; the mark (`mark.svg`, too small for the wordmark)
  top right; name and "Founding Member" (or the level) bottom left;
  `No. 0042` bottom right. Card tokens `--card-bg`, `--card-ring`,
  `--card-ink`, `--card-muted`, `--card-edge` in `base.css` (coffee
  #0B0B0B / Cortado #C8945E / Paper; Matcha #0C100D / #A6C46A / foam), the same in
  light and dark. Shown on the Club tab and the onboarding issue screen
  (no longer in the profile drawer since the Neatness pass); type scales with the card width (cqw).
  Tap (a real button over the card) turns it over, 400ms rotateY,
  crossfade with reduced motion: member since, plan, Circles, "Show your
  pass at any partner café". The old seal is gone.
- Counter after lookup: "No. 0042 · Founding Member · Local" and any perk
  claimable at that café, under the name.
- Busy level: Auto by default (`select.busyEstimate`: cups here in the last
  30 min, 0–1 quiet, 2–4 moderate, 5+ packed), or a fixed level (owner
  dashboard, Rules). Only the counter drives Auto (`actions.refreshAutoBusy`
  on redeem and tick); the status syncs to the member map with its mode.
- Pause member cups for 30 min (`cafe.pausedUntil`, synced as `cafe:pause`):
  the counter's Manager sheet or the dashboard's Rules. While paused the
  counter says "Member cups paused until 4:40 pm".
- Payouts (dashboard, Money): this month from the ledger (calendar month):
  each pack cup at the rate step (see Payout pass), plus paid orders less the 5% fee; next payout on
  the 5th; three months of seeded history per branch. CSV and PDF are
  simulated with a toast.

## Admin pass

- `#/admin` (switcher: Admin). Cafés: a partner's branches, staff, setup
  codes, menu (prices, size, band, the LCC in-plan switch,
  `actions.setInPlan`), and resetting the owner's and each branch's
  executive PIN (`actions.resetExecPin`; a single café has one; the new
  PIN shows once). Members: search by number or name (always with the
  number), plans and cups left, the full ledger, "Adjust cups" (an
  `adjust` entry, reason required, via `LCC.ledger.adjust`). Ledger: every
  entry, filtered by partner, branch, member, type, staff and dates.
  Payouts: per branch and partner per month (this month and three back)
  with a total, from `select.monthPayout` (the same sums as brandMoney and
  `LCC.ledger.payoutFor`); months with a payout record show what was paid.
  "Mark paid" (`actions.markPayoutPaid`) adds a record to
  `state.partner[branchId].payouts`; #/partner lists it under Paid out and
  shows "This month: Paid". Records and executive PINs travel in the
  brand's settings message (`brand`), so other devices see them.
- "My cups" in the member app (Profile → My cups): see `app-history.js`.
  Collected pickups show once (the redeem), held cups only while the order
  is open, undone cups struck through, paid pickups as money.
- Pickup confirmation (`#/app/order/done/:id`): after placing (cup or
  paid), the order card, "Tell the counter your number: LCC 42", and
  "Confirmation sent to 0300-12xx… by SMS and email" (`select.maskedPhone`;
  `// BACKEND: send email/SMS` in `placePickup`). Tables still use a toast.

## Café pass (after the Ledger pass)

- Counter header: "At counter: Bilal", Switch staff (the names screen,
  with a way back), and a small "Executive" link: a branch or brand-owner
  PIN (another branch's is refused) opens #/partner on the same device
  (`LCC.partnerSession.openFromCounter`). It locks after 5 minutes idle, on
  Lock, or when leaving #/partner, and goes back to `#/cafe/<branch>`.
- No money at the counter: no Rs amounts, rates, payouts or totals
  anywhere in `#/cafe`, except a Pass member's prices (Café pass 2). Top-ups say "Cup + top-up · pay at counter"; the
  Done screen says what to collect ("the top-up, extra shot") without
  amounts. Tabs: Counter · Orders · Today (`select.counterToday`: cups
  served and pickups, time, member, drink, staff; a collected pickup
  records the signed-in staff member as `order.collectedBy` and on its
  redeem entry's `staffId`) · Members (manager PIN).
- Pickups: tickets and the member card show the steps placed → preparing
  → ready → collected ("Start preparing", "Mark ready", "Collected"). A
  member's waiting pickup sits at the top of their card when looked up
  (and "pickup waiting" in the search result).

## Café side (Pass 11)

- Every partner is a brand with branches (`data.js` `brands`; a branch is a
  café with `brandId`). A single café is a brand with one branch, same id
  (`kiln`). Brand: menu (hot / iced; single cafés have 4–6
  drinks: espresso, cappuccino, latte, flat white (where listed), Spanish
  latte and three signatures, from public menus), `plans`, `rules` (`perMemberPerDay`, `branchCupsPerDay`),
  `ownerPin`, `account`. Branch: pin, hours, busy level, `staff` (`staff` or
  `manager` with `pin`), `setupCode`, `pausedUntil`. `cafe.chainId` is set
  only when the brand sells its own plans (Double Shot): the member app
  shows chains as a brand page and branch picker (`select.brandOf`);
  `select.brandFor` is any branch's brand. Single cafés' drinks come from
  their brand menu (one cup each; above the plan's band it's "Cup + Rs X").
- Owner PINs: Double Shot 0000, Drip 1111 (others: see "Real cafés pass").
  Executive PINs (6 digits, `select.execRole`): the brand owner's
  (`brand.executive.pin`) sees every branch with per-branch totals; each
  branch has its own (`cafe.executivePin`) that sees that branch only.
  Double Shot owner 000000, branches 111111 (Gulberg) … 777777 (Dolmen);
  single cafés have one PIN for both: the owner PIN's digit six times
  (Drip 111111 … No Filter 888888, Extraction 999999, Retrograde 121212,
  Zyah 131313, Luna 141414). New branches get a random
  one. Only these open #/partner; the 4-digit manager PINs (and the old
  owner PINs) unlock the counter's Manager tools only. Cashier PINs (`staff.pin`, 4 digits, everyone has
  one; asked when tapping a name at the counter, `actions.startShift(id,
  pin)`): the branch digit then 101 / 202 (Double Shot Gulberg 1101 / 1202
  … Dolmen 7101 / 7202; Drip 1101 / 1202, Blank 2101 / 2202 …);
  managers start a shift with their manager PIN.
- Menus (Ledger pass): every brand menu item has `size` and `inPlan` (in a
  band, so up to Rs 1,500; every seeded drink is). Brands have free `mods`
  (sugar, milk regular / oat / almond, ice for iced drinks) and paid
  `extras` (extra shot, larger size, counter prices per brand; see
  `EXTRAS` in data.js). The counter shows them after the drink (Café
  pass). Drinks with `inPlan: false` (Double Shot Espresso Protein Shake;
  the real cafés' menus have none) are kept out of LCC
  plans: greyed "Not in plan" at the counter, refused by `counterRedeem`
  and for a cup in `pickupQuote` (paying the full price still works).
  Manager PINs and setup codes: see "Real cafés pass".
- Members: `memberNo` is club-wide and unique ("LCC 42", `fmt.lcc`); every
  member has initials, a phone and a number (`data.js` numbers the rest).
  Plans: `member.plan` plus `member.extraPlans` (`{ plan, cycle,
  cycleStartedAt, renewsAt }`); `select.plansOf` gives each plan's balance
  from its own cycle. A brand plan works at every branch; Explorer at any
  partner brand (at most 2 a cycle per brand); the balance is the plan's.
  Pickup orders and the Home ring still use the first plan only.
- `select.counterCheck(memberId, branchId)` picks the plan (this brand's
  plan, then Explorer, then My cafés reserved here, then complimentary)
  and refuses in plain words: "Member cups paused until …", "No plan
  yet", "Not on a plan here", "Plan paused", "Explorer limit reached
  here", "No cups left", "Daily limit reached at this branch", "Member
  cups used up for today". `select.counterSearch`: any exact number; partial
  numbers, the last 4 digits of a phone and names only find Your members
  (and Explorer members by number), never the whole club.
- Redemption (`actions.counterRedeem`): a `redeem` entry with `brandId`,
  `branchId` (= `cafeId`), `staffId`, `drinkId`, `temp`, `price`, `topUp`,
  `method` (number | scan | code), `planType`, `ref` ("DS-7K2Q",
  `select.redemptionRef`: the brand monogram and four letters) and the
  plan's `cycle`. Undo (`actions.undoRedemption`, 2 minutes,
  `rules.undoMinutes`; only the cashier who served it, so the counter lists
  only that cashier's cups) appends an `undo` entry (+cups, `undoes`) and flags
  the redemption `undone`; undone redemptions don't count anywhere
  (`isRedeem`), and the member sees "Cup returned". "Not you? Report"
  (`actions.reportRedemption`) sets `state.reports[entryId]` and flags the
  entry `reported`; the owner sees it live.
- The counter (`#/cafe`): set up once with a setup code (in memory: a
  reload asks again; the presenter's Counter menu goes straight to
  `#/cafe/<branchId>`). Then locked to that branch until a manager or the
  owner moves it (Manager sheet, PIN; unlocks for 10 minutes). Tap a name to
  start a shift. The field takes a number from the keypad (results from
  the first digit), switches to names when letters are typed, or a 6-digit
  code. "Scan pass" shows only where `BarcodeDetector` reads QR codes. The
  member card preselects the drink chosen in the app, else their usual
  (`select.usualDrink`), and shows only drinks available today. Done resets
  after 5 s (`rules.counterResetSeconds`); the last cups keep an Undo with
  a countdown. Keys are 64px; portrait is one column with the keypad under
  the thumb, wide or landscape is two columns.
- The member app: the Pass (Calm pass) shows the chosen drink in one
  compact row (café, drink, band), the QR on a cream square, the code with
  a small countdown, then a quiet stack: name (photo if any; "Add a photo"
  while there isn't one; `actions.setMemberPhoto`, a 160px JPEG, synced as
  `profile`), plan and cups left, "LCC 42 · Card LCC-0042", "Also:" only
  with a second plan, and "Cups by café" behind a disclosure. After every counter cup an alert: "1 cup used at
  Double Shot Gulberg · 4:12 pm · Iced Spanish Latte" with "That was me" and
  "Not you? Report". `ui.avatar` draws a photo or initials.
- Owner dashboard (`#/partner`, owner or manager PIN; managers see their
  branch only): Live (`select.liveFeed`, `brandToday`), Menu (prices via
  `actions.setMenuPrice`, from tomorrow, `brand.priceChanges`; "Available
  today" via `actions.setAvailable`, `state.availability`, back on at
  midnight), Rules (`setEconomics`, `setBrandRules`, pause, busy level,
  hours), Money (`select.brandMoney`), Insights (`select.insights`: new
  faces = cups by members whose first cup at the brand was this month;
  returning = first came before this month), Members (`select.yourMembers`:
  this brand's plan, My cafés cups reserved here, Explorer members who've
  redeemed here), Branches (`addBranch`, `renameBranch`, `addStaff`,
  `removeStaff`, `setStaffPin`, `newSetupCode`).
- Sync: new messages `report`, `profile`, `menu` (availability), `brand`
  (the brand's settings and branches, newest `configAt` wins), all in join
  snapshots. `store.scopeOf` puts the brand on the envelope; a counter or
  dashboard (`LCC.partnerScope`) drops other brands' scoped messages.
- Seed: background members have surnames, phones and earlier visits (35 to
  80 days ago, a separate PRNG) so new faces and returning members read
  true; seeded redemptions carry a staff member and method derived from
  the entry id.
