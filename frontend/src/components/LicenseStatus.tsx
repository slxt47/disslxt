import { useEffect, useState } from 'react';
import type { LicenseStatusDto } from '@disslxt/shared';
import { errorMessage } from '../api/client';
import { api } from '../api/endpoints';

const date = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const time = (iso: string) =>
  new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });

/** Gründe des Lizenzservers in Klartext (die Begründung des Servers steht zusätzlich darunter). */
const REASONS: Record<string, string> = {
  pending: 'Noch nicht geprüft – das passiert kurz nach dem Start.',
  network: 'Der Lizenzserver war nicht erreichbar.',
  abgelaufen: 'Die Lizenz ist abgelaufen.',
  gesperrt: 'Dieser Lizenzschlüssel ist gesperrt.',
  unbekannt: 'Diesen Lizenzschlüssel gibt es nicht.',
  format: 'Der Lizenzschlüssel hat nicht das richtige Format.',
  zu_viele_server: 'Der Schlüssel ist schon auf der erlaubten Zahl von Servern aktiv.',
  falsches_produkt: 'Der Schlüssel gehört zu einem anderen Produkt.',
};

function summary(l: LicenseStatusDto): string {
  if (!l.valid) return REASONS[l.reason] ?? `Die Lizenz ist nicht gültig (${l.reason}).`;
  const who = l.name ? ` für ${l.name}` : '';
  if (!l.validUntil) return `Gültig${who}, unbegrenzt.`;
  return `Gültig${who} bis ${date(l.validUntil)} (noch ${l.daysLeft ?? 0} Tage).`;
}

/**
 * Lizenz einer selbst installierten Instanz im Admin-Bereich. Auf disslxt.slxt.org (ohne
 * DISSLXT_LIZENZ) erscheint nichts. Die Lizenz sperrt nie die App – nur Updates über den Installer.
 */
export function LicenseStatus() {
  const [license, setLicense] = useState<LicenseStatusDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.adminLicense().then(
      (r) => setLicense(r.license),
      () => undefined,
    );
  }, []);

  if (!license?.active) return null;

  const checkNow = async () => {
    setBusy(true);
    setError(null);
    try {
      setLicense((await api.adminLicenseCheck()).license);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="license-status" data-testid="admin-license" data-warn={license.warn}>
      <h4>Lizenz</h4>
      <p role="status" data-testid="admin-license-summary">
        {summary(license)}
        {license.valid && license.unreachable && ' Der Lizenzserver war zuletzt nicht erreichbar.'}
      </p>
      {!license.valid && license.message && <p className="muted">{license.message}</p>}
      {!license.valid && (
        <p className="settings-hint">
          disslxt läuft weiter. Nur Updates (<code>sudo disslxt update</code>) sind gesperrt, bis
          die Lizenz wieder gültig ist.
        </p>
      )}
      <p className="settings-hint">
        Schlüssel {license.key}
        {license.checkedAt && <> · zuletzt geprüft {time(license.checkedAt)}</>} · Version{' '}
        {license.version}
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        {license.warn && (
          <a className="btn" href={license.requestUrl} target="_blank" rel="noreferrer">
            Lizenz verlängern
          </a>
        )}
        <button
          className="btn"
          onClick={() => void checkNow()}
          disabled={busy}
          data-testid="admin-license-check"
        >
          {busy ? 'Prüft…' : 'Jetzt prüfen'}
        </button>
      </div>
    </div>
  );
}
