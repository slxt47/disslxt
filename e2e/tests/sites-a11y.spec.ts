import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Product page, live demo and help (sites/), hell und dunkel. Only when the static sites are reachable:
// SITES_WEB_URL=http://127.0.0.1:8092 SITES_HILFE_URL=http://127.0.0.1:8093
// The demo tests need a built demo (sh sites/demo/bauen.sh) and sites/deploy/produktseite.conf in nginx.
const web = process.env.SITES_WEB_URL;
const hilfe = process.env.SITES_HILFE_URL;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function check(page: Page, what: string) {
  // Reveal animations start invisible; show everything before measuring contrast.
  await page.evaluate(() =>
    document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')),
  );
  await page.waitForTimeout(900);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const list = violations.map(
    (v) =>
      `${what}: ${v.id} (${v.impact}) ${v.nodes.length}x ${v.nodes
        .slice(0, 3)
        .map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)
        .join(' || ')}`,
  );
  expect(list).toEqual([]);
}

test.skip(!web || !hilfe, 'SITES_WEB_URL and SITES_HILFE_URL not set');

for (const modus of ['dunkel', 'hell'] as const) {
  test(`sites in ${modus}`, async ({ page }) => {
    await page.addInitScript((m) => localStorage.setItem('modus', m), modus);
    const pages = [
      [`${web}/`, 'start'],
      [`${web}/impressum.html`, 'impressum'],
      [`${web}/datenschutz.html`, 'datenschutz'],
      [`${web}/nutzungsbedingungen.html`, 'nutzungsbedingungen'],
      [`${web}/gibt-es-nicht`, '404 web'],
      [`${hilfe}/`, 'hilfe'],
      [`${hilfe}/gibt-es-nicht`, '404 hilfe'],
    ];
    for (const [url, what] of pages) {
      await page.goto(url!);
      await expect(page.locator('html')).toHaveAttribute('data-modus', modus);
      await expect(page.locator('[data-modus-schalter]')).toHaveAttribute('aria-label', /Modus/);
      await check(page, what!);
    }
  });
}

// Nothing may scroll sideways on a 390 px phone (iPhone 12–16).
test('sites fit 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const modus of ['dunkel', 'hell']) {
    await page.addInitScript((m) => localStorage.setItem('modus', m), modus);
    for (const url of [
      `${web}/`,
      `${web}/datenschutz.html`,
      `${web}/nutzungsbedingungen.html`,
      `${web}/impressum.html`,
      `${web}/demo/`,
      `${hilfe}/`,
    ]) {
      await page.goto(url);
      await page.waitForTimeout(300);
      const breite = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(breite, `${url} (${modus})`).toBeLessThanOrEqual(390);
    }
  }
});

test('installer address redirects to the latest GitHub release', async ({ request }) => {
  const res = await request.get(`${web}/get.sh`, { maxRedirects: 0 });
  expect(res.status()).toBe(302);
  expect(res.headers()['location']).toBe(
    'https://github.com/slxt47/disslxt-server/releases/latest/download/get.sh',
  );
});

for (const modus of ['dunkel', 'hell'] as const) {
  test(`live demo in ${modus}: offline, made-up data, accessible`, async ({ page }) => {
    const fremd: string[] = [];
    const fehler: string[] = [];
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith(`${web}/demo/`) && !u.startsWith('data:') && !u.startsWith('blob:')) {
        fremd.push(u);
      }
    });
    page.on('console', (m) => {
      if (m.type() === 'error') fehler.push(m.text());
    });
    page.on('pageerror', (e) => fehler.push(String(e)));
    await page.addInitScript((m) => localStorage.setItem('modus', m), modus);

    const res = await page.goto(`${web}/demo/`);
    expect(res?.headers()['content-security-policy']).toContain("connect-src 'none'");
    await expect(page.locator('#demo-band')).toContainText('Demo');
    await expect(page.getByTestId('channel-title')).toContainText('allgemein');
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      modus === 'hell' ? 'light' : 'dark',
    );

    // Send a message: it appears, and someone answers (canned replies in the browser).
    await page.getByTestId('composer-input').fill('Wer bringt am Samstag Kohle mit?');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Wer bringt am Samstag Kohle mit?')).toBeVisible();

    // The demo is the real app: its findings belong to frontend/. label-content-name-mismatch is a
    // known app issue (server rail: visible "d", label "Freunde und Direktnachrichten") – fix it there,
    // then drop this exception.
    const { violations } = await new AxeBuilder({ page })
      .withTags(TAGS)
      .disableRules(['label-content-name-mismatch'])
      .analyze();
    expect(
      violations.map((v) => `demo: ${v.id} (${v.impact}) ${v.nodes.length}x ${v.nodes[0]?.target}`),
    ).toEqual([]);
    expect(fremd).toEqual([]);
    expect(fehler).toEqual([]);

    // Nothing was stored: back on the product page (same origin, same tab, no demo layer), the
    // browser storage holds only the product page's own modus.
    await page.goto(`${web}/`);
    const gespeichert = await page.evaluate(() => [
      ...Object.keys(localStorage),
      ...Object.keys(sessionStorage).map((k) => `session:${k}`),
    ]);
    expect(gespeichert.filter((k) => k !== 'modus')).toEqual([]);
  });
}
