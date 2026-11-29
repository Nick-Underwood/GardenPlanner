# Sprint 5A Variety Link Schema Spec

Parent issues:
- #55
- #59

## Objective

Introduce a canonical variety entity and add optional variety links across operational modules while preserving legacy data paths.

## New Table: `varieties`

Columns:

- `id` INTEGER PK AUTOINCREMENT
- `user_id` INTEGER NOT NULL DEFAULT 1
- `plant_template_id` INTEGER REFERENCES plant_templates(id) ON DELETE CASCADE
- `name` TEXT NOT NULL
- `slug` TEXT NOT NULL
- `synonyms_json` TEXT NOT NULL DEFAULT '[]'
- `days_to_maturity_min` INTEGER
- `days_to_maturity_max` INTEGER
- `disease_resistance_json` TEXT NOT NULL DEFAULT '[]'
- `flavor_tags_json` TEXT NOT NULL DEFAULT '[]'
- `storage_life_days` INTEGER
- `germination_min_days` INTEGER
- `germination_max_days` INTEGER
- `seed_depth_in` REAL
- `row_spacing_in` INTEGER
- `plant_spacing_in` INTEGER
- `heat_tolerance_c` REAL
- `frost_tolerance_c` REAL
- `source_name` TEXT NOT NULL DEFAULT ''
- `source_url` TEXT NOT NULL DEFAULT ''
- `source_confidence` TEXT NOT NULL DEFAULT 'medium'
- `notes` TEXT NOT NULL DEFAULT ''
- `created_at` TEXT NOT NULL DEFAULT datetime('now')
- `updated_at` TEXT NOT NULL DEFAULT datetime('now')

Indexes and constraints:

- unique `(user_id, slug)`
- `idx_varieties_template` on `(plant_template_id)`
- `idx_varieties_user` on `(user_id)`

## Additive Column Links

Add nullable `variety_id` columns:

- `seed_listings.variety_id` REFERENCES `varieties(id)` ON DELETE SET NULL
- `plantings.variety_id` REFERENCES `varieties(id)` ON DELETE SET NULL
- `tasks.variety_id` REFERENCES `varieties(id)` ON DELETE SET NULL
- `harvest_log.variety_id` REFERENCES `varieties(id)` ON DELETE SET NULL
- `observations.variety_id` REFERENCES `varieties(id)` ON DELETE SET NULL

Add indexes for each new FK column.

## Backfill Strategy

1. Seed candidate varieties from distinct tuples:
   - (`plant_template_id`, `seed_listings.variety_name`)
   - (`plant_template_id`, `plant_templates.cultivar`)
2. Normalize candidate names to slug:
   - lowercase
   - trim spaces
   - collapse punctuation/whitespace to hyphen
3. Insert canonical varieties for unique slugs per user.
4. Backfill `seed_listings.variety_id` by exact normalized name match.
5. Backfill `plantings.variety_id` where `plantings.plant_template_id` and linked seed source name can be inferred.
6. Do not hard-fail on unresolved links; leave null and log unresolved record counts.

## API Contract Additions

- Include optional `varietyId` in relevant request/response types.
- Add `GET /varieties` endpoint with filtering by `plantTemplateId`, `q`, and pagination.
- Add `GET /varieties/:id/context` endpoint aggregating linked seed listings, plantings, tasks, harvest, observations.

## Validation Rules

- `name` required for variety creation.
- `days_to_maturity_min <= days_to_maturity_max` when both provided.
- `germination_min_days <= germination_max_days` when both provided.
- `source_confidence` enum validation.
- Reject invalid JSON payload shapes for list-based fields.

## Testing Plan

- Migration test covering:
  - empty DB
  - populated DB with legacy cultivar/variety_name values
- API route tests:
  - variety create/list/get/context
  - linkage integrity checks
- E2E:
  - create/import variety
  - see variety chip in catalog
  - carry linkage through planting -> task/harvest views

## Risk Controls

- Add dry-run mode for backfill script with summary report.
- Emit unresolved-link metrics by table.
- Maintain legacy fields until linkage completeness target is reached.
- Roll-forward only in first rollout; defer destructive cleanup to later sprint.
