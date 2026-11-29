import { test, expect, type Page } from '@playwright/test';

const APP = process.env.VISUAL_APP_URL ?? process.env.E2E_APP_URL ?? 'http://127.0.0.1:5179';

test.describe('Onboarding progress bar + back navigation @design-133', () => {
  test('progress bar renders and back button navigates steps', async ({ page }) => {
    test.setTimeout(120000);

    const errors: string[] = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(`${APP}/onboarding`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);

    // Progress bar visible with step label
    const progressBar = page.locator('[role="progressbar"]');
    await expect(progressBar).toBeVisible();
    const progressText = page.locator('.progress-label');
    await expect(progressText).toBeVisible();

    // Step 1 label (welcome)
    await expect(progressText).toContainText('1 / 5');

    // Back button should be hidden on first step
    const backBtn = page.locator('.back-btn');
    await expect(backBtn).not.toBeVisible();

    // Click "Start setup" → step 2 (garden)
    const startBtn = page.locator('button:has-text("Start setup")').first();
    if (await startBtn.count() > 0) {
      await startBtn.click();
      await page.waitForTimeout(500);
      await expect(progressText).toContainText('2 / 5');
    }

    // Back button now visible
    await expect(backBtn).toBeVisible();

    // Click Back → returns to welcome
    await backBtn.click();
    await page.waitForTimeout(500);
    await expect(progressText).toContainText('1 / 5');

    // No console errors
    expect(errors, `Unexpected console/page errors:\n${errors.join('\n')}`).toEqual([]);
  });
});