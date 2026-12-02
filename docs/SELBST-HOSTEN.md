# disslxt selbst hosten

disslxt läuft auf disslxt.slxt.org aus diesem Repo (Docker Compose hinter einem Cloudflare Tunnel,
siehe README → Deployment). Für eigene Server gibt es fertige Images und einen signierten
Ein-Zeilen-Installer:

```sh
curl -fsSL https://disslxt-info.slxt.org/get.sh | sudo bash -s -- --lizenz DX-XXXXX-XXXXX-XXXXX-XXXXX
```

`https://disslxt-info.slxt.org/get.sh` leitet weiter auf
`https://github.com/slxt47/disslxt-server/releases/latest/download/get.sh`. Installer, Befehl
`disslxt` und Anleitung für Betreiber: [github.com/slxt47/disslxt-server](https://github.com/slxt47/disslxt-server).
Diese Seite beschreibt, was dafür in disslxt selbst steckt und wie ein Release entsteht.

## Aufbau einer selbst gehosteten Instanz

```
Internet ──80/443──▶ web (Caddy, Host-Netz, Let's-Encrypt-Zertifikat, SPA aus /srv)
                       │  /api, /ws
                       ▼
                     backend (127.0.0.1:APP_PORT, Bridge-Netz, read-only, cap_drop ALL)
                       │                 │ (optional, internes Netz „speech“)
                       ▼                 ▼
                     db (PostgreSQL 16,  whisper (whisper.cpp, ohne Internet)
                     nur intern)
```

- Alles liegt unter `/opt/disslxt` (Einstellungen, `app.env` mit den Geheimnissen, Datenbank,
  Uploads, Zertifikate, Sicherungen). Die Images sind fest mit Version **und** Digest eingetragen.
- **web** ist dasselbe Caddyfile wie auf disslxt.slxt.org (`deploy/Caddyfile`); der Installer
  setzt nur Umgebungsvariablen: `DISSLXT_SITE` (Domain → automatisches HTTPS),
  `DISSLXT_CADDY_GLOBAL` (z. B. `email …` und `admin off` statt `auto_https off`),
  `DISSLXT_TRUSTED_PROXIES` (leer: Caddy steht direkt im Internet, die Adresse der Besucher ist
  die echte Verbindung) und `DISSLXT_BACKEND` (`127.0.0.1:APP_PORT`). Ohne diese Variablen ergibt
  das Caddyfile exakt die bisherige Konfiguration (mit `caddy adapt` verglichen).
- **backend** ist das bekannte Image; es meldet seine Version in `/api/health` und `/api/instance`
  und bringt das Betreiber-Werkzeug `dist/verwaltung.js` mit (siehe unten).
- **whisper** (Sprachnachrichten abschreiben) ist optional (`--whisper`), braucht ~1,5 GB RAM.

## Images

Bei einem Tag `vX.Y.Z` baut `.github/workflows/release.yml` nach Lint, Typprüfung und allen Tests
(Backend gegen PostgreSQL) für `linux/amd64` und `linux/arm64` – jede Architektur nativ auf
eigenem Runner, danach zu einem Multi-Arch-Image zusammengesetzt:

| Image                                  | Inhalt                                                       |
| -------------------------------------- | ------------------------------------------------------------ |
| `ghcr.io/slxt47/disslxt-backend:X.Y.Z` | Fastify-Backend, ffmpeg, Migrationen, `verwaltung.js`        |
| `ghcr.io/slxt47/disslxt-web:X.Y.Z`     | Caddy 2 + gebautes Frontend                                  |
| `ghcr.io/slxt47/disslxt-whisper:X.Y.Z` | whisper.cpp mit Modell `base` (nicht CPU-spezifisch gebaut)  |

Alle tragen `org.opencontainers.image.licenses=Elastic-2.0`; der Tag muss zur Datei `VERSION`
passen, sonst bricht der Lauf ab. Andere Auslöser bauen nur (nichts wird hochgeladen).

## Umgebungsvariablen für selbst gehostete Server

Der Installer schreibt sie nach `/opt/disslxt/app.env` (0600). Alles Weitere wie in der Tabelle der
README; eigene Zusätze gehören unter die Markierung „eigene Einstellungen“ in `app.env`.

| Variable                                                                  | Woher                                            | Bedeutung                                                                     |
| ------------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------- |
| `PUBLIC_URL`, `ALLOWED_ORIGINS`                                           | `--domain`                                       | `https://DOMAIN`                                                              |
| `DATABASE_URL`                                                            | erzeugt                                          | Postgres-Passwort zufällig (48 Hex), Datenbank nur im internen Netz           |
| `TWO_FACTOR_KEY`                                                          | erzeugt (32 Byte, base64)                        | verschlüsselt Authenticator-Geheimnisse – **nie ändern**                      |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT`                | erzeugt (P-256 mit Node im Backend-Image)        | Mitteilungen (Web Push); Subjekt `mailto:` der Admin-Adresse                  |
| `MAIL_TRANSPORT`                                                          | `smtp` oder `off` (`--ohne-smtp`)                | `off`: keine Mails; Registrierungen mit `sudo disslxt bestaetigen` freischalten |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` / `MAIL_FROM` | `--smtp-*`, Passwort nur per Rückfrage oder `DISSLXT_SMTP_PASS` | wie auf disslxt.slxt.org                                                      |
| `DISSLXT_LIZENZ`                                                          | `--lizenz`                                       | Lizenzschlüssel `DX-…`; aktiviert die Lizenzprüfung                           |
| `DISSLXT_IMPRESSUM_URL` / `DISSLXT_DATENSCHUTZ_URL` / `DISSLXT_NUTZUNGSBEDINGUNGEN_URL` | `--impressum` usw.                 | Rechtstexte des Betreibers                                                    |
| `WHISPER_URL`                                                             | `--whisper`                                      | `http://whisper:8080`                                                         |
| `DISSLXT_VERSION`                                                         | Image                                            | Version; `/api/health`, `/api/instance`, Lizenzprüfung                        |
| `DISSLXT_MACHINE_ID_DATEI`                                                | –                                                | Vorgabe `/etc/machine-id` (vom Host schreibgeschützt eingebunden)             |

Unverändert wie auf disslxt.slxt.org: `COOKIE_SECURE=true`, `TRUST_PROXY=true` (das Backend ist nur
über `127.0.0.1` erreichbar, Caddy setzt `X-Forwarded-For` selbst), `VOICE_TRANSCODE=ffmpeg`,
`STORAGE_LIMIT_GB`, `LINK_PREVIEWS`, `GIPHY_API_KEY`, TURN/STUN.

### Erstes Konto

Es gibt kein Admin per Umgebungsvariable. Der Installer legt nach dem Start das erste Konto an –
bestätigt, Rolle **Owner** – über das Betreiber-Werkzeug im Backend-Container:

```sh
node dist/verwaltung.js owner MAIL BENUTZERNAME   # Passwort = erste Zeile auf stdin
node dist/verwaltung.js admin MAIL                # Admin (Owner, solange es keinen gibt); bestätigt offene Registrierung
node dist/verwaltung.js bestaetigen MAIL          # offene Registrierung bestätigen (ohne SMTP)
```

Ausgabe ist ein Ergebniswort (`owner`, `admin`, `already-admin`, `confirmed`, …); Exit 1 = ungültige
Eingabe, 2 = nicht gefunden, 3 = Konflikt (z. B. schon ein Owner). Es gelten dieselben Regeln wie
bei der Registrierung (Passwortregeln, freie Benutzernamen, nur ein Owner). Über die API ist
nichts davon erreichbar; im Installer heißen die Befehle `sudo disslxt admin|bestaetigen MAIL`.

### Rechtstexte

Auf selbst gehosteten Instanzen (gesetztes `DISSLXT_LIZENZ`) zeigen die Anmeldeseiten und die
Registrierung nur die Rechtstexte, die der Betreiber eingetragen hat – nie die von
disslxt.slxt.org. Ohne Eintrag erscheint nur der Link zur Hilfe. Auf disslxt.slxt.org bleibt alles
wie bisher (eingetragene Adressen gehen den eigenen Seiten vor). Quelle: `GET /api/instance`.

## Lizenz und Lizenzprüfung

disslxt steht unter der Elastic License 2.0 (`LICENSE`). Selbst gehostete Server brauchen einen
Lizenzschlüssel `DX-XXXXX-XXXXX-XXXXX-XXXXX` vom Lizenzdienst (<https://lizenz.slxt.dev/?produkt=disslxt>).

- **Wann:** bei der Installation, vor jedem Update, bei `sudo disslxt lizenz` (Installer) und aus der
  App einmal täglich (`backend/src/services/license.service.ts`; erste Prüfung 30 s nach dem Start).
  Admins können im Admin-Bereich „Jetzt prüfen“ (höchstens einmal pro Minute).
- **Was gesendet wird:** `POST https://lizenz.slxt.dev/api/v1/pruefen` mit genau vier Feldern –
  `schluessel`, `produkt: "disslxt"`, `server` (anonyme Kennung: die ersten 32 Hex-Zeichen von
  `sha256("disslxt:" + /etc/machine-id)`, nicht zurückrechenbar) und `version`. Keine Konten,
  Nachrichten, Nutzerzahlen, Domains oder Adressen von Nutzern. Technisch sieht der Lizenzdienst die
  IP-Adresse des Servers.
- **Folgen:** Die App wird **nie** gesperrt. Ist die Lizenz ungültig oder abgelaufen, verweigert
  nur der Installer Updates (`sudo disslxt update`); der Admin-Bereich zeigt den Grund und einen
  Link zum Verlängern (ab 30 Tagen vor Ablauf als Hinweis).
- **Netzfehler:** Ist der Lizenzdienst nicht erreichbar, gilt das letzte gültige Ergebnis 14 Tage
  weiter; neuer Versuch nach einer Stunde. Das Ergebnis liegt in `uploads/system/lizenz.json` (0600).
- Ohne `DISSLXT_LIZENZ` (disslxt.slxt.org, Entwicklung) gibt es keine Prüfung und keinen
  Lizenzbereich.

## Release-Ablauf

1. **disslxt:** `VERSION` erhöhen, auf `main` bringen, Tag setzen:
   ```sh
   git tag -a vX.Y.Z -m "disslxt X.Y.Z" && git push origin vX.Y.Z
   gh run watch -R slxt47/disslxt "$(gh run list -R slxt47/disslxt -w Release -L 1 --json databaseId -q '.[0].databaseId')"
   ```
   Die Zusammenfassung des Laufs enthält die Zeilen `DISSLXT_BACKEND_IMAGE=…@sha256:…` usw.
   Beim allerersten Release die drei Pakete einmalig auf **public** stellen (GitHub → Packages →
   disslxt-backend/-web/-whisper → Package settings → Change visibility).
2. **disslxt-server:** Digests eintragen und testen:
   ```sh
   cd ~/disslxt-server
   bash scripts/versionen-setzen.sh X.Y.Z       # holt die Digests von ghcr.io, prüft amd64 + arm64
   # INSTALLER_VERSION erhöhen, CHANGELOG ergänzen
   bash tests/inst-test.sh && git commit -am "disslxt X.Y.Z" && git push
   git tag vA.B.C && git push origin vA.B.C     # Workflow baut den Release als ENTWURF (ohne Signatur)
   ```
3. **Signieren und veröffentlichen** (nur auf dem Server mit dem Signaturschlüssel
   `~/.config/disslxt-server/release-signatur`; auf GitHub liegt kein Signatur-Geheimnis):
   ```sh
   bash scripts/release-signieren.sh vA.B.C
   ```
   Das Skript wartet auf den Workflow, vergleicht die Dateien des Entwurfs mit einem lokalen Bau des
   Tags, signiert `SHA256SUMS` (`ssh-keygen -Y sign`, Namensraum `disslxt-server`), lädt
   `SHA256SUMS.sig` hoch und veröffentlicht den Release. Erst dann finden `get.sh` und
   `sudo disslxt update` die neue Version.

## Testen

- Hier: `backend/test/license.test.ts` (Lizenzdienst gegen einen Fake-Lizenzserver, Admin-Endpunkte,
  `/api/instance`, Konfiguration), `backend/test/operator.test.ts` (Betreiber-Werkzeug),
  `frontend/src/__tests__/selfHosting.test.tsx` (Lizenzblock, Rechtstexte).
- Im Installer-Repo: `bash tests/inst-test.sh` (alle Abläufe mit Attrappen, ohne Netz) und
  `bash tests/voll-test.sh ~/disslxt` – baut die Images aus diesem Quellcode und installiert sie in
  einem Wegwerf-Container mit eigenem Docker wirklich: HTTPS, erstes Konto, Lizenz im Admin-Bereich,
  Sicherung/Wiederherstellung, Update und automatischer Rückweg. Nie auf dem Server von
  disslxt.slxt.org selbst installieren (der Installer bricht dort ab).
