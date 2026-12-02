import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../src/config.js';
import { loadConfig } from '../src/config.js';
import { users } from '../src/db/schema.js';
import { VERSION } from '../src/lib/version.js';
import { LicenseService, maskKey, serverId } from '../src/services/license.service.js';
import {
  buildTestApp,
  closeDb,
  getDb,
  registerUser,
  req,
  resetDb,
  TEST_DATABASE_URL,
} from './helpers.js';

/*
 * Lizenzprüfung selbst installierter Server gegen einen Fake-Lizenzserver auf 127.0.0.1 (zufälliger
 * Port). Geprüft: aus ohne DISSLXT_LIZENZ (keine einzige Anfrage), gültig, abgelaufen, gesperrt,
 * Kulanz bei Netzfehlern, Rate-Limit des Lizenzservers, Fälligkeit, gespeichertes Ergebnis (0600),
 * genau vier übertragene Felder, kein Schlüssel im Protokoll, Admin-Endpunkte und /api/instance.
 */

const KEY = 'DX-AAAAA-BBBBB-CCCCC-00001';
const DAY = 86_400_000;
const MACHINE_ID = '0123456789abcdef0123456789abcdef';

interface Fake {
  url: string;
  requests: Record<string, unknown>[];
  /** Antwort je Schlüssel: 'gueltig', 'abgelaufen', 'gesperrt', 'zu_viele', 'kaputt' */
  answers: Record<string, string>;
  bis: number | null;
  server: Server;
}

let fake: Fake;
let dir: string;
let idFile: string;

function startFake(): Promise<Fake> {
  const f = { requests: [], answers: {}, bis: null } as unknown as Fake;
  f.server = createServer((rq, rs) => {
    let raw = '';
    rq.on('data', (c: Buffer) => (raw += c.toString()));
    rq.on('end', () => {
      const body = JSON.parse(raw) as Record<string, unknown>;
      f.requests.push(body);
      const what = f.answers[String(body.schluessel)];
      const send = (code: number, data: unknown) => {
        rs.writeHead(code, { 'content-type': 'application/json' });
        rs.end(JSON.stringify(data));
      };
      if (what === 'kaputt') {
        rs.writeHead(502, { 'content-type': 'text/html' });
        return rs.end('<h1>Bad Gateway</h1>');
      }
      if (what === 'zu_viele') return send(429, { gueltig: false, grund: 'zu_viele_anfragen' });
      if (what === 'gueltig') {
        return send(200, {
          gueltig: true,
          grund: 'ok',
          name: 'Test e. V.',
          bis: f.bis,
          max_server: 1,
          produkt: 'disslxt',
        });
      }
      if (what === 'abgelaufen') {
        return send(200, {
          gueltig: false,
          grund: 'abgelaufen',
          name: 'Test e. V.',
          bis: Math.floor(Date.now() / 1000) - 86400,
          meldung: 'Diese Lizenz ist am Vortag abgelaufen.',
          message: 'This license expired yesterday.',
        });
      }
      if (what === 'gesperrt') {
        return send(200, {
          gueltig: false,
          grund: 'gesperrt',
          meldung: 'Gesperrt.',
          message: 'Revoked.',
        });
      }
      return send(200, {
        gueltig: false,
        grund: 'unbekannt',
        meldung: 'Gibt es nicht.',
        message: 'Unknown.',
      });
    });
  });
  return new Promise((resolve) =>
    f.server.listen(0, '127.0.0.1', () => {
      f.url = `http://127.0.0.1:${(f.server.address() as AddressInfo).port}/api/v1/pruefen`;
      resolve(f);
    }),
  );
}

/** Logger-Attrappe: sammelt alles, was protokolliert wird. */
function fakeLog(lines: string[]): FastifyBaseLogger {
  const rec =
    (level: string) =>
    (...args: unknown[]) =>
      void lines.push(`${level} ${JSON.stringify(args)}`);
  return {
    info: rec('info'),
    warn: rec('warn'),
    error: rec('error'),
  } as unknown as FastifyBaseLogger;
}

function licenseConfig(
  over: Partial<NonNullable<Config['license']>> = {},
): NonNullable<Config['license']> {
  return {
    key: KEY,
    url: fake.url,
    machineIdFile: idFile,
    stateFile: join(dir, 'system', 'lizenz.json'),
    ...over,
  };
}

function service(
  opts: { now?: () => number; log?: FastifyBaseLogger; config?: Config['license'] } = {},
) {
  return new LicenseService(
    opts.config === undefined ? licenseConfig() : opts.config,
    '1.2.3',
    opts.log,
    {
      now: opts.now,
      machineIdFiles: [idFile],
    },
  );
}

beforeAll(async () => {
  fake = await startFake();
});
afterAll(async () => {
  await new Promise((r) => fake.server.close(r));
});
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lizenz-'));
  idFile = join(dir, 'machine-id');
  writeFileSync(idFile, `${MACHINE_ID}\n`);
  fake.requests.length = 0;
  fake.answers = { [KEY]: 'gueltig' };
  fake.bis = Math.floor(Date.now() / 1000) + 200 * 86400;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('license check (self-hosted only)', () => {
  it('without DISSLXT_LIZENZ: inactive, no timer, never a request', async () => {
    const s = service({ config: null });
    s.start();
    expect(await s.isDue()).toBe(false);
    await s.checkIfDue();
    const st = await s.check();
    s.stop();
    expect(st).toMatchObject({ active: false, valid: false, key: null, warn: false });
    expect(fake.requests).toHaveLength(0);
    expect(loadConfig({ DATABASE_URL: TEST_DATABASE_URL }).license).toBeNull();
  });

  it('valid: exactly four fields, anonymous server id, result stored 0600', async () => {
    const lines: string[] = [];
    const s = service({ log: fakeLog(lines) });
    expect(await s.status()).toMatchObject({ active: true, valid: false, reason: 'pending' });
    const st = await s.check();
    expect(st).toMatchObject({
      active: true,
      valid: true,
      reason: 'ok',
      name: 'Test e. V.',
      key: 'DX-AAAAA…00001',
      unreachable: false,
      warn: false,
      version: '1.2.3',
      requestUrl: 'https://lizenz.slxt.dev/?produkt=disslxt',
    });
    expect(st.daysLeft).toBe(199);
    expect(fake.requests).toHaveLength(1);
    const sent = fake.requests[0]!;
    expect(Object.keys(sent).sort()).toEqual(['produkt', 'schluessel', 'server', 'version']);
    const id = createHash('sha256').update(`disslxt:${MACHINE_ID}`).digest('hex').slice(0, 32);
    expect(sent).toEqual({ schluessel: KEY, produkt: 'disslxt', server: id, version: '1.2.3' });
    expect(serverId([idFile])).toBe(id);
    const file = join(dir, 'system', 'lizenz.json');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ key: KEY, valid: true });
    // Nie den vollständigen Schlüssel ins Protokoll
    expect(lines.join('\n')).not.toContain(KEY);
    expect(lines.join('\n')).not.toContain('BBBBB-CCCCC');
  });

  it('unlimited license (bis null)', async () => {
    fake.bis = null;
    const st = await service().check();
    expect(st).toMatchObject({ valid: true, validUntil: null, daysLeft: null, warn: false });
  });

  it('warns 30 days before it runs out', async () => {
    fake.bis = Math.floor(Date.now() / 1000) + 10 * 86400;
    expect(await service().check()).toMatchObject({ valid: true, daysLeft: 9, warn: true });
  });

  it('expired, revoked, unknown: reason and the license server’s message, app keeps running', async () => {
    fake.answers[KEY] = 'abgelaufen';
    const lines: string[] = [];
    const st = await service({ log: fakeLog(lines) }).check();
    expect(st).toMatchObject({
      valid: false,
      reason: 'abgelaufen',
      message: 'Diese Lizenz ist am Vortag abgelaufen.',
      messageEn: 'This license expired yesterday.',
      warn: true,
    });
    expect(lines.join('\n')).toContain('keeps running');
    fake.answers[KEY] = 'gesperrt';
    expect(await service().check()).toMatchObject({
      valid: false,
      reason: 'gesperrt',
      message: 'Gesperrt.',
    });
    const other = 'DX-ZZZZZ-ZZZZZ-ZZZZZ-ZZZZZ';
    expect(await service({ config: licenseConfig({ key: other }) }).check()).toMatchObject({
      valid: false,
      reason: 'unbekannt',
    });
  });

  it('valid on the server but past its end date locally → expired', async () => {
    let now = Date.now();
    const s = service({ now: () => now });
    fake.bis = Math.floor(now / 1000) + 2 * 86400;
    expect((await s.check()).valid).toBe(true);
    now += 3 * DAY;
    expect(await s.status()).toMatchObject({ valid: false, reason: 'abgelaufen', daysLeft: 0 });
  });

  it('license server unreachable: last good result holds for 14 days, retry after an hour', async () => {
    let now = Date.now();
    const s = service({ now: () => now });
    expect((await s.check()).valid).toBe(true);
    expect(await s.isDue()).toBe(false);
    now += DAY;
    expect(await s.isDue()).toBe(true);
    const down = service({
      now: () => now,
      config: licenseConfig({ url: 'http://127.0.0.1:9/api/v1/pruefen' }),
    });
    const st = await down.check(); // liest das gespeicherte Ergebnis, dann Netzfehler
    expect(st).toMatchObject({ valid: true, unreachable: true, warn: true, reason: 'ok' });
    expect(await down.isDue()).toBe(false);
    now += 61 * 60_000;
    expect(await down.isDue()).toBe(true);
    now += 14 * DAY;
    expect(await down.status()).toMatchObject({ valid: false, reason: 'network' });
  });

  it('never reached: status network; 429 and non-JSON answers count as unreachable', async () => {
    const down = service({ config: licenseConfig({ url: 'http://127.0.0.1:9/x' }) });
    expect(await down.check()).toMatchObject({
      valid: false,
      reason: 'network',
      unreachable: true,
    });
    fake.answers[KEY] = 'zu_viele';
    expect(await service().check()).toMatchObject({ reason: 'network', unreachable: true });
    fake.answers[KEY] = 'kaputt';
    expect(await service().check()).toMatchObject({ reason: 'network', unreachable: true });
  });

  it('the stored result survives a restart; a new key starts over', async () => {
    await service().check();
    const after = service();
    expect(await after.status()).toMatchObject({ valid: true, reason: 'ok' });
    expect(await after.isDue()).toBe(false);
    const newKey = service({ config: licenseConfig({ key: 'DX-AAAAA-BBBBB-CCCCC-00002' }) });
    expect(await newKey.status()).toMatchObject({ valid: false, reason: 'pending' });
    expect(await newKey.isDue()).toBe(true);
  });

  it('“check now” at most once a minute', async () => {
    let now = Date.now();
    const s = service({ now: () => now });
    expect(await s.checkByHand()).not.toBeNull();
    expect(await s.checkByHand()).toBeNull();
    now += 61_000;
    expect(await s.checkByHand()).not.toBeNull();
    expect(fake.requests).toHaveLength(2);
  });

  it('parallel checks share one request', async () => {
    const s = service();
    await Promise.all([s.check(), s.check(), s.check()]);
    expect(fake.requests).toHaveLength(1);
  });

  it('config: key normalised, state file in the upload volume', () => {
    const c = loadConfig({
      DATABASE_URL: TEST_DATABASE_URL,
      DISSLXT_LIZENZ: ' dx-aaaaa-bbbbb ccccc-00001 ',
      UPLOAD_DIR: '/data/uploads',
    });
    expect(c.license).toEqual({
      key: 'DX-AAAAA-BBBBBCCCCC-00001',
      url: 'https://lizenz.slxt.dev/api/v1/pruefen',
      machineIdFile: null,
      stateFile: '/data/uploads/system/lizenz.json',
    });
    expect(maskKey(KEY)).toBe('DX-AAAAA…00001');
  });
});

describe('admin endpoints and instance info', () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    await resetDb();
  });
  afterEach(async () => {
    await app?.close();
  });
  afterAll(closeDb);

  async function adminAndUser() {
    const admin = await registerUser(app, { username: 'lizenzadmin' });
    const user = await registerUser(app, { username: 'lizenzuser' });
    await getDb().db.update(users).set({ role: 'admin' }).where(eq(users.id, admin.user.id));
    return { admin, user };
  }

  it('without a license: inactive for admins, forbidden for users, no request', async () => {
    app = await buildTestApp();
    const { admin, user } = await adminAndUser();
    expect((await req(app, 'GET', '/api/admin/license')).statusCode).toBe(401);
    expect((await req(app, 'GET', '/api/admin/license', { cookie: user.cookie })).statusCode).toBe(
      403,
    );
    const res = await req(app, 'GET', '/api/admin/license', { cookie: admin.cookie });
    expect(res.statusCode).toBe(200);
    expect(res.json().license).toMatchObject({ active: false });
    expect(fake.requests).toHaveLength(0);
    const inst = await req(app, 'GET', '/api/instance');
    expect(inst.json()).toEqual({
      version: VERSION,
      selfHosted: false,
      legal: { imprint: null, privacy: null, terms: null },
    });
  });

  it('with a license: status and “check now” (then 429) for admins', async () => {
    app = await buildTestApp({
      license: licenseConfig(),
      legal: { imprint: 'https://example.org/impressum', privacy: null, terms: null },
    });
    const { admin, user } = await adminAndUser();
    expect(
      (await req(app, 'POST', '/api/admin/license/check', { cookie: user.cookie })).statusCode,
    ).toBe(403);
    expect(
      (await req(app, 'GET', '/api/admin/license', { cookie: admin.cookie })).json().license,
    ).toMatchObject({
      active: true,
      reason: 'pending',
    });
    const res = await req(app, 'POST', '/api/admin/license/check', { cookie: admin.cookie });
    expect(res.statusCode).toBe(200);
    expect(res.json().license).toMatchObject({ active: true, valid: true, key: 'DX-AAAAA…00001' });
    expect(res.body).not.toContain(KEY);
    const again = await req(app, 'POST', '/api/admin/license/check', { cookie: admin.cookie });
    expect(again.statusCode).toBe(429);
    expect(fake.requests).toHaveLength(1);
    expect((await req(app, 'GET', '/api/instance')).json()).toMatchObject({
      selfHosted: true,
      legal: { imprint: 'https://example.org/impressum', privacy: null },
    });
  });

  it('health shows the version', async () => {
    app = await buildTestApp();
    const res = await req(app, 'GET', '/api/health');
    expect(res.json()).toEqual({ status: 'ok', version: VERSION });
    expect(VERSION).toBe(readFileSync(new URL('../../VERSION', import.meta.url), 'utf8').trim());
  });
});

describe('self-hosting configuration', () => {
  const prod = {
    NODE_ENV: 'production',
    DATABASE_URL: TEST_DATABASE_URL,
    PUBLIC_URL: 'https://chat.example.org',
  };

  it('MAIL_TRANSPORT=off is allowed in production without SMTP', () => {
    expect(loadConfig({ ...prod, MAIL_TRANSPORT: 'off' }).mail.transport).toBe('off');
    expect(() => loadConfig({ ...prod, MAIL_TRANSPORT: 'smtp' })).toThrow(/SMTP_HOST/);
    expect(() => loadConfig({ ...prod, MAIL_TRANSPORT: 'off', PUBLIC_URL: '' })).toThrow();
  });

  it('legal links: only http(s) URLs', () => {
    const c = loadConfig({
      ...prod,
      MAIL_TRANSPORT: 'off',
      DISSLXT_IMPRESSUM_URL: 'https://example.org/impressum',
      DISSLXT_DATENSCHUTZ_URL: '',
    });
    expect(c.legal).toEqual({
      imprint: 'https://example.org/impressum',
      privacy: null,
      terms: null,
    });
    expect(() =>
      loadConfig({ ...prod, MAIL_TRANSPORT: 'off', DISSLXT_IMPRESSUM_URL: 'javascript:alert(1)' }),
    ).toThrow();
    expect(() =>
      loadConfig({
        ...prod,
        MAIL_TRANSPORT: 'off',
        DISSLXT_NUTZUNGSBEDINGUNGEN_URL: 'https://x/"><script>',
      }),
    ).toThrow();
  });
});
