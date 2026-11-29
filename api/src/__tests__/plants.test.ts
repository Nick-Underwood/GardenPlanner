/**
 * Tests for plant v2 validation helpers and API endpoints.
 *
 * Unit tests (validateUrl, normalizeDate) run on any machine.
 * Integration tests require better-sqlite3 native bindings and are
 * automatically skipped when those aren't available (e.g., Windows dev
 * without build tools). They always run in Docker / CI.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { validateUrl, normalizeDate } from '../lib/validators.js';

// ─── Unit: validateUrl ────────────────────────────────────────────────────────

describe('validateUrl', () => {
  it('returns null for an empty string (optional field)', () => {
    expect(validateUrl('')).toBeNull();
    expect(validateUrl(null)).toBeNull();
    expect(validateUrl(undefined)).toBeNull();
  });

  it('returns null for a valid https URL', () => {
    expect(validateUrl('https://extension.umn.edu/tomatoes')).toBeNull();
    expect(validateUrl('https://example.com/guide?q=1#sec')).toBeNull();
  });

  it('returns null for a valid http URL', () => {
    expect(validateUrl('http://example.com/plants')).toBeNull();
  });

  it('rejects a non-URL string', () => {
    expect(validateUrl('not-a-url')).toMatch(/valid URL/i);
    expect(validateUrl('just text')).toMatch(/valid URL/i);
  });

  it('rejects javascript: scheme (XSS vector)', () => {
    expect(validateUrl('javascript:alert(1)')).toMatch(/http/i);
  });

  it('rejects ftp: scheme', () => {
    expect(validateUrl('ftp://files.example.com')).toMatch(/http/i);
  });

  it('rejects data: URIs', () => {
    expect(validateUrl('data:text/html,<h1>hi</h1>')).toMatch(/http/i);
  });
});

// ─── Unit: normalizeDate ──────────────────────────────────────────────────────

describe('normalizeDate', () => {
  it('returns undefined for empty string', () => {
    expect(normalizeDate('')).toBeUndefined();
    expect(normalizeDate(null)).toBeUndefined();
    expect(normalizeDate(undefined)).toBeUndefined();
  });

  it('returns YYYY-MM-DD for an ISO datetime string', () => {
    expect(normalizeDate('2025-03-15T00:00:00Z')).toBe('2025-03-15');
    expect(normalizeDate('2024-12-31T23:59:59.999Z')).toBe('2024-12-31');
  });

  it('returns YYYY-MM-DD for a plain date string', () => {
    expect(normalizeDate('2025-06-01')).toBe('2025-06-01');
  });

  it('returns undefined for an invalid date', () => {
    expect(normalizeDate('not-a-date')).toBeUndefined();
    expect(normalizeDate('99-99-99')).toBeUndefined();
  });
});

// ─── Integration: plant API ───────────────────────────────────────────────────
// These tests require better-sqlite3 native bindings.
// They are skipped automatically when the module cannot be loaded.

let sqliteAvailable = false;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Database = require('better-sqlite3');
  const d = new Database(':memory:');
  d.prepare('SELECT 1').get();
  d.close();
  sqliteAvailable = true;
} catch { /* native module not available on this machine */ }

const maybeDescribe = sqliteAvailable ? describe : describe.skip;

// Lazily imported so the import doesn't fail when SQLite isn't available
let app: import('fastify').FastifyInstance | null = null;

maybeDescribe('POST /api/v1/plants (integration)', () => {
  beforeAll(async () => {
    const { buildApp } = await import('../app.js');
    app = await buildApp({ logger: false });
    await app!.ready();
  });

  afterAll(async () => { await app?.close(); app = null; });

  function minPlant(overrides: Record<string, unknown> = {}) {
    return { name: 'Test Tomato', slug: `test-tomato-${Date.now()}`, category: 'vegetable', ...overrides };
  }

  it('creates a plant with valid sourceUrl', async () => {
    const res = await app!.inject({ method: 'POST', url: '/api/v1/plants',
      payload: minPlant({ sourceUrl: 'https://extension.umn.edu/tomatoes' }) });
    expect(res.statusCode).toBe(201);
    expect(res.json().sourceUrl).toBe('https://extension.umn.edu/tomatoes');
  });

  it('rejects an invalid sourceUrl', async () => {
    const res = await app!.inject({ method: 'POST', url: '/api/v1/plants',
      payload: minPlant({ sourceUrl: 'not-a-url' }) });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/valid URL/i);
  });

  it('rejects invalid sourceConfidence', async () => {
    const res = await app!.inject({ method: 'POST', url: '/api/v1/plants',
      payload: minPlant({ sourceConfidence: 'extreme' }) });
    expect(res.statusCode).toBe(400);
  });

  it('normalises sourceLastVerified to YYYY-MM-DD', async () => {
    const res = await app!.inject({ method: 'POST', url: '/api/v1/plants',
      payload: minPlant({ sourceLastVerified: '2025-03-15T00:00:00Z' }) });
    expect(res.statusCode).toBe(201);
    expect(res.json().sourceLastVerified).toBe('2025-03-15');
  });

  it('CREATE + taxonomy: a custom plant exposes binomial and appears in /taxonomy', async () => {
    const slug = `taxon-test-${Date.now()}`;
    const created = await app!.inject({
      method: 'POST', url: '/api/v1/plants',
      payload: {
        name: 'Test Nightshade', slug, category: 'vegetable',
        genusName: 'Solanum', speciesName: 'testii', plantType: 'perennial',
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().scientificName).toBe('Solanum testii');
    expect(created.json().genusName).toBe('Solanum');
    expect(created.json().plantType).toBe('perennial');

    const tax = await app!.inject({ method: 'GET', url: '/api/v1/plants/taxonomy' });
    expect(tax.statusCode).toBe(200);
    const solanum = tax.json().genera.find((g: any) => g.genus === 'Solanum');
    expect(solanum).toBeDefined();
    expect(solanum.plants.some((p: any) => p.binomial === 'Solanum testii')).toBe(true);
  });

  it('GET /plants?plantType=perennial filters by botanical type', async () => {
    const res = await app!.inject({ method: 'GET', url: '/api/v1/plants?plantType=perennial' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data.every((p: any) => p.plantType === 'perennial')).toBe(true);
  });

  it('GET /plants?genus=Brassica filters by genus', async () => {
    const res = await app!.inject({ method: 'GET', url: '/api/v1/plants?genus=Brassica' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.every((p: any) => p.genusName.toLowerCase() === 'brassica')).toBe(true);
  });
});

maybeDescribe('POST /api/v1/plants/bulk (integration)', () => {
  beforeAll(async () => {
    if (!app) {
      const { buildApp } = await import('../app.js');
      app = await buildApp({ logger: false });
      await app!.ready();
    }
  });

  afterAll(async () => { await app?.close(); app = null; });

  it('rejects missing plants array', async () => {
    const res = await app!.inject({ method: 'POST', url: '/api/v1/plants/bulk', payload: {} });
    expect(res.statusCode).toBe(400);
  });

  it('dry-run returns preview without writing', async () => {
    const slug = `bulk-dry-${Date.now()}`;
    const res = await app!.inject({ method: 'POST', url: '/api/v1/plants/bulk',
      payload: { dryRun: true, plants: [{ name: 'Dry Pepper', slug }] } });
    expect(res.statusCode).toBe(200);
    expect(res.json().dryRun).toBe(true);
    expect(res.json().createdSlugs).toContain(slug);
    // Confirm not written
    const check = await app!.inject({ method: 'GET', url: `/api/v1/plants/slug/${slug}` });
    expect(check.statusCode).toBe(404);
  });

  it('apply mode inserts plants and deduplicates', async () => {
    const slug = `bulk-apply-${Date.now()}`;
    const res = await app!.inject({ method: 'POST', url: '/api/v1/plants/bulk',
      payload: { plants: [{ name: 'Real Pepper', slug }, { name: 'Dup', slug }] } });
    expect(res.statusCode).toBe(201);
    expect(res.json().created).toBe(1);
    expect(res.json().skipped).toBe(1);
    const check = await app!.inject({ method: 'GET', url: `/api/v1/plants/slug/${slug}` });
    expect(check.statusCode).toBe(200);
  });

  it('records per-item errors and processes valid items', async () => {
    const goodSlug = `bulk-mixed-${Date.now()}`;
    const res = await app!.inject({ method: 'POST', url: '/api/v1/plants/bulk',
      payload: { plants: [
        { name: 'Good', slug: goodSlug },
        { name: 'Bad URL', slug: `bad-url-${Date.now()}`, sourceUrl: 'not-a-url' },
        { slug: `no-name-${Date.now()}` },
      ] } });
    expect(res.statusCode).toBe(201);
    expect(res.json().created).toBe(1);
    expect(res.json().errors).toBe(2);
  });
});
