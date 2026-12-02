/* eslint-disable @typescript-eslint/no-require-imports, no-console, no-control-regex -- CommonJS (Electron-Hauptprozess), Hinweise ins Log, Steuerzeichen-Filter */
// Einstellungen und reine Prüf-Funktionen der Desktop-App (ohne Electron, getestet mit node:test in test/konfig.test.js).
// Quelle der Einstellungen (spätere gewinnt): Vorgaben → <userData>/einstellungen.json → Umgebung (DISSLXT_ADRESSE).
// Geschrieben wird die Datei nur beim ersten Start und über die Tray-Haken „Automatisch aktualisieren“ und „Beim
// Anmelden starten“ (einstellungSetzen: nur bekannte Schlüssel, Rest der Datei bleibt, kaputte Datei wird nie
// überschrieben).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const VORGABE_ADRESSE = 'https://disslxt.slxt.org';
const LOKAL = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Adresse prüfen: https (http nur für 127.0.0.1/localhost – Testinstanzen), ohne Zugangsdaten. → Ursprung oder null. */
function adressePruefen(text) {
  try {
    const u = new URL(String(text));
    if (u.username || u.password) return null;
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && LOKAL.has(u.hostname))) return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** Ein Schalter aus der Datei: nur true/false, alles andere → Vorgabe (mit Hinweis im Log). */
function schalter(roh, schluessel, vorgabe) {
  if (!(schluessel in roh)) return vorgabe;
  if (typeof roh[schluessel] === 'boolean') return roh[schluessel];
  console.warn(
    `disslxt: ${schluessel} ${JSON.stringify(roh[schluessel])} ungültig – nehme ${vorgabe}`,
  );
  return vorgabe;
}

function konfigLaden(ordner, umgebung = {}) {
  const datei = path.join(ordner, 'einstellungen.json');
  let roh = {};
  try {
    roh = JSON.parse(fs.readFileSync(datei, 'utf8')) || {};
  } catch {
    /* fehlt oder kaputt → Vorgaben */
  }
  if (typeof roh !== 'object' || Array.isArray(roh)) roh = {};
  const kandidat = umgebung.DISSLXT_ADRESSE || roh.adresse || VORGABE_ADRESSE;
  let herkunft = adressePruefen(kandidat);
  let adresse = herkunft ? new URL(kandidat).href : null;
  if (!herkunft) {
    console.warn(`disslxt: Adresse ${kandidat} ungültig – nehme ${VORGABE_ADRESSE}`);
    herkunft = VORGABE_ADRESSE;
    adresse = VORGABE_ADRESSE + '/';
  }
  return {
    datei,
    adresse,
    herkunft,
    // Automatische Updates (Vorgabe an) und Start beim Anmelden (Vorgabe aus)
    automatischAktualisieren: schalter(roh, 'automatischAktualisieren', true),
    autostart: schalter(roh, 'autostart', false),
  };
}

// Schlüssel, die die App selbst in einstellungen.json schreibt, mit ihrer Prüfung
const SCHREIBBAR = Object.freeze({
  automatischAktualisieren: (w) => typeof w === 'boolean',
  autostart: (w) => typeof w === 'boolean',
});

/** Einen Schlüssel in einstellungen.json setzen, alles andere bleibt. Ist die Datei kaputt (kein JSON-Objekt),
 *  wird nichts überschrieben, sondern ein Fehler geworfen – die Person soll sie von Hand reparieren. */
function einstellungSetzen(datei, schluessel, wert) {
  if (!Object.hasOwn(SCHREIBBAR, schluessel) || !SCHREIBBAR[schluessel](wert)) {
    throw new Error(`Einstellung ${schluessel} = ${JSON.stringify(wert)} ist nicht erlaubt`);
  }
  let roh = {};
  try {
    roh = JSON.parse(fs.readFileSync(datei, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') {
      throw new Error(`${path.basename(datei)} ist nicht lesbar – bitte von Hand korrigieren`);
    }
  }
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) {
    throw new Error(
      `${path.basename(datei)} enthält kein JSON-Objekt – bitte von Hand korrigieren`,
    );
  }
  roh[schluessel] = wert;
  const tmp = `${datei}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(roh, null, 2) + '\n');
  fs.renameSync(tmp, datei);
}

// Seiten der Web-App, die ein disslxt://-Link öffnen darf (wie die Routen in frontend/src/App.tsx)
const ID = '[A-Za-z0-9_-]{1,64}';
const ROUTEN = [
  new RegExp('^$'),
  new RegExp(`^invite/${ID}$`),
  new RegExp(`^guilds/${ID}$`),
  new RegExp(`^guilds/${ID}/channels/${ID}$`),
  new RegExp('^me$'),
  new RegExp(`^me/${ID}$`),
];

/** disslxt://invite/<code>, disslxt://guilds/<id>[/channels/<id>], disslxt://me[/<id>] (auch disslxt:/…) → Pfad
 *  wie "/invite/<code>" oder null. Abfrage und Fragment werden verworfen, alles Unbekannte abgelehnt. */
function pfadAusDeepLink(url) {
  if (typeof url !== 'string' || url.length > 300) return null;
  const m = /^disslxt:(?:\/\/)?\/?([^?#]*)(?:[?#].*)?$/i.exec(url.trim());
  if (!m) return null;
  const pfad = m[1].replace(/\/+$/, '');
  return ROUTEN.some((r) => r.test(pfad)) ? `/${pfad}` : null;
}

/** Adresse einer Seite der Web-App (Pfad aus pfadAusDeepLink oder benachrichtigungPruefen). */
function zielAdresse(herkunft, pfad) {
  return new URL(pfad, herkunft).href;
}

/** Darf das Hauptfenster dorthin navigieren? Nur gleiche Herkunft (die eingestellte disslxt-Instanz). */
function erlaubteNavigation(url, herkunft) {
  try {
    return new URL(url).origin === herkunft;
  } catch {
    return false;
  }
}

/** Ungelesene aus dem Seitentitel: "(3) disslxt" → 3, "(99+) …" → 99; sonst 0. */
function ungelesenAusTitel(titel) {
  const m = /^\((\d{1,5})\+?\)\s/.exec(typeof titel === 'string' ? titel : '');
  return m ? Number(m[1]) : 0;
}

// Steuerzeichen (auch Zeilenumbrüche) – raus aus Titel und Text einer Benachrichtigung
const STEUERZEICHEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]/g;
const text = (w, max) =>
  typeof w === 'string'
    ? w.replace(STEUERZEICHEN, '').replace(/\s+/g, ' ').trim().slice(0, max)
    : '';

/** Pfad innerhalb der Web-App: "/…", nicht "//…" oder "/\…", gleiche Herkunft, ohne Steuerzeichen. → Pfad oder null. */
function pfadPruefen(pfad, herkunft) {
  if (typeof pfad !== 'string' || pfad.length > 300 || !pfad.startsWith('/')) return null;
  if (pfad.startsWith('//') || pfad.startsWith('/\\') || /[\u0000-\u001f\u007f\\]/.test(pfad))
    return null;
  try {
    const u = new URL(pfad, herkunft);
    return u.origin === herkunft ? u.pathname + u.search + u.hash : null;
  } catch {
    return null;
  }
}

/** Benachrichtigung von der Seite (window.disslxtDesktop.benachrichtigen) prüfen →
 *  { titel, text, pfad, kennung } oder null. Titel Pflicht (≤ 120 Zeichen), Text ≤ 500, Pfad optional (siehe
 *  pfadPruefen), Kennung optional ([A-Za-z0-9:_-], ≤ 100) – eine neue Nachricht mit gleicher Kennung ersetzt die alte. */
function benachrichtigungPruefen(o, herkunft) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const titel = text(o.titel, 120);
  if (!titel) return null;
  let pfad = null;
  if (o.pfad !== undefined && o.pfad !== null && o.pfad !== '') {
    pfad = pfadPruefen(o.pfad, herkunft);
    if (!pfad) return null;
  }
  const kennung =
    typeof o.kennung === 'string' && /^[A-Za-z0-9:_-]{1,100}$/.test(o.kennung) ? o.kennung : null;
  return { titel, text: text(o.text, 500), pfad, kennung };
}

/** Linux-Autostart: Inhalt von ~/.config/autostart/disslxt.desktop für das Programm `programm` (AppImage oder
 *  ausführbare Datei) → Text oder null, wenn der Pfad Zeichen enthält, die in Exec= Sonderbedeutung haben. */
function autostartEintrag(programm) {
  if (typeof programm !== 'string' || !path.posix.isAbsolute(programm) || programm.length > 1000)
    return null;
  if (/["`$\\%\u0000-\u001f\u007f]/.test(programm)) return null;
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=disslxt',
    'Comment=disslxt beim Anmelden im Infobereich starten',
    `Exec="${programm}" --versteckt`,
    'Icon=disslxt',
    'Terminal=false',
    'X-GNOME-Autostart-enabled=true',
    '',
  ].join('\n');
}

module.exports = {
  VORGABE_ADRESSE,
  adressePruefen,
  konfigLaden,
  einstellungSetzen,
  pfadAusDeepLink,
  zielAdresse,
  erlaubteNavigation,
  ungelesenAusTitel,
  pfadPruefen,
  benachrichtigungPruefen,
  autostartEintrag,
};
