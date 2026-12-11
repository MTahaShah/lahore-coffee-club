/* =====================================================================
   The Round — app-welcome.js
   First-run flow (#/app/welcome) and the card being issued
   (#/app/welcome/card).

     intro -> phone (+92) -> code (any 6 digits)
       a phone we know  -> that account, Explore (never the offer)
       a new phone      -> name -> the Pass offer (app-offer.js)
                             Get the Pass -> #/app/plan/pay -> #/app/welcome/card
                             Not now      -> Explore, a free account

   Accounts pass: the account is created at the name step with no plan
   and no membership number. The number comes with the Pass (state.js
   choosePlan), and the card screen follows any payment that gave one.
   Mumtaz stays exactly as she was; the presenter switcher's "Back to
   Mumtaz’s demo" returns to her.
   ===================================================================== */
(function () {
  "use strict";
  const LCC = window.LCC;
  const { store, fmt, ui } = LCC;
  const { html, raw, $, icon } = ui;
  const S = store.select;
  const A = store.actions;
  const REG = (LCC.appScreens = LCC.appScreens || {});

  const STEPS = ["intro", "phone", "code", "name", "offer"]; // Accounts pass: the area step is gone
  const fresh = () => ({ step: "intro", phone: "", code: "", name: "", area: "", invite: "", memberId: null, issued: false, inviteClaimed: false, sentAt: 0 });
  let ob = fresh();

  const digits = (s) => String(s).replace(/\D/g, "");
  // The number after the fixed +92: "300 1234567" (a leading 0 or 92 typed by habit is dropped)
  const formatPhone = (s) => { const d = digits(s).replace(/^(92|0)(?=3)/, "").slice(0, 10); return d.length > 3 ? `${d.slice(0, 3)} ${d.slice(3)}` : d; };
  const CODE_LEN = 6, RESEND_SECONDS = 30;
  const inviteFromUrl = () => { const q = location.hash.split("?")[1]; return q ? (new URLSearchParams(q).get("invite") || "").toUpperCase() : ""; };

  /** True while a new member is between "Get started" and their card. */
  const active = () => !!ob.memberId && !ob.issued && S.member().id === ob.memberId;
  // Explore pass: "Look around first" browses Explore signed out (no member's
  // data on screen; Tickets, Pass and Profile lead back here). Ends when the
  // new member is created, or on the Demo menu's "Back to Mumtaz's demo".
  let browsing = false;
  LCC.onboarding = {
    active,
    signedOut: () => browsing,
    /** Presenter: start over as a brand-new member. */
    restart() { ob = fresh(); ob.invite = inviteFromUrl(); },
    /** Presenter: forget the flow (Back to Mumtaz’s demo). */
    reset() { ob = fresh(); browsing = false; },
  };

  const CHECKS = {
    phone: (v) => (/^3\d{9}$/.test(digits(v)) ? "" : "Enter the 10 digits after +92, like 300 1234567."),
    code: (v) => (/^\d{6}$/.test(digits(v)) ? "" : "Enter the 6 digits from the text message."),
    name: (v) => (String(v).trim().length >= 2 ? "" : "Add the name you’d like on your card."),
    area: (v) => (v ? "" : "Choose the area you’re in most."),
    invite: (v) => (!String(v).trim() || S.inviter(v) ? "" : "That code doesn’t match a member. Check it, or leave it empty."),
  };

  /* -------------------------------------------------------------------
     Steps
     ------------------------------------------------------------------- */
  REG.welcome = (ctx) => {
    const { view } = ctx;
    // Arriving fresh (an invite link, or the switcher) after a finished flow: start over
    if (ob.issued) ob = fresh();
    if (!ob.invite) ob.invite = inviteFromUrl();
    // Came back from the payment: stay on the offer
    if (ob.memberId && ob.step === "intro") ob.step = "offer";

    const stepNo = () => STEPS.indexOf(ob.step); // 1..4 after intro; plan is 5, payment 6

    function field({ id, label, value, type = "text", inputmode, autocomplete, placeholder, hint, cls = "" }) {
      return html`<div class="field" data-field="${id}">
        <label class="field__label" for="ob-${id}">${label}</label>
        <input class="input ${cls}" id="ob-${id}" name="${id}" type="${type}" value="${value}" ${inputmode ? raw(`inputmode="${inputmode}"`) : ""} autocomplete="${autocomplete || "off"}" ${placeholder ? raw(`placeholder="${ui.esc(placeholder)}"`) : ""} aria-describedby="ob-${id}-err${hint ? ` ob-${id}-hint` : ""}">
        ${hint ? html`<p class="field__hint" id="ob-${id}-hint">${hint}</p>` : ""}
        <p class="field__error" id="ob-${id}-err"></p>
      </div>`;
    }

    function stepHtml() {
      const inviter = ob.invite && S.inviter(ob.invite);
      if (ob.step === "intro") {
        // Explore pass: the ring builds brick by brick, then the words rise
        return html`<div class="wl wl--intro">
          <div class="wl-ring">${ui.logoRing({ filled: 15, cls: "wl-ring__svg", stagger: true })}</div>
          <div class="wl-copy">
            <h1 class="wl-name" tabindex="-1">The Round</h1>
            <p class="wl-sub">Good coffee and good company, all over Lahore.</p>
            ${inviter ? html`<p class="welcome-invite">${icon("bean", { size: 18 })}<span>${inviter.firstName} invited you. You’ll both receive ${S.beans().rules.referral} Beans after your first plan or paid order.</span></p>` : ""}
          </div>
          <div class="wl-actions">
            <button type="button" class="btn btn--primary btn--block wl-pill" data-ob-next>Continue with phone number</button>
            <button type="button" class="btn btn--quiet wl-look" data-ob-look>Look around first</button>
            <p class="wl-legal">By continuing, you agree to the Terms and Privacy Policy.</p>
          </div>
        </div>`;
      }
      if (ob.step === "phone") {
        return html`<form class="wl wl-form" data-ob-form novalidate>
          <div class="wl-head">
            <h1 class="wl-title" tabindex="-1">What’s your number?</h1>
            <p class="wl-line">We’ll text you a 6-digit code to sign in.</p>
          </div>
          <div class="field wl-field" data-field="phone">
            <label class="wl-label" for="ob-phone">Phone number</label>
            <div class="wl-phone">
              <span class="wl-phone__cc num" id="ob-phone-cc">+92</span>
              <input class="wl-phone__input num" id="ob-phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel-national"
                value="${ob.phone}" placeholder="300 1234567" aria-describedby="ob-phone-cc ob-phone-err">
            </div>
            <p class="field__error" id="ob-phone-err"></p>
          </div>
          <div class="wl-foot">
            <p class="wl-note">We only use your number to sign you in and send your tickets.</p>
            <button type="submit" class="btn btn--primary btn--block wl-pill">Send code</button>
          </div>
        </form>`;
      }
      if (ob.step === "code") {
        return html`<form class="wl wl-form" data-ob-form novalidate>
          <div class="wl-head">
            <h1 class="wl-title" tabindex="-1">Enter the code</h1>
            <p class="wl-line num">Sent to +92 ${ob.phone}. <button type="button" class="wl-inline" data-ob-goto="phone">Change</button></p>
          </div>
          <div class="field wl-field" data-field="code">
            <label class="sr-only" for="ob-code">6-digit code</label>
            <div class="otp" data-otp>
              <input class="otp__input" id="ob-code" name="code" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="${CODE_LEN}"
                autocomplete="one-time-code" value="${ob.code}" aria-describedby="ob-code-err">
              <div class="otp__boxes" aria-hidden="true">${Array.from({ length: CODE_LEN }, (_, i) => html`<span class="otp__box num" data-otp-box="${i}"></span>`)}</div>
            </div>
            <p class="field__error" id="ob-code-err"></p>
          </div>
          <div class="wl-foot">
            <p class="wl-note num" data-resend aria-live="polite"></p>
            <button type="submit" class="btn btn--primary btn--block wl-pill">Continue</button>
          </div>
        </form>`;
      }
      if (ob.step === "name") {
        // Accounts pass: one name field; the invitation code waits behind a closed disclosure
        return html`<form class="wl wl-form" data-ob-form novalidate>
          <div class="wl-head">
            <h1 class="wl-title" tabindex="-1">What should we call you?</h1>
          </div>
          <div class="field wl-field" data-field="name">
            <label class="wl-label" for="ob-name">Your name</label>
            <input class="input" id="ob-name" name="name" type="text" value="${ob.name}" autocomplete="name" placeholder="Ayesha Khan" aria-describedby="ob-name-err">
            <p class="field__error" id="ob-name-err"></p>
          </div>
          ${ui.disclosure({ id: "ob-invite-panel", label: "Have an invitation code?", open: !!ob.invite, cls: "wl-invite", body: html`
            <div class="field" data-field="invite">
              <label class="sr-only" for="ob-invite">Invitation code</label>
              <input class="input num" id="ob-invite" name="invite" type="text" value="${ob.invite}" autocomplete="off" placeholder="MUMTAZ-JB9" aria-describedby="ob-invite-hint ob-invite-err">
              <p class="field__hint" id="ob-invite-hint">From the member who invited you. You both get ${S.beans().rules.referral} Beans after your first plan or paid order.</p>
              <p class="field__error" id="ob-invite-err"></p>
            </div>` })}
          <div class="wl-foot">
            <button type="submit" class="btn btn--primary btn--block wl-pill">Continue</button>
          </div>
        </form>`;
      }
      // offer: the Pass, with "Not now" (app-offer.js)
      return LCC.passOffer ? LCC.passOffer.html({ notNow: true }) : html``;
    }

    function paint({ focus = true } = {}) {
      const n = stepNo();
      $("[data-ob-body]", view).innerHTML = stepHtml().s;
      $("[data-ob-progress]", view).innerHTML = ""; // no step counter: the flow is short now (Accounts pass)
      $(".welcome", view)?.setAttribute("data-step", ob.step);
      view.scrollTop = 0;
      if (ob.step === "code") { paintOtp(); startResend(); } else stopResend();
      if (focus) requestAnimationFrame(() => ($("[data-ob-body] input:not([type=radio])", view) || $("[data-ob-body] h1", view))?.focus?.({ preventScroll: true }));
    }

    /* The six boxes mirror one real input (autocomplete="one-time-code",
       so the phone offers the code from the text message). */
    function paintOtp() {
      const inp = $("#ob-code", view);
      if (!inp) return;
      const v = ob.code;
      const focused = document.activeElement === inp;
      $$("[data-otp-box]", view).forEach((b, i) => {
        b.textContent = v[i] || "";
        b.classList.toggle("is-filled", !!v[i]);
        b.classList.toggle("is-active", focused && i === Math.min(v.length, CODE_LEN - 1));
        b.classList.toggle("has-caret", focused && i === v.length);
      });
    }

    // "Didn't get it? You can resend in 0:24." Only its own line repaints, never the input.
    let resendLeft = 0, resendTimer = null;
    function resendHtml() {
      return resendLeft > 0
        ? `Didn’t get it? You can resend in 0:${String(resendLeft).padStart(2, "0")}.`
        : `Didn’t get it? <button type="button" class="wl-inline" data-ob-resend>Resend code</button>`;
    }
        function stopResend() { clearInterval(resendTimer); resendTimer = null; }
    function startResend({ again = false } = {}) {
      if (again || !ob.sentAt) ob.sentAt = Date.now();
      stopResend();
      const tick = () => {
        resendLeft = Math.max(0, RESEND_SECONDS - Math.floor((Date.now() - ob.sentAt) / 1000));
        // Announce only the moment resending becomes possible, not every second
        const n = $("[data-resend]", view);
        if (n) { n.setAttribute("aria-live", resendLeft > 0 ? "off" : "polite"); n.innerHTML = resendHtml(); }
        if (resendLeft <= 0) stopResend();
      };
      tick();
      if (resendLeft > 0) resendTimer = setInterval(tick, 1000);
    }

    function showError(id, msg) {
      const f = $(`[data-field="${id}"]`, view);
      if (!f) return;
      f.dataset.invalid = String(!!msg);
      const err = $(".field__error", f);
      if (err) err.textContent = msg;
      $("input", f)?.setAttribute("aria-invalid", String(!!msg));
    }

    const go = (step) => { ob.step = step; paint(); };
    const $$ = (sel, root) => Array.from(root.querySelectorAll(sel));

    function next() {
      if (ob.step === "intro") return go("phone");
      if (ob.step === "phone") {
        const msg = CHECKS.phone(ob.phone);
        showError("phone", msg);
        if (msg) return $("#ob-phone", view).focus();
        // BACKEND: POST /auth/otp { phone: "+92" + digits } (sends the text)
        ob.code = ""; ob.sentAt = 0;
        return go("code");
      }
      if (ob.step === "code") {
        const msg = CHECKS.code(ob.code);
        showError("code", msg);
        if (msg) return $("#ob-code", view).focus();
        // BACKEND: POST /auth/verify { phone, code } -> session. Prototype: any 6 digits pass
        // Accounts pass: a phone we know signs in to that account, straight to Explore (no offer)
        const known = S.memberByPhone(ob.phone);
        if (known) {
          browsing = false;
          if (S.member().id !== known.id) A.viewAsMember(known.id);
          ob.issued = true; // the flow is over: a fresh start next time
          return ctx.go("#/app", { replace: true });
        }
        return go("name");
      }
      if (ob.step === "name") {
        const bad = ["name", "invite"].find((id) => CHECKS[id](ob[id]));
        ["name", "invite"].forEach((id) => showError(id, CHECKS[id](ob[id])));
        if (bad === "invite") { const d = $("[data-disclosure]", view); if (d?.getAttribute("aria-expanded") === "false") d.click(); }
        if (bad) return $(`#ob-${bad}`, view).focus();
        const [firstName, ...rest] = ob.name.trim().split(/\s+/);
        const profile = { firstName, lastName: rest.join(" "), phone: `+92 ${digits(ob.phone).slice(0, 3)} ${digits(ob.phone).slice(3)}`, area: null };
        // Went back a step after creating the account: update it, don't make another.
        // A new account is free (no plan, no number) until it gets the Pass.
        if (ob.memberId && S.member().id === ob.memberId) A.updateNewMember(ob.memberId, profile);
        else ob.memberId = A.beginNewMember(profile).id;
        browsing = false; // signed in now: the new account's own app
        // Joined with a code: the inviter sees "Joined" now, "Rewarded" after the first plan or paid order
        if (ob.invite && !ob.inviteClaimed) ob.inviteClaimed = A.claimInvite(ob.invite).ok;
        return go("offer");
      }
    }

    function onInput(e) {
      const t = e.target;
      if (t.name === "phone") { const v = formatPhone(t.value); if (v !== t.value) t.value = v; ob.phone = v; }
      else if (t.name === "code") {
        const v = digits(t.value).slice(0, CODE_LEN);
        if (v !== t.value) t.value = v;
        ob.code = v;
        paintOtp();
        if (v.length === CODE_LEN) { showError("code", ""); next(); return; }
      } else if (t.name === "name") ob.name = t.value;
      else if (t.name === "invite") ob.invite = t.value.toUpperCase().replace(/\s+/g, "");
      else return;
      if (CHECKS[t.name] && t.closest(".field")?.dataset.invalid === "true") showError(t.name, CHECKS[t.name](ob[t.name]));
    }
    function onFocusOut(e) {
      const t = e.target;
      if (t.name && t.name !== "area" && t.value && CHECKS[t.name]) showError(t.name, CHECKS[t.name](ob[t.name]));
    }
    function onSubmit(e) {
      if (!e.target.matches("[data-ob-form]")) return;
      e.preventDefault();
      next();
    }
    function onClick(e) {
      if (e.target.closest("[data-ob-next]")) return next();
      // The offer: "Get the Pass" opens the payment; "Not now" keeps a free account
      if (LCC.passOffer?.handle(e, ctx)) return;
      if (e.target.closest("[data-po-not]")) { ob.issued = true; return ctx.go("#/app", { replace: true }); }
      if (e.target.closest("[data-ob-look]")) { browsing = true; return ctx.go("#/app", { replace: true }); }
      if (e.target.closest("[data-ob-resend]")) {
        // BACKEND: POST /auth/otp again
        startResend({ again: true });
        ui.toast("We sent a new code.");
        return $("#ob-code", view)?.focus();
      }
      const to = e.target.closest("[data-ob-goto]");
      if (to) return go(to.dataset.obGoto);
      if (e.target.closest("[data-ob-back]")) {
        const i = STEPS.indexOf(ob.step);
        if (i > 0) go(STEPS[i - 1]);
        else ctx.back("#/app");
      }
    }

    return {
      html: html`
        <div class="flow welcome">
          <div class="screen-bar">
            <button type="button" class="icon-btn" data-ob-back aria-label="Back">${icon("chevronLeft")}</button>
            <span data-ob-progress></span>
          </div>
          <div class="app-screen flow__body" data-ob-body></div>
        </div>`.s,
      mount() {
        paint({ focus: false });
        view.addEventListener("input", onInput);
        view.addEventListener("change", onInput);
        const onOfferChange = (e) => LCC.passOffer?.handle(e, ctx);
        view.addEventListener("change", onOfferChange);
        view.addEventListener("focusout", onFocusOut);
        view.addEventListener("submit", onSubmit);
        view.addEventListener("click", onClick);
        // The code boxes show the caret only while the real input has focus
        const onFocus = (e) => { if (e.target.id === "ob-code") paintOtp(); };
        view.addEventListener("focusin", onFocus);
        view.addEventListener("focusout", onFocus);
        document.addEventListener("selectionchange", paintOtp);
        return () => {
          stopResend();
          view.removeEventListener("focusin", onFocus);
          view.removeEventListener("focusout", onFocus);
          document.removeEventListener("selectionchange", paintOtp);
          view.removeEventListener("input", onInput);
          view.removeEventListener("change", onInput);
          view.removeEventListener("change", onOfferChange);
          view.removeEventListener("focusout", onFocusOut);
          view.removeEventListener("submit", onSubmit);
          view.removeEventListener("click", onClick);
        };
      },
    };
  };

  /* -------------------------------------------------------------------
     The card is issued (#/app/welcome/card)
     ------------------------------------------------------------------- */
  REG.issued = (ctx) => {
    const m = ctx.member();
    if (!m.plan || m.memberNo == null) return { redirect: "#/app" };
    // Bought from a gathering's "Get the Pass to book": offer the way back to it
    const back = LCC.appPlan?.draft.returnTo ? S.brandGathering(LCC.appPlan.draft.returnTo) : null;
    // Done: the tab bar comes back from here on
    const first = !ob.issued;
    ob.issued = true;
    const c = S.club(m.id);
    const p = S.memberPlan(m);
    const inviter = ob.invite && S.inviter(ob.invite);
    return {
      html: html`
        <div class="app-screen issued">
          <div class="issued__card">${LCC.memberCard(m.id, { issuing: true })}</div>
          <div class="issued__text">
            <h1 class="wl-title" tabindex="-1">You’re in. You’re <span class="num">${fmt.lcc(m.memberNo)}</span>.</h1>
            <p class="t-body t-muted">${c.founding
              ? `That makes you one of our Founding Members, the first ${store.getState().club.foundingLimit}. It stays on your card for good.`
              : "Your number is yours for as long as you’re a member."}</p>
            <p class="t-small t-muted num">${p.type === "pass" ? `${S.planLabel(m)} · ${Math.round(S.planConfig().pass.discount * 100)}% off ${S.passTier(m).dailyLimit === 1 ? "one coffee" : `${S.passTier(m).dailyLimit} coffees`} a day` : `${S.planLabel(m)} · ${fmt.cups(S.balance(m.id).total)} · ${S.planDateLine(m)}`}.</p>
            ${inviter && m.invitedBy ? html`<p class="t-small num beans-plus">${icon("bean", { size: 16 })}+${S.beans().rules.referral} Beans, from ${inviter.firstName}’s invitation</p>` : ""}
          </div>
          <div class="issued__actions">
            ${back
              ? html`<button type="button" class="btn btn--primary btn--block wl-pill" data-issued-go="#/app/gatherings/${back.id}">Back to ${back.title}</button>
                <button type="button" class="btn btn--quiet wl-look" data-issued-go="#/app/pass">Show my pass</button>`
              : html`<button type="button" class="btn btn--primary btn--block wl-pill" data-issued-go="#/app/pass">Show my pass</button>`}
          </div>
        </div>`.s,
      mount() {
        const onClick = (e) => {
          const b = e.target.closest("[data-issued-go]");
          if (!b) return;
          if (LCC.appPlan) LCC.appPlan.draft.returnTo = null;
          ctx.go(b.dataset.issuedGo, { replace: true });
        };
        requestAnimationFrame(() => $(".issued .wl-title", ctx.view)?.focus({ preventScroll: true }));
        ctx.view.addEventListener("click", onClick);
        return () => ctx.view.removeEventListener("click", onClick);
      },
    };
  };
})();
