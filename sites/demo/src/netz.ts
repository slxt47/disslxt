// Live-Demo: ersetzt fetch, XMLHttpRequest und WebSocket durch Attrappen, die nur mit dem Demo-Server in
// diesem Tab reden (server.ts). Alles andere wird abgewiesen – zusätzlich verbietet die CSP der Demo jede
// Verbindung (connect-src 'none'). Der echte API-Client der App (frontend/src/api/client.ts) und der echte
// WebSocket-Client (frontend/src/realtime/socket.ts) laufen dabei unverändert.
import type { WsClientMessage, WsServerMessage } from '@disslxt/shared';
import type { Antwort, DemoServer } from './server';

const KEIN_NETZ = 'Demo: keine Verbindung nach außen';

/** Kurze, schwankende Wartezeit wie bei einem echten Server. */
const latenz = () => 60 + Math.random() * 140;
const warte = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function apiPfad(eingabe: string): string | null {
  let url: URL;
  try {
    url = new URL(eingabe, location.href);
  } catch {
    return null;
  }
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return null;
  return url.pathname + url.search;
}

async function koerper(init: RequestInit | undefined): Promise<unknown> {
  const b = init?.body;
  if (b == null) return undefined;
  if (b instanceof Blob) return b;
  if (typeof b === 'string') {
    try {
      return JSON.parse(b);
    } catch {
      return b;
    }
  }
  return undefined;
}

function antwortText(a: Antwort): string {
  return a.body === undefined ? '' : JSON.stringify(a.body);
}

// -------------------------------------------------------------------------------- WebSocket
interface Steckdose {
  kanal: string | null;
  geben(msg: WsServerMessage): void;
}

export function netzInstallieren(server: DemoServer): void {
  const offen = new Set<Steckdose>();

  server.aufEreignis((ziel, msg) => {
    for (const s of offen) {
      if ('alle' in ziel || s.kanal === ziel.kanal) s.geben(msg);
    }
  });

  // ---- fetch
  const fetchAttrappe = async (
    eingabe: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const roh = eingabe instanceof Request ? eingabe.url : String(eingabe);
    const pfad = apiPfad(roh);
    if (!pfad) throw new TypeError(KEIN_NETZ);
    const methode = (
      init?.method ?? (eingabe instanceof Request ? eingabe.method : 'GET')
    ).toUpperCase();
    const body = await koerper(init);
    await warte(latenz());
    const a = server.anfrage(methode, pfad, body);
    return new Response(a.status === 204 ? null : antwortText(a), {
      status: a.status,
      headers: { 'content-type': 'application/json' },
    });
  };
  window.fetch = fetchAttrappe as typeof window.fetch;

  // ---- XMLHttpRequest (Datei-Upload mit Fortschritt)
  class XhrAttrappe {
    readyState = 0;
    status = 0;
    responseText = '';
    withCredentials = false;
    upload: { onprogress: ((ev: ProgressEvent) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    private methode = 'GET';
    private url = '';
    private abgebrochen = false;
    open(methode: string, url: string) {
      this.methode = methode.toUpperCase();
      this.url = url;
      this.readyState = 1;
    }
    setRequestHeader() {}
    abort() {
      this.abgebrochen = true;
      this.onabort?.();
    }
    send(body?: Document | XMLHttpRequestBodyInit | null) {
      const pfad = apiPfad(this.url);
      if (!pfad) {
        setTimeout(() => this.onerror?.(), 0);
        return;
      }
      const gesamt = body instanceof Blob ? body.size : 1;
      // Fortschritt in ein paar Schritten (die Datei bleibt im Browser, „hochgeladen“ wird nichts)
      const schritte = 6;
      let i = 0;
      const tick = () => {
        if (this.abgebrochen) return;
        i += 1;
        this.upload.onprogress?.(
          new ProgressEvent('progress', {
            lengthComputable: true,
            loaded: (gesamt * i) / schritte,
            total: gesamt,
          }),
        );
        if (i < schritte) {
          setTimeout(tick, 90);
          return;
        }
        const a = server.anfrage(this.methode, pfad, body instanceof Blob ? body : undefined);
        this.status = a.status;
        this.responseText = antwortText(a);
        this.readyState = 4;
        this.onload?.();
      };
      setTimeout(tick, 90);
    }
  }
  window.XMLHttpRequest = XhrAttrappe as unknown as typeof XMLHttpRequest;

  // ---- WebSocket (nur /ws dieser Seite)
  class WebSocketAttrappe implements Steckdose {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;
    readyState = 0;
    kanal: string | null = null;
    onopen: ((ev: Event) => void) | null = null;
    onclose: ((ev: CloseEvent) => void) | null = null;
    onmessage: ((ev: MessageEvent) => void) | null = null;
    onerror: ((ev: Event) => void) | null = null;

    constructor(url: string | URL) {
      const u = new URL(String(url), location.href);
      if (u.host !== location.host || u.pathname !== '/ws')
        throw new DOMException(KEIN_NETZ, 'SecurityError');
      setTimeout(() => {
        if (this.readyState !== 0) return;
        if (!server.z.angemeldet) {
          this.schliessen(4401);
          return;
        }
        this.readyState = 1;
        offen.add(this);
        this.onopen?.(new Event('open'));
        this.geben({ type: 'ready', data: { userId: server.z.ich } });
      }, 120);
    }
    geben(msg: WsServerMessage) {
      if (this.readyState !== 1) return;
      // Wie übers Netz: nie synchron im selben Aufruf
      setTimeout(() => {
        if (this.readyState === 1)
          this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(msg) }));
      }, 0);
    }
    send(daten: string) {
      if (this.readyState !== 1) return;
      let msg: WsClientMessage;
      try {
        msg = JSON.parse(daten) as WsClientMessage;
      } catch {
        return;
      }
      if (msg.type === 'ping') this.geben({ type: 'pong' });
      else if (msg.type === 'subscribe') {
        this.kanal = msg.data.channelId;
        this.geben({ type: 'subscribed', data: { channelId: msg.data.channelId } });
      } else if (msg.type === 'unsubscribe') {
        if (this.kanal === msg.data.channelId) this.kanal = null;
        this.geben({ type: 'unsubscribed', data: { channelId: msg.data.channelId } });
      }
      // typing, visibility, voice.*: in der Demo ohne Wirkung
    }
    close(code = 1000) {
      this.schliessen(code);
    }
    private schliessen(code: number) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      offen.delete(this);
      setTimeout(() => this.onclose?.(new CloseEvent('close', { code, wasClean: true })), 0);
    }
  }
  window.WebSocket = WebSocketAttrappe as unknown as typeof WebSocket;

  // ---- alles andere, was Verbindungen aufbauen könnte
  const nein = () => {
    throw new DOMException(KEIN_NETZ, 'SecurityError');
  };
  window.EventSource = function () {
    nein();
  } as unknown as typeof EventSource;
  navigator.sendBeacon = () => false;
}
