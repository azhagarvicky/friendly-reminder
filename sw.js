/* ==========================================================================
   Friendly Reminder — service worker
   Makes the app open instantly and keep working with no network at all.
   Bump CACHE when you change any file in SHELL, or people keep the old one.
   ========================================================================== */

var CACHE = "friendly-reminder-v5";

var SHELL = [
  "./",
  "index.html",
  "app.html",
  "manifest.webmanifest",
  "assets/css/base.css",
  "assets/css/site.css",
  "assets/css/app.css",
  "assets/js/store.js",
  "assets/js/reminders.js",
  "assets/js/pet.js",
  "assets/js/app.js",
  "assets/js/site.js",
  "assets/js/pwa.js",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-512.png",
  "assets/icons/apple-touch-icon.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE)
      // addAll fails the whole install if one file 404s, so add them
      // individually and let a missing optional file pass.
      .then(function (cache) {
        return Promise.all(SHELL.map(function (url) {
          return cache.add(url).catch(function () { return null; });
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (k) {
          return k === CACHE ? null : caches.delete(k);
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;

  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // let the font CDN be

  // Documents: try the network first so an updated page is picked up as soon
  // as there is a connection, and fall back to the cached copy offline.
  if (req.mode === "navigate" || (req.headers.get("accept") || "").indexOf("text/html") > -1) {
    e.respondWith(
      fetch(req)
        .then(function (res) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
          return res;
        })
        .catch(function () {
          return caches.match(req).then(function (hit) {
            return hit || caches.match("app.html");
          });
        })
    );
    return;
  }

  // Everything else: serve from cache at once, refresh it in the background.
  e.respondWith(
    caches.match(req).then(function (hit) {
      var network = fetch(req)
        .then(function (res) {
          if (res && res.status === 200) {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put(req, copy); });
          }
          return res;
        })
        .catch(function () { return hit; });
      return hit || network;
    })
  );
});
