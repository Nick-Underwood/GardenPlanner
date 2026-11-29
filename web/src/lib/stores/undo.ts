import { writable, type Writable } from 'svelte/store';

export interface UndoEntry {
  id: number;
  label: string;
  undo: () => void | Promise<void>;
  timestamp: number;
}

const MAX_STACK = 20;
const STORAGE_KEY = 'gardenplanner.undo.stack';

function loadPersisted(): UndoEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<{ id: number; label: string; timestamp: number }>;
    // We cannot persist the undo closure; restore labels only so the UI can
    // show what *would* be undone. Actual undo requires an in-session stack.
    return parsed.map((e) => ({ ...e, undo: () => {} }));
  } catch {
    return [];
  }
}

function persist(entries: UndoEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const slim = entries.map(({ id, label, timestamp }) => ({ id, label, timestamp }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
  } catch {
    /* ignore quota / serialization errors */
  }
}

export const undoStore: Writable<UndoEntry[]> = writable(loadPersisted());

let undoId = loadPersisted().reduce((max, e) => Math.max(max, e.id), 0) + 1;

function sync(entries: UndoEntry[]): UndoEntry[] {
  const trimmed = entries.slice(-MAX_STACK);
  undoStore.set(trimmed);
  persist(trimmed);
  return trimmed;
}

/**
 * Push an undoable action onto the global stack.
 * `undo` is invoked when the user triggers undo (Ctrl+Z or the toast undo button).
 */
export function pushUndo(label: string, undo: () => void | Promise<void>): number {
  const id = undoId++;
  const entry: UndoEntry = { id, label, undo, timestamp: Date.now() };
  undoStore.update((entries) => sync([...entries, entry]));
  return id;
}

/** Pop and execute the most recent undo entry. Returns true if something was undone. */
export async function undoLast(): Promise<boolean> {
  let done = false;
  await new Promise<void>((resolve) => {
    undoStore.update((entries) => {
      if (entries.length === 0) {
        resolve();
        return entries;
      }
      const top = entries[entries.length - 1];
      const rest = entries.slice(0, -1);
      sync(rest);
      Promise.resolve(top.undo())
        .catch((err) => console.error('Undo failed:', err))
        .finally(() => {
          done = true;
          resolve();
        });
      return rest;
    });
  });
  return done;
}

export function clearUndo(): void {
  sync([]);
}

export function canUndo(): boolean {
  let result = false;
  undoStore.update((entries) => {
    result = entries.length > 0;
    return entries;
  });
  return result;
}
