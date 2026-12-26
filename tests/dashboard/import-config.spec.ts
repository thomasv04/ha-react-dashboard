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

test('aperçu : montre ce qui change, « Annuler » et un fichier abîmé laissent tout en place', async ({ page, request }) => {
  const readConfig = async () => (await request.get(`${API}/api/config`)).json();
  const before = await readConfig();
  const home = before.pages[0];
  const imported = {
    ...before,
    pages: [
      { ...home, label: 'Maison' },
      { ...home, id: 'jardin', label: 'Jardin', order: 1 },
    ],
  };
  const theme = { themeId: 'light', perfSettings: {}, autoTheme: {} } as unknown as ConfigSnapshot['theme'];
  const text = await encodeConfig({ v: 1, theme, dashboard: imported });
  const writes: string[] = [];
  page.on('request', r => {
    if (r.method() === 'PUT' && r.url().includes('/api/config')) writes.push(r.url());
  });

  await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
  await page.getByRole('button', { name: 'Paramètres' }).click();
  const settings = page.getByRole('dialog');
  await settings.getByRole('button', { name: 'Système', exact: true }).click();
  const file = settings.locator('input[type=file]');
  const importer = settings.getByRole('button', { name: 'Importer', exact: true });

  await file.setInputFiles({ name: 'config.hadash', mimeType: 'text/plain', buffer: Buffer.from(text) });
  await importer.click();
  const preview = settings.getByRole('group', { name: "Aperçu de l'import" });
  await expect(preview).toContainText('Pages ajoutées1 · « Jardin »');
  await expect(preview).toContainText('Pages remplacées1 · « Maison »');
  await expect(preview).toContainText('thème');
  await preview.getByRole('button', { name: 'Annuler' }).click();
  await expect(preview).toHaveCount(0);

  // Fichier coupé en route : une erreur claire, pas d'aperçu.
  await file.setInputFiles({ name: 'config.hadash', mimeType: 'text/plain', buffer: Buffer.from(text.slice(0, text.length / 2)) });
  await importer.click();
  await expect(settings.getByRole('alert')).toContainText('Configuration abîmée ou incomplète. Rien n');
  await expect(preview).toHaveCount(0);

  // Un fichier incomplet, sinon enregistré, laissait un écran noir jusqu'à réparer la base à la main.
  const badTitle = { home: { panels: [{ ...before.layouts.home.panels[0], title: {} }] } };
  for (const part of [{ dock: {} }, { wallPanel: { config: {} } }, { layouts: badTitle }]) {
    const broken = await encodeConfig({ v: 1, theme, dashboard: { ...before, ...part } as never });
    await file.setInputFiles({ name: 'config.hadash', mimeType: 'text/plain', buffer: Buffer.from(broken) });
    await importer.click();
    await expect(settings.getByRole('alert')).toContainText('Configuration incomplète');
    await expect(preview).toHaveCount(0);
  }

  expect(writes).toEqual([]);
  expect(await readConfig()).toEqual(before);
});

test('une configuration déjà abîmée sur le serveur s’affiche quand même', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
  await page.route('**/api/config', async route => {
    const response = await route.fetch();
    const config = await response.json();
    config.layouts.home.panels[0].title = {};
    config.pages.push({ id: 'jardin', label: 'Jardin', order: 9 });
    await route.fulfill({ response, json: { ...config, dock: {}, wallPanel: { config: {} } } });
  });
  await page.goto('/');
  await expect(page.locator('[data-widget-id]').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ouvrir les apps' })).toBeVisible();
  // Une page sans type ni icône : le rail lui en donne une au lieu de planter.
  await expect(page.getByRole('button', { name: 'Jardin' })).toBeVisible();
  expect(errors).toEqual([]);
});
