/* =====================================================================
   Three Pours — app-explore.js
   Explore (#/app), the member app's home since the Explore pass: one
   search pill, a row of categories and a feed of photo cards that mixes
   gatherings and cafés. Airy on purpose: almost nothing else.

   Phone: the search pill, the category row, one column of cards
   (photo 16:11). From 744px wide the app shell drops the phone frame
   for this screen only (app.js adds .is-explore to the stage): a top bar
   with Three Pours, a What / Where / When pill and the account links, then
   a grid of the same cards (photo 20:19). explore.css has the layout.

   Signed out ("Look around first", LCC.onboarding.signedOut()): no
   member data on screen; Sign in takes the place of the account links.
   Photos: data.js `photo` on cafés and gatherings; null draws a Stone
   block with a small label at the same size.
   ===================================================================== */
(function () {
  "use strict";
  const LCC = window.LCC;
  const { store, fmt, ui } = LCC;
  const { html, raw, $, $$, icon } = ui;
  const S = store.select;
  const REG = (LCC.appScreens = LCC.appScreens || {});

  const CATS = [
    { id: "week", label: "This week", icon: "calendar" },
    { id: "workshops", label: "Workshops", icon: "jug" },
    { id: "reading", label: "Reading", icon: "book" },
    { id: "runs", label: "Runs", icon: "route" },
    { id: "quiet", label: "Quiet cafés", icon: "cup" },
  ];
  const WHEN = [
    { id: "any", label: "Any day" },
    { id: "today", label: "Today" },
    { id: "week", label: "This week" },
    { id: "weekend", label: "This weekend" },
  ];
  // Module level, so a trip into a café or gathering and back keeps the choice
  const XS = { cat: "week", q: "", area: "", when: "any" };

  const DAY = 864e5;
  const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const signedOut = () => !!LCC.onboarding?.signedOut?.();
  const areas = () => store.getState().areas;
  const areaName = (id) => areas().find((a) => a.id === id)?.name || "";
  const whenLabel = (id) => WHEN.find((w) => w.id === id)?.label || "Any day";

  function inWhen(at, when) {
    if (when === "any") return true;
    const today = startOfDay(Date.now());
    if (when === "today") return startOfDay(at) === today;
    if (when === "week") return at < today + 7 * DAY;
    const dow = new Date(at).getDay(); // weekend: the coming Saturday and Sunday
    return (dow === 6 || dow === 0) && at < today + 8 * DAY;
  }
  const kindOf = (g) => (g.type === "workshop" || g.type === "cupping" ? "workshops"
    : g.type === "reading" || /book|read/i.test(g.title) ? "reading"
    : g.type === "run" ? "runs" : "other");

  /** One card per café brand (its nearest branch), nearest first. */
  function cafeList() {
    const byBrand = new Map();
    Object.values(store.getState().cafes).forEach((c) => {
      const k = c.brandId || c.id;
      const cur = byBrand.get(k);
      if (!cur || c.distanceKm < cur.distanceKm) byBrand.set(k, c);
    });
    return [...byBrand.values()].sort((a, b) => a.distanceKm - b.distanceKm);
  }
  /** The latte's menu price (no member price: no member-facing savings). */
  function lattePrice(c) {
    const b = S.brandFor(c.id);
    if (!b) return null;
    const item = S.menuItem(b.id, c.latte || "ds-latte") || b.menu.find((x) => /latte/i.test(x.name));
    if (!item) return null;
    return S.drinkPrice(b.id, item, item.hot != null ? "hot" : "iced").price;
  }

  const has = (text, q) => !q || text.toLowerCase().includes(q.toLowerCase().trim());

  /** The feed for a set of choices: [{ kind: "g", g } | { kind: "c", c }]. */
  function feed(f = XS) {
    const gs = S.brandGatherings().filter((g) => !g.past && inWhen(g.at, f.when)
      && (!f.area || g.cafe?.area === f.area)
      && has(`${g.title} ${g.place} ${g.typeLabel} ${areaName(g.cafe?.area)}`, f.q));
    const cs = cafeList().filter((c) => (!f.area || c.area === f.area)
      && has(`${S.placeName(c.id)} ${c.name} ${areaName(c.area)}`, f.q));
    if (f.cat === "workshops" || f.cat === "reading" || f.cat === "runs") return gs.filter((g) => kindOf(g) === f.cat).map((g) => ({ kind: "g", g }));
    if (f.cat === "quiet") return cs.filter((c) => c.status === "quiet").map((c) => ({ kind: "c", c }));
    // This week: the week's gatherings (or what When / a search asks for), one then two cafés, in turn
    const wk = f.when === "any" && !f.q ? gs.filter((g) => inWhen(g.at, "week")) : gs;
    const out = [];
    let i = 0, j = 0;
    while (i < wk.length || j < cs.length) {
      if (i < wk.length) out.push({ kind: "g", g: wk[i++] });
      for (let k = 0; k < 2 && j < cs.length; k++) out.push({ kind: "c", c: cs[j++] });
    }
    return out;
  }

  /* -------------------------------------------------------------------
     Cards
     ------------------------------------------------------------------- */
  function photoHtml(src, pill) {
    return html`<span class="xcard__photo">
      ${src ? html`<img src="${src}" alt="" loading="lazy" decoding="async">` : html`<span class="xcard__ph">Photo coming soon</span>`}
      ${pill || ""}
    </span>`;
  }
  function gatheringCard(g) {
    const G = LCC.appGatherings;
    const mine = !signedOut() && g.mine;
    const last = mine ? "You have a ticket" : g.left <= 0 ? "Full" : fmt.rs(g.price);
    return html`<li class="xcard">
      <a class="xcard__link" href="#/app/gatherings/${g.id}">
        ${photoHtml(g.photo, html`<span class="xcard__pill">Coffee included</span>`)}
        <span class="xcard__title">${g.title}</span>
        <span class="xcard__meta num">${G ? G.branchName(g) : g.place} · ${G ? G.when(g) : fmt.time(g.at)}</span>
        <span class="xcard__price num">${last}</span>
      </a>
    </li>`;
  }
  function cafeCard(c) {
    const offer = S.memberOffer(c.id);
    const latte = lattePrice(c);
    // A café's own member offer when it has one (plain words, no figures saved), else the latte's menu price
    const last = offer.custom ? `Members: ${offer.short}` : latte ? `Latte ${fmt.rs(latte)}` : "";
    const pill = c.status === "quiet"
      ? html`<span class="xcard__pill"><span class="xcard__dot" aria-hidden="true"></span>Quiet now</span>` : "";
    return html`<li class="xcard">
      <a class="xcard__link" href="#/app/cafes/${c.id}">
        ${photoHtml(c.photo, pill)}
        <span class="xcard__title">${S.placeName(c.id)}</span>
        <span class="xcard__meta num">${areaName(c.area)} · ${S.openState(c).label}</span>
        <span class="xcard__price num">${last}</span>
      </a>
    </li>`;
  }

  function feedHtml() {
    const items = feed();
    const filtered = XS.q || XS.area || XS.when !== "any";
    const more = XS.cat === "quiet" ? html`<a class="btn btn--secondary xp-more" href="#/app/cafes">All cafés and the map</a>` : "";
    if (!items.length) {
      return html`<div class="xp-empty">
        <p class="xp-empty__title">Nothing here yet</p>
        <p class="xp-empty__line">${filtered ? "Try another day or another part of Lahore" : "New gatherings are announced here first"}</p>
        ${filtered ? html`<button type="button" class="btn btn--secondary" data-xp-clear>Clear search</button>` : ""}
        ${more}
      </div>`;
    }
    return html`<ul class="xp-grid" role="list">${items.map((x) => (x.kind === "g" ? gatheringCard(x.g) : cafeCard(x.c)))}</ul>${more}`;
  }

  /* -------------------------------------------------------------------
     Top: search pill (phone) / bar with What · Where · When (wide)
     ------------------------------------------------------------------- */
  function pillHtml() {
    return html`<button type="button" class="xp-pill" data-xp-search="what" aria-haspopup="dialog" aria-controls="explore-sheet">
      <span class="xp-pill__icon">${icon("search", { size: 20 })}</span>
      <span class="xp-pill__text">
        <span class="xp-pill__main">${XS.q || "Find a café or gathering"}</span>
        <span class="xp-pill__sub">${XS.area ? areaName(XS.area) : "Anywhere in Lahore"} · ${whenLabel(XS.when)}</span>
      </span>
    </button>`;
  }
  function splitHtml() {
    const seg = (id, label, value) => html`<button type="button" class="xp-seg" data-xp-search="${id}" aria-haspopup="dialog" aria-controls="explore-sheet">
      <span class="xp-seg__label">${label}</span><span class="xp-seg__value">${value}</span>
    </button>`;
    return html`<div class="xp-split" role="search">
      ${seg("what", "What", XS.q || "Café or gathering")}
      ${seg("where", "Where", XS.area ? areaName(XS.area) : "Anywhere in Lahore")}
      ${seg("when", "When", whenLabel(XS.when))}
      <button type="button" class="xp-go" data-xp-search="what" aria-haspopup="dialog" aria-controls="explore-sheet" aria-label="Search">${icon("search", { size: 20 })}</button>
    </div>`;
  }
  function linksHtml(m) {
    if (signedOut()) return html`<nav class="xp-links" aria-label="Account"><a class="xp-link" href="#/app/welcome">Sign in</a></nav>`;
    return html`<nav class="xp-links" aria-label="Account">
      <a class="xp-link" href="#/app/pass">Your Pass</a>
      <a class="xp-link" href="#/app/gatherings">Tickets</a>
      <a class="xp-avatar" href="#/app/profile" aria-label="Profile">${ui.avatar(m, { size: 36 })}</a>
    </nav>`;
  }
  function catsHtml() {
    return html`<div class="xp-cats" role="group" aria-label="Categories">
      ${CATS.map((c) => html`<button type="button" class="xp-cat" data-xp-cat="${c.id}" aria-pressed="${XS.cat === c.id}">
        ${icon(c.icon)}<span>${c.label}</span>
      </button>`)}
    </div>`;
  }

  /* -------------------------------------------------------------------
     Search sheet: What (text), Where (area), When (day). "Show N" applies.
     ------------------------------------------------------------------- */
  function sheetBody(d) {
    const radio = (name, value, label, on) => html`<label class="chip area-chip">
      <input class="sr-only" type="radio" name="${name}" value="${value}" ${on ? raw("checked") : ""}><span>${label}</span>
    </label>`;
    return html`<div class="xs">
      <div class="xs__group" data-xs-group="what">
        <label class="xs__label" for="xs-q">What</label>
        <input class="input" id="xs-q" name="q" type="search" value="${d.q}" placeholder="Café, area or gathering" autocomplete="off" enterkeyhint="search">
      </div>
      <fieldset class="xs__group" data-xs-group="where">
        <legend class="xs__label">Where</legend>
        <div class="area-pick">
          ${radio("area", "", "Anywhere in Lahore", !d.area)}
          ${areas().map((a) => radio("area", a.id, a.name, d.area === a.id))}
        </div>
      </fieldset>
      <fieldset class="xs__group" data-xs-group="when">
        <legend class="xs__label">When</legend>
        <div class="area-pick">${WHEN.map((w) => radio("when", w.id, w.label, d.when === w.id))}</div>
      </fieldset>
    </div>`;
  }
  const showLabel = (n) => `Show ${n} ${n === 1 ? "result" : "results"}`;

  REG.explore = (ctx) => {
    const { view, el } = ctx;
    let draft = null;
    const sheet = () => $("#explore-sheet", el);

    function paintTop() {
      const top = $("[data-xp-top]", view);
      if (!top || top.contains(document.activeElement)) return;
      top.innerHTML = topInner().s;
    }
    function paintFeed() { const f = $("[data-xp-feed]", view); if (f) f.innerHTML = feedHtml().s; }
    function paintCats() { $$("[data-xp-cat]", view).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.xpCat === XS.cat))); }
    const topInner = () => html`<a class="xp-brand" href="#/app">${ui.logo("mark")}<span>Three Pours</span></a>
      ${pillHtml()}${splitHtml()}${linksHtml(ctx.member())}`;

    function openSearch(part) {
      draft = { ...XS };
      const sh = sheet();
      sh.innerHTML = ui.sheetPanel({
        id: "xs-title", title: "Search",
        body: sheetBody(draft),
        foot: html`<div class="xs__foot">
          <button type="button" class="btn btn--quiet" data-xs-clear>Clear all</button>
          <button type="button" class="btn btn--primary" data-xs-show>${showLabel(feed(draft).length)}</button>
        </div>`,
      }).s;
      ui.openSheet(sh);
      requestAnimationFrame(() => {
        const target = part === "where" ? $('[data-xs-group="where"] input:checked', sh)
          : part === "when" ? $('[data-xs-group="when"] input:checked', sh) : $("#xs-q", sh);
        target?.focus({ preventScroll: false });
      });
    }
    function draftChanged() {
      const btn = $("[data-xs-show]", sheet());
      if (btn) btn.textContent = showLabel(feed(draft).length);
    }
    function apply() {
      Object.assign(XS, { q: draft.q.trim(), area: draft.area, when: draft.when });
      ui.closeSheet(sheet());
      paintTop(); paintFeed();
    }
    function clearAll() { Object.assign(XS, { q: "", area: "", when: "any" }); }

    const onClick = (e) => {
      const t = e.target;
      const s = t.closest("[data-xp-search]");
      if (s) { openSearch(s.dataset.xpSearch); return; }
      const c = t.closest("[data-xp-cat]");
      if (c) { XS.cat = c.dataset.xpCat; paintCats(); paintFeed(); return; }
      if (t.closest("[data-xp-clear]")) { clearAll(); paintTop(); paintFeed(); }
    };
    const onSheetClick = (e) => {
      if (e.target.closest("[data-xs-show]")) { apply(); return; }
      if (e.target.closest("[data-xs-clear]")) {
        draft = { ...draft, q: "", area: "", when: "any" };
        const body = $(".sheet__body", sheet());
        if (body) body.innerHTML = sheetBody(draft).s;
        draftChanged();
        $("#xs-q", sheet())?.focus();
      }
    };
    const onSheetInput = (e) => {
      const t = e.target;
      if (!draft || !t.name) return;
      if (t.name === "q") draft.q = t.value;
      else if (t.name === "area") draft.area = t.value;
      else if (t.name === "when") draft.when = t.value;
      draftChanged();
    };
    const onSheetKey = (e) => { if (e.key === "Enter" && e.target.id === "xs-q") { e.preventDefault(); apply(); } };

    const repaint = () => { paintFeed(); };
    return {
      html: html`<div class="explore" data-screen-bar>
        <h1 class="sr-only">Explore</h1>
        <div class="xp-head">
          <header class="xp-top" data-xp-top>${topInner()}</header>
          <div class="xp-catbar">${catsHtml()}</div>
        </div>
        <div class="xp-feed" data-xp-feed>${feedHtml()}</div>
      </div>`.s,
      mount() {
        view.addEventListener("click", onClick);
        const sh = sheet();
        sh.addEventListener("click", onSheetClick);
        sh.addEventListener("input", onSheetInput);
        sh.addEventListener("change", onSheetInput);
        sh.addEventListener("keydown", onSheetKey);
        return () => {
          view.removeEventListener("click", onClick);
          sh.removeEventListener("click", onSheetClick);
          sh.removeEventListener("input", onSheetInput);
          sh.removeEventListener("change", onSheetInput);
          sh.removeEventListener("keydown", onSheetKey);
          ui.closeSheet(sh);
        };
      },
      on: {
        ledger: repaint, rsvp: repaint, brand: repaint, snapshot: () => { paintTop(); repaint(); },
        "cafe:status": repaint, profile: paintTop, member: paintTop,
      },
    };
  };
})();
