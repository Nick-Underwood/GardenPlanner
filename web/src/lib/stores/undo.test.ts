import { describe, it, expect, beforeEach, vi } from 'vitest';
import { get } from 'svelte/store';
import { undoStore, pushUndo, undoLast, clearUndo, canUndo } from './undo.js';

// Provide a minimal localStorage shim for the persistence path.
const store: Record<string, string> = {};
vi.stubGlobal('localStorage', {
  getItem: (k: string) => (k in store ? store[k] : null),
  setItem: (k: string, v: string) => { store[k] = v; },
  removeItem: (k: string) => { delete store[k]; },
  clear: () => { for (const k of Object.keys(store)) delete store[k]; },
});

describe('undoStore', () => {
  beforeEach(() => {
    clearUndo();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('starts empty', () => {
    expect(get(undoStore)).toHaveLength(0);
    expect(canUndo()).toBe(false);
  });

  it('pushes an entry and reports canUndo', () => {
    pushUndo('Delete plant', () => {});
    expect(get(undoStore)).toHaveLength(1);
    expect(canUndo()).toBe(true);
  });

  it('undoLast executes the most recent undo fn', async () => {
    let reverted = false;
    pushUndo('Delete plant', () => { reverted = true; });
    const did = await undoLast();
    expect(did).toBe(true);
    expect(reverted).toBe(true);
    expect(get(undoStore)).toHaveLength(0);
  });

  it('caps the stack at 20 entries', () => {
    for (let i = 0; i < 25; i++) pushUndo(`action ${i}`, () => {});
    expect(get(undoStore)).toHaveLength(20);
  });

  it('returns false when nothing to undo', async () => {
    const did = await undoLast();
    expect(did).toBe(false);
  });

  it('persists labels to localStorage', () => {
    pushUndo('Move task', () => {});
    const raw = localStorage.getItem('gardenplanner.undo.stack');
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    expect(parsed[0].label).toBe('Move task');
  });
});
