/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS (Electron-Hauptprozess) */
// Selbsttest der gebauten App (nur mit DISSLXT_DESKTOP_TEST=1 und DISSLXT_DESKTOP_SELBSTTEST=1, z. B. unter xvfb in
// Docker: scripts/docker-smoke.sh). Zwei Arten (DISSLXT_DESKTOP_SELBSTTEST_ART):
//   seite (Vorgabe): DISSLXT_ADRESSE zeigt auf die Testseite test/seite/ (lokaler http.server). Geprüft werden
//     Brücke (klein, kein Node in der Seite), Rechte (Benachrichtigungen ja, Standort nein), Mikrofon + Kamera
//     (Attrappen), Bildschirm teilen über desktopCapturer, Web-Notification-API, Brücken-Benachrichtigung mit
//     Prüfung, Klick und Grenze, Ungelesene aus dem Titel, Deep Links, Autostart-Datei (Linux), Navigations-Sperre,
//     eigene Links im selben Fenster.
//   live: DISSLXT_ADRESSE ist eine echte disslxt-Instanz – Anmeldeseite lädt, Brücke da, Service Worker aktiv,
//     Links zur Hilfe gehen an den Standardbrowser. Es wird nichts eingegeben oder angelegt.
// Ergebnis als eine Zeile „DISSLXT_SELBSTTEST {json}“ auf stdout, Exit 0/1.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

const warten = (ms) => new Promise((r) => setTimeout(r, ms));

/** Wartet, bis `pruefung` (Ausdruck in der Seite oder Funktion im Hauptprozess) wahr ist. */
async function bis(wc, pruefung, sekunden = 20) {
  const ende = Date.now() + sekunden * 1000;
  while (Date.now() < ende) {
    try {
      if (typeof pruefung === 'function' ? await pruefung() : await wc.executeJavaScript(pruefung))
        return true;
    } catch {
      /* Seite lädt */
    }
    await warten(200);
  }
  throw new Error(`Zeitüberschreitung: ${String(pruefung).slice(0, 120)}`);
}

const BRUECKE = `({ keys: Object.keys(window.disslxtDesktop || {}).sort().join(','), version: window.disslxtDesktop?.version,
  node: typeof require + '/' + typeof process + '/' + typeof module,
  ohne: ['PushManager', 'SpeechRecognition', 'webkitSpeechRecognition', 'PublicKeyCredential'].filter((n) => n in window).join(','),
  notification: typeof Notification })`;
// in der Seite noch vorhanden (Windows behält PublicKeyCredential)
const ERWARTET_DA = process.platform === 'win32' ? 'PublicKeyCredential' : '';

async function laufen({ fenster, konfig, test, deepLinkOeffnen, autostartSetzen }) {
  const wc = fenster.webContents;
  const r = { art: process.env.DISSLXT_DESKTOP_SELBSTTEST_ART || 'seite', schritte: {}, ok: true };
  const schritt = async (name, fn) => {
    try {
      r.schritte[name] = (await fn()) ?? 'ok';
    } catch (e) {
      r.schritte[name] = `FEHLER: ${e.message}`;
      r.ok = false;
    }
  };
  const brueckePruefen = async () => {
    const b = await wc.executeJavaScript(BRUECKE);
    if (b.keys !== 'beiOeffnen,benachrichtigen,desktop,version')
      throw new Error(`disslxtDesktop: ${b.keys}`);
    if (b.version !== app.getVersion())
      throw new Error(`Version ${b.version} statt ${app.getVersion()}`);
    if (b.node !== 'undefined/undefined/undefined') throw new Error(`Node in der Seite: ${b.node}`);
    if (b.ohne !== ERWARTET_DA) throw new Error(`noch in der Seite: ${b.ohne}`);
    if (b.notification !== 'function') throw new Error('Notification fehlt');
    return `${b.keys} (${b.version}); ohne Push, Spracherkennung${ERWARTET_DA ? '' : ', Passkeys'}`;
  };

  if (r.art === 'live') {
    await schritt('anmeldeseite geladen', async () => {
      await bis(
        wc,
        "document.title.includes('disslxt') && !!document.querySelector('input[type=password]')",
        45,
      );
      return `${wc.getURL()} – „${await wc.executeJavaScript('document.title')}“`;
    });
    await schritt('bruecke', brueckePruefen);
    await schritt('service worker', async () => {
      const s = await wc.executeJavaScript(
        "Promise.race([navigator.serviceWorker.ready.then((r) => r.active ? r.active.state : 'ohne'), new Promise((f) => setTimeout(() => f('zeitüberschreitung'), 15000))])",
      );
      if (s !== 'activated' && s !== 'activating') throw new Error(s);
      return s;
    });
    await schritt('passkey-knopf ausgeblendet', async () => {
      const da = await wc.executeJavaScript(
        "!!document.querySelector('[data-testid=login-passkey]')",
      );
      if (da !== (ERWARTET_DA === 'PublicKeyCredential'))
        throw new Error(`Passkey-Knopf ${da ? 'da' : 'fehlt'}`);
      return da
        ? 'Passkey-Knopf da (Windows)'
        : 'kein Passkey-Knopf (die Web-App erkennt: keine Passkeys)';
    });
    await schritt('links nach außen', async () => {
      const n = await wc.executeJavaScript(
        "(() => { const a = [...document.querySelectorAll('a[href^=\"https://\"]')].find((x) => new URL(x.href).origin !== location.origin); if (!a) return ''; a.click(); return a.href; })()",
        true,
      );
      if (!n) return 'kein fremder Link auf der Seite';
      await bis(wc, () => test.extern.includes(n), 5);
      if (new URL(wc.getURL()).origin !== konfig.herkunft)
        throw new Error(`navigiert nach ${wc.getURL()}`);
      return `an den Standardbrowser: ${n}`;
    });
    return r;
  }

  await schritt('seite geladen', () =>
    bis(wc, "document.readyState === 'complete' && !!document.querySelector('#extern')", 30),
  );
  await schritt('bruecke', brueckePruefen);
  await schritt('rechte', async () => {
    const n = await wc.executeJavaScript('Notification.requestPermission()');
    if (n !== 'granted') throw new Error(`Benachrichtigungen: ${n}`);
    const geo = await wc.executeJavaScript(
      "navigator.permissions.query({ name: 'geolocation' }).then((p) => p.state)",
    );
    if (geo === 'granted') throw new Error('Standort erlaubt');
    const midi = await wc.executeJavaScript(
      "navigator.requestMIDIAccess ? navigator.requestMIDIAccess({ sysex: true }).then(() => 'erlaubt', (e) => e.name) : 'fehlt'",
    );
    if (midi === 'erlaubt') throw new Error('MIDI erlaubt');
    return `Benachrichtigungen ${n}, Standort ${geo}, MIDI ${midi}`;
  });
  await schritt('mikrofon und kamera', async () => {
    const s = await wc.executeJavaScript(
      "navigator.mediaDevices.getUserMedia({ audio: true, video: true }).then((m) => { const k = m.getTracks().map((t) => t.kind + ':' + t.readyState).sort().join(','); m.getTracks().forEach((t) => t.stop()); return k; })",
      true,
    );
    if (s !== 'audio:live,video:live') throw new Error(s);
    return s;
  });
  await schritt('bildschirm teilen', async () => {
    const s = await wc.executeJavaScript(
      "navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }).then((m) => { const t = m.getVideoTracks()[0]; const k = t.kind + ':' + t.readyState + ' ' + t.getSettings().width + 'x' + t.getSettings().height; m.getTracks().forEach((x) => x.stop()); return k; }, (e) => 'Fehler ' + e.name + ': ' + e.message)",
      true,
    );
    if (!s.startsWith('video:live')) throw new Error(s);
    return `desktopCapturer-Quelle ${s}`;
  });
  await schritt('web-benachrichtigung', async () => {
    const e = await wc.executeJavaScript(
      "new Promise((fertig) => { const n = new Notification('disslxt-Test Web', { body: 'Web-Notification-API' }); n.onshow = () => fertig('show'); n.onerror = () => fertig('error'); setTimeout(() => fertig('zeitüberschreitung'), 8000); })",
    );
    if (e !== 'show') throw new Error(e);
    return 'onshow (an den Benachrichtigungsdienst des Systems übergeben)';
  });
  await schritt('bruecke benachrichtigen', async () => {
    const vorher = test.benachrichtigungen.length;
    await wc.executeJavaScript(`(() => { const d = window.disslxtDesktop;
      d.benachrichtigen({ titel: 'disslxt-Test Brücke', text: 'Hallo\\nWelt', pfad: '/guilds/g1/channels/c1', kennung: 'kanal:c1' });
      d.benachrichtigen({ titel: '', text: 'ohne Titel' });
      d.benachrichtigen({ titel: 'böse', pfad: '//evil.example/x' });
      d.benachrichtigen({ titel: 'böse', pfad: 'https://evil.example/x' });
      d.benachrichtigen('kaputt'); })()`);
    await bis(wc, () => test.benachrichtigungen.length > vorher, 5);
    await warten(500);
    const neu = test.benachrichtigungen.slice(vorher);
    if (neu.length !== 1) throw new Error(`${neu.length} angenommen: ${JSON.stringify(neu)}`);
    const b = neu[0];
    if (
      b.text !== 'Hallo Welt' ||
      b.pfad !== '/guilds/g1/channels/c1' ||
      b.kennung !== 'kanal:c1'
    ) {
      throw new Error(JSON.stringify(b));
    }
    return `angenommen ${JSON.stringify(b)}, 4 ungültige verworfen`;
  });
  await schritt('klick auf benachrichtigung', async () => {
    await wc.executeJavaScript(
      'window.__geoeffnet = []; window.disslxtDesktop.beiOeffnen((p) => window.__geoeffnet.push(p)); true',
    );
    fenster.hide();
    test.letzte.emit('click');
    await bis(wc, 'window.__geoeffnet.length === 1', 5);
    const g = await wc.executeJavaScript('window.__geoeffnet[0]');
    if (g !== '/guilds/g1/channels/c1') throw new Error(g);
    if (!fenster.isVisible()) throw new Error('Fenster nicht gezeigt');
    return `Fenster sichtbar, Seite bekommt ${g}`;
  });
  await schritt('grenze', async () => {
    const vorher = test.benachrichtigungen.length;
    await wc.executeJavaScript(
      "for (let i = 0; i < 25; i++) window.disslxtDesktop.benachrichtigen({ titel: 'Flut ' + i }); true",
    );
    await warten(800);
    const n = test.benachrichtigungen.length - vorher;
    if (n < 1 || n > 9) throw new Error(`${n} von 25 angenommen`);
    return `${n} von 25 angenommen (höchstens 10 je 10 s)`;
  });
  await schritt('ungelesen aus dem titel', async () => {
    for (const [titel, soll] of [
      ['(3) disslxt', 3],
      ['(120+) disslxt', 120],
      ['disslxt', 0],
    ]) {
      await wc.executeJavaScript(`document.title = ${JSON.stringify(titel)}`);
      await bis(wc, () => test.ungelesen.at(-1) === soll, 5);
    }
    return test.ungelesen.join(' → ');
  });
  await schritt('deep link', async () => {
    await wc.executeJavaScript('window.__geoeffnet = []; true');
    deepLinkOeffnen('disslxt://evil.example/x');
    deepLinkOeffnen('disslxt://guilds/../../etc');
    deepLinkOeffnen('disslxt://invite/AbC-123/');
    await bis(wc, 'window.__geoeffnet.length >= 1', 5);
    await warten(300);
    const g = await wc.executeJavaScript('window.__geoeffnet.join()');
    if (g !== '/invite/AbC-123') throw new Error(g);
    return `nur ${g} geöffnet`;
  });
  if (process.platform === 'linux' && process.env.XDG_CONFIG_HOME) {
    await schritt('autostart', async () => {
      const datei = path.join(process.env.XDG_CONFIG_HOME, 'autostart', 'disslxt.desktop');
      if (!autostartSetzen(true)) throw new Error('nicht gesetzt');
      const inhalt = fs.readFileSync(datei, 'utf8');
      const exec = `Exec="${process.env.APPIMAGE || process.execPath}" --versteckt`;
      if (!inhalt.includes(exec)) throw new Error(inhalt);
      if (JSON.parse(fs.readFileSync(konfig.datei, 'utf8')).autostart !== true)
        throw new Error('nicht gespeichert');
      autostartSetzen(false);
      if (fs.existsSync(datei)) throw new Error('Datei bleibt');
      return `${exec} – an und wieder aus`;
    });
  }
  // Zuletzt: Navigationen (laden die Seite ggf. neu)
  await schritt('navigation gesperrt', async () => {
    const vorher = wc.getURL();
    await wc.executeJavaScript("location.href = 'https://example.org/boese'; true");
    await bis(wc, () => test.extern.includes('https://example.org/boese'), 5);
    await wc.executeJavaScript("window.open('https://example.org/fenster'); true");
    await wc.executeJavaScript("document.getElementById('extern').click(); true", true);
    await wc.executeJavaScript("location.href = 'file:///etc/passwd'; true");
    await bis(
      wc,
      () =>
        test.extern.includes('https://example.org/fenster') &&
        test.extern.includes('https://example.org/link'),
      5,
    );
    await warten(800);
    if (wc.getURL() !== vorher) throw new Error(`navigiert nach ${wc.getURL()}`);
    if (test.extern.some((u) => !u.startsWith('https://example.org/')))
      throw new Error(test.extern.join(', '));
    return `Standardbrowser: ${test.extern.join(', ')}; file: verworfen`;
  });
  await schritt('eigener link im selben fenster', async () => {
    await wc.executeJavaScript("document.getElementById('intern').click(); true", true);
    await bis(wc, () => new URL(wc.getURL()).pathname === '/invite/abc', 10);
    return wc.getURL();
  });
  await schritt('deep link ohne hoerer', async () => {
    await bis(wc, "!!window.disslxtDesktop && document.readyState === 'complete'", 10);
    deepLinkOeffnen('disslxt://me');
    await bis(wc, () => new URL(wc.getURL()).pathname === '/me', 10);
    return `Brücke navigiert selbst: ${wc.getURL()}`;
  });
  return r;
}

module.exports = { laufen };
