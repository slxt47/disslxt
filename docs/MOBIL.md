# Mobile Apps

disslxt ist eine PWA (installierbar, Service Worker, Web-Push). Für Android gibt es zusätzlich eine **App als Trusted
Web Activity (TWA)** in `mobil/android/`: eine dünne Hülle, die disslxt.slxt.org im Vollbild über Chrome öffnet und sich
selbst aus den GitHub-Releases aktualisiert. iOS bleibt bei der PWA.

## Android: Trusted Web Activity

Die TWA zeigt die echte Seite in Chrome (bzw. einem anderen Browser mit TWA-Unterstützung) ohne Adressleiste. Damit
laufen Nachrichten, Sprachnachrichten, Sprachkanäle, Anrufe, Diktieren und Web-Push genau wie in Chrome – keine zweite
Laufzeit, keine WebView-Sonderfälle, keine Plugins. Neuerungen der Seite kommen ohne neue App; eine neue APK braucht es
nur für Änderungen an der Hülle (Symbole, Farben, Selbst-Update, SDK-Vorgaben von Google). Ohne TWA-fähigen Browser
öffnet die App die Seite als Custom Tab.

### Aufbau

- `mobil/scripts/twa-erzeugen.mjs` erzeugt `mobil/android/` mit dem Kern von Bubblewrap (`@bubblewrap/core` 1.27.0,
  fest in `mobil/package-lock.json`) aus `frontend/public/manifest.webmanifest`: Paket `org.slxt.disslxt.twa`, Host
  `disslxt.slxt.org`, Start `/`, Statusleiste `#0b0e2a` (`theme_color`), Hintergrund/Startbild/Navigationsleiste
  `#04050d` (`background_color`), Symbole `icons/icon-512.png` und `icons/maskable-512.png`, minSdk 24 (Android 7),
  Rückfall Custom Tabs. Das Manifest hat keine Verknüpfungen (`shortcuts`) und kein Teilen-Ziel (`share_target`) –
  kommen sie dazu, übernimmt das Skript sie beim nächsten Erzeugen.
- Neu erzeugen: `sh mobil/scripts/twa-erzeugen.sh` (Docker, `node:22.23.5-bookworm-slim` per Digest, ~15 s). Die
  Symbole liest Bubblewrap über HTTP; das Skript startet dafür im Container kurz einen eigenen Server auf 127.0.0.1 für
  `frontend/public/` und `mobil/symbole/` – ohne laufende Instanz und ohne Netz außer npm. Das Selbst-Update (eigene
  Dateien unter `update/`, Tests, Layout, Texte, Farben) übernimmt das Skript aus dem bisherigen Projekt und setzt es an
  vier Stellen in die erzeugten Dateien ein (LauncherActivity erbt von `UpdateStart`, Rechte, Activity und Job im
  Manifest, Testabhängigkeiten). Geprüft: Neuerzeugen ergibt dieselben Dateien. Einzige Ausnahme: Gradle schreibt
  `app/src/main/res/xml/shortcuts.xml` bei jedem Bau neu (ohne Lizenzkopf) – die Änderung nach einem lokalen Bau nicht
  committen (`git checkout mobil/android/app/src/main/res/xml/shortcuts.xml`).
- **Benachrichtigungen:** disslxt schickt Web-Push (`frontend/public/sw.js`). Die App hat deshalb die
  Benachrichtigungs-Delegation von Bubblewrap an (`enableNotifications`): Chrome reicht die Mitteilungen an die App
  weiter, sie erscheinen unter „disslxt“; ab Android 13 fragt die App einmal nach `POST_NOTIFICATIONS`, wenn die Seite
  Mitteilungen einschaltet. Das kleine Symbol in der Statusleiste ist `mobil/symbole/benachrichtigung.svg` (Chat-Blase
  des Logos mit ausgespartem „d“, weiß auf durchsichtig – Android nutzt nur die Deckkraft), daraus erzeugt Bubblewrap
  `ic_notification_icon.png`.
- Links auf `https://disslxt.slxt.org/…` (z. B. Einladungen `/invite/<code>`) öffnen die App, sobald Android die
  Domain bestätigt hat (Intent-Filter mit `autoVerify`, siehe „assetlinks.json“).
- Die Seite unterscheidet nicht zwischen TWA und Chrome; Anmeldung und Einstellungen liegen in Chrome und gelten in
  beiden.

### Auto-Update

Die Seite kommt immer frisch von disslxt.slxt.org; die **Hülle** (APK) aktualisiert sich selbst aus den GitHub-Releases.
Code: `mobil/android/app/src/main/java/org/slxt/disslxt/twa/update/` (übernommen von Agora, `~/agora/mobil/`).

- **Woher:** `GET https://api.github.com/repos/slxt47/disslxt/releases?per_page=30` ohne Anmeldung. Genommen wird das
  höchste Release, das veröffentlicht ist (kein Entwurf, keine Vorabversion), den Tag genau `android-vX.Y.Z` hat
  (`desktop-v*` gehört der Desktop-App, andere Tags zählen nicht) und die Dateien `disslxt-X.Y.Z.apk` und `SHA256SUMS`
  aus genau diesem Release enthält (URLs müssen unter `https://github.com/slxt47/disslxt/releases/download/<tag>/`
  liegen). versionCode = X·10000 + Y·100 + Z (siehe „Versionen“). Die Liste umfasst die 30 neuesten Releases aller Art –
  liegt das neueste Android-Release dahinter, findet die App es nicht (bei wenigen Releases im Jahr kein Thema).
- **Wann:** ein Hintergrund-Job (JobScheduler) etwa alle 12 h, nur mit Netz und nicht bei niedrigem Akku; außerdem beim
  App-Start, wenn die letzte Prüfung älter als 12 h ist (im Hintergrund, der Start wartet nie). Nach einem Fehler oder
  Rate-Limit (60 Anfragen/h je IP) frühestens nach 1 h wieder, still. Mit `ETag` antwortet GitHub bei unveränderter
  Liste nur mit 304 (spart Daten, zählt aber zum Limit). Im WLAN (ungemessenes Netz) lädt der Job die neue APK schon vor
  und prüft sie. Der Job wird bei jedem App-Start geplant; nach einem Neustart des Geräts erst wieder nach dem nächsten
  Start (ohne `RECEIVE_BOOT_COMPLETED`).
- **Hinweis:** Ist eine neuere Version bekannt, erscheint beim nächsten Start über das App-Symbol **vor** der TWA ein
  Bildschirm in den dunklen disslxt-Farben (Hintergrund `#04050d`, Akzent `#a993ff` wie die Web-App, Kontraste ≥ 3:1
  für Linien und ≥ 7:1 für Text): „disslxt X.Y.Z ist da“, kurzer Text, **Jetzt aktualisieren**, **Später** (blendet
  diese Version 24 h aus; Zurück wirkt wie Später) und der Link zur Release-Seite. Texte Deutsch (Vorgabe) und Englisch
  (`values-en`). Links (Einladungen, Starts mit Adresse) halten nie an – das Update beendet die App, die Adresse wäre
  weg. Technisch: `LauncherActivity.shouldLaunchImmediately()` von androidbrowserhelper 2.7.4 gibt `false` zurück, der
  Hinweis kommt als eigene Activity, danach `launchTwa()`.
- **Jetzt aktualisieren:** laden (Fortschritt in %) in den App-Cache → **prüfen**: SHA-256 laut `SHA256SUMS`, Paketname,
  versionCode = Release und größer als installiert, **Signaturzertifikat = das der installierten App** (API 28+
  `signingInfo`, inkl. Schlüsselwechsel per v3-Verlauf; älter `signatures`). Dann einmalig die Erlaubnis „Unbekannte
  Apps installieren“ für disslxt (Android 8+, der Bildschirm erklärt es und öffnet die Einstellung; zurück geht es von
  selbst weiter) und die Installation über eine `PackageInstaller`-Sitzung. Android fragt nach („Aktualisieren“); ab
  Android 12 entfällt die Rückfrage, sobald disslxt selbst die App zuletzt installiert hat. Android beendet die App
  dabei; danach öffnet man sie wieder (der Bildschirm sagt es vorher). Abbruch oder Fehler zeigt er mit „Erneut
  versuchen“.
- **Anderer Schlüssel:** Ist die installierte App anders signiert (Debug-Build aus CI, eigene Builds), lässt Android
  kein Update darüber zu. Dann erklärt der Bildschirm „Einmal neu installieren“ und öffnet die Release-Seite. Alle
  Releases ab 1.0.0 sind mit dem festen Upload-Schlüssel signiert.
- **Google Play:** Kam die App aus Play (Installer `com.android.vending`), prüft sie nie selbst – Play erlaubt kein
  Selbst-Update (siehe „Für den Play Store“).
- **Datenschutz:** Die App spricht dafür nur mit `api.github.com` (Release-Liste), `github.com` (Dateien) und GitHubs
  Download-Servern, auf die github.com weiterleitet (`release-assets.githubusercontent.com`). Sie schickt **keine
  Kennungen**: kein Konto, keine Geräte-ID, keine Cookies, User-Agent fest `disslxt-Android-Update` (statt Gerätemodell
  und Android-Version); GitHub sieht nur die IP-Adresse
  ([GitHub General Privacy Statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)).
  Gespeichert wird nur auf dem Gerät (SharedPreferences `disslxt_update`: Zeitpunkte, ETag, gefundene Version,
  „Später“; die APK im App-Cache, gelöscht sobald installiert oder überholt). **Offen:** Die Datenschutzerklärung
  (`sites/web/datenschutz.html`) nennt die Android-App und diese Abfrage noch nicht – vor dem ersten öffentlichen
  Release einen Abschnitt ergänzen (App = Hülle um die Web-App, Verteilung über GitHub-Releases, Update-Abfrage bei
  GitHub ohne Kennungen, Benachrichtigungen wie Web-Push).
- **Rechte:** `INTERNET`, `ACCESS_NETWORK_STATE` (WLAN erkennen, Job mit Netz-Bedingung), `REQUEST_INSTALL_PACKAGES`
  (nur nach Zustimmung in den Einstellungen wirksam), `POST_NOTIFICATIONS` (Benachrichtigungen, ab Android 13 nach
  Rückfrage).
- **Tests:** `UpdateLogikTest` (JUnit 4, 15 Tests, `testDebugUnitTest`, läuft im Workflow): Versionen/versionCode,
  Release-Auswahl aus Fällen (Desktop-Tags, Entwürfe, Vorabversionen, fehlende/unfertige Dateien, fremde URLs,
  1.10.0 > 1.2.3), aus einer **echten API-Antwort** (Agora-Releases vom 2.12.2026, Namen auf disslxt umgeschrieben)
  und dieselbe Antwort unverändert (fremdes Repo → nichts), `SHA256SUMS`, Prüf-Zeitpunkte, „Später“, Startarten,
  Zertifikatsvergleich. Android-Teile (Download, PackageInstaller, Bildschirm) sind nicht automatisch getestet – vor
  dem ersten Update einmal von Hand auf einem Gerät: 1.0.0 installieren, Release 1.0.1 anlegen, App starten.

### assetlinks.json

Ohne bestätigte Verknüpfung zeigt Chrome oben eine Adressleiste, und Links öffnen den Browser statt der App. Caddy
liefert `https://disslxt.slxt.org/.well-known/assetlinks.json` aus, sobald der Fingerabdruck in `.env` steht (sonst
404 – vorher lieferte die Adresse die App-Seite):

```sh
# .env (docker compose reicht den Wert an den Caddy-Container weiter)
ANDROID_CERT_SHA256=D9:38:E0:07:C7:C9:4E:04:33:F0:BD:3F:91:11:72:CF:04:1C:1A:FD:E8:D6:CE:08:CE:9C:37:58:65:AE:25:2E
```

- Wert: SHA-256 des Signatur-Zertifikats, Großbuchstaben mit Doppelpunkten (so wie `keytool` und
  `~/geheim/disslxt-android/fingerabdruck.txt` ihn ausgeben). Bis zu drei Werte Komma-getrennt (z. B. Upload-Schlüssel
  und Play-App-Signatur). Der Fingerabdruck ist öffentlich, kein Geheimnis.
- Der Upload-Schlüssel von disslxt hat den oben stehenden Fingerabdruck (erzeugt am 2.12.2026).
- Leer, Kleinbuchstaben, ohne Doppelpunkte, mehr als drei Werte oder sonst ungültig → 404 (lieber keine Datei als eine
  falsche). Paketname fest `org.slxt.disslxt.twa`.
- Umsetzung: `deploy/Caddyfile` (`handle /.well-known/assetlinks.json`, `map` prüft das Format per regulärem Ausdruck
  und baut die Liste), `docker-compose.yml` (Dienst `caddy`, `environment: ANDROID_CERT_SHA256`). Das Caddyfile steckt im
  Image – nach einer Änderung am Caddyfile das Caddy-Image neu bauen; eine Änderung nur am Wert in `.env` braucht nur
  einen Neustart des Containers (`docker compose up -d caddy`).
- Test: `sh mobil/scripts/assetlinks-test.sh` startet je Fall einen Wegwerf-Caddy (Image aus `deploy/caddy.Dockerfile`,
  mit einer Attrappe der App-Seite in `/srv`) und prüft 12 Fälle (ohne/leer → 404, ein/zwei/drei Werte → JSON,
  vier/kleingeschrieben/ohne Doppelpunkte/zu kurz/Komma am Ende/eingeschleustes JSON/Unsinn → 404, jeweils GET und
  HEAD), dass alle anderen Pfade weiter die App-Seite liefern und dass das Caddyfile `caddy fmt` entspricht. Läuft auch
  im Workflow.
- Prüfen nach dem Ausrollen: `curl https://disslxt.slxt.org/.well-known/assetlinks.json` und Googles
  [Statement List Tester](https://developers.google.com/digital-asset-links/tools/generator).

### Bauen und veröffentlichen

GitHub Actions (`.github/workflows/android.yml`) läuft bei einem Tag `android-v<versionName>` (oder von Hand über „Run
workflow“, dann ohne Release):

- immer die **Unit-Tests** (`testDebugUnitTest`, Ergebnis im Job-Summary) und ein **Debug-APK** (`assembleDebug`, JDK 17,
  Android SDK 36), Artefakt `disslxt-android-debug` – mit dem Debug-Schlüssel des Laufs signiert, also mit Adressleiste
  und ohne Updates; nur zum Ausprobieren, **wird nie veröffentlicht**;
- den **Test der assetlinks-Regel** (`mobil/scripts/assetlinks-test.sh`);
- das **unsignierte Release-APK** (`assembleRelease` → `app-release-unsigned.apk`, R8, ~1,8 MB), geprüft mit
  `zipalign -c -P 16 4` und darauf, dass es wirklich unsigniert ist, Artefakt `disslxt-android-release-unsigned-<version>`
  (90 Tage); dazu eine **Probe** von `release-signieren.sh --probe` mit einem Wegwerf-Schlüssel;
- nur bei Tags `android-v*`: der Job `release` (`contents: write`) legt einen **Entwurf** „disslxt Android <version>“
  nur mit `disslxt-<version>-unsigned.apk` an, immer `--latest=false` („Latest“ bleibt bei der Desktop-App, deren
  Updater es braucht). Entwürfe sieht die App nicht. Läuft der Job erneut, ersetzt er Datei und Notiz des Entwurfs; ein
  schon veröffentlichtes Release fasst er nicht an (Fehler im Lauf).

**Es gibt keine Signatur-Secrets auf GitHub und keinen Weg, in CI zu signieren.** Der Upload-Schlüssel liegt nur auf
dem Server.

#### Release in Schritten

```sh
# 1. Version (nur bei einer neuen Version; 1.0.0 ist schon eingestellt)
DISSLXT_ANDROID_VERSION=1.0.1 sh mobil/scripts/twa-erzeugen.sh       # versionName + versionCode + twa-manifest.json
#    mobil/RELEASE-NOTES.md anpassen (Abschnitt „Das kann die App“/„Neu“), committen, nach GitHub bringen

# 2. Tag auf den Commit setzen und pushen – der Workflow baut und legt den Entwurf an
git tag android-v1.0.1 <commit>
git push https://github.com/slxt47/disslxt.git android-v1.0.1

# 3. Auf dem Server (prodslxt00, als fneubauer, gh angemeldet) signieren und veröffentlichen
sh mobil/scripts/release-signieren.sh 1.0.1        # wartet ggf. auf den Lauf (höchstens 45 min)
```

Vor dem **ersten** Release zusätzlich: `ANDROID_CERT_SHA256` in der Produktions-`.env` setzen und das Caddy-Image mit
dem neuen Caddyfile ausrollen (siehe „assetlinks.json“), sonst läuft die App mit Adressleiste.

**Was `release-signieren.sh` tut:** prüft die gh-Anmeldung und den Entwurf (läuft der Workflow noch, wartet es bis zu
45 min; ein laufender Lauf mit leerer `conclusion` wird richtig erkannt), lädt `disslxt-<v>-unsigned.apk` (SHA-256 =
`digest` von GitHub), holt `apksigner`/`zipalign` aus Googles Build-Tools 36.0.0 (`dl.google.com`, SHA-1 aus Googles
`repository2-3.xml` und SHA-256 fest im Skript, Cache `~/.cache/disslxt-android/build-tools-36.0.0/`, bei jedem Lauf
gegen feste SHA-256 geprüft) und signiert in Docker (`eclipse-temurin:17.0.21_9-jdk` per Digest, `--network none`,
Dateisystem nur lesend, `--cap-drop ALL`, `no-new-privileges`; Keystore nur lesend eingehängt; das Passwort aus
`~/geheim/disslxt-android/passwoerter.env` liegt nur als Datei in einem 0700-Temp-Ordner, `apksigner --ks-pass file:`,
und wird gleich danach gelöscht – nie auf der Kommandozeile, in der Umgebung oder in `docker inspect`). Signiert wird
v2 + v3 (minSdk 24 braucht kein v1). Geprüft werden die Ausrichtung vor und nach dem Signieren (`ZipAusrichtung.java`
– dieselben Regeln wie `zipalign -c -P 16 4`, läuft auch auf aarch64; auf x86_64 zusätzlich Googles `zipalign`), die
Signatur (`apksigner verify`: gültig, genau ein Signierer, v2) und der **SHA-256 des Zertifikats gegen
`fingerabdruck.txt`** – weicht er ab, bricht es ab, bevor etwas hochgeladen wird. Dann: `disslxt-<v>.apk` +
`SHA256SUMS` hochladen, die unsignierte Datei löschen, Notizen aus `mobil/RELEASE-NOTES.md` (`{{VERSION}}`,
`{{SHA256}}`, dazu `SHA256SUMS`) setzen, veröffentlichen (`--draft=false --latest=false`) und gegenprüfen (genau zwei
Dateien, Prüfsumme). Wiederholbar: schon veröffentlicht → nichts zu tun; nach einem Abbruch macht der nächste Lauf
weiter (auch wenn die unsignierte Datei schon weg ist). Probe ohne GitHub:
`sh mobil/scripts/release-signieren.sh --probe app-release-unsigned.apk [ziel.apk]` (am 2.12.2026 mit dem echten
Schlüssel geprüft: Fingerabdruck = `fingerabdruck.txt`, kein Passwort in Ausgabe, `docker inspect` oder Temp-Dateien).

**Versionen:** `versionName` in `mobil/android/app/build.gradle` (und `appVersionName` in `twa-manifest.json`) ist die
sichtbare Version, `versionCode` wird daraus berechnet: **Major·10000 + Minor·100 + Patch** (1.0.0 → 10000, 1.0.1 →
10001, 1.2.3 → 10203; Minor und Patch < 100). So steigt der Code mit jeder Version, wie Google es verlangt – und das
Selbst-Update rechnet genauso. Der Workflow bricht ab, wenn `versionCode` nicht zur Formel passt, `twa-manifest.json`
eine andere Version nennt oder der Tag nicht `android-v<versionName>` ist. Nie eine Version zweimal mit verschiedenen
APKs veröffentlichen – lieber die nächste Nummer.

**Lokal bauen** (auch auf dem aarch64-Server): `sh mobil/scripts/lokal-bauen.sh` führt in Docker (JDK 17, Container
höchstens 2,5 GB, Gradle ohne Daemon mit Heap 1536 MB und 2 Workern) `testDebugUnitTest assembleDebug assembleRelease`
aus, andere Aufgaben als Argumente; ein Lauf dauert ~2 min. SDK (cmdline-tools 19.0 – 23.0 läuft auf arm64 nicht –,
Plattform 36, Build-Tools 36/35), Gradle und aapt2 liegen in `~/.cache/disslxt-android/`, Downloads gegen Googles
Prüfsummen geprüft. Auf prodslxt00 sind dort `sdk`, `gradle`, `dl`, `aapt2-*` und `build-tools-36.0.0` Symlinks auf
`~/.cache/agora-android/` (gleiche Versionen wie Agora), das Bau-Image `disslxt-android-bau:lokal` ist dasselbe wie
`agora-android-bau:lokal`. Googles `aapt2` gibt es für Linux nur als x86_64: auf aarch64 läuft es **im Container** über
`qemu-user` (`android.aapt2FromMavenOverride`) – am Host wird nichts eingerichtet.

### Upload-Schlüssel

`sh mobil/scripts/schluessel-erzeugen.sh` hat ihn am 2.12.2026 einmalig auf dem Server erzeugt:
`~/geheim/disslxt-android/` (Ordner 700, Dateien 600) mit `upload.jks` (PKCS12, RSA 4096, Alias `disslxt`, DN
`CN=disslxt, O=slxt`, gültig 10000 Tage), `passwoerter.env` (zufälliges Passwort, nie angezeigt) und
`fingerabdruck.txt` (öffentlich). Das Skript überschreibt nie einen vorhandenen Schlüssel. **Den Ordner zusätzlich
sicher sichern** (z. B. als Anhang in Vaultwarden): Ohne diesen Schlüssel lassen sich installierte Apps nicht mehr
aktualisieren – Android verlangt für Updates denselben Schlüssel, und für GitHub-APKs gibt es kein Zurücksetzen. Nie
ins Repo (`mobil/.gitignore` deckt die Dateinamen ab).

### Für den Play Store (nicht gebaut)

Die GitHub-APK ist der Weg für jetzt. Für einen Play-Store-Eintrag bräuchte es:

1. **AAB statt APK:** Play nimmt nur App Bundles, signiert mit dem Upload-Schlüssel. Ohne Secrets auf GitHub hieße das:
   CI baut zusätzlich `bundleRelease` (unsigniert), der Server signiert das AAB (`jarsigner` im selben gesperrten
   Docker-Aufbau wie `release-signieren.sh`) – noch nicht gebaut.
2. **Ohne Selbst-Update:** Play erlaubt kein Selbst-Update. Die App prüft bei Play-Installationen zwar nie, aber
   `REQUEST_INSTALL_PACKAGES` muss für die Play-Variante aus dem Manifest (sonst verlangt die Play Console eine
   Begründung, und Selbst-Updates zählen nicht).
3. **Play-App-Signatur:** Google signiert die ausgelieferte App mit eigenem Schlüssel. Dessen SHA-256 (Play Console →
   *Testen und veröffentlichen → App-Integrität*) zusätzlich in `ANDROID_CERT_SHA256` eintragen:
   `ANDROID_CERT_SHA256=<Play-App-Signatur>,<Upload-Schlüssel>`. Play- und GitHub-Version sind dann verschieden
   signiert – ein Wechsel geht nur über Deinstallieren.
4. **Konto und Test:** Entwicklerkonto (einmalig 25 USD, Identitätsprüfung); neue private Konten müssen vor der
   Produktion einen geschlossenen Test mit mindestens 12 Testenden über 14 Tage machen.
5. **Store-Eintrag und App-Inhalte:** Texte, Symbol, Feature-Grafik und Screenshots gibt es noch nicht (Vorlage:
   `~/agora/mobil/store/`). Antworten für Datensicherheit, Inhaltsbewertung und App-Inhalte:
   [`mobil/store/DATENSICHERHEIT.md`](../mobil/store/DATENSICHERHEIT.md). Datenschutzerklärung siehe „Auto-Update“,
   Datenschutz.

## iOS: PWA

Auf iPhone/iPad läuft disslxt in Safari bzw. als PWA („Teilen → Zum Home-Bildschirm“, siehe
[funktionen/app-installation.md](funktionen/app-installation.md)); Web-Push gibt es dort ab iOS 16.4 für
Home-Bildschirm-Apps. Eine App-Store-App bräuchte einen Mac mit Xcode, ein Apple-Developer-Konto (99 USD/Jahr) und
eine Hülle mit `WKWebView` – Apple lehnt reine Website-Hüllen oft ab (Richtlinie 4.2). Nicht gebaut.
