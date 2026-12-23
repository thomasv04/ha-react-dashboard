/**
 * Import d'une configuration quand le serveur enregistre le tableau mais refuse les réglages.
 */
import { test, expect, API } from './fixtures';
import { encodeConfig, type ConfigSnapshot } from '../../src/lib/config-string';

test('import partiel : rien ne repart seul, et « Terminer » n’efface pas le tableau importé', async ({ page, request }) => {
  const readConfig = async () => (await request.get(`${API}/api/config`)).json();
  const before = await readConfig();
  const imported = { ...before, pages: [{ ...before.pages[0], label: 'Importée' }] };
  const theme = { themeId: 'light', perfSettings: {}, autoTheme: {} } as unknown as ConfigSnapshot['theme'];
  const text = await encodeConfig({ v: 1, theme, dashboard: imported });

  try {
    await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
    await page.goto('/');
    await page.waitForSelector('[data-widget-id]');
    // Le premier envoi des réglages, 3,5 s après l'ouverture, n'a rien à voir avec l'import.
    await page.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith('/api/settings/current') && r.ok());

    const sent: string[] = [];
    await page.route('**/api/settings/current*', route => {
      if (route.request().method() !== 'PUT') return route.continue();
      sent.push(route.request().postDataJSON().data.themeId);
      return sent.length === 1 ? route.fulfill({ status: 500, body: '{}' }) : route.continue();
    });

    await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
    await page.getByRole('button', { name: 'Paramètres' }).click();
    const settings = page.getByRole('dialog');
    await settings.getByRole('button', { name: 'Système', exact: true }).click();
    await settings.getByPlaceholder('Collez une chaîne').fill(text);
    await settings.getByRole('button', { name: 'Importer', exact: true }).click();
    await settings.getByRole('button', { name: "Confirmer l'import" }).click();
    await expect(settings.getByRole('button', { name: 'Réessayer les réglages' })).toBeVisible();

    // Le serveur est revenu : sans clic, les réglages ne doivent pas partir.
    await page.waitForTimeout(4_500);
    expect(sent).toEqual(['light']);

    await settings.getByRole('button', { name: 'Fermer' }).first().click();
    await page.getByRole('button', { name: 'Modifier le dashboard' }).click();
    await page.getByRole('button', { name: 'Terminer' }).click();
    await expect(page.getByText('Modifié ailleurs').first()).toBeVisible();
    expect((await readConfig()).pages[0].label).toBe('Importée');
  } finally {
    await request.put(`${API}/api/config`, { data: before });
  }
});
