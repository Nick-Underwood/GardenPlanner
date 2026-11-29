# Sprint 4A Taxonomy Schema Spec

Parent issues:
- #52
- #56

## Objective

Add tree/cultivar-grade taxonomy depth to the catalog using additive schema changes, with no destructive migration steps in the first rollout.

## Additive Schema Changes

Target table: `plant_templates`

Add columns:

- `plant_type` TEXT NOT NULL DEFAULT 'annual'
  - Allowed values: annual, perennial, shrub, tree, vine, groundcover
- `genus_name` TEXT NOT NULL DEFAULT ''
- `species_name` TEXT NOT NULL DEFAULT ''
- `rootstock` TEXT NOT NULL DEFAULT ''
- `pollination_type` TEXT NOT NULL DEFAULT 'self_fertile'
  - Allowed values: self_fertile, cross_required, wind, insect
- `chill_hours_min` INTEGER
- `chill_hours_max` INTEGER
- `mature_height_ft_min` REAL
- `mature_height_ft_max` REAL
- `canopy_spread_ft_min` REAL
- `canopy_spread_ft_max` REAL
- `lifespan_years_min` INTEGER
- `lifespan_years_max` INTEGER
- `bearing_years_min` INTEGER
- `bearing_years_max` INTEGER
- `pruning_window_json` TEXT NOT NULL DEFAULT '[]'
- `harvest_window_json` TEXT NOT NULL DEFAULT '[]'
- `soil_preference_json` TEXT NOT NULL DEFAULT '{}'
- `risk_flags_json` TEXT NOT NULL DEFAULT '[]'

## New Supporting Tables

### `plant_varieties`

Purpose: canonical variety records per template.

Columns:
- `id` INTEGER PK AUTOINCREMENT
- `user_id` INTEGER NOT NULL DEFAULT 1
- `plant_template_id` INTEGER NOT NULL REFERENCES plant_templates(id) ON DELETE CASCADE
- `name` TEXT NOT NULL
- `slug` TEXT NOT NULL
- `synonyms_json` TEXT NOT NULL DEFAULT '[]'
- `notes` TEXT NOT NULL DEFAULT ''
- `created_at` TEXT NOT NULL DEFAULT datetime('now')
- `updated_at` TEXT NOT NULL DEFAULT datetime('now')

Indexes:
- `idx_plant_varieties_user` on `(user_id)`
- `idx_plant_varieties_template` on `(plant_template_id)`
- unique `(user_id, plant_template_id, slug)`

### `plant_pollination_compatibility`

Purpose: directed compatibility mapping between plant templates.

Columns:
- `id` INTEGER PK AUTOINCREMENT
- `user_id` INTEGER NOT NULL DEFAULT 1
- `plant_template_id` INTEGER NOT NULL REFERENCES plant_templates(id) ON DELETE CASCADE
- `compatible_template_id` INTEGER NOT NULL REFERENCES plant_templates(id) ON DELETE CASCADE
- `compatibility_type` TEXT NOT NULL DEFAULT 'supports'
  - Allowed values: supports, required, incompatible
- `notes` TEXT NOT NULL DEFAULT ''
- `created_at` TEXT NOT NULL DEFAULT datetime('now')
- `updated_at` TEXT NOT NULL DEFAULT datetime('now')

Indexes:
- `idx_pollination_src` on `(plant_template_id)`
- `idx_pollination_dst` on `(compatible_template_id)`
- unique `(user_id, plant_template_id, compatible_template_id)`

### `plant_guide_sections`

Purpose: structured guide content sections with completeness tracking.

Columns:
- `id` INTEGER PK AUTOINCREMENT
- `user_id` INTEGER NOT NULL DEFAULT 1
- `plant_template_id` INTEGER NOT NULL REFERENCES plant_templates(id) ON DELETE CASCADE
- `section_key` TEXT NOT NULL
  - Example keys: quick_profile, site_selection, planting_workflow, seasonal_matrix, pest_disease, pruning_training, harvest_storage, troubleshooting
- `title` TEXT NOT NULL
- `content_markdown` TEXT NOT NULL DEFAULT ''
- `source_name` TEXT NOT NULL DEFAULT ''
- `source_url` TEXT NOT NULL DEFAULT ''
- `source_confidence` TEXT NOT NULL DEFAULT 'medium'
- `reviewed_at` TEXT
- `reviewer` TEXT NOT NULL DEFAULT ''
- `created_at` TEXT NOT NULL DEFAULT datetime('now')
- `updated_at` TEXT NOT NULL DEFAULT datetime('now')

Indexes:
- `idx_guide_sections_template` on `(plant_template_id)`
- unique `(user_id, plant_template_id, section_key)`

## Migration Plan

1. Add new columns to `plant_templates` with defaults.
2. Create three new tables and indexes.
3. Backfill initial `plant_type` values from current category mapping:
   - tree -> tree
   - shrub -> shrub
   - fruit -> perennial
   - herb -> annual
   - vegetable -> annual
   - cover -> groundcover
4. Backfill basic `species_name` and `genus_name` as empty (manual/content import later).
5. No column drops or renames in this sprint.

## Compatibility Requirements

- Keep existing API response fields unchanged; add new fields only.
- Continue supporting existing `cultivar` and `variety_name` text fields.
- Avoid forcing immediate front-end adoption of new columns.

## Validation Rules (Server)

- Numeric range checks:
  - min <= max pairs
  - chill hours non-negative
  - height/spread positive when provided
- Enum checks for `plant_type`, `pollination_type`, `source_confidence`
- JSON text fields must parse to expected shape

## Testing Plan

- Migration smoke test against non-empty DB.
- Route contract tests:
  - create/update/list/detail with new taxonomy fields
  - invalid enum/range rejection
- Build verification:
  - api test + build
  - web check + build (no immediate UI dependency)

## Rollback and Safety

- Roll-forward preferred.
- If rollback required, disable use of new fields at API layer; do not drop tables in same release window.
- Capture migration timing and failures in startup logs.
