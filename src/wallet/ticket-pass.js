/* =====================================================================
   Three Pours — src/wallet/ticket-pass.js
   A gathering ticket as wallet pass data. One plain ticket object is
   built from the booking, then shaped for each wallet:

     buildTicket(fields)                    -> the ticket object
     toAppleWalletPassJson(ticket)          -> pass.json (eventTicket)
     toGoogleWalletEventTicketObject(ticket) -> EventTicketObject JSON
     toGoogleWalletEventTicketClass(ticket)  -> its EventTicketClass JSON
     addToAppleWallet(ticket, opts)  /  addToGoogleWallet(ticket, opts)

   Wallet passes must be signed on a server (Apple: a .pkpass signed with
   the Pass Type ID certificate; Google: a JWT signed with a service
   account key). Nothing secret lives here or anywhere in this repo: the
   identifiers below are placeholders the server replaces from its own
   environment. While WALLET_ENABLED is false the buttons only call
   opts.onDisabled() (the app shows a "coming soon" sheet).
   See docs/wallet-setup.md.

   No DOM and no LCC store in the builders, so a server can run this file
   as is (module.exports at the bottom).
   ===================================================================== */
(function (root) {
  "use strict";

  /** Off until the server endpoints exist (docs/wallet-setup.md). */
  const WALLET_ENABLED = false;

  const WALLET_CONFIG = {
    enabled: WALLET_ENABLED,
    // BACKEND: these endpoints build the ticket again from its id (never
    // trust pass JSON sent by a phone), sign it, and answer with a link.
    appleEndpoint: "/api/wallet/apple",
    googleEndpoint: "/api/wallet/google",
    // Placeholders only. The server sets the real values from its environment.
    apple: {
      passTypeIdentifier: "pass.REPLACE_ME.theround.gathering",
      teamIdentifier: "REPLACE_TEAM_ID",
      organizationName: "Three Pours",
    },
    google: {
      issuerId: "REPLACE_ISSUER_ID",
      issuerName: "Three Pours",
    },
  };

  const COLOURS = {
    ink: "#0B0B0B",
    paper: "#FAF8F4",
    coffee: "#C8945E",  // Cortado, the dark-mode accent
    matcha: "#A6C46A",  // Matcha, the dark-mode accent
  };
  const TIME_ZONE = "Asia/Karachi";

  // DEMO: approximate area centres in Lahore, so the pass can carry a
  // location. Replace with each café's own coordinates before launch.
  const AREA_GEO = {
    gulberg: [31.5204, 74.3487],
    liberty: [31.5106, 74.3446],
    fortress: [31.5320, 74.3650],
    dha: [31.4740, 74.4050],
    "model-town": [31.4835, 74.3256],
    "johar-town": [31.4697, 74.2728],
    cantt: [31.5290, 74.3900],
  };

  const rgb = (hex) => {
    const n = parseInt(hex.replace("#", ""), 16);
    return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
  };
  /** ISO 8601 with the Lahore offset (+05:00), as both wallets want. */
  const isoLahore = (ms) => new Date(ms + 5 * 3600 * 1000).toISOString().replace(/\.\d{3}Z$/, "+05:00");
  const dateLabel = (ms) => new Date(ms).toLocaleDateString("en-GB", { timeZone: TIME_ZONE, weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const timeLabel = (ms) => new Date(ms).toLocaleTimeString("en-US", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" }).toLowerCase();

  /**
   * One ticket object from the booking. Plain values only, so the server
   * can build the same object from its own records.
   * fields: { ticketId, ref, barcode, gatheringId, title, typeLabel,
   *           venue, address, areaId, startsAt (ms), endsAt (ms),
   *           seat, holderName, memberNo, flavour: "coffee" | "matcha" }
   */
  function buildTicket(f) {
    const geo = AREA_GEO[f.areaId] || AREA_GEO.gulberg;
    return {
      id: f.ticketId,
      ref: f.ref,
      barcode: f.barcode,                    // what the QR says: "LCC-TKT:<id>"
      gatheringId: f.gatheringId,
      title: f.title,
      typeLabel: f.typeLabel || "Gathering",
      venue: f.venue,
      address: f.address || "",
      location: { latitude: geo[0], longitude: geo[1], approximate: true },
      startsAt: f.startsAt,
      endsAt: f.endsAt || f.startsAt + 90 * 60 * 1000,
      startsAtIso: isoLahore(f.startsAt),
      endsAtIso: isoLahore(f.endsAt || f.startsAt + 90 * 60 * 1000),
      dateLabel: dateLabel(f.startsAt),
      timeLabel: timeLabel(f.startsAt),
      seat: String(f.seat),
      holderName: f.holderName,
      memberNo: f.memberNo,
      accent: f.flavour === "matcha" ? COLOURS.matcha : COLOURS.coffee,
    };
  }

  /** Apple Wallet pass.json, eventTicket style. The server adds the images
      (icon, logo) and signs it into a .pkpass. */
  function toAppleWalletPassJson(t) {
    const A = WALLET_CONFIG.apple;
    return {
      formatVersion: 1,
      passTypeIdentifier: A.passTypeIdentifier,
      teamIdentifier: A.teamIdentifier,
      organizationName: A.organizationName,
      serialNumber: t.id,
      description: `Three Pours gathering ticket: ${t.title}`,
      foregroundColor: rgb(COLOURS.paper),
      backgroundColor: rgb(COLOURS.ink),
      labelColor: rgb(t.accent),
      relevantDate: t.startsAtIso,
      expirationDate: t.endsAtIso,
      locations: [{ latitude: t.location.latitude, longitude: t.location.longitude, relevantText: `${t.title} at ${t.venue}` }],
      barcodes: [{ format: "PKBarcodeFormatQR", message: t.barcode, messageEncoding: "iso-8859-1", altText: t.ref }],
      semantics: {
        eventType: "PKEventTypeGeneric",
        eventName: t.title,
        venueName: t.venue,
        venueLocation: { latitude: t.location.latitude, longitude: t.location.longitude },
        eventStartDate: t.startsAtIso,
        eventEndDate: t.endsAtIso,
      },
      eventTicket: {
        primaryFields: [{ key: "gathering", label: "GATHERING", value: t.title }],
        secondaryFields: [
          { key: "cafe", label: "CAFÉ", value: t.venue },
          { key: "date", label: "DATE", value: t.startsAtIso, dateStyle: "PKDateStyleMedium", timeStyle: "PKDateStyleNone" },
        ],
        auxiliaryFields: [
          { key: "time", label: "TIME", value: t.startsAtIso, dateStyle: "PKDateStyleNone", timeStyle: "PKDateStyleShort" },
          { key: "seat", label: "SEAT", value: t.seat },
          { key: "name", label: "NAME", value: t.holderName },
        ],
        backFields: [
          { key: "address", label: "Address", value: t.address || t.venue },
          { key: "included", label: "Included", value: "One coffee, made at the café." },
          { key: "door", label: "At the door", value: "Turn your brightness up at the door. Or give your name; the barista has the guest list." },
          { key: "ref", label: "Ticket", value: t.ref },
        ],
      },
    };
  }

  /** Google Wallet: one class per gathering (the event), one object per ticket. */
  const googleClassId = (t) => `${WALLET_CONFIG.google.issuerId}.gathering-${t.gatheringId}`;
  const localized = (value) => ({ defaultValue: { language: "en-GB", value } });

  function toGoogleWalletEventTicketClass(t) {
    return {
      id: googleClassId(t),
      issuerName: WALLET_CONFIG.google.issuerName,
      reviewStatus: "UNDER_REVIEW",
      eventName: localized(t.title),
      venue: { name: localized(t.venue), address: localized(t.address || t.venue) },
      dateTime: { start: t.startsAtIso, end: t.endsAtIso },
      hexBackgroundColor: COLOURS.ink,
    };
  }

  function toGoogleWalletEventTicketObject(t) {
    return {
      id: `${WALLET_CONFIG.google.issuerId}.${t.id}`,
      classId: googleClassId(t),
      state: "ACTIVE",
      ticketHolderName: t.holderName,
      ticketNumber: t.ref,
      seatInfo: { seat: localized(t.seat) },
      barcode: { type: "QR_CODE", value: t.barcode, alternateText: t.ref },
      hexBackgroundColor: COLOURS.ink,
      validTimeInterval: { start: { date: t.startsAtIso }, end: { date: t.endsAtIso } },
      textModulesData: [
        { id: "time", header: "Time", body: `${t.dateLabel}, ${t.timeLabel}` },
        { id: "included", header: "Included", body: "One coffee, made at the café." },
        { id: "door", header: "At the door", body: "Turn your brightness up at the door." },
      ],
    };
  }

  /* -------------------------------------------------------------------
     The buttons. While WALLET_ENABLED is false they only call onDisabled.
     Later: POST the ticket id; the server answers { url } (Apple: a
     .pkpass download, Safari opens it in Wallet) or { saveUrl } (Google:
     https://pay.google.com/gp/v/save/<signed JWT>).
     ------------------------------------------------------------------- */
  async function post(endpoint, t) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ ticketId: t.id }),
    });
    if (!res.ok) throw new Error(`Wallet endpoint answered ${res.status}`);
    return res.json();
  }

  async function addToAppleWallet(t, { onDisabled, onError } = {}) {
    if (!WALLET_CONFIG.enabled) { if (onDisabled) onDisabled("apple"); return { ok: false, disabled: true }; }
    try {
      const { url } = await post(WALLET_CONFIG.appleEndpoint, t);
      window.location.href = url;
      return { ok: true };
    } catch (err) { if (onError) onError(err); return { ok: false, error: err }; }
  }

  async function addToGoogleWallet(t, { onDisabled, onError } = {}) {
    if (!WALLET_CONFIG.enabled) { if (onDisabled) onDisabled("google"); return { ok: false, disabled: true }; }
    try {
      const { saveUrl } = await post(WALLET_CONFIG.googleEndpoint, t);
      window.location.href = saveUrl;
      return { ok: true };
    } catch (err) { if (onError) onError(err); return { ok: false, error: err }; }
  }

  /** Which badges to show: Apple on iPhone, iPad and Mac Safari; Google on
      Android; both anywhere else (desktop Chrome, Firefox, Edge). */
  function walletPlatforms(ua = (root.navigator && root.navigator.userAgent) || "", nav = root.navigator || {}) {
    const ios = /iPhone|iPad|iPod/.test(ua) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    const macSafari = /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/.test(ua);
    if (ios || macSafari) return { apple: true, google: false };
    if (android) return { apple: false, google: true };
    return { apple: true, google: true };
  }

  const api = {
    WALLET_ENABLED, WALLET_CONFIG, COLOURS,
    buildTicket, toAppleWalletPassJson, toGoogleWalletEventTicketObject, toGoogleWalletEventTicketClass,
    addToAppleWallet, addToGoogleWallet, walletPlatforms,
  };
  if (root.LCC) root.LCC.walletPass = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
