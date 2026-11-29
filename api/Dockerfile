FROM node:22-alpine AS builder

WORKDIR /app

# Install build dependencies for better-sqlite3
RUN apk add --no-cache python3 make g++

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# ── Development image (with tsx for hot reload) ──────────────────────────────
# NOTE: This target MUST keep devDependencies (tsx) installed. Do NOT merge it
# with the `builder`/`production` stages or add `npm prune --omit=dev` here —
# docker-compose.override.yml builds this target for `npm run dev`, and pruning
# dev deps makes `tsx` unavailable (the API silently fails to start).
FROM node:22-alpine AS dev

WORKDIR /app

RUN apk add --no-cache python3 make g++

COPY package*.json ./
RUN npm ci

COPY . .
VOLUME ["/data"]
EXPOSE 3000

CMD ["npm", "run", "dev"]

# ── Production image (pruned dependencies) ─────────────────────────────────────
FROM builder AS production

RUN npm prune --omit=dev

# ── Production image ──────────────────────────────────────────────────────────
FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
COPY --from=production /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src/db/migrations ./dist/db/migrations

# SQLite data volume
VOLUME ["/data"]

EXPOSE 3000

HEALTHCHECK --interval=20s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:3000/health',r=>{process.exit(r.statusCode===200?0:1)}).on('error',()=>process.exit(1))"

CMD ["node", "dist/server.js"]
