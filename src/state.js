/* =====================================================================
   Three Pours — state.js
   One in-memory store shared by every surface, with pub-sub.

   Usage:
     const { store } = LCC;
     const off = store.on("cafe:status", ({ cafeId }) => …);  // one event
     const off = store.subscribe((type, payload) => …);        // every event
     store.actions.setCafeStatus("drip", "packed");
     store.select.cafe("drip").status;

   Events: cafe:status, cafe:pause, ledger, redeem, undo, report, pass,
           member, plan, builder, gift, rsvp, order, pickup, group, circle,
           round, ack, privacy, profile, menu, brand, counter, session,
           waitlist, partner, payout, snapshot, tick (every 30s)

   Partners (the café side), all in one place in this file:
     brand    id, name, menu (hot / iced prices), plans, rules (perMemberPerDay, branchCupsPerDay), ownerPin
     branch   a café: id, brandId, name, area, pin, hours, busy level,
              staff, setupCode, pausedUntil. chainId is set when the brand
              sells its own plans (the member app shows it as a chain)
     member   memberNo (club-wide, "No. 42"), name, initials or photo,
              phone, plans: member.plan plus member.extraPlans, each with
              its own cycle; the balance belongs to the plan
     redeem   ledger entry: memberId, brandId, branchId (= cafeId), staffId,
              drinkId, temp, price, topUp, band (the plan's band), method (number | scan | code),
              at, ref (select.redemptionRef), undone (an `undo` entry
              arrived), reported (state.reports)
     roles    owner (brand PIN, every branch), manager (PIN, one branch),
              staff (tap their name, then their own 4-digit PIN, to start
              a shift), executive (6-digit PIN for the dashboard:
              brand.executive.pin sees every branch, branch.executivePin
              that branch only; select.execRole)
   Sync messages about a brand carry its id as a scope (sync.js), so a
   counter or dashboard ignores other brands' menus, statuses and reports.

   Cups live in one append-only ledger (state.ledger). Balances are always
   derived from it by the selectors below, never stored. Plan types:
     explorer  a cup pack: one pool, any café (no per-café limit), one a day
     mycafes   cups reserved per café, usable only there
     brand     one pool for one brand (Double Shot), any of its branches;
               a redemption records the branch, the drink, its price and
               any top-up, so payouts can be paid per branch

   Pickup orders (state.orders): order ahead, collect at the counter.
   Status: placed → preparing → ready → collected (or cancelled / rejected).
   A cup order writes a `hold` entry (−cups) when placed; the member's
   cancel (only while placed) writes a `cancel` (+cups, `cancels` the hold);
   the café's reject writes a `release` (+cups); collected writes the
   release plus an ordinary `redeem`, so it pays out exactly like a cup at
   the counter. An order still "ready" at closing time is closed as
   collected (`uncollected: true`): the café made it, the cup is used.

   Other ledger types: `undo` (+cups, `undoes` a redeem; only the cashier
   who served it, within rules.undoMinutes) and `adjust` (±cups, admin
   only, with a `reason`). src/ledger.js reads it all (LCC.ledger).
   Paid orders don't touch cups: the café gets the price minus the LCC fee.

   Group orders (state.groups): a host opens a table, friends add a drink
   each within a few minutes (cup, online, or covered by the host), then
   the host sends it as one pickup order with items[].

   Circles (state.circles): small private groups (up to 12) who see each
   other's coffee after the fact (café and time, never live location),
   call rounds (state.rounds) and acknowledge each other's entries
   (state.acks). Members choose what they share (member.privacy).

   Beans (points): derived like balances, never stored. Earned from redeem
   entries, collected orders and referrals; spending writes a `beans`
   ledger entry (0 cups). Rules in data.js `beans`.

   No storage. Café status, ledger entries and plan changes are handed to
   "transports" (store.addTransport); sync.js registers two:
   BroadcastChannel (same computer) and Supabase Realtime (other devices).
   Incoming messages come back through store.applyRemote(), which uses the
   same internals as local actions but never re-sends (no echo loops).
   ===================================================================== */
(function () {
  "use strict";
  const LCC = (window.LCC = window.LCC || {});
  const seed = LCC.data;
  if (!seed) throw new Error("state.js: data.js must load first");

  const clone = (v) => (typeof structuredClone === "function" ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
  const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
  const MIN = 60 * 1000;
  const STATUSES = ["quiet", "moderate", "packed"];
  const OPEN = ["placed", "preparing", "ready"];        // pickup orders still in the café's queue
  // A status only moves forward; the finished ones never change again (so sync can't undo them)
  const PICKUP_RANK = { placed: 0, preparing: 1, ready: 2, collected: 3, cancelled: 3, rejected: 3 };
  const stepCache = { len: -1, map: new Map() }; // rate steps per branch and month, cleared when the ledger grows
  let sampleOn = false;      // sample names showing (the owner's dashboard and Admin)
  const real = new WeakMap(); // the real names while sample names show
  const liveAcks = new Map(); // "key|member" -> latest change in this session (for join snapshots)
  const ackAt = {};           // "key|member" -> time of the latest change seen (newest wins, undo included)
  const NUM_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  /** Monday 00:00 of a timestamp's week (streaks count calendar weeks). */
  const weekOf = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
  const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 31, no look-alikes
  const PICKUP_NEXT = { preparing: ["placed"], ready: ["placed", "preparing"], collected: ["ready"], rejected: ["placed", "preparing"], cancelled: ["placed"] };

  /* -------------------------------------------------------------------
     State
     ------------------------------------------------------------------- */
  const state = {
    rules: clone(seed.rules),
    bands: clone(seed.BANDS),
    tiers: clone(seed.PLANS), // cup packs (member.plan.tierId = a pack id; plan.type "explorer")
    planConfig: clone(seed.PLAN_CONFIG), // LCC Pass price, discount, daily limit; pack days; band limits
    areas: clone(seed.areas),
    brands: byId(clone(seed.brands || [])),
    cafeOrder: seed.cafes.map((c) => c.id),
    cafes: byId(clone(seed.cafes)),
    members: byId(clone(seed.members)),
    memberId: seed.memberId,
    partnerCafeId: seed.partnerCafeId,
    builder: clone(seed.builderDraft),
    builderBands: {}, // My cafés draft: band per venue (missing = Classic)
    ledger: clone(seed.ledger), // append-only; see appendEntries()
    club: clone(seed.club),
    rsvps: {},                   // gatheringId -> memberId -> { going, at }
    session: { saved: null },    // presenter: Mumtaz's place while a new member onboards
    drinkCategories: clone(seed.drinkCategories || []),
    gifts: [],
    orders: byId(clone(seed.orders || [])), // pickup orders, id -> order
    groups: {},                              // group orders still gathering drinks, id -> group
    beansRules: clone(seed.beans),
    circles: byId(clone(seed.circles || [])),  // id -> { name, hostId, members: { memberId: { joinedAt } } }
    rounds: byId(clone(seed.rounds || [])),    // id -> { circleId, callerId, cafeId, at, answers, groupId }
    acks: clone(seed.acks || {}),              // entry key -> memberId -> at
    circleRules: clone(seed.circleRules || { maxMembers: 12, activityDays: 7 }),
    waitlist: [],
    partnerRequests: [],
    reports: {},       // redeem entry id -> { memberId, brandId, branchId, at }: "Not you?" from the member
    confirmed: {},     // redeem entry id -> at: "That was me"
    notices: [],       // in-app notifications: { id, memberId, kind: "pass-used", entryId, cafeId, at, text, read }
    flags: [],         // "Not you?" on a pass sale: { id, memberId, cafeId, entryId, at, reason: "member reported", flaggedAt }
    availability: {},  // branchId -> { day: "2026-11-12", off: { drinkId: true } } ("Available today" switches)
    hostRequests: [],  // "Host a gathering here" from the dashboard (demo): { id, brandId, branchId, slot, capacity, at }
    // This device as a counter: locked to one branch once set up; who is on shift
    counter: { branchId: null, staffId: null, managerUntil: 0 },
  };

  /* Branches: each café knows its brand. A brand that sells its own plans
     is a chain in the member app (chainId); single cafés have none. Every
     branch starts on the Auto busy level and taking member cups. Payout
     history per branch is in state.partner.                             */
  state.partner = clone(seed.partner || {});
  state.cafeOrder.forEach((id) => {
    const c = state.cafes[id];
    const b = state.brands[c.brandId];
    c.chainId = b && (b.chain || b.plans.length) ? b.id : null;
    c.busyMode = "auto"; c.pausedUntil = 0;
    if (!state.partner[id]) state.partner[id] = { payoutDay: 5, payouts: [] };
  });
  Object.values(state.brands).forEach((b) => { b.priceChanges = b.priceChanges || {}; b.configAt = 0; });

  /* -------------------------------------------------------------------
     Pub-sub
     ------------------------------------------------------------------- */
  const listeners = new Map(); // type -> Set<fn>

  function on(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
    return () => listeners.get(type).delete(fn);
  }
  const subscribe = (fn) => on("*", fn);

  function emit(type, payload = {}, { remote = false } = {}) {
    const call = (fn, ...args) => {
      try { fn(...args); } catch (err) { console.error(`[LCC] listener for “${type}” failed`, err); }
    };
    (listeners.get(type) || []).forEach((fn) => call(fn, payload, type));
    (listeners.get("*") || []).forEach((fn) => call(fn, type, payload));
    if (!remote) outgoing(type, payload);
  }

  /* -------------------------------------------------------------------
     Sync seam: what leaves this device, and how remote messages apply
     ------------------------------------------------------------------- */
  const transports = new Set(); // fn(type, data)
  function addTransport(fn) { transports.add(fn); return () => transports.delete(fn); }

  function send(type, data) {
    transports.forEach((fn) => { try { fn(type, data); } catch (err) { console.warn("[LCC] sync send failed", err); } });
  }

  /** Local events worth sharing, reduced to plain data. Cups travel only as ledger entries. */
  function outgoing(type, payload) {
    if (type === "cafe:status") send(type, { cafeId: payload.cafeId, status: payload.status, at: payload.at, mode: payload.mode });
    else if (type === "cafe:pause") send(type, { cafeId: payload.cafeId, until: payload.until, at: payload.at });
    else if (type === "ledger") send("ledger", { entries: payload.entries, plans: payload.plans || [] });
    else if (type === "rsvp") send("rsvp", { gatheringId: payload.gatheringId, memberId: payload.memberId, going: payload.going, at: payload.at });
    else if (type === "order") send("order", { memberId: payload.memberId, order: payload.order, at: payload.at });
    else if (type === "pickup") send("pickup", { order: payload.order });
    else if (type === "group") send("group", { group: payload.group });
    else if (type === "circle") send("circle", { circle: payload.circle });
    else if (type === "round") send("round", { round: payload.round });
    else if (type === "ack") send("ack", { key: payload.key, memberId: payload.memberId, at: payload.at, on: payload.on });
    else if (type === "privacy") send("privacy", { memberId: payload.memberId, privacy: payload.privacy, at: payload.at });
    else if (type === "report") send("report", payload.report);
    else if (type === "profile") send("profile", { memberId: payload.memberId, photo: payload.photo, at: payload.at });
    else if (type === "menu") send("menu", { branchId: payload.branchId, availability: payload.availability, at: payload.at });
    else if (type === "brand") send("brand", brandConfig(payload.brandId));
  }

  /** Which brand a message is about (sync.js puts it on the envelope). Ledger
      entries and member data are about a member, so they travel to everyone. */
  function scopeOf(type, data) {
    const ofBranch = (id) => state.cafes[id]?.brandId || null;
    if (type === "cafe:status" || type === "cafe:pause") return ofBranch(data.cafeId);
    if (type === "menu") return ofBranch(data.branchId);
    if (type === "report") return data.brandId || null;
    if (type === "brand") return data.brandId || null;
    if (type === "pickup") return ofBranch(data.order?.cafeId);
    return null;
  }

  /** A brand's settings as one message: rules, price changes,
      and each branch's name, hours, staff and setup code. Newest wins.
      // BACKEND: rows in brands / branches / staff, read by Postgres Changes */
  function brandConfig(brandId) {
    const b = state.brands[brandId];
    if (!b) return null;
    const branches = select.branches(brandId).map((c) => ({
      id: c.id, brandId, ...(real.get(c) || { name: c.name, label: c.label || null, pinName: c.pinName || null }), branch: c.branch || null, short: c.short || null,
      area: c.area, x: c.x, y: c.y, hours: c.hours, staff: c.staff, setupCode: c.setupCode, added: !!c.added,
      executivePin: c.executivePin || null, payouts: state.partner[c.id]?.payouts || [],
      ...(c.added ? { price: c.price, tags: c.tags, blurb: c.blurb, distanceKm: c.distanceKm, busyByHour: c.busyByHour, avgDailyCups: c.avgDailyCups, status: c.status, statusUpdatedAt: c.statusUpdatedAt } : {}),
    }));
    return { brandId, at: b.configAt, rules: b.rules, priceChanges: b.priceChanges, menu: b.menu, executive: b.executive || null, memberOffer: b.memberOffer || null, listing: b.listing || null, listingAt: b.listingAt || 0, branches };
  }
  function applyBrandConfig(cfg, opts) {
    const b = state.brands[cfg?.brandId];
    if (!b || (cfg.at || 0) <= (b.configAt || 0)) return;
    Object.assign(b, { rules: clone(cfg.rules), priceChanges: clone(cfg.priceChanges || {}), menu: clone(cfg.menu || b.menu), configAt: cfg.at });
    if (cfg.executive) b.executive = clone(cfg.executive);
    if (cfg.memberOffer) b.memberOffer = clone(cfg.memberOffer);
    if (cfg.listing) Object.assign(b, { listing: cfg.listing, listingAt: cfg.listingAt || 0 });
    (cfg.branches || []).forEach((x) => {
      let c = state.cafes[x.id];
      if (!c) {
        if (!x.added) return;
        c = state.cafes[x.id] = { ...clone(x), drinks: b.menu.map((d) => ({ id: d.id, name: d.name, price: d.hot ?? d.iced, credits: 1 })), busyMode: "auto", pausedUntil: 0, chainId: b.chain || b.plans.length ? b.id : null };
        state.cafeOrder.push(x.id);
        state.partner[x.id] = { payoutDay: 5, payouts: [] };
      }
      const names = { name: x.name, label: x.label, pinName: x.pinName };
      if (real.get(c)) real.set(c, names); else Object.assign(c, names); // sample names stay on screen
      Object.assign(c, { branch: x.branch, short: x.short, hours: clone(x.hours), staff: clone(x.staff), setupCode: x.setupCode });
      if (x.executivePin) c.executivePin = x.executivePin;
      if (Array.isArray(x.payouts)) state.partner[x.id] = { ...(state.partner[x.id] || { payoutDay: 5 }), payouts: clone(x.payouts) };
    });
    emit("brand", { brandId: b.id }, opts);
  }

  /** A member's plan header: which plan, which cycle. Travels with purchase entries. */
  function planMeta(m) {
    const meta = { memberId: m.id, plan: clone(m.plan), cycle: m.cycle, cycleStartedAt: m.cycleStartedAt, renewsAt: m.renewsAt, payment: clone(m.payment || null), changedAt: m.planChangedAt || 0 };
    // A member who joined in this session: other devices need to know who they are
    if (m.live) meta.profile = profileOf(m);
    return meta;
  }
  /** Who a member is, for devices that have never seen them (members who joined in this session). */
  function profileOf(m) {
    return { firstName: m.firstName, lastName: m.lastName, initials: m.initials, pronoun: m.pronoun, area: m.area, memberNo: m.memberNo, memberSince: m.memberSince, invitedBy: m.invitedBy || null, cycle: m.cycle, phone: m.phone || null };
  }
  /** Newest plan change wins; a seed plan (changedAt 0) never overwrites a live one. */
  function applyPlanMeta(meta) {
    if (meta?.profile && !state.members[meta.memberId]) addMember({ id: meta.memberId, ...meta.profile });
    const m = state.members[meta?.memberId];
    if (!m || (meta.changedAt || 0) <= (m.planChangedAt || 0)) return false;
    Object.assign(m, { plan: clone(meta.plan), cycle: meta.cycle, cycleStartedAt: meta.cycleStartedAt, renewsAt: meta.renewsAt, planChangedAt: meta.changedAt });
    if (meta.payment) m.payment = clone(meta.payment);
    return true;
  }

  /** What a device sends to one that just joined the room. Seeded entries
      have the same ids everywhere, so only this session's ones travel. */
  function roomSnapshot({ statuses = true } = {}) {
    // BACKEND: this becomes reads of cafe_status, the ledger (this cycle) and subscriptions
    return {
      statuses: statuses ? Object.fromEntries(state.cafeOrder.map((id) => [id, { status: state.cafes[id].status, at: state.cafes[id].statusUpdatedAt, mode: state.cafes[id].busyMode, pausedUntil: state.cafes[id].pausedUntil }])) : null,
      entries: state.ledger.filter((e) => e.live),
      plans: Object.values(state.members).filter((m) => m.planChangedAt).map(planMeta),
      rsvps: Object.entries(state.rsvps).flatMap(([gatheringId, by]) => Object.entries(by).map(([memberId, r]) => ({ gatheringId, memberId, ...r }))),
      orders: Object.values(state.members).filter((m) => m.orderAt).map((m) => ({ memberId: m.id, order: m.order || null, at: m.orderAt })),
      pickups: Object.values(state.orders).filter((o) => o.live),
      groups: Object.values(state.groups).filter((g) => g.live),
      circles: Object.values(state.circles).filter((c) => c.updatedAt),
      rounds: Object.values(state.rounds).filter((r) => r.updatedAt),
      acks: [...liveAcks.values()],
      privacy: Object.values(state.members).filter((m) => m.privacyAt).map((m) => ({ memberId: m.id, privacy: m.privacy, at: m.privacyAt })),
      reports: Object.values(state.reports),
      photos: Object.values(state.members).filter((m) => m.photoAt).map((m) => ({ memberId: m.id, photo: m.photo, at: m.photoAt })),
      availability: Object.entries(state.availability).map(([branchId, availability]) => ({ branchId, availability, at: availability.at })),
      brands: Object.values(state.brands).filter((b) => b.configAt).map((b) => brandConfig(b.id)),
    };
  }
  const hasLiveData = () => state.ledger.some((e) => e.live) || Object.keys(state.rsvps).length > 0 || Object.values(state.members).some((m) => m.orderAt) || Object.values(state.orders).some((o) => o.live) || Object.values(state.groups).some((g) => g.live)
    || Object.values(state.circles).some((c) => c.updatedAt) || Object.values(state.rounds).some((r) => r.updatedAt) || liveAcks.size > 0
    || Object.keys(state.reports).length > 0 || Object.values(state.members).some((m) => m.photoAt) || Object.keys(state.availability).length > 0 || Object.values(state.brands).some((b) => b.configAt);

  function applyRoomSnapshot(snap) {
    if (!snap) return;
    Object.entries(snap.statuses || {}).forEach(([cafeId, { status, at, mode, pausedUntil }]) => {
      const c = state.cafes[cafeId];
      if (c && (c.status !== status || c.statusUpdatedAt !== at)) applyStatus({ cafeId, status, at, mode }, { remote: true });
      if (c && pausedUntil != null && pausedUntil !== c.pausedUntil) applyPause({ cafeId, until: pausedUntil, at: Date.now() }, { remote: true });
    });
    applyLedgerMessage(snap, { catchUp: true });
    (snap.rsvps || []).forEach((r) => applyRsvp(r, { remote: true }));
    (snap.orders || []).forEach((o) => applyOrder(o, { remote: true }));
    (snap.groups || []).forEach((g) => applyGroup(g, { remote: true }, { quiet: true }));
    (snap.circles || []).forEach((c) => applyCircle(c, { remote: true }));
    (snap.rounds || []).forEach((r) => applyRound(r, { remote: true }));
    (snap.acks || []).forEach((a) => applyAck(a, { remote: true }));
    (snap.privacy || []).forEach((x) => applyPrivacy(x, { remote: true }));
    (snap.pickups || []).forEach((o) => applyPickup(o, { remote: true }, { quiet: true }));
    (snap.brands || []).forEach((b) => applyBrandConfig(b, { remote: true }));
    (snap.reports || []).forEach((r) => applyReport(r, { remote: true }));
    (snap.photos || []).forEach((p) => applyPhoto(p, { remote: true }));
    (snap.availability || []).forEach((x) => applyAvailability(x, { remote: true }));
    emit("snapshot", {}, { remote: true });
  }

  function applyLedgerMessage({ entries = [], plans = [] }, { catchUp = false } = {}) {
    const changed = plans.filter(applyPlanMeta);
    appendEntries(entries, { remote: true, catchUp });
    changed.forEach((meta) => {
      const m = state.members[meta.memberId];
      emit("plan", { member: m, plan: m.plan }, { remote: true });
      emit("member", { member: m }, { remote: true });
    });
  }

  /** Entry point for messages from another window or device. */
  function applyRemote(type, data) {
    if (!data) return;
    if (type === "cafe:status") applyStatus(data, { remote: true });
    else if (type === "cafe:pause") applyPause(data, { remote: true });
    else if (type === "ledger") applyLedgerMessage(data);
    else if (type === "snapshot") applyRoomSnapshot(data);
    else if (type === "rsvp") applyRsvp(data, { remote: true });
    else if (type === "order") applyOrder(data, { remote: true });
    else if (type === "pickup") applyPickup(data.order, { remote: true });
    else if (type === "group") applyGroup(data.group, { remote: true });
    else if (type === "circle") applyCircle(data.circle, { remote: true });
    else if (type === "round") applyRound(data.round, { remote: true });
    else if (type === "ack") applyAck(data, { remote: true });
    else if (type === "privacy") applyPrivacy(data, { remote: true });
    else if (type === "report") applyReport(data, { remote: true });
    else if (type === "profile") applyPhoto(data, { remote: true });
    else if (type === "menu") applyAvailability(data, { remote: true });
    else if (type === "brand") applyBrandConfig(data, { remote: true });
  }

  /* -------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------- */
  const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const startOfDay = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const monthStartOf = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(1); return d.getTime(); };
  const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const uid = (p) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const roundTo = (n, step) => Math.round(n / step) * step;
  /** Same day next month; clamps 31 Jan to 28/29 Feb. */
  function addMonths(ts, n) {
    const d = new Date(ts);
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d.getTime();
  }

  // Small, stable hash so every open window derives the same pass code.
  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }

  /* -------------------------------------------------------------------
     Ledger: the only record of cups. Append-only; entries are never edited.
     ------------------------------------------------------------------- */
  const ledgerIds = new Set(state.ledger.map((e) => e.id));
  const byMember = new Map(); // memberId -> entries (an index, rebuilt from the ledger)
  let ticketCache = { len: -1 }; // select.ticketIndex(): tickets per gathering, check-ins per ticket
  state.ledger.forEach((e) => { if (!byMember.has(e.memberId)) byMember.set(e.memberId, []); byMember.get(e.memberId).push(e); });

  /** Cups held right now: open single orders, drinks at open tables, and tables still gathering. */
  function openCupLines() {
    const out = [];
    Object.values(state.orders).forEach((o) => {
      if (!OPEN.includes(o.status)) return;
      if (o.items) o.items.forEach((i) => { if (i.pay === "cup") out.push({ memberId: i.memberId, cafeId: o.cafeId, credits: i.credits, at: i.at, cycle: i.cycle }); });
      else if (o.pay === "cup") out.push({ memberId: o.memberId, cafeId: o.cafeId, credits: o.credits, at: o.placedAt, cycle: o.cycle });
    });
    Object.values(state.groups).forEach((g) => {
      if (g.status !== "open") return;
      Object.values(g.items).forEach((i) => { if (i.pay === "cup") out.push({ memberId: i.memberId, cafeId: g.cafeId, credits: i.credits, at: i.at, cycle: i.cycle }); });
    });
    return out;
  }

  /** Add entries (idempotent by id, so a message that arrives twice counts once).
      catchUp: entries from a join snapshot. They update balances quietly,
      without "redeem" events (no success screens or toasts for old cups). */
  function appendEntries(entries, { remote = false, catchUp = false } = {}) {
    // BACKEND: INSERT INTO ledger … (one transaction per action)
    const added = [];
    const undone = [];
    entries.forEach((e) => {
      if (!e || ledgerIds.has(e.id) || !state.members[e.memberId]) return;
      ledgerIds.add(e.id);
      state.ledger.push(e);
      if (!byMember.has(e.memberId)) byMember.set(e.memberId, []);
      byMember.get(e.memberId).push(e);
      added.push(e);
      // An undo returns a redemption's cup; the redemption is flagged undone (it no longer counts anywhere)
      if (e.type === "undo") {
        const orig = state.ledger.find((x) => x.id === e.undoes);
        if (orig && !orig.undone) {
          orig.undone = true; orig.undoneAt = e.at;
          state.notices.forEach((n) => { if (n.entryId === orig.id) n.undone = true; });
          const m = state.members[orig.memberId];
          if (m.visits?.[orig.cafeId] > 0) m.visits[orig.cafeId] -= 1;
          if (!catchUp) undone.push({ entry: orig, undo: e, member: m });
        }
      }
      if (e.type === "pass-sale" && !catchUp) {
        const m = state.members[e.memberId];
        m.visits = m.visits || {};
        m.visits[e.cafeId] = (m.visits[e.cafeId] || 0) + 1;
      }
      if (isRedeem(e)) {
        const m = state.members[e.memberId];
        m.visits = m.visits || {};
        m.visits[e.cafeId] = (m.visits[e.cafeId] || 0) + 1; // lifetime, for loyalty
        if (m.cafesTried && !m.cafesTried.includes(e.cafeId)) m.cafesTried.push(e.cafeId);
        // The drink they chose in the app has been served: clear it (on every device)
        if (e.brandId && !e.orderId && m.order && m.order.brandId === e.brandId && (m.orderAt || 0) <= e.at) {
          m.order = null; m.orderAt = e.at;
          emit("order", { memberId: m.id, order: null, at: e.at }, { remote: true });
        }
      }
    });
    if (!added.length) return added;
    emit("ledger", { entries: added, catchUp, plans: remote ? [] : added.filter((e) => e.type === "purchase").map((e) => e.memberId).filter((id, i, a) => a.indexOf(id) === i).map((id) => planMeta(state.members[id])) }, { remote });
    if (!catchUp) added.filter((e) => isRedeem(e)).forEach((entry) => emit("redeem", { entry, member: state.members[entry.memberId] }, { remote }));
    if (!catchUp) added.filter((e) => e.type === "pass-sale").forEach((entry) => {
      addPassNotice(entry);
      emit("passSale", { entry, member: state.members[entry.memberId] }, { remote });
    });
    undone.forEach((u) => emit("undo", u, { remote }));
    return added;
  }

  /** This cycle's entries for a member. */
  function cycleEntries(memberId) {
    const m = state.members[memberId];
    return m ? (byMember.get(memberId) || []).filter((e) => e.cycle === m.cycle) : [];
  }
  const sumCups = (list) => list.reduce((n, e) => n + e.cups, 0);
  /** A redemption that still counts: not undone at the counter. */
  function isRedeem(e) { return e.type === "redeem" && !e.undone; }
  /** A member coffee the club counts (passport, status, badges, Beans, Circles):
      a cup redeemed, or an LCC Pass sale. Pass sales carry no cups, so they
      read as one drink (credits 1). */
  /** After every pass sale: an in-app notification for that member, with "Not you?".
      // BACKEND: a push notification to the member's phone, from the pass-sale insert */
  function addPassNotice(entry) {
    if (state.notices.some((n) => n.entryId === entry.id)) return;
    const T = select.passTier(entry.tier === "plus" ? { type: "pass", tier: "plus" } : state.members[entry.memberId]);
    const notice = { id: `nt_${entry.id}`, memberId: entry.memberId, kind: "pass-used", entryId: entry.id, cafeId: entry.cafeId, at: entry.at,
      text: `${T.name} used at ${select.pickupPlace(entry.cafeId)} · ${fmt.time(entry.at)}.`, read: false };
    state.notices.push(notice);
    emit("notice", { notice }, { remote: true }); // the entry itself travels; each device writes its own notice
  }
  function isMemberCoffee(e) { return isRedeem(e) || (e.type === "pass-sale" && !e.undone); }
  const asDrink = (e) => (e.credits ? e : { ...e, credits: 1 });
  const listNames = (ids) => {
    const names = ids.map((id) => venueName(id));
    return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  };

  /** The club counts a brand as one café: one passport stamp for any branch. */
  const venueOf = (cafeId) => state.cafes[cafeId]?.brandId || cafeId;
  /** A venue's name: the brand for a chain ("Double Shot"), the café otherwise. */
  const venueName = (id) => (state.cafes[id] && !state.cafes[id].chainId ? state.cafes[id].name : state.brands[venueOf(id)]?.name || state.cafes[id]?.name || "");
  function venues() {
    const seen = new Set();
    return state.cafeOrder.map((id) => state.cafes[id]).filter((c) => !seen.has(venueOf(c.id)) && seen.add(venueOf(c.id))).map((c) => {
      const b = state.brands[c.chainId];
      return b ? { id: b.id, name: b.name, area: c.area, brandId: b.id } : c;
    });
  }

  /* -------------------------------------------------------------------
     Selectors (read-only views of state)
     ------------------------------------------------------------------- */
  const select = {
    state: () => state,
    member: (id = state.memberId) => state.members[id],
    cafe: (id) => state.cafes[id],
    cafes: () => state.cafeOrder.map((id) => state.cafes[id]),
    tier: (id) => state.tiers.find((t) => t.id === id),
    area: (id) => state.areas.find((a) => a.id === id),
    drink: (cafeId, drinkId) => (state.cafes[cafeId]?.drinks || []).find((d) => d.id === drinkId),
    partnerCafe: () => state.cafes[state.partnerCafeId],

    /* ---------------- Brands (Double Shot) ---------------- */
    brand: (id) => state.brands[id] || null,
    /** The chain a branch belongs to (a brand that sells its own plans), or null for a single café. */
    brandOf: (cafeId) => state.brands[state.cafes[cafeId]?.chainId] || null,
    /** The partner brand of any branch: Double Shot for its branches, Drip for Drip. */
    brandFor: (cafeId) => state.brands[state.cafes[cafeId]?.brandId] || null,
    /** Every partner brand, in list order. */
    partnerBrands: () => [...new Set(state.cafeOrder.map((id) => state.cafes[id].brandId))].map((id) => state.brands[id]),
    /** A brand's branches, in list order. */
    branches: (brandId) => state.cafeOrder.map((id) => state.cafes[id]).filter((c) => c.brandId === brandId),
    /** Cafés in the club's own plans (Explorer, My cafés): every café that isn't a brand branch. */
    clubCafes: () => state.cafeOrder.map((id) => state.cafes[id]).filter((c) => !c.chainId),
    /** "Double Shot · Gulberg Falcon Complex" for a branch, the name otherwise. */
    placeName: (cafeId) => state.cafes[cafeId]?.label || state.cafes[cafeId]?.name || "",
    menuItem: (brandId, drinkId) => state.brands[brandId]?.menu.find((d) => d.id === drinkId) || null,
    /** The temperature actually served: the one asked for if the drink comes that way. */
    servedTemp: (item, temp) => (temp === "iced" ? (item.iced != null ? "iced" : "hot") : (item.hot != null ? "hot" : "iced")),
    /** "Iced Spanish Latte" when a drink comes both ways; the plain name otherwise. */
    drinkLabel(item, temp) {
      if (!item) return "Coffee";
      const t = select.servedTemp(item, temp);
      return item.hot != null && item.iced != null && t === "iced" ? `Iced ${item.name}` : item.name;
    },
    /* ---------------- Bands (pricing) ----------------
       A drink's band comes from its menu price; a plan covers drinks up to
       its band. The café is paid the rate of the drink's band, capped at
       the plan's band. Above the plan's band: "Cup + Rs X", X = price minus
       the band's ceiling, paid to the café directly.                      */
    band: (id) => state.bands.find((b) => b.id === id) || state.bands[0],
    /** The band a price falls in, or null above the top band (no plan covers it in full). */
    bandOf: (price) => state.bands.find((b) => price <= b.maxPrice) || null,
    /** A menu item's band (from its higher price, hot or iced). */
    itemBand: (item) => select.bandOf(Math.max(item.hot || 0, item.iced || 0)),
    /** The highest band a plan covers: Explorer from its tier, Double Shot from its plan, My cafés Classic. */
    planBand(plan, cafeId) {
      if (plan?.type === "mycafes") return select.band(plan.bands?.[venueOf(cafeId)]).id;
      if (plan?.type === "explorer") return select.band(select.tier(plan.tierId)?.maxBand).id;
      if (plan?.type === "brand") return select.band(state.brands[plan.brandId]?.plans.find((x) => x.id === plan.planId)?.maxBand).id;
      return state.bands[0].id; // LCC Pass (any drink at the member price) and no plan: complimentary cups are Classic
    },
    /** The band a member's cups cover at a brand: its own brand plan, else Explorer, else Classic. */
    bandAt(memberId = state.memberId, brandId) {
      const ps = select.plansOf(memberId);
      const p = ps.find((x) => x.plan.type === "brand" && x.plan.brandId === brandId) || ps.find((x) => x.plan.type === "explorer") || ps[0];
      return select.planBand(p?.plan, brandId);
    },
    /** "Classic", "up to Signature", "up to Reserve". */
    coversLabel(bandId) {
      const i = state.bands.findIndex((b) => b.id === bandId);
      return i <= 0 ? state.bands[0].label : `up to ${state.bands[i].label}`;
    },
    /** Counter price, its band, and the top-up for a plan covering up to bandId. */
    drinkPrice(brandId, item, temp, bandId = state.bands[0].id) {
      const b = state.brands[brandId];
      const t = select.servedTemp(item, temp);
      const ch = b.priceChanges?.[item.id];
      const price = ch && Date.now() >= ch.from && ch[t] != null ? ch[t] : item[t];
      const cover = select.band(bandId);
      const topUp = Math.max(0, price - cover.maxPrice);
      return { price, band: select.bandOf(price), cover, topUp, included: topUp === 0, temp: t };
    },
    /** A redemption's drink price: recorded on the entry, else the menu price. */
    entryPrice(e) {
      if (e.price != null) return e.price;
      const b = select.brandFor(e.cafeId);
      const item = b && select.menuItem(b.id, e.drinkId);
      return item ? item[select.servedTemp(item, e.temp)] : state.cafes[e.cafeId]?.price || 0;
    },
    /* ---------------- Payouts: rate steps, the only payout model ----------------
       A pack cup pays the café the branch's rate step for that calendar
       month (PLAN_CONFIG.rateSteps, by member cups there: pass sales and
       cups both count) times the drink's price, capped at the pack's band.
       The rate in force applies to every cup of the month. Pass sales never
       pay out (the member paid the café). Paid pickup orders are separate
       (amount less the LCC fee).                                         */
    /** The branch's rate step for the month containing `at`: { cups, rate, step, next, progress, from }. */
    rateStepAt(branchId, at = Date.now()) {
      if (stepCache.len !== state.ledger.length) { stepCache.map.clear(); stepCache.len = state.ledger.length; }
      const from = monthStartOf(at);
      const key = `${branchId}|${from}`;
      if (stepCache.map.has(key)) return stepCache.map.get(key);
      const d = new Date(from); d.setMonth(d.getMonth() + 1);
      const to = d.getTime();
      const cups = state.ledger.reduce((n, e) => (e.cafeId === branchId && e.at >= from && e.at < to && isMemberCoffee(e) ? n + (e.credits || 1) : n), 0);
      const steps = state.planConfig.rateSteps;
      let i = 0;
      steps.forEach((x, k) => { if (cups >= x.from) i = k; });
      const next = steps[i + 1] || null;
      const r = { branchId, from, cups, rate: steps[i].rate, step: steps[i], next: next ? { at: next.from, rate: next.rate } : null, progress: next ? Math.min(1, cups / next.from) : 1 };
      stepCache.map.set(key, r);
      return r;
    },
    /** The band a cup's plan covered: on the entry, else the plan of that cycle, else Classic. */
    entryBand(e) {
      if (e.band) return select.band(e.band).id;
      const m = state.members[e.memberId];
      const plan = m?.cycle === e.cycle ? m.plan : (m?.extraPlans || []).find((x) => x.cycle === e.cycle)?.plan;
      return select.planBand(plan, e.cafeId);
    },
    /** What a cup pays the café, in whole rupees: rate step × price, capped at the pack's band. Pass sales: 0. */
    entryPayout(e, rate = null) {
      if (e.type !== "redeem" || e.undone) return 0;
      const r = rate ?? select.rateStepAt(e.cafeId, e.at).rate;
      return Math.round(Math.min(select.entryPrice(e), select.band(select.entryBand(e)).maxPrice) * (e.credits || 1) * r);
    },
    /** A redemption's drink, as served. */
    entryDrinkName(e) {
      if (e.brandId && select.menuItem(e.brandId, e.drinkId)) return select.drinkLabel(select.menuItem(e.brandId, e.drinkId), e.temp);
      return select.drink(e.cafeId, e.drinkId)?.name || "Coffee";
    },
    /** Free mods and paid extras for a cup, checked against the brand's lists:
        { mods: { sugar, milk, ice }, extras: [{ id, label, price }], extrasPaid }.
        Extras are paid at the till; they never touch cups or payouts. */
    drinkChoices(brandId, temp, mods, extras) {
      const b = state.brands[brandId];
      if (!b) return {};
      const out = {};
      if (mods) {
        out.mods = {};
        (b.mods || []).forEach((x) => {
          if (x.icedOnly && temp !== "iced") return;
          const v = mods[x.id];
          if (v != null && v !== x.default && x.options.includes(v)) out.mods[x.id] = v;
        });
        if (!Object.keys(out.mods).length) delete out.mods;
      }
      const list = (extras || []).map((id) => (b.extras || []).find((x) => x.id === (id.id || id))).filter(Boolean);
      if (list.length) { out.extras = list.map((x) => ({ id: x.id, label: x.label, price: x.price })); out.extrasPaid = list.reduce((n, x) => n + x.price, 0); }
      return out;
    },
    /** Accounts pass: a free account has no plan (and no membership number,
        nothing in the ledger). It can browse, not book or show a pass. */
    isFree(m = select.member()) { return !!m && !m.plan; },
    /** Sign-in: the account on this phone (the last 10 digits match), if any. */
    memberByPhone(phone) {
      const d = String(phone || "").replace(/\D/g, "").slice(-10);
      if (d.length !== 10) return null;
      return Object.values(state.members).find((m) => !m.background && String(m.phone || "").replace(/\D/g, "").slice(-10) === d) || null;
    },
    /** A member by number: 42, "42", "LCC 42", "LCC-0042", "No. 0042". */
    /** 42, "No. 42", "LCC 42", "LCC-0042", and the Pass QR "LCC-0042-17"
        (its two-digit ending changes every 30 seconds and is ignored here).
        // BACKEND: signed 30-second token */
    memberByNo(no) {
      const t = String(no ?? "").trim().replace(/^(LCC-\d{1,6})-\d{2}$/i, "$1");
      const n = Number(t.replace(/^\s*(LCC|No\.?)[\s-]*/i, "").replace(/\s/g, ""));
      return Number.isInteger(n) && n > 0 ? Object.values(state.members).find((m) => m.memberNo === n) || null : null;
    },
    /** A cashier's 4-digit PIN at their branch. */
    checkStaffPin(branchId, staffId, pin) {
      const s = (state.cafes[branchId]?.staff || []).find((x) => x.id === staffId);
      return !!s && !!s.pin && s.pin === String(pin);
    },
    /** Executive access (6 digits): the brand owner's PIN sees every branch,
        a branch's PIN sees that branch only. A single café has one PIN for both. */
    execRole(brandId, pin) {
      const b = state.brands[brandId];
      const p = String(pin || "");
      if (!b || !/^\d{6}$/.test(p)) return null;
      const list = select.branches(brandId);
      if (p === b.executive?.pin) return { role: "owner", brandId, via: "executive" };
      const c = list.find((x) => x.executivePin === p);
      if (!c) return null;
      return list.length === 1 ? { role: "owner", brandId, via: "executive" } : { role: "manager", brandId, branchId: c.id, via: "executive" };
    },
    checkExecutivePin: (brandId, pin) => !!select.execRole(brandId, pin),
    /** The counter's day at a branch, without money: cups served (newest
        first) and pickup orders, each with time, member, drink and staff. */
    counterToday(branchId, at = Date.now()) {
      // BACKEND: GET /branches/:id/today (no amounts for the counter role)
      const since = startOfDay(at);
      // Cups and Pass sales; label: "Pass" (a pass sale) or "Pack" (a cup)
      const label = (e) => (e.type === "pass-sale" ? (e.tier === "plus" ? "Plus" : "Pass") : "Pack");
      const cups = state.ledger.filter((e) => (e.type === "redeem" || e.type === "pass-sale") && e.cafeId === branchId && e.at >= since && !e.orderId)
        .map((e) => ({ kind: "cup", label: label(e), at: e.at, member: state.members[e.memberId], drink: select.entryDrinkName(e), staff: select.staffMember(e.staffId)?.name || null, undone: !!e.undone, entry: e }));
      const pickups = Object.values(state.orders).filter((o) => o.cafeId === branchId && o.placedAt >= since)
        .map((o) => ({ kind: "pickup", at: o.updatedAt, member: state.members[o.memberId], name: o.memberName, drink: select.pickupDrinkName(o), status: o.status, staff: o.collectedBy ? select.staffMember(o.collectedBy)?.name || null : null, order: o }));
      return { cups: cups.sort((x, y) => y.at - x.at), pickups: pickups.sort((x, y) => y.at - x.at), served: cups.filter((x) => !x.undone).length };
    },
    /** The drink a member chose in the app, if it's still fresh (3 hours). */
    order(memberId = state.memberId, at = Date.now()) {
      const m = state.members[memberId];
      return m?.order && at - m.orderAt < 3 * 60 * MIN ? m.order : null;
    },

    ledger: () => state.ledger,
    /** Every redemption, read from the ledger. */
    redemptions: () => state.ledger.filter((e) => isRedeem(e)),

    /** A member's cups in and out, newest first: redemptions, gifts sent, free cups. */
    activity(memberId = state.memberId, types = ["redeem", "gift", "reward"]) {
      return (byMember.get(memberId) || []).filter((e) => types.includes(e.type) && !e.undone).sort((a, b) => b.at - a.at);
    },

    /** Cups redeemed at a café today, plus cups held by pickup orders placed today. */
    usedToday(memberId, cafeId) {
      const since = startOfToday();
      return (byMember.get(memberId) || [])
        .filter((e) => isRedeem(e) && e.cafeId === cafeId && e.at >= since)
        .reduce((n, e) => n + e.credits, 0) + select.heldCups(memberId, cafeId, { since });
    },

    /** Explorer's cap counts a brand once: cups in one cycle at any branch of this café's brand (and held ones). */
    usedAtBrandThisCycle(memberId, cafeId, cycle) {
      const ids = select.branches(state.cafes[cafeId]?.brandId).map((c) => c.id);
      return (byMember.get(memberId) || []).filter((e) => isRedeem(e) && e.cycle === cycle && ids.includes(e.cafeId)).reduce((n, e) => n + e.credits, 0)
        + ids.reduce((n, id) => n + select.heldCups(memberId, id, { cycle }), 0);
    },
    /** Cups a member has redeemed (or holds for a pickup) at a café this plan cycle. */
    usedHereThisCycle(memberId, cafeId) {
      const m = state.members[memberId];
      return cycleEntries(memberId).filter((e) => isRedeem(e) && e.cafeId === cafeId).reduce((n, e) => n + e.credits, 0)
        + select.heldCups(memberId, cafeId, { cycle: m?.cycle });
    },

    /** Balances for this cycle, all derived from the ledger.
        total: cups bought; left: ledger sum; perCafe (My cafés): reserved/left/used;
        usedAt: cups redeemed at each café (both types).                     */
    balance(memberId = state.memberId) {
      // BACKEND: SELECT … FROM ledger WHERE member_id = :id AND cycle = :cycle
      const m = state.members[memberId];
      const type = m.plan ? m.plan.type : null;
      const es = cycleEntries(memberId);
      // Free cups (rewards) count towards the month, like bought ones
      const total = sumCups(es.filter((e) => e.type === "purchase" || e.type === "reward"));
      const left = sumCups(es);
      const usedAt = {};
      es.filter((e) => isRedeem(e)).forEach((e) => { usedAt[e.cafeId] = (usedAt[e.cafeId] || 0) + e.credits; });
      const perCafe = {};
      // My cafés: free cups aren't tied to a café; they sit in `bonus`, usable anywhere
      let bonus = 0;
      if (type === "mycafes") {
        es.forEach((e) => {
          if (!e.cafeId || e.bonus) { bonus += e.cups; return; }
          const v = venueOf(e.cafeId); // a chain (Double Shot) is one café: cups work at any branch
          const b = (perCafe[v] = perCafe[v] || { reserved: 0, left: 0, used: 0 });
          if (e.type === "purchase") b.reserved += e.cups;
          b.left += e.cups;
          if (isRedeem(e)) b.used += e.credits;
        });
      }
      return { type, total, left, used: total - left, usedAt, perCafe, bonus: Math.max(0, bonus) };
    },

    /** Explorer: cups left in the shared pool. My cafés members have no pool (null). */
    poolBalance(memberId = state.memberId) {
      const m = state.members[memberId];
      return m.plan?.type === "explorer" || m.plan?.type === "brand" ? sumCups(cycleEntries(memberId)) : null;
    },

    /** What a member can still use at one café this cycle, and how to say it. */
    cafeBalance(memberId, cafeId) {
      const m = state.members[memberId];
      const cap = state.rules.explorerCapPerCafe;
      if (!m.plan) return { type: null, reserved: 0, left: 0, of: 0, used: 0, cap, label: "No plan yet" };
      if (m.plan.type === "pass") {
        // No cups on the Pass; only complimentary ones (Beans, passport) spend here
        const left = Math.max(0, select.balance(memberId).left);
        return { type: "pass", left, of: left, used: 0, cap, bonus: left > 0, label: left ? `${fmt.cups(left)} complimentary` : "Three Pours Pass · member coffee" };
      }
      if (m.plan.type === "brand") {
        const b = state.brands[m.plan.brandId];
        const bal = select.balance(memberId);
        const here = state.cafes[cafeId]?.brandId === m.plan.brandId;
        return { type: "brand", brandId: b.id, here, left: here ? Math.max(0, bal.left) : 0, of: bal.total, used: select.usedHereThisCycle(memberId, cafeId),
          label: here ? `${bal.left} left · any ${b.name} branch` : `For ${b.name} only` };
      }
      if (m.plan.type === "mycafes") {
        const bal = select.balance(memberId);
        const b = bal.perCafe[venueOf(cafeId)];
        const reserved = b?.reserved || 0;
        // Nothing reserved left here, but a free cup to spend: use that
        if ((!reserved || b.left <= 0) && bal.bonus > 0) return { type: "mycafes", reserved, left: bal.bonus, of: reserved, bonus: true, label: `${fmt.cups(bal.bonus)} complimentary, any café` };
        if (!reserved) return { type: "mycafes", reserved: 0, left: 0, of: 0, label: "Not in their plan" };
        return { type: "mycafes", reserved: b.reserved, left: b.left, of: b.reserved, label: `${b.left} of ${b.reserved} reserved here` };
      }
      // Cup packs: the whole pool works at any café (no per-café limit), one cup a day
      const used = select.usedAtBrandThisCycle(memberId, cafeId, m.cycle);
      const pool = Math.max(0, select.poolBalance(memberId));
      const today = select.packCupsToday(memberId, m.cycle);
      const dailyLimit = state.planConfig.packDailyLimit;
      return { type: "explorer", used, cap: pool, left: pool, of: pool, pool, today, dailyLimit, label: today >= dailyLimit ? "Today’s pack cup is used" : `${pool} left on the pack · any café` };
    },

    /** Can this member redeem `credits` cups at this café now? Never mutates.
        Checks, in order: cups at all, plan rules here, daily limit, drink size. */
    canRedeemHere(memberId, cafeId, credits = 1) {
      const m = state.members[memberId];
      const bal = select.balance(memberId);
      const here = select.cafeBalance(memberId, cafeId);
      const usedToday = select.usedToday(memberId, cafeId);
      const R = select.brandRules(cafeId);
      const limit = R.perMemberPerDay;
      const base = { member: m, left: bal.left, total: bal.total, here, usedToday, dailyLimit: limit };
      const no = (reason) => ({ ...base, ok: false, reason, message: MESSAGES[reason](m, { here, credits, limit, bal, cafeId }) });
      // The café paused member cups (busy rush): nothing redeems until it ends
      if (select.isPaused(cafeId)) return no("paused");
      if (bal.left <= 0 || !m.plan) return no("no-cups");
      if (m.plan.paused) return no("plan-paused");
      // Brand cups work only at that brand. Explorer works at any partner brand.
      if (m.plan.type === "brand" && !here.here) return no("not-brand");
      if (here.type === "mycafes" && !here.reserved && !here.bonus) return no("not-reserved");
      if (here.type === "mycafes" && here.left <= 0) return no("reserved-used");
      if (here.type === "explorer" && here.today + credits > here.dailyLimit) return no("pack-daily");
      if (usedToday >= limit) return no("daily-limit");
      // The café's own cap on member cups a day
      if (select.cafeCupsToday(cafeId) + credits > R.branchCupsPerDay) return no("cafe-cap");
      if (here.left < credits || usedToday + credits > limit) return no("not-enough");
      return { ...base, ok: true };
    },

    /** My cafés pricing: each venue's cups at its band's per-cup price
        (BANDS myCafesPrice). savings: against the counter, the venue's latte
        for Classic, the average of its drinks in that band otherwise. */
    customPrice(allocation = state.builder, bands = state.builderBands) {
      const { minCupsTotal } = state.rules;
      let cups = 0, price = 0, counter = 0;
      Object.entries(allocation).forEach(([id, n]) => {
        if (!n || !select.venue(id)) return;
        const band = select.band(bands?.[id]);
        cups += n;
        price += n * band.myCafesPrice;
        counter += n * select.venueRefPrice(id, band.id);
      });
      return {
        cups,
        price,
        counter,
        savings: Math.max(0, counter - price),
        meetsMinimum: cups >= minCupsTotal,
        cupsShort: Math.max(0, minCupsTotal - cups),
        atMaximum: cups >= state.rules.maxCupsTotal,
      };
    },
    /** Cafés for My cafés, one per venue: single cafés, and each chain as one (Double Shot, any branch). */
    venues: () => venues().map((v) => ({ id: v.id, name: venueName(v.id), area: v.area, brandId: v.brandId || v.id })),
    venue: (id) => select.venues().find((v) => v.id === id) || null,
    venueName,
    venueOf,
    /** The bands a venue actually serves, in order (from its menu). */
    venueBands(id) {
      const b = state.brands[venueOf(id)];
      const served = new Set((b?.menu || []).map((d) => select.itemBand(d)?.id).filter(Boolean));
      return state.bands.filter((x) => served.has(x.id));
    },
    /** What a cup costs at the counter here: the latte for Classic, else the average drink in that band. */
    venueRefPrice(id, bandId) {
      const b = state.brands[venueOf(id)];
      if (!b) return 0;
      if (bandId === state.bands[0].id) {
        const c = state.cafes[id] || select.branches(b.id)[0];
        return c?.price || 0;
      }
      const prices = b.menu.filter((d) => select.itemBand(d)?.id === bandId).map((d) => Math.max(d.hot || 0, d.iced || 0));
      return prices.length ? Math.round(prices.reduce((n, x) => n + x, 0) / prices.length) : 0;
    },

    /** Savings for an Explorer tier: Classic tiers against the average latte across cafés,
        higher tiers against the average drink in their top band. */
    tierSavings(tierId) {
      const tier = select.tier(tierId);
      const club = select.clubCafes();
      let prices = club.map((c) => c.price);
      if (tier.maxBand !== state.bands[0].id) {
        prices = club.flatMap((c) => select.brandFor(c.id).menu.filter((d) => select.itemBand(d)?.id === tier.maxBand).map((d) => Math.max(d.hot || 0, d.iced || 0)));
      }
      const avg = prices.reduce((n, x) => n + x, 0) / (prices.length || 1);
      return Math.max(0, roundTo(tier.cups * avg - tier.price, state.rules.roundTo));
    },

    /** Current rotating pass for a member. */
    pass(memberId = state.memberId, at = Date.now()) {
      const period = state.rules.passRotateSeconds * 1000;
      const win = Math.floor(at / period);
      const code = String(fnv1a(`${memberId}:${win}`) % 1000000).padStart(6, "0");
      const expiresAt = (win + 1) * period;
      return {
        code,
        payload: `LCC1:${memberId}:${code}`, // what the QR encodes
        expiresAt,
        secondsLeft: Math.max(0, Math.ceil((expiresAt - at) / 1000)),
        period: state.rules.passRotateSeconds,
      };
    },

    /** Member coffees (counter cups, collected pickups, pass sales; undone
        ones left out) between two times, oldest first. Read only: the Pass
        tab's "Coffees in December" and the Profile calendar. */
    memberCoffees(memberId = state.memberId, from = 0, to = Infinity) {
      return (byMember.get(memberId) || []).filter((e) => isMemberCoffee(e) && e.at >= from && e.at < to).sort((a, b) => a.at - b.at);
    },

    /** The Pass member QR: the member code plus a two-digit ending that
        changes with each 30-second window ("LCC-0042-17"). The counter reads
        the member number and ignores the ending (memberByNo).
        // BACKEND: signed 30-second token (the server signs memberNo + window) */
    passQr(memberId = state.memberId, at = Date.now()) {
      const m = state.members[memberId];
      const period = state.rules.passRotateSeconds * 1000;
      const win = Math.floor(at / period);
      const ending = String(fnv1a(`qr:${memberId}:${win}`) % 100).padStart(2, "0");
      const expiresAt = (win + 1) * period;
      return {
        win, ending,
        payload: m?.memberNo != null ? `LCC-${String(m.memberNo).padStart(4, "0")}-${ending}` : null,
        expiresAt,
        msLeft: Math.max(0, expiresAt - at),
        secondsLeft: Math.max(0, Math.ceil((expiresAt - at) / 1000)),
        period: state.rules.passRotateSeconds,
      };
    },

    /* ---------------- LCC Pass and cup packs ----------------
       The Pass: one coffee a day at the member price (list price less
       planConfig.pass.discount), paid to the café; a pass-sale entry, no
       cups, no LCC payout. Packs: cups for a band, planConfig.packDays
       days, no auto-renew. "This month" for a Pass member is the pass
       month (cycleStartedAt to renewsAt).                               */
    planConfig: () => state.planConfig,
    isPass: (memberId = state.memberId) => state.members[memberId]?.plan?.type === "pass",
    isPack: (plan) => plan?.type === "explorer",
    /** What a Pass member pays the café for a drink at this list price. With a
        branch (and drink), the café's own member offer applies: its percent if
        the drink and the hour are in the offer, else the menu price. */
    memberPrice: (listPrice, branchId = null, drinkId = null, at = Date.now()) =>
      Math.round(listPrice * (1 - (branchId ? select.offerDiscount(branchId, drinkId, at) : state.planConfig.pass.discount))),

    /* ---------------- Member offer (Community-first pass) ----------------
       Each café sets its own: brand.memberOffer { percent, appliesTo: "all" |
       [drinkIds], hours: "all day" | { from: "16:00", to: "19:00" } }. A brand
       without one gets planConfig.pass.discount, every drink, all day.     */
    memberOffer(id, draft = null) {
      const b = state.brands[id] || select.brandFor(id);
      const own = draft || b?.memberOffer; // draft: Admin's "Members will read" preview, not saved
      const o = own ? clone(own) : { percent: Math.round(state.planConfig.pass.discount * 100), appliesTo: "all", hours: "all day" };
      const toMin = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
      const hoursText = o.hours === "all day" || !o.hours ? "all day" : `${fmt.clock(toMin(o.hours.from))} – ${fmt.clock(toMin(o.hours.to))}`;
      const some = Array.isArray(o.appliesTo);
      const one = some && o.appliesTo.length === 1 ? (b?.menu.find((d) => d.id === o.appliesTo[0])?.name || "one drink") : null;
      const what = some ? (one || `${o.appliesTo.length} chosen drinks`) : "any drink";
      return { ...o, brandId: b?.id || null, custom: !!own, hoursText, what, one, count: some ? o.appliesTo.length : null, discount: o.percent / 100,
        text: `${o.percent}% off ${what}${hoursText === "all day" ? ", all day" : `, ${hoursText}`}`, short: `${o.percent}% off ${what}` };
    },
    /** Whether Three Pours has the café live or paused (Admin, Dashboards pass): "live" | "paused".
        A paused café takes no member offers or pack cups; members pay the menu price.
        // BACKEND: brands.listing (admin-only column), with an audit row per change */
    listing(id) {
      const b = state.brands[id] || select.brandFor(id);
      return b?.listing || "live";
    },
    /** What a Pass member reads about a café's offer (the café and brand pages, and
        Admin's "Members will read"): "20% off one drink a day with your Pass."
        limit: drinks a day (Plus: 2, same visit). draft: an unsaved offer.
        who: "pass" (a Pass member), "free" (a free account: "… with the Pass"),
        "guest" (signed out: "Members: …"); the same words for everyone. */
    offerMemberLine(id, { limit = 1, draft = null, who = "pass" } = {}) {
      const o = select.memberOffer(id, draft);
      const n = limit > 1 ? "two" : "one";
      const what = o.one ? `${o.one}, ${n} a day` : o.count ? `${n} of ${o.count} chosen drinks a day` : `${n} drink${limit > 1 ? "s" : ""} a day`;
      const when = o.hoursText === "all day" ? "" : `, ${o.hoursText}`;
      const core = `${o.percent}% off ${what}${limit > 1 ? ", same visit" : ""}${when}`;
      if (who === "guest") return `Members: ${core}.`;
      if (who === "free") return `${core} with the Pass.`;
      return `${core} with your Pass.`;
    },
    /** The share off this drink at this branch right now (0 when the offer doesn't cover it). */
    offerDiscount(branchId, drinkId = null, at = Date.now()) {
      const o = select.memberOffer(branchId);
      if (drinkId && Array.isArray(o.appliesTo) && !o.appliesTo.includes(drinkId)) return 0;
      if (o.hours && o.hours !== "all day") {
        const toMin = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
        const d = new Date(at);
        const nowMin = d.getHours() * 60 + d.getMinutes();
        const from = toMin(o.hours.from), to = toMin(o.hours.to);
        const inside = from <= to ? nowMin >= from && nowMin < to : nowMin >= from || nowMin < to;
        if (!inside) return 0;
      }
      return o.discount;
    },
    /** The Pass tier for a member id, a member or a plan: planConfig.pass or planConfig.plus. */
    passTier(x = state.memberId) {
      const plan = typeof x === "string" ? state.members[x]?.plan : x?.type ? x : x?.plan;
      return plan?.tier === "plus" ? state.planConfig.plus : state.planConfig.pass;
    },
    /** A member's pass sales (not undone), oldest first, from `since`. */
    passSales(memberId = state.memberId, since = 0, until = Infinity) {
      return (byMember.get(memberId) || []).filter((e) => e.type === "pass-sale" && !e.undone && e.at >= since && e.at < until).sort((a, b) => a.at - b.at);
    },
    /** Today's member coffees, at every café: { used, count, limit, left, entries, first, last, entry }.
        Read from the ledger by LCC.ledger.passDay (ledger.js); 1 a day on the Pass, 2 on Plus. */
    passToday(memberId = state.memberId, at = Date.now()) {
      if (LCC.ledger?.passDay) return LCC.ledger.passDay(state.members[memberId], at);
      const list = select.passSales(memberId, startOfDay(at), startOfDay(at) + 24 * 60 * MIN);
      const limit = select.passTier(memberId).dailyLimit;
      return { used: list.length >= limit, count: list.length, entries: list, first: list[0] || null, last: list[list.length - 1] || null, entry: list[list.length - 1] || null, limit, left: Math.max(0, limit - list.length) };
    },
    /** Has this member's Pass ended (not renewed by renewsAt)? */
    passEnded: (memberId = state.memberId, at = Date.now()) => {
      const m = state.members[memberId];
      return m?.plan?.type === "pass" && !!m.renewsAt && m.renewsAt <= at;
    },
    /** One clear status for a Pass member, for the counter and the member's pass.
        state: available | second (Plus, same visit) | visit (Plus, second cup
        elsewhere or too late) | used | ended | suspended | paused.
        branchId: the counter asking (the second Plus cup must be the same
        branch, within secondCupMinutes of the first). title is the counter's
        words; allowance is "2 today · 1 left" on Plus.                     */
    passStatus(memberId, branchId = null, at = Date.now()) {
      const m = state.members[memberId];
      const T = select.passTier(m);
      const day = select.passToday(memberId, at);
      const allowance = T.dailyLimit > 1 ? `${T.dailyLimit} today · ${day.left} left` : "";
      const base = { tier: T, day, count: day.count, limit: T.dailyLimit, left: day.left, allowance, cupNo: day.count + 1 };
      const name = m?.firstName || "They";
      if (m?.suspended) return { ...base, state: "suspended", ok: false, title: "Suspended. Ask them to contact Three Pours.", line: `${name} can pay the full price as usual.` };
      if (branchId && select.listing(branchId) === "paused") return { ...base, state: "cafe-paused", ok: false, title: "Paused by Three Pours", line: "Member offers are off at this café for now. Ring this one up at the menu price." };
      if (select.passEnded(memberId, at)) return { ...base, state: "ended", ok: false, title: `Pass ended ${fmt.shortDate(m.renewsAt)}. They can renew in the app.`, line: "Ring this one up at the menu price." };
      if (m?.plan?.paused) return { ...base, state: "paused", ok: false, title: "Plan paused", line: `${name} paused their pass. They can resume it in the app.` };
      if (day.used) {
        const e = day.last;
        return { ...base, state: "used", ok: false, title: `Used today at ${select.pickupPlace(e.cafeId)} · ${fmt.time(e.at)}`, line: `Another one is full price; the next member coffee is tomorrow.` };
      }
      if (!day.count) return { ...base, state: "available", ok: true, title: "Available today", line: `${name} pays the member price. No cup is used.` };
      // Plus, second cup: the same visit only
      const first = day.first;
      const until = first.at + (T.secondCupMinutes || 0) * MIN;
      const sameVisit = !branchId || (first.cafeId === branchId && at <= until);
      if (!sameVisit) return { ...base, state: "visit", ok: false, title: "Second cup is for the same visit only.", line: `The first was at ${select.pickupPlace(first.cafeId)} · ${fmt.time(first.at)}. This one is full price.`, until };
      return { ...base, state: "second", ok: true, title: "Available today", line: `Second cup, same visit, until ${fmt.time(until)}. It can be for a friend.`, until };
    },
    /** Savings in the member's pass month: { saved, coffees, listTotal, paid, price, paidOff, progress }. */
    passMonth(memberId = state.memberId, at = Date.now()) {
      const m = state.members[memberId];
      const P = select.passTier(m);
      const since = m?.plan?.type === "pass" ? m.cycleStartedAt : monthStartOf(at);
      const list = select.passSales(memberId, since, at + 1);
      const listTotal = list.reduce((n, e) => n + e.listPrice, 0);
      const paid = list.reduce((n, e) => n + e.memberPrice, 0);
      const saved = listTotal - paid;
      return { since, coffees: list.length, entries: list, listTotal, paid, saved, price: P.price, paidOff: saved >= P.price, progress: Math.min(1, saved / P.price) };
    },
    /** After `after` member coffees in a month: what a pack would have saved,
        per cup at the pack's price (plus top-ups above its band), against what
        the member paid (member prices plus the Pass). null when it wouldn't. */
    passVsPack(memberId = state.memberId, packId = "classic16", after = 10, at = Date.now()) {
      const pm = select.passMonth(memberId, at);
      const pack = select.tier(packId);
      if (!pack || pm.coffees < after) return null;
      const cover = select.band(pack.maxBand).maxPrice;
      const packCost = pm.entries.reduce((n, e) => n + pack.price / pack.cups + Math.max(0, e.listPrice - cover), 0);
      const more = roundTo(pm.paid + pm.price - packCost, 10);
      return more > 0 ? { pack, more, coffees: pm.coffees } : null;
    },
    /** Pack cups used today, at any café: redeemed in that pack's cycle, plus cups held by open pickups. */
    packCupsToday(memberId, cycle, at = Date.now()) {
      const since = startOfDay(at);
      const redeemed = (byMember.get(memberId) || []).filter((e) => isRedeem(e) && e.cycle === cycle && e.at >= since && !e.bonus).reduce((n, e) => n + e.credits, 0);
      const held = openCupLines().reduce((n, l) => (l.memberId === memberId && l.cycle === cycle && l.at >= since ? n + l.credits : n), 0);
      return redeemed + held;
    },
    /** The Trial pack is once per person: true once any trial purchase exists. */
    trialUsed: (memberId = state.memberId) => (byMember.get(memberId) || []).some((e) => e.type === "purchase" && e.packId === "trial"),
    /** "Renews on 2 Dec" (Pass, brand and older plans) or "Use by 4 Jan" (packs, no auto-renew). */
    planDateLine(member = select.member(), { long = false } = {}) {
      if (!member?.plan) return "No plan yet";
      const d = long ? fmt.longDate(member.renewsAt) : fmt.shortDate(member.renewsAt);
      return member.plan.type === "explorer" && !state.planConfig.packAutoRenew ? `Use by ${d}` : `Renews on ${d}`;
    },

    /** Plan name and size for any member. */
    memberPlan(member) {
      const cups = select.balance(member.id).total;
      if (!member.plan) return { type: null, typeName: "No plan", name: "No plan yet", cups: 0 };
      if (member.plan.type === "mycafes") return { type: "mycafes", typeName: "My cafés", name: "My cafés", cups };
      if (member.plan.type === "brand") {
        const b = state.brands[member.plan.brandId];
        const bp = b.plans.find((x) => x.id === member.plan.planId);
        return { type: "brand", brandId: b.id, typeName: b.name, name: `${bp.cups} cups`, cups, planCups: bp.cups };
      }
      if (member.plan.type === "pass") { const T = select.passTier(member); return { type: "pass", tier: T.tier, typeName: T.name, name: T.name, cups }; }
      return { type: "explorer", typeName: "Cup pack", name: select.tier(member.plan.tierId)?.name || "Cup pack", cups };
    },

    /** One line for a member's plan: "Explorer · Regular", "My cafés", "Double Shot · 15 cups". */
    planLabel(member) {
      const p = select.memberPlan(member);
      if (!p.type) return "No plan yet";
      if (p.type === "explorer") return `Cup pack · ${p.name}`;
      if (p.type === "pass") return p.name;
      if (p.type === "brand") return `${p.typeName} · ${p.planCups} cups`;
      return "My cafés";
    },
    /** "Double Shot · 11 cups left · any branch" (brand plans), or null. */
    brandBalanceLine(memberId = state.memberId) {
      const m = state.members[memberId];
      if (m?.plan?.type !== "brand") return null;
      const left = Math.max(0, select.balance(memberId).left);
      return `${state.brands[m.plan.brandId].name} · ${fmt.cups(left)} left · any branch`;
    },

    /** Open or closed right now, from the café’s hours. Handles closing after midnight. */
    openState(cafe, at = Date.now()) {
      const toMin = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); };
      const open = toMin(cafe.hours.open);
      let close = toMin(cafe.hours.close);
      if (close <= open) close += 1440;
      const d = new Date(at);
      let nowMin = d.getHours() * 60 + d.getMinutes();
      if (nowMin < open && nowMin + 1440 < close) nowMin += 1440; // early hours, still open from yesterday
      const isOpen = nowMin >= open && nowMin < close;
      return {
        open: isOpen,
        label: isOpen ? `Open until ${fmt.clock(close)}` : `Closed, opens at ${fmt.clock(open)}`,
      };
    },

    /** Typical status at an hour, from busyByHour (8:00–23:00). Used by the map’s “Usually at 6 pm”. */
    usualStatus(cafe, hour = 18) {
      const v = cafe.busyByHour[hour - 8] ?? 0;
      return { level: v, status: v >= 0.7 ? "packed" : v >= 0.4 ? "moderate" : "quiet" };
    },

    /** Cafés tab: text search (name, area, drink) combined with filters.
        Every filter narrows the list (AND); area is a single choice.
        statuses: busy levels to keep (any of); tags: all must match.    */
    searchCafes({ query = "", areaId = null, openNow = false, quietNow = false, statuses = [], tags = [] } = {}, at = Date.now()) {
      // BACKEND: GET /cafes?q=:query&area=:areaId&open=1&status=quiet,moderate&tag=Roastery
      const norm = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
      const words = norm(query).split(/\s+/).filter(Boolean);
      return select.cafes().filter((c) => {
        if (areaId && c.area !== areaId) return false;
        if (openNow && !select.openState(c, at).open) return false;
        if (quietNow && c.status !== "quiet") return false;
        if (statuses.length && !statuses.includes(c.status)) return false;
        if (tags.length && !tags.every((t) => c.tags.includes(t))) return false;
        if (!words.length) return true;
        const hay = norm([c.name, c.branch || "", select.area(c.area).name, ...c.drinks.map((d) => d.name)].join(" "));
        return words.every((w) => hay.includes(w));
      });
    },

    /** Price and cups for a plan the member might buy.
        plan: { type: "explorer", tierId } | { type: "mycafes", allocation } */
    quote(plan) {
      // BACKEND: POST /plans/quote { plan } -> { name, cups, price, savings }
      if (plan.type === "brand") {
        const b = state.brands[plan.brandId];
        const bp = b.plans.find((x) => x.id === plan.planId);
        return { name: `${bp.cups} cups`, typeName: b.name, brandId: b.id, cups: bp.cups, price: bp.price, perCup: bp.price / bp.cups, savings: 0, meetsMinimum: true, cupsShort: 0 };
      }
      if (plan.type === "pass") {
        const P = select.passTier(plan);
        return { name: P.name, typeName: P.name, tier: P.tier, cups: 0, price: P.price, savings: 0, meetsMinimum: true, cupsShort: 0, pass: true };
      }
      if (plan.type === "explorer") {
        const t = select.tier(plan.tierId);
        return { name: t.name, typeName: "Cup pack", cups: t.cups, price: t.price, savings: select.tierSavings(t.id), meetsMinimum: true, cupsShort: 0, days: state.planConfig.packDays };
      }
      return { name: "My cafés", typeName: "My cafés", ...select.customPrice(plan.allocation || state.builder, plan.allocation ? plan.bands || {} : state.builderBands) };
    },

    /** Is this the plan the member is on now? */
    isCurrentPlan(plan, memberId = state.memberId) {
      const cur = state.members[memberId].plan;
      if (!cur || plan.type !== cur.type) return false;
      if (plan.type === "pass") return (plan.tier || "pass") === (cur.tier || "pass");
      if (plan.type === "explorer") return plan.tierId === cur.tierId;
      if (plan.type === "brand") return plan.brandId === cur.brandId && plan.planId === cur.planId;
      const a = plan.allocation || state.builder, b = cur.allocation || {};
      const ba = plan.allocation ? plan.bands || {} : state.builderBands, bb = cur.bands || {};
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      const bandOf = (x, k) => select.band(x[k]).id;
      return [...keys].every((k) => (a[k] || 0) === (b[k] || 0) && (!a[k] || bandOf(ba, k) === bandOf(bb, k)));
    },

    /* ---------------- The club: all earned by use, read from the ledger ---------------- */

    /** Member card, status, passport, badges and perks for one member. Lifetime, not per cycle. */
    club(memberId = state.memberId) {
      // BACKEND: a view over the ledger (lifetime redeems per member), plus members.member_no
      const m = state.members[memberId];
      const C = state.club;
      const redeems = (byMember.get(memberId) || []).filter(isMemberCoffee).map(asDrink); // cups and pass sales
      const firstAt = {};
      let cups = 0, morning = 0;
      const byArea = {};
      redeems.forEach((e) => {
        cups += e.credits;
        if (new Date(e.at).getHours() < 9) morning += e.credits;
        const area = state.cafes[e.cafeId]?.area;
        if (area) byArea[area] = (byArea[area] || 0) + e.credits;
        const v = venueOf(e.cafeId);
        if (!firstAt[v] || e.at < firstAt[v]) firstAt[v] = e.at;
      });
      const venueList = venues();
      const allCafes = venueList.length;
      const cafes = venueList.filter((v) => firstAt[v.id]).length;
      const founding = m.memberNo != null && m.memberNo <= C.foundingLimit;
      const goalOf = (g) => (g === "all" ? allCafes : g);

      // Status levels. A café count above the number of partner cafés means
      // "every partner café" until there are enough (Connoisseur: 10 or all).
      const levels = C.levels.map((l) => {
        const need = Math.min(l.cafes, allCafes);
        const line = l.line || (need < l.cafes ? `${l.cups} cups, at every partner café.` : `${l.cups} cups, at ${need} different cafés.`);
        return { ...l, cafes: need, line };
      });
      // The highest level whose every threshold is met
      let li = 0;
      levels.forEach((l, i) => { if (cups >= l.cups && cafes >= l.cafes) li = i; });
      const level = levels[li];
      const nextDef = levels[li + 1] || null;
      const next = nextDef && {
        ...nextDef,
        needs: [
          { key: "cups", have: cups, goal: nextDef.cups, label: `${Math.min(cups, nextDef.cups)} of ${nextDef.cups} cups` },
          ...(nextDef.cafes ? [{ key: "cafes", have: cafes, goal: nextDef.cafes, label: `${Math.min(cafes, nextDef.cafes)} of ${nextDef.cafes} cafés` }] : []),
        ],
      };

      // Passport: a stamp per partner café, with the date of the first cup there
      const marks = C.passportRewards.map(goalOf);
      const nextReward = marks.find((n) => n > cafes) || null;
      const passport = {
        count: cafes,
        total: allCafes,
        stamps: venueList.map((v) => ({ cafe: v, visited: !!firstAt[v.id], firstAt: firstAt[v.id] || null })),
        rewards: marks,
        nextReward,
      };

      const metric = (key) => {
        if (key === "cups") return cups;
        if (key === "cafes") return cafes;
        if (key === "morning") return morning;
        if (key === "founding") return founding ? 1 : 0;
        if (key.startsWith("area:")) return byArea[key.slice(5)] || 0;
        return 0;
      };
      // When each badge was earned: replay the redeems in order until its goal is met
      const earnedAt = {};
      if (founding) earnedAt.founding = m.memberSince || m.cycleStartedAt || null;
      {
        const run = { cups: 0, morning: 0, cafes: new Set(), area: {} };
        const runMetric = (key) => {
          if (key === "cups") return run.cups;
          if (key === "cafes") return run.cafes.size;
          if (key === "morning") return run.morning;
          if (key.startsWith("area:")) return run.area[key.slice(5)] || 0;
          return 0;
        };
        redeems.slice().sort((a, b) => a.at - b.at).forEach((e) => {
          run.cups += e.credits;
          if (new Date(e.at).getHours() < 9) run.morning += e.credits;
          run.cafes.add(e.cafeId);
          const area = state.cafes[e.cafeId]?.area;
          if (area) run.area[area] = (run.area[area] || 0) + e.credits;
          C.badges.forEach((b) => { if (!earnedAt[b.id] && b.metric !== "founding" && runMetric(b.metric) >= goalOf(b.goal)) earnedAt[b.id] = e.at; });
        });
      }
      const badges = C.badges.map((b) => {
        const goal = goalOf(b.goal);
        const have = metric(b.metric);
        const earned = have >= goal;
        return { ...b, goal, have: Math.min(have, goal), earned, earnedAt: earned ? earnedAt[b.id] || null : null };
      });

      const rank = (id) => C.levels.findIndex((l) => l.id === id);
      const hasPerk = (p) => (p.for === "founding" ? founding : rank(level.id) >= rank(p.for));
      // Used / expired: optional fields, none seeded. m.perksUsed = { perkId: timestamp }; perk.expiresAt = timestamp.
      // BACKEND: perk claims become a table (member, perk, café, at); expiry comes with the perk
      const now = Date.now();
      const perks = C.perks.map((p) => {
        const usedAt = (m.perksUsed || {})[p.id] || null;
        const expiresAt = p.expiresAt || null;
        const state_ = usedAt ? "used" : expiresAt && expiresAt < now ? "expired" : "ready";
        return { ...p, cafe: state.cafes[p.cafeId], unlocked: hasPerk(p), audience: p.for === "founding" ? "Founding Members" : levels[rank(p.for)].plural, usedAt, expiresAt, state: state_ };
      });

      return {
        member: m,
        levels,
        memberNo: m.memberNo,
        number: m.memberNo != null ? fmt.memberNo(m.memberNo) : null,
        founding,
        since: m.memberSince || m.cycleStartedAt,
        level,
        next,
        cups,
        morning,
        cafes,
        passport,
        badges,
        perks,
        // BACKEND: invite codes are issued per member and checked at sign-up
        inviteCode: select.inviteCode(m),
      };
    },

    /** Perks a member can claim at one café (café view greeting). */
    perksAt(memberId, cafeId) {
      return select.club(memberId).perks.filter((p) => p.cafeId === cafeId && p.unlocked);
    },

    /** Who an invite code belongs to, if anyone. */
    inviter(code) {
      const norm = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const c = norm(code);
      if (!c) return null;
      return Object.values(state.members).find((m) => m.memberNo != null && !m.background && norm(select.inviteCode(m)) === c) || null;
    },

    /** One gathering, as this member sees it: seats, RSVP state, priority window. */
    gathering(id, memberId = state.memberId, at = Date.now()) {
      // BACKEND: GET /gatherings/:id (seat count from the rsvps table)
      const g = state.club.gatherings.find((x) => x.id === id);
      if (!g) return null;
      const cafe = state.cafes[g.cafeId];
      const by = state.rsvps[id] || {};
      const live = Object.values(by).filter((r) => r.going).length;
      const taken = Math.min(g.seats, (g.taken || 0) + live);
      const past = g.at < at;
      const club = select.club(memberId);
      const priority = club.founding || club.level.id === "connoisseur";
      const opensAt = g.at - (g.priorityDays || 0) * 24 * 60 * MIN;
      const openToAll = at >= opensAt;
      const going = !!by[memberId]?.going;
      const left = g.seats - taken;
      return {
        ...g, cafe, area: state.areas.find((a) => a.id === cafe.area), past, taken, left, going, priority, opensAt, openToAll,
        canRsvp: !past && !going && left > 0 && (openToAll || priority),
      };
    },
    /* ---------------- Café gatherings (Community-first pass) ----------------
       Ticketed workshops, cuppings and Circles that a café hosts
       (brand.gatherings). Tickets and check-ins are ledger entries: ticket
       (cups 0, price, gatheringId) and event-cup (cups 0, value: what The
       Round pays the café for the included coffee). Seats left come from
       the ticket entries.                                                */
    ticketIndex() {
      if (ticketCache.len === state.ledger.length) return ticketCache;
      const byGathering = new Map(), checkIn = new Map();
      state.ledger.forEach((e) => {
        if (e.type === "ticket") { if (!byGathering.has(e.gatheringId)) byGathering.set(e.gatheringId, []); byGathering.get(e.gatheringId).push(e); }
        else if (e.type === "event-cup") checkIn.set(e.ticketId, e);
      });
      ticketCache = { len: state.ledger.length, byGathering, checkIn };
      return ticketCache;
    },
    /** One café gathering as this member sees it. */
    brandGathering(id, memberId = state.memberId, at = Date.now()) {
      let g = null;
      for (const b of Object.values(state.brands)) { g = (b.gatherings || []).find((x) => x.id === id); if (g) break; }
      if (!g) return null;
      const ix = select.ticketIndex();
      const tickets = ix.byGathering.get(id) || [];
      const cafe = state.cafes[g.cafeId];
      const mine = tickets.find((t) => t.memberId === memberId) || null;
      const endsAt = g.at + (g.durationMin || 90) * MIN;
      const taken = tickets.length;
      return {
        ...g, cafe, brand: state.brands[g.brandId], area: state.areas.find((a) => a.id === cafe?.area), tickets, taken, left: Math.max(0, g.seats - taken),
        endsAt, past: endsAt < at, started: g.at <= at, today: startOfDay(g.at) === startOfDay(at), mine, checkedIn: mine ? ix.checkIn.get(mine.id) || null : null,
        canBook: !mine && endsAt > at && taken < g.seats,
        place: cafe ? select.pickupPlace(cafe.id) : "",
        typeLabel: { workshop: "Workshop", cupping: "Cupping", circle: "Circle", reading: "Reading", run: "Run" }[g.type] || "Gathering",
      };
    },
    /** Café gatherings, soonest first. upcoming: not finished yet. */
    brandGatherings({ brandId = null, branchId = null, upcoming = true, at = Date.now() } = {}) {
      return Object.values(state.brands).filter((b) => !brandId || b.id === brandId).flatMap((b) => b.gatherings || [])
        .filter((g) => !branchId || g.cafeId === branchId)
        .map((g) => select.brandGathering(g.id, state.memberId, at))
        .filter((g) => g && (upcoming ? !g.past : true))
        .sort((a, b) => a.at - b.at);
    },
    /** This member's tickets, soonest first: { ticket, gathering, checkIn }. */
    ticketsOf(memberId = state.memberId) {
      return (byMember.get(memberId) || []).filter((e) => e.type === "ticket")
        .map((t) => ({ ticket: t, gathering: select.brandGathering(t.gatheringId, memberId), checkIn: select.ticketIndex().checkIn.get(t.id) || null }))
        .filter((x) => x.gathering).sort((a, b) => a.gathering.at - b.gathering.at);
    },
    ticket(ticketId) {
      const t = state.ledger.find((e) => e.id === ticketId && e.type === "ticket");
      return t ? { ticket: t, gathering: select.brandGathering(t.gatheringId, t.memberId), checkIn: select.ticketIndex().checkIn.get(t.id) || null } : null;
    },
    /** What a ticket's QR says, and the reference the counter reads out. */
    ticketPayload: (t) => `LCC-TKT:${t.id}`,
    ticketRef: (t) => select.redemptionRef(t),
    /** The counter: today's gatherings at a branch, each with its guest list. */
    gatheringsToday(branchId, at = Date.now()) {
      return select.brandGatherings({ branchId, upcoming: false, at }).filter((g) => g.today).map((g) => ({
        ...g,
        guests: g.tickets.map((t) => ({ ticket: t, member: state.members[t.memberId], checkIn: select.ticketIndex().checkIn.get(t.id) || null }))
          .filter((x) => x.member).sort((a, b) => (a.member.firstName || "").localeCompare(b.member.firstName || "")),
      }));
    },
    /** Owner dashboard: gatherings at a brand (or one branch) this month. */
    gatheringStats(brandId, branchId = null, at = Date.now()) {
      const since = monthStartOf(at);
      const until = addMonths(since, 1);
      const all = select.brandGatherings({ brandId, branchId, upcoming: false, at });
      const ids = new Set(all.map((g) => g.id));
      const ix = select.ticketIndex();
      const cups = state.ledger.filter((e) => e.type === "event-cup" && ids.has(e.gatheringId) && e.at >= since && e.at < until);
      const upcoming = all.filter((g) => !g.past);
      const booked = upcoming.reduce((n, g) => n + g.tickets.filter((t) => !ix.checkIn.has(t.id)).length, 0);
      // New faces: their first coffee at this brand was the gathering's; came back: a coffee here since
      const brandBranches = new Set(select.branches(brandId).map((c) => c.id));
      const coffee = (e) => (e.type === "redeem" || e.type === "pass-sale" || e.type === "event-cup") && !e.undone && brandBranches.has(e.cafeId);
      const faces = new Map();
      cups.forEach((e) => {
        const mine = (byMember.get(e.memberId) || []).filter(coffee);
        const before = mine.some((x) => x.at < e.at && x.type !== "event-cup");
        if (before || faces.has(e.memberId)) return;
        faces.set(e.memberId, mine.some((x) => x.at > e.at && x.type !== "event-cup"));
      });
      return {
        upcoming, past: all.filter((g) => g.past),
        served: cups.length, owed: cups.reduce((n, e) => n + (e.value || 0), 0),
        booked, guaranteed: upcoming.reduce((n, g) => n + g.tickets.filter((t) => !ix.checkIn.has(t.id)).length * (g.coffeeValue || 0), 0),
        newFaces: faces.size, cameBack: [...faces.values()].filter(Boolean).length,
        requests: state.hostRequests.filter((r) => r.brandId === brandId && (!branchId || r.branchId === branchId)),
      };
    },

    gatherings(at = Date.now()) {
      // Invitation-only evenings (Beans) aren't listed
      const all = state.club.gatherings.filter((g) => !g.inviteOnly).sort((a, b) => a.at - b.at);
      return { next: all.find((g) => g.at >= at) || null, past: all.filter((g) => g.at < at).reverse() };
    },

    /* ---------------- Café partner view ---------------- */

    drinkCategories: () => state.drinkCategories,

    /** Member cups are paused at this café right now? */
    isPaused: (cafeId, at = Date.now()) => (state.cafes[cafeId]?.pausedUntil || 0) > at,

    /** Cups redeemed at a café today (two-cup drinks count twice), plus cups held by open pickup orders. */
    cafeCupsToday(cafeId) {
      const since = startOfToday();
      return state.ledger.reduce((n, e) => (isRedeem(e) && e.cafeId === cafeId && e.at >= since ? n + e.credits : n), 0)
        + openCupLines().reduce((n, l) => (l.cafeId === cafeId && l.at >= since ? n + l.credits : n), 0);
    },

    /** Auto busy level: estimated from cups redeemed here in the last 30 min. */
    busyEstimate(cafeId, at = Date.now()) {
      const since = at - 30 * MIN;
      const cups = state.ledger.reduce((n, e) => (isRedeem(e) && e.cafeId === cafeId && e.at >= since && e.at <= at ? n + e.credits : n), 0);
      return { cups, status: cups >= 5 ? "packed" : cups >= 2 ? "moderate" : "quiet" };
    },

    /** A short reference for one redemption, the same on every device: "DS-7K2Q". */
    redemptionRef(entry) {
      const b = state.brands[entry.brandId] || state.brands[state.cafes[entry.cafeId]?.brandId];
      let h = fnv1a(`${entry.id}:ref`);
      let tail = "";
      for (let i = 0; i < 4; i++) { tail += CODE_CHARS[h % CODE_CHARS.length]; h = Math.floor(h / CODE_CHARS.length); }
      return `${b?.monogram || "REF"}-${tail}`;
    },

    /** What a member cup covers here, in one plain sentence. */
    coversLine(cafeId = state.partnerCafeId) {
      const b = select.brandFor(cafeId);
      const c = select.band(state.bands[0].id);
      return `${c.label} drinks, up to ${fmt.rs(c.maxPrice)}. Above that, the member pays the difference at the till.`;
    },

    /* ---------------- Partners: brands, branches, the counter and the dashboard ----------------
       // BACKEND: these become API reads: GET /brands/:id, /branches/:id, /members/search,
       //   /brands/:id/members, /brands/:id/live, /brands/:id/statement, /brands/:id/insights */

    branch: (id) => state.cafes[id] || null,
    /** "Double Shot Gulberg"; a single café is just its name. */
    branchName: (id) => select.pickupPlace(id),
    /** The brand's limits for one branch. */
    brandRules(cafeId) {
      return select.brandFor(cafeId)?.rules || { perMemberPerDay: state.rules.dailyLimitPerCafe, branchCupsPerDay: 999 };
    },
    staffMember(staffId) {
      for (const id of state.cafeOrder) { const s = (state.cafes[id].staff || []).find((x) => x.id === staffId); if (s) return { ...s, branchId: id }; }
      return null;
    },
    /** Who a PIN belongs to at this brand: the owner (every branch) or a branch manager. */
    pinRole(brandId, pin) {
      const b = state.brands[brandId];
      const p = String(pin || "");
      if (!b || !p) return null;
      if (p === b.ownerPin) return { role: "owner", brandId };
      for (const c of select.branches(brandId)) {
        const s = (c.staff || []).find((x) => x.role === "manager" && x.pin === p);
        if (s) return { role: "manager", brandId, branchId: c.id, staff: s };
      }
      return null;
    },
    /** The branch a counter setup code belongs to ("DS-GUL", "KB-01"). */
    branchBySetupCode(code) {
      const k = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      return k ? select.cafes().find((c) => String(c.setupCode || "").replace(/[^A-Z0-9]/g, "") === k) || null : null;
    },
    fullName: (m) => (m ? [m.firstName, m.lastName].filter(Boolean).join(" ") : "Member"),

    /** Every plan a member holds, each with its own cycle and balance. */
    plansOf(memberId) {
      const m = state.members[memberId];
      if (!m) return [];
      const main = m.plan ? [{ key: "main", plan: m.plan, cycle: m.cycle, cycleStartedAt: m.cycleStartedAt, renewsAt: m.renewsAt }] : [];
      return [...main, ...(m.extraPlans || []).map((x, i) => ({ key: `x${i}`, ...x }))].map((p) => ({ ...p, ...select.planSummary(memberId, p) }));
    },
    /** One plan's cups this cycle: bought (and complimentary), and left. */
    planSummary(memberId, p) {
      const es = (byMember.get(memberId) || []).filter((e) => e.cycle === p.cycle);
      return { total: sumCups(es.filter((e) => e.type === "purchase" || e.type === "reward")), left: Math.max(0, sumCups(es)), name: select.planName(p.plan) };
    },
    /** "Double Shot plan", "Explorer", "My cafés". */
    planName(plan) {
      if (!plan) return "No plan";
      if (plan.type === "brand") return `${state.brands[plan.brandId]?.name || "Brand"} plan`;
      if (plan.type === "pass") return select.passTier(plan).name;
      return plan.type === "explorer" ? select.tier(plan.tierId)?.name || "Cup pack" : "My cafés";
    },

    /** Can this member have a cup at this branch now, and from which plan?
        Plans are tried in order: this brand's plan, Explorer (up to the cap
        at this brand a cycle), My cafés cups reserved here, complimentary
        cups. Then the branch's pause, the daily limit and its daily cap.
        title is the plain words the counter shows ("Daily limit reached at
        this branch"); line says what to do next.                        */
    counterCheck(memberId, branchId, at = Date.now()) {
      const m = state.members[memberId];
      const cafe = state.cafes[branchId];
      const b = select.brandFor(branchId);
      const R = b.rules;
      const cap = state.rules.explorerCapPerCafe;
      const ids = select.branches(b.id).map((c) => c.id);
      const plans = select.plansOf(memberId);
      const mine = byMember.get(memberId) || [];
      const options = [];
      plans.forEach((p) => {
        if (p.plan.type === "brand") {
          if (p.plan.brandId === b.id) options.push({ ...p, rank: 0, here: p.left, why: p.left ? null : "empty" });
        } else if (p.plan.type === "explorer") {
          const used = mine.filter((e) => isRedeem(e) && e.cycle === p.cycle && ids.includes(e.cafeId)).reduce((n, e) => n + e.credits, 0)
            + ids.reduce((n, id) => n + select.heldCups(memberId, id, { cycle: p.cycle }), 0);
          // Cup packs: all of the pool here (cap = what's left, for the counter's line), one cup a day
          const today = select.packCupsToday(memberId, p.cycle, at);
          const daily = today >= state.planConfig.packDailyLimit;
          options.push({ ...p, rank: 1, used, cap: p.left, here: daily ? 0 : p.left, why: !p.left ? "empty" : daily ? "pack-daily" : null });
        } else if (p.plan.type === "mycafes") {
          const es = mine.filter((e) => e.cycle === p.cycle);
          const here = (e) => e.cafeId && venueOf(e.cafeId) === venueOf(branchId); // a chain's cups work at any branch
          const reserved = sumCups(es.filter((e) => e.type === "purchase" && here(e)));
          const leftHere = sumCups(es.filter((e) => here(e) && !e.bonus));
          const bonus = Math.max(0, sumCups(es.filter((e) => !e.cafeId || e.bonus)));
          if (reserved || bonus) options.push({ ...p, rank: 2, reserved, here: leftHere > 0 ? leftHere : bonus, bonus: leftHere <= 0 && bonus > 0, why: leftHere > 0 || bonus > 0 ? null : "empty" });
        } else if (p.plan.type === "pass" && p.left > 0) {
          options.push({ ...p, rank: 3, here: p.left, bonus: true, why: null }); // complimentary cups (Beans, passport)
        }
      });
      options.sort((x, y) => x.rank - y.rank);
      const usedToday = select.usedToday(memberId, branchId);
      const base = { member: m, brand: b, plans, options, usedToday, limit: R.perMemberPerDay };
      const no = (reason, title, line) => ({ ...base, ok: false, reason, title, line });
      const usable = options.filter((o) => o.here > 0 && !o.plan.paused);
      const name = m.firstName;
      if (m.suspended) return no("suspended", "Suspended. Ask them to contact Three Pours.", `${name} can pay the full price as usual.`);
      if (select.listing(branchId) === "paused") return no("cafe-paused", "Paused by Three Pours", `Member offers and pack cups are off at this café for now. ${name} can pay the menu price.`);
      if (select.isPaused(branchId, at)) return no("paused", `Member cups paused until ${fmt.time(cafe.pausedUntil)}`, `${name} can pay as usual, or come back after.`);
      if (!plans.length) return no("no-plan", "No plan yet", `${name} hasn’t bought a plan yet. They can pay as usual.`);
      if (!options.length && plans.every((p) => p.plan.type === "pass")) {
        // BACKEND: the counter records this as a pass sale (actions.recordPassSale), not a cup.
        // The daily limit counts every café (LCC.ledger.passDay); Plus's second cup is the same visit only.
        const ps = select.passStatus(memberId, branchId, at);
        const reason = { available: "pass", second: "pass", used: "pass-used", visit: "pass-used", ended: "pass-ended", suspended: "suspended", paused: "plan-paused" }[ps.state];
        return { ...no(reason, ps.title, ps.line), pass: ps };
      }
      if (!options.length) {
        const where = [...new Set(plans.map((p) => (p.plan.type === "brand" ? state.brands[p.plan.brandId].name : p.plan.type === "mycafes" ? "the cafés in their plan" : "partner cafés")))];
        return no("not-here", `Not on a plan here`, `${name}’s cups are for ${where.join(" and ")}. They can pay as usual.`);
      }
      if (!usable.length) {
        if (options.some((o) => o.plan.paused && o.left > 0)) return no("plan-paused", "Plan paused", `${name} paused their plan. They can resume it in the app.`);
        if (options.some((o) => o.why === "pack-daily")) return no("daily-limit", "Today’s pack cup is used", `${name} has had ${fmt.cups(state.planConfig.packDailyLimit)} from their pack today. It resets tomorrow; they can pay as usual.`);
        return no("no-cups", "No cups left", `${name} has no cups left this month. They can top up in the app.`);
      }
      if (usedToday >= R.perMemberPerDay) return no("daily-limit", "Daily limit reached at this branch", `${name} has had ${fmt.cups(R.perMemberPerDay)} here today. It resets tomorrow.`);
      if (select.cafeCupsToday(branchId) >= R.branchCupsPerDay) return no("cafe-cap", "Member cups used up for today", `This branch takes ${R.branchCupsPerDay} member cups a day. They start again tomorrow.`);
      return { ...base, ok: true, plan: usable[0], cupsHere: usable[0].here };
    },

    /** The drink a member has most often at this brand (newest breaks a tie), or null. */
    usualDrink(memberId, brandId) {
      const counts = {};
      (byMember.get(memberId) || []).forEach((e) => {
        if (!isMemberCoffee(e) || state.cafes[e.cafeId]?.brandId !== brandId) return;
        const item = select.menuItem(brandId, e.drinkId);
        if (!item) return;
        const t = select.servedTemp(item, e.temp);
        const k = `${item.id}|${t}`;
        const c = (counts[k] = counts[k] || { drinkId: item.id, temp: t, n: 0, at: 0 });
        c.n += 1; c.at = Math.max(c.at, e.at);
      });
      return Object.values(counts).sort((x, y) => y.n - x.n || y.at - x.at)[0] || null;
    },
    /** "Available today" at a branch (the owner's switch; every drink is on again tomorrow). */
    isAvailable(branchId, drinkId, at = Date.now()) {
      const a = state.availability[branchId];
      return !(a && a.day === dayKey(at) && a.off[drinkId]);
    },
    /** A price change waiting for tomorrow, if any. */
    pendingPrice(brandId, drinkId, at = Date.now()) {
      const ch = state.brands[brandId]?.priceChanges?.[drinkId];
      return ch && at < ch.from ? ch : null;
    },
    /** The counter's drink list here: what's on today, as served, with what the member pays on top. */
    counterMenu(branchId, temp = "hot", bandId) {
      const b = select.brandFor(branchId);
      return b.menu.filter((d) => select.isAvailable(branchId, d.id)).map((d) => {
        const p = select.drinkPrice(b.id, d, temp, bandId);
        return { item: d, id: d.id, section: d.section, name: select.drinkLabel(d, p.temp), price: p.price, band: p.band, topUp: p.topUp, included: p.included, temp: p.temp };
      });
    },

    /** Find a member at the counter: by member number (from the first digit),
        the last 4 digits of their phone, or their name. Anyone's exact number
        works; partial numbers, phones and names only find this brand's members
        and Explorer members, so the counter never lists the whole club. */
    counterSearch(query, branchId) {
      const q = String(query || "").trim();
      if (!q) return { query: q, results: [], total: 0 };
      const b = select.brandFor(branchId);
      const known = new Set(select.yourMembers(b.id).map((r) => r.member.id));
      const all = Object.values(state.members).filter((m) => m.memberNo);
      const explorer = (m) => select.plansOf(m.id).some((p) => p.plan.type === "explorer");
      const seen = new Set();
      const out = [];
      const push = (m, match) => { if (!seen.has(m.id)) { seen.add(m.id); out.push({ member: m, match }); } };
      const digits = /^\d+$/.test(q);
      if (digits) {
        all.filter((m) => String(m.memberNo) === q).forEach((m) => push(m, "number"));
        if (q.length === 4) all.filter((m) => known.has(m.id) && String(m.phone || "").replace(/\D/g, "").endsWith(q)).forEach((m) => push(m, "phone"));
        all.filter((m) => String(m.memberNo).startsWith(q) && (known.has(m.id) || explorer(m))).sort((x, y) => x.memberNo - y.memberNo).forEach((m) => push(m, "number"));
      } else {
        const norm = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
        const w = norm(q);
        all.filter((m) => known.has(m.id) && (norm(select.fullName(m)).startsWith(w) || norm(select.fullName(m)).split(/\s+/).some((part) => part.startsWith(w))))
          .sort((x, y) => x.firstName.localeCompare(y.firstName)).forEach((m) => push(m, "name"));
      }
      return { query: q, digits, results: out.slice(0, 6), total: out.length };
    },

    /** Redemptions made at this branch in the last few minutes that can still be undone, newest first. */
    /** Cups this cashier served here that they can still undo. */
    undoable(branchId, at = Date.now(), staffId = state.counter.staffId) {
      return state.ledger.filter((e) => (isRedeem(e) || (e.type === "pass-sale" && !e.undone)) && e.cafeId === branchId && (e.staffId || null) === (staffId || null) && select.undoSecondsLeft(e, at) > 0).sort((x, y) => y.at - x.at);
    },
    undoSecondsLeft(e, at = Date.now()) {
      // Cups and pass sales at the counter: the same undo window
      if (!(isRedeem(e) || (e.type === "pass-sale" && !e.undone)) || e.orderId) return 0;
      return Math.max(0, Math.ceil((e.at + state.rules.undoMinutes * MIN - at) / 1000));
    },
    /** A redeem entry by id (undone ones included). */
    entry: (id) => state.ledger.find((e) => e.id === id) || null,
    /** The counter's check when a Pass member's number is typed: the last 4 digits of their phone.
        // BACKEND: POST /members/:no/verify-phone { last4 } (never send the phone to the counter) */
    phoneMatches(memberId, last4) {
      const d = String(state.members[memberId]?.phone || "").replace(/\D/g, "");
      return /^\d{4}$/.test(String(last4)) && d.length >= 4 && d.endsWith(String(last4));
    },
    /** A member's in-app notifications, newest first (undone pass sales left out). */
    notices: (memberId = state.memberId, { unread = false } = {}) => state.notices.filter((n) => n.memberId === memberId && !n.undone && (!unread || !n.read)).sort((a, b) => b.at - a.at),
    /** "Not you?" flags on pass sales, newest first (no admin screen yet). */
    flags: () => [...state.flags].sort((a, b) => b.flaggedAt - a.flaggedAt),
    report: (entryId) => state.reports[entryId] || null,

    /** Your members: everyone on this brand's plan (or with My cafés cups
        reserved at one of its branches), plus Explorer members who have
        redeemed here. Never the whole club.
        filters: branchId (visited that branch), planType, thisMonth.  */
    yourMembers(brandId, { branchId = null, planType = "all", thisMonth = false } = {}, at = Date.now()) {
      const b = state.brands[brandId];
      if (!b) return [];
      const ids = select.branches(brandId).map((c) => c.id);
      const month = monthStartOf(at);
      const rows = [];
      Object.values(state.members).forEach((m) => {
        const plans = select.plansOf(m.id);
        if (!plans.length && !(byMember.get(m.id) || []).length) return;
        const visits = (byMember.get(m.id) || []).filter((e) => isRedeem(e) && ids.includes(e.cafeId));
        const brandPlan = plans.find((p) => p.plan.type === "brand" && p.plan.brandId === brandId);
        const myCafes = plans.find((p) => p.plan.type === "mycafes" && ids.some((id) => (byMember.get(m.id) || []).some((e) => e.cycle === p.cycle && e.type === "purchase" && (e.cafeId === id || e.cafeId === b.id))));
        const explorer = plans.find((p) => p.plan.type === "explorer");
        let type = null, plan = null;
        if (brandPlan) { type = "brand"; plan = brandPlan; }
        else if (myCafes) { type = "mycafes"; plan = myCafes; }
        else if (explorer && visits.length) { type = "explorer"; plan = explorer; }
        if (!type) return;
        if (planType !== "all" && planType !== type) return;
        const scoped = branchId ? visits.filter((e) => e.cafeId === branchId) : visits;
        if (branchId && !scoped.length) return;
        if (thisMonth && !scoped.some((e) => e.at >= month)) return;
        const per = {};
        visits.forEach((e) => { per[e.cafeId] = (per[e.cafeId] || 0) + 1; });
        const top = Object.entries(per).sort((x, y) => y[1] - x[1])[0];
        const usual = select.usualDrink(m.id, brandId);
        const check = select.counterCheck(m.id, branchId || ids[0], at);
        const opt = (check.options || []).find((o) => o.key === plan.key);
        rows.push({
          member: m, type, plan,
          planLabel: type === "brand" ? `${b.name} plan · ${plan.total} cups` : type === "mycafes" ? "My cafés" : "Explorer",
          cupsLeft: opt ? opt.here : plan.left,
          lastVisit: scoped.reduce((n, e) => Math.max(n, e.at), 0) || null,
          visitsThisMonth: scoped.filter((e) => e.at >= month).length,
          usual: usual ? select.drinkLabel(select.menuItem(brandId, usual.drinkId), usual.temp) : null,
          topBranch: top ? state.cafes[top[0]] : null,
        });
      });
      return rows.sort((x, y) => (y.lastVisit || 0) - (x.lastVisit || 0) || x.member.memberNo - y.member.memberNo);
    },

    /** Today, as it happens, for the dashboard: redemptions, undos, pickup orders, "Not you" reports. */
    liveFeed(brandId, branchId = null, at = Date.now()) {
      const ids = branchId ? [branchId] : select.branches(brandId).map((c) => c.id);
      const since = startOfDay(at);
      const out = [];
      state.ledger.forEach((e) => {
        if (e.at < since || !ids.includes(e.cafeId)) return;
        if (e.type === "redeem" || e.type === "pass-sale") out.push({ kind: "redeem", at: e.at, entry: e, branchId: e.cafeId });
        if (e.type === "undo") out.push({ kind: "undo", at: e.at, entry: select.entry(e.undoes) || e, branchId: e.cafeId });
      });
      Object.values(state.orders).forEach((o) => { if (ids.includes(o.cafeId) && (o.updatedAt || o.placedAt) >= since) out.push({ kind: "pickup", at: o.updatedAt || o.placedAt, order: o, branchId: o.cafeId }); });
      Object.values(state.reports).forEach((r) => { if (ids.includes(r.branchId) && r.at >= since) out.push({ kind: "report", at: r.at, report: r, entry: select.entry(r.entryId), branchId: r.branchId }); });
      return out.sort((x, y) => y.at - x.at);
    },
    /** Today's totals for the dashboard. */
    brandToday(brandId, branchId = null, at = Date.now()) {
      const ids = branchId ? [branchId] : select.branches(brandId).map((c) => c.id);
      const since = startOfDay(at);
      const es = state.ledger.filter((e) => e.at >= since && ids.includes(e.cafeId));
      const cups = es.filter(isRedeem);
      const orders = Object.values(state.orders).filter((o) => ids.includes(o.cafeId) && o.placedAt >= since);
      return {
        cups: cups.reduce((n, e) => n + e.credits, 0),
        payout: cups.reduce((n, e) => n + select.entryPayout(e), 0) + select.paidOrders(ids, since).net,
        members: new Set(cups.map((e) => e.memberId)).size,
        pickups: orders.length,
        pickupsOpen: orders.filter((o) => OPEN.includes(o.status)).length,
        undos: es.filter((e) => e.type === "undo").length,
        reports: Object.values(state.reports).filter((r) => ids.includes(r.branchId) && r.at >= since).length,
        topUps: cups.reduce((n, e) => n + (e.topUpOnline ? 0 : e.topUp || 0), 0),
      };
    },
    /** What LCC owes a branch for one month: each cup at the month's rate
        step (price capped at the pack's band) plus paid orders less the fee. The same sums as
        brandMoney, for any month. from: the month's first day. */
    monthPayout(branchId, from) {
      const d = new Date(from); d.setMonth(d.getMonth() + 1);
      const to = d.getTime();
      const es = state.ledger.filter((e) => isRedeem(e) && e.cafeId === branchId && e.at >= from && e.at < to);
      const cupEarned = es.reduce((n, e) => n + select.entryPayout(e), 0);
      const a = select.paidOrders([branchId], from), b = select.paidOrders([branchId], to);
      const paid = { count: a.count - b.count, gross: a.gross - b.gross, net: a.net - b.net };
      return { branchId, month: from, cups: es.reduce((n, e) => n + e.credits, 0), cupEarned, paid, earned: cupEarned + paid.net };
    },
    /** "0300-12xx…": enough of a phone number to recognise, for "Confirmation sent to". */
    maskedPhone(phone) {
      const d = String(phone || "").replace(/\D/g, "").replace(/^92/, "0");
      return d.length >= 6 ? `${d.slice(0, 4)}-${d.slice(4, 6)}xx…` : null;
    },
    /** A payout already made for a branch and month (seeded history, or marked paid in admin). */
    payoutRecord: (branchId, month) => (state.partner[branchId]?.payouts || []).find((p) => p.month === month) || null,
    /** This month's payout per branch and in total, the next payout, and history. */
    brandMoney(brandId, branchId = null, at = Date.now()) {
      // BACKEND: GET /brands/:id/statement?month=… (ledger + paid orders, split by branch)
      const b = state.brands[brandId];
      const all = select.branches(brandId);
      const branches = branchId ? all.filter((c) => c.id === branchId) : all;
      const month = monthStartOf(at);
      const next = new Date(month); next.setMonth(next.getMonth() + 1); next.setDate(5);
      const rows = branches.map((c) => {
        const es = state.ledger.filter((e) => isRedeem(e) && e.cafeId === c.id && e.at >= month);
        const cupEarned = es.reduce((n, e) => n + select.entryPayout(e), 0);
        const paid = select.paidOrders([c.id], month);
        return { cafe: c, cups: es.reduce((n, e) => n + e.credits, 0), cupEarned, paid, earned: cupEarned + paid.net, topUps: es.reduce((n, e) => n + (e.topUpOnline ? 0 : e.topUp || 0), 0), record: select.payoutRecord(c.id, month) };
      });
      const sum = (k) => rows.reduce((n, r) => n + (typeof k === "function" ? k(r) : r[k]), 0);
      const hist = {};
      branches.forEach((c) => (state.partner[c.id]?.payouts || []).forEach((p) => {
        const h = (hist[p.month] = hist[p.month] || { month: p.month, cups: 0, amount: 0, paidAt: p.paidAt });
        h.cups += p.cups; h.amount += p.amount ?? 0;
      }));
      return {
        brand: b, rows, monthStart: month, nextAt: next.getTime(), account: b.account,
        cups: sum("cups"), cupEarned: sum("cupEarned"), paidNet: sum((r) => r.paid.net), paidCount: sum((r) => r.paid.count), earned: sum("earned"), topUps: sum("topUps"),
        // Marked paid by LCC (admin): every branch shown has this month's record
        paidThisMonth: rows.length && rows.every((r) => r.record) ? Math.max(...rows.map((r) => r.record.paidAt)) : 0,
        bands: state.bands, feePct: Math.round(state.rules.orderFeeShare * 100),
        rates: rows.map((r) => ({ cafe: r.cafe, ...select.rateStepAt(r.cafe.id, at) })),
        history: Object.values(hist).sort((x, y) => y.month - x.month),
      };
    },
    /** This month, from the ledger only: new faces, returning members, busiest hours, top drinks, cups per staff member. */
    insights(brandId, branchId = null, at = Date.now()) {
      const ids = branchId ? [branchId] : select.branches(brandId).map((c) => c.id);
      const allIds = select.branches(brandId).map((c) => c.id);
      const month = monthStartOf(at);
      const cups = state.ledger.filter((e) => isRedeem(e) && ids.includes(e.cafeId) && e.at >= month);
      const total = cups.reduce((n, e) => n + e.credits, 0);
      // A new face: their first cup anywhere at this brand was this month
      const firstAt = {};
      state.ledger.forEach((e) => { if (isRedeem(e) && allIds.includes(e.cafeId) && (!firstAt[e.memberId] || e.at < firstAt[e.memberId])) firstAt[e.memberId] = e.at; });
      const newCups = cups.filter((e) => firstAt[e.memberId] >= month).reduce((n, e) => n + e.credits, 0);
      const members = [...new Set(cups.map((e) => e.memberId))];
      const per = {}; cups.forEach((e) => { per[e.memberId] = (per[e.memberId] || 0) + 1; });
      // Returning: they first came before this month and came back this month
      const returning = members.filter((id) => firstAt[id] < month).length;
      const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, cups: 0 }));
      cups.forEach((e) => { hours[new Date(e.at).getHours()].cups += e.credits; });
      const drinks = {};
      cups.forEach((e) => { const k = select.entryDrinkName(e); drinks[k] = (drinks[k] || 0) + 1; });
      const staff = {};
      cups.forEach((e) => {
        const k = e.orderId ? "pickup" : e.staffId || "none";
        staff[k] = (staff[k] || 0) + e.credits;
      });
      return {
        total, members: members.length, newCups, newPct: total ? Math.round((newCups / total) * 100) : 0,
        newMembers: members.filter((id) => firstAt[id] >= month).length, returning,
        hours: hours.filter((h) => h.hour >= 7), busiest: [...hours].sort((x, y) => y.cups - x.cups).slice(0, 3).filter((h) => h.cups),
        topDrinks: Object.entries(drinks).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([name, n]) => ({ name, n })),
        perStaff: Object.entries(staff).sort((x, y) => y[1] - x[1]).map(([id, n]) => ({
          id, n, name: id === "pickup" ? "Pickup orders" : id === "none" ? "Not recorded" : select.staffMember(id)?.name || "Former staff",
          branch: id.startsWith("st_") && !branchId ? select.branchName(select.staffMember(id)?.branchId) : null,
        })),
      };
    },

    /* ---------------- Pickup orders ---------------- */

    pickup: (id) => state.orders[id] || null,
    /** Short name for where to collect: "Double Shot Gulberg", "Drip". */
    pickupPlace(cafeId) {
      const c = state.cafes[cafeId];
      return c?.chainId ? `${state.brands[c.chainId].name} ${c.short}` : c?.name || "";
    },
    /** The drink as served: "Iced Spanish Latte". */
    pickupDrinkName(o) {
      if (o.items) return `${o.items.length} ${o.items.length === 1 ? "drink" : "drinks"}`;
      if (o.brandId && select.menuItem(o.brandId, o.drinkId)) return select.drinkLabel(select.menuItem(o.brandId, o.drinkId), o.temp);
      return select.drink(o.cafeId, o.drinkId)?.name || "Coffee";
    },
    /** The 6-digit code the member shows at pickup, the same on every device. */
    pickupCode: (o) => String(fnv1a(`${o.id}:pickup`) % 1000000).padStart(6, "0"),
    /** Paid orders have no ledger entry, so they get their own reference. */
    pickupRef: (o) => select.redemptionRef({ id: o.pay === "cup" ? `rd_${o.id}` : o.id, cafeId: o.cafeId }),
    isPickupOpen: (o) => OPEN.includes(o.status),

    /** A member's orders (their own, or a table they're at), newest first. */
    memberPickups(memberId = state.memberId) {
      return Object.values(state.orders).filter((o) => o.memberId === memberId || o.items?.some((i) => i.memberId === memberId)).sort((a, b) => b.placedAt - a.placedAt);
    },
    /** One drink on a table, by name: "Iced Spanish Latte". */
    itemDrinkName(cafeId, i) {
      const c = state.cafes[cafeId];
      const item = c ? select.menuItem(c.brandId, i.drinkId) : null;
      return item ? select.drinkLabel(item, i.temp) : select.drink(cafeId, i.drinkId)?.name || "Coffee";
    },
    group: (id) => state.groups[id] || null,
    /** A table's drinks in the order they were added. */
    groupItems: (g) => Object.values(g?.items || {}).sort((a, b) => a.at - b.at),
    /** Friends at a table: everyone who added a drink, except the host. */
    groupFriends: (g) => Object.values(g.items || {}).filter((i) => i.memberId !== g.hostId).length,
    /** A café's live queue, oldest first. */
    pickupQueue(cafeId) {
      // BACKEND: GET /cafes/:id/orders?status=placed,preparing,ready (live via Postgres Changes)
      return Object.values(state.orders).filter((o) => o.cafeId === cafeId && OPEN.includes(o.status)).sort((a, b) => a.placedAt - b.placedAt);
    },
    /** Finished today at this café (collected, rejected, cancelled), newest first. */
    pickupsDoneToday(cafeId) {
      const since = startOfToday();
      return Object.values(state.orders).filter((o) => o.cafeId === cafeId && !OPEN.includes(o.status) && o.updatedAt >= since).sort((a, b) => b.updatedAt - a.updatedAt);
    },
    /** Cups a member's open cup orders hold at a café (optionally placed since, or in one cycle). */
    heldCups(memberId, cafeId, { since = 0, cycle = null } = {}) {
      return openCupLines().reduce((n, l) => (l.memberId === memberId && l.cafeId === cafeId && l.at >= since && (!cycle || l.cycle === cycle) ? n + l.credits : n), 0);
    },
    /** Can the member still cancel? Only while the order is "placed" (before the café starts). */
    canCancelPickup: (o) => !!o && o.status === "placed",
    /** When a café closes after a time: the first closing at or after it (hours may run past midnight). */
    closingAfter(cafeId, at = Date.now()) {
      const c = state.cafes[cafeId];
      if (!c?.hours) return Infinity;
      const toMin = (x) => { const [h, m] = x.split(":").map(Number); return h * 60 + (m || 0); };
      const open = toMin(c.hours.open);
      let close = toMin(c.hours.close);
      if (close <= open) close += 1440;
      const d = new Date(at); d.setHours(0, 0, 0, 0);
      const today = d.getTime();
      return [today - 1440 * MIN, today, today + 1440 * MIN].map((day) => day + close * MIN).find((t) => t >= at);
    },

    /** "ASAP, about 10 min" and 15-minute slots for the rest of today, from the café's hours. */
    pickupTimes(cafeId, at = Date.now()) {
      const c = state.cafes[cafeId];
      const { orderAsapMinutes: asapMin, orderSlotMinutes: step } = state.rules;
      const toMin = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); };
      const open = toMin(c.hours.open);
      let close = toMin(c.hours.close);
      if (close <= open) close += 1440;
      const d = new Date(at);
      let base = startOfToday();
      let nowMin = d.getHours() * 60 + d.getMinutes();
      // Early hours, still open from yesterday: count from yesterday's midnight
      if (nowMin < open && nowMin + 1440 < close) { nowMin += 1440; base -= 1440 * MIN; }
      const asap = nowMin >= open && nowMin + asapMin <= close - 5;
      const slots = [];
      for (let t = Math.max(open, Math.ceil((nowMin + step) / step) * step); t <= close - step; t += step) {
        slots.push({ at: base + t * MIN, label: fmt.clock(t) });
      }
      return { asap, asapAt: at + asapMin * MIN, slots };
    },
    /** Is this café taking pickup orders now? */
    pickupAvailable(cafeId, at = Date.now()) {
      const c = state.cafes[cafeId];
      const place = select.pickupPlace(cafeId);
      if (select.listing(cafeId) === "paused") return { ok: false, reason: "cafe-paused", message: `${place} is paused by Three Pours. Ordering ahead is off for now.` };
      if (select.isPaused(cafeId, at)) return { ok: false, reason: "paused", message: `${place} is very busy and isn’t taking orders until ${fmt.time(c.pausedUntil)}.` };
      const t = select.pickupTimes(cafeId, at);
      if (!t.asap && !t.slots.length) return { ok: false, reason: "closed", message: `${place} has closed for today. ${select.openState(c, at).label}.` };
      return { ok: true, times: t };
    },
    /** What one drink costs here, and whether a cup can pay for it. */
    pickupQuote(memberId, cafeId, drinkId, temp) {
      // memberId null: a guest at a group table (no cups; pays online, or the host covers)
      const cafe = state.cafes[cafeId];
      // Every brand has a menu now: one cup per drink, and anything above what a cup covers is a top-up
      const item = select.menuItem(cafe.brandId, drinkId) || state.brands[cafe.brandId].menu[0];
      // Pickup orders and tables use the member's first plan, so its band sets the top-up
      const band = select.planBand(state.members[memberId]?.plan, cafeId);
      const p = select.drinkPrice(cafe.brandId, item, temp, band);
      const q = { drinkId: item.id, temp: p.temp, name: select.drinkLabel(item, p.temp), price: p.price, credits: 1, topUp: p.topUp, band };
      if (!memberId || !state.members[memberId]) return { ...q, cafeId, brandId: cafe.brandId || null, cup: { ok: false, reason: "guest", message: "Guests pay online, or the host covers the table." } };
      if (item.inPlan === false) return { ...q, cafeId, brandId: cafe.brandId || null, cup: { ok: false, reason: "not-in-plan", message: `${q.name} isn’t in member plans here. You can pay the full price.` } };
      const cup = select.canRedeemHere(memberId, cafeId, q.credits);
      const m = state.members[memberId];
      return { ...q, cafeId, brandId: cafe.brandId || null, cup: cup.ok ? { ok: true, bonus: !!cup.here?.bonus } : { ok: false, reason: cup.reason, message: MEMBER_MESSAGES[cup.reason]?.(m, { cafeId, credits: q.credits, here: cup.here, limit: cup.dailyLimit }) || cup.message } };
    },
    /** Paid orders collected at these cafés since a time: what members paid online, the fee, the café's share. */
    paidOrders(cafeIds, since = 0) {
      const share = state.rules.orderFeeShare;
      const list = Object.values(state.orders).filter((o) => o.status === "collected" && cafeIds.includes(o.cafeId) && (o.times?.collected || o.updatedAt) >= since && o.amount > 0);
      const full = list.filter((o) => o.pay === "paid" || o.items);
      const gross = list.reduce((n, o) => n + o.amount, 0);
      const net = list.reduce((n, o) => n + select.pickupPayout(o), 0);
      return { count: full.length, gross, fee: gross - net, net, topUps: list.filter((o) => o.pay === "cup").reduce((n, o) => n + o.amount, 0), feePct: Math.round(share * 100) };
    },
    /** What the café gets for what a member paid online (full price, or a top-up): less the LCC fee. */
    pickupPayout: (o) => Math.round((o.amount || 0) * (1 - state.rules.orderFeeShare)),

    /* ---------------- Referrals ---------------- */

    /** A member's invitation code: first name and three letters, "MUMTAZ-7Q2". */
    inviteCode(m) {
      if (!m) return "";
      const h = fnv1a(`${m.id}:invite`);
      const tail = [0, 1, 2].map((k) => CODE_CHARS[Math.floor(h / 31 ** k) % 31]).join("");
      return `${(m.firstName || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 8)}-${tail}`;
    },
    /** When a friend counts for the referral Beans: their first plan purchase or paid order. */
    referralAt(m) {
      if (!m) return null;
      const times = (byMember.get(m.id) || []).filter((e) => e.type === "purchase").map((e) => e.at);
      Object.values(state.orders).forEach((o) => {
        if (o.status === "cancelled" || o.status === "rejected") return;
        if (o.memberId === m.id && o.pay === "paid") times.push(o.placedAt);
        (o.items || []).forEach((i) => { if (i.memberId === m.id && i.pay === "online") times.push(o.placedAt); });
      });
      return times.length ? Math.min(...times) : null;
    },
    /** Friends who joined with this member's code: Joined, then Rewarded. */
    invitations(memberId = state.memberId) {
      // BACKEND: SELECT … FROM members WHERE invited_by = :id
      return Object.values(state.members).filter((f) => f.invitedBy === memberId).map((f) => {
        const at = select.referralAt(f);
        return { member: f, joinedAt: f.memberSince || f.cycleStartedAt || 0, rewardedAt: at, status: at ? "Rewarded" : "Joined" };
      }).sort((a, b) => b.joinedAt - a.joinedAt);
    },

    /* ---------------- Beans ---------------- */

    /** Balance, history and rewards. Earned: each drink (counter or collected
        pickup), referrals once the friend qualifies, the host's extra for a
        table. Spent: `beans` entries in the ledger. */
    beans(memberId = state.memberId) {
      // BACKEND: a view over the ledger and orders (same rules), per member
      const B = state.beansRules;
      const m = state.members[memberId];
      const rows = [];
      const add = (at, beans, title, meta) => { if (at >= B.launchedAt) rows.push({ at, beans, title, meta }); };
      (byMember.get(memberId) || []).forEach((e) => {
        if (isRedeem(e) && !e.orderId) add(e.at, B.perDrink, select.entryDrinkName(e), `${select.placeName(e.cafeId)} · at the counter`);
        if (e.type === "pass-sale" && !e.undone) add(e.at, B.perDrink, select.entryDrinkName(e), `${select.placeName(e.cafeId)} · ${select.passTier({ type: "pass", tier: e.tier }).name}`);
        if (e.type === "beans") rows.push({ at: e.at, beans: e.beans, title: e.title, meta: e.meta, spend: e.beans < 0 });
      });
      Object.values(state.orders).forEach((o) => {
        if (o.status !== "collected" || o.uncollected) return; // never picked up: no Beans
        const at = o.times?.collected || o.updatedAt;
        const place = select.pickupPlace(o.cafeId);
        if (o.items) {
          o.items.filter((i) => i.memberId === memberId).forEach((i) => add(at, B.perDrink, select.itemDrinkName(o.cafeId, i), `${place} · table order`));
          const friends = o.items.filter((i) => i.memberId !== o.memberId).length;
          if (o.memberId === memberId && friends) add(at + 1, friends * B.hostPerFriend, `${friends} ${friends === 1 ? "friend" : "friends"} at your table`, place);
        } else if (o.memberId === memberId) add(at, B.perDrink, select.pickupDrinkName(o), `${place} · pickup`);
      });
      // Circles: a round you said yes to and came to
      Object.values(state.rounds).forEach((r) => {
        const at = select.roundAttendedAt(r, memberId);
        if (at) add(at + 2, B.roundAttend, `Round at ${select.pickupPlace(r.cafeId)}`, state.circles[r.circleId]?.name || "Circle");
      });
      Object.values(state.members).forEach((f) => {
        if (f.invitedBy !== memberId) return;
        const at = select.referralAt(f);
        if (at) add(at, B.referral, `${f.firstName} joined with your code`, "Invitation");
      });
      if (m?.invitedBy) {
        const at = select.referralAt(m);
        if (at) add(at, B.referral, `Welcome, from ${state.members[m.invitedBy]?.firstName || "a member"}’s invitation`, "Invitation");
      }
      rows.sort((a, b) => b.at - a.at);
      const balance = rows.reduce((n, r) => n + r.beans, 0);
      const rewards = B.rewards.map((r) => ({ ...r, reached: balance >= r.beans, gathering: r.gatheringId ? select.gathering(r.gatheringId, memberId) : null }));
      const next = rewards.find((r) => !r.reached) || null;
      const drink = rewards[0];
      const line = balance < drink.beans
        ? `${drink.beans - balance} Beans to your next complimentary drink`
        : next ? `A complimentary drink is ready · ${next.beans - balance} Beans to ${next.short}` : "Every reward is within reach";
      return { balance, history: rows, rewards, next, progress: Math.min(1, balance / (next || rewards[rewards.length - 1]).beans), line, perDrink: B.perDrink, rules: B };
    },

    /* ---------------- Circles ---------------- */

    /** What a member shares with their Circles. Defaults: share, show the branch. */
    privacy: (memberId = state.memberId) => ({ share: true, hideBranch: false, ...(state.members[memberId]?.privacy || {}) }),
    circle: (id) => state.circles[id] || null,
    circleRules: () => state.circleRules,
    /** The Circles a member is in, oldest first. */
    circlesOf(memberId = state.memberId) {
      return Object.values(state.circles).filter((c) => !c.closed && c.members[memberId]).sort((a, b) => a.createdAt - b.createdAt);
    },
    /** Members of a Circle, in the order they joined (host first). */
    circleMembers(c) {
      return Object.entries(c?.members || {}).sort((a, b) => (a[0] === c.hostId ? -1 : b[0] === c.hostId ? 1 : a[1].joinedAt - b[1].joinedAt))
        .map(([id]) => state.members[id]).filter(Boolean);
    },
    /** Where someone had coffee, as their Circles see it: the branch, or just the brand if they hide it. */
    circlePlace(memberId, cafeId) {
      const c = state.cafes[cafeId];
      return c?.chainId && select.privacy(memberId).hideBranch ? state.brands[c.chainId].name : select.pickupPlace(cafeId);
    },
    /** Drinks a member has had (after the fact): counter cups, pickup cups, paid pickups and table drinks. */
    memberDrinks(memberId, since = 0) {
      // BACKEND: a view over the ledger and orders; only the café and the time, never a location
      const out = [];
      (byMember.get(memberId) || []).forEach((e) => {
        if (isMemberCoffee(e) && e.at >= since) out.push({ key: `e:${e.id}`, memberId, cafeId: e.cafeId, at: e.at, drink: select.entryDrinkName(e) });
      });
      Object.values(state.orders).forEach((o) => {
        if (o.status !== "collected") return;
        const at = o.times?.collected || o.updatedAt;
        if (at < since) return;
        if (o.items) o.items.forEach((i) => { if (i.memberId === memberId && i.pay !== "cup") out.push({ key: `o:${o.id}:${i.id}`, memberId, cafeId: o.cafeId, at, drink: select.itemDrinkName(o.cafeId, i) }); });
        else if (o.memberId === memberId && o.pay === "paid") out.push({ key: `o:${o.id}`, memberId, cafeId: o.cafeId, at, drink: select.pickupDrinkName(o) });
      });
      return out;
    },
    /** The Circle's last few days: drinks, new passport stamps and badges, newest first, with acknowledgements. */
    circleActivity(c, at = Date.now(), viewerId = state.memberId) {
      const since = at - state.circleRules.activityDays * 24 * 60 * MIN;
      const rows = [];
      select.circleMembers(c).filter((m) => select.privacy(m.id).share).forEach((m) => {
        select.memberDrinks(m.id, since).forEach((d) => { const place = select.circlePlace(m.id, d.cafeId); rows.push({ ...d, kind: "drink", member: m, place, text: `${d.drink} at ${place}` }); });
        const club = select.club(m.id);
        club.passport.stamps.filter((st) => st.firstAt && st.firstAt >= since).forEach((st) => rows.push({ key: `s:${m.id}:${st.cafe.id}`, kind: "stamp", member: m, at: st.firstAt + 1, cafeName: st.cafe.name, text: `New passport stamp: ${st.cafe.name}` }));
        club.badges.filter((b) => b.earned && b.earnedAt && b.earnedAt >= since).forEach((b) => rows.push({ key: `b:${m.id}:${b.id}`, kind: "badge", member: m, at: b.earnedAt + 2, badgeName: b.name, text: `Badge earned: ${b.name}` }));
      });
      return rows.sort((a, b) => b.at - a.at).map((r) => {
        const by = state.acks[r.key] || {};
        return { ...r, acks: Object.keys(by).length, acked: !!by[viewerId], own: r.member.id === viewerId };
      });
    },
    /** Cafés the Circle has visited this month, and who has explored the most (never cups). */
    circleMonth(c, at = Date.now()) {
      const d = new Date(at); d.setHours(0, 0, 0, 0); d.setDate(1);
      const since = d.getTime();
      const venues = new Set();
      const ranking = select.circleMembers(c).filter((m) => select.privacy(m.id).share).map((m) => {
        const mine = new Set(select.memberDrinks(m.id, since).map((x) => venueOf(x.cafeId)));
        mine.forEach((v) => venues.add(v));
        return { member: m, cafes: mine.size };
      }).filter((r) => r.cafes > 0).sort((a, b) => b.cafes - a.cafes || a.member.firstName.localeCompare(b.member.firstName));
      const names = [...venues].map((v) => state.brands[v]?.name || state.cafes[v]?.name).filter(Boolean);
      return { cafes: venues.size, names, ranking, streak: select.circleStreak(c, at) };
    },
    /** Weeks running in which the Circle met: a round two or more members came to. */
    circleStreak(c, at = Date.now()) {
      const weeks = new Set(Object.values(state.rounds).filter((r) => r.circleId === c.id && r.at <= at && select.roundAttendees(r).length >= 2).map((r) => weekOf(r.at)));
      const WEEK = 7 * 24 * 60 * MIN;
      let w = weekOf(at);
      if (!weeks.has(w)) w = weekOf(w - 1); // this week isn't over yet: count from last week
      let n = 0;
      while (weeks.has(w)) { n++; w = weekOf(w - WEEK + 12 * 60 * MIN); }
      const line = n >= 2 ? `Your Circle has met ${NUM_WORDS[n] || n} weeks running.`
        : n === 1 ? "Your Circle met last week. Call a round to keep it going."
        : "Call a round to start a streak.";
      return { weeks: n, line };
    },
    /** When a member came to a round: said yes, and had a drink there from an hour before to three hours after. */
    roundAttendedAt(r, memberId) {
      if (!r.answers?.[memberId]?.going) return null;
      const hit = select.memberDrinks(memberId, r.at - 60 * MIN).find((d) => d.cafeId === r.cafeId && d.at <= r.at + 3 * 60 * MIN);
      return hit ? hit.at : null;
    },
    roundAttendees: (r) => Object.keys(r.answers || {}).filter((id) => select.roundAttendedAt(r, id)),
    /** A Circle's rounds: coming up (newest call first) and past. */
    /** Where a Circle drinks most: the area with the most cups by its sharing members, last 30 days (else all time). */
    circleArea(c, at = Date.now()) {
      const ids = Object.keys(c.members).filter((id) => select.privacy(id).share);
      const count = (since) => {
        const n = {};
        ids.forEach((id) => (byMember.get(id) || []).forEach((e) => {
          if (!isMemberCoffee(e) || e.at < since || e.at > at) return;
          const a = state.cafes[e.cafeId]?.area;
          if (a) n[a] = (n[a] || 0) + 1;
        }));
        return Object.entries(n).sort((x, y) => y[1] - x[1])[0];
      };
      const top = count(at - 30 * 24 * 60 * MIN) || count(0);
      return top ? select.area(top[0]) : null;
    },
    roundsOf(circleId, at = Date.now()) {
      const all = Object.values(state.rounds).filter((r) => r.circleId === circleId && !r.cancelled);
      return {
        upcoming: all.filter((r) => r.at + 2 * 60 * MIN >= at).sort((a, b) => a.at - b.at),
        past: all.filter((r) => r.at + 2 * 60 * MIN < at).sort((a, b) => b.at - a.at),
      };
    },

    loyalty(cafeId, memberId = state.memberId) {
      const goal = 5;
      const visits = state.members[memberId]?.visits?.[cafeId] || 0;
      return { visits: visits % goal, goal, freeCupsEarned: Math.floor(visits / goal) };
    },
  };

  /* -------------------------------------------------------------------
     Code lookup and redemption (café view)
     ------------------------------------------------------------------- */
  const reservedCafes = (m) => Object.entries(select.balance(m.id).perCafe).filter(([, b]) => b.reserved).map(([id]) => id);
  const MESSAGES = {
    "not-found": () => "That code didn’t match a member. Check the six digits and try again.",
    "expired": (m) => `That code has expired. Ask ${m.firstName} to refresh their pass and read you the new code.`,
    "paused": (m, { cafeId }) => `Member cups are paused here until ${fmt.time(state.cafes[cafeId].pausedUntil)}. ${m.firstName} can pay at the counter, or come back after.`,
    "cafe-cap": (m, { cafeId }) => `Today’s member cups here are used up (${select.brandRules(cafeId).branchCupsPerDay} a day). They start again tomorrow.`,
    "plan-paused": (m) => `${m.firstName} has paused their plan. They can resume it in the app.`,
    "no-cups": (m) => `${m.firstName} has no cups left this month. They can top up in the app.`,
    "not-brand": (m) => `${m.firstName}’s cups are for ${state.brands[m.plan.brandId].name}, at any of its branches. ${m.firstName} can pay here as usual.`,
    "brand-only": (m, { cafeId }) => `${state.cafes[cafeId].name} takes ${state.cafes[cafeId].name} plan cups. ${m.firstName} can add a ${state.cafes[cafeId].name} plan in the app, or pay as usual.`,
    "not-reserved": (m) => `${m.firstName}’s cups are reserved for ${listNames(reservedCafes(m))}.`,
    "reserved-used": (m, { here }) => {
      const others = reservedCafes(m).filter((id) => select.balance(m.id).perCafe[id].left > 0);
      return `${m.firstName} has used the ${fmt.cups(here.reserved)} reserved here this month.${others.length ? ` There are still cups for ${m.pronoun || "them"} at ${listNames(others)}.` : ""}`;
    },
    "explorer-cap": (m, { here }) => `${m.firstName} has had ${here.cap} cups here this month. Any other partner café will welcome ${m.pronoun || "them"}.`,
    "pack-daily": (m) => `${m.firstName} has had today’s pack cup. It resets tomorrow.`,
    "daily-limit": (m, { limit }) => `${m.firstName} has had ${fmt.cups(limit)} here today, the most a member can have in a day. It resets tomorrow.`,
    "not-enough": (m, { credits, here }) => `That drink uses ${credits} cups and ${m.firstName} can have ${fmt.cups(here.left)} here. Try a one-cup drink.`,
  };

  /** The same refusals, said to the member ordering in the app. */
  const MEMBER_MESSAGES = {
    "paused": (m, { cafeId }) => `${select.pickupPlace(cafeId)} has paused member cups until ${fmt.time(state.cafes[cafeId].pausedUntil)}.`,
    "cafe-cap": (m, { cafeId }) => `Today’s member cups at ${select.pickupPlace(cafeId)} are used up.`,
    "no-cups": (m) => (m.plan?.type === "pass" ? `${state.planConfig.pass.name} has no cups. Pay the price here, or get a cup pack.` : m.plan ? "You have no cups left this month." : "You don’t have a plan yet."),
    "plan-paused": () => "Your plan is paused. Resume it to use a cup.",
    "not-brand": (m) => `Your cups are for ${state.brands[m.plan.brandId].name}.`,
    "brand-only": (m, { cafeId }) => `${state.cafes[cafeId].name} takes ${state.cafes[cafeId].name} plan cups.`,
    "not-reserved": (m, { cafeId }) => `${venueName(cafeId)} isn’t in your plan.`,
    "reserved-used": (m, { cafeId }) => `You’ve used the cups reserved at ${venueName(cafeId)} this month.`,
    "explorer-cap": (m, { here, cafeId }) => `You’ve had your ${here.cap} at ${state.cafes[cafeId].name} this month.`,
    "pack-daily": () => "You’ve had today’s cup from your pack. The next one is tomorrow.",
    "daily-limit": (m, { limit }) => `You’ve had ${fmt.cups(limit)} here today, the most in a day.`,
    "not-enough": (m, { credits, here }) => `This drink uses ${credits} cups and you have ${fmt.cups(here.left)} here.`,
  };

  /** Returns { member, expired } or null. */
  function findMemberByCode(raw) {
    const code = String(raw || "").replace(/\D/g, "");
    if (code.length !== 6) return null;
    const now = Date.now();
    const period = state.rules.passRotateSeconds * 1000;
    const EXPIRED_LOOKBACK = 20; // windows (10 min) checked to tell “expired” from “wrong”
    for (const m of Object.values(state.members)) {
      if (m.staticCode === code) return { member: m, expired: false };
      if (m.staticCode || m.background) continue;
      // Accept the current and previous window, so a code read out at
      // 0:01 still works a moment later.
      if (select.pass(m.id, now).code === code || select.pass(m.id, now - period).code === code) return { member: m, expired: false };
      for (let i = 2; i <= EXPIRED_LOOKBACK; i++) {
        if (select.pass(m.id, now - i * period).code === code) return { member: m, expired: true };
      }
    }
    return null;
  }

  /** Check a code before redeeming. Never mutates. */
  function lookupCode(code, cafeId = state.partnerCafeId, credits = 1) {
    // BACKEND: GET /passes/:code?cafe=:cafeId
    const found = findMemberByCode(code);
    if (!found) return { ok: false, reason: "not-found", message: MESSAGES["not-found"]() };
    if (found.expired) return { ok: false, reason: "expired", member: found.member, message: MESSAGES.expired(found.member) };
    // BACKEND: balance reads come from the ledger table for this member and cycle
    return select.canRedeemHere(found.member.id, cafeId, credits);
  }

  /* -------------------------------------------------------------------
     Actions (the only things that write to state)
     ------------------------------------------------------------------- */
  function applyStatus({ cafeId, status, at, mode }, opts) {
    const cafe = state.cafes[cafeId];
    if (!cafe || !STATUSES.includes(status)) return;
    cafe.status = status;
    cafe.statusUpdatedAt = at;
    if (mode === "auto" || mode === "manual") cafe.busyMode = mode;
    emit("cafe:status", { cafeId, status, at, mode: cafe.busyMode }, opts);
  }

  function applyPause({ cafeId, until }, opts) {
    const cafe = state.cafes[cafeId];
    if (!cafe) return;
    cafe.pausedUntil = until || 0;
    emit("cafe:pause", { cafeId, until: cafe.pausedUntil, at: Date.now() }, opts);
  }

  /** A free cup when a new café stamp brings the passport to 5, and to every café.
      The id is fixed per member and milestone, so it can only ever be given once. */
  function grantPassportReward(member) {
    const { passport } = select.club(member.id);
    if (!passport.rewards.includes(passport.count)) return;
    const reason = passport.count === passport.total ? "passport-all" : `passport-${passport.count}`;
    // BACKEND: the reward is a ledger insert by the redeem endpoint, in the same transaction
    appendEntries([{ id: `rw_${member.id}_${reason}`, type: "reward", reason, memberId: member.id, cafeId: null, cups: 1, at: Date.now(), cycle: member.cycle, live: true }]);
  }

  function applyRsvp({ gatheringId, memberId, going, at }, opts) {
    if (!state.club.gatherings.some((g) => g.id === gatheringId) || !memberId) return;
    const by = (state.rsvps[gatheringId] = state.rsvps[gatheringId] || {});
    if (by[memberId] && by[memberId].at >= at) return; // newest answer wins
    by[memberId] = { going: !!going, at };
    emit("rsvp", { gatheringId, memberId, going: !!going, at }, opts);
  }

  /** The drink a member chose in the app ("Use a cup"). Newest wins. */
  function applyOrder({ memberId, order, at }, opts) {
    const m = state.members[memberId];
    if (!m || (m.orderAt || 0) >= at) return;
    m.order = order ? clone(order) : null;
    m.orderAt = at;
    emit("order", { memberId, order: m.order, at }, opts);
  }

  /** A pickup order from this or another device. Newer status wins; finished ones stay finished. */
  function applyPickup(o, opts, { quiet = false } = {}) {
    if (!o || !o.id || !state.cafes[o.cafeId] || !(o.status in PICKUP_RANK)) return;
    learnProfiles(o.profiles);
    const cur = state.orders[o.id];
    if (cur && PICKUP_RANK[o.status] <= PICKUP_RANK[cur.status]) return;
    state.orders[o.id] = clone(o);
    emit("pickup", { order: state.orders[o.id], prev: cur?.status || null, quiet }, opts);
  }

  /** Members who joined in this session travel with their orders, so other devices know them. */
  function learnProfiles(profiles) {
    Object.entries(profiles || {}).forEach(([id, p]) => { if (!state.members[id]) addMember({ id, ...p }); });
  }
  const profilesFor = (ids) => Object.fromEntries(ids.map((id) => state.members[id]).filter((m) => m?.live).map((m) => [m.id, profileOf(m)]));

  /** A table gathering drinks, from this or another device. Drinks merge by id
      (several phones add at once); the header's newest change wins; a sent or
      cancelled table stays that way. */
  const GROUP_RANK = { open: 0, sent: 1, cancelled: 1 };
  function applyGroup(g, opts, { quiet = false } = {}) {
    if (!g || !g.id || !state.cafes[g.cafeId] || !(g.status in GROUP_RANK)) return;
    learnProfiles(g.profiles);
    const cur = state.groups[g.id];
    const added = [];
    if (!cur) { state.groups[g.id] = clone(g); added.push(...Object.values(g.items || {})); }
    else {
      Object.values(g.items || {}).forEach((i) => { if (!cur.items[i.id]) { cur.items[i.id] = clone(i); added.push(i); } });
      const newer = GROUP_RANK[g.status] > GROUP_RANK[cur.status] || (GROUP_RANK[g.status] === GROUP_RANK[cur.status] && (g.updatedAt || 0) > (cur.updatedAt || 0));
      if (newer) { const { items, ...head } = clone(g); Object.assign(cur, head); }
      if (!newer && !added.length) return;
    }
    emit("group", { group: state.groups[g.id], added, quiet }, opts);
  }

  /** A Circle from another device: the newest change wins (members joining, leaving, removed). */
  function applyCircle(c, opts) {
    if (!c || !c.id) return;
    learnProfiles(c.profiles);
    const cur = state.circles[c.id];
    if (cur && (c.updatedAt || 0) <= (cur.updatedAt || 0)) return;
    state.circles[c.id] = clone(c);
    emit("circle", { circle: state.circles[c.id] }, opts);
  }
  /** A round: answers merge per member (newest wins); the header's newest change wins. */
  function applyRound(r, opts) {
    if (!r || !r.id || !state.cafes[r.cafeId]) return;
    const cur = state.rounds[r.id];
    if (!cur) { state.rounds[r.id] = clone(r); emit("round", { round: state.rounds[r.id] }, opts); return; }
    let changed = false;
    Object.entries(r.answers || {}).forEach(([id, a]) => { if (!cur.answers[id] || cur.answers[id].at < a.at) { cur.answers[id] = { ...a }; changed = true; } });
    if ((r.updatedAt || 0) > (cur.updatedAt || 0)) { const { answers, ...head } = clone(r); Object.assign(cur, head); changed = true; }
    if (changed) emit("round", { round: cur }, opts);
  }
  /** One acknowledgement per member per entry; tapping again takes it back.
      on: true adds, false removes. The newest change per member and entry wins. */
  function applyAck({ key, memberId, at, on = true }, opts) {
    if (!key || !memberId || !at) return;
    const id = `${key}|${memberId}`;
    const seen = ackAt[id] ?? state.acks[key]?.[memberId] ?? 0;
    if (at <= seen) return;
    ackAt[id] = at;
    const by = (state.acks[key] = state.acks[key] || {});
    if (on) by[memberId] = at; else delete by[memberId];
    liveAcks.set(id, { key, memberId, at, on: !!on });
    emit("ack", { key, memberId, at, on: !!on }, opts);
  }
  function applyPrivacy({ memberId, privacy, at }, opts) {
    const m = state.members[memberId];
    if (!m || (m.privacyAt || 0) >= at) return;
    m.privacy = { ...privacy }; m.privacyAt = at;
    emit("privacy", { memberId, privacy: m.privacy, at }, opts);
  }

  /** "Not you?": one report per redemption; it flags the entry. */
  function applyReport(r, opts) {
    if (!r || !r.entryId || state.reports[r.entryId]) return;
    state.reports[r.entryId] = { ...r };
    const e = state.ledger.find((x) => x.id === r.entryId);
    if (e) e.reported = true;
    emit("report", { report: state.reports[r.entryId] }, opts);
  }
  /** A member's photo: newest wins. */
  function applyPhoto({ memberId, photo, at }, opts) {
    const m = state.members[memberId];
    if (!m || (m.photoAt || 0) >= at) return;
    m.photo = photo || null; m.photoAt = at;
    emit("profile", { memberId, photo: m.photo, at }, opts);
  }
  /** "Available today" at a branch: newest wins. */
  function applyAvailability({ branchId, availability, at }, opts) {
    if (!state.cafes[branchId] || !availability) return;
    const cur = state.availability[branchId];
    if (cur && (cur.at || 0) >= at) return;
    state.availability[branchId] = clone(availability);
    emit("menu", { branchId, availability: state.availability[branchId], at }, opts);
  }
  /** A brand's settings changed on this device: stamp them and share them. */
  function touchBrand(brandId) {
    const b = state.brands[brandId];
    if (!b) return;
    b.configAt = Date.now();
    emit("brand", { brandId });
  }
  /** A 6-digit executive PIN no other branch of the brand (or its owner) uses. */
  function newExecPin(b) {
    for (;;) {
      const p = String(100000 + Math.floor(Math.random() * 900000));
      if (p !== b.executive?.pin && !select.branches(b.id).some((c) => c.executivePin === p)) return p;
    }
  }
  /** "DS-K7Q": the brand's monogram and three letters, unused by any other branch. */
  function newCode(b) {
    for (;;) {
      const code = `${b.monogram}-${Array.from({ length: 3 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("")}`;
      if (!select.branchBySetupCode(code)) return code;
    }
  }

  /** Move an order on. Cup orders write the ledger: cancel (the member) or
      release (the café's reject); release plus an ordinary redeem when
      collected. uncollected: closed at closing time, never picked up. */
  function setPickupStatus(id, status, { reason = null, uncollected = false } = {}) {
    const o = state.orders[id];
    if (!o || !(PICKUP_NEXT[status] || []).includes(o.status)) return { ok: false, order: o };
    const now = Date.now();
    const entries = [];
    const stamped = [];
    // One line per cup: the order itself, or each cup drink at a table
    const lines = (o.items ? o.items.map((i) => ({ ...i, key: i.id, itemId: i.id })) : [{ ...o, key: o.id }])
      .filter((l) => l.pay === "cup" && state.members[l.memberId]);
    if (["cancelled", "rejected", "collected"].includes(status)) lines.forEach((l) => {
      // BACKEND: the release (and redeem) are ledger inserts in the same transaction as the status change
      const member = state.members[l.memberId];
      const extra = { ...(l.bonus ? { bonus: true } : {}), ...(l.itemId ? { itemId: l.itemId } : {}) };
      if (status === "cancelled") entries.push({ id: `cn_${l.key}`, type: "cancel", cancels: `hd_${l.key}`, memberId: l.memberId, cafeId: o.cafeId, cups: l.credits, credits: l.credits, orderId: o.id, channel: "pickup", at: now, cycle: l.cycle, live: true, ...extra });
      else entries.push({ id: `rl_${l.key}`, type: "release", releases: `hd_${l.key}`, memberId: l.memberId, cafeId: o.cafeId, cups: l.credits, credits: l.credits, orderId: o.id, channel: "pickup", at: now, cycle: l.cycle, live: true, ...extra });
      if (status === "collected") {
        if (!select.activity(l.memberId, ["redeem"]).some((e) => venueOf(e.cafeId) === venueOf(o.cafeId))) stamped.push(member);
        entries.push({
          id: `rd_${l.key}`, type: "redeem", memberId: l.memberId, cafeId: o.cafeId, cups: -l.credits, credits: l.credits, drinkId: l.drinkId,
          ...(o.brandId ? { brandId: o.brandId, temp: l.temp, price: l.price, topUp: l.topUp, topUpOnline: l.topUp > 0 } : {}), band: l.band || select.planBand(member.plan, o.cafeId),
          firstVisit: !(member.visits && member.visits[o.cafeId] > 0), orderId: o.id, channel: "pickup", at: now + 1, cycle: l.cycle, live: true, ...extra,
          ...(!uncollected && state.counter.staffId && state.counter.branchId === o.cafeId ? { staffId: state.counter.staffId } : {}),
          ...(uncollected ? { uncollected: true } : {}),
        });
      }
    });
    const prev = o.status;
    Object.assign(o, { status, updatedAt: now, times: { ...o.times, [status]: now } });
    if (reason) o.reason = reason;
    if (uncollected) o.uncollected = true;
    // Who handed it over: the staff member signed in at this counter (none when closed at closing time)
    if (status === "collected" && !uncollected && state.counter.staffId && state.counter.branchId === o.cafeId) o.collectedBy = state.counter.staffId;
    if ((status === "cancelled" || status === "rejected") && o.amount > 0) o.refunded = true; // BACKEND: refund via the payment provider
    appendEntries(entries);
    stamped.forEach(grantPassportReward);
    emit("pickup", { order: o, prev });
    return { ok: true, order: o };
  }

  /** Orders made but never picked up: once the café closes, a "ready" order
      is closed as collected, so the café is paid and the cup is used.
      Every device runs this; the ledger ids are fixed, so it counts once. */
  function closeUncollected(at = Date.now()) {
    Object.values(state.orders).forEach((o) => {
      if (o.status !== "ready") return;
      // BACKEND: a scheduled job at each café's closing time
      if (at >= select.closingAfter(o.cafeId, o.times?.ready || o.updatedAt)) setPickupStatus(o.id, "collected", { uncollected: true });
    });
  }

  function addMember(m) {
    const member = { pronoun: "them", visits: {}, cafesTried: [], plan: null, live: true, ...m };
    state.members[member.id] = member;
    if (member.memberNo > state.club.membersIssued) state.club.membersIssued = member.memberNo;
    return member;
  }

  /** Simulated wallet or card payment (1.6 s). A wallet number ending in 0000 fails. */
  function simulatePayment({ method, account = "", amount = 0 }) {
    const digits = String(account).replace(/\D/g, "");
    // BACKEND: POST /payments { method, account, amount } -> wallet or card provider
    return new Promise((resolve) => setTimeout(() => {
      if (method !== "card" && digits.endsWith("0000")) return resolve({ ok: false, reason: "declined", message: "The payment didn’t go through. Nothing was taken." });
      const labels = { jazzcash: "JazzCash", easypaisa: "Easypaisa", card: "Card" };
      resolve({ ok: true, payment: { method: labels[method] || method, last4: digits.slice(-4), amount } });
    }, 1600));
  }

  const giftCode = () => Array.from({ length: 6 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 31)]).join("");

  const actions = {
    setCafeStatus(cafeId, status) {
      // BACKEND: PATCH /cafes/:cafeId/status { status }
      applyStatus({ cafeId, status, at: Date.now(), mode: "manual" });
    },

    /** Busy level: "auto" (estimated from redemptions) or a fixed status. */
    setBusyMode(cafeId, mode) {
      const cafe = state.cafes[cafeId];
      if (!cafe) return;
      if (STATUSES.includes(mode)) return actions.setCafeStatus(cafeId, mode);
      cafe.busyMode = "auto";
      const est = select.busyEstimate(cafeId);
      // BACKEND: PATCH /cafes/:cafeId/status { mode: "auto" } (estimated server-side)
      applyStatus({ cafeId, status: est.status, at: cafe.status === est.status ? cafe.statusUpdatedAt : Date.now(), mode: "auto" });
    },

    /** Auto mode: re-estimate and publish only when the level changes. */
    refreshAutoBusy(cafeId) {
      const cafe = state.cafes[cafeId];
      if (!cafe || cafe.busyMode !== "auto") return;
      const est = select.busyEstimate(cafeId);
      if (est.status !== cafe.status) applyStatus({ cafeId, status: est.status, at: Date.now(), mode: "auto" });
    },

    /** Pause member cups for a while (a rush), or resume now (minutes 0). */
    pauseMemberCups(cafeId, minutes = 30) {
      // BACKEND: PATCH /cafes/:cafeId { paused_until }
      applyPause({ cafeId, until: minutes ? Date.now() + minutes * MIN : 0 });
    },

    /* ---------------- Counter device ----------------
       Set up once with a branch's setup code; then locked to that branch
       until a manager (or the owner) changes it with a PIN.
       // BACKEND: POST /counters { setupCode } -> a device token for one branch */
    setupCounter(code) {
      const c = select.branchBySetupCode(code);
      if (!c) return { ok: false, message: "That setup code didn’t match a branch. Check it with your manager." };
      state.counter = { branchId: c.id, staffId: null, managerUntil: 0 };
      emit("counter", { ...state.counter }, { remote: true });
      return { ok: true, branch: c };
    },
    /** Presenter shortcut, or a manager moving this device to another branch of the brand. */
    setCounterBranch(branchId) {
      if (!state.cafes[branchId]) return;
      state.counter = { branchId, staffId: null, managerUntil: 0 };
      emit("counter", { ...state.counter }, { remote: true });
    },
    /** A cashier (or the manager) starts a shift with their own 4-digit PIN. */
    startShift(staffId, pin) {
      // BACKEND: POST /branches/:id/shifts { staffId, pin } (PIN checked server-side, stored hashed)
      const c = state.cafes[state.counter.branchId];
      const s = c && (c.staff || []).find((x) => x.id === staffId);
      if (!s) return { ok: false, message: "That name isn’t on this branch." };
      if (!select.checkStaffPin(c.id, staffId, pin)) return { ok: false, message: "That PIN isn’t right. Try again." };
      state.counter.staffId = staffId;
      emit("counter", { ...state.counter }, { remote: true });
      return { ok: true, staff: s };
    },
    endShift() { state.counter.staffId = null; state.counter.managerUntil = 0; emit("counter", { ...state.counter }, { remote: true }); },
    /** A manager of this branch, or the brand's owner, unlocks manager things on this counter for 10 minutes. */
    unlockManager(pin) {
      const c = state.cafes[state.counter.branchId];
      const who = c && select.pinRole(c.brandId, pin);
      if (!who || (who.role === "manager" && who.branchId !== c.id)) return { ok: false, message: "That PIN isn’t a manager’s here." };
      state.counter.managerUntil = Date.now() + 10 * MIN;
      emit("counter", { ...state.counter }, { remote: true });
      return { ok: true, ...who };
    },
    lockManager() { state.counter.managerUntil = 0; emit("counter", { ...state.counter }, { remote: true }); },

    /** Redeem one cup at the counter. method: "number" | "scan" | "code".
        Picks the plan (select.counterCheck), writes one redeem entry with the
        branch, the staff member on shift, the drink as served, any top-up and
        a reference. Returns { ok, entry, plan, left } or the refusal.     */
    counterRedeem({ memberId, branchId = state.counter.branchId, drinkId, temp = "hot", method = "number", mods = null, extras = [] }) {
      // BACKEND: POST /redemptions { memberId, branchId, staffId, drinkId, temp, method, mods, extras } -> one ledger row
      const check = select.counterCheck(memberId, branchId);
      if (!check.ok) return check;
      const b = select.brandFor(branchId);
      const item = select.menuItem(b.id, drinkId) || b.menu[0];
      if (!select.isAvailable(branchId, item.id)) return { ...check, ok: false, reason: "unavailable", title: "Not available today", line: "Pick another drink." };
      if (item.inPlan === false) return { ...check, ok: false, reason: "not-in-plan", title: "Not in plan", line: "Members pay for this one as usual. Pick another drink for a cup." };
      const m = check.member;
      const plan = check.plan;
      const band = select.planBand(plan.plan, branchId);
      const p = select.drinkPrice(b.id, item, temp, band);
      const entry = {
        id: uid("rd"), type: "redeem", memberId, cafeId: branchId, branchId, brandId: b.id, staffId: state.counter.staffId || null,
        cups: -1, credits: 1, drinkId: item.id, temp: p.temp, price: p.price, topUp: p.topUp, band, method, planType: plan.plan.type,
        firstVisit: !(m.visits && m.visits[branchId] > 0), at: Date.now(), cycle: plan.cycle, live: true, ...(plan.bonus ? { bonus: true } : {}),
        channel: "counter", ...select.drinkChoices(b.id, p.temp, mods, extras),
      };
      entry.ref = select.redemptionRef(entry);
      const newStamp = !select.activity(m.id, ["redeem"]).some((e) => venueOf(e.cafeId) === venueOf(branchId));
      appendEntries([entry]);
      if (newStamp) grantPassportReward(m);
      return { ok: true, entry, member: m, plan, left: select.planSummary(m.id, plan).left };
    },
    /** Undo within rules.undoMinutes: an `undo` entry gives the cup back; the member is told. */
    undoRedemption(entryId) {
      // BACKEND: POST /redemptions/:id/undo (inserts the undo row; the redemption reads as undone)
      const e = select.entry(entryId);
      if (!e || !select.undoSecondsLeft(e)) return { ok: false, message: `Undo is only possible for ${state.rules.undoMinutes} minutes.` };
      // Only the cashier who served the cup can take it back
      if ((e.staffId || null) !== (state.counter.staffId || null)) {
        const who = e.staffId && select.staffMember(e.staffId);
        return { ok: false, reason: "not-yours", message: who ? `Only ${who.name}, who served this cup, can undo it.` : "Only the cashier who served this cup can undo it." };
      }
      appendEntries([{ id: `ud_${e.id}`, type: "undo", undoes: e.id, memberId: e.memberId, cafeId: e.cafeId, branchId: e.cafeId, brandId: e.brandId || null,
        staffId: e.staffId || null, channel: "counter", cups: e.credits || 0, credits: e.credits || 0, ...(e.type === "pass-sale" ? { passSale: true } : {}), at: Date.now(), cycle: e.cycle, live: true }]);
      return { ok: true, entry: e };
    },
    /** LCC admin only: add or take cups, with a reason. One `adjust` entry in
        the member's current plan cycle (cafeId: a My cafés venue, or null for
        cups usable anywhere). admin: { id, name } of the LCC admin. */
    adjustCups({ memberId, cups, reason, admin, cafeId = null }) {
      // BACKEND: POST /admin/members/:id/adjust { cups, reason } (admin role checked server-side)
      const m = state.members[memberId];
      const n = Math.trunc(Number(cups));
      if (!admin?.id) return { ok: false, reason: "not-admin", message: "Only Three Pours Admin can adjust cups." };
      if (!m || !m.plan) return { ok: false, reason: "no-plan", message: "This member has no plan to adjust." };
      if (!n) return { ok: false, reason: "no-cups", message: "Enter a number of cups to add or take." };
      if (!String(reason || "").trim()) return { ok: false, reason: "no-reason", message: "Write a reason for the adjustment." };
      const entry = { id: uid("ad"), type: "adjust", memberId, cafeId, cups: n, credits: Math.abs(n), reason: String(reason).trim(),
        adminId: admin.id, adminName: admin.name || null, at: Date.now(), cycle: m.cycle, live: true };
      appendEntries([entry]);
      return { ok: true, entry };
    },
    /** The member: "Not you? Report". Flags the redemption for the brand's owner and in LCC's records. */
    reportRedemption(entryId) {
      // BACKEND: POST /redemptions/:id/report (reviewed by LCC; the owner sees it live)
      const e = select.entry(entryId);
      if (!e) return { ok: false };
      applyReport({ entryId, memberId: e.memberId, brandId: e.brandId || state.cafes[e.cafeId]?.brandId, branchId: e.cafeId, at: Date.now() });
      return { ok: true };
    },
    /** The member: "That was me". Stays on this phone. */
    confirmRedemption(entryId) { state.confirmed[entryId] = Date.now(); },
    /** A profile photo (a small JPEG data URL), or null for initials. Synced so the counter sees it. */
    setMemberPhoto(photo, memberId = state.memberId) {
      // BACKEND: PUT /members/:id/photo (stored in object storage; a URL travels instead)
      applyPhoto({ memberId, photo: photo || null, at: Date.now() });
    },

    /* ---------------- Owner dashboard: menu, rules, branches, staff ---------------- */
    /** "Available today" for one drink at some branches. Every drink is back on tomorrow. */
    setAvailable(branchIds, drinkId, on) {
      // BACKEND: PUT /branches/:id/availability { drinkId, on } (resets at midnight)
      const at = Date.now();
      [].concat(branchIds).forEach((branchId) => {
        const cur = state.availability[branchId];
        const a = cur && cur.day === dayKey(at) ? clone(cur) : { day: dayKey(at), off: {} };
        if (on) delete a.off[drinkId]; else a.off[drinkId] = true;
        a.at = at;
        applyAvailability({ branchId, availability: a, at });
      });
    },
    /** A new price applies from tomorrow (members and the counter see today's price until then). */
    setMenuPrice(brandId, drinkId, { hot, iced }) {
      // BACKEND: INSERT INTO menu_prices (drink_id, hot, iced, valid_from = tomorrow)
      const b = state.brands[brandId];
      const item = b?.menu.find((d) => d.id === drinkId);
      if (!item) return;
      const tomorrow = startOfToday() + 24 * 60 * MIN;
      const ch = { hot: item.hot == null ? null : Number(hot), iced: item.iced == null ? null : Number(iced), from: tomorrow, at: Date.now() };
      if (ch.hot === item.hot && ch.iced === item.iced) delete b.priceChanges[drinkId];
      else b.priceChanges[drinkId] = ch;
      touchBrand(brandId);
    },
    /** Limits: cups per member a day at a branch, member cups a day per branch. */
    setBrandRules(brandId, patch) {
      const b = state.brands[brandId];
      if (!b) return;
      Object.assign(b.rules, patch);
      touchBrand(brandId);
    },
    setCafeHours(cafeId, open, close) {
      // BACKEND: PATCH /branches/:id { hours }
      const cafe = state.cafes[cafeId];
      const toMin = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); };
      cafe.hours = { open, close, label: `${fmt.clock(toMin(open))} – ${fmt.clock(toMin(close))}` };
      touchBrand(cafe.brandId);
    },
    /** A new branch: it shows in the member app's Cafés and map, and gets its own counter setup code. */
    addBranch(brandId, { name, area }) {
      // BACKEND: POST /brands/:id/branches
      const b = state.brands[brandId];
      const nm = String(name || "").trim();
      const a = state.areas.find((x) => x.id === area) || state.areas[0];
      if (!b || !nm) return { ok: false, message: "Give the branch a name." };
      const first = select.branches(brandId)[0];
      // A café's first extra branch: the original one gets its area as its branch name
      if (first && !first.branch) Object.assign(first, { branch: state.areas.find((x) => x.id === first.area)?.name || "Main", short: state.areas.find((x) => x.id === first.area)?.name || "Main" });
      const id = uid("br");
      const c = {
        ...clone(first), id, brandId, name: b.name, branch: nm, short: nm, label: `${b.name} · ${nm}`, pinName: `${b.monogram} · ${nm}`,
        area: a.id, x: a.x + 18, y: a.y - 14, status: "quiet", statusUpdatedAt: Date.now(), busyMode: "auto", pausedUntil: 0,
        avgDailyCups: 5, distanceKm: 5, added: true, setupCode: newCode(b), executivePin: newExecPin(b),
        staff: [{ id: uid("st"), name: "Manager", role: "manager", pin: String(1000 + Math.floor(Math.random() * 9000)) }],
      };
      state.cafes[id] = c;
      state.cafeOrder.push(id);
      state.partner[id] = { payoutDay: 5, payouts: [] };
      touchBrand(brandId);
      return { ok: true, branch: c };
    },
    renameBranch(branchId, name) {
      const c = state.cafes[branchId];
      const nm = String(name || "").trim();
      if (!c || !nm) return;
      const b = state.brands[c.brandId];
      if (select.branches(b.id).length > 1 || c.branch) Object.assign(c, { branch: nm, short: nm, label: `${b.name} · ${nm}`, pinName: `${b.monogram} · ${nm}` });
      else { c.name = nm; }
      touchBrand(c.brandId);
    },
    /** Staff at a branch. Everyone has a 4-digit PIN (they type it to start a
        shift), unique at the branch; managers' PINs are also unique at the brand. */
    addStaff(branchId, { name, role = "staff", pin = "" }) {
      // BACKEND: POST /branches/:id/staff (PIN stored hashed)
      const c = state.cafes[branchId];
      const nm = String(name || "").trim();
      if (!c || !nm) return { ok: false, message: "Add a name." };
      if (!/^\d{4}$/.test(pin)) return { ok: false, message: "PINs are four digits." };
      if (c.staff.some((x) => x.pin === pin) || (role === "manager" && select.pinRole(c.brandId, pin))) return { ok: false, message: "Someone already uses that PIN." };
      const s = { id: uid("st"), name: nm, role, pin };
      c.staff.push(s);
      touchBrand(c.brandId);
      return { ok: true, staff: s };
    },
    removeStaff(branchId, staffId) {
      const c = state.cafes[branchId];
      if (!c || c.staff.length <= 1) return { ok: false, message: "A branch needs at least one person." };
      c.staff = c.staff.filter((s) => s.id !== staffId);
      if (state.counter.staffId === staffId) state.counter.staffId = null;
      touchBrand(c.brandId);
      return { ok: true };
    },
    setStaffPin(branchId, staffId, pin) {
      const c = state.cafes[branchId];
      const s = c?.staff.find((x) => x.id === staffId);
      if (!s || !/^\d{4}$/.test(pin)) return { ok: false, message: "PINs are four digits." };
      const taken = s.role === "manager" ? select.pinRole(c.brandId, pin) : null;
      if ((taken && taken.staff?.id !== staffId) || c.staff.some((x) => x.id !== staffId && x.pin === pin)) return { ok: false, message: "Someone already uses that PIN." };
      s.pin = pin;
      touchBrand(c.brandId);
      return { ok: true };
    },
    /* ---------------- LCC admin (#/admin) ---------------- */
    /** Keep a drink in or out of LCC plans. Syncs with the brand's settings. */
    setInPlan(brandId, drinkId, on) {
      // BACKEND: PATCH /admin/brands/:id/menu/:drinkId { inPlan }
      const d = state.brands[brandId]?.menu.find((x) => x.id === drinkId);
      if (!d) return { ok: false };
      d.inPlan = !!on;
      touchBrand(brandId);
      return { ok: true, item: d };
    },
    /** A new 6-digit executive PIN: the brand owner's (branchId null) or one
        branch's. A single café has one PIN for both, so both change. */
    resetExecPin(brandId, branchId = null) {
      // BACKEND: POST /admin/brands/:id/pins/reset { branchId } (stored hashed; sent to the owner)
      const b = state.brands[brandId];
      if (!b) return { ok: false };
      const pin = newExecPin(b);
      const list = select.branches(brandId);
      if (list.length === 1) { b.executive = { ...(b.executive || {}), pin }; list[0].executivePin = pin; }
      else if (branchId) { const c = state.cafes[branchId]; if (!c || c.brandId !== brandId) return { ok: false }; c.executivePin = pin; }
      else b.executive = { ...(b.executive || {}), pin };
      touchBrand(brandId);
      return { ok: true, pin };
    },
    /** LCC pays a branch for a month: one payout record, which #/partner shows
        as paid. Never twice for the same branch and month. */
    markPayoutPaid(branchIds, month, admin = null) {
      // BACKEND: POST /admin/payouts { branchId, month } -> bank transfer, then a payouts row
      const ids = (Array.isArray(branchIds) ? branchIds : [branchIds]).filter((id) => state.cafes[id] && !select.payoutRecord(id, month));
      if (!ids.length) return { ok: false, message: "Already paid." };
      const now = Date.now();
      const brands = new Set();
      ids.forEach((id) => {
        const p = select.monthPayout(id, month);
        const rec = { month, cups: p.cups, amount: p.earned, paidAt: now, by: admin?.name || "Three Pours", ref: `PO-${String(now).slice(-6)}` };
        state.partner[id] = state.partner[id] || { payoutDay: 5, payouts: [] };
        state.partner[id].payouts = [rec, ...state.partner[id].payouts].sort((a, b) => b.month - a.month);
        brands.add(state.cafes[id].brandId);
      });
      brands.forEach(touchBrand);
      emit("payout", { branchIds: ids, month });
      return { ok: true, count: ids.length };
    },
    /** A fresh counter setup code for a branch (the old one stops working for new devices). */
    newSetupCode(branchId) {
      const c = state.cafes[branchId];
      if (!c) return null;
      c.setupCode = newCode(state.brands[c.brandId]);
      touchBrand(c.brandId);
      return c.setupCode;
    },

    /** The member picks a drink in the app ("Use a cup"); the counter sees it with their code.
        Passing no drink clears it ("I'll order at the counter"). Nothing is spent until the counter redeems. */
    placeOrder({ brandId, drinkId, temp } = {}, memberId = state.memberId) {
      // BACKEND: PUT /members/:id/order { brandId, drinkId, temp } (short-lived)
      const item = drinkId ? select.menuItem(brandId, drinkId) : null;
      applyOrder({ memberId, order: item ? { brandId, drinkId, temp: select.servedTemp(item, temp) } : null, at: Date.now() });
    },

    /** Order ahead for pickup. pay: "cup" (holds a cup now; any top-up paid
        online) or "paid" (full price online). Returns { ok, order } or { ok: false, message }. */
    placePickup({ cafeId, drinkId, temp, asap = true, pickupAt = null, pay = "cup", payment = null }, memberId = state.memberId) {
      // BACKEND: POST /orders { cafeId, drinkId, temp, pickupAt, pay, paymentId } -> order row (+ hold row in the ledger)
      const m = state.members[memberId];
      const avail = select.pickupAvailable(cafeId);
      if (!m || !avail.ok) return { ok: false, message: avail.message };
      const q = select.pickupQuote(memberId, cafeId, drinkId, temp);
      if (pay === "cup" && !q.cup.ok) return { ok: false, message: q.cup.message };
      const now = Date.now();
      const when = asap || !pickupAt ? now + state.rules.orderAsapMinutes * MIN : pickupAt;
      const cup = pay === "cup";
      const order = {
        id: uid("o"), memberId, memberName: m.firstName, cafeId, brandId: q.brandId, drinkId: q.drinkId, temp: q.temp, price: q.price,
        credits: cup ? q.credits : 0, topUp: cup ? q.topUp : 0, band: q.band, pay: cup ? "cup" : "paid", amount: cup ? q.topUp : q.price, payment,
        bonus: cup && q.cup.bonus, asap: !!asap || !pickupAt, pickupAt: when, status: "placed", placedAt: now, updatedAt: now, times: { placed: now },
        cycle: m.cycle, live: true, profiles: profilesFor([memberId]),
      };
      state.orders[order.id] = order;
      if (cup) appendEntries([{ id: `hd_${order.id}`, type: "hold", memberId, cafeId, cups: -q.credits, credits: q.credits, orderId: order.id, at: now, cycle: m.cycle, live: true, ...(order.bonus ? { bonus: true } : {}) }]);
      emit("pickup", { order, prev: null });
      // BACKEND: send email/SMS: the order, the café, the pickup code and "Tell the counter your number: LCC 42"
      //   (one message to the member's phone and email; the app's confirmation screen shows "Confirmation sent to …")
      return { ok: true, order, sentTo: select.maskedPhone(m.phone) };
    },

    /** Simulated online payment (full price, or a cup's top-up), then the order is placed.
        Like plan checkout: a wallet number ending in 0000 fails. */
    checkoutPickup(order, { method, account = "" }) {
      const q = select.pickupQuote(state.memberId, order.cafeId, order.drinkId, order.temp);
      const amount = order.pay === "cup" ? q.topUp : q.price;
      const digits = String(account).replace(/\D/g, "");
      // BACKEND: POST /payments { method, account, amount } -> wallet or card provider, then POST /orders
      return new Promise((resolve) => {
        setTimeout(() => {
          if (method !== "card" && digits.endsWith("0000")) { resolve({ ok: false, reason: "declined", message: "The payment didn’t go through. Nothing was taken." }); return; }
          const labels = { jazzcash: "JazzCash", easypaisa: "Easypaisa", card: "Card" };
          resolve(actions.placePickup({ ...order, payment: { method: labels[method] || method, last4: digits.slice(-4), amount } }));
        }, 1600);
      });
    },

    /** The member cancels (within the window, before the café starts). The cup comes back. */
    cancelPickup(id) {
      // BACKEND: POST /orders/:id/cancel
      const o = state.orders[id];
      if (!o || o.memberId !== state.memberId || !select.canCancelPickup(o)) return { ok: false, message: "The café has started on it, so it can’t be cancelled now." };
      return setPickupStatus(id, "cancelled");
    },

    /** Café: Start, Ready, Collected. */
    advancePickup(id) {
      // BACKEND: PATCH /orders/:id { status }
      const o = state.orders[id];
      if (!o) return { ok: false };
      const next = { placed: "preparing", preparing: "ready", ready: "collected" }[o.status];
      return next ? setPickupStatus(id, next) : { ok: false, order: o };
    },

    /** Café: can't make it. reason: "out-of-stock" | "closing-soon". The cup (or payment) goes back. */
    rejectPickup(id, reason) {
      // BACKEND: POST /orders/:id/reject { reason } (refund for paid orders)
      return setPickupStatus(id, "rejected", { reason });
    },

    /** Switch plan now: whatever is left expires, the new cups start fresh,
        and the month restarts today. Works in both directions.            */
    choosePlan(plan, { payment, memberId = state.memberId } = {}) {
      // plan: { type: "explorer", tierId } | { type: "mycafes", allocation }
      // BACKEND: POST /subscriptions { plan, paymentId } -> expire + purchase ledger rows
      const member = state.members[memberId];
      const now = Date.now();
      const entries = [];
      // Accounts pass: the membership number comes with the first paid plan, never at sign-up
      // BACKEND: the next number from a sequence (never reused), in the same transaction
      if (member.memberNo == null) { member.memberNo = state.club.membersIssued + 1; state.club.membersIssued = member.memberNo; }
      // Close the old cycle: one expire entry per bucket that still has cups
      const old = select.balance(member.id);
      if (old.type === "mycafes") {
        Object.entries(old.perCafe).forEach(([cafeId, b]) => { if (b.left > 0) entries.push({ id: uid("l"), type: "expire", memberId: member.id, cafeId, cups: -b.left, at: now, cycle: member.cycle, live: true }); });
        if (old.bonus > 0) entries.push({ id: uid("l"), type: "expire", memberId: member.id, cafeId: null, cups: -old.bonus, at: now, cycle: member.cycle, live: true });
      } else if (old.left > 0) {
        entries.push({ id: uid("l"), type: "expire", memberId: member.id, cafeId: null, cups: -old.left, at: now, cycle: member.cycle, live: true });
      }
      // New cycle
      const cycle = uid("c");
      member.plan = plan.type === "pass"
        ? { type: "pass", ...(plan.tier === "plus" ? { tier: "plus" } : {}) }
        : plan.type === "brand"
        ? { type: "brand", brandId: plan.brandId, planId: plan.planId }
        : plan.type === "explorer"
        ? { type: "explorer", tierId: select.tier(plan.tierId).id }
        : (() => {
          const allocation = Object.fromEntries(Object.entries(clone(plan.allocation || state.builder)).filter(([, n]) => n > 0));
          const from = plan.allocation ? plan.bands || {} : state.builderBands;
          const bands = Object.fromEntries(Object.keys(allocation).map((id) => [id, select.band(from[id]).id]));
          return { type: "mycafes", allocation, bands };
        })();
      member.cycle = cycle;
      member.cycleStartedAt = now;
      // A pack lasts packDays and doesn't renew; the Pass and older plans run a month
      member.renewsAt = member.plan.type === "explorer" ? now + state.planConfig.packDays * 24 * 60 * MIN : addMonths(now, 1);
      member.planChangedAt = now;
      if (payment) member.payment = payment;
      if (member.plan.type === "brand") {
        entries.push({ id: uid("l"), type: "purchase", memberId: member.id, cafeId: null, brandId: plan.brandId, cups: select.quote(member.plan).cups, at: now, cycle, live: true });
      } else if (member.plan.type === "explorer") {
        entries.push({ id: uid("l"), type: "purchase", memberId: member.id, cafeId: null, cups: select.tier(member.plan.tierId).cups, packId: member.plan.tierId, at: now, cycle, live: true });
      } else if (member.plan.type === "pass") {
        // BACKEND: a monthly subscription; each renewal is one 0-cup purchase row
        const T = select.passTier(member.plan);
        entries.push({ id: uid("l"), type: "purchase", memberId: member.id, cafeId: null, cups: 0, pass: true, tier: T.tier, price: T.price, at: now, cycle, live: true });
      } else {
        Object.entries(member.plan.allocation).forEach(([cafeId, n]) => entries.push({ id: uid("l"), type: "purchase", memberId: member.id, cafeId, cups: n, at: now, cycle, live: true }));
      }
      appendEntries(entries);
      emit("plan", { member, plan: member.plan });
      emit("member", { member });
    },

    /** Simulated payment, then the plan applies. Resolves { ok, message? }.
        A wallet number ending in 0000 fails, so the error path can be shown. */
    checkout({ plan, method, account = "" }) {
      const q = select.quote(plan);
      if (!q.meetsMinimum) return Promise.resolve({ ok: false, reason: "minimum", message: `Plans start at ${state.rules.minCupsTotal} cups.` });
      if (plan.type === "explorer" && select.tier(plan.tierId)?.oncePerPerson && select.trialUsed()) return Promise.resolve({ ok: false, reason: "trial-used", message: "The Trial is once per person." });
      const digits = String(account).replace(/\D/g, "");
      // BACKEND: POST /payments { method, account, amount: q.price } -> wallet or card provider
      return new Promise((resolve) => {
        setTimeout(() => {
          if (method !== "card" && digits.endsWith("0000")) {
            resolve({ ok: false, reason: "declined", message: "The payment didn’t go through. Nothing was taken." });
            return;
          }
          const labels = { jazzcash: "JazzCash", easypaisa: "Easypaisa", card: "Card" };
          const hadNo = select.member().memberNo != null;
          actions.choosePlan(plan, { payment: { method: labels[method] || method, last4: digits.slice(-4) } });
          // numbered: this payment gave the member their number (the card is issued next)
          resolve({ ok: true, quote: q, member: select.member(), numbered: !hadNo });
        }, 1600);
      });
    },

    /** My cafés draft: cups at one venue (a single café, or a chain as one). 0 removes it. */
    setBuilderCups(cafeId, cups) {
      if (!select.venue(cafeId)) return;
      // Cap per café and for the whole month (rules.maxCupsTotal)
      const others = Object.entries(state.builder).reduce((t, [id, x]) => t + (id === cafeId ? 0 : x || 0), 0);
      const room = Math.max(0, state.rules.maxCupsTotal - others);
      const n = Math.max(0, Math.min(state.rules.maxCupsPerCafe, room, Math.round(cups)));
      if (n === 0) { delete state.builder[cafeId]; delete state.builderBands[cafeId]; }
      else state.builder[cafeId] = n;
      emit("builder", { cafeId, cups: n, price: select.customPrice() });
    },
    /** My cafés draft: the band for one venue (only bands it serves). */
    setBuilderBand(cafeId, bandId) {
      if (!select.venueBands(cafeId).some((b) => b.id === bandId)) return;
      state.builderBands[cafeId] = bandId;
      emit("builder", { cafeId, band: bandId, price: select.customPrice() });
    },

    /** Replace the whole builder draft (e.g. start from the current plan). */
    setBuilder(allocation, bands = {}) {
      const max = state.rules.maxCupsPerCafe;
      state.builder = {};
      state.builderBands = {};
      let room = state.rules.maxCupsTotal;
      Object.entries(allocation || {}).forEach(([id, n]) => {
        const v = Math.max(0, Math.min(max, room, Math.round(n)));
        if (select.venue(id)) room -= v;
        if (select.venue(id) && v) { state.builder[id] = v; if (bands[id]) state.builderBands[id] = bands[id]; }
      });
      emit("builder", { price: select.customPrice() });
    },

    updateMember(patch) {
      // BACKEND: PATCH /me
      Object.assign(select.member(), patch);
      emit("member", { member: select.member() });
    },

    /** Gift cups to a friend. Explorer gifts come out of the pool and work at
        any café; My cafés gifts come out of one café's reserved cups and stay
        at that café. Writes one gift entry, so balances update everywhere. */
    sendGift({ toName, toPhone, cups, cafeId = null, message = "" }) {
      const member = select.member();
      const n = Math.max(1, Math.min(state.rules.giftMaxCups, cups | 0));
      const from = member.plan?.type === "mycafes" ? cafeId : null;
      if (member.plan?.type === "mycafes" && !select.venue(from)) return { ok: false, message: "Choose which café’s cups to give." };
      const have = from ? (select.balance(member.id).perCafe[from]?.left || 0) : select.poolBalance(member.id) || 0;
      if (have < n) return { ok: false, message: `You have ${fmt.cups(have)} to give${from ? ` at ${state.cafes[from].name}` : ""}, so you can gift up to ${have}.` };
      const sentAt = Date.now();
      const code = giftCode();
      // BACKEND: POST /gifts { to_phone, cups, cafe_id, message } -> gift row with a unique code, expires_at
      const gift = {
        id: uid("g"),
        fromId: member.id,
        toName: String(toName).trim(), toPhone, cups: n, cafeId: from, message: String(message).trim().slice(0, state.rules.giftMessageMax),
        code,
        sentAt,
        expiresAt: sentAt + state.rules.giftExpiryDays * 24 * 60 * MIN,
      };
      // BACKEND: ledger insert (type gift) in the same transaction as the gift
      appendEntries([{ id: uid("l"), type: "gift", memberId: member.id, cafeId: from, cups: -n, at: sentAt, cycle: member.cycle, live: true, giftCode: code, toName: gift.toName }]);
      state.gifts.push(gift);
      emit("gift", { gift });
      emit("member", { member });
      return { ok: true, gift };
    },

    /** Book a seat at a café gathering: a simulated payment, then a ticket entry. */
    bookGathering(gatheringId, { method, account = "" }) {
      // BACKEND: POST /gatherings/:id/tickets (seat held server-side, payment through the provider)
      const g = select.brandGathering(gatheringId);
      if (!g) return Promise.resolve({ ok: false, message: "That gathering isn’t listed any more." });
      if (g.mine) return Promise.resolve({ ok: true, ticket: g.mine, already: true });
      if (!g.canBook) return Promise.resolve({ ok: false, message: g.left <= 0 ? "Every seat is taken." : "Booking has closed for this one." });
      return simulatePayment({ method, account, amount: g.price }).then((res) => {
        if (!res.ok) return res;
        const again = select.brandGathering(gatheringId);
        if (again.mine) return { ok: true, ticket: again.mine };
        if (!again.canBook) return { ok: false, message: "The last seat went while you were paying. Nothing was taken." };
        const m = state.members[state.memberId];
        const t = { id: uid("tk"), type: "ticket", memberId: m.id, cafeId: g.cafeId, branchId: g.cafeId, brandId: g.brandId, gatheringId, cups: 0,
          price: g.price, payment: res.payment, at: Date.now(), cycle: m.cycle, live: true };
        t.ref = select.ticketRef(t);
        appendEntries([t]);
        return { ok: true, ticket: t };
      });
    },
    /** The counter: a guest arrives. Writes the included coffee as an event-cup
        entry (paid to the café at the gathering's coffeeValue; no cups). */
    checkInTicket(ticketId, { staffId = state.counter?.staffId || null, at = Date.now() } = {}) {
      // BACKEND: POST /tickets/:id/check-in -> one ledger row
      const x = select.ticket(ticketId);
      if (!x) return { ok: false, message: "Ticket not found." };
      if (x.checkIn) return { ok: true, entry: x.checkIn, already: true };
      const t = x.ticket, g = x.gathering;
      const m = state.members[t.memberId];
      const entry = { id: `ec_${t.id}`, type: "event-cup", memberId: t.memberId, cafeId: t.cafeId, branchId: t.cafeId, brandId: t.brandId, gatheringId: t.gatheringId,
        ticketId: t.id, cups: 0, value: g.coffeeValue || 0, staffId, at, cycle: m?.cycle || null, live: true };
      appendEntries([entry]);
      return { ok: true, entry };
    },
    /** The owner sets the café's member offer (demo: from the dashboard). */
    setMemberOffer(brandId, patch) {
      // BACKEND: PATCH /brands/:id/member-offer
      const b = state.brands[brandId];
      if (!b) return { ok: false };
      const cur = select.memberOffer(brandId);
      const percent = Math.max(5, Math.min(50, Math.round(Number(patch.percent ?? cur.percent))));
      let appliesTo = patch.appliesTo === undefined ? cur.appliesTo : patch.appliesTo;
      appliesTo = Array.isArray(appliesTo) ? appliesTo.filter((id) => b.menu.some((d) => d.id === id)) : "all";
      if (Array.isArray(appliesTo) && !appliesTo.length) appliesTo = "all";
      const hours = patch.hours === undefined ? cur.hours : patch.hours;
      b.memberOffer = { percent, appliesTo, hours };
      touchBrand(brandId);
      return { ok: true, offer: select.memberOffer(brandId) };
    },
    /** Sample names on (the owner's dashboard and Admin) or off (everywhere else).
        Swaps the display names of every brand, branch and listed café for the
        invented ones in data.js sampleNames; brandConfig still sends the real ones. */
    useSampleNames(on) {
      if (!!on === sampleOn) return;
      sampleOn = !!on;
      const SN = LCC.data.sampleNames || {};
      const swap = (obj, key, fields) => {
        if (!obj || !SN[key]) return;
        if (on) { real.set(obj, Object.fromEntries(fields.map((f) => [f, obj[f]]))); }
        const keep = real.get(obj);
        if (!keep) return;
        if (!on) { Object.assign(obj, keep); real.delete(obj); return; }
        const [nm, mono] = SN[key];
        fields.forEach((f) => { if (typeof obj[f] === "string") obj[f] = f === "monogram" ? mono : obj[f].split(keep.name || nm).join(nm); });
        obj.name = nm;
      };
      Object.values(state.brands).forEach((b) => {
        const orig = b.name;
        swap(b, b.id, ["name", "monogram", "menuNote"]);
        if (b.account && SN[b.id]) {
          if (on) { real.set(b.account, { label: b.account.label }); b.account.label = b.account.label.split(orig).join(SN[b.id][0]); }
          else if (real.get(b.account)) { Object.assign(b.account, real.get(b.account)); real.delete(b.account); }
        }
      });
      Object.values(state.cafes).forEach((c) => {
        const key = c.brandId || c.id;
        if (!SN[key]) return;
        if (on) {
          const brandName = real.get(state.brands[key])?.name || c.name;
          real.set(c, { name: c.name, label: c.label, pinName: c.pinName });
          const nm = SN[key][0];
          c.name = c.name.split(brandName).join(nm);
          if (c.label) c.label = c.label.split(brandName).join(nm);
          if (c.pinName) c.pinName = c.pinName.replace(/^[A-Z]{2} · /, `${SN[key][1]} · `);
        } else if (real.get(c)) { Object.assign(c, real.get(c)); real.delete(c); }
      });
      (LCC.data.comingSoon || []).forEach((c) => swap(c, c.id, ["name"]));
    },
    /** Three Pours Admin pauses or restores a café (every branch of the brand). In memory only. */
    setListing(brandId, listing) {
      // BACKEND: PATCH /admin/brands/:id { listing } (logged in the audit log)
      const b = state.brands[brandId];
      if (!b || !["live", "paused"].includes(listing)) return { ok: false };
      b.listing = listing; b.listingAt = Date.now();
      touchBrand(brandId);
      return { ok: true, listing };
    },
    /** "Host a gathering here" (demo only: kept on this device, nothing is sent). */
    requestGathering(brandId, { branchId, slot, capacity }) {
      // BACKEND: POST /gathering-requests (the Three Pours team replies)
      if (!state.cafes[branchId]) return { ok: false, message: "Pick a branch." };
      const r = { id: uid("hr"), brandId, branchId, slot, capacity: Number(capacity), at: Date.now() };
      state.hostRequests.push(r);
      emit("hostRequest", { request: r });
      return { ok: true, request: r };
    },

    rsvp(gatheringId, going = true) {
      // BACKEND: POST /gatherings/:id/rsvps { going } (seats and priority checked server-side)
      const g = select.gathering(gatheringId);
      if (!g) return { ok: false };
      if (going && !g.canRsvp) return { ok: false, message: g.left <= 0 ? "Every seat is taken." : "RSVPs aren’t open to you yet." };
      applyRsvp({ gatheringId, memberId: state.memberId, going, at: Date.now() });
      return { ok: true, gathering: select.gathering(gatheringId) };
    },

    /** Presenter: start a brand-new member, keeping Mumtaz exactly as she is. */
    beginNewMember({ firstName, lastName = "", phone, area }) {
      // BACKEND: POST /members -> the next member number from a sequence (never reused)
      if (!state.session.saved) state.session.saved = { memberId: state.memberId, builder: clone(state.builder) };
      const now = Date.now();
      const member = addMember({
        id: uid("m"),
        firstName, lastName, phone, area,
        initials: `${firstName[0] || ""}${lastName[0] || ""}`.toUpperCase(),
        memberNo: null, // Accounts pass: given with the Pass (choosePlan), not at sign-up
        memberSince: now,
        cycle: uid("c"), cycleStartedAt: now, renewsAt: addMonths(now, 1),
      });
      state.memberId = member.id;
      emit("session", { memberId: member.id });
      emit("member", { member });
      return member;
    },

    /** Edit the new member's details before they pay (they went back a step). */
    updateNewMember(memberId, { firstName, lastName = "", phone, area }) {
      const m = state.members[memberId];
      if (!m || !m.live) return;
      Object.assign(m, { firstName, lastName, phone, area, initials: `${firstName[0] || ""}${lastName[0] || ""}`.toUpperCase() });
      emit("member", { member: m });
    },

    /** A new member joined with an invitation code: Joined now. Both get the
        referral Beans once they buy a plan or pay for an order (select.beans). */
    claimInvite(code, memberId = state.memberId) {
      const member = state.members[memberId];
      const inviter = select.inviter(code);
      if (!member || !inviter || inviter.id === member.id || member.invitedBy) return { ok: false };
      // BACKEND: POST /invites/claim { code } -> members.invited_by (once per new member)
      member.invitedBy = inviter.id;
      emit("member", { member });
      return { ok: true, inviter };
    },

    /** Spend Beans on a reward. Drinks become cups (a `reward` entry), funded
        like any cup; the evening keeps a seat at the members' evening. */
    redeemBeans(rewardId, memberId = state.memberId) {
      const m = state.members[memberId];
      const b = select.beans(memberId);
      const r = b.rewards.find((x) => x.id === rewardId);
      if (!m || !r) return { ok: false, message: "That reward isn’t available." };
      if (b.balance < r.beans) return { ok: false, message: `${r.beans - b.balance} more Beans for this one.` };
      if (r.cups && !m.plan) return { ok: false, message: "Choose a plan first. Complimentary drinks join your cups." };
      if (r.gathering && (r.gathering.going || r.gathering.past)) return { ok: false, message: r.gathering.going ? "Your seat is already kept." : "That evening has passed." };
      const at = Date.now();
      const id = uid("bn");
      // BACKEND: POST /beans/redeem { reward } -> ledger rows in one transaction
      const entries = [{ id, type: "beans", memberId, cafeId: null, cups: 0, beans: -r.beans, title: r.title, meta: "Redeemed", reward: r.id, at, cycle: m.cycle, live: true }];
      if (r.cups) entries.push({ id: `${id}_cups`, type: "reward", reason: "beans", memberId, cafeId: null, cups: r.cups, at, cycle: m.cycle, live: true });
      appendEntries(entries);
      if (r.gathering) applyRsvp({ gatheringId: r.gathering.id, memberId, going: true, at });
      return { ok: true, reward: r };
    },

    /* ---------------- Circles ---------------- */

    /** Start a Circle: you're its host and first member. */
    createCircle(name, memberId = state.memberId) {
      // BACKEND: POST /circles { name } -> circle row + an invitation link
      const m = state.members[memberId];
      const clean = String(name || "").trim().replace(/\s+/g, " ").slice(0, 40);
      if (!m || clean.length < 2) return { ok: false, message: "Give your Circle a name." };
      const now = Date.now();
      const c = { id: uid("cc"), name: clean, hostId: m.id, createdAt: now, updatedAt: now, members: { [m.id]: { joinedAt: now } }, live: true, profiles: profilesFor([m.id]) };
      state.circles[c.id] = c;
      emit("circle", { circle: c });
      return { ok: true, circle: c };
    },
    /** Join by link. Up to circleRules.maxMembers. */
    joinCircle(circleId, memberId = state.memberId) {
      // BACKEND: POST /circles/:id/members (checked against the invitation link)
      const c = state.circles[circleId];
      const m = state.members[memberId];
      if (!c || c.closed || !m) return { ok: false, message: "That Circle isn’t available." };
      if (c.members[memberId]) return { ok: true, circle: c };
      if (Object.keys(c.members).length >= state.circleRules.maxMembers) return { ok: false, message: `This Circle is full. A Circle has up to ${state.circleRules.maxMembers} members.` };
      c.members[memberId] = { joinedAt: Date.now() };
      c.profiles = { ...(c.profiles || {}), ...profilesFor([memberId]) };
      c.updatedAt = Date.now();
      emit("circle", { circle: c });
      return { ok: true, circle: c };
    },
    /** Leave at any time. A host who leaves hands the Circle to the longest-standing member. */
    leaveCircle(circleId, memberId = state.memberId) {
      // BACKEND: DELETE /circles/:id/members/me
      const c = state.circles[circleId];
      if (!c || !c.members[memberId]) return { ok: false };
      delete c.members[memberId];
      const left = Object.entries(c.members).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
      if (!left.length) c.closed = true;
      else if (c.hostId === memberId) c.hostId = left[0][0];
      c.updatedAt = Date.now();
      emit("circle", { circle: c });
      return { ok: true };
    },
    /** The host removes a member. */
    removeFromCircle(circleId, memberId) {
      // BACKEND: DELETE /circles/:id/members/:memberId (host only)
      const c = state.circles[circleId];
      if (!c || c.hostId !== state.memberId || memberId === c.hostId || !c.members[memberId]) return { ok: false };
      delete c.members[memberId];
      c.updatedAt = Date.now();
      emit("circle", { circle: c });
      return { ok: true };
    },
    /** Call a round: a café and a time. The caller is coming. */
    callRound(circleId, { cafeId, at }, memberId = state.memberId) {
      // BACKEND: POST /circles/:id/rounds { cafeId, at }
      const c = state.circles[circleId];
      if (!c || !c.members[memberId] || !state.cafes[cafeId] || !at) return { ok: false, message: "Choose a café and a time." };
      const now = Date.now();
      const r = { id: uid("rd"), circleId, callerId: memberId, cafeId, at, createdAt: now, updatedAt: now, groupId: null, answers: { [memberId]: { going: true, at: now } }, live: true };
      state.rounds[r.id] = r;
      emit("round", { round: r });
      return { ok: true, round: r };
    },
    /** "I'll be there" or "Not this time". */
    answerRound(roundId, going, memberId = state.memberId) {
      const r = state.rounds[roundId];
      if (!r || !state.circles[r.circleId]?.members[memberId]) return { ok: false };
      r.answers[memberId] = { going: !!going, at: Date.now() };
      r.updatedAt = Math.max(r.updatedAt || 0, 1); // so join snapshots carry it
      emit("round", { round: r });
      return { ok: true };
    },
    /** A round becomes a table (group order) that everyone coming can add to. */
    setRoundTable(roundId, groupId) {
      const r = state.rounds[roundId];
      if (!r) return { ok: false };
      r.groupId = groupId; r.updatedAt = Date.now();
      emit("round", { round: r });
      return { ok: true };
    },
    /** One quiet acknowledgement of a Circle entry; tap again to take it back. */
    acknowledge(key, memberId = state.memberId) {
      // BACKEND: PUT / DELETE /circles/acks/:key (unique per member and entry)
      const on = !state.acks[key]?.[memberId];
      applyAck({ key, memberId, at: Math.max(Date.now(), (ackAt[`${key}|${memberId}`] || 0) + 1), on });
      return { ok: true, on };
    },
    /** Share my coffee with my Circles, hide which branch. */
    setPrivacy(patch, memberId = state.memberId) {
      // BACKEND: PATCH /me/privacy
      applyPrivacy({ memberId, privacy: { ...select.privacy(memberId), ...patch }, at: Date.now() });
      emit("member", { member: state.members[memberId] });
    },

    /* ---------------- Group orders ---------------- */

    /** The host opens a table: café, pickup time, and whether they cover it. */
    startGroup({ cafeId, asap = true, pickupAt = null, covered = false }, memberId = state.memberId) {
      // BACKEND: POST /tables { cafeId, pickupAt, covered } -> a short-lived row and a share link
      const m = state.members[memberId];
      const avail = select.pickupAvailable(cafeId);
      if (!m || !avail.ok) return { ok: false, message: avail.message };
      const now = Date.now();
      const g = {
        id: uid("tb"), hostId: m.id, hostName: m.firstName, cafeId, brandId: state.cafes[cafeId].brandId || null,
        asap: !!asap || !pickupAt, pickupAt: asap || !pickupAt ? null : pickupAt, covered: !!covered,
        createdAt: now, closesAt: now + state.beansRules.groupJoinMinutes * MIN, status: "open", orderId: null,
        items: {}, updatedAt: now, live: true, profiles: profilesFor([m.id]),
      };
      state.groups[g.id] = g;
      emit("group", { group: g, added: [] });
      return { ok: true, group: g };
    },

    /** Someone adds their drink. pay: "cup" or "online" (or "host" when covered). memberId null: a guest. */
    joinGroup(groupId, { name = "", drinkId, temp, pay = "cup", payment = null }, memberId = state.memberId) {
      // BACKEND: POST /tables/:id/items { drinkId, temp, pay, paymentId } (+ hold row for a cup)
      const g = state.groups[groupId];
      if (!g || g.status !== "open") return { ok: false, message: "This table has already gone to the café." };
      if (Date.now() > g.closesAt) return { ok: false, message: "The time to add a drink is up." };
      const m = memberId ? state.members[memberId] : null;
      const q = select.pickupQuote(m ? m.id : null, g.cafeId, drinkId, temp);
      const mode = g.covered ? "host" : pay;
      if (mode === "cup" && !q.cup.ok) return { ok: false, message: q.cup.message };
      const who = m ? m.firstName : String(name).trim();
      if (!who) return { ok: false, message: "Add your name, so the café knows whose drink it is." };
      const now = Date.now();
      const item = {
        id: uid("ti"), memberId: m ? m.id : null, name: who, drinkId: q.drinkId, temp: q.temp, price: q.price,
        credits: mode === "cup" ? q.credits : 0, topUp: mode === "cup" ? q.topUp : 0, band: q.band, pay: mode,
        amount: mode === "cup" ? q.topUp : mode === "online" ? q.price : 0, payment, bonus: mode === "cup" && q.cup.bonus, cycle: m ? m.cycle : null, at: now,
      };
      g.items[item.id] = item;
      if (m?.live) g.profiles = { ...(g.profiles || {}), ...profilesFor([m.id]) };
      if (mode === "cup") appendEntries([{ id: `hd_${item.id}`, type: "hold", memberId: m.id, cafeId: g.cafeId, cups: -item.credits, credits: item.credits, orderId: `o_${g.id}`, itemId: item.id, at: now, cycle: m.cycle, live: true, ...(item.bonus ? { bonus: true } : {}) }]);
      emit("group", { group: g, added: [item] });
      return { ok: true, item };
    },

    /** Simulated payment for one drink at a table, then it's added. */
    checkoutGroupItem(groupId, join, { method, account = "" }, memberId = state.memberId) {
      const g = state.groups[groupId];
      const q = g ? select.pickupQuote(memberId, g.cafeId, join.drinkId, join.temp) : null;
      const amount = !q ? 0 : join.pay === "cup" ? q.topUp : q.price;
      return simulatePayment({ method, account, amount }).then((res) => (res.ok ? actions.joinGroup(groupId, { ...join, payment: res.payment }, memberId) : res));
    },

    /** The host covers the table: friends just choose; the host pays when sending. */
    setGroupCovered(groupId, covered) {
      const g = state.groups[groupId];
      if (!g || g.status !== "open" || g.hostId !== state.memberId) return { ok: false };
      if (!covered && Object.values(g.items).some((i) => i.pay === "host")) return { ok: false, message: "Some drinks were added on you, so the table stays covered." };
      g.covered = !!covered; g.updatedAt = Date.now();
      emit("group", { group: g, added: [] });
      return { ok: true };
    },

    /** The host cancels a table before sending it. Cups go back; payments are refunded. */
    cancelGroup(groupId) {
      const g = state.groups[groupId];
      if (!g || g.status !== "open" || g.hostId !== state.memberId) return { ok: false };
      const now = Date.now();
      appendEntries(Object.values(g.items).filter((i) => i.pay === "cup" && state.members[i.memberId]).map((i) => ({
        id: `rl_${i.id}`, type: "release", memberId: i.memberId, cafeId: g.cafeId, cups: i.credits, credits: i.credits, orderId: `o_${g.id}`, itemId: i.id, at: now, cycle: i.cycle, live: true, ...(i.bonus ? { bonus: true } : {}),
      })));
      g.status = "cancelled"; g.updatedAt = now;
      emit("group", { group: g, added: [] });
      return { ok: true };
    },

    /** What the host pays to send a covered table. */
    groupCoverDue: (groupId) => Object.values(state.groups[groupId]?.items || {}).filter((i) => i.pay === "host").reduce((n, i) => n + i.price, 0),

    /** The host sends the table to the café: one pickup order, a name on each drink. */
    sendGroup(groupId, { payment = null } = {}) {
      // BACKEND: POST /tables/:id/send -> one orders row with its items
      const g = state.groups[groupId];
      if (!g || g.status !== "open" || g.hostId !== state.memberId) return { ok: false, message: "This table has already gone to the café." };
      const list = select.groupItems(g);
      if (!list.length) return { ok: false, message: "Add at least one drink first." };
      const due = actions.groupCoverDue(groupId);
      if (due && !payment) return { ok: false, needsPayment: due };
      const avail = select.pickupAvailable(g.cafeId);
      if (!avail.ok) return { ok: false, message: avail.message };
      const now = Date.now();
      const items = list.map((i) => (i.pay === "host" ? { ...i, amount: i.price } : { ...i }));
      const order = {
        id: `o_${g.id}`, groupId: g.id, memberId: g.hostId, memberName: g.hostName, cafeId: g.cafeId, brandId: g.brandId, items,
        price: items.reduce((n, i) => n + i.price, 0), credits: 0, topUp: 0, pay: "group", amount: items.reduce((n, i) => n + i.amount, 0),
        payment, covered: g.covered, asap: g.asap, pickupAt: g.asap ? now + state.rules.orderAsapMinutes * MIN : g.pickupAt,
        status: "placed", placedAt: now, updatedAt: now, times: { placed: now }, live: true, profiles: g.profiles || {},
      };
      state.orders[order.id] = order;
      g.status = "sent"; g.orderId = order.id; g.updatedAt = now;
      emit("group", { group: g, added: [] });
      emit("pickup", { order, prev: null });
      return { ok: true, order };
    },

    /** Simulated payment for a covered table, then it's sent. */
    checkoutGroupSend(groupId, { method, account = "" }) {
      return simulatePayment({ method, account, amount: actions.groupCoverDue(groupId) }).then((res) => (res.ok ? actions.sendGroup(groupId, { payment: res.payment }) : res));
    },

    /** An LCC Pass sale at a counter: the member pays the café the member
        price for one drink; no cups, no LCC payout. Refused when the member
        isn't on the Pass or has had today's member coffee (a second one is
        full price, not recorded). `at` is for the presenter and seeds.
        Not wired to the counter yet (café pass).                        */
    recordPassSale({ memberId = state.memberId, branchId, drinkId, temp = "hot", staffId = state.counter?.staffId || null, method = "number", mods = null, extras = [], at = Date.now() }) {
      // BACKEND: POST /pass-sales { memberId, branchId, staffId, drinkId, temp } -> one ledger row (server applies plan_config)
      const m = state.members[memberId];
      if (!m || m.plan?.type !== "pass") return { ok: false, reason: "not-pass", message: "Not on Three Pours Pass." };
      const P = select.passTier(m);
      const ps = select.passStatus(memberId, branchId, at); // every café today, from the ledger
      if (!ps.ok) return { ok: false, reason: ps.state === "used" ? "pass-used" : ps.state, message: ps.state === "used" ? "Today’s member coffee is used. This one is full price." : ps.title, status: ps };
      const cafe = state.cafes[branchId];
      const b = select.brandFor(branchId);
      if (!cafe || !b) return { ok: false, reason: "no-cafe" };
      const item = select.menuItem(b.id, drinkId) || b.menu[0];
      if (!select.isAvailable(branchId, item.id, at)) return { ok: false, reason: "unavailable", message: "Not available today." };
      const p = select.drinkPrice(b.id, item, temp); // today's menu price, price changes included
      const listPrice = p.price;
      if (!select.offerDiscount(branchId, item.id, at)) return { ok: false, reason: "offer", message: `Not in ${b.name}’s member offer (${select.memberOffer(b.id).text}). This one is full price.` };
      const entry = {
        id: uid("ps"), type: "pass-sale", memberId, cafeId: branchId, branchId, brandId: b.id, cups: 0, drinkId: item.id, temp: p.temp,
        listPrice, memberPrice: select.memberPrice(listPrice, branchId, item.id, at), discount: select.offerDiscount(branchId, item.id, at), tier: P.tier, cupNo: ps.cupNo, staffId, method, channel: "counter",
        firstVisit: !(m.visits && m.visits[branchId] > 0), at, cycle: m.cycle, live: true,
        ...select.drinkChoices(b.id, p.temp, mods, extras), // extras are paid at full price, never discounted
      };
      entry.ref = select.redemptionRef(entry);
      appendEntries([entry]);
      return { ok: true, entry, saved: entry.listPrice - entry.memberPrice, status: select.passStatus(memberId, branchId, at + 1) };
    },

    /** The member: "Not you?" on a pass-sale notification. Adds a flag (member,
        café, time, reason) and reports the entry, so the café sees it live.
        // BACKEND: push notification + admin review (POST /flags; LCC reviews the queue)
        No admin screen for flags yet.                                     */
    flagPassUse(entryId, reason = "member reported") {
      const e = select.entry(entryId);
      if (!e) return { ok: false };
      let flag = state.flags.find((f) => f.entryId === entryId);
      if (!flag) {
        flag = { id: uid("fl"), memberId: e.memberId, cafeId: e.cafeId, entryId, at: e.at, reason, flaggedAt: Date.now() };
        state.flags.push(flag);
        actions.reportRedemption(entryId);
        emit("flag", { flag }, { remote: true });
      }
      actions.readNotice(`nt_${entryId}`);
      return { ok: true, flag };
    },
    /** A notification seen or dismissed. */
    readNotice(id) {
      const n = state.notices.find((x) => x.id === id);
      if (n && !n.read) { n.read = true; emit("notice", { notice: n }, { remote: true }); }
    },

    /** Presenter: show another seeded member in the app (the cup pack demo), keeping Mumtaz as she is. */
    viewAsMember(memberId) {
      if (!state.members[memberId]) return;
      if (!state.session.saved) state.session.saved = { memberId: state.memberId, builder: clone(state.builder) };
      state.memberId = memberId;
      emit("session", { memberId });
      emit("member", { member: state.members[memberId] });
    },

    /** Presenter: back to Mumtaz, exactly as she was. */
    restoreDemo() {
      const saved = state.session.saved;
      state.session.saved = null;
      if (saved) { state.memberId = saved.memberId; state.builder = saved.builder; }
      else state.memberId = seed.memberId;
      emit("session", { memberId: state.memberId });
      emit("builder", { price: select.customPrice() });
      emit("member", { member: select.member() });
    },
    isPresenterSession: () => !!state.session.saved,

    joinWaitlist(entry) {
      // BACKEND: POST /waitlist
      const record = { id: uid("w"), at: Date.now(), ...entry };
      state.waitlist.push(record);
      console.log("[LCC] waitlist", record, `(${state.waitlist.length} total)`);
      emit("waitlist", { entry: record });
      return record;
    },

    requestPartnerCall(entry) {
      // BACKEND: POST /partners/requests
      const record = { id: uid("p"), at: Date.now(), ...entry };
      state.partnerRequests.push(record);
      console.log("[LCC] partner request", record);
      emit("partner", { entry: record });
      return record;
    },
  };

  /* -------------------------------------------------------------------
     Clocks: relative-time tick and pass rotation
     ------------------------------------------------------------------- */
  setInterval(() => { closeUncollected(); emit("tick", { at: Date.now() }); }, 30 * 1000);
  closeUncollected();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") emit("tick", { at: Date.now() });
  });

  (function schedulePassRotation() {
    const { expiresAt } = select.pass();
    setTimeout(() => {
      emit("pass", select.pass());
      schedulePassRotation();
    }, Math.max(50, expiresAt - Date.now() + 20));
  })();

  /* -------------------------------------------------------------------
     Formatting (shared copy rules: sentence case, typographic marks)
     ------------------------------------------------------------------- */
  const NBSP = " ";
  const intNum = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const fmt = {
    rs: (n) => `Rs${NBSP}${intNum.format(Math.round(n))}`,
    num: (n) => intNum.format(n),
    cups: (n) => `${n} ${n === 1 ? "cup" : "cups"}`,
    statusLabel: (s) => ({ quiet: "Quiet", moderate: "Moderate", packed: "Packed" }[s] || s),
    ago(ts, now = Date.now()) {
      const m = Math.floor((now - ts) / MIN);
      if (m < 1) return "just now";
      if (m < 60) return `${m}${NBSP}min ago`;
      const h = Math.floor(m / 60);
      if (h < 24) return `${h}${NBSP}hr ago`;
      const d = Math.floor(h / 24);
      return d === 1 ? "yesterday" : `${d} days ago`;
    },
    updated: (ts) => `updated ${fmt.ago(ts)}`,
    time: (ts) =>
      new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s?([AP])M/, (_, x) => `${NBSP}${x.toLowerCase()}m`),
    date: (ts) => new Date(ts).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }),
    shortDate: (ts) => new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
    /** Minutes after midnight -> “11 pm”, “7:30 am”, “midnight”. Wraps past 24h. */
    clock(mins) {
      const m = ((mins % 1440) + 1440) % 1440;
      if (m === 0) return "midnight";
      if (m === 720) return "noon";
      const h = Math.floor(m / 60), mm = m % 60;
      const h12 = h % 12 || 12;
      return `${h12}${mm ? `:${String(mm).padStart(2, "0")}` : ""}${NBSP}${h < 12 ? "am" : "pm"}`;
    },
    countdown: (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`,
    memberNo: (n) => `No.${NBSP}${String(n).padStart(4, "0")}`,
    /** The number a member says at the counter: "No. 42". */
    lcc: (n) => `No.${NBSP}${n}`,
    monthYear: (ts) => new Date(ts).toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
    longDate: (ts) => new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "long" }),
  };

  LCC.fmt = fmt;
  LCC.store = {
    on, subscribe, emit, select, actions, lookupCode, findMemberByCode, scopeOf, addMonths, statuses: STATUSES, getState: () => state,
    addTransport, applyRemote, roomSnapshot, hasLiveData,
    pickupReasons: { "out-of-stock": "Out of stock", "closing-soon": "Closing soon" },
  };
})();
