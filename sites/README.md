# disslxt – Produktseite, Live-Demo und Hilfe

Zwei statische Seiten ohne Build-Schritt, je ein gehärteter nginx-Container – dazu die Live-Demo unter
`/demo/` der Produktseite (wird gebaut, siehe unten):

| Ordner      | Inhalt                                                                     | Lokal                   | Öffentlich (Tunnel)                   |
| ----------- | -------------------------------------------------------------------------- | ----------------------- | ------------------------------------- |
| `web/`      | Produktseite, Impressum, Datenschutz, Nutzungsbedingungen                  | `http://127.0.0.1:8092` | `https://disslxt-info.slxt.org`       |
| `web/demo/` | Live-Demo (gebaut, nicht in git)                                           | `…:8092/demo/`          | `https://disslxt-info.slxt.org/demo/` |
| `hilfe/`    | Hilfe für neue Nutzer (Suche, alle Funktionen)                             | `http://127.0.0.1:8093` | `https://disslxt-hilfe.slxt.org`      |
| `shared/`   | gemeinsames Stylesheet, Skript und Icons (unter `/_/`)                     |                         |                                       |
| `demo/`     | Quelle und Skripte der Live-Demo                                           |                         |                                       |
| `deploy/`   | `nginx.conf` (beide), `produktseite.conf` (nur `web`: `/get.sh`, `/demo/`) |                         |                                       |

Alle Seiten (Produktseite, Impressum, Datenschutz, Hilfe, 404) nutzen das slxt-Design: `shared/slxt.css`,
`shared/himmel.js` (Sternenhimmel) und `shared/modus.js` (Hell/Dunkel, Standard dunkel; nur über
`~/bin/modus/quelle.js` + `verteilen.py` ändern). Nach Änderungen an `slxt.css` die `?v=`-Nummer in allen
HTML-Dateien erhöhen.

Barrierefreiheit prüfen (axe, hell und dunkel, alle Seiten):

```sh
SITES_WEB_URL=http://127.0.0.1:8092 SITES_HILFE_URL=http://127.0.0.1:8093 pnpm e2e tests/sites-a11y.spec.ts
```

Starten / nach Änderungen an `deploy/nginx.conf` oder `deploy/produktseite.conf` neu laden:

```sh
cd sites && docker compose up -d          # Inhalte sind direkt eingebunden: HTML ändern genügt
cd sites && docker compose up -d --force-recreate   # nach Änderungen an deploy/*.conf (Einzeldatei-Mounts)
```

## Live-Demo (`/demo/`)

Die echte App (`frontend/`) mit erfundenen Daten – ohne Konto, ohne Server, ohne Netz. `sites/demo/bauen.sh` baut
das Frontend aus dem eingecheckten Stand (`git archive HEAD`) im node-Container mit Vite und setzt davor eine
Fake-Schicht (`sites/demo/src/`), die alles beantwortet, was die App sonst vom Server holt:

| Datei                 | Aufgabe                                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `src/demo-init.js`    | ersetzt `theme-init.js`: `localStorage`/`sessionStorage` nur im Arbeitsspeicher, Modus der Produktseite übernehmen                  |
| `src/boot.ts`         | erstes Modul der App: Netz-Attrappen, Geräte sperren (Mikrofon, Kamera, WebRTC, Service Worker, Push, Spracherkennung), Band „Demo“ |
| `src/netz.ts`         | `fetch`, `XMLHttpRequest`, `WebSocket` → Demo-Server im Tab                                                                         |
| `src/server.ts`       | Demo-Server: die REST-Routen und WebSocket-Ereignisse der App, mit den Typen aus `@disslxt/shared`                                  |
| `src/daten.ts`        | die erfundene Welt (Alex, Mia, Jonas, Lena, Kai, Sam, Noah; Server, Kanäle, Nachrichten)                                            |
| `src/leben.ts`        | Leben im Chat: Antworten, Reaktionen, „schreibt…“, Status                                                                           |
| `src/bilder.ts`       | gezeichnete Bilder (SVG als `data:`-Adresse)                                                                                        |
| `vite.demo.config.ts` | Basis `/demo/` und die Bau-Patches (mit erwarteter Trefferzahl – ändert sich die App, bricht der Bau ab)                            |

Am Quellcode der App ändert die Demo nichts. Die Bau-Patches: Import der Fake-Schicht in `main.tsx`,
`basename="/demo"` für den Router, Icon-Pfade, Einladungslink, Hinweistext im Sprachkanal; in `index.html`
`demo-init.js` statt `theme-init.js`, kein Manifest, `noindex`. `sw.js` und `manifest.webmanifest` kommen nicht mit.

Schutz in drei Schichten: die Fake-Schicht beantwortet alles selbst, `boot.ts` entfernt Geräte-APIs, und die CSP
aus `deploy/produktseite.conf` verbietet jede Verbindung (`connect-src 'none'`, `worker-src 'none'`) samt
Permissions-Policy für Kamera, Mikrofon und Bildschirm. Gespeichert wird nichts über den Tab hinaus.

```sh
sh sites/demo/bauen.sh /tmp/demo-test     # bauen (Ziel optional, Standard sites/web/demo)
sh sites/demo/pruefen.sh /tmp/demo-test   # Hosts, E-Mails, Pfade, IPs, gitleaks, Struktur
sh sites/demo/ausrollen.sh                # nur im Live-Checkout ~/disslxt: bauen → prüfen → austauschen →
                                          # disslxt-web neu erstellen, falls deploy/*.conf neu → Live-Prüfung
```

`pruefen.sh` liest zusätzliche, nicht öffentliche Suchmuster aus `$DEMO_MUSTER_DATEI` (eins pro Zeile), damit
server-spezifische Namen nicht in diesem Repository stehen. Das Bau-Ergebnis (`web/demo/`) ist nicht in git; nach
Änderungen an der App oder an `sites/demo/` neu ausrollen. Tests: `e2e/tests/sites-a11y.spec.ts` (Demo offline, axe
hell/dunkel, nichts gespeichert, 390 px).

## Installer (`/get.sh`)

`https://disslxt-info.slxt.org/get.sh` leitet mit 302 auf
`https://github.com/slxt47/disslxt-server/releases/latest/download/get.sh` weiter (`deploy/produktseite.conf`) –
die Datei selbst liegt nicht hier. Installation mit
`curl -fsSL https://disslxt-info.slxt.org/get.sh | sudo bash -s -- --lizenz DX-…`.

## DSGVO

- Keine Cookies, kein Tracking, keine Zugriffsprotokolle (`access_log off`, 404 nicht protokolliert).
- Nur eigene Dateien: keine Google Fonts, CDNs oder Einbettungen; die CSP (`default-src 'none'`)
  verhindert, dass versehentlich etwas Fremdes geladen wird.
- Live-Demo: keine Verbindungen (CSP `connect-src 'none'`), nichts gespeichert; Datenschutz Abschnitt 2.2.
- Apps (Update-Prüfung bei GitHub) und selbst gehostete Version (Lizenzprüfung): Datenschutz 2.3 und 3.9,
  Nutzungsbedingungen Abschnitt 10.
- Impressum und Datenschutzerklärung in `web/`; die App verlinkt sie (`frontend/src/components/LegalLinks.tsx`).
- Gelb markierte Stellen (`class="todo"`) in `impressum.html` und `datenschutz.html` müssen vor dem
  Veröffentlichen mit den echten Angaben gefüllt werden.

## Andere Adressen

Die Adressen stehen in den HTML-Dateien und in `LegalLinks.tsx`. Ändern mit
`grep -rl disslxt-info.slxt.org sites frontend/src | xargs sed -i 's/disslxt-info.slxt.org/NEU/g'`
(ebenso für `disslxt-hilfe.slxt.org`).
