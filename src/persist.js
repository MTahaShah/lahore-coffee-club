/* =====================================================================
   Three Pours — saved on this device (App feel pass)
   ---------------------------------------------------------------------
   Approved exception to "all state is in memory" (CLAUDE.md, Decisions):
   sign-in, tickets, bookings, today's coffee and everything else this
   session added are kept in localStorage "lcc-demo", on this device only,
   so a reload (or reopening the installed app) picks up where it left off.

   What is saved is the same thing a device sends when another one joins
   its sync room (store.roomSnapshot: this session's ledger entries, plan
   changes, RSVPs, orders, Circles…), plus who is signed in and the
   members created here. It is put back through the same quiet path as a
   join snapshot, so nothing is re-sent and no toasts fire.

   Saved data is dropped, and the demo starts fresh, when it is from
   another schema version or another calendar month (the seed is built
   around today, so last month's entries would not fit it), or when it
   can't be read or applied. "Reset demo" in the Demo menu clears it.
   Loads last: after every surface has registered, before the first render.
   // BACKEND: the real app keeps none of this on the device; it is the
   // member's account, ledger and tickets on the server.
   ===================================================================== */
(function () {
  "use strict";
  const LCC = window.LCC;
  const store = LCC.store;
  const KEY = "lcc-demo";
  const FAILED = "lcc:restore-failed"; // sessionStorage: reload once after a broken restore, never loop
  const VERSION = 1;
  const monthOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}`; };
  let resetting = false;
  let timer = null;

  const read = () => {
    try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; }
  };
  const drop = () => { try { localStorage.removeItem(KEY); } catch (e) { /* nothing to drop */ } };
  /** The member app owns who is signed in; a counter or dashboard window keeps the saved one. */
  const isMemberApp = () => {
    const h = location.hash;
    return !/[?&]app=cafe/.test(location.search) && !/cafe\.html$/.test(location.pathname) && (!h || h === "#" || h === "#/" || /^#\/app(\/|\?|$)/.test(h));
  };

  function valid(saved) {
    return saved && typeof saved === "object" && saved.v === VERSION && typeof saved.savedAt === "number"
      && monthOf(saved.savedAt) === monthOf(Date.now()) && saved.savedAt <= Date.now() + 60000
      && saved.snapshot && typeof saved.snapshot === "object" && Array.isArray(saved.members);
  }

  /* ---------------- Put it back (once, at load) ---------------- */
  function restore() {
    const saved = read();
    if (!saved) return false;
    if (!valid(saved)) { drop(); return false; }
    const state = store.getState();
    // Members who joined on this device (they are not in the seed)
    saved.members.forEach((m) => {
      if (!m || typeof m.id !== "string" || state.members[m.id]) return;
      state.members[m.id] = m;
      if (m.memberNo > state.club.membersIssued) state.club.membersIssued = m.memberNo;
    });
    // Numbers given here to members from the seed (a free account that bought the Pass)
    Object.entries(saved.numbers || {}).forEach(([id, n]) => {
      const m = state.members[id];
      if (m && m.memberNo == null && typeof n?.memberNo === "number") { m.memberNo = n.memberNo; if (n.memberSince) m.memberSince = n.memberSince; }
    });
    if (typeof saved.membersIssued === "number" && saved.membersIssued > state.club.membersIssued) state.club.membersIssued = saved.membersIssued;
    store.applyRemote("snapshot", saved.snapshot);
    Object.values(state.members).forEach((m) => { if (m.memberNo > state.club.membersIssued) state.club.membersIssued = m.memberNo; });
    // Notices already read stay read
    const seen = new Set(saved.readNotices || []);
    state.notices.forEach((n) => { if (seen.has(n.id)) n.read = true; });
    // Who is signed in
    if (saved.memberId && state.members[saved.memberId]) state.memberId = saved.memberId;
    if (saved.session && (!saved.session.memberId || state.members[saved.session.memberId])) state.session.saved = saved.session.memberId ? saved.session : null;
    if (saved.signedOut) LCC.onboarding?.setSignedOut?.(true);
    store.emit("session", { memberId: state.memberId }, { remote: true });
    return true;
  }

  /* ---------------- Save (after each change, debounced) ---------------- */
  function save() {
    clearTimeout(timer);
    timer = null;
    if (resetting) return;
    try {
      const state = store.getState();
      const prev = read();
      const old = valid(prev) ? prev : null;
      const snapshot = store.roomSnapshot({ statuses: false });
      // Another window on this computer (the counter, say) may have saved entries this one never saw
      if (old) {
        const ids = new Set(snapshot.entries.map((e) => e.id));
        (old.snapshot.entries || []).forEach((e) => { if (e && !ids.has(e.id)) snapshot.entries.push(e); });
      }
      const members = Object.values(state.members).filter((m) => m.live).map((m) => ({ ...m }));
      if (old) old.members.forEach((m) => { if (m && !members.some((x) => x.id === m.id)) members.push(m); });
      const mine = isMemberApp() || !old;
      const data = {
        v: VERSION,
        savedAt: Date.now(),
        memberId: mine ? state.memberId : old.memberId,
        session: mine ? state.session.saved : old.session,
        signedOut: mine ? !!LCC.onboarding?.signedOut?.() : !!old.signedOut,
        readNotices: state.notices.filter((n) => n.read).map((n) => n.id),
        // Seed members whose plan changed here keep the number it gave them
        numbers: Object.fromEntries(Object.values(state.members).filter((m) => m.planChangedAt && m.memberNo != null && !m.live).map((m) => [m.id, { memberNo: m.memberNo, memberSince: m.memberSince || null }])),
        membersIssued: state.club.membersIssued,
        members,
        snapshot,
      };
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) { /* storage full or blocked: this session still works, it just won't be kept */ }
  }
  const soon = () => { if (!resetting) { clearTimeout(timer); timer = setTimeout(save, 400); } };

  /** Demo menu → Reset demo: forget this device's demo and start again from the seed. */
  function reset() {
    resetting = true;
    clearTimeout(timer);
    drop();
    try { sessionStorage.removeItem(FAILED); sessionStorage.removeItem("lcc:splash-seen"); } catch (e) { /* fine */ }
    location.replace(location.pathname + location.search + "#/app");
    location.reload();
  }

  // Restore now (all scripts have run; the first render waits for DOMContentLoaded)
  let restored = false;
  try {
    restored = restore();
    try { sessionStorage.removeItem(FAILED); } catch (e) { /* fine */ }
  } catch (err) {
    // Broken or from an older build: start fresh instead of crashing, and reload once so no half-applied state is left
    console.warn("[LCC] saved demo could not be restored; starting fresh", err);
    drop();
    let again = false;
    try { again = sessionStorage.getItem(FAILED) === "1"; sessionStorage.setItem(FAILED, "1"); } catch (e) { again = true; }
    if (!again) { resetting = true; location.reload(); }
  }

  // Every change but the clock's tick (nothing to keep there)
  store.subscribe((type) => { if (type !== "tick") soon(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") save(); });
  window.addEventListener("pagehide", save);

  LCC.persist = { restored: () => restored, hasSaved: () => !!read(), reset, save };
})();
