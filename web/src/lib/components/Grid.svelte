<script lang="ts">
  /**
   * Garden Grid — the core spatial editor.
   *
   * Design philosophy (per user requirement): gardens are NOT rigid grids.
   * The underlying coordinate system IS a grid (for data storage), but the
   * VISUAL presentation should feel organic and natural:
   *   - Adjacent same-terrain cells merge into soft rounded blobs
   *   - Paths and lawns use rounded/curved edges
   *   - Slope cells show gradient hatching and contour indicators
   *   - Beds can be painted with a freehand "organic outline" overlay in SVG
   *   - No harsh black grid lines on cells — subtle, natural separators only
   */

  import { createEventDispatcher, onMount } from 'svelte';
  import type {
    GardenCell,
    Garden,
    GrowthStage,
    CanvasLayer,
    BrushState,
    TerrainType,
    ShapeVariant,
    DesignEntity,
    DesignEntityGeometry,
    DesignLayer,
  } from '../types.js';
  import { TERRAIN_CONFIG, CROP_FAMILY_CONFIG } from '../types.js';
  import { rotationConflicts } from '../stores/index.js';
  import { resolveTerrainColor } from '../stylePacks.js';
  import { measureEntity, formatLength, formatArea } from '../measure.js';

  export let garden: Garden;
  export let cells: GardenCell[];
  export let selectedCellId: string | null = null;
  export let layer: CanvasLayer = 'terrain';
  export let growthStage: GrowthStage = 'mature';
  export let showGrid: boolean = true;
  export let showPlants: boolean = true;
  export let showSun: boolean = false;
  export let showOrganic: boolean = true;  // SVG organic blob overlays
  export let showSlope: boolean = true;
  export let showContours: boolean = false;
  export let brush: BrushState;
  export let interactionMode: 'quick-paint' | 'design-studio' = 'quick-paint';
  export let designLayers: DesignLayer[] = [];
  export let designEntities: DesignEntity[] = [];
  export let selectedDesignEntityId: number | null = null;
  export let snapEnabled: boolean = true;
  export let snapToGrid: boolean = true;
  export let snapToEdge: boolean = true;
  export let snapToCenter: boolean = true;
  export let snapToIntersection: boolean = false;
  export let showCalibrationOverlay: boolean = false;
  export let calibrationSnapToEntities: boolean = false;
  export let calibrationMarkers: Array<{ id: 'A' | 'B'; x: number; y: number }> = [];
  // MAP-302: when on, selected-entity labels show real units (ft/in, sq ft)
  export let showMeasurements: boolean = false;

  // ── Style pack (presentation only) ────────────────────────────────────────
  // A style pack id (see lib/stylePacks.ts) or null for the canonical look.
  // Switching packs NEVER mutates the garden data — it only remaps colors at
  // render time, satisfying "switch without data loss" (MAP-4 / #80).
  export let stylePack: string | null = null;

  // Keep externally-controlled props explicit for Svelte compile checks.
  $: void growthStage;
  $: void brush;

  const dispatch = createEventDispatcher<{
    cellclick: { row: number; col: number; x: number; y: number; cell: GardenCell | undefined };
    cellpaint: { row: number; col: number; cell: GardenCell | undefined };
    designentityclick: { entityId: number };
    designentitychange: { entityId: number; geometry: DesignEntityGeometry };
    calibrationpointchange: { id: 'A' | 'B'; x: number; y: number };
  }>();

  let containerEl: HTMLDivElement;
  let svgEl: SVGElement;
  let designSvgEl: SVGSVGElement;
  let isPainting = false;
  let lastPainted: string | null = null;
  type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se';
  type EditInteraction = {
    entityId: number;
    pointerId: number;
    mode: 'drag' | 'resize';
    startX: number;
    startY: number;
    baseGeometry: DesignEntityGeometry;
    baseBounds: { minX: number; minY: number; maxX: number; maxY: number };
    handle?: ResizeHandle;
    anchorX?: number;
    anchorY?: number;
  };

  let editInteraction: EditInteraction | null = null;
  let previewGeometry: DesignEntityGeometry | null = null;
  let previewEntityId: number | null = null;
  let calibrationDrag: { id: 'A' | 'B'; pointerId: number } | null = null;

  // ── Cell lookup ────────────────────────────────────────────────────────────
  $: cellMap = new Map(cells.map(c => [`${c.row}-${c.col}`, c]));
  $: cs = garden.cellSizePx;

  function getCell(r: number, c: number): GardenCell | undefined {
    return cellMap.get(`${r}-${c}`);
  }

  // ── Terrain color ──────────────────────────────────────────────────────────
  function cellColor(cell: GardenCell): string {
    if (layer === 'sun') {
      return { full: '#e3cb73', partial: '#a9c27e', shade: '#7ea083' }[cell.sunExposure] ?? '#ccc';
    }
    if (layer === 'irrigation') {
      if (cell.irrigationZoneId == null) return '#e8ddc8';
      // Cycle through earthy zone colors
      const colors = ['#6aa7b8','#7fa889','#9ab896','#8f9e93','#b78f47','#5f8e6f'];
      return colors[(cell.irrigationZoneId - 1) % colors.length];
    }
    if (layer === 'rotation') {
      return CROP_FAMILY_CONFIG[cell.cropFamily]?.color ?? '#d4c4a0';
    }
    if (layer === 'slope') {
      const lvl = cell.elevationLevel;
      // Contour shading: higher = lighter
      const h = Math.round(lvl * 15);
      return `hsl(95,${18 - lvl * 2}%,${52 + h}%)`;
    }
    // Terrain layer: apply the active style pack as a presentation-only remap.
    return resolveTerrainColor(cell.terrainType, stylePack).color;
  }

  function cellBorderColor(cell: GardenCell): string {
    if (layer !== 'terrain') return 'transparent';
    return resolveTerrainColor(cell.terrainType, stylePack).borderColor;
  }

  // ── Organic blob SVG overlay ───────────────────────────────────────────────
  // Groups adjacent same-terrain cells and draws a smooth rounded polygon around them.
  // This makes beds, paths, and lawns look like natural, irregular shapes.

  function computeOrganicBlobs(): Array<{ path: string; color: string; terrain: TerrainType }> {
    if (!showOrganic || cells.length === 0) return [];

    const visited = new Set<string>();
    const blobs: Array<{ cells: GardenCell[]; terrain: TerrainType }> = [];

    function flood(startRow: number, startCol: number, terrain: TerrainType) {
      const group: GardenCell[] = [];
      const queue = [[startRow, startCol]];
      while (queue.length > 0) {
        const [r, c] = queue.shift()!;
        const key = `${r}-${c}`;
        if (visited.has(key)) continue;
        const cell = getCell(r, c);
        if (!cell || cell.terrainType !== terrain) continue;
        visited.add(key);
        group.push(cell);
        queue.push([r-1,c],[r+1,c],[r,c-1],[r,c+1]);
      }
      return group;
    }

    for (const cell of cells) {
      const key = `${cell.row}-${cell.col}`;
      if (visited.has(key)) continue;
      // Only draw organic blobs for "interesting" terrains (not empty)
      if (cell.terrainType === 'empty') { visited.add(key); continue; }
      const group = flood(cell.row, cell.col, cell.terrainType);
      if (group.length > 0) blobs.push({ cells: group, terrain: cell.terrainType });
    }

    return blobs.map(({ cells: group, terrain }) => {
      const path = buildBlobPath(group, cs);
      const config = TERRAIN_CONFIG[terrain];
      return { path, color: config.borderColor, terrain };
    });
  }

  /**
   * Builds a smooth SVG path around a group of grid cells.
   * Uses the "marching squares"-style edge detection to find the outer boundary,
   * then applies Catmull-Rom smoothing to create organic curves.
   */
  function buildBlobPath(group: GardenCell[], cellSize: number): string {
    if (group.length === 0) return '';

    const cellSet = new Set(group.map(c => `${c.row}-${c.col}`));

    // Collect edge segments: each edge between an in-group cell and an out-of-group cell
    const edges: Array<[number, number, number, number]> = []; // [x1,y1,x2,y2]

    for (const cell of group) {
      const x = cell.col * cellSize;
      const y = cell.row * cellSize;
      const r = cell.row;
      const c = cell.col;

      // Top edge: no neighbor above
      if (!cellSet.has(`${r-1}-${c}`)) edges.push([x, y, x + cellSize, y]);
      // Bottom edge
      if (!cellSet.has(`${r+1}-${c}`)) edges.push([x + cellSize, y + cellSize, x, y + cellSize]);
      // Left edge
      if (!cellSet.has(`${r}-${c-1}`)) edges.push([x, y + cellSize, x, y]);
      // Right edge
      if (!cellSet.has(`${r}-${c+1}`)) edges.push([x + cellSize, y, x + cellSize, y + cellSize]);
    }

    if (edges.length === 0) return '';

    // Chain edges into a polygon
    const chain = chainEdges(edges);
    if (!chain || chain.length < 3) return '';

    // Apply corner rounding: insert bezier control points at each corner
    return smoothPath(chain, cellSize * 0.28);
  }

  function chainEdges(edges: Array<[number, number, number, number]>): Array<[number, number]> | null {
    if (edges.length === 0) return null;

    const edgeMap = new Map<string, [number, number]>();
    for (const [x1, y1, x2, y2] of edges) {
      edgeMap.set(`${x1},${y1}`, [x2, y2]);
    }

    const start = edges[0];
    const chain: Array<[number, number]> = [[start[0], start[1]]];
    let cur: [number, number] = [start[2], start[3]];

    for (let i = 0; i < edges.length + 1; i++) {
      const key = `${cur[0]},${cur[1]}`;
      if (cur[0] === chain[0][0] && cur[1] === chain[0][1]) break;
      const next = edgeMap.get(key);
      if (!next) break;
      chain.push(cur);
      cur = next;
    }

    return chain;
  }

  function smoothPath(points: Array<[number, number]>, radius: number): string {
    if (points.length < 2) return '';

    const n = points.length;
    let d = '';

    for (let i = 0; i < n; i++) {
      const prev = points[(i - 1 + n) % n];
      const curr = points[i];
      const next = points[(i + 1) % n];

      // Vector from prev→curr and curr→next
      const dx1 = curr[0] - prev[0];
      const dy1 = curr[1] - prev[1];
      const dx2 = next[0] - curr[0];
      const dy2 = next[1] - curr[1];
      const len1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
      const len2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);

      const r1 = Math.min(radius, len1 / 2);
      const r2 = Math.min(radius, len2 / 2);

      // Entry point (before corner)
      const ex = curr[0] - (dx1 / len1) * r1;
      const ey = curr[1] - (dy1 / len1) * r1;
      // Exit point (after corner)
      const fx = curr[0] + (dx2 / len2) * r2;
      const fy = curr[1] + (dy2 / len2) * r2;

      if (i === 0) {
        d += `M ${ex} ${ey} `;
      } else {
        d += `L ${ex} ${ey} `;
      }
      // Quadratic bezier through the corner
      d += `Q ${curr[0]} ${curr[1]} ${fx} ${fy} `;
    }

    d += 'Z';
    return d;
  }

  // ── Slope hatching ─────────────────────────────────────────────────────────
  function slopeTransform(cell: GardenCell): string {
    if (cell.elevationLevel === 0 || !showSlope) return '';
    return `skewX(${cell.elevationLevel * -4})`;
  }

  // ── Plant ring (spread indicator) ─────────────────────────────────────────
  function plantRingRadius(cell: GardenCell): number {
    // Convert spread in inches to pixels based on cell size and gridUnit (default 12in/cell)
    if (!cell.cropFamily) return 0;
    // We don't have spread data directly on cell; approximate from cellSizePx
    return cs * 0.35;
  }

  // ── Pointer events (painting) ──────────────────────────────────────────────
  function onPointerDown(e: PointerEvent, row: number, col: number) {
    if (e.button !== 0) return;
    const point = pointerToCellCanvas(e, row, col);
    if (interactionMode === 'design-studio') {
      dispatch('cellclick', { row, col, x: point.x, y: point.y, cell: getCell(row, col) });
      return;
    }
    isPainting = true;
    lastPainted = null;
    containerEl?.setPointerCapture(e.pointerId);
    paintOrClick(row, col, point.x, point.y);
  }

  function onPointerMove(e: PointerEvent, row: number, col: number) {
    if (interactionMode === 'design-studio') return;
    if (!isPainting) return;
    const key = `${row}-${col}`;
    if (key === lastPainted) return;
    lastPainted = key;
    dispatch('cellpaint', { row, col, cell: getCell(row, col) });
  }

  function onPointerUp(e: PointerEvent) {
    if (interactionMode === 'design-studio') return;
    isPainting = false;
    lastPainted = null;
  }

  function paintOrClick(row: number, col: number, x?: number, y?: number) {
    const cell = getCell(row, col);
    const point = {
      x: Number.isFinite(x) ? Number(x) : (col + 0.5) * cs,
      y: Number.isFinite(y) ? Number(y) : (row + 0.5) * cs,
    };
    dispatch('cellclick', { row, col, x: point.x, y: point.y, cell });
    dispatch('cellpaint', { row, col, cell });
  }

  function pointerToCellCanvas(event: PointerEvent, row: number, col: number): { x: number; y: number } {
    const target = event.currentTarget as HTMLElement | null;
    if (!target) {
      return {
        x: (col + 0.5) * cs,
        y: (row + 0.5) * cs,
      };
    }

    const rect = target.getBoundingClientRect();
    const localX = Math.max(0, Math.min(cs, event.clientX - rect.left));
    const localY = Math.max(0, Math.min(cs, event.clientY - rect.top));
    return {
      x: col * cs + localX,
      y: row * cs + localY,
    };
  }

  // ── Organic blobs (reactive) ───────────────────────────────────────────────
  $: organicBlobs = cells.length > 0 ? computeOrganicBlobs() : [];

  // ── Design entities and measurement overlays ───────────────────────────────
  function normalizePoints(points: unknown): Array<{ x: number; y: number }> {
    if (!Array.isArray(points)) return [];

    const normalized: Array<{ x: number; y: number }> = [];
    for (const point of points) {
      if (Array.isArray(point) && point.length >= 2) {
        const x = Number(point[0]);
        const y = Number(point[1]);
        if (Number.isFinite(x) && Number.isFinite(y)) normalized.push({ x, y });
        continue;
      }

      if (point && typeof point === 'object') {
        const maybePoint = point as { x?: unknown; y?: unknown };
        const x = Number(maybePoint.x);
        const y = Number(maybePoint.y);
        if (Number.isFinite(x) && Number.isFinite(y)) normalized.push({ x, y });
      }
    }

    return normalized;
  }

  function entityBounds(entity: DesignEntity): { minX: number; minY: number; maxX: number; maxY: number } | null {
    if (entity.entityType === 'circle') {
      const x = Number(entity.geometry.x);
      const y = Number(entity.geometry.y);
      const radius = Number(entity.geometry.radius);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius) || radius <= 0) return null;
      return { minX: x - radius, minY: y - radius, maxX: x + radius, maxY: y + radius };
    }

    const points = normalizePoints(entity.geometry.points);
    if (points.length === 0) return null;

    return {
      minX: Math.min(...points.map((p) => p.x)),
      minY: Math.min(...points.map((p) => p.y)),
      maxX: Math.max(...points.map((p) => p.x)),
      maxY: Math.max(...points.map((p) => p.y)),
    };
  }

  function geometryBounds(geometry: DesignEntityGeometry, entityType: DesignEntity['entityType']) {
    if (entityType === 'circle') {
      const x = Number(geometry.x);
      const y = Number(geometry.y);
      const radius = Number(geometry.radius);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius) || radius <= 0) return null;
      return { minX: x - radius, minY: y - radius, maxX: x + radius, maxY: y + radius };
    }

    const points = normalizePoints(geometry.points);
    if (points.length === 0) return null;
    return {
      minX: Math.min(...points.map((p) => p.x)),
      minY: Math.min(...points.map((p) => p.y)),
      maxX: Math.max(...points.map((p) => p.x)),
      maxY: Math.max(...points.map((p) => p.y)),
    };
  }

  function entityPath(entity: DesignEntity): string {
    const points = normalizePoints(entity.geometry.points);
    if (points.length === 0) return '';

    const commands = [`M ${points[0].x} ${points[0].y}`];
    for (let i = 1; i < points.length; i++) {
      commands.push(`L ${points[i].x} ${points[i].y}`);
    }
    if (entity.entityType === 'polygon') commands.push('Z');
    return commands.join(' ');
  }

  function entityMeasurementLabel(entity: DesignEntity): string | null {
    const bounds = entityBounds(entity);
    if (!bounds) return null;

    // MAP-302: real-unit label (ft/in + sq ft) when the measure overlay is on.
    if (showMeasurements) {
      const m = measureEntity(entity);
      const parts: string[] = [];
      if (m.lengthWorld !== undefined) parts.push(formatLength(m.lengthWorld, cs));
      if (m.perimeterWorld !== undefined) parts.push(`P ${formatLength(m.perimeterWorld, cs)}`);
      if (m.areaWorld !== undefined) parts.push(formatArea(m.areaWorld, cs));
      if (parts.length > 0) return parts.join(' · ');
    }

    const widthCells = ((bounds.maxX - bounds.minX) / cs).toFixed(1);
    const heightCells = ((bounds.maxY - bounds.minY) / cs).toFixed(1);

    if (entity.entityType === 'circle') {
      return `D ${widthCells} cells`;
    }

    return `${widthCells} x ${heightCells} cells`;
  }

  function clampOpacity(value: number | null | undefined): number {
    const n = Number(value ?? 1);
    if (!Number.isFinite(n)) return 1;
    return Math.max(0, Math.min(1, n));
  }

  function deepCloneGeometry(geometry: DesignEntityGeometry): DesignEntityGeometry {
    return JSON.parse(JSON.stringify(geometry)) as DesignEntityGeometry;
  }

  function pointerToCanvas(event: PointerEvent): { x: number; y: number } {
    if (!designSvgEl) return { x: 0, y: 0 };
    const rect = designSvgEl.getBoundingClientRect();
    const viewW = garden.gridCols * cs;
    const viewH = garden.gridRows * cs;
    const x = ((event.clientX - rect.left) / rect.width) * viewW;
    const y = ((event.clientY - rect.top) / rect.height) * viewH;
    return { x, y };
  }

  function snapCoordinate(value: number): number {
    if (!snapEnabled) return value;

    const candidates: number[] = [];
    if (snapToGrid || snapToEdge || snapToIntersection) {
      candidates.push(Math.round(value / cs) * cs);
    }
    if (snapToCenter) {
      candidates.push(Math.round((value - cs / 2) / cs) * cs + cs / 2);
    }

    if (candidates.length === 0) return value;
    return candidates.reduce((best, current) =>
      Math.abs(current - value) < Math.abs(best - value) ? current : best
    );
  }

  function clampToCanvas(value: number, axis: 'x' | 'y'): number {
    const max = axis === 'x' ? garden.gridCols * cs : garden.gridRows * cs;
    return Math.max(0, Math.min(max, value));
  }

  function applyDragGeometry(
    entityType: DesignEntity['entityType'],
    baseGeometry: DesignEntityGeometry,
    dx: number,
    dy: number,
  ): DesignEntityGeometry {
    const geometry = deepCloneGeometry(baseGeometry);
    if (entityType === 'circle') {
      const x = Number(geometry.x);
      const y = Number(geometry.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return geometry;
      geometry.x = clampToCanvas(snapCoordinate(x + dx), 'x');
      geometry.y = clampToCanvas(snapCoordinate(y + dy), 'y');
      return geometry;
    }

    const points = normalizePoints(geometry.points);
    geometry.points = points.map((point) => ({
      x: clampToCanvas(snapCoordinate(point.x + dx), 'x'),
      y: clampToCanvas(snapCoordinate(point.y + dy), 'y'),
    }));
    return geometry;
  }

  function normalizedBounds(minX: number, minY: number, maxX: number, maxY: number) {
    return {
      minX: Math.min(minX, maxX),
      minY: Math.min(minY, maxY),
      maxX: Math.max(minX, maxX),
      maxY: Math.max(minY, maxY),
    };
  }

  function applyResizeGeometry(
    entity: DesignEntity,
    baseGeometry: DesignEntityGeometry,
    baseBounds: { minX: number; minY: number; maxX: number; maxY: number },
    nextBounds: { minX: number; minY: number; maxX: number; maxY: number },
  ): DesignEntityGeometry {
    const geometry = deepCloneGeometry(baseGeometry);
    const minSize = Math.max(cs * 0.2, 4);
    const width = Math.max(nextBounds.maxX - nextBounds.minX, minSize);
    const height = Math.max(nextBounds.maxY - nextBounds.minY, minSize);

    if (entity.entityType === 'circle') {
      const radius = Math.max(Math.min(width, height) / 2, minSize / 2);
      geometry.x = nextBounds.minX + width / 2;
      geometry.y = nextBounds.minY + height / 2;
      geometry.radius = radius;
      return geometry;
    }

    const points = normalizePoints(baseGeometry.points);
    const baseWidth = Math.max(baseBounds.maxX - baseBounds.minX, 1);
    const baseHeight = Math.max(baseBounds.maxY - baseBounds.minY, 1);

    geometry.points = points.map((point) => ({
      x: nextBounds.minX + ((point.x - baseBounds.minX) / baseWidth) * width,
      y: nextBounds.minY + ((point.y - baseBounds.minY) / baseHeight) * height,
    }));

    return geometry;
  }

  function commitEditInteraction() {
    if (!editInteraction || !previewGeometry) {
      editInteraction = null;
      previewGeometry = null;
      previewEntityId = null;
      return;
    }

    dispatch('designentitychange', {
      entityId: editInteraction.entityId,
      geometry: previewGeometry,
    });

    editInteraction = null;
    previewGeometry = null;
    previewEntityId = null;
  }

  function cancelEditInteraction() {
    calibrationDrag = null;
    editInteraction = null;
    previewGeometry = null;
    previewEntityId = null;
  }

  function onEntityPointerDown(event: PointerEvent, entityId: number) {
    if (interactionMode !== 'design-studio') return;
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    dispatch('designentityclick', { entityId });

    const entity = visibleEntities.find((candidate) => candidate.id === entityId);
    if (!entity || lockedLayerIds.has(entity.designLayerId)) return;

    const bounds = entityBounds(entity);
    if (!bounds) return;

    const point = pointerToCanvas(event);
    editInteraction = {
      entityId,
      pointerId: event.pointerId,
      mode: 'drag',
      startX: point.x,
      startY: point.y,
      baseGeometry: deepCloneGeometry(entity.geometry),
      baseBounds: bounds,
    };

    previewGeometry = deepCloneGeometry(entity.geometry);
    previewEntityId = entityId;
    (event.currentTarget as SVGElement).setPointerCapture(event.pointerId);
  }

  function onEntityKeyDown(event: KeyboardEvent, entityId: number) {
    if (interactionMode !== 'design-studio') return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    dispatch('designentityclick', { entityId });
  }

  function onResizeHandlePointerDown(event: PointerEvent, entityId: number, handle: ResizeHandle) {
    if (interactionMode !== 'design-studio') return;
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();

    const entity = visibleEntities.find((candidate) => candidate.id === entityId);
    if (!entity || lockedLayerIds.has(entity.designLayerId)) return;
    const bounds = entityBounds(entity);
    if (!bounds) return;

    const point = pointerToCanvas(event);
    const anchors = {
      nw: { x: bounds.maxX, y: bounds.maxY },
      ne: { x: bounds.minX, y: bounds.maxY },
      sw: { x: bounds.maxX, y: bounds.minY },
      se: { x: bounds.minX, y: bounds.minY },
    };
    const anchor = anchors[handle];

    editInteraction = {
      entityId,
      pointerId: event.pointerId,
      mode: 'resize',
      startX: point.x,
      startY: point.y,
      baseGeometry: deepCloneGeometry(entity.geometry),
      baseBounds: bounds,
      handle,
      anchorX: anchor.x,
      anchorY: anchor.y,
    };

    previewGeometry = deepCloneGeometry(entity.geometry);
    previewEntityId = entityId;
    (event.currentTarget as SVGCircleElement).setPointerCapture(event.pointerId);
  }

  function onCalibrationMarkerPointerDown(event: PointerEvent, id: 'A' | 'B') {
    if (interactionMode !== 'design-studio') return;
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    calibrationDrag = { id, pointerId: event.pointerId };
    (event.currentTarget as SVGCircleElement).setPointerCapture(event.pointerId);
  }

  function collectEntitySnapPoints(entity: DesignEntity): Array<{ x: number; y: number }> {
    const points: Array<{ x: number; y: number }> = [];

    if (entity.entityType === 'circle') {
      const x = Number(entity.geometry.x);
      const y = Number(entity.geometry.y);
      const radius = Number(entity.geometry.radius);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(radius) && radius > 0) {
        points.push({ x, y });
        points.push({ x: x - radius, y });
        points.push({ x: x + radius, y });
        points.push({ x, y: y - radius });
        points.push({ x, y: y + radius });
      }
      return points;
    }

    const rawPoints = normalizePoints(entity.geometry.points);
    if (rawPoints.length === 0) {
      const rectX = Number(entity.geometry.x);
      const rectY = Number(entity.geometry.y);
      const rectW = Number(entity.geometry.width);
      const rectH = Number(entity.geometry.height);
      if (Number.isFinite(rectX) && Number.isFinite(rectY) && Number.isFinite(rectW) && Number.isFinite(rectH)) {
        const corners = [
          { x: rectX, y: rectY },
          { x: rectX + rectW, y: rectY },
          { x: rectX + rectW, y: rectY + rectH },
          { x: rectX, y: rectY + rectH },
        ];
        points.push(...corners);
      }
      return points;
    }

    points.push(...rawPoints);

    const isClosed = entity.entityType === 'polygon' || entity.entityType === 'curve';
    for (let i = 0; i < rawPoints.length - 1; i += 1) {
      const current = rawPoints[i];
      const next = rawPoints[i + 1];
      points.push({ x: (current.x + next.x) / 2, y: (current.y + next.y) / 2 });
    }

    if (isClosed && rawPoints.length > 2) {
      const first = rawPoints[0];
      const last = rawPoints[rawPoints.length - 1];
      points.push({ x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 });
    }

    return points;
  }

  function snapToEntityCandidate(x: number, y: number): { x: number; y: number } | null {
    const thresholdPx = 14;
    let best: { x: number; y: number; distance: number } | null = null;

    for (const entity of visibleEntities) {
      const candidates = collectEntitySnapPoints(entity);
      for (const candidate of candidates) {
        const distance = Math.hypot(candidate.x - x, candidate.y - y);
        if (distance > thresholdPx) continue;
        if (!best || distance < best.distance) {
          best = { x: candidate.x, y: candidate.y, distance };
        }
      }
    }

    return best ? { x: best.x, y: best.y } : null;
  }

  function onDesignPointerMove(event: PointerEvent) {
    if (calibrationDrag) {
      if (event.pointerId !== calibrationDrag.pointerId) return;
      const point = pointerToCanvas(event);
      const snapPoint = calibrationSnapToEntities ? snapToEntityCandidate(point.x, point.y) : null;
      const nextX = clampToCanvas(snapPoint?.x ?? point.x, 'x');
      const nextY = clampToCanvas(snapPoint?.y ?? point.y, 'y');
      dispatch('calibrationpointchange', { id: calibrationDrag.id, x: nextX, y: nextY });
      return;
    }

    if (!editInteraction) return;
    const interaction = editInteraction;
    if (event.pointerId !== interaction.pointerId) return;

    const entity = visibleEntities.find((candidate) => candidate.id === interaction.entityId);
    if (!entity) {
      cancelEditInteraction();
      return;
    }

    const point = pointerToCanvas(event);
    if (interaction.mode === 'drag') {
      const dx = point.x - interaction.startX;
      const dy = point.y - interaction.startY;
      previewGeometry = applyDragGeometry(entity.entityType, interaction.baseGeometry, dx, dy);
      previewEntityId = entity.id;
      return;
    }

    if (interaction.mode === 'resize') {
      const snappedX = clampToCanvas(snapCoordinate(point.x), 'x');
      const snappedY = clampToCanvas(snapCoordinate(point.y), 'y');
      const anchorX = interaction.anchorX ?? interaction.baseBounds.maxX;
      const anchorY = interaction.anchorY ?? interaction.baseBounds.maxY;
      const nextBounds = normalizedBounds(snappedX, snappedY, anchorX, anchorY);
      previewGeometry = applyResizeGeometry(entity, interaction.baseGeometry, interaction.baseBounds, nextBounds);
      previewEntityId = entity.id;
    }
  }

  function onDesignPointerUp(event: PointerEvent) {
    if (calibrationDrag) {
      if (event.pointerId === calibrationDrag.pointerId) calibrationDrag = null;
      return;
    }

    if (!editInteraction) return;
    if (event.pointerId !== editInteraction.pointerId) return;
    commitEditInteraction();
  }

  $: visibleLayerIds = new Set(designLayers.filter((layer) => layer.isVisible).map((layer) => layer.id));
  $: lockedLayerIds = new Set(designLayers.filter((layer) => layer.isLocked).map((layer) => layer.id));
  $: visibleBackgroundLayers = designLayers
    .filter((layer) => layer.isVisible && !!layer.backgroundImageUrl)
    .sort((a, b) => a.layerIndex - b.layerIndex);
  $: visibleEntities = designEntities.filter((entity) => visibleLayerIds.has(entity.designLayerId));
  $: renderedEntities = visibleEntities.map((entity) =>
    entity.id === previewEntityId && previewGeometry
      ? { ...entity, geometry: previewGeometry }
      : entity
  );
  $: selectedEntity = selectedDesignEntityId == null
    ? null
    : renderedEntities.find((entity) => entity.id === selectedDesignEntityId) ?? null;

  // ── Coordinate label ───────────────────────────────────────────────────────
  function colLabel(col: number): string {
    let result = '';
    let c = col;
    do {
      result = String.fromCharCode(65 + (c % 26)) + result;
      c = Math.floor(c / 26) - 1;
    } while (c >= 0);
    return result;
  }
</script>

<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
<div
  class="grid-container"
  bind:this={containerEl}
  on:pointerup={onPointerUp}
  role="grid"
  tabindex="0"
  aria-label="Garden grid editor"
  style="
    --cs: {cs}px;
    --cols: {garden.gridCols};
    --rows: {garden.gridRows};
  "
>
  <!-- ── Column headers ─────────────────────────────────────────────────── -->
  <div class="col-headers" style="padding-left: 28px;">
    <div class="row-gutter"></div>
    {#each Array(garden.gridCols) as _, c}
      <div class="col-header">{colLabel(c)}</div>
    {/each}
  </div>

  <div class="grid-body">
    <!-- ── Row numbers ─────────────────────────────────────────────────── -->
    <div class="row-numbers">
      {#each Array(garden.gridRows) as _, r}
        <div class="row-number">{r + 1}</div>
      {/each}
    </div>

    <!-- ── Cells ──────────────────────────────────────────────────────── -->
    <div
      class="grid-cells"
      class:show-grid={showGrid}
      class:is-design-mode={interactionMode === 'design-studio'}
      style="
        grid-template-columns: repeat({garden.gridCols}, var(--cs));
        grid-template-rows: repeat({garden.gridRows}, var(--cs));
      "
    >
      {#each cells as cell (cell.id)}
        {@const key = `${cell.row}-${cell.col}`}
        {@const isSelected = selectedCellId === key}
        {@const hasConflict = $rotationConflicts.has(key)}
        {@const bgColor = cellColor(cell)}
        <!-- svelte-ignore a11y-interactive-supports-focus -->
        <div
          class="grid-cell"
          class:is-selected={isSelected}
          class:has-conflict={hasConflict && layer === 'rotation'}
          class:has-plant={!!cell.cropFamily}
          role="gridcell"
          tabindex={isSelected ? 0 : -1}
          aria-label="{colLabel(cell.col)}{cell.row + 1}: {cell.terrainType}"
          aria-selected={isSelected}
          style="
            background-color: {bgColor};
            --border-c: {cellBorderColor(cell)};
            grid-column: {cell.col + 1};
            grid-row: {cell.row + 1};
          "
          on:pointerdown={e => onPointerDown(e, cell.row, cell.col)}
          on:pointermove={e => onPointerMove(e, cell.row, cell.col)}
        >
          <!-- Slope elevation shading -->
          {#if cell.elevationLevel > 0 && showSlope}
            <div
              class="slope-overlay"
              style="opacity: {cell.elevationLevel * 0.15}; transform: {slopeTransform(cell)}"
            ></div>
          {/if}

          <!-- Sun overlay -->
          {#if showSun && layer === 'terrain'}
            <div class="sun-dot sun-{cell.sunExposure}"></div>
          {/if}

          <!-- Plant emoji + crop family dot -->
          {#if showPlants && cell.cropFamily}
            <div class="cell-content">
              <div
                class="crop-dot"
                style="background:{CROP_FAMILY_CONFIG[cell.cropFamily]?.color ?? '#aaa'}"
              ></div>
            </div>
          {/if}

          <!-- Rotation conflict warning -->
          {#if hasConflict && layer === 'rotation'}
            <div class="conflict-badge" title="Rotation conflict — same crop family used recently">⚠</div>
          {/if}
        </div>
      {/each}
    </div>

    <!-- ── SVG organic overlay ────────────────────────────────────────── -->
    <!-- Rendered on top of the grid cells, this SVG draws smooth organic
         bed outlines, curved paths, slope contours, etc.
         It's non-interactive (pointer-events: none) so clicks pass through. -->
    {#if showOrganic && organicBlobs.length > 0}
      <svg
        bind:this={svgEl}
        class="organic-svg"
        viewBox="0 0 {garden.gridCols * cs} {garden.gridRows * cs}"
        width={garden.gridCols * cs}
        height={garden.gridRows * cs}
        aria-hidden="true"
        style="left: 0; top: 0;"
      >
        <defs>
          <!-- Slope hatching pattern -->
          <pattern id="slope-hatch" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(100,80,40,0.25)" stroke-width="1.5"/>
          </pattern>
          <!-- Water ripple pattern -->
          <pattern id="water-ripple" patternUnits="userSpaceOnUse" width="16" height="8">
            <path d="M0 4 Q4 0 8 4 Q12 8 16 4" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>
          </pattern>
          <!-- Lawn texture -->
          <pattern id="lawn-texture" patternUnits="userSpaceOnUse" width="6" height="6">
            <line x1="0" y1="3" x2="3" y2="0" stroke="rgba(80,120,40,0.15)" stroke-width="0.5"/>
            <line x1="3" y1="6" x2="6" y2="3" stroke="rgba(80,120,40,0.15)" stroke-width="0.5"/>
          </pattern>
          <!-- Gravel texture -->
          <pattern id="gravel-texture" patternUnits="userSpaceOnUse" width="8" height="8">
            <circle cx="2" cy="2" r="1" fill="rgba(130,120,110,0.2)"/>
            <circle cx="6" cy="5" r="0.8" fill="rgba(130,120,110,0.2)"/>
          </pattern>
        </defs>

        {#each organicBlobs as blob}
          {#if blob.path}
            <!-- Main organic outline stroke -->
            <path
              d={blob.path}
              fill="none"
              stroke={blob.color}
              stroke-width="2.5"
              stroke-linejoin="round"
              stroke-linecap="round"
              opacity="0.7"
            />

            <!-- Terrain-specific texture fills -->
            {#if blob.terrain === 'slope'}
              <path d={blob.path} fill="url(#slope-hatch)" opacity="0.5"/>
            {:else if blob.terrain === 'water'}
              <path d={blob.path} fill="url(#water-ripple)" opacity="0.4"/>
            {:else if blob.terrain === 'lawn'}
              <path d={blob.path} fill="url(#lawn-texture)" opacity="0.5"/>
            {:else if blob.terrain === 'gravel'}
              <path d={blob.path} fill="url(#gravel-texture)" opacity="0.6"/>
            {:else if blob.terrain === 'bed'}
              <!-- Subtle inner glow on beds -->
              <path d={blob.path} fill="rgba(107,66,38,0.12)" opacity="0.8"/>
            {/if}
          {/if}
        {/each}

        <!-- Contour lines: elevation bands between cells of different elevation -->
        {#if showContours}
          {#each cells as cell}
            {#if cell.elevationLevel > 0}
              {@const x = cell.col * cs}
              {@const y = cell.row * cs}
              {@const above = getCell(cell.row - 1, cell.col)}
              {@const below = getCell(cell.row + 1, cell.col)}
              {@const left  = getCell(cell.row, cell.col - 1)}
              {@const right = getCell(cell.row, cell.col + 1)}
              <!-- Draw contour between elevation levels -->
              {#if above && above.elevationLevel < cell.elevationLevel}
                <line x1={x} y1={y} x2={x + cs} y2={y}
                  stroke="rgba(100,80,40,0.4)" stroke-width="2" stroke-dasharray="4,3"/>
              {/if}
              {#if left && left.elevationLevel < cell.elevationLevel}
                <line x1={x} y1={y} x2={x} y2={y + cs}
                  stroke="rgba(100,80,40,0.4)" stroke-width="2" stroke-dasharray="4,3"/>
              {/if}
            {/if}
          {/each}
        {/if}

        <!-- Selected cell highlight ring -->
        {#if selectedCellId}
          {@const [sr, sc] = selectedCellId.split('-').map(Number)}
          <rect
            x={sc * cs + 2}
            y={sr * cs + 2}
            width={cs - 4}
            height={cs - 4}
            fill="none"
            stroke="var(--accent-lit, #8fba6e)"
            stroke-width="2.5"
            rx="3"
            ry="3"
            opacity="0.9"
          />
        {/if}
      </svg>
    {/if}

    {#if visibleBackgroundLayers.length > 0}
      <svg
        class="background-svg"
        viewBox="0 0 {garden.gridCols * cs} {garden.gridRows * cs}"
        width={garden.gridCols * cs}
        height={garden.gridRows * cs}
        aria-hidden="true"
      >
        {#each visibleBackgroundLayers as layer (layer.id)}
          <g transform={`translate(${layer.backgroundOffsetX} ${layer.backgroundOffsetY}) rotate(${layer.backgroundRotationDeg ?? 0} ${(garden.gridCols * cs) / 2} ${(garden.gridRows * cs) / 2}) scale(${layer.backgroundScaleX} ${layer.backgroundScaleY})`}>
            <image
              href={layer.backgroundImageUrl || ''}
              x="0"
              y="0"
              width={garden.gridCols * cs}
              height={garden.gridRows * cs}
              preserveAspectRatio="xMidYMid meet"
              opacity={clampOpacity(layer.backgroundOpacity)}
            />
          </g>
        {/each}
      </svg>
    {/if}

    {#if visibleEntities.length > 0 || showCalibrationOverlay}
      <svg
        bind:this={designSvgEl}
        class="design-svg"
        class:is-interactive={interactionMode === 'design-studio'}
        viewBox="0 0 {garden.gridCols * cs} {garden.gridRows * cs}"
        width={garden.gridCols * cs}
        height={garden.gridRows * cs}
        role="group"
        aria-label="Design entities overlay"
        on:pointermove={onDesignPointerMove}
        on:pointerup={onDesignPointerUp}
        on:pointercancel={cancelEditInteraction}
      >
        {#each renderedEntities as entity (entity.id)}
          {@const isSelectedEntity = selectedDesignEntityId === entity.id}
          {@const stroke = entity.style?.stroke ?? '#4b6a3f'}
          {@const fill = entity.style?.fill ?? (entity.entityType === 'polyline' || entity.entityType === 'curve' ? 'none' : 'rgba(138,168,121,0.35)')}
          {@const strokeWidth = entity.style?.strokeWidth ?? 2}
          {@const opacity = entity.style?.opacity ?? 0.85}
          {@const isLayerLocked = lockedLayerIds.has(entity.designLayerId)}

          {#if entity.entityType === 'circle'}
            {@const x = Number(entity.geometry.x)}
            {@const y = Number(entity.geometry.y)}
            {@const radius = Number(entity.geometry.radius)}
            {#if Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(radius) && radius > 0}
              <circle
                class="design-entity"
                class:is-selected={isSelectedEntity}
                cx={x}
                cy={y}
                r={radius}
                fill={fill}
                stroke={stroke}
                stroke-width={isSelectedEntity ? strokeWidth + 1 : strokeWidth}
                opacity={opacity}
                role="button"
                tabindex="0"
                aria-label={`Select ${entity.label || entity.entityType}`}
                class:is-locked={isLayerLocked}
                on:pointerdown={(event) => onEntityPointerDown(event, entity.id)}
                on:keydown={(event) => onEntityKeyDown(event, entity.id)}
              />
            {/if}
          {:else}
            {@const path = entityPath(entity)}
            {#if path}
              <path
                class="design-entity"
                class:is-selected={isSelectedEntity}
                d={path}
                fill={fill}
                stroke={stroke}
                stroke-width={isSelectedEntity ? strokeWidth + 1 : strokeWidth}
                opacity={opacity}
                role="button"
                tabindex="0"
                aria-label={`Select ${entity.label || entity.entityType}`}
                class:is-locked={isLayerLocked}
                on:pointerdown={(event) => onEntityPointerDown(event, entity.id)}
                on:keydown={(event) => onEntityKeyDown(event, entity.id)}
              />
            {/if}
          {/if}
        {/each}

        {#if selectedEntity}
          {@const bounds = entityBounds(selectedEntity)}
          {@const label = entityMeasurementLabel(selectedEntity)}
          {#if bounds && label}
            <rect
              class="measurement-box"
              x={bounds.minX}
              y={bounds.minY}
              width={bounds.maxX - bounds.minX}
              height={bounds.maxY - bounds.minY}
              rx="2"
              ry="2"
            />
            <text class="measurement-label" x={bounds.minX + 4} y={bounds.minY - 6}>
              {label}
            </text>

            {#if interactionMode === 'design-studio' && !lockedLayerIds.has(selectedEntity.designLayerId)}
              {#each [
                ['nw', bounds.minX, bounds.minY],
                ['ne', bounds.maxX, bounds.minY],
                ['sw', bounds.minX, bounds.maxY],
                ['se', bounds.maxX, bounds.maxY],
              ] as [handle, x, y]}
                <circle
                  class="resize-handle"
                  cx={x}
                  cy={y}
                  r="4.5"
                  role="button"
                  tabindex="0"
                  aria-label={`Resize from ${handle} corner`}
                  on:pointerdown={(event) => onResizeHandlePointerDown(event, selectedEntity.id, handle as ResizeHandle)}
                />
              {/each}
            {/if}
          {/if}
        {/if}

        {#if showCalibrationOverlay}
          {@const markerA = calibrationMarkers.find((marker) => marker.id === 'A')}
          {@const markerB = calibrationMarkers.find((marker) => marker.id === 'B')}

          {#if markerA && markerB}
            <line
              class="calibration-line"
              x1={markerA.x}
              y1={markerA.y}
              x2={markerB.x}
              y2={markerB.y}
            />
            <text class="calibration-label" x={(markerA.x + markerB.x) / 2 + 6} y={(markerA.y + markerB.y) / 2 - 6}>
              {Math.hypot(markerB.x - markerA.x, markerB.y - markerA.y).toFixed(1)} px
            </text>
          {/if}

          {#each calibrationMarkers as marker (marker.id)}
            <circle
              class="calibration-marker"
              cx={marker.x}
              cy={marker.y}
              r="6"
              role="button"
              tabindex="0"
              aria-label={`Calibration marker ${marker.id}`}
              on:pointerdown={(event) => onCalibrationMarkerPointerDown(event, marker.id)}
            />
            <text class="calibration-label" x={marker.x + 9} y={marker.y - 9}>{marker.id}</text>
          {/each}
        {/if}
      </svg>
    {/if}
  </div>
</div>

<style>
  .grid-container {
    position: relative;
    user-select: none;
    touch-action: none;
  }

  .col-headers {
    display: flex;
    padding-bottom: 2px;
  }
  .col-header {
    width: var(--cs);
    text-align: center;
    font-size: 10px;
    font-weight: 600;
    color: var(--text-soft);
    flex-shrink: 0;
  }
  .row-gutter {
    width: 28px;
    flex-shrink: 0;
  }

  .grid-body {
    display: flex;
    position: relative;
  }

  .row-numbers {
    display: flex;
    flex-direction: column;
    width: 28px;
    flex-shrink: 0;
  }
  .row-number {
    height: var(--cs);
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding-right: 6px;
    font-size: 10px;
    color: var(--text-soft);
    flex-shrink: 0;
  }

  .grid-cells {
    display: grid;
    position: relative;
    cursor: crosshair;
  }
  .grid-cells.is-design-mode {
    cursor: default;
  }

  /* Subtle grid lines — only when enabled */
  .grid-cells.show-grid .grid-cell {
    box-shadow: inset 0 0 0 0.5px rgba(28,52,39,0.12);
  }

  .grid-cell {
    position: relative;
    overflow: hidden;
    transition: filter 0.14s ease, transform 0.14s ease;
  }
  .grid-cell:hover {
    filter: brightness(1.06) saturate(1.04);
    transform: translateY(-1px);
    z-index: 2;
  }
  .grid-cell.is-selected {
    z-index: 3;
  }
  .grid-cell.has-conflict {
    outline: 2px solid var(--warning);
  }

  /* Slope hatching */
  .slope-overlay {
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(
      45deg,
      transparent,
      transparent 4px,
      rgba(63, 92, 72, 0.28) 4px,
      rgba(63, 92, 72, 0.28) 5px
    );
    pointer-events: none;
  }

  /* Sun exposure dot — small indicator in corner */
  .sun-dot {
    position: absolute;
    top: 2px;
    right: 2px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    pointer-events: none;
  }
  .sun-full    { background: #e3cb73; }
  .sun-partial { background: #a9c27e; }
  .sun-shade   { background: #7ea083; }

  /* Crop family indicator */
  .cell-content {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }
  .crop-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1.5px solid rgba(255,255,255,0.5);
    box-shadow: 0 1px 2px rgba(0,0,0,0.2);
  }

  /* Rotation conflict badge */
  .conflict-badge {
    position: absolute;
    top: 1px;
    left: 1px;
    font-size: 9px;
    line-height: 1;
    pointer-events: none;
    color: var(--warning);
    text-shadow: 0 0 3px rgba(0,0,0,0.5);
  }

  /* SVG organic overlay — floats on top, no pointer events */
  .organic-svg {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
    overflow: visible;
  }

  .design-svg {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
    overflow: visible;
  }

  .background-svg {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
    overflow: visible;
  }

  .design-svg.is-interactive {
    pointer-events: auto;
  }

  .design-entity {
    cursor: pointer;
    transition: opacity 0.12s ease;
  }

  .design-entity:hover {
    opacity: 1;
  }

  .design-entity.is-selected {
    filter: drop-shadow(0 0 2px rgba(34, 61, 41, 0.5));
  }

  .design-entity.is-locked {
    cursor: not-allowed;
    opacity: 0.75;
  }

  .measurement-box {
    fill: none;
    stroke: rgba(62, 83, 70, 0.55);
    stroke-width: 1;
    stroke-dasharray: 4 3;
    pointer-events: none;
  }

  .measurement-label {
    font-size: 11px;
    font-weight: 700;
    fill: #1f3728;
    paint-order: stroke;
    stroke: rgba(245, 250, 246, 0.95);
    stroke-width: 2px;
    pointer-events: none;
  }

  .calibration-line {
    stroke: #ffcc52;
    stroke-width: 2;
    stroke-dasharray: 5 4;
    opacity: 0.95;
    pointer-events: none;
  }

  .calibration-marker {
    fill: #ffcc52;
    stroke: #523f00;
    stroke-width: 1.5;
    cursor: grab;
  }

  .calibration-marker:active {
    cursor: grabbing;
  }

  .calibration-label {
    fill: #ffcc52;
    font-size: 11px;
    font-weight: 700;
    paint-order: stroke;
    stroke: rgba(0, 0, 0, 0.45);
    stroke-width: 2;
    pointer-events: none;
  }

  .resize-handle {
    fill: #f4f9f4;
    stroke: #325642;
    stroke-width: 1.2;
    cursor: nwse-resize;
  }

  .resize-handle:hover {
    fill: #ffffff;
  }
</style>
