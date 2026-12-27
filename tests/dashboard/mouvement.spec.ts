/**
 * « Réduire les animations » (réglage du système) : rien ne boucle ni ne glisse,
 * et tout reste visible et utilisable. Les durées et les courbes, elles, sont
 * gardées par `src/design/motion.test.ts`.
 */
import { expect, test, type Page } from './fixtures';

const WIDGETS: [string, number, number, Record<string, unknown>][] = [
  [
    'energy',
    4,
    3,
    {
      batteryLevelEntity: 'sensor.battery_level',
      batteryStateEntity: 'sensor.battery_state',
      solarProductionEntity: 'sensor.solar_production',
      gridInputPowerEntity: 'sensor.grid_power',
      homeOutputPowerEntity: 'sensor.home_power',
    },
  ],
  ['fan', 2, 2, { entityId: 'fan.bedroom' }],
  ['alarm', 3, 3, { entityId: 'alarm_control_panel.home_alarm' }],
];

/** Animations encore en cours : boucles ou mouvements de plus de 50 ms. */
const running = (page: Page) =>
  page.evaluate(
    () =>
      document.getAnimations().filter(a => {
        const { duration, iterations } = a.effect!.getComputedTiming();
        return iterations === Infinity || Number(duration) > 50;
      }).length + document.querySelectorAll('animate, animateTransform, animateMotion').length
  );

test.beforeEach(async ({ page }) => {
  await page.route('**/api/config', async route => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    const body = await res.json();
    body.layouts.home = {
      panels: [{ id: 'p', title: 'Salon', cols: 9, widgets: WIDGETS.map(([type, w, h]) => ({ id: `t-${type}`, type, w, h })) }],
    };
    body.widgetConfigs.home = Object.fromEntries(WIDGETS.map(([type, , , c]) => [`t-${type}`, { ...c, type }]));
    await route.fulfill({ response: res, json: body });
  });
});

async function openAll(page: Page) {
  await page.goto('/');
  const energy = page.locator('[data-widget-id="t-energy"]');
  await expect(energy).toBeVisible({ timeout: 15_000 });
  await energy.click({ position: { x: 140, y: 20 } });
  await expect(page.getByRole('dialog').getByText('En charge').first()).toBeVisible();
}

test('avec « réduire les animations », rien ne bouge et tout reste utilisable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAll(page);
  await expect.poll(() => running(page)).toBe(0);
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('[data-widget-id="t-alarm"]').getByRole('button', { name: 'Nuit', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: '5', exact: true })).toBeVisible();
  await expect.poll(() => running(page)).toBe(0);
});

test('sans le réglage, la batterie en charge s’anime', async ({ page }) => {
  // Sans ce témoin, compter zéro animation au-dessus ne prouverait rien.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openAll(page);
  // Une boucle dans la fiche : l'entrée du panneau, elle, ne tourne pas.
  const loops = () =>
    page.evaluate(
      () =>
        document.getAnimations().filter(a => a.effect!.getComputedTiming().iterations === Infinity).length +
        document.querySelectorAll('[role="dialog"] :is(animate, animateTransform, animateMotion)').length
    );
  await expect.poll(loops).toBeGreaterThan(0);
});
