-- Migration: Catalog taxonomy expansion + canonical varieties
-- Purpose: Sprint 4A and 5A additive schema foundation
-- Version: 2026.5.0
-- Date: 2026-04-28

-- ─────────────────────────────────────────────────────────────────────────────
-- plant_templates additive taxonomy columns
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE plant_templates ADD COLUMN plant_type TEXT NOT NULL DEFAULT 'annual';
ALTER TABLE plant_templates ADD COLUMN genus_name TEXT NOT NULL DEFAULT '';
ALTER TABLE plant_templates ADD COLUMN species_name TEXT NOT NULL DEFAULT '';
ALTER TABLE plant_templates ADD COLUMN rootstock TEXT NOT NULL DEFAULT '';
ALTER TABLE plant_templates ADD COLUMN pollination_type TEXT NOT NULL DEFAULT 'self_fertile';
ALTER TABLE plant_templates ADD COLUMN chill_hours_min INTEGER;
ALTER TABLE plant_templates ADD COLUMN chill_hours_max INTEGER;
ALTER TABLE plant_templates ADD COLUMN mature_height_ft_min REAL;
ALTER TABLE plant_templates ADD COLUMN mature_height_ft_max REAL;
ALTER TABLE plant_templates ADD COLUMN canopy_spread_ft_min REAL;
ALTER TABLE plant_templates ADD COLUMN canopy_spread_ft_max REAL;
ALTER TABLE plant_templates ADD COLUMN lifespan_years_min INTEGER;
ALTER TABLE plant_templates ADD COLUMN lifespan_years_max INTEGER;
ALTER TABLE plant_templates ADD COLUMN bearing_years_min INTEGER;
ALTER TABLE plant_templates ADD COLUMN bearing_years_max INTEGER;
ALTER TABLE plant_templates ADD COLUMN pruning_window_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE plant_templates ADD COLUMN harvest_window_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE plant_templates ADD COLUMN soil_preference_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE plant_templates ADD COLUMN risk_flags_json TEXT NOT NULL DEFAULT '[]';

-- Initial type backfill from existing category values
UPDATE plant_templates
SET plant_type = CASE category
  WHEN 'tree' THEN 'tree'
  WHEN 'shrub' THEN 'shrub'
  WHEN 'cover' THEN 'groundcover'
  WHEN 'fruit' THEN 'perennial'
  WHEN 'herb' THEN 'annual'
  ELSE 'annual'
END
WHERE plant_type IS NULL OR plant_type = '' OR plant_type = 'annual';

-- ─────────────────────────────────────────────────────────────────────────────
-- varieties canonical table
-- ─────────────────────────────────────────────────────────────────────────────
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

-- ─────────────────────────────────────────────────────────────────────────────
-- guide and compatibility helper tables
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS plant_pollination_compatibility (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL DEFAULT 1,
  plant_template_id INTEGER NOT NULL REFERENCES plant_templates(id) ON DELETE CASCADE,
  compatible_template_id INTEGER NOT NULL REFERENCES plant_templates(id) ON DELETE CASCADE,
  compatibility_type TEXT NOT NULL DEFAULT 'supports',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, plant_template_id, compatible_template_id)
);

CREATE INDEX IF NOT EXISTS idx_pollination_src ON plant_pollination_compatibility(plant_template_id);
CREATE INDEX IF NOT EXISTS idx_pollination_dst ON plant_pollination_compatibility(compatible_template_id);

CREATE TABLE IF NOT EXISTS plant_guide_sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL DEFAULT 1,
  plant_template_id INTEGER NOT NULL REFERENCES plant_templates(id) ON DELETE CASCADE,
  section_key TEXT NOT NULL,
  title TEXT NOT NULL,
  content_markdown TEXT NOT NULL DEFAULT '',
  source_name TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  source_confidence TEXT NOT NULL DEFAULT 'medium',
  reviewed_at TEXT,
  reviewer TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, plant_template_id, section_key)
);

CREATE INDEX IF NOT EXISTS idx_guide_sections_template ON plant_guide_sections(plant_template_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- variety foreign-key links across operational tables
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE seed_listings ADD COLUMN variety_id INTEGER REFERENCES varieties(id) ON DELETE SET NULL;
ALTER TABLE plantings ADD COLUMN variety_id INTEGER REFERENCES varieties(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN variety_id INTEGER REFERENCES varieties(id) ON DELETE SET NULL;
ALTER TABLE harvest_log ADD COLUMN variety_id INTEGER REFERENCES varieties(id) ON DELETE SET NULL;
ALTER TABLE observations ADD COLUMN variety_id INTEGER REFERENCES varieties(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_seed_listings_variety_id ON seed_listings(variety_id);
CREATE INDEX IF NOT EXISTS idx_plantings_variety_id ON plantings(variety_id);
CREATE INDEX IF NOT EXISTS idx_tasks_variety_id ON tasks(variety_id);
CREATE INDEX IF NOT EXISTS idx_harvest_log_variety_id ON harvest_log(variety_id);
CREATE INDEX IF NOT EXISTS idx_observations_variety_id ON observations(variety_id);

-- Seed baseline varieties from distinct listing and template data
INSERT OR IGNORE INTO varieties (user_id, plant_template_id, name, slug)
SELECT
  COALESCE(sl.user_id, 1),
  sl.plant_template_id,
  sl.variety_name,
  lower(replace(replace(trim(sl.variety_name), ' ', '-'), '--', '-'))
FROM seed_listings sl
WHERE sl.variety_name IS NOT NULL AND trim(sl.variety_name) <> '';

INSERT OR IGNORE INTO varieties (user_id, plant_template_id, name, slug)
SELECT
  COALESCE(pt.user_id, 1),
  pt.id,
  pt.cultivar,
  lower(replace(replace(trim(pt.cultivar), ' ', '-'), '--', '-'))
FROM plant_templates pt
WHERE pt.cultivar IS NOT NULL AND trim(pt.cultivar) <> '';

-- Backfill seed listing variety links where names normalize exactly
UPDATE seed_listings
SET variety_id = (
  SELECT v.id
  FROM varieties v
  WHERE v.user_id = seed_listings.user_id
    AND v.plant_template_id = seed_listings.plant_template_id
    AND v.slug = lower(replace(replace(trim(seed_listings.variety_name), ' ', '-'), '--', '-'))
  LIMIT 1
)
WHERE seed_listings.variety_id IS NULL
  AND seed_listings.variety_name IS NOT NULL
  AND trim(seed_listings.variety_name) <> '';
