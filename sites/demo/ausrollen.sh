#!/bin/sh
# Live-Demo bauen, prüfen und auf disslxt-info.slxt.org/demo/ bringen.
#
#   cd ~/disslxt && sh sites/demo/ausrollen.sh
#
# 1. baut die Demo aus dem eingecheckten Stand (HEAD) in einen Zwischenordner (sites/demo/bauen.sh),
# 2. prüft sie (sites/demo/pruefen.sh – optional mit $DEMO_MUSTER_DATEI),
# 3. tauscht sites/web/demo/ in einem Schritt aus (der Container „disslxt-web“ liest sites/web live),
# 4. startet disslxt-web neu, falls der laufende Container produktseite.conf noch nicht kennt
#    (neue Einzeldatei-Einbindung → docker compose up -d --force-recreate web),
# 5. prüft die Live-Adressen über den lokalen Port.
# Nur sites/web/demo/ wird ersetzt; andere Seiten und Container bleiben unberührt.
set -eu
cd "$(dirname "$0")/../.."
REPO=$PWD
WEB=$REPO/sites/web
PORT=${DEMO_PORT:-8092}

# Nur im Checkout, den der laufende Container wirklich ausliefert (nicht aus einem Worktree – der feste
# Compose-Projektname würde sonst den Live-Container mit den Dateien des Worktrees neu erstellen).
if docker ps --format '{{.Names}}' | grep -qx disslxt-web; then
  QUELLE=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/usr/share/nginx/html"}}{{.Source}}{{end}}{{end}}' disslxt-web)
  if [ "$QUELLE" != "$WEB" ]; then
    echo "✗ disslxt-web liefert $QUELLE aus, nicht $WEB – ausrollen nur im Live-Checkout."
    echo "  Zum Testen: sh sites/demo/bauen.sh /irgendwo && sh sites/demo/pruefen.sh /irgendwo"
    exit 1
  fi
fi

TMP=$(mktemp -d "$WEB/.demo-neu-XXXXXX")
trap 'rm -rf "$TMP"' EXIT

if ! git diff --quiet HEAD -- frontend shared sites/demo 2>/dev/null; then
  echo "! Ungespeicherte Änderungen in frontend/, shared/ oder sites/demo/ – gebaut wird der eingecheckte Stand (HEAD)."
  echo "  Ausnahme: sites/demo/src und vite.demo.config.ts kommen aus der Arbeitskopie."
fi

sh sites/demo/bauen.sh "$TMP/demo"
sh sites/demo/pruefen.sh "$TMP/demo"

# Austauschen
if [ -e "$WEB/demo" ]; then mv "$WEB/demo" "$WEB/.demo-alt"; fi
mv "$TMP/demo" "$WEB/demo"
rm -rf "$WEB/.demo-alt"
echo "✓ sites/web/demo ausgetauscht"

# nginx: kennt der laufende Container die Demo-Konfiguration schon?
if docker ps --format '{{.Names}}' | grep -qx disslxt-web; then
  if ! docker exec disslxt-web test -f /etc/nginx/disslxt/produktseite.conf 2>/dev/null ||
    ! docker exec -i disslxt-web cmp -s /etc/nginx/disslxt/produktseite.conf /dev/stdin <sites/deploy/produktseite.conf 2>/dev/null ||
    ! docker exec -i disslxt-web cmp -s /etc/nginx/conf.d/default.conf /dev/stdin <sites/deploy/nginx.conf 2>/dev/null; then
    echo "… nginx-Konfiguration geändert – disslxt-web neu erstellen"
    (cd sites && docker compose up -d --force-recreate web)
    sleep 2
  fi
  docker exec disslxt-web nginx -t >/dev/null 2>&1 || { echo "✗ nginx -t schlägt fehl"; exit 1; }
else
  echo "! Container disslxt-web läuft nicht – Live-Prüfung übersprungen"
  exit 0
fi

# Live-Prüfung (lokaler Port des Containers)
B=http://127.0.0.1:$PORT
code() { curl -s -o /dev/null -w '%{http_code}' "$B$1"; }
[ "$(code /demo/)" = 200 ] || { echo "✗ /demo/ antwortet nicht mit 200"; exit 1; }
[ "$(code /demo/guilds/x)" = 200 ] || { echo "✗ App-Pfade unter /demo/ fallen nicht auf index.html zurück"; exit 1; }
curl -sI "$B/demo/" | grep -qi "content-security-policy:.*connect-src 'none'" || { echo "✗ CSP der Demo fehlt"; exit 1; }
[ "$(code /get.sh)" = 302 ] || { echo "✗ /get.sh leitet nicht weiter"; exit 1; }
[ "$(code /)" = 200 ] || { echo "✗ Produktseite antwortet nicht"; exit 1; }
echo "✓ Live: $B/demo/ ($(curl -s "$B/demo/STAND.txt"))"
