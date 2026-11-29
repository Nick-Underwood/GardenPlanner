# Sprint 4-5 Execution Blueprint

This document operationalizes Sprint 4 and Sprint 5 into implementable architecture, migration, and UX workstreams.

## Scope Guardrails

- Preserve current API contracts where possible; use additive schema changes first.
- Use migration-safe roll-forward strategy; avoid destructive rewrites in early milestones.
- Keep frontend resilient to mixed data states during backfill.
- Maintain accessibility and mobile-first interaction quality as non-optional criteria.

## Sprint 4: Plant/Tree Catalog Completion + In-Depth Guides

### Milestone 4A: Taxonomy and Catalog Data Model

Proposed additive schema extensions to `plant_templates`:

- `plantType` (tree, shrub, perennial, annual, vine, groundcover)
- `speciesName` (botanical species)
- `genusName`
- `rootstock` (for grafted trees)
- `pollinationType` (self_fertile, cross_required, wind, insect)
- `chillHoursMin`, `chillHoursMax`
- `canopySpreadFtMin`, `canopySpreadFtMax`
- `matureHeightFtMin`, `matureHeightFtMax`
- `lifespanYearsMin`, `lifespanYearsMax`
- `bearingYearsMin`, `bearingYearsMax`
- `pruningWindowJson` (month ranges)
- `harvestWindowJson` (month ranges)
- `soilPreferenceJson` (drainage, pH range, texture)
- `riskFlagsJson` (drought, frost, blight pressure)

Supporting entities:

- `plant_varieties` (canonical variety records tied to a template)
- `plant_pollination_compatibility` (pair mappings with notes)
- `plant_guide_sections` (structured guide sections with completeness tracking)

### Milestone 4B: Guide Content Standard

Required guide sections for each catalog item:

- Quick profile
- Site selection
- Planting workflow
- Seasonal care matrix
- Pest/disease prevention
- Pruning/training
- Harvest/storage
- Recovery/troubleshooting

Guide quality metadata:

- `sourceName`, `sourceUrl`, `sourceConfidence`, `reviewedAt`, `reviewer`
- `guideCompletenessScore` (0-100)
- `guideMissingSectionsJson`

### Milestone 4C: UI Architecture

Core UI primitives (reusable):

- Lifecycle timeline component
- Month matrix component
- Decision path accordion (if/then)
- Risk flag badges + remediation cards
- Pollination compatibility graph/list
- Spacing/canopy projection widget

Best-practice UX requirements:

- Keyboard operable interactions and visible focus states
- Semantic headings and landmark layout
- Mobile single-column narrative mode
- Desktop dense split-panel mode
- Explicit loading, empty, and recovery states

### Milestone 4D: Validation and Release

- API route tests for new catalog fields and guide sections
- Frontend component tests for guide primitives
- E2E scenario: tree detail page with complete guide + compatibility section
- Performance budget checks on heavy guide pages

## Sprint 5: Seeding and Catalog Variety Polish

### Milestone 5A: Variety as Core Domain Entity

Proposed schema additions:

- `varieties` table:
  - `id`, `userId`, `plantTemplateId`, `name`, `slug`, `synonymsJson`
  - `daysToMaturityMin/Max`, `diseaseResistanceJson`, `flavorTagsJson`
  - `storageLifeDays`, `germinationMinDays`, `germinationMaxDays`
  - `seedDepthIn`, `rowSpacingIn`, `plantSpacingIn`
  - `heatToleranceC`, `frostToleranceC`
  - `sourceName`, `sourceUrl`, `sourceConfidence`
- Add optional `varietyId` to:
  - `seed_listings`
  - `plantings`
  - `tasks`
  - `harvest_log`
  - `observations`

### Milestone 5B: Import and Normalization Pipeline

Import stages:

1. Structural validation (required fields, enum safety)
2. Semantic validation (range checks, naming constraints)
3. Canonicalization (case, punctuation, synonym folding)
4. Duplicate detection and merge candidate scoring
5. Commit with audit log entries

Operator tooling:

- Import report with row-level errors
- Merge review queue
- Explainable confidence score for duplicate candidates

### Milestone 5C: Cross-Module Visibility and Workflow

UI integration points:

- Variety chip in catalog cards and details
- Variety filters in seeds, tasks, calendar, harvest, observations
- Variety pivot page (all linked records across modules)

Seeding polish:

- Variety-aware succession presets
- Inventory depletion forecasting based on planned sowings
- Reorder recommendations with lead-time hints

### Milestone 5D: Migration and Risk Controls

Migration strategy:

- Add nullable `varietyId` columns first
- Backfill from `seed_listings.varietyName` and `plant_templates.cultivar`
- Preserve legacy values until full linkage confidence

Risk controls:

- Backfill dry-run mode with summary diff
- Roll-forward toggles for unresolved links
- Metrics for import failures and orphan linkage rates

## Cross-Sprint Delivery Plan

### Phase 1 (Week 1)

- Finalize data contracts
- Create migrations (additive only)
- Scaffold API route updates for new fields

### Phase 2 (Week 2)

- Implement guide and variety UI primitives
- Add import parser and validation layers
- Start E2E and contract test expansion

### Phase 3 (Week 3)

- Execute backfill in controlled mode
- Validate metrics and perform UX polish
- Complete rollout docs and runbooks

## Test Matrix

- Unit: validation, normalization, merge scoring
- Integration: route contracts and migration behavior
- Component: guide/variety UI primitives
- E2E: import -> catalog -> seeding -> task/harvest/observation linkage

## Open Technical Decisions

- Whether to store compatibility as directed edges or tag-based constraints
- How aggressively to normalize variety names during import
- Whether to expose confidence score tuning as admin settings

## Definition of Done

- Sprint 4 and Sprint 5 umbrella issues decomposed into child tasks
- Schema migration and rollback steps documented
- Full lint/test/build/E2E pipeline green
- No unresolved high-severity migration or data-integrity risks
