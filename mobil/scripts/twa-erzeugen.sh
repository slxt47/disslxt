#!/bin/sh
# mobil/android/ neu erzeugen (Bubblewrap-Kern 1.27.0 in Docker, ohne Android-SDK). Die Symbole kommen aus
# frontend/public/ und mobil/symbole/ (das Skript startet dafür im Container kurz einen Server auf 127.0.0.1).
# Aufruf aus dem Projektordner:            sh mobil/scripts/twa-erzeugen.sh
# Neue Version (versionCode daraus):       DISSLXT_ANDROID_VERSION=1.0.1 sh mobil/scripts/twa-erzeugen.sh
# Das Selbst-Update (update/, Tests, Layout, Texte) übernimmt es aus dem bisherigen mobil/android/.
set -e
cd "$(dirname "$0")/../.."
NODE=node:22.23.5-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -e "DISSLXT_ANDROID_VERSION=${DISSLXT_ANDROID_VERSION:-}" --memory 1g -v "$PWD":/p -w /p/mobil "$NODE" sh -ec '
    npm ci --no-audit --no-fund --ignore-scripts >/dev/null
    rm -rf android.neu && node scripts/twa-erzeugen.mjs android.neu ../frontend/public/manifest.webmanifest
    rm -rf android && mv android.neu android && rm -rf node_modules
  '
echo "mobil/android/ erzeugt"
