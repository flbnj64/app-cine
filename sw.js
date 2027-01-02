// Réseau d'abord (mises à jour), cache en secours (hors ligne).
const CACHE = 'cinema-15';
const FILES = ['./', 'css/app.css','css/films.css','icon.png','index.html','js/app.js','js/core/duel.js','js/core/recentre.js','js/core/scores.js','js/db/schema.sql','js/db/worker.js','js/history.js','js/io/images.js','js/io/tmdb.js','js/io/zip.js','js/tests.js','js/ui/colors.js','js/ui/dom.js','js/ui/selection.js','js/ui/suggest.js','js/views/complete.js','js/views/data.js','js/views/duel.js','js/views/edit.js','js/views/film.js','js/views/films.js','js/views/many.js','js/views/people.js','manifest.webmanifest','tests.html','vendor/sqlite3-bundler-friendly-CKJF5XEn.mjs','vendor/sqlite3-opfs-async-proxy.js','vendor/sqlite3-worker1-promiser.mjs','vendor/sqlite3-worker1.mjs','vendor/sqlite3.mjs','vendor/sqlite3.wasm'];
addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(skipWaiting)));
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(location.origin)) return;
  e.respondWith(fetch(e.request.url, {cache: 'no-cache'}).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request.url, copy)); }
    return r;
  }).catch(() => caches.match(e.request.url, {ignoreSearch: true})));
});
