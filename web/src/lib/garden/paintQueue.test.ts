import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPaintQueue } from './paintQueue.js';

describe('createPaintQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces rapid updates for the same cell before flush', async () => {
    const onFlush = vi.fn().mockResolvedValue(undefined);
    const queue = createPaintQueue({ flushDelayMs: 100, onFlush });

    queue.queuePatch(1, 1, { terrainType: 'bed' });
    queue.queuePatch(1, 1, { cropFamily: 'allium' });

    await vi.advanceTimersByTimeAsync(100);

    expect(onFlush).toHaveBeenCalledTimes(1);
    const payload = onFlush.mock.calls[0]?.[0]?.[0];
    expect(payload).toMatchObject({
      row: 1,
      col: 1,
      terrainType: 'bed',
      cropFamily: 'allium',
    });
  });
});
