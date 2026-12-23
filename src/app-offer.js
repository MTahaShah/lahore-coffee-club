/* =====================================================================
   Three Pours — app-offer.js
   Accounts pass: the Pass offer. One calm screen, three places:
     - sign-up, right after the name step (app-welcome.js), with "Not now"
     - the Pass tab of a free account (app.js), without "Not now"
     - #/app/offer and #/app/offer/:gatheringId (a gathering's "Get the
       Pass to book", a café page's "Get the Pass", Profile), without it
   "Get the Pass" opens the payment for the chosen tier (app-plan.js);
   the payment gives the membership number and the card is issued next
   (#/app/welcome/card), then the Pass tab or "Back to <gathering>".
   Prices and names come from PLAN_CONFIG. No savings figures.
   ===================================================================== */
(function () {
  "use strict";
  const LCC = window.LCC;
  const { store, fmt, ui } = LCC;
  const { html, raw, $ } = ui;
  const S = store.select;
  const REG = (LCC.appScreens = LCC.appScreens || {});

  let tier = "pass"; // the plan row picked; Pass by default

  const shortName = (T) => T.name.replace(/^Three Pours\s+/, "");
  const perDay = (T) => (T.dailyLimit === 1 ? "1 member coffee a day" : `${T.dailyLimit} a day, bring a friend`);

  /** The offer's markup. notNow: sign-up only. headingTag: h1 on its own screen. */
  function offerHtml({ notNow = false, from = null } = {}) {
    const cfg = S.planConfig();
    const P = cfg.pass, X = cfg.plus;
    const pct = Math.round(P.discount * 100);
    const g = from ? S.brandGathering(from) : null;
    const row = (T) => html`<label class="po-plan">
      <input class="sr-only" type="radio" name="po-tier" value="${T.tier}" ${tier === T.tier ? raw("checked") : ""}>
      <span class="po-plan__main">
        <span class="po-plan__name">${shortName(T)}</span>
        <span class="po-plan__line">${perDay(T)}</span>
      </span>
      <span class="po-plan__price num">${fmt.rs(T.price)} a month</span>
    </label>`;
    return html`<div class="wl po" data-po>
      <div class="po-ring">${ui.logo("mark", { label: null, cls: "po-ring__svg" })}</div>
      <div class="wl-head">
        <h1 class="wl-title" tabindex="-1">${P.name}</h1>
        <p class="wl-line">${pct}% off a coffee a day at every partner café, and the right to book every gathering.</p>
      </div>
      ${g ? html`<p class="po-for">To book ${g.title}</p>` : ""}
      <ul class="po-points" role="list">
        <li>${pct}% off at the till, every day</li>
        <li>Book workshops and gatherings</li>
        <li>Cancel any time</li>
      </ul>
      <fieldset class="po-plans">
        <legend class="sr-only">Choose a plan</legend>
        ${row(P)}${row(X)}
      </fieldset>
      <div class="wl-foot po-foot">
        <button type="button" class="btn btn--primary btn--block wl-pill" data-po-get="${from || ""}">Get the Pass</button>
        ${notNow ? html`<button type="button" class="btn btn--quiet wl-look" data-po-not>Not now</button>` : ""}
      </div>
    </div>`;
  }

  /** Delegated clicks and changes for any offer on screen. Returns true when handled. */
  function handle(e, ctx) {
    const t = e.target;
    if (t.name === "po-tier") { tier = t.value; return true; }
    const get = t.closest?.("[data-po-get]");
    if (get) {
      LCC.appPlan.start({ mode: "pass" });
      LCC.appPlan.draft.passTier = tier;
      LCC.appPlan.draft.returnTo = get.dataset.poGet || null; // a gathering to go back to after the card
      ctx.go("#/app/plan/pay");
      return true;
    }
    return false;
  }

  LCC.passOffer = { html: offerHtml, handle };

  /* #/app/offer(/:gatheringId): the offer on its own (no "Not now") */
  REG.offer = (ctx, from) => {
    const { view } = ctx;
    if (!S.isFree()) return { redirect: from ? `#/app/gatherings/${from}` : "#/app/pass" };
    const onEvent = (e) => handle(e, ctx);
    return {
      html: html`<div class="flow welcome" data-step="offer">
          <div class="screen-bar">
            <button type="button" class="icon-btn" data-back="${from ? `#/app/gatherings/${from}` : "#/app"}" aria-label="Back">${ui.icon("chevronLeft")}</button>
          </div>
          <div class="app-screen flow__body">${offerHtml({ from })}</div>
        </div>`.s,
      mount() {
        view.addEventListener("click", onEvent);
        view.addEventListener("change", onEvent);
        requestAnimationFrame(() => $(".wl-title", view)?.focus({ preventScroll: true }));
        return () => { view.removeEventListener("click", onEvent); view.removeEventListener("change", onEvent); };
      },
    };
  };
})();
