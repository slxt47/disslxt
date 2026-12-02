# Desktop-App (Windows, macOS, Linux)

`desktop/` ist eine schlanke Electron-Hülle (Electron 45.3.1, electron-builder 26.18.0, electron-updater 6.8.11,
js-yaml 4.3.2, alle fest) um die Web-App. Sie lädt https://disslxt.slxt.org (oder eine eigene Instanz) live – Chat,
Sprachkanäle, Anrufe, Sprachnachrichten und alle Neuerungen der Seite kommen ohne neues Paket an. Die Hülle bringt,
was im Browser fehlt: Symbol im Infobereich (Tray), Mitteilungen des Systems über eine kleine Brücke, Zähler für
Ungelesenes, Start beim Anmelden, Deep Links `disslxt://…`, eine eigene Bildschirmauswahl, ein Kontextmenü
(Kopieren/Einfügen, Rechtschreibung, Links) – und sie aktualisiert sich selbst (siehe „Automatische Updates“).

Bauart und Update-Mechanik sind dieselben wie bei der Agora-Desktop-App (gleiche Versionen, gleiche Regeln); hier
steht, was für disslxt gilt.

## Aufbau

| Datei                                       | Aufgabe                                                                                                                                                                                       |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `desktop/src/main.js`                       | Fenster, Navigation, Rechte, Bildschirmauswahl, Tray, Ungelesene, Benachrichtigungen der Brücke, Deep Links, Autostart, Kontextmenü, Menü (macOS)                                              |
| `desktop/src/konfig.js`                     | Einstellungen + reine Prüf-Funktionen (Adresse, Deep Link, Navigation, Titel-Zähler, Benachrichtigung, Pfad, Autostart-Eintrag, Einstellung schreiben), getestet in `test/konfig.test.js` |
| `desktop/src/preload.js`                    | Brücke zur Seite: genau `window.disslxtDesktop = { desktop, version, benachrichtigen(o), beiOeffnen(fn) }`                                                                                   |
| `desktop/src/aktualisierung.js`             | Automatische Updates: reine Regeln (Release-Auswahl, Metadaten, Dateiwahl, sha512, Adressen, Entscheidungen, macOS-Hilfsskript), `test/aktualisierung.test.js`                               |
| `desktop/src/aktualisierer.js`              | Automatische Updates im Hauptprozess: Zeitplan, electron-updater (Windows/AppImage), eigener macOS-Updater, Benachrichtigungen, Tray-Einträge                                                 |
| `desktop/src/auswahl.*`                     | Bildschirmauswahl (Bildschirme/Fenster mit Vorschau), eigenes Preload und eigene CSP                                                                                                          |
| `desktop/src/selbsttest.js`                 | nur mit `DISSLXT_DESKTOP_TEST=1` + `DISSLXT_DESKTOP_SELBSTTEST=1`: Selbsttest der gebauten App (`scripts/docker-smoke.sh`)                                                                   |
| `desktop/src/icon.png`, `punkt.png`         | App-Symbol (1024 px, aus `frontend/public/icons/icon.svg` gerendert, transparente Ecken) und Ungelesen-Punkt für die Windows-Taskleiste                                                     |
| `desktop/test/e2e/`                         | Update-E2E-Test (`aktualisierung-e2e.js`) mit lokalem Feed (`feed.js`); läuft im Workflow, Linux auch per `scripts/docker-update-e2e.sh`                                                     |
| `desktop/scripts/`                          | `docker-bauen.sh` (Linux-Pakete), `docker-smoke.sh` (Selbsttest), `docker-update-e2e.sh` (Update-E2E Linux) – alles in Docker, kein Node auf dem Server nötig                                 |
| `.github/workflows/desktop.yml`             | Bauen für alle Systeme, Update-E2E je System, Release bei Tag `desktop-v*`                                                                                                                    |

Die Desktop-App ist **kein** Teil des pnpm-Workspaces (eigenes `package.json` + `package-lock.json`, npm wie bei
electron-builder üblich). Die Dateien halten sich an Prettier und ESLint des Repos (CommonJS, daher ein
`eslint-disable`-Kommentar je Datei für `no-require-imports`).

## Sicherheit

- `contextIsolation`, `sandbox`, kein `nodeIntegration`, kein `<webview>`; Fuses: kein `RunAsNode`, keine
  `NODE_OPTIONS`/`--inspect`, nur aus der ASAR-Datei laden (mit Integritätsprüfung), Cookies verschlüsselt.
- **Navigation:** nur innerhalb der eingestellten Herkunft (Schema + Host + Port). Links nach außen (Links im Chat,
  Link-Vorschauen, Hilfe/Impressum auf `disslxt-hilfe.slxt.org`/`slxt.org`) öffnet der Standardbrowser – nur `https`,
  `http` und `mailto`; alles andere (`file:`, eigene Schemata, …) wird verworfen. Neue Fenster gibt es nicht: eigene
  Links mit `target=_blank` (z. B. Einladungslinks) öffnen im selben Fenster, fremde im Standardbrowser.
- **Rechte** nur für die eingestellte Herkunft (nicht für fremde iframes) und nur, was der Chat nutzt:
  | Recht | wofür |
  |---|---|
  | `media` (nur Ton/Bild) | Sprachkanäle, Anrufe, Kamera, Sprachnachrichten, Mikrofon-Test |
  | `display-capture` | Bildschirm teilen (eigene Auswahl über `desktopCapturer`; macOS 15+: Systemauswahl) |
  | `notifications` | Web-Notification-API (`new Notification(…)`) |
  | `fullscreen` | Kachel im Anruf auf Vollbild |
  | `clipboard-sanitized-write` | „Einladungslink kopieren“, Ersatzcodes kopieren (nur schreiben) |
  | `speaker-selection` | Ausgabegerät wählen (`setSinkId`) |

  Alles andere (Standort, MIDI, HID/USB/Seriell, Zwischenablage lesen, …) wird abgelehnt.
- **Was Electron nur vortäuscht,** nimmt die Brücke der Seite vor deren Skripten weg (`contextBridge.executeInMainWorld`):
  `PushManager` (kein Push-Dienst), `SpeechRecognition`/`webkitSpeechRecognition` (braucht Googles Dienst) und unter
  macOS/Linux `PublicKeyCredential` (ohne Browser-Dialog hängt die Passkey-Anfrage – unter Linux gesehen: keine
  Antwort, auch nicht nach dem `timeout`). Die Web-App erkennt das wie in einem Browser ohne diese Funktionen
  (`'PushManager' in window`, `dictationSupported()`, `browserSupportsWebAuthn()`) und blendet Push-Knopf, Diktieren
  und Passkeys selbst aus – ohne Änderung an `frontend/`. Windows behält `PublicKeyCredential` (Windows Hello hat
  einen eigenen Dialog; dort nicht von Hand geprüft).
- **Brücke:** Die Seite bekommt keine IPC- oder Node-Objekte, nur `window.disslxtDesktop` (siehe unten). Der
  Hauptprozess nimmt Benachrichtigungen nur vom Hauptrahmen des eigenen Fensters an, während dort die eingestellte
  Herkunft geladen ist; Titel ≤ 120 Zeichen, Text ≤ 500 (Steuer- und Richtungszeichen entfernt), Pfad nur innerhalb
  der Herkunft, höchstens 10 Benachrichtigungen je 10 s.
- **Deep Links** öffnen nur bekannte Seiten der Web-App (siehe unten), alles andere wird verworfen.
- **Hintergrund:** `backgroundThrottling` bleibt an – nur so meldet die Seite „verborgen“, wenn das Fenster im Tray
  liegt (der Server schickt dann Mitteilungen an die anderen Geräte, statt den Kanal für „gelesen“ zu halten).
- **Rechtschreibprüfung** nur mit dem System-Wörterbuch (Windows, macOS). Unter Linux aus: Chromium würde dafür
  Wörterbücher von Google-Servern laden.
- **Updates der Hülle:** Die Seite kommt immer live vom Server. Die Hülle selbst (Electron mit Chromium) bekommt
  Sicherheitsupdates über neue Versionen: Electron-Version in `desktop/package.json` heben, Tag `desktop-vX.Y.Z` – der
  Workflow baut, testet und veröffentlicht, die installierten Apps holen es sich selbst. Echtheit ohne
  Code-Signing-Zertifikat: sha512 aus den Update-Metadaten, geladen per https von GitHub.

## Einstellungen

Datei `einstellungen.json` im Profilordner (Linux `~/.config/disslxt/`, Windows `%APPDATA%\disslxt\`, macOS
`~/Library/Application Support/disslxt/`), beim ersten Start angelegt, über das Tray-Menü zu öffnen; Änderungen an der
Adresse gelten nach einem Neustart:

```json
{
  "adresse": "https://disslxt.slxt.org/",
  "automatischAktualisieren": true,
  "autostart": false
}
```

- `adresse`: eigene disslxt-Instanz (Selbst-Hosting); nur `https` (oder `http` auf 127.0.0.1/localhost für Tests).
  Umgebung `DISSLXT_ADRESSE` geht vor. Ungültiges → Vorgabe (Hinweis im Log).
- `automatischAktualisieren`: `true` (Vorgabe) oder `false`. Schaltet der Tray-Haken „Automatisch aktualisieren“.
- `autostart`: `false` (Vorgabe) oder `true`. Schaltet der Tray-Haken „Beim Anmelden starten“.
- Die App schreibt nur diese beiden Schalter und lässt den Rest der Datei stehen; ist die Datei kaputt, schreibt sie
  nichts (Hinweis im Log) – bitte von Hand reparieren.

## Tray, Ungelesene, Autostart

- **Fenster schließen** legt die App in den Infobereich (Mitteilungen kommen weiter); **Beenden** über das Tray-Menü
  (macOS: auch Cmd+Q bzw. Menü „disslxt beenden“). Klick auf das Symbol oder ein zweiter Start holt das Fenster nach
  vorn.
- **Tray-Menü:** „Öffnen“ (mit Zahl der Ungelesenen), „Nach Updates suchen…“, „Automatisch aktualisieren“, ggf. „Neu
  starten und disslxt X.Y.Z installieren“, „Beim Anmelden starten“, „Einstellungen (Datei) öffnen“, „Beenden“.
- **Ungelesene:** Die App liest die Zahl aus dem Seitentitel – `"(3) disslxt"` → 3, `"(99+) disslxt"` → 99, sonst 0 –
  und zeigt sie als Dock-Zahl (macOS; braucht die Mitteilungs-Erlaubnis), Zahl am Starter (Linux mit Unity-Starter),
  roten Punkt an der Taskleiste (Windows) und im Tray-Tooltip/-Menü. Die Web-App setzt den Titel in der Desktop-App
  (siehe „Was die Web-App dafür tut“).
- **Beim Anmelden starten** (Vorgabe aus): Windows über die Anmeldeobjekte (`setLoginItemSettings`, mit
  `--versteckt`), macOS über die Anmeldeobjekte des Systems (erkannt an `wasOpenedAtLogin`), Linux über
  `~/.config/autostart/disslxt.desktop` (`$XDG_CONFIG_HOME` wird beachtet; Programm = `$APPIMAGE` bzw. die
  ausführbare Datei, bei jedem Start aufgefrischt, weil sich der AppImage-Name mit einem Update ändern kann; Pfade mit
  `"`, `` ` ``, `$`, `\` oder `%` lehnt die App ab). Beim Start über den Autostart erscheint nur das Tray-Symbol.
- **Linux/GNOME:** Das Tray-Symbol braucht einen Statusbereich (GNOME nur mit AppIndicator-Erweiterung). Ohne ihn ist
  das Symbol unsichtbar – dann holt ein zweiter Start (Programmstarter) das Fenster zurück.
- **Tastatur:** macOS hat ein Anwendungsmenü (Bearbeiten, Darstellung mit Zoom, Fenster) – sonst gingen Cmd+C/V und
  Cmd+Q nicht. Windows/Linux ohne Menüleiste: Strg +/−/0 zoomen, Strg+R bzw. F5 laden neu.

## Mitteilungen und die Brücke `window.disslxtDesktop`

Web-Push (`PushManager.subscribe`) gibt es in Electron nicht – einmal ausprobiert:
`AbortError: Registration failed - push service not available`. Deshalb nimmt die Brücke `PushManager` aus der Seite
(die Einstellungen zeigen dann „Dieser Browser unterstützt keine Mitteilungen.“ statt eines Fehlers). Mitteilungen
kommen in der Desktop-App aus der laufenden Seite (WebSocket), nicht vom Push-Dienst. Zwei Wege funktionieren (beide
im Selbsttest bis zum Benachrichtigungsdienst des Systems geprüft):

1. **Web-Notification-API** (`new Notification(titel, { body })`): erlaubt für die eingestellte Herkunft,
   `Notification.permission` ist `granted`. Ein Klick löst nur `onclick` in der Seite aus – das Fenster kommt dabei
   nicht zuverlässig nach vorn.
2. **Brücke** (empfohlen):

```js
// nur in der Desktop-App vorhanden
window.disslxtDesktop = {
  desktop: true,
  version: '1.0.0',
  // native Mitteilung; Klick holt das Fenster nach vorn und übergibt `pfad` an beiOeffnen
  benachrichtigen({ titel, text, pfad, kennung }) {},
  // fn(pfad) bei Klick auf eine Mitteilung oder bei einem disslxt://-Link; gibt abmelden() zurück
  beiOeffnen(fn) {},
};
```

- `titel` Pflicht (≤ 120 Zeichen), `text` ≤ 500, `pfad` optional (`/…` innerhalb der Herkunft, z. B.
  `/guilds/<id>/channels/<id>`), `kennung` optional (`[A-Za-z0-9:_-]`, ≤ 100): eine neue Mitteilung mit gleicher
  Kennung ersetzt die alte (z. B. eine je Kanal, wie `tag` beim Push). Ungültiges wird stumm verworfen.
- Ohne `beiOeffnen`-Hörer navigiert die Brücke selbst (`location.assign(pfad)`, lädt die Seite neu); mit Hörer kann
  die Web-App ohne Neuladen routen (WebSocket bleibt offen). Höchstens 4 Hörer.

### Was die Web-App dafür tut (`frontend/src/desktop/`)

Nur wenn `window.disslxtDesktop` da ist (im Browser ändert sich nichts):

1. **Mitteilungen aus der WebSocket** (`desktop.ts`, `desktopNotify`, aufgerufen in `RealtimeProvider`): nach den
   Regeln des Push-Dienstes – nicht für eigene Nachrichten, nicht für den Kanal, der gerade vorne ist (Fenster hat den
   Fokus und zeigt ihn), stummgeschaltete Server bleiben still, @Erwähnungen und Antworten kommen trotzdem.
   Private Gespräche (`message.created`) mit Name und Vorschau wie beim Push; Server-Kanäle (`channel.activity`, ohne
   Inhalt) als „#kanal · Server – Neue Nachricht von …“ bzw. „… hat dich erwähnt“. `kennung` = `kanal:<id>` (ersetzt
   die vorige Mitteilung desselben Kanals) bzw. `erwaehnung:<nachricht>`.
2. **Klick und Deep Links** (`DesktopBridge.tsx`): `beiOeffnen` → `navigate(safePath(pfad))`, ohne Neuladen.
3. **Zähler im Titel:** `(n) disslxt` bzw. `(99+) disslxt` – private Gespräche ganz, Server ebenso, in
   stummgeschalteten Servern nur Erwähnungen. Die stummgeschalteten Server lädt die Brücke beim Start.
4. **Einstellungen › Mitteilungen:** eigener Text für die Desktop-App und „Testmitteilung anzeigen“ (lokal über die
   Brücke) statt „Dieser Browser unterstützt keine Mitteilungen.“
5. Diktieren und Passkeys blendet die Web-App schon selbst aus (Feature-Erkennung, siehe „Sicherheit“).

Tests: `frontend/src/__tests__/desktop.test.ts`.

## Deep Links

`disslxt://invite/<code>`, `disslxt://guilds/<id>`, `disslxt://guilds/<id>/channels/<id>`, `disslxt://me`,
`disslxt://me/<id>` (auch `disslxt:/…`, Groß-/Kleinschreibung des Schemas egal) öffnen die passende Seite; IDs nur
`[A-Za-z0-9_-]`, höchstens 64 Zeichen. Abfrage und Fragment werden verworfen, alles andere ignoriert. Registriert wird
das Schema von den Installationspaketen (deb/NSIS/dmg) und beim Start (`setAsDefaultProtocolClient`). Läuft die App
schon, übernimmt die laufende Instanz den Link (über `beiOeffnen` an die Web-App, sonst Navigation).

## Automatische Updates

**Ablauf:** erste Prüfung 30 s nach dem Start, dann alle 6 h. Gibt es eine neuere Version, lädt die App sie im
Hintergrund und meldet sich mit „disslxt X.Y.Z ist bereit – wird beim Beenden installiert“. Ein Klick darauf (oder im
Tray „Neu starten und disslxt X.Y.Z installieren“) startet neu und installiert; ist gerade etwas zu hören
(Sprachkanal, Anruf – `webContents.isCurrentlyAudible()`), fragt die App vorher. Sonst wird beim Beenden installiert.
Hintergrund-Prüfungen zeigen nie Fehlerdialoge (nur Log, Präfix `disslxt-Update:`).

**Tray-Menü:** „Nach Updates suchen…“ (sagt klar, was ist: aktuell / wird geladen / bereit / verfügbar mit Link /
Fehler) und der Haken „Automatisch aktualisieren“. Aus: keine automatische Suche; „Nach Updates suchen…“ geht weiter
und fragt vor dem Herunterladen.

**Welches Release:** Die App fragt `GET https://api.github.com/repos/slxt47/disslxt/releases?per_page=30` und nimmt das
höchste veröffentlichte `desktop-vX.Y.Z` (kein Entwurf, keine Vorabversion, nur X.Y.Z), das die Metadaten-Datei für
das eigene System enthält – das „Latest“-Kennzeichen und andere Release-Reihen im Repo (Server, Android, …) spielen
keine Rolle. Ist die API nicht nutzbar (60 Anfragen/h je IP), nimmt sie `https://github.com/slxt47/disslxt/releases.atom`.
Feed ist dann `https://github.com/slxt47/disslxt/releases/download/desktop-vX.Y.Z/`.

| System / Installation                                                                 | Weg                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Windows, Installer (`…-win.exe`, `…-win-x64.exe`, `…-win-arm64.exe`)                  | electron-updater (`NsisUpdater`) mit generischem Feed: `latest.yml`, Installer der eigenen Architektur, sha512, differentieller Download über `.blockmap`; Installation still (`/S`), beim Neustart mit `--force-run`. Ohne `publisherName` keine Signaturprüfung (unsigniert). Erkannt an `Uninstall disslxt.exe` |
| Windows, zip                                                                          | nur Hinweis mit Link                                                                                                                                                                                                                                                                 |
| Linux, AppImage                                                                       | electron-updater (`AppImageUpdater`): `latest-linux.yml` bzw. `latest-linux-arm64.yml`, differentiell über die eingebettete Blockmap; die neue Datei ersetzt die alte                                                                                                               |
| Linux, deb (und alles ohne `APPIMAGE`)                                                | nur Hinweis mit Link (Paketverwaltung braucht root)                                                                                                                                                                                                                                  |
| macOS                                                                                 | eigener Updater (unten)                                                                                                                                                                                                                                                              |
| macOS aus dem DMG (`/Volumes/…`), App Translocation, ohne Schreibrecht                | nur Hinweis: „disslxt in den Programme-Ordner ziehen und von dort starten“                                                                                                                                                                                                           |

**macOS ohne Squirrel:** Squirrel.Mac (electron-updaters `MacUpdater`) verlangt, dass die neue Version dieselbe
„designated requirement“ erfüllt wie die alte – bei einer ad-hoc-Signatur der cdhash, der sich mit jedem Build ändert.
Deshalb ein eigener, kleiner Updater (`src/aktualisierer.js`): `latest-mac.yml` laden (Version muss zum Tag passen),
zip für `process.arch` wählen, in einen Arbeitsordner **neben dem Bundle** laden (`.disslxt-Aktualisierung-XXXXXX`,
nur https zu GitHub, ≤ 1 GiB, Größe wie in der yml, sha512 muss passen), mit `ditto` entpacken, prüfen
(`codesign --verify --deep --strict`, `CFBundleIdentifier` = `org.slxt.disslxt`, Version = yml und neuer, `lipo -archs`
passt), beim Beenden per losgelöstem Hilfsskript (`MAC_HELFER`, alle Pfade als Argumente) austauschen – klappt das nicht,
kommt das alte Bundle zurück. Protokoll: `~/Library/Application Support/disslxt/aktualisierung.log`. Beim nächsten Start
wertet die App `aktualisierung.json` aus; ist das Update nicht angekommen, gibt es „Update nicht installiert“ mit Link,
und diese Version wird nicht noch einmal automatisch versucht (gilt für alle Systeme).

Nach einem Update fragt macOS ggf. erneut nach Mikrofon/Kamera (die Freigaben hängen an der Signatur) und einmal nach
dem Schlüsselbund-Eintrag **„disslxt Safe Storage“** (Chromium verschlüsselt damit Cookies, also die Anmeldung) –
**„Immer erlauben“** wählen. Bleibt der Dialog unbeantwortet, kann die App beim Beenden hängen (deshalb löscht der
Update-E2E-Schritt im Workflow den Eintrag der Start-Probe vorher). Mit einer echten Signatur entfällt das.

**Datenschutz:** Kontakt nur zu GitHub – `api.github.com` (Release-Liste), `github.com` (Atom-Rückfall, Downloads) und
die Download-Weiterleitungen auf `*.githubusercontent.com`; erzwungen in eigenen, cookie-freien Netz-Sitzungen
(`disslxt-aktualisierung`, `electron-updater`), andere Adressen und http werden blockiert, auch als Ziel einer
Weiterleitung. Keine Kennung: electron-updaters zufällige, dauerhafte ID (`x-user-staging-id`) ist abgeschaltet (im
E2E-Test geprüft). GitHub sieht wie bei jedem Download IP-Adresse und User-Agent (`disslxt-Desktop` bzw.
`electron-builder`). Der disslxt-Server erfährt nichts von der Update-Suche.

**Release-Metadaten:** `build.publish` in `desktop/package.json` ist ein generischer Feed – nur damit electron-builder
die Update-Dateien schreibt (hochgeladen wird nichts). Die App setzt den echten Feed zur Laufzeit (Cache-Ordner
`disslxt-desktop-updater`). Pro System entstehen `latest.yml` (Windows), `latest-mac.yml` (macOS),
`latest-linux.yml` + `latest-linux-arm64.yml` (Linux) und `.blockmap`-Dateien.

## Bauen und veröffentlichen

```sh
sh desktop/scripts/docker-bauen.sh        # in Docker: npm ci, Tests, AppImage + deb für arm64 und x64 → desktop/dist/
sh desktop/scripts/docker-smoke.sh        # Selbsttest der gebauten Linux-App (baut bei Bedarf nur das Verzeichnis)
sh desktop/scripts/docker-update-e2e.sh   # Update-E2E Linux (AppImage 0.0.1 → aktuelle Version)
rm -rf desktop/node_modules desktop/dist ~/.cache/disslxt-desktop   # danach aufräumen (~1 GB)
```

GitHub Actions (`.github/workflows/desktop.yml`) baut bei einem Tag `desktop-v<version>` (muss zur Version in
`desktop/package.json` passen) Pakete für Linux (AppImage, deb; x64 + arm64), Windows (NSIS-Installer, zip; x64 +
arm64) und macOS (dmg, zip; arm64 und x64 getrennt) samt Update-Metadaten, prüft auf dem Mac-Runner Signatur und
Start, führt je System den Update-E2E-Test aus und legt alles als Artefakte ab (30 Tage). Sind alle drei Systeme grün,
erstellt der Job `release` das **GitHub-Release** „disslxt Desktop <version>“ (als „Latest“) mit allen Paketen,
`latest*.yml`, `.blockmap` und `SHA256SUMS`; die Notizen kommen aus `desktop/RELEASE-NOTES.md` (`{{VERSION}}` wird
ersetzt, Prüfsummen angehängt). Ein erneuter Lauf ersetzt Dateien und Notizen des bestehenden Releases.
„Run workflow“ von Hand (nur, wenn die Datei auf dem Standard-Branch `main` liegt) baut nur.

**Erstes Release (1.0.0):** Workflow und `desktop/` müssen im Commit des Tags liegen (Tag-Läufe nehmen die
Workflow-Datei aus dem getaggten Commit). Also nach dem Zusammenführen auf `dev` (oder `main`):

```sh
git tag desktop-v1.0.0 <commit mit desktop/ und .github/workflows/desktop.yml>
git push https://github.com/slxt47/disslxt.git desktop-v1.0.0
```

**Neue Version:** `version` in `desktop/package.json` und `desktop/package-lock.json` (zwei Stellen oben) heben,
committen, Tag `desktop-vX.Y.Z` setzen und pushen. Sobald das Release veröffentlicht ist, holen sich die installierten
Apps die neue Version innerhalb von 6 Stunden bzw. beim nächsten Start.

### Signatur

Ohne gekaufte Zertifikate (Entscheidung von Florian):

- **Windows:** unsigniert. SmartScreen warnt („Der Computer wurde durch Windows geschützt“) → **Weitere
  Informationen** → **Trotzdem ausführen**.
- **macOS:** **ad-hoc signiert** (`mac.identity: "-"`), mit Hardened Runtime, **nicht notarisiert** – ganz ohne
  Signatur startet die arm64-App auf Apple-Chips nicht. Ad-hoc hat keine Team-ID, deshalb
  `com.apple.security.cs.disable-library-validation` in `desktop/build/entitlements.mac.plist` (sonst lehnt die
  Library-Validation das Electron Framework ab); electron-builder warnt beim Bauen („ad-hoc signing with
  hardenedRuntime …“) – erwartet. Getrennte Pakete für arm64 und x64. Der Workflow prüft je App
  `codesign --verify --deep --strict`, `Signature=adhoc`, Hardened Runtime und das Entitlement und startet die App
  20 s lang. Gatekeeper blockiert heruntergeladene Apps trotzdem: bis macOS 14 Rechtsklick → Öffnen; ab macOS 15
  Systemeinstellungen → Datenschutz & Sicherheit → „Dennoch öffnen“; immer: `xattr -dr com.apple.quarantine
  /Applications/disslxt.app`.
- **Echt signieren** (später): Zertifikat (Windows) bzw. Apple-Developer-Konto + Notarisierung als Secrets
  (`CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`); dann `mac.identity`
  entfernen, `CSC_IDENTITY_AUTO_DISCOVERY` im Workflow streichen, `disable-library-validation` herausnehmen und die
  Prüfung auf `Signature=adhoc` anpassen. Unter Windows könnte `publisherName` (in `loadUpdateConfig` in
  `src/aktualisierer.js`) die Signatur der Updates prüfen.

## Tests

- `npm test` (node:test, in Docker bzw. auf allen drei Runnern): Einstellungen lesen/schreiben, Adresse, Deep Links,
  Navigation, Titel-Zähler, Prüfung der Brücken-Benachrichtigung, Autostart-Eintrag; Release-Auswahl, Atom-Rückfall,
  yml-Prüfung, Dateiwahl, sha512, erlaubte Adressen, Art je System, macOS-Entscheidungen, Start-Auswertung und das
  macOS-Hilfsskript selbst mit `/bin/sh` (unter Windows übersprungen).
- **Selbsttest** (`scripts/docker-smoke.sh`, Linux unter Xvfb in Docker mit Benachrichtigungsdienst `dunst`;
  `dbus-monitor` zeichnet auf, was beim Dienst ankommt) – siehe Ergebnis unten.
- **Update-E2E** (`test/e2e/aktualisierung-e2e.js`, im Workflow nach dem Bauen auf jedem Runner): baut eine alte
  Version `0.0.1` aus derselben Quelle, startet sie mit dem Test-Haken (`DISSLXT_DESKTOP_TEST=1`,
  `DISSLXT_DESKTOP_UPDATE_TEST=neustart|beenden`, `DISSLXT_DESKTOP_UPDATE_FEED=http://127.0.0.1:…/` – nur im Testlauf,
  http nur für localhost) gegen einen lokalen Feed mit den frisch gebauten Paketen:
  - macOS (arm64): manipulierte sha512 → abgelehnt; schreibgeschützter Ordner → nur Hinweis; Update beim Beenden;
    Update mit Neustart (neue Version startet über `open` und meldet den Erfolg).
  - Windows (x64): zip-Fassung → nur Hinweis; alte Version still installieren, Update mit Neustart (nur der
    x64-Installer wird geladen, neue Version startet und meldet den Erfolg).
  - Linux (x64, `xvfb-run`, AppImage ohne FUSE): entpackte App (wie deb) → nur Hinweis; AppImage-Update mit Neustart.
  - Überall: keine Anfrage trägt `x-user-staging-id`. Ergebnis als Tabelle in der Zusammenfassung des Laufs.

### Ergebnis Selbsttest 2.12.2026 (Linux arm64, Docker, Xvfb, dunst)

| Prüfung                         | Ergebnis                                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Brücke                          | nur `beiOeffnen, benachrichtigen, desktop, version` (1.0.0); `require`/`process`/`module` undefiniert; `PushManager`, `SpeechRecognition`, `PublicKeyCredential` nicht in der Seite, `Notification` da |
| Rechte                          | Benachrichtigungen `granted`, Standort `denied`, MIDI abgelehnt                                        |
| Mikrofon + Kamera (Attrappen)   | `audio:live, video:live`                                                                               |
| Bildschirm teilen               | `desktopCapturer`-Quelle, Spur `video:live` 1280×900                                                   |
| Web-Notification-API            | `onshow`; beim Benachrichtigungsdienst angekommen (dbus `Notify`)                                      |
| Brücke `benachrichtigen`        | 1 angenommen (Zeilenumbruch entfernt), 4 ungültige verworfen; beim Dienst angekommen                   |
| Klick auf die Mitteilung        | verborgenes Fenster wird gezeigt, Seite bekommt `/guilds/g1/channels/c1`                               |
| Grenze                          | 9 von 25 angenommen (10 je 10 s, eine davor)                                                           |
| Ungelesene aus dem Titel        | `(3)` → 3, `(120+)` → 120, `disslxt` → 0                                                               |
| Deep Links                      | nur `disslxt://invite/AbC-123/` geöffnet; `evil.example`, `../..` verworfen; ohne Hörer navigiert die Brücke |
| Autostart (Linux)               | `Exec="/app/disslxt" --versteckt` geschrieben, Einstellung gespeichert, beim Abschalten gelöscht       |
| Navigation                      | `location.href`, `window.open`, `target=_blank` nach außen → Standardbrowser; `file:` verworfen; eigener `_blank`-Link im selben Fenster |
| live gegen disslxt.slxt.org     | Anmeldeseite lädt, Brücke da, Service Worker aktiv, kein Passkey-Knopf, Hilfe-Link → Standardbrowser    |
| einmalig, ohne die Brücken-Sperre | Push: `AbortError: Registration failed - push service not available`; Passkey-Anfrage (`timeout` 6 s): nach 15 s noch keine Antwort |

### Ergebnis Workflow 2.12.2026 (Probelauf ohne Tag, Version 1.0.0)

Lauf https://github.com/slxt47/disslxt/actions/runs/46876392963 – alle drei Systeme grün (der Job `release` läuft nur
bei Tags). Update-E2E lokal zusätzlich mit `scripts/docker-update-e2e.sh` (Linux arm64) grün.

| System | Prüfung | Ergebnis |
|---|---|---|
| macOS 15 (arm64-Runner) | Signatur | `disslxt.app` arm64 und x86_64: `Signature=adhoc`, Hardened Runtime, Entitlement da |
| | Start-Probe | `mac-arm64/disslxt.app` läuft nach 20 s |
| | manipulierte Prüfsumme | abgelehnt (`fehler`), Bundle unverändert, keine Reste |
| | schreibgeschützter Ordner | nur Hinweis (`schreibschutz`), nichts geladen |
| | Update beim Beenden | Bundle 1.0.0, Signatur gültig, kein Neustart |
| | Update mit Neustart | 1.0.0 startet über `open` und meldet `{"version":"1.0.0","ergebnis":"ok"}` |
| Windows Server 2025 (x64) | zip-Fassung | nur Hinweis (`zip`) |
| | Installer-Update mit Neustart | `%LOCALAPPDATA%\Programs\disslxt\disslxt.exe` → 1.0.0, läuft, Status ok; differentiell (Range) |
| Ubuntu 24.04 (x64) | entpackt (wie deb) | nur Hinweis (`paket`) |
| | AppImage-Update mit Neustart | `disslxt-1.0.0-linux-x86_64.AppImage`, 1.0.0 meldet Erfolg; differentiell (Range) |
| alle | Anfragen an den Feed | ohne `x-user-staging-id` |

Pakete des Laufs: `disslxt-1.0.0-win.exe` (x64 + ARM64), `-win-x64.exe`, `-win-arm64.exe`, `-win-{x64,arm64}.zip`,
`-mac-{arm64,x64}.{dmg,zip}`, `-linux-x86_64.AppImage`, `-linux-arm64.AppImage`, `-linux-{amd64,arm64}.deb`, dazu
`latest.yml`, `latest-mac.yml`, `latest-linux.yml`, `latest-linux-arm64.yml` und Blockmaps. Ein erster Lauf scheiterte
nur daran, dass GitHub für macOS-arm64 keinen Runner bereitstellen konnte („not acquired by Runner“, Kapazität) –
dann einfach „Re-run failed jobs“.

## Grenzen

- **Mitteilungen** nur, solange die App läuft (kein Web-Push in Electron); für Server-Kanäle ohne Nachrichtentext
  (das Ereignis `channel.activity` trägt keinen Inhalt).
- **Passkeys** gibt es unter macOS und Linux in der Desktop-App nicht (ausgeblendet, siehe „Sicherheit“); unter
  Windows bleiben sie an, sind dort aber nicht von Hand geprüft. Anmeldung mit E-Mail + Passwort (+ Authenticator-Code)
  geht immer.
- **Diktieren** (Web Speech API) geht in Electron nicht (ausgeblendet); Vorlesen (speechSynthesis) und
  Sprachnachrichten schon.
- **Linux:** Tray braucht einen Statusbereich; Dock-Zahl nur mit Unity-Starter; Rechtschreibprüfung aus.
- **Updates:** Windows-zip und deb melden nur neue Versionen; macOS nur aus einem beschreibbaren Ordner (nicht aus dem
  DMG). Verweigert macOS das Ersetzen, stellt das Hilfsskript die alte Version wieder her und die App meldet beim
  nächsten Start „Update nicht installiert“ mit Link.
- Windows und macOS sind nur im Workflow gebaut und getestet (Update-E2E, Mac-Start-Probe); Tray, Mitteilungen und
  Autostart dort nicht von Hand ausprobiert.
