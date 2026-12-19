/* Service Worker: macht die App offline-fähig.
   CACHE_VERSION wird beim Veröffentlichen automatisch gesetzt (Workflow pages.yml):
   aus einem Hash über alle App-Dateien. Den Platzhalter unten nicht von Hand ändern. */
const CACHE_VERSION = "werkstattlabel-dev";
const APP_SHELL = [
  "./",
  "./index.html",
  "./css/app.css",
  "./js/app.js",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Nur eigene Dateien cachen; fremde Bilder (Bild-URLs) gehen direkt ans Netz
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    // Seite: erst Netz (für Updates), offline aus dem Cache
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put("./index.html", copy));
          }
          return res;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Statische Dateien: Cache zuerst, sonst Netz
  event.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
