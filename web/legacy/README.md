# Legacy Garden Planner PWA (archived)

These files (`app.js`, `index.html`, `styles.css`, `sw.js`, `manifest.webmanifest`,
`icons/`) are the original vanilla-JS single-page Garden Planner PWA from the
initial commit (Mar 2026). They are **no longer part of the build**.

The current app is the Fastify + SvelteKit stack:

- `api/` — Fastify 5 + Drizzle ORM + SQLite (port 3000)
- `web/` — Vite 6 + SvelteKit/Svelte 5 (port 5173 / 8787)

`docker-compose.yml` and `docker-compose.override.yml` build only `api` and `web`.
These legacy files are kept here for historical reference / possible extraction of
useful logic, but are NOT deployed and are excluded from the typecheck/bundle.

If you want to run the old PWA for reference, serve this folder with any static
file server (e.g. `npx serve`) — it is fully self-contained.
