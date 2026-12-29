/**
 * « Maison selon le moment » au téléphone : un moment se compose en phrase à
 * trous dans Paramètres → Disposition, et Maison change aussitôt.
 *
 * Run with: npm run test:e2e:dashboard
 */
import { test, expect, API, type Page } from './fixtures';

const put = (path: string, body: unknown) =>
  fetch(`${API}${path}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** Les cards de la page d'accueil, dans l'ordre de Maison sans moment. */
async function homeIds(): Promise<string[]> {
  const config = await (await fetch(`${API}/api/config`)).json();
  return config.layouts.home.panels.flatMap((p: { widgets: { id: string }[] }) => p.widgets.map(w => w.id));
}

async function openRules(page: Page) {
  await page.goto('/');
  await page.waitForSelector('[data-widget-id]', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Paramètres' }).click();
  await page.getByRole('button', { name: /Disposition/ }).click();
  const field = page.getByTestId('home-rules');
  await field.scrollIntoViewIfNeeded();
  return field;
}

/** Ferme la feuille, Disposition, puis les Paramètres : retour à Maison. */
async function backToHome(page: Page) {
  await page.keyboard.press('Escape');
  await page.evaluate(() => history.back());
  await page.evaluate(() => history.back());
  await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
  await put('/api/settings/current', { device_id: 'phone', data: {} });
});
test.afterEach(async () => {
  await put('/api/settings/current', { device_id: 'phone', data: {} });
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`un moment composé en phrase met une card en haut de Maison (${viewport.width}×${viewport.height})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const ids = await homeIds();
    const field = await openRules(page);

    await field.getByRole('button', { name: 'Nouveau moment' }).click();
    const sheet = page.getByTestId('home-rule-sheet');
    await sheet.getByRole('button', { name: /Vierge/ }).click();
    const sentence = sheet.getByTestId('home-rule-sentence');
    await expect(sentence).toContainText('À tout moment');
    await expect(sentence).toContainText('ne change rien pour l’instant');

    // Une condition commencée puis abandonnée par le retour n'est pas ajoutée.
    await sentence.getByRole('button', { name: 'Ajouter une condition' }).click();
    await expect(sheet.getByText('Se lit :')).toBeVisible();
    await sheet.getByRole('button', { name: 'Vierge' }).click();
    await expect(sentence).toContainText('À tout moment');

    await sentence.getByRole('button', { name: 'Ajouter un changement' }).click();
    await sheet.getByRole('button', { name: /Mettre en haut/ }).click();
    const third = sheet.getByRole('group', { name: 'Mettre en haut' }).getByRole('button').nth(2);
    const name = (await third.locator('span.font-semibold').textContent()) ?? '';
    await third.click();
    await expect(third).toHaveAttribute('aria-pressed', 'true');
    await sheet.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(sentence).toContainText(`met en haut ${name}`);

    // Rangé pour tous les téléphones, et Maison commence par la card choisie.
    await expect
      .poll(
        async () =>
          (await (await fetch(`${API}/api/settings/current?device_id=phone`)).json()).data?.behaviourSettings?.phoneHomeRules?.[0]?.pin,
        // L'enregistrement attend 3,5 s sans changement (`useSettingsSync`) : 5 s ne laissent pas assez de marge.
        { timeout: 10_000 }
      )
      .toEqual([ids[2]]);
    await backToHome(page);
    await expect(page.locator('[data-widget-id]').first()).toHaveAttribute('data-widget-id', ids[2]);
  });
}

test('un moment masque une card tant qu’il est actif', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const ids = await homeIds();
  await put('/api/settings/current', {
    device_id: 'phone',
    data: {
      behaviourSettings: {
        phoneHomeRules: [{ id: 'r1', name: 'Sans la première', enabled: true, template: 'blank', when: [], pin: [], hide: [ids[0]] }],
      },
    },
  });
  await page.goto('/');
  await page.waitForSelector('[data-widget-id]', { timeout: 15_000 });
  await expect(page.locator(`[data-widget-id="${ids[0]}"]`)).toHaveCount(0);

  const field = await openRules(page);
  await expect(field.getByRole('status')).toHaveText('En ce moment : Sans la première');
  await field.getByRole('switch', { name: 'Activer Sans la première' }).click();
  await expect(field.getByRole('status')).toHaveCount(0);
  await page.evaluate(() => history.back());
  await page.evaluate(() => history.back());
  await expect(page.locator(`[data-widget-id="${ids[0]}"]`)).toBeVisible();
});
