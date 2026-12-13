# GardenPlanner

A self-hosted app for planning a garden and keeping track of what actually happened. Lay out beds, look up plants, schedule work, and log harvests. See [Architecture](ARCHITECTURE.md) for how the app fits together.

## Run it locally

Use Node.js 22 or newer. From the repo root, start the API:

```sh
cd api
npm ci
npm run db:generate
npm run db:migrate
npm run dev
```

In another terminal, from the repo root:

```sh
cd web
npm ci
npm run dev
```

Open `http://localhost:5173`. The dev server forwards API requests to port 3000. Run `npm test` from `api` or `web` to test that part of the app.

There are Dockerfiles in [`api`](api/Dockerfile) and [`web`](web/Dockerfile), but this repo doesn't include a Compose file. Use the local setup above if you just want to try it.

ISC license (see [`package.json`](package.json)).
