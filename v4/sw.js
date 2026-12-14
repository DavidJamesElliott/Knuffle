/* Knuffle app shell. build.py stamps CACHE when it writes docs/sw.js. */
var CACHE = "knuffle-dev";

/* SHELL_START */
var SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/favicon.svg",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./css/styles.css",
  "./js/rules.js",
  "./js/store.js",
  "./js/history.js",
  "./js/view.js",
  "./js/app.js",
  "./fonts/inter-latin-400.woff2",
  "./fonts/inter-latin-500.woff2"
];
/* SHELL_END */

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) { return cache.addAll(SHELL); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) { return key !== CACHE; }).map(function (key) {
      return caches.delete(key);
    }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "skip-waiting") self.skipWaiting();
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  event.respondWith(caches.match(req).then(function (cached) {
    if (cached) return cached;
    if (req.mode === "navigate") {
      return caches.match("./index.html").then(function (shell) {
        return shell || fetch(req);
      });
    }
    return fetch(req).then(function (res) { return res; }, function () {
      return caches.match("./index.html");
    });
  }));
});
