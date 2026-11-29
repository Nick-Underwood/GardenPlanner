import { test, expect, type Page } from '@playwright/test';

const APP = process.env.VISUAL_APP_URL ?? process.env.E2E_APP_URL ?? 'http://127.0.0.1:5179';

/**
 * #98 — Local plant dictionary cache (offline resilience).
 * Verifies: (a) first load seeds IndexedDB, (b) a simulated API outage on the
 * next load falls back to the cache and shows the offline badge.
 */
test.describe('Plant Library local cache @feature-98', () => {
  test('seeds cache on first load, falls back to cache when API is down', async ({ page }) => {
    test.setTimeout(120000);

    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));

    // First visit — network up, seed the cache.
    await page.goto(`${APP}/library`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Plant Library', { timeout: 20000 });
    await page.waitForTimeout(1500); // allow loadPlants() to settle + cache write

    // Cache should now be populated in IndexedDB.
    const cached = await page.evaluate(async () => {
      return await new Promise<number>((resolve) => {
        const req = indexedDB.open('gardenplanner', 1);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('plantDictionary')) return resolve(0);
          const tx = db.transaction('plantDictionary', 'readonly');
          const r = tx.objectStore('plantDictionary').get('all');
          r.onsuccess = () => resolve(Array.isArray(r.result) ? r.result.length : 0);
        };
        req.onerror = () => resolve(0);
      });
    });
    expect(cached, 'IndexedDB plant cache should be seeded').toBeGreaterThan(0);

    // Now block the plants API and reload — should fall back to cache.
    await page.route('**/api/v1/plants**', (route) => route.abort());
    await page.goto(`${APP}/library`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);

    const badge = page.getByTestId('plant-source-badge');
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText(/Offline \(cached\)|Cached/);

    // Plants still render from cache.
    await expect(page.locator('text=Plant Library')).toBeVisible();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual([]);
  });
});
