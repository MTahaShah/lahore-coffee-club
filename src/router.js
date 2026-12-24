/* =====================================================================
   Three Pours — router.js
   Hash routes:
     #/            opens #/app (no landing page)
     #/app[/…]     member app (phone frame); sub-paths go to the app
     #/cafe[/id]   the counter (a branch id sets this device up for it)
     #/partner     owner dashboard
     #/admin       Three Pours Admin panel (admin.js)
     #/kit         component sheet (not in the switcher; for review)

   Surfaces register as:
     LCC.router.register("app", {
       title: "Member app",
       mount(el, path) { …; return cleanup },   // called on entering
       update(path) { … },                       // sub-path change only
     });
   The shells below are the Pass 1 defaults; later passes replace them.
   ===================================================================== */
(function () {
  "use strict";
  // The page's own title: "Three Pours", or "Three Pours Cafés" in cafe.html
  const BASE_TITLE = document.title || "Three Pours";
  const LCC = (window.LCC = window.LCC || {});
  const { store, fmt, ui } = LCC;
  const { html, raw, $, icon } = ui;

  const surfaces = {};
  let current = { name: null, cleanup: null };

  function register(name, def) {
    surfaces[name] = def;
    // Re-render if the surface being replaced is on screen
    if (current.name === name) { current.name = null; render(); }
  }

  function parse() {
    // “#/cafe?room=4821” -> cafe. The query belongs to sync.js.
    const clean = location.hash.replace(/^#\/?/, "").replace(/\?.*$/, "").replace(/\/+$/, "");
    const [name = "", ...path] = clean.split("/");
    return { name, path };
  }

  function navigate(to) {
    if (location.hash !== to) location.hash = to;
    else render();
  }

  function render() {
    const { name, path } = parse();
    // #/ and any unknown route open the member app (the room query stays)
    if (!surfaces[name]) { history.replaceState(null, "", "#/app" + (location.hash.match(/\?.*$/)?.[0] || "")); return render(); }
    // First open (App feel pass): the app's front door is Welcome when signed out,
    // Explore when signed in. Only on the bare #/app, never a deep link or a sync room.
    if (current.name === null && name === "app" && !path.length && !/[?&]room=/.test(OPENED_WITH)) {
      // An installed app on a device with nothing saved starts signed out (a browser tab keeps Mumtaz's demo)
      if (STANDALONE && LCC.persist && !LCC.persist.hasSaved()) LCC.onboarding?.setSignedOut(true);
      if (LCC.onboarding?.signedOut()) { history.replaceState(null, "", "#/app/welcome"); return render(); }
    }
    const main = $("#main");
    const def = surfaces[name];

    if (current.name === name && def.update) {
      def.update(path);
    } else {
      if (typeof current.cleanup === "function") current.cleanup();
      const firstLoad = current.name === null && !main.childElementCount;
      main.innerHTML = "";
      main.dataset.surface = name;
      current = { name, cleanup: def.mount(main, path) || null };
      window.scrollTo(0, 0);
      if (!firstLoad) main.focus({ preventScroll: true });
    }
    document.title = def.title ? `${def.title} · ${BASE_TITLE}` : BASE_TITLE;
    applyTheme(); // the flavour belongs to the member app only
    renderProtoBar(name);
  }

  /* -------------------------------------------------------------------
     Prototype switcher
     ------------------------------------------------------------------- */
  const SWITCH = [
    { name: "app", href: "#/app", label: "Member app" },
    { name: "cafe", menu: "counter", label: "Counter" },
    { name: "partner", href: "#/partner", label: "Partner dashboard" },
    { name: "admin", href: "#/admin", label: "Admin" },
  ];
  const THEMES = ["auto", "light", "dark"];
  let theme = "auto"; // Light / Dark / Auto (follows the phone); in memory, as before

  /* Flavour: Coffee (default) or Matcha, for the member app only. The
     café view, console and kit stay coffee, so data-flavour is on <html> only
     while #/app is showing. Remembered on this device (CLAUDE.md:
     approved localStorage exception); any storage failure means Coffee. */
  const FLAVOUR_KEY = "lcc-flavour";
  let flavour = "coffee";
  try { if (localStorage.getItem(FLAVOUR_KEY) === "matcha") flavour = "matcha"; } catch (e) { /* Coffee */ }
  const FLAVOUR_SURFACES = ["app"];
  const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  /** Point the phone's status bar at the page background. */
  function paintThemeColor() {
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
    if (bg) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", bg));
  }
  /** Apply mode and flavour to <html>; fade colours unless it's the first paint. */
  function applyTheme({ fade = false } = {}) {
    const root = document.documentElement;
    if (fade && !ui.reducedMotion()) {
      root.classList.add("theme-fading");
      clearTimeout(applyTheme.t);
      applyTheme.t = setTimeout(() => root.classList.remove("theme-fading"), 320);
    }
    if (theme === "auto") root.removeAttribute("data-theme");
    else root.dataset.theme = theme;
    if (flavour === "matcha" && FLAVOUR_SURFACES.includes(current.name)) root.dataset.flavour = "matcha";
    else root.removeAttribute("data-flavour");
    paintThemeColor();
  }
  darkQuery?.addEventListener?.("change", paintThemeColor);

  function setMode(next) {
    if (!THEMES.includes(next) || next === theme) return;
    theme = next;
    applyTheme({ fade: true });
    renderProtoBar(parse().name);
  }
  function setFlavour(next) {
    if (!["coffee", "matcha"].includes(next) || next === flavour) return;
    flavour = next;
    try { localStorage.setItem(FLAVOUR_KEY, flavour); } catch (e) { /* this session only */ }
    applyTheme({ fade: true });
    document.dispatchEvent(new CustomEvent("lcc:flavour", { detail: { flavour } }));
  }

  /** Counter menu: brands with several branches first (a heading, then each branch), then single cafés. */
  function counterMenuItems() {
    const S = store.select;
    const brands = S.partnerBrands().slice().sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0)); // pitch branch: Extraction Coffee first
    const multi = brands.filter((b) => S.branches(b.id).length > 1);
    const single = brands.filter((b) => S.branches(b.id).length === 1);
    const link = (c, label, cls = "") => html`<a role="menuitem" class="${cls}" href="${withRoom(`#/cafe/${c.id}`)}">${label}</a>`;
    return html`${multi.map((b) => html`<p class="proto-demo__group" role="presentation">${b.name}</p>${S.branches(b.id).map((c) => link(c, c.branch || c.name, "proto-demo__branch"))}`)}
      ${single.length ? html`<p class="proto-demo__group" role="presentation">Single cafés</p>${single.map((b) => link(S.branches(b.id)[0], b.name))}` : ""}`;
  }

  function renderProtoBar(active) {
    const bar = $("#proto-bar");
    bar.className = "proto-bar";
    bar.setAttribute("aria-label", "Prototype navigation");
    bar.innerHTML = html`
      <span class="proto-bar__label">Prototype</span>
      <nav class="proto-bar__nav" aria-label="Surfaces">
        ${SWITCH.map((s) => s.menu
          ? html`<div class="proto-demo proto-bar__drop">
              <button type="button" class="proto-bar__link" data-menu-toggle="proto-counter-menu" aria-expanded="false" aria-controls="proto-counter-menu" ${s.name === active ? raw('aria-current="page"') : ""}>${s.label} ▾</button>
              <div class="proto-demo__menu proto-demo__menu--start" id="proto-counter-menu" role="menu" aria-label="Choose a branch" hidden>
                ${counterMenuItems()}
              </div>
            </div>`
          : html`<a class="proto-bar__link" href="${s.href}" ${s.name === active ? raw('aria-current="page"') : ""}>${s.name === "partner" ? raw('Partner<span class="proto-bar__long">&nbsp;dashboard</span>') : s.name === "app" ? raw('<span class="proto-bar__xl">Member&nbsp;app</span><span class="proto-bar__xs">App</span>') : s.label}</a>`)}
      </nav>
      <div class="proto-bar__end">
        <div class="proto-demo">
          <button type="button" class="proto-bar__theme" data-menu-toggle="proto-demo-menu" aria-expanded="false" aria-controls="proto-demo-menu">Demo</button>
          <div class="proto-demo__menu" id="proto-demo-menu" role="menu" aria-label="Presenter" hidden>
            <button type="button" role="menuitem" data-demo="new">Start as a new member</button>
            <button type="button" role="menuitem" data-demo="mumtaz">Mumtaz: Three Pours Pass</button>
            <button type="button" role="menuitem" data-demo="pack">Alina: Classic 8 pack</button>
            <button type="button" role="menuitem" data-demo="free">Sana: free account</button>
            <button type="button" role="menuitem" data-demo="reset" class="proto-demo__reset">Reset demo</button>
          </div>
        </div>
        <button type="button" class="proto-bar__theme" data-theme-toggle aria-label="Colour theme: ${theme}. Change theme">
          ${theme === "auto" ? "Auto" : theme === "light" ? "Light" : "Dark"}
        </button>
      </div>`;
  }

  /* Presenter menu: start onboarding as a new member, or go back to Mumtaz */
  /** The switcher's menus (Counter, Demo): one open at a time. */
  function demoMenu(open, id = "proto-demo-menu") {
    document.querySelectorAll(".proto-demo__menu").forEach((m) => {
      const on = open && m.id === id;
      m.hidden = !on;
      $(`[data-menu-toggle="${m.id}"]`)?.setAttribute("aria-expanded", String(on));
      if (on) m.querySelector("[role=menuitem]").focus();
    });
  }
  const withRoom = (h) => (LCC.sync ? LCC.sync.withRoom(h) : h);
  function demoAction(which) {
    demoMenu(false);
    // App feel pass: forget what this device saved and start again from the seed
    if (which === "reset") return LCC.persist ? LCC.persist.reset() : location.reload();
    if (which === "new") {
      LCC.onboarding?.restart();
      const already = current.name === "app" && parse().path[0] === "welcome" && !parse().path[1];
      location.hash = withRoom("#/app/welcome");
      // Already on the first step's screen: no hashchange, so redraw from the top
      if (already) surfaces.app.update(["welcome"], { force: true });
    } else if (which === "free") {
      // Accounts pass: a free account (no plan, no number); "Mumtaz" goes back
      LCC.onboarding?.reset();
      store.actions.restoreDemo();
      store.actions.viewAsMember("m_sana_free");
      location.hash = withRoom("#/app");
    } else if (which === "pack") {
      // The second demo member, on a cup pack; "Mumtaz" goes back
      LCC.onboarding?.reset();
      store.actions.restoreDemo();
      store.actions.viewAsMember(LCC.data.demoPackMemberId);
      location.hash = withRoom("#/app");
    } else {
      LCC.onboarding?.reset();
      store.actions.restoreDemo();
      location.hash = withRoom("#/app");
    }
  }

  function cycleTheme() {
    setMode(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]);
    $("[data-theme-toggle]")?.focus();
  }

  document.addEventListener("keydown", (e) => {
    const menu = $(".proto-demo__menu:not([hidden])");
    if (!menu) return;
    const items = [...menu.querySelectorAll("[role=menuitem]")];
    const i = items.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); demoMenu(false); $(`[data-menu-toggle="${menu.id}"]`).focus(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus(); }
  });

  /* -------------------------------------------------------------------
     Global behaviour
     ------------------------------------------------------------------- */
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-theme-toggle]")) return cycleTheme();
    const tog = e.target.closest("[data-menu-toggle]");
    if (tog) return demoMenu(document.getElementById(tog.dataset.menuToggle)?.hidden, tog.dataset.menuToggle);
    if (e.target.closest(".proto-demo__menu a")) demoMenu(false);
    const demo = e.target.closest("[data-demo]");
    if (demo) return demoAction(demo.dataset.demo);
    if (!e.target.closest(".proto-demo")) demoMenu(false);

    const skip = e.target.closest(".skip-link");
    if (skip) { e.preventDefault(); $("#main").focus(); }
  });

  // Fit the 844px phone into shorter laptop screens without changing its layout
  function fitPhone() {
    const available = window.innerHeight - 40 /* proto bar */ - 48 /* breathing room */;
    const scale = Math.min(1, Math.max(0.6, available / 864));
    document.documentElement.style.setProperty("--phone-scale", scale.toFixed(3));
  }
  window.addEventListener("resize", fitPhone);

  /* -------------------------------------------------------------------
     Pass 1 shells
     ------------------------------------------------------------------- */
  register("app", {
    title: "Member app",
    mount(el) {
      fitPhone();
      const m = store.select.member();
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
              <div class="app-view" id="app-view">
                <div class="app-view__inner stack" style="--stack-gap:var(--space-4)">
                  <p class="eyebrow">Member app</p>
                  <h1 class="t-h2">Salaam, ${m.firstName}.</h1>
                  <div class="placeholder">
                    <span>Built in Passes 3 to 5.</span>
                    <span>Store check: <span class="num" data-bind="cups">${store.select.balance().left} of ${store.select.balance().total}</span> cups left. Kiln &amp; Bean is ${ui.statusPill("drip", { bare: true })}</span>
                  </div>
                </div>
              </div>
              <div class="toast-region" style="position:absolute" role="status" aria-live="polite"></div>
            </div>
          </div>
        </div>`;
      const cups = $('[data-bind="cups"]', el);
      const paint = () => { cups.textContent = `${store.select.balance().left} of ${store.select.balance().total}`; };
      const off = store.on("member", paint);
      const off2 = store.on("ledger", paint);
      return () => { off(); off2(); };
    },
  });

  /* App feel pass ------------------------------------------------------
     Opened from the home screen (display-mode standalone, or iOS's
     navigator.standalone): the head script has set html.is-standalone, so
     the Prototype bar is hidden and the page clears the notch and the home
     bar. A long press on Profile's version line brings the bar back
     (LCC.protoBar.toggle). */
  const STANDALONE = document.documentElement.classList.contains("is-standalone");
  // The address the page was opened with, before sync.js adds the remembered room to it
  const OPENED_WITH = location.hash;
  LCC.protoBar = {
    standalone: STANDALONE,
    /** Show the bar (with the Demo menu open) or hide it again. */
    toggle() {
      const root = document.documentElement;
      if (STANDALONE) {
        const on = !root.classList.contains("show-proto");
        root.classList.toggle("show-proto", on);
        if (on) requestAnimationFrame(() => demoMenu(true));
        return on;
      }
      demoMenu(true);
      return true;
    },
  };
  // iOS only applies :active (the pressed state) once a page listens for touches
  document.addEventListener("touchstart", () => {}, { passive: true });

  /* Offline: one quiet line while the device has no connection. Everything
     is in the one page (and the service worker's copy), so screens still open. */
  function paintOnline() {
    const line = document.getElementById("offline-line");
    const off = navigator.onLine === false;
    if (line) line.hidden = !off;
    document.documentElement.classList.toggle("is-offline", off);
  }
  window.addEventListener("online", paintOnline);
  window.addEventListener("offline", paintOnline);

  /* Boot ---------------------------------------------------------------- */
  window.addEventListener("hashchange", render);
  LCC.router = { register, navigate, render, parse };
  LCC.theme = { mode: () => theme, flavour: () => flavour, setMode, setFlavour };

  // Defer first render so later scripts (kit.js, screens) can register first.
  // Then, once that first screen has painted, the loading screen may go.
  document.addEventListener("DOMContentLoaded", () => {
    paintOnline();
    try { render(); } finally {
      requestAnimationFrame(() => requestAnimationFrame(() => window.LCC_SPLASH?.ready()));
    }
  });
})();
