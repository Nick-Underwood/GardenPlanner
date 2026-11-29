// SHTF data portability: one-click JSON export/import of all garden data.
// Works fully offline. Optional AES-GCM encryption via encryption.ts.

import { api } from './api.js';
import { encryptJSON, decryptJSON, isEncrypted, type EncryptedEnvelope } from './encryption.js';

export const EXPORT_VERSION = 1;

export interface GardenExport {
  format: 'gardenplanner';
  version: number;
  exportedAt: string;
  source: string;
  data: {
    gardens: unknown[];
    plants: unknown[];
    varieties: unknown[];
    tasks: unknown[];
    observations: unknown[];
  };
}

async function safeList<T>(fn: () => Promise<T[]>, fallback: T[] = []): Promise<T[]> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

/** Collect all user data from the API into a portable envelope. */
export async function buildExport(source = 'web'): Promise<GardenExport> {
  const [gardens, plants, varieties, tasks, observations] = await Promise.all([
    safeList(() => api.gardens.list()),
    safeList(() => api.plants.list()),
    safeList(() => api.varieties.list()),
    safeList(() => api.tasks.list({} as never)),
    safeList(() => api.observations?.list?.() ?? Promise.resolve([])),
  ]);

  return {
    format: 'gardenplanner',
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    source,
    data: { gardens, plants, varieties, tasks, observations },
  };
}

/** Trigger a browser download of the export (optionally encrypted). */
export async function downloadExport(passphrase?: string): Promise<void> {
  const payload = await buildExport();
  const toSave: unknown = passphrase ? await encryptJSON(payload, passphrase) : payload;
  const blob = new Blob([JSON.stringify(toSave, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `garden-backup-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface ParsedImport {
  payload: GardenExport;
  encrypted: boolean;
}

/** Parse a File chosen by the user into a GardenExport (handles encryption). */
export async function parseImportFile(file: File, passphrase?: string): Promise<ParsedImport> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('File is not valid JSON');
  }

  if (isEncrypted(parsed)) {
    if (!passphrase) throw new Error('This backup is encrypted — enter a passphrase');
    const decrypted = await decryptJSON<GardenExport>(parsed as EncryptedEnvelope, passphrase);
    return { payload: decrypted, encrypted: true };
  }

  return { payload: parsed as GardenExport, encrypted: false };
}

/** Validate an export envelope. Throws on structural problems. */
export function validateExport(payload: GardenExport): void {
  if (payload?.format !== 'gardenplanner') {
    throw new Error('Not a GardenPlanner backup file');
  }
  if (typeof payload.version !== 'number' || payload.version < 1) {
    throw new Error('Unsupported or missing export version');
  }
  if (!payload.data || typeof payload.data !== 'object') {
    throw new Error('Backup is missing the data section');
  }
  for (const key of ['gardens', 'plants', 'varieties', 'tasks', 'observations'] as const) {
    if (!Array.isArray(payload.data[key])) {
      throw new Error(`Backup data.${key} is not an array`);
    }
  }
}

/**
 * Last-write-wins merge of imported collections into the current store.
 * Returns a diff summary for the UI to show the user what changed.
 */
export interface ImportDiff {
  added: number;
  skipped: number;
  collections: string[];
}

export async function importExport(
  payload: GardenExport,
  opts: { dryRun?: boolean } = {},
): Promise<ImportDiff> {
  validateExport(payload);
  const diff: ImportDiff = { added: 0, skipped: 0, collections: [] };

  for (const key of Object.keys(payload.data) as (keyof GardenExport['data'])[]) {
    const items = payload.data[key] as Array<Record<string, unknown>>;
    diff.collections.push(key);
    for (const item of items) {
      if (opts.dryRun) { diff.added++; continue; }
      try {
        switch (key) {
          case 'plants':
            if (item.id) await api.plants.update(Number(item.id), item);
            else await api.plants.create(item);
            break;
          case 'varieties':
            if (item.id) await api.varieties.update(Number(item.id), item);
            else await api.varieties.create(item);
            break;
          case 'tasks':
            if (item.id) await api.tasks.update(Number(item.id), item);
            else await api.tasks.create(item);
            break;
          case 'gardens':
            if (item.id) await api.gardens.update(Number(item.id), item);
            else await api.gardens.create(item as never);
            break;
          case 'observations':
            await api.observations?.create?.(item);
            break;
        }
        diff.added++;
      } catch {
        diff.skipped++;
      }
    }
  }
  return diff;
}
