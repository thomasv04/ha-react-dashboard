/**
 * La tuile Alarme arme et désarme à toutes ses tailles, sans rien rogner. Sur
 * deux rangées, sa taille minimale, elle n'avait plus aucun bouton (#125).
 *
 * Run with: npm run test:e2e:dashboard
 */
import { test, expect, type Page } from './fixtures';

const MODES = ['disarm', 'home', 'away', 'night', 'vacation'];
const LABELS = ['Désarmer', 'Domicile', 'Absent', 'Nuit', 'Vacances'];

/** Une tuile par taille et par nombre de modes, en tête du panneau. */
async function openTiles(page: Page, sizes: [number, number][]) {
  await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
  await page.route('**/api/config', async route => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    const body = await res.json();
    const tiles = sizes.flatMap(([w, h]) => [4, 5].map(modes => ({ id: `alarm-${w}x${h}-${modes}`, type: 'alarm', w, h, modes })));
    body.layouts.home.panels[0].widgets = tiles.map(({ id, type, w, h }) => ({ id, type, w, h }));
    for (const { id, modes } of tiles) {
      body.widgetConfigs.home[id] = {
        type: 'alarm',
        entityId: 'alarm_control_panel.home_alarm',
        name: 'Alarme maison',
        armModes: MODES.slice(0, modes),
      };
    }
    await route.fulfill({ response: res, json: body });
  });
  await page.goto('/');
  await page.waitForSelector('[data-widget-id^="alarm-"]', { timeout: 15_000 });
}

async function expectUsable(page: Page, id: string, modes: number) {
  const tile = page.locator(`[data-widget-id="${id}"]`);
  await tile.scrollIntoViewIfNeeded();
  const cell = (await tile.boundingBox())!;
  for (const name of LABELS.slice(0, modes)) {
    const button = tile.getByRole('button', { name, exact: true });
    await expect(button, `${id} : ${name}`).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.x, `${id} : ${name} à gauche`).toBeGreaterThanOrEqual(cell.x);
    expect(box.x + box.width, `${id} : ${name} à droite`).toBeLessThanOrEqual(cell.x + cell.width);
    expect(box.y, `${id} : ${name} en haut`).toBeGreaterThanOrEqual(cell.y);
    expect(box.y + box.height, `${id} : ${name} en bas`).toBeLessThanOrEqual(cell.y + cell.height);
    // Assez large pour le doigt, icône comprise.
    expect(box.width, `${id} : largeur de ${name}`).toBeGreaterThanOrEqual(24);
    expect(box.height, `${id} : hauteur de ${name}`).toBeGreaterThanOrEqual(40);
  }
  // Ni le nom ni l'état ne chevauchent les modes, et rien ne dépasse de la card.
  const state = (await tile.getByText('Désarmé', { exact: true }).boundingBox())!;
  const first = (await tile.getByRole('button', { name: 'Désarmer', exact: true }).boundingBox())!;
  expect(state.y + state.height, `${id} : l'état passe sous les modes`).toBeLessThanOrEqual(first.y);
  const overflow = await tile.evaluate(
    el =>
      [el, ...el.querySelectorAll<HTMLElement>('div')].filter(
        e => e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 0 && !e.matches('.truncate')
      ).length
  );
  expect(overflow, `${id} : contenu rogné`).toBe(0);
}

test('sur tablette, les modes tiennent sur deux rangées et au-delà', async ({ page }) => {
  const sizes: [number, number][] = [
    [2, 2],
    [3, 2],
    [4, 2],
    [3, 3],
    [4, 4],
  ];
  await openTiles(page, sizes);
  for (const [w, h] of sizes) for (const modes of [4, 5]) await expectUsable(page, `alarm-${w}x${h}-${modes}`, modes);

  // Et ils servent : la nuit ouvre le pavé.
  await page.locator('[data-widget-id="alarm-2x2-4"]').getByRole('button', { name: 'Nuit', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

for (const [name, width, height] of [
  ['debout', 390, 844],
  ['couché', 844, 390],
] as const) {
  test(`sur téléphone ${name}, les modes tiennent sur deux rangées`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openTiles(page, [
      [2, 2],
      [4, 2],
    ]);
    for (const w of [2, 4]) for (const modes of [4, 5]) await expectUsable(page, `alarm-${w}x2-${modes}`, modes);
  });
}
