const CACHE_NAME = "orrery-offline-v32";
const PRECACHE_URLS = ["./orrery.html", "./style.css", "./i18n.js", "./catalog.js", "./stars.js", "./asteroids.js", "./ephemeris.js",
  "./textures.js", "./app.js", "./manifest.json", "./icon.png", "./icon-192.png"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.allSettled(PRECACHE_URLS.map(url => cache.add(url)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request).then(resp => {
      if (resp && resp.status === 200 && resp.type === "basic") {
        const copy = resp.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
      }
      return resp;
    }).catch(() =>
      caches.match(event.request, { ignoreSearch: true })
        .then(cached => cached || caches.match("./orrery.html"))
    )
  );
});
