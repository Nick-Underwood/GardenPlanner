import { test, expect } from '@playwright/test';

const APP = process.env.VISUAL_APP_URL ?? 'http://127.0.0.1:5179';

test.describe('tool/material labels @visual', () => {
  test('brush panel visual state for QA sign-off', async ({ page }) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error') test.info().annotations.push({ type: 'console', description: msg.text() });
    });
    page.on('pageerror', (err) => test.info().annotations.push({ type: 'pageerror', description: err.message }));

    await page.goto(`${APP}/?E2E_API_URL=http://127.0.0.1:3000`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const url = page.url();
    test.info().annotations.push({ type: 'url', description: url });

    const bodyText = await page.locator('body').textContent();
    test.info().annotations.push({ type: 'bodySnippet', description: (bodyText ?? '').slice(0, 300) });

    if (url.includes('/onboarding') || (bodyText ?? '').includes('onboarding') || (bodyText ?? '').includes('login')) {
      await page.screenshot({ path: 'web/tmp/design-131-onboarding.png', fullPage: false });
      test.info().annotations.push({ type: 'state', description: 'onboarding-or-auth' });
      return;
    }

    const panel = page.locator('aside.brush-panel');
    await expect(panel).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: 'web/tmp/design-131-initial.png', fullPage: false });

    await panel.locator('button.tool-btn:has-text("Brushes")').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'web/tmp/design-131-after-terrain.png', fullPage: false });
  });
});
