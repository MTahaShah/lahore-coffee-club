/* =====================================================================
   Three Pours — ui.js
   Small DOM helpers behind the components in base.css: safe templating,
   icons, toast, bottom sheet, number animation, and live bindings that
   keep status pills and “X min ago” text in sync with the store.
   ===================================================================== */
(function () {
  "use strict";
  const LCC = (window.LCC = window.LCC || {});
  const { store, fmt } = LCC;

  /* Templating ---------------------------------------------------------- */
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
  class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
  const raw = (s) => new Raw(s);
  /** html`<p>${userText}</p>` escapes values; wrap trusted markup in raw(). */
  function html(strings, ...values) {
    let out = strings[0];
    values.forEach((v, i) => {
      const val = Array.isArray(v) ? v.map((x) => (x instanceof Raw ? x.s : esc(x))).join("") : v instanceof Raw ? v.s : esc(v);
      out += val + strings[i + 1];
    });
    return raw(out);
  }
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Icons: 24px grid, 1.5px stroke, round caps. Extended in later passes. */
  const ICON_PATHS = {
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    chevronRight: '<path d="M9.5 6l6 6-6 6"/>',
    chevronDown: '<path d="M6 9.5l6 6 6-6"/>',
    external: '<path d="M14 4.5h5.5V10M19.5 4.5L11 13M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    // Tab bar
    home: '<path d="M4 10.5L12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-8.5z"/>',
    store: '<path d="M4 9.5L5.5 4h13L20 9.5M4 9.5h16M4 9.5a2.67 2.67 0 0 0 5.33 0 2.67 2.67 0 0 0 5.34 0A2.67 2.67 0 0 0 20 9.5M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20"/>',
    qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 20h1M20 14v1"/>',
    map: '<path d="M9 5L4 7v12l5-2 6 2 5-2V5l-5 2-6-2zM9 5v12M15 7v12"/>',
    award: '<circle cx="12" cy="9" r="5"/><path d="M9 13.2L7.5 20l4.5-2.5 4.5 2.5-1.5-6.8"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    pin: '<path d="M12 20.5s6-5.6 6-10.5a6 6 0 0 0-12 0c0 4.9 6 10.5 6 10.5z"/><circle cx="12" cy="10" r="2"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
    wallet: '<path d="M4 7.5A1.5 1.5 0 0 1 5.5 6H18v3"/><rect x="4" y="9" width="16" height="10" rx="1.5"/><path d="M16 14h.01"/>',
    card: '<rect x="3.5" y="6" width="17" height="12" rx="1.5"/><path d="M3.5 10h17M7 15h3"/>',
    gift: '<rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5V20h14v-7.5M12 8.5V20M12 8.5C10.5 5.5 7 5 7 7.25S10 8.5 12 8.5zM12 8.5c1.5-3 5-3.5 5-1.25S14 8.5 12 8.5z"/>',
    calendar: '<rect x="4" y="5.5" width="16" height="14" rx="1.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="1.5"/><path d="M15.5 8.5V5.5A1.5 1.5 0 0 0 14 4H5.5A1.5 1.5 0 0 0 4 5.5V14a1.5 1.5 0 0 0 1.5 1.5h3"/>',
    share: '<path d="M12 4v11M7.5 8.5L12 4l4.5 4.5M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/>',
    users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5M15.5 5.3a3.5 3.5 0 0 1 0 6.4M17.5 14.8c1.8.7 3 2.3 3.5 4.7"/>',
    lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    tag: '<path d="M4 4h7l9 9-7 7-9-9z"/><circle cx="8.5" cy="8.5" r="1.5"/>',
    chart: '<path d="M5 19V11M10 19V6M15 19v-5M20 19V9"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    pause: '<path d="M9 5v14M15 5v14"/>',
    user: '<circle cx="12" cy="8.5" r="3.75"/><path d="M4.75 20c.9-3.75 3.75-5.75 7.25-5.75s6.35 2 7.25 5.75"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    sun: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M6 18l1.4-1.4M16.6 7.4L18 6"/>',
    // A coffee bean: an oval on the diagonal with its S-shaped crease (Beans, the club's points)
    bean: '<ellipse cx="12" cy="12" rx="6" ry="8.75" transform="rotate(40 12 12)"/><path d="M15.9 6.9c-2.6 1.2-2.4 3.6-3.6 5.1s-3.5 1.6-4.2 5.1"/>',
    // Explore pass: sign-in back chevron, the Tickets tab and the category row
    chevronLeft: '<path d="M14.5 6l-6 6 6 6"/>',
    ticket: '<path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h13A1.5 1.5 0 0 1 20 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5V14a2 2 0 0 0 0-4V7.5z"/><path d="M14.5 6.5v1.5M14.5 11.25v1.5M14.5 16v1.5"/>',
    book: '<path d="M12 6.75C10.5 5.4 8.25 4.75 4 4.75v13c4.25 0 6.5.65 8 2 1.5-1.35 3.75-2 8-2v-13c-4.25 0-6.5.65-8 2zM12 6.75v13"/>',
    route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6.5a3.25 3.25 0 0 0 0-6.5h-5a3.25 3.25 0 0 1 0-6.5H16"/>',
    jug: '<path d="M7.5 4.5h8l-.75 3.5c1.6 1.1 2.25 2.75 2.25 4.75v6a1.25 1.25 0 0 1-1.25 1.25h-8.5A1.25 1.25 0 0 1 6 18.75v-6c0-2 .65-3.65 2.25-4.75L7.5 4.5z"/><path d="M15.5 4.5l3-1"/>',
    cup: '<path d="M5 9h11v4.5a5.5 5.5 0 0 1-5.5 5.5A5.5 5.5 0 0 1 5 13.5V9z"/><path d="M16 10.5h1.25a2.5 2.5 0 0 1 0 5H16M8.5 3.5v2.5M12.5 3.5v2.5"/>',
  };
  function icon(name, { size = 24, label } = {}) {
    const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true" focusable="false"';
    return raw(
      `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ${a11y}>${ICON_PATHS[name] || ""}</svg>`
    );
  }

  /* Cup-level icon: how full the café is ---------------------------------
     Outline cup = quiet, half full = moderate, full = packed. Fill uses
     currentColor, so it inverts inside a selected (ink) segment.        */
  const CUP_BODY = "M5 8h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V8z";
  const CUP_FILL = {
    quiet: "",
    moderate: '<path d="M5 13.25h12V14a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5v-.75z" fill="currentColor" stroke="none"/>',
    packed: `<path d="${CUP_BODY}" fill="currentColor" stroke="none"/>`,
  };
  function cupIcon(status, { size = 16, cls = "status__icon" } = {}) {
    return raw(
      `<svg class="${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">` +
        `${CUP_FILL[status] || ""}<path d="${CUP_BODY}"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17"/></svg>`
    );
  }

  /* Logos ----------------------------------------------------------------
     The real SVGs from src/logos/, inlined by build.sh as
     <template id="logo-NAME">. Their fills read --logo-ink (the wordmark),
     --logo-face (the accent centre), --logo-base (the Ink cup) and
     --logo-cream (the Stone pours), so CSS sets the colours.
     name: mark (under ~120px) | mark-full (120px or wider) | wordmark (160px
     or wider) | mark-animated (the loading screen)                     */
  const logoCache = {};
  function logo(name, { label = "Three Pours", cls = "" } = {}) {
    if (!(name in logoCache)) {
      const tpl = document.getElementById(`logo-${name}`);
      logoCache[name] = tpl
        ? tpl.innerHTML.trim().replace(/<metadata>[\s\S]*?<\/metadata>/g, "").replace(/\s(role|aria-label)="[^"]*"/g, "").replace("<svg ", '<svg aria-hidden="true" focusable="false" ')
        : null;
    }
    const svg = logoCache[name];
    const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
    if (!svg) return raw(`<span class="logo logo--${name} logo--text ${cls}" ${a11y}>Three Pours</span>`);
    return raw(`<span class="logo logo--${name} ${cls}" ${a11y}>${svg}</span>`);
  }

  /* Pour rings -----------------------------------------------------------
     The brand's graphic: three thin rings, outer to
     inner, from the mark's own ring lines. A 366 box, radii 178 / 161 / 144,
     4-unit lines, over a track. Colours are tokens (--pour-1/2/3,
     --pour-track: Stone, light, deep; Matcha has its own), never a hex.
     Each ring starts at 12 o'clock and runs clockwise.                  */
  const POUR_R = [178, 161, 144];
  function pourRings({ values = [1, 1, 1], stroke = 4, track = true, stagger = false } = {}) {
    return POUR_R.map((r, i) => {
      const v = Math.max(0, Math.min(1, values[i] == null ? 1 : values[i]));
      return (track ? `<circle class="pt-track" cx="183" cy="183" r="${r}" stroke-width="${stroke}"/>` : "") +
        `<circle class="pt-ring pt-ring--${i + 1}" data-pour="${i}"${stagger ? ` style="--i:${i}"` : ""} cx="183" cy="183" r="${r}" stroke-width="${stroke}" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${(100 * (1 - v)).toFixed(2)}" transform="rotate(-90 183 183)"/>`;
    }).join("");
  }
  /** Three rings as a timer around something (the QR). values: how full
      each ring is, 0–1, outer first. Update with ui.setPourTimer(el, values). */
  function pourTimer({ values = [1, 1, 1], cls = "" } = {}) {
    return raw(`<svg class="pour-timer ${cls}" viewBox="0 0 366 366" aria-hidden="true" focusable="false">${pourRings({ values })}</svg>`);
  }
  function setPourTimer(el, values = [1, 1, 1]) {
    const svg = el && (el.matches?.("svg") ? el : el.querySelector?.("svg.pour-timer"));
    if (!svg) return;
    svg.querySelectorAll(".pt-ring").forEach((c, i) => {
      const v = Math.max(0, Math.min(1, values[i] == null ? 1 : values[i]));
      c.setAttribute("stroke-dashoffset", (100 * (1 - v)).toFixed(2));
    });
  }
  /** The loader: the same three rings lighting one after another, over and
      over (no spinners). All three show with reduced motion. */
  function pourLoader({ cls = "" } = {}) {
    return raw(`<svg class="pour-loader ${cls}" viewBox="0 0 366 366" aria-hidden="true" focusable="false">${pourRings({ stroke: 14, track: false, stagger: true })}</svg>`);
  }

  /* Seat ring -------------------------------------------------------------
     Small round seats in a circle, one per place (a Circle's members, the
     cups in a pack), from 12 o'clock clockwise. The first `filled` are in
     the accent, the rest outlined. Colours from CSS (.seat-ring).       */
  function seatRing({ total = 0, filled = 0, size = 48, cls = "", stagger = false } = {}) {
    const c = size / 2;
    if (!total) {
      return raw(`<svg class="seat-ring ${cls}" viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false"><circle class="seat-ring__empty" cx="${c}" cy="${c}" r="${(c - 2).toFixed(2)}"/></svg>`);
    }
    const line = Math.max(1, size / 160);
    // Seats as large as the circle allows: a third of the gap between neighbours, at most 7% of the size
    const ringR0 = c - line;
    const seatR = Math.max(1.5, Math.min(size * 0.07, (Math.PI * ringR0 / total) * 0.62));
    const ringR = c - seatR - line;
    let out = "";
    for (let i = 0; i < total; i++) {
      const a = (i / total) * 2 * Math.PI - Math.PI / 2;
      const on = i < filled;
      out += `<circle class="seat${on ? " is-full" : " is-empty"}"${stagger && on ? ` style="--i:${i}"` : ""} cx="${(c + ringR * Math.cos(a)).toFixed(2)}" cy="${(c + ringR * Math.sin(a)).toFixed(2)}" r="${(on ? seatR : seatR - line / 2).toFixed(2)}" stroke-width="${line.toFixed(2)}"/>`;
    }
    return raw(`<svg class="seat-ring ${cls}" viewBox="0 0 ${size} ${size}" aria-hidden="true" focusable="false">${out}</svg>`);
  }

  /* Cups in a month ---------------------------------------------------------
     A real calendar, weeks starting Monday. A day with a coffee is a filled
     circle in --accent-text (Cortado, green in Matcha) with a thin Stone
     ring inside and the day's number on it; past days are Stone; days to
     come are dashed. cups: { [dayOfMonth]: count }. interactive: coffee
     days are buttons (data-cup-day="YYYY-MM-DD") for the caller to handle. */
  function cupMonth({ year, month, cups = {}, today = new Date(), interactive = false, selected = null, cls = "" } = {}) {
    const now = new Date(today);
    const y = year ?? now.getFullYear(), mo = month ?? now.getMonth();
    const days = new Date(y, mo + 1, 0).getDate();
    const lead = (new Date(y, mo, 1).getDay() + 6) % 7;        // Monday first
    const monthName = new Date(y, mo, 1).toLocaleDateString("en-GB", { month: "long" });
    const isThisMonth = now.getFullYear() === y && now.getMonth() === mo;
    const past = (d) => (y < now.getFullYear() || (y === now.getFullYear() && (mo < now.getMonth() || (isThisMonth && d <= now.getDate()))));
    let cupDays = 0, cells = "";
    for (let d = 1; d <= days; d++) {
      const n = Number(cups[d]) || 0;
      if (n) cupDays++;
      const state = n ? "is-cup" : past(d) ? "is-past" : "is-future";
      const todayCls = isThisMonth && d === now.getDate() ? " is-today" : "";
      const label = `${d} ${monthName}${n ? `: ${n} ${n === 1 ? "coffee" : "coffees"}` : ""}`;
      const style = d === 1 && lead ? ` style="grid-column-start:${lead + 1}"` : "";
      const iso = `${y}-${String(mo + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const inner = `<span class="cm-num num" aria-hidden="true">${d}</span><span class="sr-only">${esc(label)}</span>`;
      cells += interactive && n
        ? `<li class="cm-day ${state}${todayCls}"${style}><button type="button" class="cm-btn" data-cup-day="${iso}" aria-pressed="${selected === d}">${inner}</button></li>`
        : `<li class="cm-day ${state}${todayCls}"${style}><span class="cm-btn">${inner}</span></li>`;
    }
    const heads = ["M", "T", "W", "T", "F", "S", "S"].map((h) => `<span>${h}</span>`).join("");
    return raw(`<div class="cup-month ${cls}" role="group" aria-label="${esc(`${monthName} ${y}: ${cupDays} ${cupDays === 1 ? "day" : "days"} with coffee`)}">` +
      `<div class="cup-month__head" aria-hidden="true">${heads}</div><ol class="cup-month__grid">${cells}</ol></div>`);
  }

  /* Status pill --------------------------------------------------------- */
  /** Renders a pill bound to a café; it updates itself on store changes. */
  function statusPill(cafeId, { bare = false, time = true } = {}) {
    const cafe = store.select.cafe(cafeId);
    return html`<span class="status${bare ? " status--bare" : ""}" data-status="${cafe.status}" data-live-status="${cafeId}" data-live-time="${time ? "1" : "0"}">
      ${cupIcon(cafe.status)}
      <span class="status__label">${fmt.statusLabel(cafe.status)}</span>
      ${time ? html`<span class="status__time" data-rel-time="${cafe.statusUpdatedAt}" data-rel-prefix="updated">${fmt.updated(cafe.statusUpdatedAt)}</span>` : ""}
    </span>`;
  }

  function refreshStatusPills(cafeId, { flash = false } = {}) {
    const cafe = store.select.cafe(cafeId);
    $$(`[data-live-status="${cafeId}"]`).forEach((el) => {
      el.dataset.status = cafe.status;
      const ic = el.querySelector(".status__icon");
      if (ic) ic.outerHTML = cupIcon(cafe.status).s;
      const label = el.querySelector(".status__label");
      if (label) label.textContent = fmt.statusLabel(cafe.status);
      const t = el.querySelector("[data-rel-time]");
      if (t) { t.dataset.relTime = cafe.statusUpdatedAt; t.textContent = fmt.updated(cafe.statusUpdatedAt); }
      if (flash) { el.classList.remove("is-changed"); void el.offsetWidth; el.classList.add("is-changed"); }
    });
  }

  function refreshRelativeTimes() {
    $$("[data-rel-time]").forEach((el) => {
      const ts = Number(el.dataset.relTime);
      const prefix = el.dataset.relPrefix;
      el.textContent = prefix ? `${prefix} ${fmt.ago(ts)}` : fmt.ago(ts);
    });
  }

  store.on("cafe:status", ({ cafeId }) => refreshStatusPills(cafeId, { flash: true }));
  store.on("tick", refreshRelativeTimes);

  /* Number animation ---------------------------------------------------- */
  const running = new WeakMap();
  /** Count from the element’s current value to `to`. */
  function animateNumber(el, to, { format = fmt.num, duration = 420 } = {}) {
    if (!el) return;
    const from = Number(el.dataset.value ?? to);
    el.dataset.value = to;
    if (from === to || reducedMotion()) { el.textContent = format(to); return; }
    cancelAnimationFrame(running.get(el));
    const t0 = performance.now();
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    const step = (now) => {
      const p = Math.max(0, Math.min(1, (now - t0) / duration)); // a frame can start just before t0
      el.textContent = format(Math.round(from + (to - from) * ease(p)));
      if (p < 1) running.set(el, requestAnimationFrame(step));
    };
    running.set(el, requestAnimationFrame(step));
  }

  /* Toast --------------------------------------------------------------- */
  function toast(message, { iconName = "check", duration = 2800, region } = {}) {
    const host = region || $(".phone__screen .toast-region") || $("#toast-region");
    if (!host) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.innerHTML = `${iconName ? icon(iconName, { size: 18 }) : ""}<span>${esc(message)}</span>`;
    host.appendChild(el);
    setTimeout(() => {
      el.classList.add("is-leaving");
      el.addEventListener("animationend", () => el.remove(), { once: true });
      setTimeout(() => el.remove(), 400);
    }, duration);
  }

  /* Bottom sheet -------------------------------------------------------
     Markup:
       <div class="sheet" id="x" role="dialog" aria-modal="true" aria-labelledby="x-title" aria-hidden="true">
         <div class="sheet__scrim" data-sheet-close></div>
         <div class="sheet__panel">
           <div class="sheet__handle" aria-hidden="true"></div>
           <div class="sheet__body">…</div>
         </div>
       </div>
     Opens with focus moved inside, closes on scrim, Escape, or drag down.  */
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
  const openSheets = [];

  function openSheet(sheet, { onClose } = {}) {
    if (!sheet || sheet.dataset.open === "true") return;
    sheet._returnFocus = document.activeElement;
    // The opener may be redrawn while the sheet is open (a cheer repaints the
    // list behind it): remember a selector to find its replacement.
    const da = [...(document.activeElement?.attributes || [])].find((a) => a.name.startsWith("data-"));
    sheet._returnSel = da ? `[${da.name}${da.value ? `="${CSS.escape(da.value)}"` : ""}]` : null;
    sheet._onClose = onClose;
    sheet.dataset.open = "true";
    sheet.setAttribute("aria-hidden", "false");
    openSheets.push(sheet);
    bindDrag(sheet);
    const focusIn = () => {
      if (sheet.dataset.open !== "true" || sheet.contains(document.activeElement)) return;
      const target = sheet.querySelector("[autofocus]") || sheet.querySelector(FOCUSABLE) || sheet.querySelector(".sheet__panel");
      if (target) { if (!target.hasAttribute("tabindex") && target.classList.contains("sheet__panel")) target.tabIndex = -1; target.focus({ preventScroll: true }); }
    };
    requestAnimationFrame(focusIn);
    setTimeout(focusIn, 60); // no frame comes in a background tab
  }

  function closeSheet(sheet) {
    if (!sheet || sheet.dataset.open !== "true") return;
    sheet.dataset.open = "false";
    sheet.setAttribute("aria-hidden", "true");
    sheet.style.removeProperty("--drag");
    const i = openSheets.indexOf(sheet);
    if (i > -1) openSheets.splice(i, 1);
    let back = sheet._returnFocus;
    if ((!back || !document.contains(back)) && sheet._returnSel) back = document.querySelector(sheet._returnSel);
    if (back && document.contains(back)) back.focus({ preventScroll: true });
    if (typeof sheet._onClose === "function") sheet._onClose();
  }

  // Delegated, so a sheet whose markup is redrawn (most are) keeps its handle
  function bindDrag(sheet) {
    if (sheet._dragBound) return;
    sheet._dragBound = true;
    let startY = 0, dy = 0, t0 = 0, active = false;
    sheet.addEventListener("pointerdown", (e) => {
      // The handle, or a detail sheet's top bar (not its buttons)
      const handle = e.target.closest(".sheet__handle, .sheet--detail .screen-bar");
      if (!handle || (handle.classList.contains("screen-bar") && e.target.closest("button, a, input"))) return;
      active = true; startY = e.clientY; dy = 0; t0 = performance.now();
      sheet.classList.add("is-dragging");
      handle.setPointerCapture(e.pointerId);
    });
    sheet.addEventListener("pointermove", (e) => {
      if (!active) return;
      dy = Math.max(0, e.clientY - startY);
      sheet.style.setProperty("--drag", `${dy}px`);
    });
    const end = () => {
      if (!active) return;
      active = false;
      sheet.classList.remove("is-dragging");
      const velocity = dy / Math.max(1, performance.now() - t0);
      if (dy > 96 || velocity > 0.6) closeSheet(sheet);
      else sheet.style.setProperty("--drag", "0px");
    };
    sheet.addEventListener("pointerup", end);
    sheet.addEventListener("pointercancel", end);
  }

  /* One sheet style (member app): handle, a header row (title left, close
     right, an optional one-line subtitle), the scrolling body, and a
     sticky footer only when there is a primary action.
     ui.sheetPanel fills a .sheet; the header and footer stay put while
     the body scrolls.                                                  */
  function sheetHead({ id, title, subtitle = "" }) {
    return html`<div class="sheet__head">
      <div class="sheet__heading">
        <h2 class="sheet__title" id="${id}">${title}</h2>
        ${subtitle ? html`<p class="sheet__sub">${subtitle}</p>` : ""}
      </div>
      <button type="button" class="icon-btn sheet__close" data-sheet-close aria-label="Close">${icon("close")}</button>
    </div>`;
  }
  function sheetPanel({ id, title, subtitle = "", body = "", foot = "", cls = "" }) {
    return html`<div class="sheet__scrim" data-sheet-close></div>
      <div class="sheet__panel">
        <div class="sheet__handle" aria-hidden="true"></div>
        ${sheetHead({ id, title, subtitle })}
        <div class="sheet__body ${cls}">${body}</div>
        ${foot ? html`<div class="sheet__foot">${foot}</div>` : ""}
      </div>`;
  }

  /* Menu row: the profile rows, and any list of places to go in a sheet.
     Label left, an optional second line or a value on the right, a
     chevron (or the external-link icon). The whole row is the target.
     attrs: extra attributes, as { "data-x": "y" }.                      */
  function menuRow({ label, line = "", value = "", href = null, attrs = {}, external = false, chevron = true, lineKey = "", cls = "" }) {
    const extra = raw(Object.entries(attrs).map(([k, v]) => (v === true ? esc(k) : `${esc(k)}="${esc(v)}"`)).join(" "));
    const inner = html`<span class="mrow__main">
        <span class="mrow__label">${label}</span>
        ${line || lineKey ? html`<span class="mrow__line num" ${lineKey ? raw(`data-mrow-line="${esc(lineKey)}"`) : ""}>${line}</span>` : ""}
      </span>
      ${value ? html`<span class="mrow__value num">${value}</span>` : ""}
      ${external ? html`<span class="mrow__chev">${icon("external", { size: 18 })}</span>`
        : chevron ? html`<span class="mrow__chev">${icon("chevronRight", { size: 18 })}</span>` : ""}`;
    if (href) {
      const ext = external ? raw(' target="_blank" rel="noopener"') : "";
      return html`<a class="mrow ${cls}" href="${href}"${ext} ${extra}>${inner}${external ? html`<span class="sr-only"> (opens in a new tab)</span>` : ""}</a>`;
    }
    return html`<button type="button" class="mrow ${cls}" ${extra}>${inner}</button>`;
  }

  /* Disclosure: a row that opens a panel below it (250ms, none with
     reduced motion, inert while closed). Any [data-disclosure] works on
     its own; screens with their own state keep their own handlers.     */
  function disclosure({ id, label, body, open = false, cls = "" }) {
    return html`<div class="fold ${cls}">
      <button type="button" class="disclosure" data-disclosure aria-expanded="${open}" aria-controls="${id}">
        <span class="disclosure__label" id="${id}-h">${label}</span>
        <span class="disclosure__chev" aria-hidden="true">${icon("chevronRight", { size: 18 })}</span>
      </button>
      <div class="disclosure__panel" id="${id}" role="region" aria-labelledby="${id}-h" data-open="${open}" ${open ? "" : raw("inert")}>
        <div class="disclosure__inner">${body}</div>
      </div>
    </div>`;
  }
  document.addEventListener("click", (e) => {
    const btn = e.target.closest?.("[data-disclosure]");
    if (!btn) return;
    const panel = document.getElementById(btn.getAttribute("aria-controls"));
    if (!panel) return;
    const open = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(open));
    panel.dataset.open = String(open);
    panel.toggleAttribute("inert", !open);
  });

  /* Rows grouped by day, under small eyebrows.
     mode "relative": Today, Yesterday, This week, Earlier (activity).
     mode "day": Today, Yesterday, then each day by name (My cups).
     Empty groups don't show. rows need .at; row(r) returns markup.   */
  function dayGroups(rows, row, { mode = "relative", now = Date.now(), cls = "" } = {}) {
    const start = new Date(now); start.setHours(0, 0, 0, 0);
    const today = start.getTime(), DAY = 24 * 60 * 60 * 1000;
    const keyOf = (at) => {
      if (at >= today) return ["today", "Today"];
      if (at >= today - DAY) return ["yesterday", "Yesterday"];
      if (mode === "relative") return at >= today - 6 * DAY ? ["week", "This week"] : ["earlier", "Earlier"];
      const d = new Date(at); d.setHours(0, 0, 0, 0);
      return [String(d.getTime()), d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })];
    };
    const groups = [];
    rows.forEach((r) => {
      const [k, label] = keyOf(r.at);
      let g = groups[groups.length - 1];
      if (!g || g.k !== k) { g = { k, label, rows: [] }; groups.push(g); }
      g.rows.push(r);
    });
    return html`${groups.map((g) => html`<section class="daygroup ${cls}" aria-label="${g.label}">
      <h3 class="eyebrow daygroup__h">${g.label}</h3>
      <ul role="list" class="daygroup__list">${g.rows.map(row)}</ul>
    </section>`)}`;
  }

  /* Activity row: avatar, one sentence, a muted line (place · time), and
     whatever sits on the right (cheers, an amount).                    */
  function activityRow({ who = null, sentence, line = "", note = "", trail = "", cls = "", struck = false }) {
    return html`<li class="arow${struck ? " is-struck" : ""} ${cls}">
      ${who ? avatar(who, { size: 36 }) : ""}
      <span class="arow__main">
        <span class="arow__sentence">${sentence}</span>
        ${line ? html`<span class="arow__line num">${line}</span>` : ""}
        ${note ? html`<span class="arow__note">${note}</span>` : ""}
      </span>
      ${trail}
    </li>`;
  }

  document.addEventListener("click", (e) => {
    const closer = e.target.closest("[data-sheet-close]");
    if (closer) closeSheet(closer.closest(".sheet"));
    const opener = e.target.closest("[data-sheet-open]");
    if (opener) openSheet(document.getElementById(opener.dataset.sheetOpen));
  });

  document.addEventListener("keydown", (e) => {
    const top = openSheets[openSheets.length - 1];
    if (!top) return;
    if (e.key === "Escape") { e.preventDefault(); closeSheet(top); return; }
    if (e.key === "Tab") {
      const items = $$(FOCUSABLE, top).filter((el) => el.offsetParent !== null && !el.closest("[inert]"));
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /** A Juliett figure with "Rs" first, in Montserrat (DESIGN.md): "Rs 48,250".
      Sits inside a .t-title or any Juliett text; the size comes from there. */
  /** Dashboards: copy each table's column names onto its cells (data-th), so that
      under 900px a row can read as a card ("Cups 164"). Works on <table> and on
      role="table" grids. */
  function cellLabels(root) {
    root.querySelectorAll("table").forEach((t) => {
      const names = [...t.querySelectorAll("thead th")].map((th) => th.textContent.trim());
      t.querySelectorAll("tbody tr, tfoot tr").forEach((tr) => {
        if (tr.querySelector("th[colspan]")) return;
        [...tr.children].forEach((td, i) => { if (!td.dataset.th && names[i] && i > 0) td.dataset.th = names[i]; });
      });
    });
    root.querySelectorAll('[role="table"]').forEach((t) => {
      const names = [...t.querySelectorAll('[role="columnheader"]')].map((h) => h.textContent.trim());
      t.querySelectorAll('[role="row"]').forEach((row) => {
        [...row.querySelectorAll(':scope > [role="cell"]')].forEach((c, i) => { if (!c.dataset.th && names[i] && i > 0) c.dataset.th = names[i]; });
      });
    });
  }
  function money(n, { cls = "" } = {}) {
    return raw(`<span class="t-money num ${cls}"><span class="t-rs">Rs</span>${esc(fmt.num(Math.round(n)))}</span>`);
  }

  /* QR code (qrcode-generator 1.4.4, MIT, bundled into the page by build.sh) ---
     Returns SVG markup, or a fallback note when the library didn't load. */
  function qrSvg(payload, { fallback = "QR unavailable offline. Read the code below to the barista." } = {}) {
    if (typeof window.qrcode !== "function") return html`<div class="qr--fallback" style="height:100%">${fallback}</div>`.s;
    try {
      const qr = window.qrcode(0, "M");
      qr.addData(payload);
      qr.make();
      const n = qr.getModuleCount();
      let d = "";
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
      return `<svg viewBox="-1 -1 ${n + 2} ${n + 2}" aria-hidden="true" focusable="false"><path d="${d}" fill="currentColor"/></svg>`;
    } catch (err) {
      console.warn("[LCC] QR render failed", err);
      return html`<div class="qr--fallback" style="height:100%">${fallback}</div>`.s;
    }
  }

  /* Stepper ------------------------------------------------------------- */
  function stepper({ id, value = 0, min = 0, max = 10, label }) {
    return html`<div class="stepper" role="group" aria-label="${label}" data-stepper="${id}" data-min="${min}" data-max="${max}">
      <button type="button" class="stepper__btn" data-step="-1" aria-label="One fewer" ${value <= min ? raw("disabled") : ""}>${icon("minus")}</button>
      <output class="stepper__value" aria-live="polite">${value}</output>
      <button type="button" class="stepper__btn" data-step="1" aria-label="One more" ${value >= max ? raw("disabled") : ""}>${icon("plus")}</button>
    </div>`;
  }
  /** Sync a rendered stepper with a new value. */
  function setStepper(el, value, full = false) {
    const min = Number(el.dataset.min), max = Number(el.dataset.max);
    el.querySelector(".stepper__value").textContent = value;
    el.querySelector('[data-step="-1"]').disabled = value <= min;
    el.querySelector('[data-step="1"]').disabled = full || value >= max;
  }

  /* Segmented control --------------------------------------------------- */
  function segmented({ name, options, value, label }) {
    const index = Math.max(0, options.findIndex((o) => o.value === value));
    return html`<div class="segmented" role="tablist" aria-label="${label}" data-segmented="${name}" style="--count:${options.length};--index:${index}">
      <span class="segmented__thumb" aria-hidden="true"></span>
      ${options.map((o) => html`<button type="button" role="tab" class="segmented__option" data-value="${o.value}" aria-selected="${o.value === value}" tabindex="${o.value === value ? 0 : -1}">${o.label}</button>`)}
    </div>`;
  }
  function selectSegment(group, value) {
    const opts = $$(".segmented__option", group);
    opts.forEach((o, i) => {
      const on = o.dataset.value === value;
      o.setAttribute("aria-selected", on);
      o.tabIndex = on ? 0 : -1;
      if (on) group.style.setProperty("--index", i);
    });
  }
  // Arrow keys move between segments (tablist pattern)
  document.addEventListener("keydown", (e) => {
    const opt = e.target.closest?.(".segmented__option");
    if (!opt || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const opts = $$(".segmented__option", opt.parentElement);
    const next = opts[(opts.indexOf(opt) + (e.key === "ArrowRight" ? 1 : -1) + opts.length) % opts.length];
    next.focus(); next.click();
  });

  /** A member's face: their photo, or their initials in a hairline circle.
      Decorative by default (the name is always next to it). */
  function avatar(m, { size = 40, cls = "", label = null } = {}) {
    const initials = (m?.initials || `${m?.firstName?.[0] || ""}${m?.lastName?.[0] || ""}` || "?").toUpperCase().slice(0, 2);
    const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
    return raw(m?.photo
      ? `<span class="avatar ${esc(cls)}" style="--av:${size}px" ${a11y}><img src="${esc(m.photo)}" alt=""></span>`
      : `<span class="avatar avatar--initials ${esc(cls)}" style="--av:${size}px" ${a11y}>${esc(initials)}</span>`);
  }

  LCC.ui = {
    html, raw, esc, $, $$, icon, logo,
    pourTimer, setPourTimer, pourLoader, seatRing, cupMonth, avatar,
    cupIcon, statusPill, refreshStatusPills, refreshRelativeTimes,
    animateNumber, toast, openSheet, closeSheet, qrSvg, money, cellLabels,
    stepper, setStepper, segmented, selectSegment,
    sheetHead, sheetPanel, menuRow, disclosure, dayGroups, activityRow,
    reducedMotion,
  };
})();
