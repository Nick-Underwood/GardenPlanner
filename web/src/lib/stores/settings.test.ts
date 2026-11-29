import { describe, it, expect, beforeEach, vi } from 'vitest';

function createLocalStorageStub() {
  const storage = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => storage.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      storage.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      storage.delete(key);
    }),
    storage,
  };
}

describe('settingsStore', () => {
  it('updates theme subscriber and persists selection in localStorage', async () => {
    const ls = createLocalStorageStub();
    (globalThis as unknown as Record<string, unknown>).localStorage = ls;

    const { settingsStore } = await import('./settings.js');
    const latest: Record<string, unknown>[] = [];

    const unsub = settingsStore.subscribe((value) => {
      latest.push({ ...value });
    });

    settingsStore.setTheme('dark');
    expect(latest.at(-1)?.theme).toBe('dark');
    expect(ls.setItem).toHaveBeenCalledWith(
      'hpSettings',
      expect.stringContaining('"theme":"dark"'),
    );

    unsub();
  });

  it('toggles theme from light to dark and back', async () => {
    const ls = createLocalStorageStub();
    (globalThis as unknown as Record<string, unknown>).localStorage = ls;

    const { settingsStore } = await import('./settings.js');
    const latest: Record<string, unknown>[] = [];
    settingsStore.subscribe((value) => latest.push({ ...value }));

    settingsStore.setTheme('light');
    settingsStore.setTheme('dark');
    expect(latest.at(-1)?.theme).toBe('dark');
    settingsStore.setTheme('light');
    expect(latest.at(-1)?.theme).toBe('light');
  });
});
