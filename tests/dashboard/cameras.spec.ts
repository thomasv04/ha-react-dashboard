/**
 * Les caméras au grand écran : la page Caméras et la fiche d'une caméra, avec
 * un faux Frigate (`frigate.ts`). Souris, clavier, plein écran, largeurs de PC,
 * et ce qu'il reste sans Frigate.
 *
 * Run with: npm run test:e2e:dashboard
 */
import { test, expect, moveIntoShadowRoot, type Page, openOrganizer } from './fixtures';
import { mockFrigate } from './frigate';

/** La configuration servie porte une page Caméras. */
async function withCamerasPage(page: Page) {
  await page.route('**/api/config', async route => {
    if (route.request().method() !== 'GET') return route.fallback();
    const res = await route.fetch();
    const body = await res.json();
    body.pages.push({ id: 'cams', label: 'Caméras', icon: 'Video', type: 'cameras', order: 9 });
    await route.fulfill({ response: res, json: body });
  });
}

/** Les listes de lecture demandées à Frigate : quel clip, ou quel enregistrement. */
function vodRequests(page: Page) {
  const asked: string[] = [];
  void page.route('**/api/frigate/frigate/vod/**', route => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 404, body: '' });
  });
  return asked;
}

const frame = (page: Page) => page.getByTestId('camera-stage-frame');
const timeline = (page: Page) => page.getByRole('group', { name: 'Chronologie' });

async function openPage(page: Page) {
  await withCamerasPage(page);
  await page.goto('/#cams');
  await expect(page.getByRole('heading', { level: 1, name: /\S/ })).toBeVisible({ timeout: 20_000 });
}

const openGrid = (page: Page) => page.getByRole('button', { name: 'Grille des caméras' }).click();
const openEvents = (page: Page) => page.getByRole('button', { name: 'Événements', exact: true }).click();

async function pickCamera(page: Page, name: string) {
  await openGrid(page);
  await page.getByRole('list', { name: 'Toutes les caméras' }).getByRole('button', { name }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

async function openSheet(page: Page) {
  await page.goto('/');
  await page.locator('[data-widget-id="camera-seed"]').waitFor({ timeout: 20_000 });
  await page.locator('[data-widget-id="camera-seed"]').click();
  const sheet = page.getByTestId('more-info-modal');
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Rien ne dépasse de la page en largeur. */
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
});

test.describe('La page Caméras', () => {
  test('en édition, le menu de gauche l’ajoute, une seule fois', async ({ page }) => {
    await page.route('**/api/config', route => (route.request().method() === 'PUT' ? route.fulfill({ json: {} }) : route.fallback()));
    await mockFrigate(page);
    await page.goto('/');
    await openOrganizer(page);
    const add = page.getByRole('button', { name: 'Ajouter la page Caméras' });
    await add.click();
    await expect(page.getByRole('navigation').getByRole('button', { name: 'Caméras' })).toBeVisible();
    await expect(add).toHaveCount(0);
  });

  test('un événement de la liste lit son clip, sur sa caméra ; « Revenir au direct » ramène au direct', async ({ page }) => {
    const asked = vodRequests(page);
    await mockFrigate(page);
    await openPage(page);
    await openEvents(page);
    const list = page.getByRole('complementary', { name: 'Événements caméra' });
    await list.getByRole('button', { name: /Colis/ }).last().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sonnette' })).toBeVisible();
    await expect.poll(() => asked).toContain('/api/frigate/frigate/vod/event/e2/index.m3u8');
    await expect(timeline(page).getByRole('button', { name: /^Colis/ })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Revenir au direct' }).click();
    await expect(frame(page).getByText('Direct', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Revenir au direct' })).toHaveCount(0);
  });

  test('l’étage et la catégorie filtrent les caméras et les événements', async ({ page }) => {
    await mockFrigate(page);
    await openPage(page);
    await openEvents(page);
    const list = page.getByRole('complementary', { name: 'Événements caméra' });
    await expect(list.getByRole('listitem')).toHaveCount(6);
    await list.getByRole('button', { name: /^3\s*Personne/ }).click();
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await openGrid(page);
    await page.getByRole('button', { name: 'Étage', exact: true }).click();
    await openEvents(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Couloir' })).toBeVisible();
    await expect(list.getByRole('listitem')).toHaveCount(0);
  });

  test('la frise à la souris : glisser lit l’enregistrement, la molette ne lance rien', async ({ page }) => {
    const asked = vodRequests(page);
    await mockFrigate(page);
    await openPage(page);
    await pickCamera(page, 'Sonnette');
    const strip = timeline(page);
    const box = (await strip.boundingBox())!;
    const y = box.y + box.height - 8;

    // Recalée sur la caméra choisie, la frise ne bouge plus.
    const scrollLeft = () => strip.evaluate(el => el.scrollLeft);
    let before = -1;
    await expect.poll(async () => before === (before = await scrollLeft())).toBe(true);
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.wheel(0, -300);
    await expect.poll(scrollLeft).toBeLessThan(before);
    await page.waitForTimeout(600);
    expect(asked).toEqual([]);

    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 250, y, { steps: 5 });
    await expect(page.getByTestId('timeline-marker')).toBeVisible();
    const clock = page.getByTestId('scrub-clock');
    await expect(clock).toBeVisible();
    await expect(clock).toHaveAttribute('data-time', /^\d\d:\d\d$/);
    await page.mouse.up();
    await expect(page.getByTestId('timeline-marker')).toBeHidden();
    await expect(clock).toBeHidden();
    await expect.poll(() => asked.filter(p => p.includes('/vod/sonnette/start/')).length).toBeGreaterThan(0);
    await expect(frame(page).getByText(/^Enregistrement/)).toBeVisible();
  });

  test('vignettes de la frise : seules celles en vue se chargent, et on la fait glisser en les prenant', async ({ page }) => {
    const thumbs: string[] = [];
    page.on('request', r => r.url().includes('/thumbnail.jpg') && thumbs.push(r.url()));
    vodRequests(page);
    await mockFrigate(page);
    await openPage(page);
    await pickCamera(page, 'Sonnette');
    const blocks = timeline(page).getByRole('button');
    const loaded = (i: number) =>
      blocks.nth(i).evaluate(b => {
        const img = b.querySelector('img');
        return !!img && img.complete && img.naturalWidth > 0;
      });
    await expect.poll(() => loaded(0)).toBe(true);
    expect(await loaded(3)).toBe(false);

    const box = (await blocks.first().boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await page.mouse.move(box.x + 20, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 220, box.y + 20, { steps: 5 });
    await expect(page.getByTestId('scrub-clock')).toBeVisible();
    await page.mouse.up();
    await expect(frame(page).getByText(/^Enregistrement/)).toBeVisible();
  });

  test('un bouton lâché au-dessus de la frise : au retour, le survol ne la déplace pas', async ({ page }) => {
    await mockFrigate(page);
    await openPage(page);
    await pickCamera(page, 'Sonnette');
    const strip = timeline(page);
    const scrollLeft = () => strip.evaluate(el => el.scrollLeft);
    let before = -1;
    await expect.poll(async () => before === (before = await scrollLeft())).toBe(true);
    const box = (await strip.boundingBox())!;
    const x = box.x + box.width / 2;
    await page.mouse.move(x, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(x, box.y - 60);
    await page.mouse.up();
    await page.mouse.move(x, box.y + 8);
    await page.mouse.move(x + 250, box.y + 8, { steps: 5 });
    await expect(page.getByTestId('timeline-marker')).toBeHidden();
    expect(await scrollLeft()).toBe(before);
  });

  test('« Image », le dernier clip, puis « Suivant » : le direct revient', async ({ page }) => {
    vodRequests(page);
    await mockFrigate(page);
    await openPage(page);
    await pickCamera(page, 'Sonnette');
    const capture = frame(page).locator('img[alt="Image"]');
    await page.getByRole('button', { name: 'Image', exact: true }).click();
    await expect(capture).toBeVisible();
    await expect(page.getByRole('button', { name: 'Direct', exact: true, pressed: true })).toHaveCount(0);
    await timeline(page).getByRole('button').first().click();
    await page.getByRole('button', { name: 'Événement suivant' }).click();
    await expect(frame(page).getByText('Direct', { exact: true })).toBeVisible();
    await expect(capture).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Direct', exact: true, pressed: true })).toHaveCount(2);
  });

  test('la frise au clavier : flèches d’un événement à l’autre, Entrée le lit', async ({ page }) => {
    const asked = vodRequests(page);
    await mockFrigate(page);
    await openPage(page);
    await pickCamera(page, 'Sonnette');
    const blocks = timeline(page).getByRole('button');
    await expect(blocks).toHaveCount(4);
    await blocks.first().focus();
    await page.keyboard.press('ArrowLeft');
    await expect(blocks.nth(1)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => asked).toContain('/api/frigate/frigate/vod/event/e2/index.m3u8');
    await page.keyboard.press('Home');
    await expect(blocks.last()).toBeFocused();
    await expect(blocks.last()).toBeInViewport();
  });

  test('le plein écran couvre l’écran, puis rend la mise en page', async ({ page }) => {
    await mockFrigate(page);
    await openPage(page);
    const before = (await frame(page).boundingBox())!;
    await page.getByRole('button', { name: 'Plein écran' }).click();
    await expect.poll(async () => (await frame(page).boundingBox())!.width).toBe(1440);
    await page.getByRole('button', { name: 'Quitter le plein écran' }).click();
    await expect.poll(async () => await frame(page).boundingBox()).toEqual(before);
  });

  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
    [1280, 640],
    [1024, 768],
    [800, 900],
  ]) {
    test(`rien ne déborde en ${width} × ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await mockFrigate(page);
      await openPage(page);
      await pickCamera(page, 'Sonnette');
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const image = (await frame(page).boundingBox())!;
      expect(image.width).toBeGreaterThan(400);
      expect(image.height).toBeGreaterThan(200);
      // Au grand écran, l'image, la frise et la liste se voient ensemble, sans défiler.
      if (width >= 1024 && height >= 700) {
        await expect(timeline(page)).toBeInViewport({ ratio: 1 });
        await openEvents(page);
        await expect(page.getByRole('complementary', { name: 'Événements caméra' })).toBeInViewport({ ratio: 1 });
      }
    });
  }

  test('Frigate tombé : le dit, et la page reste', async ({ page }) => {
    await mockFrigate(page, { down: true });
    await openPage(page);
    await expect(page.getByRole('status').filter({ hasText: 'Frigate ne répond pas' })).toBeVisible();
    await expect(page.getByText('Caméra non disponible').first()).toBeVisible();
    await expect(timeline(page)).toHaveCount(0);
  });

  test('Frigate muet, sans refus : la page finit par le dire et garde le direct', async ({ page }) => {
    await mockFrigate(page, { silent: true });
    await openPage(page);
    await expect(page.getByRole('status').filter({ hasText: 'Frigate ne répond pas' })).toBeVisible({ timeout: 20_000 });
    await expect(frame(page).locator('img').first()).toBeVisible();
  });

  test('événements injoignables : le direct et la capture restent', async ({ page }) => {
    await mockFrigate(page, { eventsDown: true });
    await openPage(page);
    await expect(page.getByRole('status').filter({ hasText: 'Frigate ne répond pas' })).toBeVisible();
    await expect(frame(page).locator('img').first()).toBeVisible();
    await page.getByRole('button', { name: 'Image', exact: true }).click();
    await expect(frame(page).locator('img[src*="/api/camera_proxy/"]')).toBeVisible();
  });
});

test.describe('La fiche d’une caméra', () => {
  /** La tuile de la page d'accueil montre une caméra Frigate. */
  async function withFrigateTile(page: Page) {
    await page.route('**/api/config', async route => {
      if (route.request().method() !== 'GET') return route.fallback();
      const res = await route.fetch();
      const body = await res.json();
      body.widgetConfigs.home['camera-seed'] = { type: 'camera', cameras: [{ entityId: 'camera.sonnette_frigate', name: 'Sonnette' }] };
      await route.fulfill({ response: res, json: body });
    });
  }

  test('vidéo, frise et événements ; un bloc lit son clip, puis retour au direct', async ({ page }) => {
    const asked = vodRequests(page);
    await mockFrigate(page);
    await withFrigateTile(page);
    const sheet = await openSheet(page);
    await expect(sheet.getByRole('listitem')).toHaveCount(4);
    // La liste arrivée à côté a rétréci la frise : elle est restée sur maintenant.
    await expect
      .poll(() => sheet.getByRole('group', { name: 'Chronologie' }).evaluate(el => el.scrollWidth - el.clientWidth - el.scrollLeft))
      .toBeLessThan(2);
    await sheet
      .getByRole('group', { name: 'Chronologie' })
      .getByRole('button', { name: /^Personne/ })
      .first()
      .click();
    await expect.poll(() => asked).toContain('/api/frigate/frigate/vod/event/e1/index.m3u8');
    await sheet.getByRole('button', { name: 'Revenir au direct' }).click();
    await expect(sheet.getByRole('button', { name: 'Revenir au direct' })).toHaveCount(0);
  });

  test('Échap quitte le plein écran sans fermer la fiche', async ({ page }) => {
    await mockFrigate(page);
    await withFrigateTile(page);
    const sheet = await openSheet(page);
    await sheet.getByRole('button', { name: 'Plein écran' }).click();
    await expect.poll(async () => (await frame(page).boundingBox())!.width).toBe(1440);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await frame(page).boundingBox())!.width).toBeLessThan(1100);
    await expect(sheet).toBeVisible();
  });

  // Le navigateur met parfois du temps à entrer en plein écran : la sortie demandée entre-temps compte (#155).
  for (const leave of ['Échap', 'le bouton'])
    test(`${leave} quitte aussi un plein écran encore en train de s'ouvrir`, async ({ page }) => {
      await page.addInitScript(() => {
        const request = Element.prototype.requestFullscreen;
        Element.prototype.requestFullscreen = async function (options) {
          await new Promise(done => setTimeout(done, 400));
          await request.call(this, options);
          document.documentElement.dataset.fullscreenEntered = 'true';
        };
      });
      await mockFrigate(page);
      await withFrigateTile(page);
      const sheet = await openSheet(page);
      await sheet.getByRole('button', { name: 'Plein écran' }).click();
      if (leave === 'Échap') await page.keyboard.press('Escape');
      else await sheet.getByRole('button', { name: 'Quitter le plein écran' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-fullscreen-entered', 'true');
      await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
      await expect.poll(async () => (await frame(page).boundingBox())!.width).toBeLessThan(1100);
      await expect(sheet).toBeVisible();
    });

  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
    [1024, 768],
    [800, 900],
  ]) {
    test(`tient dans ${width} × ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await mockFrigate(page);
      await withFrigateTile(page);
      const sheet = await openSheet(page);
      await expect(sheet.getByRole('listitem').first()).toBeAttached();
      await expect.poll(async () => (await sheet.boundingBox())!.x).toBeGreaterThanOrEqual(0);
      const box = (await sheet.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await expect(sheet.getByRole('group', { name: 'Chronologie' })).toBeInViewport({ ratio: 1 });
    });
  }

  test('caméra sans Frigate : le direct, la capture, et un mot sur ce qui manque', async ({ page }) => {
    await mockFrigate(page);
    const sheet = await openSheet(page);
    await expect(sheet.getByRole('status')).toBeVisible();
    await expect(sheet.getByRole('group', { name: 'Chronologie' })).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Image', exact: true }).click();
    await expect(sheet.locator('img[src*="/api/camera_proxy/camera.front_door"]')).toBeVisible();
  });
});

test('dans la carte Lovelace (shadow root), la page répond à la souris et le plein écran revient', async ({ page }) => {
  const asked = vodRequests(page);
  await mockFrigate(page);
  await openPage(page);
  await moveIntoShadowRoot(page);
  await pickCamera(page, 'Sonnette');
  await timeline(page)
    .getByRole('button', { name: /^Colis/ })
    .click();
  await expect.poll(() => asked).toContain('/api/frigate/frigate/vod/event/e2/index.m3u8');
  await page.getByRole('button', { name: 'Plein écran' }).click();
  await expect.poll(async () => (await frame(page).boundingBox())!.width).toBe(1440);
  await page.getByRole('button', { name: 'Quitter le plein écran' }).click();
  // La page va d'un bord à l'autre elle aussi : c'est le bouton qui dit qu'on est sorti.
  await expect(page.getByRole('button', { name: 'Plein écran' })).toBeVisible();
});
