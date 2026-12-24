/* =====================================================================
   Three Pours — app.js
   Member app (#/app). Replaces the Pass 1 shell in router.js.

   Routes:  #/app (Home) · #/app/cafes (List | Map) · #/app/cafes/:id
            #/app/pass · #/app/circles · #/app/circles/:id
            #/app/circles/:id/join · #/app/club · #/app/gift · #/app/plan
            #/app/plan/pay · #/app/order · #/app/order/pay · #/app/group/:id
            #/app/welcome · #/app/welcome/card
   Old links redirect: #/app/map (Cafés, Map), #/app/circle/:id(/join).
   This file owns the shell, tabs, Home, Pass and the busy map (drawn
   inside the Cafés tab, ctx.busyMap). Cafés live in app-cafes.js,
   Circles in app-circles.js, the plan picker and payment in
   app-plan.js, the Club and gifting in app-club.js, pickup orders in
   app-order.js, onboarding in app-welcome.js; they add
   screen factories to LCC.appScreens and get a small ctx object.

   Everything reads the shared store, so a redemption or status change
   in the café view (same window or another one) shows up here live.
   ===================================================================== */
(function () {
  "use strict";
  const LCC = window.LCC;
  const { store, fmt, ui } = LCC;
  const { html, raw, $, $$, icon } = ui;
  const S = store.select;
  const A = store.actions;
  // Screens added by app-cafes.js / app-plan.js: name -> (ctx, arg) => screen
  const REG = (LCC.appScreens = LCC.appScreens || {});

  /** A quiet link that opens "What your cup covers" (the shell handles the tap). */
  LCC.bandsGuide = {
    link(text) {
      const m = store.getState().members[store.getState().memberId];
      const label = text || (m?.plan ? `Covers ${S.coversLabel(S.bandAt())} drinks` : "What each band covers");
      return html`<button type="button" class="band-hint" data-bands-guide aria-haspopup="dialog" aria-controls="bands-sheet">${label}${icon("info", { size: 14 })}</button>`;
    },
  };

  // Explore pass: Explore · Tickets · Pass · Profile. Internal ids stay ("home"
  // is Explore at #/app, "circles" the gatherings screen at #/app/gatherings);
  // Cafés opens from Explore's Quiet cafés and from Profile.
  const TABS = [
    { id: "home",    label: "Explore", icon: "search" },
    { id: "circles", label: "Tickets", icon: "ticket" },
    { id: "pass",    label: "Pass",    icon: "qr" },
    { id: "profile", label: "Profile", icon: "user" },
  ]; // Calm-down pass: four tabs at most; the Club lives in Profile (#/app/club)
  const tabFromPath = (path) => (TABS.some((t) => t.id === path[0]) ? path[0] : "home");
  const hrefFor = (id) => (id === "home" ? "#/app" : id === "circles" ? "#/app/gatherings" : `#/app/${id}`);
  /* Signed out ("Look around first"): only Explore, cafés and a gathering's
     page are open; everything personal leads to the welcome screens. */
  const PRIVATE = ["pass", "profile", "cups", "order", "plan", "club", "rewards", "gift", "group", "circles", "circle", "tickets", "home"];
  const needsSignIn = (path) => !!LCC.onboarding?.signedOut?.()
    && (PRIVATE.includes(path[0]) || (path[0] === "gatherings" && (!path[1] || path[2] === "book")));

  /* -------------------------------------------------------------------
     Map geometry. data.js stores café/area positions on a 1000 x 800
     landscape grid; the phone map is a portrait 360 x 560 schematic.
     ------------------------------------------------------------------- */
  const MAP_W = 360, MAP_H = 560;
  const project = (x, y) => ({ x: 24 + (x - 260) * 0.58, y: 60 + (y - 250) * 1.1 });
  // Where each pin's name sits, so names stay inside the frame and don't collide (default: right)
  const LABEL_SIDE = {
    kite: "left", blank: "left", nofilter: "left", housespecialty: "below", thirdculture: "left", brewtique: "below",
    "ex-gulberg": "left", "ex-dha3": "left", "ex-dha6": "below", "ex-cantt": "left", "ex-legends": "below", retrograde: "below", luna: "left", slab: "left", sixthree: "left",
    "ds-gulberg": "left", "ds-cantt": "below", "ds-lalakjan": "left", "ds-dha6": "left", "ds-dolmen": "left", "ds-pine": "left", "ds-modeltown": "left",
  };
  const AREA_LABELS = {
    gulberg: [236, 196], liberty: [92, 286], fortress: [292, 70],
    dha: [300, 540], "model-town": [196, 512], "johar-town": [58, 530], cantt: [318, 270],
  };
  const USUAL_HOUR = 18;

  function mapSvg() {
    const areas = store.getState().areas;
    return html`<svg viewBox="0 0 ${MAP_W} ${MAP_H}" aria-hidden="true" focusable="false">
      ${areas.map((a) => { const p = project(a.x, a.y); return html`<ellipse class="m-area" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" rx="64" ry="54"/>`; })}
      <path class="m-river" d="M-20 78 C 50 52, 110 22, 190 -16"/>
      <path class="m-road m-road--major" d="M40 140 L 360 296"/>
      <path class="m-road m-road--major" d="M0 392 C 110 548, 250 572, 360 476"/>
      <path class="m-road" d="M150 0 L 112 560"/>
      <path class="m-road" d="M0 336 L 360 226"/>
      <path class="m-road" d="M262 0 L 236 560"/>
      <path class="m-canal" d="M336 0 C 284 112, 222 150, 206 262 S 122 424, 66 560"/>
      <text class="m-label m-label--water" x="34" y="44">Ravi</text>
      <text class="m-label m-label--water" x="150" y="372" transform="rotate(-58 150 372)">Canal</text>
      ${areas.map((a) => { const [x, y] = AREA_LABELS[a.id] || [0, 0]; return html`<text class="m-label" x="${x}" y="${y}" text-anchor="middle">${a.name}</text>`; })}
    </svg>`;
  }

  // The Cafés tab draws this map
  LCC.memberMap = { svg: mapSvg, project, labelSide: LABEL_SIDE, width: MAP_W, height: MAP_H };

  /* -------------------------------------------------------------------
     Surface
     ------------------------------------------------------------------- */
  let api = null; // set while mounted, so router.update can reach it

  LCC.router.register("app", {
    title: "Member app",
    update(path, opts) { if (api) api.show(path, opts); },
    mount(el, path) {
      const member = () => S.member();
      let active = { key: null, tab: null, cleanup: null, on: {} };
      // Screens visited in this app session, so Back knows whether history.back() stays in the app
      const trail = [];
      let replacing = false;
      let mapMode = "now";

      // Fit the 844px frame on short laptop screens
      const fit = () => {
        const scale = Math.min(1, Math.max(0.6, (window.innerHeight - 88) / 864));
        document.documentElement.style.setProperty("--phone-scale", scale.toFixed(3));
      };
      fit();
      window.addEventListener("resize", fit);

      el.innerHTML = html`
        <div class="surface stage">
          <div class="phone">
            <div class="phone__screen">
              <div class="phone__status" aria-hidden="true">
                <span>9:41</span>
                <span class="phone__island"></span>
                <span class="phone__status-icons">
                  <svg viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
                  <svg viewBox="0 0 26 12" style="width:26px"><rect x="0.75" y="0.75" width="21.5" height="10.5" rx="3" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".5"/><rect x="2.5" y="2.5" width="15" height="7" rx="1.6" fill="currentColor"/><rect x="23.5" y="4" width="1.6" height="4" rx=".8" fill="currentColor" opacity=".5"/></svg>
                </span>
              </div>
              <div class="app-view" id="app-view" role="tabpanel" tabindex="-1"></div>
              <div class="tabbar" role="tablist" aria-label="Sections">
                ${TABS.map((t) => html`
                  <button type="button" role="tab" class="tab" id="tab-${t.id}" data-tab="${t.id}"
                    aria-controls="app-view" aria-selected="false" tabindex="-1">
                    ${icon(t.icon)}
                    <span>${t.label}</span>
                  </button>`)}
              </div>
              <div class="sheet sheet--detail" id="detail-sheet" role="dialog" aria-modal="true" aria-label="Details" aria-hidden="true">
                <div class="sheet__scrim" data-sheet-close></div>
                <div class="sheet__panel">
                  <div class="sheet__handle" aria-hidden="true"></div>
                  <button type="button" class="icon-btn detail-sheet__close" data-sheet-close aria-label="Close">${icon("close")}</button>
                  <div class="detail-sheet__view" id="detail-view" tabindex="-1" autofocus></div>
                </div>
              </div>
              <div class="sheet" id="cafe-sheet" role="dialog" aria-modal="true" aria-labelledby="cafe-sheet-title" aria-hidden="true"></div>
              <div class="sheet" id="bands-sheet" role="dialog" aria-modal="true" aria-labelledby="bands-title" aria-hidden="true"></div>
              <div class="sheet" id="photo-sheet" role="dialog" aria-modal="true" aria-labelledby="photo-title" aria-hidden="true"></div>
              <div class="toast-region" style="position:absolute;bottom:104px" role="status" aria-live="polite"></div>
              <div class="sheet" id="wallet-sheet" role="dialog" aria-modal="true" aria-labelledby="wallet-title" aria-hidden="true"></div>
              <div class="sheet" id="explore-sheet" role="dialog" aria-modal="true" aria-labelledby="xs-title" aria-hidden="true"></div>
              <div class="cup-alert-region" data-cup-alerts aria-live="assertive"></div>
              <input type="file" accept="image/*" class="sr-only" tabindex="-1" aria-hidden="true" data-photo-input>
            </div>
          </div>
        </div>`;

      const view = $("#app-view", el);
      const detailView = $("#detail-view", el);
      const detailSheet = $("#detail-sheet", el);

      /* ---------------- Routing inside the app ---------------- */
      function resolve(path) {
        const [a = "home", b] = path;
        if (needsSignIn(path)) return { key: "signin", tab: "home", make: () => ({ redirect: "#/app/welcome" }) };
        // The old Home (before the Explore pass) stays reachable here
        if (path[0] === "home") return { key: "home-old", tab: "home", make: homeScreen };
        // A chain's page (a brand that sells its own plans); single cafés open their café page
        const brandId = b && (S.brand(b)?.plans.length || S.brand(b)?.chain ? b : S.cafe(b)?.chainId);
        // Calm-down pass: details (café, brand, gathering, ticket) open as bottom sheets over the screen you were on
        if (a === "cafes" && brandId && REG.brand) return { key: `cafes/${brandId}`, tab: "home", sheet: true, make: () => REG.brand(sctx, brandId) };
        if (a === "cafes" && b && S.cafe(b) && REG.cafeDetail) return { key: `cafes/${b}`, tab: "home", sheet: true, make: () => REG.cafeDetail(sctx, b) };
        if (a === "cafes" && b && LCC.comingSoonCafe?.(b) && REG.soonDetail) return { key: `cafes/${b}`, tab: "home", sheet: true, make: () => REG.soonDetail(sctx, b) };
        if (a === "cafes" && REG.cafes) return { key: "cafes", tab: "home", make: () => REG.cafes(ctx) };
        // The busy map now sits in the Cafés tab (Map selected)
        if (a === "map") return { key: "map", tab: "home", make: () => { REG.cafesView?.("map"); active.on?.cafesView?.("map"); return { redirect: "#/app/cafes" }; } };
        // Gatherings (Community-first pass): the tab is the Circles tab, with gatherings first
        if (a === "gatherings" && b && path[2] === "book" && REG.gatheringPay) return { key: `gatherings/${b}/book`, tab: "circles", flow: true, make: () => REG.gatheringPay(ctx, b) };
        if (a === "gatherings" && b && REG.gathering) return { key: `gatherings/${b}`, tab: "circles", sheet: true, make: () => REG.gathering(sctx, b) };
        if (a === "gatherings" && REG.tickets) return { key: "tickets", tab: "circles", make: () => REG.tickets(ctx) };
        if (a === "tickets" && b && REG.ticket) return { key: `tickets/${b}`, tab: "circles", sheet: true, make: () => REG.ticket(sctx, b) };
        if (a === "circles" && b && path[2] === "join" && REG.circleJoin) return { key: `circles/${b}/join`, tab: "circles", flow: true, make: () => REG.circleJoin(ctx, b) };
        if (a === "circles" && b && REG.circle) return { key: `circles/${b}`, tab: "circles", make: () => REG.circle(ctx, b) };
        if (a === "circles" && REG.circles) return { key: "circles", tab: "circles", make: () => REG.circles(ctx) };
        // Circles used to live in the Club tab: old links (and invitations already sent) still work
        if (a === "circle") return { key: "circle", tab: "circles", make: () => ({ redirect: b ? `#/app/circles/${b}${path[2] === "join" ? "/join" : ""}` : "#/app/circles" }) };
        if (a === "group" && b && REG.group) return { key: `group/${b}`, tab: "home", flow: true, make: () => REG.group(ctx, b) };
        if (a === "order" && b === "done" && path[2] && REG.orderDone) return { key: `order/done/${path[2]}`, tab: "home", flow: true, make: () => REG.orderDone(ctx, path[2]) };
        if (a === "profile") return { key: b ? `profile/${b}` : "profile", tab: "profile", slide: !!b, make: () => profileScreen(b) };
        if (a === "cups" && REG.cups) return { key: "cups", tab: "profile", flow: true, make: () => REG.cups(ctx) };
        if (a === "order" && b === "pay" && REG.orderPay) return { key: "order/pay", tab: "home", flow: true, make: () => REG.orderPay(ctx) };
        if (a === "order" && REG.order) return { key: "order", tab: "home", flow: true, make: () => REG.order(ctx, b) };
        if (a === "plan" && b === "pay" && REG.pay) return { key: "plan/pay", tab: "home", flow: true, make: () => REG.pay(ctx) };
        if (a === "plan" && REG.plan) return { key: "plan", tab: "home", flow: true, make: () => REG.plan(ctx) };
        // Accounts pass: the Club needs a membership number; a free account sees the offer
        if (a === "club" && S.isFree()) return { key: "club", tab: "profile", make: () => ({ redirect: "#/app/offer" }) };
        if (a === "club" && REG.club) return { key: "club", tab: "profile", slide: true, make: () => REG.club(ctx) };
        if (a === "offer" && REG.offer) return { key: `offer/${b || ""}`, tab: "pass", flow: true, make: () => REG.offer(ctx, b || null) };
        if (a === "rewards") return { key: "rewards", tab: "home", make: () => ({ redirect: "#/app/club" }) };
        if (a === "gift" && REG.gift) return { key: "gift", tab: "home", flow: true, make: () => REG.gift(ctx) };
        if (a === "welcome" && b === "card" && REG.issued) return { key: "welcome/card", tab: "home", flow: true, make: () => REG.issued(ctx) };
        if (a === "welcome" && REG.welcome) return { key: "welcome", tab: "home", flow: true, make: () => REG.welcome(ctx) };
        const tab = tabFromPath(path);
        return { key: tab, tab, make: SCREENS[tab] || SCREENS.home };
      }

      let detail = { key: null, cleanup: null, on: {} }; // the detail sheet's screen, if open
      let basePath = null;    // the last screen drawn in the view that a sheet can sit over
      let routeClosing = false;
      const runCleanup = (c) => { if (typeof c === "function") c(); };

      /** Close the detail sheet because the route moved on (not a swipe: that navigates back). */
      function closeDetail() {
        runCleanup(detail.cleanup);
        detail = { key: null, cleanup: null, on: {} };
        if (detailSheet.dataset.open === "true") { routeClosing = true; ui.closeSheet(detailSheet); routeClosing = false; }
      }

      function show(path, { force = false } = {}) {
        const p = Array.isArray(path) ? path : [path];
        const r = resolve(p);
        const current = detail.key || active.key;
        if (current === r.key && !force) return;
        if (r.sheet && detail.key !== r.key) runCleanup(detail.cleanup), (detail = { key: null, cleanup: null, on: {} });
        const screen = r.make();
        if (screen.redirect) { history.replaceState(null, "", LCC.sync ? LCC.sync.withRoom(screen.redirect) : screen.redirect); LCC.router.render(); return; }
        let forward = false, backward = false;
        if (current !== r.key) {
          if (replacing && trail.length) trail[trail.length - 1] = r.key;
          else if (trail[trail.length - 2] === r.key) { trail.pop(); backward = true; }
          else { trail.push(r.key); forward = true; }
        }
        replacing = false;
        ui.closeSheet($("#cafe-sheet", el));
        ui.closeSheet($("#photo-sheet", el));
        if (r.sheet) {
          // The screen under the sheet: whatever was showing, unless that was a focused flow (or nothing yet)
          if (!active.key || active.flow) {
            const base = basePath || (r.tab === "circles" ? ["gatherings"] : r.tab === "home" ? [] : [r.tab]);
            const br = resolve(base);
            const bs = br.make();
            if (!bs.redirect) renderView(br, bs, base, false);
          }
          detailView.innerHTML = `<div class="enter">${screen.html}</div>`;
          detailView.scrollTop = 0;
          if (detailSheet.dataset.open !== "true") {
            ui.openSheet(detailSheet, { onClose: () => {
              if (routeClosing) return;
              // Swipe down, the scrim, Escape or the close button: step back to the screen underneath
              runCleanup(detail.cleanup);
              detail = { key: null, cleanup: null, on: {} };
              back(`#/app${basePath && basePath[0] !== "home" ? `/${basePath.join("/")}` : ""}`);
            } });
          }
          detail = { key: r.key, cleanup: screen.mount ? screen.mount() : null, on: screen.on || {} };
          return;
        }
        closeDetail();
        if (active.key === r.key && !force) return; // the sheet closed onto the screen that was under it
        renderView(r, screen, p, forward, backward);
      }

      // Tab roots: a tab's own screen. Anything else in the view is a page pushed on top of one.
      const TAB_ROOTS = new Set(["home", "tickets", "pass", "profile"]);
      const pushed = (r) => !!(r.slide || r.flow || !TAB_ROOTS.has(r.key));
      const scrollMemo = {}; // screen key -> scrollTop, so tabs (and pages you come back to) keep their place

      function renderView(r, screen, p, forward, backward = false) {
        if (active.key) scrollMemo[active.key] = view.scrollTop;
        const leaving = active;
        runCleanup(active.cleanup);
        $$("[data-tab]", el).forEach((btn) => {
          const on = btn.dataset.tab === r.tab;
          btn.setAttribute("aria-selected", on);
          btn.tabIndex = on ? 0 : -1;
        });
        // Plan and payment are a focused flow: no tab bar
        $(".phone__screen", el).classList.toggle("is-flow", !!r.flow);
        // The pass is the moment at the counter: a black screen (BRAND.md)
        // (a free account's Pass tab is the offer, on Paper)
        const passDark = r.tab === "pass" && !r.flow && !S.isFree();
        $(".phone__screen", el).classList.toggle("theme-dark", passDark);
        // Three Pours: the Pass is the member card's colour (Ink; #0C100D in Matcha)
        $(".phone__screen", el).classList.toggle("is-pass", passDark);
        // Explore pass: Explore is white, and from 744px wide it drops the phone frame (explore.css)
        $(".stage", el).classList.toggle("is-explore", r.key === "home");
        view.setAttribute("aria-labelledby", `tab-${r.tab}`);
        // Pushed pages (profile pages, the Club, Cafés, a Circle, focused flows) slide in from the
        // right; Back slides the page off to the right over the one underneath (300ms, transform only)
        const motion = !ui.reducedMotion();
        const slide = pushed(r) && forward && motion && !!view.firstElementChild; // not on a cold load
        const slideOut = backward && leaving.pushed && motion;
        $$(".app-ghost", el).forEach((g) => g.remove());
        const prev = view.firstElementChild;
        if ((slide || slideOut) && prev) {
          const ghost = document.createElement("div");
          ghost.className = `app-ghost${slideOut ? " is-leaving" : ""}`;
          ghost.setAttribute("aria-hidden", "true");
          ghost.inert = true;
          ghost.style.top = `${view.offsetTop}px`;
          ghost.style.height = `${view.clientHeight}px`;
          prev.style.transform = `translateY(${-view.scrollTop}px)`;
          ghost.appendChild(prev);
          view.before(ghost);
          setTimeout(() => ghost.remove(), 320);
        }
        view.innerHTML = `<div class="enter${slide ? " slide-in" : ""}${slideOut ? " slide-under" : ""}">${screen.html}</div>`;
        view.scrollTop = 0;
        if (!r.flow) basePath = p;
        const mounted = screen.mount ? screen.mount() : null;
        const titled = largeTitle();
        active = { key: r.key, tab: r.tab, flow: !!r.flow, pushed: pushed(r), cleanup: () => { runCleanup(mounted); runCleanup(titled); }, on: screen.on || {} };
        // Back, or a tab you return to: the place you left it (a page opened fresh starts at the top)
        const keep = scrollMemo[r.key];
        if (keep && (backward || TAB_ROOTS.has(r.key))) { view.scrollTop = keep; requestAnimationFrame(() => { if (active.key === r.key) view.scrollTop = keep; }); }
      }

      /** Large title: the screen's h1 sits left under a slim bar; once it scrolls
          away, the bar shows it small (iOS). Screens that run their own bar
          ([data-screen-bar]) keep it. */
      function largeTitle() {
        const root = view.firstElementChild;
        const h1 = root && root.querySelector("h1");
        if (!h1 || root.querySelector("[data-screen-bar]")) return null;
        let bar = root.querySelector(".screen-bar") || root.querySelector(".app-top");
        if (!bar) {
          bar = document.createElement("div");
          bar.className = "screen-bar screen-bar--root";
          root.prepend(bar);
        }
        let t = bar.querySelector(".screen-bar__title");
        if (!t) { t = document.createElement("span"); t.className = "screen-bar__title"; t.setAttribute("aria-hidden", "true"); bar.append(t); }
        t.textContent = h1.textContent.trim();
        bar.classList.add("has-title");
        const onScroll = () => bar.classList.toggle("is-titled", h1.getBoundingClientRect().bottom < bar.getBoundingClientRect().bottom);
        view.addEventListener("scroll", onScroll, { passive: true });
        return () => view.removeEventListener("scroll", onScroll);
      }

      /** Navigate inside the app. replace: swap the history entry (after payment, redirects). */
      function go(hash, { replace = false } = {}) {
        const to = LCC.sync ? LCC.sync.withRoom(hash) : hash; // keep the sync room in the URL
        if (replace) { replacing = true; history.replaceState(null, "", to); LCC.router.render(); }
        else location.hash = to;
      }
      /** Back button: step back if we got here inside the app, otherwise go to the fallback. */
      function back(fallback) {
        if (trail.length > 1) history.back();
        else go(fallback, { replace: true });
      }
      const ctx = { el, view, go, back, member, openCafe: (id) => openCafe(id), toast: ui.toast, rerender: () => show(LCC.router.parse().path, { force: true }) };
      // Details draw into the sheet: the same helpers, a different view (Calm-down pass)
      const sctx = { ...ctx, view: detailView, inSheet: true };

      /* ---------------- Café sheet ---------------- */
      function openCafe(cafeId) {
        const c = S.cafe(cafeId);
        const open = S.openState(c);
        const usual = S.usualStatus(c, USUAL_HOUR).status;
        const brand = S.brandOf(cafeId);
        const facts = html`<div>${ui.statusPill(c.id)}</div>
          <div class="cafe-sheet__facts">
            <span>${icon("clock")} ${c.hours.label} · ${open.open ? "open now" : "closed now"}</span>
            <span>${ui.cupIcon(usual, { size: 18, cls: "" })} Usually ${fmt.statusLabel(usual).toLowerCase()} at 6 pm</span>
          </div>`;
        const foot = html`<button type="button" class="btn btn--primary btn--block" data-start-order="${c.id}">Order for pickup</button>`;
        const sheet = $("#cafe-sheet", el);
        if (brand) {
          const cover = S.band(S.bandAt(undefined, brand.id)).maxPrice;
          sheet.innerHTML = ui.sheetPanel({
            id: "cafe-sheet-title", title: brand.name, cls: "cafe-sheet",
            subtitle: `${c.branch} · ${c.distanceKm} km · one of ${S.branches(brand.id).length} branches`,
            body: html`${facts}
              <p class="t-small t-muted">Your cups cover drinks up to ${fmt.rs(cover)}, at any ${brand.name} branch.</p>
              <div class="mlist">
                ${ui.menuRow({ label: "Menu and branches", href: `#/app/cafes/${brand.id}` })}
                ${ui.menuRow({ label: "Directions", attrs: { "data-directions": c.id }, chevron: false })}
              </div>`,
            foot,
          }).s;
          ui.openSheet(sheet);
          return;
        }
        sheet.innerHTML = ui.sheetPanel({
          id: "cafe-sheet-title", title: c.name, cls: "cafe-sheet",
          subtitle: `${S.area(c.area).name} · ${c.distanceKm} km · Latte ${fmt.rs(c.price)}`,
          body: html`${facts}
            <p class="t-small t-muted">${c.blurb}</p>
            <section aria-labelledby="cs-sig-h">
              <h3 class="eyebrow" id="cs-sig-h">Signature drinks</h3>
              <ul role="list">
                ${c.drinks.map((d) => html`<li class="row"><div class="row__main"><div class="row__title">${d.name}</div></div><span class="row__trail">${fmt.cups(d.credits)}</span></li>`)}
              </ul>
            </section>
            <div class="mlist">
              ${ui.menuRow({ label: `More about ${c.name}`, href: `#/app/cafes/${c.id}` })}
              ${ui.menuRow({ label: "Directions", attrs: { "data-directions": c.id }, chevron: false })}
            </div>`,
          foot,
        }).s;
        ui.openSheet(sheet);
      }

      /* ---------------- Screens ---------------- */
      const SCREENS = {
        home: () => REG.explore(ctx), // Explore pass: Explore replaces Home (the old Home: #/app/home)
        pass: () => (S.isFree() ? freePassScreen() : passScreen()), // Accounts pass: no QR without the Pass
      };

      /* Home ------------------------------------------------------------ */
      // One calm, centred block: the seat ring, cups left, renewal, and
      // "Order for pickup" (plan and gift are quieter links under it). An
      // open pickup order sits above the ring, which shrinks to make room.
      // Recent activity lives in My cups; plan details and help in the profile page.
      function homeScreen() {
        // Home on one phone screen (Cleaner layout pass): greeting and number,
        // one Coming up card, one offer line, one Circle row, See all gatherings.
        // The ring and any open pickup live on the Pass tab now.
        const m = member();
        const paint = () => { const n = $("[data-home-body]", view); if (n && !n.contains(document.activeElement)) n.innerHTML = homeBodyHtml().s; };
        return {
          html: html`
            <div class="app-screen home">
              <div class="app-top">
                <div class="app-brand">${ui.logo("mark")}</div>
                ${profileButton()}
              </div>
              <div class="home__hello">
                <h1 class="t-title home__greet${`Salaam, ${m.firstName}`.length > 20 ? " is-long" : ""}">Salaam, ${m.firstName}</h1>
                ${m.memberNo != null ? html`<p class="t-small t-muted num">${fmt.lcc(m.memberNo)}</p>` : ""}
              </div>
              <div class="home__body" data-home-body>${homeBodyHtml()}</div>
            </div>`.s,
          mount() { return () => {}; },
          on: { ledger: paint, member: paint, plan: paint, brand: paint, circle: paint, round: paint, snapshot: paint },
        };
      }

      const featuredBrand = () => Object.values(store.getState().brands).find((b) => b.featured && (b.gatherings || []).length) || null;
      /** The member's next booked seat, else the next gathering (the featured café's first). */
      function nextUp() {
        const mine = S.ticketsOf().find((x) => !x.gathering.past);
        if (mine) return { g: mine.gathering, ticket: mine.ticket };
        const b = featuredBrand();
        const g = S.brandGatherings(b ? { brandId: b.id } : {})[0] || S.brandGatherings()[0];
        return g ? { g, ticket: null } : null;
      }
      function comingUpHtml() {
        const up = nextUp();
        if (!up) return html`<div class="card home-up"><p class="t-body">New gatherings are announced here first.</p></div>`;
        const { g, ticket } = up;
        const G = LCC.appGatherings;
        return html`<section class="card home-up" aria-labelledby="hu-title">
          <p class="eyebrow">${ticket ? "Your next gathering" : "Coming up"}</p>
          <h2 class="home-up__title" id="hu-title">${g.title}</h2>
          <p class="t-small t-muted">${G ? G.branchName(g) : g.place}</p>
          <p class="t-small num">${G ? G.when(g) : fmt.time(g.at)}${ticket ? "" : ` · ${g.left} seats left`}</p>
          ${ticket
            ? html`<a class="btn btn--primary btn--block" href="#/app/tickets/${ticket.id}">View ticket</a>`
            : html`<a class="btn btn--primary btn--block" href="#/app/gatherings/${g.id}">Book a seat</a>`}
        </section>`;
      }
      /** One line: "Extraction Coffee · 20% off coffee today", then Show pass. */
      function offerRowHtml() {
        const mm = member();
        let line, href = "#/app/pass", link = "Show pass";
        if (!mm.plan) { line = "No plan yet"; href = "#/app/plan"; link = "Choose a plan"; }
        else if (S.isPass()) {
          const b = featuredBrand();
          const o = S.memberOffer(b ? b.id : "drip");
          const used = S.passToday().used;
          line = html`<span class="home-row__name">${b ? b.name : "Partner cafés"}</span><span class="t-small t-muted">${o.short}${used ? " · back tomorrow" : o.hoursText === "all day" ? " today" : `, ${o.hoursText}`}</span>`;
        } else {
          const bal = S.balance();
          line = html`<span class="home-row__name">${S.planLabel(mm)}</span><span class="t-small t-muted num">${fmt.cups(Math.max(0, bal.left))} left</span>`;
        }
        return html`<a class="home-row" href="${href}">
          <span class="home-row__icon" aria-hidden="true">${icon(mm.plan ? "qr" : "card", { size: 20 })}</span>
          <span class="home-row__text">${line}</span>
          <span class="home-row__link">${link}</span>
        </a>`;
      }
      function circleRowHtml() {
        const c = S.circlesOf()[0];
        if (!c) return html`<a class="home-row" href="#/app/gatherings"><span class="home-row__icon" aria-hidden="true">${icon("users", { size: 20 })}</span><span class="home-row__text">Start a Circle with friends</span><span class="home-row__link">Open</span></a>`;
        const line = LCC.appCircles?.lineOf ? LCC.appCircles.lineOf(c).text : "";
        return html`<a class="home-row" href="#/app/circles/${c.id}">
          <span class="home-row__icon" aria-hidden="true">${icon("users", { size: 20 })}</span>
          <span class="home-row__text"><span class="home-row__name">${c.name}</span><span class="t-small t-muted num">${line}</span></span>
          <span class="home-row__chev" aria-hidden="true">${icon("chevronRight", { size: 20 })}</span>
        </a>`;
      }
      function homeBodyHtml() {
        return html`${comingUpHtml()}
          <div class="home-rows">
            ${offerRowHtml()}
            ${circleRowHtml()}
          </div>
          <a class="btn btn--quiet home__all" href="#/app/gatherings">See all gatherings</a>`;
      }

      /** Under the ring: "Double Shot · 11 cups left · any branch" on a brand plan. */
      const homeLine = () => S.brandBalanceLine() || (member().plan ? S.planLabel(member()) : "No plan yet");

      /** "Renews on 2 Dec" (Pass), "Use by 4 Jan" (packs). */
      const renewLine = () => S.planDateLine(member());

      /** The Home ring: ui.seatRing, one seat per cup.
          Cup packs: a filled seat per cup left, an outlined one per cup used
          (the pack's size, up to 30); the number is cups left. Pass: one
          seat per member coffee this pass month (at least 15 places). No
          savings figures.                                                  */
      const SEATS_MAX = 30;
      function ringSpec() {
        if (S.isPass()) {
          // Member coffees this pass month, one seat each (no savings figures: menu prices may not match the counter)
          const n = S.passMonth().coffees;
          const total = Math.min(SEATS_MAX, Math.max(15, n));
          return { kind: "pass", total, filled: Math.min(total, n), num: n, cap: "this month", label: `${n} member ${n === 1 ? "coffee" : "coffees"} this month` };
        }
        const b = S.balance();
        const left = Math.max(0, b.left);
        const total = Math.min(SEATS_MAX, Math.max(left, b.total || 0));
        return { kind: "cups", total, filled: Math.min(total, left), num: left, cap: left === 1 ? "cup left" : "cups left", label: `${left} of ${fmt.cups(b.total)} left` };
      }
      const seatsHtml = (r, stagger) => ui.seatRing({ total: r.total, filled: r.filled, size: 248, stagger });
      function ringHtml() {
        const r = ringSpec();
        const seats = html`<div class="ring__seats" data-seats data-key="${r.total}/${r.filled}">${seatsHtml(r, true)}</div>`;
        return html`<div class="ring ring--home" data-ring data-kind="${r.kind}" data-digits="${String(r.num).length}" role="img" aria-label="${r.label}">
          ${seats}
          <div class="ring__center" aria-hidden="true"><span class="ring__face ring__face--front"><span class="ring__num" data-ring-num data-value="0">0</span><span class="ring__cap" data-ring-cap>${r.cap}</span></span></div>
        </div>`;
      }

      /** Lines under the ring. Pass: today's member coffee, the plain offer
          and the renewal. No savings figures. */
      function homeLinesHtml() {
        const m = member();
        if (S.isPass()) {
          const t = S.passToday();
          return html`
            <p class="t-body num" data-home-line>${t.limit > 1 ? `Today: ${t.limit} member coffees · ${t.left} left` : `Today’s member coffee: ${t.used ? "used, back tomorrow" : "available"}`}</p>
            <p class="t-small t-muted num">${S.passTier().name} · ${LCC.passCopy ? LCC.passCopy.perDay(S.passTier()) : ""}. ${renewLine()}.</p>`;
        }
        return html`
          <p class="t-body" data-home-line>${homeLine()}</p>
          <p class="t-small t-muted" data-renew-line>${renewLine()}</p>
          ${m.plan ? LCC.bandsGuide.link() : ""}`;
      }
      function paintHomeLines() {
        const box = $("[data-home-lines]", view);
        if (box) box.innerHTML = homeLinesHtml().s;
      }

      /* What your cup covers ---------------------------------------------
         One quiet sheet, opened from any [data-bands-guide]: each band with
         a few typical drinks, the member's own band marked.            */
      function bandsSheetHtml() {
        const bands = store.getState().bands;
        const mine = member().plan ? S.bandAt() : null;
        const at = bands.findIndex((b) => b.id === mine);
        return ui.sheetPanel({
          id: "bands-title", title: "What your cup covers", cls: "bands-sheet",
          subtitle: `Every drink sits in a band by its menu price.${at >= 0 ? ` Your plan covers ${S.coversLabel(mine)}.` : ""}`,
          body: html`<ol class="bands" role="list">
              ${bands.map((b, i) => html`<li class="bands__item${at >= i ? " is-covered" : ""}">
                <div class="bands__head">
                  <span class="bands__name">${b.label}</span>
                  <span class="t-small t-faint num">up to ${fmt.rs(b.maxPrice)}</span>
                  ${at >= i ? html`<span class="badge">In your plan</span>` : ""}
                </div>
                ${b.line ? html`<p class="t-small t-muted">${b.line}</p>` : ""}
                ${b.examples?.length ? html`<p class="t-small bands__eg">${b.examples.join(" · ")}</p>` : ""}
              </li>`)}
            </ol>
            <p class="t-small t-faint">Above your band, use a cup and pay the difference at the counter. Prices vary by café, so the menu in the app shows each drink’s band.</p>`,
        });
      }
      function openBands(btn) {
        const sh = $("#bands-sheet", el);
        btn?.focus();
        sh.innerHTML = bandsSheetHtml().s;
        ui.openSheet(sh);
      }

      /* Profile (#/app/profile) ------------------------------------------
         A full page that slides in from the right over the screen (the tab
         bar stays). Hero (avatar, name in Juliett, number and level),
         then three groups: Membership, Settings, Support. Sub-pages are
         their own routes (#/app/profile/plan …) in the same card style. */
      function profileButton() {
        return html`<a class="icon-btn profile-btn" href="#/app/profile" aria-label="Profile and account">${icon("user")}</a>`;
      }

      const WHATSAPP = "https://wa.me/923100008242";
      // Profile's version line (press and hold it for the Demo menu, App feel pass)
      const APP_VERSION = "0.28";
      function planLines(m) {
        const plan = S.memberPlan(m);
        if (!m.plan) return null;
        const quote = S.quote(m.plan);
        const T = plan.type === "pass" ? S.passTier(m) : null;
        const what = plan.type === "pass" ? `Each café’s member offer on ${T.dailyLimit === 1 ? "one coffee" : `${T.dailyLimit} coffees`} a day`
          : plan.type === "brand" ? "Cups for any branch"
          : plan.type === "explorer" ? `${fmt.cups(plan.cups)}, any partner café`
          : `${fmt.cups(plan.cups)} this month at your cafés`;
        return {
          name: S.planLabel(m),
          what,
          price: quote ? `${fmt.rs(quote.price)}${plan.type === "explorer" ? "" : " a month"}` : "",
          date: S.planDateLine(m),
          short: S.planDateLine(m).replace(/^Renews on/, "renews").replace(/^Use by/, "use by"),
          paid: m.payment ? `${m.payment.method} ending ${m.payment.last4}` : "",
        };
      }
      const LOOK = { coffee: "Coffee", matcha: "Matcha", light: "Light", dark: "Dark", auto: "Auto" };
      const lookValue = () => `${LOOK[LCC.theme.flavour()]} · ${LOOK[LCC.theme.mode()]}`;
      function lastCupLine() {
        const r = S.activity(undefined, ["redeem", "pass-sale"])[0];
        return r ? `${S.entryDrinkName(r)} at ${S.placeName(r.cafeId)} · ${fmt.ago(r.at)}` : "None yet";
      }
      function pickupsLine() {
        const o = LCC.appOrder?.visible()[0];
        return o ? LCC.appOrder.statusLine(o) : "None right now";
      }
      function profileLines() {
        const p = planLines(member());
        return { plan: p ? `${p.name} · ${p.short}` : "No plan yet", cups: lastCupLine(), pickups: pickupsLine(), look: lookValue() };
      }
      // A group's label is left out when it would repeat the page title (label null)
      const group = (id, label, rows) => html`<section class="pgroup" ${label ? raw(`aria-labelledby="pg-${id}"`) : raw(`aria-label="${id}"`)}>
          ${label ? html`<h2 class="eyebrow pgroup__label" id="pg-${id}">${label}</h2>` : ""}
          <div class="pcard">${rows}</div>
        </section>`;

      function profileHeroHtml(m) {
        const last = (m.lastName || "").trim();
        const area = S.area(m.area)?.name;
        const line = m.memberNo == null ? m.phone : [fmt.lcc(m.memberNo), area].filter(Boolean).join(" · ");
        return html`<header class="tpf-head phero" data-phero>
          <div class="tpf-who">
            <h1 class="tpf-name phero__name">${last ? html`${m.firstName}<br>${last}` : S.fullName(m)}</h1>
            <p class="tpf-line num">${line}</p>
          </div>
          <button type="button" class="tpf-avatar phero__avatar" data-photo-menu aria-haspopup="dialog" aria-label="${m.photo ? "Change or remove your photo" : "Add a photo"}">
            ${ui.avatar(m, { size: 80, cls: "tpf-av" })}
          </button>
        </header>`;
      }

      /* Profile calendar: this month's member coffees from the ledger, one
         day each (Plus days can hold two); tapping a day shows the café and
         the drink. */
      let calDay = null; // the chosen day of this month (survives a repaint)
      function monthCups() {
        const now = new Date();
        const from = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        const to = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
        const byDay = {};
        S.memberCoffees(member().id, from, to).forEach((e) => { const d = new Date(e.at).getDate(); (byDay[d] = byDay[d] || []).push(e); });
        return { now, byDay };
      }
      function cupDayHtml(list, d, now) {
        if (!list) return html`<span class="tpf-day__what">No coffee on this day</span>`;
        const when = new Date(now.getFullYear(), now.getMonth(), d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
        return html`<span class="tpf-day__what">${list.map((e) => `${S.placeName(e.cafeId)}, ${S.entryDrinkName(e).toLowerCase()}`).join(" · ")}</span>
          <span class="tpf-day__when">${when}</span>`;
      }
      function calendarHtml() {
        const { now, byDay } = monthCups();
        const days = Object.keys(byDay).map(Number);
        if (!byDay[calDay]) calDay = days.length ? Math.max(...days) : null;
        const count = Object.values(byDay).reduce((n, l) => n + l.length, 0);
        const cups = Object.fromEntries(Object.entries(byDay).map(([d, l]) => [d, l.length]));
        const month = now.toLocaleDateString("en-GB", { month: "long" });
        return html`<section class="tpf-sec" aria-labelledby="tpf-month" data-tpf-cal>
          <div class="tpf-sec__head"><h2 class="tpf-h2" id="tpf-month">Your ${month}</h2><span class="tpf-count num">${count === 1 ? "1 coffee" : `${count} coffees`}</span></div>
          ${ui.cupMonth({ cups, interactive: true, selected: calDay, cls: "tpf-cal" })}
          <div class="tpf-day" aria-live="polite" data-tpf-day>${calDay ? cupDayHtml(byDay[calDay], calDay, now) : html`<span class="tpf-day__when">Your coffees this month will show here.</span>`}</div>
        </section>`;
      }
      function yourCafesHtml() {
        const { byDay } = monthCups();
        const n = {};
        Object.values(byDay).flat().forEach((e) => { const v = S.venueOf(e.cafeId); n[v] = (n[v] || 0) + 1; });
        const top = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 3);
        return html`<section class="tpf-sec" aria-labelledby="tpf-cafes" data-tpf-cafes>
          <h2 class="tpf-h2" id="tpf-cafes">Your cafés</h2>
          ${top.length ? html`<ul class="tpf-cafes" role="list">${top.map(([id, c]) => html`<li><span class="tpf-cafes__n num">${c}</span><span class="tpf-cafes__name">${S.venueName(id)}</span></li>`)}</ul>`
            : html`<p class="tp-meta">No coffees yet this month.</p>`}
        </section>`;
      }
      /** A settings row: icon, title, a line, chevron (the whole row the target). */
      const srow = ({ ic, title, line = "", href, key = "", attrs = "", external = false }) => html`<a class="tp-row tpf-row" href="${href}" ${external ? raw('target="_blank" rel="noopener"') : ""} ${raw(attrs)}>
          <span class="tpf-row__ic" aria-hidden="true">${icon(ic, { size: 20 })}</span>
          <span class="tp-row__main"><span class="tp-row__title">${title}</span>${line || key ? html`<span class="tp-row__line num" ${key ? raw(`data-mrow-line="${key}"`) : ""}>${line}</span>` : ""}</span>
          <span class="tp-row__chev" aria-hidden="true">${icon(external ? "external" : "chevronRight", { size: 20 })}</span>${external ? html`<span class="sr-only"> (opens in a new tab)</span>` : ""}
        </a>`;
      function planRowTitle(m) {
        const p = planLines(m);
        if (!p) return { title: "Your plan", line: "No plan yet" };
        const name = p.name.replace(/^Three Pours\s+/, ""); // "Pass" inside the app
        const d = m.renewsAt ? fmt.longDate(m.renewsAt) : p.date.replace(/^(Renews on|Use by) /, "");
        return { title: p.date.startsWith("Use") ? `${name}, use by ${d}` : `${name} renews ${d}`, line: [p.price, p.paid].filter(Boolean).join(", ") };
      }

      function profileMainHtml() {
        const m = member();
        const L = profileLines();
        // Accounts pass: a free account has "Your plan: Free" with Get the Pass, no calendar and no Club (it needs a number)
        const free = S.isFree(m);
        const pr = planRowTitle(m);
        return html`
          ${profileHeroHtml(m)}
          ${free ? "" : calendarHtml()}
          ${free ? "" : yourCafesHtml()}
          <section class="tpf-sec" aria-labelledby="tpf-settings">
            <h2 class="tpf-h2" id="tpf-settings">${free ? "Your account" : "Pass and settings"}</h2>
            <div class="tp-list">
              ${free ? srow({ ic: "qr", title: "Your plan: Free", line: "Get the Pass", href: "#/app/offer" })
                : srow({ ic: "calendar", title: pr.title, line: pr.line, href: "#/app/profile/plan", key: "planline" })}
              ${srow({ ic: "book", title: "Receipts and history", line: "My cups · Download as a PDF", href: "#/app/cups" })}
              ${srow({ ic: "cup", title: "Pickup orders", line: L.pickups, key: "pickups", href: "#/app/profile/pickups" })}
              ${free ? "" : srow({ ic: "award", title: "Club", line: `${fmt.num(S.beans().balance)} Beans · passport, perks, invites`, href: "#/app/club" })}
              ${srow({ ic: "sun", title: "Appearance", line: L.look, key: "look", href: "#/app/profile/look", attrs: "data-look-row" })}
              ${srow({ ic: "user", title: "Privacy", line: "What your Circles see", href: "#/app/profile/privacy" })}
            </div>
          </section>
          <section class="tpf-sec" aria-labelledby="tpf-around">
            <h2 class="tpf-h2" id="tpf-around">Around Lahore</h2>
            <div class="tp-list">
              ${srow({ ic: "map", title: "Cafés", line: "Every partner café, on a list and a map", href: "#/app/cafes" })}
              ${srow({ ic: "users", title: "Circles", line: "Your coffee groups and their rounds", href: "#/app/circles" })}
            </div>
          </section>
          <section class="tpf-sec" aria-labelledby="tpf-help">
            <h2 class="tpf-h2" id="tpf-help">Help</h2>
            <div class="tp-list">
              ${srow({ ic: "info", title: "Help", line: "Your Pass, plans and cups", href: "#/app/profile/help" })}
              ${srow({ ic: "share", title: "Message us on WhatsApp", href: WHATSAPP, external: true })}
            </div>
          </section>
          <p class="tpf-version num" data-version-line>Three Pours ${APP_VERSION}</p>`;
      }

      const SUB_TITLES = { plan: "Plan", pickups: "Pickup orders", privacy: "Privacy", look: "Appearance", help: "Help" };
      function profileSubBody(page) {
        const m = member();
        return {
          plan: () => {
            const p = planLines(m);
            return p
              ? html`${group("plan", null, html`
                    <div class="pcard__block">
                      <p class="pcard__name">${p.name}</p>
                      <p class="t-small t-muted">${p.what}</p>
                    </div>
                    ${p.price ? ui.menuRow({ label: "Price", value: p.price, chevron: false, cls: "mrow--static" }) : ""}
                    ${ui.menuRow({ label: p.date.startsWith("Use") ? "Use by" : "Renews", value: p.date.replace(/^(Renews on|Use by) /, ""), chevron: false, cls: "mrow--static" })}
                    ${p.paid ? ui.menuRow({ label: "Paid with", value: p.paid, chevron: false, cls: "mrow--static" }) : ""}`)}
                  <button type="button" class="btn btn--primary btn--block" data-start-plan>Change plan</button>`
              : html`<div class="pcard"><div class="pcard__block"><p class="t-body t-muted">No plan yet. Pick Three Pours Pass or a cup pack to start.</p></div></div>
                  <button type="button" class="btn btn--primary btn--block" data-start-plan>Choose a plan</button>`;
          },
          pickups: () => html`<div class="pstack" data-profile-pickups>${LCC.appOrder ? LCC.appOrder.drawerHtml() : ""}</div>
            <button type="button" class="btn btn--primary btn--block" data-start-order>Order for pickup</button>`,
          privacy: () => html`<div class="pcard" data-privacy-box>${privacyHtml()}</div>`,
          look: () => html`<div class="pcard">
              <div class="pcard__block plook">
                <p class="plook__label">Colour</p>
                ${ui.segmented({ name: "flavour", label: "Colour", value: LCC.theme.flavour(), options: [{ value: "coffee", label: "Coffee" }, { value: "matcha", label: "Matcha" }] })}
              </div>
              <div class="pcard__block plook">
                <p class="plook__label">Light or dark</p>
                ${ui.segmented({ name: "mode", label: "Light or dark", value: LCC.theme.mode(), options: [{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "auto", label: "Auto" }] })}
              </div>
            </div>`,
          help: () => html`<div class="pcard phelp">
              ${ui.disclosure({ id: "help-pass", label: "How do I use my pass?", body: html`<p class="t-small t-muted">Show your pass at the counter. On Three Pours Pass it’s one QR with your membership number; on a cup pack, the QR or your 6-digit code.</p>` })}
              ${ui.disclosure({ id: "help-plan", label: "What does Three Pours Pass give me?", body: html`<p class="t-small t-muted">The café’s own member offer on one coffee a day, at any partner café. Each café sets its offer; you see it on the café’s page. The barista takes it off at the till.</p>` })}
              ${ui.disclosure({ id: "help-pack", label: "How long do pack cups last?", body: html`<p class="t-small t-muted num">Pack cups last ${S.planConfig().packDays} days from the day you buy the pack.</p>` })}
            </div>
            <div class="pcard">${ui.menuRow({ label: "Message us on WhatsApp", href: WHATSAPP, external: true })}</div>`,
        }[page];
      }

      function profileScreen(page) {
        if (page && !SUB_TITLES[page]) return { redirect: "#/app/profile" };
        const box = () => $("[data-profile]", view);
        function paint(pages = []) {
          const root = box();
          if (!root) return;
          if (!page) {
            const L = profileLines();
            Object.entries(L).forEach(([k, v]) => { const n = $(`[data-mrow-line="${k}"]`, root); if (n) n.textContent = v; });
            const pl = $('[data-mrow-line="planline"]', root); if (pl) pl.textContent = planRowTitle(member()).line;
            // The calendar and Your cafés follow the ledger (a cup at the counter shows at once)
            if (pages.includes("plan")) {
              const cal = $("[data-tpf-cal]", root);
              if (cal && !cal.contains(document.activeElement)) cal.outerHTML = calendarHtml().s;
              const cf = $("[data-tpf-cafes]", root); if (cf) cf.outerHTML = yourCafesHtml().s;
            }
            const hero = $("[data-phero]", root);
            if (hero && pages.includes("profile")) {
              const focus = hero.contains(document.activeElement);
              hero.outerHTML = profileHeroHtml(member()).s;
              if (focus) $("[data-photo-menu]", root)?.focus({ preventScroll: true });
            }
            return;
          }
          if (page === "pickups" && pages.includes("pickups")) { const p = $("[data-profile-pickups]", root); if (p && LCC.appOrder) p.innerHTML = LCC.appOrder.drawerHtml().s; }
          if (page === "plan" && pages.includes("plan")) { const b = $("[data-profile-body]", root); if (b && !b.contains(document.activeElement)) b.innerHTML = profileSubBody("plan")().s; }
        }
        const body = page ? profileSubBody(page) : null;
        return {
          html: html`<div class="profile${page ? " profile--sub" : " tpf"}" data-profile ${page ? "" : raw("data-screen-bar")}>
              ${page ? html`<div class="screen-bar">
                <button type="button" class="icon-btn" data-back="#/app/profile" aria-label="Back">${icon("arrowLeft")}</button>
              </div>` : ""}
              <div class="app-screen profile__body">
                ${page ? html`<h1 class="t-title profile__title" tabindex="-1" data-focus-title>${SUB_TITLES[page]}</h1>
                  <div class="pstack" data-profile-body>${body()}</div>` : profileMainHtml()}
              </div>
            </div>`.s,
          mount() {
            const t = () => { const h = $("[data-focus-title]", view); if (h && document.activeElement !== h) h.focus({ preventScroll: true }); };
            requestAnimationFrame(t);
            const timer = setTimeout(t, 60); // no frame comes in a background tab
            // The calendar: a coffee day shows its café and drink
            const onCal = (e) => {
              const b = e.target.closest("[data-cup-day]");
              if (!b || !box()) return;
              calDay = Number(b.dataset.cupDay.slice(8));
              $$("[data-cup-day]", box()).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
              const { now, byDay } = monthCups();
              const d = $("[data-tpf-day]", box()); if (d) d.innerHTML = cupDayHtml(byDay[calDay], calDay, now).s;
            };
            view.addEventListener("click", onCal);
            // App feel pass: press and hold the version line (700ms) for the Prototype bar and its Demo menu
            let hold = null, x0 = 0, y0 = 0;
            const cancel = () => { clearTimeout(hold); hold = null; };
            const onDown = (e) => {
              if (!e.target.closest("[data-version-line]")) return;
              x0 = e.clientX; y0 = e.clientY;
              cancel();
              hold = setTimeout(() => {
                hold = null;
                // The finger lifting after a hold can send a click: keep it from closing the menu just opened
                // (the bar appearing moves the page, so that click can land anywhere; only for half a second)
                const swallow = (ev) => { if (!ev.target.closest?.("#proto-bar")) { ev.stopPropagation(); ev.preventDefault(); } };
                document.addEventListener("click", swallow, true);
                setTimeout(() => document.removeEventListener("click", swallow, true), 500);
                if (!LCC.protoBar?.toggle()) ui.toast("Prototype bar hidden.");
              }, 700);
            };
            const onMove = (e) => { if (hold && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) cancel(); };
            const noMenu = (e) => { if (e.target.closest("[data-version-line]")) e.preventDefault(); }; // no long-press menu in the way
            view.addEventListener("contextmenu", noMenu);
            view.addEventListener("pointerdown", onDown);
            view.addEventListener("pointermove", onMove);
            ["pointerup", "pointercancel", "pointerleave"].forEach((t) => view.addEventListener(t, cancel));
            return () => {
              clearTimeout(timer); cancel(); view.removeEventListener("click", onCal);
              view.removeEventListener("pointerdown", onDown); view.removeEventListener("pointermove", onMove); view.removeEventListener("contextmenu", noMenu);
              ["pointerup", "pointercancel", "pointerleave"].forEach((t) => view.removeEventListener(t, cancel));
            };
          },
          on: {
            ledger: () => paint(["plan"]),
            pickup: () => paint(["pickups"]),
            order: () => paint(["pickups"]),
            dismissPickup: () => paint(["pickups"]),
            plan: () => paint(["plan"]),
            member: () => paint(["plan"]),
            profile: () => paint(["profile"]),
            look: () => paint(),
            tick: () => paint(),
          },
        };
      }

      /* Photo options: a small sheet from the avatar (add, change, remove) */
      function openPhotoMenu(btn) {
        const m = member();
        const sh = $("#photo-sheet", el);
        btn?.focus();
        sh.innerHTML = ui.sheetPanel({
          id: "photo-title", title: "Your photo", subtitle: "Your photo helps the barista recognise you.",
          body: html`<div class="photo-sheet__face">${ui.avatar(m, { size: 96 })}</div>
            <div class="mlist">
              ${ui.menuRow({ label: m.photo ? "Change photo" : "Add a photo", attrs: { "data-add-photo": "", "data-sheet-close": "" }, chevron: false })}
              ${m.photo ? ui.menuRow({ label: "Remove photo", attrs: { "data-remove-photo": "", "data-sheet-close": "" }, chevron: false }) : ""}
            </div>`,
        }).s;
        ui.openSheet(sh);
      }

      /** A square 160px JPEG from the chosen picture, small enough to sync. */
      function readPhoto(file) {
        return new Promise((resolve, reject) => {
          const img = new Image();
          const url = URL.createObjectURL(file);
          img.onload = () => {
            const n = 160, c = document.createElement("canvas");
            c.width = c.height = n;
            const side = Math.min(img.naturalWidth, img.naturalHeight);
            c.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, n, n);
            URL.revokeObjectURL(url);
            resolve(c.toDataURL("image/jpeg", 0.82));
          };
          img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("not an image")); };
          img.src = url;
        });
      }

      /** After every cup at a counter: what was used, where and when, with "That was me" and "Not you? Report". */
      function cupAlert(entry) {
        const region = $("[data-cup-alerts]", el);
        if (!region) return;
        $$(".cup-alert", region).forEach((n) => n.remove());
        const where = S.pickupPlace(entry.cafeId);
        region.insertAdjacentHTML("beforeend", html`<div class="cup-alert enter" role="alertdialog" aria-labelledby="ca-${entry.id}" data-cup-alert="${entry.id}">
          <p class="cup-alert__title" id="ca-${entry.id}">1 cup used at ${where} · ${fmt.time(entry.at)} · ${S.entryDrinkName(entry)}</p>
          ${entry.topUp ? html`<p class="t-small t-muted num">Cup + ${fmt.rs(entry.topUp)} top-up at the till.</p>` : ""}
          <div class="cup-alert__acts">
            <button type="button" class="btn btn--primary btn--compact" data-cup-me="${entry.id}">That was me</button>
            <button type="button" class="btn btn--secondary btn--compact" data-cup-report="${entry.id}">Not you? Report</button>
          </div>
        </div>`.s);
        $(`[data-cup-me="${entry.id}"]`, region)?.focus({ preventScroll: true });
      }
      function closeCupAlert(id) { $(`[data-cup-alert="${id}"]`, el)?.remove(); }

      /** After every pass sale: "LCC Pass used at Drip · 8:40 am. Not you? Tap here." (state.notices) */
      function passNotice(notice) {
        const region = $("[data-cup-alerts]", el);
        if (!region || notice.read || notice.undone) return;
        $$(".cup-alert", region).forEach((n) => n.remove());
        region.insertAdjacentHTML("beforeend", html`<div class="cup-alert enter" role="alertdialog" aria-labelledby="pn-${notice.id}" data-cup-alert="${notice.entryId}">
          <p class="cup-alert__title" id="pn-${notice.id}">${notice.text}</p>
          <div class="cup-alert__acts">
            <button type="button" class="btn btn--primary btn--compact" data-notice-ok="${notice.id}">That was me</button>
            <button type="button" class="btn btn--secondary btn--compact" data-notice-flag="${notice.entryId}">Not you? Tap here.</button>
          </div>
        </div>`.s);
        $(`[data-notice-ok="${notice.id}"]`, region)?.focus({ preventScroll: true });
      }

      /* Wallet (simulated): the same pass as a wallet card.
         // BACKEND: Google Wallet API / Apple PassKit signed pass (a .pkpass
         // or a "Save to Google Wallet" JWT from the server, with the static
         // QR, the member number and the valid-until date).               */
      function openWallet(kind) {
        const m = member();
        const T = S.passTier(m);
        const sheet = $("#wallet-sheet", el);
        const where = kind === "apple" ? "Apple Wallet" : "Google Wallet";
        sheet.innerHTML = ui.sheetPanel({
          id: "wallet-title", title: where,
          body: html`<div class="wallet-card">
            <div class="wallet-card__top">
              <span class="wallet-card__logo">${ui.logo("mark")}</span>
              <span class="t-micro wallet-card__tier">${T.name}</span>
            </div>
            <dl class="wallet-card__rows">
              <div><dt class="t-micro">Member</dt><dd>${S.fullName(m)}</dd></div>
              <div><dt class="t-micro">Number</dt><dd class="num">${fmt.lcc(m.memberNo)}</dd></div>
              <div><dt class="t-micro">Valid until</dt><dd class="num">${fmt.longDate(m.renewsAt)}</dd></div>
            </dl>
            <div class="qr wallet-card__qr" role="img" aria-label="QR code for membership number ${fmt.lcc(m.memberNo)}">${raw(ui.qrSvg(staticPayload(m), { fallback: fmt.lcc(m.memberNo) }))}</div>
          </div>
          <div class="stack" style="--stack-gap:var(--space-1)">
            <p class="t-body wallet-added" role="status">${icon("check", { size: 18 })} Added to your wallet.</p>
            <p class="t-small t-faint">Prototype: nothing was sent to ${where}.</p>
          </div>`,
          foot: html`<button type="button" class="btn btn--primary btn--block" data-sheet-close>Done</button>`,
        }).s;
        ui.openSheet(sheet);
      }
      /** The static pass QR encodes the membership number only ("LCC-0042"). */
      const staticPayload = (m) => `LCC-${String(m.memberNo).padStart(4, "0")}`;

      /** Circles see the café and the time after the fact; never a location. */
      function privacyHtml() {
        const p = S.privacy();
        const sw = (key, on, title, line, disabled = false) => html`<label class="switch-row${disabled ? " is-off" : ""}">
          <span class="switch-row__text"><span class="row__title">${title}</span><span class="row__meta">${line}</span></span>
          <input type="checkbox" role="switch" class="switch" data-privacy="${key}" ${on ? raw("checked") : ""} ${disabled ? raw("disabled") : ""}>
        </label>`;
        return html`${sw("share", p.share, "Share my coffee with my Circles", "The café and the time, after you’ve had it. Never where you are now.")}
          ${sw("hideBranch", p.hideBranch, "Hide which branch", "Your Circles see “Two Rivers Coffee”, not the branch.", !p.share)}`;
      }

      function paintRing() {
        let ring = $("[data-ring]", view);
        if (!ring) return;
        const r = ringSpec();
        // A plan change (Pass <-> pack) swaps the whole ring
        if (ring.dataset.kind !== r.kind) { ring.outerHTML = ringHtml().s; ring = $("[data-ring]", view); }
        const seats = $("[data-seats]", ring);
        const key = `${r.total}/${r.filled}`;
        if (seats.dataset.key !== key) { seats.innerHTML = seatsHtml(r, false).s; seats.dataset.key = key; }
        ring.dataset.digits = String(r.num).length;
        ui.animateNumber($("[data-ring-num]", ring), r.num, { duration: 700, format: fmt.num });
        const cap = $("[data-ring-cap]", ring); if (cap) cap.textContent = r.cap;
        ring.setAttribute("aria-label", r.label);
      }

      /* Pass ------------------------------------------------------------ */
      /** Accounts pass: a free account's Pass tab is the offer (no "Not now", no QR). */
      function freePassScreen() {
        const onEvent = (e) => LCC.passOffer?.handle(e, ctx);
        return {
          html: html`<div class="app-screen welcome pass-offer" data-screen-bar>${LCC.passOffer ? LCC.passOffer.html() : ""}</div>`.s,
          mount() {
            view.addEventListener("click", onEvent);
            view.addEventListener("change", onEvent);
            return () => { view.removeEventListener("click", onEvent); view.removeEventListener("change", onEvent); };
          },
          // Bought the Pass on another screen, or the presenter switched member: redraw as the real pass
          on: { plan: () => ctx.rerender() },
        };
      }

      function passScreen() {
        let timer = null, backTimer = null, lastCode = null, lastWin = null;
        let cafesOpen = false; // "Cups by café": closed by default
        return {
          html: html`
            <div class="app-screen pass tpp" data-screen-bar>
              <div class="home__pickups" data-pass-pickups>${LCC.appOrder ? LCC.appOrder.cardsHtml() : ""}</div>
              <div class="pass__card" data-pass-card></div>
              ${LCC.sync ? LCC.sync.pill() : ""}
            </div>`.s,
          mount() {
            paintQrCard();
            timer = setInterval(tick, 100);
            const onClick = (e) => {
              const t = e.target.closest("[data-cafes-toggle]");
              if (!t) return;
              cafesOpen = !cafesOpen;
              t.setAttribute("aria-expanded", String(cafesOpen));
              const panel = $("#pass-cafes", view);
              panel.dataset.open = String(cafesOpen);
              panel.toggleAttribute("inert", !cafesOpen);
            };
            view.addEventListener("click", onClick);
            return () => { clearInterval(timer); clearTimeout(backTimer); view.removeEventListener("click", onClick); };
          },
          on: {
            pass: () => rotate(),
            redeem: ({ entry, member: who }) => { if (who.id === member().id && !entry.orderId) showSuccess(entry); },
            passSale: ({ entry, member: who }) => { if (who.id === member().id) showPassSale(entry); },
            undo: ({ member: who }) => { if (who.id === member().id) { clearTimeout(backTimer); paintQrCard(); } },
            profile: ({ memberId }) => { if (memberId === member().id) paintMeta(); },
            member: () => paintMeta(),
            ledger: () => paintMeta(),
            pickup: ({ order }) => { if (order.memberId !== member().id) return; const b = $("[data-pass-pickups]", view); if (b && LCC.appOrder) b.innerHTML = LCC.appOrder.cardsHtml().s; },
            dismissPickup: () => { const b = $("[data-pass-pickups]", view); if (b && LCC.appOrder) b.innerHTML = LCC.appOrder.cardsHtml().s; },
            order: ({ memberId }) => { if (memberId !== member().id) return; const box = $("[data-pass-order]", view); if (box) box.innerHTML = orderHtml().s; },
          },
        };

        /** "Danish<br>Hashmi": the name in Juliett on two lines. */
        function nameHtml(m2) {
          const last = (m2.lastName || "").trim();
          return last ? html`${m2.firstName}<br>${last}` : html`${S.fullName(m2)}`;
        }
        function monthName() { return new Date().toLocaleDateString("en-GB", { month: "long" }); }
        /** Member coffees this calendar month, from the ledger. */
        function monthCount() {
          const d = new Date(); const from = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
          return S.memberCoffees(member().id, from).reduce((n, e) => n + (e.credits || 1), 0);
        }

        /** Today's coffee, from the pass status: the word, and a line when it needs one. */
        function todayState() {
          const m2 = member();
          if (!S.isPass()) {
            const b = S.balance();
            const used = S.packCupsToday(m2.id, m2.cycle);
            const lim = S.planConfig().packDailyLimit;
            return b.left <= 0 ? { word: "None left", line: "Your pack is used up." }
              : used >= lim ? { word: "Used", line: "Today’s pack cup is used. Back tomorrow." }
              : { word: "Ready", line: `${Math.max(0, b.left)} of ${b.total} cups left` };
          }
          const ps = S.passStatus(m2.id);
          switch (ps.state) {
            case "suspended": return { word: "Suspended", line: "Please contact the Three Pours team." };
            case "ended": return { word: "Ended", line: `Your Pass ended on ${fmt.longDate(m2.renewsAt)}.` };
            case "paused": return { word: "Paused", line: "Your Pass is paused." };
            case "used": return { word: "Used", line: `At ${S.pickupPlace(ps.day.last.cafeId)}, ${fmt.time(ps.day.last.at)}. Back tomorrow.` };
            case "second": return { word: "One more", line: `The second is at ${S.pickupPlace(ps.day.first.cafeId)} until ${fmt.time(ps.until)}.` };
            case "visit": return { word: "Used", line: "The second cup is for the same visit only." };
            default: return { word: "Ready", line: "" };
          }
        }

        /** The Pass (Pass and Plus, and cup packs): Ink, the name and number,
            the QR on Paper inside the three pour rings. Each ring is ten
            seconds; the outer one empties first. At zero they refill and the
            QR redraws. Pass members' QR is "LCC-0042-17" (S.passQr); packs
            keep their rotating code and its six digits (S.pass). */
        function cardHtml() {
          const m2 = member();
          const pass = S.isPass();
          const ended = pass && S.passEnded(m2.id);
          const t = todayState();
          return html`
            <header class="tpp-head">
              <h1 class="tpp-name" data-pass-name>${nameHtml(m2)}</h1>
              <p class="tpp-no"><span class="tpp-label">${pass ? "Pass No." : "Member No."}</span><span class="tpp-no__n num" aria-label="Membership number ${m2.memberNo}">${m2.memberNo}</span></p>
            </header>
            <div class="tpp-mid">
              <div class="tpp-ring">
                ${ui.pourTimer({ cls: "tpp-timer" })}
                <div class="tpp-qr" data-qr data-qr-payload="" role="img" aria-label="QR code for your pass, ${fmt.lcc(m2.memberNo)}"></div>
              </div>
              ${pass ? "" : html`<p class="pass__code" data-code></p>`}
              <p class="tpp-hint num" aria-live="off">Show this at the counter. New code in <span data-pass-left>30</span>s</p>
              <p class="sr-only">The code changes every 30 seconds. You can also tell the counter your number, ${fmt.lcc(m2.memberNo)}.</p>
            </div>
            <div class="tpp-stats">
              <div class="tpp-stat">
                <span class="tpp-label">${pass ? "Today’s coffee" : "Today’s cup"}</span>
                <span class="tpp-val" data-pass-today>${t.word}</span>
                <span class="tpp-sub" data-pass-today-line ${t.line ? "" : raw("hidden")}>${t.line}</span>
              </div>
              <div class="tpp-stat">
                <span class="tpp-label" data-pass-month-label>Coffees in ${monthName()}</span>
                <span class="tpp-val tpp-val--accent num" data-pass-month>${monthCount()}</span>
              </div>
            </div>
            ${ended ? html`<a class="btn btn--primary btn--block" href="#/app/plan">Renew my Pass</a>` : ""}
            <div class="pass__stack" data-pass-plans>${extraPlansHtml()}</div>
            <div class="pass-order" data-pass-order>${orderHtml()}</div>
            ${passCafesBox()}`;
        }

        function passCafesBox() {
          const cafes = passCafes();
          return cafes ? html`<div class="pass__cafes-box">
              <button type="button" class="disclosure" data-cafes-toggle aria-expanded="${cafesOpen}" aria-controls="pass-cafes">
                <span class="eyebrow" id="pass-cafes-h">Cups by café</span>
                <span class="disclosure__chev" aria-hidden="true">${icon("chevronRight", { size: 20 })}</span>
              </button>
              <div class="disclosure__panel" id="pass-cafes" role="region" aria-labelledby="pass-cafes-h" data-open="${cafesOpen}" ${cafesOpen ? "" : raw("inert")}>
                <div class="disclosure__inner"><div class="pass__cafes" data-pass-cafes>${cafes}</div></div>
              </div>
            </div>` : "";
        }

        function paintQrCard() {
          const card = $("[data-pass-card]", view);
          if (!card) return;
          card.innerHTML = cardHtml().s;
          lastCode = null; lastWin = null;
          tick(true);
        }

        /** The drink chosen in the app, in one compact row: café, drink, band. */
        function orderHtml() {
          const o = S.order();
          if (!o) return "";
          const item = S.menuItem(o.brandId, o.drinkId);
          const p = S.drinkPrice(o.brandId, item, o.temp, S.bandAt(undefined, o.brandId));
          return html`<div class="pass-order__row">
            <a class="pass-order__text" href="#/app/cafes/${o.brandId}" aria-label="Your order: ${S.drinkLabel(item, o.temp)} at ${S.brand(o.brandId).name}. Change it">
              <span class="t-small t-muted">${S.brand(o.brandId).name}</span>
              <span class="pass-order__drink">${S.drinkLabel(item, o.temp)}</span>
              <span class="t-small t-muted num">${S.isPass() ? `${fmt.rs(p.price)} on the menu` : `${p.band ? p.band.label : "Above Reserve"}${p.included ? "" : ` · Cup + ${fmt.rs(p.topUp)}`}`}</span>
            </a>
            <button type="button" class="icon-btn pass-order__clear" data-clear-order aria-label="Order at the counter instead">${icon("close", { size: 18 })}</button>
          </div>`;
        }

        /** Cup packs: cups used at each café on this pack ("Drip 2"), a chain counted once.
            My cafés: each café's balance ("Drip 3 of 6"). Brand plans: nothing,
            the plan line already says it. Empty string when there's nothing to show. */
        function passCafes() {
          const b = S.balance();
          if (!b.type || b.type === "brand" || b.type === "pass") return "";
          if (b.type === "mycafes") {
            const rows = Object.entries(b.perCafe).filter(([, x]) => x.reserved);
            return rows.length ? html`<ul role="list">${rows.map(([id, x]) => html`<li><span>${S.venueName(id)}</span> <span class="num">${x.left} of ${x.reserved} left</span></li>`)}</ul>` : "";
          }
          // Cup packs: no per-café limit; one cup a day at any café
          const used = {};
          Object.entries(b.usedAt).forEach(([id, n]) => { const v = S.venueOf(id); used[v] = (used[v] || 0) + n; });
          const rows = Object.entries(used);
          return html`<p class="t-small t-muted">Any partner café, ${fmt.cups(S.planConfig().packDailyLimit)} a day.</p>
            ${rows.length
              ? html`<ul role="list">${rows.map(([id, n]) => html`<li><span>${S.venueName(id)}</span> <span class="num">${n} used</span></li>`)}</ul>`
              : html`<p class="t-small t-muted">No cups used yet. Your first one is waiting.</p>`}`;
        }

        /** Any other plan the member holds: "Also: Explorer · 6 of 8 cups left". Nothing with one plan. */
        function extraPlansHtml() {
          const extra = S.plansOf(member().id).filter((p) => p.key !== "main");
          return extra.length ? html`<p class="pass__also t-small t-muted num">Also: ${extra.map((p) => `${p.name} · ${p.left} of ${p.total} cups left`).join(" · ")}</p>` : "";
        }

        // Plan change, redemption elsewhere or gift while the pass is open
        function paintMeta() {
          if ($(".pass-success", view)) return;
          const card = $("[data-pass-card]", view);
          if (!card) return;
          // A plan change between the Pass and a pack swaps the whole card
          if (!!S.isPass() !== !$("[data-code]", view)) return paintQrCard();
          const t = todayState();
          const set = (sel, v) => { const n = $(sel, view); if (n) n.textContent = v; };
          set("[data-pass-today]", t.word);
          const tl = $("[data-pass-today-line]", view);
          if (tl) { tl.textContent = t.line; tl.hidden = !t.line; }
          set("[data-pass-month]", String(monthCount()));
          set("[data-pass-month-label]", `Coffees in ${monthName()}`);
          const nm = $("[data-pass-name]", view); if (nm) nm.innerHTML = nameHtml(member()).s;
          const list = $("[data-pass-cafes]", view);
          if (list) list.innerHTML = passCafes().s || "";
          const also = $("[data-pass-plans]", view);
          if (also) also.innerHTML = extraPlansHtml().s || "";
        }

        /** The QR and, for packs, the six digits. Pass members: a new ending each 30s window. */
        function paintCode() {
          const qrEl = $("[data-qr]", view);
          if (S.isPass()) {
            const q = S.passQr();
            if (q.win === lastWin) return;
            lastWin = q.win;
            if (qrEl) { qrEl.innerHTML = ui.qrSvg(q.payload, { fallback: `Tell the counter: ${fmt.lcc(member().memberNo)}` }); qrEl.dataset.qrPayload = q.payload; }
            return;
          }
          const p = S.pass();
          if (p.code === lastCode) return;
          lastCode = p.code;
          if (qrEl) { qrEl.innerHTML = ui.qrSvg(p.payload); qrEl.dataset.qrPayload = p.payload; }
          const codeEl = $("[data-code]", view);
          if (codeEl) {
            codeEl.innerHTML = html`<span>${p.code.slice(0, 3)}</span><span>${p.code.slice(3)}</span>`.s;
            codeEl.setAttribute("aria-label", `Code ${p.code.split("").join(" ")}`);
          }
        }

        function rotate() {
          if (S.isPass()) return; // the Pass QR follows its own windows (tick)
          paintCode();
        }

        /** Every 100ms: the three rings (10 seconds each, outer first) and the seconds left. */
        function tick(first = false) {
          const ring = $(".tpp-timer", view);
          if (!ring) return;
          const msLeft = S.isPass() ? S.passQr().msLeft : Math.max(0, S.pass().expiresAt - Date.now());
          const left = msLeft / 1000;
          const vals = [0, 1, 2].map((i) => Math.max(0, Math.min(10, left - (2 - i) * 10)) / 10);
          const refill = first || (S.isPass() ? S.passQr().win !== lastWin : S.pass().code !== lastCode);
          ring.classList.toggle("is-refill", refill);
          ui.setPourTimer(ring, vals);
          paintCode();
          const sec = $("[data-pass-left]", view);
          if (sec) { const s = String(Math.max(1, Math.ceil(left))); if (sec.textContent !== s) sec.textContent = s; }
        }

        /** After a pass sale at the counter: the drink and what was paid at the till. */
        function showPassSale(entry) {
          const card = $("[data-pass-card]", view);
          if (!card) return;
          card.innerHTML = html`
            <div class="pass-success" role="status">
              <svg class="check-draw" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" pathLength="1"/><path d="M15 24.5l6 6 12-13" pathLength="1"/></svg>
              <p class="t-h2">Enjoy your coffee at ${S.pickupPlace(entry.cafeId)}.</p>
              <p class="t-body num">${S.entryDrinkName(entry)} · ${fmt.rs(entry.memberPrice)} at the till</p>
              <p class="t-small t-faint">${(() => { const ps = S.passStatus(member().id, entry.cafeId); return ps.state === "second" ? `${ps.allowance}. The second is here, until ${fmt.time(ps.until)}.` : "Today’s member coffee is used. Back tomorrow."; })()}</p>
              <p class="beans-plus num">${icon("bean", { size: 16 })}+${S.beans().perDrink} Beans</p>
              <button type="button" class="btn btn--secondary" data-pass-back style="margin-top:var(--space-3)">Back to my pass</button>
            </div>`.s;
          clearTimeout(backTimer);
          backTimer = setTimeout(paintQrCard, 8000);
        }

        function showSuccess(entry) {
          const card = $("[data-pass-card]", view);
          if (!card) return;
          const m2 = member();
          const cafe = S.cafe(entry.cafeId);
          const fromPlan = S.plansOf(m2.id).find((p) => p.cycle === entry.cycle);
          const b = fromPlan ? { left: fromPlan.left, total: fromPlan.total } : S.balance();
          const before = b.left + entry.credits;
          const here = S.cafeBalance(m2.id, entry.cafeId);
          const hereLine = fromPlan && fromPlan.key !== "main" ? `From your ${fromPlan.name} cups`
            : entry.bonus ? "That was a complimentary cup from the club"
            : here.type === "brand" ? `Your cups work at every ${cafe.name} branch`
            : here.type === "mycafes"
            ? `${here.left} of ${here.reserved} left at ${cafe.name}`
            : here.type === "explorer" ? `${here.pool} left on your pack · the next one tomorrow`
            : here.left > 0 ? `${here.left} more at ${cafe.name} this month` : `That’s your ${here.cap} at ${cafe.name} this month`;
          card.innerHTML = html`
            <div class="pass-success" role="status">
              <svg class="check-draw" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" pathLength="1"/><path d="M15 24.5l6 6 12-13" pathLength="1"/></svg>
              <p class="t-h2">Enjoy your coffee at ${S.pickupPlace(cafe.id)}.</p>
              ${entry.topUp ? html`<p class="t-body num">Pay ${fmt.rs(entry.topUp)} at the till for the difference.</p>` : ""}
              <p class="t-body t-muted">${S.entryDrinkName(entry)} · <span class="num" style="color:var(--ink);font-weight:500" data-success-cups data-value="${before}">${before}</span> of ${b.total} cups left</p>
              <p class="t-small t-faint num" data-success-here>${hereLine}</p>
              <p class="beans-plus num">${icon("bean", { size: 16 })}+${S.beans().perDrink} Beans</p>
              <button type="button" class="btn btn--secondary" data-pass-back style="margin-top:var(--space-3)">Back to my pass</button>
            </div>`.s;
          setTimeout(() => ui.animateNumber($("[data-success-cups]", view), b.left, { duration: 600 }), ui.reducedMotion() ? 0 : 450);
          clearTimeout(backTimer);
          backTimer = setTimeout(paintQrCard, 8000);
        }
      }

      /* Map ------------------------------------------------------------- */
      function pinStatus(c) {
        return mapMode === "now" ? c.status : S.usualStatus(c, USUAL_HOUR).status;
      }
      function pinLabel(c, status) {
        return mapMode === "now"
          ? `${S.placeName(c.id)}, ${fmt.statusLabel(status)}, ${fmt.updated(c.statusUpdatedAt)}`
          : `${S.placeName(c.id)}, usually ${fmt.statusLabel(status).toLowerCase()} at 6 pm`;
      }
      function pinHtml(c) {
        const p = project(c.x, c.y);
        const status = pinStatus(c);
        return html`<button type="button" class="pin${LABEL_SIDE[c.id] ? ` pin--${LABEL_SIDE[c.id]}` : ""}" data-pin="${c.id}" data-status="${status}"
            style="left:${(p.x / MAP_W * 100).toFixed(2)}%;top:${(p.y / MAP_H * 100).toFixed(2)}%" aria-label="${pinLabel(c, status)}">
            <span class="pin__dot">${ui.cupIcon(status, { size: 18, cls: "pin__icon" })}</span>
            <span class="pin__name" aria-hidden="true">${c.pinName || c.name}</span>
          </button>`;
      }
      function mapNote() {
        return mapMode === "now"
          ? html`Live from each café. Tap a pin for details.`
          : html`How busy each café usually is at 6 pm, from past weeks.`;
      }

      /** The busy map, drawn inside the Cafés tab (Map). Pins follow the
          tab's search and filters through busyMap.setList. */
      let mapList = () => S.cafes();
      function busyMapHtml() {
        return html`
            <div class="busy-map">
              <div class="map-head">
                <h2 class="t-h3">Know before you go.</h2>
                ${ui.segmented({ name: "mapmode", label: "Map view", value: mapMode, options: [{ value: "now", label: "Now" }, { value: "usual", label: "Usually at 6 pm" }] })}
              </div>
              <div class="map" data-map>
                ${mapSvg()}
                <div data-pins>${mapList().map(pinHtml)}</div>
              </div>
              <div class="map-foot">
                <div class="legend" aria-hidden="true">
                  ${store.statuses.map((s) => html`<span>${ui.cupIcon(s, { size: 16, cls: "" })}${fmt.statusLabel(s)}</span>`)}
                </div>
                <p class="t-small t-muted" data-map-note aria-live="polite">${mapNote()}</p>
              </div>
            </div>`;
      }
      function mapStatus({ cafeId }) {
        const c = S.cafe(cafeId);
        if (mapMode !== "now") return;
        const pin = $(`[data-pin="${cafeId}"]`, view);
        if (pin) {
          pin.dataset.status = c.status;
          $(".pin__icon", pin).outerHTML = ui.cupIcon(c.status, { size: 18, cls: "pin__icon" }).s;
          pin.setAttribute("aria-label", pinLabel(c, c.status));
          pin.classList.remove("is-changed"); void pin.offsetWidth; pin.classList.add("is-changed");
        }
        const note = $("[data-map-note]", view);
        if (note) note.innerHTML = html`${c.name} is now ${fmt.statusLabel(c.status).toLowerCase()} · <span data-rel-time="${c.statusUpdatedAt}" data-rel-prefix="updated">${fmt.updated(c.statusUpdatedAt)}</span>`.s;
      }
      function mapTick() {
        if (mapMode !== "now") return;
        $$("[data-pin]", view).forEach((pin) => { const c = S.cafe(pin.dataset.pin); pin.setAttribute("aria-label", pinLabel(c, c.status)); });
      }
      function paintPins() {
        const pins = $("[data-pins]", view);
        if (pins) pins.innerHTML = html`${mapList().map(pinHtml)}`.s;
      }

      function setMapMode(mode) {
        mapMode = mode;
        const pins = $("[data-pins]", view);
        if (!pins) return;
        paintPins();
        $("[data-map-note]", view).innerHTML = mapNote().s;
      }
      ctx.busyMap = {
        html: busyMapHtml,
        setList: (fn) => { mapList = fn || (() => S.cafes()); },
        paint: paintPins,
        status: mapStatus,
        tick: mapTick,
      };

      /* ---------------- Events ---------------- */
      const onClick = (e) => {
        const t = e.target;
        const tab = t.closest("[data-tab]");
        if (tab) { location.hash = hrefFor(tab.dataset.tab); return; }
        const pm = t.closest("[data-photo-menu]");
        if (pm) { openPhotoMenu(pm); return; }
        const bg = t.closest("[data-bands-guide]");
        if (bg) { openBands(bg); return; }
        const cafeBtn = t.closest("[data-open-cafe], [data-pin]");
        if (cafeBtn) { openCafe(cafeBtn.dataset.openCafe || cafeBtn.dataset.pin); return; }
        const look = t.closest('[data-segmented="flavour"] .segmented__option, [data-segmented="mode"] .segmented__option');
        if (look) {
          const group = look.parentElement;
          ui.selectSegment(group, look.dataset.value);
          if (group.dataset.segmented === "flavour") LCC.theme.setFlavour(look.dataset.value);
          else LCC.theme.setMode(look.dataset.value);
          active.on?.look?.();
          return;
        }
        const seg = t.closest('[data-segmented="mapmode"] .segmented__option');
        if (seg) { ui.selectSegment(seg.parentElement, seg.dataset.value); setMapMode(seg.dataset.value); return; }
        if (t.closest("[data-clear-order]")) { A.placeOrder({}); return; }
        if (t.closest("[data-add-photo]")) { $("[data-photo-input]", el).click(); return; }
        if (t.closest("[data-remove-photo]")) { A.setMemberPhoto(null); ui.toast("Photo removed. The counter sees your initials."); return; }
        const wal = t.closest("[data-wallet]");
        if (wal) { openWallet(wal.dataset.wallet); return; }
        const nok = t.closest("[data-notice-ok]");
        if (nok) { A.readNotice(nok.dataset.noticeOk); nok.closest(".cup-alert")?.remove(); return; }
        const nfl = t.closest("[data-notice-flag]");
        if (nfl) {
          A.flagPassUse(nfl.dataset.noticeFlag);
          nfl.closest(".cup-alert")?.remove();
          ui.toast("Thanks. We’ll look into it.", { iconName: "info", duration: 5000 });
          return;
        }
        const me = t.closest("[data-cup-me]");
        if (me) { A.confirmRedemption(me.dataset.cupMe); closeCupAlert(me.dataset.cupMe); return; }
        const rep = t.closest("[data-cup-report]");
        if (rep) {
          A.reportRedemption(rep.dataset.cupReport);
          closeCupAlert(rep.dataset.cupReport);
          ui.toast("Thanks. We’ve flagged it for the café and in our records, and we’ll be in touch on WhatsApp.", { iconName: "info", duration: 6000 });
          return;
        }
        const so = t.closest("[data-start-order]");
        if (so) {
          LCC.appOrder?.start({ cafeId: so.dataset.startOrder || null, drinkId: so.dataset.drink || null, temp: so.dataset.temp || null });
          go("#/app/order");
          return;
        }
        const cp = t.closest("[data-cancel-pickup]");
        if (cp) {
          const o = S.pickup(cp.dataset.cancelPickup);
          const res = A.cancelPickup(cp.dataset.cancelPickup);
          ui.toast(res.ok ? `Order cancelled. ${LCC.appOrder.backLine(o)}` : res.message, { iconName: res.ok ? "check" : "info", duration: 4200 });
          if (!res.ok) repaintPickups();
          return;
        }
        const dp = t.closest("[data-dismiss-pickup]");
        if (dp) { LCC.appOrder?.dismiss(dp.dataset.dismissPickup); repaintPickups(); return; }
        if (t.closest("[data-pass-back]")) { active.cleanup?.(); active.cleanup = null; show(["pass"], { force: true }); return; }
        const start = t.closest("[data-start-plan]");
        if (start) { LCC.appPlan?.start({ addCafe: start.dataset.startPlan || null }); go("#/app/plan"); return; }
        const backBtn = t.closest("[data-back]");
        if (backBtn) { back(backBtn.dataset.back); return; }
        const dir = t.closest("[data-directions]");
        if (dir) {
          // BACKEND: deep link to the phone's maps app with the café's coordinates
          ui.toast(`Directions to ${S.placeName(dir.dataset.directions)} open in your maps app.`, { iconName: "pin" });
        }
      };

      // Tabs: arrows move and activate, Home/End jump
      const onKeydown = (e) => {
        const tab = e.target.closest?.("[data-tab]");
        if (!tab) return;
        const ids = TABS.map((t) => t.id);
        let i = ids.indexOf(tab.dataset.tab);
        if (e.key === "ArrowRight") i = (i + 1) % ids.length;
        else if (e.key === "ArrowLeft") i = (i - 1 + ids.length) % ids.length;
        else if (e.key === "Home") i = 0;
        else if (e.key === "End") i = ids.length - 1;
        else return;
        e.preventDefault();
        $(`[data-tab="${ids[i]}"]`, el).focus();
        location.hash = hrefFor(ids[i]);
      };

      // Profile: privacy switches
      const onChange = (e) => {
        const t = e.target;
        if (t.matches("[data-photo-input]")) {
          const file = t.files?.[0];
          t.value = "";
          if (!file) return;
          readPhoto(file).then((photo) => { A.setMemberPhoto(photo); ui.toast("Photo added. The barista sees it when you give your number."); })
            .catch(() => ui.toast("That file isn’t a picture we can use. Try another.", { iconName: "info" }));
          return;
        }
        if (!t.matches("[data-privacy]")) return;
        A.setPrivacy({ [t.dataset.privacy]: t.checked });
        const box = t.closest("[data-privacy-box]");
        if (box) { box.innerHTML = privacyHtml().s; $(`[data-privacy="${t.dataset.privacy}"]`, box)?.focus(); }
        ui.toast(t.dataset.privacy === "share" ? (t.checked ? "Your Circles can see your coffee again." : "Your coffee is now private.") : (t.checked ? "Your Circles see the café, not the branch." : "Your Circles see the branch."));
      };
      el.addEventListener("change", onChange);
      el.addEventListener("click", onClick);
      el.addEventListener("keydown", onKeydown);

      // Store events go to whichever screen is showing
      const dispatch = (type) => (payload) => { active.on?.[type]?.(payload); detail.on?.[type]?.(payload); };
      function repaintPickups() {
        active.on?.dismissPickup?.();
        active.on?.pickup?.();
      }
      const offs = ["redeem", "undo", "profile", "ledger", "member", "plan", "builder", "cafe:status", "pass", "tick", "rsvp", "order", "pickup", "group", "snapshot", "circle", "round", "ack", "privacy", "brand"].map((type) => store.on(type, dispatch(type)));

      // Pickup orders: the café's moves get a word (the profile page repaints through active.on)
      offs.push(store.on("pickup", ({ order, prev, quiet }) => {
        if (order.memberId !== member().id) return;
        if (quiet || prev === order.status) return;
        const place = S.pickupPlace(order.cafeId);
        const me = member().id;
        const mineAt = order.items ? order.items.find((i) => i.memberId === me) : null;
        // A table: "your table's order"; otherwise the drink by name
        const name = order.items ? (mineAt ? S.itemDrinkName(order.cafeId, mineAt) : "table’s order") : S.pickupDrinkName(order);
        const your = order.items && order.memberId === me ? "Your table’s order" : `Your ${name}`;
        const earned = order.items
          ? (mineAt ? S.beans().perDrink : 0) + (order.memberId === me ? order.items.filter((i) => i.memberId !== me).length * S.beans().rules.hostPerFriend : 0)
          : S.beans().perDrink;
        if (order.status === "ready") ui.toast(`${your} is ready at ${place}.`, { iconName: "check", duration: 6000 });
        else if (order.status === "preparing" && prev === "placed") ui.toast(`${place} is making ${your.replace(/^Your/, "your")}.`, { iconName: "clock" });
        else if (order.status === "rejected") ui.toast(`${place} couldn’t make ${your.replace(/^Your/, "your")}. ${LCC.appOrder.backLine(order)}`, { iconName: "info", duration: 6000 });
        else if (order.status === "collected" && order.uncollected) ui.toast(`${place} closed and ${your.replace(/^Your/, "your")} wasn’t collected, so it counts as used.`, { iconName: "info", duration: 6000 });
        else if (order.status === "collected") ui.toast(`Collected. Enjoy your ${order.items && !mineAt ? "table" : name}.${earned ? ` +${earned} Beans` : ""}`, { iconName: earned ? "bean" : "check" });
      }));

      // Club milestones: a free cup, a new badge, a new status. Same words on every device.
      const REWARD_TOASTS = {
        "passport-5": "Fifth café on your passport. A complimentary cup is yours.",
        "passport-all": "Every partner café on your passport. A complimentary cup is yours.",
        invite: "A friend joined with your code. A complimentary cup is yours.",
      };
      const earnedNow = () => { const c = S.club(); return { level: c.level.id, badges: c.badges.filter((b) => b.earned).map((b) => b.id) }; };
      let earned = earnedNow();
      offs.push(store.on("ledger", ({ entries, catchUp }) => {
        const mine = entries.filter((e) => e.memberId === member().id);
        if (!mine.length) return;
        const before = earned;
        earned = earnedNow();
        if (catchUp) return; // a join snapshot: no replayed news
        mine.filter((e) => e.type === "reward" && REWARD_TOASTS[e.reason]).forEach((e) => ui.toast(REWARD_TOASTS[e.reason], { iconName: "gift", duration: 4200 }));
        const club = S.club();
        const news = earned.badges.filter((id) => !before.badges.includes(id)).map((id) => `Badge earned: ${club.badges.find((x) => x.id === id).name}.`);
        if (earned.level !== before.level) news.push(`You’re a ${club.level.name} now.`);
        // After the “cup redeemed” and free-cup notes, not before
        if (news.length) setTimeout(() => news.forEach((t) => ui.toast(t, { iconName: "award", duration: 4200 })), 700);
      }));
      // Presenter switched member (new member, or back to Mumtaz): redraw
      offs.push(store.on("session", () => {
        earned = earnedNow();
        show(LCC.router.parse().path, { force: true });
      }));
      // A cup redeemed while Mumtaz is on another tab still deserves a word
      offs.push(store.on("redeem", ({ entry, member: who }) => {
        if (who.id !== member().id || entry.orderId) return;
        cupAlert(entry);
      }));
      // A pass sale for this member, at any counter: the notification with "Not you?"
      offs.push(store.on("notice", ({ notice }) => {
        if (notice.memberId !== member().id || notice.read) return;
        passNotice(notice);
      }));
      // The café undid a cup: it's back
      offs.push(store.on("undo", ({ entry, member: who }) => {
        if (who.id !== member().id) return;
        closeCupAlert(entry.id);
        // An LCC Pass sale undone at the counter: no cup was used, the day's discount comes back
        if (entry.type === "pass-sale") return ui.toast("Member coffee undone. Today’s member coffee is back.", { iconName: "check", duration: 6000 });
        const p = S.plansOf(who.id).find((x) => x.cycle === entry.cycle);
        ui.toast(`Cup returned. ${S.pickupPlace(entry.cafeId)} undid the ${S.entryDrinkName(entry)}${p ? `; ${fmt.cups(p.left)} left on your ${p.name}` : ""}.`, { iconName: "check", duration: 6000 });
      }));
      offs.push(store.on("profile", ({ memberId }) => {
        if (memberId !== member().id) return;
        // The profile page repaints its hero through active.on.profile
      }));

      // Another device filled this one in (join handshake): redraw, unless mid-purchase
      offs.push(store.on("snapshot", () => {
        if (!$(".phone__screen", el).classList.contains("is-flow")) show(LCC.router.parse().path, { force: true });
      }));

      api = { show };
      show(path);

      return () => {
        if (typeof active.cleanup === "function") active.cleanup();
        runCleanup(detail.cleanup);
        offs.forEach((off) => off());
        el.removeEventListener("click", onClick);
        el.removeEventListener("change", onChange);
        el.removeEventListener("keydown", onKeydown);
        window.removeEventListener("resize", fit);
        api = null;
      };
    },
  });
})();
