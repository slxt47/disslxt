// Android-Projekt (Trusted Web Activity) mit Bubblewrap erzeugen: mobil/android/ aus frontend/public/manifest.webmanifest.
// Ohne Android-SDK/JDK – nur die Projektdateien (Gradle). Gebaut wird in GitHub Actions (.github/workflows/android.yml)
// oder lokal mit mobil/scripts/lokal-bauen.sh. Das Selbst-Update (update/) übernimmt das Skript aus dem bisherigen Projekt.
// Aufruf: sh mobil/scripts/twa-erzeugen.sh  (Docker). Die Symbole liest Bubblewrap über HTTP: das Skript startet dafür
// kurz einen eigenen Server auf 127.0.0.1 für frontend/public/ und mobil/symbole/ (Benachrichtigungs-Symbol).
/* eslint-disable no-console -- Kommandozeilen-Skript: Ausgabe auf der Konsole ist gewollt */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bubblewrap from '@bubblewrap/core';

const { TwaGenerator, TwaManifest, ConsoleLog } = bubblewrap;
const HIER = path.dirname(fileURLToPath(import.meta.url));

const HOST = process.env.DISSLXT_HOST || 'disslxt.slxt.org';
const PAKET = process.env.DISSLXT_ANDROID_PAKET || 'org.slxt.disslxt.twa';
const ZIEL = path.resolve(process.argv[2] || 'mobil/android');
const MANIFEST = path.resolve(process.argv[3] || 'frontend/public/manifest.webmanifest');
const WEB = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const seite = (p) => `https://${HOST}${p}`;

// Version: DISSLXT_ANDROID_VERSION oder die aus dem bestehenden mobil/android/twa-manifest.json (sonst 1.0.0).
// versionCode wird immer daraus abgeleitet: Major·10000 + Minor·100 + Patch (Minor/Patch < 100) – steigt mit jeder
// Version, der Workflow prüft Tag == versionName und versionCode == Formel (docs/MOBIL.md, „Versionen“).
function bisherigeVersion() {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(HIER, '..', 'android', 'twa-manifest.json'), 'utf8'),
    ).appVersionName;
  } catch {
    return null;
  }
}
const VERSION = process.env.DISSLXT_ANDROID_VERSION || bisherigeVersion() || '1.0.0';
function versionCode(v) {
  const t = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  if (!t || +t[2] > 99 || +t[3] > 99)
    throw new Error(`Version ${v}: erwartet X.Y.Z mit Y, Z < 100`);
  return +t[1] * 10000 + +t[2] * 100 + +t[3];
}

// Release-Builds bleiben unsigniert (wie in der Bubblewrap-Vorlage ohne signingConfig): signiert wird nur auf dem
// Server mit mobil/scripts/release-signieren.sh – GitHub bekommt keinen Schlüssel. Hier nur der Hinweis am versionCode.
function gradleAnpassen(datei) {
  let s = fs.readFileSync(datei, 'utf8');
  if (/signingConfig/.test(s))
    throw new Error('build.gradle: unerwartete signingConfig (Bubblewrap-Vorlage geändert?)');
  s = s.replace(
    /^( *versionCode \d+)$/m,
    '$1   // disslxt: = Major·10000 + Minor·100 + Patch aus versionName (prüft der Workflow)',
  );
  fs.writeFileSync(datei, s);
}

// disslxt: Selbst-Update (docs/MOBIL.md, „Auto-Update“). Eigene Dateien übernimmt das Skript aus dem bisherigen
// mobil/android/ (Quelltext update/, Tests, Layout, Texte, Farben); die von Bubblewrap erzeugten Dateien passt es an
// vier Stellen an: LauncherActivity erbt von UpdateStart, Manifest (Rechte + Activity + Job), Testabhängigkeiten.
const BISHER = path.join(HIER, '..', 'android');
const PFAD = PAKET.replace(/\./g, '/');
const EIGENE = [
  `app/src/main/java/${PFAD}/update`,
  'app/src/test',
  'app/src/main/res/layout/activity_update.xml',
  'app/src/main/res/color/update_knopf_primaer_text.xml',
  'app/src/main/res/drawable/update_knopf_primaer.xml',
  'app/src/main/res/drawable/update_knopf_zweit.xml',
  'app/src/main/res/drawable/update_link.xml',
  'app/src/main/res/values/update_farben.xml',
  'app/src/main/res/values/update_masse.xml',
  'app/src/main/res/values/update_stil.xml',
  'app/src/main/res/values/update_strings.xml',
  'app/src/main/res/values-en/update_strings.xml',
  'app/src/main/res/values-w600dp/update_masse.xml',
];
const UPDATE_RECHTE = `
    <!-- disslxt: Selbst-Update (update/, docs/MOBIL.md „Auto-Update“): GitHub-Releases abfragen und die APK laden
         (INTERNET), WLAN erkennen und Job mit Netz-Bedingung (ACCESS_NETWORK_STATE), Update installieren
         (REQUEST_INSTALL_PACKAGES – die Person erlaubt es einmal unter „Unbekannte Apps installieren“). -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />
`;
const UPDATE_TEILE = `        <!-- disslxt: Selbst-Update – Hinweis vor dem Start und Hintergrund-Prüfung (update/) -->
        <activity android:name=".update.UpdateActivity"
            android:exported="false"
            android:launchMode="singleTop"
            android:theme="@style/Disslxt.Update"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboard|keyboardHidden|navigation|uiMode|density" />

        <service android:name=".update.UpdateDienst"
            android:exported="false"
            android:permission="android.permission.BIND_JOB_SERVICE" />
`;
const UPDATE_TESTS = `    // disslxt: Unit-Tests des Selbst-Updates (app/src/test/); org.json echt statt der Android-Attrappe
    testImplementation 'junit:junit:4.13.2'
    testImplementation 'org.json:json:20260814'
`;
const BROWSERHELPER =
  "        implementation 'com.google.androidbrowserhelper:androidbrowserhelper:2.7.4'\n";

function einmal(s, alt, neu, datei) {
  if (s.split(alt).length !== 2) {
    throw new Error(
      `${datei}: Stelle für das Selbst-Update nicht gefunden (Bubblewrap-Vorlage geändert?)`,
    );
  }
  return s.replace(alt, () => neu);
}

function updateEinsetzen(ziel) {
  for (const teil of EIGENE) {
    const von = path.join(BISHER, teil);
    if (!fs.existsSync(von))
      throw new Error(`${von} fehlt – Selbst-Update-Dateien aus git wiederherstellen`);
    fs.cpSync(von, path.join(ziel, teil), { recursive: true });
  }
  const launcher = path.join(ziel, 'app/src/main/java', PFAD, 'LauncherActivity.java');
  fs.writeFileSync(
    launcher,
    einmal(
      fs.readFileSync(launcher, 'utf8'),
      '        extends com.google.androidbrowserhelper.trusted.LauncherActivity {',
      `        extends ${PAKET}.update.UpdateStart {   // disslxt: Update-Hinweis vor dem Start (update/)`,
      launcher,
    ),
  );
  const mf = path.join(ziel, 'app/src/main/AndroidManifest.xml');
  let m = fs.readFileSync(mf, 'utf8');
  m = einmal(m, `    package="${PAKET}">\n`, `    package="${PAKET}">\n${UPDATE_RECHTE}`, mf);
  m = einmal(m, '    </application>', `${UPDATE_TEILE}    </application>`, mf);
  fs.writeFileSync(mf, m);
  const gradle = path.join(ziel, 'app', 'build.gradle');
  let g = fs.readFileSync(gradle, 'utf8');
  // Testabhängigkeiten direkt vor die schließende Klammer des dependencies-Blocks (letzte Klammer der Datei)
  g = einmal(g, BROWSERHELPER, BROWSERHELPER, gradle);
  const ende = g.lastIndexOf('\n}');
  if (ende < g.indexOf(BROWSERHELPER))
    throw new Error(`${gradle}: Ende des dependencies-Blocks nicht gefunden`);
  g = `${g.slice(0, ende)}\n${UPDATE_TESTS}}${g.slice(ende + 2)}`;
  fs.writeFileSync(gradle, g);
}

// Kleiner Datei-Server für die Symbole (nur 127.0.0.1, nur GET): /… aus dem Ordner des Web-Manifests
// (frontend/public/), /mobil-symbole/… aus mobil/symbole/ (Benachrichtigungs-Symbol)
const MOBIL_SYMBOLE = '/mobil-symbole';
function symbolServer(ordner) {
  const server = http.createServer((req, res) => {
    let pfadname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let wurzel = path.resolve(ordner);
    if (pfadname.startsWith(MOBIL_SYMBOLE + '/')) {
      wurzel = path.join(HIER, '..', 'symbole');
      pfadname = pfadname.slice(MOBIL_SYMBOLE.length);
    }
    const pfad = path.resolve(wurzel, '.' + pfadname);
    if (req.method !== 'GET' || !pfad.startsWith(wurzel + path.sep) || !fs.existsSync(pfad)) {
      res.writeHead(404, { Connection: 'close' }).end();
      return;
    }
    const typ = pfad.endsWith('.png')
      ? 'image/png'
      : pfad.endsWith('.svg')
        ? 'image/svg+xml'
        : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': typ, Connection: 'close' });
    fs.createReadStream(pfad).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

function symbol(zweck) {
  const s = (WEB.icons || []).find(
    (i) => (i.purpose || 'any').split(' ').includes(zweck) && i.sizes === '512x512',
  );
  if (!s) throw new Error(`manifest.webmanifest: kein 512×512-Symbol mit purpose „${zweck}“`);
  return s.src;
}

// iconBasis: woher Bubblewrap die Symbole lädt; monochrom: Benachrichtigungs-Symbol (nur beim Erzeugen, nicht in
// twa-manifest.json – öffentlich gibt es die Datei nicht)
function manifest(iconBasis, monochrom) {
  return new TwaManifest({
    packageId: PAKET,
    host: HOST,
    name: WEB.name,
    launcherName: WEB.short_name,
    display: 'standalone',
    themeColor: WEB.theme_color,
    themeColorDark: WEB.theme_color,
    navigationColor: WEB.background_color,
    navigationColorDark: WEB.background_color,
    navigationDividerColor: WEB.background_color,
    navigationDividerColorDark: WEB.background_color,
    backgroundColor: WEB.background_color,
    // disslxt schickt Web-Push (frontend/public/sw.js): Chrome reicht die Benachrichtigungen an die App weiter, sie
    // erscheinen unter „disslxt“ (ab Android 13 fragt die App dafür nach POST_NOTIFICATIONS)
    enableNotifications: true,
    startUrl: WEB.start_url,
    iconUrl: `${iconBasis}${symbol('any')}`,
    maskableIconUrl: `${iconBasis}${symbol('maskable')}`,
    monochromeIconUrl: monochrom,
    splashScreenFadeOutDuration: 300,
    signingKey: { path: './android.keystore', alias: 'disslxt' },
    appVersionCode: versionCode(VERSION),
    appVersion: VERSION,
    shortcuts: (WEB.shortcuts || []).map((s) => ({
      name: s.name,
      shortName: s.short_name,
      url: seite(s.url),
      chosenIconUrl: `${iconBasis}${s.icons[0].src}`,
    })),
    generatorApp: 'disslxt/mobil/scripts/twa-erzeugen.mjs (@bubblewrap/core 1.27.0)',
    webManifestUrl: seite('/manifest.webmanifest'),
    fallbackType: 'customtabs',
    features: {},
    enableSiteSettingsShortcut: true,
    isChromeOSOnly: false,
    isMetaQuest: false,
    fullScopeUrl: seite(WEB.scope),
    minSdkVersion: 24, // Android 7 – wie Chrome selbst
    orientation: 'default',
    fingerprints: [],
    additionalTrustedOrigins: [],
    retainedBundles: [],
  });
}

const log = new ConsoleLog('twa');
let server = null;
try {
  server = await symbolServer(path.dirname(MANIFEST));
  const basis = `http://127.0.0.1:${server.address().port}`;
  fs.mkdirSync(ZIEL, { recursive: true });
  await new TwaGenerator().createTwaProject(
    ZIEL,
    manifest(basis, `${basis}${MOBIL_SYMBOLE}/benachrichtigung.svg`),
    log,
  );
  gradleAnpassen(path.join(ZIEL, 'app', 'build.gradle'));
  if (path.resolve(ZIEL) !== path.resolve(BISHER)) updateEinsetzen(ZIEL);
  else
    console.warn(
      'Ziel ist mobil/android selbst – Selbst-Update nicht eingesetzt (twa-erzeugen.sh benutzen)',
    );
  // twa-manifest.json mit den öffentlichen Adressen (für spätere `bubblewrap update`)
  await manifest(`https://${HOST}`).saveToFile(path.join(ZIEL, 'twa-manifest.json'));
  console.log('fertig:', ZIEL);
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  // offene Keep-Alive-Verbindungen von Bubblewrap würden den Prozess sonst am Leben halten
  server?.closeAllConnections();
  server?.close();
}
