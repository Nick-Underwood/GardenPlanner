# ADR-0002: Multi-User Ownership Model

## Status: Proposed

## Context

GardenPlanner is transitioning from single-user (hardcoded `user_id = 1`) to multi-user/multi-household deployments. This requires:

1. User identity and authentication
2. Ownership scoping for all entities
3. Permission boundaries for shared access (teams/households)
4. Premium tier entitlements tied to accounts/orgs

## Decision

Implement a hierarchical ownership model:

```
User (identity)
  ├─ OrgUser (role: owner|admin|member)
  └─ Personal Garden (owned by user)

Organization (optional team/household)
  ├─ SharedGarden (shared entity)
  ├─ OrgUser (role assignments)
  └─ EntitlementPlan (premium features)
```

### Tables

#### users
- `id` (primary key)
- `email` (unique)
- `passwordHash` (optional; disabled for API-key-only mode)
- `createdAt`, `updatedAt`

#### organizations (optional)
- `id` (primary key)
- `name`
- `ownerId` (FK → users)
- `slug` (unique)
- `createdAt`, `updatedAt`

#### org_users
- `id` (primary key)
- `orgId` (FK → organizations)
- `userId` (FK → users)
- `role` (owner|admin|member)
- `joinedAt`

#### entitlement_plans
- `id` (primary key)
- `orgId` (nullable; if null = personal account default)
- `tier` (free|pro|enterprise)
- `features` (JSON array of feature flags)
- `expiresAt` (nullable; if null = indefinite)

### Backward Compatibility

Existing deployments treat `user_id = 1` as the default personal account:

1. On first auth, create `User.id = 1` with email = `admin@local`
2. Assign all existing entities to `user_id = 1`
3. No org needed; single-user operation continues

### API Impact

- Authentication endpoint: `POST /auth/login` (returns session/API key)
- Context: `resolveRequestUserId(request)` returns authenticated user or error
- Mutation routes already scope by `userId` via `eq(table.userId, userId)`

## Consequences

**Positive:**
- Households and teams can share gardens and workflows
- Premium tiers can be enforced per org
- Clear data ownership and privacy boundaries

**Negative:**
- Multi-user migration requires data hygiene (all entities must have valid user_id)
- Account lifecycle hooks needed for cleanup
- Session/token management adds complexity

## Notes

- Self-hosted deployments can remain single-user indefinitely
- Multi-tenant SaaS deployments use `orgId` for isolation
- Feature flags tied to entitlements via `entitlement_plans`
