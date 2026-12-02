import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pendingRegistrations, users } from '../src/db/schema.js';
import { confirm, createOwner, makeAdmin, OperatorError } from '../src/lib/operator.js';
import { buildTestApp, closeDb, getDb, registerUser, req, resetDb } from './helpers.js';

/*
 * Betreiber-Werkzeuge für selbst installierte Server (`disslxt admin`, `disslxt bestaetigen`, erstes
 * Konto bei der Installation): erstes Konto als Owner, Admin vergeben, Registrierungen ohne SMTP
 * bestätigen – mit denselben Regeln wie die App (ein Owner, Passwortregeln, freie Benutzernamen).
 */

let app: FastifyInstance;
const db = () => getDb().db;
const PW = 'Lange Sichere Passphrase 7';

const roleOf = async (email: string) =>
  (
    await db()
      .select({ role: users.role })
      .from(users)
      .where(eq(sql`lower(${users.email})`, email))
  )[0]?.role;

async function expectError(p: Promise<unknown>, code: number, text: RegExp) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(OperatorError);
  expect((err as OperatorError).exitCode).toBe(code);
  expect((err as OperatorError).message).toMatch(text);
}

beforeEach(async () => {
  await resetDb();
  app = await buildTestApp();
});
afterEach(async () => {
  await app.close();
});
afterAll(closeDb);

describe('first account at install time', () => {
  it('creates a confirmed owner who can sign in right away', async () => {
    expect(
      await createOwner(db(), { email: 'Chef@Example.org', username: 'chef', password: PW }),
    ).toBe('owner');
    const [row] = await db().select().from(users);
    expect(row).toMatchObject({
      email: 'chef@example.org',
      username: 'chef',
      role: 'owner',
      shownBadges: ['owner'],
    });
    expect(row?.emailVerifiedAt).not.toBeNull();
    expect(row?.passwordHash.startsWith('$argon2id$')).toBe(true);
    const login = await req(app, 'POST', '/api/auth/login', {
      payload: { email: 'chef@example.org', password: PW },
    });
    expect(login.statusCode).toBe(200);
    expect(login.json().user).toMatchObject({ username: 'chef', role: 'owner' });
  });

  it('only one owner; same rules as sign-up', async () => {
    await createOwner(db(), { email: 'chef@example.org', username: 'chef', password: PW });
    await expectError(
      createOwner(db(), { email: 'zwei@example.org', username: 'zwei', password: PW }),
      3,
      /schon einen Owner/,
    );
    await resetDb();
    await expectError(
      createOwner(db(), { email: 'kaputt', username: 'chef', password: PW }),
      1,
      /E-Mail/,
    );
    await expectError(
      createOwner(db(), { email: 'a@example.org', username: 'a b', password: PW }),
      1,
      /Benutzername|Buchstaben/,
    );
    await expectError(
      createOwner(db(), { email: 'a@example.org', username: 'chef', password: 'passwort' }),
      1,
      /.+/,
    );
    expect(await db().select().from(users)).toHaveLength(0);
  });
});

describe('disslxt admin', () => {
  it('makes an account owner while there is none, admin afterwards', async () => {
    await registerUser(app, { email: 'erste@example.org', username: 'erste' });
    await registerUser(app, { email: 'zweite@example.org', username: 'zweite' });
    expect(await makeAdmin(db(), 'ERSTE@example.org')).toBe('owner');
    expect(await makeAdmin(db(), 'erste@example.org')).toBe('already-owner');
    expect(await makeAdmin(db(), 'zweite@example.org')).toBe('admin');
    expect(await makeAdmin(db(), 'zweite@example.org')).toBe('already-admin');
    expect(await roleOf('erste@example.org')).toBe('owner');
    expect(await roleOf('zweite@example.org')).toBe('admin');
  });

  it('confirms a pending sign-up (no SMTP) and makes it admin', async () => {
    await createOwner(db(), { email: 'chef@example.org', username: 'chef', password: PW });
    const res = await req(app, 'POST', '/api/auth/register', {
      payload: { email: 'neu@example.org', username: 'neu', password: PW },
    });
    expect(res.statusCode).toBe(202);
    expect(await roleOf('neu@example.org')).toBeUndefined();
    expect(await makeAdmin(db(), 'neu@example.org')).toBe('admin');
    expect(await db().select().from(pendingRegistrations)).toHaveLength(0);
    const login = await req(app, 'POST', '/api/auth/login', {
      payload: { email: 'neu@example.org', password: PW },
    });
    expect(login.statusCode).toBe(200);
    expect(login.json().user.role).toBe('admin');
  });

  it('unknown address → not found (2), invalid address → 1', async () => {
    await expectError(makeAdmin(db(), 'niemand@example.org'), 2, /Kein Konto/);
    await expectError(makeAdmin(db(), 'kein-mail'), 1, /E-Mail/);
  });
});

describe('disslxt bestaetigen', () => {
  it('confirms a pending sign-up without changing roles', async () => {
    await req(app, 'POST', '/api/auth/register', {
      payload: { email: 'gast@example.org', username: 'gast', password: PW },
    });
    const before = await req(app, 'POST', '/api/auth/login', {
      payload: { email: 'gast@example.org', password: PW },
    });
    expect(before.json().error.code).toBe('EMAIL_NOT_VERIFIED');
    expect(await confirm(db(), 'gast@example.org')).toBe('confirmed');
    expect(await confirm(db(), 'gast@example.org')).toBe('already-confirmed');
    expect(await roleOf('gast@example.org')).toBe('user');
    const after = await req(app, 'POST', '/api/auth/login', {
      payload: { email: 'gast@example.org', password: PW },
    });
    expect(after.statusCode).toBe(200);
    await expectError(confirm(db(), 'unbekannt@example.org'), 2, /Keine offene Registrierung/);
  });

  it('a username taken in the meantime is reported, nothing half-done', async () => {
    await req(app, 'POST', '/api/auth/register', {
      payload: { email: 'eins@example.org', username: 'gleich', password: PW },
    });
    await createOwner(db(), { email: 'chef@example.org', username: 'Gleich', password: PW });
    await expectError(confirm(db(), 'eins@example.org'), 3, /vergeben/);
    expect(await db().select().from(pendingRegistrations)).toHaveLength(1);
  });
});
