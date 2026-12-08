/**
 * L'appli téléphone (maquettes « Téléphone ») : barre d'onglets, grille fluide,
 * menu, Paramètres, et l'écran d'une caméra — plein écran et zoom aux doigts.
 *
 * Run with: npm run test:e2e:dashboard
 */
import { test, expect, API, moveIntoShadowRoot, type Page } from './fixtures';

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
});

async function open(page: Page) {
  await page.goto('/');
  await page.waitForSelector('[data-widget-id]', { timeout: 15_000 });
  return page.getByRole('navigation', { name: 'Navigation principale' });
}

test.describe('Appli téléphone', () => {
  test('les onglets remplacent la barre et le rail de la tablette, sans édition', async ({ page }) => {
    const tabs = await open(page);
    await expect(tabs.getByRole('button', { name: 'Maison' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('button', { name: 'Modifier le dashboard' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ouvrir les apps' })).toHaveCount(0);

    // Rien ne déborde : ni le document, ni une tuile.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    for (const tile of await page.locator('[data-widget-id]').all()) {
      const box = (await tile.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }

    await tabs.getByRole('button', { name: 'Pièces' }).click();
    await expect(page.getByRole('heading', { name: 'Pièces' })).toBeVisible();
    await expect(tabs.getByRole('button', { name: 'Pièces' })).toHaveAttribute('aria-current', 'page');
  });

  test('couché, le téléphone reste en appli téléphone', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    const tabs = await open(page);
    await expect(tabs).toBeVisible();
    await expect(page.getByRole('button', { name: 'Modifier le dashboard' })).toHaveCount(0);
  });

  test('le menu et les Paramètres, en liste puis détail', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Paramètres' }).click();
    // Le menu s'efface avant que les Paramètres ne prennent l'écran.
    await expect(page.getByRole('dialog', { name: 'Menu' })).toBeHidden();
    await page.getByRole('button', { name: /Apparence/ }).click();
    await expect(page.getByRole('heading', { name: 'Apparence' })).toBeVisible();
    await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
    await expect(page.getByRole('button', { name: /Système/ })).toBeVisible();
  });

  test('le menu ouvre l’Aide (sans visites guidées) et les notifications', async ({ page }) => {
    await open(page);
    const menu = page.getByRole('dialog', { name: 'Menu' });
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(menu.getByRole('button', { name: /Outils de développement/ })).toBeVisible();
    await menu.getByRole('button', { name: 'Aide' }).click();
    await expect(page.getByTestId('help-modal')).toBeVisible();
    await expect(page.getByTestId('help-launch-basics')).toHaveCount(0);
    await expect(page.getByTestId('help-gestures-toggle')).toHaveCount(0);
    await page.evaluate(() => history.back());
    await expect(page.getByTestId('help-modal')).toBeHidden();

    await page.getByRole('button', { name: 'Menu' }).click();
    await menu.getByRole('button', { name: /Notifications/ }).click();
    await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
  });

  test('le retour ferme l’écran ouvert au lieu de quitter l’appli', async ({ page }) => {
    const tabs = await open(page);
    const back = () => page.evaluate(() => history.back());

    // Caméra → onglet Caméras → Maison.
    await tabs.getByRole('button', { name: 'Caméras' }).click();
    await page.getByRole('button', { name: /couloir_frigate/ }).click();
    await expect(page.getByTestId('phone-camera-view')).toBeVisible();
    await back();
    await expect(page.getByTestId('phone-camera-view')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Caméras' })).toBeVisible();
    await back();
    await expect(tabs.getByRole('button', { name: 'Maison' })).toHaveAttribute('aria-current', 'page');

    // Section des Paramètres → leur liste → Maison.
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Paramètres' }).click();
    await page.getByRole('button', { name: /Apparence/ }).click();
    await expect(page.getByRole('heading', { name: 'Apparence' })).toBeVisible();
    await back();
    await expect(page.getByRole('button', { name: /Système/ })).toBeVisible();
    await back();
    await expect(page.getByRole('button', { name: /Système/ })).toBeHidden();
    await expect(tabs).toBeVisible();

    // Fermé au bouton, l'écran ne laisse pas d'entrée : un retour de plus ne rouvre rien.
    await tabs.getByRole('button', { name: 'Pièces' }).click();
    await tabs.getByRole('button', { name: 'Maison' }).click();
    await expect.poll(() => page.evaluate(() => (history.state as { hrdBack?: number } | null)?.hrdBack ?? 0)).toBe(0);
  });
});

test.describe('Actions rapides au téléphone', () => {
  test('choisies dans les Paramètres, elles se lancent d’un appui depuis Maison', async ({ page }) => {
    const tabs = await open(page);
    await expect(page.getByRole('heading', { name: 'Actions rapides' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Paramètres' }).click();
    await page.getByRole('button', { name: /Disposition/ }).click();
    await page.getByRole('switch', { name: 'Bonne nuit scene.bonne_nuit' }).click();
    await page.evaluate(() => history.back());
    await page.evaluate(() => history.back());
    await expect(tabs).toBeVisible();

    await expect(page.getByRole('heading', { name: 'Actions rapides' })).toBeVisible();
    await page.getByRole('button', { name: 'Bonne nuit', exact: true }).click();
    await expect(page.getByText('Bonne nuit : c’est parti')).toBeVisible();
  });
});

test.describe('Onglets de page au téléphone', () => {
  // Le serveur d'API sert tout le worker : une page « Volets » le temps du test, et les réglages
  // communs aux téléphones repartis de zéro.
  let seed: unknown;
  const put = (path: string, body: unknown) =>
    fetch(`${API}${path}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  test.beforeEach(async () => {
    seed = await (await fetch(`${API}/api/config`)).json();
    const config = structuredClone(seed) as {
      pages: object[];
      layouts: Record<string, unknown>;
      widgetConfigs: Record<string, unknown>;
    };
    config.pages.push({ id: 'volets', label: 'Volets', icon: 'Blinds', type: 'grid', order: 1 });
    config.layouts.volets = { panels: [{ id: 'volets-panel', cols: 4, widgets: [{ id: 'volets-light', type: 'light', w: 2, h: 2 }] }] };
    config.widgetConfigs.volets = { 'volets-light': { type: 'light', entityId: 'light.salon' } };
    await put('/api/config', config);
    await put('/api/settings/current', { device_id: 'phone', data: {} });
  });
  test.afterEach(async () => {
    await put('/api/config', seed);
  });

  test('une page ajoutée à la barre du bas s’ouvre seule, et tous les téléphones l’ont', async ({ page }) => {
    const tabs = await open(page);
    await expect(tabs.getByRole('button', { name: 'Volets' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Paramètres' }).click();
    await page.getByRole('button', { name: /Disposition/ }).click();
    await page.getByRole('switch', { name: 'Volets', exact: true }).click();
    await page.evaluate(() => history.back());
    await page.evaluate(() => history.back());

    // Une autre page que celle de Maison : l'adresse change, et l'onglet ne doit pas se refermer.
    await tabs.getByRole('button', { name: 'Volets' }).click();
    await expect(page).toHaveURL(/#volets$/);
    await page.waitForTimeout(500);
    await expect(tabs.getByRole('button', { name: 'Volets' })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('[data-widget-id="volets-light"]')).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(tabs.getByRole('button', { name: 'Maison' })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('[data-widget-id="volets-light"]')).toHaveCount(0);

    // Rangé côté serveur sous `phone` : un autre téléphone (autre appareil, rien en local) le retrouve.
    await expect
      .poll(async () => (await (await fetch(`${API}/api/settings/current?device_id=phone`)).json()).data?.behaviourSettings?.phoneTabs, {
        timeout: 10_000,
      })
      .toEqual(['volets']);
    await page.evaluate(() => localStorage.clear());
    const again = await open(page);
    await expect(again.getByRole('button', { name: 'Volets' })).toBeVisible();
  });

  for (const shadow of [false, true]) {
    test(`la pilule de Maison change de page${shadow ? ', dans une shadow root' : ''}`, async ({ page }) => {
      await open(page);
      if (shadow) await moveIntoShadowRoot(page);
      await page.getByRole('button', { name: 'Accueil' }).click();
      // Un vrai appui : le menu ne doit pas se fermer au doigt posé, avant le choix.
      await page.getByRole('option', { name: 'Volets' }).click();
      await expect(page.locator('[data-widget-id="volets-light"]')).toBeVisible();
      await expect(page.getByRole('listbox')).toHaveCount(0);
    });
  }
});

test.describe('Volets par section au téléphone', () => {
  let seed: unknown;
  const put = (body: unknown) =>
    fetch(`${API}/api/config`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  test.beforeEach(async () => {
    seed = await (await fetch(`${API}/api/config`)).json();
    const config = structuredClone(seed) as {
      layouts: Record<string, { panels: { widgets: object[] }[] }>;
      widgetConfigs: Record<string, Record<string, unknown>>;
    };
    // Deux rangées pour huit volets : bien trop court, la card défilerait dans la page.
    config.layouts.home.panels[0].widgets.unshift({ id: 'volets-sections', type: 'cover_sections', w: 4, h: 2 });
    config.widgetConfigs.home = {
      ...config.widgetConfigs.home,
      'volets-sections': {
        type: 'cover_sections',
        sections: [
          { name: 'Pièces de vie', covers: ['cover.volet_salon', 'cover.volet_cuisine', 'cover.volet_cellier', 'cover.volet_baie_salon'] },
          {
            name: 'Chambres',
            covers: ['cover.volet_chambre', 'cover.volet_chambre_invites', 'cover.volet_bureau', 'cover.volet_salle_de_bain'],
          },
        ],
      },
    };
    await put(config);
  });
  test.afterEach(async () => {
    await put(seed);
  });

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    test(`la tuile prend la hauteur des volets : seule la page défile (${viewport.width} × ${viewport.height})`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page);
      const tile = page.locator('[data-widget-id="volets-sections"]');
      await expect(tile.getByText('Chambres')).toBeAttached();
      // La card ne défile pas, et la tuile la contient en entier.
      await expect
        .poll(() =>
          tile.evaluate(el => {
            const card = el.querySelector('.\\@container')!;
            return card.scrollHeight <= card.clientHeight && el.getBoundingClientRect().height >= card.getBoundingClientRect().height;
          })
        )
        .toBe(true);
      const card = tile.locator('.\\@container').first();
      expect(await card.evaluate(el => getComputedStyle(el).overflowY)).toBe('visible');
      // Le titre de la première section reste hors du coin arrondi (22 px) qui rogne la tuile.
      const title = (await tile.getByRole('heading', { name: 'Pièces de vie' }).boundingBox())!;
      expect(title.x - (await tile.boundingBox())!.x).toBeGreaterThanOrEqual(16);
    });
  }
});

test.describe('Notifications au téléphone', () => {
  test('la cloche compte les non lues, ouvre le centre, et une notification s’y retire', async ({ page }) => {
    await page.addInitScript(() => {
      // Seulement au premier chargement : la notification retirée ne doit pas revenir au rechargement.
      if (localStorage.getItem('ha-dashboard-notifications')) return;
      const at = new Date().toISOString();
      localStorage.setItem(
        'ha-dashboard-notifications',
        JSON.stringify([
          { id: 'courrier', title: 'Le courrier est arrivé', message: 'Boîte aux lettres ouverte', created_at: at },
          { id: 'linge', title: 'Lave-linge terminé', message: '', created_at: at },
        ])
      );
    });
    await open(page);
    await page.getByRole('button', { name: 'Notifications : 2 non lues' }).click();
    await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
    await expect(page.getByText('Le courrier est arrivé')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Non lue' })).toHaveCount(2);

    // Glissée vers la gauche, la notification part.
    const card = page.getByText('Lave-linge terminé');
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + 150, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x - 100, box.y + 10, { steps: 10 });
    await page.mouse.up();
    await expect(card).toBeHidden();

    // Le retour ramène à Maison ; la cloche n'a plus rien de non lu.
    await page.evaluate(() => history.back());
    await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();

    await page.reload();
    await page.getByRole('button', { name: 'Notifications', exact: true }).click();
    await expect(page.getByText('Le courrier est arrivé')).toBeVisible();
    await expect(page.getByText('Lave-linge terminé')).toHaveCount(0);
  });
});

test.describe('Recherche au téléphone', () => {
  test('la loupe trouve un appareil, ouvre sa fiche et garde la recherche en récente', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Rechercher un appareil' }).click();
    const field = page.getByRole('searchbox', { name: 'Rechercher un appareil' });
    await field.fill('lumiere bandeau');
    await expect(page.getByRole('heading', { name: 'Lumières' })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'light.bandeau_led_cuisine' })).toHaveAttribute('aria-checked', 'true');

    await field.fill('introuvable');
    await expect(page.getByText('Aucun appareil pour « introuvable »')).toBeVisible();

    await field.fill('bandeau');
    await page.getByRole('button', { name: /light\.bandeau_led_cuisine/ }).click();
    await page.keyboard.press('Escape');
    await page.evaluate(() => history.back());
    await expect(field).toBeHidden();

    await page.getByRole('button', { name: 'Rechercher un appareil' }).click();
    await page.getByRole('button', { name: 'bandeau', exact: true }).click();
    await expect(field).toHaveValue('bandeau');
  });
});

test.describe('Sonnette au téléphone', () => {
  test('le lien #doorbell= ouvre l’écran d’appel ; « Ouvrir » demande confirmation', async ({ page }) => {
    await open(page);
    // La serrure de l'écran d'appel se choisit dans les Paramètres.
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Paramètres' }).click();
    await page.getByRole('button', { name: /Disposition/ }).click();
    await page.getByRole('radiogroup', { name: 'Serrure à ouvrir' }).getByRole('radio', { name: "Porte d'entrée" }).click();
    await page.evaluate(() => history.back());
    await page.evaluate(() => history.back());

    await page.evaluate(() => (location.hash = 'doorbell=couloir'));
    const call = page.getByTestId('phone-doorbell');
    await expect(call.getByRole('heading', { name: 'On sonne à la porte' })).toBeVisible();
    await call.getByRole('button', { name: 'Ouvrir' }).click();
    const confirm = page.getByRole('alertdialog', { name: "Déverrouiller Porte d'entrée ?" });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Annuler' }).click();
    await call.getByRole('button', { name: 'Ignorer' }).click();
    await expect(call).toBeHidden();
  });
});

test.describe('Caméra au téléphone', () => {
  async function openCamera(page: Page) {
    const tabs = await open(page);
    await tabs.getByRole('button', { name: 'Caméras' }).click();
    await page.getByRole('heading', { name: 'Caméras' }).waitFor();
    // La première caméra, en direct en tête de l'onglet.
    await page.getByRole('button', { name: /couloir_frigate/ }).click();
    const view = page.getByTestId('phone-camera-view');
    await expect(view).toBeVisible();
    return view;
  }

  test('le plein écran couvre l’écran, tourné d’un quart de tour en portrait', async ({ page }) => {
    const view = await openCamera(page);
    await page.getByRole('button', { name: 'Plein écran' }).click();
    // La vue tournée occupe exactement l'écran du téléphone.
    await expect.poll(async () => (await view.boundingBox())!.height).toBeGreaterThan(830);
    const box = (await view.boundingBox())!;
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.width)).toBe(390);
    await page.getByRole('button', { name: 'Quitter le plein écran' }).click();
    await expect.poll(async () => (await view.boundingBox())!.height).toBeLessThan(300);
  });

  test('zoom à deux doigts, borné au cadre, et double appui pour revenir', async ({ page }) => {
    const view = await openCamera(page);
    const zoom = view.locator('> div').first();
    const image = zoom.locator('> div');
    const box = (await view.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    // Deux doigts qui s'écartent, puis un qui glisse très loin.
    await zoom.evaluate(
      async (el, { cx, cy }) => {
        const fire = (type: string, id: number, x: number, y: number) =>
          el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch' }));
        const frame = () => new Promise(r => requestAnimationFrame(r));
        fire('pointerdown', 1, cx - 20, cy);
        fire('pointerdown', 2, cx + 20, cy);
        await frame();
        for (let d = 25; d <= 40; d += 5) {
          fire('pointermove', 1, cx - d, cy);
          fire('pointermove', 2, cx + d, cy);
          await frame();
        }
        fire('pointerup', 2, cx + 40, cy);
        for (let d = 100; d <= 1000; d += 100) {
          fire('pointermove', 1, cx - 40 + d, cy + d);
          await frame();
        }
        fire('pointerup', 1, cx, cy);
      },
      { cx, cy }
    );
    // ×2, et l'image ne dépasse pas le bord du cadre : décalage au plus (2 - 1) × largeur / 4.
    await expect(image).toHaveCSS('transform', /matrix\(2, 0, 0, 2/);
    const [, , , , tx] = (await image.evaluate(el => getComputedStyle(el).transform)).match(/-?[\d.]+/g)!.map(Number);
    expect(tx).toBeLessThanOrEqual(box.width / 2 + 1);

    await zoom.evaluate(el => {
      for (const id of [3, 4]) {
        el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: id, bubbles: true, pointerType: 'touch' }));
        el.dispatchEvent(new PointerEvent('pointerup', { pointerId: id, bubbles: true, pointerType: 'touch' }));
      }
    });
    await expect(image).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  });
});
