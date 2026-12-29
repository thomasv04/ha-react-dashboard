/**
 * Dashboard E2E tests — tests the full dashboard in mock-HA mode.
 *
 * Runs against Vite dev server (port 5174) with VITE_MOCK_HA=true
 * and one Express API server per worker, each on its own temp DB (fixtures.ts).
 * → Zero interaction with a real Home Assistant instance.
 *
 * Run with: npm run test:e2e:dashboard
 */
import { test, expect, API, type Page, enterEdit, openOrganizer, editMenu } from './fixtures';

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Wait for the dashboard grid to be loaded (at least one widget visible). */
async function waitForDashboard(page: Page) {
  // The grid renders widgets inside [data-widget-id] elements
  await page.waitForSelector('[data-widget-id]', { timeout: 15_000 });
}

/** Abandonne l'édition : sans modification, un seul appui suffit. */
async function discardEdit(page: Page) {
  await editMenu(page, 'Abandonner les modifications');
  await expect(page.getByRole('button', { name: 'Terminé' })).toHaveCount(0);
}

// La visite guidée se lance seule au premier chargement et recouvre l'interface
// d'un calque plein écran : les tests fonctionnels la neutralisent. Elle a son
// propre spec (`tour.spec.ts`).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
});

// ── Smoke ─────────────────────────────────────────────────────────────────────

test.describe('Dashboard smoke', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await waitForDashboard(page);
  });

  test('renders the dashboard with widgets', async ({ page }) => {
    const widgets = page.locator('[data-widget-id]');
    await expect(widgets.first()).toBeVisible();
    // Default layout should have multiple widgets
    expect(await widgets.count()).toBeGreaterThanOrEqual(5);
  });

  test('shows the clock / greeting area', async ({ page }) => {
    // The GreetingCard widget should be present and show a time display
    const greetingWidget = page.locator('[data-widget-id="greeting"]');
    await expect(greetingWidget).toBeVisible();
    // Clock shows HH:MM format
    await expect(greetingWidget.getByText(/\d{1,2}\D\d{2}/)).toBeVisible();
  });

  test('shows the rail with the home page, and no pinned panel', async ({ page }) => {
    // Le rail existe toujours ; sans panneau épinglé, il ne porte que les pages.
    await expect(page.getByRole('navigation', { name: 'Pages' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Accueil' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Panneau E2E' })).toHaveCount(0);
  });
});

test.describe('Pages du téléphone', () => {
  // Le serveur d'API sert tout le worker : une page « Volets » le temps du test.
  let seed: unknown;
  const putConfig = (body: unknown) =>
    fetch(`${API}/api/config`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  test.beforeEach(async () => {
    seed = await (await fetch(`${API}/api/config`)).json();
    const config = structuredClone(seed) as { pages: object[]; layouts: Record<string, unknown> };
    config.pages.push({ id: 'volets', label: 'Volets', icon: 'Blinds', type: 'grid', order: 1 });
    config.layouts.volets = { panels: [] };
    await putConfig(config);
  });
  test.afterEach(async () => {
    await putConfig(seed);
  });

  test('une page marquée « Téléphone seulement » quitte le rail et les favoris de la tablette', async ({ page }) => {
    await page.goto('/');
    await waitForDashboard(page);
    const rail = page.getByRole('navigation', { name: 'Pages' });
    await expect(rail.getByRole('button', { name: 'Volets' })).toBeVisible();

    await openOrganizer(page);
    await rail.getByRole('button', { name: 'Volets' }).click();
    await rail.getByRole('button', { name: 'Personnaliser l’onglet' }).click();
    await page.getByRole('switch', { name: /Téléphone seulement/ }).click();
    await page.getByRole('button', { name: 'Fermer' }).first().click();
    // En édition, elle reste là pour qu'on puisse la régler.
    await expect(rail.getByRole('button', { name: 'Volets' })).toBeVisible();

    await page.getByRole('button', { name: 'Terminé' }).click();
    await expect(rail.getByRole('button', { name: 'Volets' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
    await expect(page.getByRole('dialog', { name: 'Toutes les apps' }).getByRole('button', { name: 'Accueil' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Toutes les apps' }).getByRole('button', { name: 'Volets' })).toHaveCount(0);

    // Enregistrée avec la page.
    const saved = (await (await fetch(`${API}/api/config`)).json()) as { pages: { id: string; phoneOnly?: boolean }[] };
    expect(saved.pages.find(p => p.id === 'volets')?.phoneOnly).toBe(true);
  });
});

// ── Edit mode ─────────────────────────────────────────────────────────────────

test.describe('Edit mode', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await waitForDashboard(page);
  });

  test('l’édition garde les widgets en place ; « Organiser » ouvre la carte des panneaux', async ({ page }) => {
    const tiles = page.locator('[data-widget-id]');
    const count = await tiles.count();
    await enterEdit(page);

    // Les widgets, sur place, avec leurs quatre commandes ; le rail s'efface.
    await expect(tiles).toHaveCount(count);
    for (const name of ['Configurer le widget', 'Retirer du dashboard', /^Changer la taille/, /^Déplacer la tuile/])
      expect(await page.getByRole('button', { name }).count()).toBeGreaterThanOrEqual(3);
    await expect(page.getByRole('navigation', { name: 'Pages', exact: true })).toHaveCount(0);

    await editMenu(page, 'Organiser pages et panneaux');
    await expect(page.getByRole('button', { name: 'Ajouter un panneau' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Déplacer le panneau' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Changer la taille/ })).toHaveCount(0);

    await editMenu(page, 'Revenir aux widgets');
    await expect(page.getByRole('button', { name: /^Changer la taille/ }).first()).toBeVisible();
    await discardEdit(page);
  });

  test('un appui long sur le vide ouvre l’édition', async ({ page }) => {
    const board = (await page.locator('[data-board]').boundingBox())!;
    await page.mouse.move(board.x + board.width / 2, board.y + board.height - 16);
    await page.mouse.down();
    await expect(page.getByRole('button', { name: 'Terminé' })).toBeVisible();
    await page.mouse.up();
  });

  test('un appui long sur un widget ouvre son menu ; retirer s’enregistre sans passer par l’édition', async ({ page }) => {
    const tile = page.locator('[data-widget-id="sensor-seed"]');
    const box = (await tile.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 24);
    await page.mouse.down();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await page.mouse.up();
    await expect(menu).toBeVisible();

    const saved = page.waitForRequest(r => r.url().includes('/api/config') && r.method() === 'PUT');
    await menu.getByRole('menuitem', { name: 'Retirer' }).click();
    await expect(tile).toHaveCount(0);
    expect((await saved).postData()).not.toContain('"id":"sensor-seed"');
    await expect(page.getByRole('button', { name: 'Terminé' })).toHaveCount(0);

    // « Annuler » le remet, et l'enregistre aussi.
    const restored = page.waitForRequest(r => r.url().includes('/api/config') && r.method() === 'PUT');
    await page.getByRole('status').filter({ hasText: 'retiré' }).getByRole('button', { name: 'Annuler' }).click();
    await expect(tile).toBeVisible();
    await restored;
  });
});

// ── Pages ─────────────────────────────────────────────────────────────────────

test.describe('Pages d’un écran', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.route('**/api/config', async route => {
      if (route.request().method() !== 'GET') return route.fulfill({ json: {} });
      const res = await route.fetch();
      const body = await res.json();
      const [seed] = body.layouts.home.panels;
      body.layouts.home.panels = [
        { ...seed, id: 'un', widgets: seed.widgets.slice(0, 5) },
        { ...seed, id: 'deux', cols: 6, widgets: seed.widgets.slice(5) },
      ];
      await route.fulfill({ response: res, json: body });
    });
    // Par défaut tout défile en continu : les pages sont un réglage de l'appareil.
    await page.addInitScript(() =>
      localStorage.setItem('ha-dashboard-theme', JSON.stringify({ behaviourSettings: { pageScroll: 'pages' } }))
    );
    await page.goto('/');
    await waitForDashboard(page);
  });

  const scrollLeft = (page: Page) => page.locator('[data-paged]').evaluate(el => Math.round(el.scrollLeft));

  test('les points changent de page, et l’édition en ajoute une, vide', async ({ page }) => {
    const dots = page.getByRole('navigation', { name: "Pages de l'accueil" }).getByRole('button');
    await expect(dots).toHaveCount(2);
    await dots.nth(1).click();
    await expect(dots.nth(1)).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('[data-panel-id="deux"]')).toBeInViewport({ ratio: 0.9 });
    await enterEdit(page);
    await expect(dots).toHaveCount(3);
  });

  test('à la souris, glisser tourne une page entière', async ({ page }) => {
    const board = (await page.locator('[data-paged]').boundingBox())!;
    const y = board.y + board.height - 12;
    await page.mouse.move(board.x + 700, y);
    await page.mouse.down();
    await page.mouse.move(board.x + 400, y, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => scrollLeft(page)).toBeGreaterThan(board.width * 0.9);
  });

  test('un widget tenu au bord de l’écran passe à la page suivante', async ({ page }) => {
    await enterEdit(page);
    const board = (await page.locator('[data-paged]').boundingBox())!;
    const from = (await page.locator('[data-widget-id="sensor-seed"]').boundingBox())!;
    // Entre « taille » et « retirer » : ailleurs, une tuile d'une rangée porte ses boutons.
    await page.mouse.move(from.x + from.width * 0.62, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(board.x + board.width - 8, from.y + 24, { steps: 8 });
    await expect.poll(() => scrollLeft(page)).toBeGreaterThan(board.width * 0.9);
    const target = (await page.locator('[data-panel-id="deux"]').boundingBox())!;
    await page.mouse.move(target.x + target.width / 2, target.y + 60, { steps: 5 });
    await page.waitForTimeout(100);
    await page.mouse.up();
    await expect(page.locator('[data-panel-id="deux"] [data-widget-id="sensor-seed"]')).toBeVisible();
  });
});

// ── Défilement continu ───────────────────────────────────

test.describe('Écran en continu', () => {
  /** L'accueil d'une vraie tablette murale : deux panneaux, de 4 et de `cols` colonnes. */
  async function openWith(page: Page, cols: number, theme: object = {}) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(t => localStorage.setItem('ha-dashboard-theme', JSON.stringify(t)), theme);
    await page.route('**/api/config', async (route, request) => {
      if (request.method() !== 'GET') return route.continue();
      const res = await route.fetch();
      const body = await res.json();
      const [seed] = body.layouts.home.panels;
      const pick = (id: string, w: number, h: number) => ({ ...seed.widgets.find((x: { id: string }) => x.id === id), w, h });
      body.layouts.home.panels = [
        { id: 'un', cols: 4, widgets: [pick('camera-seed', 4, 4)] },
        { id: 'deux', cols, widgets: [pick('light-seed', cols - 4, 2), pick('thermostat-seed', 4, 4), pick('sensor-seed', cols - 4, 2)] },
      ];
      await route.fulfill({ response: res, json: body });
    });
    await page.goto('/');
    await waitForDashboard(page);
    return page.locator('[data-board]');
  }

  test('onze colonnes sur une tablette : resserrées, elles tiennent ensemble', async ({ page }) => {
    const board = await openWith(page, 7);
    await expect(page.locator('[data-panel-id="deux"]')).toBeInViewport({ ratio: 1 });
    expect(await board.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('trop large, tout reste à la suite et défile librement, sans points de page', async ({ page }) => {
    const board = await openWith(page, 9);
    await expect(page.getByRole('navigation', { name: "Pages de l'accueil" })).toHaveCount(0);
    // Le second panneau commence dès le premier écran, collé au premier.
    const un = (await page.locator('[data-panel-id="un"]').boundingBox())!;
    const deux = (await page.locator('[data-panel-id="deux"]').boundingBox())!;
    expect(Math.round(deux.x - un.x - un.width)).toBe(16);
    // La molette avance de ce qu'elle dit, sans aller à la page suivante.
    await page.mouse.move(700, 780);
    await page.mouse.wheel(0, 120);
    await expect.poll(() => board.evaluate(el => Math.round(el.scrollLeft))).toBe(120);
  });

  test('le réglage passe par pages', async ({ page }) => {
    await openWith(page, 9);
    await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
    await page.getByRole('button', { name: 'Paramètres' }).click();
    await page.getByRole('button', { name: 'Disposition' }).click();
    await expect(page.getByRole('radio', { name: /^En continu/ })).toBeChecked();
    await page.getByRole('radio', { name: /^Par pages/ }).click();
    await expect(page.locator('[data-paged]')).toHaveCount(1);
  });

  test('à Noël, chaque widget a sa guirlande, sans toucher la card', async ({ page }) => {
    await openWith(page, 7, { christmasSettings: { mode: 'on' } });
    await expect(page.locator('.xmas-garland')).toHaveCount(4);
    for (const tile of await page.locator('[data-widget-id]').all()) {
      const cord = (await tile.locator('.xmas-garland').boundingBox())!;
      const card = (await tile.locator('> :not([aria-hidden], button)').first().boundingBox())!;
      expect(card.x - cord.x).toBeGreaterThanOrEqual(6);
    }
  });
});

// ── Add widget flow ───────────────────────────────────────────────────────────

test.describe('Add widget gallery', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await waitForDashboard(page);
    await enterEdit(page);
  });

  test('opens and closes the gallery', async ({ page }) => {
    await page.getByRole('button', { name: 'Ajouter un widget' }).click();

    const gallery = page.getByRole('dialog', { name: 'Galerie de widgets' });
    await expect(gallery).toBeVisible();
    await expect(gallery.getByPlaceholder('Rechercher un widget...')).toBeVisible();

    // La poignée du haut la referme.
    await gallery.getByRole('button', { name: 'Fermer' }).click();
    await expect(gallery).toHaveCount(0);
  });

  test('Escape closes the gallery, even from its search field (#82)', async ({ page }) => {
    await page.getByRole('button', { name: 'Ajouter un widget' }).click();
    const gallery = page.getByRole('dialog', { name: 'Galerie de widgets' });
    await gallery.getByPlaceholder('Rechercher un widget...').fill('météo');

    await page.keyboard.press('Escape');
    await expect(gallery).toHaveCount(0);
    // Échap ne referme que la galerie : le mode édition reste ouvert.
    await expect(page.getByRole('button', { name: 'Terminé' })).toBeVisible();
  });

  test('can search for a widget in the gallery', async ({ page }) => {
    await page.getByRole('button', { name: 'Ajouter un widget' }).click();
    const gallery = page.getByRole('dialog', { name: 'Galerie de widgets' });

    await gallery.getByPlaceholder('Rechercher un widget...').fill('météo');

    // Les cartes sont filtrées : « Météo » reste, un autre widget disparaît.
    await expect(gallery.getByRole('button', { name: / : Météo/ }).first()).toBeVisible();
    await expect(gallery.getByRole('button', { name: / : Serrure/ })).toHaveCount(0);
  });

  test('can add a widget from the gallery', async ({ page }) => {
    const initialWidgetCount = await page.locator('[data-widget-id]').count();

    await page.getByRole('button', { name: 'Ajouter un widget' }).click();
    const gallery = page.getByRole('dialog', { name: 'Galerie de widgets' });

    // Un widget lié à un domaine HA (ici `sensor`) demande d'abord quel appareil.
    await gallery.getByRole('button', { name: /^Ajouter encore : Capteur,/ }).click();
    const picker = page.getByRole('dialog', { name: 'Choisir une entité' });
    await picker.getByRole('button', { name: /sensor\.bedroom_temperature/ }).click();
    await expect(picker).toHaveCount(0);

    // Elle reste ouverte, et compte le widget ajouté.
    await expect(gallery.getByRole('button', { name: 'Ajouter encore : Capteur, déjà 2 sur la page' })).toBeVisible();
    await gallery.getByRole('button', { name: 'Fermer' }).click();
    await expect(page.locator('[data-widget-id]')).toHaveCount(initialWidgetCount + 1);

    // Rien n'est enregistré : la config a changé, l'abandon demande confirmation.
    await editMenu(page, 'Abandonner les modifications');
    await expect(page.getByText('Abandonner ?')).toBeVisible();
  });
});

// ── Remove widget ─────────────────────────────────────────────────────────────

test.describe('Remove widget', () => {
  test('can remove a widget in panel edit mode', async ({ page }) => {
    await page.goto('/');
    await waitForDashboard(page);
    await enterEdit(page);

    const initialCount = await page.locator('[data-widget-id]').count();
    const firstId = await page.locator('[data-widget-id]').first().getAttribute('data-widget-id');

    await page.getByRole('button', { name: 'Retirer du dashboard' }).first().click();

    // Aussitôt retirée ; « Annuler » la remet à sa place.
    const tiles = page.locator('[data-widget-id]');
    await expect(tiles).toHaveCount(initialCount - 1);
    const removed = page.getByRole('status').filter({ hasText: 'retiré' });
    await removed.getByRole('button', { name: 'Annuler' }).click();
    await expect(tiles).toHaveCount(initialCount);
    expect(await tiles.first().getAttribute('data-widget-id')).toBe(firstId);

    await page.getByRole('button', { name: 'Retirer du dashboard' }).first().click();
    await expect(tiles).toHaveCount(initialCount - 1);

    // Abandon : la config a changé, l'abandon demande confirmation.
    await editMenu(page, 'Abandonner les modifications');
    // Quitter l'édition emporte le message : « Annuler » y toucherait une disposition close.
    await page.getByRole('menuitem', { name: 'Abandonner ?' }).click();
    await expect(removed).toHaveCount(0);
  });
});

// ── Resize widget ─────────────────────────────────────────────────────────────

test('choisit une taille nommée dans la liste', async ({ page }) => {
  await page.goto('/');
  await waitForDashboard(page);
  await enterEdit(page);

  const pill = page.getByRole('button', { name: /^Changer la taille/ }).first();
  const tile = page.locator('[data-widget-id]').filter({ has: pill }).first();
  const before = await tile.boundingBox();
  await pill.click();
  const sheet = page.getByRole('dialog', { name: 'Choisissez une nouvelle taille pour ce widget' });
  await expect(sheet.getByRole('button').and(sheet.locator(':disabled'))).not.toHaveCount(0);
  await sheet.locator('button:enabled').first().click();

  await expect(sheet).toHaveCount(0);
  await expect.poll(async () => JSON.stringify(await tile.boundingBox())).not.toBe(JSON.stringify(before));
  await expect(pill).toBeFocused();
});

// ── Dock ──────────────────────────────────────────────────────────────────────

test.describe('Dock', () => {
  test('shows a custom panel put in the dock, and opens it', async ({ page }) => {
    // Le dock ne connaît plus que les panneaux créés par l'utilisateur, et son
    // contenu vit dans localStorage. On amorce les deux.
    await page.addInitScript(() => {
      localStorage.setItem('ha-dashboard-dock-panels', JSON.stringify(['e2e-panel']));
    });
    await page.route('**/api/config', async (route, request) => {
      if (request.method() !== 'GET') return route.continue();
      const res = await route.fetch();
      const body = await res.json();
      body.customPanels = [
        { id: 'e2e-panel', name: 'Panneau E2E', icon: 'Layers', blocks: [{ id: 'b1', type: 'section-header', title: 'Bloc de test' }] },
      ];
      await route.fulfill({ response: res, json: body });
    });

    await page.goto('/');
    await waitForDashboard(page);

    const dockBtn = page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name: 'Panneau E2E' });
    await expect(dockBtn).toBeVisible();

    await dockBtn.click();
    await expect(page.getByText('Bloc de test')).toBeVisible({ timeout: 5000 });
  });
});

// ── Settings ──────────────────────────────────────────────────────────────────

test.describe('Settings', () => {
  test('opens the settings from the launcher, full screen', async ({ page }) => {
    await page.goto('/');
    await waitForDashboard(page);

    // Le lanceur est la seule porte des réglages.
    await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
    await page.getByRole('button', { name: 'Paramètres' }).click();

    const settings = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Apparence' }) });
    await expect(settings).toBeVisible({ timeout: 5000 });
    // Les sections sont dans la liste de gauche, l'écran de veille parmi elles.
    await expect(settings.getByRole('button', { name: 'Écran de veille' })).toBeVisible();
    await expect(settings.getByRole('radio', { name: 'Sombre' })).toBeVisible();
  });

  test('la recherche ouvre la section du réglage et le montre', async ({ page }) => {
    await page.goto('/');
    await waitForDashboard(page);
    await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
    await page.getByRole('button', { name: 'Paramètres' }).click();
    const settings = page.getByRole('dialog');
    await settings.getByPlaceholder('Rechercher un réglage').fill('ombres');
    await settings.getByRole('button', { name: /ombres/i }).click();
    await expect(settings.getByRole('switch', { name: /ombres/i })).toBeInViewport();
  });

  test('le coin de l’heure ouvre les réglages rapides ; la luminosité tient au rechargement', async ({ page }) => {
    await page.goto('/');
    await waitForDashboard(page);
    await page.getByTitle('Réglages rapides').click();
    const quick = page.getByRole('dialog', { name: 'Réglages rapides' });
    const brightness = quick.getByRole('slider', { name: 'Luminosité' });
    await expect(brightness).toHaveValue('100');
    await brightness.focus();
    await page.keyboard.press('ArrowDown');
    await expect(brightness).not.toHaveValue('100');
    const value = await brightness.inputValue();
    await page.keyboard.press('Escape');
    await expect(quick).toHaveCount(0);

    await page.reload();
    await waitForDashboard(page);
    await page.getByTitle('Réglages rapides').click();
    await expect(brightness).toHaveValue(value);
  });

  test('screensaver settings save on their own, with a live preview', async ({ page, request }) => {
    const before = await (await request.get(`${API}/api/config`)).json();
    try {
      await page.goto('/');
      await waitForDashboard(page);
      await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
      await page.getByRole('button', { name: 'Paramètres' }).click();
      const settings = page.getByRole('dialog');
      await settings.getByRole('button', { name: 'Écran de veille' }).click();

      // L'aperçu est là, et plus de bouton « Sauvegarder » : l'état s'affiche à sa place.
      await expect(settings.getByRole('img', { name: "Aperçu de l'écran de veille" })).toBeVisible();
      const status = settings.getByTestId('wallpanel-save-status');
      await expect(status).toHaveText('Enregistré');
      await expect(settings.getByRole('button', { name: 'Sauvegarder', exact: true })).toHaveCount(0);

      // Un réglage part tout seul sur le serveur.
      await settings.getByRole('button', { name: 'Style' }).click();
      await settings.getByRole('radio', { name: 'Cadre photo' }).click();
      await expect(status).toHaveAttribute('data-status', 'saved', { timeout: 5000 });
      await expect
        .poll(async () => (await (await request.get(`${API}/api/config`)).json()).wallPanel?.config?.clock_layout, { timeout: 5000 })
        .toBe('photo');

      // Tout est enregistré : la fermeture n'est pas retenue.
      await settings.getByRole('button', { name: 'Fermer', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    } finally {
      await request.put(`${API}/api/config`, { data: before });
    }
  });
});

// ── Assist ────────────────────────────────────────────────────────────────────

test.describe('Assist', () => {
  /** Ouvre Assist depuis le lanceur ; l'agent de démonstration répond en mode simulé. */
  async function openAssist(page: Page) {
    await page.goto('/');
    await waitForDashboard(page);
    await page.getByRole('button', { name: 'Ouvrir les apps' }).click();
    await page.getByRole('button', { name: 'Assist' }).click();
    const assist = page.getByRole('dialog', { name: 'Assist' });
    await expect(assist).toBeVisible();
    return assist;
  }

  test('answers a question in a bubble, from the launcher', async ({ page }) => {
    const assist = await openAssist(page);
    // Micro présent, mais la reconnaissance vocale n'est pas disponible.
    await expect(assist.getByRole('button', { name: 'Dictée vocale' })).toBeDisabled();

    await assist.getByLabel('Message pour Assist').fill('Allume la lumière du séjour');
    await assist.getByRole('button', { name: 'Envoyer' }).click();
    await expect(assist.getByText('Allume la lumière du séjour')).toBeVisible();
    await expect(assist.getByText('Lumières du séjour allumées')).toBeVisible();
  });

  test('a suggestion card asks the question, and the feed can be restarted', async ({ page }) => {
    const assist = await openAssist(page);
    await assist.getByRole('button', { name: 'Quelle est la température du séjour ?' }).click();
    await expect(assist.getByText('Il fait 21,6 °C dans le séjour')).toBeVisible();
    await assist.getByRole('button', { name: 'Nouvelle conversation' }).click();
    await expect(assist.getByText('Que puis-je faire pour vous ?')).toBeVisible();
  });

  test('tells when Home Assistant cannot be reached', async ({ page }) => {
    const assist = await openAssist(page);
    await assist.getByLabel('Message pour Assist').fill('panne');
    await assist.getByRole('button', { name: 'Envoyer' }).click();
    await expect(assist.getByRole('alert')).toContainText('injoignable');
  });
});
