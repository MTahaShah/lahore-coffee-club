/* =====================================================================
   The Round — app-gatherings.js
   Café gatherings (Community-first pass): ticketed workshops, cuppings
   and Circles that a partner café hosts in its quiet hours. Every ticket
   includes one coffee, paid to the café when the guest checks in at the
   counter (an event-cup ledger entry). All listings are demo data
   (data.js, brand.gatherings).

     #/app/gatherings              the tab (app-circles.js draws it: these
                                   cards and My tickets lead, Circles follow)
     #/app/gatherings/:id          a gathering: host, branch, time, seats,
                                   what's included, Book a seat
     #/app/gatherings/:id/book     simulated payment (same as pickups)
     #/app/tickets/:ticketId       a booked seat, with its QR

   Shared: LCC.appGatherings.cardHtml / listHtml / ticketsHtml.
   ===================================================================== */
(function () {
  "use strict";
  const LCC = window.LCC;
  const { store, fmt, ui } = LCC;
  const { html, raw, $, icon } = ui;
  const S = store.select;
  const A = store.actions;
  const REG = (LCC.appScreens = LCC.appScreens || {});

  const sameDay = (a, b = Date.now()) => new Date(a).toDateString() === new Date(b).toDateString();
  const dayLabel = (ts) => {
    if (sameDay(ts)) return "Today";
    if (sameDay(ts, Date.now() + 24 * 60 * 60 * 1000)) return "Tomorrow";
    return new Date(ts).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  };
  const when = (g) => `${dayLabel(g.at)} · ${fmt.time(g.at)}`;
  const branchName = (g) => (g.cafe?.branch ? `${g.brand?.name || g.cafe.name} · ${g.cafe.branch.split(" · ")[0]}` : g.place);
  // Signed out ("Look around first"): nobody's ticket shows (Explore pass)
  const mineOf = (g) => (LCC.onboarding?.signedOut?.() ? null : g.mine);
  const seatsLine = (g) => (mineOf(g) ? "Your seat is booked" : g.past ? "Finished" : g.left <= 0 ? "Full" : `${g.left} of ${g.seats} seats left`);
  // Versailles titles are five words at most (BRAND.md); longer ones are Montserrat
  const titleCls = (t) => (t.split(/\s+/).length <= 5 ? "t-title" : "t-h2 g-title--long");

  /** One gathering as a card: a link to its page. */
  function cardHtml(g) {
    return html`<li><a class="card gcard" href="#/app/gatherings/${g.id}">
      <span class="eyebrow gcard__when num">${g.typeLabel} · ${when(g)}</span>
      <span class="gcard__title">${g.title}</span>
      <span class="t-small t-muted">${branchName(g)}</span>
      <span class="gcard__foot t-small num">
        ${mineOf(g) ? html`<span class="badge">Booked</span>` : html`<span>${g.past ? "Finished" : g.left <= 0 ? "Full" : `${g.left} seats left`} · ${fmt.rs(g.price)}, coffee included</span>`}
      </span>
    </a></li>`;
  }
  const listHtml = (list) => (list.length
    ? html`<ul role="list" class="glist">${list.map(cardHtml)}</ul>`
    : html`<p class="t-small t-muted">New gatherings are announced here first.</p>`);

  /** My tickets: booked seats still to come (or today's), each a link to its QR. */
  function ticketsHtml() {
    // Accounts pass: a free account books nothing, so this is where the Pass is offered
    if (S.isFree() && !LCC.onboarding?.signedOut?.()) return html`<div class="g-free">
      <p class="t-body">Your tickets will show here once you have the Pass.</p>
      <a class="btn btn--secondary" href="#/app/offer">Get the Pass</a>
    </div>`;
    const list = S.ticketsOf().filter((x) => !x.gathering.past || sameDay(x.gathering.at));
    if (!list.length) return "";
    return html`<ul role="list" class="glist">${list.map(({ ticket, gathering: g, checkIn }) => html`<li>
      <a class="card gcard gcard--ticket" href="#/app/tickets/${ticket.id}">
        <span class="gcard__qr" aria-hidden="true">${icon("qr", { size: 22 })}</span>
        <span class="gcard__main">
          <span class="gcard__title">${g.title}</span>
          <span class="t-small t-muted num">${when(g)} · ${branchName(g)}</span>
          <span class="t-small num">${checkIn ? `Checked in ${fmt.time(checkIn.at)}` : `Ticket ${S.ticketRef(ticket)} · show it at the counter`}</span>
        </span>
        <span class="circle-card__chev" aria-hidden="true">${icon("chevronRight", { size: 20 })}</span>
      </a></li>`)}</ul>`;
  }

  LCC.appGatherings = { cardHtml, listHtml, ticketsHtml, when, branchName };

  /* -------------------------------------------------------------------
     #/app/gatherings/:id
     ------------------------------------------------------------------- */
  REG.gathering = (ctx, id) => {
    const { view } = ctx;
    if (!S.brandGathering(id)) return { redirect: "#/app/gatherings" };
    const g = () => S.brandGathering(id);

    function actionHtml() {
      const x = g();
      if (mineOf(x)) return html`<a class="btn btn--primary btn--block" href="#/app/tickets/${x.mine.id}">See your ticket</a>
        <p class="t-micro t-faint">${x.checkedIn ? `Checked in at ${fmt.time(x.checkedIn.at)}.` : "Show the QR, or give your name, at the counter."}</p>`;
      if (x.past) return html`<button type="button" class="btn btn--secondary btn--block" disabled>This one has finished</button>`;
      if (x.left <= 0) return html`<button type="button" class="btn btn--secondary btn--block" disabled>Every seat is taken</button>
        <p class="t-micro t-faint">The next one is announced here first.</p>`;
      // Accounts pass: a free account sees everything, but booking starts with the Pass
      if (S.isFree() && !LCC.onboarding?.signedOut?.()) return html`<a class="btn btn--primary btn--block" href="#/app/offer/${x.id}">Get the Pass to book</a>
        <p class="t-micro t-faint num">${x.left} of ${x.seats} seats left. Tickets are ${fmt.rs(x.price)}, one coffee included.</p>`;
      return html`<a class="btn btn--primary btn--block num" href="#/app/gatherings/${x.id}/book">Book a seat · ${fmt.rs(x.price)}</a>
        <p class="t-micro t-faint num">${x.left} of ${x.seats} seats left. One coffee included.</p>`;
    }
    const paint = () => { const n = $("[data-g-action]", view); if (n) n.innerHTML = actionHtml().s; const s = $("[data-g-seats]", view); if (s) s.textContent = seatsLine(g()); };

    const x = g();
    const offer = S.memberOffer(x.brandId);
    const host = { firstName: x.host.name.split(" ")[0], lastName: x.host.name.split(" ")[1] || "" };
    return {
      html: html`
        <div class="cafe-detail gathering">
          <div class="screen-bar">
            <button type="button" class="icon-btn" data-back="#/app/gatherings" aria-label="Back">${icon("arrowLeft")}</button>
          </div>
          <div class="app-screen cafe-detail__body">
            <div class="stack" style="--stack-gap:var(--space-2)">
              <p class="eyebrow">${x.typeLabel} · ${x.brand.name}</p>
              <h1 class="${titleCls(x.title)}" tabindex="-1" data-g-title>${x.title}</h1>
              <p class="t-body t-muted">${x.line}</p>
            </div>
            <dl class="facts">
              <div><dt>${icon("calendar", { size: 18 })}<span class="sr-only">When</span></dt><dd class="num">${fmt.date(x.at)} · ${fmt.time(x.at)} – ${fmt.time(x.endsAt)}</dd></div>
              <div><dt>${icon("pin", { size: 18 })}<span class="sr-only">Where</span></dt><dd>${branchName(x)}${x.cafe?.address ? html`<span class="t-faint"> · ${x.cafe.address}</span>` : ""}</dd></div>
              <div><dt>${icon("users", { size: 18 })}<span class="sr-only">Seats</span></dt><dd class="num" data-g-seats>${seatsLine(x)}</dd></div>
            </dl>

            <section class="app-section" aria-labelledby="g-host-h">
              <h2 class="eyebrow app-section__title" id="g-host-h">Your host</h2>
              <div class="ghost">
                ${ui.avatar(host, { size: 44 })}
                <div><p class="row__title">${x.host.name}</p><p class="t-small t-muted">${x.host.bio}</p></div>
              </div>
            </section>

            <section class="app-section" aria-labelledby="g-inc-h">
              <h2 class="eyebrow app-section__title" id="g-inc-h">What’s included</h2>
              <ul role="list" class="ginc">
                <li>${icon("check", { size: 18 })}<span>One coffee included, made by ${x.brand.name}</span></li>
                <li>${icon("check", { size: 18 })}<span>A seat for ${Math.round((x.durationMin || 90) / 15) * 15} minutes, everything you need on the table</span></li>
                ${S.isFree() || LCC.onboarding?.signedOut?.()
                  ? html`<li>${icon("check", { size: 18 })}<span>With the Pass: ${offer.short} on anything else</span></li>`
                  : html`<li>${icon("check", { size: 18 })}<span>Your member offer on anything else: ${offer.short}</span></li>`}
              </ul>
            </section>
            <p class="t-micro t-faint">Demo listing: the date, host and seats are sample data.</p>
          </div>
          <div class="sticky-action"><div class="stack" style="--stack-gap:var(--space-2)" data-g-action>${actionHtml()}</div></div>
        </div>`.s,
      mount() { return () => {}; },
      on: { ledger: paint, tick: paint, snapshot: paint },
    };
  };

  /* -------------------------------------------------------------------
     #/app/gatherings/:id/book  (simulated payment)
     ------------------------------------------------------------------- */
  REG.gatheringPay = (ctx, id) => {
    const { view } = ctx;
    const g = S.brandGathering(id);
    const kit = LCC.appOrder?.payKit;
    if (!g || !kit) return { redirect: "#/app/gatherings" };
    if (S.isFree()) return { redirect: `#/app/offer/${id}` }; // Accounts pass: booking needs the Pass
    if (g.mine) return { redirect: `#/app/tickets/${g.mine.id}` };
    if (!g.canBook) return { redirect: `#/app/gatherings/${id}` };
    const pay = kit.state();
    const pb = kit.block("gpay");
    let alive = true;
    pay.phase = "form";

    function bodyHtml() {
      if (pay.phase === "processing") return kit.processingHtml();
      if (pay.phase === "failed") {
        return html`<div class="pay-state" role="alert">
          <span class="pay-state__mark" aria-hidden="true">${icon("info", { size: 28 })}</span>
          <h2 class="t-h2">Seat not booked.</h2>
          <p class="t-body t-muted">${/Nothing was taken/.test(pay.error) ? pay.error : `${pay.error || "The payment didn’t go through."} Nothing was taken.`}</p>
          <div class="pay-state__actions"><button type="button" class="btn btn--primary btn--block" data-try-again>Try again</button></div>
        </div>`;
      }
      return html`<form class="pay-form" data-gpay-form novalidate>
        ${pb.html()}
        <button type="submit" class="btn btn--primary btn--block num">Pay ${fmt.rs(g.price)} and book</button>
      </form>`;
    }
    function paint() {
      $("[data-gpay-body]", view).innerHTML = bodyHtml().s;
      const back = $("[data-gpay-back]", view);
      if (back) back.disabled = pay.phase === "processing";
      if (pay.phase !== "form") $("[data-gpay-body]", view).querySelector("button, [role]")?.focus?.({ preventScroll: true });
    }
    const onInput = (e) => pb.onInput(e, view);
    const onFocusOut = (e) => pb.onFocusOut(e, view);
    const onChange = (e) => pb.onChange(e, view);
    function onSubmit(e) {
      if (!e.target.matches("[data-gpay-form]")) return;
      e.preventDefault();
      if (!pb.validate(view)) return;
      pay.phase = "processing";
      paint();
      A.bookGathering(id, { method: pay.method, account: pb.account() }).then((res) => {
        if (!res.ok) { pay.phase = "failed"; pay.error = res.message; if (alive) paint(); return; }
        pay.phase = "form";
        if (alive) ctx.go(`#/app/tickets/${res.ticket.id}`, { replace: true });
        ctx.toast(`Seat booked. ${g.title}, ${dayLabel(g.at).toLowerCase() === "today" ? "today" : fmt.longDate(g.at)} at ${fmt.time(g.at)}.`, { iconName: "calendar", duration: 4200 });
      });
    }
    function onClick(e) {
      if (e.target.closest("[data-try-again]")) { pay.phase = "form"; paint(); $("[data-pf-fields] input", view)?.focus(); }
    }
    return {
      html: html`
        <div class="flow">
          <div class="screen-bar">
            <button type="button" class="icon-btn" data-back="#/app/gatherings/${id}" data-gpay-back aria-label="Back">${icon("arrowLeft")}</button>
          </div>
          <div class="app-screen flow__body">
            <h1 class="t-title">Payment</h1>
            <div class="card pay-summary">
              <div class="pay-summary__row">
                <span class="t-h3">${g.title}</span>
                <span class="t-h3 num">${fmt.rs(g.price)}</span>
              </div>
              <p class="t-small t-muted num">${branchName(g)} · ${when(g)}</p>
              <p class="t-micro t-faint">One seat, one coffee included. Your plan and cups stay as they are.</p>
            </div>
            <div data-gpay-body></div>
          </div>
        </div>`.s,
      mount() {
        paint();
        view.addEventListener("input", onInput);
        view.addEventListener("focusout", onFocusOut);
        view.addEventListener("change", onChange);
        view.addEventListener("submit", onSubmit);
        view.addEventListener("click", onClick);
        return () => {
          alive = false;
          view.removeEventListener("input", onInput);
          view.removeEventListener("focusout", onFocusOut);
          view.removeEventListener("change", onChange);
          view.removeEventListener("submit", onSubmit);
          view.removeEventListener("click", onClick);
        };
      },
    };
  };

  /* -------------------------------------------------------------------
     #/app/tickets/:id  (a booked seat)
     ------------------------------------------------------------------- */
  REG.ticket = (ctx, ticketId) => {
    const { view } = ctx;
    const x0 = S.ticket(ticketId);
    if (!x0 || x0.ticket.memberId !== ctx.member().id) return { redirect: "#/app/gatherings" };
    const { ticket: t, gathering: g } = x0;
    const m = ctx.member();
    const W = LCC.walletPass;
    // Seat: the order the seat was booked in (gatherings have open seating; this is the guest-list number)
    const seat = Math.max(1, (g.tickets || []).findIndex((k) => k.id === t.id) + 1 || g.taken);
    const flavour = document.documentElement.dataset.flavour === "matcha" ? "matcha" : "coffee";
    const pass = W.buildTicket({
      ticketId: t.id, ref: S.ticketRef(t), barcode: S.ticketPayload(t), gatheringId: g.id,
      title: g.title, typeLabel: g.typeLabel, venue: branchName(g), address: g.cafe?.address || "", areaId: g.cafe?.area,
      startsAt: g.at, endsAt: g.endsAt, seat, holderName: S.fullName(m), memberNo: m.memberNo, flavour,
    });
    const isoDay = new Date(g.at - new Date(g.at).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const slug = g.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const fileName = `the-round-ticket-${slug}-${isoDay}.png`;
    const show = W.walletPlatforms();

    function leadText() {
      const x = S.ticket(ticketId);
      if (x.checkIn) return `Checked in at ${fmt.time(x.checkIn.at)}. Enjoy.`;
      if (x.gathering.past) return "This gathering has finished.";
      return "You’re in. See you there.";
    }
    const field = (label, value, cls = "") => html`<div class="gt-field ${cls}">
        <dt class="gt-label" data-paint="text">${label}</dt>
        <dd class="gt-value" data-paint="text">${value}</dd>
      </div>`;
    // Official badge artwork, inlined by build.sh from src/logos/wallet/ (never redrawn)
    const badge = (id) => { const tpl = document.getElementById(`badge-${id}`); return raw(tpl ? tpl.innerHTML.trim() : ""); };

    /* Save image: drawn once the sheet has settled, so a tap can share at
       once (iOS only shares inside the tap) */
    let png = null, rendering = null;
    const card = () => $("[data-ticket-card]", view);
    const prerender = () => (rendering ||= LCC.ticketImage.render(card()).then((b) => (png = b)).catch((err) => { rendering = null; throw err; }));
    async function saveImage() {
      try {
        const blob = png || (await prerender());
        const how = await LCC.ticketImage.save(blob, fileName);
        if (how === "downloaded") ctx.toast("Ticket saved as an image.", { iconName: "check" });
      } catch (err) {
        if (err && err.name === "AbortError") return; // closed the share sheet
        console.warn("[LCC] ticket image", err);
        ctx.toast("Couldn’t save the image. A screenshot works too.");
      }
    }

    /* Wallets are off until the server signs passes: a quiet sheet instead */
    let soon = null;
    function openSoon() {
      if (!soon) {
        soon = document.createElement("div");
        soon.className = "sheet";
        soon.id = "ticket-wallet-sheet";
        soon.setAttribute("role", "dialog");
        soon.setAttribute("aria-modal", "true");
        soon.setAttribute("aria-labelledby", "twallet-title");
        soon.setAttribute("aria-hidden", "true");
        soon.innerHTML = ui.sheetPanel({
          id: "twallet-title", title: "Wallet passes are coming soon.",
          body: html`<p class="t-body t-muted">Save the image for now.</p>`,
          foot: html`<button type="button" class="btn btn--primary btn--block" data-soon-save>Save image</button>`,
        }).s;
        soon.addEventListener("click", (e) => { if (e.target.closest("[data-soon-save]")) { ui.closeSheet(soon); saveImage(); } });
        ctx.el.querySelector(".phone__screen").appendChild(soon);
      }
      ui.openSheet(soon);
    }
    const walletOpts = { onDisabled: openSoon, onError: () => ctx.toast("Couldn’t add the pass. Save the image for now.") };

    function onClick(e) {
      const w = e.target.closest("[data-ticket-wallet]");
      if (w) { (w.dataset.ticketWallet === "apple" ? W.addToAppleWallet : W.addToGoogleWallet)(pass, walletOpts); return; }
      if (e.target.closest("[data-save-ticket]")) saveImage();
    }
    const paint = () => { const n = $("[data-t-lead]", view); if (n) n.textContent = leadText(); };

    return {
      html: html`
        <div class="cafe-detail">
          <div class="screen-bar">
            <button type="button" class="icon-btn" data-back="#/app/gatherings" aria-label="Back">${icon("arrowLeft")}</button>
          </div>
          <div class="app-screen gticket">
            <h1 class="gt-lead" tabindex="-1" data-t-lead>${leadText()}</h1>

            <div class="gt-card theme-dark" data-ticket-card>
              <div class="gt-card__head">
                <span class="gt-card__mark" data-paint="logo" data-logo="mark">${ui.logo("mark")}</span>
                <span class="gt-label" data-paint="text">${g.typeLabel}</span>
              </div>
              <dl class="gt-fields">
                ${field("Gathering", g.title)}
                ${field("Café", branchName(g))}
                ${field("Date", new Date(g.at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }))}
                ${field("Time", fmt.time(g.at))}
                ${field("Seat", String(seat))}
                ${field("Name", S.fullName(m))}
              </dl>
              <div class="gt-qr">
                <span class="gt-qr__ring" data-paint="ring" data-ring="15,260,118,22,14">${ui.brickRing({ total: 15, filled: 15, size: 260, radius: 118, length: 22, twist: 14, cls: "gt-ring" })}</span>
                <div class="gt-qr__square" data-paint="box">
                  <div class="qr gt-qr__code" data-paint="qr" data-qr="${S.ticketPayload(t)}" role="img" aria-label="QR code for ticket ${S.ticketRef(t)}">${raw(ui.qrSvg(S.ticketPayload(t), { fallback: `Ticket ${S.ticketRef(t)}` }))}</div>
                </div>
              </div>
              <p class="gt-hint" data-paint="text">Turn your brightness up at the door.</p>
            </div>

            <div class="gt-actions">
              ${show.apple ? html`<button type="button" class="wallet-badge" data-ticket-wallet="apple" aria-label="Add to Apple Wallet">${badge("apple-wallet")}</button>` : ""}
              ${show.google ? html`<button type="button" class="wallet-badge" data-ticket-wallet="google" aria-label="Add to Google Wallet">${badge("google-wallet")}</button>` : ""}
              <button type="button" class="btn btn--primary btn--block" data-save-ticket>Save image</button>
            </div>
            <a class="btn btn--quiet gt-about" href="#/app/gatherings/${g.id}">About this gathering</a>
          </div>
        </div>`.s,
      mount() {
        view.addEventListener("click", onClick);
        const warm = setTimeout(() => { prerender().catch(() => {}); }, 450);
        return () => {
          clearTimeout(warm);
          view.removeEventListener("click", onClick);
          if (soon) { ui.closeSheet(soon); soon.remove(); }
        };
      },
      on: { ledger: paint, snapshot: paint },
    };
  };
})();
