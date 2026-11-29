<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import Grid from '$lib/components/Grid.svelte';
  import SpatialHost from '$lib/components/SpatialHost.svelte';
  import ParcelCreateModal from '$lib/components/ParcelCreateModal.svelte';
  import ZoneCreateModal from '$lib/components/ZoneCreateModal.svelte';
  import CellInspector from '$lib/components/CellInspector.svelte';
  import SatelliteView from '$lib/components/SatelliteView.svelte';
  import DrawingPreview from '$lib/components/DrawingPreview.svelte';
  import AnalysisOverlay from '$lib/components/AnalysisOverlay.svelte';
  import { api } from '$lib/api.js';
  import { buildDesignEntityDraft, buildFreeformDraft, DESIGN_TOOL_OPTIONS } from '$lib/designTools.js';
  import type { DesignSnapState } from '$lib/designTools.js';
  import { snapPoint } from '$lib/geometry.js';
  import type { SnapTarget, Point } from '$lib/geometry.js';
  import { measureEntity, formatLength, formatArea } from '$lib/measure.js';
  import { filterFindings } from '$lib/validationFindings.js';
  import {
    computeBackgroundScale,
    headingAngleDeg as calibrationHeadingAngleDeg,
    headingRotationCorrection,
    footprintRectPoints,
  } from '$lib/backgroundCalibration.js';
  import type { DraftPoint } from '$lib/stores/mapView.js';
  import { shouldAutoOpenAnalysis } from '$lib/routes/analysisMode.js';
  import {
    gardenStore, settingsStore, brushStore,
    mapViewStore, selectedCell, plantStore, cellMap,
    toast,
  } from '$lib/stores/index.js';
  import { applyBrushPatch } from '$lib/garden/brush.js';
  import { createPaintQueue } from '$lib/garden/paintQueue.js';
  import { buildSpatialContextProperties } from '$lib/spatialContext.js';
  import { STYLE_PACKS, STYLE_PACK_IDS } from '$lib/stylePacks.js';
  import { spatialHierarchyStore, snapEligibilityForScale, type ScaleMode } from '$lib/stores/spatialHierarchy.js';
  import type {
    GardenCell,
    PlantTemplate,
    IrrigationZone,
    BrushTool,
    DesignTool,
    DesignTemplate,
    DesignSnapshotSummary,
    DesignValidationResult,
    DesignEstimateResult,
    Homestead,
    Parcel,
    Zone,
  } from '$lib/types.js';
  import { TERRAIN_CONFIG, CROP_FAMILY_CONFIG } from '$lib/types.js';

  let plants: PlantTemplate[] = [];
  let irrigationZones: IrrigationZone[] = [];
  let backgroundUploadBusy = false;
  let backgroundNudgeStep = '10';
  let backgroundReferenceDistance = '20';
  let backgroundReferencePixels = '200';
  let backgroundReferenceUnit: 'ft' | 'm' = 'ft';
  let backgroundLockAspect = true;
  let calibrationCaptureArmed = false;
  let calibrationPointA: { row: number; col: number; x: number; y: number } | null = null;
  let calibrationPointB: { row: number; col: number; x: number; y: number } | null = null;
  let calibrationSnapToEntities = true;
  let headingTarget: 'horizontal' | 'vertical' = 'horizontal';
  let importWizardOpen = false;
  let importWizardStep = 1;
  let calibrationMarkers: Array<{ id: 'A' | 'B'; x: number; y: number }> = [];
  let calibrationDistancePx: number | null = null;
  let importDrawingWidth = '20';
  let importDrawingHeight = '10';
  let importDrawingUnit: 'ft' | 'm' = 'ft';
  let importDrawingLabel = 'Imported drawing footprint';
  let designTemplates: DesignTemplate[] = [];
  let selectedTemplateKey = '';
  let templateApplyBusy = false;
  let analysisBusy = false;
  let analysisPanelOpen = true;
  let analysisCostPerCell = 2.5;
  let analysisShowHigh = true;
  let analysisShowMedium = true;
  let analysisShowLow = true;
  let designValidation: DesignValidationResult | null = null;
  let designEstimate: DesignEstimateResult | null = null;
  let designSnapshots: DesignSnapshotSummary[] = [];
  let snapshotName = '';
  let snapshotBusy = false;
  // Spatial hierarchy lives in spatialHierarchyStore (single source of truth).
  // Local mirrors keep the template reactive reads terse.
  $: spatialHomestead = $spatialHierarchyStore.homestead;
  $: spatialParcels = $spatialHierarchyStore.parcels;
  $: spatialZones = $spatialHierarchyStore.zones;
  // HOMESTEAD-103: per-bed cell grid is only meaningful at bed scale.
  $: isBedScale = $mapViewStore.spatialScaleMode === 'bed';

  // HOMESTEAD-303: LOD count badges for the scale-nav. All derived from
  // existing store state — no new network calls.
  $: homesteadId = $spatialHierarchyStore.homestead?.id ?? null;
  $: parcelCount = homesteadId != null ? spatialHierarchyStore.parcelsFor(homesteadId).length : 0;
  $: zoneCount =
    selectedSpatialScope.type === 'parcel' && selectedSpatialScope.id != null
      ? spatialHierarchyStore.zonesFor(selectedSpatialScope.id).length
      : 0;
  $: bedCount =
    $gardenStore.garden != null
      ? $gardenStore.garden.gridRows * $gardenStore.garden.gridCols
      : 0;
  // Map each scale mode to the count it should display (reactive).
  $: scaleCount = {
    bed: bedCount,
    zone: zoneCount,
    parcel: parcelCount,
    homestead: parcelCount,
  } as Record<ScaleMode, number>;

  // HOMESTEAD-201: parcel create modal state.
  let showParcelModal = false;
  let parcelSaving = false;
  let parcelBoundaryGeoJson: string | null = null;

  async function onCreateParcelSubmit(e: CustomEvent<{ name: string; parcelType: string; boundaryGeoJson: string | null }>) {
    const gardenId = $gardenStore.garden?.id;
    if (!gardenId) {
      toast('No garden loaded — cannot create parcel.', 'error');
      return;
    }
    parcelSaving = true;
    try {
      const created = await spatialHierarchyStore.createParcel(gardenId, {
        name: e.detail.name,
        parcelType: e.detail.parcelType,
        boundaryGeoJson: e.detail.boundaryGeoJson,
      });
      toast(`Parcel "${created.name ?? e.detail.name}" created.`, 'success');
      showParcelModal = false;
    } catch (err) {
      console.error('[HOMESTEAD-201] createParcel failed', err);
      toast('Failed to create parcel — see console.', 'error');
    } finally {
      parcelSaving = false;
    }
  }

  // HOMESTEAD-202: zone create modal state.
  let showZoneModal = false;
  let zoneSaving = false;
  let zoneBoundaryGeoJson: string | null = null;

  async function onCreateZoneSubmit(e: CustomEvent<{ parcelId: number; name: string; zoneType: string; boundaryGeoJson: string | null }>) {
    const gardenId = $gardenStore.garden?.id;
    if (!gardenId) {
      toast('No garden loaded — cannot create zone.', 'error');
      return;
    }
    zoneSaving = true;
    try {
      const created = await spatialHierarchyStore.createZone(gardenId, {
        parcelId: e.detail.parcelId,
        name: e.detail.name,
        zoneType: e.detail.zoneType,
        boundaryGeoJson: e.detail.boundaryGeoJson,
      });
      toast(`Zone "${created.name ?? e.detail.name}" created.`, 'success');
      showZoneModal = false;
    } catch (err) {
      console.error('[HOMESTEAD-202] createZone failed', err);
      toast('Failed to create zone — see console.', 'error');
    } finally {
      zoneSaving = false;
    }
  }
  let selectedSpatialScope: { type: 'homestead' | 'parcel' | 'zone' | null; id: number | null; name: string } = {
    type: null,
    id: null,
    name: '',
  };
  let lastAnalysisParam = '';
  const paintQueue = createPaintQueue({
    flushDelayMs: 800,
    onFlush: async (updates) => {
      if (!activeId || updates.length === 0) return;
      try {
        await api.gardens.cells.bulkUpdate(activeId, updates);
      } catch (e: unknown) {
        toast(`Save failed: ${(e as Error).message}`, 'error');
      }
    },
  });

  // Load garden + cells when active garden changes
  $: activeId = $settingsStore.activeGardenId;
  $: if (activeId) loadGarden(activeId);

  async function loadGarden(id: number) {
    gardenStore.setLoading(true);
    try {
      const [garden, cells, zones, hierarchy] = await Promise.all([
        api.gardens.get(id),
        api.gardens.cells.list(id),
        api.gardens.irrigation.list(id),
        spatialHierarchyStore.load(id).catch(() => null),
      ]);
      gardenStore.setGarden(garden);
      gardenStore.setCells(cells);
      irrigationZones = zones;
      if (hierarchy) {
        // Seed the multi-scale mode from the loaded hierarchy: if a homestead
        // exists, open at property (parcel) scale; otherwise stay at bed scale.
        mapViewStore.setScaleMode(hierarchy.homestead ? 'parcel' : 'bed');
      }
    } catch (e: unknown) {
      toast(`Failed to load garden: ${(e as Error).message}`, 'error');
    } finally {
      gardenStore.setLoading(false);
    }
  }

  /** HOMESTEAD-102: navigate the multi-scale canvas to a scale mode. */
  function navigateScale(mode: ScaleMode) {
    mapViewStore.zoomToScaleMode(mode);
  }

  // Load design when mode switches to design-studio
  $: if (activeId && $mapViewStore.mode === 'design-studio' && !$gardenStore.designDoc) {
    loadDesign(activeId);
  }

  async function loadDesign(gardenId: number) {
    try {
      const [{ doc, layers, entities }, templateResponse] = await Promise.all([
        api.gardens.design.get(gardenId),
        api.gardens.design.templates.list(gardenId).catch(() => ({ templates: [] as DesignTemplate[] })),
      ]);
      gardenStore.setDesignDoc(doc);
      gardenStore.setDesignLayers(layers);
      gardenStore.setDesignEntities(entities);
      designTemplates = templateResponse.templates;
      if (!selectedTemplateKey && templateResponse.templates.length > 0) {
        selectedTemplateKey = templateResponse.templates[0].key;
      }
      if (layers.length > 0) {
        mapViewStore.update(s => ({ ...s, activeLayerId: layers[0].id }));
      }
      await refreshDesignAnalysis(gardenId);
      await refreshSnapshotList(gardenId);
    } catch (e: unknown) {
      toast(`Failed to load design: ${(e as Error).message}`, 'error');
    }
  }

  async function refreshDesignAnalysis(gardenIdParam?: number) {
    const gardenId = gardenIdParam ?? activeId;
    if (!gardenId) return;

    analysisBusy = true;
    try {
      const [validation, estimate] = await Promise.all([
        api.gardens.design.validate(gardenId),
        api.gardens.design.estimate(gardenId, { costPerCell: analysisCostPerCell }),
      ]);
      designValidation = validation;
      designEstimate = estimate;
    } catch (err: unknown) {
      toast(`Design analysis failed: ${(err as Error).message}`, 'error');
    } finally {
      analysisBusy = false;
    }
  }

  async function refreshSnapshotList(gardenIdParam?: number) {
    const gardenId = gardenIdParam ?? activeId;
    if (!gardenId) return;
    try {
      const { snapshots } = await api.gardens.design.snapshots.list(gardenId);
      designSnapshots = snapshots;
    } catch (err: unknown) {
      toast(`Failed to load snapshots: ${(err as Error).message}`, 'error');
    }
  }

  /** Canonical structured design state built from the live store (restorable shape). */
  function buildSnapshotState(): Record<string, unknown> {
    return {
      layers: $gardenStore.designLayers.map((layer) => ({
        name: layer.name,
        layerIndex: layer.layerIndex,
        isVisible: layer.isVisible,
        isLocked: layer.isLocked,
        entities: $gardenStore.designEntities
          .filter((e) => e.designLayerId === layer.id)
          .map((e) => ({
            entityType: e.entityType,
            label: e.label,
            geometry: e.geometry,
            style: e.style,
            properties: e.properties,
          })),
      })),
    };
  }

  async function createSnapshot() {
    if (!activeId || !snapshotName.trim()) return;
    snapshotBusy = true;
    try {
      await api.gardens.design.snapshots.create(activeId, {
        name: snapshotName.trim(),
        designState: buildSnapshotState(),
      });
      snapshotName = '';
      await refreshSnapshotList(activeId);
      toast('Snapshot saved', 'success');
    } catch (err: unknown) {
      toast(`Snapshot failed: ${(err as Error).message}`, 'error');
    } finally {
      snapshotBusy = false;
    }
  }

  async function restoreSnapshot(snapshotId: number) {
    if (!activeId) return;
    snapshotBusy = true;
    try {
      const result = await api.gardens.design.snapshots.restore(activeId, snapshotId);
      toast(`Restored ${result.restoredLayers} layers / ${result.restoredEntities} entities`, 'success');
      gardenStore.setDesignDoc(null);
      await loadDesign(activeId);
    } catch (err: unknown) {
      toast(`Restore failed: ${(err as Error).message}`, 'error');
    } finally {
      snapshotBusy = false;
    }
  }

  $: {
    const analysisParam = $page.url.searchParams.get('analysis') ?? '';
    if (analysisParam !== lastAnalysisParam) {
      lastAnalysisParam = analysisParam;
      if (shouldAutoOpenAnalysis($page.url)) {
        analysisPanelOpen = true;
        mapViewStore.update((state) => ({
          ...state,
          mode: 'design-studio',
        }));
        void refreshDesignAnalysis();
      }
    }
  }

  // Auto-save design when dirty
  let autosaveTimer: number;
  $: if ($gardenStore.designDirty && $gardenStore.autosaveEnabled && $gardenStore.designDoc && activeId) {
    clearTimeout(autosaveTimer);
    autosaveTimer = window.setTimeout(() => {
      saveDesign(activeId);
    }, 2000);
  }

  async function saveDesign(gardenId: number) {
    const doc = $gardenStore.designDoc;
    if (!doc) return;

    try {
      const updated = await api.gardens.design.update(gardenId, {
        revision: doc.revision,
        title: doc.title,
        description: doc.description,
        metadata: doc.metadata,
      });
      gardenStore.setDesignDoc(updated);
      gardenStore.setDesignDirty(false);
      toast('Design saved', 'success');
    } catch (err: unknown) {
      const error = err as any;
      if (error.code === 'CONFLICT_REVISION') {
        toast('Design conflict: another change was saved. Please reload.', 'info');
        gardenStore.setDesignDirty(false);
      } else {
        toast(`Save failed: ${(err as Error).message}`, 'error');
      }
    }
  }

  async function deleteSelectedEntity() {
    if (!activeId || !$mapViewStore.selectedDesignEntityId) return;

    try {
      await api.gardens.design.entities.delete(activeId, $mapViewStore.selectedDesignEntityId);
      gardenStore.deleteEntity($mapViewStore.selectedDesignEntityId);
      mapViewStore.update(s => ({ ...s, selectedDesignEntityId: null }));
      void refreshDesignAnalysis();
      toast('Entity deleted', 'success');
    } catch (e: unknown) {
      toast(`Failed to delete entity: ${(e as Error).message}`, 'error');
    }
  }

  async function updateSelectedEntity(patch: any) {
    if (!activeId || !$mapViewStore.selectedDesignEntityId) return;

    try {
      const updated = await api.gardens.design.entities.update(activeId, $mapViewStore.selectedDesignEntityId, patch);
      gardenStore.updateEntity($mapViewStore.selectedDesignEntityId, updated);
      void refreshDesignAnalysis();
      toast('Entity updated', 'success');
    } catch (e: unknown) {
      toast(`Failed to update entity: ${(e as Error).message}`, 'error');
    }
  }

  async function createNewLayer() {
    if (!activeId) return;

    try {
      const layer = await api.gardens.design.layers.create(activeId, {
        name: `Layer ${$gardenStore.designLayers.length + 1}`,
        layerIndex: $gardenStore.designLayers.length,
        isVisible: true,
        isLocked: false,
      });
      gardenStore.addLayer(layer);
      mapViewStore.update(s => ({ ...s, activeLayerId: layer.id }));
      void refreshDesignAnalysis();
      toast('Layer created', 'success');
    } catch (e: unknown) {
      toast(`Failed to create layer: ${(e as Error).message}`, 'error');
    }
  }

  async function deleteLayer(layerId: number) {
    if (!activeId) return;

    try {
      await api.gardens.design.layers.delete(activeId, layerId);
      gardenStore.deleteLayer(layerId);
      if ($mapViewStore.activeLayerId === layerId) {
        const remaining = $gardenStore.designLayers.filter(l => l.id !== layerId);
        mapViewStore.update(s => ({ ...s, activeLayerId: remaining.length > 0 ? remaining[0].id : null }));
      }
      void refreshDesignAnalysis();
      toast('Layer deleted', 'success');
    } catch (e: unknown) {
      toast(`Failed to delete layer: ${(e as Error).message}`, 'error');
    }
  }

  async function createDesignEntityFromCell(tool: Exclude<DesignTool, 'select'>, row: number, col: number) {
    if (!activeId || !$mapViewStore.activeLayerId || !$gardenStore.garden) return;

    const draft = buildDesignEntityDraft(tool, { row, col }, $gardenStore.garden.cellSizePx, {
      enabled: $mapViewStore.snapEnabled,
      grid: $mapViewStore.snapToGrid,
      edge: $mapViewStore.snapToEdge,
      center: $mapViewStore.snapToCenter,
      intersection: $mapViewStore.snapToIntersection,
    });

    try {
      const entity = await api.gardens.design.entities.create(activeId, {
        designLayerId: $mapViewStore.activeLayerId,
        entityType: draft.entityType,
        label: `${draft.label} ${row + 1}-${col + 1}`,
        geometry: draft.geometry,
        style: draft.style,
        properties: {
          ...draft.properties,
          ...spatialContextProperties(),
        },
      });
      gardenStore.addEntity(entity);
      mapViewStore.update(s => ({ ...s, selectedDesignEntityId: entity.id }));
      void refreshDesignAnalysis();
      toast(`${draft.label} created`, 'success');
    } catch (e: unknown) {
      toast(`Failed to create ${draft.label.toLowerCase()}: ${(e as Error).message}`, 'error');
    }
  }

  // ── Free-form drawing (MAP-301) ───────────────────────────────────────────

  /** Collect snap targets (vertices + edges) from existing design entities. */
  function buildSnapTargets(): SnapTarget[] {
    const targets: SnapTarget[] = [];
    for (const e of $gardenStore.designEntities) {
      const pts = e.geometry.points;
      if (Array.isArray(pts) && pts.length > 0) {
        for (const p of pts) {
          targets.push({ kind: 'vertex', point: { x: p.x, y: p.y } });
        }
        const closed = e.entityType === 'polygon' || e.entityType === 'rect';
        const segCount = closed ? pts.length : pts.length - 1;
        for (let i = 0; i < segCount; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          targets.push({ kind: 'edge', a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } });
        }
      }
    }
    return targets;
  }

  /** Convert a pointer event to world coordinates using the .spatial-content box. */
  function pointerToWorld(event: PointerEvent | MouseEvent, el: HTMLElement): Point {
    const rect = el.getBoundingClientRect();
    const zoom = $mapViewStore.viewportZoom || 1;
    return { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom };
  }

  function currentSnapState(): DesignSnapState {
    const elig = snapEligibilityForScale($mapViewStore.spatialScaleMode);
    return {
      enabled: $mapViewStore.snapEnabled,
      // HOMESTEAD-103: at coarse scales the per-bed cell grid is meaningless —
      // suppress it and let parcel/zone boundary geometry drive snapping.
      grid: $mapViewStore.snapToGrid && elig.grid,
      vertex: $mapViewStore.snapToVertex && elig.vertex,
      edge: $mapViewStore.snapToEdge && elig.edge,
      center: $mapViewStore.snapToCenter && elig.center,
      intersection: $mapViewStore.snapToIntersection && elig.intersection,
      tolerancePx: 8,
    };
  }

  /** Resolve a pointer event to a (possibly snapped) world point. */
  function resolvePointer(event: PointerEvent | MouseEvent, el: HTMLElement): DraftPoint {
    const world = pointerToWorld(event, el);
    const snap = currentSnapState();
    const res = snapPoint(world, snap, {
      cellSize: $gardenStore.garden?.cellSizePx ?? 40,
      targets: buildSnapTargets(),
      zoom: $mapViewStore.viewportZoom || 1,
    });
    return { x: res.x, y: res.y, snapped: res.snapped, kind: res.kind };
  }

  function onCanvasPointerDown(event: PointerEvent, el: HTMLElement) {
    if ($mapViewStore.mode !== 'design-studio') return;
    if ($mapViewStore.drawingTool === 'select') return;
    const tool = $mapViewStore.drawingTool as Exclude<DesignTool, 'select'>;
    const pt = resolvePointer(event, el);
    if (!$mapViewStore.isDrawing) {
      mapViewStore.beginDraw(tool);
      mapViewStore.appendDraftPoint(pt);
    } else {
      // For circle, the second point (edge) finalizes immediately.
      if (tool === 'circle' && $mapViewStore.draftPoints.length >= 1) {
        mapViewStore.appendDraftPoint(pt);
        void commitDraft();
      } else {
        mapViewStore.appendDraftPoint(pt);
      }
    }
  }

  function onCanvasPointerMove(event: PointerEvent, el: HTMLElement) {
    if ($mapViewStore.mode !== 'design-studio') return;
    if (! $mapViewStore.isDrawing) return;
    if ($mapViewStore.drawingTool === 'circle') return; // circle has no live multi-point preview
    const pt = resolvePointer(event, el);
    mapViewStore.setHoverPoint({ x: pt.x, y: pt.y });
  }

  function onCanvasDblClick(event: MouseEvent, el: HTMLElement) {
    if ($mapViewStore.mode !== 'design-studio') return;
    if (! $mapViewStore.isDrawing) return;
    if ($mapViewStore.drawingTool === 'circle') {
      // Circle already commits on second point; ignore dblclick.
      return;
    }
    const pt = resolvePointer(event, el);
    mapViewStore.appendDraftPoint(pt);
    void commitDraft();
  }

  async function commitDraft() {
    const tool = $mapViewStore.draftTool;
    const points = $mapViewStore.draftPoints;
    if (!tool || points.length === 0) {
      mapViewStore.cancelDraw();
      return;
    }
    if (!activeId || !$mapViewStore.activeLayerId) {
      toast('Select a design layer before drawing.', 'error');
      mapViewStore.cancelDraw();
      return;
    }
    const minPoints = tool === 'circle' ? 2 : 2;
    if (points.length < minPoints) {
      toast(`${tool} needs at least ${minPoints} points.`, 'error');
      mapViewStore.cancelDraw();
      return;
    }
    const draft = buildFreeformDraft(tool, points, currentSnapState());
    try {
      const entity = await api.gardens.design.entities.create(activeId, {
        designLayerId: $mapViewStore.activeLayerId,
        entityType: draft.entityType,
        label: draft.label,
        geometry: draft.geometry,
        style: draft.style,
        properties: { ...draft.properties, ...spatialContextProperties() },
      });
      gardenStore.addEntity(entity);
      mapViewStore.clearDraft();
      mapViewStore.update(s => ({ ...s, selectedDesignEntityId: entity.id }));
      void refreshDesignAnalysis();
      toast(`${draft.label} created`, 'success');
    } catch (e: unknown) {
      toast(`Failed to create ${draft.label.toLowerCase()}: ${(e as Error).message}`, 'error');
      mapViewStore.cancelDraw();
    }
  }

  function cancelActiveDraw() {
    if ($mapViewStore.isDrawing) mapViewStore.cancelDraw();
  }

  function onDrawingKeyDown(event: KeyboardEvent) {
    // Ignore when typing in a form field so we don't hijack normal input.
    const t = event.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
      return;
    }
    // Tool / snap hotkeys work in design-studio regardless of draw state.
    if ($mapViewStore.mode === 'design-studio') {
      const toolByKey: Record<string, string> = { '0': 'select', '1': 'polygon', '2': 'polyline', '3': 'curve', '4': 'circle' };
      if (toolByKey[event.key]) {
        event.preventDefault();
        mapViewStore.update((s) => ({ ...s, drawingTool: toolByKey[event.key] as typeof s.drawingTool }));
        return;
      }
      if (event.key === 'x' || event.key === 'X') {
        event.preventDefault();
        mapViewStore.update((s) => ({ ...s, snapEnabled: !s.snapEnabled }));
        return;
      }
      if (event.key === 'm' || event.key === 'M') {
        event.preventDefault();
        mapViewStore.toggleMeasurements();
        return;
      }
    }
    if (! $mapViewStore.isDrawing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      mapViewStore.cancelDraw();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      void commitDraft();
    }
  }

  async function updateActiveLayerBackground(patch: Record<string, unknown>) {
    if (!activeId || !$mapViewStore.activeLayerId) return;

    try {
      const updated = await api.gardens.design.layers.background(activeId, $mapViewStore.activeLayerId, patch as any);
      gardenStore.updateLayer($mapViewStore.activeLayerId, updated);
    } catch (err: unknown) {
      toast(`Background update failed: ${(err as Error).message}`, 'error');
    }
  }

  async function onBackgroundFilePicked(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast('Only image files are supported for layer backgrounds.', 'error');
      return;
    }

    backgroundUploadBusy = true;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(file);
      });

      await updateActiveLayerBackground({
        backgroundImageUrl: dataUrl,
        backgroundOpacity: 0.6,
      });

      if (importWizardOpen) wizardGoTo(2);
      toast('Background image imported', 'success');
    } catch (err: unknown) {
      toast(`Background import failed: ${(err as Error).message}`, 'error');
    } finally {
      backgroundUploadBusy = false;
      input.value = '';
    }
  }

  function spatialContextProperties() {
    return buildSpatialContextProperties(selectedSpatialScope, spatialZones);
  }

  function clearSpatialSelection() {
    selectedSpatialScope = { type: null, id: null, name: '' };
  }

  function onSpatialSelect(e: CustomEvent<{ type: 'homestead' | 'parcel' | 'zone'; id: number | null; name: string }>) {
    selectedSpatialScope = {
      type: e.detail.type,
      id: e.detail.id,
      name: e.detail.name,
    };
    toast(`Selected ${e.detail.type}: ${e.detail.name}`, 'success');
  }

  function cellCenterPx(row: number, col: number) {
    const cellSize = $gardenStore.garden?.cellSizePx ?? 0;
    return {
      x: (col + 0.5) * cellSize,
      y: (row + 0.5) * cellSize,
    };
  }

  function clearCalibrationPoints() {
    calibrationPointA = null;
    calibrationPointB = null;
    calibrationCaptureArmed = false;
  }

  function calibrationPointToCell(point: { x: number; y: number }) {
    const garden = $gardenStore.garden;
    if (!garden) {
      return { row: 0, col: 0 };
    }

    const col = Math.max(0, Math.min(garden.gridCols - 1, Math.floor(point.x / garden.cellSizePx)));
    const row = Math.max(0, Math.min(garden.gridRows - 1, Math.floor(point.y / garden.cellSizePx)));
    return { row, col };
  }

  function onCalibrationPointChange(e: CustomEvent<{ id: 'A' | 'B'; x: number; y: number }>) {
    const point = { x: e.detail.x, y: e.detail.y };
    const gridPoint = calibrationPointToCell(point);
    const next = { ...gridPoint, x: point.x, y: point.y };

    if (e.detail.id === 'A') {
      calibrationPointA = next;
    } else {
      calibrationPointB = next;
    }

    if (calibrationPointA && calibrationPointB) {
      const distancePx = Math.hypot(calibrationPointB.x - calibrationPointA.x, calibrationPointB.y - calibrationPointA.y);
      if (Number.isFinite(distancePx) && distancePx > 0) {
        backgroundReferencePixels = String(Math.max(1, Math.round(distancePx)));
      }
    }
  }

  function wizardGoTo(step: number) {
    importWizardStep = Math.max(1, Math.min(4, step));
  }

  function wizardNext() {
    wizardGoTo(importWizardStep + 1);
  }

  function wizardBack() {
    wizardGoTo(importWizardStep - 1);
  }

  function headingAngleDeg() {
    if (!calibrationPointA || !calibrationPointB) return null;
    return calibrationHeadingAngleDeg(calibrationPointA, calibrationPointB);
  }

  async function autoRotateBackgroundFromHeading() {
    if (!activeDesignLayer) return;
    const angle = headingAngleDeg();
    if (angle == null) {
      toast('Pick and position two calibration points before heading calibration.', 'error');
      return;
    }

    const correction = headingRotationCorrection(angle, headingTarget);
    const current = activeDesignLayer.backgroundRotationDeg ?? 0;
    await updateActiveLayerBackground({
      backgroundRotationDeg: current + correction,
    });
    if (importWizardOpen) wizardGoTo(4);
    toast(`Background rotated by ${correction.toFixed(1)} degrees from heading points.`, 'success');
  }

  $: calibrationMarkers = [
    ...(calibrationPointA ? [{ id: 'A' as const, x: calibrationPointA.x, y: calibrationPointA.y }] : []),
    ...(calibrationPointB ? [{ id: 'B' as const, x: calibrationPointB.x, y: calibrationPointB.y }] : []),
  ];

  $: calibrationDistancePx = calibrationPointA && calibrationPointB
    ? Math.hypot(calibrationPointB.x - calibrationPointA.x, calibrationPointB.y - calibrationPointA.y)
    : null;

  function setCalibrationPixelsFromPoints() {
    if (!calibrationPointA || !calibrationPointB) return;
    const distancePx = Math.hypot(calibrationPointB.x - calibrationPointA.x, calibrationPointB.y - calibrationPointA.y);

    if (!Number.isFinite(distancePx) || distancePx <= 0) {
      toast('Calibration points are invalid. Pick two different cells.', 'error');
      return;
    }

    backgroundReferencePixels = String(Math.max(1, Math.round(distancePx)));
    toast(`Captured ${backgroundReferencePixels} px from selected points.`, 'success');
  }

  function armCalibrationCapture() {
    if (!$gardenStore.garden) return;
    calibrationPointA = null;
    calibrationPointB = null;
    calibrationCaptureArmed = true;
    toast('Calibration capture armed. Click two cells on the map.', 'success');
  }

  function maybeCaptureCalibrationPoint(row: number, col: number, x?: number, y?: number) {
    if (!calibrationCaptureArmed) return;

    const fallback = cellCenterPx(row, col);
    const point = {
      row,
      col,
      x: Number.isFinite(x) ? Number(x) : fallback.x,
      y: Number.isFinite(y) ? Number(y) : fallback.y,
    };

    if (!calibrationPointA) {
      calibrationPointA = point;
      calibrationPointB = null;
      toast('Calibration point 1 set. Click a second cell.', 'success');
      return;
    }

    calibrationPointB = point;
    calibrationCaptureArmed = false;
    setCalibrationPixelsFromPoints();
  }

  function getMetersPerCellOrWarn() {
    const metersPerCell = $gardenStore.garden?.geoMetersPerCell ?? null;
    if (!metersPerCell || !Number.isFinite(metersPerCell) || metersPerCell <= 0) {
      toast('Set geo alignment (meters per cell) first so measurement calibration can run.', 'error');
      return null;
    }
    return metersPerCell;
  }

  async function nudgeBackground(dx: number, dy: number) {
    if (!activeDesignLayer) return;
    const nextX = (activeDesignLayer.backgroundOffsetX ?? 0) + dx;
    const nextY = (activeDesignLayer.backgroundOffsetY ?? 0) + dy;
    await updateActiveLayerBackground({
      backgroundOffsetX: nextX,
      backgroundOffsetY: nextY,
    });
  }

  async function calibrateBackgroundFromReference() {
    if (!activeDesignLayer || !$gardenStore.garden) return;

    const metersPerCell = getMetersPerCellOrWarn();
    if (!metersPerCell) return;

    const knownDistance = Number(backgroundReferenceDistance);
    const measuredPixels = Number(backgroundReferencePixels);
    if (!Number.isFinite(knownDistance) || knownDistance <= 0 || !Number.isFinite(measuredPixels) || measuredPixels <= 0) {
      toast('Reference distance and measured pixels must be positive numbers.', 'error');
      return;
    }

    const scale = computeBackgroundScale({
      knownDistance,
      unit: backgroundReferenceUnit,
      measuredPixels,
      metersPerCell,
      cellSizePx: $gardenStore.garden.cellSizePx,
    });

    if (scale == null) {
      toast('Computed scale is invalid. Check calibration inputs.', 'error');
      return;
    }

    await updateActiveLayerBackground({
      backgroundScaleX: scale,
      backgroundScaleY: backgroundLockAspect ? scale : (activeDesignLayer.backgroundScaleY ?? 1),
    });

    if (importWizardOpen) wizardGoTo(3);
    toast(`Background calibrated at scale ${scale.toFixed(3)}.`, 'success');
  }

  async function importMeasuredDrawingFootprint() {
    if (!activeId || !$mapViewStore.activeLayerId || !$gardenStore.garden) return;

    const metersPerCell = getMetersPerCellOrWarn();
    if (!metersPerCell) return;

    const widthInput = Number(importDrawingWidth);
    const heightInput = Number(importDrawingHeight);
    if (!Number.isFinite(widthInput) || widthInput <= 0 || !Number.isFinite(heightInput) || heightInput <= 0) {
      toast('Drawing width and height must be positive numbers.', 'error');
      return;
    }

    const garden = $gardenStore.garden;
    const points = footprintRectPoints({
      width: widthInput,
      height: heightInput,
      unit: importDrawingUnit,
      metersPerCell,
      cellSizePx: garden.cellSizePx,
      gridCols: garden.gridCols,
      gridRows: garden.gridRows,
    });
    if (!points) {
      toast('Drawing width and height must be positive numbers.', 'error');
      return;
    }
    const geometry = { points };

    try {
      const entity = await api.gardens.design.entities.create(activeId, {
        designLayerId: $mapViewStore.activeLayerId,
        entityType: 'polygon',
        label: importDrawingLabel.trim() || 'Imported drawing footprint',
        geometry,
        style: {
          fill: '#8f9f7a',
          stroke: '#4f6840',
          strokeWidth: 2,
          opacity: 0.35,
        },
        properties: {
          importSource: 'photo-drawing',
          width: widthInput,
          height: heightInput,
          unit: importDrawingUnit,
          ...spatialContextProperties(),
        },
      });

      gardenStore.addEntity(entity);
      mapViewStore.update((state) => ({
        ...state,
        selectedDesignEntityId: entity.id,
      }));
      void refreshDesignAnalysis();
      if (importWizardOpen) wizardGoTo(4);
      toast('Measured drawing footprint imported to layer.', 'success');
    } catch (err: unknown) {
      toast(`Footprint import failed: ${(err as Error).message}`, 'error');
    }
  }

  async function applySelectedTemplate(replaceExisting: boolean) {
    if (!activeId || !selectedTemplateKey) return;

    templateApplyBusy = true;
    try {
      const result = await api.gardens.design.templates.apply(activeId, selectedTemplateKey, { replaceExisting });
      if (replaceExisting) {
        gardenStore.setDesignLayers(result.layers);
        gardenStore.setDesignEntities(result.entities);
      } else {
        result.layers.forEach((layer) => gardenStore.addLayer(layer));
        result.entities.forEach((entity) => gardenStore.addEntity(entity));
      }

      if (result.layers.length > 0) {
        mapViewStore.update((state) => ({
          ...state,
          activeLayerId: result.layers[0].id,
          selectedDesignEntityId: result.entities[0]?.id ?? state.selectedDesignEntityId,
          drawingTool: 'select',
        }));
      }

      void refreshDesignAnalysis();

      toast(`Template applied: ${result.appliedTemplateKey}`, 'success');
    } catch (err: unknown) {
      toast(`Template apply failed: ${(err as Error).message}`, 'error');
    } finally {
      templateApplyBusy = false;
    }
  }

  const objectLibrary = [
    { id: 'shed', label: 'Shed', entityType: 'polygon' as const, fill: '#9b836f', stroke: '#5f4e41' },
    { id: 'compost', label: 'Compost', entityType: 'circle' as const, fill: '#8f7d53', stroke: '#5a4f33' },
    { id: 'path-curve', label: 'Path Curve', entityType: 'curve' as const, fill: 'none', stroke: '#6f8168' },
    { id: 'fence-run', label: 'Fence Run', entityType: 'polyline' as const, fill: 'none', stroke: '#7b6a58' },
  ];

  async function addLibraryObject(objectId: string) {
    if (!activeId || !$mapViewStore.activeLayerId || !$gardenStore.garden) return;

    const object = objectLibrary.find((item) => item.id === objectId);
    if (!object) return;

    const row = Math.floor($gardenStore.garden.gridRows / 2);
    const col = Math.floor($gardenStore.garden.gridCols / 2);
    const tool = object.entityType === 'polygon'
      ? 'polygon'
      : object.entityType === 'circle'
        ? 'circle'
        : object.entityType === 'curve'
          ? 'curve'
          : 'polyline';

    const draft = buildDesignEntityDraft(tool, { row, col }, $gardenStore.garden.cellSizePx, {
      enabled: $mapViewStore.snapEnabled,
      grid: $mapViewStore.snapToGrid,
      edge: $mapViewStore.snapToEdge,
      center: $mapViewStore.snapToCenter,
      intersection: $mapViewStore.snapToIntersection,
    });

    try {
      const entity = await api.gardens.design.entities.create(activeId, {
        designLayerId: $mapViewStore.activeLayerId,
        entityType: object.entityType,
        label: object.label,
        geometry: draft.geometry,
        style: {
          ...draft.style,
          fill: object.fill,
          stroke: object.stroke,
        },
        properties: {
          ...draft.properties,
          libraryObject: object.id,
          ...spatialContextProperties(),
        },
      });

      gardenStore.addEntity(entity);
      mapViewStore.update((state) => ({ ...state, selectedDesignEntityId: entity.id, drawingTool: 'select' }));
      void refreshDesignAnalysis();
      toast(`Added ${object.label}`, 'success');
    } catch (err: unknown) {
      toast(`Failed to add object: ${(err as Error).message}`, 'error');
    }
  }

  onMount(async () => {
    if (!$plantStore.loaded) {
      const ps = await api.plants.list();
      plantStore.set({ plants: ps, loaded: true });
    }
    plants = $plantStore.plants;
  });

  // ── Painting logic ─────────────────────────────────────────────────────────

  function onCellClick(e: CustomEvent<{ row: number; col: number; x: number; y: number; cell: GardenCell | undefined }>) {
    const { row, col, x, y } = e.detail;
    maybeCaptureCalibrationPoint(row, col, x, y);
    mapViewStore.update(s => ({ ...s, selectedCellId: `${row}-${col}` }));

    if ($mapViewStore.mode === 'design-studio' && $mapViewStore.drawingTool !== 'select') {
      void createDesignEntityFromCell($mapViewStore.drawingTool, row, col);
    }
  }

  function onDesignEntityClick(e: CustomEvent<{ entityId: number }>) {
    mapViewStore.update((state) => ({
      ...state,
      selectedDesignEntityId: e.detail.entityId,
      drawingTool: 'select',
    }));
  }

  async function onDesignEntityChange(e: CustomEvent<{ entityId: number; geometry: Record<string, unknown> }>) {
    const entity = $gardenStore.designEntities.find((item) => item.id === e.detail.entityId);
    if (!entity || !activeId) return;

    gardenStore.updateEntity(entity.id, { geometry: e.detail.geometry as any });

    try {
      const updated = await api.gardens.design.entities.update(activeId, entity.id, { geometry: e.detail.geometry });
      gardenStore.updateEntity(entity.id, updated);
      void refreshDesignAnalysis();
    } catch (err: unknown) {
      toast(`Failed to save geometry: ${(err as Error).message}`, 'error');
    }
  }

  function focusFindingEntity(entityId: number | null) {
    if (!entityId) return;
    const entity = $gardenStore.designEntities.find((item) => item.id === entityId);
    if (!entity) return;

    mapViewStore.update((state) => ({
      ...state,
      activeLayerId: entity.designLayerId,
      selectedDesignEntityId: entity.id,
      drawingTool: 'select',
    }));
  }

  function onCellPaint(e: CustomEvent<{ row: number; col: number; cell: GardenCell | undefined }>) {
    if ($mapViewStore.mode === 'design-studio') return;
    const { row, col } = e.detail;
    const patch = applyBrushPatch($brushStore);
    if (Object.keys(patch).length === 0) return;

    // Optimistic update
    gardenStore.updateCell(row, col, patch);

    paintQueue.queuePatch(row, col, patch);
  }

  async function onInspectorChange(e: CustomEvent<{ row: number; col: number; patch: Partial<GardenCell> }>) {
    const { row, col, patch } = e.detail;
    gardenStore.updateCell(row, col, patch);
    if (!activeId) return;
    try {
      await api.gardens.cells.update(activeId, row, col, patch);
    } catch (err: unknown) {
      toast(`Save failed: ${(err as Error).message}`, 'error');
    }
  }

  // ── Grid resize ────────────────────────────────────────────────────────────
  let resizeRows: number = 12;
  let resizeCols: number = 16;
  $: if ($gardenStore.garden) {
    resizeRows = $gardenStore.garden.gridRows;
    resizeCols = $gardenStore.garden.gridCols;
    // HOMESTEAD-302: restore this garden's scale-mode/viewport snapshot.
    mapViewStore.setActiveGarden($gardenStore.garden.id);
  }

  async function doResize() {
    if (!activeId) return;
    try {
      await api.gardens.resize(activeId, resizeRows, resizeCols);
      await loadGarden(activeId);
      toast('Grid resized', 'success');
    } catch (e: unknown) {
      toast(`Resize failed: ${(e as Error).message}`, 'error');
    }
  }

  // ── Season archive ─────────────────────────────────────────────────────────
  let archiveYear = String(new Date().getFullYear());
  async function archiveSeason() {
    if (!activeId || !confirm(`Archive ${archiveYear} season? Crop families will move to rotation history.`)) return;
    const result = await api.gardens.archiveSeason(activeId, archiveYear);
    toast(`Archived ${result.archived} cells to rotation history`, 'success');
    await loadGarden(activeId);
  }

  // ── Satellite view ─────────────────────────────────────────────────────────
  let showSatellite = false;
  let importingBoundary = false;
  let alignOriginLat = '';
  let alignOriginLng = '';
  let alignMetersPerCell = '';
  let alignRotationDeg = '0';
  let alignSourceKey = '';

  $: {
    const g = $gardenStore.garden;
    if (g) {
      const key = `${g.id}|${g.geoOriginLat ?? ''}|${g.geoOriginLng ?? ''}|${g.geoMetersPerCell ?? ''}|${g.geoRotationDeg ?? 0}`;
      if (key !== alignSourceKey) {
        alignSourceKey = key;
        alignOriginLat = g.geoOriginLat == null ? '' : String(g.geoOriginLat);
        alignOriginLng = g.geoOriginLng == null ? '' : String(g.geoOriginLng);
        alignMetersPerCell = g.geoMetersPerCell == null ? '' : String(g.geoMetersPerCell);
        alignRotationDeg = String(g.geoRotationDeg ?? 0);
      }
    }
  }

  function onSuggestGrid(e: CustomEvent<{ rows: number; cols: number; areaFt: number }>) {
    resizeRows = e.detail.rows;
    resizeCols = e.detail.cols;
    showSatellite = false;
    toast(`Grid set to ${e.detail.cols}×${e.detail.rows} from lot outline (${e.detail.areaFt.toLocaleString()} ft²)`, 'success');
  }

  async function onSaveBoundary(e: CustomEvent<{ boundaryGeoJson: string; areaFt: number; areaAcres: number; points: number }>) {
    if (!activeId) return;
    try {
      await api.gardens.update(activeId, { boundaryGeoJson: e.detail.boundaryGeoJson });
      if ($gardenStore.garden) {
        gardenStore.setGarden({ ...$gardenStore.garden, boundaryGeoJson: e.detail.boundaryGeoJson });
      }

      if (e.detail.boundaryGeoJson) {
        toast(`Saved lot boundary (${e.detail.points} points, ${e.detail.areaFt.toLocaleString()} ft²).`, 'success');
      } else {
        toast('Saved boundary removed.', 'success');
      }
    } catch (err: unknown) {
      toast(`Failed to save lot boundary: ${(err as Error).message}`, 'error');
    }
  }

  async function onAutoAlignGrid(e: CustomEvent<{
    rows: number;
    cols: number;
    geoOriginLat: number;
    geoOriginLng: number;
    geoMetersPerCell: number;
    geoRotationDeg: number;
    areaFt: number;
  }>) {
    if (!activeId) return;
    const payload = e.detail;

    try {
      if ($gardenStore.garden && ($gardenStore.garden.gridRows !== payload.rows || $gardenStore.garden.gridCols !== payload.cols)) {
        await api.gardens.resize(activeId, payload.rows, payload.cols);
      }

      const updated = await api.gardens.update(activeId, {
        geoOriginLat: payload.geoOriginLat,
        geoOriginLng: payload.geoOriginLng,
        geoMetersPerCell: payload.geoMetersPerCell,
        geoRotationDeg: payload.geoRotationDeg,
      });

      gardenStore.setGarden(updated);
      resizeRows = payload.rows;
      resizeCols = payload.cols;
      toast(`Grid auto-aligned (${payload.cols}×${payload.rows}, ${payload.geoMetersPerCell} m/cell).`, 'success');
    } catch (err: unknown) {
      toast(`Auto-align failed: ${(err as Error).message}`, 'error');
    }
  }

  function normalizeGeometryToBoundaryGeoJson(geometry: unknown): string | null {
    if (!geometry || typeof geometry !== 'object') return null;
    const g = geometry as { type?: string; coordinates?: unknown };
    if (!g.type || !g.coordinates) return null;

    if (g.type === 'Polygon' && Array.isArray(g.coordinates) && Array.isArray(g.coordinates[0])) {
      return JSON.stringify({ type: 'Polygon', coordinates: [g.coordinates[0]] });
    }

    if (g.type === 'MultiPolygon' && Array.isArray(g.coordinates) && Array.isArray(g.coordinates[0]) && Array.isArray(g.coordinates[0][0])) {
      return JSON.stringify({ type: 'Polygon', coordinates: [g.coordinates[0][0]] });
    }

    return null;
  }

  async function importBoundaryFromLocation() {
    const garden = $gardenStore.garden;
    if (!activeId || !garden?.locationName?.trim()) {
      toast('Set a garden location name in Settings first.', 'error');
      return;
    }

    importingBoundary = true;
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(garden.locationName)}&format=geojson&polygon_geojson=1&limit=1`;
      const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
      if (!res.ok) throw new Error(`Lookup failed (${res.status})`);

      const data = await res.json() as { features?: Array<{ geometry?: unknown }> };
      const geo = data.features?.[0]?.geometry;
      const boundaryGeoJson = normalizeGeometryToBoundaryGeoJson(geo);
      if (!boundaryGeoJson) {
        throw new Error('No polygon geometry returned for this location');
      }

      const updated = await api.gardens.update(activeId, { boundaryGeoJson });
      gardenStore.setGarden(updated);
      toast('Boundary imported from geocoder geometry.', 'success');
    } catch (err: unknown) {
      toast(`Boundary import failed: ${(err as Error).message}`, 'error');
    } finally {
      importingBoundary = false;
    }
  }

  async function saveManualAlignment() {
    if (!activeId) return;

    const geoOriginLat = alignOriginLat === '' ? null : Number(alignOriginLat);
    const geoOriginLng = alignOriginLng === '' ? null : Number(alignOriginLng);
    const geoMetersPerCell = alignMetersPerCell === '' ? null : Number(alignMetersPerCell);
    const geoRotationDeg = alignRotationDeg === '' ? 0 : Number(alignRotationDeg);

    if (
      (geoOriginLat !== null && Number.isNaN(geoOriginLat)) ||
      (geoOriginLng !== null && Number.isNaN(geoOriginLng)) ||
      (geoMetersPerCell !== null && (Number.isNaN(geoMetersPerCell) || geoMetersPerCell <= 0)) ||
      Number.isNaN(geoRotationDeg)
    ) {
      toast('Alignment values are invalid.', 'error');
      return;
    }

    try {
      const updated = await api.gardens.update(activeId, {
        geoOriginLat,
        geoOriginLng,
        geoMetersPerCell,
        geoRotationDeg,
      });
      gardenStore.setGarden(updated);
      toast('Geo alignment saved.', 'success');
    } catch (err: unknown) {
      toast(`Failed to save alignment: ${(err as Error).message}`, 'error');
    }
  }

  function clampZoom(value: number) {
    return Math.max(0.35, Math.min(3.5, value));
  }

  function setViewportZoom(nextZoom: number) {
    mapViewStore.update((state) => ({
      ...state,
      viewportZoom: clampZoom(nextZoom),
    }));
  }

  function zoomViewportBy(delta: number) {
    setViewportZoom($mapViewStore.viewportZoom + delta);
  }

  function panViewport(dx: number, dy: number) {
    mapViewStore.update((state) => ({
      ...state,
      viewportPanX: state.viewportPanX + dx,
      viewportPanY: state.viewportPanY + dy,
    }));
  }

  function resetViewport() {
    mapViewStore.update((state) => ({
      ...state,
      viewportZoom: 1,
      viewportPanX: 0,
      viewportPanY: 0,
    }));
  }

  function onViewportWheel(event: WheelEvent) {
    if (!event.ctrlKey) return;
    event.preventDefault();
    const delta = event.deltaY < 0 ? 0.08 : -0.08;
    zoomViewportBy(delta);
  }

  // ── Export ─────────────────────────────────────────────────────────────────
  async function exportJSON() {
    const garden = $gardenStore.garden;
    if (!garden) return;
    const data = {
      garden,
      cells: $gardenStore.cells,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${garden.name.replace(/\s+/g, '-').toLowerCase()}-${archiveYear}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const tools: Array<{ id: BrushTool; icon: string; label: string }> = [
    { id: 'terrain',    icon: '⊞',  label: 'Brushes' },
    { id: 'sun',        icon: '☀',  label: 'Sun'     },
    { id: 'crop',       icon: '↺',  label: 'Crop'    },
    { id: 'elevation',  icon: '↑',  label: 'Slope'   },
    { id: 'shape',      icon: '~',  label: 'Shape'   },
    { id: 'irrigation', icon: '💧', label: 'Water'   },
    { id: 'erase',      icon: '⌫',  label: 'Erase'   },
  ];

  const layers = [
    { id: 'terrain',   label: 'Terrain'   },
    { id: 'sun',       label: 'Sun'       },
    { id: 'irrigation',label: 'Water'     },
    { id: 'rotation',  label: 'Rotation'  },
    { id: 'slope',     label: 'Slope'     },
  ] as const;

  const snapSummary = () => {
    if (!$mapViewStore.snapEnabled) return 'Snapping off';
    const activeSnaps = [
      $mapViewStore.snapToGrid && 'grid',
      $mapViewStore.snapToEdge && 'edge',
      $mapViewStore.snapToCenter && 'center',
      $mapViewStore.snapToIntersection && 'intersection',
    ].filter(Boolean) as string[];
    return activeSnaps.length > 0 ? `Snap: ${activeSnaps.join(', ')}` : 'Snapping on';
  };

  const safeFixed = (value: unknown, digits: number, fallback = '0.00') => {
    if (typeof value === 'number' && Number.isFinite(value)) return value.toFixed(digits);
    return fallback;
  };

  $: activeDesignLayer = $mapViewStore.activeLayerId == null
    ? null
    : $gardenStore.designLayers.find((layer) => layer.id === $mapViewStore.activeLayerId) ?? null;

  $: filteredFindings = filterFindings(designValidation?.findings, {
    high: analysisShowHigh,
    medium: analysisShowMedium,
    low: analysisShowLow,
  });
</script>

<svelte:window on:keydown={onDrawingKeyDown} />

<div class="map-view">
  <!-- ── Left: brush panel or design studio panel ─────────────────────────────────────────────── -->
  <aside class="brush-panel">
    <!-- ── Mode switcher ──────────────────────────────────────────────────── -->
    <div class="panel-section">
      <div class="mode-switcher">
        <button
          class="mode-btn"
          class:is-active={$mapViewStore.mode === 'quick-paint'}
          role="tab"
          aria-selected={$mapViewStore.mode === 'quick-paint'}
          on:click={() => mapViewStore.update(s => ({ ...s, mode: 'quick-paint' }))}
        >🎨 Paint</button>
        <button
          class="mode-btn"
          class:is-active={$mapViewStore.mode === 'design-studio'}
          role="tab"
          aria-selected={$mapViewStore.mode === 'design-studio'}
          on:click={() => mapViewStore.update(s => ({ ...s, mode: 'design-studio' }))}
        >📐 Design</button>
      </div>
    </div>

    {#if $mapViewStore.mode === 'design-studio'}
      <div class="panel-section">
        <div class="panel-heading">Drawing tools</div>
        <div class="tool-grid">
          <button
            class="tool-btn"
            class:is-active={$mapViewStore.drawingTool === 'select'}
            aria-pressed={$mapViewStore.drawingTool === 'select'}
            on:click={() => mapViewStore.update(s => ({ ...s, drawingTool: 'select' }))}
          >
            <span>✦</span>
            <span class="tool-label">Select</span>
          </button>
          {#each DESIGN_TOOL_OPTIONS as tool}
            <button
              class="tool-btn"
              class:is-active={$mapViewStore.drawingTool === tool.id}
              aria-pressed={$mapViewStore.drawingTool === tool.id}
              title={`${tool.label} (${tool.shortcut})`}
              on:click={() => mapViewStore.update(s => ({ ...s, drawingTool: tool.id }))}
            >
              <span>{tool.icon}</span>
              <span class="tool-label">{tool.label}</span>
            </button>
          {/each}
        </div>
        <p class="help-text">Hotkeys: 0 select, 1 polygon, 2 polyline, 3 curve, 4 circle, X toggles snapping.</p>
        <p class="help-text">{snapSummary()}</p>
      </div>

      <!-- ── Design Studio Mode: Layer panel ────────────────────────────── -->
      <div class="panel-section">
        <div class="panel-heading">Design layers</div>
        <button class="btn btn-ghost btn-sm" on:click={createNewLayer}>+ Add layer</button>
        <div class="layer-list">
          {#each $gardenStore.designLayers as layer (layer.id)}
            <div class="layer-item" class:is-active={$mapViewStore.activeLayerId === layer.id}>
              <button
                class="layer-select"
                on:click={() => mapViewStore.update(s => ({ ...s, activeLayerId: layer.id }))}
              >
                {layer.name}
              </button>
              <label class="toggle-compact" title="Visibility">
                <input type="checkbox"
                  checked={layer.isVisible}
                  on:change={e => {
                    if (activeId) {
                      api.gardens.design.layers.update(activeId, layer.id, { isVisible: (e.target as HTMLInputElement).checked });
                      gardenStore.updateLayer(layer.id, { isVisible: (e.target as HTMLInputElement).checked });
                    }
                  }}
                />
                <span class="toggle-icon">{layer.isVisible ? '👁' : '🙈'}</span>
              </label>
              <button
                class="btn-delete"
                on:click={() => deleteLayer(layer.id)}
                title="Delete layer"
              >×</button>
            </div>
          {/each}
        </div>
      </div>

      <div class="panel-section">
        <div class="panel-heading">Template picker</div>
        {#if designTemplates.length > 0}
          <label class="input-group">
            Starter scene
            <select bind:value={selectedTemplateKey}>
              {#each designTemplates as template}
                <option value={template.key}>{template.name}</option>
              {/each}
            </select>
          </label>
          {@const selectedTemplate = designTemplates.find((template) => template.key === selectedTemplateKey)}
          {#if selectedTemplate}
            <p class="help-text">{selectedTemplate.description}</p>
          {/if}
          <button class="btn btn-ghost btn-sm" disabled={templateApplyBusy} on:click={() => applySelectedTemplate(false)}>
            {templateApplyBusy ? 'Applying...' : 'Apply template (append)'}
          </button>
          <button class="btn btn-danger btn-sm" disabled={templateApplyBusy} on:click={() => applySelectedTemplate(true)}>
            {templateApplyBusy ? 'Applying...' : 'Apply template (replace)'}
          </button>
        {:else}
          <p class="help-text">No templates available.</p>
        {/if}
      </div>

      <div class="panel-section">
        <div class="panel-heading">Object library dock</div>
        <p class="help-text">Drop starter objects into the active layer at map center.</p>
        <div class="tool-grid">
          {#each objectLibrary as object}
            <button class="tool-btn" on:click={() => addLibraryObject(object.id)}>
              <span>◈</span>
              <span class="tool-label">{object.label}</span>
            </button>
          {/each}
        </div>
      </div>

      <div class="panel-section">
        <div class="panel-heading">Layer background</div>
        {#if activeDesignLayer}
          <label class="input-group">
            Import image
            <input type="file" accept="image/*" disabled={backgroundUploadBusy} on:change={onBackgroundFilePicked} />
          </label>
          <label class="input-group">
            Image URL or data URL
            <input
              type="text"
              value={activeDesignLayer.backgroundImageUrl ?? ''}
              placeholder="https://... or data:image/..."
              on:change={(e) => updateActiveLayerBackground({ backgroundImageUrl: (e.target as HTMLInputElement).value.trim() || null })}
            />
          </label>
          <label class="input-group">
            Opacity
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={activeDesignLayer.backgroundOpacity ?? 0.6}
              on:change={(e) => updateActiveLayerBackground({ backgroundOpacity: Number((e.target as HTMLInputElement).value) })}
            />
          </label>
          <label class="input-group">
            Offset X (px)
            <input
              type="number"
              step="1"
              value={activeDesignLayer.backgroundOffsetX ?? 0}
              on:change={(e) => updateActiveLayerBackground({ backgroundOffsetX: Number((e.target as HTMLInputElement).value) })}
            />
          </label>
          <label class="input-group">
            Offset Y (px)
            <input
              type="number"
              step="1"
              value={activeDesignLayer.backgroundOffsetY ?? 0}
              on:change={(e) => updateActiveLayerBackground({ backgroundOffsetY: Number((e.target as HTMLInputElement).value) })}
            />
          </label>
          <label class="input-group">
            Scale X
            <input
              type="number"
              min="0.1"
              step="0.05"
              value={activeDesignLayer.backgroundScaleX ?? 1}
              on:change={(e) => updateActiveLayerBackground({ backgroundScaleX: Number((e.target as HTMLInputElement).value) })}
            />
          </label>
          <label class="input-group">
            Scale Y
            <input
              type="number"
              min="0.1"
              step="0.05"
              value={activeDesignLayer.backgroundScaleY ?? 1}
              on:change={(e) => updateActiveLayerBackground({ backgroundScaleY: Number((e.target as HTMLInputElement).value) })}
            />
          </label>
          <label class="input-group">
            Rotation (deg)
            <input
              type="number"
              step="0.1"
              value={activeDesignLayer.backgroundRotationDeg ?? 0}
              on:change={(e) => updateActiveLayerBackground({ backgroundRotationDeg: Number((e.target as HTMLInputElement).value) })}
            />
          </label>

          <div class="subpanel wizard-shell">
            <div class="panel-subheading">Guided import wizard</div>
            <label class="toggle-compact">
              <input type="checkbox" bind:checked={importWizardOpen} />
              <span class="toggle-icon">{importWizardOpen ? '🧭' : '🧭'}</span>
              <span>{importWizardOpen ? 'Wizard enabled' : 'Enable wizard'}</span>
            </label>
            {#if importWizardOpen}
              <div class="wizard-steps">
                {#each [1, 2, 3, 4] as step}
                  <button class="wizard-step" class:is-active={importWizardStep === step} on:click={() => wizardGoTo(step)}>
                    Step {step}
                  </button>
                {/each}
              </div>
              <p class="help-text">
                {#if importWizardStep === 1}
                  Step 1: Import image and set initial placement.
                {:else if importWizardStep === 2}
                  Step 2: Pick and drag calibration markers, then apply scale.
                {:else if importWizardStep === 3}
                  Step 3: Auto-rotate heading and fine tune translation.
                {:else}
                  Step 4: Import measured footprint into the active layer.
                {/if}
              </p>
              <div class="inline-actions">
                <button class="btn btn-ghost btn-sm" on:click={wizardBack} disabled={importWizardStep === 1}>Back</button>
                <button class="btn btn-ghost btn-sm" on:click={wizardNext} disabled={importWizardStep === 4}>Next</button>
              </div>
            {/if}
          </div>
          <div class="subpanel" class:is-muted={importWizardOpen && importWizardStep !== 3}>
            <div class="panel-subheading">Translate image</div>
            <label class="input-group">
              Nudge step (px)
              <input type="number" min="1" step="1" bind:value={backgroundNudgeStep} />
            </label>
            <div class="nudge-grid" role="group" aria-label="Background translation controls">
              <button class="btn btn-ghost btn-sm" on:click={() => nudgeBackground(0, -Number(backgroundNudgeStep || '10'))}>Up</button>
              <button class="btn btn-ghost btn-sm" on:click={() => nudgeBackground(0, Number(backgroundNudgeStep || '10'))}>Down</button>
              <button class="btn btn-ghost btn-sm" on:click={() => nudgeBackground(-Number(backgroundNudgeStep || '10'), 0)}>Left</button>
              <button class="btn btn-ghost btn-sm" on:click={() => nudgeBackground(Number(backgroundNudgeStep || '10'), 0)}>Right</button>
            </div>
          </div>
          <div class="subpanel" class:is-muted={importWizardOpen && importWizardStep !== 2}>
            <div class="panel-subheading">Calibrate from known distance</div>
            <p class="help-text">Enter a real distance and the matching pixel span on the imported image.</p>
            <label class="input-group">
              Known distance
              <input type="number" min="0.01" step="0.01" bind:value={backgroundReferenceDistance} />
            </label>
            <label class="input-group">
              Unit
              <select bind:value={backgroundReferenceUnit}>
                <option value="ft">Feet</option>
                <option value="m">Meters</option>
              </select>
            </label>
            <label class="input-group">
              Measured image pixels
              <input type="number" min="1" step="1" bind:value={backgroundReferencePixels} />
            </label>
            <div class="inline-actions">
              <button class="btn btn-ghost btn-sm" on:click={armCalibrationCapture}>
                {calibrationCaptureArmed ? 'Capturing...' : 'Pick 2 points on map'}
              </button>
              <button class="btn btn-ghost btn-sm" on:click={clearCalibrationPoints}>Clear picks</button>
            </div>
            <label class="toggle-compact">
              <input type="checkbox" bind:checked={calibrationSnapToEntities} />
              <span class="toggle-icon">📍</span>
              <span>Snap marker drag to entity vertices and edges</span>
            </label>
            {#if calibrationPointA || calibrationPointB}
              <p class="help-text">
                A: {calibrationPointA ? `${calibrationPointA.row + 1}, ${calibrationPointA.col + 1} @ ${Math.round(calibrationPointA.x)}, ${Math.round(calibrationPointA.y)}` : '-'} |
                B: {calibrationPointB ? `${calibrationPointB.row + 1}, ${calibrationPointB.col + 1} @ ${Math.round(calibrationPointB.x)}, ${Math.round(calibrationPointB.y)}` : '-'}
              </p>
            {/if}
            {#if calibrationDistancePx != null}
              <p class="help-text">Live distance: {calibrationDistancePx.toFixed(1)} px</p>
            {/if}
            <label class="toggle-compact">
              <input type="checkbox" bind:checked={backgroundLockAspect} />
              <span class="toggle-icon">{backgroundLockAspect ? '🔒' : '🔓'}</span>
              <span>Lock X/Y aspect</span>
            </label>
            <button class="btn btn-ghost btn-sm" on:click={calibrateBackgroundFromReference}>Apply calibration</button>
          </div>
          <div class="subpanel" class:is-muted={importWizardOpen && importWizardStep !== 3}>
            <div class="panel-subheading">Heading auto-rotation</div>
            <p class="help-text">Uses calibration points A and B to align the image heading automatically.</p>
            <label class="input-group">
              Target alignment
              <select bind:value={headingTarget}>
                <option value="horizontal">Align AB to horizontal axis</option>
                <option value="vertical">Align AB to vertical axis</option>
              </select>
            </label>
            <button class="btn btn-ghost btn-sm" on:click={autoRotateBackgroundFromHeading}>Auto-rotate from AB heading</button>
          </div>
          <div class="subpanel" class:is-muted={importWizardOpen && importWizardStep !== 4}>
            <div class="panel-subheading">Import measured drawing</div>
            <p class="help-text">Create a scaled polygon from drawing dimensions and import it to this layer.</p>
            <label class="input-group">
              Label
              <input type="text" bind:value={importDrawingLabel} />
            </label>
            <label class="input-group">
              Width
              <input type="number" min="0.01" step="0.01" bind:value={importDrawingWidth} />
            </label>
            <label class="input-group">
              Height
              <input type="number" min="0.01" step="0.01" bind:value={importDrawingHeight} />
            </label>
            <label class="input-group">
              Unit
              <select bind:value={importDrawingUnit}>
                <option value="ft">Feet</option>
                <option value="m">Meters</option>
              </select>
            </label>
            <button class="btn btn-ghost btn-sm" on:click={importMeasuredDrawingFootprint}>Import measured footprint</button>
          </div>
          <button
            class="btn btn-ghost btn-sm"
            on:click={() => updateActiveLayerBackground({
              backgroundImageUrl: null,
              backgroundOpacity: 0.6,
              backgroundOffsetX: 0,
              backgroundOffsetY: 0,
              backgroundScaleX: 1,
              backgroundScaleY: 1,
              backgroundRotationDeg: 0,
            })}
          >
            Clear background
          </button>
        {:else}
          <p class="help-text">Select a design layer to import and calibrate a background image.</p>
        {/if}
      </div>

      <div class="panel-section">
        <div class="panel-heading">Entities on layer</div>
        {#if $mapViewStore.activeLayerId}
          {#if $gardenStore.designEntities.filter(e => e.designLayerId === $mapViewStore.activeLayerId).length > 0}
            <div class="entity-list">
              {#each $gardenStore.designEntities.filter(e => e.designLayerId === $mapViewStore.activeLayerId) as entity (entity.id)}
                <button
                  class="entity-item"
                  class:is-selected={$mapViewStore.selectedDesignEntityId === entity.id}
                  on:click={() => mapViewStore.update(s => ({ ...s, selectedDesignEntityId: entity.id }))}
                >
                  <span class="entity-type">{entity.entityType}</span>
                  <span class="entity-label">{entity.label || 'Unnamed'}</span>
                </button>
              {/each}
            </div>
          {:else}
            <p class="help-text">No entities on this layer yet.</p>
          {/if}
          <button class="btn btn-ghost btn-sm" on:click={() => createDesignEntityFromCell('polygon', 0, 0)}>+ Add sample polygon</button>
        {:else}
          <p class="help-text">Select a layer to manage entities.</p>
        {/if}
      </div>

      <div class="panel-section">
        <div class="panel-heading">Entity properties</div>
        {#if $mapViewStore.selectedDesignEntityId && $gardenStore.designEntities.find(e => e.id === $mapViewStore.selectedDesignEntityId)}
          {@const entity = $gardenStore.designEntities.find(e => e.id === $mapViewStore.selectedDesignEntityId)!}
          <label class="input-group">
            Label
            <input type="text"
              value={entity.label}
              on:change={e => updateSelectedEntity({ label: (e.target as HTMLInputElement).value })}
            />
          </label>
          <label class="input-group">
            Fill color
            <input type="color"
              value={entity.style?.fill || '#ff6b6b'}
              on:change={e => updateSelectedEntity({ style: { ...entity.style, fill: (e.target as HTMLInputElement).value } })}
            />
          </label>
          <label class="input-group">
            Opacity
            <input type="range" min="0" max="1" step="0.1"
              value={entity.style?.opacity || 0.7}
              on:change={e => updateSelectedEntity({ style: { ...entity.style, opacity: Number((e.target as HTMLInputElement).value) } })}
            />
          </label>
          <button class="btn btn-danger btn-sm" on:click={deleteSelectedEntity}>Delete entity</button>
          {#if $mapViewStore.showMeasurements && $gardenStore.garden}
            {@const m = measureEntity(entity)}
            {@const cellPx = $gardenStore.garden.cellSizePx ?? 40}
            <div class="entity-dimensions" data-testid="entity-dimensions">
              <div class="panel-subheading">Dimensions</div>
              {#if m.lengthWorld !== undefined}
                <p class="help-text">Length: {formatLength(m.lengthWorld, cellPx)}</p>
              {/if}
              {#if m.perimeterWorld !== undefined}
                <p class="help-text">Perimeter: {formatLength(m.perimeterWorld, cellPx)}</p>
              {/if}
              {#if m.areaWorld !== undefined}
                <p class="help-text">Area: {formatArea(m.areaWorld, cellPx)}</p>
              {/if}
              {#if m.lengthWorld === undefined && m.perimeterWorld === undefined && m.areaWorld === undefined}
                <p class="help-text">No measurable geometry for this entity type.</p>
              {/if}
            </div>
          {/if}
        {:else}
          <p class="help-text">Select an entity to edit properties.</p>
        {/if}
      </div>

      <div class="panel-section">
        <div class="panel-heading">Snap settings</div>
        <label class="toggle-row">
          <input type="checkbox"
            checked={$mapViewStore.snapEnabled}
            on:change={e => mapViewStore.update(s => ({ ...s, snapEnabled: (e.target as HTMLInputElement).checked }))}
          />
          Enable snapping
        </label>
        {#if $mapViewStore.snapEnabled}
          <label class="toggle-row">
            <input type="checkbox"
              checked={$mapViewStore.snapToGrid}
              on:change={e => mapViewStore.update(s => ({ ...s, snapToGrid: (e.target as HTMLInputElement).checked }))}
            />
            Grid
          </label>
          <label class="toggle-row">
            <input type="checkbox"
              checked={$mapViewStore.snapToEdge}
              on:change={e => mapViewStore.update(s => ({ ...s, snapToEdge: (e.target as HTMLInputElement).checked }))}
            />
            Edge
          </label>
          <label class="toggle-row">
            <input type="checkbox"
              checked={$mapViewStore.snapToCenter}
              on:change={e => mapViewStore.update(s => ({ ...s, snapToCenter: (e.target as HTMLInputElement).checked }))}
            />
            Center
          </label>
          <label class="toggle-row">
            <input type="checkbox"
              checked={$mapViewStore.snapToIntersection}
              on:change={e => mapViewStore.update(s => ({ ...s, snapToIntersection: (e.target as HTMLInputElement).checked }))}
            />
            Intersection
          </label>
        {/if}
      </div>

      <div class="panel-section">
        <div class="panel-heading">Design analysis</div>
        <label class="toggle-row">
          <input type="checkbox" bind:checked={analysisPanelOpen} />
          Show findings and estimates
        </label>
        {#if analysisPanelOpen}
          <button class="btn btn-ghost btn-sm" on:click={() => refreshDesignAnalysis()} disabled={analysisBusy}>
            {analysisBusy ? 'Analyzing...' : 'Refresh analysis'}
          </button>
          <label class="input-group">
            Cost per cell
            <input
              type="number"
              min="0"
              step="0.25"
              bind:value={analysisCostPerCell}
              on:change={() => refreshDesignAnalysis()}
            />
          </label>
          <label class="toggle-row">
            <input type="checkbox" bind:checked={analysisShowHigh} />
            High findings
          </label>
          <label class="toggle-row">
            <input type="checkbox" bind:checked={analysisShowMedium} />
            Medium findings
          </label>
          <label class="toggle-row">
            <input type="checkbox" bind:checked={analysisShowLow} />
            Low findings
          </label>

          {#if designValidation}
            <p class="help-text">
              Findings: {designValidation.summary.totalFindings}
              (H {designValidation.summary.high}, M {designValidation.summary.medium}, L {designValidation.summary.low})
            </p>
            {#if filteredFindings.length > 0}
              <div class="entity-list">
                {#each filteredFindings as finding (finding.id)}
                  <button class="entity-item" on:click={() => focusFindingEntity(finding.entityId)}>
                    <span class="entity-type">{finding.severity}</span>
                    <span class="entity-label">{finding.title}</span>
                  </button>
                  <p class="help-text">{finding.detail}</p>
                {/each}
              </div>
            {:else}
              <p class="help-text">No findings for selected severities.</p>
            {/if}
          {:else}
            <p class="help-text">Run analysis to generate design findings.</p>
          {/if}

          {#if designEstimate}
            <p class="help-text">
              Estimate: {designEstimate.summary.entityCount} entities,
              {safeFixed(designEstimate.summary.totalAreaCells, 2)} cells,
              ${safeFixed(designEstimate.summary.estimatedCost, 2)} total
            </p>
          {/if}
        {/if}
      </div>

      <div class="panel-section">
        <div class="panel-heading">Snapshots</div>
        <label class="input-group">
          Snapshot name
          <input
            type="text"
            data-testid="snapshot-name-input"
            placeholder="e.g. Before spring rework"
            bind:value={snapshotName}
          />
        </label>
        <button
          class="btn btn-ghost btn-sm"
          data-testid="snapshot-create"
          on:click={createSnapshot}
          disabled={snapshotBusy || !snapshotName.trim()}
        >
          {snapshotBusy ? 'Working...' : 'Save snapshot'}
        </button>
        {#if designSnapshots.length > 0}
          <div class="entity-list" data-testid="snapshot-list">
            {#each designSnapshots as snap (snap.id)}
              <div class="entity-item" data-testid="snapshot-row">
                <span class="entity-label">{snap.name}</span>
                <span class="entity-type">{snap.layerCount}L / {snap.entityCount}E</span>
                <button
                  class="btn btn-ghost btn-sm"
                  data-testid="snapshot-restore"
                  on:click={() => restoreSnapshot(snap.id)}
                  disabled={snapshotBusy}
                >
                  Restore
                </button>
              </div>
            {/each}
          </div>
        {:else}
          <p class="help-text">No snapshots yet. Save one to checkpoint this design.</p>
        {/if}
      </div>
    {:else}
      <!-- ── Quick Paint Mode: Classic brush panel ────────────────────────── -->
      <div class="panel-section">
        <div class="panel-heading">Tools</div>
        <div class="tool-grid">
          {#each tools as tool}
            <button
              class="tool-btn"
              class:is-active={$brushStore.tool === tool.id}
              title={tool.label}
              aria-pressed={$brushStore.tool === tool.id}
              on:click={() => brushStore.update(b => ({ ...b, tool: tool.id }))}
            >
              <span>{tool.icon}</span>
              <span class="tool-label">{tool.label}</span>
            </button>
          {/each}
        </div>
      </div>

    <!-- Terrain picker -->
    {#if $brushStore.tool === 'terrain'}
      <div class="panel-section">
        <div class="panel-heading">Brushes</div>
        <div class="terrain-grid">
          {#each Object.entries(TERRAIN_CONFIG) as [value, cfg]}
            <button
              class="terrain-swatch"
              class:is-active={$brushStore.terrainType === value}
              title={cfg.label}
              style="background:{cfg.color}; border-color:{cfg.borderColor}"
              on:click={() => brushStore.update(b => ({ ...b, terrainType: value as GardenCell['terrainType'] }))}
            >
              <span>{cfg.label}</span>
            </button>
          {/each}
        </div>
      </div>

    <!-- Sun picker -->
    {:else if $brushStore.tool === 'sun'}
      <div class="panel-section">
        <div class="panel-heading">Sun exposure</div>
        {#each [['full','Full sun','☀☀☀'],['partial','Partial','☀☁'],['shade','Shade','🌥']] as [v,l,icon]}
          <button
            class="option-btn"
            class:is-active={$brushStore.sunExposure === v}
            on:click={() => brushStore.update(b => ({ ...b, sunExposure: v as GardenCell['sunExposure'] }))}
          >{icon} {l}</button>
        {/each}
      </div>

    <!-- Crop family picker -->
    {:else if $brushStore.tool === 'crop'}
      <div class="panel-section">
        <div class="panel-heading">Crop family</div>
        {#each Object.entries(CROP_FAMILY_CONFIG) as [value, cfg]}
          {#if value}
            <button
              class="option-btn"
              class:is-active={$brushStore.cropFamily === value}
              on:click={() => brushStore.update(b => ({ ...b, cropFamily: value as typeof b.cropFamily }))}
            >
              <span class="family-dot" style="background:{cfg.color}"></span>
              {cfg.label}
            </button>
          {/if}
        {/each}
      </div>

    <!-- Elevation picker -->
    {:else if $brushStore.tool === 'elevation'}
      <div class="panel-section">
        <div class="panel-heading">Elevation level</div>
        <input type="range" min="0" max="4" step="1"
          value={$brushStore.elevation}
          on:input={e => brushStore.update(b => ({ ...b, elevation: parseInt((e.target as HTMLInputElement).value) }))}
        />
        <div class="range-val">Level {$brushStore.elevation}
          {#if $brushStore.elevation === 0}(flat){:else if $brushStore.elevation === 4}(steep){/if}
        </div>
        <p class="help-text">
          Slope cells show gradient hatching and contour lines when "Show contours" is enabled.
          Use slope direction in the cell inspector for NE/NW/SE/SW facing slopes.
        </p>
      </div>

    <!-- Shape variant picker -->
    {:else if $brushStore.tool === 'shape'}
      <div class="panel-section">
        <div class="panel-heading">Visual style</div>
        <p class="help-text">Override the organic border style of individual cells to create curves, blobs, or slope indicators.</p>
        {#each [
          ['default','Default'],
          ['rounded','Rounded (paths/lawn)'],
          ['organic','Organic blob'],
          ['slope-ne','Slope ↗'],
          ['slope-nw','Slope ↖'],
          ['slope-se','Slope ↘'],
          ['slope-sw','Slope ↙'],
          ['contour','Contour line'],
        ] as [v, l]}
          <button
            class="option-btn"
            class:is-active={$brushStore.shapeVariant === v}
            on:click={() => brushStore.update(b => ({ ...b, shapeVariant: v as typeof b.shapeVariant }))}
          >{l}</button>
        {/each}
      </div>

    <!-- Irrigation zone picker -->
    {:else if $brushStore.tool === 'irrigation'}
      <div class="panel-section">
        <div class="panel-heading">Irrigation zone</div>
        <button
          class="option-btn"
          class:is-active={$brushStore.irrigationZoneId === null}
          on:click={() => brushStore.update(b => ({ ...b, irrigationZoneId: null }))}
        >— Clear zone —</button>
        {#each irrigationZones as zone}
          <button
            class="option-btn"
            class:is-active={$brushStore.irrigationZoneId === zone.id}
            on:click={() => brushStore.update(b => ({ ...b, irrigationZoneId: zone.id }))}
          >{zone.name} ({zone.method})</button>
        {/each}
        {#if irrigationZones.length === 0}
          <p class="help-text">Create irrigation zones in the Irrigation module first.</p>
        {/if}
      </div>
    {/if}

    <!-- ── Layer switcher ──────────────────────────────────────────────── -->
    <div class="panel-section">
      <div class="panel-heading">View layer</div>
      {#each layers as lyr}
        <button
          class="option-btn"
          class:is-active={$mapViewStore.layer === lyr.id}
          on:click={() => mapViewStore.update(s => ({ ...s, layer: lyr.id }))}
        >{lyr.label}</button>
      {/each}
    </div>

    <!-- ── Overlays ────────────────────────────────────────────────────── -->
    <div class="panel-section">
      <div class="panel-heading">Overlays</div>
      {#each [
        ['showGrid','Grid lines'],
        ['showOrganic','Organic shapes'],
        ['showSlope','Slope shading'],
        ['showContours','Contour lines'],
        ['showSun','Sun dots'],
        ['showPlants','Crop dots'],
      ] as [key, label]}
        <label class="toggle-row">
          <input type="checkbox"
            checked={$mapViewStore[key as keyof typeof $mapViewStore] as boolean}
            on:change={e => mapViewStore.update(s => ({ ...s, [key]: (e.target as HTMLInputElement).checked }))}
          />
          {label}
        </label>
      {/each}

      <div class="panel-heading" style="margin-top:8px">Growth stage</div>
      <div class="stage-row">
        {#each ['seedling','midlife','mature'] as stage}
          <button
            class="stage-btn"
            class:is-active={$mapViewStore.growthStage === stage}
            on:click={() => mapViewStore.update(s => ({ ...s, growthStage: stage as typeof s.growthStage }))}
          >{stage}</button>
        {/each}
      </div>

      <div class="panel-heading" style="margin-top:12px">Style pack</div>
      <p class="help-text" style="margin:0 0 6px">Presentation only — switching never changes your garden data.</p>
      <div class="stage-row">
        <button
          class="stage-btn"
          class:is-active={$mapViewStore.stylePack === null}
          on:click={() => mapViewStore.update(s => ({ ...s, stylePack: null }))}
        >Classic</button>
        {#each STYLE_PACK_IDS as id}
          <button
            class="stage-btn"
            class:is-active={$mapViewStore.stylePack === id}
            title={STYLE_PACKS[id].description}
            on:click={() => mapViewStore.update(s => ({ ...s, stylePack: id }))}
          >{STYLE_PACKS[id].label}</button>
        {/each}
      </div>
    </div>

    <!-- ── Grid actions ───────────────────────────────────────────────── -->
    <div class="panel-section">
      <div class="panel-heading">Grid size</div>
      <div class="resize-row">
        <input type="number" min="1" max="60" bind:value={resizeCols} style="width:60px" />
        ×
        <input type="number" min="1" max="40" bind:value={resizeRows} style="width:60px" />
      </div>
      <button class="btn btn-ghost btn-sm" on:click={doResize}>Resize</button>
    </div>

    <div class="panel-section">
      <div class="panel-heading">Season</div>
      <input type="text" bind:value={archiveYear} placeholder="2025" style="width:80px" />
      <button class="btn btn-ghost btn-sm" on:click={archiveSeason}>Archive season</button>
      <button class="btn btn-ghost btn-sm" on:click={exportJSON}>Export JSON</button>
    </div>

    <!-- ── View switcher ──────────────────────────────────────────────── -->
    <div class="panel-section">
      <div class="panel-heading">View</div>
      <button
        class="option-btn"
        class:is-active={!showSatellite}
        on:click={() => showSatellite = false}
      >⊞ Grid map</button>
      <button
        class="option-btn"
        class:is-active={showSatellite}
        on:click={() => showSatellite = true}
      >🛰 Satellite / lot</button>
      {#if !showSatellite}
        <div class="subpanel">
          <div class="panel-subheading">Scale mode</div>
          <div class="scale-mode-grid">
            {#each ['homestead', 'parcel', 'zone', 'bed'] as mode}
              <button
                class="mode-btn"
                class:is-active={$mapViewStore.spatialScaleMode === mode}
                on:click={() => mapViewStore.update((state) => ({ ...state, spatialScaleMode: mode as typeof state.spatialScaleMode }))}
              >{mode}</button>
            {/each}
          </div>
          <div class="panel-subheading" style="margin-top:4px">Viewport</div>
          <label class="input-group">
            Zoom ({safeFixed($mapViewStore.viewportZoom, 2)}x)
            <input
              type="range"
              min="0.35"
              max="3.5"
              step="0.05"
              value={$mapViewStore.viewportZoom}
              on:input={(e) => setViewportZoom(Number((e.target as HTMLInputElement).value))}
            />
          </label>
          <div class="inline-actions">
            <button class="btn btn-ghost btn-sm" on:click={() => zoomViewportBy(-0.1)}>− Zoom</button>
            <button class="btn btn-ghost btn-sm" on:click={() => zoomViewportBy(0.1)}>+ Zoom</button>
            <button class="btn btn-ghost btn-sm" on:click={resetViewport}>Reset view</button>
          </div>
          <div class="nudge-grid" role="group" aria-label="Viewport pan controls">
            <button class="btn btn-ghost btn-sm" on:click={() => panViewport(0, -60)}>Pan up</button>
            <button class="btn btn-ghost btn-sm" on:click={() => panViewport(0, 60)}>Pan down</button>
            <button class="btn btn-ghost btn-sm" on:click={() => panViewport(-60, 0)}>Pan left</button>
            <button class="btn btn-ghost btn-sm" on:click={() => panViewport(60, 0)}>Pan right</button>
          </div>
          <p class="help-text">Tip: Hold Ctrl and use mouse wheel to zoom quickly.</p>
        </div>

        <div class="subpanel">
          <div class="panel-subheading">Spatial context</div>
          {#if selectedSpatialScope.type}
            <p class="help-text">
              Active: {selectedSpatialScope.type} · {selectedSpatialScope.name}
            </p>
            <div class="inline-actions">
              <button class="btn btn-ghost btn-sm" on:click={clearSpatialSelection}>Clear selection</button>
              <button
                class="btn btn-ghost btn-sm"
                on:click={() => mapViewStore.update((state) => ({
                  ...state,
                  spatialScaleMode: selectedSpatialScope.type === 'zone'
                    ? 'zone'
                    : selectedSpatialScope.type === 'parcel'
                      ? 'parcel'
                      : 'homestead',
                }))}
              >Match scale mode</button>
            </div>
          {:else}
            <p class="help-text">Click a homestead/parcel/zone overlay shape to scope new design entities and operations.</p>
          {/if}
        </div>
      {/if}
      {#if showSatellite}
        <button class="option-btn" on:click={importBoundaryFromLocation} disabled={importingBoundary}>
          {importingBoundary ? 'Importing…' : 'Import boundary from location'}
        </button>

        <div class="align-grid">
          <label>
            Origin lat
            <input type="number" step="0.000001" bind:value={alignOriginLat} />
          </label>
          <label>
            Origin lng
            <input type="number" step="0.000001" bind:value={alignOriginLng} />
          </label>
          <label>
            Meters per cell
            <input type="number" step="0.01" min="0.01" bind:value={alignMetersPerCell} />
          </label>
          <label>
            Rotation (deg)
            <input type="number" step="0.1" bind:value={alignRotationDeg} />
          </label>
          <button class="btn btn-ghost btn-sm" on:click={saveManualAlignment}>Save alignment</button>
        </div>
      {/if}
      {#if showSatellite && !$gardenStore.garden?.lat}
        <p class="help-text">Add an address in <a href="/settings" style="color:var(--accent)">Settings</a> to auto-locate.</p>
      {/if}
    </div>
    {/if}
  </aside>

  <!-- ── Center: garden grid / satellite ──────────────────────────────── -->
  <div class="map-canvas" role="main" aria-label="Garden map"
    style={$mapViewStore.stylePack && STYLE_PACKS[$mapViewStore.stylePack] ? `background:${STYLE_PACKS[$mapViewStore.stylePack].background}` : ''}>
    {#if $gardenStore.loading}
      <div class="loading-state">Loading garden…</div>
    {:else if !$gardenStore.garden}
      <div class="empty-state">
        <h2>No garden selected</h2>
        <p>Create a garden in <a href="/settings">Settings</a> to get started.</p>
      </div>
    {:else if showSatellite}
      <SatelliteView
        lat={$gardenStore.garden.lat ?? null}
        lng={$gardenStore.garden.lng ?? null}
        locationName={$gardenStore.garden.locationName ?? ''}
        boundaryGeoJson={$gardenStore.garden.boundaryGeoJson ?? ''}
        showGridOverlay={true}
        gridRows={$gardenStore.garden.gridRows}
        gridCols={$gardenStore.garden.gridCols}
        geoOriginLat={$gardenStore.garden.geoOriginLat ?? null}
        geoOriginLng={$gardenStore.garden.geoOriginLng ?? null}
        geoMetersPerCell={$gardenStore.garden.geoMetersPerCell ?? null}
        geoRotationDeg={$gardenStore.garden.geoRotationDeg ?? 0}
        on:suggestGrid={onSuggestGrid}
        on:saveBoundary={onSaveBoundary}
        on:autoAlignGrid={onAutoAlignGrid}
      />
    {:else}
      {#if $mapViewStore.mode === 'design-studio'}
        <div class="snap-toolbar" role="toolbar" aria-label="Snap settings">
          <button
            type="button"
            class="snap-chip"
            class:active={$mapViewStore.snapEnabled}
            aria-pressed={$mapViewStore.snapEnabled}
            on:click={() => mapViewStore.update(s => ({ ...s, snapEnabled: !s.snapEnabled }))}
          >Snap { $mapViewStore.snapEnabled ? 'on' : 'off' }</button>
          <button
            type="button"
            class="snap-chip"
            class:active={$mapViewStore.snapToGrid}
            aria-pressed={$mapViewStore.snapToGrid}
            on:click={() => mapViewStore.update(s => ({ ...s, snapToGrid: !s.snapToGrid }))}
          >Grid</button>
          <button
            type="button"
            class="snap-chip"
            class:active={$mapViewStore.snapToVertex}
            aria-pressed={$mapViewStore.snapToVertex}
            on:click={() => mapViewStore.update(s => ({ ...s, snapToVertex: !s.snapToVertex }))}
          >Vertices</button>
          <button
            type="button"
            class="snap-chip"
            class:active={$mapViewStore.snapToEdge}
            aria-pressed={$mapViewStore.snapToEdge}
            on:click={() => mapViewStore.update(s => ({ ...s, snapToEdge: !s.snapToEdge }))}
          >Edges</button>
          <button
            type="button"
            class="snap-chip"
            class:active={$mapViewStore.snapToCenter}
            aria-pressed={$mapViewStore.snapToCenter}
            on:click={() => mapViewStore.update(s => ({ ...s, snapToCenter: !s.snapToCenter }))}
          >Centers</button>
          <button
            type="button"
            class="snap-chip"
            class:active={$mapViewStore.showMeasurements}
            aria-pressed={$mapViewStore.showMeasurements}
            data-testid="measure-toggle"
            title="Measure overlay (M)"
            on:click={() => mapViewStore.toggleMeasurements()}
          >Measure</button>
          <div class="scale-nav" role="group" aria-label="Spatial scale">
            {#each (['bed','zone','parcel','homestead'] as ScaleMode[]) as mode}
              <button
                type="button"
                class="snap-chip scale-chip"
                class:active={$mapViewStore.spatialScaleMode === mode}
                aria-pressed={$mapViewStore.spatialScaleMode === mode}
                data-testid={`scale-${mode}`}
                on:click={() => navigateScale(mode)}
              >{mode}<span class="count-badge" data-testid={`count-${mode}`}>{scaleCount[mode]}</span></button>
            {/each}
            {#if $mapViewStore.spatialScaleMode === 'parcel'}
              <button
                type="button"
                class="snap-chip scale-chip accent"
                data-testid="new-parcel"
                on:click={() => (showParcelModal = true)}
              >+ parcel</button>
              {#if selectedSpatialScope.type === 'parcel' && selectedSpatialScope.id !== null}
                <button
                  type="button"
                  class="snap-chip scale-chip accent"
                  data-testid="new-zone"
                  on:click={() => (showZoneModal = true)}
                >+ zone</button>
              {/if}
            {/if}
          </div>
        </div>
      {/if}
      <div class="map-scroll">
        <div class="spatial-viewport" on:wheel={onViewportWheel}
        role="application"
        aria-label="Garden design canvas — drawing surface">
          <div
            class="spatial-content"
            style={`transform: translate(${$mapViewStore.viewportPanX}px, ${$mapViewStore.viewportPanY}px) scale(${$mapViewStore.viewportZoom});`}
          >
            <SpatialHost
              garden={$gardenStore.garden}
              parcels={spatialParcels}
              zones={spatialZones}
              showSpatialOverlay={Boolean(spatialHomestead)}
              spatialScaleMode={$mapViewStore.spatialScaleMode}
              selectedScope={{ type: selectedSpatialScope.type, id: selectedSpatialScope.id }}
              on:spatialselect={onSpatialSelect}
            >
              <Grid
                garden={$gardenStore.garden}
                cells={$gardenStore.cells}
                interactionMode={$mapViewStore.mode}
                designLayers={$gardenStore.designLayers}
                designEntities={$gardenStore.designEntities}
                selectedDesignEntityId={$mapViewStore.selectedDesignEntityId}
                snapEnabled={$mapViewStore.snapEnabled}
                snapToGrid={$mapViewStore.snapToGrid}
                snapToEdge={$mapViewStore.snapToEdge}
                snapToCenter={$mapViewStore.snapToCenter}
                snapToIntersection={$mapViewStore.snapToIntersection}
                selectedCellId={$mapViewStore.selectedCellId}
                layer={$mapViewStore.layer}
                growthStage={$mapViewStore.growthStage}
                showGrid={$mapViewStore.showGrid && isBedScale}
                showPlants={$mapViewStore.showPlants}
                showSun={$mapViewStore.showSun}
                showOrganic={$mapViewStore.showOrganic}
                showSlope={$mapViewStore.showSlope}
                showContours={$mapViewStore.showContours}
                showMeasurements={$mapViewStore.showMeasurements}
                stylePack={$mapViewStore.stylePack}
                showCalibrationOverlay={Boolean(activeDesignLayer && (importWizardOpen || calibrationCaptureArmed || calibrationMarkers.length > 0))}
                calibrationSnapToEntities={calibrationSnapToEntities}
                calibrationMarkers={calibrationMarkers}
                brush={$brushStore}
                on:cellclick={onCellClick}
                on:cellpaint={onCellPaint}
                on:designentityclick={onDesignEntityClick}
                on:designentitychange={onDesignEntityChange}
                on:calibrationpointchange={onCalibrationPointChange}
              />
              <DrawingPreview garden={$gardenStore.garden} />
              {#if $mapViewStore.mode === 'design-studio' && analysisPanelOpen}
                <AnalysisOverlay
                  garden={$gardenStore.garden}
                  findings={designValidation?.findings}
                  filter={{ high: analysisShowHigh, medium: analysisShowMedium, low: analysisShowLow }}
                />
              {/if}
            </SpatialHost>
            <ParcelCreateModal
              open={showParcelModal}
              boundaryGeoJson={parcelBoundaryGeoJson}
              saving={parcelSaving}
              on:cancel={() => (showParcelModal = false)}
              on:submit={onCreateParcelSubmit}
            />
            <ZoneCreateModal
              open={showZoneModal}
              parcelId={selectedSpatialScope.type === 'parcel' ? selectedSpatialScope.id : null}
              parcelName={selectedSpatialScope.name}
              boundaryGeoJson={zoneBoundaryGeoJson}
              saving={zoneSaving}
              on:cancel={() => (showZoneModal = false)}
              on:submit={onCreateZoneSubmit}
            />
          </div>
          <!-- Transparent drawing surface: active only while a free-form tool is
               selected, so it captures all pointer events for the canvas without
               the grid/entity <path>s swallowing them. Hidden otherwise so the
               Grid keeps handling selection/paint. -->
          {#if $mapViewStore.mode === 'design-studio' && $mapViewStore.drawingTool !== 'select'}
            <div
              class="draw-surface"
              role="application"
              aria-label="Free-form drawing surface"
              on:pointerdown={(e) => onCanvasPointerDown(e, e.currentTarget)}
              on:pointermove={(e) => onCanvasPointerMove(e, e.currentTarget)}
              on:dblclick={(e) => onCanvasDblClick(e, e.currentTarget)}
            ></div>
          {/if}
        </div>
      </div>
    {/if}
  </div>

  <!-- ── Right: cell inspector ─────────────────────────────────────────── -->
  <CellInspector
    cell={$selectedCell}
    {plants}
    {irrigationZones}
    on:change={onInspectorChange}
    on:addObservation={e => window.location.href = `/observations?cell=${e.detail.cell.id}`}
    on:logHarvest={e => window.location.href = `/harvest?cell=${e.detail.cell.id}`}
  />
</div>

<style>
  .map-view {
    display: flex;
    height: 100%;
    overflow: hidden;
    position: relative;
    gap: 8px;
    padding: 8px;
  }

  /* ── Brush panel ────────────────────────────────────────────────────── */
  .brush-panel {
    width: 224px;
    flex-shrink: 0;
    border: 1px solid var(--border);
    background: color-mix(in srgb, var(--bg-raised) 92%, #eef5ef);
    overflow-y: auto;
    padding-bottom: 20px;
    box-shadow: var(--shadow-md);
    border-radius: var(--r3);
    backdrop-filter: blur(8px);
  }

  .panel-section {
    padding: 14px 14px 10px;
    border-bottom: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .panel-heading {
    font-size: 10.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: var(--text-soft);
    margin-bottom: 6px;
  }

  .tool-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 5px;
  }
  .tool-btn {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 9px 4px;
    border-radius: var(--r2);
    font-size: 18px;
    border: 1px solid var(--border);
    background: var(--bg-inset);
    color: var(--text);
    cursor: pointer;
    transition: all var(--transition);
    box-shadow: var(--shadow-xs);
  }
  .tool-btn:hover {
    background: color-mix(in srgb, var(--paper) 82%, #f6fbf7);
    box-shadow: var(--shadow-sm);
    transform: translateY(-1px);
  }
  .tool-btn.is-active {
    background: linear-gradient(150deg, var(--accent) 0%, var(--accent-hover) 100%);
    color: #fff;
    border-color: transparent;
    box-shadow: var(--shadow-md);
  }
  .tool-label { font-size: 10px; font-weight: 600; }

  .terrain-grid {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .terrain-swatch {
    display: flex;
    align-items: center;
    padding: 6px 10px;
    border-radius: var(--r);
    border: 2px solid transparent;
    cursor: pointer;
    font-size: 12px;
    font-weight: 600;
    color: #fff;
    text-shadow: 0 1px 3px rgba(0,0,0,0.35);
    transition: all var(--transition);
    box-shadow: var(--shadow-xs);
  }
  .terrain-swatch:hover { box-shadow: var(--shadow-sm); }
  .terrain-swatch.is-active {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .option-btn {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 7px 10px;
    border-radius: var(--r);
    border: 1px solid var(--border);
    background: var(--bg-inset);
    color: var(--text);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    text-align: left;
    transition: all var(--transition);
  }
  .option-btn:hover {
    background: color-mix(in srgb, var(--paper) 82%, #f6fbf7);
    transform: translateY(-1px);
  }
  .option-btn.is-active {
    background: linear-gradient(150deg, var(--accent) 0%, var(--accent-hover) 100%);
    color: #fff;
    border-color: transparent;
    box-shadow: var(--shadow-sm);
  }

  .family-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
    box-shadow: inset 0 0 0 1px rgba(0,0,0,0.1);
  }

  .toggle-row {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 12px;
    cursor: pointer;
    padding: 2px 0;
  }

  .stage-row {
    display: flex;
    gap: 4px;
  }
  .stage-btn {
    flex: 1;
    padding: 5px 2px;
    font-size: 10px;
    font-weight: 600;
    border-radius: var(--r);
    border: 1px solid var(--border);
    background: var(--bg-inset);
    color: var(--text);
    cursor: pointer;
    text-transform: capitalize;
    transition: all var(--transition);
  }
  .stage-btn:hover { background: color-mix(in srgb, var(--paper) 82%, #f6fbf7); }
  .stage-btn.is-active {
    background: linear-gradient(150deg, var(--accent) 0%, var(--accent-hover) 100%);
    color: #fff;
    border-color: transparent;
    box-shadow: var(--shadow-sm);
  }

  .resize-row {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    font-weight: 500;
  }

  .help-text {
    font-size: 11px;
    color: var(--text-soft);
    line-height: 1.5;
  }

  .subpanel {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px dashed var(--border);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .panel-subheading {
    font-size: 10.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-soft);
  }

  .nudge-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }

  .inline-actions {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .wizard-shell {
    background: color-mix(in srgb, var(--bg-inset) 75%, transparent);
    border-radius: var(--r2);
    padding: 8px;
  }

  .wizard-steps {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 5px;
  }

  .wizard-step {
    padding: 5px 4px;
    border: 1px solid var(--border);
    border-radius: var(--r2);
    background: var(--bg-inset);
    color: var(--text-soft);
    font-size: 10px;
    font-weight: 600;
    cursor: pointer;
  }

  .wizard-step.is-active {
    background: color-mix(in srgb, var(--accent) 22%, var(--bg-inset));
    color: var(--text);
    border-color: var(--accent);
  }

  .scale-mode-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }

  .subpanel.is-muted {
    opacity: 0.62;
  }

  .align-grid {
    display: grid;
    gap: 6px;
    margin-top: 8px;
  }

  .align-grid label {
    display: grid;
    gap: 4px;
    font-size: 11px;
    color: var(--text-soft);
  }

  .align-grid input {
    width: 100%;
  }

  .range-val {
    font-size: 11px;
    color: var(--text-soft);
    font-weight: 500;
  }


/* ── Mode switcher ──────────────────────────────────────────────────── */
  .mode-switcher {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 5px;
  }

  .mode-btn {
    padding: 8px 6px;
    border-radius: var(--r2);
    font-size: 11px;
    font-weight: 600;
    border: 1px solid transparent;
    background: transparent;
    color: var(--text-soft);
    cursor: pointer;
    transition: all var(--transition);
    position: relative;
  }

  .mode-btn:hover {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    border-color: var(--accent);
  }

  .mode-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .mode-btn.is-active {
    background: var(--bg-raised);
    color: var(--text);
    border-bottom: 3px solid var(--accent);
    border-radius: var(--r2) var(--r2) 0 0;
  }
  /* ── Layer management ────────────────────────────────────────────────── */
  .layer-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .layer-item {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px;
    border-radius: var(--r2);
    border: 1px solid var(--border);
    background: var(--bg-inset);
    transition: all var(--transition);
  }

  .layer-item.is-active {
    background: color-mix(in srgb, var(--accent) 15%, var(--bg-inset));
    border-color: var(--accent);
  }

  .layer-select {
    flex: 1;
    text-align: left;
    padding: 4px 6px;
    border: none;
    background: transparent;
    color: var(--text);
    font-size: 12px;
    cursor: pointer;
    border-radius: var(--r2);
    transition: all var(--transition);
  }

  .layer-select:hover {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }

  .toggle-compact {
    display: flex;
    align-items: center;
    padding: 2px 4px;
    cursor: pointer;
  }

  .toggle-compact input {
    display: none;
  }

  .toggle-icon {
    font-size: 14px;
    transition: all var(--transition);
  }

  .btn-delete {
    padding: 2px 6px;
    border: none;
    background: transparent;
    color: var(--text-soft);
    font-size: 14px;
    cursor: pointer;
    transition: all var(--transition);
    border-radius: var(--r2);
  }

  .btn-delete:hover {
    background: var(--danger-light);
    color: var(--danger);
  }

  /* ── Entity management ───────────────────────────────────────────────── */
  .entity-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 8px;
    max-height: 150px;
    overflow-y: auto;
  }

  .entity-item {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 6px 8px;
    border: 1px solid var(--border);
    background: var(--bg-inset);
    border-radius: var(--r2);
    font-size: 11px;
    cursor: pointer;
    transition: all var(--transition);
  }

  .entity-item:hover {
    background: color-mix(in srgb, var(--accent) 10%, var(--bg-inset));
  }

  .entity-item.is-selected {
    background: color-mix(in srgb, var(--accent) 20%, var(--bg-inset));
    border-color: var(--accent);
    box-shadow: var(--shadow-xs);
  }

  .entity-type {
    display: inline-block;
    padding: 2px 6px;
    background: color-mix(in srgb, var(--accent) 20%, transparent);
    border-radius: var(--r);
    font-weight: 600;
    color: var(--accent);
    font-size: 10px;
    text-transform: uppercase;
  }

  .entity-label {
    flex: 1;
    color: var(--text);
    font-weight: 500;
  }

  .input-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 11px;
    color: var(--text-soft);
    margin-bottom: 6px;
  }

  .input-group input {
    padding: 6px;
    border: 1px solid var(--border);
    border-radius: var(--r2);
    background: var(--bg-inset);
    color: var(--text);
    font-size: 12px;
  }

  .input-group select {
    padding: 6px;
    border: 1px solid var(--border);
    border-radius: var(--r2);
    background: var(--bg-inset);
    color: var(--text);
    font-size: 12px;
  }

  .btn-danger {
    background: var(--danger-light);
    color: var(--danger);
    border-color: var(--danger);
  }

  .btn-danger:hover {
    background: var(--danger);
    color: #fff;
  }

  /* ── Map canvas ─────────────────────────────────────────────────────── */
  .map-canvas {
    flex: 1;
    overflow: hidden;
    display: flex;
    align-items: stretch;
    border: 1px solid var(--border);
    border-radius: var(--r3);
    box-shadow: var(--shadow-md);
    background: color-mix(in srgb, var(--bg-raised) 90%, #eef5ef);
  }
  .map-scroll {
    overflow: auto;
    padding: 24px;
    flex: 1;
    background:
      radial-gradient(ellipse at 20% 15%, rgba(127,168,137,0.14) 0%, transparent 44%),
      radial-gradient(ellipse at 80% 85%, rgba(106,167,184,0.08) 0%, transparent 46%),
      var(--bg);
  }

  .spatial-viewport {
    position: relative;
    min-width: max-content;
    min-height: max-content;
  }

  .snap-toolbar {
    position: absolute;
    top: 12px;
    left: 12px;
    z-index: 20;
    display: flex;
    gap: 6px;
    padding: 6px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--bg-raised) 88%, #eef5ef);
    box-shadow: var(--shadow-md);
  }

  .snap-chip {
    border: 1px solid var(--border, rgba(58, 88, 70, 0.25));
    background: transparent;
    color: var(--text, #33403a);
    font-size: 12px;
    padding: 5px 11px;
    border-radius: 999px;
    cursor: pointer;
    transition: background 0.12s ease, color 0.12s ease;
  }

  .snap-chip:hover {
    background: rgba(58, 88, 70, 0.08);
  }

  .snap-chip.active {
    background: var(--accent, #3a5846);
    color: #fff;
    border-color: var(--accent, #3a5846);
  }

  .snap-chip:focus-visible {
    outline: 2px solid var(--accent, #3a5846);
    outline-offset: 2px;
  }

  .spatial-content {
    transform-origin: top left;
    width: fit-content;
    height: fit-content;
  }

  /* Transparent layer that captures all draw pointer events while a free-form
     tool is active (rendered only then), so the grid/entity <path>s can't
     swallow pointerdown. Sits above .spatial-content but below the snap toolbar. */
  .draw-surface {
    position: absolute;
    inset: 0;
    z-index: 4;
    cursor: crosshair;
    touch-action: none;
  }

  .loading-state, .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    flex: 1;
    color: var(--text-soft);
    padding: 48px;
  }
  .empty-state h2 { font-size: 22px; }
  .empty-state p { font-size: 14px; line-height: 1.6; }
  .empty-state a { color: var(--accent); font-weight: 500; }

  @media (max-width: 1200px) {
    .map-view {
      gap: 6px;
      padding: 6px;
    }

    .brush-panel {
      width: 206px;
    }
  }

  @media (max-width: 960px) {
    .map-view {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr) auto;
      height: auto;
      min-height: 100%;
    }

    .brush-panel {
      width: 100%;
      max-height: 42dvh;
      border-radius: var(--r3);
    }

    .tool-grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .map-canvas {
      min-height: 52dvh;
    }
  }

  @media (max-width: 640px) {
    .tool-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .panel-section {
      padding: 12px 12px 9px;
    }

    .option-btn,
    .terrain-swatch,
    .stage-btn {
      min-height: 34px;
    }

    .map-canvas {
      min-height: 44dvh;
    }
  }
</style>
