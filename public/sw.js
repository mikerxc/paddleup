// Scoped to this app's directory (/paddleup/ on GitHub Pages). Only delete caches
// that start with paddleup-live-, so the other app on this origin keeps its own.
const CACHE = "paddleup-live-v1";
const CACHE_PREFIX = "paddleup-live-";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(["./", "./index.html", "./manifest.webmanifest"])));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Firebase Realtime Database and Auth use cross-origin HTTP and WebSockets.
  // Leave them on the network so a cached page cannot stall live updates.
  if (url.origin !== self.location.origin) return;
  const scopePath = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scopePath)) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
        }
        return response;
      })
      .catch(() =>
        caches.open(CACHE).then((cache) => cache.match(request).then((hit) => hit || cache.match("./index.html"))),
      ),
  );
});
