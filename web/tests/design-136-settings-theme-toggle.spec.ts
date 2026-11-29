import { test, expect } from '@playwright/test';

const APP = process.env.VISUAL_APP_URL ?? process.env.E2E_APP_URL ?? 'http://127.0.0.1:5179';

test.describe('Settings theme toggle @design-136', () => {
  test.beforeEach(async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    page.on('pageerror', (err) => errors.push(err.message));
    test.info().annotations.push({
      type: 'console-errors',
      description: errors.join('\n'),
    });
  });

  // Helper: seed a clean light-mode state directly in localStorage, then load.
  async function seedLightAndGoto(page: import('@playwright/test').Page) {
    await page.goto(`${APP}/settings`);
    await page.evaluate(() => {
      window.localStorage.setItem(
        'hpSettings',
        JSON.stringify({
          apiKey: '',
          theme: 'light',
          units: 'imperial',
          activeGardenId: 1,
        })
      );
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(450);
  }

  test('single toggle switch with aria-label "Dark mode"', async ({ page }) => {
    await seedLightAndGoto(page);

    const toggle = page.locator('[role="switch"][aria-label="Dark mode"]');
    await expect(toggle).toBeVisible();
    // Exactly one switch toggle should exist (no dual Light/Dark buttons).
    await expect(page.locator('[role="switch"][aria-label="Dark mode"]')).toHaveCount(1);
    // Default state is light -> aria-checked false.
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
  });

  test('toggle flips theme and persists across reload', async ({ page }) => {
    await seedLightAndGoto(page);

    const toggle = page.locator('[role="switch"][aria-label="Dark mode"]');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');

    // Click to enable dark mode.
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Reload — theme must persist from localStorage.
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(450);
    const reloaded = page.locator('[role="switch"][aria-label="Dark mode"]');
    await expect(reloaded).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Toggle back to light.
    await reloaded.click();
    await expect(reloaded).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
});
