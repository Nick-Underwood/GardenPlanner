# Multi-User Migration Guide

## Overview

GardenPlanner is transitioning from single-user to multi-user deployments. This guide covers the migration path for existing self-hosted deployments.

## Current State

- All entities scoped to `user_id` with DEFAULT 1
- Single hardcoded user in session context
- No authentication layer

## New State (Post-Migration)

- Explicit `users` table with email/password/roles
- Optional `organizations` table for shared gardens
- `entitlement_plans` for feature flags and subscription tiers
- Request authentication resolves `userId` from session/token

## Migration Steps

### Step 1: Add New Tables
```bash
sqlite3 api/data/garden.db < api/db/migrations/0002_add_multi_user_support.sql
```

This creates:
- `users` (with default admin@local user)
- `organizations` (optional)
- `org_users` (membership)
- `entitlement_plans` (feature flags)

### Step 2: Verify Data Integrity
```bash
sqlite3 api/data/garden.db << EOF
SELECT COUNT(*) as user_count FROM users;
SELECT COUNT(*) as org_count FROM organizations;
SELECT tier FROM entitlement_plans WHERE user_id = 1;
EOF
```

### Step 3: Update Application Configuration

Set environment variables (or leave defaults for single-user mode):
```env
# Optional: multi-user features enabled flag
AUTH_ENABLED=false  # Leave false for single-user; set true to enable auth gates

# Optional: OIDC/OAuth provider (for future multi-user SaaS)
OIDC_ISSUER=https://auth.example.com
OIDC_CLIENT_ID=...
OIDC_CLIENT_SECRET=...
```

### Step 4: Restart API
```bash
docker-compose restart api
```

Existing requests with `resolveRequestUserId()` will return user_id = 1 (backward compatible).

## Rollback

If migration fails:
```bash
sqlite3 api/data/garden.db "DROP TABLE IF EXISTS users, organizations, org_users, entitlement_plans;"
```

Restart API to continue on old schema (routes will error on auth endpoints, but core functionality intact).

## Future Enablement

Once multi-user is ready for production:
1. Add authentication endpoints (`POST /auth/login`)
2. Enable `AUTH_ENABLED=true`
3. Migrate users to explicit accounts
4. Add org management UI

For now, single-user deployments work unchanged with default user_id = 1.
