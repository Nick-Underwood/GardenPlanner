import { describe, it, expect } from 'vitest';
import {
  STYLE_PACKS,
  STYLE_PACK_IDS,
  resolveTerrainColor,
} from './stylePacks.js';
import { TERRAIN_CONFIG } from './types.js';

describe('style packs (MAP-4 / #80)', () => {
  it('exposes a non-empty registry of distinct packs', () => {
    expect(STYLE_PACK_IDS.length).toBeGreaterThan(0);
    const labels = STYLE_PACK_IDS.map((id) => STYLE_PACKS[id].label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('null pack returns the canonical terrain config (no data loss when off)', () => {
    for (const terrain of Object.keys(TERRAIN_CONFIG) as Array<keyof typeof TERRAIN_CONFIG>) {
      const resolved = resolveTerrainColor(terrain, null);
      expect(resolved.color).toBe(TERRAIN_CONFIG[terrain].color);
      expect(resolved.borderColor).toBe(TERRAIN_CONFIG[terrain].borderColor);
    }
  });

  it('unknown pack id falls back to base config (safe toggle)', () => {
    const resolved = resolveTerrainColor('bed', 'does-not-exist');
    expect(resolved).toEqual({
      color: TERRAIN_CONFIG.bed.color,
      borderColor: TERRAIN_CONFIG.bed.borderColor,
    });
  });

  it('each pack produces a distinct look from the base (override works)', () => {
    const base = TERRAIN_CONFIG.bed.color;
    const results = STYLE_PACK_IDS.map((id) => resolveTerrainColor('bed', id).color);
    // All transformed results should differ from the canonical base color.
    for (const r of results) {
      expect(r).not.toBe(base);
    }
    // Packs should differ from each other too (no two identical outputs).
    expect(new Set(results).size).toBe(results.length);
  });

  it('is pure — the input terrain config is never mutated', () => {
    const snapshot = JSON.stringify(TERRAIN_CONFIG);
    for (const id of STYLE_PACK_IDS) {
      resolveTerrainColor('bed', id);
      resolveTerrainColor('empty', id);
      resolveTerrainColor('lawn', id);
    }
    expect(JSON.stringify(TERRAIN_CONFIG)).toBe(snapshot);
  });

  it('blueprint makes empty cells transparent so the dark canvas shows through', () => {
    const empty = resolveTerrainColor('empty', 'blueprint');
    expect(empty.color).toBe('transparent');
  });

  it('watercolor output is a valid hex color for a filled terrain', () => {
    const bed = resolveTerrainColor('bed', 'watercolor');
    expect(bed.color).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
