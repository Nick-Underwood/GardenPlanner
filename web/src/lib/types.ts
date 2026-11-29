// ─────────────────────────────────────────────────────────────────────────────
// Shared TypeScript interfaces mirroring the DB schema
//
// CONTRACT ALIGNMENT POLICY
// These types are hand-maintained mirrors of `api/src/db/schema.ts`.
// When the DB schema changes, update these types in the same commit.
// Column naming follows camelCase (matching Drizzle's column mapping).
// JSON-serialised columns (e.g. usdaZonesJson → usdaZones) are exposed as
// their parsed form; the raw *Json columns are an API internal detail.
// ─────────────────────────────────────────────────────────────────────────────

export interface Garden {
  id: number;
  userId: number;
  name: string;
  locationName: string;
  lat: number | null;
  lng: number | null;
  boundaryGeoJson: string;
  geoOriginLat: number | null;
  geoOriginLng: number | null;
  geoMetersPerCell: number | null;
  geoRotationDeg: number;
  usdaZone: number;
  lastFrostDate: string;
  firstFrostDate: string;
  timezone: string;
  gridCols: number;
  gridRows: number;
  cellSizePx: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Spatial Hierarchy (Phase H1: Homesteads → Parcels → Zones → Gardens)
// NOTE: The concrete Homestead / Parcel interface definitions live further below
// (after the Garden block). They are defined exactly once there; the stale
// PostGIS-shaped copies that previously sat here (geometry/notes fields) were
// removed because the API + SpatialHost use the spatial contract, not PostGIS.
// ─────────────────────────────────────────────────────────────────────────────

export interface Zone {
  id: number;
  parcelId: number;
  gardenId: number | null;
  userId: number;
  name: string;
  zoneType: string | null; // e.g., 'garden', 'orchard', 'pasture', 'woodland'
  geometry: GeoJSON.Geometry | null; // PostGIS geometry as GeoJSON
  notes: string | null;
  boundaryGeoJson: string; // optional GeoJSON boundary for map rendering
  metadata: Record<string, unknown>; // flexible metadata bag
  createdAt: string;
  updatedAt: string;
}

export interface GardenCell {
  id: number;
  gardenId: number;
  row: number;
  col: number;
  terrainType: TerrainType;
  sunExposure: SunExposure;
  elevationLevel: number; // 0–4
  bedMaterial: string;
  fenceType: string;
  pergolaType: string;
  rowDirection: string;
  rowSpacingIn: number;
  irrigationZoneId: number | null;
  cropFamily: string;
  rotationHistory: RotationEntry[];
  notes: string;
  // Organic shape data
  shapeVariant?: ShapeVariant; // how this cell is rendered visually
  // Linked planting (joined in some endpoints)
  currentPlanting?: Planting | null;
}

export interface RotationEntry {
  seasonYear: string;
  cropFamily: string;
  plantName?: string;
}

export type TerrainType =
  | 'empty'
  | 'bed'
  | 'path'
  | 'water'
  | 'compost'
  | 'structure'
  | 'fence'
  | 'pergola'
  | 'slope'
  | 'gravel'
  | 'lawn'
  | 'woodland';

export type SunExposure = 'full' | 'partial' | 'shade';

// ─────────────────────────────────────────────────────────────────────────────
// Map Studio Design Contracts
// ─────────────────────────────────────────────────────────────────────────────

export interface DesignDoc {
  id: number;
  gardenId: number;
  userId: number;
  revision: number;
  title: string;
  description: string;
  metadata: Record<string, unknown>; // parsed from metadataJson
  createdAt: string;
  updatedAt: string;
}

export interface DesignLayer {
  id: number;
  designDocId: number;
  userId: number;
  layerIndex: number;
  name: string;
  isVisible: boolean;
  isLocked: boolean;
  backgroundImageUrl: string | null;
  backgroundOpacity: number;
  backgroundOffsetX: number;
  backgroundOffsetY: number;
  backgroundScaleX: number;
  backgroundScaleY: number;
  backgroundRotationDeg: number;
  createdAt: string;
  updatedAt: string;
}

export type DesignEntityType = 'polygon' | 'polyline' | 'circle' | 'rect' | 'line' | 'text' | 'arc' | 'curve';

export interface DesignEntityGeometry {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
  radius?: number;
  points?: { x: number; y: number }[];
  text?: string;
  [key: string]: unknown;
}

export interface DesignEntityStyle {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  [key: string]: unknown;
}

export interface DesignEntity {
  id: number;
  designLayerId: number;
  userId: number;
  entityType: DesignEntityType;
  label: string;
  geometry: DesignEntityGeometry; // parsed from geometryJson
  style: DesignEntityStyle; // parsed from styleJson
  properties: Record<string, unknown>; // parsed from propertiesJson
  createdAt: string;
  updatedAt: string;
}

export interface DesignSnapshot {
  id: number;
  designDocId: number;
  userId: number;
  name: string;
  description: string;
  designState: Record<string, unknown>; // parsed from designStateJson
  createdAt: string;
  updatedAt: string;
}

/** Summary row from GET /design/snapshots (no full state payload). */
export interface DesignSnapshotSummary {
  id: number;
  name: string;
  description: string;
  createdAt: string;
  layerCount: number;
  entityCount: number;
}

/** Result of POST /design/snapshots/:id/restore. */
export interface DesignSnapshotRestoreResult {
  restored: boolean;
  snapshotId: number;
  restoredLayers: number;
  restoredEntities: number;
}

/** Result of GET /design/snapshots/:aId/compare/:bId. */
export interface DesignSnapshotCompareResult {
  snapshotA: { id: number; name: string; layerCount: number; entityCount: number };
  snapshotB: { id: number; name: string; layerCount: number; entityCount: number };
  layerDelta: {
    added: string[];
    removed: string[];
    common: string[];
    entityCountDelta: Record<string, number>;
  };
  stateDiff: Array<{ path: string; type: 'added' | 'removed' | 'changed'; from?: unknown; to?: unknown }>;
}

export interface DesignTemplate {
  key: string;
  name: string;
  description: string;
}

export interface DesignValidationFinding {
  id: string;
  entityId: number | null;
  severity: 'high' | 'medium' | 'low';
  title: string;
  detail: string;
  location: { x: number; y: number } | null;
}

export interface DesignValidationResult {
  generatedAt: string;
  summary: {
    totalFindings: number;
    high: number;
    medium: number;
    low: number;
  };
  findings: DesignValidationFinding[];
}

export interface DesignEstimateLine {
  entityId: number;
  label: string;
  entityType: string;
  areaCells: number;
  perimeterCells: number;
  estimatedCost: number;
}

export interface DesignEstimateResult {
  generatedAt: string;
  summary: {
    entityCount: number;
    totalAreaCells: number;
    totalPerimeterCells: number;
    estimatedCost: number;
    costPerCell: number;
  };
  estimates: DesignEstimateLine[];
}

export interface Homestead {
  id: number;
  userId: number;
  name: string;
  boundaryGeoJson: string;
  geoOriginLat: number | null;
  geoOriginLng: number | null;
  geoRotationDeg: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface Parcel {
  id: number;
  homesteadId: number;
  userId: number;
  name: string;
  parcelType: string;
  boundaryGeoJson: string;
  centroidLat: number | null;
  centroidLng: number | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

// Garden-zone CRUD shape — mirrors the backend `/zones` route (api/src/routes/zones.ts).
// Kept distinct from the spatial `Zone` (homestead/parcel/zone hierarchy) above.
export interface GardenZone {
  id: number;
  parcelId: number;
  gardenId: number | null;
  userId: number;
  name: string;
  zoneType: string;
  boundaryGeoJson: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

// Shape variant controls the SVG rendering of organic/natural borders
export type ShapeVariant =
  | 'default'
  | 'rounded'     // soft rounded corners — paths, lawn
  | 'organic'     // blob/irregular — natural beds
  | 'slope-ne'    // slope indicator, facing NE
  | 'slope-nw'
  | 'slope-se'
  | 'slope-sw'
  | 'contour';    // elevation contour lines

export interface PlantTemplate {
  id: number;
  userId: number | null;
  slug: string;
  name: string;
  emoji: string;
  category: PlantCategory;
  cropFamily: CropFamily;
  plantType: 'annual' | 'perennial' | 'shrub' | 'tree' | 'vine' | 'groundcover';
  genusName: string;
  speciesName: string;
  scientificName: string;
  sun: SunExposure;
  water: WaterNeed;
  usdaZones: number[];
  spacingIn: number;
  rowSpacingIn: number;
  spread: { seedling: number; midlife: number; mature: number };
  daysToMaturityMin: number | null;
  daysToMaturityMax: number | null;
  indoorWeeksBefore: number | null;
  transplantOffset: number;
  cultivar: string;
  successionIntervalDays: number | null;
  frostToleranceC: number | null;
  heatToleranceC: number | null;
  storageLifeDays: number | null;
  diseaseNotes: string;
  sourceName: string;
  sourceUrl: string;
  sourceConfidence: SourceConfidence;
  sourceLastVerified: string;
  description: string;
  careNotes: string;
  careInstructionsText: string;
  careSteps: CareStep[];
  careVideoUrl: string;
  careNotesByMonth: Record<number, string>; // 1-12 for months
  companionPlants: string[];
  antagonistPlants: string[];
  isPerennial: boolean;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CareStep {
  title: string;
  description: string;
  durationDays?: number;
  videoUrl?: string;
}

export interface Guide {
  id: number;
  userId: number | null;
  slug: string;
  title: string;
  summary: string;
  category: string;
  heroEmoji: string;
  tags: string[];
  relatedPlantSlugs: string[];
  contentMarkdown: string;
  sourceName: string;
  sourceUrl: string;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PlantCategory = 'vegetable' | 'herb' | 'fruit' | 'shrub' | 'tree' | 'cover';
export type CropFamily = 'allium' | 'brassica' | 'cucurbit' | 'fruiting' | 'leafy' | 'legume' | 'root' | 'perennial' | 'cover' | '';
export type WaterNeed = 'low' | 'moderate' | 'high';
export type SourceConfidence = 'low' | 'medium' | 'high';

export interface Planting {
  id: number;
  gardenId: number;
  cellId: number | null;
  plantTemplateId: number | null;
  varietyId?: number | null;
  userId: number;
  seasonYear: number;
  seasonType: SeasonType;
  status: PlantingStatus;
  plantedDate: string | null;
  expectedHarvestStart: string | null;
  expectedHarvestEnd: string | null;
  actualHarvestStart: string | null;
  actualHarvestEnd: string | null;
  quantity: number;
  notes: string;
  // Joined
  plant?: { id: number; name: string; emoji: string; cropFamily: string; category: string; slug: string } | null;
}

export type SeasonType = 'spring' | 'summer' | 'fall' | 'winter' | 'year-round';
export type PlantingStatus = 'planned' | 'seeded' | 'transplanted' | 'growing' | 'harvesting' | 'done' | 'failed';

export interface Task {
  id: number;
  gardenId: number;
  plantingId: number | null;
  varietyId?: number | null;
  userId: number;
  category: TaskCategory;
  title: string;
  dueDate: string | null;
  done: boolean;
  doneDate: string | null;
  doneNotes: string;
  recurrenceRule: string;
  priority: 1 | 2 | 3;
  sourceType: 'manual' | 'care' | 'guide' | 'calendar';
  sourceRef: string;
  sourceContextJson: string;
  notes: string;
  // Spatial linkage (ADR-0004 H3)
  parcelId?: number | null;
  zoneId?: number | null;
  // Joined
  plant?: { name: string; emoji: string } | null;
}

export type TaskCategory = 'water' | 'fertilize' | 'prune' | 'harvest' | 'spray' | 'plant' | 'build' | 'other';

export interface DailyForecast {
  date: string;
  minTempC: number;
  maxTempC: number;
  precipitationMm: number;
  frostRisk: 'none' | 'watch' | 'high';
}

export interface Recommendation {
  id: string;
  title: string;
  reason: string;
  confidence: 'high' | 'medium' | 'low';
  actionHref: string;
}

export interface TrendInsight {
  id: string;
  title: string;
  detail: string;
  trend: 'up' | 'down' | 'flat';
  confidence: 'high' | 'medium' | 'low';
  actionHref: string;
}

export interface HarvestEntry {
  id: number;
  plantingId: number | null;
  gardenId: number;
  plantTemplateId: number | null;
  varietyId?: number | null;
  userId: number;
  harvestDate: string;
  quantityValue: number;
  quantityUnit: string;
  quality: 1 | 2 | 3 | 4 | 5;
  notes: string;
  // Joined
  plant?: { name: string; emoji: string; category: string; cropFamily: string } | null;
  garden?: { name: string } | null;
}

export interface IrrigationZone {
  id: number;
  gardenId: number;
  name: string;
  method: 'drip' | 'sprinkler' | 'soaker' | 'hand';
  frequencyDays: number;
  durationMinutes: number;
  scheduleDays: string[];
  isActive: boolean;
  gallonsPerRun: number | null;
  notes: string;
  // Home Assistant binding
  haEntityId: string | null;
  haControllerId: string | null;
  haZoneId: string | null;
  haLastReportedState: string | null;
  wateringStatus: 'idle' | 'watering' | 'error' | 'skipped';
  lastWateredAt: string | null;
  lastDurationSeconds: number | null;
}

export type HaIntegrationMethod = 'webhook' | 'mqtt';

export interface HaConnectionSettings {
  configured: boolean;
  method: HaIntegrationMethod;
  enabled: boolean;
  haBaseUrl: string;
  haToken: string;
  webhookUrl: string;
  webhookSecret: string;
  mqttBroker: string;
  mqttUser: string;
  mqttPassword: string;
  mqttBaseTopic: string;
  lastSyncAt: string | null;
  updatedAt: string | null;
  // hasSecret booleans — server never returns the secret values themselves
  hasHaToken: boolean;
  hasWebhookSecret: boolean;
  hasMqttPassword: boolean;
  mqttConnected: boolean;
}

export interface LawnZone {
  id: number;
  gardenId: number;
  userId: number;
  name: string;
  boundaryGeoJson: string;
  turfType: string;
  shadePercent: number;
  irrigationZoneId: number | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Observation {
  id: number;
  gardenId: number;
  plantingId: number | null;
  varietyId?: number | null;
  observationDate: string;
  body: string;
  tags: string[];
  photoUrls: string[];
  // Spatial linkage (ADR-0004 H3)
  parcelId?: number | null;
  zoneId?: number | null;
  // Joined
  plant?: { name: string; emoji: string } | null;
}

export interface SuccessionSchedule {
  id: number;
  gardenId: number;
  plantTemplateId: number | null;
  intervalDays: number;
  numSuccessions: number;
  firstStartDate: string;
  lastStartDate: string; // computed
  targetCellIds: number[];
  notes: string;
  // Joined
  plant?: { name: string; emoji: string } | null;
}

export interface SeedingEvent {
  id: number;
  plantingId: number | null;
  successionScheduleId: number | null;
  eventType: 'indoor_start' | 'harden_off' | 'transplant' | 'direct_sow';
  scheduledDate: string;
  actualDate: string | null;
  done: boolean;
  notes: string;
}

export interface CareSchedule {
  id: number;
  plantTemplateId: number | null;
  userId: number | null;
  month: number;
  careType: 'prune' | 'fertilize' | 'spray' | 'mulch' | 'divide' | 'other';
  title: string;
  instructions: string;
  detailedSteps: string[];
  sourceName: string;
  sourceUrl: string;
  regionNotes: string;
  // Joined
  plant?: { id: number; name: string; emoji: string; category: string; isPerennial: boolean } | null;
}

export interface SeedVendor {
  id: number;
  userId: number;
  name: string;
  website: string;
  description: string;
  logoEmoji: string;
  isPreferred: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SeedListing {
  id: number;
  userId: number;
  plantTemplateId: number | null;
  varietyId?: number | null;
  seedVendorId: number | null;
  varietyName: string;
  sku: string;
  url: string;
  priceUsd: number | null;
  packetSize: string;
  isOrganic: boolean;
  isHeirloom: boolean;
  daysToMaturity: number | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
  // Joined
  plant?: { id: number; name: string; emoji: string; slug: string; category: string } | null;
  vendor?: { id: number; name: string; website: string; logoEmoji: string } | null;
}

export interface Variety {
  id: number;
  userId: number;
  plantTemplateId: number | null;
  name: string;
  slug: string;
  synonymsJson: string;
  daysToMaturityMin: number | null;
  daysToMaturityMax: number | null;
  diseaseResistanceJson: string;
  flavorTagsJson: string;
  storageLifeDays: number | null;
  germinationMinDays: number | null;
  germinationMaxDays: number | null;
  seedDepthIn: number | null;
  rowSpacingIn: number | null;
  plantSpacingIn: number | null;
  heatToleranceC: number | null;
  frostToleranceC: number | null;
  sourceName: string;
  sourceUrl: string;
  sourceConfidence: 'low' | 'medium' | 'high';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

// ── UI state types ────────────────────────────────────────────────────────────

export type BrushTool =
  | 'terrain'
  | 'sun'
  | 'crop'
  | 'plant'
  | 'irrigation'
  | 'elevation'
  | 'shape'   // free-draw organic bed outline
  | 'erase';

export type DesignTool = 'select' | 'polygon' | 'polyline' | 'curve' | 'circle';

export type GrowthStage = 'seedling' | 'midlife' | 'mature';
export type CanvasLayer = 'terrain' | 'sun' | 'irrigation' | 'rotation' | 'slope';

export interface BrushState {
  tool: BrushTool;
  terrainType: TerrainType;
  sunExposure: SunExposure;
  cropFamily: CropFamily;
  selectedPlantId: number | null;
  irrigationZoneId: number | null;
  elevation: number;
  shapeVariant: ShapeVariant;
  bedMaterial: string;
  fenceType: string;
  rowDirection: string;
}

export type PlantLibrarySort = 'name-asc' | 'name-desc' | 'days-asc' | 'days-desc';

export interface AppSettings {
  apiKey: string;
  theme: 'light' | 'dark';
  units: 'imperial' | 'metric';
  activeGardenId: number | null;
  plantLibrarySort: PlantLibrarySort;
}

// Terrain visual config
export const TERRAIN_CONFIG: Record<TerrainType, { label: string; color: string; borderColor: string; textureClass?: string }> = {
  empty:     { label: 'Open soil',    color: '#d4c4a0', borderColor: '#b8a882' },
  bed:       { label: 'Raised bed',   color: '#6b4226', borderColor: '#4a2d18' },
  path:      { label: 'Path',         color: '#c4b49a', borderColor: '#a89680' },
  water:     { label: 'Water',        color: '#5f97b2', borderColor: '#3d7a96' },
  compost:   { label: 'Compost',      color: '#4a3d28', borderColor: '#2d2318' },
  structure: { label: 'Structure',    color: '#8d7360', borderColor: '#6b5548' },
  fence:     { label: 'Fence',        color: '#7a6350', borderColor: '#5c4838' },
  pergola:   { label: 'Pergola/Arch', color: '#8a6b40', borderColor: '#6b5030' },
  slope:     { label: 'Slope',        color: '#b8a870', borderColor: '#9a8c55' },
  gravel:    { label: 'Gravel',       color: '#b0a898', borderColor: '#908880' },
  lawn:      { label: 'Lawn',         color: '#5a8040', borderColor: '#3d5c28' },
  woodland:  { label: 'Woodland',     color: '#3a5530', borderColor: '#283c20' },
};

export const CROP_FAMILY_CONFIG: Record<string, { label: string; color: string }> = {
  allium:    { label: 'Allium',      color: '#8B7ECC' },
  brassica:  { label: 'Brassica',    color: '#4A9E6B' },
  cucurbit:  { label: 'Cucurbit',    color: '#E8A844' },
  fruiting:  { label: 'Fruiting',    color: '#D45E3C' },
  leafy:     { label: 'Leafy',       color: '#5FAF5A' },
  legume:    { label: 'Legume',      color: '#7BC8C8' },
  root:      { label: 'Root',        color: '#B87340' },
  perennial: { label: 'Perennial',   color: '#9E6BAF' },
  cover:     { label: 'Cover crop',  color: '#7A9E50' },
  '':        { label: 'None',        color: '#aaa' },
};

// ═════════════════════════════════════════════════════════════════════════════
// HOMESTEAD EXPANSION TYPES
// ═════════════════════════════════════════════════════════════════════════════

// ── Livestock ─────────────────────────────────────────────────────────────────

export type AnimalSpecies = 'chicken' | 'duck' | 'goose' | 'turkey' | 'guinea' | 'rabbit' | 'goat' | 'cow' | 'pig' | 'sheep' | 'other' | string;
export type AnimalStatus = 'active' | 'sold' | 'deceased' | 'butchered' | 'missing';
export type ProductionType = 'eggs' | 'milk' | 'meat_weight' | 'wool' | 'feathers' | 'other' | string;
export type HealthRecordType = 'vaccination' | 'treatment' | 'deworming' | 'injury' | 'illness' | 'wellness_check' | 'weight_check' | 'other' | string;

export interface AnimalGroup {
  id: number;
  userId: number;
  name: string;
  species: AnimalSpecies;
  breed: string;
  housingLocation: string;
  purpose: string[]; // parsed from purposeJson
  approximateCount: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Animal {
  id: number;
  userId: number;
  groupId: number | null;
  name: string;
  species: AnimalSpecies;
  breed: string;
  sex: 'male' | 'female' | 'unknown';
  birthDate: string | null;
  acquisitionDate: string | null;
  acquisitionSource: string;
  tagId: string;
  colorDescription: string;
  status: AnimalStatus;
  isBreeder: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnimalHealthRecord {
  id: number;
  userId: number;
  animalId: number | null;
  groupId: number | null;
  recordDate: string;
  recordType: HealthRecordType;
  title: string;
  body: string;
  medication: string;
  dosage: string;
  performedBy: string;
  vetName: string;
  nextDueDate: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductionLog {
  id: number;
  userId: number;
  groupId: number;
  logDate: string;
  productionType: ProductionType;
  quantityValue: number;
  quantityUnit: string;
  qualityNotes: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface BreedingRecord {
  id: number;
  userId: number;
  groupId: number | null;
  sireId: number | null;
  damId: number | null;
  breedMethod: string;
  breedDate: string;
  numEggsSet: number | null;
  expectedBirthDate: string | null;
  actualBirthDate: string | null;
  numBorn: number | null;
  numSurvived: number | null;
  incubatorName: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

// ── Beekeeping ────────────────────────────────────────────────────────────────

export type HiveType = 'langstroth' | 'top_bar' | 'warre' | 'flow' | 'other' | string;
export type HiveStatus = 'active' | 'dead' | 'absconded' | 'merged' | 'split' | 'dormant';

export interface Hive {
  id: number;
  userId: number;
  name: string;
  locationDescription: string;
  hiveType: HiveType;
  dateEstablished: string | null;
  acquisitionSource: string;
  status: HiveStatus;
  numBoxes: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface HiveInspection {
  id: number;
  hiveId: number;
  userId: number;
  inspectionDate: string;
  weatherConditions: string;
  temperatureF: number | null;
  populationEstimate: 'light' | 'moderate' | 'strong' | 'overcrowded';
  sawQueen: boolean;
  eggsPresent: boolean;
  youngLarvae: boolean;
  cappedBrood: boolean;
  broodPattern: 'poor' | 'fair' | 'good' | 'excellent';
  queenCells: string[]; // parsed from queenCellsJson
  honeyFramesCapped: number;
  honeyFramesUncapped: number;
  pollenStores: 'light' | 'adequate' | 'plentiful';
  temper: 'gentle' | 'calm' | 'defensive' | 'aggressive';
  varroaMiteCount: number | null;
  diseases: string[]; // parsed from diseasesJson
  feedingGiven: boolean;
  feedingType: string;
  feedingAmount: string;
  addedBoxes: number;
  removedBoxes: number;
  actionsTaken: string;
  nextInspectionDate: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface HoneyHarvest {
  id: number;
  hiveId: number;
  userId: number;
  harvestDate: string;
  framesExtracted: number;
  grossWeightLb: number;
  waxWeightLb: number;
  netWeightLb: number;
  floralSource: string;
  color: string;
  processingMethod: string;
  numJars: number;
  jarSize: string;
  storageLocation: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface HiveTreatment {
  id: number;
  hiveId: number;
  userId: number;
  treatmentDate: string;
  endDate: string | null;
  treatmentType: string;
  productName: string;
  dosage: string;
  reason: string;
  honeySuperPresent: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface QueenEvent {
  id: number;
  hiveId: number;
  userId: number;
  eventDate: string;
  eventType: string;
  queenSource: string;
  queenBreed: string;
  queenYear: number | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

// ── Food Preservation ─────────────────────────────────────────────────────────

export type PreservationMethod =
  | 'water_bath_canning'
  | 'pressure_canning'
  | 'fermenting'
  | 'dehydrating'
  | 'freezing'
  | 'smoking'
  | 'pickling'
  | 'infusing'
  | 'other'
  | string;

export interface PreservationBatch {
  id: number;
  userId: number;
  gardenId: number | null;
  plantTemplateId: number | null;
  batchDate: string;
  method: PreservationMethod;
  produceName: string;
  recipeName: string;
  recipeSource: string;
  totalProduceLbs: number | null;
  numContainers: number;
  containerSize: string;
  processingTimeMin: number | null;
  processingPressurePsi: number | null;
  sealFailures: number;
  bestByDate: string | null;
  storageLocation: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PreservationInventoryItem {
  id: number;
  userId: number;
  batchId: number | null;
  itemName: string;
  quantityRemaining: number;
  containerSize: string;
  bestByDate: string | null;
  storageLocation: 'pantry' | 'cellar' | 'freezer' | 'fridge' | 'counter' | string;
  condition: 'sealed' | 'opened' | 'used_up' | 'spoiled' | string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

// ── Equipment & Maintenance ───────────────────────────────────────────────────

export type EquipmentCategory =
  | 'tractor'
  | 'tiller'
  | 'mower'
  | 'trimmer'
  | 'chainsaw'
  | 'hand_tool'
  | 'power_tool'
  | 'vehicle'
  | 'trailer'
  | 'irrigation'
  | 'poultry'
  | 'beekeeping'
  | 'greenhouse'
  | 'other'
  | string;

export type EquipmentCapability =
  | 'canMow'
  | 'canCollectClippings'
  | 'canDethatch'
  | 'canSweep'
  | 'canAerate'
  | 'canTow'
  | 'canMulch'
  | 'canStripe'
  | string;

export interface Equipment {
  id: number;
  userId: number;
  name: string;
  category: EquipmentCategory;
  equipmentType?: 'machine' | 'attachment' | 'implement' | 'tool' | string;
  mowerType?: 'riding' | 'zero_turn' | 'walk_behind' | 'robotic' | 'push_reel' | 'other' | string;
  attachmentType?: 'bagger' | 'dethatcher' | 'aerator' | 'sweeper' | 'spreader' | 'sprayer' | 'roller' | 'trailer' | 'deck' | 'other' | string;
  make: string;
  model: string;
  serialNumber: string;
  year: number | null;
  purchaseDate: string | null;
  purchasePriceUsd: number | null;
  purchaseCost?: number | null;
  cutWidthInches?: number | null;
  hopperCapacityCuFt?: number | null;
  maxTowWeightLbs?: number | null;
  speedMph?: number | null;
  capabilities?: EquipmentCapability[];
  compatibleWith?: string[];
  homeboxItemId?: string;
  sourceSystem?: string;
  condition: 'new' | 'excellent' | 'good' | 'fair' | 'poor' | 'broken' | string;
  storageLocation: string;
  hoursUsed: number | null;
  fuelType: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceRecord {
  id: number;
  equipmentId: number | null;
  userId: number;
  serviceDate: string;
  serviceType: string;
  title: string;
  description: string;
  performedBy: 'self' | 'shop' | string;
  vendorName: string;
  costUsd: number | null;
  cost?: number | null;
  hoursAtService: number | null;
  partsReplaced: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceSchedule {
  id: number;
  equipmentId: number | null;
  userId: number;
  title: string;
  taskName?: string;
  intervalType: 'hours' | 'days' | 'months' | 'seasons' | 'annually';
  intervalValue: number;
  intervalDays?: number | null;
  intervalHours?: number | null;
  lastServiceDate: string | null;
  lastServiceHours: number | null;
  nextDueDate: string | null;
  nextDueHours: number | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}
