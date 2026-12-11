# Wallet passes: what it takes to go live

The gathering ticket can already be saved as an image. "Add to Apple
Wallet" and "Add to Google Wallet" are wired up but switched off: while
`WALLET_ENABLED` is `false` (top of `src/wallet/ticket-pass.js`), tapping
either badge shows "Wallet passes are coming soon. Save the image for now."

Both wallets only accept passes that **we sign on a server** with secret
keys. That's why they wait for a backend. This page is the checklist.

**Rule for everything below: keys, certificates and service-account files
never go in this repo.** They live in the hosting provider's secret
settings (for Vercel: Project → Settings → Environment Variables). The
repo's `.gitignore` refuses the usual file types as a safety net.

---

## What's already built

- `src/wallet/ticket-pass.js` builds one ticket object from a booking and
  turns it into:
  - `toAppleWalletPassJson()`: Apple's `pass.json` (event ticket, QR code,
    Ink and Paper colours, the accent for labels, the start time as
    `relevantDate`, the café's location).
  - `toGoogleWalletEventTicketObject()` and
    `toGoogleWalletEventTicketClass()`: Google's ticket and its event.
  - The file runs in the browser and in Node, so the server can use the
    very same code.
- The buttons call `addToAppleWallet()` / `addToGoogleWallet()`. When
  switched on, they send `{ ticketId }` to `/api/wallet/apple` or
  `/api/wallet/google` and open the link the server sends back.
- Badge artwork goes in `src/logos/wallet/` (placeholders for now; see
  step 0).

---

## Step 0. Put in the official badges (both wallets)

The two files in `src/logos/wallet/` are placeholders. Replace each one
with the official SVG, unchanged (don't redraw, recolour or crop):

- **Apple:** "Add to Apple Wallet" badge, from Apple's *Add to Apple
  Wallet Guidelines*:
  https://developer.apple.com/wallet/add-to-apple-wallet-guidelines/
  Use the English (UK or US) black badge, saved as
  `src/logos/wallet/add-to-apple-wallet.svg`.
- **Google:** "Add to Google Wallet" button, from the *Google Wallet brand
  guidelines* (event tickets):
  https://developers.google.com/wallet/tickets/events/resources/brand-guidelines
  Use the English (UK) primary button, saved as
  `src/logos/wallet/add-to-google-wallet.svg`.

Then run `./build.sh`. The badges show at 48px tall; check both
guidelines' minimum size and clear space.

---

## Apple Wallet

### 1. Get an Apple developer account
Join the Apple Developer Program (paid, yearly) in the company's name, at
https://developer.apple.com/programs/. Note the **Team ID** (Membership
page).

### 2. Create a Pass Type ID
Certificates, Identifiers & Profiles → Identifiers → **Pass Type IDs** →
add one, for example `pass.com.<yourdomain>.theround.gathering`.

### 3. Make the signing certificate
1. On a Mac, Keychain Access → Certificate Assistant → *Request a
   Certificate from a Certificate Authority* (saved to disk).
2. In the Pass Type ID, *Create Certificate*, upload that request,
   download the `.cer`.
3. Double-click it, then export it from Keychain as a `.p12` with a
   password.
4. Download Apple's **WWDR intermediate certificate (G4)** from
   https://www.apple.com/certificateauthority/.
5. Put the `.p12` (or its certificate and key as PEM), its password and
   the WWDR certificate into the server's secret settings. Delete the
   local copies from shared folders. **Not in the repo.**

### 4. Pass images
Apple needs small PNGs inside every pass: `icon.png` (29×29, with @2x and
@3x) and `logo.png` (up to 160×50, with @2x and @3x). Make them from
`brand/` (the mark on Ink). These can live in the server code; they
aren't secret.

### 5. Build the endpoint `/api/wallet/apple`
On each request:
1. Check the person is signed in and owns `ticketId`.
2. Load the booking from the database and build the ticket with
   `buildTicket()` from `src/wallet/ticket-pass.js`, then
   `toAppleWalletPassJson()`. Fill `passTypeIdentifier` and
   `teamIdentifier` from the environment. **Never use pass data sent by
   the phone.**
3. Sign it into a `.pkpass`: the pass folder (pass.json and images), a
   `manifest.json` of file hashes, and a signature made with the
   certificate. A library does this, for example `passkit-generator` for
   Node.
4. Answer with `{ url }` pointing at the `.pkpass` download. Serve it with
   `Content-Type: application/vnd.apple.pkpass`. Safari on iPhone opens it
   straight into Wallet.

### 6. Optional, later: updating passes
If a gathering's time changes, Apple can refresh passes already in
Wallet. That needs a small web service (`webServiceURL` and
`authenticationToken` in the pass) and push notifications. Not needed for
launch.

---

## Google Wallet

### 1. Open a Google Wallet issuer account
At the Google Pay & Wallet Console,
https://pay.google.com/business/console, create the business profile and
the Google Wallet API issuer. Note the **Issuer ID**.

### 2. Google Cloud project and service account
1. In Google Cloud, create a project and enable the **Google Wallet API**.
2. Create a **service account** and a JSON key for it. That JSON file is
   the secret: it goes into the server's secret settings, **not the
   repo**.
3. Back in the Pay & Wallet Console, add the service account's email as a
   user with access to the issuer.

### 3. Build the endpoint `/api/wallet/google`
On each request:
1. Check the person is signed in and owns `ticketId`.
2. Build the ticket from the database with `buildTicket()`. Make sure the
   event exists: create or update its class with
   `toGoogleWalletEventTicketClass()` through the Wallet API (one class per
   gathering). Fill `issuerId` from the environment.
3. Make the ticket with `toGoogleWalletEventTicketObject()`.
4. Sign a JWT with the service account key: `iss` the service account
   email, `aud` "google", `typ` "savetowallet", and
   `payload.eventTicketObjects` holding the ticket.
5. Answer with `{ saveUrl: "https://pay.google.com/gp/v/save/<the JWT>" }`.
   The phone opens it and Google Wallet offers to save the ticket.

### 4. Get approved
Passes work for test accounts right away ("demo mode"). For everyone else,
request publishing access in the Pay & Wallet Console. Google reviews the
brand and the pass first.

---

## Switching it on

1. Replace the two badge placeholders (step 0).
2. Replace the approximate area coordinates in `AREA_GEO`
   (`src/wallet/ticket-pass.js`) with each café's real latitude and
   longitude. Better still, store them with each café in the database.
3. Deploy both endpoints, with their secrets in the host's settings.
4. Set `WALLET_ENABLED = true` in `src/wallet/ticket-pass.js`, run
   `./build.sh` and deploy.
5. Test on a real iPhone (Safari) and a real Android phone (Chrome): add a
   ticket, check the QR scans at the counter (`LCC-TKT:<ticket id>`), and
   check the date, time and café.

## Which badge shows where

- iPhone, iPad and Mac Safari: Apple only.
- Android: Google only.
- Other desktop browsers: both.

(`walletPlatforms()` in `src/wallet/ticket-pass.js`.)
