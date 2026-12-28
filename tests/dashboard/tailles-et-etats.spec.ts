/**
 * Chaque écran tient du petit téléphone au grand écran, dit quand il est vide ou en panne, et une
 * tuile qui casse n'emporte pas les autres. La suite tourne sinon à une seule taille, 1440 × 900.
 */
import { test, expect, type Page } from './fixtures';
import { auditLayout } from './audit-mise-en-page';

const LONG = 'Capteur de température et d’humidité de la chambre des enfants';
/** Une tuile par type d'appareil dont l'état se lit en clair. */
type Tile = [type: string, w: number, h: number, config: Record<string, unknown>];
const TILES: Tile[] = [
  ['alarm', 3, 3, { entityId: 'alarm_control_panel.home_alarm' }],
  ['light', 3, 2, { entityId: 'light.salon' }],
  ['sensor', 3, 2, { entityId: 'sensor.bedroom_temperature' }],
  ['thermostat', 3, 3, { entityId: 'climate.living_room' }],
  ['lock', 3, 2, { entityId: 'lock.front_door' }],
  ['vacuum', 3, 3, { entityId: 'vacuum.roborock' }],
  ['weather', 3, 3, { entityId: 'weather.home' }],
  ['clock', 2, 2, { showAnalog: false }],
];

interface Options {
  theme?: string;
  tiles?: Tile[];
  /** Réécrit la configuration d'une tuile. */
  config?: (type: string, config: Record<string, unknown>) => Record<string, unknown>;
  /** JavaScript joué sur chaque entité `e` de démonstration. */
  entities?: string;
}

const tile = (page: Page, type: string) => page.locator(`[data-widget-id="t-${type}"]`);

async function open(page: Page, { theme = 'dark', tiles = TILES, config = (_, c) => c, entities }: Options = {}) {
  await page.addInitScript(themeId => {
    localStorage.setItem('ha-dashboard-tour-done', 'true');
    localStorage.setItem('ha-dashboard-theme', JSON.stringify({ themeId }));
  }, theme);
  await page.route('**/api/config', async route => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    body.layouts.home.panels[0].widgets = tiles.map(([type, w, h]) => ({ id: `t-${type}`, type, w, h }));
    body.widgetConfigs.home = Object.fromEntries(tiles.map(([type, , , c]) => [`t-${type}`, { ...config(type, c), type }]));
    await route.fulfill({ response, json: body });
  });
  if (entities)
    await page.route('**/src/mocks/hassEntities.ts*', async route => {
      const response = await route.fetch();
      const body = `${await response.text()}\nfor (const e of Object.values(MOCK_ENTITIES)) { ${entities} }`;
      await route.fulfill({ response, body });
    });
  await page.goto('/');
  // Chaque card se charge à part : on ne mesure pas un écran encore vide.
  for (const [type] of tiles) await expect(tile(page, type), type).toContainText(/^(?!Chargement)[\s\S]*\S/);
}

// Une requête encore en vol à la fin d'un test ne le fait pas échouer (#152).
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

/** Un nom raccourci sur la tuile se lit en entier dans sa fiche : seul le reste est un défaut. */
const defects = async (page: Page) =>
  (await auditLayout(page)).filter(d => d.kind !== 'tronque').map(d => `${d.kind} « ${d.what} » ${d.where}`);

const SIZES = [
  [320, 640],
  [390, 844],
  [768, 1024],
  [844, 390],
  [1280, 800],
  [1920, 1080],
] as const;

for (const [i, [width, height]] of SIZES.entries()) {
  test.describe(`${width} × ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: width < 640 || height < 500 });

    test('accueil : rien de coupé, superposé ni qui déborde', async ({ page }) => {
      // Un thème sur deux par taille : la mise en page n'en dépend pas, les couleurs sont mesurées ailleurs.
      await open(page, { theme: i % 2 ? 'dark' : 'light' });
      await expect.poll(() => defects(page)).toEqual([]);
    });

    test('noms de 60 caractères : rien ne déborde', async ({ page }) => {
      await open(page, { entities: `e.attributes = { ...e.attributes, friendly_name: ${JSON.stringify(LONG)} };` });
      await expect.poll(() => defects(page)).toEqual([]);
    });

    test('texte du navigateur à 200 % : rien ne déborde', async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
      await open(page);
      await expect.poll(() => defects(page)).toEqual([]);
    });
  });
}

test.describe('téléphone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('un appareil indisponible le dit en français, sur la tuile et dans sa fiche', async ({ page }) => {
    await open(page, { entities: `e.state = 'unavailable'; e.attributes = { friendly_name: e.attributes.friendly_name };` });
    for (const [type] of TILES.filter(([t]) => t !== 'clock')) {
      const tile = page.locator(`[data-widget-id="t-${type}"]`);
      await tile.scrollIntoViewIfNeeded();
      await expect(tile.getByText('Indisponible').first(), type).toBeVisible();
      await expect(tile, type).not.toContainText(/unavailable|undefined|NaN/i);
    }
    await page
      .getByRole('button', { name: /^Détails : / })
      .first()
      .focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).not.toContainText(/unavailable|undefined|NaN/i);
  });

  test('une tuile sans appareil ou à l’appareil supprimé dit quoi faire', async ({ page }) => {
    await open(page, { config: (_, c) => (c.entityId ? { entityId: `${String(c.entityId).split('.')[0]}.supprime` } : c) });
    for (const [type] of TILES.filter(([t]) => t !== 'clock'))
      await expect(page.locator(`[data-widget-id="t-${type}"]`), type).toContainText(/Modifiez la tuile/);
    // Pas seulement pour les lecteurs d'écran : deux rangées suffisent à montrer l'aide.
    const hint = await tile(page, 'light')
      .getByText(/Modifiez la tuile/)
      .boundingBox();
    expect(hint?.height).toBeGreaterThan(12);
  });

  test('flux d’énergie : aucun chiffre inventé sans capteur', async ({ page }) => {
    const defaults = { solarProductionEntity: 'sensor.absent_1', homeOutputPowerEntity: 'sensor.absent_2' };
    await open(page, { tiles: [['energy_flow', 4, 3, defaults]] });
    await expect(tile(page, 'energy_flow')).toContainText(/Aucun capteur trouvé/);
    await expect(tile(page, 'energy_flow')).toContainText(/Modifiez la tuile/);
    await expect(tile(page, 'energy_flow')).not.toContainText(/\d/);
  });

  test('flux d’énergie : la consommation seule n’annonce pas d’autoconsommation', async ({ page }) => {
    await open(page, { tiles: [['energy_flow', 4, 3, { homeOutputPowerEntity: 'sensor.bedroom_temperature' }]] });
    await expect(tile(page, 'energy_flow')).toContainText('Autoconso');
    await expect(tile(page, 'energy_flow')).not.toContainText('%');
    await expect(tile(page, 'energy_flow')).not.toContainText(/\b0\s?W/);
  });

  test('énergie : la fiche dit comme la tuile quand le capteur d’état est hors ligne', async ({ page }) => {
    await open(page, {
      tiles: [
        [
          'energy',
          4,
          3,
          { batteryLevelEntity: 'sensor.bedroom_temperature', batteryStateEntity: 'light.salon', solarProductionEntity: 'sensor.absent' },
        ],
      ],
      entities: `if (e.entity_id === 'light.salon') e.state = 'unavailable';`,
    });
    await expect(tile(page, 'energy')).toContainText('Indisponible');
    await tile(page, 'energy').tap();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Indisponible').first()).toBeVisible();
    await expect(dialog).not.toContainText('Veille');
  });

  test('une tuile dont le code tarde affiche « Chargement »', async ({ page }) => {
    let release = () => {};
    const slow = new Promise<void>(resolve => (release = resolve));
    await page.route('**/src/components/cards/SensorCard/SensorCard.tsx*', async route => {
      await slow;
      await route.continue();
    });
    const opened = open(page, { tiles: [['sensor', 2, 1, { entityId: 'sensor.bedroom_temperature' }]] });
    await expect(tile(page, 'sensor').getByText(/^Chargement/)).toBeVisible();
    release();
    await opened;
  });

  test('la fiche du calendrier garde le mois lisible (#146)', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
    await page.goto('/');
    await page.locator('[data-widget-id="calendar-seed"]').click({ position: { x: 20, y: 16 } });
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect.poll(() => defects(page)).toEqual([]);
  });
});

// Sans Figtree, la police de secours dépend de l'appareil : on mesure avec une police large, comme celle de Linux.
const WIDE_FONT = `@layer base { :root * { font-family: Verdana, 'DejaVu Sans', sans-serif !important; } }`;

test.describe('fiche du calendrier, petit téléphone et texte à 200 %', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test('toute la fiche défile : une semaine se lit en entier', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
    await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
    await page.goto('/');
    await page.addStyleTag({ content: WIDE_FONT });
    await page.locator('[data-widget-id="calendar-seed"]').click({ position: { x: 20, y: 16 } });
    const sheet = page.getByRole('dialog');
    const day = sheet.locator('[data-day$="-15"]');
    await day.scrollIntoViewIfNeeded();
    await expect(day).toBeInViewport({ ratio: 1 });
    // Deux dates voisines ne se touchent pas : chaque nombre tient dans sa case.
    const spare = await day.evaluate(e => {
      const text = document.createRange();
      text.selectNodeContents(e.firstElementChild!);
      return e.getBoundingClientRect().width - text.getBoundingClientRect().width;
    });
    expect(spare).toBeGreaterThanOrEqual(4);
    await day.tap();
    const events = sheet.getByTestId('calendar-day');
    await events.getByRole('heading').first().scrollIntoViewIfNeeded();
    await expect(events.getByRole('heading').first()).toBeInViewport({ ratio: 1 });
    await expect(sheet.getByRole('button', { name: 'Fermer' })).toBeInViewport({ ratio: 1 });
    await expect.poll(() => defects(page)).toEqual([]);
  });
});

for (const [width, height] of [
  [320, 640],
  [390, 844],
] as const)
  test.describe(`calendrier, vue jour à 200 %, ${width} px`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test('la date se lit en entier, jour après jour', async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
      await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
      await page.goto('/');
      await page.addStyleTag({ content: WIDE_FONT });
      await page.locator('[data-widget-id="calendar-seed"]').click({ position: { x: 20, y: 16 } });
      const sheet = page.getByRole('dialog');
      await sheet.getByRole('button', { name: 'Changer de vue' }).tap();
      const date = sheet.getByTestId('calendar-day').getByRole('heading');
      const next = sheet.getByRole('button', { name: 'Jour suivant' });
      // Une semaine : tous les noms de jour y passent, « mercredi » compris.
      for (let i = 0; i < 7; i++) {
        const before = await date.textContent();
        await next.tap();
        await expect(date).not.toHaveText(before!);
        expect(await date.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
        await expect(next).toBeInViewport({ ratio: 1 });
      }
      await expect.poll(() => defects(page)).toEqual([]);
    });
  });

for (const [width, height] of [
  [320, 640],
  [390, 844],
] as const)
  test.describe(`pastille au nom de 60 caractères, ${width} px`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test('la valeur reste entière, le nom complet se lit dans la fiche', async ({ page }) => {
      await open(page, { tiles: [['chip', 2, 1, { entityId: 'sensor.bedroom_temperature', name: LONG }]] });
      const cell = (await tile(page, 'chip').boundingBox())!;
      const value = tile(page, 'chip').locator('button > span').last();
      const box = (await value.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(cell.x + cell.width);
      // Au dixième de pixel : il en suffit d'un pour que le navigateur mette « … ».
      const missing = await value.evaluate(e => {
        const text = document.createRange();
        text.selectNodeContents(e);
        return text.getBoundingClientRect().width - e.getBoundingClientRect().width;
      });
      expect(missing).toBeLessThan(0.05);
      await tile(page, 'chip').getByRole('button').tap();
      await expect(page.getByRole('dialog').getByRole('heading', { name: LONG })).toBeVisible();
    });
  });

test('une tuile qui plante laisse les autres en service, et le dit', async ({ page }) => {
  await page.route('**/src/components/cards/SensorCard/SensorCard.tsx*', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/export function SensorCard\([^)]*\) \{/, m => `${m} throw new Error('panne');`);
    await route.fulfill({ response, body });
  });
  await open(page);
  await expect(page.locator('[data-widget-id="t-sensor"]').getByRole('alert')).toBeVisible();
  await expect(page.locator('[data-widget-id="t-sensor"]').getByRole('button', { name: 'Réessayer' })).toBeVisible();
  for (const [type] of TILES.filter(([t]) => t !== 'sensor')) {
    await expect(page.locator(`[data-widget-id="t-${type}"]`), type).toBeVisible();
    await expect(page.locator(`[data-widget-id="t-${type}"]`).getByRole('alert'), type).toHaveCount(0);
  }
});

test('une coupure avec Home Assistant se voit, puis l’affichage reprend sans recharger', async ({ page }) => {
  await open(page);
  const emit = (event: string) => page.evaluate(e => window.dispatchEvent(new Event(`mock-connection:${e}`)), event);
  await page.evaluate(() => Object.assign(window, { memePage: true }));
  const banner = page.locator('[data-connection]');

  await emit('disconnected');
  await expect(banner).toHaveAttribute('data-connection', 'lost');
  await expect(page.locator('[data-widget-id="t-light"]')).toBeVisible();

  await emit('ready');
  await expect(banner).toHaveCount(0);
  expect(await page.evaluate(() => 'memePage' in window)).toBe(true);
});
