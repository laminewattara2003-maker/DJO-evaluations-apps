/* =========================================================
   service-worker.js — section 9bis (mise à jour automatique)
   =========================================================
   Stratégie :
   - App shell (HTML/CSS/JS/icônes) : "stale-while-revalidate" —
     on sert le cache immédiatement pour la vitesse hors-ligne,
     tout en récupérant la nouvelle version en tâche de fond pour
     la prochaine ouverture. Cela garantit qu'une nouvelle version
     publiée par l'éditeur finit toujours par être installée sans
     action manuelle de l'utilisateur.
   - Les données dynamiques (état des compositions, codes) ne
     passent PAS par ce cache : elles sont gérées par fetchState()
     dans js/app.js, avec son propre repli sur localStorage.
   ========================================================= */
const CACHE_NAME = "smartcompo-shell-v1";
const APP_SHELL = [
  "index.html",
  "student.html",
  "editor.html",
  "result.html",
  "manifest.json",
  "css/styles.css",
  "js/app.js",
  "js/student.js",
  "js/editor.js",
  "js/result.js",
  "json/sample-composition.json",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return; // laisser passer les appels au backend Apps Script

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request);
      const network = fetch(event.request)
        .then((response) => {
          if (response && response.ok) cache.put(event.request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
