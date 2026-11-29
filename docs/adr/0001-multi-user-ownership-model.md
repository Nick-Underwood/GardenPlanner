# ADR 0001: Multi-User Ownership Model

Date: 2026-04-21
Status: Proposed

## Context

The current platform assumes a single logical user with implicit ownership and default user_id = 1. We need a migration path to support individuals, families, and organizations without breaking self-hosted single-user installs.

## Decision

Introduce a three-layer ownership model:

1. Principal
- Represents an authenticated identity.
- Can be a user account or service account.

2. Workspace
- Top-level ownership boundary for data visibility.
- A workspace can represent a household, farm team, or org.

3. Membership and Role
- Principal belongs to workspace with role.
- Initial roles: owner, manager, editor, viewer.

Entity ownership:
- Add workspace_id to all user-owned tables.
- Keep created_by principal id where useful for auditing.
- Keep user_id temporarily for backward compatibility during migration.

Authorization rules:
- Reads and writes are scoped by workspace_id.
- Role matrix controls mutation capability.
- Feature flags and entitlements resolve at workspace level.

## Migration Path

Phase 1: Dual-write compatibility
- Add workspace_id nullable columns and indexes.
- On write, populate user_id and workspace_id.
- On read, filter by workspace_id if present, otherwise fallback to user_id.

Phase 2: Backfill
- Create a default workspace per current user.
- Backfill workspace_id in all rows.
- Validate counts and orphan checks in migration scripts.

Phase 3: Enforce
- Make workspace_id non-null.
- Remove fallback reads by user_id.
- Keep user_id only where business semantics require actor identity.

## Consequences

Benefits:
- Clear tenant boundary and scalable collaboration model.
- Supports org-level plans and per-workspace entitlements.

Tradeoffs:
- Requires migration on all tables and route queries.
- Temporary dual-read logic increases complexity until cutover.

## Rollout Notes

- Keep single-user self-hosted default path by auto-creating a workspace during first-run bootstrap.
- Add CI checks for missing workspace filters in new query code.
