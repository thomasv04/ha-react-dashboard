/**
 * Lisibilité et accès : textes d'au moins 12 px, contrastes et cibles mesurés sur le rendu, dans les
 * deux thèmes et sur les deux formats. Et ce qui s'ouvre au doigt s'ouvre aussi au clavier.
 */
import { test, expect, type Page } from './fixtures';
import { audit } from './audit-lisibilite';

async function open(page: Page, theme: string) {
  await page.addInitScript(themeId => {
    localStorage.setItem('ha-dashboard-tour-done', 'true');
    localStorage.setItem('ha-dashboard-theme', JSON.stringify({ themeId }));
  }, theme);
  await page.goto('/');
  await page.waitForSelector('[data-widget-id]');
}

const defects = async (page: Page) => (await audit(page)).map(d => `${d.kind} ${d.value} « ${d.what} » ${d.where}`);

for (const theme of ['light', 'dark']) {
  test(`accueil et Paramètres lisibles, tablette, ${theme}`, async ({ page }) => {
    await open(page, theme);
    await expect.poll(() => defects(page)).toEqual([]);
    await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
    await page.getByRole('button', { name: 'Paramètres' }).click();
    await expect(page.getByRole('dialog', { name: 'Paramètres' })).toBeVisible();
    await expect.poll(() => defects(page)).toEqual([]);
  });

  test.describe('téléphone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    test(`accueil lisible, téléphone, ${theme}`, async ({ page }) => {
      await open(page, theme);
      await expect.poll(() => defects(page)).toEqual([]);
    });
  });
}

test('la météo 3 × 3 montre en entier la température minimale et les prévisions', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route('**/api/config', async route => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const config = await response.json();
    config.layouts.home.panels[0].widgets.unshift({ id: 'meteo-33', type: 'weather', w: 3, h: 3 });
    config.widgetConfigs.home['meteo-33'] = { type: 'weather', entityId: 'weather.home' };
    await route.fulfill({ response, json: config });
  });
  await open(page, 'dark');
  const tile = page.locator('[data-widget-id="meteo-33"]');
  await expect(tile.getByText(/min \d+°/)).toBeVisible();
  const cut = await tile.evaluate(
    el =>
      [...el.querySelectorAll<HTMLElement>('div, span')].filter(
        e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && getComputedStyle(e).overflow !== 'visible'
      ).length
  );
  expect(cut).toBe(0);
  const box = (await tile.boundingBox())!;
  for (const degrees of await tile.getByText(/^\d+°$/).all()) {
    const b = (await degrees.boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(box.y + box.height);
  }
});

test('la fiche d’une tuile s’ouvre au clavier, et le focus revient à la tuile', async ({ page }) => {
  await open(page, 'dark');
  const tile = page.getByRole('button', { name: /^Détails : / }).first();
  await tile.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(tile).toBeFocused();
});

test('Échap ferme la configuration d’une tuile', async ({ page }) => {
  await open(page, 'dark');
  await page.getByRole('button', { name: 'Modifier le dashboard' }).click();
  await page.getByRole('button', { name: 'Modifier ce panneau' }).first().click();
  const opener = page.getByRole('button', { name: 'Configurer le widget' }).first();
  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(opener).toBeFocused();
});

/** Une lampe et un thermomètre en tête du panneau, et l'appui simple de la lampe lance un service. */
async function openSeeded(page: Page) {
  await page.route('**/api/config', async route => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    const body = await res.json();
    body.layouts.home.panels[0].widgets.unshift({ id: 'key-a', type: 'light', w: 2, h: 2 }, { id: 'key-b', type: 'sensor', w: 2, h: 2 });
    Object.assign(body.widgetConfigs.home, {
      'key-a': {
        type: 'light',
        entityId: 'light.salon',
        name: 'Lampe',
        icon: 'Sofa',
        tapAction: { action: 'call-service', service: 'light.toggle', entityId: 'light.salon' },
      },
      'key-b': { type: 'sensor', entityId: 'sensor.temperature_salon', name: 'Sonde' },
    });
    await route.fulfill({ response: res, json: body });
  });
  await open(page, 'dark');
}

async function editPanel(page: Page) {
  await page.getByRole('button', { name: 'Modifier le dashboard' }).click();
  await page.getByRole('button', { name: 'Modifier ce panneau' }).first().click();
}

test('« Détails » ouvre la fiche même si l’appui simple lance un service', async ({ page }) => {
  await openSeeded(page);
  const tile = page.locator('[data-widget-id="key-a"]');
  await expect(tile.getByRole('button', { name: /^Appui simple : / })).toHaveCount(1);
  await tile.getByRole('button', { name: /^Détails : / }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('en édition, les flèches déplacent et redimensionnent une tuile sans perdre le focus', async ({ page }) => {
  await openSeeded(page);
  await editPanel(page);
  const ids = () => page.locator('[data-widget-id]').evaluateAll(els => els.slice(0, 2).map(e => e.getAttribute('data-widget-id')));
  const tile = page.locator('[data-widget-id="key-a"]');
  const move = tile.getByRole('button', { name: /^Déplacer la tuile : / });
  await move.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(ids).toEqual(['key-b', 'key-a']);
  await expect(move).toBeFocused();

  const width = async () => (await tile.boundingBox())!.width;
  const before = await width();
  const resize = tile.getByRole('button', { name: 'Redimensionner', exact: true });
  await resize.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(width).toBeGreaterThan(before + 40);
  await expect(resize).toBeFocused();
});

test('en édition, Tab n’entre pas dans le contenu des tuiles', async ({ page }) => {
  await openSeeded(page);
  await editPanel(page);
  await page.locator('[data-widget-id="key-a"] [data-move-tile]').focus();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('[inert]'))).toBe(false);
    expect(await page.evaluate(() => /^(Détails|Appui)/.test(document.activeElement?.getAttribute('aria-label') ?? ''))).toBe(false);
  }
});

test('le choix d’icône se fait au clavier, et Échap ne ferme que lui', async ({ page }) => {
  await openSeeded(page);
  await editPanel(page);
  await page.locator('[data-widget-id="key-a"]').getByRole('button', { name: 'Configurer le widget' }).click();
  const dialog = page.getByRole('dialog');
  const icon = dialog.getByRole('button', { name: / : Sofa$/ });
  await icon.focus();
  await page.keyboard.press('Enter');
  const search = page.getByRole('textbox', { name: 'Rechercher' });
  await expect(icon).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(icon).toHaveAttribute('aria-expanded', 'false');
  await expect(dialog).toBeVisible();
  await expect(icon).toBeFocused();

  await page.keyboard.press('Enter');
  await search.fill('Bed');
  await page.getByRole('button', { name: 'Bed', exact: true }).press('Enter');
  await expect(dialog.getByRole('button', { name: / : Bed$/ })).toBeFocused();
});

test('la largeur d’un panneau se règle avec les flèches du clavier', async ({ page }) => {
  await openSeeded(page);
  await page.getByRole('button', { name: 'Modifier le dashboard' }).click();
  await page.getByRole('button', { name: 'Réglages du panneau' }).first().click();
  const wider = page.getByRole('button', { name: 'Plus large' });
  const columns = page.getByRole('dialog').getByText(/^\d+ col/);
  const before = parseInt((await columns.textContent())!);
  await wider.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => parseInt((await columns.textContent())!)).toBe(before + 1);
  await expect(wider).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => parseInt((await columns.textContent())!)).toBe(before);
});

test('aux limites de largeur et de hauteur, le focus reste et la flèche inverse répond', async ({ page }) => {
  await page.route('**/api/config', async route => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    const body = await res.json();
    const [first] = body.layouts.home.panels;
    body.layouts.home.panels.push({ id: 'dessous', cols: first.cols, below: true, widgets: [{ id: 'key-b', type: 'sensor', w: 2, h: 2 }] });
    await route.fulfill({ response: res, json: body });
  });
  await open(page, 'dark');
  await page.getByRole('button', { name: 'Modifier le dashboard' }).click();
  await page.getByRole('button', { name: 'Réglages du panneau' }).first().click();
  const dialog = page.getByRole('dialog');
  const columns = dialog.getByText(/^\d+ col/);
  const height = dialog.getByRole('spinbutton');
  const width = async () => parseInt((await columns.textContent())!);
  const share = async () => Number(await height.inputValue());

  for (const [name, key, back, read] of [
    ['Plus large', 'ArrowRight', 'ArrowLeft', width],
    ['Plus étroit', 'ArrowLeft', 'ArrowRight', width],
    ['Plus haut', 'ArrowUp', 'ArrowDown', share],
    ['Moins haut', 'ArrowDown', 'ArrowUp', share],
  ] as const) {
    const button = dialog.getByRole('button', { name });
    await button.focus();
    for (let i = 0; i < 12; i++) await page.keyboard.press(key);
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(button).toBeFocused();
    const limit = await read();
    // À la limite, le bouton ne fait plus rien, au clavier comme à la souris.
    await page.keyboard.press('Enter');
    await button.click({ force: true });
    expect(await read()).toBe(limit);
    await page.keyboard.press(back);
    await expect.poll(read).not.toBe(limit);
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute('aria-disabled', 'false');
  }
});

for (const phone of [false, true]) {
  test.describe(phone ? 'thermostat, téléphone' : 'thermostat, tablette', () => {
    if (phone) test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    /** Hauteur qui répond vraiment au centre d'un mode : le bord de la tuile coupe ce qui dépasse. */
    const zone = (page: Page, name: string) =>
      page
        .locator('[data-widget-id]')
        .getByRole('radio', { name, exact: true })
        .evaluate(el => {
          el.closest('[data-widget-id]')!.scrollIntoView({ block: 'center', behavior: 'instant' });
          const r = el.getBoundingClientRect();
          const ys: number[] = [];
          for (let y = Math.floor(r.y) - 80; y < r.bottom + 80; y++)
            if (el.contains(document.elementFromPoint(r.x + r.width / 2, y))) ys.push(y);
          return { top: Math.min(...ys), bottom: Math.max(...ys) + 1, height: ys.length };
        });

    test('en chauffage, « Arrêt » offre 44 px cliquables dans la tuile', async ({ page }) => {
      await open(page, 'dark');
      await expect.poll(async () => (await zone(page, 'Arrêt')).height).toBeGreaterThanOrEqual(44);
    });

    test('à l’arrêt, « Chauffage » au-dessus offre 44 px, à 8 px du mode actif', async ({ page }) => {
      await page.route('**/hassEntities.ts*', async route => {
        const res = await route.fetch();
        const body = (await res.text()).replace(/(['"]climate\.living_room['"], )(['"])heat\2/, '$1$2off$2');
        await route.fulfill({ response: res, body });
      });
      await open(page, 'dark');
      await expect.poll(async () => (await zone(page, 'Chauffage')).height).toBeGreaterThanOrEqual(44);
      const [above, active] = [await zone(page, 'Chauffage'), await zone(page, 'Arrêt')];
      expect(active.height).toBeGreaterThanOrEqual(44);
      expect(active.top - above.bottom).toBeGreaterThanOrEqual(8);
    });
  });
}
