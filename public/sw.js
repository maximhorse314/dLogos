// Kill switch for the retired next-pwa service worker.
//
// From Jan 2024 to Jul 2025 next-pwa registered a Workbox worker at /sw.js
// (scope "/"). Browsers that installed it keep running it until an update
// check succeeds, so this file must stay at this exact URL: on its next update
// check the old worker is replaced by this one, which drops its caches and
// unregisters. Nothing in the app registers a service worker anymore.
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.registration.unregister()),
  );
});
