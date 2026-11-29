import type { GardenCell } from '$lib/types.js';

interface PaintQueueOptions {
  flushDelayMs?: number;
  onFlush: (updates: Array<{ row: number; col: number } & Partial<GardenCell>>) => Promise<void>;
}

export function createPaintQueue(options: PaintQueueOptions) {
  const delay = options.flushDelayMs ?? 800;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const pending = new Map<string, Partial<GardenCell>>();

  async function flushNow() {
    if (pending.size === 0) return;
    const updates = Array.from(pending.values()) as Array<{ row: number; col: number } & Partial<GardenCell>>;
    pending.clear();
    await options.onFlush(updates);
  }

  function queuePatch(row: number, col: number, patch: Partial<GardenCell>) {
    const key = `${row}-${col}`;
    pending.set(key, { ...pending.get(key), ...patch, row, col });

    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void flushNow();
    }, delay);
  }

  function clear() {
    pending.clear();
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  return {
    queuePatch,
    flushNow,
    clear,
  };
}
