// Live-Demo von disslxt (disslxt-info.slxt.org/demo/): erstes Modul der App im Demo-Build (sites/demo/bauen.sh
// setzt `import './__demo__/boot'` an den Anfang von frontend/src/main.tsx). Läuft also, bevor irgendein Teil der
// App etwas lädt, und ersetzt alles, was den Browser verlassen oder Geräte anfassen würde:
//   • fetch / XMLHttpRequest / WebSocket → Demo-Server in diesem Tab (netz.ts, server.ts)
//   • Service Worker, Push, Benachrichtigungen → nicht vorhanden (die App zeigt dann „nicht unterstützt“)
//   • Mikrofon, Kamera, Bildschirm, WebRTC → nicht vorhanden (Sprachkanäle nur zum Ansehen)
//   • Spracherkennung (schickt im Chrome Ton an Google) → nicht vorhanden; Vorlesen nur mit Stimmen des Geräts
// Die CSP der Demo (sites/deploy/produktseite.conf) verbietet zusätzlich jede Verbindung (connect-src 'none').
import './demo.css';
import { apiLinksAbfangen, bandEinfuegen, hinweis } from './band';
import { lebenStarten } from './leben';
import { netzInstallieren } from './netz';
import { DemoServer } from './server';

function entfernen(ziel: object, name: string): void {
  try {
    // Web-IDL-Eigenschaften liegen auf dem Prototyp und sind konfigurierbar
    let o: object | null = ziel;
    while (o && !Object.prototype.hasOwnProperty.call(o, name))
      o = Object.getPrototypeOf(o) as object | null;
    if (o) delete (o as Record<string, unknown>)[name];
  } catch {
    // dann eben nicht – die CSP und die Permissions-Policy der Demo sperren es trotzdem
  }
}

function geraeteSperren(): void {
  const w = window as unknown as Record<string, unknown>;
  entfernen(navigator, 'serviceWorker');
  for (const name of [
    'PushManager',
    'Notification',
    'SpeechRecognition',
    'webkitSpeechRecognition',
    'RTCPeerConnection',
    'webkitRTCPeerConnection',
  ]) {
    try {
      delete w[name];
    } catch {
      // egal
    }
    if (name in window) w[name] = undefined;
  }
  if (navigator.mediaDevices) {
    entfernen(navigator.mediaDevices, 'getUserMedia');
    entfernen(navigator.mediaDevices, 'getDisplayMedia');
  }
  // Vorlesen: nur Stimmen, die auf dem Gerät laufen (manche Browser-Stimmen schicken Text an den Hersteller)
  const tts = window.speechSynthesis;
  if (tts) {
    const alle = tts.getVoices.bind(tts);
    tts.getVoices = () => alle().filter((v) => v.localService);
  }
}

const server = new DemoServer();
server.hinweis = hinweis;
netzInstallieren(server);
geraeteSperren();
lebenStarten(server);
bandEinfuegen();
apiLinksAbfangen();

// Pfade wie /demo/index.html → /demo/ (sonst kennt der Router die Seite nicht)
if (/\/index\.html$/.test(location.pathname)) {
  history.replaceState(
    null,
    '',
    location.pathname.replace(/index\.html$/, '') + location.search + location.hash,
  );
}
