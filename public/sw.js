/// <reference lib="webworker" />

const CACHE_VERSION = "rajaklana-pwa-v3";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;
const MAX_RUNTIME_ENTRIES = 50;

const STATIC_IMMUTABLE_PATTERN = /^\/_next\/static\//;
const STATIC_ASSET_PATTERNS = [/^\/icons\//, /^\/manifest\.json$/];

async function trimCache(cache, maxItems) {
  const keys = await cache.keys();
  if (keys.length <= maxItems) return;
  const excess = keys.length - maxItems;
  await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await self.caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith("rajaklana-pwa-") &&
              key !== STATIC_CACHE &&
              key !== RUNTIME_CACHE,
          )
          .map((key) => self.caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache authenticated API payloads or Excel export downloads.
  if (url.pathname.startsWith("/api/")) return;

  if (STATIC_IMMUTABLE_PATTERN.test(url.pathname)) {
    // Cache-first for immutable content-hashed Next.js build assets.
    event.respondWith(
      (async () => {
        const cache = await self.caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok) {
          event.waitUntil(
            cache.put(request, response.clone()).catch(() => undefined),
          );
        }
        return response;
      })(),
    );
    return;
  }

  const isAsset = STATIC_ASSET_PATTERNS.some((pattern) =>
    pattern.test(url.pathname),
  );

  if (isAsset) {
    // Stale-while-revalidate for icons and manifest.
    event.respondWith(
      (async () => {
        const cache = await self.caches.open(RUNTIME_CACHE);
        const cached = await cache.match(request);
        if (cached) {
          event.waitUntil(
            fetch(request)
              .then((response) => {
                if (response && response.ok) {
                  return cache.put(request, response.clone());
                }
              })
              .catch(() => undefined),
          );
          return cached;
        }
        const response = await fetch(request);
        if (response && response.ok) {
          event.waitUntil(
            cache.put(request, response.clone()).catch(() => undefined),
          );
        }
        return response;
      })(),
    );
    return;
  }

  // HTML navigations & RSC payloads: network-first with bounded offline fallback.
  event.respondWith(
    (async () => {
      const cache = await self.caches.open(RUNTIME_CACHE);
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          event.waitUntil(
            cache
              .put(request, response.clone())
              .then(() => trimCache(cache, MAX_RUNTIME_ENTRIES))
              .catch(() => undefined),
          );
        }
        return response;
      } catch (error) {
        const cached = await cache.match(request);
        if (cached) return cached;
        throw error;
      }
    })(),
  );
});