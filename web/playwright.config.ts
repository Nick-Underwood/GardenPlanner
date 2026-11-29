import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright config for the opt-in visual regression gate (MAP / #83) and the
 * MAP-301 free-form drawing E2E (tag @drawing).
 *
 * Run visual only:  VISUAL_REGRESSION=1 npx playwright test --grep "@visual"
 * Run drawing only: VISUAL_APP_URL=http://localhost:5179 npx playwright test --grep "@drawing"
 *
 * Requires a running app (default http://localhost:5173, override with
 * VISUAL_APP_URL) AND the Fastify API on :3000 (Vite proxies /api to it).
 *
 * NOTE: the API is a single shared instance, so the E2E specs are run
 * serially (workers: 1) with retries so transient 5xx under load recover,
 * rather than hammering the API in parallel.
 */
export default defineConfig({
  testDir: './tests',
  snapshotDir: './tests/visual-baselines',
  timeout: 30_000,
  expect: { timeout: 15_000, toHaveScreenshot: { maxDiffPixelRatio: 0.02 } },
  /* Serial + retries: the shared single-instance API cannot take parallel
     bursts from multiple workers without intermittent 5xx. */
  workers: 1,
  retries: 2,
  use: {
    baseURL: process.env.VISUAL_APP_URL ?? 'http://localhost:5173',
    viewport: { width: 1280, height: 800 },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
