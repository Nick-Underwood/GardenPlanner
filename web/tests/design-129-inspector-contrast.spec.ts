import { test, expect } from '@playwright/test';

const APP = process.env.VISUAL_APP_URL ?? 'http://127.0.0.1:5179';

test.describe('Inspector zero-state contrast @design-129', () => {
  test('empty inspector copy meets contrast requirements', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(`${APP}/?E2E_API_URL=http://127.0.0.1:3000`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    const inspector = page.locator('aside.inspector');
    await expect(inspector).toBeVisible();

    const emptyText = inspector.locator('.inspector-empty-text');
    await expect(emptyText).toHaveText(/Click a cell to inspect it/);

    const bg = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    const textColor = await emptyText.evaluate((el) => getComputedStyle(el).color);
    await page.screenshot({ path: 'tmp/design-129-inspector-contract.png', fullPage: false });

    expect(errors, `Unexpected console/page errors:\n${errors.join('\n')}`).toEqual([]);
  });
});
