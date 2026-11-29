import { test, expect } from '@playwright/test';

const APP = process.env.E2E_APP_URL ?? 'http://127.0.0.1:5179';

test.describe('Tasks filter mutual-exclusion @design-135', () => {
  test('exactly one filter pill active at a time', async ({ page }) => {
    test.setTimeout(120000);

    const errors: string[] = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(`${APP}/tasks`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);

    const filterBar = page.locator('div:has(> .filter-chip)').first();
    await expect(filterBar).toBeVisible();

    // 1) "All" is active by default
    const allChip = page.locator('.filter-chip:has-text("All")').first();
    await expect(allChip).toHaveClass(/is-active/);

    // 2) Click "Pending" -> only Pending active
    const pendingChip = page.locator('.filter-chip:has-text("Pending")').first();
    await pendingChip.click();
    await page.waitForTimeout(500);

    await expect(allChip).not.toHaveClass(/is-active/);
    await expect(pendingChip).toHaveClass(/is-active/);

    // 3) Click "Done" -> only Done active
    const doneChip = page.locator('.filter-chip:has-text("Done")').first();
    await doneChip.click();
    await page.waitForTimeout(500);

    await expect(pendingChip).not.toHaveClass(/is-active/);
    await expect(doneChip).toHaveClass(/is-active/);

    // 4) Click "All" -> only All active
    await allChip.click();
    await page.waitForTimeout(500);

    await expect(doneChip).not.toHaveClass(/is-active/);
    await expect(allChip).toHaveClass(/is-active/);

    // 5) Click "This week" -> only This week active
    const weekChip = page.locator('.filter-chip:has-text("This week")').first();
    await weekChip.click();
    await page.waitForTimeout(500);

    await expect(allChip).not.toHaveClass(/is-active/);
    await expect(weekChip).toHaveClass(/is-active/);

    // Visual regression snapshot
    await page.screenshot({ path: 'tests/visual-baselines/design-135-filter-mutual-exclusion.spec.ts-snapshots/design-135-filter-mutual-exclusion.png', fullPage: false });

    expect(errors, `Unexpected console/page errors:\n${errors.join('\n')}`).toEqual([]);
  });
});