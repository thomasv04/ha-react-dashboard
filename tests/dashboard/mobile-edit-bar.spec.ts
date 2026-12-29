/**
 * Mode édition sur écran étroit — la barre d'actions ne doit rien recouvrir.
 *
 * En 375 px, la barre partait vers la gauche sans limite : elle passait sous le
 * bouton Apparence (fixe en haut à gauche) et débordait de l'écran, si bien que
 * « Ajouter » sortait du champ. Depuis l'appli téléphone (`phone.spec.ts`),
 * on n'édite plus sous 640 px : la barre se vérifie sur la plus étroite des
 * tablettes, en portrait.
 *
 * Run with: npm run test:e2e:dashboard
 */
import { test, expect, type Page, enterEdit } from './fixtures';

const WIDTH = 640;
test.use({ viewport: { width: WIDTH, height: 1000 } });

type Box = { x: number; y: number; width: number; height: number };

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

// La visite guidée démarre seule au premier chargement et recouvre l'interface :
// ces tests mesurent des positions, elle est neutralisée (spec dédié à part).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ha-dashboard-tour-done', 'true'));
});

const PILLS = ['Ajouter un widget', 'Terminé', "Plus d'actions"];

async function enterEditMode(page: Page) {
  await page.goto('/');
  await page.waitForSelector('[data-widget-id]', { timeout: 15_000 });
  await enterEdit(page);
}

for (const width of [768, 1024, 1280, 1440, 1536]) {
  test(`${width} px : la barre laisse la cloche et l’heure libres`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await enterEditMode(page);
    // Une police de secours large, comme sur une machine sans celle du thème.
    await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
    const last = (await page.getByRole('button', { name: "Plus d'actions" }).boundingBox())!;
    const bell = (await page.getByRole('button', { name: /^Notifications/ }).boundingBox())!;
    expect(last.x + last.width).toBeLessThanOrEqual(bell.x - 8);
    if (width < 1024) return;
    const first = (await page.getByRole('button', { name: 'Ajouter un widget' }).boundingBox())!;
    expect(Math.abs((first.x + last.x + last.width) / 2 - width / 2)).toBeLessThanOrEqual(1);
  });
}

test.describe('Barre du mode édition en 640 px', () => {
  test('ne recouvre pas le bouton Apparence', async ({ page }) => {
    await enterEditMode(page);

    const appearance = await page.getByRole('button', { name: 'Ouvrir les apps' }).first().boundingBox();
    expect(appearance).not.toBeNull();

    for (const name of PILLS) {
      const box = await page.getByRole('button', { name }).first().boundingBox();
      expect(box, `bouton ${name} introuvable`).not.toBeNull();
      expect(overlaps(box!, appearance!), `« ${name} » recouvre le bouton Apparence`).toBe(false);
    }
  });

  test('tient entièrement dans l’écran', async ({ page }) => {
    await enterEditMode(page);

    for (const name of PILLS) {
      const box = (await page.getByRole('button', { name }).first().boundingBox())!;
      expect(box.x, `« ${name} » déborde à gauche`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `« ${name} » déborde à droite`).toBeLessThanOrEqual(WIDTH);
    }

    // Aucun défilement horizontal du document.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
