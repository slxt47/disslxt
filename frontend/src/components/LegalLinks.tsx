import { SITE_URLS, useLegalUrls } from '../lib/instance';

/** Where the help, imprint and privacy policy live (separate static sites, see sites/). */
export { SITE_URLS };

/** Small footer on the sign-in pages and in the settings: help, imprint, privacy policy, terms of use.
 *  Auf selbst betriebenen Instanzen nur die Rechtstexte, die der Betreiber eingetragen hat. */
export function LegalLinks({ className = 'legal-links' }: { className?: string }) {
  const urls = useLegalUrls();
  return (
    <nav className={className} aria-label="Hilfe und Rechtliches" data-testid="legal-links">
      <a href={urls.help} target="_blank" rel="noreferrer">
        Hilfe
      </a>
      {urls.imprint && (
        <a href={urls.imprint} target="_blank" rel="noreferrer">
          Impressum
        </a>
      )}
      {urls.privacy && (
        <a href={urls.privacy} target="_blank" rel="noreferrer">
          Datenschutz
        </a>
      )}
      {urls.terms && (
        <a href={urls.terms} target="_blank" rel="noreferrer">
          Nutzungsbedingungen
        </a>
      )}
    </nav>
  );
}
