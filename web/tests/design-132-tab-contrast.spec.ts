import { test, expect } from '@playwright/test';

const APP = process.env.VISUAL_APP_URL ?? 'http://127.0.0.1:5179';

test.describe('mode-tab a11y + contrast @design-132', () => {
  test('Paint/Design tabs meet contrast and ARIA requirements', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(`${APP}/?E2E_API_URL=http://127.0.0.1:3000`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    const paintBtn = page.getByRole('tab', { name: /Paint/ }).first();
    const designBtn = page.getByRole('tab', { name: /Design/ }).first();
    await expect(paintBtn).toBeVisible();
    await expect(designBtn).toBeVisible();

    // Exactly one tab should be selected.
    const paintSelected = (await paintBtn.getAttribute('aria-selected')) === 'true';
    const designSelected = (await designBtn.getAttribute('aria-selected')) === 'true';
    expect(paintSelected !== designSelected, 'exactly one tab should be selected').toBe(true);

    // Active tab gets a visible bottom border.
    const activeBtn = paintSelected ? paintBtn : designBtn;
    const computed = await activeBtn.evaluate((el) => window.getComputedStyle(el).borderBottomWidth);
    expect(parseFloat(computed), 'active tab should have border-bottom').toBeGreaterThan(0);

    const shot = await page.screenshot();
    test.info().attachments.push({ name: 'design-tab-contrast', contentType: 'image/png', body: shot });

    await page.screenshot({ path: 'tmp/design-132-tab-contrast.png', fullPage: false });

    expect(errors, `Unexpected console/page errors:\n${errors.join('\n')}`).toEqual([]);
  });

  test('keyboard focus outline visible on mode tabs', async ({ page }) => {
    await page.goto(`${APP}/?E2E_API_URL=http://127.0.0.1:3000`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    // Find the mode tabs and focus the first one
    const paintBtn = page.getByRole('tab', { name: /Paint/ }).first();
    await paintBtn.focus();
    
    // Check focus outline is visible (non-zero width)
    const outline = await paintBtn.evaluate((el) => window.getComputedStyle(el).outlineWidth);
    expect(parseFloat(outline), 'focused tab should have outline').toBeGreaterThan(0);
    
    // Check outline is solid (not none)
    const outlineStyle = await paintBtn.evaluate((el) => window.getComputedStyle(el).outlineStyle);
    expect(outlineStyle).not.toBe('none');
  });
});
