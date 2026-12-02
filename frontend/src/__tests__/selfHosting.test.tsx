import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { InstanceDto, LicenseStatusDto } from '@disslxt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/endpoints';
import { LegalLinks } from '../components/LegalLinks';
import { LicenseStatus } from '../components/LicenseStatus';
import { legalUrls, resetInstanceCache, SITE_URLS } from '../lib/instance';

// Selbst installierte Server: Lizenz im Admin-Bereich, Rechtstexte des Betreibers statt der von
// disslxt.slxt.org.

const base: LicenseStatusDto = {
  active: true,
  valid: true,
  reason: 'ok',
  key: 'DX-AAAAA…00001',
  name: 'Test e. V.',
  validUntil: '2027-06-01T00:00:00.000Z',
  daysLeft: 180,
  checkedAt: '2026-12-02T10:00:00.000Z',
  unreachable: false,
  message: null,
  messageEn: null,
  warn: false,
  requestUrl: 'https://lizenz.slxt.dev/?produkt=disslxt',
  version: '1.0.0',
};

const instance = (over: Partial<InstanceDto> = {}): InstanceDto => ({
  version: '1.0.0',
  selfHosted: false,
  legal: { imprint: null, privacy: null, terms: null },
  ...over,
});

beforeEach(() => resetInstanceCache());
afterEach(() => vi.restoreAllMocks());

describe('license in the admin area', () => {
  it('shows nothing without a license (disslxt.slxt.org)', async () => {
    const get = vi
      .spyOn(api, 'adminLicense')
      .mockResolvedValue({ license: { ...base, active: false } });
    const { container } = render(<LicenseStatus />);
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
  });

  it('valid: holder, end date, masked key, no renew button', async () => {
    vi.spyOn(api, 'adminLicense').mockResolvedValue({ license: base });
    render(<LicenseStatus />);
    expect((await screen.findByTestId('admin-license-summary')).textContent).toContain(
      'Gültig für Test e. V. bis 01.06.2027 (noch 180 Tage).',
    );
    expect(screen.getByTestId('admin-license').textContent).toContain('DX-AAAAA…00001');
    expect(screen.getByTestId('admin-license').dataset.warn).toBe('false');
    expect(screen.queryByText('Lizenz verlängern')).toBeNull();
  });

  it('expired: reason, server message, keeps running, renew link; “check now”', async () => {
    const expired = {
      ...base,
      valid: false,
      reason: 'abgelaufen',
      message: 'Diese Lizenz ist am Vortag abgelaufen.',
      warn: true,
    };
    vi.spyOn(api, 'adminLicense').mockResolvedValue({ license: expired });
    const check = vi.spyOn(api, 'adminLicenseCheck').mockResolvedValue({ license: base });
    render(<LicenseStatus />);
    expect((await screen.findByTestId('admin-license-summary')).textContent).toContain(
      'Die Lizenz ist abgelaufen.',
    );
    expect(screen.getByText('Diese Lizenz ist am Vortag abgelaufen.')).toBeTruthy();
    expect(screen.getByTestId('admin-license').textContent).toContain('disslxt läuft weiter');
    expect(screen.getByText('Lizenz verlängern').closest('a')?.getAttribute('href')).toBe(
      'https://lizenz.slxt.dev/?produkt=disslxt',
    );
    await userEvent.click(screen.getByTestId('admin-license-check'));
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Gültig für Test e. V./)).toBeTruthy();
  });
});

describe('legal links of the operator', () => {
  it('legalUrls: unknown → only help; disslxt.slxt.org → own pages; self-hosted → only what is set', () => {
    expect(legalUrls(undefined)).toEqual({
      help: SITE_URLS.help,
      imprint: null,
      privacy: null,
      terms: null,
    });
    expect(legalUrls(null)).toMatchObject({ imprint: SITE_URLS.imprint, terms: SITE_URLS.terms });
    expect(legalUrls(instance())).toMatchObject({
      imprint: SITE_URLS.imprint,
      privacy: SITE_URLS.privacy,
    });
    expect(
      legalUrls(
        instance({ legal: { imprint: 'https://a.example/i', privacy: null, terms: null } }),
      ),
    ).toMatchObject({
      imprint: 'https://a.example/i',
      privacy: SITE_URLS.privacy,
    });
    expect(legalUrls(instance({ selfHosted: true }))).toEqual({
      help: SITE_URLS.help,
      imprint: null,
      privacy: null,
      terms: null,
    });
  });

  it('self-hosted: only the operator’s imprint, never the texts of disslxt.slxt.org', async () => {
    vi.spyOn(api, 'instance').mockResolvedValue(
      instance({
        selfHosted: true,
        legal: { imprint: 'https://verein.example/impressum', privacy: null, terms: null },
      }),
    );
    render(<LegalLinks />);
    expect((await screen.findByText('Impressum'))?.getAttribute('href')).toBe(
      'https://verein.example/impressum',
    );
    expect(screen.getByText('Hilfe')?.getAttribute('href')).toBe(SITE_URLS.help);
    expect(screen.queryByText('Datenschutz')).toBeNull();
    expect(screen.queryByText('Nutzungsbedingungen')).toBeNull();
    expect(screen.getByTestId('legal-links').innerHTML).not.toContain('disslxt-info.slxt.org');
  });

  it('disslxt.slxt.org: all four links as before', async () => {
    vi.spyOn(api, 'instance').mockResolvedValue(instance());
    render(<LegalLinks />);
    expect((await screen.findByText('Datenschutz'))?.getAttribute('href')).toBe(SITE_URLS.privacy);
    expect(screen.getByText('Impressum')?.getAttribute('href')).toBe(SITE_URLS.imprint);
    expect(screen.getByText('Nutzungsbedingungen')?.getAttribute('href')).toBe(SITE_URLS.terms);
  });
});
