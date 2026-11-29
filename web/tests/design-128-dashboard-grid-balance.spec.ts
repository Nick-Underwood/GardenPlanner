import { test, expect } from '@playwright/test';

const APP = process.env.VISUAL_APP_URL ?? 'http://127.0.0.1:5179';

test.describe('today dashboard grid balance @design-128', () => {
  test('captures today-page snapshots at desktop and mobile viewports', async ({ page }) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error') test.info().annotations.push({ type: 'console', description: msg.text() });
    });
    page.on('pageerror', (err) => test.info().annotations.push({ type: 'pageerror', description: err.message }));

    await page.goto(`${APP}/today?E2E_API_URL=http://127.0.0.1:3000`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    await page.setViewportSize({ width: 375, height: 900 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'tmp/design-128-dashboard-grid-balance-mobile.png', fullPage: false });

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'tmp/design-128-dashboard-grid-balance-desktop.png', fullPage: false });
  });
});
