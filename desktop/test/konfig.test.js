/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS (node:test) */
// Prüft Einstellungen, Deep Links, Navigations-Erlaubnis, Ungelesene aus dem Titel, Benachrichtigungen der Brücke und
// den Linux-Autostart-Eintrag der Desktop-App (ohne Electron).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const k = require('../src/konfig');

const H = 'https://disslxt.slxt.org';

test('Adresse: https oder lokales http, sonst nichts', () => {
  assert.equal(k.adressePruefen('https://disslxt.slxt.org/'), H);
  assert.equal(
    k.adressePruefen('https://chat.example.org:8443/x'),
    'https://chat.example.org:8443',
  );
  assert.equal(k.adressePruefen('http://127.0.0.1:8091/'), 'http://127.0.0.1:8091');
  assert.equal(k.adressePruefen('http://localhost:5173'), 'http://localhost:5173');
  for (const nein of [
    'http://disslxt.slxt.org',
    'http://192.168.1.5:8091',
    'https://nutzer:pw@disslxt.slxt.org',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'kein url',
  ]) {
    assert.equal(k.adressePruefen(nein), null, nein);
  }
});

test('Einstellungen: Vorgaben, Datei, Umgebung; ungültiges fällt auf Vorgabe zurück', () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'disslxt-desktop-'));
  const datei = path.join(ordner, 'einstellungen.json');
  try {
    let c = k.konfigLaden(ordner, {});
    assert.equal(c.herkunft, H);
    assert.equal(c.adresse, H + '/');
    assert.equal(c.automatischAktualisieren, true);
    assert.equal(c.autostart, false);
    assert.equal(c.datei, datei);
    fs.writeFileSync(
      datei,
      JSON.stringify({ adresse: 'https://chat.example.org/start', autostart: true }),
    );
    c = k.konfigLaden(ordner, {});
    assert.equal(c.herkunft, 'https://chat.example.org');
    assert.equal(c.adresse, 'https://chat.example.org/start');
    assert.equal(c.autostart, true);
    c = k.konfigLaden(ordner, { DISSLXT_ADRESSE: 'http://127.0.0.1:8254/' });
    assert.equal(c.herkunft, 'http://127.0.0.1:8254');
    c = k.konfigLaden(ordner, { DISSLXT_ADRESSE: 'http://boese.example' });
    assert.equal(c.herkunft, H);
    for (const [wert, erwartet] of [
      [false, false],
      [true, true],
      ['ja', false],
      [1, false],
      [null, false],
    ]) {
      fs.writeFileSync(datei, JSON.stringify({ autostart: wert }));
      assert.equal(k.konfigLaden(ordner, {}).autostart, erwartet, String(wert));
    }
    for (const kein of ['{kaputt', '42', '[]', '"text"', 'null']) {
      fs.writeFileSync(datei, kein);
      const d = k.konfigLaden(ordner, {});
      assert.equal(d.herkunft, H, kein);
      assert.equal(d.automatischAktualisieren, true, kein);
    }
  } finally {
    fs.rmSync(ordner, { recursive: true, force: true });
  }
});

test('Einstellungen schreiben: nur bekannte Schlüssel, Rest bleibt, kaputte Datei bleibt unberührt', () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'disslxt-desktop-'));
  const datei = path.join(ordner, 'einstellungen.json');
  try {
    fs.writeFileSync(
      datei,
      JSON.stringify({ adresse: 'https://chat.example.org', eigenes: { a: 1 } }),
    );
    k.einstellungSetzen(datei, 'automatischAktualisieren', false);
    k.einstellungSetzen(datei, 'autostart', true);
    assert.deepEqual(JSON.parse(fs.readFileSync(datei, 'utf8')), {
      adresse: 'https://chat.example.org',
      eigenes: { a: 1 },
      automatischAktualisieren: false,
      autostart: true,
    });
    const c = k.konfigLaden(ordner, {});
    assert.equal(c.automatischAktualisieren, false);
    assert.equal(c.autostart, true);
    assert.throws(() => k.einstellungSetzen(datei, 'autostart', 'ja'));
    assert.throws(() => k.einstellungSetzen(datei, 'adresse', 'https://evil.example'));
    assert.throws(() => k.einstellungSetzen(datei, '__proto__', true));
    fs.writeFileSync(datei, '{kaputt');
    assert.throws(() => k.einstellungSetzen(datei, 'autostart', true), /von Hand/);
    assert.equal(fs.readFileSync(datei, 'utf8'), '{kaputt');
    fs.rmSync(datei);
    k.einstellungSetzen(datei, 'autostart', false);
    assert.deepEqual(JSON.parse(fs.readFileSync(datei, 'utf8')), { autostart: false });
    assert.deepEqual(fs.readdirSync(ordner), ['einstellungen.json']); // keine Reste (.tmp)
  } finally {
    fs.rmSync(ordner, { recursive: true, force: true });
  }
});

test('Deep Links: nur bekannte Seiten der Web-App', () => {
  const ok = {
    'disslxt://invite/AbC-123': '/invite/AbC-123',
    'disslxt://invite/AbC-123/': '/invite/AbC-123',
    'DISSLXT://invite/x?quelle=mail#oben': '/invite/x',
    'disslxt:/invite/x': '/invite/x',
    'disslxt://guilds/1b0c8f6e-2f0a-4d7e-9f1a-0c3e5b7d9a11':
      '/guilds/1b0c8f6e-2f0a-4d7e-9f1a-0c3e5b7d9a11',
    'disslxt://guilds/g1/channels/c1': '/guilds/g1/channels/c1',
    'disslxt://me': '/me',
    'disslxt://me/dm1': '/me/dm1',
    'disslxt://': '/',
    'disslxt:': '/',
  };
  for (const [url, pfad] of Object.entries(ok)) assert.equal(k.pfadAusDeepLink(url), pfad, url);
  for (const nein of [
    'disslxt://evil.example/x',
    'disslxt://guilds/../../etc',
    'disslxt://guilds/g1/channels',
    'disslxt://invite/a%2Fb',
    'disslxt://invite/' + 'a'.repeat(65),
    'disslxt://login',
    'disslxt://settings/../admin',
    'disslxt:////evil.example',
    'https://disslxt.slxt.org/invite/x',
    'javascript:alert(1)',
    42,
    null,
  ]) {
    assert.equal(k.pfadAusDeepLink(nein), null, String(nein));
  }
  assert.equal(k.zielAdresse(H, '/invite/x'), 'https://disslxt.slxt.org/invite/x');
  assert.equal(k.zielAdresse('http://127.0.0.1:8254', '/me'), 'http://127.0.0.1:8254/me');
});

test('Navigation nur innerhalb der eingestellten Herkunft', () => {
  assert.ok(k.erlaubteNavigation('https://disslxt.slxt.org/guilds/x', H));
  assert.ok(!k.erlaubteNavigation('https://disslxt.slxt.org.evil.example/', H));
  assert.ok(!k.erlaubteNavigation('http://disslxt.slxt.org/', H));
  assert.ok(!k.erlaubteNavigation('https://disslxt-hilfe.slxt.org/', H));
  assert.ok(!k.erlaubteNavigation('file:///etc/passwd', H));
  assert.ok(!k.erlaubteNavigation('nichts', H));
});

test('Ungelesene aus dem Seitentitel', () => {
  assert.equal(k.ungelesenAusTitel('(3) disslxt'), 3);
  assert.equal(k.ungelesenAusTitel('(99+) disslxt'), 99);
  assert.equal(k.ungelesenAusTitel('(0) disslxt'), 0);
  for (const kein of [
    'disslxt',
    '(3)disslxt',
    'Kanal (3) – disslxt',
    '(abc) disslxt',
    '(123456) x',
    '',
    null,
    3,
  ]) {
    assert.equal(k.ungelesenAusTitel(kein), 0, String(kein));
  }
});

test('Benachrichtigung der Brücke: prüfen und kürzen', () => {
  assert.deepEqual(
    k.benachrichtigungPruefen(
      {
        titel: '  #allgemein\n',
        text: 'Anna:\nHallo\u0007 Welt',
        pfad: '/guilds/g/channels/c',
        kennung: 'kanal:c',
      },
      H,
    ),
    {
      titel: '#allgemein',
      text: 'Anna: Hallo Welt',
      pfad: '/guilds/g/channels/c',
      kennung: 'kanal:c',
    },
  );
  assert.deepEqual(k.benachrichtigungPruefen({ titel: 'x' }, H), {
    titel: 'x',
    text: '',
    pfad: null,
    kennung: null,
  });
  const lang = k.benachrichtigungPruefen({ titel: 't'.repeat(500), text: 'x'.repeat(5000) }, H);
  assert.equal(lang.titel.length, 120);
  assert.equal(lang.text.length, 500);
  assert.equal(k.benachrichtigungPruefen({ titel: 'x', kennung: 'böse kennung' }, H).kennung, null);
  assert.equal(k.benachrichtigungPruefen({ titel: '‮abc' }, H).titel, 'abc'); // keine Richtungs-Tricks
  for (const nein of [
    null,
    'text',
    [],
    {},
    { titel: '' },
    { titel: '   ' },
    { titel: 42 },
    { titel: 'x', pfad: '//evil.example/x' },
    { titel: 'x', pfad: '/\\evil.example' },
    { titel: 'x', pfad: 'https://evil.example/' },
    { titel: 'x', pfad: 'guilds/x' },
    { titel: 'x', pfad: '/a\nb' },
    { titel: 'x', pfad: 42 },
  ]) {
    assert.equal(k.benachrichtigungPruefen(nein, H), null, JSON.stringify(nein));
  }
  assert.equal(k.pfadPruefen('/me?x=1#y', H), '/me?x=1#y');
  assert.equal(k.pfadPruefen('/a/../b', H), '/b');
});

test('Linux-Autostart: Eintrag nur für unverfängliche absolute Pfade', () => {
  const e = k.autostartEintrag('/home/anna/Apps/disslxt 1.0.0.AppImage');
  assert.match(e, /^\[Desktop Entry\]\n/);
  assert.match(e, /\nExec="\/home\/anna\/Apps\/disslxt 1\.0\.0\.AppImage" --versteckt\n/);
  assert.match(e, /\nType=Application\n/);
  for (const nein of [
    'disslxt',
    '/a/"b',
    '/a/$HOME',
    '/a/`x`',
    '/a\\b',
    '/a/%u',
    '/a\nb',
    '',
    null,
  ]) {
    assert.equal(k.autostartEintrag(nein), null, String(nein));
  }
});
