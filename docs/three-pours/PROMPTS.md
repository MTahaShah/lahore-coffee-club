# Three prompts, one at a time

Paste prompt 1 into Claude Code. Look at the result, then paste prompt 2, then prompt 3. Run them from `~/Projects/lahore-coffee-club`.

---

## Prompt 1: main branch and the new brand

```
Rebrand pass: The Round becomes Three Pours. Brand and shared pieces only. Do not change any screen's layout in this pass.

FIRST, GIT
1. Run git status. The only untracked files should be docs/three-pours/. If anything else is uncommitted, stop and tell me.
2. We are on demo/extraction. main is 9 commits behind it with nothing of its own. Run:
   git tag before-three-pours main
   git checkout main
   git merge --ff-only demo/extraction
   If the merge is not a clean fast-forward, stop and tell me. Never force.
3. Work on main from here. Do not push.

READ
docs/three-pours/DESIGN.md in full, then the Design, Build and preview, src/ layout and Loading screen sections of CLAUDE.md. Where DESIGN.md and CLAUDE.md or docs/BRAND.md disagree about the look, DESIGN.md wins. Product rules, ledger logic and demo data do not change.

DO
1. Logos: copy docs/three-pours/logos/ files into src/logos/ (mark.svg, mark-full.svg, wordmark.svg, mark-animated.svg and the app icon, apple-touch and favicon PNGs, same names as today). Copy og.png to the repo root. Delete src/logos/ring.svg once nothing uses it. Never redraw the logo.
2. Fonts: copy Juliett-Regular.ttf, Juliett-Bold.ttf and Juliett-License.txt into src/fonts/. Remove Versailles. In build.sh update FONT_FILES and make inline_fonts use font/ttf for .ttf files. In src/base.css add the two @font-face rules (400 and 700), point --font-display at Juliett with Montserrat as the fallback, and set --track-display to 0.02em. Fix every place that sized or tracked text for Versailles (base.css, app.css, club.css, kit.js) using the type table in DESIGN.md.
3. Tokens in src/base.css and the splash styles in src/index.template.html: add --logo-base and --logo-cream, remove --logo-side and --logo-top. Do this for all four looks: Coffee light, Coffee dark, Matcha light, Matcha dark, using the Matcha table in DESIGN.md. The new ui pieces read tokens only, never a fixed accent colour.
4. build.sh: update LOGO_FILES, and the "The Round" strings in the cafe.html step and its checks.
5. src/ui.js: remove brickRing, logoRing, logoRingSize and readLogoBricks. Add pourTimer, pourLoader, seatRing and cupMonth as described in "The bricks are gone". Then move every caller: app.js, app-circles.js, app-gatherings.js, app-offer.js, app-order.js, app-plan.js, app-welcome.js, app-explore.js, ticket-image.js (its canvas version of the ring too) and the matching CSS in app.css, base.css, club.css and explore.css. Update ui.logo's label and fallback text.
6. Names: every visible "The Round" becomes the matching Three Pours name from DESIGN.md, including PLAN_CONFIG names in data.js, both manifests, page titles, meta tags, the wallet pass text, printed statements and the saved ticket's file name (three-pours-ticket-...). Internal LCC names stay.
7. Loading screen: the new mark-animated.svg, green when Matcha is on in the member app, as today. The cup fades in, then the three pours one after another (scale 0.6 to 1, 300ms each, 200ms apart), then the ring lines. Keep every timing limit, the tap to skip and the reduced-motion rule from CLAUDE.md.
8. 3D passport: in src/vendor/passport.js and passport3d.js swap the name, the ring drawing and the display font. Same shape and motion.
9. src/kit.js: show the new logo files, Juliett sizes and the four new ui pieces, each in Coffee and Matcha side by side, so I can check them on one page.
10. sw.js: bump CACHE_VERSION.
11. Docs: rewrite docs/BRAND.md from DESIGN.md. In CLAUDE.md update the title, Design, Loading screen and src/ layout sections, and add this pass to the pass plan. Remove brick and Versailles rules that no longer apply.

DO NOT TOUCH
waitlist/ and deploy/ (the live site), brand/ (keep as the old archive), state.js and ledger.js logic, demo data other than names.

CHECK
Run ./build.sh. Search src/, the manifests and build.sh for "The Round", "Versailles" and "brick" (any letter case) and list anything left, with the reason. Open #/kit, #/app, #/app/pass, #/app/circles and a ticket in Coffee and Matcha, light and dark. Open #/cafe, #/partner and #/admin in light and dark, and confirm they stay Cortado even when the member app is in Matcha. Check the console for errors.

THEN STOP. Tell me in plain language what changed, what you skipped and why, and how to preview it on my Mac and my phone. Do not start the next pass.

Commit on main, do not push:
"Three Pours rebrand: name, logo, Juliett, ring pieces replace the bricks"
```

---

## Prompt 2: the member app

```
Member app pass: make the member app match the Three Pours screens. Work on main. Do not push.

READ
docs/three-pours/DESIGN.md, then look at docs/three-pours/screens/0-welcome.png to 6-profile.png, and the Matcha versions in docs/three-pours/screens/matcha/. For exact sizes read the matching files in docs/three-pours/screens/source/ (markup only, do not copy their runtime). Then read the Accounts, Explore, Gathering ticket, Static pass and Profile page sections of CLAUDE.md. The pictures decide the look, CLAUDE.md decides the behaviour. Keep the repo's demo data.

BUILD
1. Welcome (app-welcome.js, explore.css): mark-full.svg, THREE POURS, "Stay for the third.", Continue with phone number, Look around first. Phone, code and name steps keep their flow in the new type and buttons.
2. Explore (app-explore.js, explore.css): "Salam, [first name]" with the avatar and a search icon button that opens the existing search sheet. The Ink "Today's coffee" card with mark.svg, reading the real pass state (ready, used today, or Get the Pass for a free account), linking to the Pass. Gatherings: the category chips, then a sideways row of cards with a date tile, title, time and place, price, seats left. Then Cafés near you: up to three rows with busy status and "All cafés and the map". Keep the frameless layout from 744px, restyled to match.
3. Pictures: where a gathering or café has no photo, use the drawings from the source files (tote bag, book and cup, skyline, café front) by type instead of the "Photo coming soon" block.
4. Gathering (app-gatherings.js): picture on top with the content sheet rising over it, the three-row facts card, refund line, and a fixed bottom bar with the price and Book a seat. Booking opens a bottom sheet: seats (1 or 2 if the seats and the rules allow it), JazzCash, Easypaisa or card, then Pay. Free accounts still see "Get the Pass to book".
5. Tickets (app-gatherings.js, ticket-image.js): Coming up and Past, and the paper ticket with the tear line, big date and time, QR and name. The saved image must match. Wallet buttons keep today's behaviour.
6. Café and brand pages (app-cafes.js, app-brand.js): picture, sheet, busy status with "updated", and Menu, Gatherings, About. Menu prices only, with the café's own offer as one line above. Show my Pass at the bottom.
7. Pass (app.js): Ink screen, name and number, the QR on Paper inside ui.pourTimer. Each ring lasts ten seconds, the outer one empties first; at zero they refill and the QR redraws. The QR holds the member code plus a changing two-digit ending, for example LCC-0042-17. Make the counter's scanner and memberByNo accept that ending and ignore it, and still accept the old form. Mark it "// BACKEND: signed 30-second token". Under it: today's coffee, and coffees this month from the ledger. Remove the wallet links from this screen. Cup pack members keep Redeem and their own code.
8. Profile (app.js): name, number, photo; "Your [month]" with ui.cupMonth from the ledger, where tapping a day shows the café and drink; Your cafés with counts; then the settings card. Everything reachable from Profile today stays reachable (Plan, My cups, Pickup orders, Cafés, Circles, Club, Privacy, Appearance, Help).
9. Matcha mode: build every screen above in both flavours, following the Matcha section of DESIGN.md and its pictures. Check the Pass rings, calendar cups, mark, active tab, focus outlines and the saved ticket image. Matcha drinks still come first on menus. The switch stays in Profile, Appearance, and changes everything at once without a reload.
10. Give the pages behind these (Circles, Club, plan, payment, pickup) the same titles, cards and buttons. Do not redesign them.

RULES
No savings figures or member prices for members. Never write 20% as fixed text; read the café's offer. Tap targets 44px or more, visible focus, reduced motion respected. No fixed accent colours in the CSS or JS: tokens only. Do not change ledger logic, waitlist/ or deploy/.

CHECK
./build.sh, then walk through: new sign-up, free account (Sana), booking to ticket, Pass at zero seconds, scanning the Pass at #/cafe, Profile calendar. At 360, 390 and 1440 wide. Look at every screen in all four looks: Coffee light, Coffee dark, Matcha light, Matcha dark. Switch flavour while on the Pass and on Profile. No leftover Cortado in Matcha except inside drawings, no sideways scroll, no console errors.

THEN STOP. Update CLAUDE.md for this pass. Tell me in plain language what changed, what you skipped and why, and how to preview it.

Commit on main, do not push:
"Three Pours member app: Explore, gatherings, tickets, Pass timer, Profile calendar"
```

---

## Prompt 3: counter, business and admin

```
Dashboards pass: make the counter, the owner's dashboard and admin match the Three Pours screens. Work on main. Do not push.

READ
docs/three-pours/DESIGN.md, then docs/three-pours/screens/7-counter.png, 8-business.png and 9-admin.png and their source files. Then read the Community-first Extraction, Café pass 2, Payout, Admin, Café pass and Café side sections of CLAUDE.md. The pictures decide the look, CLAUDE.md decides the behaviour and the numbers. Use the repo's demo data and real selectors, never typed-in figures.

BUILD
1. Counter (cafe.js, cafe.css): header with mark.svg, branch name, the busy control (Quiet, Moderate, Packed, and Auto if it exists today) and the cashier's name to switch or lock. Left: member card, large drink tiles, extras. Right: the charge panel (list price, member price, extras, total) and Served today. After Apply member price: "Ring it up as Three Pours, X% off" with the café's own percent, the amount, Next member, and Undo with its two-minute countdown. Orders, Gathering check-in, Today and Members stay, in the same style. No payouts, rates or totals for cashiers.
2. Business (partner.js, partner.css): left sidebar on a Stone background with a rounded Paper panel for the content. Map today's sections onto it: Live becomes Overview; keep Menu, Rules, Money, Insights, Members and Branches. Overview top to bottom: "[Month] so far"; the Ink "We owe you" card with member cups, new customers and discount given beside it; member cups by day as bars, Pass in Ink and gatherings in grey, readable by hover, tap and keyboard; latest member cups; and at the side the next gathering with seats booked and the café's member offer with its edit button. "We owe you" must equal the figure in Money. Keep the rate-step progress and pack payout, below these.
3. Admin (admin.js, admin.css): the same sidebar. Cafés as a table with offer, status, cups this month and what we owe, with filters. Choosing a café opens its panel beside the table: discount, which drinks, which hours, "Members will read" with the exact line, Save offer. Pausing asks first, naming the café. Today's branch, staff, menu and PIN tools stay reachable from the panel. Find a café opens a search box. If a status or saved field does not exist yet, add it to the in-memory state only and mark it // BACKEND. Members, Ledger and Payouts take the new style with the same functions.
4. Under 900px the sidebar becomes a menu button, tables become cards, and the panel opens as a sheet.

RULES
These three always stay Cortado, whatever flavour the member app is in. Destructive actions name what they affect. Status is never shown by colour alone. Do not change ledger or payout sums, waitlist/ or deploy/.

CHECK
./build.sh, then: scan Danish, apply the price, undo it, check the same cup in Business and Admin; change an offer in Admin and see it in the member app and at the counter; pause and restore a café. At 390, 1024 and 1440 wide, light and dark. No console errors.

THEN STOP. Update CLAUDE.md for this pass. Tell me in plain language what changed, what you skipped and why, and how to preview it.

Commit on main, do not push:
"Three Pours dashboards: counter, business overview, admin cafés and offers"
```
