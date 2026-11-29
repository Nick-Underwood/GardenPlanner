// Minimal IndexedDB wrapper for offline-first local caching + sync queue.
// SHTF: local DB is the source of truth when the server is unreachable.
// Zero dependencies — uses the native IndexedDB API with a tiny promise shim.

const DB_NAME = 'gardenplanner';
const DB_VERSION = 1;
export const STORE_CACHE = 'cache';
export const STORE_QUEUE = 'syncQueue';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        const q = db.createObjectStore(STORE_QUEUE, { keyPath: 'id', autoIncrement: true });
        q.createIndex('byStatus', 'status');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

interface CacheEntry<T = unknown> {
  key: string;
  value: T;
  updatedAt: number;
}

/** Write a value into the offline cache under `key`. */
export async function cachePut<T>(key: string, value: T): Promise<void> {
  const db = await openDB();
  await tx(db, STORE_CACHE, 'readwrite', (store) => store.put({ key, value, updatedAt: Date.now() } as CacheEntry<T>));
}

/** Read a cached value, or undefined if absent/expired. */
export async function cacheGet<T>(key: string, maxAgeMs?: number): Promise<T | undefined> {
  const db = await openDB();
  const entry = await req<CacheEntry<T> | undefined>(db, STORE_CACHE, 'readonly', (store) => store.get(key));
  if (!entry) return undefined;
  if (maxAgeMs && Date.now() - entry.updatedAt > maxAgeMs) return undefined;
  return entry.value;
}

export interface QueuedMutation {
  id?: number;
  collection: string;
  op: 'create' | 'update' | 'delete';
  payload: unknown;
  status: 'pending' | 'done' | 'error';
  createdAt: number;
}

/** Enqueue a mutation to flush when connectivity returns. */
export async function enqueueMutation(m: Omit<QueuedMutation, 'id' | 'status' | 'createdAt'>): Promise<void> {
  const db = await openDB();
  await tx(db, STORE_QUEUE, 'readwrite', (store) =>
    store.add({ ...m, status: 'pending', createdAt: Date.now() } as QueuedMutation),
  );
}

/** Read all pending mutations (for the sync flush routine). */
export async function pendingMutations(): Promise<QueuedMutation[]> {
  const db = await openDB();
  const all = await req<QueuedMutation[]>(db, STORE_QUEUE, 'readonly', (store) => store.getAll());
  return all.filter((m) => m.status === 'pending');
}

/** Mark a queued mutation as resolved (done/error). */
export async function resolveMutation(id: number, status: 'done' | 'error'): Promise<void> {
  const db = await openDB();
  const existing = await req<QueuedMutation | undefined>(db, STORE_QUEUE, 'readonly', (store) => store.get(id));
  if (!existing) return;
  await tx(db, STORE_QUEUE, 'readwrite', (store) => store.put({ ...existing, status }));
}

/* ── low-level IDB promise helpers ──────────────────────────────────────── */
function tx<T>(
  db: IDBDatabase,
  store: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

function req<T>(
  db: IDBDatabase,
  store: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return tx<T>(db, store, mode, fn);
}
