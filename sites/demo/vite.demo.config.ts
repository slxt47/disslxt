// Vite-Einstellungen der Live-Demo (disslxt-info.slxt.org/demo/). sites/demo/bauen.sh kopiert diese Datei in
// eine Kopie von frontend/ (Stand aus git, nie die Arbeitskopie) und baut damit – die echte App bleibt unverändert.
//
// Jede Anpassung am App-Code steht unten als PATCH mit erwarteter Trefferzahl. Passt ein Muster nicht mehr (die
// App wurde geändert), bricht der Bau mit einer klaren Meldung ab, statt eine halb funktionierende Demo zu bauen.
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

interface Patch {
  datei: string;
  alt: string;
  neu: string;
  anzahl: number;
}

const PATCHES: Patch[] = [
  // Fake-Schicht als allererstes Modul (vor React, Stores und API-Client)
  {
    datei: 'src/main.tsx',
    alt: "import { StrictMode } from 'react';",
    neu: "import './__demo__/boot';\nimport { StrictMode } from 'react';",
    anzahl: 1,
  },
  // Die Demo liegt unter /demo/
  {
    datei: 'src/App.tsx',
    alt: '<BrowserRouter>',
    neu: '<BrowserRouter basename="/demo">',
    anzahl: 1,
  },
  {
    datei: 'src/components/InstallBanner.tsx',
    alt: 'src="/icons/',
    neu: 'src="/demo/icons/',
    anzahl: 1,
  },
  {
    datei: 'src/components/InstallGuide.tsx',
    alt: 'src="/icons/',
    neu: 'src="/demo/icons/',
    anzahl: 1,
  },
  {
    datei: 'src/components/ChannelSidebar.tsx',
    alt: '${window.location.origin}/invite/',
    neu: '${window.location.origin}/demo/invite/',
    anzahl: 1,
  },
  // Sprachkanäle: in der Demo gibt es kein Mikrofon und kein WebRTC (boot.ts) – ehrlich sagen, warum
  {
    datei: 'src/components/VoiceChannelView.tsx',
    alt: 'Dieser Browser unterstützt keine Sprachkanäle.',
    neu: 'Demo: Sprachkanäle kannst du hier nur ansehen – Mikrofon und Kamera bleiben aus.',
    anzahl: 1,
  },
];

function demoPatches(): Plugin {
  const gesehen = new Set<string>();
  return {
    name: 'disslxt-demo-patches',
    enforce: 'pre',
    transform(code, id) {
      const pfad = id.split('?')[0]!.replace(/\\/g, '/');
      const meine = PATCHES.filter((p) => pfad.endsWith('/' + p.datei));
      if (meine.length === 0) return null;
      let aus = code;
      for (const p of meine) {
        const treffer = aus.split(p.alt).length - 1;
        if (treffer !== p.anzahl) {
          this.error(
            `Demo-Patch ${p.datei}: „${p.alt}“ ${treffer}× gefunden, erwartet ${p.anzahl}× – App geändert? sites/demo/vite.demo.config.ts anpassen.`,
          );
        }
        aus = aus.split(p.alt).join(p.neu);
        gesehen.add(p.datei);
      }
      return { code: aus, map: null };
    },
    buildEnd(err) {
      if (err) return;
      const fehlt = [...new Set(PATCHES.map((p) => p.datei))].filter((d) => !gesehen.has(d));
      if (fehlt.length)
        this.error(`Demo-Patches nicht angewendet (Datei nicht im Bundle?): ${fehlt.join(', ')}`);
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const ersetzen = (alt: string, neu: string) => {
          if (html.split(alt).length - 1 !== 1)
            throw new Error(`Demo: index.html enthält „${alt}“ nicht genau einmal`);
          html = html.replace(alt, neu);
        };
        ersetzen('<script src="/theme-init.js"></script>', '<script src="/demo-init.js"></script>');
        ersetzen('<link rel="manifest" href="/manifest.webmanifest" />\n', '');
        ersetzen(
          '<title>disslxt</title>',
          '<title>disslxt – Live-Demo mit erfundenen Daten</title>',
        );
        ersetzen(
          '<meta name="format-detection"',
          '<meta name="robots" content="noindex" />\n    <meta name="format-detection"',
        );
        ersetzen('<meta name="apple-mobile-web-app-capable" content="yes" />\n', '');
        ersetzen('<meta name="mobile-web-app-capable" content="yes" />\n', '');
        return html;
      },
    },
  };
}

export default defineConfig({
  base: '/demo/',
  plugins: [demoPatches(), react()],
  build: {
    outDir: 'dist-demo',
    emptyOutDir: true,
    sourcemap: false,
  },
});
