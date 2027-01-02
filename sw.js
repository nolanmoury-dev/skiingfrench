
/* SkiingFrench – service worker : fonctionne hors ligne après la première visite.
   Fichiers du jeu : réseau d'abord (toujours la dernière version), cache en secours. CDN (three.js, polices) : cache d'abord. */
const V = "skiingfrench-v31";
const CORE = ["./", "index.html", "css/style.css", "js/main.js", "js/lifts.js", "js/models.js", "js/skiers.js", "js/props.js", "js/effects.js", "js/fleet.js", "js/vehicles.js", "js/town.js", "js/parts.js", "js/weather.js", "js/tuto.js", "js/audio.js",
  "js/race.js", "js/minigame.js", "js/skiermodels.js", "js/modeles3d.js", "js/avalanche.js", "js/modeles_avalanche.js", "js/construire.js", "js/modeles_construction.js", "js/niveaux.js", "js/graphics.js", "js/alpes.js", "js/montagne.js", "js/neige.js", "js/parcours.js", "js/flocons.js", "js/matieres.js",
  "assets/logo.jpeg", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"];
const CDN = ["https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js", "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/utils/BufferGeometryUtils.js",
  "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(V).then((c) => Promise.allSettled([...CORE, ...CDN].map((u) => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const url = new URL(r.url), same = url.origin === location.origin;
  const keep = (res) => { if (res && (res.ok || res.type === "opaque")) { const c = res.clone(); caches.open(V).then((ch) => ch.put(r, c)); } return res; };
  if (same) {                                              // réseau d'abord
    e.respondWith(fetch(r).then(keep).catch(() => caches.match(r).then((m) => m || (r.mode === "navigate" ? caches.match("index.html") : Response.error()))));
  } else {                                                 // CDN / polices : cache d'abord, mise à jour en arrière-plan
    e.respondWith(caches.match(r).then((m) => { const net = fetch(r).then(keep).catch(() => m); return m || net; }));
  }
});
