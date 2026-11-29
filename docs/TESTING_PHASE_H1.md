# Phase H1 Testing Guide

## Current Status (2026-07-12)

**Code Complete**: ✅  
**Runtime Verified**: ⏳ (blocked by Node v24/better-sqlite3 incompatibility on local Windows)

All Phase H1 code has been implemented and committed (`fcd4c54`). The spatial tables (`homesteads`, `parcels`, `zones`) are already defined in `api/src/db/init.ts` and will be created automatically when the server starts.

---

## The Problem

Local development is blocked because:
- Node.js v24.13.1 is installed locally
- `better-sqlite3` native bindings don't support Node v24
- Docker Desktop is not currently running

---

## Solutions (Pick One)

### Option A: Start Docker Desktop (Recommended)

This is the fastest path to smoke testing:

```bash
# 1. Start Docker Desktop (from Windows Start menu or tray icon)

# 2. Wait for Docker to be ready, then:
cd /c/Dev/apps/GardenPlanner
docker compose up -d

# 3. Run the smoke test script
./test-spatial-api.sh

# 4. Open the web UI
# Navigate to http://localhost:5173/settings/property
```

### Option B: Downgrade Node.js Locally

If Docker isn't an option, install Node.js v22 LTS:

```bash
# Download from https://nodejs.org/download/release/v22.13.1/
# Install Node.js v22.13.1 for Windows (x64)

# Then:
cd /c/Dev/apps/GardenPlanner/api
npm rebuild better-sqlite3
npm run dev

# In another terminal:
cd /c/Dev/apps/GardenPlanner/web
npm run dev

# Run smoke test:
cd ..
./test-spatial-api.sh

# Open http://localhost:5173/settings/property
```

### Option C: Wait Until Docker is Available

Skip runtime verification for now. The code is complete and ready. When Docker becomes available:

```bash
docker compose up -d
./test-spatial-api.sh
```

---

## What the Smoke Test Does

The `test-spatial-api.sh` script:

1. ✅ Creates a test homestead ("Test Property")
2. ✅ Creates a parcel within that homestead ("Front Yard")
3. ✅ Creates a zone within that parcel ("Vegetable Garden")
4. ✅ Updates the zone name
5. ✅ Verifies cascade deletes (zone → parcel → homestead)

This validates that:
- Schema is correct
- API routes work
- TypeScript types match API responses
- Foreign key relationships work
- Cascade deletes work

---

## Manual UI Testing (After Smoke Test Passes)

1. **Navigate to the Property Settings page:**
   ```
   http://localhost:5173/settings/property
   ```

2. **Test Homestead CRUD:**
   - Click "New Homestead"
   - Enter name: "My Farm"
   - Click "Create"
   - Verify it appears in the left column
   - Click on it to select
   - Click delete icon, confirm deletion

3. **Test Parcel CRUD:**
   - Create a homestead first
   - Select it (left column)
   - Click "New Parcel" (middle column)
   - Enter name: "North Field"
   - Click "Create"
   - Verify it appears under the selected homestead
   - Click on it to select
   - Click delete icon, confirm deletion

4. **Test Zone CRUD:**
   - Create homestead → parcel first
   - Select the parcel (middle column)
   - Click "New Zone" (right column)
   - Enter name: "Tomato Beds"
   - Select zone type: "Cultivation"
   - Click "Create"
   - Verify it appears under the selected parcel
   - Click on it to select
   - Click delete icon, confirm deletion

5. **Test Selection State:**
   - Create: homestead A → parcel A1 → zone A1a
   - Create: homestead B → parcel B1 → zone B1a
   - Click between homesteads A and B
   - Verify middle column updates to show correct parcels
   - Click between parcels
   - Verify right column updates to show correct zones

6. **Check Browser Console:**
   - Open DevTools (F12)
   - Look for errors (red messages)
   - Check Network tab for failed API requests

---

## Expected Behavior

### API Endpoints Available

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v1/homesteads` | List all homesteads for user |
| POST | `/api/v1/homesteads` | Create new homestead |
| GET | `/api/v1/homesteads/:id` | Get single homestead |
| PATCH | `/api/v1/homesteads/:id` | Update homestead |
| DELETE | `/api/v1/homesteads/:id` | Delete homestead |
| GET | `/api/v1/homesteads/:id/gardens` | List gardens linked to homestead |
| GET | `/api/v1/parcels` | List all parcels (optional `?homesteadId=N` filter) |
| POST | `/api/v1/parcels` | Create new parcel |
| GET | `/api/v1/parcels/:id` | Get single parcel |
| PATCH | `/api/v1/parcels/:id` | Update parcel |
| DELETE | `/api/v1/parcels/:id` | Delete parcel |
| GET | `/api/v1/zones` | List all zones (optional `?parcelId=N` filter) |
| POST | `/api/v1/zones` | Create new zone |
| GET | `/api/v1/zones/:id` | Get single zone |
| PATCH | `/api/v1/zones/:id` | Update zone |
| DELETE | `/api/v1/zones/:id` | Delete zone |

### Database Tables

After starting the server, these tables exist in `garden.db`:

- `homesteads` (id, user_id, name, boundary_geojson, geo_origin_lat, geo_origin_lng, geo_rotation_deg, metadata_json, created_at, updated_at)
- `parcels` (id, homestead_id, user_id, name, parcel_type, boundary_geojson, centroid_lat, centroid_lng, metadata_json, created_at, updated_at)
- `zones` (id, parcel_id, garden_id, user_id, name, zone_type, boundary_geojson, metadata_json, created_at, updated_at)
- `homestead_gardens` (id, homestead_id, garden_id, user_id, created_at, updated_at) — junction table for linking gardens to homesteads

### UI Components

- **Route:** `/settings/property`
- **Components:**
  - 3-column layout (homesteads | parcels | zones)
  - "New Homestead" button (creates modal/form)
  - "New Parcel" button (enabled when homestead selected)
  - "New Zone" button (enabled when parcel selected)
  - Delete icons for each entity
  - Selection highlighting

---

## Troubleshooting

### API returns 500 errors

**Check:**
1. Server logs for database errors
2. `garden.db` file was created (`ls -la garden.db`)
3. Tables exist (`sqlite3 garden.db ".tables"` should show `homesteads`, `parcels`, `zones`)

**Fix:**
- Delete `garden.db` and restart server (forces fresh schema init)

### UI shows "Cannot GET /settings/property"

**Check:**
1. Web dev server is running (`npm run dev` in `web/` directory)
2. Navigate to exact URL: `http://localhost:5173/settings/property`

**Fix:**
- Restart web dev server
- Clear browser cache

### Types/API client missing

**Check:**
1. `web/src/lib/types.ts` has `Homestead`, `Parcel`, `Zone` interfaces
2. `web/src/lib/api.ts` has `api.homesteads.*`, `api.parcels.*`, `api.zones.*` methods
3. `web/src/lib/stores/index.ts` exports `spatialStore`

**Fix:**
- Run `git pull` to get latest commit (`fcd4c54`)
- Run `npm install` in `web/` directory

### Docker won't start

**Error:** "Docker Desktop is not running"

**Fix:**
1. Open Docker Desktop from Start menu
2. Wait for whale icon in system tray to show "Docker Desktop is running"
3. Try `docker ps` to verify connectivity

---

## Success Criteria

Phase H1 is **DONE** when:

- ✅ Smoke test script passes (all API endpoints work)
- ✅ UI at `/settings/property` loads without errors
- ✅ Can create homestead → parcel → zone via UI
- ✅ Selection state updates correctly
- ✅ Deletes work (including cascade deletes)
- ✅ No console errors
- ✅ No 404s or 500s in Network tab

---

## Next Steps After Verification

Once Phase H1 is verified:

1. **Document findings** — any bugs/issues discovered during smoke test
2. **Decide on Phase H2** — begin planning multi-scale canvas, drawing tools, garden-to-zone migration
3. **Close Phase H1** — update ADR-0004, create tag `phase-h1-complete`

---

## Files to Review

| File | Purpose |
|------|---------|
| `api/src/db/init.ts` | Schema init (lines 371-425 have spatial tables) |
| `api/src/routes/homesteads.ts` | Homesteads CRUD API |
| `api/src/routes/parcels.ts` | Parcels CRUD API |
| `api/src/routes/zones.ts` | Zones CRUD API |
| `web/src/lib/types.ts` | TypeScript interfaces |
| `web/src/lib/api.ts` | API client methods |
| `web/src/lib/stores/spatial.ts` | State management |
| `web/src/routes/settings/property/+page.svelte` | UI component |
| `test-spatial-api.sh` | Smoke test script |

---

**Last Updated:** 2026-07-12 23:45 UTC  
**Status:** Code complete, awaiting runtime verification via Docker
