/**
 * Schema initialisation — creates all tables on first run using raw SQL.
 * Using CREATE TABLE IF NOT EXISTS means this is safe to call on every startup.
 * This replaces the drizzle-kit migration approach which requires pre-generated
 * migration files to be present in the image.
 */
import Database from 'better-sqlite3';

export function initSchema(sqlite: Database.Database): void {
  sqlite.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS gardens (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id         INTEGER NOT NULL DEFAULT 1,
      name            TEXT    NOT NULL,
      location_name   TEXT    DEFAULT '',
      lat             REAL,
      lng             REAL,
      boundary_geojson TEXT   NOT NULL DEFAULT '',
      geo_origin_lat  REAL,
      geo_origin_lng  REAL,
      geo_meters_per_cell REAL,
      geo_rotation_deg REAL  NOT NULL DEFAULT 0,
      usda_zone       INTEGER DEFAULT 6,
      last_frost_date TEXT    DEFAULT '',
      first_frost_date TEXT   DEFAULT '',
      timezone        TEXT    DEFAULT 'America/Chicago',
      grid_cols       INTEGER NOT NULL DEFAULT 16,
      grid_rows       INTEGER NOT NULL DEFAULT 12,
      cell_size_px    INTEGER NOT NULL DEFAULT 58,
      notes           TEXT    DEFAULT '',
      created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS garden_cells (
      id                   INTEGER PRIMARY KEY AUTOINCREMENT,
      garden_id            INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
      user_id              INTEGER NOT NULL DEFAULT 1,
      row                  INTEGER NOT NULL,
      col                  INTEGER NOT NULL,
      terrain_type         TEXT    NOT NULL DEFAULT 'empty',
      sun_exposure         TEXT    NOT NULL DEFAULT 'full',
      elevation_level      INTEGER NOT NULL DEFAULT 0,
      bed_material         TEXT    NOT NULL DEFAULT 'none',
      fence_type           TEXT    NOT NULL DEFAULT 'picket',
      pergola_type         TEXT    NOT NULL DEFAULT 'pergola',
      row_direction        TEXT    NOT NULL DEFAULT 'none',
      row_spacing_in       INTEGER NOT NULL DEFAULT 12,
      irrigation_zone_id   INTEGER,
      crop_family          TEXT    NOT NULL DEFAULT '',
      rotation_history_json TEXT   NOT NULL DEFAULT '[]',
      shape_variant        TEXT    NOT NULL DEFAULT 'default',
      notes                TEXT    NOT NULL DEFAULT '',
      created_at           TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at           TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS plant_templates (
      id                    INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id               INTEGER,
      slug                  TEXT    NOT NULL,
      name                  TEXT    NOT NULL,
      emoji                 TEXT    NOT NULL DEFAULT '🌱',
      category              TEXT    NOT NULL DEFAULT 'vegetable',
      plant_type            TEXT    NOT NULL DEFAULT 'annual',
      genus_name            TEXT    NOT NULL DEFAULT '',
      species_name          TEXT    NOT NULL DEFAULT '',
      rootstock             TEXT    NOT NULL DEFAULT '',
      pollination_type      TEXT    NOT NULL DEFAULT 'self_fertile',
      chill_hours_min       INTEGER,
      chill_hours_max       INTEGER,
      mature_height_ft_min  REAL,
      mature_height_ft_max  REAL,
      canopy_spread_ft_min  REAL,
      canopy_spread_ft_max  REAL,
      lifespan_years_min    INTEGER,
      lifespan_years_max    INTEGER,
      bearing_years_min     INTEGER,
      bearing_years_max     INTEGER,
      pruning_window_json   TEXT    NOT NULL DEFAULT '[]',
      harvest_window_json   TEXT    NOT NULL DEFAULT '[]',
      soil_preference_json  TEXT    NOT NULL DEFAULT '{}',
      risk_flags_json       TEXT    NOT NULL DEFAULT '[]',
      crop_family           TEXT    NOT NULL DEFAULT '',
      sun                   TEXT    NOT NULL DEFAULT 'full',
      water                 TEXT    NOT NULL DEFAULT 'moderate',
      usda_zones_json       TEXT    NOT NULL DEFAULT '[]',
      spacing_in            INTEGER DEFAULT 12,
      row_spacing_in        INTEGER DEFAULT 18,
      spread_json           TEXT    NOT NULL DEFAULT '{"seedling":4,"midlife":8,"mature":12}',
      days_to_maturity_min  INTEGER,
      days_to_maturity_max  INTEGER,
      indoor_weeks_before   INTEGER,
      transplant_offset     INTEGER NOT NULL DEFAULT 0,
      cultivar              TEXT    NOT NULL DEFAULT '',
      succession_interval_days INTEGER,
      frost_tolerance_c     REAL,
      heat_tolerance_c      REAL,
      storage_life_days     INTEGER,
      disease_notes         TEXT    NOT NULL DEFAULT '',
      source_name           TEXT    NOT NULL DEFAULT '',
      source_url            TEXT    NOT NULL DEFAULT '',
      source_confidence     TEXT    NOT NULL DEFAULT 'medium',
      source_last_verified  TEXT    NOT NULL DEFAULT '',
      description           TEXT    NOT NULL DEFAULT '',
      care_notes            TEXT    NOT NULL DEFAULT '',
      companion_plants_json TEXT    NOT NULL DEFAULT '[]',
      antagonist_plants_json TEXT   NOT NULL DEFAULT '[]',
      is_perennial          INTEGER NOT NULL DEFAULT 0,
      tags_json             TEXT    NOT NULL DEFAULT '[]',
      created_at            TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at            TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS varieties (
      id                     INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id                INTEGER NOT NULL DEFAULT 1,
      plant_template_id      INTEGER REFERENCES plant_templates(id) ON DELETE CASCADE,
      name                   TEXT    NOT NULL,
      slug                   TEXT    NOT NULL,
      synonyms_json          TEXT    NOT NULL DEFAULT '[]',
      days_to_maturity_min   INTEGER,
      days_to_maturity_max   INTEGER,
      disease_resistance_json TEXT   NOT NULL DEFAULT '[]',
      flavor_tags_json       TEXT    NOT NULL DEFAULT '[]',
      storage_life_days      INTEGER,
      germination_min_days   INTEGER,
      germination_max_days   INTEGER,
      seed_depth_in          REAL,
      row_spacing_in         INTEGER,
      plant_spacing_in       INTEGER,
      heat_tolerance_c       REAL,
      frost_tolerance_c      REAL,
      source_name            TEXT    NOT NULL DEFAULT '',
      source_url             TEXT    NOT NULL DEFAULT '',
      source_confidence      TEXT    NOT NULL DEFAULT 'medium',
      notes                  TEXT    NOT NULL DEFAULT '',
      created_at             TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at             TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_varieties_user_slug ON varieties(user_id, slug);
    CREATE INDEX IF NOT EXISTS idx_varieties_template ON varieties(plant_template_id);
    CREATE INDEX IF NOT EXISTS idx_varieties_user ON varieties(user_id);

    CREATE TABLE IF NOT EXISTS plantings (
      id                     INTEGER PRIMARY KEY AUTOINCREMENT,
      garden_id              INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
      cell_id                INTEGER REFERENCES garden_cells(id) ON DELETE SET NULL,
      plant_template_id      INTEGER REFERENCES plant_templates(id) ON DELETE SET NULL,
      variety_id             INTEGER REFERENCES varieties(id) ON DELETE SET NULL,
      user_id                INTEGER NOT NULL DEFAULT 1,
      season_year            INTEGER NOT NULL,
      season_type            TEXT    NOT NULL DEFAULT 'spring',
      status                 TEXT    NOT NULL DEFAULT 'planned',
      planted_date           TEXT,
      expected_harvest_start TEXT,
      expected_harvest_end   TEXT,
      actual_harvest_start   TEXT,
      actual_harvest_end     TEXT,
      quantity               INTEGER NOT NULL DEFAULT 1,
      notes                  TEXT    NOT NULL DEFAULT '',
      created_at             TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at             TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS succession_schedules (
      id                   INTEGER PRIMARY KEY AUTOINCREMENT,
      garden_id            INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
      plant_template_id    INTEGER REFERENCES plant_templates(id) ON DELETE SET NULL,
      user_id              INTEGER NOT NULL DEFAULT 1,
      interval_days        INTEGER NOT NULL DEFAULT 14,
      num_successions      INTEGER NOT NULL DEFAULT 3,
      first_start_date     TEXT    NOT NULL,
      target_cell_ids_json TEXT    NOT NULL DEFAULT '[]',
      notes                TEXT    NOT NULL DEFAULT '',
      created_at           TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at           TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS seeding_events (
      id                      INTEGER PRIMARY KEY AUTOINCREMENT,
      planting_id             INTEGER REFERENCES plantings(id) ON DELETE CASCADE,
      succession_schedule_id  INTEGER REFERENCES succession_schedules(id) ON DELETE CASCADE,
      user_id                 INTEGER NOT NULL DEFAULT 1,
      event_type              TEXT    NOT NULL DEFAULT 'direct_sow',
      scheduled_date          TEXT    NOT NULL,
      actual_date             TEXT,
      done                    INTEGER NOT NULL DEFAULT 0,
      notes                   TEXT    NOT NULL DEFAULT '',
      created_at              TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at              TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS harvest_log (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      planting_id       INTEGER REFERENCES plantings(id) ON DELETE CASCADE,
      garden_id         INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
      plant_template_id INTEGER REFERENCES plant_templates(id) ON DELETE SET NULL,
      variety_id        INTEGER REFERENCES varieties(id) ON DELETE SET NULL,
      user_id           INTEGER NOT NULL DEFAULT 1,
      harvest_date      TEXT    NOT NULL,
      quantity_value    REAL    NOT NULL,
      quantity_unit     TEXT    NOT NULL DEFAULT 'lb',
      quality           INTEGER NOT NULL DEFAULT 3,
      notes             TEXT    NOT NULL DEFAULT '',
      created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      garden_id       INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
      planting_id     INTEGER REFERENCES plantings(id) ON DELETE SET NULL,
      variety_id      INTEGER REFERENCES varieties(id) ON DELETE SET NULL,
      user_id         INTEGER NOT NULL DEFAULT 1,
      category        TEXT    NOT NULL DEFAULT 'other',
      title           TEXT    NOT NULL,
      due_date        TEXT,
      done            INTEGER NOT NULL DEFAULT 0,
      done_date       TEXT,
      done_notes      TEXT    NOT NULL DEFAULT '',
      recurrence_rule TEXT    DEFAULT '',
      priority        INTEGER NOT NULL DEFAULT 2,
      source_type     TEXT    NOT NULL DEFAULT 'manual',
      source_ref      TEXT    NOT NULL DEFAULT '',
      source_context_json TEXT NOT NULL DEFAULT '{}',
      parcel_id       INTEGER REFERENCES parcels(id) ON DELETE SET NULL,
      zone_id         INTEGER REFERENCES zones(id) ON DELETE SET NULL,
      notes           TEXT    NOT NULL DEFAULT '',
      created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS irrigation_zones (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      garden_id          INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
      user_id            INTEGER NOT NULL DEFAULT 1,
      name               TEXT    NOT NULL,
      method             TEXT    NOT NULL DEFAULT 'drip',
      frequency_days     INTEGER NOT NULL DEFAULT 3,
      duration_minutes   INTEGER NOT NULL DEFAULT 30,
      schedule_days_json TEXT    NOT NULL DEFAULT '[]',
      is_active          INTEGER NOT NULL DEFAULT 1,
      gallons_per_run    REAL,
      ha_entity_id       TEXT,
      ha_controller_id   TEXT,
      ha_zone_id         TEXT,
      last_watered_at         TEXT,
      next_scheduled_at       TEXT,
      watering_status         TEXT    NOT NULL DEFAULT 'idle',
      last_duration_seconds   INTEGER,
      ha_last_reported_state  TEXT,
      ha_last_reported_at     TEXT,
      notes                   TEXT    NOT NULL DEFAULT '',
      created_at              TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at              TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS drip_zone_specs (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      irrigation_zone_id  INTEGER NOT NULL REFERENCES irrigation_zones(id) ON DELETE CASCADE,
      garden_id           INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
      user_id             INTEGER NOT NULL DEFAULT 1,
      area_sq_ft          REAL    NOT NULL DEFAULT 0,
      emitter_spacing_in  INTEGER NOT NULL DEFAULT 12,
      emitter_gph         REAL    NOT NULL DEFAULT 1.0,
      line_spacing_in     INTEGER NOT NULL DEFAULT 0,
      run_minutes_per_day INTEGER NOT NULL DEFAULT 20,
      emitter_count       INTEGER NOT NULL DEFAULT 0,
      total_gph           REAL    NOT NULL DEFAULT 0,
      tubing_ft           INTEGER NOT NULL DEFAULT 0,
      lines               INTEGER NOT NULL DEFAULT 1,
      gallons_per_day     REAL    NOT NULL DEFAULT 0,
      notes               TEXT    NOT NULL DEFAULT '',
      created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS lawn_zones (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      garden_id         INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
      user_id           INTEGER NOT NULL DEFAULT 1,
      name              TEXT    NOT NULL,
      boundary_geojson  TEXT    NOT NULL DEFAULT '',
      turf_type         TEXT    NOT NULL DEFAULT 'mixed-cool-season',
      shade_percent     INTEGER NOT NULL DEFAULT 0,
      irrigation_zone_id INTEGER,
      notes             TEXT    NOT NULL DEFAULT '',
      created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS observations (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      garden_id        INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
      planting_id      INTEGER REFERENCES plantings(id) ON DELETE SET NULL,
      variety_id       INTEGER REFERENCES varieties(id) ON DELETE SET NULL,
      user_id          INTEGER NOT NULL DEFAULT 1,
      observation_date TEXT    NOT NULL,
      body             TEXT    NOT NULL DEFAULT '',
      tags_json        TEXT    NOT NULL DEFAULT '[]',
      photo_urls_json  TEXT    NOT NULL DEFAULT '[]',
      parcel_id       INTEGER REFERENCES parcels(id) ON DELETE SET NULL,
      zone_id         INTEGER REFERENCES zones(id) ON DELETE SET NULL,
      created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS care_schedules (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      plant_template_id   INTEGER REFERENCES plant_templates(id) ON DELETE CASCADE,
      user_id             INTEGER,
      month               INTEGER NOT NULL,
      care_type           TEXT    NOT NULL DEFAULT 'other',
      title               TEXT    NOT NULL,
      instructions        TEXT    NOT NULL DEFAULT '',
      detailed_steps_json TEXT    NOT NULL DEFAULT '[]',
      source_name         TEXT    NOT NULL DEFAULT '',
      source_url          TEXT    NOT NULL DEFAULT '',
      region_notes        TEXT    NOT NULL DEFAULT '',
      created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS guides (
      id                     INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id                INTEGER,
      slug                   TEXT    NOT NULL,
      title                  TEXT    NOT NULL,
      summary                TEXT    NOT NULL DEFAULT '',
      category               TEXT    NOT NULL DEFAULT 'general',
      hero_emoji             TEXT    NOT NULL DEFAULT '📘',
      tags_json              TEXT    NOT NULL DEFAULT '[]',
      related_plant_slugs_json TEXT  NOT NULL DEFAULT '[]',
      content_markdown       TEXT    NOT NULL DEFAULT '',
      source_name            TEXT    NOT NULL DEFAULT '',
      source_url             TEXT    NOT NULL DEFAULT '',
      is_featured            INTEGER NOT NULL DEFAULT 0,
      created_at             TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at             TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      email             TEXT    NOT NULL UNIQUE,
      password_hash     TEXT,
      display_name      TEXT    NOT NULL DEFAULT '',
      global_role       TEXT    NOT NULL DEFAULT 'member',
      telemetry_enabled INTEGER NOT NULL DEFAULT 0,
      data_exported_at  TEXT,
      deleted_at        TEXT,
      created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS organizations (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name        TEXT    NOT NULL,
      slug        TEXT    NOT NULL UNIQUE,
      description TEXT    NOT NULL DEFAULT '',
      tier        TEXT    NOT NULL DEFAULT 'free',
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS org_users (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      org_id     INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role       TEXT    NOT NULL DEFAULT 'member',
      joined_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      invited_by INTEGER REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS entitlement_plans (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      org_id        INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
      user_id       INTEGER REFERENCES users(id) ON DELETE CASCADE,
      tier          TEXT    NOT NULL DEFAULT 'free',
      features_json TEXT    NOT NULL DEFAULT '["core.gardens","core.tasks"]',
      expires_at    TEXT,
      renewal_date  TEXT,
      created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_org_users_org ON org_users(org_id);
    CREATE INDEX IF NOT EXISTS idx_org_users_user ON org_users(user_id);
    CREATE INDEX IF NOT EXISTS idx_entitlement_plans_org ON entitlement_plans(org_id);
    CREATE INDEX IF NOT EXISTS idx_entitlement_plans_user ON entitlement_plans(user_id);

    CREATE TABLE IF NOT EXISTS homesteads (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id           INTEGER NOT NULL DEFAULT 1,
      name              TEXT    NOT NULL DEFAULT 'My Homestead',
      boundary_geojson  TEXT    NOT NULL DEFAULT '',
      geo_origin_lat    REAL,
      geo_origin_lng    REAL,
      geo_rotation_deg  REAL    NOT NULL DEFAULT 0,
      metadata_json     TEXT    NOT NULL DEFAULT '{}',
      created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS homestead_gardens (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      homestead_id      INTEGER NOT NULL REFERENCES homesteads(id) ON DELETE CASCADE,
      garden_id         INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
      user_id           INTEGER NOT NULL DEFAULT 1,
      created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parcels (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      homestead_id      INTEGER NOT NULL REFERENCES homesteads(id) ON DELETE CASCADE,
      user_id           INTEGER NOT NULL DEFAULT 1,
      name              TEXT    NOT NULL DEFAULT 'Parcel',
      parcel_type       TEXT    NOT NULL DEFAULT 'general',
      boundary_geojson  TEXT    NOT NULL DEFAULT '',
      centroid_lat      REAL,
      centroid_lng      REAL,
      metadata_json     TEXT    NOT NULL DEFAULT '{}',
      created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS zones (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      parcel_id         INTEGER NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
      garden_id         INTEGER REFERENCES gardens(id) ON DELETE SET NULL,
      user_id           INTEGER NOT NULL DEFAULT 1,
      name              TEXT    NOT NULL DEFAULT 'Zone',
      zone_type         TEXT    NOT NULL DEFAULT 'general',
      boundary_geojson  TEXT    NOT NULL DEFAULT '',
      metadata_json     TEXT    NOT NULL DEFAULT '{}',
      created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_homesteads_user ON homesteads(user_id);
    CREATE INDEX IF NOT EXISTS idx_homestead_gardens_homestead ON homestead_gardens(homestead_id);
    CREATE INDEX IF NOT EXISTS idx_homestead_gardens_garden ON homestead_gardens(garden_id);
    CREATE INDEX IF NOT EXISTS idx_parcels_homestead ON parcels(homestead_id);
    CREATE INDEX IF NOT EXISTS idx_zones_parcel ON zones(parcel_id);
    CREATE INDEX IF NOT EXISTS idx_zones_garden ON zones(garden_id);

    CREATE TABLE IF NOT EXISTS design_docs (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      garden_id         INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
      user_id           INTEGER NOT NULL DEFAULT 1,
      revision          INTEGER NOT NULL DEFAULT 0,
      title             TEXT    NOT NULL DEFAULT 'Garden Design',
      description       TEXT    NOT NULL DEFAULT '',
      metadata_json     TEXT    NOT NULL DEFAULT '{}',
      created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS design_layers (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      design_doc_id       INTEGER NOT NULL REFERENCES design_docs(id) ON DELETE CASCADE,
      user_id             INTEGER NOT NULL DEFAULT 1,
      layer_index         INTEGER NOT NULL DEFAULT 0,
      name                TEXT    NOT NULL DEFAULT 'Layer',
      is_visible          INTEGER NOT NULL DEFAULT 1,
      is_locked           INTEGER NOT NULL DEFAULT 0,
      background_image_url TEXT   DEFAULT '',
      background_opacity  REAL    NOT NULL DEFAULT 1,
      background_offset_x REAL    NOT NULL DEFAULT 0,
      background_offset_y REAL    NOT NULL DEFAULT 0,
      background_scale_x  REAL    NOT NULL DEFAULT 1,
      background_scale_y  REAL    NOT NULL DEFAULT 1,
      background_rotation_deg REAL NOT NULL DEFAULT 0,
      created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS design_entities (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      design_layer_id  INTEGER NOT NULL REFERENCES design_layers(id) ON DELETE CASCADE,
      user_id          INTEGER NOT NULL DEFAULT 1,
      entity_type      TEXT    NOT NULL DEFAULT 'polygon',
      label            TEXT    NOT NULL DEFAULT '',
      geometry_json    TEXT    NOT NULL DEFAULT '{}',
      style_json       TEXT    NOT NULL DEFAULT '{}',
      properties_json  TEXT    NOT NULL DEFAULT '{}',
      created_at       TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at       TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS design_snapshots (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      design_doc_id     INTEGER NOT NULL REFERENCES design_docs(id) ON DELETE CASCADE,
      user_id           INTEGER NOT NULL DEFAULT 1,
      name              TEXT    NOT NULL DEFAULT 'Snapshot',
      description       TEXT    NOT NULL DEFAULT '',
      design_state_json TEXT    NOT NULL DEFAULT '{}',
      created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_design_docs_garden_user ON design_docs(garden_id, user_id);
    CREATE INDEX IF NOT EXISTS idx_design_layers_doc ON design_layers(design_doc_id);
    CREATE INDEX IF NOT EXISTS idx_design_entities_layer ON design_entities(design_layer_id);
    CREATE INDEX IF NOT EXISTS idx_design_snapshots_doc ON design_snapshots(design_doc_id);

    CREATE TABLE IF NOT EXISTS telemetry_settings (
      user_id    INTEGER PRIMARY KEY,
      enabled    INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS telemetry_events (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id          INTEGER NOT NULL DEFAULT 1,
      event_name       TEXT    NOT NULL DEFAULT '',
      map_mode         TEXT    NOT NULL DEFAULT '',
      tool             TEXT    NOT NULL DEFAULT '',
      properties_json  TEXT    NOT NULL DEFAULT '{}',
      context_json     TEXT    NOT NULL DEFAULT '{}',
      created_at       TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_telemetry_events_user ON telemetry_events(user_id);
    CREATE INDEX IF NOT EXISTS idx_telemetry_events_name ON telemetry_events(event_name);

    CREATE TABLE IF NOT EXISTS seed_vendors (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL DEFAULT 1,
      name         TEXT    NOT NULL,
      website      TEXT    NOT NULL DEFAULT '',
      description  TEXT    NOT NULL DEFAULT '',
      logo_emoji   TEXT    NOT NULL DEFAULT '🏪',
      is_preferred INTEGER NOT NULL DEFAULT 0,
      notes        TEXT    NOT NULL DEFAULT '',
      created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS seed_listings (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id           INTEGER NOT NULL DEFAULT 1,
      plant_template_id INTEGER REFERENCES plant_templates(id) ON DELETE CASCADE,
      variety_id        INTEGER REFERENCES varieties(id) ON DELETE SET NULL,
      seed_vendor_id    INTEGER REFERENCES seed_vendors(id) ON DELETE CASCADE,
      variety_name      TEXT    NOT NULL DEFAULT '',
      sku               TEXT    NOT NULL DEFAULT '',
      url               TEXT    NOT NULL DEFAULT '',
      price_usd         REAL,
      packet_size       TEXT    NOT NULL DEFAULT '',
      is_organic        INTEGER NOT NULL DEFAULT 0,
      is_heirloom       INTEGER NOT NULL DEFAULT 0,
      days_to_maturity  INTEGER,
      notes             TEXT    NOT NULL DEFAULT '',
      created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    -- ═══════════════════════════════════════════════════════════════════════
    -- HOMESTEAD EXPANSION TABLES
    -- ═══════════════════════════════════════════════════════════════════════

    CREATE TABLE IF NOT EXISTS animal_groups (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id             INTEGER NOT NULL DEFAULT 1,
      name                TEXT    NOT NULL,
      species             TEXT    NOT NULL DEFAULT 'chicken',
      breed               TEXT    NOT NULL DEFAULT '',
      housing_location    TEXT    NOT NULL DEFAULT '',
      purpose_json        TEXT    NOT NULL DEFAULT '["eggs"]',
      approximate_count   INTEGER NOT NULL DEFAULT 0,
      notes               TEXT    NOT NULL DEFAULT '',
      created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS animals (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id             INTEGER NOT NULL DEFAULT 1,
      group_id            INTEGER REFERENCES animal_groups(id) ON DELETE SET NULL,
      name                TEXT    NOT NULL DEFAULT '',
      species             TEXT    NOT NULL DEFAULT 'chicken',
      breed               TEXT    NOT NULL DEFAULT '',
      sex                 TEXT    NOT NULL DEFAULT 'female',
      birth_date          TEXT,
      acquisition_date    TEXT,
      acquisition_source  TEXT    NOT NULL DEFAULT '',
      tag_id              TEXT    NOT NULL DEFAULT '',
      color_description   TEXT    NOT NULL DEFAULT '',
      status              TEXT    NOT NULL DEFAULT 'active',
      is_breeder          INTEGER NOT NULL DEFAULT 0,
      notes               TEXT    NOT NULL DEFAULT '',
      created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS animal_health_records (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id         INTEGER NOT NULL DEFAULT 1,
      animal_id       INTEGER REFERENCES animals(id) ON DELETE CASCADE,
      group_id        INTEGER REFERENCES animal_groups(id) ON DELETE CASCADE,
      record_date     TEXT    NOT NULL,
      record_type     TEXT    NOT NULL DEFAULT 'wellness_check',
      title           TEXT    NOT NULL,
      body            TEXT    NOT NULL DEFAULT '',
      medication      TEXT    NOT NULL DEFAULT '',
      dosage          TEXT    NOT NULL DEFAULT '',
      performed_by    TEXT    NOT NULL DEFAULT 'self',
      vet_name        TEXT    NOT NULL DEFAULT '',
      next_due_date   TEXT,
      notes           TEXT    NOT NULL DEFAULT '',
      created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS production_logs (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id          INTEGER NOT NULL DEFAULT 1,
      group_id         INTEGER NOT NULL REFERENCES animal_groups(id) ON DELETE CASCADE,
      log_date         TEXT    NOT NULL,
      production_type  TEXT    NOT NULL DEFAULT 'eggs',
      quantity_value   REAL    NOT NULL DEFAULT 0,
      quantity_unit    TEXT    NOT NULL DEFAULT 'count',
      quality_notes    TEXT    NOT NULL DEFAULT '',
      notes            TEXT    NOT NULL DEFAULT '',
      created_at       TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at       TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS breeding_records (
      id                    INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id               INTEGER NOT NULL DEFAULT 1,
      group_id              INTEGER REFERENCES animal_groups(id) ON DELETE SET NULL,
      sire_id               INTEGER REFERENCES animals(id) ON DELETE SET NULL,
      dam_id                INTEGER REFERENCES animals(id) ON DELETE SET NULL,
      breed_method          TEXT    NOT NULL DEFAULT 'natural',
      breed_date            TEXT    NOT NULL,
      num_eggs_set          INTEGER,
      expected_birth_date   TEXT,
      actual_birth_date     TEXT,
      num_born              INTEGER,
      num_survived          INTEGER,
      incubator_name        TEXT    NOT NULL DEFAULT '',
      notes                 TEXT    NOT NULL DEFAULT '',
      created_at            TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at            TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hives (
      id                   INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id              INTEGER NOT NULL DEFAULT 1,
      name                 TEXT    NOT NULL,
      location_description TEXT    NOT NULL DEFAULT '',
      hive_type            TEXT    NOT NULL DEFAULT 'langstroth',
      date_established     TEXT,
      acquisition_source   TEXT    NOT NULL DEFAULT '',
      status               TEXT    NOT NULL DEFAULT 'active',
      num_boxes            INTEGER NOT NULL DEFAULT 1,
      notes                TEXT    NOT NULL DEFAULT '',
      created_at           TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at           TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hive_inspections (
      id                     INTEGER PRIMARY KEY AUTOINCREMENT,
      hive_id                INTEGER NOT NULL REFERENCES hives(id) ON DELETE CASCADE,
      user_id                INTEGER NOT NULL DEFAULT 1,
      inspection_date        TEXT    NOT NULL,
      weather_conditions     TEXT    NOT NULL DEFAULT '',
      temperature_f          INTEGER,
      population_estimate    TEXT    NOT NULL DEFAULT 'moderate',
      saw_queen              INTEGER NOT NULL DEFAULT 0,
      eggs_present           INTEGER NOT NULL DEFAULT 0,
      young_larvae           INTEGER NOT NULL DEFAULT 0,
      capped_brood           INTEGER NOT NULL DEFAULT 0,
      brood_pattern          TEXT    NOT NULL DEFAULT 'good',
      queen_cells_json       TEXT    NOT NULL DEFAULT '[]',
      honey_frames_capped    INTEGER NOT NULL DEFAULT 0,
      honey_frames_uncapped  INTEGER NOT NULL DEFAULT 0,
      pollen_stores          TEXT    NOT NULL DEFAULT 'adequate',
      temper                 TEXT    NOT NULL DEFAULT 'calm',
      varroa_mite_count      INTEGER,
      diseases_json          TEXT    NOT NULL DEFAULT '[]',
      feeding_given          INTEGER NOT NULL DEFAULT 0,
      feeding_type           TEXT    NOT NULL DEFAULT 'none',
      feeding_amount         TEXT    NOT NULL DEFAULT '',
      added_boxes            INTEGER NOT NULL DEFAULT 0,
      removed_boxes          INTEGER NOT NULL DEFAULT 0,
      actions_taken          TEXT    NOT NULL DEFAULT '',
      next_inspection_date   TEXT,
      notes                  TEXT    NOT NULL DEFAULT '',
      created_at             TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at             TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS honey_harvests (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      hive_id            INTEGER NOT NULL REFERENCES hives(id) ON DELETE CASCADE,
      user_id            INTEGER NOT NULL DEFAULT 1,
      harvest_date       TEXT    NOT NULL,
      frames_extracted   INTEGER NOT NULL DEFAULT 0,
      gross_weight_lb    REAL    NOT NULL DEFAULT 0,
      wax_weight_lb      REAL    NOT NULL DEFAULT 0,
      net_weight_lb      REAL    NOT NULL DEFAULT 0,
      floral_source      TEXT    NOT NULL DEFAULT '',
      color              TEXT    NOT NULL DEFAULT 'light_amber',
      processing_method  TEXT    NOT NULL DEFAULT 'extractor',
      num_jars           INTEGER NOT NULL DEFAULT 0,
      jar_size           TEXT    NOT NULL DEFAULT 'pint',
      storage_location   TEXT    NOT NULL DEFAULT '',
      notes              TEXT    NOT NULL DEFAULT '',
      created_at         TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at         TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hive_treatments (
      id                   INTEGER PRIMARY KEY AUTOINCREMENT,
      hive_id              INTEGER NOT NULL REFERENCES hives(id) ON DELETE CASCADE,
      user_id              INTEGER NOT NULL DEFAULT 1,
      treatment_date       TEXT    NOT NULL,
      end_date             TEXT,
      treatment_type       TEXT    NOT NULL DEFAULT 'oxalic_acid_vaporize',
      product_name         TEXT    NOT NULL DEFAULT '',
      dosage               TEXT    NOT NULL DEFAULT '',
      reason               TEXT    NOT NULL DEFAULT 'varroa',
      honey_super_present  INTEGER NOT NULL DEFAULT 0,
      notes                TEXT    NOT NULL DEFAULT '',
      created_at           TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at           TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS queen_events (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      hive_id       INTEGER NOT NULL REFERENCES hives(id) ON DELETE CASCADE,
      user_id       INTEGER NOT NULL DEFAULT 1,
      event_date    TEXT    NOT NULL,
      event_type    TEXT    NOT NULL DEFAULT 'requeened',
      queen_source  TEXT    NOT NULL DEFAULT 'unknown',
      queen_breed   TEXT    NOT NULL DEFAULT '',
      queen_year    INTEGER,
      notes         TEXT    NOT NULL DEFAULT '',
      created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS preservation_batches (
      id                     INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id                INTEGER NOT NULL DEFAULT 1,
      garden_id              INTEGER REFERENCES gardens(id) ON DELETE SET NULL,
      plant_template_id      INTEGER REFERENCES plant_templates(id) ON DELETE SET NULL,
      batch_date             TEXT    NOT NULL,
      method                 TEXT    NOT NULL DEFAULT 'water_bath_canning',
      produce_name           TEXT    NOT NULL,
      recipe_name            TEXT    NOT NULL DEFAULT '',
      recipe_source          TEXT    NOT NULL DEFAULT '',
      total_produce_lbs      REAL,
      num_containers         INTEGER NOT NULL DEFAULT 0,
      container_size         TEXT    NOT NULL DEFAULT 'pint',
      processing_time_min    INTEGER,
      processing_pressure_psi REAL,
      seal_failures          INTEGER NOT NULL DEFAULT 0,
      best_by_date           TEXT,
      storage_location       TEXT    NOT NULL DEFAULT 'pantry',
      notes                  TEXT    NOT NULL DEFAULT '',
      created_at             TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at             TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS preservation_inventory (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id            INTEGER NOT NULL DEFAULT 1,
      batch_id           INTEGER REFERENCES preservation_batches(id) ON DELETE SET NULL,
      item_name          TEXT    NOT NULL,
      quantity_remaining INTEGER NOT NULL DEFAULT 0,
      container_size     TEXT    NOT NULL DEFAULT 'pint',
      best_by_date       TEXT,
      storage_location   TEXT    NOT NULL DEFAULT 'pantry',
      condition          TEXT    NOT NULL DEFAULT 'sealed',
      notes              TEXT    NOT NULL DEFAULT '',
      created_at         TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at         TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS equipment (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id             INTEGER NOT NULL DEFAULT 1,
      name                TEXT    NOT NULL,
      category            TEXT    NOT NULL DEFAULT 'hand_tool',
      equipment_type      TEXT    NOT NULL DEFAULT 'tool',
      mower_type          TEXT    NOT NULL DEFAULT 'other',
      attachment_type     TEXT    NOT NULL DEFAULT 'other',
      make                TEXT    NOT NULL DEFAULT '',
      model               TEXT    NOT NULL DEFAULT '',
      serial_number       TEXT    NOT NULL DEFAULT '',
      year                INTEGER,
      purchase_date       TEXT,
      purchase_price_usd  REAL,
      cut_width_inches    REAL,
      hopper_capacity_cu_ft REAL,
      max_tow_weight_lbs  REAL,
      speed_mph           REAL,
      capabilities_json   TEXT    NOT NULL DEFAULT '[]',
      compatible_with_json TEXT   NOT NULL DEFAULT '[]',
      homebox_item_id     TEXT    NOT NULL DEFAULT '',
      source_system       TEXT    NOT NULL DEFAULT 'manual',
      condition           TEXT    NOT NULL DEFAULT 'good',
      storage_location    TEXT    NOT NULL DEFAULT '',
      hours_used          REAL,
      fuel_type           TEXT    NOT NULL DEFAULT 'none',
      notes               TEXT    NOT NULL DEFAULT '',
      created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS maintenance_records (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      equipment_id    INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
      user_id         INTEGER NOT NULL DEFAULT 1,
      service_date    TEXT    NOT NULL,
      service_type    TEXT    NOT NULL DEFAULT 'inspection',
      title           TEXT    NOT NULL,
      description     TEXT    NOT NULL DEFAULT '',
      performed_by    TEXT    NOT NULL DEFAULT 'self',
      vendor_name     TEXT    NOT NULL DEFAULT '',
      cost_usd        REAL,
      hours_at_service REAL,
      parts_replaced  TEXT    NOT NULL DEFAULT '',
      parcel_id       INTEGER REFERENCES parcels(id) ON DELETE SET NULL,
      zone_id         INTEGER REFERENCES zones(id) ON DELETE SET NULL,
      notes           TEXT    NOT NULL DEFAULT '',
      created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS maintenance_schedules (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      equipment_id        INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
      user_id             INTEGER NOT NULL DEFAULT 1,
      title               TEXT    NOT NULL,
      interval_type       TEXT    NOT NULL DEFAULT 'months',
      interval_value      INTEGER NOT NULL DEFAULT 6,
      last_service_date   TEXT,
      last_service_hours  REAL,
      next_due_date       TEXT,
      next_due_hours      REAL,
      notes               TEXT    NOT NULL DEFAULT '',
      created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS ha_connection_settings (
      user_id         INTEGER PRIMARY KEY,
      method          TEXT    NOT NULL DEFAULT 'webhook',
      ha_base_url     TEXT    NOT NULL DEFAULT '',
      ha_token        TEXT    NOT NULL DEFAULT '',
      webhook_url     TEXT    NOT NULL DEFAULT '',
      webhook_secret  TEXT    NOT NULL DEFAULT '',
      mqtt_broker     TEXT    NOT NULL DEFAULT '',
      mqtt_user       TEXT    NOT NULL DEFAULT '',
      mqtt_password   TEXT    NOT NULL DEFAULT '',
      mqtt_base_topic TEXT    NOT NULL DEFAULT 'gardenplanner',
      enabled         INTEGER NOT NULL DEFAULT 0,
      last_sync_at    TEXT,
      updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sensor_readings (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id          INTEGER NOT NULL DEFAULT 1,
      garden_id        INTEGER REFERENCES gardens(id) ON DELETE CASCADE,
      irrigation_zone_id INTEGER REFERENCES irrigation_zones(id) ON DELETE SET NULL,
      ha_entity_id     TEXT    NOT NULL DEFAULT '',
      metric           TEXT    NOT NULL DEFAULT 'soil_moisture',
      value            REAL    NOT NULL,
      unit             TEXT    NOT NULL DEFAULT '',
      taken_at         TEXT    NOT NULL DEFAULT '',
      created_at       TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_sensor_readings_zone ON sensor_readings(irrigation_zone_id);
    CREATE INDEX IF NOT EXISTS idx_sensor_readings_metric ON sensor_readings(metric);
  `);

  // ── Migration: add new columns to care_schedules if missing ──────────────
  const careColumns = sqlite.pragma('table_info(care_schedules)') as Array<{ name: string }>;
  const careColNames = new Set(careColumns.map(c => c.name));
  if (!careColNames.has('detailed_steps_json')) {
    sqlite.exec(`ALTER TABLE care_schedules ADD COLUMN detailed_steps_json TEXT NOT NULL DEFAULT '[]'`);
    sqlite.exec(`ALTER TABLE care_schedules ADD COLUMN source_name TEXT NOT NULL DEFAULT ''`);
    sqlite.exec(`ALTER TABLE care_schedules ADD COLUMN source_url TEXT NOT NULL DEFAULT ''`);
    sqlite.exec(`ALTER TABLE care_schedules ADD COLUMN region_notes TEXT NOT NULL DEFAULT ''`);
  }

  // ── Migration: add persisted lot boundary to gardens if missing ───────────
  const gardenColumns = sqlite.pragma('table_info(gardens)') as Array<{ name: string }>;
  const gardenColNames = new Set(gardenColumns.map(c => c.name));
  if (!gardenColNames.has('boundary_geojson')) {
    sqlite.exec(`ALTER TABLE gardens ADD COLUMN boundary_geojson TEXT NOT NULL DEFAULT ''`);
  }
  if (!gardenColNames.has('geo_origin_lat')) {
    sqlite.exec(`ALTER TABLE gardens ADD COLUMN geo_origin_lat REAL`);
  }
  if (!gardenColNames.has('geo_origin_lng')) {
    sqlite.exec(`ALTER TABLE gardens ADD COLUMN geo_origin_lng REAL`);
  }
  if (!gardenColNames.has('geo_meters_per_cell')) {
    sqlite.exec(`ALTER TABLE gardens ADD COLUMN geo_meters_per_cell REAL`);
  }
  if (!gardenColNames.has('geo_rotation_deg')) {
    sqlite.exec(`ALTER TABLE gardens ADD COLUMN geo_rotation_deg REAL NOT NULL DEFAULT 0`);
  }

  const designLayerColumns = sqlite.pragma('table_info(design_layers)') as Array<{ name: string }>;
  const designLayerColNames = new Set(designLayerColumns.map(c => c.name));
  if (!designLayerColNames.has('background_rotation_deg')) {
    sqlite.exec(`ALTER TABLE design_layers ADD COLUMN background_rotation_deg REAL NOT NULL DEFAULT 0`);
  }

  const taskColumns = sqlite.pragma('table_info(tasks)') as Array<{ name: string }>;
  const taskColNames = new Set(taskColumns.map(c => c.name));
  if (!taskColNames.has('source_type')) {
    sqlite.exec(`ALTER TABLE tasks ADD COLUMN source_type TEXT NOT NULL DEFAULT 'manual'`);
  }
  if (!taskColNames.has('source_ref')) {
    sqlite.exec(`ALTER TABLE tasks ADD COLUMN source_ref TEXT NOT NULL DEFAULT ''`);
  }
  if (!taskColNames.has('source_context_json')) {
    sqlite.exec(`ALTER TABLE tasks ADD COLUMN source_context_json TEXT NOT NULL DEFAULT '{}'`);
  }
  if (!taskColNames.has('parcel_id')) {
    sqlite.exec(`ALTER TABLE tasks ADD COLUMN parcel_id INTEGER REFERENCES parcels(id) ON DELETE SET NULL`);
  }
  if (!taskColNames.has('zone_id')) {
    sqlite.exec(`ALTER TABLE tasks ADD COLUMN zone_id INTEGER REFERENCES zones(id) ON DELETE SET NULL`);
  }

  const equipmentColumns = sqlite.pragma('table_info(equipment)') as Array<{ name: string }>;
  const equipmentColNames = new Set(equipmentColumns.map(c => c.name));
  if (!equipmentColNames.has('equipment_type')) {
    sqlite.exec(`ALTER TABLE equipment ADD COLUMN equipment_type TEXT NOT NULL DEFAULT 'tool'`);
  }
  if (!equipmentColNames.has('mower_type')) {
    sqlite.exec(`ALTER TABLE equipment ADD COLUMN mower_type TEXT NOT NULL DEFAULT 'other'`);
  }
  if (!equipmentColNames.has('attachment_type')) {
    sqlite.exec(`ALTER TABLE equipment ADD COLUMN attachment_type TEXT NOT NULL DEFAULT 'other'`);
  }
  if (!equipmentColNames.has('cut_width_inches')) {
    sqlite.exec(`ALTER TABLE equipment ADD COLUMN cut_width_inches REAL`);
  }
  if (!equipmentColNames.has('hopper_capacity_cu_ft')) {
    sqlite.exec(`ALTER TABLE equipment ADD COLUMN hopper_capacity_cu_ft REAL`);
  }
  if (!equipmentColNames.has('max_tow_weight_lbs')) {
    sqlite.exec(`ALTER TABLE equipment ADD COLUMN max_tow_weight_lbs REAL`);
  }
  if (!equipmentColNames.has('speed_mph')) {
    sqlite.exec(`ALTER TABLE equipment ADD COLUMN speed_mph REAL`);
  }
  if (!equipmentColNames.has('capabilities_json')) {
    sqlite.exec(`ALTER TABLE equipment ADD COLUMN capabilities_json TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!equipmentColNames.has('compatible_with_json')) {
    sqlite.exec(`ALTER TABLE equipment ADD COLUMN compatible_with_json TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!equipmentColNames.has('homebox_item_id')) {
    sqlite.exec(`ALTER TABLE equipment ADD COLUMN homebox_item_id TEXT NOT NULL DEFAULT ''`);
  }
  if (!equipmentColNames.has('source_system')) {
    sqlite.exec(`ALTER TABLE equipment ADD COLUMN source_system TEXT NOT NULL DEFAULT 'manual'`);
  }

  // ── Migration: add detailed care information to plant_templates if missing ──
  const plantColumns = sqlite.pragma('table_info(plant_templates)') as Array<{ name: string }>;
  const plantColNames = new Set(plantColumns.map(c => c.name));
  if (!plantColNames.has('care_instructions_text')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN care_instructions_text TEXT NOT NULL DEFAULT ''`);
  }
  if (!plantColNames.has('care_steps_json')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN care_steps_json TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!plantColNames.has('care_video_url')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN care_video_url TEXT NOT NULL DEFAULT ''`);
  }
  if (!plantColNames.has('care_notes_by_month_json')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN care_notes_by_month_json TEXT NOT NULL DEFAULT '{}'`);
  }
  if (!plantColNames.has('cultivar')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN cultivar TEXT NOT NULL DEFAULT ''`);
  }
  if (!plantColNames.has('succession_interval_days')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN succession_interval_days INTEGER`);
  }
  if (!plantColNames.has('frost_tolerance_c')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN frost_tolerance_c REAL`);
  }
  if (!plantColNames.has('heat_tolerance_c')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN heat_tolerance_c REAL`);
  }
  if (!plantColNames.has('storage_life_days')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN storage_life_days INTEGER`);
  }
  if (!plantColNames.has('disease_notes')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN disease_notes TEXT NOT NULL DEFAULT ''`);
  }
  if (!plantColNames.has('source_name')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN source_name TEXT NOT NULL DEFAULT ''`);
  }
  if (!plantColNames.has('source_url')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN source_url TEXT NOT NULL DEFAULT ''`);
  }
  if (!plantColNames.has('source_confidence')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN source_confidence TEXT NOT NULL DEFAULT 'medium'`);
  }
  if (!plantColNames.has('source_last_verified')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN source_last_verified TEXT NOT NULL DEFAULT ''`);
  }
  if (!plantColNames.has('plant_type')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN plant_type TEXT NOT NULL DEFAULT 'annual'`);
  }
  if (!plantColNames.has('genus_name')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN genus_name TEXT NOT NULL DEFAULT ''`);
  }
  if (!plantColNames.has('species_name')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN species_name TEXT NOT NULL DEFAULT ''`);
  }
  if (!plantColNames.has('rootstock')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN rootstock TEXT NOT NULL DEFAULT ''`);
  }
  if (!plantColNames.has('pollination_type')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN pollination_type TEXT NOT NULL DEFAULT 'self_fertile'`);
  }
  if (!plantColNames.has('chill_hours_min')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN chill_hours_min INTEGER`);
  }
  if (!plantColNames.has('chill_hours_max')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN chill_hours_max INTEGER`);
  }
  if (!plantColNames.has('mature_height_ft_min')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN mature_height_ft_min REAL`);
  }
  if (!plantColNames.has('mature_height_ft_max')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN mature_height_ft_max REAL`);
  }
  if (!plantColNames.has('canopy_spread_ft_min')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN canopy_spread_ft_min REAL`);
  }
  if (!plantColNames.has('canopy_spread_ft_max')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN canopy_spread_ft_max REAL`);
  }
  if (!plantColNames.has('lifespan_years_min')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN lifespan_years_min INTEGER`);
  }
  if (!plantColNames.has('lifespan_years_max')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN lifespan_years_max INTEGER`);
  }
  if (!plantColNames.has('bearing_years_min')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN bearing_years_min INTEGER`);
  }
  if (!plantColNames.has('bearing_years_max')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN bearing_years_max INTEGER`);
  }
  if (!plantColNames.has('pruning_window_json')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN pruning_window_json TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!plantColNames.has('harvest_window_json')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN harvest_window_json TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!plantColNames.has('soil_preference_json')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN soil_preference_json TEXT NOT NULL DEFAULT '{}'`);
  }
  if (!plantColNames.has('risk_flags_json')) {
    sqlite.exec(`ALTER TABLE plant_templates ADD COLUMN risk_flags_json TEXT NOT NULL DEFAULT '[]'`);
  }

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS varieties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 1,
      plant_template_id INTEGER REFERENCES plant_templates(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      synonyms_json TEXT NOT NULL DEFAULT '[]',
      days_to_maturity_min INTEGER,
      days_to_maturity_max INTEGER,
      disease_resistance_json TEXT NOT NULL DEFAULT '[]',
      flavor_tags_json TEXT NOT NULL DEFAULT '[]',
      storage_life_days INTEGER,
      germination_min_days INTEGER,
      germination_max_days INTEGER,
      seed_depth_in REAL,
      row_spacing_in INTEGER,
      plant_spacing_in INTEGER,
      heat_tolerance_c REAL,
      frost_tolerance_c REAL,
      source_name TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      source_confidence TEXT NOT NULL DEFAULT 'medium',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_varieties_user_slug ON varieties(user_id, slug);
    CREATE INDEX IF NOT EXISTS idx_varieties_template ON varieties(plant_template_id);
    CREATE INDEX IF NOT EXISTS idx_varieties_user ON varieties(user_id);
  `);

  const plantingsColumns = sqlite.pragma('table_info(plantings)') as Array<{ name: string }>;
  const plantingsColNames = new Set(plantingsColumns.map(c => c.name));
  if (!plantingsColNames.has('variety_id')) {
    sqlite.exec(`ALTER TABLE plantings ADD COLUMN variety_id INTEGER REFERENCES varieties(id) ON DELETE SET NULL`);
  }

  const harvestColumns = sqlite.pragma('table_info(harvest_log)') as Array<{ name: string }>;
  const harvestColNames = new Set(harvestColumns.map(c => c.name));
  if (!harvestColNames.has('variety_id')) {
    sqlite.exec(`ALTER TABLE harvest_log ADD COLUMN variety_id INTEGER REFERENCES varieties(id) ON DELETE SET NULL`);
  }

  if (!taskColNames.has('variety_id')) {
    sqlite.exec(`ALTER TABLE tasks ADD COLUMN variety_id INTEGER REFERENCES varieties(id) ON DELETE SET NULL`);
  }

  const observationColumns = sqlite.pragma('table_info(observations)') as Array<{ name: string }>;
  const observationColNames = new Set(observationColumns.map(c => c.name));
  if (!observationColNames.has('variety_id')) {
    sqlite.exec(`ALTER TABLE observations ADD COLUMN variety_id INTEGER REFERENCES varieties(id) ON DELETE SET NULL`);
  }
  if (!observationColNames.has('parcel_id')) {
    sqlite.exec(`ALTER TABLE observations ADD COLUMN parcel_id INTEGER REFERENCES parcels(id) ON DELETE SET NULL`);
  }
  if (!observationColNames.has('zone_id')) {
    sqlite.exec(`ALTER TABLE observations ADD COLUMN zone_id INTEGER REFERENCES zones(id) ON DELETE SET NULL`);
  }

  const maintenanceColumns = sqlite.pragma('table_info(maintenance_records)') as Array<{ name: string }>;
  const maintenanceColNames = new Set(maintenanceColumns.map(c => c.name));
  if (!maintenanceColNames.has('parcel_id')) {
    sqlite.exec(`ALTER TABLE maintenance_records ADD COLUMN parcel_id INTEGER REFERENCES parcels(id) ON DELETE SET NULL`);
  }
  if (!maintenanceColNames.has('zone_id')) {
    sqlite.exec(`ALTER TABLE maintenance_records ADD COLUMN zone_id INTEGER REFERENCES zones(id) ON DELETE SET NULL`);
  }

  const listingColumns = sqlite.pragma('table_info(seed_listings)') as Array<{ name: string }>;
  const listingColNames = new Set(listingColumns.map(c => c.name));
  if (!listingColNames.has('variety_id')) {
    sqlite.exec(`ALTER TABLE seed_listings ADD COLUMN variety_id INTEGER REFERENCES varieties(id) ON DELETE SET NULL`);
  }

  sqlite.exec(`
    CREATE INDEX IF NOT EXISTS idx_seed_listings_variety_id ON seed_listings(variety_id);
    CREATE INDEX IF NOT EXISTS idx_plantings_variety_id ON plantings(variety_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_variety_id ON tasks(variety_id);
    CREATE INDEX IF NOT EXISTS idx_harvest_log_variety_id ON harvest_log(variety_id);
    CREATE INDEX IF NOT EXISTS idx_observations_variety_id ON observations(variety_id);
  `);

  const guideColumns = sqlite.pragma('table_info(guides)') as Array<{ name: string }>;
  const guideColNames = new Set(guideColumns.map(c => c.name));
  if (!guideColNames.has('summary')) {
    sqlite.exec(`ALTER TABLE guides ADD COLUMN summary TEXT NOT NULL DEFAULT ''`);
  }
  if (!guideColNames.has('category')) {
    sqlite.exec(`ALTER TABLE guides ADD COLUMN category TEXT NOT NULL DEFAULT 'general'`);
  }
  if (!guideColNames.has('hero_emoji')) {
    sqlite.exec(`ALTER TABLE guides ADD COLUMN hero_emoji TEXT NOT NULL DEFAULT '📘'`);
  }
  if (!guideColNames.has('tags_json')) {
    sqlite.exec(`ALTER TABLE guides ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!guideColNames.has('related_plant_slugs_json')) {
    sqlite.exec(`ALTER TABLE guides ADD COLUMN related_plant_slugs_json TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!guideColNames.has('content_markdown')) {
    sqlite.exec(`ALTER TABLE guides ADD COLUMN content_markdown TEXT NOT NULL DEFAULT ''`);
  }
  if (!guideColNames.has('source_name')) {
    sqlite.exec(`ALTER TABLE guides ADD COLUMN source_name TEXT NOT NULL DEFAULT ''`);
  }
  if (!guideColNames.has('source_url')) {
    sqlite.exec(`ALTER TABLE guides ADD COLUMN source_url TEXT NOT NULL DEFAULT ''`);
  }
  if (!guideColNames.has('is_featured')) {
    sqlite.exec(`ALTER TABLE guides ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0`);
  }

  // Reconcile irrigation_zones — columns added after the table was first created
  // are not picked up by CREATE TABLE IF NOT EXISTS on existing databases.
  const zoneColumns = sqlite.pragma('table_info(irrigation_zones)') as Array<{ name: string }>;
  const zoneColNames = new Set(zoneColumns.map(c => c.name));
  const addZoneCol = (name: string, def: string) => {
    if (!zoneColNames.has(name)) {
      sqlite.exec(`ALTER TABLE irrigation_zones ADD COLUMN ${name} ${def}`);
    }
  };
  addZoneCol('ha_entity_id', 'TEXT');
  addZoneCol('ha_controller_id', 'TEXT');
  addZoneCol('ha_zone_id', 'TEXT');
  addZoneCol('watering_status', "TEXT NOT NULL DEFAULT 'idle'");
  addZoneCol('last_duration_seconds', 'INTEGER');
  addZoneCol('last_watered_at', 'TEXT');
  addZoneCol('next_scheduled_at', 'TEXT');
  addZoneCol('ha_last_reported_state', 'TEXT');
  addZoneCol('ha_last_reported_at', 'TEXT');
  addZoneCol('si_bucket_entity_id', 'TEXT');
}
