#!/bin/sh
# Live-Demo von disslxt bauen (disslxt-info.slxt.org/demo/).
#
# Nimmt das echte Frontend (frontend/ + shared/ aus git, Stand DEMO_REF – Standard HEAD, nie ungespeicherte
# Änderungen der App) und baut es mit Vite im node-Container – mit der Fake-Schicht aus sites/demo/src/ als erstem
# Modul und den Patches aus sites/demo/vite.demo.config.ts (Basis /demo/). Ergebnis: ein statischer Ordner ohne
# Service Worker und Manifest.
#
#   sh sites/demo/bauen.sh                    # → sites/web/demo/ (in einem Schritt ausgetauscht)
#   sh sites/demo/bauen.sh /pfad/zum/ziel     # woanders hin (zum Prüfen)
#   DEMO_REF=dev sh sites/demo/bauen.sh       # anderer git-Stand der App
#
# Kein Node auf dem Rechner nötig: pnpm läuft im Container (node:22-bookworm-slim) mit dem pnpm-Speicher des
# Benutzers (~/.local/share/pnpm/store); nur die Installation darf ins Netz, Prüfen und Bauen laufen ohne Netz.
# Danach immer sh sites/demo/pruefen.sh (macht sites/demo/ausrollen.sh selbst).
set -eu
cd "$(dirname "$0")/../.."
REPO=$PWD
REF=${DEMO_REF:-HEAD}
ZIEL=${1:-$REPO/sites/web/demo}
NODE=${DEMO_NODE:-node:22.23.5-bookworm-slim}
STORE=${PNPM_STORE:-$HOME/.local/share/pnpm/store}
CACHE=$REPO/sites/demo/.cache

COMMIT=$(git rev-parse --short "$REF") || { echo "✗ git-Stand $REF nicht gefunden"; exit 1; }
mkdir -p "$CACHE/corepack" "$STORE"
BAU=$(mktemp -d "$CACHE/bau-XXXXXX")
NEU=$(mktemp -d "$(dirname "$ZIEL")/.demo-neu-XXXXXX" 2>/dev/null || mktemp -d "$CACHE/neu-XXXXXX")
aufraeumen() { rm -rf "$BAU" "$NEU"; }
trap aufraeumen EXIT

# 1. Quelle: genau der git-Stand (ohne sites/ und docs/ – die braucht der Bau nicht)
git archive --format=tar "$REF" -- . ':(exclude)sites' ':(exclude)docs' | tar -x -C "$BAU"
mkdir -p "$BAU/frontend/src/__demo__"
cp sites/demo/src/*.ts sites/demo/src/demo.css "$BAU/frontend/src/__demo__/"
cp sites/demo/src/demo-init.js "$BAU/frontend/public/demo-init.js"
cp sites/demo/vite.demo.config.ts "$BAU/frontend/vite.demo.config.ts"
# Kein Service Worker, kein Manifest, kein theme-init.js (ersetzt durch demo-init.js)
rm -f "$BAU/frontend/public/sw.js" "$BAU/frontend/public/manifest.webmanifest" "$BAU/frontend/public/theme-init.js"

container() {
  netz=$1
  shift
  docker run --rm --user "$(id -u):$(id -g)" --cap-drop ALL --security-opt no-new-privileges:true \
    --network "$netz" -e HOME=/tmp -e COREPACK_HOME=/corepack -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    -e npm_config_store_dir=/store -e CI=1 \
    -v "$BAU:/w" -v "$STORE:/store" -v "$CACHE/corepack:/corepack" -w /w "$NODE" \
    sh -ec "mkdir -p /tmp/bin && corepack enable --install-directory /tmp/bin && export PATH=/tmp/bin:\$PATH && $*"
}

# 2. Abhängigkeiten (nur dieser Schritt hat Netz – meist reicht der pnpm-Speicher)
echo "… pnpm install (Stand $COMMIT)"
container bridge 'pnpm install --frozen-lockfile --prefer-offline --reporter=silent' >/dev/null

# 3. Typprüfung (App + Fake-Schicht) und Bau – ohne Netz
echo "… tsc + vite build"
LOG=$CACHE/bau.log
if ! container none 'cd frontend && pnpm exec tsc --noEmit -p tsconfig.json && pnpm exec vite build --config vite.demo.config.ts --logLevel warn' >"$LOG" 2>&1; then
  tail -40 "$LOG"
  echo "✗ Typprüfung oder Bau fehlgeschlagen (ganzes Protokoll: $LOG)"
  exit 1
fi
grep -v 'vite-reporter\|Some chunks are larger\|chunkSizeWarningLimit\|manualChunks\|build.rollupOptions\|^ *$\|^- \|^(!)' "$LOG" | sed 's/^/  /' || true
DIST=$BAU/frontend/dist-demo
[ -f "$DIST/index.html" ] || { echo "✗ Bau fehlgeschlagen (kein index.html)"; exit 1; }

# 4. Nachprüfen: alles unter /demo/, Fake-Schicht vor der App, kein Service Worker/Manifest
grep -q 'src="/demo/demo-init.js"' "$DIST/index.html" || { echo "✗ demo-init.js fehlt in index.html"; exit 1; }
if grep -oE '(src|href)="/[^"]*"' "$DIST/index.html" | grep -v '="/demo/'; then
  echo "✗ index.html verweist auf Pfade außerhalb von /demo/"; exit 1
fi
for weg in sw.js manifest.webmanifest theme-init.js; do
  [ ! -e "$DIST/$weg" ] || { echo "✗ $weg ist im Bau gelandet"; exit 1; }
done
grep -rqs "__demo__\|Demo – erfundene\|Erfundene Daten" "$DIST/assets" || { echo "✗ Fake-Schicht nicht im Bundle"; exit 1; }

# 5. Ins Ziel (in einem Schritt austauschen)
cp -R "$DIST/." "$NEU/"
printf 'disslxt-Demo · App-Stand %s (%s) · gebaut %s\n' "$COMMIT" "$REF" "$(date -u +%Y-%m-%dT%H:%MZ)" >"$NEU/STAND.txt"
find "$NEU" -type d -exec chmod 755 {} + && find "$NEU" -type f -exec chmod 644 {} +
if [ -e "$ZIEL" ]; then
  mv "$ZIEL" "$ZIEL.alt"
fi
mv "$NEU" "$ZIEL"
rm -rf "$ZIEL.alt"
NEU=/nichts
echo "✓ Demo gebaut: $ZIEL ($(cat "$ZIEL/STAND.txt"))"
