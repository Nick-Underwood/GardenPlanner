# ADR-0001: Multi-Tenancy Architecture Decision

## Status
**ACCEPTED** — Single-tenant mode with userId DEFAULT 1

## Context
The GardenPlanner schema includes userId on 20 tables with DEFAULT 1, marked with TODO comments suggesting potential multi-tenancy refactoring.

## Decision
Maintain single-tenant mode with userId DEFAULT 1 forever.

### Rationale
1. **Target audience**: The tool is designed for personal/family use, not commercial multi-tenant SaaS.
2. **Complexity cost**: Implementing full multi-tenancy requires user authentication, session management, and all 20 tables need consistent userId queries.
3. **Current fit**: The garden planner is used by single users with single gardens.
4. **Migration path**: The userId column exists, so future expansion is possible if demand arises.

## Implementation
- Replace // TODO: multi-tenancy — remove DEFAULT 1, populate from session with: // ADR-0001: Single-tenant mode. userId DEFAULT 1 is permanent.
- This removes the TODO debt while documenting the architectural choice.

## Consequences
- Simpler code, fewer edge cases
- Single user = single garden assumption maintained
- Future multi-tenancy would require significant refactoring
