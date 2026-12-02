import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { emailSchema, registerSchema } from '@disslxt/shared';
import type { Database } from '../db/client.js';
import { pendingRegistrations, users } from '../db/schema.js';
import { hashPassword } from './password.js';

/*
 * Werkzeuge für den Betreiber einer selbst installierten Instanz (Befehl `disslxt` des Installers,
 * über `node dist/verwaltung.js` im Backend-Container). Nicht über die API erreichbar.
 *
 *   createOwner   erstes Konto bei der Installation: bestätigt, Rolle owner
 *   makeAdmin     Konto zum Admin machen (bzw. zum Owner, solange es keinen gibt); eine offene
 *                 Registrierung wird dabei bestätigt (Instanzen ohne SMTP)
 *   confirm       offene Registrierung bestätigen (ohne SMTP kommt keine Bestätigungsmail)
 */

export type OperatorResult =
  'owner' | 'admin' | 'already-owner' | 'already-admin' | 'confirmed' | 'already-confirmed';

export class OperatorError extends Error {
  constructor(
    message: string,
    /** 1 = ungültige Eingabe, 2 = nicht gefunden, 3 = schon vorhanden / Konflikt */
    readonly exitCode: 1 | 2 | 3,
  ) {
    super(message);
  }
}

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

function normalEmail(raw: string): string {
  const parsed = emailSchema.safeParse(raw);
  if (!parsed.success) throw new OperatorError('Keine gültige E-Mail-Adresse', 1);
  return parsed.data;
}

async function ownerExists(tx: Tx): Promise<boolean> {
  const [row] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, 'owner'))
    .limit(1);
  return !!row;
}

async function usernameTaken(tx: Tx, username: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(sql`lower(${users.username})`, username.toLowerCase()))
    .limit(1);
  return !!row;
}

async function userByEmail(tx: Tx, email: string) {
  const [row] = await tx
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(sql`lower(${users.email})`, email))
    .for('update')
    .limit(1);
  return row ?? null;
}

/** Legt das Konto aus der neuesten offenen Registrierung an (wie der Bestätigungslink). */
async function accountFromPending(
  tx: Tx,
  email: string,
): Promise<{ id: string; role: string } | null> {
  const [pending] = await tx
    .select()
    .from(pendingRegistrations)
    .where(
      and(
        eq(sql`lower(${pendingRegistrations.email})`, email),
        gt(pendingRegistrations.expiresAt, sql`now()`),
      ),
    )
    .orderBy(desc(pendingRegistrations.createdAt))
    .for('update')
    .limit(1);
  if (!pending) return null;
  if (await usernameTaken(tx, pending.username)) {
    throw new OperatorError(`Der Benutzername ${pending.username} ist inzwischen vergeben`, 3);
  }
  const [row] = await tx
    .insert(users)
    .values({
      email: pending.email,
      username: pending.username,
      passwordHash: pending.passwordHash,
      emailVerifiedAt: sql`now()`,
    })
    .returning({ id: users.id, role: users.role });
  await tx.delete(pendingRegistrations).where(eq(sql`lower(${pendingRegistrations.email})`, email));
  return row ?? null;
}

/** Erstes Konto bei der Installation: bestätigt, Owner. Gibt es schon einen Owner → Fehler 3. */
export async function createOwner(
  db: Database,
  input: { email: string; username: string; password: string },
): Promise<OperatorResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    throw new OperatorError(parsed.error.issues.map((i) => i.message).join('; '), 1);
  }
  const { email, username, password } = parsed.data;
  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx): Promise<OperatorResult> => {
    // Nur ein Owner gleichzeitig: Sperre gegen zwei parallele Aufrufe.
    await tx.execute(sql`lock table ${users} in share row exclusive mode`);
    if (await ownerExists(tx)) throw new OperatorError('Es gibt schon einen Owner', 3);
    if (await userByEmail(tx, email)) {
      throw new OperatorError('Für diese Adresse gibt es schon ein Konto', 3);
    }
    if (await usernameTaken(tx, username)) throw new OperatorError('Benutzername ist vergeben', 3);
    await tx.insert(users).values({
      email,
      username,
      passwordHash,
      emailVerifiedAt: sql`now()`,
      role: 'owner',
      shownBadges: ['owner'],
    });
    await tx
      .delete(pendingRegistrations)
      .where(eq(sql`lower(${pendingRegistrations.email})`, email));
    return 'owner';
  });
}

/**
 * Macht das Konto zum Admin – oder zum Owner, solange es keinen gibt. Eine offene Registrierung
 * dieser Adresse wird vorher bestätigt.
 */
export async function makeAdmin(db: Database, rawEmail: string): Promise<OperatorResult> {
  const email = normalEmail(rawEmail);
  return db.transaction(async (tx): Promise<OperatorResult> => {
    await tx.execute(sql`lock table ${users} in share row exclusive mode`);
    const user = (await userByEmail(tx, email)) ?? (await accountFromPending(tx, email));
    if (!user) throw new OperatorError('Kein Konto und keine offene Registrierung', 2);
    if (user.role === 'owner') return 'already-owner';
    if (!(await ownerExists(tx))) {
      // Gezeigte Abzeichen bleiben, wie sie sind; das Owner-Abzeichen wählt man im Profil.
      await tx.update(users).set({ role: 'owner' }).where(eq(users.id, user.id));
      return 'owner';
    }
    if (user.role === 'admin') return 'already-admin';
    await tx.update(users).set({ role: 'admin' }).where(eq(users.id, user.id));
    return 'admin';
  });
}

/** Bestätigt die offene Registrierung (Instanzen ohne SMTP). */
export async function confirm(db: Database, rawEmail: string): Promise<OperatorResult> {
  const email = normalEmail(rawEmail);
  return db.transaction(async (tx): Promise<OperatorResult> => {
    if (await userByEmail(tx, email)) return 'already-confirmed';
    if (!(await accountFromPending(tx, email))) {
      throw new OperatorError('Keine offene Registrierung für diese Adresse', 2);
    }
    return 'confirmed';
  });
}
