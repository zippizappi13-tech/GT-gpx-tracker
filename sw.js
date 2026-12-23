'use strict';

/* Service Worker: cached die komplette App-Shell inklusive der
   CDN-Bibliotheken (Leaflet, MapLibre GL, leaflet-maplibre-gl), damit
   die App auch im Flugmodus neu geladen werden kann. Kartenkacheln
   (LDBV/OSM) werden hier NICHT gecacht – die Offline-Gebiete liegen
   in der IndexedDB und werden von app.js cache-first gelesen. */

var CACHE = 'gpx-tracker-shell-v40';
var SHELL = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png'
];
/* Exakt die in index.html eingebundenen CDN-Dateien (unpkg sendet
   Access-Control-Allow-Origin: *, daher per CORS cachebar), plus die
   von leaflet.css referenzierten Marker-Bilder. */
var CDN = [
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css',
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js',
  'https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.0.22/leaflet-maplibre-gl.js'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(SHELL.concat(CDN).map(function (url) {
        return cache.add(url).catch(function () { /* optional, z. B. generierte Icons */ });
      }));
    })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  var url = new URL(event.request.url);

  /* CDN-Bibliotheken: cache-first, damit die App offline startet.
     Fehlt eine Datei im Cache (z. B. Install ohne Netz), wird sie
     online nachgeladen und dann mitgecacht. */
  if (CDN.indexOf(url.href) >= 0) {
    event.respondWith(
      caches.match(event.request).then(function (cached) {
        if (cached) return cached;
        return fetch(event.request).then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
          }
          return res;
        });
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return; // Kartenkacheln: Netz bzw. IndexedDB via app.js
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(function (cached) {
      var network = fetch(event.request).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
        }
        return res;
      }).catch(function () {
        if (event.request.mode === 'navigate') return caches.match('index.html');
        return cached;
      });
      return cached || network;
    })
  );
});
