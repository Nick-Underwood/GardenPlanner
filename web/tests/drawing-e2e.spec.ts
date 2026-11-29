import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

/**
 * Real-browser E2E for the MAP-301 free-form drawing + snapping flow.
 *
 * Drives the actual UI (garden switcher -> Design mode -> tool -> canvas clicks
 * -> Enter to commit) against a running dev server, verifies the result against
 * the LIVE API, and deletes the entity it created so no garden is polluted.
 *
 * The suite switches to garden 2 ("SnapTest2", which has design layers but
 * only the 2 seed entities) and CLEARS its entities at setup so there are no
 * existing-entity vertices to interfere with grid snapping. Garden 1 (heavily
 * seeded) is left untouched — the visual-regression spec relies on it.
 *
 * Run (from web/):
 *   VISUAL_APP_URL=http://127.0.0.1:5179 E2E_API_URL=http://127.0.0.1:3000 npx playwright test --grep @drawing
 */

const APP = process.env.VISUAL_APP_URL ?? process.env.E2E_APP_URL ?? 'http://127.0.0.1:5179';
// API calls go direct to the Fastify instance (avoiding the Vite /api proxy)
// and use 127.0.0.1 (IPv4) so Chromium's localhost->::1 DNS can't fail.
const API = process.env.E2E_API_URL ?? 'http://127.0.0.1:3000';

const API_ATTEMPTS = 5;
const API_BACKOFF_MS = 500;
const SNAP_STORAGE_KEY = 'gardenplanner.map-view';

async function getEntities(request: APIRequestContext, gardenId: number): Promise<any[]> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < API_ATTEMPTS; attempt++) {
    try {
      const res = await request.get(`${API}/api/v1/gardens/${gardenId}/design`);
      if (res.ok()) {
        const body = (await res.json()) as { entities: any[] };
        return body.entities ?? [];
      }
      lastErr = new Error(`GET /gardens/${gardenId}/design -> ${res.status()}`);
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, API_BACKOFF_MS));
  }
  throw new Error(`GET /gardens/${gardenId}/design failed after ${API_ATTEMPTS} attempts: ${String(lastErr)}`);
}

async function getCellSize(request: APIRequestContext, gardenId: number): Promise<number> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < API_ATTEMPTS; attempt++) {
    try {
      const res = await request.get(`${API}/api/v1/gardens`);
      if (res.ok()) {
        const body = (await res.json()) as { data: Array<{ id: number; cellSizePx: number }> };
        const g = body.data.find((x) => x.id === gardenId);
        if (g) return g.cellSizePx;
      }
      lastErr = new Error(`GET /gardens -> ${res.status()}`);
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, API_BACKOFF_MS));
  }
  throw new Error(`GET /gardens failed after ${API_ATTEMPTS} attempts: ${String(lastErr)}`);
}

/** Poll until the garden has at least `minCount` entities (commit propagation). */
async function waitForEntityCount(
  request: APIRequestContext,
  gardenId: number,
  minCount: number,
  timeoutMs = 8000,
): Promise<any[]> {
  const start = Date.now();
  let last: any[] = [];
  while (Date.now() - start < timeoutMs) {
    last = await getEntities(request, gardenId);
    if (last.length >= minCount) return last;
    await new Promise((r) => setTimeout(r, 250));
  }
  return last;
}

/** Switch to garden 2, clearing localStorage first so snap/tool state starts
 *  from KNOWN defaults (the store persists snapEnabled to localStorage on every
 *  update, so a prior run could otherwise leave it in an unknown state). */
async function prepGarden(page: Page, request: APIRequestContext) {
  await page.evaluate((key) => localStorage.removeItem(key), SNAP_STORAGE_KEY);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('select[aria-label="Active garden"]', { timeout: 20000 });
  const sel = page.getByLabel('Active garden');
  await sel.selectOption({ label: 'SnapTest2' });
  await page.waitForTimeout(250);
  const ents = await getEntities(request, 2);
  for (const e of ents) {
    await request.delete(`${API}/api/v1/gardens/2/design/entities/${e.id}`);
  }
}

async function enterDesignMode(page: Page) {
  // Design mode can already be active (e.g. persisted across a reload); the
  // snap toolbar then overlays the mode button, so only click when needed.
  const designBtn = page.getByRole('button', { name: /Design/ });
  const cls = (await designBtn.getAttribute('class')) ?? '';
  if (!cls.includes('is-active')) await designBtn.click();
  const layer = page.locator('.layer-item').first();
  if (await layer.count()) await layer.click();
  await page.waitForSelector('.spatial-viewport');
  const reset = page.getByRole('button', { name: /Reset view/ });
  if (await reset.count()) await reset.click();
  await page.waitForTimeout(150);
}

/** Click at a WORLD coordinate (== client offset from the viewport origin at zoom 1). */
async function clickWorld(page: Page, wx: number, wy: number) {
  const box = await page.locator('.spatial-viewport').boundingBox();
  if (!box) throw new Error('spatial-viewport has no bounding box');
  await page.mouse.click(box.x + wx, box.y + wy);
  // Settle so the store's isDrawing / point-append updates before the next
  // synthetic click (human-paced clicks never hit this race).
  await page.waitForTimeout(60);
}

function isAligned(v: number, cell: number): boolean {
  return Math.abs(v % cell) < 0.001;
}

/**
 * Click targets near distinct grid intersections, each offset by +4 (within the
 * 8px snap tolerance) so snapping fires — a raw click would NOT be grid-aligned.
 */
function snapTargets(cell: number) {
  return [
    { x: cell + 4, y: cell + 4 },
    { x: cell * 2 + 4, y: cell + 4 },
    { x: cell + 4, y: cell * 2 - 4 },
  ];
}

const GARDEN_ID = 2; // "SnapTest2" — has layers, cleared at setup.

// Open/closed free-form tools (polyline/curve/polygon) share the multi-point
// commit path; circle is the two-click center+radius tool.
const MULTI_TOOLS = [
  { id: 'polygon', entityType: 'polygon' },
  { id: 'polyline', entityType: 'polyline' },
  { id: 'curve', entityType: 'curve' },
] as const;

test.describe('MAP-301 free-form drawing @drawing', () => {
  for (const tool of MULTI_TOOLS) {
    test(`${tool.id}: draw 3 points, snap to grid, persist, and clean up`, async ({ page, request }) => {
      const errors: string[] = [];
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      page.on('pageerror', (e) => errors.push(e.message));

      await page.goto(APP, { waitUntil: 'networkidle' });
      await prepGarden(page, request);
      await enterDesignMode(page);
      await page.getByRole('button', { name: new RegExp(tool.id, 'i') }).first().click();

      const cell = await getCellSize(request, GARDEN_ID);
      const targets = snapTargets(cell);
      const before = (await getEntities(request, GARDEN_ID)).length;

      for (let i = 0; i < targets.length; i++) {
        await clickWorld(page, targets[i].x, targets[i].y);
        await expect(page.locator('svg.drawing-preview')).toHaveCount(1);
      }

      await page.keyboard.press('Enter');
      await expect(page.locator('svg.drawing-preview')).toHaveCount(0);

      const ents = await waitForEntityCount(request, GARDEN_ID, before + 1);
      const entity = ents[ents.length - 1];
      expect(entity?.entityType).toBe(tool.entityType);
      expect(entity?.geometry?.points?.length).toBe(3);
      for (const p of entity.geometry.points) {
        expect(isAligned(p.x, cell), `x=${p.x} not grid-aligned`).toBe(true);
        expect(isAligned(p.y, cell), `y=${p.y} not grid-aligned`).toBe(true);
      }

      const del = await request.delete(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities/${entity.id}`);
      expect(del.ok()).toBeTruthy();
      expect((await getEntities(request, GARDEN_ID)).length).toBe(before);

      expect(errors, `no console/page errors:\n${errors.join('\n')}`).toEqual([]);
    });
  }

  test('circle: two clicks define center + radius and persist', async ({ page, request }) => {
    await page.goto(APP, { waitUntil: 'networkidle' });
    await prepGarden(page, request);
    await enterDesignMode(page);
    await page.getByRole('button', { name: /Circle/ }).first().click();

    const cell = await getCellSize(request, GARDEN_ID);
    const before = (await getEntities(request, GARDEN_ID)).length;
    await clickWorld(page, cell + 4, cell + 4); // center -> snaps to (cell, cell)
    await clickWorld(page, cell * 2 + 4, cell + 4); // radius edge -> commits

    const ents = await waitForEntityCount(request, GARDEN_ID, before + 1);
    const circle = ents[ents.length - 1];
    expect(circle?.entityType).toBe('circle');
    expect(isAligned(circle.geometry.x, cell)).toBe(true);
    expect(isAligned(circle.geometry.y, cell)).toBe(true);
    expect(circle.geometry.radius, 'radius should be positive').toBeGreaterThan(0);

    const del = await request.delete(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities/${circle.id}`);
    expect(del.ok()).toBeTruthy();
  });

  test('hotkeys: 1-4 select tools, X toggles snap', async ({ page, request }) => {
    await page.goto(APP, { waitUntil: 'networkidle' });
    await prepGarden(page, request);
    await enterDesignMode(page);

    // Start on Select, then drive tool selection purely via keyboard.
    // Match by title (e.g. "Curve (3)") — the object library also has a
    // "Path Curve" button, so a bare text match is ambiguous.
    const activeTool = (label: string) =>
      page.locator(`.tool-btn.is-active[title^="${label}"]`);

    await page.keyboard.press('1');
    await expect(activeTool('Polygon')).toHaveCount(1);
    await page.keyboard.press('2');
    await expect(activeTool('Polyline')).toHaveCount(1);
    await page.keyboard.press('3');
    await expect(activeTool('Curve')).toHaveCount(1);
    await page.keyboard.press('4');
    await expect(activeTool('Circle')).toHaveCount(1);
    await page.keyboard.press('0');
    // Select has no drawing-tool button; verify the palette deactivates.
    await expect(activeTool('Polygon')).toHaveCount(0);

    // X toggles snapping. The master "Snap" chip's label flips on/off; poll
    // for it (the store update is debounced through Svelte reactivity).
    const snapChip = page.locator('.snap-toolbar button[aria-pressed]').first();
    const before = (await snapChip.textContent())?.trim();
    await page.keyboard.press('x');
    await expect.poll(() => snapChip.textContent(), { timeout: 4000 }).not.toBe(before);

    // M toggles the measure overlay (MAP-303): aria-pressed flips on the chip.
    const measureChip = page.getByTestId('measure-toggle');
    const measureBefore = await measureChip.getAttribute('aria-pressed');
    await page.keyboard.press('m');
    await expect(measureChip).toHaveAttribute(
      'aria-pressed',
      measureBefore === 'true' ? 'false' : 'true',
    );
    await page.keyboard.press('m');
    await expect(measureChip).toHaveAttribute('aria-pressed', measureBefore ?? 'false');
  });

  test('measure overlay: toggle persists, live draft label shows real units, entity Dimensions readout', async ({ page, request }) => {
    await page.goto(APP, { waitUntil: 'networkidle' });
    await prepGarden(page, request);
    await enterDesignMode(page);

    // (a) Toggle: defaults OFF after localStorage clear, flips ON, persists across reload.
    const chip = page.getByTestId('measure-toggle');
    await chip.waitFor();
    expect(await chip.getAttribute('aria-pressed')).toBe('false');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await page.reload({ waitUntil: 'networkidle' });
    await enterDesignMode(page);
    await expect(page.getByTestId('measure-toggle')).toHaveAttribute('aria-pressed', 'true');

    // Re-prep: reload landed us back on the default garden; measurement state persisted.
    const sel = page.getByLabel('Active garden');
    await sel.selectOption({ label: 'SnapTest2' });
    await page.waitForTimeout(250);

    // (b) Live draft label: polyline (cell,cell)->(2cell,cell) with hover at (3cell,cell)
    // is exactly 2 grid cells = 2 ft under the 12in/cell convention -> label "2'".
    const cell = await getCellSize(request, GARDEN_ID);
    const before = (await getEntities(request, GARDEN_ID)).length;
    await page.getByRole('button', { name: /Polyline/ }).first().click();
    await clickWorld(page, cell + 4, cell + 4);
    await clickWorld(page, cell * 2 + 4, cell + 4);
    const box = await page.locator('.spatial-viewport').boundingBox();
    if (!box) throw new Error('spatial-viewport has no bounding box');
    await page.mouse.move(box.x + cell * 3 + 4, box.y + cell + 4);
    const label = page.locator('svg.drawing-preview text.measure-label');
    await expect(label).toHaveCount(1);
    await expect(label).toHaveText(/2'/);

    // Commit and verify persisted entity, then check the Dimensions readout.
    await page.keyboard.press('Enter');
    await expect(page.locator('svg.drawing-preview')).toHaveCount(0);
    const ents = await waitForEntityCount(request, GARDEN_ID, before + 1);
    const line = ents[ents.length - 1];
    expect(line?.entityType).toBe('polyline');

    // (c) Entity Dimensions readout: switch to Select and select the drawn
    // polyline. A horizontal 2-point polyline has a zero-height bounding box,
    // which Playwright treats as "not visible" — real mouse clicks are
    // rejected — so dispatch the click event directly on the path.
    await page.keyboard.press('0');
    await page.locator('.design-entity').last().dispatchEvent('click');
    const dims = page.getByTestId('entity-dimensions');
    await expect(dims).toBeVisible();
    await expect(dims).toContainText(/Length: 1'/);

    const del = await request.delete(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities/${line.id}`);
    expect(del.ok()).toBeTruthy();
  });

  test('templates: starter scene apply (append) creates layers + entities, then cleans up @map401', async ({ page, request }) => {
    await page.goto(APP, { waitUntil: 'networkidle' });
    await prepGarden(page, request);
    await enterDesignMode(page);

    // Layers before (garden 2 keeps its seed layers; entities were cleared by prepGarden).
    const beforeRes = await request.get(`${API}/api/v1/gardens/${GARDEN_ID}/design`);
    expect(beforeRes.ok()).toBeTruthy();
    const before = (await beforeRes.json()) as { layers: any[]; entities: any[] };
    const beforeLayerIds = new Set(before.layers.map((l: any) => l.id));

    // Pick the kitchen-beds starter and apply in APPEND mode (non-destructive).
    const picker = page.getByLabel('Starter scene');
    await picker.waitFor();
    await picker.selectOption('kitchen-beds');
    await page.getByRole('button', { name: 'Apply template (append)' }).click();

    // Poll the live API until the appended template layers land.
    let after: { layers: any[]; entities: any[] } = { layers: [], entities: [] };
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API}/api/v1/gardens/${GARDEN_ID}/design`);
          if (!res.ok()) return -1;
          after = (await res.json()) as { layers: any[]; entities: any[] };
          return after.layers.length;
        },
        { timeout: 10000 },
      )
      .toBeGreaterThan(before.layers.length);

    const newLayers = after.layers.filter((l: any) => !beforeLayerIds.has(l.id));
    expect(newLayers.length).toBeGreaterThan(0);
    const newLayerIds = new Set(newLayers.map((l: any) => l.id));
    const newEntities = after.entities.filter((e: any) => newLayerIds.has(e.designLayerId));
    expect(newEntities.length).toBeGreaterThan(0);
    // Template content sanity: kitchen-beds ships raised beds as polygons.
    expect(newEntities.some((e: any) => e.entityType === 'polygon')).toBe(true);

    // Cleanup: delete appended layers (cascade deletes their entities).
    for (const layer of newLayers) {
      const del = await request.delete(`${API}/api/v1/gardens/${GARDEN_ID}/design/layers/${layer.id}`);
      expect(del.ok()).toBeTruthy();
    }
    const finalRes = await request.get(`${API}/api/v1/gardens/${GARDEN_ID}/design`);
    const final = (await finalRes.json()) as { layers: any[] };
    expect(final.layers.length).toBe(before.layers.length);
  });

  test('snap toggle: with snapping OFF, points are NOT grid-aligned', async ({ page, request }) => {
    await page.goto(APP, { waitUntil: 'networkidle' });
    await prepGarden(page, request);
    await enterDesignMode(page);
    await page.getByRole('button', { name: /Polygon/ }).first().click();

    const snapChip = page.locator('.snap-toolbar button[aria-pressed]').first();
    await snapChip.waitFor();
    if ((await snapChip.getAttribute('aria-pressed')) === 'true') await snapChip.click();
    expect(await snapChip.getAttribute('aria-pressed')).toBe('false');

    const cell = await getCellSize(request, GARDEN_ID);
    const before = (await getEntities(request, GARDEN_ID)).length;
    const t = snapTargets(cell);
    await clickWorld(page, t[0].x, t[0].y);
    await clickWorld(page, t[1].x, t[1].y);
    await page.keyboard.press('Enter');

    const ents = await waitForEntityCount(request, GARDEN_ID, before + 1);
    const poly = ents[ents.length - 1];
    const p0 = poly.geometry.points[0];
    const p1 = poly.geometry.points[1];
    expect(isAligned(p0.x, cell) && isAligned(p0.y, cell)).toBe(false);
    expect(isAligned(p1.x, cell) && isAligned(p1.y, cell)).toBe(false);

    const del = await request.delete(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities/${poly.id}`);
    expect(del.ok()).toBeTruthy();
  });

  test('background: URL import + scale edits persist to layer metadata, then clear @map402', async ({ page, request }) => {
    await page.goto(APP, { waitUntil: 'networkidle' });
    await prepGarden(page, request);
    await enterDesignMode(page);

    const DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    const layersOf = async () => {
      const res = await request.get(`${API}/api/v1/gardens/${GARDEN_ID}/design`);
      expect(res.ok()).toBeTruthy();
      return ((await res.json()) as { layers: any[] }).layers;
    };

    // (a) Import via the "Image URL or data URL" field in the Layer background panel.
    const urlInput = page.getByLabel('Image URL or data URL');
    await urlInput.waitFor();
    await urlInput.fill(DATA_URL);
    await urlInput.blur(); // fires on:change -> POST .../background

    let bgLayer: any = null;
    await expect
      .poll(async () => {
        const layers = await layersOf();
        bgLayer = layers.find((l: any) => l.backgroundImageUrl === DATA_URL) ?? null;
        return bgLayer ? 1 : 0;
      }, { timeout: 10000 })
      .toBe(1);

    // (b) Calibrated scale edit persists: set Scale X to 2.5 via the panel input.
    const scaleInput = page.getByLabel('Scale X');
    await scaleInput.fill('2.5');
    await scaleInput.blur();
    await expect
      .poll(async () => {
        const layers = await layersOf();
        const l = layers.find((x: any) => x.id === bgLayer.id);
        return l?.backgroundScaleX ?? -1;
      }, { timeout: 10000 })
      .toBe(2.5);

    // (c) Clearing the URL field resets backgroundImageUrl to null.
    await urlInput.fill('');
    await urlInput.blur();
    await expect
      .poll(async () => {
        const layers = await layersOf();
        const l = layers.find((x: any) => x.id === bgLayer.id);
        if (!l) return 'no-layer';
        return l.backgroundImageUrl == null || l.backgroundImageUrl === '' ? 'cleared' : 'still-set';
      }, { timeout: 10000 })
      .toBe('cleared');

    // Cleanup: restore neutral scale so later runs start from defaults.
    const restore = await request.post(
      `${API}/api/v1/gardens/${GARDEN_ID}/design/layers/${bgLayer.id}/background`,
      { data: { backgroundScaleX: 1, backgroundScaleY: 1 } },
    );
    expect(restore.ok()).toBeTruthy();
  });

  test('design analysis: findings render, severity filter hides high, estimate summary @map501', async ({ page, request }) => {
    await page.goto(APP, { waitUntil: 'networkidle' });
    await prepGarden(page, request);
    await enterDesignMode(page);

    // Seed a finding-rich entity via the API: unlabeled polygon that shoots far
    // out of bounds -> guarantees a HIGH (out-of-bounds) and a LOW (missing
    // label) finding regardless of garden 2's grid dimensions.
    const designRes = await request.get(`${API}/api/v1/gardens/${GARDEN_ID}/design`);
    expect(designRes.ok()).toBeTruthy();
    const design = (await designRes.json()) as { layers: any[] };
    expect(design.layers.length).toBeGreaterThan(0);
    const layerId = design.layers[0].id as number;

    const create = await request.post(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities`, {
      data: {
        designLayerId: layerId,
        entityType: 'polygon',
        label: '',
        geometry: {
          points: [
            { x: 10, y: 10 },
            { x: 99999, y: 10 },
            { x: 99999, y: 120 },
            { x: 10, y: 120 },
          ],
        },
        style: { fill: '#88aa66', stroke: '#557744', opacity: 0.7 },
        properties: {},
      },
    });
    expect(create.ok()).toBeTruthy();
    const entity = (await create.json()) as { id: number };

    try {
      // The finding's focus-entity click resolves against the web store's
      // designEntities, which only loads on design load — the entity was seeded
      // out-of-band via the API, so reload and re-select the garden first
      // (reload lands on the default garden, per the measure-overlay test).
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForSelector('select[aria-label="Active garden"]', { timeout: 20000 });
      await page.getByLabel('Active garden').selectOption({ label: 'SnapTest2' });
      await page.waitForTimeout(250);
      await enterDesignMode(page);

      // The Design analysis panel defaults open; refresh to pick up the new entity.
      await page.getByRole('button', { name: /Refresh analysis|Analyzing/ }).click();

      // Findings summary + the high out-of-bounds and low missing-label rows.
      // NOTE: the Svelte template renders this paragraph across multiple source
      // lines, so use \s+ (Playwright regex matching does NOT normalize whitespace).
      await expect(page.getByText(/Findings:\s*\d+\s*\(H\s*\d+,\s*M\s*\d+,\s*L\s*\d+\)/)).toBeVisible();
      const oob = page.getByRole('button', { name: /Entity out of bounds/ });
      const missingLabel = page.getByRole('button', { name: /Missing label/ });
      await expect(oob.first()).toBeVisible();
      await expect(missingLabel.first()).toBeVisible();

      // Severity filter: unchecking "High findings" hides out-of-bounds but
      // keeps the low missing-label finding (client-side filterFindings path).
      await page.getByLabel('High findings').uncheck();
      await expect(oob).toHaveCount(0);
      await expect(missingLabel.first()).toBeVisible();
      await page.getByLabel('High findings').check();
      await expect(oob.first()).toBeVisible();

      // Clicking a finding focuses its entity: the Entity properties panel
      // switches from "Select an entity to edit properties." to the edit form.
      // (data-testid="entity-dimensions" only renders when the measure overlay
      // is ON, so assert selection via the properties form instead.)
      await oob.first().click();
      await expect(page.getByText('Select an entity to edit properties.')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Delete entity' })).toBeVisible();

      // Estimate summary renders with entity count + cost (multi-line template -> \s+).
      await expect(page.getByText(/Estimate:\s*\d+\s*entities/)).toBeVisible();
    } finally {
      const del = await request.delete(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities/${entity.id}`);
      expect(del.ok()).toBeTruthy();
    }
  });

  test('analysis overlay: canvas markers render per severity and follow the filter @map503', async ({ page, request }) => {
    await page.goto(APP, { waitUntil: 'networkidle' });
    await prepGarden(page, request);
    await enterDesignMode(page);

    // Seed an unlabeled far-out-of-bounds polygon: guarantees a HIGH
    // (out-of-bounds) and a LOW (missing label) finding, both carrying a
    // location -> both must materialize as canvas markers.
    const designRes = await request.get(`${API}/api/v1/gardens/${GARDEN_ID}/design`);
    expect(designRes.ok()).toBeTruthy();
    const design = (await designRes.json()) as { layers: any[] };
    const layerId = design.layers[0].id as number;

    const create = await request.post(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities`, {
      data: {
        designLayerId: layerId,
        entityType: 'polygon',
        label: '',
        geometry: {
          points: [
            { x: 10, y: 10 },
            { x: 99999, y: 10 },
            { x: 99999, y: 120 },
            { x: 10, y: 120 },
          ],
        },
        style: { fill: '#88aa66', stroke: '#557744', opacity: 0.7 },
        properties: {},
      },
    });
    expect(create.ok()).toBeTruthy();
    const entity = (await create.json()) as { id: number };

    try {
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForSelector('select[aria-label="Active garden"]', { timeout: 20000 });
      await page.getByLabel('Active garden').selectOption({ label: 'SnapTest2' });
      await page.waitForTimeout(250);
      await enterDesignMode(page);

      // NOTE: the app auto-runs analysis on design load, so the overlay may
      // already exist. Refresh to pick up the freshly seeded entity.
      await page.getByRole('button', { name: /Refresh analysis|Analyzing/ }).click();
      await expect(page.getByText(/Findings:\s*\d+\s*\(H\s*\d+,\s*M\s*\d+,\s*L\s*\d+\)/)).toBeVisible();

      // Markers land on the canvas: at least one high + one low.
      const overlay = page.getByTestId('analysis-overlay');
      await expect(overlay).toBeVisible();
      const highMarkers = page.locator('[data-testid="finding-marker"][data-severity="high"]');
      const lowMarkers = page.locator('[data-testid="finding-marker"][data-severity="low"]');
      await expect(highMarkers.first()).toBeAttached();
      await expect(lowMarkers.first()).toBeAttached();

      // Severity filter is shared with the findings list: unchecking "High
      // findings" removes high markers from the canvas while low remain.
      await page.getByLabel('High findings').uncheck();
      await expect(highMarkers).toHaveCount(0);
      await expect(lowMarkers.first()).toBeAttached();
      await page.getByLabel('High findings').check();
      await expect(highMarkers.first()).toBeAttached();
    } finally {
      const del = await request.delete(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities/${entity.id}`);
      expect(del.ok()).toBeTruthy();
    }
  });

  test('recommendation deep link /?analysis=1 forces design-studio and runs analysis @map504', async ({ page }) => {
    // Start clean: quick-paint is the persisted default, so a passing test
    // proves the DEEP LINK (not stale localStorage) forced design-studio.
    await page.goto(APP, { waitUntil: 'networkidle' });
    await page.evaluate((key) => localStorage.removeItem(key), SNAP_STORAGE_KEY);

    await page.goto(`${APP}/?analysis=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector('select[aria-label="Active garden"]', { timeout: 20000 });

    // Design-studio mode is active (mode chip carries is-active).
    await expect(page.getByRole('button', { name: /Design/ })).toHaveClass(/is-active/, { timeout: 15000 });

    // Analysis panel auto-opened: toggle checked + Refresh control visible.
    await expect(page.getByLabel('Show findings and estimates')).toBeChecked();
    await expect(page.getByRole('button', { name: /Refresh analysis|Analyzing/ })).toBeVisible();

    // Analysis actually ran on load: findings summary + estimate rendered.
    // (Whitespace-tolerant regex — Svelte multi-line template text.)
    await expect(page.getByText(/Findings:\s*\d+\s*\(H\s*\d+,\s*M\s*\d+,\s*L\s*\d+\)/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Estimate:\s*\d+\s*entities/)).toBeVisible();
  });

  test('/today rec card surfaces design signals and links to /?analysis=1 @map504', async ({ page, request }) => {
    // Seed an unlabeled out-of-bounds polygon -> /recommendations/today emits
    // design-out-of-bounds (high) with actionHref '/?analysis=1'.
    const designRes = await request.get(`${API}/api/v1/gardens/${GARDEN_ID}/design`);
    expect(designRes.ok()).toBeTruthy();
    const design = (await designRes.json()) as { layers: any[] };
    const layerId = design.layers[0].id as number;

    const create = await request.post(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities`, {
      data: {
        designLayerId: layerId,
        entityType: 'polygon',
        label: '',
        geometry: {
          points: [
            { x: 10, y: 10 },
            { x: 99999, y: 10 },
            { x: 99999, y: 120 },
            { x: 10, y: 120 },
          ],
        },
        style: { fill: '#88aa66', stroke: '#557744', opacity: 0.7 },
        properties: {},
      },
    });
    expect(create.ok()).toBeTruthy();
    const entity = (await create.json()) as { id: number };

    try {
      // /today reads the active garden from hpSettings — point it at garden 2
      // and clear map-view state so the click-through proves the deep link.
      await page.goto(APP, { waitUntil: 'networkidle' });
      await page.evaluate(
        ({ snapKey, gardenId }) => {
          localStorage.removeItem(snapKey);
          const raw = localStorage.getItem('hpSettings');
          const settings = raw ? JSON.parse(raw) : {};
          settings.activeGardenId = gardenId;
          localStorage.setItem('hpSettings', JSON.stringify(settings));
        },
        { snapKey: SNAP_STORAGE_KEY, gardenId: GARDEN_ID },
      );

      await page.goto(`${APP}/today`, { waitUntil: 'networkidle' });

      // The design-signal rec card renders with the API-emitted title.
      const recCard = page.getByText(/map element(s)? out of bounds/);
      await expect(recCard).toBeVisible({ timeout: 15000 });

      // Its Open link targets the analysis deep link; clicking it lands in
      // design-studio with the analysis panel open (MAP-504 full loop).
      const openLink = page
        .locator('.care-item', { hasText: /out of bounds/ })
        .getByRole('link', { name: 'Open' });
      await expect(openLink).toHaveAttribute('href', '/?analysis=1');
      await openLink.click();
      await page.waitForSelector('select[aria-label="Active garden"]', { timeout: 20000 });
      await expect(page.getByRole('button', { name: /Design/ })).toHaveClass(/is-active/, { timeout: 15000 });
      await expect(page.getByLabel('Show findings and estimates')).toBeChecked();
    } finally {
      const del = await request.delete(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities/${entity.id}`);
      expect(del.ok()).toBeTruthy();
    }
  });

  test('style packs: Blueprint restyles the canvas, persists, and never writes data @map601', async ({ page }) => {
    // Fresh map-view state -> quick-paint mode, stylePack null (Classic).
    await page.goto(APP, { waitUntil: 'networkidle' });
    await page.evaluate((key) => localStorage.removeItem(key), SNAP_STORAGE_KEY);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('select[aria-label="Active garden"]', { timeout: 20000 });

    const mapCanvas = page.getByRole('main', { name: 'Garden map' });
    const BLUEPRINT_BG = 'rgb(11, 31, 58)'; // stylePacks.ts blueprint background #0b1f3a

    // Classic default: no blueprint background.
    await expect(mapCanvas).not.toHaveCSS('background-color', BLUEPRINT_BG);

    // Style packs are PRESENTATION ONLY: no API write may fire while switching.
    const writes: string[] = [];
    page.on('request', (req) => {
      if (req.method() !== 'GET' && req.url().includes('/api/')) writes.push(`${req.method()} ${req.url()}`);
    });

    await page.getByRole('button', { name: 'Blueprint' }).click();
    await expect(mapCanvas).toHaveCSS('background-color', BLUEPRINT_BG);

    // Persists across reload (mapView store hydrates stylePack from localStorage).
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('select[aria-label="Active garden"]', { timeout: 20000 });
    await expect(mapCanvas).toHaveCSS('background-color', BLUEPRINT_BG);

    // Classic restores the canonical look (null pack contract).
    await page.getByRole('button', { name: 'Classic' }).click();
    await expect(mapCanvas).not.toHaveCSS('background-color', BLUEPRINT_BG);

    expect(writes).toEqual([]);
  });

  test('snapshots: save via panel, mutate live design, restore round-trips the entity @map602', async ({ page, request }) => {
    await page.goto(APP, { waitUntil: 'networkidle' });
    await prepGarden(page, request);
    await enterDesignMode(page);

    // Seed a labeled entity via the API — the snapshot panel builds its state
    // from the LIVE STORE, so the design doc must be reloaded before saving.
    const designRes = await request.get(`${API}/api/v1/gardens/${GARDEN_ID}/design`);
    expect(designRes.ok()).toBeTruthy();
    const design = (await designRes.json()) as { layers: any[] };
    const layerId = design.layers[0].id as number;

    const KEEP_LABEL = 'SnapKeep';
    const create = await request.post(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities`, {
      data: {
        designLayerId: layerId,
        entityType: 'polygon',
        label: KEEP_LABEL,
        geometry: {
          points: [
            { x: 20, y: 20 },
            { x: 80, y: 20 },
            { x: 80, y: 80 },
            { x: 20, y: 80 },
          ],
        },
        style: { fill: '#88aa66', stroke: '#557744', opacity: 0.7 },
        properties: {},
      },
    });
    expect(create.ok()).toBeTruthy();
    const entity = (await create.json()) as { id: number };

    // Reload + reselect so the store's designEntities include the seeded entity
    // (API-seeded entities are invisible to the store until the doc reloads).
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('select[aria-label="Active garden"]', { timeout: 20000 });
    await page.getByLabel('Active garden').selectOption({ label: 'SnapTest2' });
    await page.waitForTimeout(250);
    await enterDesignMode(page);

    // Save a snapshot through the panel (unique name -> unambiguous row).
    const snapName = `e2e-snap-${Date.now()}`;
    await page.getByTestId('snapshot-name-input').fill(snapName);
    await page.getByTestId('snapshot-create').click();
    const row = page.locator('[data-testid="snapshot-row"]', { hasText: snapName });
    await expect(row).toBeVisible({ timeout: 15000 });
    // Summary counts render (>=1 layer / >=1 entity captured).
    await expect(row.getByText(/[1-9]\d*L\s*\/\s*[1-9]\d*E/)).toBeVisible();

    // Mutate the live design out-of-band: delete the seeded entity.
    const del = await request.delete(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities/${entity.id}`);
    expect(del.ok()).toBeTruthy();
    let entities = await getEntities(request, GARDEN_ID);
    expect(entities.some((e) => e.label === KEEP_LABEL)).toBe(false);

    // Restore via the panel: the snapshot's canonical state replaces the live
    // layers, resurrecting the deleted entity (verified against the LIVE API).
    await row.getByTestId('snapshot-restore').click();
    const deadline = Date.now() + 15000;
    let restored = false;
    while (Date.now() < deadline) {
      entities = await getEntities(request, GARDEN_ID);
      if (entities.some((e) => e.label === KEEP_LABEL)) {
        restored = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    expect(restored, `entity "${KEEP_LABEL}" should be back after restore`).toBe(true);

    // The panel reloaded the design doc after restore: the resurrected entity
    // is visible in the design-studio entity list (store-side round-trip).
    await expect(page.getByText(KEEP_LABEL).first()).toBeVisible({ timeout: 15000 });

    // Cleanup: remove restored entities so later specs start from a clean garden.
    entities = await getEntities(request, GARDEN_ID);
    for (const e of entities) {
      await request.delete(`${API}/api/v1/gardens/${GARDEN_ID}/design/entities/${e.id}`);
    }
  });
});
