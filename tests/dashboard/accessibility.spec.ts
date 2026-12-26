/**
 * Clavier et cibles tactiles : ce qu'une passe d'accessibilité a corrigé, et qui se reperd sans bruit.
 */
import { test, expect } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
  await page.goto('/');
  await page.waitForSelector('[data-widget-id]');
});

test('Paramètres au clavier : le focus entre dans la fenêtre et y reste', async ({ page }) => {
  await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
  const opener = page.getByRole('button', { name: 'Paramètres' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Paramètres' });
  await expect(dialog).toBeVisible();
  const inside = () => dialog.evaluate(d => d.contains(document.activeElement));
  await expect.poll(inside).toBe(true);
  // En arrière depuis le début, puis en avant depuis la fin : jamais dehors.
  await page.keyboard.press('Shift+Tab');
  expect(await inside()).toBe(true);
  await page.keyboard.press('Tab');
  expect(await inside()).toBe(true);
  // Le focus se voit.
  expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle)).toBe('solid');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  // L'entrée du lanceur n'existe plus : le focus revient au bouton des apps.
  await expect(page.getByRole('button', { name: 'Ouvrir les apps' })).toBeFocused();
});

test('galerie de widgets : la recherche est prête, et le focus revient au bouton à la fermeture', async ({ page }) => {
  await page.getByRole('button', { name: 'Modifier le dashboard' }).click();
  await page.getByRole('button', { name: 'Modifier ce panneau' }).first().click();
  const opener = page.getByRole('button', { name: 'Ajouter une tuile' }).first();
  await opener.focus();
  await page.keyboard.press('Enter');
  const gallery = page.getByRole('dialog', { name: 'Ajouter un widget' });
  await expect(gallery.getByPlaceholder('Rechercher un widget...')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(gallery).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('un curseur au clavier montre son contour', async ({ page }) => {
  await page.route('**/api/config', async route => {
    if (route.request().method() !== 'GET') return route.fulfill({ json: {} });
    const response = await route.fetch();
    const body = await response.json();
    body.layouts.home.panels = [{ id: 'p', cols: 6, widgets: [{ id: 'volet', type: 'cover', w: 3, h: 3 }] }];
    body.widgetConfigs.home = { volet: { type: 'cover', entityId: 'cover.volet_salon' } };
    await route.fulfill({ response, json: body });
  });
  await page.reload();
  const slider = page.locator('input[type=range].opacity-0').first();
  await page.keyboard.press('Tab');
  await slider.focus();
  // L'`<input>` est transparent : c'est la pilule autour qui porte le contour.
  await expect.poll(() => slider.evaluate(el => getComputedStyle(el.parentElement!).outlineStyle)).toBe('solid');
});

test('mode édition : les commandes d’une tuile font au moins 44 px au doigt', async ({ page }) => {
  await page.getByRole('button', { name: 'Modifier le dashboard' }).click();
  await page.getByRole('button', { name: 'Modifier ce panneau' }).first().click();
  for (const name of ['Configurer le widget', 'Retirer du dashboard']) {
    const button = page.getByRole('button', { name }).first();
    await expect(button).toBeVisible();
    const size = await button.evaluate(el => parseFloat(getComputedStyle(el, '::after').width));
    expect(size, name).toBeGreaterThanOrEqual(44);
  }
});

test('sur le fond noir d’une caméra, le contour du focus est blanc', async ({ page }) => {
  // Un bouton posé là exprès : la règle est la même pour toutes les images, sans dépendre d'un flux vidéo.
  await page.evaluate(() => document.body.insertAdjacentHTML('afterbegin', '<div class="bg-black"><button id="essai">x</button></div>'));
  await page.keyboard.press('Tab');
  await page.locator('#essai').focus();
  await expect(page.locator('#essai')).toHaveCSS('outline-color', 'rgb(255, 255, 255)');
});
