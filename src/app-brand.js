/* =====================================================================
   Three Pours — app-brand.js
   Member app: a brand partner's page (#/app/cafes/doubleshot, also
   reached from any branch's row or pin). Your cups, the drinks menu with
   a Hot / Iced toggle (menu prices), ordering ("Use a cup"), branches.

   Cups belong to the brand, not a branch: they work at every branch.
   "Use a cup at the counter" only tells the counter what you'd like; the
   cup is spent when the counter redeems your code (store.actions.placeOrder
   / redeem). "Order for pickup" opens the pickup flow (app-order.js).
   ===================================================================== */
(function () {
  "use strict";
  const LCC = window.LCC;
  const { store, fmt, ui } = LCC;
  const { html, raw, $, $$, icon } = ui;
  const S = store.select;
  const A = store.actions;
  const REG = (LCC.appScreens = LCC.appScreens || {});

  let menuTemp = "hot"; // the menu's Hot / Iced toggle, kept between visits

  REG.brand = (ctx, brandId) => {
    const { view, el } = ctx;
    const b = S.brand(brandId);
    const band = () => S.bandAt(undefined, b.id);
    const cover = S.band(band()).maxPrice;
    const sections = [...new Set(b.menu.map((d) => d.section))];
    let sheet = null;
    let picked = null; // { item, temp } while the order sheet is open
    let onScroll = null;

    /** The member's cups at this brand (any branch): the plan the counter would use, and how many. */
    const cups = () => {
      const chk = S.counterCheck(ctx.member().id, S.branches(b.id)[0].id);
      const opt = chk.options.find((o) => o.here > 0 && !o.plan.paused) || chk.options[0] || null;
      return { opt, here: opt && !opt.plan.paused ? opt.here : 0 };
    };
    const canUse = () => cups().here > 0;
    const priceTag = (item, temp) => {
      const p = S.drinkPrice(b.id, item, temp, band());
      if (S.isPass()) return html`<span class="badge">${p.band ? p.band.label : "Above Reserve"}</span>`; // the Pass takes any drink
      return p.included ? html`<span class="badge">${p.band.label}</span>` : html`<span class="badge badge--top num">Cup + ${fmt.rs(p.topUp)}</span>`;
    };

    /** What this drink costs the member: the Pass's member price, or what a cup covers. */
    const coverLine = (p) => (LCC.onboarding?.signedOut?.() ? `Members: ${S.memberOffer(b.id).short}, one a day` : S.isPass()
      ? `Member offer: ${S.memberOffer(b.id).short} with ${S.passTier().name}${S.passToday().used ? " tomorrow; today it’s full price" : ", at the counter"}.`
      : p.included ? "Included in your cup." : `Cup + ${fmt.rs(p.topUp)}. Your cups cover up to ${fmt.rs(cover)}; you pay the difference at the till.`);

    /* ---------------- Your cups ---------------- */
    function cupsText() {
      // Signed out ("Look around first"): the plain offer, nobody's cups (Explore pass)
      if (LCC.onboarding?.signedOut?.()) return html`<p class="tp-row__title">Members: ${S.memberOffer(b.id).short}</p>
          <p class="tp-row__line">One a day at any of the ${S.branches(b.id).length} branches. Sign in to see yours.</p>`;
      const m = ctx.member();
      if (S.isFree(m)) return html`<p class="tp-row__title">${S.memberOffer(b.id).percent}% off with the Pass</p>
          <p class="tp-row__line"><a class="po-link" href="#/app/offer">Get the Pass</a></p>`;
      const { opt, here } = cups();
      if (S.isPass()) {
        const t = S.passToday();
        const offer = S.memberOffer(b.id);
        return html`<p class="tp-row__title num">${t.used ? "Today’s member coffee is used" : t.limit > 1 ? `${t.left} of ${t.limit} member coffees left today` : "Today’s member coffee: available"}</p>
          <p class="tp-row__line">${S.planLabel(m)} · ${t.used ? "Back tomorrow; another one today is full price." : `Your member offer here: ${offer.text}, at any of the ${S.branches(b.id).length} branches. ${b.name} sets it.`}</p>`;
      }
      if (!opt) {
        return html`<p class="tp-row__title">${m.plan ? `No cups for ${b.name} on your plan.` : "No plan yet."}</p>
          <p class="tp-row__line">${m.plan ? `Your ${S.planLabel(m)} doesn’t cover ${b.name}.` : "Choose a plan to have your coffee here."}</p>`;
      }
      const type = opt.plan.type;
      const line = type === "brand" ? S.brandBalanceLine()
        : type === "explorer" ? (opt.why === "pack-daily" ? "Today’s pack cup is used" : `${fmt.cups(here)} left on your pack · any branch`)
        : `${here} of ${opt.reserved || here} reserved here · any branch`;
      const sub = here > 0 ? "Pick a drink below, or just show your pass at the counter."
        : opt.why === "pack-daily" ? "One cup a day from a pack. The next one is tomorrow."
        : `No cups left here. ${S.planDateLine(m)}.`;
      return html`<p class="tp-row__title num">${line}</p>
        <p class="tp-row__line num">${S.planLabel(m)} · ${sub}</p>`;
    }

    const cupsHtml = () => { const t = cupsText(); return html`<div class="tp-row tpc-cups"><span class="tp-row__tile" aria-hidden="true">${icon("cup", { size: 20 })}</span><span class="tp-row__main">${t}</span></div>`; };
    /* ---------------- Menu ---------------- */
    // Matcha mode puts the Matcha section first; coffee keeps the brand's order
    const menuSections = () => (LCC.theme?.flavour() === "matcha"
      ? [...sections.filter((x) => /matcha/i.test(x)), ...sections.filter((x) => !/matcha/i.test(x))]
      : sections);
    function menuHtml() {
      return html`${menuSections().map((sec) => {
        const items = b.menu.filter((d) => d.section === sec && d[menuTemp] != null);
        if (!items.length) return "";
        return html`<section class="tpc-panel" aria-label="${sec}">
          <h3 class="tpc-sec">${sec}</h3>
          <ul role="list" class="tp-list tpc-menu">
            ${items.map((d) => html`<li>
              <button type="button" class="tpc-drink" data-drink="${d.id}" aria-haspopup="dialog" aria-controls="order-sheet">
                <span class="tpc-drink__name">${S.drinkLabel(d, menuTemp)}${d.hot != null && d.iced != null ? "" : html`<span class="tp-meta">${d.hot != null ? "hot only" : "iced only"}</span>`}</span>
                <span class="tpc-drink__price num">${fmt.rs(d[menuTemp])}</span>
              </button>
            </li>`)}
          </ul>
        </section>`;
      })}`;
    }
    /* ---------------- Branches ---------------- */
    function branchesHtml() {
      return html`<ul role="list" class="tp-list">
        ${S.branches(b.id).map((c) => {
          const open = S.openState(c);
          return html`<li>
            <button type="button" class="tp-row tpc-branch" data-open-cafe="${c.id}" aria-label="${c.branch}. ${open.label}. ${fmt.statusLabel(c.status)}. Details">
              <span class="tp-row__main"><span class="tp-row__title">${c.branch}</span><span class="tp-row__line num">${open.label} · ${c.distanceKm} km</span></span>
              <span class="tpc-busy" data-status="${c.status}" data-live-status="${c.id}" data-live-time="0"><span class="tp-dot" aria-hidden="true"></span><span class="status__label">${fmt.statusLabel(c.status)}</span></span>
            </button>
          </li>`;
        })}
      </ul>`;
    }
    /* ---------------- Order sheet ---------------- */
    function sheetHtml() {
      const { item, temp } = picked;
      const p = S.drinkPrice(b.id, item, temp, band());
      const both = item.hot != null && item.iced != null;
      const use = canUse();
      return ui.sheetPanel({
        id: "order-title", cls: "order-sheet",
        title: html`<span data-order-name>${S.drinkLabel(item, temp)}</span>`,
        subtitle: html`<span class="num" data-order-price>${fmt.rs(p.price)} at the counter · ${p.band ? p.band.label : "Above Reserve"}</span>`,
        body: html`${both
            ? ui.segmented({ name: "ordertemp", label: "Hot or iced", value: p.temp, options: [{ value: "hot", label: "Hot" }, { value: "iced", label: "Iced" }] })
            : html`<p class="tp-row__line">${item.hot != null ? "Served hot." : "Served iced."}</p>`}
          <p class="order-sheet__cover num" data-order-cover>${coverLine(p)}</p>
          ${use ? html`<p class="t-small t-faint">Or show your pass at the counter: they see this drink when they scan it. Nothing is spent until then.</p>`
            : S.isPass() ? html`<p class="t-small t-faint">Or show your pass: the counter sees this drink and takes off the café’s member offer.</p>`
            : html`<p class="tp-row__line">No cups to use here right now. You can still order and pay for it.</p>`}`,
        foot: html`<button type="button" class="btn btn--primary btn--block" data-pickup-order>Order for pickup</button>
          ${use ? html`<button type="button" class="btn btn--secondary btn--block" data-use-cup>Use a cup at the counter</button>`
            : S.isPass() ? html`<button type="button" class="btn btn--secondary btn--block" data-use-cup>Have it at the counter</button>` : ""}
          <button type="button" class="btn btn--quiet is-muted btn--block" data-skip-order>Skip, I’ll order at the counter</button>`,
      });
    }

    function openOrder(btn, drinkId) {
      const item = S.menuItem(b.id, drinkId);
      picked = { item, temp: S.servedTemp(item, menuTemp) };
      btn.focus(); // closing returns here (Safari doesn't focus on tap)
      sheet.innerHTML = sheetHtml().s;
      ui.openSheet(sheet);
    }
    function paintOrder() {
      const { item, temp } = picked;
      const p = S.drinkPrice(b.id, item, temp, band());
      $("[data-order-name]", sheet).textContent = S.drinkLabel(item, temp);
      $("[data-order-price]", sheet).textContent = `${fmt.rs(p.price)} at the counter · ${p.band ? p.band.label : "Above Reserve"}`;
      $("[data-order-cover]", sheet).textContent = coverLine(p);
    }

    function onSheetClick(e) {
      const seg = e.target.closest('[data-segmented="ordertemp"] .segmented__option');
      if (seg) { ui.selectSegment(seg.parentElement, seg.dataset.value); picked.temp = seg.dataset.value; paintOrder(); return; }
      if (e.target.closest("[data-use-cup]")) {
        A.placeOrder({ brandId: b.id, drinkId: picked.item.id, temp: picked.temp });
        ctx.go("#/app/pass");
        return;
      }
      if (e.target.closest("[data-pickup-order]")) {
        LCC.appOrder?.start({ brandId: b.id, drinkId: picked.item.id, temp: picked.temp });
        ctx.go("#/app/order");
        return;
      }
      if (e.target.closest("[data-skip-order]")) { A.placeOrder({}); ctx.go("#/app/pass"); return; }
    }

    function onClick(e) {
      const tb = e.target.closest("[data-cafe-tab]");
      if (tb) {
        LCC.cafePage.tabs[b.id] = tb.dataset.cafeTab;
        $$("[data-cafe-tab]", view).forEach((x) => x.setAttribute("aria-pressed", String(x === tb)));
        $(`#cafe-panel-${b.id}`, view).innerHTML = panelHtml().s;
        return;
      }
      const seg = e.target.closest('[data-segmented="menutemp"] .segmented__option');
      if (seg) {
        if (seg.dataset.value === menuTemp) return;
        menuTemp = seg.dataset.value;
        ui.selectSegment(seg.parentElement, menuTemp);
        $("[data-menu]", view).innerHTML = menuHtml().s;
        return;
      }
      const d = e.target.closest("[data-drink]");
      if (d) { openOrder(d, d.dataset.drink); return; }
    }

    const tab = () => LCC.cafePage.tabs[b.id] || "menu";
    function panelHtml() {
      const t = tab();
      if (t === "gatherings") return LCC.cafePage.gatheringRows(S.brandGatherings({ brandId: b.id }).filter((g) => !g.past && !g.inviteOnly));
      if (t === "about") return html`<p class="tp-meta">${b.line}</p>
          <div data-branches>${branchesHtml()}</div>
          <div class="tp-list" data-brand-cups>${cupsHtml()}</div>
          <p class="tpg-demo">${b.menuNote}</p>`;
      return html`<p class="tp-meta tpc-offer num" data-here-line>${LCC.cafePage.offerLine(ctx, b.id)}</p>
        <div class="tpc-temp">
          <span class="tp-meta">Menu prices</span>
          ${ui.segmented({ name: "menutemp", label: "Hot or iced drinks", value: menuTemp, options: [{ value: "hot", label: "Hot" }, { value: "iced", label: "Iced" }] })}
        </div>
        <div class="tpc-panel" data-menu>${menuHtml()}</div>
        <p class="tpg-demo">${b.menuNote}</p>`;
    }
    const paintPanel = () => { const p = $(`#cafe-panel-${b.id}`, view); if (p && !p.contains(document.activeElement)) p.innerHTML = panelHtml().s; };
    const repaintMine = () => {
      const set = (sel, markup) => { const n = $(sel, view); if (n) n.innerHTML = markup.s; };
      set("[data-brand-cups]", cupsHtml());
    };

    return {
      html: html`
        <div class="tpg tpc tp-full brand-page">
          <div class="tpg-hero">
            ${raw(LCC.drawings.svg("cafe", { cls: "tpc-pic", label: false }))}
            <button type="button" class="tp-back" data-sheet-close aria-label="Back">${icon("chevronLeft", { size: 20 })}</button>
          </div>
          <div class="tpg-body">
            <div class="tpg-intro">
              <h1 class="tpg-title" tabindex="-1" data-detail-title>${b.name}</h1>
              <p class="tp-meta tpg-line">${S.branches(b.id).length} branches across Lahore</p>
              ${(() => { const c0 = S.branches(b.id).slice().sort((x, y) => x.distanceKm - y.distanceKm)[0]; return html`<p class="tp-meta tpg-line">Nearest: ${c0.branch}</p>${LCC.cafePage.busyHtml(c0)}`; })()}
            </div>
            ${LCC.cafePage.segHtml(b.id, tab())}
            <div class="tpc-panel" id="cafe-panel-${b.id}" aria-live="polite">${panelHtml()}</div>
          </div>
          <div class="tp-bar">${LCC.cafePage.passBarHtml(ctx)}</div>
        </div>`.s,
      mount() {
        sheet = document.createElement("div");
        sheet.className = "sheet";
        sheet.id = "order-sheet";
        sheet.setAttribute("role", "dialog");
        sheet.setAttribute("aria-modal", "true");
        sheet.setAttribute("aria-labelledby", "order-title");
        sheet.setAttribute("aria-hidden", "true");
        $(".phone__screen", el).appendChild(sheet);
        sheet.addEventListener("click", onSheetClick);
        view.addEventListener("click", onClick);
        const onFlavour = () => { const n = $("[data-menu]", view); if (n) n.innerHTML = menuHtml().s; };
        document.addEventListener("lcc:flavour", onFlavour);
        return () => {
          ui.closeSheet(sheet);
          sheet.remove();
          view.removeEventListener("click", onClick);
          document.removeEventListener("lcc:flavour", onFlavour);
        };
      },
      on: {
        ledger: (p) => { repaintMine(p); const n = $("[data-here-line]", view); if (n) n.innerHTML = LCC.cafePage.offerLine(ctx, b.id).s; },
        member: repaintMine,
        plan: repaintMine,
        tick: () => { const n = $("[data-branches]", view); if (n) n.innerHTML = branchesHtml().s; },
      },
    };
  };
})();
