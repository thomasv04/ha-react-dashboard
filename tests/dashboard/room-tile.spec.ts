/**
 * La tuile Pièce montre toutes ses commandes, entières. À sa taille par défaut
 * (2×2), la troisième sortait de la card (#93).
 *
 * Run with: npm run test:e2e:dashboard
 */
import { test, expect, type Page } from './fixtures';

const DOMAINS = ['light', 'cover', 'climate'];
const LABELS = ['Lumières', 'Volets', 'Chauffage'];
const SIZES: [number, number][] = [
  [2, 2],
  [3, 2],
  [4, 2],
];

async function openTiles(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('ha-dashboard-tour-done', 'true');
    const entities = ['light.salon', 'cover.volet_salon', 'climate.living_room'].map(entity_id => ({
      entity_id,
      state: 'off',
      attributes: {},
    }));
    Object.assign(window, { __mockAreas: [{ area_id: 'salon', name: 'Salon', entities }] });
  });
  await page.route('**/api/config', async route => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    const body = await res.json();
    body.layouts.home.panels[0].widgets = SIZES.map(([w, h]) => ({ id: `room-${w}x${h}`, type: 'room', w, h }));
    for (const [w, h] of SIZES) {
      body.widgetConfigs.home[`room-${w}x${h}`] = { type: 'room', label: 'Salon', icon: 'Sofa', area: 'salon', areaControls: DOMAINS };
    }
    await route.fulfill({ response: res, json: body });
  });
  await page.goto('/');
  await page.waitForSelector('[data-widget-id^="room-"]', { timeout: 15_000 });
}

for (const [name, width, height] of [
  ['tablette', 1280, 800],
  ['grand écran', 1920, 1080],
  ['téléphone debout', 390, 844],
  ['petit téléphone', 360, 740],
  ['téléphone étroit', 320, 568],
  ['téléphone couché', 844, 390],
] as const) {
  test(`${name} : aucune commande de la pièce n'est coupée`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openTiles(page);
    for (const [w, h] of SIZES) {
      const id = `room-${w}x${h}`;
      const tile = page.locator(`[data-widget-id="${id}"]`);
      await tile.scrollIntoViewIfNeeded();
      const cell = (await tile.boundingBox())!;
      for (const label of LABELS) {
        const button = tile.getByRole('button', { name: label, exact: true });
        await expect(button, `${id} : ${label}`).toBeVisible();
        const box = (await button.boundingBox())!;
        expect(box.x, `${id} : ${label} à gauche`).toBeGreaterThanOrEqual(cell.x);
        expect(box.x + box.width, `${id} : ${label} à droite`).toBeLessThanOrEqual(cell.x + cell.width);
        expect(box.y + box.height, `${id} : ${label} en bas`).toBeLessThanOrEqual(cell.y + cell.height);
        // Assez large pour le doigt.
        expect(box.width, `${id} : largeur de ${label}`).toBeGreaterThanOrEqual(36);
        // La rangée défile et rogne ce qui dépasse : le bouton doit y tenir sans défiler.
        const clipped = await button.evaluate(el => {
          const row = el.parentElement!.getBoundingClientRect();
          return el.getBoundingClientRect().right > row.right + 0.5;
        });
        expect(clipped, `${id} : ${label} rogné par la rangée`).toBe(false);
        // Un libellé affiché l'est en entier ; sinon l'icône reste seule.
        const cut = await button.evaluate(el =>
          [...el.querySelectorAll('span')].some(s => s.clientWidth > 0 && s.scrollWidth > s.clientWidth)
        );
        expect(cut, `${id} : ${label} tronqué`).toBe(false);
      }
    }
  });
}
