**disslxt Desktop {{VERSION}}** – die Desktop-App für [disslxt](https://disslxt-info.slxt.org), den Chat für Communities.
_English below._

Die App öffnet disslxt.slxt.org – oder deinen eigenen disslxt-Server – in einem eigenen Fenster und ergänzt, was im
Browser fehlt: ein Symbol im Infobereich (Tray), Mitteilungen des Systems, einen Zähler für Ungelesenes, Start beim
Anmelden, `disslxt://`-Links und eine eigene Bildschirmauswahl fürs Teilen in Sprachkanälen und Anrufen. Chat,
Sprachkanäle, Anrufe und Sprachnachrichten sind dieselbe Web-App; Neuerungen der Seite kommen ohne neues Paket an.

- **Infobereich:** Fenster schließen legt disslxt in den Infobereich – Mitteilungen kommen weiter. Im Tray-Menü:
  „Öffnen“, „Nach Updates suchen…“, „Automatisch aktualisieren“, „Beim Anmelden starten“, „Beenden“.
- **Mitteilungen:** über das System (Windows-Benachrichtigungen, macOS-Mitteilungen, Linux-Benachrichtigungsdienst);
  ein Klick holt das Fenster nach vorn. Web-Push-Abos wie im Browser gibt es in der Desktop-App nicht – Mitteilungen
  kommen, solange die App läuft.
- **Automatische Updates:** Die App sucht 30 Sekunden nach dem Start und dann alle 6 Stunden nach einer neuen Version,
  lädt sie im Hintergrund und installiert sie beim Beenden (oder sofort über „Jetzt neu starten“). Gefragt wird nur
  GitHub (diese Release-Seite), ohne Kennung. Abschaltbar im Tray-Menü.
  - **Windows:** gilt für den Installer (`.exe`); die zip-Fassung meldet nur, dass es eine neue Version gibt.
  - **macOS:** disslxt aktualisiert sich nur selbst, wenn es im Ordner **Programme** liegt (nicht direkt aus dem DMG
    gestartet). Nach einem Update fragt macOS ggf. erneut nach Mikrofon und Kamera und einmal nach dem
    Schlüsselbund-Eintrag „disslxt Safe Storage“ – bitte **„Immer erlauben“** (die ad-hoc-Signatur ändert sich mit
    jeder Version).
  - **Linux:** das AppImage aktualisiert sich selbst (Tipp: in `disslxt.AppImage` umbenennen, dann bleibt der Name
    gleich); das deb-Paket meldet nur, dass es eine neue Version gibt.

### Neu in 1.0.1

- Wartungsversion ohne neue Funktionen in der App selbst – mit ihr kommt das erste automatische Update von 1.0.0.
- Seit dem 2. Dezember 2026 zeigt die App Mitteilungen des Systems und die Zahl der ungelesenen Nachrichten (Tray,
  Dock, Taskleiste). Das kommt aus der Web-App und gilt auch schon für 1.0.0.

### Download

| System                              | Datei                                                                                                                                                                              |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows 10/11                       | `disslxt-{{VERSION}}-win.exe` (Installer für x64 und ARM64) · `…-win-x64.exe` / `…-win-arm64.exe` (nur eine Architektur) · `…-win-x64.zip` / `…-win-arm64.zip` (ohne Installation) |
| macOS mit Apple-Chip (M1 und neuer) | `disslxt-{{VERSION}}-mac-arm64.dmg` (oder `.zip`)                                                                                                                                  |
| macOS mit Intel-Chip                | `disslxt-{{VERSION}}-mac-x64.dmg` (oder `.zip`)                                                                                                                                    |
| Linux x64                           | `disslxt-{{VERSION}}-linux-x86_64.AppImage` · `…-linux-amd64.deb`                                                                                                                  |
| Linux ARM64                         | `disslxt-{{VERSION}}-linux-arm64.AppImage` · `…-linux-arm64.deb`                                                                                                                   |

Eigener Server: im Tray-Menü „Einstellungen (Datei) öffnen“, `"adresse": "https://dein-server/"` eintragen, App neu
starten.

### Nicht signiert – Warnung beim ersten Start

Die Pakete sind **nicht** mit einem gekauften Zertifikat signiert (kein Windows-Code-Signing-Zertifikat, kein
Apple-Developer-Konto). Deshalb warnt das System beim ersten Start:

- **Windows:** SmartScreen meldet „Der Computer wurde durch Windows geschützt“ → **Weitere Informationen** →
  **Trotzdem ausführen**.
- **macOS:** Die App ist nur **ad-hoc signiert** (ohne Apple-Konto, damit sie auf Apple-Chips überhaupt startet) und
  **nicht notarisiert**. DMG öffnen, disslxt in „Programme“ ziehen, dann einmal freigeben:
  - macOS 14 und älter: im Finder **Rechtsklick auf disslxt → Öffnen → Öffnen**.
  - macOS 15 und neuer: disslxt einmal starten und die Meldung schließen, dann **Systemeinstellungen → Datenschutz &
    Sicherheit → „Dennoch öffnen“**.
  - Oder im Terminal (geht immer, auch wenn macOS „ist beschädigt“ meldet):
    `xattr -dr com.apple.quarantine /Applications/disslxt.app`
- **Linux:** AppImage ausführbar machen (`chmod +x disslxt-*.AppImage`) oder das deb installieren
  (`sudo apt install ./disslxt-*.deb`).

### Prüfsummen

`SHA256SUMS` (auch unten) enthält den SHA-256 jedes Pakets (`latest*.yml` und `*.blockmap` sind Daten für den
Updater und tragen selbst die SHA-512 der Pakete). Prüfen:
Linux `sha256sum -c --ignore-missing SHA256SUMS` · macOS `shasum -a 256 disslxt-{{VERSION}}-mac-arm64.dmg` ·
Windows (PowerShell) `Get-FileHash .\disslxt-{{VERSION}}-win.exe` – und mit der Zeile in `SHA256SUMS` vergleichen.

---

**disslxt Desktop {{VERSION}}** – the desktop app for [disslxt](https://disslxt-info.slxt.org), the chat for
communities.

The app opens disslxt.slxt.org – or your own disslxt server – in its own window and adds what a browser lacks: a tray
icon, system notifications, an unread counter, start at login, `disslxt://` links and its own screen picker for
sharing in voice channels and calls. Chat, voice channels, calls and voice messages are the same web app; updates to
the site arrive without a new package.

- **Tray:** closing the window keeps disslxt running in the tray – notifications keep coming. Tray menu: “Öffnen”
  (open), “Nach Updates suchen…” (check for updates), “Automatisch aktualisieren” (automatic updates), “Beim Anmelden
  starten” (start at login), “Beenden” (quit).
- **Notifications:** shown by the system (Windows notifications, macOS Notification Center, Linux notification
  daemon); clicking one brings the window to the front. Web push subscriptions as in the browser are not available in
  the desktop app – notifications arrive while the app is running.
- **Automatic updates:** the app checks for a new version 30 seconds after start and then every 6 hours, downloads it
  in the background and installs it when you quit (or right away via “Jetzt neu starten”). Only GitHub (this release
  page) is contacted, without any identifier. Can be turned off in the tray menu.
  - **Windows:** applies to the installer (`.exe`); the zip version only tells you that a new version is available.
  - **macOS:** disslxt only updates itself when it lives in the **Applications** folder (not started directly from the
    DMG). After an update macOS may ask again for microphone and camera, and once for the keychain item “disslxt Safe
    Storage” – please choose **“Always Allow”** (the ad-hoc signature changes with every version).
  - **Linux:** the AppImage updates itself (tip: rename it to `disslxt.AppImage` to keep the name); the deb package
    only tells you that a new version is available.

### New in 1.0.1

- Maintenance release without new features in the app itself – it brings the first automatic update from 1.0.0.
- Since 2 December 2026 the app shows system notifications and the number of unread messages (tray, dock, taskbar).
  This comes from the web app and already works in 1.0.0.

### Download

| System                                  | File                                                                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows 10/11                           | `disslxt-{{VERSION}}-win.exe` (installer for x64 and ARM64) · `…-win-x64.exe` / `…-win-arm64.exe` (single architecture) · `…-win-x64.zip` / `…-win-arm64.zip` (no installation) |
| macOS with Apple silicon (M1 and later) | `disslxt-{{VERSION}}-mac-arm64.dmg` (or `.zip`)                                                                                                                                 |
| macOS with Intel                        | `disslxt-{{VERSION}}-mac-x64.dmg` (or `.zip`)                                                                                                                                   |
| Linux x64                               | `disslxt-{{VERSION}}-linux-x86_64.AppImage` · `…-linux-amd64.deb`                                                                                                               |
| Linux ARM64                             | `disslxt-{{VERSION}}-linux-arm64.AppImage` · `…-linux-arm64.deb`                                                                                                                |

Own server: tray menu → “Einstellungen (Datei) öffnen” (settings file), set `"adresse": "https://your-server/"`,
restart the app.

### Not signed – warning on first start

The packages are **not** signed with a purchased certificate (no Windows code-signing certificate, no Apple
Developer account), so the system warns on first start:

- **Windows:** SmartScreen says “Windows protected your PC” → **More info** → **Run anyway**.
- **macOS:** The app is only **ad-hoc signed** (no Apple account; required so it starts at all on Apple silicon) and
  **not notarized**. Open the DMG, drag disslxt to Applications, then allow it once:
  - macOS 14 and earlier: in Finder **right-click disslxt → Open → Open**.
  - macOS 15 and later: start disslxt once and dismiss the message, then **System Settings → Privacy & Security →
    “Open Anyway”**.
  - Or in Terminal (always works, also when macOS says the app “is damaged”):
    `xattr -dr com.apple.quarantine /Applications/disslxt.app`
- **Linux:** make the AppImage executable (`chmod +x disslxt-*.AppImage`) or install the deb
  (`sudo apt install ./disslxt-*.deb`).

### Checksums

`SHA256SUMS` (also below) lists the SHA-256 of every package (`latest*.yml` and `*.blockmap` are data for the updater
and carry the SHA-512 of the packages themselves). Verify:
Linux `sha256sum -c --ignore-missing SHA256SUMS` · macOS `shasum -a 256 disslxt-{{VERSION}}-mac-arm64.dmg` ·
Windows (PowerShell) `Get-FileHash .\disslxt-{{VERSION}}-win.exe` – and compare with the line in `SHA256SUMS`.

Doku / Docs: [docs/DESKTOP.md](https://github.com/slxt47/disslxt/blob/desktop-v{{VERSION}}/docs/DESKTOP.md)
