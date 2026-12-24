/* =====================================================================
   Three Pours — app-gatherings.js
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
  const { html, raw, $, $$, icon } = ui;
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
  // Juliett titles are five words at most (BRAND.md); longer ones are Montserrat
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
     #/app/gatherings/:id  (2-gathering.png)
     The picture on top with the page rising over it, the three-row facts
     card, the refund line, a fixed bar with the price and Book a seat.
     Book a seat opens a sheet: seats, JazzCash / Easypaisa / card, Pay.
     ------------------------------------------------------------------- */
  /** "5 PM", "7:30 AM" (as the pictures write it). */
  const clock = (at) => { const d = new Date(at); const h = d.getHours(), m = d.getMinutes(); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}\u00A0${h < 12 ? "AM" : "PM"}`; };
  const shortDay = (at) => new Date(at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  /** "Sat 26 Dec, 5 to 7 PM" */
  function timeSpan(x) {
    const a = clock(x.at), b = clock(x.endsAt);
    const ampm = (s) => s.slice(-2);
    return `${shortDay(x.at)}, ${ampm(a) === ampm(b) ? a.slice(0, -3) : a} to ${b}`;
  }
  /** Full refund until a day before it starts (demo policy, shown on the page). */
  const refundBy = (x) => x.at - 24 * 60 * 60 * 1000;
  /** The refund line: the deadline while it's still ahead, never a date that has passed. */
  const refundLine = (x, now = Date.now()) => (now >= refundBy(x)
    ? "Refunds have closed for this one."
    : `Full refund until ${new Date(refundBy(x)).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" })}, ${clock(refundBy(x))}. After that, pass your ticket to a friend.`);
  const rowHtml = (ic, title, line, href = null) => {
    const inner = html`<span class="tp-row__tile" aria-hidden="true">${icon(ic, { size: 20 })}</span>
      <span class="tp-row__main"><span class="tp-row__title">${title}</span><span class="tp-row__line">${line}</span></span>
      ${href ? html`<span class="tp-row__chev" aria-hidden="true">${icon("chevronRight", { size: 20 })}</span>` : ""}`;
    return href ? html`<a class="tp-row" href="${href}">${inner}</a>` : html`<div class="tp-row">${inner}</div>`;
  };

  REG.gathering = (ctx, id) => {
    const { view } = ctx;
    if (!S.brandGathering(id)) return { redirect: "#/app/gatherings" };
    const g = () => S.brandGathering(id);
    const signedOut = () => !!LCC.onboarding?.signedOut?.();

    function barHtml() {
      const x = g();
      const price = html`<span class="tpg-price"><span class="tpg-price__n">${ui.money(x.price)}</span><span class="tpg-price__l">per seat, coffee in</span></span>`;
      let action;
      if (mineOf(x)) action = html`<a class="tp-btn" href="#/app/tickets/${x.mine.id}">See your ticket</a>`;
      else if (x.past) action = html`<button type="button" class="tp-btn" disabled>Finished</button>`;
      else if (x.left <= 0) action = html`<button type="button" class="tp-btn" disabled>Full</button>`;
      // Accounts pass: a free account sees everything, but booking starts with the Pass
      else if (S.isFree() && !signedOut()) action = html`<a class="tp-btn" href="#/app/offer/${x.id}">Get the Pass to book</a>`;
      else if (signedOut()) action = html`<a class="tp-btn" href="#/app/gatherings/${x.id}/book">Book a seat</a>`;
      else action = html`<button type="button" class="tp-btn" data-book-open aria-haspopup="dialog" aria-controls="book-sheet">Book a seat</button>`;
      return html`${price}${action}`;
    }
    const paint = () => {
      const n = $("[data-g-bar]", view); if (n && !n.contains(document.activeElement)) n.innerHTML = barHtml().s;
      const s = $("[data-g-seats]", view); if (s) s.textContent = seatsLine(g());
      const r = $("[data-g-refund]", view); if (r) r.textContent = refundLine(g());
    };

    /* The booking sheet ------------------------------------------------ */
    let sheet = null, alive = true;
    const book = { method: "jazzcash", phase: "form", error: "" };
    const METHODS = [["jazzcash", "JazzCash"], ["easypaisa", "Easypaisa"], ["card", "Debit or credit card"]];
    const defaultAccount = (method) => {
      if (method === "card") return "";
      const d = String(ctx.member()?.phone || "").replace(/\D/g, "").slice(-10);
      return d ? `0${d}` : "";
    };
    let account = defaultAccount("jazzcash");
    function sheetInner() {
      const x = g();
      const pay = book.phase === "processing";
      const isCard = book.method === "card";
      return html`<div class="sheet__scrim" data-sheet-close></div>
        <div class="sheet__panel tpb">
          <div class="sheet__handle" aria-hidden="true"></div>
          <h2 class="tp-h2" id="book-title">Book your seat</h2>
          ${book.phase === "failed" ? html`<p class="tpb-error" role="alert">${book.error || "The payment didn’t go through. Nothing was taken."}</p>` : ""}
          <div class="tpb-seats">
            <span class="tp-row__main"><span class="tp-row__title">Seats</span><span class="tp-row__line">One seat for each member for now</span></span>
            <span class="tpb-step" role="group" aria-label="Seats">
              <button type="button" class="tpb-step__btn" aria-label="One seat fewer" disabled>${icon("minus", { size: 20 })}</button>
              <span class="tpb-step__n num" aria-live="polite">1</span>
              <button type="button" class="tpb-step__btn" aria-label="One seat more (one seat for each member for now)" disabled>${icon("plus", { size: 20 })}</button>
            </span>
          </div>
          <div class="tpb-ways" role="radiogroup" aria-labelledby="tpb-pay">
            <span class="tp-row__title" id="tpb-pay">Pay with</span>
            ${METHODS.map(([v, label]) => html`<button type="button" class="tpb-way" role="radio" aria-checked="${book.method === v}" data-book-method="${v}" ${pay ? raw("disabled") : ""}>
              <span>${label}</span><span class="tpb-way__dot" aria-hidden="true"></span>
            </button>`)}
          </div>
          <label class="tpb-field">
            <span class="tp-row__line">${isCard ? "Card number" : `${METHODS.find((m) => m[0] === book.method)[1]} number`}</span>
            <input class="input num" data-book-account inputmode="numeric" autocomplete="${isCard ? "cc-number" : "tel"}" value="${account}" placeholder="${isCard ? "1234 5678 9012 3456" : "03XX XXXXXXX"}" ${pay ? raw("disabled") : ""}>
          </label>
          ${pay ? html`<div class="tpb-wait" role="status">${ui.pourLoader({ cls: "ring-loader" })}<span>Paying…</span></div>`
            : html`<button type="button" class="tp-btn tp-btn--block num" data-book-pay>Pay ${fmt.rs(x.price)}</button>`}
          <p class="tpb-note">Demo payment: nothing is charged.</p>
        </div>`;
    }
    function ensureSheet() {
      if (sheet) return sheet;
      sheet = document.createElement("div");
      sheet.className = "sheet tpb-sheet";
      sheet.id = "book-sheet";
      sheet.setAttribute("role", "dialog");
      sheet.setAttribute("aria-modal", "true");
      sheet.setAttribute("aria-labelledby", "book-title");
      sheet.setAttribute("aria-hidden", "true");
      sheet.addEventListener("click", onSheetClick);
      sheet.addEventListener("input", (e) => { if (e.target.matches("[data-book-account]")) account = e.target.value; });
      ctx.el.querySelector(".phone__screen").appendChild(sheet);
      return sheet;
    }
    const repaintSheet = (focusSel) => {
      if (!sheet) return;
      sheet.innerHTML = sheetInner().s;
      if (focusSel) $(focusSel, sheet)?.focus({ preventScroll: true });
    };
    function openBook() {
      book.phase = "form"; book.error = "";
      ensureSheet().innerHTML = sheetInner().s;
      ui.openSheet(sheet);
    }
    function onSheetClick(e) {
      const m = e.target.closest("[data-book-method]");
      if (m) {
        book.method = m.dataset.bookMethod;
        account = defaultAccount(book.method);
        if (book.phase === "failed") book.phase = "form";
        return repaintSheet(`[data-book-method="${book.method}"]`);
      }
      if (e.target.closest("[data-book-pay]")) {
        const digits = account.replace(/\D/g, "");
        if (book.method === "card" ? digits.length < 12 : !/^03\d{9}$/.test(digits)) {
          book.phase = "failed";
          book.error = book.method === "card" ? "Check the card number: it has 12 to 19 digits." : "Check the number: 11 digits, starting 03.";
          return repaintSheet("[data-book-account]");
        }
        book.phase = "processing";
        repaintSheet(".tpb-wait");
        A.bookGathering(id, { method: book.method, account: digits }).then((res) => {
          if (!alive) return;
          if (!res.ok) { book.phase = "failed"; book.error = res.message; return repaintSheet("[data-book-pay]"); }
          book.phase = "form";
          ui.closeSheet(sheet);
          const x = g();
          ctx.go(`#/app/tickets/${res.ticket.id}`, { replace: true });
          ctx.toast(`Seat booked. ${x.title}, ${dayLabel(x.at).toLowerCase() === "today" ? "today" : fmt.longDate(x.at)} at ${fmt.time(x.at)}.`, { iconName: "calendar", duration: 4200 });
        });
      }
    }
    const onClick = (e) => { if (e.target.closest("[data-book-open]")) openBook(); };

    const x = g();
    const long = x.title.split(/\s+/).length > 5; // Juliett is five words at most
    return {
      html: html`
        <div class="tpg tp-full">
          <div class="tpg-hero">
            ${raw(LCC.drawings.picture(x, { cls: "tpg-pic" }))}
            <button type="button" class="tp-back" data-sheet-close aria-label="Back">${icon("chevronLeft", { size: 20 })}</button>
          </div>
          <div class="tpg-body">
            <div class="tpg-intro">
              <h1 class="${long ? "tpg-title tpg-title--long" : "tpg-title"}" tabindex="-1" data-g-title>${x.title}</h1>
              <p class="tp-meta tpg-line">${x.line}</p>
            </div>
            <div class="tp-list tpg-facts">
              ${rowHtml("calendar", timeSpan(x), html`<span data-g-seats>${seatsLine(x)}</span>`)}
              ${rowHtml("pin", branchName(x), `Hosted by ${x.host.name}`, `#/app/cafes/${x.cafeId}`)}
              ${rowHtml("cup", "Your coffee is included", "Any drink on the menu")}
            </div>
            <section class="tpg-sec" aria-labelledby="g-refund">
              <h2 class="tpg-h2" id="g-refund">If plans change</h2>
              <p class="tp-meta" data-g-refund>${refundLine(x)}</p>
            </section>
            <section class="tpg-sec" aria-labelledby="g-host">
              <h2 class="tpg-h2" id="g-host">Your host</h2>
              <p class="tp-meta"><b class="tpg-host">${x.host.name}.</b> ${x.host.bio}</p>
            </section>
            <p class="tpg-demo">Demo listing: the date, host, seats and refund terms are sample data.</p>
          </div>
          <div class="tp-bar tpg-bar" data-g-bar>${barHtml()}</div>
        </div>`.s,
      mount() {
        view.addEventListener("click", onClick);
        return () => {
          alive = false;
          view.removeEventListener("click", onClick);
          if (sheet) { ui.closeSheet(sheet); sheet.remove(); sheet = null; }
        };
      },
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
     Tickets (3-ticket.png): the paper ticket, with a picture strip, the
     title and place, the big date and time, a tear line, then the QR and
     the name. ticket-image.js draws the same card from its data-paint
     marks ("Save image"). The card is paper in every look.
     ------------------------------------------------------------------- */
  function ticketCardHtml(t, g, m, checkIn) {
    const kind = LCC.drawings.kindFor(g);
    const vb = kind === "tote" ? "0 88 390 136" : null; // the source file's strip of the tote
    const long = g.title.split(/\s+/).length > 5;
    const day = new Date(g.at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    const f = (label, value) => html`<div class="tpt-field"><dt data-paint="text">${label}</dt><dd data-paint="text">${value}</dd></div>`;
    return html`<article class="tpt" data-ticket-card aria-label="Ticket for ${g.title}, ${day}, ${clock(g.at)}">
      <div class="tpt-pic" data-paint="drawing">${raw(g.photo ? LCC.drawings.svg(kind, { label: false, viewBox: vb }) : LCC.drawings.svg(kind, { label: false, viewBox: vb }))}</div>
      <div class="tpt-top">
        <h2 class="tpt-title${long ? " tpt-title--long" : ""}" data-paint="text">${g.title}</h2>
        <p class="tpt-place" data-paint="text">${branchName(g)}</p>
        <p class="tpt-when num"><span data-paint="text">${day}</span><span data-paint="text">${clock(g.at)}</span></p>
      </div>
      <div class="tpt-stub" data-paint="tear">
        <span class="tpt-notch tpt-notch--l" data-paint="notch" aria-hidden="true"></span>
        <span class="tpt-notch tpt-notch--r" data-paint="notch" aria-hidden="true"></span>
        <div class="tpt-qr qr" data-paint="qr" data-qr="${S.ticketPayload(t)}" role="img" aria-label="QR code for ticket ${S.ticketRef(t)}">${raw(ui.qrSvg(S.ticketPayload(t), { fallback: `Ticket ${S.ticketRef(t)}` }))}</div>
        <dl class="tpt-fields">
          ${f("Name", S.fullName(m))}
          ${f("Seats", "1")}
          ${f("Coffee", checkIn ? `Had at ${fmt.time(checkIn.at)}` : "Included")}
        </dl>
      </div>
    </article>`;
  }

  /** One ticket with its actions (wallet badges as before, Save image).
      Used by the ticket page and the Tickets tab. */
  function ticketBlock(ctx, ticketId, { lead = true } = {}) {
    const { view } = ctx;
    const x0 = S.ticket(ticketId);
    const { ticket: t, gathering: g } = x0;
    const m = ctx.member();
    const W = LCC.walletPass;
    // Seat: the order the seat was booked in (open seating; the guest-list number), for the wallet pass
    const seat = Math.max(1, (g.tickets || []).findIndex((k) => k.id === t.id) + 1 || g.taken);
    const flavour = document.documentElement.dataset.flavour === "matcha" ? "matcha" : "coffee";
    const pass = W.buildTicket({
      ticketId: t.id, ref: S.ticketRef(t), barcode: S.ticketPayload(t), gatheringId: g.id,
      title: g.title, typeLabel: g.typeLabel, venue: branchName(g), address: g.cafe?.address || "", areaId: g.cafe?.area,
      startsAt: g.at, endsAt: g.endsAt, seat, holderName: S.fullName(m), memberNo: m.memberNo, flavour,
    });
    const isoDay = new Date(g.at - new Date(g.at).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const slug = g.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const fileName = `three-pours-ticket-${slug}-${isoDay}.png`;
    // The official badges aren't in the repo yet (src/logos/wallet/ holds
    // placeholders marked data-placeholder): members see no badge until
    // the real files replace them.
    const badgeReady = (id) => { const tpl = document.getElementById(`badge-${id}`); return !!tpl && !/data-placeholder|placeholder: add official file/i.test(tpl.innerHTML); };
    const plat = W.walletPlatforms();
    const show = { apple: plat.apple && badgeReady("apple-wallet"), google: plat.google && badgeReady("google-wallet") };
    const leadText = () => {
      const x = S.ticket(ticketId);
      if (x.checkIn) return `Checked in at ${fmt.time(x.checkIn.at)}. Enjoy.`;
      if (x.gathering.past) return "This gathering has finished.";
      return "You’re in. See you there.";
    };
    // Official badge artwork, inlined by build.sh from src/logos/wallet/ (never redrawn)
    const badge = (id) => { const tpl = document.getElementById(`badge-${id}`); return raw(tpl ? tpl.innerHTML.trim() : ""); };

    /* Save image: drawn once the screen has settled, so a tap can share at
       once (iOS only shares inside the tap) */
    let png = null, rendering = null;
    const card = () => $(`[data-ticket-block="${ticketId}"] [data-ticket-card]`, view);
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
      const blk = e.target.closest(`[data-ticket-block="${ticketId}"]`);
      if (!blk) return;
      const w = e.target.closest("[data-ticket-wallet]");
      if (w) { (w.dataset.ticketWallet === "apple" ? W.addToAppleWallet : W.addToGoogleWallet)(pass, walletOpts); return; }
      if (e.target.closest("[data-save-ticket]")) saveImage();
    }
    return {
      html: html`<div class="tpt-block" data-ticket-block="${ticketId}">
          ${lead ? html`<p class="tpt-lead" data-t-lead>${leadText()}</p>` : ""}
          ${ticketCardHtml(t, g, m, x0.checkIn)}
          <div class="tpt-actions">
            ${show.apple ? html`<button type="button" class="wallet-badge" data-ticket-wallet="apple" aria-label="Add to Apple Wallet">${badge("apple-wallet")}</button>` : ""}
            ${show.google ? html`<button type="button" class="wallet-badge" data-ticket-wallet="google" aria-label="Add to Google Wallet">${badge("google-wallet")}</button>` : ""}
            <button type="button" class="tp-btn tp-btn--sm tp-btn--outline tp-btn--block" data-save-ticket>Save image</button>
          </div>
        </div>`,
      mount() {
        view.addEventListener("click", onClick);
        const warm = setTimeout(() => { if (card()) prerender().catch(() => {}); }, 450);
        return () => {
          clearTimeout(warm);
          view.removeEventListener("click", onClick);
          if (soon) { ui.closeSheet(soon); soon.remove(); }
        };
      },
      paint() { const n = $(`[data-ticket-block="${ticketId}"] [data-t-lead]`, view); if (n) n.textContent = leadText(); },
    };
  }

  /* #/app/tickets/:id  (a booked seat, in the detail sheet) */
  REG.ticket = (ctx, ticketId) => {
    const x0 = S.ticket(ticketId);
    if (!x0 || x0.ticket.memberId !== ctx.member().id) return { redirect: "#/app/gatherings" };
    const blk = ticketBlock(ctx, ticketId);
    const g = x0.gathering;
    return {
      html: html`
        <div class="cafe-detail">
          <div class="screen-bar">
            <button type="button" class="icon-btn" data-back="#/app/gatherings" aria-label="Back">${icon("arrowLeft")}</button>
          </div>
          <div class="app-screen tpt-page">
            <h1 class="sr-only" tabindex="-1">Your ticket</h1>
            ${blk.html}
            <a class="btn btn--quiet gt-about" href="#/app/gatherings/${g.id}">About this gathering</a>
          </div>
        </div>`.s,
      mount: () => blk.mount(),
      on: { ledger: () => blk.paint(), snapshot: () => blk.paint() },
    };
  };

  /* #/app/gatherings: the Tickets tab. Coming up (the next ticket in full,
     the rest as rows, then gatherings to book) and Past. */
  let ticketsTab = "up";
  REG.tickets = (ctx) => {
    const { view } = ctx;
    const signedOut = () => !!LCC.onboarding?.signedOut?.();
    let blk = null, unmount = null;
    const lists = () => {
      const all = S.ticketsOf();
      return {
        up: all.filter((x) => !x.gathering.past || sameDay(x.gathering.at)).sort((a, b) => a.gathering.at - b.gathering.at),
        past: all.filter((x) => x.gathering.past && !sameDay(x.gathering.at)).sort((a, b) => b.gathering.at - a.gathering.at),
      };
    };
    const rowFor = ({ ticket, gathering: g, checkIn }, past) => html`<li><a class="tp-row" href="#/app/tickets/${ticket.id}">
        <span class="tp-row__tile" aria-hidden="true">${icon(past ? "calendar" : "ticket", { size: 20 })}</span>
        <span class="tp-row__main"><span class="tp-row__title">${g.title}</span><span class="tp-row__line num">${shortDay(g.at)} · ${branchName(g)}${past && checkIn ? " · Checked in" : ""}</span></span>
        <span class="tp-row__chev" aria-hidden="true">${icon("chevronRight", { size: 20 })}</span>
      </a></li>`;
    const gRow = (g) => html`<li><a class="tp-row" href="#/app/gatherings/${g.id}">
        <span class="tp-row__tile tpt-date" aria-hidden="true"><span>${new Date(g.at).toLocaleDateString("en-GB", { weekday: "short" })}</span><b>${new Date(g.at).getDate()}</b></span>
        <span class="tp-row__main"><span class="tp-row__title">${g.title}</span><span class="tp-row__line num">${clock(g.at)} · ${branchName(g)} · ${g.left <= 0 ? "Full" : `${g.left} seats left`}</span></span>
        <span class="tp-row__chev" aria-hidden="true">${icon("chevronRight", { size: 20 })}</span>
      </a></li>`;
    function bodyHtml() {
      blk = null;
      if (S.isFree() && !signedOut()) return html`<div class="g-free">
          <p class="t-body">Your tickets will show here once you have the Pass.</p>
          <a class="tp-btn tp-btn--sm" href="#/app/offer">Get the Pass</a>
        </div>`;
      const L = lists();
      if (ticketsTab === "past") {
        return L.past.length ? html`<ul class="tp-list" role="list">${L.past.map((x) => rowFor(x, true))}</ul>`
          : html`<p class="tp-meta">Gatherings you’ve been to will show here.</p>`;
      }
      const next = L.up[0];
      if (next) blk = ticketBlock(ctx, next.ticket.id, { lead: false });
      const open = S.brandGatherings().filter((g) => !g.past && !g.mine);
      return html`
        ${blk ? blk.html : html`<p class="tp-meta">No tickets yet. Book a seat at a gathering below.</p>`}
        ${L.up.length > 1 ? html`<section class="tpt-sec" aria-labelledby="tk-more"><h2 class="tpg-h2" id="tk-more">Also booked</h2><ul class="tp-list" role="list">${L.up.slice(1).map((x) => rowFor(x, false))}</ul></section>` : ""}
        ${open.length ? html`<section class="tpt-sec" aria-labelledby="tk-g"><h2 class="tpg-h2" id="tk-g">Gatherings</h2><ul class="tp-list" role="list">${open.map(gRow)}</ul>
          <p class="tpg-demo">Demo listings. Every ticket includes one coffee.</p></section>` : ""}`;
    }
    function paint(force = false) {
      const b = $("[data-tk-body]", view);
      if (!b || (!force && b.contains(document.activeElement) && blk)) return;
      unmount?.(); unmount = null;
      b.innerHTML = bodyHtml().s;
      if (blk) unmount = blk.mount();
      $$("[data-tk-tab]", view).forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.tkTab === ticketsTab)));
    }
    const onClick = (e) => {
      const tb = e.target.closest("[data-tk-tab]");
      if (tb) { ticketsTab = tb.dataset.tkTab; paint(true); tb.focus(); }
    };
    return {
      html: html`<div class="app-screen tpt-screen" data-screen-bar>
          <h1 class="tp-h1">Tickets</h1>
          <div class="tp-seg" role="group" aria-label="Which tickets">
            <button type="button" data-tk-tab="up" aria-pressed="${ticketsTab === "up"}">Coming up</button>
            <button type="button" data-tk-tab="past" aria-pressed="${ticketsTab === "past"}">Past</button>
          </div>
          <div class="tpt-body" data-tk-body></div>
        </div>`.s,
      mount() {
        paint(true);
        view.addEventListener("click", onClick);
        return () => { view.removeEventListener("click", onClick); unmount?.(); };
      },
      on: { ledger: () => paint(), snapshot: () => paint(), plan: () => paint(true), member: () => paint(true) },
    };
  };
})();
