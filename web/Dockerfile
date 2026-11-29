# ── Stage 1: build SvelteKit static site ────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app

# Accept build arg for API key
ARG VITE_API_KEY=

COPY package*.json ./
RUN npm ci

COPY . .
# Vite automatically picks up VITE_* env vars
ENV VITE_API_KEY=${VITE_API_KEY}
RUN node ./node_modules/vite/bin/vite.js build

# ── Stage 2: serve with nginx ────────────────────────────────────────────────
FROM nginx:1.27-alpine

# Remove default nginx config
RUN rm /etc/nginx/conf.d/default.conf

# Copy our nginx config and built static files
COPY nginx.conf /etc/nginx/conf.d/app.conf
COPY --from=builder /app/build /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO /dev/null http://127.0.0.1/index.html || exit 1
