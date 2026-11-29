import { test, expect } from '@playwright/test';

test.describe('Core page smoke tests', () => {
  test('home/map page loads', async ({ page }) => {
    await page.goto('/');
    await expect(page).not.toHaveURL(/error/);
    await expect(page.locator('body')).toBeVisible();
  });

  test('settings page loads', async ({ page }) => {
    await page.goto('/settings');
    await expect(page).not.toHaveURL(/error/);
    await expect(page.locator('body')).toBeVisible();
  });

  test('calendar page loads', async ({ page }) => {
    await page.goto('/calendar');
    await expect(page).not.toHaveURL(/error/);
    await expect(page.locator('body')).toBeVisible();
  });

  test('harvest page loads', async ({ page }) => {
    await page.goto('/harvest');
    await expect(page).not.toHaveURL(/error/);
    await expect(page.locator('body')).toBeVisible();
  });

  test('seeds page loads', async ({ page }) => {
    await page.goto('/seeds');
    await expect(page).not.toHaveURL(/error/);
    await expect(page.locator('body')).toBeVisible();
  });

  test('library page loads', async ({ page }) => {
    await page.goto('/library');
    await expect(page).not.toHaveURL(/error/);
    await expect(page.locator('body')).toBeVisible();
  });

  test('no console errors on home page', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const actionableErrors = errors.filter(
      (e) =>
        !e.includes('favicon') &&
        !e.includes('Failed to load resource') &&
        !e.includes('status of 500')
    );
    expect(actionableErrors).toHaveLength(0);
  });
});
