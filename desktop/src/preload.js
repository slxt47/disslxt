/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS (Sandbox-Preload) */
/* global window */
// Preload-Brücke (Sandbox, contextIsolation): die Seite bekommt genau window.disslxtDesktop mit
//   desktop: true, version: "X.Y.Z",
//   benachrichtigen({ titel, text, pfad, kennung })  native Benachrichtigung; Klick holt das Fenster nach vorn und
//                                                    öffnet `pfad` (gleiche Herkunft); gleiche `kennung` ersetzt
//   beiOeffnen(fn) → abmelden()                      fn(pfad) bei Klick auf eine Benachrichtigung oder einen
//                                                    disslxt://-Link; ohne Hörer navigiert die Brücke selbst
// Keine Node-/IPC-Objekte nach außen; geprüft wird im Hauptprozess (konfig.js: benachrichtigungPruefen).
// Außerdem nimmt die Brücke der Seite, was Electron nur vortäuscht (OHNE_API) – die Web-App erkennt das wie in einem
// Browser ohne diese Funktion und blendet sie selbst aus.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const hoerer = new Set();
const PFAD_RE = /^\/(?![/\\])[^\s\\]{0,299}$/;
const VERSION_ARG = '--disslxt-desktop-version=';
const version = (process.argv.find((a) => a.startsWith(VERSION_ARG)) || '').slice(
  VERSION_ARG.length,
);

ipcRenderer.on('disslxt:oeffnen', (_e, pfad) => {
  if (typeof pfad !== 'string' || !PFAD_RE.test(pfad)) return;
  if (hoerer.size === 0) {
    window.location.assign(pfad); // Web-App ohne Hörer: normal laden
    return;
  }
  for (const fn of hoerer) {
    try {
      fn(pfad);
    } catch {
      /* Fehler der Seite bleiben dort */
    }
  }
});

// Was in Electron nicht funktioniert, aus der Seite nehmen (vor den Skripten der Seite):
//   PushManager – kein Push-Dienst („Registration failed - push service not available“), Mitteilungen gehen über
//     benachrichtigen(); SpeechRecognition – Chromiums Spracherkennung braucht Googles Dienst mit Browser-Schlüssel;
//   PublicKeyCredential (Passkeys) unter macOS und Linux – ohne Browser-Dialog hängt navigator.credentials.get()
//     (unter Linux gesehen: keine Antwort, auch nicht nach dem timeout); Windows hat den Dialog des Systems.
const OHNE_API = ['PushManager', 'SpeechRecognition', 'webkitSpeechRecognition'];
if (process.platform !== 'win32') OHNE_API.push('PublicKeyCredential');
try {
  contextBridge.executeInMainWorld({
    func: (namen) => {
      for (const n of namen) delete window[n];
    },
    args: [OHNE_API],
  });
} catch {
  /* ohne executeInMainWorld (ältere Electron-Version) bleibt alles, wie es ist */
}

const kurz = (w, max) => (typeof w === 'string' ? w.slice(0, max) : null);

contextBridge.exposeInMainWorld(
  'disslxtDesktop',
  Object.freeze({
    desktop: true,
    version,
    benachrichtigen(o) {
      if (!o || typeof o !== 'object') return;
      ipcRenderer.send('disslxt:benachrichtigen', {
        titel: kurz(o.titel, 200),
        text: kurz(o.text, 1000),
        pfad: kurz(o.pfad, 400),
        kennung: kurz(o.kennung, 120),
      });
    },
    beiOeffnen(fn) {
      if (typeof fn !== 'function' || hoerer.size >= 4) return () => {};
      hoerer.add(fn);
      return () => {
        hoerer.delete(fn);
      };
    },
  }),
);
