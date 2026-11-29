/**
 * #98 — Local plant dictionary cache (offline-resilient).
 *
 * Zero-dependency IndexedDB wrapper that mirrors the API `/plants` collection
 * so the Library and care views keep working when the grid (or the API) is down.
 *
 * Contract:
 *  - `getCachedPlants()`: returns the last persisted collection, or [] if none.
 *  - `cachePlants(plants)`: overwrites the persisted collection + stamp.
 *  - `loadPlants(listFn)`: tries the network first; on failure falls back to cache.
 *    Returns { plants, source: 'network' | 'cache', stale: boolean }.
 *
 * All IndexedDB access is guarded so that environments without IDB (SSR / older
 * browsers) degrade to a no-op network path.
 */

import type { PlantTemplate } from './types.js';

const DB_NAME = 'gardenplanner';
const STORE = 'plantDictionary';
const META = 'meta';
const COLLECTION_KEY = 'all';
const STAMP_KEY = 'stamp';

export interface PlantLoadResult {
  plants: PlantTemplate[];
  source: 'network' | 'cache';
  stale: boolean;
}

function hasIDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGet<T>(key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    openDB()
      .then((db) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error);
      })
      .catch(reject);
  });
}

function idbSet(key: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    openDB()
      .then((db) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      })
      .catch(reject);
  });
}

/** Read the persisted plant collection (empty array if never cached). */
export async function getCachedPlants(): Promise<PlantTemplate[]> {
  if (!hasIDB()) return [];
  try {
    const cached = await idbGet<PlantTemplate[]>(COLLECTION_KEY);
    return cached ?? [];
  } catch {
    return [];
  }
}

/** Persist the full plant collection plus an updated timestamp. */
export async function cachePlants(plants: PlantTemplate[]): Promise<void> {
  if (!hasIDB()) return;
  try {
    await idbSet(COLLECTION_KEY, plants);
    await idbSet(STAMP_KEY, Date.now());
  } catch {
    // best-effort: ignore quota / private-mode errors
  }
}

/** Returns the age of the cache in ms, or null when unavailable. */
export async function cacheAgeMs(): Promise<number | null> {
  if (!hasIDB()) return null;
  try {
    const stamp = await idbGet<number>(STAMP_KEY);
    return typeof stamp === 'number' ? Date.now() - stamp : null;
  } catch {
    return null;
  }
}

/**
 * Load plants with offline fallback.
 * @param listFn network loader (api.plants.list)
 * @param opts.maxAgeMs if cache is newer than this, skip the network round-trip
 */
export async function loadPlants(
  listFn: () => Promise<PlantTemplate[]>,
  opts: { maxAgeMs?: number; forceNetwork?: boolean } = {},
): Promise<PlantLoadResult> {
  const cached = await getCachedPlants();

  // Fresh cache shortcut — avoid hammering the API on every mount.
  if (!opts.forceNetwork && cached.length > 0) {
    const age = await cacheAgeMs();
    if (opts.maxAgeMs && age !== null && age <= opts.maxAgeMs) {
      return { plants: cached, source: 'cache', stale: false };
    }
  }

  try {
    const plants = await listFn();
    if (!opts.forceNetwork) await cachePlants(plants);
    return { plants, source: 'network', stale: false };
  } catch {
    if (cached.length > 0) {
      return { plants: cached, source: 'cache', stale: true };
    }
    // Nothing cached and network down — surface an empty result.
    return { plants: [], source: 'cache', stale: true };
  }
}
