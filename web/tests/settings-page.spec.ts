import { test, expect, type Page } from '@playwright/test';

const APP = process.env.VISUAL_APP_URL ?? process.env.E2E_APP_URL ?? 'http://127.0.0.1:5179';

test.describe('Settings page @settings', () => {
  test('Garden Configuration heading + table structure', async ({ page }) => {
    await page.goto(`${APP}/settings`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(450)

    const pageHeader = page.getByRole('heading', { name: /Garden Configuration/ })
    await expect(pageHeader).toBeVisible()

    const rows = await page.locator('table.garden-table tbody tr.garden-row').count()
    expect(rows).toBeGreaterThan(0)
  })

  test('Settings page visual snapshot', async ({ page }) => {
    await page.goto(`${APP}/settings`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(450)
    await expect(page).toHaveScreenshot('settings-page.png', { fullPage: true })
  })
})
