# Homestead Garden Planner

Self-hosted homestead and garden management platform. Organic grid editor, plant library, season planner, succession scheduling, task manager, harvest log, irrigation zones, crop rotation tracker, care schedules, and more.

**New in 2026-07:** Property-scale spatial hierarchy (homesteads → parcels → zones → gardens) for managing multi-parcel properties. See [ARCHITECTURE.md](ARCHITECTURE.md#spatial-hierarchy-phase-h1) for details.

**Docs:** [docs.u-acres.com](https://docs.u-acres.com/doc/garden-planner-lNHypEeSUV)

**Public mirror:** `github.com/Nick-Underwood/GardenPlanner` (sanitized export from private Forgejo source). Estate credentials and local configuration are never mirrored.

**License:** ISC (see `package.json`).

---

## Task Tracking

GardenPlanner tracks planned work, bugs, follow-ups, and closure notes in Forgejo Issues only.

Standard workflow:

1. Use the Forgejo MCP server first for issue and task operations.
2. If MCP is unavailable, use the Forgejo API.
3. If API-driven creation is blocked, use the repo helper script: `scripts/forgejo_issue.ps1`.

Example fallback command:

```powershell
.\scripts\forgejo_issue.ps1 -Template task -Title "Short task title" -OpenDraft
```

Set `FORGEJO_TOKEN` and add `-Create` if you want the script to create the issue directly through the Forgejo API.

---

## Stack

| Layer | Technology |
| ----- | ---------- |
| Frontend | SvelteKit (static SPA) + Svelte 5 |
| Backend | Fastify v4 (Node.js, TypeScript) |
| Database | SQLite via Drizzle ORM |
| Container | Two-image: `garden-api` + `garden-web` (nginx) |
| Auth | Optional Bearer token (`API_KEY` env var) |

See [ARCHITECTURE.md](ARCHITECTURE.md) for detailed stack decisions.

---

## Local Development

QA workflow:

- Run `./scripts/Run-QA-Process.ps1` from repo root to execute automated gates and generate a structured QA report.
- See `docs/QA_TESTING_PROCESS.md` for manual UI review criteria and severity rubric.

### Prerequisites

- Node.js 22+
- npm 10+

### API

```sh
cd api
npm install
npm run db:generate   # generate initial migration from schema
npm run db:migrate    # apply migrations
npm run dev           # tsx watch on :3000
```

### Web

```sh
cd web
npm install
npm run dev           # Vite dev server on :5173, proxies /api → :3000
```

Open `http://localhost:5173`. The Vite proxy handles `/api/*` → `http://localhost:3000` so no CORS config is needed.

---

## Docker (Production)

### Build images locally

```sh
# API
docker build -t garden-api:latest ./api

# Web
docker build -t garden-web:latest ./web
```

### Run

```sh
cp .env.example .env
# Edit .env — set GARDEN_API_KEY, WEB_PORT, IMAGE_NAMESPACE, etc.

docker compose up -d
```

The web UI will be available at `http://localhost:${WEB_PORT}` (default **8787**).

### With registry images (after CI build)

```sh
cp .env.example .env
# Set REGISTRY, IMAGE_NAMESPACE, IMAGE_TAG

docker compose pull
docker compose up -d
```

---

## First Run

1. Open the app and go to **Settings → Gardens**.
2. Click **+ New garden** — fill in name, USDA zone, frost dates, and grid size.
3. The active garden drives the Garden Map and all other views.
4. The plant library is pre-seeded with 48 common vegetables, herbs, and fruits. Built-in care schedules for perennials (apple, pear, blueberry, raspberry, etc.) are included automatically.

---

## Configuration

All configuration is via environment variables (see `.env.example`):

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `GARDEN_API_KEY` | _(blank)_ | Bearer token for API auth. Leave blank to disable. |
| `TZ` | `America/Chicago` | Timezone for task/schedule date math. |
| `WEB_PORT` | `8787` | Host port for the web UI. |
| `DB_PATH` | `/data/garden.db` | SQLite database path (inside container). |
| `REGISTRY` | `ghcr.io` | Docker registry host. |
| `IMAGE_NAMESPACE` | — | Registry namespace (org/user). |
| `IMAGE_TAG` | `latest` | Image tag to deploy. |

---

## API Reference

Base path: `/api/v1`

Auth: set `Authorization: Bearer <GARDEN_API_KEY>` when API auth is enabled.

OpenAPI docs:

- UI: `/api/docs`
- JSON: `/api/openapi.json`

Additional planning/system endpoints:

- `GET /api/v1/weather/forecast?gardenId=<id>`
- `GET /api/v1/recommendations/today?gardenId=<id>`
- `GET /api/v1/feature-flags`

Error envelope:

```json
{
	"error": "Human readable message",
	"code": "ERROR_CODE",
	"statusCode": 400
}
```

### Guides

The guide library is available through the API and now supports user-authored CRUD in addition to built-in seeded content.

#### List guides

```http
GET /api/v1/guides?category=vegetables&q=tomato&featured=true
```

Returns built-in guides plus user-owned guides for the active user.

#### Get a guide by slug

```http
GET /api/v1/guides/tomato-production-guide
```

#### Create a guide

```http
POST /api/v1/guides
Content-Type: application/json

{
	"title": "Growing Garlic Well",
	"slug": "growing-garlic-well",
	"summary": "Planting, mulching, feeding, and curing garlic.",
	"category": "vegetables",
	"heroEmoji": "🧄",
	"tags": ["garlic", "allium", "storage"],
	"relatedPlantSlugs": ["garlic", "onion"],
	"contentMarkdown": "## Timing\n\nPlant in fall...",
	"sourceName": "University of Minnesota Extension",
	"sourceUrl": "https://extension.umn.edu/vegetables/growing-garlic",
	"isFeatured": false
}
```

Notes:

- `slug` is optional. If omitted, it is generated from `title`.
- `tags` and `relatedPlantSlugs` may be sent as arrays.
- Created guides are stored as user-owned content.

#### Update a guide

```http
PATCH /api/v1/guides/12
Content-Type: application/json

{
	"summary": "Updated summary",
	"isFeatured": true,
	"tags": ["garlic", "featured"]
}
```

Only user-owned guides can be updated. Built-in seeded guides are read-only.

#### Delete a guide

```http
DELETE /api/v1/guides/12
```

Only user-owned guides can be deleted. Built-in seeded guides are read-only.

#### Guide response shape

```json
{
	"id": 12,
	"userId": 1,
	"slug": "growing-garlic-well",
	"title": "Growing Garlic Well",
	"summary": "Planting, mulching, feeding, and curing garlic.",
	"category": "vegetables",
	"heroEmoji": "🧄",
	"tags": ["garlic", "allium", "storage"],
	"relatedPlantSlugs": ["garlic", "onion"],
	"contentMarkdown": "## Timing\n\nPlant in fall...",
	"sourceName": "University of Minnesota Extension",
	"sourceUrl": "https://extension.umn.edu/vegetables/growing-garlic",
	"isFeatured": false,
	"createdAt": "2026-04-18T00:00:00.000Z",
	"updatedAt": "2026-04-18T00:00:00.000Z"
}
```

---

## Backup & Restore

### Export from UI

Settings → Data → **Export JSON** — downloads a full JSON backup of all gardens, cells, plantings, tasks, harvest records, and observations.

### SQLite backup (server-side)

```sh
# Copy the live database (WAL-safe with SQLite backup API)
docker exec <api-container> sqlite3 /data/garden.db ".backup /data/garden.backup.db"
docker cp <api-container>:/data/garden.backup.db ./garden-backup-$(date +%F).db
```

### Restore

```sh
docker compose down
docker cp ./garden-backup-YYYY-MM-DD.db <volume-mount>/garden.db
docker compose up -d
```

### Automated restore drill

Run locally:

```powershell
./scripts/backup_restore_drill.ps1 -DatabasePath ./data/garden.db -OutputDir ./artifacts/backup-drill
```

CI also runs this as `.forgejo/workflows/backup-restore-drill.yml` and uploads `result.json` and `result.txt` artifacts.

---

## Upgrading

```sh
# Pull latest images
docker compose pull

# Restart with zero downtime (api first, then web)
docker compose up -d --no-deps api
docker compose up -d --no-deps web
```

Drizzle migrations run automatically on API startup — no manual `db:migrate` needed in production.

---

## CI/CD

Forgejo Actions workflow (`.forgejo/workflows/build.yml`) runs on pushes to `main`/`master` and release tags:

1. Enforces quality gates: API build, web typecheck, web build, API/web vulnerability scans.
2. Builds `garden-api` from `./api/Dockerfile`
3. Builds `garden-web` from `./web/Dockerfile`
4. Pushes both to the Forgejo container registry tagged `:latest` and `:<short-sha>`

Required Forgejo secrets/vars: `FORGEJO_REGISTRY_PASSWORD`, `FORGEJO_REGISTRY_USER` (var), `DOMAIN_NAME` (var).

Deployment to hac-noncritical is handled by the separate HaC repo deploy workflow.

---

## Project Structure

```text
GardenPlanner/
├── api/                    # Fastify backend
│   ├── src/
│   │   ├── db/             # Drizzle schema + migrations
│   │   ├── middleware/     # Auth
│   │   ├── routes/         # All API route handlers
│   │   ├── seed.ts         # Plant library + care schedule seeding
│   │   └── server.ts       # Bootstrap
│   ├── Dockerfile
│   └── package.json
├── web/                    # SvelteKit frontend
│   ├── src/
│   │   ├── lib/
│   │   │   ├── components/ # Grid.svelte, CellInspector.svelte
│   │   │   ├── stores/     # gardenStore, settingsStore, brushStore, …
│   │   │   ├── api.ts      # Typed API client
│   │   │   └── types.ts    # Shared TypeScript types
│   │   └── routes/         # +layout.svelte + 11 page routes
│   ├── static/             # favicon.svg, manifest.webmanifest
│   ├── nginx.conf          # Production nginx config
│   └── Dockerfile
├── docker-compose.yml      # Production compose
├── docker-compose.override.yml  # Dev overrides
├── .env.example
├── ARCHITECTURE.md
└── README.md
```
