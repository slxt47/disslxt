**disslxt Android {{VERSION}}** – die Android-App für [disslxt](https://disslxt.slxt.org), den Chat für Server und
Kanäle. _English below._

Die App öffnet disslxt.slxt.org im Vollbild über Chrome (Trusted Web Activity). Nachrichten, Sprachnachrichten,
Sprachkanäle und Anrufe laufen wie in Chrome; Neuerungen der Seite kommen ohne neue App.

### Neu in 1.0.1

- Wartungsversion ohne neue Funktionen – mit ihr kommt das erste automatische Update von 1.0.0 („disslxt 1.0.1 ist da“).

### Das kann die App

- **Eigenes App-Symbol und Vollbild:** Die APK ist mit dem disslxt-Schlüssel signiert, den disslxt.slxt.org bestätigt –
  ohne Adressleiste, und Links auf disslxt.slxt.org (z. B. Einladungen) öffnen direkt die App.
- **Benachrichtigungen:** Schaltest du in disslxt Benachrichtigungen ein, erscheinen sie als „disslxt“ (ab Android 13
  fragt Android einmal nach der Erlaubnis). Ein Tipp darauf öffnet disslxt.
- **Automatische Updates:** Die App sieht etwa alle 12 Stunden nach, ob es eine neue Version gibt, und bietet sie beim
  Start an – **Jetzt aktualisieren** oder **Später** (24 Stunden Ruhe). Links und Benachrichtigungen werden dabei nie
  aufgehalten.

### Installieren

1. `disslxt-{{VERSION}}.apk` auf dem Telefon herunterladen und antippen (Android 7 oder neuer, Chrome installiert).
2. Android fragt nach **„Unbekannte Apps installieren“** für den Browser bzw. Dateimanager → **Zulassen**, zurück,
   **Installieren**. Warnt Google Play Protect vor einer unbekannten App → **Trotzdem installieren**.
3. disslxt öffnen – die App lädt disslxt.slxt.org. Wer schon in Chrome angemeldet ist, bleibt angemeldet.

### Updates

- Gibt es eine neue Version, erscheint beim Start „disslxt X.Y.Z ist da“. Beim ersten Update fragt Android einmal nach
  der Erlaubnis **„Unbekannte Apps installieren“** für disslxt (nur für eigene Updates), danach bestätigt man mit
  **Aktualisieren**; disslxt schließt sich dabei kurz – danach einfach wieder öffnen.
- Vor der Installation prüft die App jede neue APK: Prüfsumme laut `SHA256SUMS` und derselbe Signaturschlüssel wie die
  installierte App.
- Die App fragt dafür nur die öffentliche Release-Liste bei GitHub ab – ohne Konto, Geräte-ID oder andere Kennungen.

### Prüfen

- Datei: SHA-256 in `SHA256SUMS` (unten), z. B. `sha256sum -c SHA256SUMS`.
- Signaturzertifikat (SHA-256): `{{SHA256}}` – prüfen mit `apksigner verify --print-certs disslxt-{{VERSION}}.apk`.

---

**disslxt Android {{VERSION}}** – the Android app for [disslxt](https://disslxt.slxt.org), the chat for servers and
channels.

The app opens disslxt.slxt.org full screen via Chrome (Trusted Web Activity). Messages, voice messages, voice channels
and calls work as in Chrome; updates to the site arrive without a new app.

### New in 1.0.1

- Maintenance release without new features – it brings the first automatic update from 1.0.0 (“disslxt 1.0.1 is here”).

### What the app does

- **Own app icon, full screen:** The APK is signed with the disslxt key that disslxt.slxt.org verifies – no address
  bar, and links to disslxt.slxt.org (e.g. invitations) open the app directly.
- **Notifications:** If you switch on notifications in disslxt, they appear as “disslxt” (from Android 13 on, Android
  asks once for permission). Tapping one opens disslxt.
- **Automatic updates:** About every 12 hours the app checks for a new version and offers it at launch – **Update
  now** or **Later** (quiet for 24 hours). Links and notifications are never held up by this.

### Install

1. Download `disslxt-{{VERSION}}.apk` on your phone and tap it (Android 7 or later, Chrome installed).
2. Android asks to allow **“Install unknown apps”** for your browser or file manager → **Allow**, go back,
   **Install**. If Google Play Protect warns about an unknown app → **Install anyway**.
3. Open disslxt – the app loads disslxt.slxt.org. If you are already signed in in Chrome, you stay signed in.

### Updates

- When a new version is available, “disslxt X.Y.Z is here” appears at launch. For the first update Android asks once
  for the permission **“Install unknown apps”** for disslxt (used only for its own updates); then confirm with
  **Update**; disslxt closes briefly – just open it again afterwards.
- Before installing, the app checks every new APK: checksum from `SHA256SUMS` and the same signing key as the installed
  app.
- For this the app only fetches the public release list from GitHub – no account, device ID or other identifiers.

### Verify

- File: SHA-256 in `SHA256SUMS` (below), e.g. `sha256sum -c SHA256SUMS`.
- Signing certificate (SHA-256): `{{SHA256}}` – check with `apksigner verify --print-certs disslxt-{{VERSION}}.apk`.

Docs: [docs/MOBIL.md](https://github.com/slxt47/disslxt/blob/main/docs/MOBIL.md)
