#!/bin/sh
# Gebaute Live-Demo prüfen, bevor sie online geht (macht sites/demo/ausrollen.sh selbst).
#
#   sh sites/demo/pruefen.sh                  # prüft sites/web/demo/
#   sh sites/demo/pruefen.sh /pfad/zur/demo   # anderer Ordner
#
# Die Demo ist öffentlich – darin darf nichts stehen, was nicht auch im öffentlichen Quellcode stehen könnte:
#   • nur erlaubte Hosts (Allowlist unten) und E-Mail-Adressen unter example.org
#   • keine Pfade wie /home/…, keine IP-Adressen außer 127.0.0.1/0.0.0.0
#   • keine Geheimnisse (gitleaks)
#   • kein Service Worker, kein Manifest, Fake-Schicht vorhanden, nichts außerhalb von /demo/ eingebunden
# Zusätzliche, nicht öffentliche Suchmuster (eins pro Zeile, grep -E) liest das Skript aus $DEMO_MUSTER_DATEI,
# falls gesetzt – so bleiben server-spezifische Namen aus diesem Repository heraus.
set -eu
cd "$(dirname "$0")/../.."
DEMO=${1:-sites/web/demo}
GITLEAKS=${DEMO_GITLEAKS:-zricethezav/gitleaks:v8.30.0}
fehler=0
schlecht() {
  echo "✗ $*"
  fehler=1
}

[ -f "$DEMO/index.html" ] || { echo "✗ $DEMO/index.html fehlt – erst sh sites/demo/bauen.sh"; exit 1; }
[ -f "$DEMO/STAND.txt" ] || schlecht "STAND.txt fehlt"
for weg in sw.js manifest.webmanifest theme-init.js; do
  [ ! -e "$DEMO/$weg" ] || schlecht "$weg gehört nicht in die Demo"
done
grep -q 'src="/demo/demo-init.js"' "$DEMO/index.html" || schlecht "demo-init.js nicht eingebunden"
grep -q 'name="robots" content="noindex"' "$DEMO/index.html" || schlecht "noindex fehlt"
! grep -q 'rel="manifest"' "$DEMO/index.html" || schlecht "Manifest-Link in index.html"
if grep -oE '(src|href)="/[^"]*"' "$DEMO/index.html" | grep -v '="/demo/' >/dev/null; then
  schlecht "index.html bindet Dateien außerhalb von /demo/ ein"
fi
grep -rqs "Erfundene Daten" "$DEMO/assets" || schlecht "Fake-Schicht (Demo-Band) nicht im Bundle"
grep -rqs "serviceWorker.register\|register('/sw.js'\|register(\"/sw.js\"" "$DEMO/assets" &&
  echo "  (Hinweis: Code zum Registrieren des Service Workers ist im Bundle – boot.ts entfernt navigator.serviceWorker, die CSP sperrt worker-src)"

# Hosts: alles, was wie eine URL aussieht, muss auf der Liste stehen
ERLAUBT='^(www\.w3\.org|json-schema\.org|reactjs\.org|react\.dev|reactrouter\.com|simplewebauthn\.dev|localhost|demo\.invalid|([a-z0-9-]+\.)*example\.(org|com|net)|disslxt(-info|-hilfe)?\.slxt\.org|github\.com|lizenz\.slxt\.dev|www\.elastic\.co)$'
fremd=$(grep -rohE 'https?://[a-zA-Z0-9.-]+' "$DEMO" | sed -E 's#https?://##' | sort -u | grep -vE "$ERLAUBT" || true)
[ -z "$fremd" ] || schlecht "unbekannte Hosts in der Demo: $(echo "$fremd" | tr '\n' ' ')"

# E-Mail-Adressen nur unter example.org/.com/.net
mails=$(grep -rohE '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[a-z]{2,}' "$DEMO" | sort -u |
  grep -vE '@example\.(org|com|net)$' || true)
[ -z "$mails" ] || schlecht "E-Mail-Adressen in der Demo: $(echo "$mails" | tr '\n' ' ')"

# Pfade und IP-Adressen
! grep -rqsE '/home/[a-z]|/root/|/opt/[a-z]' "$DEMO" || schlecht "Dateipfade des Servers in der Demo"
ips=$(grep -rohE '\b([0-9]{1,3}\.){3}[0-9]{1,3}\b' "$DEMO" | sort -u | grep -vE '^(127\.0\.0\.1|0\.0\.0\.0)$' |
  grep -E '^(1[0-9]{2}|2[0-5][0-9]|[1-9][0-9]?)\.' || true)
[ -z "$ips" ] || schlecht "IP-Adressen in der Demo: $(echo "$ips" | tr '\n' ' ')"

# Nicht öffentliche Muster (optional, Datei außerhalb des Repos)
if [ -n "${DEMO_MUSTER_DATEI:-}" ] && [ -f "$DEMO_MUSTER_DATEI" ]; then
  if grep -rlqsiEf "$DEMO_MUSTER_DATEI" "$DEMO"; then
    schlecht "Muster aus \$DEMO_MUSTER_DATEI gefunden: $(grep -rlsiEf "$DEMO_MUSTER_DATEI" "$DEMO" | tr '\n' ' ')"
  fi
fi

# Geheimnisse
if docker image inspect "$GITLEAKS" >/dev/null 2>&1 || docker pull -q "$GITLEAKS" >/dev/null 2>&1; then
  ABS=$(cd "$DEMO" && pwd)
  docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges:true --user "$(id -u):$(id -g)" \
    -v "$ABS:/demo:ro" "$GITLEAKS" dir /demo --no-banner >/dev/null 2>&1 || schlecht "gitleaks hat etwas gefunden"
else
  schlecht "gitleaks-Image $GITLEAKS nicht verfügbar"
fi

if [ "$fehler" -ne 0 ]; then
  echo "✗ Demo-Prüfung fehlgeschlagen ($DEMO)"
  exit 1
fi
echo "✓ Demo geprüft: $DEMO ($(cat "$DEMO/STAND.txt" 2>/dev/null || echo ohne STAND.txt))"
