/**
 * Génère les captures du README.
 *
 * Tourne sur l'environnement simulé (`VITE_MOCK_HA=true`) : les entités sont
 * factices, donc **aucune donnée d'une vraie maison** ne peut se retrouver dans
 * un dépôt public. C'est la seule façon sûre d'illustrer le projet.
 *
 *   SCREENSHOTS=1 npx playwright test --config playwright.dashboard.config.ts screenshots
 *
 * Ignoré par défaut : ce n'est pas un test, il ne vérifie rien. On le lance
 * quand l'interface a changé.
 */
import { test, expect, type Page, enterEdit } from './fixtures';
import { mockFrigate } from './frigate';
import path from 'path';

const OUT = path.join('docs', 'images');

const tile = (id: string, type: string, w: number, h: number) => ({ id, type, w, h });

/** Une maison plausible : la graine des tests ne montre que ce qu'ils vérifient. */
const HOME = {
  panels: [
    {
      id: 'demo',
      cols: 10,
      widgets: [
        tile('greeting', 'greeting', 3, 1),
        tile('weather', 'weather', 4, 3),
        tile('thermostat', 'thermostat', 3, 3),
        tile('lamp', 'light', 3, 2),
        tile('music', 'media_player', 4, 3),
        tile('cover', 'cover', 3, 3),
        tile('agenda', 'calendar', 3, 3),
      ],
    },
  ],
};
const WIDGETS = {
  weather: { type: 'weather', entityId: 'weather.home' },
  thermostat: { type: 'thermostat', entityId: 'climate.living_room', name: 'Salon' },
  lamp: { type: 'light', entityId: 'light.chambre', name: 'Lampe de chevet' },
  music: { type: 'media_player', entityId: 'media_player.salon', disposition: 'horizontal' },
  cover: { type: 'cover', entityId: 'cover.volet_baie_salon', name: 'Baie du salon' },
  agenda: { type: 'calendar', entityIds: ['calendar.famille', 'calendar.travail'] },
};

async function open(page: Page, hash = '') {
  await page.goto(`/${hash}`);
  // Laisser les données arriver et les animations d'entrée se poser.
  await page.waitForTimeout(3000);
}

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
};

test.describe('Captures du README', () => {
  // Ne s'exécute que sur demande explicite.
  test.skip(!process.env.SCREENSHOTS, 'Passer SCREENSHOTS=1 pour régénérer');
  test.use({ viewport: { width: 1280, height: 720 }, timezoneId: 'Europe/Paris' });

  test.beforeEach(async ({ page }) => {
    // Pas de `seen-version` : au premier lancement l'application la note
    // elle-même sans rien annoncer. Y mettre une autre valeur ferait au
    // contraire surgir la fenêtre « Nouveautés » par-dessus les captures.
    await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
    await mockFrigate(page);
    await page.route('**/api/config', async route => {
      if (route.request().method() !== 'GET') return route.fulfill({ json: { ok: true } });
      const res = await route.fetch();
      const body = await res.json();
      body.pages.push({ id: 'cams', label: 'Caméras', icon: 'Video', type: 'cameras', order: 9 });
      body.layouts.home = HOME;
      body.widgetConfigs.home = WIDGETS;
      await route.fulfill({ response: res, json: body });
    });
  });

  test('dashboard', async ({ page }) => {
    await open(page);
    await shot(page, 'dashboard');
  });

  test('mode édition', async ({ page }) => {
    await open(page);
    await enterEdit(page);
    await shot(page, 'edit-mode');
  });

  test('galerie de widgets', async ({ page }) => {
    await open(page);
    await enterEdit(page);
    await page.getByRole('button', { name: 'Ajouter un widget' }).click();
    // Les aperçus sont de vraies cards : chacune charge son module.
    await expect(page.getByText('Chargement...')).toHaveCount(0, { timeout: 15_000 });
    await shot(page, 'widget-catalog');
  });

  test('caméras', async ({ page }) => {
    await open(page, '#cams');
    await page.getByRole('button', { name: 'Grille des caméras' }).click();
    await page
      .getByRole('button', { name: /Sonnette/ })
      .first()
      .click();
    await shot(page, 'cameras');
  });

  test('réglages', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
    await page.getByRole('button', { name: 'Paramètres' }).click();
    await shot(page, 'settings');
  });

  test('tailles', async ({ page }) => {
    await open(page);
    await enterEdit(page);
    await page
      .locator('[data-widget-id="weather"]')
      .getByRole('button', { name: /^Changer la taille/ })
      .click();
    await expect(page.getByRole('dialog', { name: 'Choisissez une nouvelle taille pour ce widget' })).toBeVisible();
    await shot(page, 'sizes');
  });

  test.describe('téléphone', () => {
    test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

    test('Maison', async ({ page }) => {
      await open(page);
      await shot(page, 'phone-home');
    });

    test('Caméras', async ({ page }) => {
      await open(page);
      await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Caméras' }).click();
      await shot(page, 'phone-cameras');
    });
  });
});
