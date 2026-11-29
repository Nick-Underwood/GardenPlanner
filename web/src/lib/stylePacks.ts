/**
 * Style packs (MAP-4 / #80)
 *
 * Presentation-only color presets for the Grid. A style pack NEVER mutates the
 * underlying garden data (cells, design entities) — it is a pure render-time
 * transform of base terrain/feature colors. Switching packs is therefore always
 * lossless.
 *
 * The contract that guarantees "switch without data loss":
 *   - resolveTerrainColor() / resolveCellColors() are PURE: they read the cell
 *     and return colors, they never assign to the cell.
 *   - The default (`packId = null`) returns the canonical TERRAIN_CONFIG colors,
 *     so toggling a pack off restores the original look exactly.
 */

import {
  TERRAIN_CONFIG,
  type TerrainType,
} from './types.js';

export interface StylePackPalette {
  color: string;
  borderColor: string;
}

export interface StylePack {
  id: string;
  label: string;
  description: string;
  /** Canvas background applied while this pack is active. */
  background: string;
  /**
   * Optional per-terrain overrides. When present, the terrain uses this exact
   * palette instead of the transformed base color.
   */
  palette?: Partial<Record<TerrainType, StylePackPalette>>;
  /**
   * Optional transform applied to the base terrain color when no explicit
   * palette entry exists. Receives the canonical base color + terrain type.
   */
  transform?: (base: string, terrain: TerrainType) => string;
}

/**
 * Registry of available style packs. `null` (no pack) means "use base config".
 * Keys are stable identifiers used by the UI and persisted view state.
 */
export const STYLE_PACKS: Record<string, StylePack> = {
  blueprint: {
    id: 'blueprint',
    label: 'Blueprint',
    description: 'Technical drawing look — indigo background, cyan linework.',
    background: '#0b1f3a',
    transform: (_base, terrain) =>
      terrain === 'empty' ? 'transparent' : '#bfe3ff',
    palette: {
      empty: { color: 'transparent', borderColor: '#1d3a63' },
    },
  },
  watercolor: {
    id: 'watercolor',
    label: 'Watercolor',
    description: 'Soft, washed pastels for a hand-painted feel.',
    background: '#fbf7f0',
    transform: (base) => desaturate(base, 0.35),
  },
  night: {
    id: 'night',
    label: 'Night',
    description: 'Low-light planning mode — dark canvas, glowing fills.',
    background: '#10131a',
    transform: (base) => lighten(base, 0.25),
    palette: {
      empty: { color: '#161a22', borderColor: '#222838' },
    },
  },
};

export const STYLE_PACK_IDS = Object.keys(STYLE_PACKS);

/** Resolve the fill + border color for a terrain cell under a (possibly null) pack. */
export function resolveTerrainColor(
  terrain: TerrainType,
  packId: string | null,
): StylePackPalette {
  const base = TERRAIN_CONFIG[terrain] ?? { color: '#d4c4a0', borderColor: '#b8a882' };

  if (!packId || !STYLE_PACKS[packId]) {
    return { color: base.color, borderColor: base.borderColor };
  }

  const pack = STYLE_PACKS[packId];
  if (pack.palette?.[terrain]) {
    return pack.palette[terrain];
  }
  const color = pack.transform ? pack.transform(base.color, terrain) : base.color;
  // Border follows the fill tone when transformed, so blobs stay coherent.
  const borderColor = pack.transform ? pack.transform(base.borderColor, terrain) : base.borderColor;
  return { color, borderColor };
}

// ── Small, dependency-free color helpers (hex in/out) ───────────────────────

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return null;
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Mix a color toward gray by `amount` (0 = unchanged, 1 = fully gray). */
function desaturate(hex: string, amount: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const gray = rgb.reduce((a, b) => a + b, 0) / 3;
  const mix = (c: number) => c * (1 - amount) + gray * amount;
  return rgbToHex(mix(rgb[0]), mix(rgb[1]), mix(rgb[2]));
}

/** Lighten a color by `amount` (0 = unchanged, 1 = white). */
function lighten(hex: string, amount: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const up = (c: number) => c * (1 - amount) + 255 * amount;
  return rgbToHex(up(rgb[0]), up(rgb[1]), up(rgb[2]));
}
