import type { DesignEntityGeometry, DesignEntityStyle, DesignEntityType, DesignTool, GardenCell } from './types.js';

export type DesignSnapState = {
  enabled: boolean;
  grid: boolean;
  /** Snap to vertices of existing entities. */
  vertex?: boolean;
  /** Snap to the nearest point on an existing entity edge segment. */
  edge: boolean;
  center: boolean;
  intersection: boolean;
  /** Snap tolerance in SCREEN pixels (converted to world units via zoom). */
  tolerancePx?: number;
};

export const DESIGN_TOOL_OPTIONS: Array<{
  id: Exclude<DesignTool, 'select'>;
  icon: string;
  label: string;
  shortcut: string;
  entityType: DesignEntityType;
}> = [
  { id: 'polygon', icon: '⬠', label: 'Polygon', shortcut: '1', entityType: 'polygon' },
  { id: 'polyline', icon: '／', label: 'Polyline', shortcut: '2', entityType: 'polyline' },
  { id: 'curve', icon: '⌒', label: 'Curve', shortcut: '3', entityType: 'curve' },
  { id: 'circle', icon: '◯', label: 'Circle', shortcut: '4', entityType: 'circle' },
];

export function buildDesignEntityDraft(
  tool: Exclude<DesignTool, 'select'>,
  cell: Pick<GardenCell, 'row' | 'col'>,
  cellSizePx: number,
  snap: DesignSnapState,
): {
  entityType: DesignEntityType;
  label: string;
  geometry: DesignEntityGeometry;
  style: DesignEntityStyle;
  properties: Record<string, unknown>;
} {
  const x = cell.col * cellSizePx;
  const y = cell.row * cellSizePx;
  const padded = snap.enabled && snap.grid ? 0 : Math.max(6, cellSizePx * 0.14);
  const left = x + padded;
  const right = x + cellSizePx - padded;
  const top = y + padded;
  const bottom = y + cellSizePx - padded;
  const centerX = x + cellSizePx / 2;
  const centerY = y + cellSizePx / 2;

  switch (tool) {
    case 'polygon':
      return {
        entityType: 'polygon',
        label: 'Polygon',
        geometry: {
          points: [
            { x: left, y: top },
            { x: right, y: top },
            { x: right, y: bottom },
            { x: left, y: bottom },
          ],
        },
        style: {
          fill: '#8aa879',
          stroke: '#4b6a3f',
          strokeWidth: 2,
          opacity: 0.7,
        },
        properties: { tool, snapMode: snap.enabled ? 'grid' : 'free' },
      };
    case 'polyline':
      return {
        entityType: 'polyline',
        label: 'Polyline',
        geometry: {
          points: [
            { x: left, y: centerY },
            { x: centerX, y: top },
            { x: right, y: centerY },
          ],
        },
        style: {
          fill: 'none',
          stroke: '#587d6a',
          strokeWidth: 3,
          opacity: 0.9,
        },
        properties: { tool, snapMode: snap.enabled ? 'grid' : 'free' },
      };
    case 'curve':
      return {
        entityType: 'curve',
        label: 'Curve',
        geometry: {
          points: [
            { x: left, y: centerY },
            { x: centerX, y: top },
            { x: right, y: centerY },
            { x: centerX, y: bottom },
          ],
        },
        style: {
          fill: 'none',
          stroke: '#6f8d73',
          strokeWidth: 3,
          opacity: 0.9,
        },
        properties: { tool, snapMode: snap.enabled ? 'grid' : 'free' },
      };
    case 'circle':
      return {
        entityType: 'circle',
        label: 'Circle',
        geometry: {
          x: centerX,
          y: centerY,
          radius: cellSizePx * (snap.enabled && snap.center ? 0.42 : 0.34),
        },
        style: {
          fill: '#d5c18f',
          stroke: '#8a7340',
          strokeWidth: 2,
          opacity: 0.65,
        },
        properties: { tool, snapMode: snap.enabled ? 'center' : 'free' },
      };
  }
}

// ── Free-form drawing draft builder (MAP-301) ──────────────────────────────

/**
 * Build a persisted design-entity draft from an in-progress free-form draw.
 * `points` are already world-space (post-snap). `tool` selects the entity type.
 *
 * - polygon: closed ring of the accumulated vertices
 * - polyline/curve: open polyline of the accumulated vertices
 * - circle: requires exactly 2 vertices — first is the center, second defines the radius
 */
export function buildFreeformDraft(
  tool: Exclude<DesignTool, 'select'>,
  points: { x: number; y: number; snapped?: boolean; kind?: string }[],
  snap: DesignSnapState,
): {
  entityType: DesignEntityType;
  label: string;
  geometry: DesignEntityGeometry;
  style: DesignEntityStyle;
  properties: Record<string, unknown>;
} {
  const verts = points.map((p) => ({ x: p.x, y: p.y }));
  const snapMode = snap.enabled
    ? (['grid', 'edge', 'vertex', 'center'] as const)
        .filter((k) => Boolean((snap as Record<string, unknown>)[k]))
        .join('+') || 'on'
    : 'free';

  switch (tool) {
    case 'polygon':
      return {
        entityType: 'polygon',
        label: 'Polygon',
        geometry: { points: verts },
        style: { fill: '#8aa879', stroke: '#4b6a3f', strokeWidth: 2, opacity: 0.7 },
        properties: { tool, snapMode, vertexCount: verts.length },
      };
    case 'polyline':
      return {
        entityType: 'polyline',
        label: 'Polyline',
        geometry: { points: verts },
        style: { fill: 'none', stroke: '#587d6a', strokeWidth: 3, opacity: 0.9 },
        properties: { tool, snapMode, vertexCount: verts.length },
      };
    case 'curve':
      return {
        entityType: 'curve',
        label: 'Curve',
        geometry: { points: verts },
        style: { fill: 'none', stroke: '#6f8d73', strokeWidth: 3, opacity: 0.9 },
        properties: { tool, snapMode, vertexCount: verts.length },
      };
    case 'circle': {
      if (verts.length < 2) {
        throw new Error('Circle requires a center and an edge point');
      }
      const [c, e] = [verts[0], verts[verts.length - 1]];
      const radius = Math.hypot(e.x - c.x, e.y - c.y);
      return {
        entityType: 'circle',
        label: 'Circle',
        geometry: { x: c.x, y: c.y, radius },
        style: { fill: '#d5c18f', stroke: '#8a7340', strokeWidth: 2, opacity: 0.65 },
        properties: { tool, snapMode, radiusWorld: radius },
      };
    }
  }
}
