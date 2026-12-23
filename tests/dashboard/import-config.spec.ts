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

    // Les envois des réglages importés, reconnus à leur thème : le premier échoue. Les autres (démarrage, réglages communs
    // aux téléphones) passent.
    let sent = 0;
    await page.route('**/api/settings/current*', route => {
      const imports = route.request().method() === 'PUT' && route.request().postDataJSON().data.themeId === 'light';
      if (imports && ++sent === 1) return route.fulfill({ status: 500, body: '{}' });
      return route.continue();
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
    expect(sent).toBe(1);

    await settings.getByRole('button', { name: 'Fermer' }).first().click();
    await page.getByRole('button', { name: 'Modifier le dashboard' }).click();
    await page.getByRole('button', { name: 'Terminer' }).click();
    await expect(page.getByText('Modifié ailleurs').first()).toBeVisible();
    expect((await readConfig()).pages[0].label).toBe('Importée');
  } finally {
    await request.put(`${API}/api/config`, { data: before });
  }
});
