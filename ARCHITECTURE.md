# Architecture Decision Record — Homestead & Garden Management Platform

## Stack

| Layer | Choice | Alternatives Considered |
|-------|--------|------------------------|
| Frontend | **SvelteKit** (static adapter) | React/Vite, Vue/Vite, vanilla JS |
| Backend | **Fastify** (Node.js + TypeScript) | Express, FastAPI (Python) |
| ORM | **Drizzle ORM** | Prisma, raw SQL, SQLAlchemy |
| Database | **SQLite** (default), Postgres (optional profile) | Postgres-only, MongoDB |
| Build | **Vite** (via SvelteKit) | Webpack, esbuild |
| Serve | **nginx** (static) + Fastify (API) in separate containers | Single container, Caddy |

---

## Frontend: Why SvelteKit over React or Vue

**SvelteKit wins** for a single-developer, complex multi-view SPA because:

- **No virtual DOM overhead.** Svelte compiles to direct DOM mutations. The grid editor will render 50×50 = 2,500 cells; Svelte's fine-grained reactivity updates only changed cells without diffing overhead.
- **Less boilerplate.** A Svelte store + component is 40–60% fewer lines than equivalent Redux + React. With 11 feature modules to maintain, this matters.
- **PWA is trivial.** SvelteKit ships a first-class service worker integration at `src/service-worker.ts` — no separate Workbox config needed.
- **Static adapter.** We compile to pure static HTML/JS/CSS served by nginx — identical deployment model to the current app, no Node.js process on the web container. The Fastify API runs in a separate container.
- **TypeScript throughout.** SvelteKit is TypeScript-native; types flow cleanly between `lib/types.ts` → `lib/api.ts` → components.

**React** would be fine but adds ~30KB runtime, JSX boilerplate, and requires choosing a state library. For one developer, Svelte's ergonomics win.

**Vanilla JS** (current) doesn't scale to 11 modules with complex reactive state across views. Adding a task manager and harvest log to 2,400-line `app.js` would be unmaintainable.

---

## Backend: Why Fastify over Express or FastAPI

- **Fastify** is 2–3× faster than Express in throughput benchmarks, ships TypeScript types, and has a mature plugin ecosystem (`@fastify/cors`, `@fastify/static`, `@fastify/helmet`).
- **Python/FastAPI** would be excellent but introduces a second language. TypeScript throughout (Svelte + Fastify + Drizzle) means shared type definitions and one mental model.
- **Express** is fine but has no first-class TypeScript support and is slower than Fastify.

---

## ORM: Why Drizzle over Prisma

- **Drizzle** is SQL-first and produces readable queries you can reason about. Prisma abstracts too far and adds a binary engine.
- **Schema-as-code**: `src/db/schema.ts` is the single source of truth for both runtime types and DB structure.
- **SQLite ↔ Postgres portability**: Drizzle supports both dialects; switching from `better-sqlite3` to `pg` is a one-line change in `src/db/index.ts` plus a `DATABASE_URL` env var change.
- **Drizzle Kit** handles migrations — `drizzle-kit generate` creates versioned SQL migration files. No `DROP TABLE IF EXISTS` in production.

---

## Database: SQLite default, Postgres optional

**Single-user self-hosted** = SQLite in a Docker volume. Zero infra overhead, instant setup, easy backup (just copy the `.db` file), excellent performance for this workload.

**Multi-tenant SaaS path**: Set `DATABASE_DIALECT=postgres` and `DATABASE_URL=postgres://...` in `.env`. The schema is identical; Drizzle handles dialect differences. Every table has `user_id` from day one.

---

## Directory Structure

```
GardenPlanner/
├── api/                        # Fastify backend
│   ├── src/
│   │   ├── db/
│   │   │   ├── schema.ts       # Drizzle table definitions (source of truth)
│   │   │   ├── migrations/     # Versioned SQL migration files
│   │   │   └── index.ts        # DB connection + Drizzle instance
│   │   ├── routes/             # One file per domain module
│   │   │   ├── gardens.ts      # CRUD for garden spaces + cells
│   │   │   ├── plants.ts       # Plant template library
│   │   │   ├── plantings.ts    # Placed plantings
│   │   │   ├── tasks.ts        # Task manager
│   │   │   ├── harvest.ts      # Harvest log
│   │   │   ├── observations.ts # Journal / field notes
│   │   │   ├── irrigation.ts   # Irrigation zones
│   │   │   ├── succession.ts   # Succession schedules + seeding events
│   │   │   ├── care.ts         # Care schedules for perennials
│   │   │   └── guides.ts       # Markdown gardening guide library + CRUD
│   │   ├── middleware/
│   │   │   └── auth.ts         # API key auth (optional, disable in dev)
│   │   ├── seed.ts             # Seed built-in plant library on first run
│   │   └── server.ts           # Fastify app entry point
│   ├── package.json
│   ├── tsconfig.json
│   └── Dockerfile
│
├── web/                        # SvelteKit frontend (static adapter)
│   ├── src/
│   │   ├── lib/
│   │   │   ├── types.ts        # Shared TypeScript interfaces
│   │   │   ├── api.ts          # Typed API client (fetch wrapper)
│   │   │   └── stores/
│   │   │       └── index.ts    # Svelte stores (garden, settings, plants)
│   │   ├── routes/
│   │   │   ├── +layout.svelte  # Shell: sidebar nav + global CSS vars
│   │   │   ├── +page.svelte    # Garden Map (grid editor)
│   │   │   ├── library/        # Plant Library
│   │   │   ├── calendar/       # Season Planner
│   │   │   ├── tasks/          # Task Manager
│   │   │   ├── harvest/        # Harvest Log
│   │   │   ├── succession/     # Succession Planting
│   │   │   ├── irrigation/     # Irrigation Manager
│   │   │   ├── observations/   # Journal
│   │   │   ├── rotation/       # Crop Rotation Tracker
│   │   │   ├── care/           # Care Schedules
│   │   │   └── settings/       # Settings & Config
│   │   ├── lib/components/
│   │   │   ├── Grid.svelte     # Canvas-accelerated grid editor
│   │   │   └── CellInspector.svelte
│   │   ├── app.html
│   │   └── service-worker.ts
│   ├── static/
│   │   ├── icons/
│   │   └── manifest.webmanifest
│   ├── nginx.conf              # Serves static build + proxies /api to api container
│   ├── package.json
│   ├── svelte.config.js
│   ├── vite.config.ts
│   └── Dockerfile
│
├── docker-compose.yml          # Production: api + web services
├── docker-compose.override.yml # Dev: hot reload, exposed ports
├── .env.example
├── ARCHITECTURE.md
└── README.md
```

---

## API Design

- Base path: `/api/v1/`
- OpenAPI UI: `/api/docs`
- OpenAPI JSON: `/api/openapi.json`
- Planning APIs: `/api/v1/weather/forecast`, `/api/v1/recommendations/today`
- System APIs: `/api/v1/feature-flags`
- Auth: `Authorization: Bearer <API_KEY>` — optional (disabled when `API_KEY` is unset)
- All responses: `Content-Type: application/json`
- Errors: `{ error: string, code: string, statusCode: number }`
- Timestamps: ISO 8601 strings (SQLite stores as TEXT)
- JSON columns: stored as TEXT, parsed on read

Current domain routes include gardens, plants, plantings, tasks, harvest, observations, irrigation, succession, care schedules, and guides.

---

## Spatial Hierarchy (Phase H1)

**Implemented:** 2026-07-12  
**ADR:** `docs/architecture/adr/ADR-0004-spatial-hierarchy-implementation.md`

GardenPlanner now supports a four-level spatial hierarchy for property-scale planning:

```
Homestead (top-level container, ~= a property)
  └── Parcel (subdivisions: front yard, back yard, etc.)
      └── Zone (functional areas: garden, orchard, pasture, etc.)
          └── Garden (existing grid-based planting beds)
```

### Schema

- **`homesteads`**: `id`, `user_id`, `name`, `geometry` (PostGIS POLYGON/MULTIPOLYGON, SRID 4326), `notes`, timestamps
- **`parcels`**: `id`, `homestead_id`, `user_id`, `name`, `geometry` (PostGIS), `notes`, timestamps
- **`zones`**: `id`, `parcel_id`, `user_id`, `name`, `zone_type` (e.g., 'garden', 'orchard'), `geometry` (PostGIS), `notes`, timestamps
- **`gardens`**: (existing) will eventually add `zone_id` FK to link into spatial hierarchy

### API Routes (Phase H1)

- `/api/v1/homesteads` — CRUD for homesteads
- `/api/v1/homesteads/:id/gardens` — list/link gardens to a homestead
- `/api/v1/parcels` — CRUD for parcels (scoped to homestead)
- `/api/v1/zones` — CRUD for zones (scoped to parcel)

### Frontend (Phase H1)

- **Types**: `Homestead`, `Parcel`, `Zone` interfaces in `web/src/lib/types.ts`
- **API Client**: `api.homesteads.*`, `api.parcels.*`, `api.zones.*` in `web/src/lib/api.ts`
- **Store**: `spatialStore` in `web/src/lib/stores/spatial.ts` — tracks selected homestead/parcel/zone
- **UI**: `/settings/property` page — manage spatial structure (create/delete homesteads/parcels/zones)

### Migration Strategy (Phase H1)

Existing gardens remain unchanged — they will be linked to zones in Phase H2 via a migration that creates a default "Legacy Property" homestead → "Main Parcel" parcel → auto-generated zones for each existing garden.

### Roadmap (Phase H2+)

- **Phase H2**: Multi-scale map canvas with pan/zoom, drawing tools to define geometries, automated migration of existing gardens into zones
- **Phase H3**: Property-scale features (multi-parcel planning, infrastructure assets, wildlife corridors)

---

## Multi-Tenancy Path

All entity tables have `user_id INTEGER NOT NULL DEFAULT 1`. In single-user mode this is always `1`. To add multi-tenancy:

1. Add a `users` table with proper password/OAuth fields
2. Replace `DEFAULT 1` with the authenticated session's `user_id`
3. Scope all queries with `.where(eq(table.userId, userId))`
4. Add `UNIQUE` constraints that include `user_id` where needed

Comments throughout the codebase are marked `// TODO: multi-tenancy`.

Ownership model ADR: `docs/adr/0001-multi-user-ownership-model.md`.

---

## Deployment Architecture

```
Browser
  │
  ▼
Cloudflare Tunnel
  │
  ▼
Traefik (SSL termination, garden.${DOMAIN_NAME})
  │
  ▼
web container (nginx)
  ├── /* → serve static SvelteKit build
  └── /api/* → proxy to api container :3000
       │
       ▼
     api container (Fastify :3000)
       │
       ▼
     /data/garden.db (SQLite volume)
```

The web container's nginx acts as a reverse proxy for API calls, so browser requests stay same-origin (no CORS needed in production). In dev (`docker-compose.override.yml`), Vite's dev server proxies `/api` to `http://localhost:3000`.
