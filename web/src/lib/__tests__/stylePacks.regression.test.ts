import { describe, expect, it } from 'vitest';
import { STYLE_PACK_IDS } from '../stylePacks.js';

describe('stylePack identifiers are stable for brush labels', () => {
  it('exposes deterministic style pack ids', () => {
    expect(Array.isArray(STYLE_PACK_IDS)).toBe(true);
    expect(STYLE_PACK_IDS).toEqual(['blueprint', 'watercolor', 'night']);
  });
});
