import type { FastifyInstance } from 'fastify';
import type { InstanceDto } from '@disslxt/shared';
import type { Config } from '../config.js';
import { VERSION } from '../lib/version.js';

/**
 * GET /api/instance – ohne Anmeldung: Version und die Rechtstexte des Betreibers. Die App zeigt damit
 * auf selbst betriebenen Servern deren Impressum/Datenschutz statt der von disslxt.slxt.org.
 */
export async function instanceRoutes(
  app: FastifyInstance,
  opts: { config: Config },
): Promise<void> {
  const body: InstanceDto = {
    version: VERSION,
    selfHosted: opts.config.license !== null,
    legal: opts.config.legal,
  };
  app.get('/instance', async (_req, reply) => {
    reply.header('cache-control', 'no-cache');
    return body;
  });
}
