/* eslint-disable @typescript-eslint/no-require-imports, no-console -- CommonJS (Electron-Hauptprozess), Protokoll auf stdout */
// disslxt Desktop: schlanke Electron-Hülle um die Web-App (Vorgabe https://disslxt.slxt.org, einstellbar).
// Sicherheit: contextIsolation + Sandbox, kein nodeIntegration, Navigation nur innerhalb der eingestellten Herkunft
// (Links nach außen → Standardbrowser, nur http/https/mailto), Rechte nur für diese Herkunft und nur, was der Chat
// braucht: Mikrofon/Kamera (Sprachkanäle, Anrufe, Sprachnachrichten), Bildschirm teilen (eigene Auswahl),
// Benachrichtigungen, Vollbild, Zwischenablage schreiben, Lautsprecherwahl.
// Dazu: Tray (Öffnen, Updates, Autostart, Beenden), Ungelesene aus dem Seitentitel („(3) disslxt“) als Zähler an
// Dock/Taskleiste/Tray, native Benachrichtigungen über die Brücke window.disslxtDesktop (preload.js), Deep Links
// disslxt://…, nur eine Instanz, Kontextmenü (Kopieren/Einfügen, Rechtschreibung, Links), automatische Updates
// (aktualisierer.js).
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  clipboard,
  desktopCapturer,
  ipcMain,
  nativeImage,
  nativeTheme,
  session,
  shell,
} = require('electron');
const K = require('./konfig');
const aktualisierer = require('./aktualisierer');

const TEST = process.env.DISSLXT_DESKTOP_TEST === '1';
const ICON = path.join(__dirname, 'icon.png');
const PUNKT = path.join(__dirname, 'punkt.png');
const MAC = process.platform === 'darwin';
const EXTERN_PROTOKOLLE = new Set(['https:', 'http:', 'mailto:']);
const MAX_BENACHRICHTIGUNGEN = 10; // je 10 s – mehr verwirft die App
let fenster = null;
let tray = null;
let konfig = null;
let upd = null;
let wartenderPfad = null;
let ungelesen = 0;
let versteckt = process.argv.includes('--versteckt');
const benachrichtigungen = new Map(); // Kennung → Notification (Referenz halten, sonst räumt der GC sie weg)
const gesendet = []; // Zeitpunkte der letzten Benachrichtigungen (Grenze)
// nur für den Selbsttest: was an den Standardbrowser ging, welche Benachrichtigungen und Zähler es gab
const test = { extern: [], benachrichtigungen: [], ungelesen: [], letzte: null };

if (TEST) {
  // Selbsttest: Kamera/Mikro-Attrappe (Rechte und Bildschirmauswahl laufen über die echten Handler unten);
  // eigener Profilordner, damit nichts Echtes berührt wird
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  if (process.env.DISSLXT_DESKTOP_PROFIL)
    app.setPath('userData', process.env.DISSLXT_DESKTOP_PROFIL);
}

// Windows: Benachrichtigungen brauchen dieselbe AppUserModelID wie die Verknüpfung des Installers (= appId)
if (process.platform === 'win32') app.setAppUserModelId('org.slxt.disslxt');

// Nur eine Instanz: ein zweiter Start (z. B. über einen Deep Link) übergibt seine Argumente an die laufende
if (app.requestSingleInstanceLock()) einrichten();
else app.quit();

function einrichten() {
  app.on('second-instance', (_e, argv) => {
    deepLinkOeffnen(argv.find((a) => /^disslxt:/i.test(a)));
    zeigen();
  });
  app.on('open-url', (e, url) => {
    // macOS
    e.preventDefault();
    deepLinkOeffnen(url);
    zeigen();
  });
  if (!TEST) app.setAsDefaultProtocolClient('disslxt');

  app.whenReady().then(bereit);
  app.on('before-quit', () => {
    app.istAmBeenden = true;
  });
  app.on('window-all-closed', () => {
    if (!MAC || TEST) app.quit();
  });
  app.on('activate', () => zeigen());
  // Fremde Inhalte dürfen keine Webviews erzeugen
  app.on('web-contents-created', (_e, wc) => {
    wc.on('will-attach-webview', (ev) => ev.preventDefault());
  });
  ipcMain.on('disslxt:benachrichtigen', (e, roh) => {
    if (!vomHauptfenster(e)) return;
    const b = K.benachrichtigungPruefen(roh, konfig.herkunft);
    if (!b) return;
    const jetzt = Date.now();
    while (gesendet.length && jetzt - gesendet[0] > 10000) gesendet.shift();
    if (gesendet.length >= MAX_BENACHRICHTIGUNGEN) return;
    gesendet.push(jetzt);
    benachrichtigen(b);
  });
}

/** Kommt eine Nachricht vom Hauptrahmen des Hauptfensters, der gerade die disslxt-Herkunft zeigt? */
function vomHauptfenster(e) {
  if (!fenster || fenster.isDestroyed() || e.sender !== fenster.webContents) return false;
  const rahmen = e.senderFrame;
  return Boolean(rahmen) && !rahmen.parent && K.erlaubteNavigation(rahmen.url, konfig.herkunft);
}

function deepLinkOeffnen(url) {
  const pfad = url ? K.pfadAusDeepLink(url) : null;
  if (pfad) oeffnen(pfad);
}

/** Eine Seite der Web-App zeigen: ohne Fenster beim Erstellen laden, sonst an die Seite geben (die Brücke leitet
 *  an die Web-App weiter oder navigiert selbst). */
function oeffnen(pfad) {
  if (!konfig || !fenster || fenster.isDestroyed()) {
    wartenderPfad = pfad;
    if (konfig) fensterErstellen();
    return;
  }
  fenster.webContents.send('disslxt:oeffnen', pfad);
}

function zeigen() {
  if (!konfig) return;
  versteckt = false;
  if (!fenster || fenster.isDestroyed()) {
    fensterErstellen();
    return;
  }
  if (fenster.isMinimized()) fenster.restore();
  fenster.show();
  fenster.focus();
}

function extern(url) {
  try {
    if (!EXTERN_PROTOKOLLE.has(new URL(url).protocol)) return;
    if (TEST) test.extern.push(url);
    else shell.openExternal(url);
  } catch {
    /* ungültig */
  }
}

/** Native Benachrichtigung (Brücke): Klick holt das Fenster nach vorn und öffnet den Pfad. */
function benachrichtigen(b) {
  if (TEST) test.benachrichtigungen.push(b);
  if (!Notification.isSupported()) return;
  const schluessel = b.kennung || `n${Date.now()}-${Math.random()}`;
  benachrichtigungen.get(schluessel)?.close(); // gleiche Kennung (z. B. Kanal): die neue ersetzt die alte
  const n = new Notification({ title: b.titel, body: b.text, icon: ICON });
  benachrichtigungen.set(schluessel, n);
  while (benachrichtigungen.size > 30) {
    const [erste] = benachrichtigungen.keys();
    benachrichtigungen.delete(erste);
  }
  n.on('click', () => {
    if (b.pfad) oeffnen(b.pfad); // ohne Fenster: wird mit diesem Pfad erstellt
    zeigen();
  });
  n.on('close', () => {
    if (benachrichtigungen.get(schluessel) === n) benachrichtigungen.delete(schluessel);
  });
  if (TEST) test.letzte = n;
  n.show();
}

/** Ungelesene (aus dem Seitentitel) an Dock/Starter, Taskleiste (Windows: Punkt) und Tray zeigen. */
function ungelesenSetzen(anzahl) {
  if (anzahl === ungelesen) return;
  ungelesen = anzahl;
  if (TEST) test.ungelesen.push(anzahl);
  try {
    app.setBadgeCount(anzahl); // macOS: Dock, Linux: Unity-Starter (sonst wirkungslos)
  } catch {
    /* egal */
  }
  if (process.platform === 'win32' && fenster && !fenster.isDestroyed()) {
    fenster.setOverlayIcon(
      anzahl > 0 ? nativeImage.createFromPath(PUNKT) : null,
      anzahl > 0 ? `${anzahl} ungelesen` : '',
    );
  }
  menuesBauen();
}

/** Rechte: nur für die disslxt-Herkunft und nur, was der Chat braucht. */
function rechteEinrichten(ses) {
  const ERLAUBT = new Set([
    'media',
    'display-capture',
    'notifications',
    'fullscreen',
    'clipboard-sanitized-write',
    'speaker-selection',
  ]);
  const vonDisslxt = (url) => K.erlaubteNavigation(url, konfig.herkunft);
  ses.setPermissionRequestHandler((wc, recht, antwort, details) => {
    let ok = ERLAUBT.has(recht) && vonDisslxt(details.requestingUrl || wc.getURL());
    if (ok && recht === 'media') {
      ok = (details.mediaTypes || []).every((t) => t === 'audio' || t === 'video');
    }
    if (TEST) console.log('DISSLXT_TEST recht', recht, ok);
    antwort(ok);
  });
  ses.setPermissionCheckHandler(
    (_wc, recht, herkunft) => ERLAUBT.has(recht) && vonDisslxt(herkunft),
  );
  ses.setDevicePermissionHandler(() => false); // kein WebHID/WebUSB/Seriell
  // Bildschirm teilen: eigene Auswahl mit Vorschaubildern (desktopCapturer), System-Ton nur unter Windows
  ses.setDisplayMediaRequestHandler(
    async (anfrage, antwort) => {
      const herkunft = anfrage.securityOrigin || anfrage.frame?.url || '';
      if (!vonDisslxt(herkunft)) {
        console.warn(`disslxt: Bildschirmfreigabe von ${herkunft} abgelehnt`);
        antwort({});
        return;
      }
      try {
        const quellen = await desktopCapturer.getSources({
          types: ['screen', 'window'],
          thumbnailSize: { width: 320, height: 180 },
        });
        const id =
          TEST && process.env.DISSLXT_DESKTOP_TEST_QUELLE === 'erste'
            ? quellen[0]?.id
            : await quelleWaehlen(quellen);
        const quelle = quellen.find((q) => q.id === id);
        if (!quelle) {
          antwort({});
          return;
        }
        antwort(
          process.platform === 'win32' && anfrage.audioRequested
            ? { video: quelle, audio: 'loopback' }
            : { video: quelle },
        );
      } catch (e) {
        console.warn('disslxt: Bildschirmauswahl', e);
        antwort({});
      }
    },
    { useSystemPicker: MAC }, // macOS 15+: Systemauswahl, sonst unsere
  );
}

/** Kleines modales Fenster mit den Quellen; liefert die gewählte id oder null (auch, wenn schon eines offen ist). */
let wahlOffen = false;
function quelleWaehlen(quellen) {
  if (wahlOffen) return Promise.resolve(null);
  wahlOffen = true;
  return new Promise((fertig) => {
    const wahl = new BrowserWindow({
      parent: fenster,
      modal: true,
      width: 760,
      height: 560,
      resizable: true,
      minimizable: false,
      maximizable: false,
      title: 'Bildschirm teilen',
      backgroundColor: '#14152e',
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'auswahl-preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    let erledigt = false;
    const ende = (id) => {
      if (erledigt) return;
      erledigt = true;
      wahlOffen = false;
      ipcMain.removeHandler('disslxt-auswahl:quellen');
      ipcMain.removeAllListeners('disslxt-auswahl:gewaehlt');
      fertig(id);
      if (!wahl.isDestroyed()) wahl.close();
    };
    ipcMain.handle('disslxt-auswahl:quellen', (e) =>
      e.sender === wahl.webContents
        ? quellen.map((q) => ({
            id: q.id,
            name: q.name,
            bild: q.thumbnail.toDataURL(),
            bildschirm: q.id.startsWith('screen:'),
          }))
        : [],
    );
    ipcMain.on('disslxt-auswahl:gewaehlt', (e, id) => {
      if (e.sender !== wahl.webContents) return;
      ende(typeof id === 'string' && quellen.some((q) => q.id === id) ? id : null);
    });
    wahl.on('closed', () => {
      ende(null);
    });
    wahl.webContents.on('will-navigate', (e) => e.preventDefault());
    wahl.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    wahl.loadFile(path.join(__dirname, 'auswahl.html'));
    wahl.once('ready-to-show', () => wahl.show());
  });
}

/** Rechtsklick: Rechtschreibvorschläge, Links, Bilder, Bearbeiten (Electron bringt kein eigenes Kontextmenü mit). */
function kontextmenue(wc, p) {
  const eintraege = [];
  const trenner = () => {
    if (eintraege.length && eintraege.at(-1).type !== 'separator')
      eintraege.push({ type: 'separator' });
  };
  if (p.misspelledWord) {
    for (const v of p.dictionarySuggestions.slice(0, 5)) {
      eintraege.push({ label: v, click: () => wc.replaceMisspelling(v) });
    }
    if (!p.dictionarySuggestions.length)
      eintraege.push({ label: 'Keine Vorschläge', enabled: false });
    eintraege.push({
      label: 'Zum Wörterbuch hinzufügen',
      click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord),
    });
    trenner();
  }
  let link = null;
  try {
    link = p.linkURL && EXTERN_PROTOKOLLE.has(new URL(p.linkURL).protocol) ? p.linkURL : null;
  } catch {
    /* kein Link */
  }
  if (link) {
    eintraege.push(
      { label: 'Link im Browser öffnen', click: () => extern(link) },
      { label: 'Link kopieren', click: () => clipboard.writeText(link) },
    );
    trenner();
  }
  if (p.mediaType === 'image' && p.hasImageContents) {
    eintraege.push({ label: 'Bild kopieren', click: () => wc.copyImageAt(p.x, p.y) });
    trenner();
  }
  const f = p.editFlags;
  if (p.isEditable) {
    eintraege.push(
      { role: 'undo', label: 'Rückgängig', enabled: f.canUndo },
      { role: 'redo', label: 'Wiederholen', enabled: f.canRedo },
      { type: 'separator' },
      { role: 'cut', label: 'Ausschneiden', enabled: f.canCut },
    );
  }
  if (p.isEditable || p.selectionText)
    eintraege.push({ role: 'copy', label: 'Kopieren', enabled: f.canCopy });
  if (p.isEditable) eintraege.push({ role: 'paste', label: 'Einfügen', enabled: f.canPaste });
  if (p.isEditable || p.selectionText) {
    eintraege.push({ role: 'selectAll', label: 'Alles auswählen', enabled: f.canSelectAll });
  }
  while (eintraege.length && eintraege.at(-1).type === 'separator') eintraege.pop();
  if (eintraege.length) Menu.buildFromTemplate(eintraege).popup({ window: fenster });
}

/** Windows/Linux haben kein Anwendungsmenü: Zoom (Strg +/−/0) und Neuladen (Strg+R, F5) hier. */
function tasten(wc, e, t) {
  if (MAC || t.type !== 'keyDown' || t.alt || t.meta) return;
  if (t.key === 'F5' && !t.control) {
    wc.reload();
    e.preventDefault();
    return;
  }
  if (!t.control) return;
  const stufe = wc.getZoomLevel();
  if (t.key === '+' || t.key === '=') wc.setZoomLevel(Math.min(stufe + 0.5, 4));
  else if (t.key === '-') wc.setZoomLevel(Math.max(stufe - 0.5, -3));
  else if (t.key === '0') wc.setZoomLevel(0);
  else if (t.key === 'r' || t.key === 'R') wc.reload();
  else return;
  e.preventDefault();
}

function fensterErstellen() {
  fenster = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 360,
    minHeight: 480,
    title: 'disslxt',
    icon: ICON,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#14152e' : '#ffffff',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      // Rechtschreibprüfung des Systems (Windows, macOS); unter Linux lädt Chromium dafür Wörterbücher von Google
      spellcheck: process.platform !== 'linux',
      additionalArguments: [`--disslxt-desktop-version=${app.getVersion()}`],
    },
  });
  const wc = fenster.webContents;
  if (TEST) {
    wc.on('console-message', (e) => {
      if (e.level === 'warning' || e.level === 'error') {
        console.log('DISSLXT_SEITE', e.level, String(e.message).slice(0, 300));
      }
    });
  }
  // Navigation: innerhalb der disslxt-Herkunft bleiben; andere Links im Standardbrowser, alles andere verwerfen
  const sperren = (e, url) => {
    if (!K.erlaubteNavigation(url, konfig.herkunft)) {
      e.preventDefault();
      extern(url);
    }
  };
  wc.on('will-navigate', sperren);
  wc.on('will-redirect', sperren);
  wc.setWindowOpenHandler(({ url }) => {
    // eigene Links mit target=_blank (z. B. Einladungslinks im Chat) im selben Fenster, Fremdes im Standardbrowser
    if (K.erlaubteNavigation(url, konfig.herkunft)) wc.loadURL(url);
    else extern(url);
    return { action: 'deny' };
  });
  wc.on('will-attach-webview', (e) => e.preventDefault());
  wc.on('page-title-updated', (_e, titel) => ungelesenSetzen(K.ungelesenAusTitel(titel)));
  wc.on('context-menu', (_e, p) => kontextmenue(wc, p));
  wc.on('before-input-event', (e, t) => tasten(wc, e, t));
  fenster.once('ready-to-show', () => {
    // Autostart (--versteckt): nur ins Tray – ohne Tray-Symbol doch zeigen, sonst wäre die App unerreichbar
    if (!versteckt || !tray) fenster.show();
  });
  fenster.on('close', (e) => {
    // Schließen legt ins Tray (Benachrichtigungen kommen weiter); Beenden über das Tray-Menü
    if ((tray || MAC) && !app.istAmBeenden && !TEST) {
      e.preventDefault();
      fenster.hide();
    }
  });
  fenster.on('closed', () => {
    fenster = null;
  });
  fenster.loadURL(wartenderPfad ? K.zielAdresse(konfig.herkunft, wartenderPfad) : konfig.adresse);
  wartenderPfad = null;
}

/** Linux: ~/.config/autostart/disslxt.desktop; Windows/macOS: Anmeldeobjekte des Systems. → true, wenn es klappte */
function autostartAnwenden(an) {
  if (!app.isPackaged) return false; // npm start: nichts ins System schreiben
  if (TEST && process.platform !== 'linux') return false; // Testläufe auf den Runnern lassen das System in Ruhe
  try {
    if (process.platform === 'linux') {
      const basis = path.isAbsolute(process.env.XDG_CONFIG_HOME || '')
        ? process.env.XDG_CONFIG_HOME
        : path.join(app.getPath('home'), '.config');
      const datei = path.join(basis, 'autostart', 'disslxt.desktop');
      if (!an) {
        fs.rmSync(datei, { force: true });
        return true;
      }
      // AppImage: der Pfad ändert sich ggf. mit einem Update – deshalb bei jedem Start neu schreiben
      const inhalt = K.autostartEintrag(process.env.APPIMAGE || process.execPath);
      if (!inhalt) throw new Error('Der Programmpfad enthält Sonderzeichen ("`$\\%)');
      fs.mkdirSync(path.dirname(datei), { recursive: true });
      let alt = '';
      try {
        alt = fs.readFileSync(datei, 'utf8');
      } catch {
        /* neu */
      }
      if (alt !== inhalt) fs.writeFileSync(datei, inhalt);
    } else {
      // Windows: mit --versteckt (startet nur ins Tray); dieselben args auch beim Abschalten
      app.setLoginItemSettings({ openAtLogin: an, args: ['--versteckt'] });
    }
    return true;
  } catch (e) {
    console.warn('disslxt: Autostart', e.message);
    return false;
  }
}

function autostartSetzen(an) {
  konfig.autostart = an;
  try {
    K.einstellungSetzen(konfig.datei, 'autostart', an);
  } catch (e) {
    console.warn('disslxt: Einstellung autostart', e.message);
  }
  const ok = autostartAnwenden(an);
  menuesBauen();
  return ok;
}

function trayErstellen() {
  try {
    tray = new Tray(
      nativeImage.createFromPath(ICON).resize({ width: 22, height: 22, quality: 'best' }),
    );
  } catch {
    tray = null; // Desktops ohne Statusbereich
    return;
  }
  tray.on('click', zeigen);
}

/** Tray-Menü (alle Systeme) und Anwendungsmenü (macOS) neu bauen – nach Updates, Zählern, Haken. */
function menuesBauen() {
  if (!konfig) return;
  const updates = upd ? upd.menueEintraege() : [];
  const zusatz = [upd ? upd.tooltip() : '', ungelesen ? `${ungelesen} ungelesen` : ''].filter(
    Boolean,
  );
  if (tray) {
    tray.setToolTip(zusatz.length ? `disslxt – ${zusatz.join(', ')}` : 'disslxt');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: ungelesen ? `Öffnen (${ungelesen} ungelesen)` : 'Öffnen', click: zeigen },
        { type: 'separator' },
        ...(updates.length ? [...updates, { type: 'separator' }] : []),
        {
          label: 'Beim Anmelden starten',
          type: 'checkbox',
          checked: konfig.autostart,
          click: (eintrag) => autostartSetzen(eintrag.checked),
        },
        { label: 'Einstellungen (Datei) öffnen', click: () => shell.openPath(konfig.datei) },
        { type: 'separator' },
        {
          label: 'Beenden',
          click: () => {
            app.istAmBeenden = true;
            app.quit();
          },
        },
      ]),
    );
  }
  if (MAC) Menu.setApplicationMenu(macMenue(updates));
}

/** macOS braucht ein Anwendungsmenü – sonst gehen Cmd+C/V/X/A/Z, Cmd+Q und Zoom nicht. */
function macMenue(updates) {
  const t = { type: 'separator' };
  return Menu.buildFromTemplate([
    {
      label: 'disslxt',
      submenu: [
        { role: 'about', label: 'Über disslxt' },
        ...(updates.length ? [t, ...updates] : []),
        t,
        { role: 'services', label: 'Dienste' },
        t,
        { role: 'hide', label: 'disslxt ausblenden' },
        { role: 'hideOthers', label: 'Andere ausblenden' },
        { role: 'unhide', label: 'Alle einblenden' },
        t,
        { role: 'quit', label: 'disslxt beenden' },
      ],
    },
    {
      label: 'Bearbeiten',
      submenu: [
        { role: 'undo', label: 'Widerrufen' },
        { role: 'redo', label: 'Wiederholen' },
        t,
        { role: 'cut', label: 'Ausschneiden' },
        { role: 'copy', label: 'Kopieren' },
        { role: 'paste', label: 'Einfügen' },
        { role: 'pasteAndMatchStyle', label: 'Einfügen und Stil anpassen' },
        { role: 'delete', label: 'Löschen' },
        { role: 'selectAll', label: 'Alles auswählen' },
      ],
    },
    {
      label: 'Darstellung',
      submenu: [
        { role: 'reload', label: 'Neu laden' },
        t,
        { role: 'resetZoom', label: 'Originalgröße' },
        { role: 'zoomIn', label: 'Vergrößern' },
        { role: 'zoomOut', label: 'Verkleinern' },
        t,
        { role: 'togglefullscreen', label: 'Vollbild' },
      ],
    },
    {
      label: 'Fenster',
      role: 'window',
      submenu: [
        { role: 'minimize', label: 'Im Dock ablegen' },
        { role: 'zoom', label: 'Zoomen' },
        { role: 'close', label: 'Fenster schließen' },
        t,
        { label: 'disslxt', click: zeigen },
      ],
    },
  ]);
}

function bereit() {
  konfig = K.konfigLaden(app.getPath('userData'), process.env);
  if (!fs.existsSync(konfig.datei) && !TEST) {
    try {
      const vorgabe = {
        adresse: konfig.adresse,
        automatischAktualisieren: konfig.automatischAktualisieren,
        autostart: konfig.autostart,
      };
      fs.writeFileSync(konfig.datei, JSON.stringify(vorgabe, null, 2) + '\n');
    } catch {
      /* egal */
    }
  }
  if (MAC) {
    try {
      if (app.getLoginItemSettings().wasOpenedAtLogin) versteckt = true;
    } catch {
      /* ältere Systeme */
    }
  }
  Menu.setApplicationMenu(null); // Windows/Linux: keine Menüleiste (macOS: macMenue in menuesBauen)
  rechteEinrichten(session.defaultSession);
  // Start über einen Deep Link (Windows/Linux: Argument; macOS: open-url vor dem Start setzt wartenderPfad)
  const link = process.argv.find((a) => /^disslxt:/i.test(a));
  if (link && K.pfadAusDeepLink(link)) wartenderPfad = K.pfadAusDeepLink(link);
  trayErstellen();
  fensterErstellen();
  upd = aktualisierer.einrichten({
    konfig,
    hauptfenster: () => fenster,
    beiAenderung: () => menuesBauen(),
    TEST,
  });
  menuesBauen();
  if (konfig.autostart) autostartAnwenden(true); // Pfad auffrischen (AppImage nach einem Update)
  if (TEST) {
    // Test-Haken (nur mit DISSLXT_DESKTOP_TEST=1): Selbsttest der gebauten App, siehe selbsttest.js
    console.log(
      'DISSLXT_DESKTOP_BEREIT',
      JSON.stringify({ adresse: konfig.adresse, tray: Boolean(tray) }),
    );
    if (process.env.DISSLXT_DESKTOP_SELBSTTEST === '1') {
      require('./selbsttest')
        .laufen({ fenster, konfig, test, deepLinkOeffnen, autostartSetzen })
        .then((r) => {
          console.log('DISSLXT_SELBSTTEST', JSON.stringify(r));
          app.exit(r.ok ? 0 : 1);
        })
        .catch((e) => {
          console.log('DISSLXT_SELBSTTEST', JSON.stringify({ ok: false, fehler: String(e) }));
          app.exit(1);
        });
    }
  }
}
