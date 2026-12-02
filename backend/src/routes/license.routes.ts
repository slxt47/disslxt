import type { FastifyInstance } from 'fastify';
import { AppError } from '../lib/errors.js';
import { currentUser } from '../plugins/auth.js';
import type { Services } from '../services/index.js';

/**
 * Lizenzstatus im Admin-Bereich (nur Admins und Owner, Rolle je Anfrage aus der Datenbank).
 * Auf Servern ohne DISSLXT_LIZENZ antwortet GET mit `active: false`.
 */
export async function licenseRoutes(
  app: FastifyInstance,
  opts: { services: Services },
): Promise<void> {
  const { admin, license } = opts.services;

  app.get('/admin/license', async (req) => {
    admin.assertModerator(currentUser(req).role ?? 'user');
    return { license: await license.status() };
  });

  /** „Jetzt prüfen“ – höchstens einmal je Minute. */
  app.post('/admin/license/check', async (req) => {
    admin.assertModerator(currentUser(req).role ?? 'user');
    const result = await license.checkByHand();
    if (!result) {
      throw new AppError(
        'RATE_LIMITED',
        429,
        'Gerade erst geprüft – bitte in einer Minute noch einmal',
      );
    }
    return { license: result };
  });
}
