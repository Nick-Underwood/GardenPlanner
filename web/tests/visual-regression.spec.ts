import { test, expect } from '@playwright/test';
import { existsSync } from 'fs';

/**
 * Visual regression smoke test (MAP / #83).
 *
 * OPT-IN gate. Runs only when VISUAL_REGRESSION=1 AND a baseline image exists at
 * tests/visual-baselines/<name>.png. On first run (no baseline) it captures a
 * screenshot for a human to review + commit, then passes. Later runs compare
 * against the committed baseline; a mismatch fails the test.
 *
 * CI only invokes this with `--grep "@visual"` when VISUAL_REGRESSION=1, so the
 * default CI run never goes red from missing/mismatched baselines.
 */

const BASELINE_DIR = 'tests/visual-baselines';

test('grid renders without console errors @visual', async ({ page }, testInfo) => {
  const url = process.env.VISUAL_APP_URL ?? 'http://localhost:5173';
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  const baselineFile = `${testInfo.title.replace(/\s+/g, '-')}.png`;
  const baselinePath = `${BASELINE_DIR}/${baselineFile}`;

  if (!existsSync(baselinePath)) {
    await page.screenshot({ path: baselinePath, fullPage: false });
    console.log(`Captured new baseline at ${baselinePath} — review and commit it.`);
    test.info().annotations.push({ type: 'visual', description: 'baseline captured' });
    return;
  }

  await expect(page).toHaveScreenshot(baselineFile, { maxDiffPixelRatio: 0.02 });
  expect(errors, `Unexpected console/page errors:\n${errors.join('\n')}`).toEqual([]);
});
