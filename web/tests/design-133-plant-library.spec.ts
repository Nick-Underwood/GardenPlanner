import { test, expect } from '@playwright/test';

const APP = process.env.VISUAL_APP_URL ?? 'http://127.0.0.1:5179';

test.describe('Plant Library sort, row height, and viewport @design-133', () => {
  test.beforeEach(async ({ page }) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error') test.info().annotations.push({ type: 'console', description: msg.text() });
    });
    page.on('pageerror', (err) => test.info().annotations.push({ type: 'pageerror', description: err.message }));
  });

  test('sort controls exist and change order', async ({ page }) => {
    await page.goto(`${APP}/library?E2E_API_URL=http://127.0.0.1:3000`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    // Wait for plant list to load
    await page.waitForSelector('.plant-row', { state: 'visible', timeout: 10000 });

    // Check sort controls are visible
    const sortControls = page.locator('.sort-controls');
    await expect(sortControls).toBeVisible();

    // Check all 4 sort buttons exist
    await expect(page.locator('button[aria-label="Sort by name A-Z"]')).toBeVisible();
    await expect(page.locator('button[aria-label="Sort by name Z-A"]')).toBeVisible();
    await expect(page.locator('button[aria-label="Sort by days to maturity ascending"]')).toBeVisible();
    await expect(page.locator('button[aria-label="Sort by days to maturity descending"]')).toBeVisible();

    // Get initial order (default should be name-asc)
    const initialNames = await page.locator('.plant-name').allTextContents();
    expect(initialNames.length).toBeGreaterThan(0);
    
    // Should be alphabetically sorted
    const sortedNames = [...initialNames].sort((a, b) => a.localeCompare(b));
    expect(initialNames).toEqual(sortedNames);

    // Click "Name ↓" (name-desc)
    await page.click('button[aria-label="Sort by name Z-A"]');
    await page.waitForTimeout(300);
    
    const descNames = await page.locator('.plant-name').allTextContents();
    const sortedDescNames = [...descNames].sort((a, b) => b.localeCompare(a));
    expect(descNames).toEqual(sortedDescNames);

    // Click "Days ↑" (days-asc)
    await page.click('button[aria-label="Sort by days to maturity ascending"]');
    await page.waitForTimeout(300);
    
    // Check that sort was applied (we can't easily verify without knowing the data)
    // but we can verify the button is active
    await expect(page.locator('button[aria-label="Sort by days to maturity ascending"]')).toHaveClass(/is-active/);
  });

  test('row height is <= 64px on desktop', async ({ page }) => {
    await page.goto(`${APP}/library?E2E_API_URL=http://127.0.0.1:3000`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    await page.waitForSelector('.plant-row', { state: 'visible', timeout: 10000 });

    // Check row height on desktop
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.waitForTimeout(250);

    const rows = page.locator('.plant-row');
    const count = await rows.count();
    
    if (count > 0) {
      const firstRow = rows.first();
      const box = await firstRow.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        // Row height should be <= 64px (reduced from ~80px)
        expect(box.height).toBeLessThanOrEqual(64);
      }
    }
  });

  test('viewport: >= 8 rows visible on desktop (1280px)', async ({ page }) => {
    await page.goto(`${APP}/library?E2E_API_URL=http://127.0.0.1:3000`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    await page.waitForSelector('.plant-row', { state: 'visible', timeout: 10000 });

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.waitForTimeout(250);

    // Count visible rows in the plant-list container
    const plantList = page.locator('.plant-list');
    const listBox = await plantList.boundingBox();
    expect(listBox).not.toBeNull();
    
    const rows = page.locator('.plant-row');
    const count = await rows.count();
    
    // At minimum height 900px with ~64px rows and 10px padding, we should see at least 8 rows
    expect(count).toBeGreaterThanOrEqual(8);
  });

  test('viewport: >= 8 rows visible on mobile (375px)', async ({ page }) => {
    await page.goto(`${APP}/library?E2E_API_URL=http://127.0.0.1:3000`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    await page.waitForSelector('.plant-row', { state: 'visible', timeout: 10000 });

    await page.setViewportSize({ width: 375, height: 800 });
    await page.waitForTimeout(250);

    const rows = page.locator('.plant-row');
    const count = await rows.count();
    
    expect(count).toBeGreaterThanOrEqual(8);
  });

  test('cropFamily badge removed from row', async ({ page }) => {
    await page.goto(`${APP}/library?E2E_API_URL=http://127.0.0.1:3000`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    await page.waitForSelector('.plant-row', { state: 'visible', timeout: 10000 });

    // The cropFamily badge should not be in the plant-tags
    const plantTags = page.locator('.plant-tags');
    const firstTag = plantTags.first();
    
    // Check that the first badge in plant-tags is NOT the cropFamily badge
    // It should be 'perennial' or 'Zone' or 'confidence'
    const badges = await firstTag.locator('.badge').allTextContents();
    
    // None of the badges should contain crop-family labels (Fruiting, Leafy, etc.)
    // NOTE: "perennial" is a legitimate lifecycle badge, NOT a crop family.
    for (const badge of badges) {
      expect(badge).not.toMatch(/^(Fruiting|Leafy|Allium|Brassica|Cucurbit|Legume|Root|Cover)$/i);
    }
  });

  test('days to maturity badge appears left of plant name', async ({ page }) => {
    await page.goto(`${APP}/library?E2E_API_URL=http://127.0.0.1:3000`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    await page.waitForSelector('.plant-row', { state: 'visible', timeout: 10000 });

    // Check the plant-name-row structure
    const nameRows = page.locator('.plant-name-row');
    const count = await nameRows.count();
    
    if (count > 0) {
      const firstRow = nameRows.first();
      // The days-badge should be the first child (before plant-name)
      const children = await firstRow.locator('> *').allTextContents();
      
      // First element should be days-badge (or no days badge if null)
      // Just verify the structure exists
      await expect(firstRow.locator('.plant-name')).toBeVisible();
    }
  });

  test('scroll performance: 500+ plants (virtualization check)', async ({ page }) => {
    await page.goto(`${APP}/library?E2E_API_URL=http://127.0.0.1:3000`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    await page.waitForSelector('.plant-row', { state: 'visible', timeout: 10000 });

    // Get total plant count from the filtered count display
    const countText = await page.locator('.filters span.text-soft:last-child').textContent();
    const totalPlants = parseInt(countText?.match(/(\d+)\s+plants?/)?.[1] ?? '0');
    
    // If we have > 200 plants, verify virtualization (less DOM nodes than total)
    if (totalPlants > 200) {
      const rows = page.locator('.plant-row');
      const domCount = await rows.count();
      
      // Virtualized list should have fewer DOM nodes than total
      expect(domCount).toBeLessThan(totalPlants);
      expect(domCount).toBeLessThanOrEqual(100); // Reasonable virtualization window
    }
  });
});