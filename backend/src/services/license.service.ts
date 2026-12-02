import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { dirname } from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import type { LicenseStatusDto } from '@disslxt/shared';
import type { Config } from '../config.js';

/*
 * Lizenzprüfung für selbst installierte disslxt-Server (Installer: github.com/slxt47/disslxt-server,
 * Elastic License 2.0).
 *
 * Nur aktiv, wenn DISSLXT_LIZENZ gesetzt ist (schreibt der Installer in app.env). Ohne die Variable –
 * wie auf disslxt.slxt.org und in der Entwicklung – passiert hier nichts: kein Timer, keine
 * Verbindung nach außen.
 *
 * Einmal am Tag: POST https://lizenz.slxt.dev/api/v1/pruefen mit genau vier Feldern
 *   { schluessel, produkt: "disslxt", server: anonyme Kennung, version }
 * Die Kennung ist sha256("disslxt:" + /etc/machine-id)[:32] – dieselbe Formel wie im Installer
 * (lizenz.py), der /etc/machine-id nur lesbar in den Container einbindet. Aus ihr lässt sich die
 * machine-id nicht zurückrechnen. Keine Konten, Nachrichten, Nutzerzahlen, IP-Adressen von Nutzern
 * oder sonstige Nutzungsdaten.
 *
 * Das Ergebnis steht im Admin-Bereich. Es sperrt NIE etwas: nach Ablauf läuft disslxt weiter, nur
 * `disslxt update` (Installer) ist dann gesperrt. Ist der Lizenzserver nicht erreichbar, gilt das
 * letzte gute Ergebnis noch GRACE_DAYS lang (Anzeige „nicht erreichbar“); neuer Versuch nach einer
 * Stunde.
 */

export const LICENSE_PRODUCT = 'disslxt';
export const LICENSE_REQUEST_URL = 'https://lizenz.slxt.dev/?produkt=disslxt';
const DAY_MS = 86_400_000;
/** Nach einem Netzfehler. */
const RETRY_MS = 3_600_000;
const GRACE_DAYS = 14;
/** Ab so wenigen Resttagen zeigt der Admin-Bereich einen Hinweis. */
const WARN_DAYS = 30;
/** „Jetzt prüfen“ im Admin-Bereich höchstens einmal je Minute. */
const MANUAL_PAUSE_MS = 60_000;
/** Erste Prüfung kurz nach dem Start (Netz, DNS), danach alle zehn Minuten nachsehen, ob fällig. */
const FIRST_CHECK_MS = 30_000;
const LOOP_MS = 600_000;
const TIMEOUT_MS = 15_000;

/** Gespeichertes Ergebnis (UPLOAD_DIR/system/lizenz.json, 0600). Zeiten in ms, `until` in Sekunden
 *  wie vom Lizenzserver. */
interface State {
  key: string;
  valid?: boolean;
  reason?: string;
  name?: string;
  until?: number | null;
  maxServers?: number | null;
  message?: string;
  messageEn?: string;
  checkedAt?: number;
  attemptAt?: number;
  networkError?: boolean;
}

export interface LicenseServiceOptions {
  fetchFn?: typeof fetch;
  now?: () => number;
  /** Kandidaten für die machine-id (Tests); Vorgabe: konfigurierte Datei, /etc/machine-id, dbus. */
  machineIdFiles?: string[];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) ? v : null;
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

/** Gekürzt für Anzeige und Protokolle: DX-AB…CDEFG. */
export function maskKey(key: string): string {
  return key.length > 13 ? `${key.slice(0, 8)}…${key.slice(-5)}` : key;
}

/** Anonyme Server-Kennung – gleiche Formel wie lizenz.py im Installer. */
export function serverId(machineIdFiles: string[]): string {
  for (const file of machineIdFiles) {
    try {
      const id = readFileSync(file, 'utf8').trim();
      if (id)
        return createHash('sha256').update(`${LICENSE_PRODUCT}:${id}`).digest('hex').slice(0, 32);
    } catch {
      // nächste Datei
    }
  }
  return createHash('sha256').update(`${LICENSE_PRODUCT}:${hostname()}`).digest('hex').slice(0, 32);
}

export class LicenseService {
  private state: State | null = null;
  private loaded = false;
  private running: Promise<LicenseStatusDto> | null = null;
  private lastManual = 0;
  private timers: NodeJS.Timeout[] = [];
  private readonly fetchFn: typeof fetch;
  private readonly now: () => number;
  private readonly machineIdFiles: string[];

  constructor(
    private readonly config: Config['license'],
    private readonly version: string,
    private readonly log?: FastifyBaseLogger,
    opts: LicenseServiceOptions = {},
  ) {
    this.fetchFn = opts.fetchFn ?? fetch;
    this.now = opts.now ?? Date.now;
    this.machineIdFiles = opts.machineIdFiles ?? [
      ...(config?.machineIdFile ? [config.machineIdFile] : []),
      '/etc/machine-id',
      '/var/lib/dbus/machine-id',
    ];
  }

  get active(): boolean {
    return this.config !== null;
  }

  /** Hintergrund-Prüfung – nur mit DISSLXT_LIZENZ, sonst gar nichts. */
  start(): void {
    if (!this.config || this.timers.length) return;
    const tick = () => {
      this.checkIfDue().catch((err: unknown) =>
        this.log?.error(
          { err: err instanceof Error ? err.name : 'unknown' },
          'license check failed',
        ),
      );
    };
    const first = setTimeout(tick, FIRST_CHECK_MS);
    const loop = setInterval(tick, LOOP_MS);
    first.unref();
    loop.unref();
    this.timers = [first, loop];
  }

  stop(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  async status(): Promise<LicenseStatusDto> {
    await this.load();
    return this.compute(this.now());
  }

  async isDue(): Promise<boolean> {
    if (!this.config) return false;
    await this.load();
    const s = this.state;
    const now = this.now();
    if (!s || s.key !== this.config.key) return true;
    if (s.networkError) return now - (s.attemptAt ?? 0) >= RETRY_MS;
    return now - (s.checkedAt ?? 0) >= DAY_MS;
  }

  async checkIfDue(): Promise<void> {
    if (await this.isDue()) await this.check();
  }

  /** „Jetzt prüfen“ aus dem Admin-Bereich; null, wenn es gerade erst versucht wurde. */
  async checkByHand(): Promise<LicenseStatusDto | null> {
    if (!this.config) return this.status();
    if (this.now() - this.lastManual < MANUAL_PAUSE_MS) return null;
    this.lastManual = this.now();
    return this.check();
  }

  /** Eingetragenen Schlüssel jetzt prüfen und das Ergebnis speichern. */
  check(): Promise<LicenseStatusDto> {
    this.running ??= this.runCheck().finally(() => (this.running = null));
    return this.running;
  }

  private async runCheck(): Promise<LicenseStatusDto> {
    const cfg = this.config;
    if (!cfg) return this.status();
    await this.load();
    const previous = this.state?.key === cfg.key ? this.state : null;
    const t = this.now();
    const answer = await this.request(cfg.key, cfg.url);
    if (!answer) {
      this.state = {
        ...(previous ?? { key: cfg.key }),
        key: cfg.key,
        attemptAt: t,
        networkError: true,
      };
      this.log?.warn('license server not reachable');
    } else {
      this.state = {
        key: cfg.key,
        valid: answer.gueltig === true,
        reason: text(answer.grund, 40),
        name: text(answer.name, 200),
        until: int(answer.bis),
        maxServers: int(answer.max_server),
        message: text(answer.meldung, 300),
        messageEn: text(answer.message, 300),
        checkedAt: t,
        attemptAt: t,
        networkError: false,
      };
      // Nie den Schlüssel protokollieren, nur das Ergebnis.
      if (this.state.valid) this.log?.info('license valid');
      else
        this.log?.warn({ reason: this.state.reason }, 'license not valid (disslxt keeps running)');
    }
    await this.save();
    return this.compute(this.now());
  }

  /** Antwort des Lizenzservers oder null (nicht erreichbar, keine JSON-Antwort, zu viele Anfragen). */
  private async request(key: string, url: string): Promise<Record<string, unknown> | null> {
    const body = {
      schluessel: key,
      produkt: LICENSE_PRODUCT,
      server: serverId(this.machineIdFiles),
      version: this.version,
    };
    try {
      const res = await this.fetchFn(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': `disslxt/${this.version}` },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      let data: unknown;
      try {
        data = await res.json();
      } catch {
        return null;
      }
      if (!isRecord(data) || data.grund === 'zu_viele_anfragen') return null;
      return data;
    } catch {
      return null; // Netz, DNS, TLS, Zeitüberschreitung
    }
  }

  private compute(now: number): LicenseStatusDto {
    const empty = {
      key: null,
      name: null,
      validUntil: null,
      daysLeft: null,
      checkedAt: null,
      unreachable: false,
      message: null,
      messageEn: null,
      requestUrl: LICENSE_REQUEST_URL,
      version: this.version,
    };
    const cfg = this.config;
    if (!cfg) return { ...empty, active: false, valid: false, reason: 'inactive', warn: false };
    const s = this.state;
    const key = maskKey(cfg.key);
    if (!s || s.key !== cfg.key || !s.checkedAt) {
      const network = s?.key === cfg.key && !!s.networkError;
      return {
        ...empty,
        key,
        active: true,
        valid: false,
        reason: network ? 'network' : 'pending',
        unreachable: network,
        warn: network,
      };
    }
    let valid = !!s.valid;
    let reason = s.reason || 'unbekannt';
    const untilMs = s.until ? s.until * 1000 : null;
    if (valid && untilMs !== null && untilMs < now) {
      valid = false;
      reason = 'abgelaufen';
    }
    if (valid && s.checkedAt < now - GRACE_DAYS * DAY_MS) {
      valid = false;
      reason = 'network';
    }
    const daysLeft = untilMs === null ? null : Math.max(0, Math.floor((untilMs - now) / DAY_MS));
    const unreachable = !!s.networkError;
    return {
      ...empty,
      active: true,
      key,
      valid,
      reason: valid ? 'ok' : reason,
      name: s.name || null,
      validUntil: untilMs === null ? null : new Date(untilMs).toISOString(),
      daysLeft,
      checkedAt: new Date(s.checkedAt).toISOString(),
      unreachable,
      message: valid ? null : s.message || null,
      messageEn: valid ? null : s.messageEn || null,
      warn: !valid || unreachable || (daysLeft !== null && daysLeft <= WARN_DAYS),
    };
  }

  private async load(): Promise<void> {
    if (this.loaded || !this.config) return;
    this.loaded = true;
    try {
      const data: unknown = JSON.parse(await readFile(this.config.stateFile, 'utf8'));
      if (isRecord(data) && typeof data.key === 'string') this.state = data as unknown as State;
    } catch {
      this.state = null; // noch nie geprüft oder Datei kaputt: neu prüfen
    }
  }

  private async save(): Promise<void> {
    const file = this.config?.stateFile;
    if (!file || !this.state) return;
    try {
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      const tmp = `${file}.tmp`;
      await writeFile(tmp, JSON.stringify(this.state), { mode: 0o600 });
      await chmod(tmp, 0o600);
      await rename(tmp, file);
    } catch (err) {
      // Nicht schlimm: das Ergebnis bleibt im Speicher, nach einem Neustart wird neu geprüft.
      this.log?.warn(
        { err: err instanceof Error ? err.name : 'unknown' },
        'license state not saved',
      );
    }
  }
}
