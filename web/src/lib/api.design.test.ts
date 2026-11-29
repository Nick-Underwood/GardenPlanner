import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from './api.js';

describe('api.gardens.design template/background calls', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requests template list for a garden', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ templates: [{ key: 'kitchen-beds', name: 'Kitchen Beds Starter', description: 'starter' }] }),
    }));
    vi.stubGlobal('fetch', fetchMock as unknown as typeof fetch);

    const response = await api.gardens.design.templates.list(42);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/gardens/42/design/templates',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(response.templates[0].key).toBe('kitchen-beds');
  });

  it('posts template apply with replaceExisting flag', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ appliedTemplateKey: 'orchard-rings', layers: [], entities: [] }),
    }));
    vi.stubGlobal('fetch', fetchMock as unknown as typeof fetch);

    const response = await api.gardens.design.templates.apply(7, 'orchard-rings', { replaceExisting: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/gardens/7/design/templates/orchard-rings/apply',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ replaceExisting: true }),
      }),
    );
    expect(response.appliedTemplateKey).toBe('orchard-rings');
  });

  it('posts background metadata update to layer background endpoint', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ id: 9, backgroundOpacity: 0.5, backgroundOffsetX: 4 }),
    }));
    vi.stubGlobal('fetch', fetchMock as unknown as typeof fetch);

    const response = await api.gardens.design.layers.background(3, 9, {
      backgroundOpacity: 0.5,
      backgroundOffsetX: 4,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/gardens/3/design/layers/9/background',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ backgroundOpacity: 0.5, backgroundOffsetX: 4 }),
      }),
    );
    expect(response.backgroundOpacity).toBe(0.5);
  });
});
