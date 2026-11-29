import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

let sqliteAvailable = false;
try {
  const Database = require('better-sqlite3');
  const d = new Database(':memory:');
  d.prepare('SELECT 1').get();
  d.close();
  sqliteAvailable = true;
} catch {
  // Native sqlite bindings unavailable in this environment.
}

const maybeDescribe = sqliteAvailable ? describe : describe.skip;

// Latency budget (ms). Tunable; these are generous for a local in-memory app.
const HEALTH_BUDGET_MS = Number(process.env.HEALTH_BUDGET_MS ?? 200);
const ROUTE_BUDGET_MS = Number(process.env.ROUTE_BUDGET_MS ?? 400);

let app: import('fastify').FastifyInstance | null = null;

maybeDescribe('API latency budget (MAP / #83)', () => {
  beforeAll(async () => {
    const { buildApp } = await import('../app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    app = null;
  });

  it(`/health responds within ${HEALTH_BUDGET_MS}ms`, async () => {
    const start = performance.now();
    const res = await app!.inject({ method: 'GET', url: '/health' });
    const elapsed = performance.now() - start;
    expect(res.statusCode).toBe(200);
    expect(elapsed).toBeLessThan(HEALTH_BUDGET_MS);
  });

  it(`feature-flags GET responds within ${ROUTE_BUDGET_MS}ms`, async () => {
    const start = performance.now();
    const res = await app!.inject({
      method: 'GET',
      url: '/api/v1/feature-flags',
      headers: { 'x-user-id': '1' },
    });
    const elapsed = performance.now() - start;
    expect(res.statusCode).toBe(200);
    expect(elapsed).toBeLessThan(ROUTE_BUDGET_MS);
  });
});
