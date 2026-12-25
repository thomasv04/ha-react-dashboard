/**
 * Les clips Frigate qui ne viennent pas, et le filtre rapide de la carte
 * « Événements caméra » : de vrais appuis, au téléphone (où l'image capture le
 * doigt pour zoomer) comme au grand écran.
 *
 * Run with: npm run test:e2e:dashboard
 */
import { test, expect, moveIntoShadowRoot, type Page } from './fixtures';
import { mockFrigate } from './frigate';

/** Frigate refuse chaque clip ; rend les adresses demandées. */
async function brokenClips(page: Page) {
  const asked: string[] = [];
  await page.route('**/api/frigate/frigate/vod/**', route => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 404, body: '' });
  });
  return asked;
}

/** La page d'accueil porte une carte « Événements caméra ». */
async function withEventsCard(page: Page) {
  await page.route('**/api/config', async route => {
    if (route.request().method() !== 'GET') return route.fallback();
    const res = await route.fetch();
    const body = await res.json();
    body.layouts.home.panels[0].widgets.unshift({ id: 'events-seed', type: 'camera_events', w: 6, h: 4 });
    body.widgetConfigs.home['events-seed'] = { type: 'camera_events' };
    await route.fulfill({ response: res, json: body });
  });
}

/** Voir la photo, puis redemander la vidéo : la photo part, l'échec revient (Frigate refuse toujours). */
async function photoThenRetry(page: Page, asked: string[]) {
  const retry = page.getByRole('button', { name: 'Réessayer' });
  await expect(retry).toBeVisible();
  const before = asked.length;
  await retry.click();
  await expect.poll(() => asked.length).toBeGreaterThan(before);

  await page.getByRole('button', { name: 'Voir la photo' }).click();
  const photo = page.getByRole('img', { name: 'Photo', exact: true });
  await expect(photo).toBeVisible();
  await expect(photo).toHaveAttribute('src', /e1\/snapshot\.jpg/);

  const shown = asked.length;
  await retry.click();
  await expect(photo).toHaveCount(0);
  await expect.poll(() => asked.length).toBeGreaterThan(shown);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
  await mockFrigate(page);
});

test.describe('Au téléphone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('un clip refusé propose de réessayer et de voir la photo', async ({ page }) => {
    const asked = await brokenClips(page);
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Caméras' }).click();
    await page
      .getByRole('button', { name: /Thomas/ })
      .first()
      .click();
    await photoThenRetry(page, asked);
  });
});

test.describe('Au grand écran', () => {
  test('un clip refusé propose de réessayer et de voir la photo', async ({ page }) => {
    const asked = await brokenClips(page);
    await withEventsCard(page);
    await page.goto('/');
    await page
      .locator('[data-widget-id="events-seed"]')
      .getByRole('button', { name: /^Personne sonnette/ })
      .first()
      .click();
    await photoThenRetry(page, asked);
  });

  for (const shadow of [false, true]) {
    test(`« Personne » filtre les vignettes d’un appui, un second les rend${shadow ? ', en panneau HA' : ''}`, async ({ page }) => {
      await withEventsCard(page);
      await page.goto('/');
      const card = page.locator('[data-widget-id="events-seed"]');
      const tiles = card.locator('img');
      await expect(tiles).toHaveCount(6);
      if (shadow) await moveIntoShadowRoot(page);

      const person = card.getByRole('button', { name: 'Personne 3' });
      await person.click();
      await expect(person).toHaveAttribute('aria-pressed', 'true');
      await expect(tiles).toHaveCount(3);
      // Les autres compteurs gardent leur total, et passent d'un filtre à l'autre.
      await card.getByRole('button', { name: 'Colis 1' }).click();
      await expect(tiles).toHaveCount(1);
      await card.getByRole('button', { name: 'Colis 1' }).click();
      await expect(tiles).toHaveCount(6);
    });
  }
});
