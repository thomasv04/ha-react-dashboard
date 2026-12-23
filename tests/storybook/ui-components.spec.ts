/**
 * UI component interaction tests — covers Toast and the layout building blocks.
 */
import { test, expect } from '@playwright/test';

// ── Toast ─────────────────────────────────────────────────────────────────────

test.describe('Toast', () => {
  test('SimpleDismiss shows trigger button', async ({ page }) => {
    await page.goto('/iframe.html?id=ui-toast--simple-dismiss&viewMode=story');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('button', { name: 'Afficher la notification' })).toBeVisible();
  });

  test('SimpleDismiss shows toast notification on button click', async ({ page }) => {
    await page.goto('/iframe.html?id=ui-toast--simple-dismiss&viewMode=story');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Afficher la notification' }).click();
    await expect(page.getByText('Mise à jour disponible')).toBeVisible();
  });

  test('CourierArrived toast shows with action buttons', async ({ page }) => {
    await page.goto('/iframe.html?id=ui-toast--courier-arrived&viewMode=story');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Afficher la notification' }).click();
    await expect(page.getByText('Le courrier est arrivé !')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Voir les caméras' })).toBeVisible();
  });
});

// ── Layout/Panel ──────────────────────────────────────────────────────────────

test.describe('Layout/Panel', () => {
  test('Default renders with a heading', async ({ page }) => {
    await page.goto('/iframe.html?id=layout-panel--default&viewMode=story');
    await page.waitForLoadState('networkidle');
    const heading = page.getByRole('heading');
    await expect(heading).toBeVisible();
  });

  test('Wide variant renders', async ({ page }) => {
    await page.goto('/iframe.html?id=layout-panel--wide&viewMode=story');
    await page.waitForLoadState('networkidle');
    const heading = page.getByRole('heading');
    await expect(heading).toBeVisible();
  });

  test('NoIcon variant renders', async ({ page }) => {
    await page.goto('/iframe.html?id=layout-panel--no-icon&viewMode=story');
    await page.waitForLoadState('networkidle');
    const heading = page.getByRole('heading');
    await expect(heading).toBeVisible();
  });
});

// ── Layout/BottomNav ──────────────────────────────────────────────────────────

test.describe('Layout/BottomNav', () => {
  // Le dock ne connaît plus que les panneaux créés par l'utilisateur : hors
  // mode édition et sans panneau, il ne s'affiche pas du tout.
  test('reste absent tant qu’aucun panneau n’y est ajouté', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));

    await page.goto('/iframe.html?id=layout-bottomnav--default&viewMode=story');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('nav')).toHaveCount(0);
    expect(errors).toHaveLength(0);
  });
});
