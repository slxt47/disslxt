// disslxt – Live-Demo (disslxt-info.slxt.org/demo/): läuft als ERSTES Skript im <head>, vor allem anderen.
// Ersetzt im Demo-Build das theme-init.js der App.
//
// 1. localStorage und sessionStorage werden durch einen Speicher im Arbeitsspeicher ersetzt: Was die App
//    sich merkt (Einstellungen, Entwürfe …), bleibt nur in diesem Tab und ist beim Neuladen weg. In den
//    echten Browser-Speicher schreibt die Demo nie.
// 2. Hell/Dunkel kommt von der Produktseite (localStorage „modus“, nur gelesen) – Standard dunkel.
// Die eigentliche Fake-Schicht (Server, WebSocket, Geräte) installiert boot.ts als erstes Modul der App.
(function () {
  'use strict';
  var modus = 'dunkel';
  try {
    if (window.localStorage.getItem('modus') === 'hell') modus = 'hell';
  } catch {
    // Speicher gesperrt: bleibt dunkel.
  }
  try {
    var q = new URLSearchParams(window.location.search).get('modus');
    if (q === 'hell' || q === 'dunkel') modus = q;
  } catch {
    // egal
  }

  function speicher(start) {
    var daten = Object.create(null);
    Object.keys(start || {}).forEach(function (k) {
      daten[k] = String(start[k]);
    });
    var s = {
      getItem: function (k) {
        k = String(k);
        return k in daten ? daten[k] : null;
      },
      setItem: function (k, v) {
        daten[String(k)] = String(v);
      },
      removeItem: function (k) {
        delete daten[String(k)];
      },
      clear: function () {
        Object.keys(daten).forEach(function (k) {
          delete daten[k];
        });
      },
      key: function (i) {
        var keys = Object.keys(daten);
        return i >= 0 && i < keys.length ? keys[i] : null;
      },
    };
    Object.defineProperty(s, 'length', {
      configurable: true, // Proxy-Regel: ownKeys darf nur konfigurierbare Eigenschaften weglassen
      get: function () {
        return Object.keys(daten).length;
      },
    });
    // Object.keys(localStorage) (Entwürfe löschen) soll die Schlüssel liefern, nicht die Methoden.
    return new Proxy(s, {
      ownKeys: function () {
        return Object.keys(daten);
      },
      getOwnPropertyDescriptor: function (_t, k) {
        if (typeof k === 'string' && k in daten) {
          return { value: daten[k], enumerable: true, configurable: true, writable: true };
        }
        return undefined;
      },
      get: function (t, k) {
        if (k in t) return t[k];
        return typeof k === 'string' && k in daten ? daten[k] : undefined;
      },
    });
  }

  var prefs = {
    theme: modus === 'hell' ? 'light' : 'dark',
    installHintDismissed: true,
  };
  var lokal = speicher({ 'disslxt:prefs': JSON.stringify(prefs), modus: modus });
  var sitzung = speicher({});
  try {
    Object.defineProperty(window, 'localStorage', { value: lokal, configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: sitzung, configurable: true });
  } catch {
    // Sehr alter Browser: dann gilt die CSP – gespeichert wird trotzdem nichts auf dem Server.
  }

  var root = document.documentElement;
  root.dataset.theme = modus === 'hell' ? 'light' : 'dark';
  var metas = document.querySelectorAll('meta[name="theme-color"]');
  for (var i = 0; i < metas.length; i++) {
    metas[i].content = modus === 'hell' ? '#dfe5ff' : '#04050d';
  }
})();
