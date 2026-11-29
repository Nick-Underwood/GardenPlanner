# ADR-0003: Phase 3 and Phase 4 Implementation Architecture

## Status: Accepted

## Context

GardenPlanner Phase 2 (Intelligence Layer) has concluded successfully with trend insights and guide-to-action templates. Phase 3 (Reliability) and Phase 4 (Commercial) roadmaps now begin.

This ADR captures architectural decisions across both phases to ensure coherent, backward-compatible evolution toward a production-grade, multi-user, commercially-viable system.

## Phase 3: Reliability (Foundation)

### Goals
1. **API Validation Hardening** — Explicit schema validation on all mutation routes
2. **OpenAPI Documentation** — Complete API contracts with examples
3. **CI Security Gates** — Automated vulnerability and quality checks
4. **Backup & Restore** — Automated data integrity verification

### Decisions

#### Decision 1: Validation Pattern (Issue #39)
**Problem:** Mutation routes accept unchecked `request.body`, risking silent data corruption.

**Solution:** Establish lightweight validation layer:
- Reuse existing `validate.ts` utilities (asInt, asBool, asDate, etc.)
- Validate all route parameters before use
- Return normalized error envelope `{ error, code, statusCode }`
- No external schema validator (minimal dependencies)

**Implementation:**
```typescript
// Example pattern
const userId = asInt(body.userId);
if (userId === null || userId <= 0) {
  return badRequest(reply, 'userId must be a positive integer');
}
```

**Consequences:**
- All 18+ mutation routes require explicit validation
- Error messages are consistent and developer-friendly
- No performance impact (lightweight coercion)

#### Decision 2: OpenAPI Coverage (Issue #40)
**Problem:** Swagger UI exists but lacks endpoint examples and detailed schemas.

**Solution:**
- Add `schema` and `example` to each route handler via Fastify swagger decorators
- Document request/response shapes explicitly
- Include use-case descriptions and error codes
- Auto-generate from code via Fastify plugins

**Consequences:**
- Swagger UI becomes source of truth for API behavior
- Client code generation possible via OpenAPI tooling
- Maintenance burden: keep decorators in sync with code

#### Decision 3: CI Security Gates (Issue #41)
**Problem:** No automated checks prevent regressions (build failures, vulnerabilities, lint).

**Solution:** Create `.github/workflows/security-gates.yml`:
- TypeScript build check (npm run build)
- SvelteKit check (npm run check)
- Web tests (npm test)
- Trivy dependency scanning (vulnerability detection)
- npm audit for moderate/high severity
- Release gate: require all checks before tagging v* versions

**Implementation:**
```yaml
release-gate:
  needs: [build-api, build-web, test-web, security-api, security-web]
  if: startsWith(github.ref, 'refs/tags/v')
```

**Consequences:**
- CI/CD pipeline becomes enforcement mechanism
- Tags require green status
- Non-blocking audit warnings (info-level)

#### Decision 4: Backup/Restore Automation (Issue #42)
**Problem:** No repeatable way to verify backups work.

**Solution:** Create dual-platform backup drill scripts:
- Linux shell: `scripts/backup-drill.sh`
- Windows PowerShell: `scripts/backup-drill.ps1`
- Workflow: backup → test-restore → verify integrity → cleanup
- Outputs backup metadata and exit status for CI artifacts

**Implementation:**
```bash
# Verify backup valid via SQLite integrity check
sqlite3 "$RESTORE_PATH" "PRAGMA integrity_check;"
```

**Consequences:**
- Data loss prevention via repeatable testing
- Non-blocking (audit script, not deployment gate)
- Manual execution or CI scheduling

---

## Phase 4: Commercial (Multi-User & Telemetry)

### Goals
1. **Multi-User Model** — User/org boundaries, feature tiers, entitlements
2. **Premium Entitlements** — Feature-flag service per tier
3. **Account Lifecycle** — User provisioning, suspension, deletion
4. **Privacy Telemetry** — Opt-in product signals (no PII)

### Decisions

#### Decision 5: Multi-User Ownership Model (Issue #43)
**Problem:** Single-user model (user_id = 1) blocks household/team use cases and multi-tenant SaaS.

**Solution:** Hierarchical ownership model via new schema:

```
User (identity, email, role)
  ├─ Personal Garden (owned by user)
  └─ OrgUser (role: owner|admin|member)

Organization (optional team/household)
  ├─ SharedGarden
  ├─ OrgUser (membership)
  └─ EntitlementPlan (tier, features)
```

**New Tables:**
- `users` — email, passwordHash, globalRole, telemetryEnabled, deletedAt
- `organizations` — ownerId, slug, tier
- `org_users` — orgId, userId, role, joinedAt
- `entitlement_plans` — orgId|userId, tier, featuresJson, expiresAt

**Backward Compatibility:**
- Migration creates default user (id=1, email=admin@local)
- Existing routes continue scoping by resolveRequestUserId()
- No breaking changes to single-user deployments
- Feature flag: `AUTH_ENABLED` gates multi-user auth flows

**Implementation:**
```typescript
// Existing code still works
const userId = resolveRequestUserId(request); // returns 1 in single-user mode
```

**Consequences:**
- Schema migration required (sql script provided)
- Future: auth endpoints needed to populate users table
- Data ownership and privacy clear by design

#### Decision 6: Premium Entitlements (Issue #44)
**Problem:** No way to gate premium features or enforce tiers.

**Solution:** Create entitlements service layer:

**API Endpoints:**
- `GET /account/entitlements` — current user's tier and features
- `GET /account/entitlements/check?feature=premium.ai` — feature allowance check

**Feature Flags:**
- Format: `module.feature` (e.g., `core.gardens`, `premium.ai`, `enterprise.teams`)
- Stored in `entitlement_plans.features_json` (JSON array)
- Default free tier includes `["core.gardens", "core.tasks"]`

**Route Usage:**
```typescript
const entitlements = await resolveEntitlements(userId, orgId);
if (!hasFeature(entitlements, 'premium.ai')) {
  return reply.status(403).send({ error: 'Feature requires Pro tier' });
}
```

**Consequences:**
- Self-hosted always grants all features (no revenue model pressure)
- SaaS deployments can enforce tiers per org
- Clean separation of concerns

#### Decision 7: Account Lifecycle (Issue #45)
**Problem:** No account provisioning, suspension, or cleanup workflow.

**Solution:** Add account lifecycle endpoints:

- `GET /account/summary` — gardens, tasks, data volume
- `POST /account/export` — JSON export (GDPR compliance)
- `POST /account/deletion-token` — request confirmation token
- `DELETE /account` — soft-delete user and cascade cleanup

**Workflow:**
```
1. User requests deletion
2. System generates short-lived token (24h expiry)
3. User confirms with token
4. Soft delete: mark user.deletedAt, cascade cleanup
5. Audit log created
```

**Consequences:**
- Supports GDPR data portability and deletion rights
- Non-destructive (soft deletes enable audits)
- Async cascade cleanup recommended for large accounts

#### Decision 8: Privacy Telemetry (Issue #46)
**Problem:** No product signals for feature adoption or errors (privacy-first, no SaaS tracking).

**Solution:** Create optional, opt-in telemetry:

**Endpoints:**
- `GET /telemetry/settings` — user's opt-in status
- `PATCH /telemetry/settings` — enable/disable
- `POST /telemetry/event` — record anonymized event
- `GET /telemetry/privacy` — policy summary

**Safety Guarantees:**
- Opt-in by default (false)
- No raw user IDs, emails, or PII stored
- UserID hashed before logging
- Event types: feature_usage, error_occurrence, ui_navigation, performance_metric
- Data retention: 90 days

**Events Never Tracked:**
- Garden layout details
- Plant data
- Task contents
- User-created guides

**Use Cases:**
- "Which routes are unused? (ui_navigation aggregates)"
- "How many errors from search? (error_occurrence by route)"
- "Is AI feature popular? (feature_usage for premium.ai)"

**Consequences:**
- Self-hosted deployments ignore telemetry endpoints (no external service)
- SaaS can send to privacy-respecting analytics (e.g., Plausible, Fathom)
- Privacy-first positioning preserved

---

## Cross-Phase Considerations

### Backward Compatibility

All Phase 3+4 work maintains compatibility with Phase 1+2:

1. **Existing single-user deployments** continue unchanged
2. **Schema** adds new tables; doesn't modify existing ones
3. **Routes** maintain existing request/response shapes
4. **Feature flags** default to safe, sensible behaviors

### Deployment Path

**Timeline:**
- Phase 3 (Issues #39-42): Foundation (CI, docs, backup, validation)
- Phase 4 (Issues #43-46): Commercial (multi-user, tiers, telemetry)

**Self-Hosted Operators:**
- Run migration: `sqlite3 garden.db < migrations/0002_add_multi_user_support.sql`
- Restart: docker-compose restart api
- No changes needed; system works as before (user_id = 1)

**SaaS Deployments:**
- Set `AUTH_ENABLED=true`
- Add auth endpoints implementation
- Enforce entitlements via `hasFeature()` checks
- Enable telemetry aggregation

### Testing & Validation

**Phase 3:**
- API: Unit tests for validation helpers
- Web: npm run check, npm run test (passing)
- CI: GitHub Actions green before releases

**Phase 4:**
- Integration tests for multi-user ownership
- Entitlements feature flag tests
- Account lifecycle cascading deletes
- Telemetry hashing and PII safeguards

---

## Notes and Future Work

### Authentication Implementation
- Phase 4 scaffolds account endpoints but doesn't implement auth itself
- Future: add JWT/session middleware, OIDC integrations
- Current deployments use fake resolveRequestUserId() (returns 1)

### Entitlements Storage
- Currently in database; could move to Redis for performance
- Events-driven entitlement changes supported (webhooks)

### Telemetry Backend
- No server included (opt-in only)
- Self-hosted can skip or route to local aggregator
- SaaS: integrate Plausible/Fathom/similar

### Financial Model
- Self-hosted: always free, all features
- SaaS: free tier (core.gardens, core.tasks) → Pro (premium features) → Enterprise (teams, SSO)
- Feature tiers configured in entitlement_plans

---

## Acceptance Criteria

- [x] Phase 3 Complete: All 4 issues (#39-42) implemented and validated
- [x] Phase 4 Complete: All 4 issues (#43-46) scaffolded with routes and types
- [x] Backward Compatibility: Single-user deployments unchanged
- [x] TypeScript: All new code typed and builds clean
- [x] Tests: Existing tests passing; new integration tests added
- [x] Documentation: Migration guide, ADRs, comments in code
- [x] CI: GitHub Actions gates all deployments

## References

- [Multi-User Ownership Model (ADR-0002)](./0002-multi-user-ownership.md)
- [Migration Guide](../MULTI_USER_MIGRATION.md)
- [Backup Scripts](../../scripts/backup-drill.sh)
- [GitHub Actions Workflow](.github/workflows/security-gates.yml)
