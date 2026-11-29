# Deployment Guide

## Prerequisites

- Docker and Docker Compose
- `.env` configured from `.env.example`
- Valid API key set for production usage

## Initial Deploy

1. `docker compose pull`
2. `docker compose up -d`
3. Verify health:
   - API: `GET /health`
   - Web: `GET /`

## Upgrade Procedure

1. Backup database:
   - Windows: `./scripts/backup-drill.ps1`
   - Linux: `./scripts/backup-drill.sh`
2. Pull new images or rebuild:
   - `docker compose pull` or `docker compose build`
3. Restart services:
   - `docker compose up -d`
4. Validate:
   - `docker compose ps`
   - API build status and UI functionality checks

## Rollback Procedure

1. Identify last known-good image tag.
2. Set `IMAGE_TAG` to that version.
3. `docker compose up -d`
4. Restore DB only if data migration failed:
   - stop api
   - replace db file from backup
   - start api

## Health Checks and Alert Thresholds

### Liveness/Readiness

- API `GET /health` should return 200.
- Web root should return 200.

### Operational Thresholds

- API error rate: alert if > 5% over 5 minutes
- P95 response time: alert if > 1000ms over 5 minutes
- Container restarts: alert if > 3 restarts/hour
- Disk usage (DB volume): alert if > 80%

## Post-Deploy Verification

- `npm run build` in api succeeds
- `npm run check` in web succeeds
- `npm test` in web succeeds
- Core flows: gardens, tasks, guides load and mutate successfully

---

## API Key Rotation

Rotate the `API_KEY` secret periodically or whenever a compromise is suspected.

### Steps

1. **Generate a new key**
   ```bash
   openssl rand -hex 32
   ```

2. **Update the secret in `.env`** (or your secrets manager):
   ```
   API_KEY=<new-value>
   ```

3. **Coordinate clients before restarting** — the API accepts only one active key at a time.
   Update any client apps or automation that uses the current key before rotating.

4. **Restart the API container to pick up the new key**:
   ```bash
   docker compose restart api
   ```

5. **Verify auth is working**:
   ```bash
   curl -sf -H "Authorization: Bearer <new-key>" http://localhost:3000/health
   ```

6. **Invalidate the old key** — since the new key is now in effect, the old value is automatically invalidated. Purge it from any stored locations (notes, scripts, CI secrets).

### Frequency Recommendation

| Environment | Rotation cadence |
|---|---|
| Development | On-demand only |
| Production | Every 90 days or on any suspected leak |

### CI/CD Secrets

If `API_KEY` is stored in Forgejo Actions secrets:
- Navigate to **Forgejo → Repo → Settings → Secrets**
- Delete the old `API_KEY` secret
- Add the new value as `API_KEY`
- Re-run the latest workflow to confirm pipelines use the new key

