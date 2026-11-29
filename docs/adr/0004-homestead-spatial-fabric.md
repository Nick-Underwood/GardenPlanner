# ADR-0004: Homestead-Scale Spatial Fabric

## Status

**Phase H1 Implemented** — 2026-07-12

Schema, API routes, frontend types/stores, and settings UI complete. See [ARCHITECTURE.md](../../ARCHITECTURE.md#spatial-hierarchy-phase-h1) for details.

Accepted

## Context

The current map experience is still centered on a single finite grid. That model is useful for bed-level planning but it does not scale to whole-property operations where users need to manage:

- multiple parcels and outbuildings
- orchards, pasture, water, fencing, and access routes
- activity at different zoom levels (acre view, zone view, bed view)
- long-lived infrastructure assets and maintenance history

To support true homestead-wide management, the map model must evolve from grid-as-primary to space-as-primary.

## Decision

Adopt a multi-scale spatial fabric where the grid becomes one analysis layer, not the core world model.

### 1) World Coordinate Model

- Introduce a persistent homestead coordinate space anchored to geo origin and rotation.
- Store geometry in world space with explicit units.
- Keep existing grid cells as a derived projection for bed-level analysis.

### 2) Hierarchical Spatial Domains

- Homestead: top-level boundary and metadata
- Parcel: named land sections (field, orchard block, woods, creek edge)
- Zone: operational units inside parcels (grazing cell, row block, irrigation sector)
- Bed/Grid Surface: fine-grain planning overlays where needed

### 3) Layer Taxonomy

- Base layers: boundary, terrain, access, structures, utilities
- Operational layers: crops, livestock rotation, irrigation, maintenance, work orders
- Analysis layers: sun, slope, water flow, recommendations, risk findings

### 4) Interaction Model

- Infinite pan/zoom canvas for large properties
- Viewport level-of-detail rendering and culling
- Context-aware tools that change by zoom level and active layer

### 5) Entity System Expansion

- Treat entities as first-class operational assets:
  - structure, fence, path, utility run, water point, tree row, paddock gate
- Maintain links between spatial entities and task/maintenance/observation records.

## Implementation Plan

### Phase H1: Spatial Foundations

- Add homestead, parcel, and zone tables.
- Add geometry contract with explicit coordinate space metadata.
- Add migration-safe bootstrap and ALTER paths.

### Phase H2: Multi-Scale Canvas

- Add viewport transform state (pan, zoom, scale mode).
- Add level-of-detail renderer for entity subsets.
- Keep current grid renderer as bed-level plugin.

### Phase H3: Cross-Module Operations

- Link tasks, maintenance, and observations directly to homestead entities.
- Add Today queue filters by parcel/zone/asset.

### Phase H4: Intelligence at Property Scale

- Expand recommendation and estimate endpoints to parcel and zone scope.
- Add whole-homestead rollout plans (seasonal rotations, water plans, infrastructure upgrades).

## Compatibility

- Existing gardens remain valid and load as bed-level zones in a default parcel.
- Existing design entities are migrated to the new coordinate contract without data loss.
- Existing quick-paint workflows continue for focused bed planning.

## Guardrails

- Never make grid the only editable spatial representation.
- New map features must declare their target scale (homestead, parcel, zone, bed).
- Every spatial feature must work with pan/zoom and preserve interaction performance at large extents.

## Consequences

- Short-term complexity increases due to multi-scale state management.
- Long-term product ceiling rises from garden planner to full homestead operations platform.
- This directly aligns with Acreline's operations-first positioning.
