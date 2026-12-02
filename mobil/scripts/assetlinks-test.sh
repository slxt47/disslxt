#!/bin/sh
# Test der Regel für /.well-known/assetlinks.json in deploy/Caddyfile (Android-App ohne Adressleiste, docs/MOBIL.md):
# startet je Fall einen Wegwerf-Caddy (dasselbe Image wie deploy/caddy.Dockerfile, ohne Netz nach außen, Port nur auf
# 127.0.0.1) mit ANDROID_CERT_SHA256 und prüft Status, Content-Type und JSON.
#
#   sh mobil/scripts/assetlinks-test.sh
#
# Braucht docker, curl und python3. Läuft auch im Workflow .github/workflows/android.yml.
set -eu
cd "$(dirname "$0")/../.."
CADDY=$(sed -n 's/^FROM \(caddy:[^ ]*@sha256:[0-9a-f]*\).*/\1/p' deploy/caddy.Dockerfile | head -n1)
[ -n "$CADDY" ] || { echo "✗ Caddy-Image in deploy/caddy.Dockerfile nicht gefunden" >&2; exit 1; }
PAKET=org.slxt.disslxt.twa
A=$(printf 'AB:%.0s' $(seq 31))CD
B=$(printf '01:%.0s' $(seq 31))EF
C=$(printf 'F0:%.0s' $(seq 31))0F
T=$(mktemp -d "${TMPDIR:-/tmp}/assetlinks-test.XXXXXX")
NAME=assetlinks-test-$$
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -rf "$T"' EXIT
fehler=0
# Attrappe der App-Seite: fiele die Anfrage zur Single-Page-App durch (try_files → index.html), käme 200 mit HTML
mkdir "$T/srv"
echo '<!doctype html><html><body>App</body></html>' > "$T/srv/index.html"
chmod -R a+rX "$T"

# fall <beschreibung> <erwarteter status> <erwartete fingerabdrücke, Komma-getrennt> [<ANDROID_CERT_SHA256>]
fall() {
  beschreibung=$1; soll_status=$2; soll_fp=$3
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  if [ $# -ge 4 ]; then
    docker run -d --name "$NAME" --read-only --tmpfs /tmp --tmpfs /data --tmpfs /config --cap-drop ALL \
      --cap-add NET_BIND_SERVICE --security-opt no-new-privileges -p 127.0.0.1::80 -e "ANDROID_CERT_SHA256=$4" \
      -v "$PWD/deploy/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$T/srv:/srv:ro" "$CADDY" >/dev/null
  else
    docker run -d --name "$NAME" --read-only --tmpfs /tmp --tmpfs /data --tmpfs /config --cap-drop ALL \
      --cap-add NET_BIND_SERVICE --security-opt no-new-privileges -p 127.0.0.1::80 \
      -v "$PWD/deploy/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$T/srv:/srv:ro" "$CADDY" >/dev/null
  fi
  port=$(docker port "$NAME" 80/tcp | sed -n 's/^127\.0\.0\.1:\([0-9]*\)$/\1/p' | head -n1)
  url="http://127.0.0.1:$port/.well-known/assetlinks.json"
  i=0
  until [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/")" = 200 ]; do
    i=$((i + 1)); [ "$i" -lt 50 ] || { echo "✗ $beschreibung: Caddy startet nicht"; docker logs "$NAME" 2>&1 | tail -5; fehler=1; return; }
    sleep 0.2
  done
  status=$(curl -s -o "$T/antwort" -D "$T/kopf" -w '%{http_code}' "$url")
  kopf_status=$(curl -s -o /dev/null -I -w '%{http_code}' "$url")
  if python3 - "$soll_status" "$status" "$kopf_status" "$soll_fp" "$PAKET" "$T/antwort" "$T/kopf" <<'PY'
import json, sys
soll_status, status, kopf_status, soll_fp, paket, antwort, kopf = sys.argv[1:]
fehler = []
if status != soll_status:
    fehler.append(f'Status {status} statt {soll_status}')
if kopf_status != soll_status:
    fehler.append(f'HEAD: Status {kopf_status} statt {soll_status}')
if soll_status == '200':
    kopfzeilen = open(kopf, encoding='utf-8').read().lower()
    if 'content-type: application/json' not in kopfzeilen:
        fehler.append('Content-Type ist nicht application/json')
    try:
        daten = json.load(open(antwort, encoding='utf-8'))
        erwartet = [{
            'relation': ['delegate_permission/common.handle_all_urls'],
            'target': {'namespace': 'android_app', 'package_name': paket,
                       'sha256_cert_fingerprints': soll_fp.split(',')},
        }]
        if daten != erwartet:
            fehler.append(f'JSON {json.dumps(daten)} statt {json.dumps(erwartet)}')
    except ValueError as e:
        fehler.append(f'kein JSON: {e}')
else:
    inhalt = open(antwort, encoding='utf-8', errors='replace').read()
    if '<html' in inhalt.lower():
        fehler.append('liefert die App-Seite statt 404')
if fehler:
    print('; '.join(fehler))
    sys.exit(1)
PY
  then
    echo "✓ $beschreibung"
  else
    echo "✗ $beschreibung"
    fehler=1
  fi
}

fall "ohne ANDROID_CERT_SHA256: 404" 404 ""
fall "leer: 404" 404 "" ""
fall "ein Fingerabdruck" 200 "$A" "$A"
fall "zwei, mit Leerzeichen" 200 "$A,$B" " $A , $B "
fall "drei" 200 "$A,$B,$C" "$A,$B,$C"
fall "vier: 404" 404 "" "$A,$B,$C,$A"
fall "Kleinbuchstaben: 404" 404 "" "$(echo "$A" | tr 'A-F' 'a-f')"
fall "ohne Doppelpunkte: 404" 404 "" "$(echo "$A" | tr -d ':')"
fall "zu kurz: 404" 404 "" "${A%:CD}"
fall "Anhängsel: 404" 404 "" "$A,"
fall "JSON einschleusen: 404" 404 "" "$A\"],\"x\":[\"$B"
fall "Unsinn: 404" 404 "" "kein-fingerabdruck"

# Gegenprobe: die übrige Seite liefert weiter die App (Attrappe), auch unter /.well-known/
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" --read-only --tmpfs /tmp --tmpfs /data --tmpfs /config --cap-drop ALL \
  --cap-add NET_BIND_SERVICE --security-opt no-new-privileges -p 127.0.0.1::80 -e "ANDROID_CERT_SHA256=$A" \
  -v "$PWD/deploy/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$T/srv:/srv:ro" "$CADDY" >/dev/null
port=$(docker port "$NAME" 80/tcp | sed -n 's/^127\.0\.0\.1:\([0-9]*\)$/\1/p' | head -n1)
i=0
until [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/")" = 200 ]; do
  i=$((i + 1)); [ "$i" -lt 50 ] || break
  sleep 0.2
done
if curl -s "http://127.0.0.1:$port/kanal/1" | grep -q '<html>' && curl -s "http://127.0.0.1:$port/.well-known/anderes" | grep -q '<html>'; then
  echo "✓ übrige Pfade: weiter die App-Seite"
else
  echo "✗ übrige Pfade: nicht mehr die App-Seite"
  fehler=1
fi

# Formatierung wie `caddy fmt` (sonst warnt Caddy bei jedem Start)
if docker run --rm -v "$PWD/deploy/Caddyfile:/c:ro" "$CADDY" caddy fmt /c | cmp -s - deploy/Caddyfile; then
  echo "✓ deploy/Caddyfile ist formatiert"
else
  echo "✗ deploy/Caddyfile ist nicht formatiert (caddy fmt)"
  fehler=1
fi

if [ "$fehler" -ne 0 ]; then
  echo "✗ assetlinks.json: Fehler" >&2
  exit 1
fi
echo "✓ assetlinks.json: alle Fälle bestanden ($CADDY)"
