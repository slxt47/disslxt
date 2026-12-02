import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FORM = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]{1,30})?$/;

/**
 * Version von disslxt. Reihenfolge: DISSLXT_VERSION (Build-Argument des Release-Images), sonst die
 * Datei VERSION – im Image liegt sie neben dist/, im Repo im Wurzelordner. Sichtbar in
 * /api/health und /api/instance und bei der Lizenzprüfung.
 */
export function readVersion(env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = env.DISSLXT_VERSION?.trim();
  if (fromEnv && FORM.test(fromEnv)) return fromEnv;
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 4; i++) {
    const file = join(dir, 'VERSION');
    if (existsSync(file)) {
      const v = readFileSync(file, 'utf8').trim();
      if (FORM.test(v)) return v;
    }
    dir = dirname(dir);
  }
  return '0.0.0-dev';
}

export const VERSION = readVersion();
