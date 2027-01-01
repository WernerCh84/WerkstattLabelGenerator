/* Service Worker: macht die App offline-fähig.
   CACHE_VERSION wird beim Veröffentlichen automatisch gesetzt (Workflow pages.yml):
   aus einem Hash über alle App-Dateien. Den Platzhalter unten nicht von Hand ändern. */
const CACHE_VERSION = "werkstattlabel-dev";
const APP_SHELL = [
  "./",
  "./index.html",
  "./css/app.css",
  "./js/app.js",
  "./js/theme.js",
  "./js/cw-marke.js",
  "./js/banner-schriften.js",
  "./js/banner-marken.js",
  "./manifest.webmanifest",
  "./icons/cw-logo.png",
  "./icons/cw-hero.webp",
  "./icons/favicon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./fonts/roboto-latin-400-normal.woff2",
  "./fonts/roboto-latin-500-normal.woff2",
  "./fonts/roboto-latin-700-normal.woff2",
  "./fonts/montserrat-latin-800-normal.woff2"
];

self.addEventListener("install", (event) => {
  // cache: "reload" umgeht den HTTP-Cache, damit keine veralteten Dateien in den neuen Cache geraten
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: "reload" })))
    )
  );
});

// Die Seite bittet per Button „Jetzt aktualisieren“ darum, die neue Version sofort zu aktivieren
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("werkstattlabel-") && k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Alles aus demselben, versionierten Cache: Seite, Skript und Stil passen immer zusammen.
  // Neue Versionen werden im Hintergrund geladen und per „Jetzt aktualisieren“ aktiviert.
  if (req.mode === "navigate") {
    event.respondWith(
      caches.open(CACHE_VERSION)
        .then((cache) => cache.match("./index.html"))
        .then((hit) => hit || fetch(req))
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.match(req, { ignoreSearch: true }))
      .then((hit) => hit || fetch(req))
  );
});
