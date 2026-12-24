/* =====================================================================
   Three Pours — app-cafes.js
   Member app: Cafés tab (#/app/cafes) and café detail (#/app/cafes/:id).
   The tab is one map + list screen (Cafés search pass): the Lahore map
   behind everything, a floating search bar and quick chips, and a bottom
   sheet (peek / half / full) listing the cafés in view. #/app/map opens
   it with the sheet lowered.
   Registers screen factories on LCC.appScreens; app.js mounts them.
   ===================================================================== */
(function () {
  "use strict";
  const LCC = window.LCC;
  const { store, fmt, ui } = LCC;
  const { html, $, $$, icon } = ui;
  const S = store.select;
  const REG = (LCC.appScreens = LCC.appScreens || {});
  const USUAL_HOUR = 18;
  const EXPLORER_GOAL = 5;


  // Matcha mode: matcha drinks first, and a small tag on cafés that serve it (read from the drinks)
  const matchaMode = () => LCC.theme?.flavour() === "matcha";
  const isMatcha = (d) => /matcha/i.test(d.name);
  // A drink's band, and the top-up on the member's plan (empty when it's included)
  const bandLabel = (c, d) => S.itemBand(S.menuItem(c.brandId, d.id) || { hot: d.price })?.label || "Above Reserve";
  const topUpFor = (c, d) => {
    const item = S.menuItem(c.brandId, d.id);
    if (!item || !S.member().plan || S.isPass()) return ""; // the Pass takes any drink
    const p = S.drinkPrice(c.brandId, item, "hot", S.bandAt(undefined, c.brandId));
    return p.included ? "" : ` · Cup + ${fmt.rs(p.topUp)} on your plan`;
  };
  const servesMatcha = (c) => c.drinks.some(isMatcha);


  /* -------------------------------------------------------------------
     Cafés tab (Cafés search pass): one map + list screen.
     The Lahore map (LCC.memberMap.svg) fills the screen; a floating
     search bar and a row of quick chips sit on top; a bottom sheet with
     three heights (peek, half, full) holds the list. Pins show the member
     price of a latte (or of the drink searched for) with a busy dot. The
     list shows the cafés in view, and follows panning and zooming.
     ------------------------------------------------------------------- */
  // Kept across visits (and a trip into a café and back); in memory only
  const CS = {
    q: "",              // free text from the search screen (name, area, drink words)
    drink: null,        // a drink chosen in search: filters to cafés serving it, prices follow it
    barLabel: "",       // what the search bar shows while a search is on
    areas: [], openNow: false, quiet: false, tags: [], price: null, // filters (price: "classic" | "signature")
    nearMe: false,
    sort: "nearest",    // nearest | quietest | price
    snap: "half",       // peek | half | full
    selected: null,
    cam: null,          // { k, tx, ty } map camera, screen px
    recent: [],         // last 3 searches: { kind, value, label }
    saved: new Set(),   // saved cafés, this session only
  };
  REG.cafesView = (v) => { if (v === "map") CS.snap = "peek"; }; // #/app/map opens the map (sheet down)
  const ME = { x: 505, y: 352 }; // the member's (fake) location: Gulberg, on the data grid
  const SNAPS = ["peek", "half", "full"];
  const STATUS_WORD = { quiet: "Quiet now", moderate: "Busy", packed: "Packed" };
  const STATUS_RANK = { quiet: 0, moderate: 1, packed: 2 };
  const QUICK = [
    { id: "open", label: "Open now" }, { id: "quiet", label: "Quiet now" }, { id: "near", label: "Near me" },
    { id: "Work-friendly", label: "Work-friendly", tag: true }, { id: "Pickup", label: "Pickup", tag: true }, { id: "classic", label: "Under Rs 750" },
  ];
  const SHEET_TAGS = ["Work-friendly", "Outdoor", "Pickup", "Late night"];
  const TRY = {
    areas: ["gulberg", "dha", "model-town"],
    drinks: ["Spanish latte", "Pistachio latte", "V60"],
    moods: [{ id: "work", label: "Quiet to work" }, { id: "late", label: "Open late" }],
  };
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const esc = ui.esc;
  /** Text with the matched letters marked. */
  function hl(text, q) {
    const t = String(text), n = norm(q);
    const i = n ? norm(t).indexOf(n) : -1;
    if (i < 0) return raw(esc(t));
    return raw(`${esc(t.slice(0, i))}<mark>${esc(t.slice(i, i + n.length))}</mark>${esc(t.slice(i + n.length))}`);
  }
  const { raw } = ui;
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  /** The drink a café's price line uses: the one searched for (its cheapest match), else the latte. */
  function refDrink(c, drink = CS.drink) {
    if (c.comingSoon) return null;
    const b = S.brandFor(c.id);
    const menu = b?.menu || [];
    let item = null;
    if (drink) {
      const d = norm(drink);
      item = menu.filter((x) => norm(x.name).includes(d)).sort((x, y) => (x.hot ?? x.iced) - (y.hot ?? y.iced))[0] || null;
    } else {
      item = S.menuItem(b?.id, c.latte || "ds-latte") || menu.find((x) => /latte/i.test(x.name)) || null;
    }
    if (!item) return null;
    const temp = item.hot != null ? "hot" : "iced";
    const list = S.drinkPrice(b.id, item, temp).price;
    return { item, name: drink ? item.name : "Latte", list }; // menu price only: no member-facing savings
  }
  const servesDrink = (c, d) => !!refDrink(c, d);
  const pickupOk = (c) => !!S.pickupAvailable?.(c.id)?.ok;
  const hasTag = (c, t) => (!c.comingSoon && (t === "Pickup" ? pickupOk(c) : c.tags.includes(t)));
  /* Listed cafés without a menu yet (data.js comingSoon): on the list and
     the map with "Menu coming soon"; not in the store, so the counter,
     ledger and passport never see them. Only a name or area search and the
     area filter can include them. */
  const SOON = (LCC.data && LCC.data.comingSoon) || [];
  const soonById = (id) => SOON.find((c) => c.id === id) || null;
  const cafeOf = (id) => S.cafe(id) || soonById(id);
  LCC.comingSoonCafe = soonById;
  function soonMatches(c, f = CS) {
    if (f.drink || f.openNow || f.quiet || f.tags.length || f.price) return false;
    if (f.areas.length && !f.areas.includes(c.area)) return false;
    if (f.q) { const q = norm(f.q); return norm(c.name).includes(q) || norm(c.areaLine).includes(q) || norm(S.area(c.area).name).includes(q); }
    return true;
  }
  /** Every drink on a partner menu, once (for search). */
  let drinkNames = null;
  const allDrinks = () => (drinkNames ??= [...new Map(S.partnerBrands().flatMap((b) => b.menu).map((d) => [norm(d.name), d.name])).values()]);

  /** Does a café pass the search and filters? f: a filter set (the sheet's draft, or CS). */
  function matches(c, f = CS) {
    if (f.q && !S.searchCafes({ query: f.q }).some((x) => x.id === c.id) && !servesDrink(c, f.q)) return false;
    if (f.drink && !servesDrink(c, f.drink)) return false;
    if (f.areas.length && !f.areas.includes(c.area)) return false;
    if (f.openNow && !S.openState(c).open) return false;
    if (f.quiet && c.status !== "quiet") return false;
    if (f.tags.length && !f.tags.every((t) => hasTag(c, t))) return false;
    if (f.price) {
      const r = refDrink(c, f.drink);
      if (!r || r.list > S.band(f.price).maxPrice) return false;
    }
    return true;
  }
  // BACKEND: GET /cafes?q=&drink=&area=&open=&quiet=&tags=&price= (the same filters, server-side)
  const filtered = (f = CS) => [...S.cafes().filter((c) => matches(c, f)), ...SOON.filter((c) => soonMatches(c, f))];
  const filterCount = (f = CS) => f.areas.length + (f.openNow ? 1 : 0) + (f.quiet ? 1 : 0) + f.tags.length + (f.price ? 1 : 0);

  /** "Open · closes 11pm", "Closes in 40 min", "Opens 8am tomorrow". */
  const toMin = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); };
  const clock = (mins) => { const h = Math.floor(mins / 60) % 24, m = mins % 60; return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`; };
  function hoursLine(c, at = Date.now()) {
    const open = toMin(c.hours.open);
    let close = toMin(c.hours.close);
    if (close <= open) close += 1440;
    const d = new Date(at);
    let now = d.getHours() * 60 + d.getMinutes();
    if (now < open && now + 1440 < close) now += 1440;
    if (now >= open && now < close) {
      const left = close - now;
      return left <= 60 ? `Closes in ${left} min` : `Open · closes ${clock(close)}`;
    }
    return now < open ? `Opens ${clock(open)}` : `Opens ${clock(open)} tomorrow`;
  }

  REG.cafes = (ctx) => {
    const { view, el } = ctx;
    const M = LCC.memberMap;
    const reduce = () => ui.reducedMotion();
    let root = null, mapEl = null, worldEl = null, pinsEl = null, sheetEl = null, searchEl = null, filterSheet = null;
    let size = { w: 360, h: 640 };
    let inView = [];            // ids in the visible map region
    let inViewTimer = null, flyRaf = null;
    let draft = null;           // the filter sheet's choices until "Show"
    let searchText = "";

    /* ---------- Geometry ---------- */
    const worldOf = (c) => M.project(c.x, c.y);
    const EDGE = 24; // pins keep this far from the map's edges
    const kMin = () => size.w / M.width; // the map is always as wide as the screen
    const kMax = () => kMin() * 4;
    const topInset = () => (root ? $(".cs-top", root).offsetHeight + 12 : 120);
    const sheetHeight = (snap = CS.snap) => (snap === "peek" ? 212 : snap === "half" ? Math.round(size.h * 0.5) : size.h - topInset() + 4);
    /** The map you can see: under the chips, above the sheet (at half when the sheet is full). */
    function visibleRect() {
      const top = topInset();
      const bottom = size.h - sheetHeight(CS.snap === "full" ? "half" : CS.snap);
      return { x: 0, y: top, w: size.w, h: Math.max(80, bottom - top) };
    }
    const toScreen = (p, cam = CS.cam) => ({ x: p.x * cam.k + cam.tx, y: p.y * cam.k + cam.ty });
    function clampCam(cam) {
      const k = Math.max(kMin(), Math.min(kMax(), cam.k));
      // The map can be pulled a little past its edges (up to half the
      // visible area), so cafés near the edge of Lahore can still be centred
      const w = M.width * k, h = M.height * k;
      const r = visibleRect();
      const ox = r.w * 0.5, oy = r.h * 0.6;
      const tx = Math.min(ox, Math.max(size.w - w - ox, cam.tx));
      const lo = r.y + r.h - h - oy, hi = r.y + oy;
      const ty = lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, cam.ty));
      return { k, tx, ty };
    }
    /** A camera that fits these world points inside the visible map, 24px
        clear of every edge (plus half a pin). When they are too spread out to
        fit at the map's smallest zoom (the map is always as wide as the
        screen), it fits the ones nearest the member that do, and the rest
        are a pan away. Never leaves a blank strip beside the map. */
    function fitCam(points, { minK = null } = {}) {
      const r = visibleRect();
      if (!points.length) points = S.cafes().map(worldOf);
      const padX = EDGE + 36, padY = EDGE + 14;
      const box = (ps) => { const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
      const kFor = (b) => Math.min((r.w - padX * 2) / Math.max(1, b.x1 - b.x0), (r.h - padY * 2) / Math.max(1, b.y1 - b.y0));
      const floor = minK ?? kMin();
      let use = points;
      if (points.length > 1 && kFor(box(points)) < floor) {
        const me = M.project(ME.x, ME.y);
        const byNear = points.slice().sort((p, q) => Math.hypot(p.x - me.x, p.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y));
        use = [byNear[0]];
        byNear.slice(1).forEach((p) => { if (kFor(box([...use, p])) >= floor) use.push(p); });
      }
      const bb = box(use);
      const k = Math.max(floor, Math.min(kMin() * 2.5, kMax(), kFor(bb)));
      const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
      const cam = clampCam({ k, tx: r.x + r.w / 2 - cx * k, ty: r.y + r.h / 2 - cy * k });
      // Keep the map's own edges at the screen's edges (no empty strip)
      const w = M.width * cam.k;
      if (w >= size.w) cam.tx = Math.min(0, Math.max(size.w - w, cam.tx));
      return cam;
    }
    const centreCam = (p, k) => { const r = visibleRect(); return clampCam({ k, tx: r.x + r.w / 2 - p.x * k, ty: r.y + r.h / 2 - p.y * k }); };

    /* ---------- Camera ---------- */
    function applyCam() {
      worldEl.style.transform = `translate(${CS.cam.tx}px, ${CS.cam.ty}px) scale(${CS.cam.k})`;
      positionPins();
      queueInView();
    }
    function setCam(cam) { cancelAnimationFrame(flyRaf); CS.cam = clampCam(cam); applyCam(); }
    /** Glide to a camera (450ms); reduced motion jumps. */
    function flyTo(cam) {
      cancelAnimationFrame(flyRaf);
      const to = clampCam(cam), from = { ...CS.cam };
      if (reduce()) return setCam(to);
      const t0 = performance.now(), dur = 450;
      const ease = (t) => 1 - Math.pow(1 - t, 3);
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur), e = ease(t);
        CS.cam = { k: from.k + (to.k - from.k) * e, tx: from.tx + (to.tx - from.tx) * e, ty: from.ty + (to.ty - from.ty) * e };
        applyCam();
        if (t < 1) flyRaf = requestAnimationFrame(step);
      };
      flyRaf = requestAnimationFrame(step);
    }

    /* ---------- Pins ---------- */
    function pinHtml(c) {
      if (c.comingSoon) {
        return html`<button type="button" class="cs-pin cs-pin--soon${CS.selected === c.id ? " is-selected" : ""}" data-cs-pin="${c.id}" tabindex="-1" aria-label="${c.name}, menu coming soon">
          <span>Soon</span></button>`;
      }
      const r = refDrink(c);
      const sel = CS.selected === c.id;
      return html`<button type="button" class="cs-pin${sel ? " is-selected" : ""}" data-cs-pin="${c.id}" tabindex="-1"
          aria-label="${S.placeName(c.id)}, ${r ? `${r.name} ${fmt.rs(r.list)}` : "no price"}, ${STATUS_WORD[c.status]}">
          <span class="cs-dot" data-status="${c.status}" aria-hidden="true"></span><span class="num">${r ? fmt.rs(r.list) : "–"}</span>
        </button>`;
    }
    function paintPins() {
      const list = filtered();
      pinsEl.innerHTML = html`${list.map(pinHtml)}${CS.nearMe ? html`<span class="cs-me" data-cs-me aria-hidden="true"></span>` : ""}`.s;
      positionPins();
    }
    /* Place every pin; nudge ones near an edge inside (24px); where pins
       overlap, keep the selected, then the cheaper, then the closer one,
       and give it a "+N" bubble that zooms in on tap.                   */
    function positionPins() {
      if (!CS.cam) return;
      const r = visibleRect();
      const pins = $$("[data-cs-pin]", pinsEl).map((p) => {
        const c = cafeOf(p.dataset.csPin);
        if (!p._w) { p._w = p.offsetWidth || 72; p._h = p.offsetHeight || 28; }
        const s = toScreen(worldOf(c));
        // On the map (or just off it): nudge the whole pill inside the edges
        const near = s.x > -p._w && s.x < size.w + p._w && s.y > r.y - p._h && s.y < r.y + r.h + p._h;
        if (near) {
          s.x = Math.min(size.w - EDGE - p._w / 2, Math.max(EDGE + p._w / 2, s.x));
          s.y = Math.min(r.y + r.h - EDGE / 2 - p._h / 2, Math.max(r.y + EDGE / 2 + p._h / 2, s.y));
        }
        const ref = refDrink(c);
        return { p, c, s, near, rank: [CS.selected === c.id ? 0 : 1, c.comingSoon ? 1 : 0, ref ? ref.list : 1e9, c.distanceKm] };
      });
      pins.sort((a, b) => { for (let i = 0; i < 4; i++) if (a.rank[i] !== b.rank[i]) return a.rank[i] - b.rank[i]; return 0; });
      const placed = [];
      pins.forEach((x) => {
        const box = { l: x.s.x - x.p._w / 2 - 2, r: x.s.x + x.p._w / 2 + 2, t: x.s.y - x.p._h / 2 - 2, b: x.s.y + x.p._h / 2 + 2 };
        const hit = x.near && placed.find((o) => o.near && box.l < o.box.r && box.r > o.box.l && box.t < o.box.b && box.b > o.box.t);
        if (hit) { hit.more.push(x.c.id); x.p.hidden = true; return; }
        x.p.hidden = false;
        x.box = box; x.more = [];
        placed.push(x);
        x.p.style.transform = `translate(${x.s.x.toFixed(1)}px, ${x.s.y.toFixed(1)}px) translate(-50%, -50%) scale(var(--pin-s, 1))`;
      });
      // "+N" bubbles on the pins that hide others
      $$("[data-cs-cluster]", pinsEl).forEach((n) => n.remove());
      placed.filter((x) => x.more.length).forEach((x) => {
        const n = x.more.length;
        pinsEl.insertAdjacentHTML("beforeend", html`<button type="button" class="cs-cluster num" data-cs-cluster="${x.c.id}" tabindex="-1"
          aria-label="${n} more ${n === 1 ? "café" : "cafés"} here. Zoom in"
          style="transform: translate(${(x.box.r - 6).toFixed(1)}px, ${(x.box.t - 4).toFixed(1)}px) translate(-50%, -50%)">+${n}</button>`.s);
      });
      const me = $("[data-cs-me]", pinsEl);
      if (me) { const s = toScreen(M.project(ME.x, ME.y)); me.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -50%)`; }
    }

    /* ---------- In view (debounced) ---------- */
    // BACKEND: GET /cafes?bbox=… for the visible map region (here: the seeded cafés' positions)
    function computeInView() {
      const r = visibleRect();
      inView = filtered().filter((c) => { const s = toScreen(worldOf(c)); return s.x >= r.x - 4 && s.x <= r.x + r.w + 4 && s.y >= r.y - 4 && s.y <= r.y + r.h + 4; }).map((c) => c.id);
      paintList();
    }
    function queueInView() {
      if (CS.snap === "full") return; // the map region is the one from before the list went full
      clearTimeout(inViewTimer);
      inViewTimer = setTimeout(computeInView, 300);
    }

    /* ---------- List ---------- */
    function sorted(list) {
      const by = {
        nearest: (a, b) => a.distanceKm - b.distanceKm,
        quietest: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.distanceKm - b.distanceKm,
        price: (a, b) => (refDrink(a)?.list ?? 1e9) - (refDrink(b)?.list ?? 1e9) || a.distanceKm - b.distanceKm,
      }[CS.sort];
      // Pitch branch: a featured brand's branches lead (Extraction Coffee). Cafés with no menu yet go last, nearest first
      const featured = (c) => (!c.comingSoon && S.brandFor(c.id)?.featured ? 0 : 1);
      return list.slice().sort((a, b) => featured(a) - featured(b) || (a.comingSoon ? 1 : 0) - (b.comingSoon ? 1 : 0) || (a.comingSoon ? a.distanceKm - b.distanceKm : by(a, b)));
    }
    /* A café row: three lines at most. Name and the bookmark; area,
       distance and hours; busy dot and word, then the latte's price on the
       right. The whole row is the target (tap: show on the map; again: open).
       Tags and "updated" live on the café's page. */
    const shortHours = (c) => hoursLine(c).replace("Open · closes ", "Open till ");
    function soonCardHtml(c) {
      const sel = CS.selected === c.id;
      return html`<li class="cs-card${sel ? " is-selected" : ""}" data-cs-card="${c.id}">
        <button type="button" class="cs-card__main" data-cs-select="${c.id}" aria-label="${c.name}. Menu coming soon. ${sel ? "Selected. Tap again to open." : "Show on the map."}">
          <span class="cs-card__name">${CS.q ? hl(c.name, CS.q) : c.name}</span>
          <span class="cs-card__meta num">${c.areaLine} · ${c.distanceKm} km</span>
          <span class="cs-card__foot"><span class="cs-card__status t-muted">Menu coming soon</span></span>
        </button>
      </li>`;
    }
    function cardHtml(c) {
      if (c.comingSoon) return soonCardHtml(c);
      const r = refDrink(c);
      const sel = CS.selected === c.id;
      const saved = CS.saved.has(c.id);
      const name = S.placeName(c.id);
      return html`<li class="cs-card${sel ? " is-selected" : ""}" data-cs-card="${c.id}">
        <button type="button" class="cs-card__main" data-cs-select="${c.id}" aria-label="${name}. ${STATUS_WORD[c.status]}. ${sel ? "Selected. Tap again to open." : "Show on the map."}">
          <span class="cs-card__name">${CS.q ? hl(name, CS.q) : name}</span>
          <span class="cs-card__meta num">${S.area(c.area).name} · ${c.distanceKm} km · <span data-cs-hours="${c.id}">${shortHours(c)}</span></span>
          <span class="cs-card__foot">
            <span class="cs-card__status"><span class="cs-dot" data-status="${c.status}" aria-hidden="true"></span>${STATUS_WORD[c.status]}</span>
            ${r ? html`<span class="cs-card__price num">${r.name} ${fmt.rs(r.list)}</span>` : ""}
          </span>
        </button>
        <button type="button" class="icon-btn cs-save" data-cs-save="${c.id}" aria-pressed="${saved}" aria-label="${saved ? "Saved" : "Save"} ${name}">${raw(BOOKMARK)}</button>
      </li>`;
    }
    function paintList() {
      const listEl = $("[data-cs-list]", root);
      if (!listEl) return;
      const all = filtered();
      const shown = sorted(all.filter((c) => inView.includes(c.id)));
      // The selected café leads the list (the peek shows its card)
      if (CS.selected) { const i = shown.findIndex((c) => c.id === CS.selected); if (i > 0) shown.unshift(...shown.splice(i, 1)); }
      $("[data-cs-count]", root).textContent = plural(shown.length, "café");
      if (!all.length) {
        listEl.innerHTML = html`<li class="cs-empty"><p class="t-body">Nothing matches yet. Try an area or a drink.</p>
          <button type="button" class="btn btn--secondary btn--compact" data-cs-clear-all>Clear search</button></li>`.s;
      } else if (!shown.length) {
        listEl.innerHTML = html`<li class="cs-empty"><p class="t-body">No cafés in this part of the map.</p>
          <button type="button" class="btn btn--secondary btn--compact" data-cs-fit>Show all ${plural(all.length, "café")}</button></li>`.s;
      } else listEl.innerHTML = html`${shown.map(cardHtml)}`.s;
    }

    /* ---------- Search bar and chips ---------- */
    function topHtml() {
      const n = filterCount();
      const on = (q) => (q.id === "open" ? CS.openNow : q.id === "quiet" ? CS.quiet : q.id === "near" ? CS.nearMe : q.id === "classic" ? CS.price === "classic" : CS.tags.includes(q.id));
      return html`
        <div class="cs-bar">
          <button type="button" class="cs-bar__field" data-cs-open-search aria-haspopup="dialog" aria-controls="cs-search">
            ${icon("search", { size: 20 })}<span class="${CS.barLabel ? "" : "cs-bar__ph"}">${CS.barLabel || "Café, area or drink"}</span>
          </button>
          ${CS.barLabel ? html`<button type="button" class="icon-btn cs-bar__clear" data-cs-clear-search aria-label="Clear search">${icon("close", { size: 18 })}</button>` : ""}
        </div>
        <div class="cs-chips" role="toolbar" aria-label="Quick filters">
          ${QUICK.map((q) => html`<button type="button" class="chip" data-cs-chip="${q.id}" aria-pressed="${on(q)}">${q.label}</button>`)}
          <button type="button" class="chip cs-chips__filters${n ? " is-on" : ""}" data-cs-filters aria-haspopup="dialog" aria-controls="cs-filters" aria-label="${n ? `Filters, ${n} on` : "Filters"}">${icon("sliders", { size: 14 })}${n ? `Filters · ${n}` : "Filters"}</button>
        </div>`;
    }
    function paintTop() { $(".cs-top", root).innerHTML = topHtml().s; }
    /** After any change to search or filters: pins, chips and (soon) the list. */
    function refresh({ fit = false } = {}) {
      paintTop();
      paintPins();
      if (fit) flyTo(fitCam(filtered().map(worldOf)));
      computeInView();
    }

    /* ---------- Sheet (peek / half / full) ---------- */
    function setSnap(snap, { focus = false } = {}) {
      CS.snap = snap;
      sheetEl.dataset.snap = snap;
      sheetEl.style.setProperty("--sheet-h", `${sheetHeight(snap)}px`);
      sheetEl.style.removeProperty("--drag");
      const h = $("[data-cs-handle]", root);
      h.setAttribute("aria-label", `List: ${snap === "peek" ? "lowered" : snap === "half" ? "half height" : "full height"}. Change size`);
      h.setAttribute("aria-expanded", String(snap === "full"));
      $("[data-cs-map-pill]", root).hidden = snap !== "full";
      // The map behind a full list is out of reach
      mapEl.toggleAttribute("inert", snap === "full");
      if (snap !== "full") { clearTimeout(inViewTimer); inViewTimer = setTimeout(computeInView, reduce() ? 0 : 320); }
      if (focus) h.focus({ preventScroll: true });
    }
    const nextSnap = (s) => (s === "peek" ? "half" : s === "half" ? "full" : "half");
    function bindSheetDrag() {
      const grip = $("[data-cs-grip]", root);
      let start = null;
      grip.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        start = { y: e.clientY, h: sheetHeight(), t: performance.now(), moved: false };
        grip.setPointerCapture(e.pointerId);
        sheetEl.classList.add("is-dragging");
      });
      grip.addEventListener("pointermove", (e) => {
        if (!start) return;
        const dy = (e.clientY - start.y) / ratio;
        if (Math.abs(dy) > 6) start.moved = true;
        const h = Math.max(120, Math.min(sheetHeight("full"), start.h - dy));
        sheetEl.style.setProperty("--sheet-h", `${h}px`);
      });
      const end = (e) => {
        if (!start) return;
        sheetEl.classList.remove("is-dragging");
        const s = start; start = null;
        if (!s.moved) { setSnap(nextSnap(CS.snap)); return; } // a tap moves up a step (full goes back to half)
        const dy = (e.clientY - s.y) / ratio, v = dy / Math.max(1, performance.now() - s.t); // px per ms, + is down
        const h = s.h - dy;
        let target = SNAPS.reduce((best, x) => (Math.abs(sheetHeight(x) - h) < Math.abs(sheetHeight(best) - h) ? x : best), "half");
        if (Math.abs(v) > 0.6) target = SNAPS[Math.max(0, Math.min(2, SNAPS.indexOf(CS.snap) + (v > 0 ? -1 : 1)))];
        setSnap(target);
      };
      grip.addEventListener("pointerup", end);
      grip.addEventListener("pointercancel", end);
    }

    /* ---------- Map gestures: drag to pan, pinch or wheel to zoom ---------- */
    let moved = false;
    function bindMap() {
      const pts = new Map();
      let last = null;
      const down = new Map(); // where each pointer started (capture only once it moves, so pin taps still click)
      mapEl.addEventListener("pointerdown", (e) => {
        down.set(e.pointerId, { x: e.clientX, y: e.clientY });
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        moved = false;
        last = null;
        cancelAnimationFrame(flyRaf);
      });
      mapEl.addEventListener("pointermove", (e) => {
        if (!pts.has(e.pointerId)) return;
        const d0 = down.get(e.pointerId);
        if (d0 && !mapEl.hasPointerCapture(e.pointerId) && Math.hypot(e.clientX - d0.x, e.clientY - d0.y) > 4) mapEl.setPointerCapture(e.pointerId);
        const prev = pts.get(e.pointerId);
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const box = mapEl.getBoundingClientRect();
        if (pts.size === 1) {
          const dx = (e.clientX - prev.x) / ratio, dy = (e.clientY - prev.y) / ratio;
          const d0b = down.get(e.pointerId);
          if (d0b && Math.hypot(e.clientX - d0b.x, e.clientY - d0b.y) > 4) moved = true;
          if (moved) setCam({ ...CS.cam, tx: CS.cam.tx + dx, ty: CS.cam.ty + dy });
        } else if (pts.size === 2) {
          const [a, b] = [...pts.values()];
          const mid = { x: ((a.x + b.x) / 2 - box.left) / ratio, y: ((a.y + b.y) / 2 - box.top) / ratio };
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (last) zoomAt(mid, dist / last.dist, { dx: mid.x - last.mid.x, dy: mid.y - last.mid.y });
          last = { mid, dist };
          moved = true;
        }
      });
      const up = (e) => { pts.delete(e.pointerId); down.delete(e.pointerId); last = null; };
      mapEl.addEventListener("pointerup", up);
      mapEl.addEventListener("pointercancel", up);
      mapEl.addEventListener("wheel", (e) => {
        e.preventDefault();
        const box = mapEl.getBoundingClientRect();
        zoomAt({ x: (e.clientX - box.left) / ratio, y: (e.clientY - box.top) / ratio }, Math.exp(-e.deltaY * 0.0018));
      }, { passive: false });
      mapEl.addEventListener("dblclick", (e) => {
        const box = mapEl.getBoundingClientRect();
        const to = zoomCam({ x: (e.clientX - box.left) / ratio, y: (e.clientY - box.top) / ratio }, 1.8);
        flyTo(to);
      });
      // Keyboard: arrows pan, + and − zoom (the list is the main way through; this is extra)
      mapEl.addEventListener("keydown", (e) => {
        const step = 48;
        const r = visibleRect(), mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
        const k = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
        if (k) { e.preventDefault(); setCam({ ...CS.cam, tx: CS.cam.tx + k[0], ty: CS.cam.ty + k[1] }); return; }
        if (e.key === "+" || e.key === "=") { e.preventDefault(); flyTo(zoomCam(mid, 1.5)); }
        if (e.key === "-" || e.key === "_") { e.preventDefault(); flyTo(zoomCam(mid, 1 / 1.5)); }
      });
    }
    function zoomCam(at, f) {
      const k = Math.max(kMin(), Math.min(kMax(), CS.cam.k * f)), r = k / CS.cam.k;
      return { k, tx: at.x - (at.x - CS.cam.tx) * r, ty: at.y - (at.y - CS.cam.ty) * r };
    }
    function zoomAt(at, f, pan = { dx: 0, dy: 0 }) {
      const c = zoomCam(at, f);
      setCam({ ...c, tx: c.tx + pan.dx, ty: c.ty + pan.dy });
    }

    /* ---------- Selecting ---------- */
    function select(id, { from }) {
      CS.selected = id;
      const c = cafeOf(id);
      $$("[data-cs-pin]", pinsEl).forEach((p) => p.classList.toggle("is-selected", p.dataset.csPin === id));
      if (from === "pin") {
        setSnap("peek");
        computeInView();
        $("[data-cs-list]", root).scrollTop = 0;
      } else {
        if (CS.snap === "full") setSnap("half");
        flyTo(centreCam(worldOf(c), Math.max(CS.cam.k, kMin() * 2)));
        paintList();
        $(`[data-cs-card="${id}"]`, root)?.scrollIntoView({ block: "nearest", behavior: reduce() ? "auto" : "smooth" });
        $(`[data-cs-select="${id}"]`, root)?.focus({ preventScroll: true });
      }
    }

    /* ---------- Search screen ---------- */
    function pushRecent(item) {
      CS.recent = [item, ...CS.recent.filter((r) => !(r.kind === item.kind && r.value === item.value))].slice(0, 3);
    }
    function searchBodyHtml() {
      const q = searchText.trim();
      const row = (attrs, label, meta = "") => html`<li><button type="button" class="cs-res" ${raw(attrs)}><span class="cs-res__label">${label}</span>${meta ? html`<span class="cs-res__meta t-small t-muted">${meta}</span>` : ""}</button></li>`;
      if (!q) {
        const areas = store.getState().areas;
        return html`
          ${CS.recent.length ? html`<section class="cs-group" aria-labelledby="csg-recent"><h3 class="eyebrow" id="csg-recent">Recent</h3>
            <ul role="list">${CS.recent.map((r) => row(`data-cs-pick="${r.kind}" data-value="${esc(r.value)}"`, r.label, { cafe: "Café", area: "Area", drink: "Drink", mood: "", text: "Search" }[r.kind]))}</ul></section>` : ""}
          <section class="cs-group" aria-labelledby="csg-try"><h3 class="eyebrow" id="csg-try">Try</h3>
            <ul role="list">
              ${TRY.areas.map((id) => row(`data-cs-pick="area" data-value="${id}"`, areas.find((a) => a.id === id)?.name || id, "Area"))}
              ${TRY.drinks.map((d) => row(`data-cs-pick="drink" data-value="${esc(d)}"`, d, "Drink"))}
              ${TRY.moods.map((m) => row(`data-cs-pick="mood" data-value="${m.id}"`, m.label, "Mood"))}
            </ul></section>`;
      }
      // BACKEND: GET /search?q=… -> { cafes, areas, drinks } (here: the seed, in memory)
      const n = norm(q);
      const cafes = S.cafes().filter((c) => norm(`${S.placeName(c.id)} ${c.branch || ""}`).includes(n)).slice(0, 6);
      const areas = store.getState().areas.filter((a) => norm(a.name).includes(n));
      const drinks = allDrinks().filter((d) => norm(d).includes(n)).slice(0, 6);
      if (!cafes.length && !areas.length && !drinks.length) {
        return html`<div class="cs-noresults" role="status"><p class="t-body">Nothing matches yet. Try an area or a drink.</p>
          <button type="button" class="btn btn--secondary btn--compact" data-cs-search-clear>Clear search</button></div>`;
      }
      const at = (d) => S.cafes().filter((c) => servesDrink(c, d)).length;
      return html`
        ${cafes.length ? html`<section class="cs-group" aria-labelledby="csg-c"><h3 class="eyebrow" id="csg-c">Cafés</h3><ul role="list">${cafes.map((c) => row(`data-cs-pick="cafe" data-value="${c.id}"`, hl(S.placeName(c.id), q), `${S.area(c.area).name} · ${c.distanceKm} km`))}</ul></section>` : ""}
        ${areas.length ? html`<section class="cs-group" aria-labelledby="csg-a"><h3 class="eyebrow" id="csg-a">Areas</h3><ul role="list">${areas.map((a) => row(`data-cs-pick="area" data-value="${a.id}"`, hl(a.name, q), plural(S.cafes().filter((c) => c.area === a.id).length, "café")))}</ul></section>` : ""}
        ${drinks.length ? html`<section class="cs-group" aria-labelledby="csg-d"><h3 class="eyebrow" id="csg-d">Drinks</h3><ul role="list">${drinks.map((d) => row(`data-cs-pick="drink" data-value="${esc(d)}"`, hl(d, q), `at ${plural(at(d), "café")}`))}</ul></section>` : ""}`;
    }
    function paintSearch() { $("[data-cs-search-body]", searchEl).innerHTML = searchBodyHtml().s; $("[data-cs-search-x]", searchEl).hidden = !searchText; }
    function openSearch() {
      searchText = CS.q || "";
      searchEl.hidden = false;
      searchEl.dataset.open = "true";
      const input = $("[data-cs-search-q]", searchEl);
      input.value = searchText;
      paintSearch();
      requestAnimationFrame(() => input.focus());
    }
    function closeSearch({ focusBar = true } = {}) {
      searchEl.dataset.open = "false";
      searchEl.hidden = true;
      if (focusBar) $("[data-cs-open-search]", root)?.focus({ preventScroll: true });
    }
    function pick(kind, value) {
      const areas = store.getState().areas;
      closeSearch({ focusBar: false });
      if (kind === "cafe") {
        const c = S.cafe(value);
        pushRecent({ kind, value, label: S.placeName(value) });
        Object.assign(CS, { q: "", drink: null, barLabel: "" });
        refresh();
        if (!matches(c)) { Object.assign(CS, { areas: [], openNow: false, quiet: false, tags: [], price: null }); refresh(); }
        flyTo(centreCam(worldOf(c), Math.max(CS.cam.k, kMin() * 2)));
        setTimeout(() => select(value, { from: "pin" }), reduce() ? 0 : 460);
      } else if (kind === "area") {
        const a = areas.find((x) => x.id === value);
        pushRecent({ kind, value, label: a.name });
        Object.assign(CS, { q: "", drink: null, barLabel: a.name, selected: null });
        refresh();
        const pts = S.cafes().filter((c) => c.area === value).map(worldOf);
        flyTo(pts.length ? fitCam(pts) : centreCam(M.project(a.x, a.y), kMin() * 1.5));
      } else if (kind === "drink") {
        pushRecent({ kind, value, label: value });
        Object.assign(CS, { q: "", drink: value, barLabel: value, selected: null });
        refresh({ fit: true });
      } else if (kind === "mood") {
        const m = TRY.moods.find((x) => x.id === value);
        pushRecent({ kind, value, label: m.label });
        if (value === "work") Object.assign(CS, { quiet: true, tags: [...new Set([...CS.tags, "Work-friendly"])] });
        if (value === "late") Object.assign(CS, { tags: [...new Set([...CS.tags, "Late night"])] });
        Object.assign(CS, { barLabel: m.label, selected: null });
        refresh({ fit: true });
      } else if (kind === "text") {
        pushRecent({ kind, value, label: value });
        Object.assign(CS, { q: value, drink: null, barLabel: value, selected: null });
        refresh({ fit: true });
      }
      $("[data-cs-open-search]", root)?.focus({ preventScroll: true });
    }
    function clearSearch() {
      Object.assign(CS, { q: "", drink: null, barLabel: "" });
      refresh();
    }

    /* ---------- Filter sheet ---------- */
    function filterSheetHtml() {
      const chip = (label, attrs, on) => html`<button type="button" class="chip" ${raw(attrs)} aria-pressed="${on}">${label}</button>`;
      const n = filtered({ ...CS, ...draft }).length;
      return ui.sheetPanel({
        id: "cs-filters-title", title: "Filters", cls: "filters cs-filters",
        body: html`
            <fieldset class="filters__group"><legend class="eyebrow">Area</legend>
              <div class="cluster" style="--cluster-gap:var(--space-2)">${store.getState().areas.map((a) => chip(a.name, `data-f-area="${a.id}"`, draft.areas.includes(a.id)))}</div>
            </fieldset>
            <div class="filters__row">
              <span id="cs-f-open-l">Open now</span>
              <button type="button" class="toggle" role="switch" aria-labelledby="cs-f-open-l" aria-checked="${draft.openNow}" data-f-open></button>
            </div>
            <fieldset class="filters__group"><legend class="eyebrow">Busy status</legend>
              <div class="cluster" style="--cluster-gap:var(--space-2)">${chip("Quiet", 'data-f-quiet="1"', draft.quiet)}${chip("Any", 'data-f-quiet="0"', !draft.quiet)}</div>
            </fieldset>
            <fieldset class="filters__group"><legend class="eyebrow">Tags</legend>
              <div class="cluster" style="--cluster-gap:var(--space-2)">${SHEET_TAGS.map((t) => chip(t, `data-f-tag="${t}"`, draft.tags.includes(t)))}</div>
            </fieldset>
            <fieldset class="filters__group"><legend class="eyebrow">Price</legend>
              <div class="cluster" style="--cluster-gap:var(--space-2)">
                ${chip(`Classic, up to ${fmt.rs(S.band("classic").maxPrice)}`, 'data-f-price="classic"', draft.price === "classic")}
                ${chip(`Signature, up to ${fmt.rs(S.band("signature").maxPrice)}`, 'data-f-price="signature"', draft.price === "signature")}
              </div>
            </fieldset>
`,
        foot: html`<button type="button" class="btn btn--primary btn--block" data-f-show ${n ? "" : raw("disabled")}>${n ? `Show ${plural(n, "café")}` : "No cafés match"}</button>
          <button type="button" class="btn btn--quiet is-muted btn--block" data-f-clear>Clear all</button>`,
      });
    }
    function openFilters(btn) {
      btn?.focus();
      draft = { areas: [...CS.areas], openNow: CS.openNow, quiet: CS.quiet, tags: [...CS.tags], price: CS.price };
      filterSheet.innerHTML = filterSheetHtml().s;
      ui.openSheet(filterSheet);
    }
    /** Update the open sheet in place (pressed states and the live count), so focus stays put. */
    function repaintFilters() {
      $$("[data-f-area]", filterSheet).forEach((b) => b.setAttribute("aria-pressed", String(draft.areas.includes(b.dataset.fArea))));
      $("[data-f-open]", filterSheet).setAttribute("aria-checked", String(draft.openNow));
      $$("[data-f-quiet]", filterSheet).forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.fQuiet === "1") === draft.quiet)));
      $$("[data-f-tag]", filterSheet).forEach((b) => b.setAttribute("aria-pressed", String(draft.tags.includes(b.dataset.fTag))));
      $$("[data-f-price]", filterSheet).forEach((b) => b.setAttribute("aria-pressed", String(draft.price === b.dataset.fPrice)));
      const n = filtered({ ...CS, ...draft }).length;
      const show = $("[data-f-show]", filterSheet);
      show.textContent = n ? `Show ${plural(n, "café")}` : "No cafés match";
      show.disabled = !n;
    }
    const toggleIn = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
    function onFilterClick(e) {
      const t = e.target;
      const a = t.closest("[data-f-area]");
      if (a) { draft.areas = toggleIn(draft.areas, a.dataset.fArea); return repaintFilters(); }
      if (t.closest("[data-f-open]")) { draft.openNow = !draft.openNow; return repaintFilters(); }
      const qz = t.closest("[data-f-quiet]");
      if (qz) { draft.quiet = qz.dataset.fQuiet === "1"; return repaintFilters(); }
      const tg = t.closest("[data-f-tag]");
      if (tg) { draft.tags = toggleIn(draft.tags, tg.dataset.fTag); return repaintFilters(); }
      const pr = t.closest("[data-f-price]");
      if (pr) { draft.price = draft.price === pr.dataset.fPrice ? null : pr.dataset.fPrice; return repaintFilters(); }
      if (t.closest("[data-f-clear]")) { draft = { areas: [], openNow: false, quiet: false, tags: [], price: null }; return repaintFilters(); }
      if (t.closest("[data-f-show]")) {
        Object.assign(CS, draft, { selected: null });
        ui.closeSheet(filterSheet);
        refresh({ fit: true });
      }
    }

    /* ---------- Clicks and keys ---------- */
    function onClick(e) {
      const t = e.target;
      const pin = t.closest("[data-cs-pin]");
      if (pin) { if (!moved) select(pin.dataset.csPin, { from: "pin" }); return; }
      if (t.closest("[data-cs-open-search]")) return openSearch();
      if (t.closest("[data-cs-clear-search]")) { clearSearch(); $("[data-cs-open-search]", root)?.focus(); return; }
      const chip = t.closest("[data-cs-chip]");
      if (chip) {
        const id = chip.dataset.csChip;
        if (id === "open") CS.openNow = !CS.openNow;
        else if (id === "quiet") CS.quiet = !CS.quiet;
        else if (id === "classic") CS.price = CS.price === "classic" ? null : "classic";
        else if (id === "near") {
          CS.nearMe = !CS.nearMe;
          paintTop(); paintPins();
          flyTo(CS.nearMe ? centreCam(M.project(ME.x, ME.y), kMin() * 2.6) : fitCam(filtered().map(worldOf)));
          $(`[data-cs-chip="near"]`, root)?.focus();
          return;
        } else CS.tags = toggleIn(CS.tags, id);
        CS.selected = null;
        refresh();
        $(`[data-cs-chip="${id}"]`, root)?.focus();
        return;
      }
      const fb = t.closest("[data-cs-filters]");
      if (fb) return openFilters(fb);
      if (t.closest("[data-cs-map-pill]")) { setSnap("half"); return $("[data-cs-handle]", root).focus(); }
      const sel = t.closest("[data-cs-select]");
      if (sel) {
        const id = sel.dataset.csSelect;
        if (CS.selected === id) { location.hash = `#/app/cafes/${cafeOf(id).chainId || id}`; return; } // a second tap opens it
        return select(id, { from: "card" });
      }
      const sv = t.closest("[data-cs-save]");
      if (sv) {
        const id = sv.dataset.csSave;
        if (CS.saved.has(id)) CS.saved.delete(id); else CS.saved.add(id);
        // BACKEND: PUT /members/:id/saved-cafes (in memory for now)
        const on = CS.saved.has(id);
        sv.setAttribute("aria-pressed", String(on));
        sv.setAttribute("aria-label", `${on ? "Saved" : "Save"} ${S.placeName(id)}`);
        ui.toast(on ? `Saved ${S.placeName(id)}.` : `Removed ${S.placeName(id)} from saved.`);
        return;
      }
      const cl = t.closest("[data-cs-cluster]");
      if (cl && !moved) {
        // Zoom in on the group, enough to pull the pins apart
        const c = cafeOf(cl.dataset.csCluster);
        flyTo(centreCam(worldOf(c), Math.min(kMax(), CS.cam.k * 2)));
        return;
      }
      if (t.closest("[data-cs-fit]")) { flyTo(fitCam(filtered().map(worldOf))); return; }
      if (t.closest("[data-cs-clear-all]")) {
        Object.assign(CS, { q: "", drink: null, barLabel: "", areas: [], openNow: false, quiet: false, tags: [], price: null, selected: null });
        refresh({ fit: true });
      }
    }
    function onChange(e) {
      if (e.target.matches("[data-cs-sort]")) { CS.sort = e.target.value; paintList(); }
    }
    function onHandleKey(e) {
      const i = SNAPS.indexOf(CS.snap);
      if (e.key === "ArrowUp") { e.preventDefault(); setSnap(SNAPS[Math.min(2, i + 1)]); }
      if (e.key === "ArrowDown") { e.preventDefault(); setSnap(SNAPS[Math.max(0, i - 1)]); }
    }
    function onSearchClick(e) {
      const t = e.target;
      if (t.closest("[data-cs-search-back]")) return closeSearch();
      if (t.closest("[data-cs-search-x]") || t.closest("[data-cs-search-clear]")) {
        searchText = ""; const input = $("[data-cs-search-q]", searchEl); input.value = ""; paintSearch(); input.focus();
        if (t.closest("[data-cs-search-clear]")) clearSearch();
        return;
      }
      const p = t.closest("[data-cs-pick]");
      if (p) pick(p.dataset.csPick, p.dataset.value);
    }
    function onSearchInput(e) { if (e.target.matches("[data-cs-search-q]")) { searchText = e.target.value; paintSearch(); } }
    function onSearchKey(e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSearch(); return; }
      if (e.key === "Enter" && e.target.matches("[data-cs-search-q]")) {
        e.preventDefault();
        const q = searchText.trim();
        if (!q) return;
        const first = $("[data-cs-pick]", searchEl);
        if (first && norm(first.textContent).includes(norm(q))) return pick(first.dataset.csPick, first.dataset.value);
        pick("text", q);
      }
      // Keep focus inside the dialog
      if (e.key === "Tab") {
        const f = $$("button, input, [href]", searchEl).filter((x) => !x.hidden && x.offsetParent !== null);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    }

    // Layout px (the desktop phone frame is CSS-zoomed, so screen px differ): pointer
    // positions are divided by `ratio` (screen px per layout px) before use
    let ratio = 1;
    function measure() {
      size = { w: Math.max(240, root.offsetWidth), h: Math.max(320, root.offsetHeight) };
      const r = root.getBoundingClientRect();
      ratio = r.width ? r.width / root.offsetWidth : 1;
    }

    return {
      html: html`
        <div class="cs" data-cs>
          <h1 class="sr-only">Cafés</h1>
          <div class="cs-map map" data-cs-map tabindex="0" role="application" aria-roledescription="map" aria-label="Map of partner cafés. Arrow keys move it, plus and minus zoom. The list below has every café in view.">
            <div class="cs-world" data-cs-world>${M.svg()}</div>
            <div class="cs-pins" data-cs-pins></div>
          </div>
          <div class="cs-top">${topHtml()}</div>
          <section class="cs-sheet" data-cs-sheet data-snap="${CS.snap}" role="dialog" aria-modal="false" aria-labelledby="cs-count">
            <div class="cs-sheet__grip" data-cs-grip>
              <button type="button" class="cs-sheet__handle" data-cs-handle aria-controls="cs-list" aria-expanded="false" aria-label="Change list size"><span aria-hidden="true"></span></button>
              <div class="cs-sheet__head">
                <p class="cs-sheet__count" id="cs-count" data-cs-count aria-live="polite"></p>
                <label class="cs-sort"><span class="sr-only">Sort by</span>
                  <span class="cs-sort__wrap"><select class="cs-sort__select" data-cs-sort>
                    ${[["nearest", "Nearest"], ["quietest", "Quietest"], ["price", "Lowest price"]].map(([v, l]) => html`<option value="${v}" ${CS.sort === v ? raw("selected") : ""}>${l}</option>`)}
                  </select>${icon("chevronDown", { size: 16 })}</span></label>
              </div>
            </div>
            <ul role="list" class="cs-list" id="cs-list" data-cs-list></ul>
          </section>
          <button type="button" class="cs-mappill" data-cs-map-pill hidden>${icon("map", { size: 18 })}Map</button>
          <div class="cs-search" id="cs-search" data-cs-search role="dialog" aria-modal="true" aria-labelledby="cs-search-title" hidden>
            <h2 class="sr-only" id="cs-search-title">Search cafés</h2>
            <div class="cs-search__bar">
              <button type="button" class="icon-btn" data-cs-search-back aria-label="Back to the map">${icon("arrowLeft")}</button>
              <label class="sr-only" for="cs-q">Café, area or drink</label>
              <input class="input cs-search__input" id="cs-q" type="search" data-cs-search-q placeholder="Café, area or drink" autocomplete="off" enterkeyhint="search">
              <button type="button" class="icon-btn" data-cs-search-x aria-label="Clear" hidden>${icon("close", { size: 18 })}</button>
            </div>
            <div class="cs-search__body" data-cs-search-body aria-live="polite"></div>
          </div>
        </div>`.s,
      mount() {
        root = $("[data-cs]", view);
        mapEl = $("[data-cs-map]", root);
        worldEl = $("[data-cs-world]", root);
        pinsEl = $("[data-cs-pins]", root);
        sheetEl = $("[data-cs-sheet]", root);
        searchEl = $("[data-cs-search]", root);
        filterSheet = document.createElement("div");
        filterSheet.className = "sheet";
        filterSheet.id = "cs-filters";
        filterSheet.setAttribute("role", "dialog");
        filterSheet.setAttribute("aria-modal", "true");
        filterSheet.setAttribute("aria-labelledby", "cs-filters-title");
        filterSheet.setAttribute("aria-hidden", "true");
        $(".phone__screen", el).appendChild(filterSheet);
        filterSheet.addEventListener("click", onFilterClick);
        measure();
        paintPins();
        setSnap(CS.snap);
        // First visit: the cafés near the member (the list's default is Nearest)
        // First open: fit every café being shown (24px clear of each edge)
        CS.cam = CS.cam ? clampCam(CS.cam) : fitCam(filtered().map(worldOf));
        applyCam();
        computeInView();
        bindSheetDrag();
        bindMap();
        const ro = new ResizeObserver(() => { const old = size; measure(); if (old.w !== size.w || old.h !== size.h) { setSnap(CS.snap); applyCam(); } });
        ro.observe(root);
        root.addEventListener("click", onClick);
        root.addEventListener("change", onChange);
        $("[data-cs-handle]", root).addEventListener("keydown", onHandleKey);
        searchEl.addEventListener("click", onSearchClick);
        searchEl.addEventListener("input", onSearchInput);
        searchEl.addEventListener("keydown", onSearchKey);
        return () => {
          ro.disconnect();
          clearTimeout(inViewTimer);
          cancelAnimationFrame(flyRaf);
          ui.closeSheet(filterSheet);
          filterSheet.remove();
        };
      },
      on: {
        // BACKEND: busy status arrives over Realtime (cafe:status); pins and cards repaint
        "cafe:status": () => { paintPins(); paintList(); },
        tick: () => { $$("[data-cs-hours]", root).forEach((n) => { const c = S.cafe(n.dataset.csHours); if (c) n.textContent = shortHours(c); }); },
        cafesView: () => setSnap(CS.snap),
      },
    };
  };
  const BOOKMARK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6.5 4.5h11v15l-5.5-4-5.5 4z"/></svg>';

  /* -------------------------------------------------------------------
     Café detail
     ------------------------------------------------------------------- */
  /** A listed café without a menu yet: name, area and "Menu coming soon". */
  REG.soonDetail = (ctx, cafeId) => {
    const c = soonById(cafeId);
    return {
      html: html`
        <div class="tpg tpc tp-full">
          <div class="tpg-hero">
            ${raw(LCC.drawings.svg("cafe", { cls: "tpc-pic", label: false }))}
            <button type="button" class="tp-back" data-sheet-close aria-label="Back">${icon("chevronLeft", { size: 20 })}</button>
          </div>
          <div class="tpg-body">
            <div class="tpg-intro">
              <h1 class="tpg-title" tabindex="-1" data-detail-title>${c.name}</h1>
              <p class="tp-meta tpg-line">${c.areaLine} · ${c.distanceKm} km</p>
            </div>
            <div class="tp-list"><div class="tp-row"><span class="tp-row__tile" aria-hidden="true">${icon("clock", { size: 20 })}</span>
              <span class="tp-row__main"><span class="tp-row__title">Menu coming soon</span><span class="tp-row__line">This café isn’t taking member coffees yet. We’ll add its menu when it joins.</span></span></div></div>
            <p class="tp-meta">${c.blurb}</p>
          </div>
        </div>`.s,
    };
  };

  /* Café page (4-cafe.png): the café front drawing, the page rising over
     it, busy status with "updated", then Menu · Gatherings · About; menu
     prices only, the café's own offer as one line above; Show my Pass. */
  const cafeTabs = {}; // the chosen tab per café, kept between visits
  /** The café's offer (or the member's state here) as one line: never a fixed percent. */
  function offerLine(ctx, id) {
    const o = S.memberOffer(id);
    if (S.listing(id) === "paused") return html`Member offers are paused here for now. Menu prices apply.`;
    if (LCC.onboarding?.signedOut?.()) return html`Members: ${o.short}, one a day.`;
    const m = ctx.member();
    if (S.isFree(m)) return html`${o.short} with the Pass · <a class="po-link" href="#/app/offer">Get the Pass</a>`;
    const here = S.cafeBalance(m.id, id);
    if (here.type === "pass") {
      const t = S.passToday();
      if (t.used) return html`Today’s member coffee is used. Back tomorrow.`;
      return html`${o.short}${o.hoursText === "all day" ? "" : `, ${o.hoursText},`} ${t.limit > 1 ? "for two a day, same visit," : "for one a day"} with your Pass.`;
    }
    if (here.type === "mycafes") return here.reserved ? html`${fmt.cups(here.left)} reserved here, of ${here.reserved} this month.` : html`Not in your plan. Your cups are for your cafés.`;
    if (!here.type) return html`No plan yet.`;
    if (here.left <= 0) return html`No cups left. ${S.planDateLine(m)}.`;
    if (here.today >= here.dailyLimit) return html`Today’s cup from your pack is used. The next one is tomorrow.`;
    return html`${fmt.cups(here.left)} left on your ${S.planName(m.plan)}, usable here. One a day.`;
  }
  /** The fixed bar: Show my Pass (Get the Pass for a free account, Sign in signed out). */
  function passBarHtml(ctx) {
    if (LCC.onboarding?.signedOut?.()) return html`<a class="tp-btn tp-btn--block" href="#/app/welcome">${icon("qr", { size: 20 })}Sign in to see your Pass</a>`;
    if (S.isFree(ctx.member())) return html`<a class="tp-btn tp-btn--block" href="#/app/offer">${icon("qr", { size: 20 })}Get the Pass</a>`;
    return html`<a class="tp-btn tp-btn--block" href="#/app/pass">${icon("qr", { size: 20 })}Show my Pass</a>`;
  }
  /** The busy word with its dot and "updated", live (ui.refreshStatusPills keeps it current). */
  const busyHtml = (c) => html`<p class="tpc-busy" data-status="${c.status}" data-live-status="${c.id}" data-live-time="1">
      <span class="tp-dot" aria-hidden="true"></span>
      <span class="status__label">${fmt.statusLabel(c.status)}</span>
      <span class="status__time tp-meta" data-rel-time="${c.statusUpdatedAt}" data-rel-prefix="updated">${fmt.updated(c.statusUpdatedAt)}</span>
    </p>`;
  const segHtml = (id, tab) => html`<div class="tp-seg" role="group" aria-label="About this café">
      ${[["menu", "Menu"], ["gatherings", "Gatherings"], ["about", "About"]].map(([v, l]) => html`<button type="button" data-cafe-tab="${v}" aria-pressed="${tab === v}" aria-controls="cafe-panel-${id}">${l}</button>`)}
    </div>`;
  const aboutRow = (ic, title, line) => html`<div class="tp-row"><span class="tp-row__tile" aria-hidden="true">${ic}</span><span class="tp-row__main"><span class="tp-row__title">${title}</span><span class="tp-row__line">${line}</span></span></div>`;
  const gatheringRows = (gs) => gs.length
    ? html`<div class="tp-list">${gs.map((g) => html`<a class="tp-row" href="#/app/gatherings/${g.id}">
        <span class="tp-row__tile" aria-hidden="true">${icon("calendar", { size: 20 })}</span>
        <span class="tp-row__main"><span class="tp-row__title">${g.title}</span><span class="tp-row__line num">${LCC.appGatherings ? LCC.appGatherings.when(g) : fmt.time(g.at)} · ${g.left <= 0 ? "Full" : `${g.left} seats left`}</span></span>
        <span class="tp-row__chev" aria-hidden="true">${icon("chevronRight", { size: 20 })}</span></a>`)}</div>`
    : html`<p class="tp-meta">No gatherings here yet. New ones are announced in Explore first.</p>`;
  LCC.cafePage = { offerLine, passBarHtml, busyHtml, segHtml, aboutRow, gatheringRows, tabs: cafeTabs };

  REG.cafeDetail = (ctx, cafeId) => {
    const { view } = ctx;
    const c = S.cafe(cafeId);
    const area = S.area(c.area);
    const tab = () => cafeTabs[c.id] || "menu";

    function visitsHtml() {
      const m = ctx.member();
      const total = (m.visits || {})[c.id] || 0;
      const tried = S.club(m.id).passport.stamps.filter((x) => x.visited).map((x) => x.cafe.id);
      const beenHere = tried.includes(c.id);
      const explorer = tried.length >= EXPLORER_GOAL ? "You’ve earned Explorer: five cafés tried."
        : beenHere ? `One of the ${tried.length} cafés you’ve tried. ${EXPLORER_GOAL - tried.length} more for the Explorer badge.`
        : `New to you. A coffee here makes ${tried.length + 1} of ${EXPLORER_GOAL} cafés for the Explorer badge.`;
      return aboutRow(icon("award", { size: 20 }), total ? `${total} ${total === 1 ? "visit" : "visits"} here` : "You haven’t been yet", explorer);
    }
    function panelHtml() {
      const t = tab();
      if (t === "gatherings") return gatheringRows(S.brandGatherings({ brandId: c.brandId || c.id }).filter((g) => g.cafeId === c.id && !g.past));
      if (t === "about") {
        const usual = S.usualStatus(c, USUAL_HOUR).status;
        return html`<div class="tp-list">
            ${aboutRow(icon("pin", { size: 20 }), area.name, `${c.distanceKm} km from you`)}
            ${aboutRow(icon("clock", { size: 20 }), c.hours.label, html`<span data-open-state>${S.openState(c).label}</span>`)}
            ${aboutRow(icon("users", { size: 20 }), `Usually ${fmt.statusLabel(usual).toLowerCase()} at 6 pm`, c.tags.length ? c.tags.join(" · ") : "Every day")}
            ${LCC.onboarding?.signedOut?.() ? "" : visitsHtml()}
          </div>
          <p class="tp-meta">${c.blurb}</p>`;
      }
      const drinks = matchaMode() ? [...c.drinks.filter(isMatcha), ...c.drinks.filter((d) => !isMatcha(d))] : c.drinks;
      return html`<p class="tp-meta tpc-offer num" data-here-line>${offerLine(ctx, c.id)}</p>
        <ul role="list" class="tp-list tpc-menu">
          ${drinks.map((d) => html`<li>
            <button type="button" class="tpc-drink" data-start-order="${c.id}" data-drink="${d.id}" aria-label="${d.name}, ${fmt.rs(d.price)}. Order for pickup">
              <span class="tpc-drink__name">${d.name}${matchaMode() && isMatcha(d) ? html`<span class="tpc-tag">Matcha</span>` : ""}</span>
              <span class="tpc-drink__price num">${fmt.rs(d.price)}${topUpFor(c, d)}</span>
            </button>
          </li>`)}
        </ul>
        <p class="tpg-demo">Menu prices from the café’s public menu. Tap a drink to order it for pickup.</p>`;
    }
    const paintPanel = () => { const p = $(`#cafe-panel-${c.id}`, view); if (p && !p.contains(document.activeElement)) p.innerHTML = panelHtml().s; };
    const onClick = (e) => {
      const b = e.target.closest("[data-cafe-tab]");
      if (!b) return;
      cafeTabs[c.id] = b.dataset.cafeTab;
      $$("[data-cafe-tab]", view).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      $(`#cafe-panel-${c.id}`, view).innerHTML = panelHtml().s;
    };
    const onFlavour = () => { if (tab() === "menu") paintPanel(); };
    const st = S.openState(c);
    return {
      html: html`
        <div class="tpg tpc tp-full">
          <div class="tpg-hero">
            ${raw(LCC.drawings.picture(c, { kind: "cafe", cls: "tpc-pic" }))}
            <button type="button" class="tp-back" data-sheet-close aria-label="Back">${icon("chevronLeft", { size: 20 })}</button>
          </div>
          <div class="tpg-body">
            <div class="tpg-intro">
              <h1 class="tpg-title" tabindex="-1" data-detail-title>${c.name}</h1>
              <p class="tp-meta tpg-line">${area.name} · ${st.open ? st.label.replace(/^Open until/, "open until") : st.label}</p>
              ${busyHtml(c)}
            </div>
            ${segHtml(c.id, tab())}
            <div class="tpc-panel" id="cafe-panel-${c.id}" aria-live="polite">${panelHtml()}</div>
          </div>
          <div class="tp-bar">${passBarHtml(ctx)}</div>
        </div>`.s,
      mount() {
        view.addEventListener("click", onClick);
        document.addEventListener("lcc:flavour", onFlavour);
        return () => { view.removeEventListener("click", onClick); document.removeEventListener("lcc:flavour", onFlavour); };
      },
      on: {
        redeem: paintPanel,
        plan: paintPanel,
        ledger: paintPanel,
        tick: () => { const n = $("[data-open-state]", view); if (n) n.textContent = S.openState(c).label; },
      },
    };
  };
})();
