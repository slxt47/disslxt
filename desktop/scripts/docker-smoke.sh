#!/bin/sh
# Selbsttest der gebauten Linux-App (dist/linux-<arch>-unpacked) unter Xvfb in Docker (src/selbsttest.js):
#   1. gegen die Testseite test/seite/ (python3 -m http.server im Container): Brücke, Rechte, Mikrofon/Kamera
#      (Attrappen), Bildschirm teilen, Benachrichtigungen (Benachrichtigungsdienst dunst; dbus-monitor zeichnet auf,
#      was beim Dienst ankommt), Ungelesene, Deep Links, Autostart-Datei, Navigation.
#   2. ohne OHNE_LIVE=1: kurz gegen https://disslxt.slxt.org (nur die Anmeldeseite, es wird nichts eingegeben).
# Aufruf aus dem Projektordner: sh desktop/scripts/docker-smoke.sh   (NEU_BAUEN=1: App vorher neu bauen)
# Fehlt dist/linux-<arch>-unpacked, wird nur dieses Verzeichnis gebaut (electron-builder --dir, ~1 min).
set -e
cd "$(dirname "$0")/.."
case "$(uname -m)" in aarch64|arm64) ARCH=arm64 ;; *) ARCH=x64 ;; esac
APP="dist/linux-$ARCH-unpacked"
[ "$ARCH" = x64 ] && APP=dist/linux-unpacked
BILD=node:22.23.5-bookworm-slim
CACHE="${CACHE:-$HOME/.cache/disslxt-desktop}"
if [ ! -x "$APP/disslxt" ] || [ -n "$NEU_BAUEN" ]; then
  mkdir -p "$CACHE/home"
  docker run --rm -u "$(id -u):$(id -g)" -v "$PWD":/d -v "$CACHE":/c -w /d -e HOME=/c/home -e npm_config_cache=/c/npm \
    -e ELECTRON_CACHE=/c/electron -e ELECTRON_BUILDER_CACHE=/c/builder "$BILD" sh -ec '
      npm ci --no-audit --no-fund >/dev/null
      npx electron-builder --linux dir --'"$ARCH"' --publish never >/dev/null'
fi
docker run --rm --shm-size=1g -v "$PWD/$APP":/app:ro -v "$PWD/test/seite":/seite:ro -e "OHNE_LIVE=${OHNE_LIVE:-}" "$BILD" sh -ec '
  apt-get update -qq && apt-get install -y -qq --no-install-recommends xvfb xauth libgtk-3-0 libnss3 libasound2 libgbm1 \
    libxss1 libxtst6 libatspi2.0-0 libdrm2 libxkbcommon0 libsecret-1-0 libnotify4 dbus-x11 dunst python3 ca-certificates >/dev/null
  (cd /seite && python3 -m http.server 8254 --bind 127.0.0.1 >/dev/null 2>&1 &)
  Xvfb :99 -screen 0 1280x900x24 -nolisten tcp >/dev/null 2>&1 &
  export DISPLAY=:99
  eval "$(dbus-launch --sh-syntax)"
  sleep 1
  dunst >/dev/null 2>&1 &
  dbus-monitor --session "interface=org.freedesktop.Notifications,member=Notify" > /tmp/dienst.log 2>&1 &
  sleep 1
  filter() { grep -E "DISSLXT_(SELBSTTEST|DESKTOP_BEREIT)" | tee "$1"; }
  # --no-sandbox nur hier: im Container fehlt der SUID-Helfer/Namespaces für die Chromium-Sandbox
  DISSLXT_DESKTOP_TEST=1 DISSLXT_DESKTOP_SELBSTTEST=1 DISSLXT_DESKTOP_TEST_QUELLE=erste DISSLXT_DESKTOP_PROFIL=/tmp/profil \
  XDG_CONFIG_HOME=/tmp/xdg DISSLXT_ADRESSE=http://127.0.0.1:8254/ timeout 180 /app/disslxt --no-sandbox 2>&1 | filter /tmp/aus.txt
  echo "Beim Benachrichtigungsdienst angekommen:"
  grep -o "string \"disslxt-Test[^\"]*\"" /tmp/dienst.log | sort | uniq -c
  grep -q "\"ok\":true}$" /tmp/aus.txt
  grep -q "disslxt-Test Web" /tmp/dienst.log && grep -q "disslxt-Test Br" /tmp/dienst.log
  if [ -z "$OHNE_LIVE" ]; then
    DISSLXT_DESKTOP_TEST=1 DISSLXT_DESKTOP_SELBSTTEST=1 DISSLXT_DESKTOP_SELBSTTEST_ART=live DISSLXT_DESKTOP_PROFIL=/tmp/profil-live \
    timeout 120 /app/disslxt --no-sandbox 2>&1 | filter /tmp/live.txt
    grep -q "\"ok\":true}$" /tmp/live.txt
  fi
  echo "Selbsttest ok"
'
