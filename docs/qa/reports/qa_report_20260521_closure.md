# QA Closure Report - 2026-05-21

## Scope

Final QA closure pass for GardenPlanner Map Studio, guide UI primitives, and variety pipeline work.

## Forgejo Closure Status

All currently open Forgejo issues for this repo were actioned and closed in Forgejo during the final pass.

Closed issue groups:

- Map Studio foundations and delivery: #63-#79
- Guide UI primitives: #58
- Variety visibility and pivot: #61
- Variety import and merge pipeline: #60
- Variety linkage/core coverage: #59
- Supporting backlog items already implemented: #48, #52, #55, #56

Final Forgejo open issue count at completion: 0

## Validation Evidence

Latest local validation run passed:

- API build: pass
- Web type check: pass
- Web targeted tests: pass

Targeted test files verified:

- `web/src/lib/varieties/pivot.test.ts`
- `web/src/lib/guides/primitives.test.ts`
- `web/src/lib/routes/analysisMode.test.ts`

## Delivered Coverage

### Guide UI Primitives

- Added timeline, matrix, and decision card primitives for plant detail pages.
- Verified keyboard navigation behavior for decision cards.
- Added component tests for guide primitives.

### Variety Visibility and Pivot

- Added a variety pivot page.
- Added variety filtering to Tasks and Harvest views.
- Added depletion/reorder hints for variety coverage.
- Added navigation entry for the pivot page.

### Variety Import Pipeline

- Added normalized variety import endpoint with merge support.
- Added web client wiring and import UI for pivot flow.
- Added tests for the variety pivot and import-related helpers.

## Residual Risk

- The closed items were verified locally and actioned in Forgejo, but future changes to variety or guide schemas should add targeted API tests alongside UI changes.
- If new QA findings are produced later, they should be synced through `scripts/Run-QA-Process.ps1` and then actioned into Forgejo before release.
