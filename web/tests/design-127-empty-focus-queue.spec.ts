import { test, expect, type Page } from '@playwright/test';

const APP = process.env.E2E_APP_URL ?? 'http://127.0.0.1:5179';

test.describe('Empty Focus Queue actions @design-127', () => {
  test('hides stale batch actions when queue is empty', async ({ page }) => {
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

    const emptyTitle = page.getByRole('heading', { name: 'No open tasks' });
    await emptyTitle.waitFor({ state: 'visible', timeout: 120000 }).catch(() => null);

    const actionButtons = page.locator('.panel-head-actions .text-action');
    const count = await actionButtons.count();
    expect(count).toBe(0);

    const errors: string[] = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    page.on('pageerror', (err) => errors.push(err.message));

    const target = page.locator('.panel-queue, .today-shell').first();
    const shot = await target.screenshot();
    test.info().attachments.push({
      name: 'empty-focus-queue',
      contentType: 'image/png',
      body: shot,
    });

    expect(errors, `Unexpected console/page errors:\n${errors.join('\n')}`).toEqual([]);
  });
});
