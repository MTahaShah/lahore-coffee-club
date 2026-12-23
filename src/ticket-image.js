/* =====================================================================
   Three Pours — ticket-image.js
   "Save image" for a gathering ticket: the ticket card drawn onto a
   canvas at 3x and saved as a PNG. No libraries: the card is drawn from
   its own layout (each marked part measured where it sits), with the
   same fonts (already loaded by the page), the QR from qrcode-generator
   (already on the page) and the logo from the inlined mark.svg's shapes.
   Canvas drawing never uses <foreignObject>, so Safari keeps the canvas
   readable.

   Marks inside the card:
     data-paint="text"   any text element (font, colour, opacity, case,
                         tracking and alignment are read from its style)
     data-paint="box"    a filled rounded box (the QR's Paper square)
     data-paint="qr"     the QR; data-qr="<payload>"
     data-paint="ring"   a ui.pourTimer svg (its circles drawn as they are)
     data-paint="logo"   a ui.logo svg; data-logo="mark"

   LCC.ticketImage.render(card, { scale }) -> Promise<Blob>
   LCC.ticketImage.save(blob, fileName)    -> "shared" | "downloaded"
   ===================================================================== */
(function () {
  "use strict";
  const LCC = window.LCC;
  const PAPER = "#FAF8F4";

  function roundRect(x, l, t, w, h, r) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    x.beginPath();
    x.moveTo(l + rr, t);
    x.arcTo(l + w, t, l + w, t + h, rr);
    x.arcTo(l + w, t + h, l, t + h, rr);
    x.arcTo(l, t + h, l, t, rr);
    x.arcTo(l, t, l + w, t, rr);
    x.closePath();
  }

  /** Text with tracking: the canvas's own letterSpacing where it exists, else letter by letter. */
  const nativeTracking = (() => { try { return "letterSpacing" in document.createElement("canvas").getContext("2d"); } catch { return false; } })();
  function measure(x, text, ls) {
    if (!ls || nativeTracking) return x.measureText(text).width;
    return x.measureText(text).width + ls * Math.max(0, text.length - 1);
  }
  function drawText(x, text, left, y, ls) {
    if (!ls || nativeTracking) { x.fillText(text, left, y); return; }
    let at = left;
    for (const ch of text) { x.fillText(ch, at, y); at += x.measureText(ch).width + ls; }
  }
  function wrap(x, text, width, ls) {
    const words = text.split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (line && measure(x, next, ls) > width + 0.5) { lines.push(line); line = w; } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  function paintText(x, el, r) {
    const cs = getComputedStyle(el);
    let text = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (!text) return;
    if (cs.textTransform === "uppercase") text = text.toUpperCase();
    const size = parseFloat(cs.fontSize);
    const lh = cs.lineHeight === "normal" ? size * 1.25 : parseFloat(cs.lineHeight);
    const ls = cs.letterSpacing === "normal" ? 0 : parseFloat(cs.letterSpacing) || 0;
    x.save();
    x.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
    if (nativeTracking) x.letterSpacing = `${ls}px`;
    x.fillStyle = cs.color;
    x.globalAlpha = parseFloat(cs.opacity) || 1;
    x.textBaseline = "middle";
    const lines = wrap(x, text, r.w, ls);
    lines.forEach((line, i) => {
      const w = measure(x, line, ls);
      const left = cs.textAlign === "center" ? r.x + (r.w - w) / 2 : cs.textAlign === "right" || cs.textAlign === "end" ? r.x + r.w - w : r.x;
      drawText(x, line, left, r.y + lh * (i + 0.5), ls);
    });
    x.restore();
  }

  function paintBox(x, el, r) {
    const cs = getComputedStyle(el);
    x.fillStyle = cs.backgroundColor;
    roundRect(x, r.x, r.y, r.w, r.h, parseFloat(cs.borderTopLeftRadius) || 0);
    x.fill();
  }

  function paintQr(x, el, r) {
    const payload = el.dataset.qr;
    if (typeof window.qrcode !== "function" || !payload) return;
    const qr = window.qrcode(0, "M");
    qr.addData(payload);
    qr.make();
    const n = qr.getModuleCount();
    const cell = Math.min(r.w, r.h) / (n + 2);   // one module of quiet zone each side, as ui.qrSvg
    // One path for every module, filled once: no hairline seams between neighbours
    const path = new Path2D();
    for (let row = 0; row < n; row++) for (let col = 0; col < n; col++) {
      if (qr.isDark(row, col)) path.rect(r.x + (col + 1) * cell, r.y + (row + 1) * cell, cell, cell);
    }
    x.fillStyle = getComputedStyle(el).color;
    x.fill(path, "nonzero");
  }

  /** The pour rings as drawn: each circle of the svg (tracks, then rings)
      with its computed stroke colour, width and how full it is, in the
      svg's own box (366 units), from 12 o'clock clockwise. */
  function paintRing(x, el, r) {
    const svg = el.querySelector("svg");
    if (!svg) return;
    const vb = (svg.getAttribute("viewBox") || "0 0 366 366").split(/\s+/).map(Number);
    x.save();
    x.translate(r.x, r.y);
    x.scale(r.w / vb[2], r.h / vb[3]);
    x.translate(-vb[0], -vb[1]);
    x.lineCap = "round";
    svg.querySelectorAll("circle").forEach((c) => {
      const cs = getComputedStyle(c);
      if (cs.stroke === "none" || cs.display === "none") return;
      const cx = +c.getAttribute("cx"), cy = +c.getAttribute("cy"), rad = +c.getAttribute("r");
      const len = +(c.getAttribute("pathLength") || 0);
      const off = len ? parseFloat(c.getAttribute("stroke-dashoffset") || "0") : 0;
      const part = len ? Math.max(0, Math.min(1, 1 - off / len)) : 1;
      if (part <= 0) return;
      x.strokeStyle = cs.stroke;
      x.globalAlpha = parseFloat(cs.opacity) || 1;
      x.lineWidth = +(c.getAttribute("stroke-width") || 1);
      x.beginPath();
      x.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + part * 2 * Math.PI);
      x.stroke();
    });
    x.restore();
  }

  /** The inlined logo's own shapes (polygons and paths), its colours from the card's --logo-* values. */
  function paintLogo(x, el, r, card) {
    const tpl = document.getElementById(`logo-${el.dataset.logo || "mark"}`);
    const svg = tpl && (tpl.content || tpl).querySelector("svg");
    if (!svg) return;
    const vb = (svg.getAttribute("viewBox") || "0 0 1000 1000").split(/\s+/).map(Number);
    const vars = getComputedStyle(card);
    const colour = (style) => {
      const m = /var\((--[\w-]+)\s*,\s*([^)]+)\)/.exec(style || "");
      return m ? (vars.getPropertyValue(m[1]).trim() || m[2].trim()) : (style || "#000");
    };
    x.save();
    x.translate(r.x, r.y);
    x.scale(r.w / vb[2], r.h / vb[3]);
    x.translate(-vb[0], -vb[1]);
    svg.querySelectorAll("polygon, path, circle").forEach((shape) => {
      x.save();
      // Apply each ancestor <g transform="translate(a,b) scale(k)"> (older marks had one)
      const chain = [];
      for (let p = shape.parentElement; p && p !== svg; p = p.parentElement) chain.unshift(p.getAttribute("transform") || "");
      chain.forEach((tr) => {
        const t = /translate\(\s*([-\d.]+)[ ,]+([-\d.]+)\s*\)/.exec(tr); if (t) x.translate(+t[1], +t[2]);
        const k = /scale\(\s*([-\d.]+)(?:[ ,]+([-\d.]+))?\s*\)/.exec(tr); if (k) x.scale(+k[1], k[2] != null ? +k[2] : +k[1]);
      });
      const style = shape.getAttribute("style") || "";
      const fillDecl = /fill:\s*([^;]+)/.exec(style)?.[1] || shape.getAttribute("fill") || "";
      const tag = shape.tagName.toLowerCase();
      let path;
      if (tag === "polygon") path = new Path2D("M" + (shape.getAttribute("points") || "").trim().split(/\s+/).join("L") + "Z");
      else if (tag === "circle") { path = new Path2D(); path.arc(+shape.getAttribute("cx"), +shape.getAttribute("cy"), +shape.getAttribute("r"), 0, Math.PI * 2); }
      else path = new Path2D(shape.getAttribute("d") || "");
      // mark-full and mark.svg: the cup is a filled circle, the ring lines stroked circles with fill="none"
      if (fillDecl.trim() !== "none") { x.fillStyle = colour(fillDecl); x.fill(path); }
      const strokeDecl = /stroke:\s*([^;]+)/.exec(style)?.[1] || shape.getAttribute("stroke");
      if (strokeDecl && strokeDecl.trim() !== "none") { x.strokeStyle = colour(strokeDecl); x.lineWidth = +(shape.getAttribute("stroke-width") || 1); x.lineJoin = "round"; x.stroke(path); }
      x.restore();
    });
    x.restore();
  }

  /**
   * Draw the card (with a Paper margin) at `scale` and return a PNG blob.
   * Positions are measured in the card's own CSS pixels, so the desktop
   * frame's zoom doesn't matter.
   */
  async function render(card, { scale = 3, margin = 20 } = {}) {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const box = card.getBoundingClientRect();
    const W0 = card.offsetWidth, H0 = card.offsetHeight;
    if (!W0 || !box.width) throw new Error("The ticket isn't on screen.");
    const k = box.width / W0;                       // CSS zoom on the desktop phone frame
    const rel = (el) => { const r = el.getBoundingClientRect(); return { x: (r.left - box.left) / k, y: (r.top - box.top) / k, w: r.width / k, h: r.height / k }; };

    const canvas = document.createElement("canvas");
    canvas.width = Math.round((W0 + margin * 2) * scale);
    canvas.height = Math.round((H0 + margin * 2) * scale);
    const x = canvas.getContext("2d");
    x.scale(scale, scale);
    x.fillStyle = PAPER;
    x.fillRect(0, 0, W0 + margin * 2, H0 + margin * 2);
    x.translate(margin, margin);

    const cs = getComputedStyle(card);
    x.fillStyle = cs.backgroundColor;
    roundRect(x, 0, 0, W0, H0, parseFloat(cs.borderTopLeftRadius) || 20);
    x.fill();

    card.querySelectorAll("[data-paint]").forEach((el) => {
      const r = rel(el);
      const kind = el.dataset.paint;
      if (kind === "text") paintText(x, el, r);
      else if (kind === "box") paintBox(x, el, r);
      else if (kind === "qr") paintQr(x, el, r);
      else if (kind === "ring") paintRing(x, el, r);
      else if (kind === "logo") paintLogo(x, el, r, card);
    });

    return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG export failed"))), "image/png"));
  }

  const isPhone = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  /**
   * Phones: the share sheet with the file (iPhone offers "Save Image" to
   * Photos). Elsewhere, or where sharing files isn't possible (http on a
   * local network, older browsers): a normal download.
   */
  async function save(blob, fileName) {
    const file = typeof File === "function" ? new File([blob], fileName, { type: "image/png" }) : null;
    if (file && isPhone() && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file] });   // files only: extra text can hide "Save Image" on iOS
      return "shared";
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return "downloaded";
  }

  LCC.ticketImage = { render, save };
})();
