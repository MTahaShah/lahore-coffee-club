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
   Three Pours (prompt 2, 1-explore.png): "Salam, [first name]" with a
   search button (the search sheet) and the avatar; the Ink "Today's
   coffee" card (the real pass state); Gatherings: chips, then a sideways
   row of cards (date tile, title, time and place, price, seats left);
   Cafés near you: three rows with busy status and "All cafés and the
   map". Photos: data.js `photo`; null draws the source files' drawings
   (drawings.js) by type.
   ===================================================================== */
(function () {
  "use strict";
  const LCC = window.LCC;
  const { store, fmt, ui } = LCC;
  const { html, raw, $, $$, icon } = ui;
  const S = store.select;
  const REG = (LCC.appScreens = LCC.appScreens || {});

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

  /* -------------------------------------------------------------------
     Three Pours (1-explore.png): "Salam, Danish", Today's coffee, the
     gatherings in a sideways row, then Cafés near you.
     ------------------------------------------------------------------- */
  const GCATS = [
    { id: "week", label: "This week" },
    { id: "workshops", label: "Workshops" },
    { id: "reading", label: "Reading" },
    { id: "runs", label: "Runs" },
  ];
  /** "5 PM", "7:30 AM" (as the pictures write it). */
  function clock(at) {
    const d = new Date(at); const h = d.getHours(), m = d.getMinutes();
    return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}\u00A0${h < 12 ? "AM" : "PM"}`;
  }
  const initialsOf = (name) => name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  function gatheringsFor(f = XS) {
    const gs = S.brandGatherings().filter((g) => !g.past && inWhen(g.at, f.when)
      && (!f.area || g.cafe?.area === f.area)
      && has(`${g.title} ${g.place} ${g.typeLabel} ${areaName(g.cafe?.area)}`, f.q));
    if (f.cat === "workshops" || f.cat === "reading" || f.cat === "runs") return gs.filter((g) => kindOf(g) === f.cat);
    return f.when === "any" && !f.q ? gs.filter((g) => inWhen(g.at, "week")) : gs;
  }
  function cafesFor(f = XS) {
    return cafeList().filter((c) => (!f.area || c.area === f.area) && has(`${S.placeName(c.id)} ${c.name} ${areaName(c.area)}`, f.q));
  }

  function gatheringCard(g) {
    const G = LCC.appGatherings;
    const mine = !signedOut() && g.mine;
    const d = new Date(g.at);
    const where = G ? G.branchName(g) : g.place;
    const seats = mine ? "You have a ticket" : g.left <= 0 ? "Full" : `${g.left} ${g.left === 1 ? "seat" : "seats"} left`;
    return html`<li class="tpx-card">
      <a class="tpx-card__link" href="#/app/gatherings/${g.id}" aria-label="${g.title}, ${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}, ${clock(g.at)}, ${where}. ${fmt.rs(g.price)}, ${seats}">
        <span class="tpx-card__pic">
          ${raw(LCC.drawings.picture(g, { label: false }))}
          <span class="tpx-date" aria-hidden="true"><span class="tpx-date__d">${d.toLocaleDateString("en-GB", { weekday: "short" })}</span><span class="tpx-date__n">${d.getDate()}</span></span>
        </span>
        <span class="tpx-card__body" aria-hidden="true">
          <span class="tpx-card__title${g.title.split(/\s+/).length > 5 ? " tpx-card__title--long" : ""}">${g.title}</span>
          <span class="tpx-card__meta num">${clock(g.at)} · ${where}</span>
          <span class="tpx-card__foot num"><span class="tpx-card__price">${fmt.rs(g.price)}</span><span class="tpx-card__seats">${seats}</span></span>
        </span>
      </a>
    </li>`;
  }
  function cafeRow(c) {
    const name = S.placeName(c.id);
    const st = S.openState(c);
    return html`<li><a class="tp-row tpx-cafe" href="#/app/cafes/${c.id}">
      <span class="tp-row__tile" aria-hidden="true">${initialsOf(c.brandId ? S.brandFor(c.id)?.name || name : name)}</span>
      <span class="tp-row__main"><span class="tp-row__title">${name}</span><span class="tp-row__line">${areaName(c.area)} · ${st.open ? st.label.replace(/^Open until/, "until") : st.label}</span></span>
      <span class="tp-row__end" data-live-status="${c.id}" data-live-time="0"><span class="tp-dot" data-status="${c.status}" aria-hidden="true"></span><span class="status__label">${fmt.statusLabel(c.status)}</span></span>
    </a></li>`;
  }

  /** Today's coffee: the real pass state, linking to the Pass (or the offer). */
  function todayCardHtml() {
    if (signedOut()) return "";
    const m = store.getState().members[store.getState().memberId];
    let href = "#/app/pass", line;
    if (S.isFree(m)) { href = "#/app/offer"; line = "Get the Pass"; }
    else if (S.isPass(m.id)) {
      const ps = S.passStatus(m.id);
      line = ps.state === "available" ? "Your member coffee is ready"
        : ps.state === "second" ? "Your second coffee is ready"
        : ps.state === "used" ? `Used today at ${S.pickupPlace(ps.day.last.cafeId)}. Back tomorrow.`
        : ps.state === "visit" ? "Used today. Back tomorrow."
        : ps.state === "ended" ? "Your Pass has ended. Renew it."
        : ps.state === "suspended" ? "Your Pass is suspended"
        : "Your Pass is paused";
      if (ps.state === "ended") href = "#/app/plan";
    } else {
      const b = S.balance();
      line = b.left > 0 ? `${b.left} of ${b.total} cups left on your pack` : "Your pack is used up";
    }
    return html`<a class="tpx-today" href="${href}">
      <span class="tpx-today__mark" aria-hidden="true">${ui.logo("mark", { label: null })}</span>
      <span class="tpx-today__text"><span class="tpx-today__title">Today’s coffee</span><span class="tpx-today__line" data-xp-today>${line}</span></span>
      <span class="tpx-today__chev" aria-hidden="true">${icon("chevronRight", { size: 20 })}</span>
    </a>`;
  }

  function gatheringsHtml() {
    const gs = gatheringsFor();
    const filtered = XS.q || XS.area || XS.when !== "any";
    return gs.length
      ? html`<ul class="tpx-row" role="list">${gs.map(gatheringCard)}</ul>`
      : html`<div class="xp-empty tpx-empty">
          <p class="xp-empty__title">Nothing here yet</p>
          <p class="xp-empty__line">${filtered ? "Try another day or another part of Lahore" : "New gatherings are announced here first"}</p>
          ${filtered ? html`<button type="button" class="tp-btn tp-btn--sm tp-btn--outline" data-xp-clear>Clear search</button>` : ""}
        </div>`;
  }
  function cafesHtml() {
    const cs = cafesFor().slice(0, 3);
    return html`${cs.length ? html`<ul class="tp-list" role="list">${cs.map(cafeRow)}</ul>` : html`<p class="tp-meta">No cafés match. <button type="button" class="btn--quiet tpx-inline" data-xp-clear>Clear search</button></p>`}
      <a class="tp-btn tp-btn--sm tp-btn--outline" href="#/app/cafes">All cafés and the map</a>`;
  }
  function feedHtml() {
    return html`
      <section class="tpx-sec" aria-labelledby="xp-g">
        <h2 class="tp-h2 tpx-pad" id="xp-g">Gatherings</h2>
        <div class="tp-chips" role="group" aria-label="Kinds of gathering">
          ${GCATS.map((c) => html`<button type="button" class="tp-chip" data-xp-cat="${c.id}" aria-pressed="${XS.cat === c.id}">${c.label}</button>`)}
        </div>
        <div data-xp-gatherings>${gatheringsHtml()}</div>
      </section>
      <section class="tpx-sec tpx-pad" aria-labelledby="xp-c">
        <h2 class="tp-h2" id="xp-c">Cafés near you</h2>
        <div class="tpx-cafes" data-xp-cafes>${cafesHtml()}</div>
      </section>
      <p class="tp-sample tpx-pad">Sample cafés and prices</p>`;
  }
  function greetHtml(m) {
    const out = signedOut();
    const name = out ? "" : m?.firstName || "";
    return html`<header class="tpx-head tpx-pad">
      <h1 class="tpx-hello${name.length > 7 ? " is-long" : ""}">${out ? "Explore" : `Salam, ${name}`}</h1>
      <div class="tpx-head__end">
        <button type="button" class="tpx-icon" data-xp-search="what" aria-haspopup="dialog" aria-controls="explore-sheet" aria-label="Search cafés and gatherings">${icon("search", { size: 22 })}</button>
        ${out ? html`<a class="tp-btn tp-btn--sm" href="#/app/welcome">Sign in</a>`
          : html`<a class="tpx-avatar" href="#/app/profile" aria-label="Your profile">${ui.avatar(m, { size: 44 })}</a>`}
      </div>
    </header>`;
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
    function paintFeed() {
      const g = $("[data-xp-gatherings]", view); if (g) g.innerHTML = gatheringsHtml().s;
      const c = $("[data-xp-cafes]", view); if (c) c.innerHTML = cafesHtml().s;
      const t = $("[data-xp-todaybox]", view); if (t) t.innerHTML = todayCardHtml().s;
      const h = $("[data-xp-greet]", view); if (h && !h.contains(document.activeElement)) h.innerHTML = greetHtml(ctx.member()).s;
    }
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
          <button type="button" class="btn btn--primary" data-xs-show>${showLabel(gatheringsFor({ ...draft, cat: "week" }).length + cafesFor(draft).length)}</button>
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
      if (btn) btn.textContent = showLabel(gatheringsFor({ ...draft, cat: "week" }).length + cafesFor(draft).length);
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
      html: html`<div class="explore tpx" data-screen-bar>
        <div class="xp-head">
          <header class="xp-top" data-xp-top>${topInner()}</header>
        </div>
        <div class="tpx-main">
          <div data-xp-greet>${greetHtml(ctx.member())}</div>
          <div class="tpx-pad" data-xp-todaybox>${todayCardHtml()}</div>
          <div class="tpx-feed" data-xp-feed>${feedHtml()}</div>
        </div>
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
        "cafe:status": repaint, profile: () => { paintTop(); repaint(); }, member: () => { paintTop(); repaint(); }, plan: repaint, passSale: repaint, undo: repaint,
      },
    };
  };
})();
