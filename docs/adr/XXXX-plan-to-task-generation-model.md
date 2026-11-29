# ADR-XXXX: Plan-to-Task Generation Model

## Status

Proposed

## Context

GardenPlanner now supports explicit plan-to-task generation from the active Design Document, with a focus on trust, idempotency, and user review. The model covers source identity, regeneration, stale-draft handling, conflict policy, and UI commit flow. This decision is hard to reverse, surprising without context, and the result of real trade-offs.

## Decision

- **Source of Truth:** Tasks are generated only from the current active Design Document, not from Snapshots.
- **Explicit Generation:** Task generation is always triggered by explicit user action, never automatically on save or edit.
- **Draft Review:** Generated tasks are prepared in a draft batch, which users can review and edit before committing.
- **Partial Commit:** Users may commit any subset of draft tasks; uncommitted items remain in the draft batch until dismissed or replaced by regeneration.
- **Revision Binding:** Draft batches are bound to the design revision that generated them. If the design changes, the draft is marked stale and blocked from further commit.
- **Stale Draft Banner:** Stale drafts show a banner with source revision, current revision, count of committed items, and a regenerate action.
- **Idempotency:** Each generated task carries a stable source reference (design doc, revision, entity key). Regeneration upserts, creates, or soft-closes as needed.
- **Soft-Close:** Stale generated tasks are marked done with a system note and moved out of active views.
- **Conflict Policy:** User edits to generated tasks are preserved by default; generator updates only system-owned fields. Conflicts are flagged for review.
- **Scope:** Generation defaults to the narrowest explicit scope (selection, zone, parcel, layer, full design).
- **Eligibility:** Only entities explicitly marked actionable generate baseline tasks. Actionable intent is an explicit property, defaulting to off.
- **Bulk Actions:** Bulk-enable actionable intent is supported by scope; single-entity toggles live in the inspector.
- **Preview:** Before draft review, a summary preview is shown with lightweight adjustment controls.

## Consequences

- Users have full control and trust in what becomes a task.
- Regeneration is safe, idempotent, and auditable.
- The workflow is explicit, reviewable, and supports partial operationalization.
- Schema, API, and UI contracts are now tightly coupled to this model.

## Alternatives Considered

- All-or-nothing commit: rejected for lack of flexibility.
- Auto-generation on save: rejected for trust and noise reasons.
- Inferred actionable intent: rejected for brittleness.

## See Also

- CONTEXT.md (glossary terms)
- Map Studio UI design docs
