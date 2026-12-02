/*
 * Verwaltung für den Befehl `disslxt` des Installers (läuft im Backend-Container):
 *
 *   node dist/verwaltung.js owner <mail> <benutzername>   erstes Konto als Owner (Passwort: eine Zeile auf stdin)
 *   node dist/verwaltung.js admin <mail>                  Admin machen (Owner, solange es keinen gibt)
 *   node dist/verwaltung.js bestaetigen <mail>            offene Registrierung bestätigen (ohne SMTP)
 *
 * Ausgabe auf stdout: ein Ergebniswort (owner, admin, already-owner, already-admin, confirmed,
 * already-confirmed). Fehler auf stderr; Exit 1 = ungültig, 2 = nicht gefunden, 3 = schon vorhanden.
 * Braucht DATABASE_URL (im Container gesetzt) und eine schon migrierte Datenbank (das Backend läuft).
 */
import { createDb } from './db/client.js';
import { confirm, createOwner, makeAdmin, OperatorError } from './lib/operator.js';

async function readStdinLine(): Promise<string> {
  let data = '';
  for await (const chunk of process.stdin) {
    data += String(chunk);
    if (data.includes('\n') || data.length > 4096) break;
  }
  return data.split(/\r?\n/)[0] ?? '';
}

async function main(argv: string[]): Promise<number> {
  const [command, email, username] = argv;
  const url = process.env.DATABASE_URL;
  if (!url) {
    process.stderr.write('DATABASE_URL fehlt\n');
    return 1;
  }
  if (!command || !email || (command === 'owner' && !username)) {
    process.stderr.write(
      'Aufruf: verwaltung.js owner <mail> <benutzername> | admin <mail> | bestaetigen <mail>\n',
    );
    return 1;
  }
  const handle = createDb(url, { max: 1 });
  try {
    let result;
    if (command === 'owner') {
      const password = await readStdinLine();
      result = await createOwner(handle.db, { email, username: username ?? '', password });
    } else if (command === 'admin') {
      result = await makeAdmin(handle.db, email);
    } else if (command === 'bestaetigen') {
      result = await confirm(handle.db, email);
    } else {
      process.stderr.write(`Unbekannter Befehl: ${command}\n`);
      return 1;
    }
    process.stdout.write(`${result}\n`);
    return 0;
  } catch (err) {
    if (err instanceof OperatorError) {
      process.stderr.write(`${err.message}\n`);
      return err.exitCode;
    }
    process.stderr.write(`Fehler: ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  } finally {
    await handle.close();
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  () => process.exit(1),
);
