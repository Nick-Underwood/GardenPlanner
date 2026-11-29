import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// ─────────────────────────────────────────────────────────────────────────────
// Common columns helper
// Every entity has user_id for multi-tenancy readiness.
// In single-user mode, user_id is always 1 (DEFAULT 1).
// ADR-0001: Single-tenant mode. userId DEFAULT 1 is permanent.
// ─────────────────────────────────────────────────────────────────────────────

const timestamps = {
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt: text('updated_at').notNull().default(sql`(datetime('now'))`),
};

// ─────────────────────────────────────────────────────────────────────────────
// Gardens — named garden spaces
// ─────────────────────────────────────────────────────────────────────────────
export const gardens = sqliteTable('gardens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  name: text('name').notNull(),
  locationName: text('location_name').default(''),
  lat: real('lat'),
  lng: real('lng'),
  boundaryGeoJson: text('boundary_geojson').notNull().default(''),
  geoOriginLat: real('geo_origin_lat'),
  geoOriginLng: real('geo_origin_lng'),
  geoMetersPerCell: real('geo_meters_per_cell'),
  geoRotationDeg: real('geo_rotation_deg').notNull().default(0),
  usdaZone: integer('usda_zone').default(6),
  lastFrostDate: text('last_frost_date').default(''),
  firstFrostDate: text('first_frost_date').default(''),
  timezone: text('timezone').default('America/Chicago'),
  gridCols: integer('grid_cols').notNull().default(16),
  gridRows: integer('grid_rows').notNull().default(12),
  cellSizePx: integer('cell_size_px').notNull().default(58),
  notes: text('notes').default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Garden Cells — the grid (one row per cell)
// ─────────────────────────────────────────────────────────────────────────────
export const gardenCells = sqliteTable('garden_cells', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  gardenId: integer('garden_id').notNull().references(() => gardens.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  row: integer('row').notNull(),
  col: integer('col').notNull(),
  // Terrain
  terrainType: text('terrain_type').notNull().default('empty'),
  sunExposure: text('sun_exposure').notNull().default('full'),
  elevationLevel: integer('elevation_level').notNull().default(0),
  // Structure
  bedMaterial: text('bed_material').notNull().default('none'),
  fenceType: text('fence_type').notNull().default('picket'),
  pergolaType: text('pergola_type').notNull().default('pergola'),
  rowDirection: text('row_direction').notNull().default('none'),
  rowSpacingIn: integer('row_spacing_in').notNull().default(12),
  // Irrigation
  irrigationZoneId: integer('irrigation_zone_id'),
  // Planting
  cropFamily: text('crop_family').notNull().default(''),
  // Rotation history: JSON array of { seasonYear, cropFamily, plantName }
  rotationHistoryJson: text('rotation_history_json').notNull().default('[]'),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Plant Templates — built-in + user-created plant library
// user_id = null means global/built-in
// ─────────────────────────────────────────────────────────────────────────────
export const plantTemplates = sqliteTable('plant_templates', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id'), // null = built-in global; // ADR-0001: single-tenant
  slug: text('slug').notNull(), // e.g. "tomato", "cherry-tomato"
  name: text('name').notNull(),
  emoji: text('emoji').notNull().default('🌱'),
  category: text('category').notNull().default('vegetable'), // vegetable|herb|fruit|shrub|tree|cover
  plantType: text('plant_type').notNull().default('annual'), // annual|perennial|shrub|tree|vine|groundcover
  genusName: text('genus_name').notNull().default(''),
  speciesName: text('species_name').notNull().default(''),
  rootstock: text('rootstock').notNull().default(''),
  pollinationType: text('pollination_type').notNull().default('self_fertile'), // self_fertile|cross_required|wind|insect
  chillHoursMin: integer('chill_hours_min'),
  chillHoursMax: integer('chill_hours_max'),
  matureHeightFtMin: real('mature_height_ft_min'),
  matureHeightFtMax: real('mature_height_ft_max'),
  canopySpreadFtMin: real('canopy_spread_ft_min'),
  canopySpreadFtMax: real('canopy_spread_ft_max'),
  lifespanYearsMin: integer('lifespan_years_min'),
  lifespanYearsMax: integer('lifespan_years_max'),
  bearingYearsMin: integer('bearing_years_min'),
  bearingYearsMax: integer('bearing_years_max'),
  pruningWindowJson: text('pruning_window_json').notNull().default('[]'),
  harvestWindowJson: text('harvest_window_json').notNull().default('[]'),
  soilPreferenceJson: text('soil_preference_json').notNull().default('{}'),
  riskFlagsJson: text('risk_flags_json').notNull().default('[]'),
  cropFamily: text('crop_family').notNull().default(''),
  sun: text('sun').notNull().default('full'), // full|partial|shade
  water: text('water').notNull().default('moderate'), // low|moderate|high
  // USDA zones: JSON array of integers, e.g. [4,5,6,7,8]
  usdaZonesJson: text('usda_zones_json').notNull().default('[]'),
  spacingIn: integer('spacing_in').default(12),
  rowSpacingIn: integer('row_spacing_in').default(18),
  // Spread at growth stages (inches): JSON { seedling, midlife, mature }
  spreadJson: text('spread_json').notNull().default('{"seedling":4,"midlife":8,"mature":12}'),
  daysToMaturityMin: integer('days_to_maturity_min'),
  daysToMaturityMax: integer('days_to_maturity_max'),
  indoorWeeksBefore: integer('indoor_weeks_before'),
  transplantOffset: integer('transplant_offset').notNull().default(0),
  cultivar: text('cultivar').notNull().default(''),
  successionIntervalDays: integer('succession_interval_days'),
  frostToleranceC: real('frost_tolerance_c'),
  heatToleranceC: real('heat_tolerance_c'),
  storageLifeDays: integer('storage_life_days'),
  diseaseNotes: text('disease_notes').notNull().default(''),
  sourceName: text('source_name').notNull().default(''),
  sourceUrl: text('source_url').notNull().default(''),
  sourceConfidence: text('source_confidence').notNull().default('medium'),
  sourceLastVerified: text('source_last_verified').notNull().default(''),
  description: text('description').notNull().default(''),
  careNotes: text('care_notes').notNull().default(''),
  // Detailed care information: verbose instructions, steps, and video URLs
  careInstructionsText: text('care_instructions_text').notNull().default(''),
  careStepsJson: text('care_steps_json').notNull().default('[]'), // [{ title, description, durationDays, videoUrl }, ...]
  careVideoUrl: text('care_video_url').notNull().default(''), // Main care video URL (e.g., from U of M Extension)
  careNotesByMonthJson: text('care_notes_by_month_json').notNull().default('{}'), // { "1": "Notes for Jan", "2": "...", ... }
  // Companion and antagonist plant slugs: JSON arrays
  companionPlantsJson: text('companion_plants_json').notNull().default('[]'),
  antagonistPlantsJson: text('antagonist_plants_json').notNull().default('[]'),
  isPerennial: integer('is_perennial', { mode: 'boolean' }).notNull().default(false),
  tagsJson: text('tags_json').notNull().default('[]'),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Varieties — canonical cultivar/variety entities linked across modules
// ─────────────────────────────────────────────────────────────────────────────
export const varieties = sqliteTable('varieties', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  plantTemplateId: integer('plant_template_id').references(() => plantTemplates.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  synonymsJson: text('synonyms_json').notNull().default('[]'),
  daysToMaturityMin: integer('days_to_maturity_min'),
  daysToMaturityMax: integer('days_to_maturity_max'),
  diseaseResistanceJson: text('disease_resistance_json').notNull().default('[]'),
  flavorTagsJson: text('flavor_tags_json').notNull().default('[]'),
  storageLifeDays: integer('storage_life_days'),
  germinationMinDays: integer('germination_min_days'),
  germinationMaxDays: integer('germination_max_days'),
  seedDepthIn: real('seed_depth_in'),
  rowSpacingIn: integer('row_spacing_in'),
  plantSpacingIn: integer('plant_spacing_in'),
  heatToleranceC: real('heat_tolerance_c'),
  frostToleranceC: real('frost_tolerance_c'),
  sourceName: text('source_name').notNull().default(''),
  sourceUrl: text('source_url').notNull().default(''),
  sourceConfidence: text('source_confidence').notNull().default('medium'),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Plantings — actual plants placed in cells, across seasons
// ─────────────────────────────────────────────────────────────────────────────
export const plantings = sqliteTable('plantings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  gardenId: integer('garden_id').notNull().references(() => gardens.id, { onDelete: 'cascade' }),
  cellId: integer('cell_id').references(() => gardenCells.id, { onDelete: 'set null' }),
  plantTemplateId: integer('plant_template_id').references(() => plantTemplates.id, { onDelete: 'set null' }),
  varietyId: integer('variety_id').references(() => varieties.id, { onDelete: 'set null' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  seasonYear: integer('season_year').notNull(),
  seasonType: text('season_type').notNull().default('spring'), // spring|summer|fall|winter|year-round
  status: text('status').notNull().default('planned'), // planned|seeded|transplanted|growing|harvesting|done|failed
  plantedDate: text('planted_date'),
  expectedHarvestStart: text('expected_harvest_start'),
  expectedHarvestEnd: text('expected_harvest_end'),
  actualHarvestStart: text('actual_harvest_start'),
  actualHarvestEnd: text('actual_harvest_end'),
  quantity: integer('quantity').notNull().default(1),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Succession Schedules
// ─────────────────────────────────────────────────────────────────────────────
export const successionSchedules = sqliteTable('succession_schedules', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  gardenId: integer('garden_id').notNull().references(() => gardens.id, { onDelete: 'cascade' }),
  plantTemplateId: integer('plant_template_id').references(() => plantTemplates.id, { onDelete: 'set null' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  intervalDays: integer('interval_days').notNull().default(14),
  numSuccessions: integer('num_successions').notNull().default(3),
  firstStartDate: text('first_start_date').notNull(),
  targetCellIdsJson: text('target_cell_ids_json').notNull().default('[]'),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Seeding Events — individual seed-starting / direct-sow log
// ─────────────────────────────────────────────────────────────────────────────
export const seedingEvents = sqliteTable('seeding_events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  plantingId: integer('planting_id').references(() => plantings.id, { onDelete: 'cascade' }),
  successionScheduleId: integer('succession_schedule_id').references(() => successionSchedules.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  eventType: text('event_type').notNull().default('direct_sow'), // indoor_start|harden_off|transplant|direct_sow
  scheduledDate: text('scheduled_date').notNull(),
  actualDate: text('actual_date'),
  done: integer('done', { mode: 'boolean' }).notNull().default(false),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Harvest Log
// ─────────────────────────────────────────────────────────────────────────────
export const harvestLog = sqliteTable('harvest_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  plantingId: integer('planting_id').references(() => plantings.id, { onDelete: 'cascade' }),
  gardenId: integer('garden_id').notNull().references(() => gardens.id, { onDelete: 'cascade' }),
  plantTemplateId: integer('plant_template_id').references(() => plantTemplates.id, { onDelete: 'set null' }),
  varietyId: integer('variety_id').references(() => varieties.id, { onDelete: 'set null' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  harvestDate: text('harvest_date').notNull(),
  quantityValue: real('quantity_value').notNull(),
  quantityUnit: text('quantity_unit').notNull().default('lb'), // lb|oz|kg|g|count|bunch|basket
  quality: integer('quality').notNull().default(3), // 1–5
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Tasks
// ─────────────────────────────────────────────────────────────────────────────
export const tasks = sqliteTable('tasks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  gardenId: integer('garden_id').notNull().references(() => gardens.id, { onDelete: 'cascade' }),
  plantingId: integer('planting_id').references(() => plantings.id, { onDelete: 'set null' }),
  varietyId: integer('variety_id').references(() => varieties.id, { onDelete: 'set null' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  category: text('category').notNull().default('other'), // water|fertilize|prune|harvest|spray|plant|build|other
  title: text('title').notNull(),
  dueDate: text('due_date'),
  done: integer('done', { mode: 'boolean' }).notNull().default(false),
  doneDate: text('done_date'),
  doneNotes: text('done_notes').notNull().default(''),
  recurrenceRule: text('recurrence_rule').default(''), // "daily"|"weekly"|"monthly"|"" for one-off
  priority: integer('priority').notNull().default(2), // 1=high, 2=normal, 3=low
  sourceType: text('source_type').notNull().default('manual'), // manual|care|guide|calendar
  sourceRef: text('source_ref').notNull().default(''),
  sourceContextJson: text('source_context_json').notNull().default('{}'),
  parcelId: integer('parcel_id').references(() => parcels.id, { onDelete: 'set null' }),
  zoneId: integer('zone_id').references(() => zones.id, { onDelete: 'set null' }),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Irrigation Zones
// ─────────────────────────────────────────────────────────────────────────────
export const irrigationZones = sqliteTable('irrigation_zones', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  gardenId: integer('garden_id').notNull().references(() => gardens.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  name: text('name').notNull(),
  method: text('method').notNull().default('drip'), // drip|sprinkler|soaker|hand
  frequencyDays: integer('frequency_days').notNull().default(3),
  durationMinutes: integer('duration_minutes').notNull().default(30),
  scheduleDaysJson: text('schedule_days_json').notNull().default('[]'), // ["Mon","Thu"]
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  gallonsPerRun: real('gallons_per_run'),
  // ── HA sync columns (Phase 3) ──
  haEntityId: text('ha_entity_id'), // e.g. "binary_sensor.irrigation_unlimited_c1_z1" (IU entity, NOT switch.*)
  haControllerId: text('ha_controller_id'), // e.g. "c1" (IU controller)
  haZoneId: text('ha_zone_id'), // e.g. "1" (IU zone within controller)
  lastWateredAt: text('last_watered_at'), // ISO timestamp from HA
  nextScheduledAt: text('next_scheduled_at'), // ISO timestamp from IU schedule
  wateringStatus: text('watering_status').notNull().default('idle'), // idle|watering|error|skipped
  lastDurationSeconds: integer('last_duration_seconds'), // actual run duration
  // HA → GP inbound state (set by POST /webhooks/ha)
  haLastReportedState: text('ha_last_reported_state'), // ON|OFF|unknown from HA switch
  haLastReportedAt: text('ha_last_reported_at'), // ISO when HA last reported
  siBucketEntityId: text('si_bucket_entity_id'), // Smart Irrigation bucket sensor, e.g. "sensor.smart_irrigation_nw_beds"
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Drip Zone Specs — computed/overridden drip emitter specifications per zone (#91)
// ─────────────────────────────────────────────────────────────────────────────
export const dripZoneSpecs = sqliteTable('drip_zone_specs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  irrigationZoneId: integer('irrigation_zone_id').notNull().references(() => irrigationZones.id, { onDelete: 'cascade' }),
  gardenId: integer('garden_id').notNull().references(() => gardens.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  // Physical inputs (editable; the rest are computed/cached).
  areaSqFt: real('area_sq_ft').notNull().default(0),
  emitterSpacingIn: integer('emitter_spacing_in').notNull().default(12),
  emitterGph: real('emitter_gph').notNull().default(1.0),
  lineSpacingIn: integer('line_spacing_in').notNull().default(0),
  runMinutesPerDay: integer('run_minutes_per_day').notNull().default(20),
  // Cached computed results (so the UI can render without recomputing).
  emitterCount: integer('emitter_count').notNull().default(0),
  totalGph: real('total_gph').notNull().default(0),
  tubingFt: integer('tubing_ft').notNull().default(0),
  lines: integer('lines').notNull().default(1),
  gallonsPerDay: real('gallons_per_day').notNull().default(0),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Lawn Zones — geospatial turf management zones within a garden
// ─────────────────────────────────────────────────────────────────────────────
export const lawnZones = sqliteTable('lawn_zones', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  gardenId: integer('garden_id').notNull().references(() => gardens.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  name: text('name').notNull(),
  boundaryGeoJson: text('boundary_geojson').notNull().default(''),
  turfType: text('turf_type').notNull().default('mixed-cool-season'),
  shadePercent: integer('shade_percent').notNull().default(0),
  irrigationZoneId: integer('irrigation_zone_id'),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Observations — journal / field notes
// ─────────────────────────────────────────────────────────────────────────────
export const observations = sqliteTable('observations', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  gardenId: integer('garden_id').notNull().references(() => gardens.id, { onDelete: 'cascade' }),
  plantingId: integer('planting_id').references(() => plantings.id, { onDelete: 'set null' }),
  varietyId: integer('variety_id').references(() => varieties.id, { onDelete: 'set null' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  observationDate: text('observation_date').notNull(),
  body: text('body').notNull().default(''),
  tagsJson: text('tags_json').notNull().default('[]'),
  photoUrlsJson: text('photo_urls_json').notNull().default('[]'),
  // Epic #84 / H3 cross-module linkage: link an observation to a spatial parcel/zone.
  parcelId: integer('parcel_id').references(() => parcels.id, { onDelete: 'set null' }),
  zoneId: integer('zone_id').references(() => zones.id, { onDelete: 'set null' }),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Care Schedules — recurring monthly care for perennials / trees / shrubs
// user_id = null means built-in (global for all users)
// ─────────────────────────────────────────────────────────────────────────────
export const careSchedules = sqliteTable('care_schedules', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  plantTemplateId: integer('plant_template_id').references(() => plantTemplates.id, { onDelete: 'cascade' }),
  userId: integer('user_id'), // null = built-in; // ADR-0001: single-tenant
  month: integer('month').notNull(), // 1–12
  careType: text('care_type').notNull().default('other'), // prune|fertilize|spray|mulch|divide|other
  title: text('title').notNull(),
  instructions: text('instructions').notNull().default(''),
  // Enhanced care documentation
  detailedStepsJson: text('detailed_steps_json').notNull().default('[]'), // JSON array of step strings
  sourceName: text('source_name').notNull().default(''), // e.g. "University of Minnesota Extension"
  sourceUrl: text('source_url').notNull().default(''), // URL to the source guide
  regionNotes: text('region_notes').notNull().default(''), // Zone/region-specific advice
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Guides — markdown knowledge library for gardening and homestead workflows
// user_id = null means built-in/global
// ─────────────────────────────────────────────────────────────────────────────
export const guides = sqliteTable('guides', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id'),
  slug: text('slug').notNull(),
  title: text('title').notNull(),
  summary: text('summary').notNull().default(''),
  category: text('category').notNull().default('general'),
  heroEmoji: text('hero_emoji').notNull().default('📘'),
  tagsJson: text('tags_json').notNull().default('[]'),
  relatedPlantSlugsJson: text('related_plant_slugs_json').notNull().default('[]'),
  contentMarkdown: text('content_markdown').notNull().default(''),
  sourceName: text('source_name').notNull().default(''),
  sourceUrl: text('source_url').notNull().default(''),
  isFeatured: integer('is_featured', { mode: 'boolean' }).notNull().default(false),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Seed Vendors — preferred seed catalog sites/companies
// ─────────────────────────────────────────────────────────────────────────────
export const seedVendors = sqliteTable('seed_vendors', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  name: text('name').notNull(),
  website: text('website').notNull().default(''),
  description: text('description').notNull().default(''),
  logoEmoji: text('logo_emoji').notNull().default('🏪'),
  isPreferred: integer('is_preferred', { mode: 'boolean' }).notNull().default(false),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Seed Listings — links plants to vendor seed offerings
// ─────────────────────────────────────────────────────────────────────────────
export const seedListings = sqliteTable('seed_listings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  plantTemplateId: integer('plant_template_id').references(() => plantTemplates.id, { onDelete: 'cascade' }),
  varietyId: integer('variety_id').references(() => varieties.id, { onDelete: 'set null' }),
  seedVendorId: integer('seed_vendor_id').references(() => seedVendors.id, { onDelete: 'cascade' }),
  varietyName: text('variety_name').notNull().default(''), // specific cultivar
  sku: text('sku').notNull().default(''),
  url: text('url').notNull().default(''), // direct link to the seed page
  priceUsd: real('price_usd'),
  packetSize: text('packet_size').notNull().default(''), // "50 seeds", "1 oz", etc.
  isOrganic: integer('is_organic', { mode: 'boolean' }).notNull().default(false),
  isHeirloom: integer('is_heirloom', { mode: 'boolean' }).notNull().default(false),
  daysToMaturity: integer('days_to_maturity'),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Varieties — canonical cultivar/variety entities linked across modules
// ─────────────────────────────────────────────────────────────────────────────

// ═════════════════════════════════════════════════════════════════════════════
// HOMESTEAD EXPANSION
// ═════════════════════════════════════════════════════════════════════════════

// ─────────────────────────────────────────────────────────────────────────────
// Livestock — Animal Groups (flocks, herds)
// ─────────────────────────────────────────────────────────────────────────────
export const animalGroups = sqliteTable('animal_groups', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  name: text('name').notNull(),
  // chicken|duck|goose|turkey|guinea|rabbit|goat|cow|pig|sheep|other
  species: text('species').notNull().default('chicken'),
  breed: text('breed').notNull().default(''),
  housingLocation: text('housing_location').notNull().default(''),
  // JSON array: ["eggs","meat","breeding","dual","pet"]
  purposeJson: text('purpose_json').notNull().default('["eggs"]'),
  // Approximate current flock size (derived from animals table but useful as a quick reference)
  approximateCount: integer('approximate_count').notNull().default(0),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Livestock — Individual Animals
// ─────────────────────────────────────────────────────────────────────────────
export const animals = sqliteTable('animals', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  groupId: integer('group_id').references(() => animalGroups.id, { onDelete: 'set null' }),
  name: text('name').notNull().default(''),
  species: text('species').notNull().default('chicken'),
  breed: text('breed').notNull().default(''),
  // male|female|unknown
  sex: text('sex').notNull().default('female'),
  birthDate: text('birth_date'),
  acquisitionDate: text('acquisition_date'),
  acquisitionSource: text('acquisition_source').notNull().default(''),
  tagId: text('tag_id').notNull().default(''), // physical leg band / ear tag
  colorDescription: text('color_description').notNull().default(''),
  // active|sold|deceased|butchered|missing
  status: text('status').notNull().default('active'),
  isBreeder: integer('is_breeder', { mode: 'boolean' }).notNull().default(false),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Livestock — Health Records (vaccinations, treatments, wellness checks)
// ─────────────────────────────────────────────────────────────────────────────
export const animalHealthRecords = sqliteTable('animal_health_records', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  animalId: integer('animal_id').references(() => animals.id, { onDelete: 'cascade' }),
  groupId: integer('group_id').references(() => animalGroups.id, { onDelete: 'cascade' }),
  recordDate: text('record_date').notNull(),
  // vaccination|treatment|deworming|injury|illness|wellness_check|weight_check|other
  recordType: text('record_type').notNull().default('wellness_check'),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  medication: text('medication').notNull().default(''),
  dosage: text('dosage').notNull().default(''),
  performedBy: text('performed_by').notNull().default('self'),
  vetName: text('vet_name').notNull().default(''),
  nextDueDate: text('next_due_date'),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Livestock — Production Logs (egg counts, milk yield, weight, etc.)
// ─────────────────────────────────────────────────────────────────────────────
export const productionLogs = sqliteTable('production_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  groupId: integer('group_id').notNull().references(() => animalGroups.id, { onDelete: 'cascade' }),
  logDate: text('log_date').notNull(),
  // eggs|milk|meat_weight|wool|feathers|other
  productionType: text('production_type').notNull().default('eggs'),
  quantityValue: real('quantity_value').notNull().default(0),
  // count|dozen|lb|oz|kg|gallon|liter
  quantityUnit: text('quantity_unit').notNull().default('count'),
  qualityNotes: text('quality_notes').notNull().default(''),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Livestock — Breeding Records (incubation, hatching, kidding)
// ─────────────────────────────────────────────────────────────────────────────
export const breedingRecords = sqliteTable('breeding_records', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  groupId: integer('group_id').references(() => animalGroups.id, { onDelete: 'set null' }),
  sireId: integer('sire_id').references(() => animals.id, { onDelete: 'set null' }),
  damId: integer('dam_id').references(() => animals.id, { onDelete: 'set null' }),
  // natural|artificial_insemination|incubator
  breedMethod: text('breed_method').notNull().default('natural'),
  breedDate: text('breed_date').notNull(),
  numEggsSet: integer('num_eggs_set'),
  expectedBirthDate: text('expected_birth_date'),
  actualBirthDate: text('actual_birth_date'),
  numBorn: integer('num_born'),
  numSurvived: integer('num_survived'),
  incubatorName: text('incubator_name').notNull().default(''),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Beekeeping — Hives
// ─────────────────────────────────────────────────────────────────────────────
export const hives = sqliteTable('hives', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  name: text('name').notNull(),
  locationDescription: text('location_description').notNull().default(''),
  // langstroth|top_bar|warre|flow|other
  hiveType: text('hive_type').notNull().default('langstroth'),
  dateEstablished: text('date_established'),
  // package|nuc|swarm|split|existing
  acquisitionSource: text('acquisition_source').notNull().default(''),
  // active|dead|absconded|merged|split|dormant
  status: text('status').notNull().default('active'),
  numBoxes: integer('num_boxes').notNull().default(1),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Beekeeping — Hive Inspections
// ─────────────────────────────────────────────────────────────────────────────
export const hiveInspections = sqliteTable('hive_inspections', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  hiveId: integer('hive_id').notNull().references(() => hives.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),
  inspectionDate: text('inspection_date').notNull(),
  weatherConditions: text('weather_conditions').notNull().default(''),
  temperatureF: integer('temperature_f'),
  // light|moderate|strong|overcrowded
  populationEstimate: text('population_estimate').notNull().default('moderate'),
  sawQueen: integer('saw_queen', { mode: 'boolean' }).notNull().default(false),
  eggsPresent: integer('eggs_present', { mode: 'boolean' }).notNull().default(false),
  youngLarvae: integer('young_larvae', { mode: 'boolean' }).notNull().default(false),
  cappedBrood: integer('capped_brood', { mode: 'boolean' }).notNull().default(false),
  // poor|fair|good|excellent
  broodPattern: text('brood_pattern').notNull().default('good'),
  // JSON array: ["swarm","supersedure","emergency"]
  queenCellsJson: text('queen_cells_json').notNull().default('[]'),
  honeyFramesCapped: integer('honey_frames_capped').notNull().default(0),
  honeyFramesUncapped: integer('honey_frames_uncapped').notNull().default(0),
  // light|adequate|plentiful
  pollenStores: text('pollen_stores').notNull().default('adequate'),
  // gentle|calm|defensive|aggressive
  temper: text('temper').notNull().default('calm'),
  varroaMiteCount: integer('varroa_mite_count'), // per 300 bee sample
  // JSON array: ["nosema","chalkbrood","sacbrood","afb","efb"]
  diseasesJson: text('diseases_json').notNull().default('[]'),
  feedingGiven: integer('feeding_given', { mode: 'boolean' }).notNull().default(false),
  // sugar_syrup|fondant|pollen_sub|none
  feedingType: text('feeding_type').notNull().default('none'),
  feedingAmount: text('feeding_amount').notNull().default(''),
  addedBoxes: integer('added_boxes').notNull().default(0),
  removedBoxes: integer('removed_boxes').notNull().default(0),
  actionsTaken: text('actions_taken').notNull().default(''),
  nextInspectionDate: text('next_inspection_date'),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Beekeeping — Honey Harvests
// ─────────────────────────────────────────────────────────────────────────────
export const honeyHarvests = sqliteTable('honey_harvests', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  hiveId: integer('hive_id').notNull().references(() => hives.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),
  harvestDate: text('harvest_date').notNull(),
  framesExtracted: integer('frames_extracted').notNull().default(0),
  grossWeightLb: real('gross_weight_lb').notNull().default(0),
  waxWeightLb: real('wax_weight_lb').notNull().default(0),
  netWeightLb: real('net_weight_lb').notNull().default(0),
  floralSource: text('floral_source').notNull().default(''),
  // water_white|extra_white|white|extra_light_amber|light_amber|amber|dark_amber
  color: text('color').notNull().default('light_amber'),
  // extractor|crush_strain|cut_comb
  processingMethod: text('processing_method').notNull().default('extractor'),
  numJars: integer('num_jars').notNull().default(0),
  // half_pint|pint|quart|half_gallon
  jarSize: text('jar_size').notNull().default('pint'),
  storageLocation: text('storage_location').notNull().default(''),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Beekeeping — Hive Treatments (mite/disease treatments)
// ─────────────────────────────────────────────────────────────────────────────
export const hiveTreatments = sqliteTable('hive_treatments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  hiveId: integer('hive_id').notNull().references(() => hives.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),
  treatmentDate: text('treatment_date').notNull(),
  endDate: text('end_date'),
  // oxalic_acid_vaporize|oxalic_drizzle|apiguard|apivar|formic|mite_away|other
  treatmentType: text('treatment_type').notNull().default('oxalic_acid_vaporize'),
  productName: text('product_name').notNull().default(''),
  dosage: text('dosage').notNull().default(''),
  // varroa|nosema|preventive|other
  reason: text('reason').notNull().default('varroa'),
  honeySuperPresent: integer('honey_super_present', { mode: 'boolean' }).notNull().default(false),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Beekeeping — Queen Events
// ─────────────────────────────────────────────────────────────────────────────
export const queenEvents = sqliteTable('queen_events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  hiveId: integer('hive_id').notNull().references(() => hives.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),
  eventDate: text('event_date').notNull(),
  // requeened|split|swarm|supersedure|failed|installed|introduced|clipped|marked
  eventType: text('event_type').notNull().default('requeened'),
  // purchased|raised_in_hive|caught_swarm|trade|unknown
  queenSource: text('queen_source').notNull().default('unknown'),
  queenBreed: text('queen_breed').notNull().default(''),
  // 2025=white, 2026=yellow, 2027=red, 2028=green, 2029=blue (5-year cycle)
  queenYear: integer('queen_year'),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Food Preservation — Batches (canning, fermenting, dehydrating, freezing)
// ─────────────────────────────────────────────────────────────────────────────
export const preservationBatches = sqliteTable('preservation_batches', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  gardenId: integer('garden_id').references(() => gardens.id, { onDelete: 'set null' }),
  plantTemplateId: integer('plant_template_id').references(() => plantTemplates.id, { onDelete: 'set null' }),
  batchDate: text('batch_date').notNull(),
  // water_bath_canning|pressure_canning|fermenting|dehydrating|freezing|smoking|pickling|infusing|other
  method: text('method').notNull().default('water_bath_canning'),
  produceName: text('produce_name').notNull(), // e.g. "Roma Tomatoes", "Green Beans"
  recipeName: text('recipe_name').notNull().default(''),
  recipeSource: text('recipe_source').notNull().default(''),
  totalProduceLbs: real('total_produce_lbs'),
  numContainers: integer('num_containers').notNull().default(0),
  // half_pint|pint|quart|half_gallon|gallon|bag|tray|jar|other
  containerSize: text('container_size').notNull().default('pint'),
  processingTimeMin: integer('processing_time_min'),
  processingPressurePsi: real('processing_pressure_psi'),
  sealFailures: integer('seal_failures').notNull().default(0),
  bestByDate: text('best_by_date'),
  storageLocation: text('storage_location').notNull().default('pantry'),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Food Preservation — Inventory (current stock from batches)
// ─────────────────────────────────────────────────────────────────────────────
export const preservationInventory = sqliteTable('preservation_inventory', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  batchId: integer('batch_id').references(() => preservationBatches.id, { onDelete: 'set null' }),
  itemName: text('item_name').notNull(),
  quantityRemaining: integer('quantity_remaining').notNull().default(0),
  containerSize: text('container_size').notNull().default('pint'),
  bestByDate: text('best_by_date'),
  // pantry|cellar|freezer|fridge|counter
  storageLocation: text('storage_location').notNull().default('pantry'),
  // sealed|opened|used_up|spoiled
  condition: text('condition').notNull().default('sealed'),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Equipment — Registry (tools, machines, vehicles)
// ─────────────────────────────────────────────────────────────────────────────
export const equipment = sqliteTable('equipment', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  name: text('name').notNull(),
  // tractor|tiller|mower|trimmer|chainsaw|hand_tool|power_tool|vehicle|trailer|irrigation|poultry|beekeeping|greenhouse|other
  category: text('category').notNull().default('hand_tool'),
  // machine|attachment|implement|tool
  equipmentType: text('equipment_type').notNull().default('tool'),
  // riding|zero_turn|walk_behind|robotic|push_reel|other
  mowerType: text('mower_type').notNull().default('other'),
  // bagger|dethatcher|aerator|sweeper|spreader|sprayer|roller|trailer|deck|other
  attachmentType: text('attachment_type').notNull().default('other'),
  make: text('make').notNull().default(''),
  model: text('model').notNull().default(''),
  serialNumber: text('serial_number').notNull().default(''),
  year: integer('year'),
  purchaseDate: text('purchase_date'),
  purchasePriceUsd: real('purchase_price_usd'),
  cutWidthInches: real('cut_width_inches'),
  hopperCapacityCuFt: real('hopper_capacity_cu_ft'),
  maxTowWeightLbs: real('max_tow_weight_lbs'),
  speedMph: real('speed_mph'),
  capabilitiesJson: text('capabilities_json').notNull().default('[]'),
  compatibleWithJson: text('compatible_with_json').notNull().default('[]'),
  homeboxItemId: text('homebox_item_id').notNull().default(''),
  sourceSystem: text('source_system').notNull().default('manual'),
  // new|excellent|good|fair|poor|broken
  condition: text('condition').notNull().default('good'),
  storageLocation: text('storage_location').notNull().default(''),
  hoursUsed: real('hours_used'), // for tracked-hour equipment (tractors, etc.)
  // gas|diesel|electric|propane|manual|none
  fuelType: text('fuel_type').notNull().default('none'),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Equipment — Maintenance Records (service history)
// ─────────────────────────────────────────────────────────────────────────────
export const maintenanceRecords = sqliteTable('maintenance_records', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  equipmentId: integer('equipment_id').notNull().references(() => equipment.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),
  serviceDate: text('service_date').notNull(),
  // oil_change|blade_sharpen|belt_replace|air_filter|fuel_filter|spark_plug|tire|battery|repair|cleaning|inspection|lubrication|other
  serviceType: text('service_type').notNull().default('inspection'),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  // self|shop
  performedBy: text('performed_by').notNull().default('self'),
  vendorName: text('vendor_name').notNull().default(''),
  costUsd: real('cost_usd'),
  hoursAtService: real('hours_at_service'),
  partsReplaced: text('parts_replaced').notNull().default(''),
  notes: text('notes').notNull().default(''),
  // Epic #84 / H3 cross-module linkage: link maintenance to a spatial parcel/zone.
  parcelId: integer('parcel_id').references(() => parcels.id, { onDelete: 'set null' }),
  zoneId: integer('zone_id').references(() => zones.id, { onDelete: 'set null' }),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Equipment — Maintenance Schedules (recurring service reminders)
// ─────────────────────────────────────────────────────────────────────────────
export const maintenanceSchedules = sqliteTable('maintenance_schedules', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  equipmentId: integer('equipment_id').notNull().references(() => equipment.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),
  title: text('title').notNull(),
  // hours|days|months|seasons|annually
  intervalType: text('interval_type').notNull().default('months'),
  intervalValue: integer('interval_value').notNull().default(6),
  lastServiceDate: text('last_service_date'),
  lastServiceHours: real('last_service_hours'),
  nextDueDate: text('next_due_date'),
  nextDueHours: real('next_due_hours'),
  notes: text('notes').notNull().default(''),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Multi-User Support — Users (account identity)
// ─────────────────────────────────────────────────────────────────────────────
export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'), // nullable for API-key-only auth
  displayName: text('display_name').notNull().default(''),
  // admin|owner|member|guest
  globalRole: text('global_role').notNull().default('member'),
  telemetryEnabled: integer('telemetry_enabled', { mode: 'boolean' }).notNull().default(false),
  dataExportedAt: text('data_exported_at'),
  deletedAt: text('deleted_at'), // soft delete marker
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Organizations (teams/households)
// ─────────────────────────────────────────────────────────────────────────────
export const organizations = sqliteTable('organizations', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ownerId: integer('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description').notNull().default(''),
  // free|pro|enterprise
  tier: text('tier').notNull().default('free'),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Organization Memberships
// ─────────────────────────────────────────────────────────────────────────────
export const orgUsers = sqliteTable('org_users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  orgId: integer('org_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  // owner|admin|member
  role: text('role').notNull().default('member'),
  joinedAt: text('joined_at').notNull().default(sql`(datetime('now'))`),
  invitedBy: integer('invited_by').references(() => users.id, { onDelete: 'set null' }),
});

// ─────────────────────────────────────────────────────────────────────────────
// Entitlement Plans (feature flags per org/user)
// ─────────────────────────────────────────────────────────────────────────────
export const entitlementPlans = sqliteTable('entitlement_plans', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  orgId: integer('org_id').references(() => organizations.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  // free|pro|enterprise
  tier: text('tier').notNull().default('free'),
  // JSON array of feature flags: ["core.gardens", "premium.ai", ...]
  featuresJson: text('features_json').notNull().default('["core.gardens","core.tasks"]'),
  expiresAt: text('expires_at'),
  renewalDate: text('renewal_date'),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Homestead Spatial Fabric — multi-scale property model
// ─────────────────────────────────────────────────────────────────────────────
export const homesteads = sqliteTable('homesteads', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  name: text('name').notNull().default('My Homestead'),
  boundaryGeoJson: text('boundary_geojson').notNull().default(''),
  geoOriginLat: real('geo_origin_lat'),
  geoOriginLng: real('geo_origin_lng'),
  geoRotationDeg: real('geo_rotation_deg').notNull().default(0),
  metadataJson: text('metadata_json').notNull().default('{}'),
  ...timestamps,
});

export const homesteadGardens = sqliteTable('homestead_gardens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  homesteadId: integer('homestead_id').notNull().references(() => homesteads.id, { onDelete: 'cascade' }),
  gardenId: integer('garden_id').notNull().references(() => gardens.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),
  ...timestamps,
});

export const parcels = sqliteTable('parcels', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  homesteadId: integer('homestead_id').notNull().references(() => homesteads.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),
  name: text('name').notNull().default('Parcel'),
  parcelType: text('parcel_type').notNull().default('general'),
  boundaryGeoJson: text('boundary_geojson').notNull().default(''),
  centroidLat: real('centroid_lat'),
  centroidLng: real('centroid_lng'),
  metadataJson: text('metadata_json').notNull().default('{}'),
  ...timestamps,
});

export const zones = sqliteTable('zones', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  parcelId: integer('parcel_id').notNull().references(() => parcels.id, { onDelete: 'cascade' }),
  gardenId: integer('garden_id').references(() => gardens.id, { onDelete: 'set null' }),
  userId: integer('user_id').notNull().default(1),
  name: text('name').notNull().default('Zone'),
  zoneType: text('zone_type').notNull().default('general'),
  boundaryGeoJson: text('boundary_geojson').notNull().default(''),
  metadataJson: text('metadata_json').notNull().default('{}'),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Design Docs — Map Studio vector design documents per garden
// ─────────────────────────────────────────────────────────────────────────────
export const designDocs = sqliteTable('design_docs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  gardenId: integer('garden_id').notNull().references(() => gardens.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  // Revision tracking for optimistic concurrency control
  revision: integer('revision').notNull().default(0),
  // Design metadata
  title: text('title').notNull().default('Garden Design'),
  description: text('description').notNull().default(''),
  // Stored as JSON object with layer order and visibility state
  metadataJson: text('metadata_json').notNull().default('{}'),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Design Layers — named layers within a design for organization
// ─────────────────────────────────────────────────────────────────────────────
export const designLayers = sqliteTable('design_layers', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  designDocId: integer('design_doc_id').notNull().references(() => designDocs.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  // Layer order and visibility
  layerIndex: integer('layer_index').notNull().default(0),
  name: text('name').notNull().default('Layer'),
  isVisible: integer('is_visible', { mode: 'boolean' }).notNull().default(true),
  isLocked: integer('is_locked', { mode: 'boolean' }).notNull().default(false),
  // Raster layer support (background image)
  backgroundImageUrl: text('background_image_url').default(''),
  backgroundOpacity: real('background_opacity').notNull().default(1),
  backgroundOffsetX: real('background_offset_x').notNull().default(0),
  backgroundOffsetY: real('background_offset_y').notNull().default(0),
  backgroundScaleX: real('background_scale_x').notNull().default(1),
  backgroundScaleY: real('background_scale_y').notNull().default(1),
  backgroundRotationDeg: real('background_rotation_deg').notNull().default(0),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Design Entities — vector shapes and objects in layers
// ─────────────────────────────────────────────────────────────────────────────
export const designEntities = sqliteTable('design_entities', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  designLayerId: integer('design_layer_id').notNull().references(() => designLayers.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  // Entity type: polygon|polyline|circle|rect|line|text|arc|curve
  entityType: text('entity_type').notNull().default('polygon'),
  // Entity label/name for user reference
  label: text('label').notNull().default(''),
  // Stored as JSON: {x, y, width, height, rotation, points: [{x,y}], radius, ...}
  geometryJson: text('geometry_json').notNull().default('{}'),
  // Style as JSON: {fill, stroke, strokeWidth, opacity, ...}
  styleJson: text('style_json').notNull().default('{}'),
  // User-defined properties for analysis and reporting
  propertiesJson: text('properties_json').notNull().default('{}'),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Snapshots — named design revisions for comparison and restore
// ─────────────────────────────────────────────────────────────────────────────
export const designSnapshots = sqliteTable('design_snapshots', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  designDocId: integer('design_doc_id').notNull().references(() => designDocs.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().default(1),  // ADR-0001: single-tenant
  // Snapshot naming and metadata
  name: text('name').notNull().default('Snapshot'),
  description: text('description').notNull().default(''),
  // Full design state at time of snapshot (serialized layers + entities)
  designStateJson: text('design_state_json').notNull().default('{}'),
  ...timestamps,
});

// ─────────────────────────────────────────────────────────────────────────────
// Telemetry — opt-in, privacy-preserving usage + map interaction capture
// ─────────────────────────────────────────────────────────────────────────────
export const telemetrySettings = sqliteTable('telemetry_settings', {
  userId: integer('user_id').primaryKey(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
  updatedAt: text('updated_at').notNull().default(''),
});

export const telemetryEvents = sqliteTable('telemetry_events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  eventName: text('event_name').notNull().default(''),
  // Map/tool context (acceptance: event stream includes map mode/tool context)
  mapMode: text('map_mode').notNull().default(''),
  tool: text('tool').notNull().default(''),
  // Free-form event properties (never PII)
  propertiesJson: text('properties_json').notNull().default('{}'),
  // Environment/version context snapshot at capture time
  contextJson: text('context_json').notNull().default('{}'),
  createdAt: text('created_at').notNull().default(''),
});

// ─────────────────────────────────────────────────────────────────────────────
// Home Assistant connection settings — per-user HA integration config (#92/#94)
// method: 'webhook' | 'mqtt'. webhookUrl is the GP-published inbound URL HA
// calls; mqtt fields drive the MQTT discovery publisher. webhookSecret signs
// inbound webhooks from HA. Password is stored plaintext (LAN-only local-first
// design; document this limitation in the UI).
// ─────────────────────────────────────────────────────────────────────────────
export const haConnectionSettings = sqliteTable('ha_connection_settings', {
  userId: integer('user_id').primaryKey(),
  method: text('method').notNull().default('webhook'), // webhook | mqtt
  haBaseUrl: text('ha_base_url').notNull().default(''), // e.g. http://192.168.19.50:8123
  haToken: text('ha_token').notNull().default(''), // long-lived HA token (optional)
  webhookUrl: text('webhook_url').notNull().default(''), // GP inbound URL HA posts to
  webhookSecret: text('webhook_secret').notNull().default(''), // HMAC secret for inbound
  mqttBroker: text('mqtt_broker').notNull().default(''), // e.g. mqtt://192.168.19.50:1883
  mqttUser: text('mqtt_user').notNull().default(''),
  mqttPassword: text('mqtt_password').notNull().default(''),
  mqttBaseTopic: text('mqtt_base_topic').notNull().default('gardenplanner'),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
  lastSyncAt: text('last_sync_at'),
  updatedAt: text('updated_at').notNull().default(''),
});

// ─────────────────────────────────────────────────────────────────────────────
// Sensor readings — inbound from HA (#95). One row per (zone, metric) sample.
// metric: 'soil_moisture' | 'rainfall' | 'temperature' | 'humidity' | custom
// ─────────────────────────────────────────────────────────────────────────────
export const sensorReadings = sqliteTable('sensor_readings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().default(1),
  gardenId: integer('garden_id').references(() => gardens.id, { onDelete: 'cascade' }),
  irrigationZoneId: integer('irrigation_zone_id').references(() => irrigationZones.id, { onDelete: 'set null' }),
  haEntityId: text('ha_entity_id').notNull().default(''),
  metric: text('metric').notNull().default('soil_moisture'),
  value: real('value').notNull(),
  unit: text('unit').notNull().default(''),
  takenAt: text('taken_at').notNull().default(''), // ISO timestamp from HA
  createdAt: text('created_at').notNull().default(''),
});
