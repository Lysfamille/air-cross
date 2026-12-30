/* Garde une copie de l'appli sur le téléphone pour l'utiliser sans connexion.
   Ne touche JAMAIS aux données du carnet (localStorage) ni aux photos (IndexedDB).
   À chaque modification de l'appli : changer le numéro ci-dessous. */
const PREFIXE = "carnet-de-ma-c3-appli-";
const CACHE = PREFIXE + "10";
const FICHIERS = ["./", "index.html", "style.css", "donnees.js", "logique.js", "papiers.js", "app.js", "manifest.webmanifest",
  "icones/logo.svg", "icones/icone-32.png", "icones/icone-180.png", "icones/icone-192.png", "icones/icone-512.png", "icones/icone-masque-512.png", "icones/fleche.svg"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: "reload" })))));
});
self.addEventListener("activate", e => {
  // Uniquement les anciennes copies de CETTE appli : d'autres applis partagent la même adresse github.io.
  e.waitUntil(caches.keys()
    .then(noms => Promise.all(noms.filter(n => n.startsWith(PREFIXE) && n !== CACHE).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener("message", e => { if (e.data === "activer") self.skipWaiting(); });
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then(async c =>
    (await c.match(e.request.mode === "navigate" ? "index.html" : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
