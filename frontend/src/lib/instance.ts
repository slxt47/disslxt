import { useEffect, useState } from 'react';
import type { InstanceDto } from '@disslxt/shared';
import { api } from '../api/endpoints';

/** Hilfe, Produktseite und Rechtstexte von disslxt.slxt.org (statische Seiten, siehe sites/). */
export const SITE_URLS = {
  help: 'https://disslxt-hilfe.slxt.org/',
  about: 'https://disslxt-info.slxt.org/',
  imprint: 'https://disslxt-info.slxt.org/impressum.html',
  privacy: 'https://disslxt-info.slxt.org/datenschutz.html',
  terms: 'https://disslxt-info.slxt.org/nutzungsbedingungen.html',
} as const;

export interface LegalUrls {
  help: string;
  /** null = kein Link (selbst betriebene Instanz ohne eigenen Text, oder noch unbekannt). */
  imprint: string | null;
  privacy: string | null;
  terms: string | null;
}

let pending: Promise<InstanceDto | null> | null = null;
let current: InstanceDto | null | undefined;

/** Lädt /api/instance einmal je Seitenaufruf (main.tsx startet es sofort). */
export function loadInstance(): Promise<InstanceDto | null> {
  pending ??= api.instance().then(
    (i) => (current = i),
    () => (current = null),
  );
  return pending;
}

/** Nur für Tests. */
export function resetInstanceCache(): void {
  pending = null;
  current = undefined;
}

/**
 * Welche Rechtstexte verlinkt werden. disslxt.slxt.org: die eigenen Seiten (eingetragene Adressen
 * gehen vor). Selbst betriebene Instanz: nur, was ihr Betreiber eingetragen hat – die Texte von
 * disslxt.slxt.org gelten dort nicht. Solange unbekannt (undefined): nur die Hilfe.
 */
export function legalUrls(instance: InstanceDto | null | undefined): LegalUrls {
  if (instance === undefined)
    return { help: SITE_URLS.help, imprint: null, privacy: null, terms: null };
  if (instance?.selfHosted) return { help: SITE_URLS.help, ...instance.legal };
  return {
    help: SITE_URLS.help,
    imprint: instance?.legal.imprint ?? SITE_URLS.imprint,
    privacy: instance?.legal.privacy ?? SITE_URLS.privacy,
    terms: instance?.legal.terms ?? SITE_URLS.terms,
  };
}

export function useLegalUrls(): LegalUrls {
  const [instance, setInstance] = useState(current);
  useEffect(() => {
    let alive = true;
    void loadInstance().then((i) => {
      if (alive) setInstance(i);
    });
    return () => {
      alive = false;
    };
  }, []);
  return legalUrls(instance);
}
