/* =====================================================================
   Three Pours — drawings.js
   The pictures from docs/three-pours/screens/source/ (Main, Gathering,
   Tickets, Cafe), used where a gathering or café has no photo:
     tote    a canvas tote bag being painted   (workshops, cuppings)
     book    an open book beside a cup          (reading, book circles)
     skyline morning sun behind domes           (runs)
     cafe    a brick café front                 (cafés)
   Shapes are the source files' own; colours are the --draw-* tokens
   (base.css), the same in every look ("Drawings keep their own
   colours"). Only our mark on the tote follows --logo-* (green in
   Matcha). Every drawing gets its own clipPath id, so several on one
   page never clash. Each sits in [data-drawing] (the Matcha check skips
   it; ticket-image.js paints it).

   LCC.drawings.svg(kind, { label, cls, viewBox, slice })
   LCC.drawings.kindFor(gathering)  -> "tote" | "book" | "skyline"
   LCC.drawings.picture(item, { cls, viewBox, kind }): the photo if there
   is one, else the drawing.
   ===================================================================== */
(function () {
  "use strict";
  const LCC = window.LCC;
  const { esc } = LCC.ui;
  let seq = 0;

  const f = (token) => `style="fill:var(--draw-${token})"`;
  const st = (token, w, extra = "") => `style="fill:none;stroke:var(--draw-${token});stroke-width:${w}${extra}"`;

  /** Our mark inside a drawing (as the source files draw it): the cup,
      clipped, with its three pours; colours from --logo-*. */
  function mark(cx, cy, R) {
    const id = `tp-cup-${++seq}`;
    const c = (x, y, r, fill) => `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r.toFixed(2)}" style="fill:var(--logo-${fill})"/>`;
    const tx = cx, ty = cy - R, rx = cx + 0.866 * R, lx = cx - 0.866 * R, by = cy + 0.5 * R;
    return `<clipPath id="${id}"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath><g clip-path="url(#${id})">` +
      c(cx, cy, R, "base") +
      c(tx, ty, 0.8 * R, "cream") + c(tx, ty, 0.5333 * R, "base") + c(tx, ty, 0.2667 * R, "face") +
      c(rx, by, 0.8 * R, "cream") + c(rx, by, 0.5333 * R, "face") + c(rx, by, 0.2667 * R, "cream") +
      c(lx, by, 0.8 * R, "cream") + c(lx, by, 0.5333 * R, "face") + c(lx, by, 0.2667 * R, "cream") +
      `</g>`;
  }

  // Each drawing: its own box and shapes (from the source files)
  const KINDS = {
    tote: {
      box: [0, 0, 390, 260],
      label: "A canvas tote bag being painted",
      body: () =>
        `<rect width="390" height="260" ${f("stone")}/>` +
        `<rect y="206" width="390" height="54" ${f("floor")}/>` +
        `<path d="M152 92c0-66 78-66 78 0" ${st("ink", 8)}/>` +
        `<path d="M112 86h160l14 150H98z" ${f("paper")}/>` +
        `<path d="M248 86h24l14 150h-30z" ${f("shade")}/>` +
        mark(188, 164, 38) +
        `<path d="M312 178h46l-5 54h-36z" ${f("ink")}/>` +
        `<path d="M326 178l-10-70M342 178l12-84" ${st("ink", 6, ";stroke-linecap:round")}/>` +
        `<path d="M310 110l11-2-3-32zM349 96l11 2 4-34z" ${f("brown")}/>`,
    },
    book: {
      box: [0, 0, 292, 176],
      label: "An open book beside a cup of coffee",
      body: () =>
        `<rect width="292" height="176" ${f("night")}/>` +
        `<path d="M30 142V54c30-14 58-12 80 4 22-16 50-18 80-4v88c-30-12-58-10-80 6-22-16-50-18-80-6z" ${f("paper")}/>` +
        `<path d="M110 58c22-16 50-18 80-4v88c-30-12-58-10-80 6z" ${f("stone")}/>` +
        `<path d="M46 76c18-5 34-4 48 3M46 94c18-5 34-4 48 3M46 112c18-5 34-4 34-3M126 79c14-7 30-8 48-3M126 97c14-7 30-8 48-3" ${st("grey", 3, ";stroke-linecap:round")}/>` +
        `<circle cx="240" cy="98" r="34" ${f("stone")}/>` +
        `<circle cx="240" cy="98" r="25" ${f("paper")}/>` +
        `<circle cx="240" cy="98" r="20" ${f("brown")}/>` +
        `<path d="M266 112l16 12" ${st("paper", 9, ";stroke-linecap:round")}/>`,
    },
    skyline: {
      box: [0, 0, 292, 176],
      label: "Morning sun behind domes and minarets",
      body: () =>
        `<rect width="292" height="176" ${f("stone")}/>` +
        `<circle cx="206" cy="74" r="36" ${f("tan")}/>` +
        `<path d="M0 132h30V50l6-12 6 12v82h28c0-24 10-36 26-44 16 8 26 20 26 44h6c0-34 14-52 36-62 22 10 36 28 36 62h6c0-24 10-36 26-44 16 8 26 20 26 44h8V50l6-12 6 12v82h14v44H0z" ${f("sand")}/>` +
        `<path d="M0 146h292v30H0z" ${f("ink")}/>` +
        `<path d="M20 161h36M84 161h36M148 161h36M212 161h36" ${st("paper", 3)}/>`,
    },
    cafe: {
      box: [0, 0, 390, 230],
      label: "A brick café front with arched windows",
      body: () => {
        let bricks = "";
        for (let row = 0; row < 12; row++) {
          const y = 1 + row * 17, x0 = row % 2 ? -22 : -45;
          for (let k = 0; k < 10; k++) bricks += `<rect x="${x0 + k * 46}" y="${y}" width="43" height="14"/>`;
        }
        let awning = "";
        for (let k = 0; k < 8; k++) awning += `<path d="M${147 + k * 12} 88h12v20a6 6 0 0 1-12 0z" ${f(k % 2 ? "ink" : "paper")}/>`;
        return `<rect width="390" height="230" ${f("stone")}/>` +
          `<g ${f("shade")}>${bricks}</g>` +
          `<path d="M40 204v-70a48 48 0 0 1 96 0v70zM254 204v-70a48 48 0 0 1 96 0v70z" ${f("night")}/>` +
          `<path d="M88 87v117M40 146h96M302 87v117M254 146h96" ${st("stone", 4)}/>` +
          `<path d="M160 204v-92h70v92z" ${f("ink")}/>` +
          `<rect x="170" y="122" width="50" height="52" ${f("tan")}/>` +
          awning +
          `<rect y="204" width="390" height="26" ${f("ink")}/>` +
          `<path d="M52 204v-18h22v18M46 186h34M60 176h8v10h-8z" ${st("paper", 4)}/>`;
      },
    },
  };

  /** A drawing as an inline SVG string. viewBox: a crop ("0 88 390 136",
      the ticket's strip); slice: fill the box and crop (cards). */
  function svg(kind, { label = null, cls = "", viewBox = null, slice = true } = {}) {
    const k = KINDS[kind] || KINDS.tote;
    const vb = viewBox || k.box.join(" ");
    const a11y = label === false ? 'aria-hidden="true"' : `role="img" aria-label="${esc(label || k.label)}"`;
    return `<svg class="tp-draw ${esc(cls)}" data-drawing="${kind}" viewBox="${vb}" preserveAspectRatio="xMidYMid ${slice ? "slice" : "meet"}" ${a11y} focusable="false">${k.body()}</svg>`;
  }

  /** Workshops and cuppings get the tote, reading and circles the book, runs the skyline. */
  function kindFor(g) {
    if (!g) return "cafe";
    if (g.type === "run") return "skyline";
    if (g.type === "reading" || g.type === "circle" || /book|read/i.test(g.title || "")) return "book";
    return "tote";
  }

  /** A photo when the item has one, else its drawing. */
  function picture(item, { cls = "", viewBox = null, kind = null, label = null } = {}) {
    if (item?.photo) return `<img class="tp-photo ${esc(cls)}" src="${esc(item.photo)}" alt="" loading="lazy" decoding="async">`;
    return svg(kind || (item && "seats" in item ? kindFor(item) : "cafe"), { cls, viewBox, label });
  }

  LCC.drawings = { svg, kindFor, picture, KINDS };
})();
