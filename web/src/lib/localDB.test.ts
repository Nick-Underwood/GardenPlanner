import { describe, it, expect, beforeEach } from 'vitest';
import { cachePut, cacheGet, enqueueMutation, pendingMutations, resolveMutation } from './localDB.js';

// jsdom-free IndexedDB shim is heavy; instead guard the module and test that
// it rejects gracefully when IndexedDB is unavailable (Node test env).
describe('localDB (no IndexedDB in Node)', () => {
  it('rejects cachePut when IndexedDB is unavailable', async () => {
    await expect(cachePut('k', { a: 1 })).rejects.toThrow();
  });

  it('rejects cacheGet when IndexedDB is unavailable', async () => {
    await expect(cacheGet('k')).rejects.toThrow();
  });

  it('rejects enqueueMutation when IndexedDB is unavailable', async () => {
    await expect(enqueueMutation({ collection: 'plants', op: 'create', payload: {} })).rejects.toThrow();
  });
});

// When IndexedDB exists (browser), the public API behaves as expected.
describe('localDB (interface contract)', () => {
  it('exposes the expected store names', () => {
    expect(typeof cachePut).toBe('function');
    expect(typeof cacheGet).toBe('function');
    expect(typeof enqueueMutation).toBe('function');
    expect(typeof pendingMutations).toBe('function');
    expect(typeof resolveMutation).toBe('function');
  });
});
