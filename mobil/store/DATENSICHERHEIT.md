# Play Console: Datensicherheit, Inhaltsbewertung, App-Inhalte

Vorbereitete Antworten für die Formulare unter **Play Console → Richtlinien → App-Inhalte**, falls disslxt einmal in
den Play Store kommt (docs/MOBIL.md, „Für den Play Store“). Grundlage: die Datenschutzerklärung
`sites/web/datenschutz.html` (Stand 6.11.2026) und der Code (Stand 2.12.2026). Die Android-App ist eine Trusted Web
Activity: Sie selbst erhebt nichts; alles läuft über die Web-App `disslxt.slxt.org` in Chrome. Google verlangt trotzdem
die Angaben für die Web-App, die die App anzeigt.

**Selbst-Update (nur die APK aus den GitHub-Releases):** Die App fragt etwa alle 12 h die öffentliche Release-Liste bei
`api.github.com` ab und lädt neue Versionen von `github.com` bzw. GitHubs Download-Servern – ohne Konto, Geräte-ID,
Cookies oder Gerätemodell (User-Agent fest `disslxt-Android-Update`); GitHub sieht nur die IP-Adresse. Gespeichert wird
nur auf dem Gerät. Für **Google Play** gilt das nicht: Bei Play-Installationen prüft die App nie selbst, und vor einem
Play-Upload muss `REQUEST_INSTALL_PACKAGES` aus dem Manifest. Im Formular ändert das Selbst-Update nichts (keine
Nutzerdaten erhoben oder geteilt).

Ändert sich am Server etwas (neue Datenarten, neue Dienstleister), diese Datei, die Datenschutzerklärung und das
Formular nachziehen.

## 1. Übersicht

| Frage                                                                | Antwort                                                                                                                                             |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Erhebt oder teilt deine App Nutzerdaten der erforderlichen Typen?    | **Ja**                                                                                                                                              |
| Werden alle erhobenen Nutzerdaten bei der Übertragung verschlüsselt? | **Ja** – nur HTTPS/WSS über den Cloudflare-Tunnel; Anrufe per WebRTC (DTLS-SRTP), auch über das TURN-Relay                                          |
| Können Nutzer das Löschen ihrer Daten anfordern?                     | **Ja** – selbst in der App: Einstellungen › Konto › Konto löschen (`DELETE /api/users/me`, Passwort bestätigt); sonst per E-Mail an office@slxt.org |
| URL zum Löschen des Kontos („Delete account URL“)                    | `https://disslxt.slxt.org/` (Einstellungen › Konto › Konto löschen) bzw. die Datenschutzerklärung, Abschnitt 6                                      |
| Unabhängige Sicherheitsprüfung (MASA)                                | Nein                                                                                                                                                |

**Keine Weitergabe** im Sinne von Google: keine Werbung, kein Tracking, keine Analyse-SDKs, kein Verkauf. Dienstleister
(Hetzner, Cloudflare, iCloud Mail für den Versand) gelten nach Googles Definition nicht als „Weitergabe“. GIFs lädt der
Browser direkt von GIPHY, Push-Nachrichten stellt der Push-Dienst des Browsers zu (Google bei Chrome) – beides
Abschnitt 4.

## 2. Datentypen: „Erhoben“ (alle **nicht geteilt**, **verschlüsselt übertragen**, **löschbar**)

Zweck jeweils: **App-Funktionalität**, bei Sicherheitsdaten zusätzlich **Betrugsprävention, Sicherheit, Compliance**.
Nie: Werbung, Analyse, Personalisierung.

| Play-Kategorie → Typ                                                          | Erhoben?  | Pflicht/optional                             | Was genau                                                                                                                                        | Aufbewahrung                                        |
| ----------------------------------------------------------------------------- | --------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| Personenbezogene Daten → **Name**                                             | Ja        | Pflicht (Benutzername), optional Anzeigename | Konto (`users`)                                                                                                                                  | bis zur Löschung des Kontos                         |
| Personenbezogene Daten → **E-Mail-Adresse**                                   | Ja        | Pflicht                                      | Konto, Bestätigungs- und Passwort-Mails; Versandprotokoll gegen Missbrauch (`mail_log`, 1 Tag)                                                   | bis zur Löschung; unbestätigte Registrierungen 24 h |
| Personenbezogene Daten → **Nutzer-IDs**                                       | Ja        | Pflicht                                      | interne Konto-ID, Sitzungen (Browser, System, letzte Aktivität – keine IP), Passkeys (öffentlicher Schlüssel)                                    | Sitzungen höchstens 30 Tage; sonst bis zur Löschung |
| Nachrichten → **Andere In-App-Nachrichten**                                   | Ja        | Optional                                     | Nachrichten, Reaktionen, Umfragen, Termine, Lesestand je Kanal; nicht Ende-zu-Ende-verschlüsselt                                                 | bis gelöscht (Nachricht, Server, Konto)             |
| Fotos und Videos → **Fotos**                                                  | Ja        | Optional                                     | Profilbild, Bilder in Nachrichten                                                                                                                | bis gelöscht                                        |
| Fotos und Videos → **Videos**                                                 | Ja        | Optional                                     | Videodateien in Nachrichten; Videoanrufe laufen direkt zwischen den Geräten (**flüchtig**, nicht aufgezeichnet)                                  | Dateien bis gelöscht                                |
| Audio → **Sprach- oder Tonaufnahmen**                                         | Ja        | Optional                                     | Sprachnachrichten (gespeichert, auf dem eigenen Server abgeschrieben, Text bei der Nachricht); Sprachkanäle/Anrufe **flüchtig**                  | bis gelöscht                                        |
| Dateien und Dokumente                                                         | Ja        | Optional                                     | Dateien in Nachrichten                                                                                                                           | bis gelöscht                                        |
| App-Aktivitäten → **Andere nutzergenerierte Inhalte**                         | Ja        | Optional                                     | Server, Kanäle, Rollen, Freundschaften, Status, Benachrichtigungs-Einstellungen, geplante Nachrichten                                            | bis gelöscht                                        |
| App-Aktivitäten → **App-Interaktionen**                                       | Nein      | –                                            | keine Nutzungsanalyse                                                                                                                            | –                                                   |
| App-Infos und Leistung → **Absturzprotokolle / Diagnosedaten**                | Nein      | –                                            | keine Fehler- oder Leistungsberichte an den Server; nur die Datenmenge über das TURN-Relay je Monat als Summe (`turn_usage`, ohne Personenbezug) | –                                                   |
| Geräte- oder andere IDs                                                       | Ja (Push) | Optional                                     | Web-Push-Abo: Endpunkt beim Push-Dienst + Schlüssel des Browsers (`push_subscriptions`) – nur wenn Mitteilungen eingeschaltet sind               | bis ausgeschaltet / Konto gelöscht                  |
| Standort                                                                      | **Nein**  | –                                            | –                                                                                                                                                | –                                                   |
| Kontakte, Kalender, Finanzen, Gesundheit, Web-Verlauf, SMS, installierte Apps | **Nein**  | –                                            | kein Zugriff auf Geräte-Kontakte oder -Kalender                                                                                                  | –                                                   |

**IP-Adresse:** nur kurz im Arbeitsspeicher für die Begrenzung von Anfragen; technische Server-Protokolle mit fester
Höchstgröße, laufend überschrieben. Bei direkten Anrufen sehen die Gesprächspartner technisch bedingt die IP-Adresse.
Wer vorsichtig ist, ordnet die IP unter „Geräte- oder andere IDs“ mit Zweck „Betrugsprävention, Sicherheit“ ein.

**Flüchtig verarbeitet:** Anrufe und Sprachkanäle ja (nicht aufgezeichnet). Weil Sprachnachrichten und Videodateien
gespeichert werden, für Audio und Videos im Formular „nicht ausschließlich flüchtig“ wählen.

**Link-Vorschau:** Der Server ruft verlinkte Seiten selbst ab (die Seite sieht nur den Server) und speichert Titel,
Text und Bild, solange eine Nachricht sie nutzt – keine eigene Datenart im Formular.

## 3. Konto und Löschen

- Ein Konto ist Pflicht (Benutzername, E-Mail-Adresse, Passwort als Argon2id-Hash; optional Zwei-Faktor, Passkeys).
- Löschen in der App: Einstellungen › Konto › Konto löschen – Profil, alle eigenen Nachrichten und Dateien (auch in
  fremden Servern), private Chats, Freundschaften und eigene Server sofort; aus den Backups nach spätestens 8 Wochen.
- Datenexport (Art. 15/20 DSGVO): Einstellungen › Sicherheit › Daten herunterladen (`GET /api/account/export`).

## 4. Was die Person selbst an Dritte schickt (keine „Weitergabe“ durch die App, steht in der Datenschutzerklärung)

- **GIFs (GIPHY, USA):** Die Suche geht über den Server, die GIFs lädt der Browser direkt von GIPHY (IP-Adresse,
  Browser-Angaben).
- **Mitteilungen (Push):** Zustellung über den Push-Dienst des Browsers (bei Chrome Google), mit Absender und Vorschau.
- **Diktieren und Vorlesen:** Sprachfunktionen des Browsers; Chrome schickt die Aufnahme dafür an Google.
- **TURN-Relay (Cloudflare):** leitet verschlüsselte Anruf-Daten weiter, wenn keine direkte Verbindung möglich ist.

## 5. Inhaltsbewertung (IARC-Fragebogen)

- Kategorie: **„Soziale Netzwerke, Foren, Kommunikation …“** (nicht „Spiel“).
- Gewalt, Sexualität, Drogen, Glücksspiel, Schimpfwörter im **App-Inhalt**: **Nein** (die App bringt keine eigenen
  Inhalte mit).
- **Können Nutzer miteinander interagieren / Inhalte austauschen?** **Ja** (Text, Bilder, Dateien, Sprache, Video).
- Teilt die App den Standort mit anderen? **Nein**. Digitale Käufe: **Nein**. Werbung: **Nein**.
- Moderation: Rollen und Rechte je Server, Entfernen und Sperren von Mitgliedern (`docs/funktionen/moderation.md`),
  Admin-Bereich.

## 6. Weitere Punkte unter „App-Inhalte“

| Formular                                                      | Antwort                                                                                                                                                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Datenschutzerklärung                                          | die öffentliche Datenschutzerklärung von disslxt (Produktseite, `sites/web/datenschutz.html`) – vorher um die Android-App ergänzen (docs/MOBIL.md, „Auto-Update“, Datenschutz)                    |
| Werbung                                                       | Enthält keine Werbung                                                                                                                                                                             |
| App-Zugriff                                                   | „Alle oder einige Funktionen sind eingeschränkt“: ohne Konto geht nichts. Für die Prüfung ein Testkonto auf disslxt.slxt.org anlegen und die Zugangsdaten nur im Formular eintragen (nie im Repo) |
| Zielgruppe                                                    | ab 16 bzw. 18 (disslxt richtet sich an Personen ab 14, mit Zustimmung der Eltern darunter – für Play nicht „für Kinder“ wählen, sonst gilt das Familienprogramm)                                  |
| Nachrichten-App, Regierungs-App, Finanzfunktionen, Gesundheit | Nein                                                                                                                                                                                              |
| Kategorie im Store                                            | „Kommunikation“ (Web-Manifest: social, communication)                                                                                                                                             |
| Kontakt-E-Mail                                                | office@slxt.org (öffentlich sichtbar)                                                                                                                                                             |
