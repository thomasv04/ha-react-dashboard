/**
 * Smoke tests — verifies that every Storybook story renders without
 * uncaught JavaScript errors and produces non-empty content.
 *
 * Run with: npx playwright test tests/storybook/smoke.spec.ts
 * Requires Storybook at http://localhost:6006
 */
import { test, expect } from '@playwright/test';

const STORIES: { id: string; label: string }[] = [
  // ── Cards ─────────────────────────────────────────────────────────────────
  { id: 'cards-activitybar--default', label: 'ActivityBar/Default' },
  { id: 'cards-activitybar--mobile', label: 'ActivityBar/Mobile' },
  { id: 'cards-activitybar--tablet', label: 'ActivityBar/Tablet' },
  { id: 'cards-activitybar--responsive', label: 'ActivityBar/Responsive' },
  { id: 'cards-alarmcard--default', label: 'AlarmCard/Default' },
  { id: 'cards-cameracard--default', label: 'CameraCard/Default' },
  { id: 'cards-energycard--default', label: 'EnergyCard/Default' },
  { id: 'cards-greetingcard--default', label: 'GreetingCard/Default' },
  { id: 'cards-greetingcard--clock', label: 'GreetingCard/Clock' },
  { id: 'cards-pelletcard--default', label: 'PelletCard/Default' },
  { id: 'cards-shortcutscard--default', label: 'ShortcutsCard/Default' },
  { id: 'cards-tempocard--default', label: 'TempoCard/Default' },
  { id: 'cards-thermostatcard--default', label: 'ThermostatCard/Default' },
  { id: 'cards-weathercard--default', label: 'WeatherCard/Default' },
  // ── Layout ────────────────────────────────────────────────────────────────
  { id: 'layout-bottomnav--default', label: 'BottomNav/Default' },
  { id: 'layout-panel--default', label: 'Panel/Default' },
  { id: 'layout-panel--wide', label: 'Panel/Wide' },
  { id: 'layout-panel--no-icon', label: 'Panel/NoIcon' },
  // Les sept panneaux intégrés ont disparu avec leurs stories : ils visaient
  // les entités d'une seule maison. `Layout/Panel` reste — c'est le composant
  // générique dont se servent les panneaux personnalisés.
  // ── UI: Toast ─────────────────────────────────────────────────────────────
  { id: 'ui-toast--simple-dismiss', label: 'Toast/SimpleDismiss' },
  { id: 'ui-toast--courier-arrived', label: 'Toast/CourierArrived' },
];

for (const story of STORIES) {
  test(`${story.label} renders without errors`, async ({ page }) => {
    const jsErrors: string[] = [];
    page.on('pageerror', err => {
      // ResizeObserver loop errors are browser noise, not component errors
      if (!err.message.includes('ResizeObserver')) {
        jsErrors.push(err.message);
      }
    });

    await page.goto(`/iframe.html?id=${story.id}&viewMode=story`);
    await page.waitForLoadState('networkidle');

    // No uncaught JavaScript errors
    expect(jsErrors, `JS errors in ${story.label}: ${jsErrors.join(', ')}`).toHaveLength(0);

    // Storybook error boundary should not be visible
    const errorHeading = page.locator('h1:has-text("does not provide an export")');
    await expect(errorHeading).not.toBeVisible();

    // Some content is rendered (body is not blank)
    const bodyContent = await page.locator('body').innerHTML();
    expect(bodyContent.trim().length).toBeGreaterThan(50);
  });
}
