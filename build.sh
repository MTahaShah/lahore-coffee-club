#!/usr/bin/env bash
# Three Pours — assemble src/ into one self-contained index.html.
#
#   ./build.sh            build once
#   ./build.sh --watch    rebuild whenever a file in src/ changes
#
# The template's markers are replaced, so index.html stays one
# self-contained file:
#   <!-- @favicon -->  src/logos/favicon-32.png as a data URI
#   <!-- @styles -->   the CSS files below, with src/fonts/* (woff2, ttf) inlined
#                      as base64 wherever a stylesheet says url("fonts/…")
#   <!-- @logos -->    the logo SVGs below as hidden <template>s (ui.logo),
#                      and the official wallet badges (src/logos/wallet/) as
#                      <template id="badge-NAME"> (the gathering ticket)
#   <!-- @splash -->   src/logos/mark-animated.svg, inline (the loading screen)
#   <!-- @vendor -->   third-party scripts (VENDOR_JS: qrcode-generator), each
#                      after its licence text in a comment; no CDN, so QR codes
#                      work offline
#   <!-- @scripts -->  the JS files below, in order
#   <!-- @modules -->  ES modules carried as inert text (<script type="text/plain"
#                      id="mod-NAME">), turned into modules only when needed
#                      (passport3d.js): three.js (read from waitlist/vendor/)
#                      and the prototype's own passport (src/vendor/passport.js,
#                      a rebranded copy; waitlist/ is never edited)
# Add new files to these lists.
#
# PWA files can't be inlined (the phone fetches them as real files), so
# they are copied next to index.html with relative paths:
#   src/manifest.json -> manifest.json, src/sw.js -> sw.js,
#   src/manifest-cafe.json -> manifest-cafe.json, the icons below -> icons/
# cafe.html is the same built page as the "Three Pours Cafés" app: its own
# manifest and titles, and it opens on #/cafe when no route is given.
set -euo pipefail
cd "$(dirname "$0")"

SRC="src"
OUT="index.html"
TEMPLATE="$SRC/index.template.html"

CSS_FILES=(
  base.css
  cafe.css
  partner.css
  app.css
  club.css
  history.css
  explore.css
  pours.css
  admin.css
  dash.css
)

# Inlined as <template id="logo-NAME">; colours come from --logo-* in CSS
LOGO_FILES=(
  wordmark.svg
  mark.svg
  mark-full.svg
  mark-animated.svg
)
# Official wallet badge artwork (Apple / Google), used as-is on the gathering
# ticket: <template id="badge-apple-wallet">, <template id="badge-google-wallet">
BADGE_FILES=(
  "apple-wallet:wallet/add-to-apple-wallet.svg"
  "google-wallet:wallet/add-to-google-wallet.svg"
)
# The loading screen's mark (groups .mark-rings, .mark-cup, .mark-pour), inlined
# straight into <div id="splash"> by <!-- @splash -->
SPLASH_SVG="$SRC/logos/mark-animated.svg"
FONT_FILES=(
  Juliett-Regular.ttf
  Juliett-Bold.ttf
  Montserrat-Light.woff2
  Montserrat-Regular.woff2
  Montserrat-Medium.woff2
  Montserrat-SemiBold.woff2
)
FAVICON="$SRC/logos/favicon-32.png"

# Copied as real files for the installable app (PWA)
PWA_FILES=(manifest.json manifest-cafe.json sw.js)
ICON_FILES=(
  app-icon-192.png
  app-icon-512.png
  app-icon-maskable-512.png
  apple-touch-icon-180.png
)

# Order matters: data -> state -> ui -> router -> surfaces
JS_FILES=(
  data.js
  state.js
  ledger.js
  ui.js
  drawings.js
  router.js
  sync.js
  kit.js
  cafe.js
  partner.js
  admin.js
  app.js
  app-cafes.js
  app-brand.js
  app-plan.js
  app-order.js
  passport3d.js
  app-club.js
  app-history.js
  wallet/ticket-pass.js
  ticket-image.js
  app-gatherings.js
  app-circles.js
  app-welcome.js
  app-explore.js
  app-offer.js
  persist.js
)

# Third-party scripts bundled into the page (no CDN), each with its licence
# (<!-- @vendor -->): the licence file's text goes in a comment before the code
VENDOR_JS=(
  "vendor/qrcode-generator/qrcode.min.js:vendor/qrcode-generator/LICENSE.txt"
)

# Inert module text: id -> file (paths from the repo root)
MODULES=(
  "three:waitlist/vendor/three/three.module.min.js"
  "room:waitlist/vendor/three/RoomEnvironment.js"
  "passport:src/vendor/passport.js"
)

b64() { base64 < "$1" | tr -d '\n'; }

# Print a stylesheet with url("fonts/X.woff2" | "fonts/X.ttf") replaced by a
# base64 data URI (font/woff2 or font/ttf, from the file's extension)
FONT_SED=()
inline_fonts() {
  if [[ ${#FONT_SED[@]} -eq 0 ]]; then
    local f mime
    for f in "${FONT_FILES[@]}"; do
      case "$f" in *.ttf) mime="font/ttf" ;; *) mime="font/woff2" ;; esac
      FONT_SED+=(-e "s|url(\"fonts/$f\")|url(\"data:$mime;base64,$(b64 "$SRC/fonts/$f")\")|g")
    done
  fi
  sed "${FONT_SED[@]}" "$1"
}

build() {
  for f in "${CSS_FILES[@]}" "${JS_FILES[@]}"; do
    [[ -f "$SRC/$f" ]] || { echo "build: missing $SRC/$f" >&2; return 1; }
  done
  for f in "${LOGO_FILES[@]}"; do [[ -f "$SRC/logos/$f" ]] || { echo "build: missing $SRC/logos/$f" >&2; return 1; }; done
  for b in "${BADGE_FILES[@]}"; do [[ -f "$SRC/logos/${b#*:}" ]] || { echo "build: missing $SRC/logos/${b#*:}" >&2; return 1; }; done
  for f in "${FONT_FILES[@]}"; do [[ -f "$SRC/fonts/$f" ]] || { echo "build: missing $SRC/fonts/$f" >&2; return 1; }; done
  [[ -f "$FAVICON" ]] || { echo "build: missing $FAVICON" >&2; return 1; }
  for f in "${PWA_FILES[@]}"; do [[ -f "$SRC/$f" ]] || { echo "build: missing $SRC/$f" >&2; return 1; }; done
  for f in "${ICON_FILES[@]}"; do [[ -f "$SRC/logos/$f" ]] || { echo "build: missing $SRC/logos/$f" >&2; return 1; }; done
  local v
  for v in "${VENDOR_JS[@]}"; do
    for f in "${v%%:*}" "${v#*:}"; do [[ -f "$SRC/$f" ]] || { echo "build: missing $SRC/$f" >&2; return 1; }; done
    if grep -q -i -e '</script' -e '<!--' "$SRC/${v%%:*}"; then echo "build: $SRC/${v%%:*} contains '</script' or '<!--'" >&2; return 1; fi
  done
  local m
  for m in "${MODULES[@]}"; do
    [[ -f "${m#*:}" ]] || { echo "build: missing ${m#*:}" >&2; return 1; }
    if grep -q -i -e '</script' -e '<!--' "${m#*:}"; then echo "build: ${m#*:} contains '</script' or '<!--'" >&2; return 1; fi
  done

  # A literal </script> or </style> inside a source file would end the tag early
  if grep -l -i '</script' "${JS_FILES[@]/#/$SRC/}" >/dev/null 2>&1; then
    echo "build: a JS file contains '</script'; split it as '<\\/script'" >&2; return 1
  fi
  if grep -l -i '</style' "${CSS_FILES[@]/#/$SRC/}" >/dev/null 2>&1; then
    echo "build: a CSS file contains '</style'" >&2; return 1
  fi

  # Syntax-check scripts when Node is available
  if command -v node >/dev/null 2>&1; then
    for f in "${JS_FILES[@]}"; do node --check "$SRC/$f" || return 1; done
    node --check "$SRC/sw.js" || return 1
  fi

  local tmp
  tmp="$(mktemp "${TMPDIR:-/tmp}/lcc-build.XXXXXX")"
  while IFS= read -r line || [[ -n "$line" ]]; do
    case "$line" in
      *"<!-- @favicon -->"*)
        echo "  <link rel=\"icon\" type=\"image/png\" sizes=\"32x32\" href=\"data:image/png;base64,$(b64 "$FAVICON")\">"
        ;;
      *"<!-- @styles -->"*)
        echo "<style>"
        for f in "${CSS_FILES[@]}"; do echo "/* ---- $SRC/$f ---- */"; inline_fonts "$SRC/$f"; echo; done
        echo "</style>"
        ;;
      *"<!-- @logos -->"*)
        echo "<div id=\"lcc-logos\" hidden>"
        for f in "${LOGO_FILES[@]}"; do
          echo "<template id=\"logo-${f%.svg}\">"; cat "$SRC/logos/$f"; echo; echo "</template>"
        done
        for b in "${BADGE_FILES[@]}"; do
          echo "<template id=\"badge-${b%%:*}\">"; cat "$SRC/logos/${b#*:}"; echo; echo "</template>"
        done
        echo "</div>"
        ;;
      *"<!-- @splash -->"*)
        cat "$SPLASH_SVG"; echo
        ;;
      *"<!-- @vendor -->"*)
        for v in "${VENDOR_JS[@]}"; do
          echo "<script>"; echo "/*!"; sed -e 's|\*/|* /|g' "$SRC/${v#*:}"; echo "*/"; cat "$SRC/${v%%:*}"; echo; echo "</script>"
        done
        ;;
      *"<!-- @modules -->"*)
        for m in "${MODULES[@]}"; do
          echo "<script type=\"text/plain\" id=\"mod-${m%%:*}\">"; cat "${m#*:}"; echo; echo "</script>"
        done
        ;;
      *"<!-- @scripts -->"*)
        for f in "${JS_FILES[@]}"; do
          echo "<script>"; echo "/* ---- $SRC/$f ---- */"; cat "$SRC/$f"; echo; echo "</script>"
        done
        ;;
      *) printf '%s\n' "$line" ;;
    esac
  done < "$TEMPLATE" > "$tmp"
  mv "$tmp" "$OUT"

  # cafe.html: the café app. Same page, its own manifest, titles and start route.
  # The route line goes first in <head>, before any script reads the hash.
  local cafe_tmp
  cafe_tmp="$(mktemp "${TMPDIR:-/tmp}/lcc-cafe.XXXXXX")"
  sed \
    -e 's|<link rel="manifest" href="manifest.json">|<link rel="manifest" href="manifest-cafe.json">|' \
    -e 's|<meta name="apple-mobile-web-app-title" content="Three Pours">|<meta name="apple-mobile-web-app-title" content="Three Pours Cafés">|' \
    -e 's|<title>Three Pours</title>|<title>Three Pours Cafés</title>|' \
    -e 's|<meta charset="utf-8">|<meta charset="utf-8">\
  <script>if (!location.hash \|\| location.hash === "#") history.replaceState(null, "", location.pathname + location.search + "#/cafe");</script>|' \
    "$OUT" > "$cafe_tmp"
  for want in 'href="manifest-cafe.json"' 'content="Three Pours Cafés"' '<title>Three Pours Cafés</title>' '"#/cafe");</script>'; do
    grep -qF "$want" "$cafe_tmp" || { echo "build: cafe.html is missing $want (did the template change?)" >&2; rm -f "$cafe_tmp"; return 1; }
  done
  mv "$cafe_tmp" cafe.html

  # PWA files next to index.html (relative paths, so a subfolder works too)
  for f in "${PWA_FILES[@]}"; do cp "$SRC/$f" "$f"; done
  mkdir -p icons
  for f in "${ICON_FILES[@]}"; do cp "$SRC/logos/$f" "icons/$f"; done

  local size
  size=$(wc -c < "$OUT" | tr -d ' ')
  echo "build: wrote $OUT ($(( size / 1024 )) KB) at $(date +%H:%M:%S)"
}

build

if [[ "${1:-}" == "--watch" ]]; then
  echo "build: watching $SRC/ (Ctrl+C to stop)"
  stamp() { find "$SRC" -type f -exec stat -f '%m %N' {} + 2>/dev/null || find "$SRC" -type f -exec stat -c '%Y %n' {} +; }
  last="$(stamp)"
  while sleep 1; do
    now="$(stamp)"
    if [[ "$now" != "$last" ]]; then last="$now"; build || true; fi
  done
fi
