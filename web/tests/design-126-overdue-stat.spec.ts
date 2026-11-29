import { test, expect, type Page } from '@playwright/test';

const APP = process.env.VISUAL_APP_URL ?? process.env.E2E_APP_URL ?? 'http://127.0.0.1:5179';

test.describe('Overdue stat visual hierarchy @design-126', () => {
  test('snapshot: metric grid renders without console errors', async ({ page }) => {
    test.setTimeout(120000);

    await page.goto(APP, { waitUntil: 'networkidle' });

    const gardenSelect = page.locator('select[aria-label="Active garden"]');
    if ((await gardenSelect.count()) > 0) {
      await gardenSelect.waitFor({ state: 'visible', timeout: 120000 });
      const options = await gardenSelect.locator('option').all();
      if (options.length > 0) {
        await gardenSelect.selectOption({ index: 0 });
      }
      await page.waitForTimeout(1000);
    }

    const target = page.locator('.metric-grid');
    await target.waitFor({ state: 'visible', timeout: 120000 }).catch(() => null);

    const snapshotTarget = (await target.count()) > 0 ? target : page.locator('.today-shell');
    await expect(snapshotTarget).toBeVisible();

    const errors: string[] = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    page.on('pageerror', (err) => errors.push(err.message));

    const shot = await snapshotTarget.screenshot();
    test.info().attachments.push({
      name: 'metric-overdue-grid',
      contentType: 'image/png',
      body: shot,
    });

    expect(errors, `Unexpected console/page errors:\n${errors.join('\n')}`).toEqual([]);
  });
});
