#!/bin/sh
# Upload-Schlüssel der Android-App erzeugen – einmalig, auf dem Server. Er verlässt den Server nie: signiert wird dort
# mit mobil/scripts/release-signieren.sh, GitHub bekommt keine Signatur-Secrets.
#
#   sh mobil/scripts/schluessel-erzeugen.sh            # legt ~/geheim/disslxt-android/ an
#   ZIEL=/anderer/ordner sh mobil/scripts/schluessel-erzeugen.sh
#
# Erzeugt mit keytool (JDK 17 in Docker, läuft auch auf aarch64; ohne Netz im Container):
#   upload.jks          PKCS12-Keystore, RSA 4096, Alias $ALIAS, gültig 10000 Tage (~27 Jahre; Play verlangt > 2033)
#   passwoerter.env     zufälliges Passwort (PKCS12: Store- und Key-Passwort sind gleich)
#   fingerabdruck.txt   SHA-256 des Zertifikats (öffentlich, für ANDROID_CERT_SHA256 → assetlinks.json)
# Ordner 700, Dateien 600. Das Passwort erscheint nie auf dem Bildschirm und nie auf einer Kommandozeile.
# Den Ordner zusätzlich sicher sichern (z. B. Vaultwarden-Anhang): ohne Schlüssel lassen sich installierte Apps nicht
# mehr aktualisieren (Android verlangt für Updates denselben Schlüssel).
set -eu
ZIEL=${ZIEL:-$HOME/geheim/disslxt-android}
ALIAS=${ALIAS:-disslxt}
JDK=eclipse-temurin:17.0.21_9-jdk@sha256:fbe9d94debbe24e529acfe235b98f065edea050a2dc00129b7d86261ce3248c8
DNAME=${DNAME:-CN=disslxt, O=slxt}

case "$ALIAS" in *[!a-z0-9_-]*|'') echo "ALIAS nur aus a-z, 0-9, _ und -" >&2; exit 2 ;; esac
if [ -e "$ZIEL/upload.jks" ]; then
  echo "$ZIEL/upload.jks gibt es schon – nicht überschrieben. Einen Upload-Schlüssel erzeugt man nur einmal." >&2
  exit 1
fi
command -v docker >/dev/null || { echo "docker fehlt" >&2; exit 1; }

umask 077
mkdir -p "$ZIEL"
chmod 700 "$ZIEL"
ZIEL=$(cd "$ZIEL" && pwd)

# 32 Zeichen aus [A-Za-z0-9] (~190 Bit), ohne Zeichen, die in Shell oder Gradle stören
pw=$(LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 32)
[ ${#pw} -eq 32 ] || { echo "Zufallspasswort fehlgeschlagen" >&2; exit 1; }
{
  echo "# disslxt Android Upload-Schlüssel – GEHEIM, nie ins Repo. PKCS12: Store- und Key-Passwort sind gleich."
  echo "DISSLXT_KEYSTORE_PASSWORT=$pw"
  echo "DISSLXT_KEY_PASSWORT=$pw"
  echo "DISSLXT_KEY_ALIAS=$ALIAS"
} > "$ZIEL/passwoerter.env"
unset pw
chmod 600 "$ZIEL/passwoerter.env"

# Passwort nur über die Umgebung an keytool (:env), nie als Argument (sonst in `ps` sichtbar). --env-file statt -e:
# so steht es auch nicht in der Kommandozeile von `docker run`.
docker run --rm --network none --user "$(id -u):$(id -g)" --env-file "$ZIEL/passwoerter.env" \
  -e "DNAME=$DNAME" -v "$ZIEL:/k" "$JDK" sh -ec '
    umask 077
    keytool -genkeypair -noprompt -keystore /k/upload.jks -storetype PKCS12 -alias "$DISSLXT_KEY_ALIAS" \
      -keyalg RSA -keysize 4096 -sigalg SHA256withRSA -validity 10000 -dname "$DNAME" \
      -storepass:env DISSLXT_KEYSTORE_PASSWORT -keypass:env DISSLXT_KEY_PASSWORT 2>&1 | grep -v -i "passw" || true
    test -s /k/upload.jks
    keytool -list -v -keystore /k/upload.jks -storepass:env DISSLXT_KEYSTORE_PASSWORT -alias "$DISSLXT_KEY_ALIAS" \
      | sed -n "s/^[[:space:]]*SHA256:[[:space:]]*//p" | head -n1 > /k/fingerabdruck.txt
  '
fp=$(cat "$ZIEL/fingerabdruck.txt")
echo "$fp" | grep -Eq '^([0-9A-F]{2}:){31}[0-9A-F]{2}$' || { echo "Fingerabdruck nicht lesbar – $ZIEL prüfen" >&2; exit 1; }
chmod 600 "$ZIEL"/upload.jks "$ZIEL"/fingerabdruck.txt

cat <<EOT

Upload-Schlüssel erzeugt in $ZIEL (Ordner 700, Dateien 600).

SHA-256 des Upload-Zertifikats (öffentlich – für ANDROID_CERT_SHA256 in .env, siehe docs/MOBIL.md):
  $fp

Danach: Ordner $ZIEL zusätzlich sicher sichern. Releases signiert mobil/scripts/release-signieren.sh.
EOT
