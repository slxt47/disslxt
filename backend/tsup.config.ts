import { defineConfig } from 'tsup';

export default defineConfig({
  // verwaltung.js: Betreiber-Werkzeug für den Installer (erstes Konto, Admin, Bestätigen ohne SMTP)
  entry: ['src/server.ts', 'src/verwaltung.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  clean: true,
  sourcemap: true,
  noExternal: ['@disslxt/shared'],
});
