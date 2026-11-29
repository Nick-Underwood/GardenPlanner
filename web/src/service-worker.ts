/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { build, files, version } from '$service-worker';

declare const self: ServiceWorkerGlobalScope;

const STATIC_CACHE = `garden-static-${version}`;
const API_CACHE = `garden-api-${version}`;
const APP_SHELL = '/index.html';

// build/files are provided by SvelteKit and change with each deployment.
const STATIC_ASSETS = Array.from(new Set([APP_SHELL, ...build, ...files]));

// Install: pre-cache static shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(async (cache) => {
      try {
        await cache.addAll(STATIC_ASSETS);
      } catch {
        // Never block install on one missing asset; runtime fetch handles misses.
      }
    })
  );
  self.skipWaiting();
});

// Activate: clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== API_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// Fetch strategy:
// - API calls (/api/*): network-first, fall through to cache on failure
// - Static assets: cache-first, update in background
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET and chrome-extension requests
  if (request.method !== 'GET' || url.protocol !== 'https:' && url.protocol !== 'http:') return;

  // API: network-first with cache fallback
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirstApi(request));
    return;
  }

  // SvelteKit client bootstrap (the app shell) — cache-first so the whole
  // SPA loads offline after the first visit (SHTF: works with zero network).
  if (
    url.pathname.startsWith('/@') ||
    url.pathname.includes('/_app/') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css')
  ) {
    event.respondWith(cacheFirstStatic(request));
    return;
  }

  // Navigation/doc requests: network-first to avoid stale shell after deploy.
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  // Static: stale-while-revalidate for runtime assets
  event.respondWith(cacheFirstStatic(request));
});

async function networkFirstNavigation(request: Request): Promise<Response> {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cachedDoc = await cache.match(request);
    if (cachedDoc) return cachedDoc;
    const fallback = await cache.match(APP_SHELL);
    return fallback ?? new Response('Offline', { status: 503 });
  }
}

async function networkFirstApi(request: Request): Promise<Response> {
  const cache = await caches.open(API_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) {
      // Only cache safe read endpoints (list/get)
      if (request.url.includes('/plants') || request.url.includes('/care')) {
        cache.put(request, response.clone());
      }
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: 'Offline' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

async function cacheFirstStatic(request: Request): Promise<Response> {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) {
    // Refresh in background
    fetch(request).then((r) => { if (r.ok) cache.put(request, r); }).catch(() => {});
    return cached;
  }
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    // SPA fallback
    const fallback = await cache.match(APP_SHELL);
    return fallback ?? new Response('Offline', { status: 503 });
  }
}
