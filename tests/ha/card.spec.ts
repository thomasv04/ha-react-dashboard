/**
 * La carte dans un vrai Home Assistant : rendue par Lovelace dans la shadow root
 * de `hui-panel-view`, configurée par l'intégration, branchée sur le WebSocket.
 *
 * Run with: npm run test:ha
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import { accessToken, ALARM, CONFIG_API, DASHBOARD, enterEdit, LIGHT, SEED } from './seed';

const headers = () => ({ Authorization: `Bearer ${accessToken()}` });

// Les locators de Playwright traversent les shadow roots ouvertes de HA.
const tiles = (page: Page) => page.locator('ha-react-dashboard-panel [data-panel-grid] > [data-widget-id]');
const order = (page: Page) => tiles(page).evaluateAll(els => els.map(el => (el as HTMLElement).dataset.widgetId));
const seedOrder = SEED.layouts.home.panels[0].widgets.map(w => w.id);

test.beforeEach(async ({ page, request }) => {
  // Chaque test repart de la configuration amorcée.
  expect((await request.put(CONFIG_API, { headers: headers(), data: SEED })).ok()).toBeTruthy();
  await page.goto(DASHBOARD);
  await expect(tiles(page)).toHaveCount(seedOrder.length, { timeout: 30_000 });
});

test('la carte affiche les tuiles de la configuration', async ({ page }) => {
  expect(await order(page)).toEqual(seedOrder);
  await expect(page.getByText("Custom element doesn't exist")).toHaveCount(0);
});

test('l’état du thème posé sur <html> est recopié dans la shadow root', async ({ page }) => {
  // Le conteneur de l'app, enfant de la carte, vit dans la shadow root de la vue.
  const container = page.locator('ha-react-dashboard-panel > div');
  const html = page.locator('html');
  await expect(container).toHaveAttribute('data-theme', (await html.getAttribute('data-theme'))!);

  // Thème sombre et réglages par défaut : `<html>` n'a encore aucune classe à
  // recopier. Une classe `perf-*` posée comme le fait `ThemeContext` doit suivre.
  await page.evaluate(() => document.documentElement.classList.add('perf-no-shadows'));
  await expect(container).toHaveClass(/\bperf-no-shadows\b/);
});

test('la tuile d’une lampe suit et pilote la vraie entité', async ({ page, request }) => {
  const state = async () => (await (await request.get(`/api/states/${LIGHT}`, { headers: headers() })).json()).state;
  const toggle = page.locator('ha-react-dashboard-panel [data-widget-id="light-bed"] button[aria-pressed]');

  // HA → carte : un service appelé ailleurs se voit sur la tuile.
  await request.post('/api/services/light/turn_off', { headers: headers(), data: { entity_id: LIGHT } });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await request.post('/api/services/light/turn_on', { headers: headers(), data: { entity_id: LIGHT } });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  // Carte → HA.
  await toggle.click();
  await expect.poll(state).toBe('off');
});

test('une tuile dont l’entité est indisponible le dit, puis revient', async ({ page, request }) => {
  const tile = page.locator('ha-react-dashboard-panel [data-widget-id="light-bed"]');
  const setState = (state: string) => request.post(`/api/states/${LIGHT}`, { headers: headers(), data: { state } });

  await setState('unavailable');
  await expect(tile.locator('[data-unavailable]')).toBeVisible();
  await expect(tile).toContainText('Indisponible');

  await setState('off');
  await expect(tile.locator('[data-unavailable]')).toHaveCount(0);
});

test('une alarme déclenchée se désarme au pavé de la card', async ({ page, request }) => {
  const state = async () => (await (await request.get(`/api/states/${ALARM}`, { headers: headers() })).json()).state;
  const tile = page.locator('ha-react-dashboard-panel [data-widget-id="alarm-security"]');

  // L'état seul est forcé : l'alarme de `demo`, elle, reste désarmée et
  // réécrira le sien en traitant le code.
  await request.post(`/api/states/${ALARM}`, {
    headers: headers(),
    data: { state: 'triggered', attributes: { friendly_name: 'Security' } },
  });
  await expect(tile.getByText('Intrusion')).toBeVisible();
  await expect(tile).toContainText("à l'instant");
  await page.screenshot({ path: 'test-results/alarm-triggered.png' });

  for (const k of ['1', '2', '3', '4']) await tile.getByRole('button', { name: k, exact: true }).click();
  await tile.getByRole('button', { name: 'Désarmer' }).click();
  await expect.poll(state).toBe('disarmed');
});

test('une tuile déplacée en édition est enregistrée dans l’intégration', async ({ page, request }) => {
  await enterEdit(page);

  const a = (await tiles(page).nth(0).boundingBox())!;
  const b = (await tiles(page).nth(1).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.75, b.y + b.height / 2, { steps: 10 });
  await page.waitForTimeout(100);
  await page.mouse.up();

  const [first, second, ...rest] = seedOrder;
  await expect.poll(() => order(page)).toEqual([second, first, ...rest]);
  await page.getByRole('button', { name: 'Terminé' }).click();

  const saved = async () => {
    const config = await (await request.get(CONFIG_API, { headers: headers() })).json();
    return config.layouts.home.panels[0].widgets.map((w: { id: string }) => w.id);
  };
  await expect.poll(saved).toEqual([second, first, ...rest]);

  await page.reload();
  await expect.poll(() => order(page), { timeout: 30_000 }).toEqual([second, first, ...rest]);
});

test('les écrans ouverts par-dessus couvrent la page, avec leurs styles', async ({ page, request }) => {
  const config = structuredClone(SEED) as { pages: object[]; layouts: Record<string, object> };
  config.pages.push({ id: 'cams', label: 'Caméras', icon: 'Cctv', type: 'cameras', order: 1 });
  config.layouts.cams = { panels: [] };
  expect((await request.put(CONFIG_API, { headers: headers(), data: config })).ok()).toBeTruthy();
  await page.reload();
  await expect(tiles(page)).toHaveCount(seedOrder.length, { timeout: 30_000 });
  const { width, height } = page.viewportSize()!;
  const covers = async (screen: Locator) => {
    await expect(screen).toBeVisible();
    await expect.poll(() => screen.boundingBox()).toEqual({ x: 0, y: 0, width, height });
  };

  // Le menu d'un widget, puis ses tailles.
  const box = (await tiles(page).nth(0).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 24);
  await page.mouse.down();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.mouse.up();
  await page.getByRole('menuitem', { name: 'Redimensionner' }).click();
  const sizes = page.getByRole('dialog', { name: 'Choisissez une nouvelle taille pour ce widget' });
  await expect(sizes).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/ha-tailles.png' });
  await page.keyboard.press('Escape');
  await expect(sizes).toHaveCount(0);

  await enterEdit(page);
  await page.getByRole('button', { name: 'Ajouter un widget' }).click();
  const gallery = page.getByRole('dialog', { name: 'Galerie de widgets' });
  await covers(gallery);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/ha-galerie.png' });
  await gallery.getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('button', { name: 'Terminé' }).click();
  await expect(page.getByRole('button', { name: 'Terminé' })).toHaveCount(0);

  await page.getByTitle('Réglages rapides').click();
  await expect(page.getByRole('dialog', { name: 'Réglages rapides' }).getByRole('slider', { name: 'Luminosité' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/ha-reglages-rapides.png' });
  await page.keyboard.press('Escape');

  await page
    .getByRole('button', { name: /^Notifications/ })
    .last()
    .click();
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/ha-notifications.png' });
  await page.keyboard.press('Escape');

  await page.getByRole('navigation', { name: 'Pages', exact: true }).getByRole('button', { name: 'Caméras' }).click();
  await covers(page.locator('ha-react-dashboard-panel .ds-dark'));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/ha-cameras.png' });
});

test('une configuration changée ailleurs s’affiche au rechargement', async ({ page, request }) => {
  // Un autre appareil enregistre : ici, l'API directement.
  const reversed = structuredClone(SEED);
  reversed.layouts.home.panels[0].widgets.reverse();
  expect((await request.put(CONFIG_API, { headers: headers(), data: reversed })).ok()).toBeTruthy();

  await page.reload();
  await expect.poll(() => order(page), { timeout: 30_000 }).toEqual([...seedOrder].reverse());
});

test('un événement émis par Home Assistant ouvre la modale dans la carte', async ({ page, request }) => {
  const fired = await request.post('/api/events/ha_dashboard_modal', {
    headers: headers(),
    data: { title: 'Venu de HA', content: 'Par l’API REST' },
  });
  expect(fired.ok()).toBeTruthy();
  await expect(page.getByRole('dialog', { name: 'Venu de HA' })).toBeVisible();
});

test('le bac à sable envoie un vrai événement, et le toast reste visible à côté de la feuille', async ({ page }) => {
  await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
  await page.getByRole('button', { name: 'Outils de développement' }).click();
  const sheet = page.getByTestId('devtools-sheet');
  await sheet.getByRole('radio', { name: 'Toast' }).click();
  await sheet.getByRole('textbox', { name: 'Titre' }).fill('Aller-retour par HA');
  await sheet.getByTestId('devtools-send').click();

  await expect(sheet.getByRole('status').filter({ hasText: 'Envoyé' })).toBeVisible();
  const toast = page.getByRole('status').filter({ hasText: 'Aller-retour par HA' });
  await expect(toast).toBeVisible();
  await page.waitForTimeout(500);

  // En mode carte, l'arbre vit dans une shadow root isolée : le toast passait
  // derrière la feuille portée dans le `body`. Le point central du toast doit
  // lui appartenir — et la feuille ne doit pas le recouvrir.
  const box = (await toast.boundingBox())!;
  const sheetBox = (await page.getByRole('dialog', { name: 'Outils de développement' }).boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(sheetBox.x);
  const onTop = await page.evaluate(
    ([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return !!hit?.closest('[role="status"]');
    },
    [box.x + box.width / 2, box.y + box.height / 2]
  );
  expect(onTop).toBe(true);
});

test('une notification envoyée par le bac à sable entre dans le tiroir', async ({ page }) => {
  await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
  await page.getByRole('button', { name: 'Outils de développement' }).click();
  const sheet = page.getByTestId('devtools-sheet');
  await sheet.getByRole('radio', { name: 'Notification' }).click();
  await sheet.getByRole('textbox', { name: 'Titre' }).fill('Reçue par HA');
  await sheet.getByTestId('devtools-send').click();

  await expect(sheet.getByTestId('devtools-drawer').getByText('Reçue par HA')).toBeVisible();
});
