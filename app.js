'use strict';

/* ---------- Reine Hilfsfunktionen (auch per Node testbar) ---------- */

function haversineM(a, b) {
  var R = 6371000;
  var dLat = (b.lat - a.lat) * Math.PI / 180;
  var dLng = (b.lng - a.lng) * Math.PI / 180;
  var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function computeStats(segments) {
  var distanceM = 0, ascentM = 0, pointCount = 0;
  (segments || []).forEach(function (seg) {
    var refEle = null;
    for (var i = 0; i < seg.length; i++) {
      pointCount++;
      if (i > 0) distanceM += haversineM(seg[i - 1], seg[i]);
      var ele = seg[i].ele;
      if (typeof ele === 'number' && isFinite(ele)) {
        if (refEle === null) refEle = ele;
        else if (ele - refEle >= 2) { ascentM += ele - refEle; refEle = ele; }
        else if (refEle - ele >= 2) { refEle = ele; }
      }
    }
  });
  return { distanceM: distanceM, ascentM: ascentM, pointCount: pointCount };
}

/* Filter: ungenaue Punkte, Stillstand-Jitter und GPS-Sprünge verwerfen. */
function shouldAcceptPoint(last, p) {
  if (!p || typeof p.lat !== 'number' || typeof p.lng !== 'number') return false;
  if (typeof p.accuracy === 'number' && p.accuracy > 50) return false;
  if (!last) return true;
  var dist = haversineM(last, p);
  var dt = (p.time - last.time) / 1000;
  if (dist < 3 && dt < 10) return false;              // Jitter im Stillstand / Kriechtempo
  if (dt > 0 && dist > 50 && dist / dt > 40) return false; // GPS-Sprung (>144 km/h)
  return true;
}

function escapeXml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function buildGpx(track) {
  var lines = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push('<gpx version="1.1" creator="GPX-Tracker" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">');
  lines.push('  <metadata>');
  lines.push('    <name>' + escapeXml(track.name) + '</name>');
  if (track.createdAt) lines.push('    <time>' + escapeXml(track.createdAt) + '</time>');
  lines.push('  </metadata>');
  lines.push('  <trk>');
  lines.push('    <name>' + escapeXml(track.name) + '</name>');
  (track.segments || []).forEach(function (seg) {
    if (!seg || seg.length === 0) return;
    lines.push('    <trkseg>');
    seg.forEach(function (p) {
      lines.push('      <trkpt lat="' + p.lat.toFixed(7) + '" lon="' + p.lng.toFixed(7) + '">');
      if (typeof p.ele === 'number' && isFinite(p.ele)) {
        lines.push('        <ele>' + p.ele.toFixed(1) + '</ele>');
      }
      if (p.time) lines.push('        <time>' + new Date(p.time).toISOString() + '</time>');
      lines.push('      </trkpt>');
    });
    lines.push('    </trkseg>');
  });
  lines.push('  </trk>');
  lines.push('</gpx>');
  return lines.join('\n') + '\n';
}

/* ----- Offline-Kacheln (DTK25) -----
   Kachelraster wie bei Leaflet/OSM (256 px, EPSG:3857). Für ein Gebiet
   von sizeM × sizeM Metern um einen Mittelpunkt werden alle Kacheln der
   Zoomstufen minZoom..maxZoom bestimmt, die das Gebiet schneiden. */
var OFFLINE = {
  sizeM: 10000, minZoom: 12, maxZoom: 17,
  avgTileBytes: 30000, // Erfahrungswert DTK25-PNG, für die Größenschätzung
  wmsUrl: 'https://geoservices.bayern.de/od/wms/dtk/v1/dtk25',
  layer: 'by_dtk25'
};

function tileXForLng(lng, z) { return Math.floor((lng + 180) / 360 * Math.pow(2, z)); }
function tileYForLat(lat, z) {
  var r = lat * Math.PI / 180;
  return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z));
}

function tilesForArea(centerLat, centerLng, sizeM, minZoom, maxZoom) {
  var tiles = [];
  var half = sizeM / 2;
  var dLat = half / 111320;
  var dLng = half / (111320 * Math.cos(centerLat * Math.PI / 180));
  for (var z = minZoom; z <= maxZoom; z++) {
    var n = Math.pow(2, z);
    var x0 = Math.max(0, tileXForLng(centerLng - dLng, z));
    var x1 = Math.min(n - 1, tileXForLng(centerLng + dLng, z));
    var y0 = Math.max(0, tileYForLat(centerLat + dLat, z));
    var y1 = Math.min(n - 1, tileYForLat(centerLat - dLat, z));
    for (var x = x0; x <= x1; x++) {
      for (var y = y0; y <= y1; y++) tiles.push({ z: z, x: x, y: y });
    }
  }
  return tiles;
}

function tileKey(t) { return 'dtk25/' + t.z + '/' + t.x + '/' + t.y; }

/* WMS-GetMap-URL für genau eine 256-px-Kachel in EPSG:3857. */
function dtkTileUrl(z, x, y) {
  var origin = 20037508.342789244; // halber Erdumfang in Web-Mercator-Metern
  var tileM = 2 * origin / Math.pow(2, z);
  var minX = -origin + x * tileM;
  var maxY = origin - y * tileM;
  var bbox = [minX, maxY - tileM, minX + tileM, maxY].join(',');
  return OFFLINE.wmsUrl + '?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap' +
    '&LAYERS=' + OFFLINE.layer + '&SRS=EPSG:3857&BBOX=' + bbox +
    '&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=false';
}

/* ----- Wischvergleich -----
   Der Trennbalken sitzt bei ratio (0..1) der Kartenbreite. Die rechte
   Ebene wird per CSS clip: rect() auf den Bereich rechts des Balkens
   beschnitten; nw/se sind die Kartenecken in Layer-Koordinaten. */
function clampRatio(r) {
  if (typeof r !== 'number' || !isFinite(r)) return 0.5;
  return Math.min(0.98, Math.max(0.02, r));
}
function swipeClipRect(nw, se, ratio) {
  var x = Math.round(nw.x + clampRatio(ratio) * (se.x - nw.x));
  return 'rect(' + Math.round(nw.y) + 'px,' + Math.round(se.x) + 'px,' +
    Math.round(se.y) + 'px,' + x + 'px)';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { haversineM: haversineM, computeStats: computeStats, shouldAcceptPoint: shouldAcceptPoint, buildGpx: buildGpx, escapeXml: escapeXml, tilesForArea: tilesForArea, dtkTileUrl: dtkTileUrl, tileKey: tileKey, OFFLINE: OFFLINE, clampRatio: clampRatio, swipeClipRect: swipeClipRect };
}

/* ---------- Browser-App ---------- */

if (typeof document !== 'undefined' && typeof L !== 'undefined') {
  (function init() {
    var LDBV_ATTR = '© Bayerische Vermessungsverwaltung (LDBV), <a href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noopener">CC BY 4.0</a>';
    var OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende';

    var map = L.map('map', { zoomControl: false, maxZoom: 20 })
      .setView([48.1372, 11.5756], 12); // München als Startansicht
    map.attributionControl.setPrefix(false);

    function wms(url, layer) {
      return L.tileLayer.wms(url, {
        layers: layer, format: 'image/png', transparent: false,
        version: '1.3.0', maxZoom: 20, attribution: LDBV_ATTR
      });
    }

    /* DTK25 als eigene Kachelebene: erst lokaler Offline-Speicher
       (IndexedDB), sonst Netz. So funktioniert ein gespeichertes Gebiet
       auch ohne Verbindung; außerhalb wird wie bisher online geladen. */
    var DtkLayer = L.GridLayer.extend({
      createTile: function (coords, done) {
        var img = document.createElement('img');
        img.alt = '';
        var url = dtkTileUrl(coords.z, coords.x, coords.y);
        var objectUrl = null;
        img.onload = function () { if (objectUrl) URL.revokeObjectURL(objectUrl); done(null, img); };
        img.onerror = function () {
          if (objectUrl) { // gespeicherte Kachel defekt -> Netz versuchen
            URL.revokeObjectURL(objectUrl); objectUrl = null;
            img.onerror = function () { done(new Error('Kachel fehlt'), img); };
            img.src = url;
          } else done(new Error('Kachel fehlt'), img);
        };
        dbGet('tiles', tileKey(coords)).then(function (rec) {
          if (rec && rec.blob) {
            objectUrl = URL.createObjectURL(rec.blob);
            img.src = objectUrl;
          } else img.src = url;
        }).catch(function () { img.src = url; });
        return img;
      }
    });

    /* Fabrik statt fester Instanzen: Wisch- und Kartenvergleich brauchen
       eigene Ebenen-Instanzen derselben Karte (eine Ebene kann nicht auf
       zwei Karten bzw. zweimal beschnitten in einer Karte liegen). */
    function makeBasemap(key) {
      if (key === 'dop20c') return wms('https://geoservices.bayern.de/od/wms/dop/v1/dop20?', 'by_dop20c');
      if (key === 'dop20g') return wms('https://geoservices.bayern.de/od/wms/dop/v1/dop20?', 'by_dop20g');
      if (key === 'dtk25') return new DtkLayer({
        minNativeZoom: OFFLINE.minZoom, maxNativeZoom: OFFLINE.maxZoom,
        maxZoom: 20, attribution: LDBV_ATTR
      });
      if (key === 'webvektor' && typeof L.maplibreGL === 'function') {
        return L.maplibreGL({
          style: 'https://vtod1.bayernwolke.de/styles/by_style_standard.json',
          attribution: LDBV_ATTR,
          interactive: false
        });
      }
      return null;
    }
    function makeBasemapOrOsm(key) {
      return makeBasemap(key) || L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: OSM_ATTR });
    }
    var basemaps = { dtk25: null }; // nur für Offline-Redraw, siehe unten

    var currentBase = null;
    var currentBaseKey = 'dop20c';
    var basemapSelect = document.getElementById('basemap');
    function setBasemap(key) {
      if (!makeBasemap(key) && key !== 'osm') {
        showMessage('Die Webkarte Vektor konnte nicht geladen werden (WebGL/MapLibre nicht verfügbar). Es wird OpenStreetMap gezeigt.', 8000);
        key = 'osm';
      }
      currentBaseKey = key;
      basemapSelect.value = key;
      try { localStorage.setItem('gpx-basemap', key); } catch (e) { /* ignorieren */ }
      if (swipe.active) { // im Wischvergleich steuert die Hauptauswahl die linke Seite
        if (key !== 'webvektor') {
          el['swipe-left'].value = key;
          setSwipeSide('left', key);
        }
        return;
      }
      if (currentBase) map.removeLayer(currentBase);
      currentBase = makeBasemapOrOsm(key);
      if (key === 'dtk25') basemaps.dtk25 = currentBase;
      currentBase.addTo(map);
      if (compare.active) el['compare-1'].value = key;
      bringOverlaysToFront();
    }

    var trackGroup = L.layerGroup().addTo(map);   // laufende Aufzeichnung
    var viewedGroup = L.layerGroup().addTo(map);  // angesehene gespeicherte Tour
    var segmentLines = [];
    var posMarker = null, accCircle = null;
    var firstFixDone = false;
    // Spiegel für die zweite Karte im Kartenvergleich
    var posMarker2 = null, accCircle2 = null, segmentLines2 = [];

    function bringOverlaysToFront() {
      [viewedGroup, trackGroup].forEach(function (g) {
        g.eachLayer(function (l) { if (l.bringToFront) l.bringToFront(); });
      });
      if (accCircle && accCircle.bringToFront) accCircle.bringToFront();
      if (posMarker && posMarker.bringToFront) posMarker.bringToFront();
    }

    /* ----- IndexedDB (Touren + laufende Aufzeichnung, nur lokal) ----- */
    var dbPromise = null;
    function openDb() {
      if (!dbPromise) {
        dbPromise = new Promise(function (resolve, reject) {
          var req = indexedDB.open('gpx-tracker', 2);
          req.onupgradeneeded = function () {
            var db = req.result;
            if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('session')) db.createObjectStore('session', { keyPath: 'key' });
            if (!db.objectStoreNames.contains('tiles')) db.createObjectStore('tiles', { keyPath: 'key' });
            if (!db.objectStoreNames.contains('offline')) db.createObjectStore('offline', { keyPath: 'key' });
          };
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () { reject(req.error); };
        });
      }
      return dbPromise;
    }
    function idb(store, mode, fn) {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(store, mode);
          var req = fn(tx.objectStore(store));
          tx.oncomplete = function () { resolve(req ? req.result : undefined); };
          tx.onerror = function () { reject(tx.error); };
        });
      });
    }
    var dbGet = function (store, key) { return idb(store, 'readonly', function (s) { return s.get(key); }); };
    var dbPut = function (store, val) { return idb(store, 'readwrite', function (s) { return s.put(val); }); };
    var dbDel = function (store, key) { return idb(store, 'readwrite', function (s) { return s.delete(key); }); };
    var dbAll = function (store) { return idb(store, 'readonly', function (s) { return s.getAll(); }); };
    var dbKeys = function (store) { return idb(store, 'readonly', function (s) { return s.getAllKeys(); }); };
    var dbClear = function (store) { return idb(store, 'readwrite', function (s) { return s.clear(); }); };

    /* ----- Zustand ----- */
    var state = {
      status: 'idle', // idle | recording | paused
      segments: [],
      activeMs: 0,
      lastResumeAt: null,
      startedAt: null,
      lastPoint: null,
      lastPos: null,
      follow: true
    };
    var watchId = null, wakeLock = null, msgTimer = null;
    var gpsState = 'off'; // off | waiting | active | error
    var gpsButtons = [];

    var el = {};
    ['message', 'stat-distance', 'stat-duration', 'stat-speed', 'stat-avg-speed', 'stat-ele',
     'stat-ascent', 'stat-accuracy', 'stat-status', 'btn-start', 'btn-pause', 'btn-resume',
     'btn-finish', 'btn-discard', 'btn-follow', 'btn-tours', 'tours-panel',
     'btn-close-tours', 'tours-list', 'tours-empty', 'btn-fullscreen',
     'btn-exit-fullscreen', 'btn-offline', 'offline-panel', 'btn-close-offline',
     'offline-info', 'offline-progress-wrap', 'offline-progress', 'offline-progress-text',
     'btn-offline-download', 'btn-offline-cancel', 'btn-offline-delete',
     'btn-swipe', 'btn-compare', 'swipe-bar', 'compare-bar', 'swipe-left',
     'swipe-right', 'compare-1', 'compare-2', 'swipe-divider', 'map2'].forEach(function (id) {
      el[id] = document.getElementById(id);
    });

    function showMessage(text, ms) {
      el['message'].textContent = text;
      el['message'].hidden = false;
      if (msgTimer) clearTimeout(msgTimer);
      if (ms) msgTimer = setTimeout(function () { el['message'].hidden = true; }, ms);
    }
    function hideMessage() { el['message'].hidden = true; }

    /* ----- GPS-Knopf auf jeder Karte -----
       Runder ◎-Knopf oben rechts in jedem Kartenfenster (Hauptkarte,
       im Wischvergleich einmal, im Kartenvergleich auf beiden Hälften).
       Tippen aktiviert GPS bzw. springt zur aktuellen Position.
       Farbe zeigt den Zustand: weiß = aus, gelb pulsierend = sucht,
       grün = GPS aktiv, rot = Fehler/kein Zugriff. */
    function updateGpsButtons() {
      var label = gpsState === 'active' ? 'GPS aktiv – zur aktuellen Position springen'
        : gpsState === 'waiting' ? 'GPS sucht Position …'
        : gpsState === 'error' ? 'GPS nicht verfügbar – erneut versuchen'
        : 'GPS aktivieren und zur aktuellen Position springen';
      gpsButtons.forEach(function (btn) {
        btn.className = 'gps-btn gps-' + gpsState;
        btn.setAttribute('aria-pressed', gpsState === 'active' || gpsState === 'waiting' ? 'true' : 'false');
        btn.setAttribute('aria-label', label);
        btn.title = label;
      });
    }
    function setGpsState(s) { gpsState = s; updateGpsButtons(); }

    function locate() {
      state.follow = true; updateFollowBtn();
      if (!ensureWatch()) return;
      if (state.lastPos) map.setView([state.lastPos.lat, state.lastPos.lng], Math.max(map.getZoom(), 16));
      else showMessage('Position wird ermittelt …', 5000);
    }

    var GpsControl = L.Control.extend({
      options: { position: 'topright' },
      onAdd: function () {
        var wrap = L.DomUtil.create('div', 'leaflet-bar gps-control');
        var btn = L.DomUtil.create('button', 'gps-btn gps-off', wrap);
        btn.type = 'button';
        btn.textContent = '◎';
        btn.addEventListener('click', locate);
        L.DomEvent.disableClickPropagation(wrap);
        L.DomEvent.disableScrollPropagation(wrap);
        gpsButtons.push(btn);
        updateGpsButtons();
        return wrap;
      }
    });
    map.addControl(new GpsControl());

    function fmtKm(m) { return (m / 1000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' km'; }
    function fmtDuration(ms) {
      var s = Math.floor(ms / 1000);
      var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
      return h + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
    }
    function elapsedMs() {
      return state.activeMs + (state.status === 'recording' && state.lastResumeAt ? Date.now() - state.lastResumeAt : 0);
    }

    function updateStats() {
      var st = computeStats(state.segments);
      var dur = elapsedMs();
      el['stat-distance'].textContent = fmtKm(st.distanceM);
      el['stat-duration'].textContent = fmtDuration(dur);
      el['stat-ascent'].textContent = Math.round(st.ascentM) + ' m';
      el['stat-avg-speed'].textContent = dur > 5000 && st.distanceM > 0
        ? (st.distanceM / (dur / 1000) * 3.6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' km/h'
        : '– km/h';
      el['stat-status'].textContent =
        state.status === 'recording' ? '● Aufzeichnung' :
        state.status === 'paused' ? '⏸ Pause' : 'Bereit';
    }

    function updateButtons() {
      el['btn-start'].hidden = state.status !== 'idle';
      el['btn-pause'].hidden = state.status !== 'recording';
      el['btn-resume'].hidden = state.status !== 'paused';
      el['btn-finish'].hidden = state.status === 'idle';
      el['btn-discard'].hidden = state.status === 'idle';
    }

    /* ----- Session zwischenspeichern / wiederherstellen ----- */
    function saveSession() {
      if (state.status === 'idle') return;
      var data = {
        key: 'current', status: state.status, segments: state.segments,
        activeMs: elapsedMs(), startedAt: state.startedAt, savedAt: Date.now()
      };
      dbPut('session', data).catch(function () { /* Backup unten */ });
      try { localStorage.setItem('gpx-session-backup', JSON.stringify(data)); } catch (e) { /* ignorieren */ }
    }
    function clearSession() {
      dbDel('session', 'current').catch(function () { /* ignorieren */ });
      try { localStorage.removeItem('gpx-session-backup'); } catch (e) { /* ignorieren */ }
    }

    function drawSegments(group, segments, color) {
      group.clearLayers();
      var lines = [];
      segments.forEach(function (seg) {
        if (!seg || seg.length === 0) { lines.push(null); return; }
        var latlngs = seg.map(function (p) { return [p.lat, p.lng]; });
        L.polyline(latlngs, { color: '#ffffff', weight: 8, opacity: 0.85 }).addTo(group);
        var line = L.polyline(latlngs, { color: color, weight: 4.5, opacity: 0.95 }).addTo(group);
        lines.push(line);
      });
      return lines;
    }

    function restoreSession() {
      return dbGet('session', 'current').catch(function () { return null; }).then(function (data) {
        if (!data) {
          try { data = JSON.parse(localStorage.getItem('gpx-session-backup') || 'null'); } catch (e) { data = null; }
        }
        if (!data || !data.segments || computeStats(data.segments).pointCount === 0) return;
        state.segments = data.segments;
        state.activeMs = data.activeMs || 0;
        state.startedAt = data.startedAt || null;
        state.status = 'paused'; // nach Neuladen nie automatisch weiter aufzeichnen
        var flat = [].concat.apply([], state.segments);
        state.lastPoint = flat.length ? flat[flat.length - 1] : null;
        segmentLines = drawSegments(trackGroup, state.segments, '#dc2626');
        updateButtons(); updateStats();
        showMessage('Eine unterbrochene Aufzeichnung wurde wiederhergestellt und ist pausiert. Mit „Weiter“ zeichnest du weiter auf, mit „Beenden“ speicherst du die Tour.', 12000);
      });
    }

    /* ----- GPS ----- */
    function geoErrorText(err) {
      var base = 'Standort konnte nicht ermittelt werden.';
      if (err && err.code === 1) base = 'Der Standortzugriff wurde verweigert.';
      else if (err && err.code === 2) base = 'Die Position ist gerade nicht verfügbar (z. B. kein GPS-Empfang).';
      else if (err && err.code === 3) base = 'Die Standortbestimmung hat zu lange gedauert.';
      return base + ' Auf dem iPhone: Einstellungen → Datenschutz & Sicherheit → Ortungsdienste einschalten, dann bei „Safari-Websites“ (bzw. beim GPX-Tracker, wenn er auf dem Home-Bildschirm liegt) „Beim Verwenden der App“ wählen und „Genauer Standort“ aktivieren. Danach hier erneut starten.';
    }

    function ensureWatch() {
      if (watchId !== null) return true;
      if (!('geolocation' in navigator)) {
        setGpsState('error');
        showMessage('Dieses Gerät bzw. dieser Browser unterstützt keine Standortbestimmung (Geolocation).');
        return false;
      }
      setGpsState(state.lastPos ? 'active' : 'waiting');
      watchId = navigator.geolocation.watchPosition(onPosition, function (err) {
        setGpsState('error');
        showMessage(geoErrorText(err));
      }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
      return true;
    }

    function onPosition(pos) {
      hideMessage();
      if (gpsState !== 'active') setGpsState('active');
      var c = pos.coords;
      var p = {
        lat: c.latitude, lng: c.longitude,
        ele: (typeof c.altitude === 'number' && isFinite(c.altitude)) ? c.altitude : null,
        accuracy: (typeof c.accuracy === 'number') ? c.accuracy : null,
        time: pos.timestamp || Date.now()
      };
      state.lastPos = p;
      var latlng = [p.lat, p.lng];
      if (!posMarker) {
        posMarker = L.marker(latlng, {
          icon: L.divIcon({ className: '', html: '<div style="width:18px;height:18px;border-radius:50%;background:#2563eb;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.5)"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
          interactive: false
        }).addTo(map);
        accCircle = L.circle(latlng, { radius: p.accuracy || 0, color: '#2563eb', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(map);
      } else {
        posMarker.setLatLng(latlng);
        accCircle.setLatLng(latlng);
        if (p.accuracy) accCircle.setRadius(p.accuracy);
      }
      el['stat-accuracy'].textContent = p.accuracy ? '± ' + Math.round(p.accuracy) + ' m' : '– m';
      el['stat-ele'].textContent = p.ele !== null ? Math.round(p.ele) + ' m' : '– m';
      if (typeof c.speed === 'number' && isFinite(c.speed) && c.speed >= 0) {
        el['stat-speed'].textContent = (c.speed * 3.6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' km/h';
      }
      if (compare.active && compare.map2) {
        if (!posMarker2) {
          posMarker2 = L.marker(latlng, {
            icon: L.divIcon({ className: '', html: '<div style="width:18px;height:18px;border-radius:50%;background:#2563eb;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.5)"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
            interactive: false
          }).addTo(compare.map2);
          accCircle2 = L.circle(latlng, { radius: p.accuracy || 0, color: '#2563eb', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(compare.map2);
        } else {
          posMarker2.setLatLng(latlng);
          accCircle2.setLatLng(latlng);
          if (p.accuracy) accCircle2.setRadius(p.accuracy);
        }
      }
      if (!firstFixDone) {
        // Erster GPS-Fix: einmalig auf die aktuelle Position zentrieren
        // und heranzoomen. Danach springt die Karte nicht mehr ungefragt.
        firstFixDone = true;
        map.setView(latlng, 17);
      } else if (state.follow) map.panTo(latlng, { animate: true });

      if (state.status === 'recording') {
        var seg = state.segments[state.segments.length - 1];
        var last = seg.length ? seg[seg.length - 1] : null;
        if (shouldAcceptPoint(last, p)) {
          if (last && (typeof c.speed !== 'number' || !isFinite(c.speed))) {
            var dt = (p.time - last.time) / 1000;
            if (dt > 0) el['stat-speed'].textContent = (haversineM(last, p) / dt * 3.6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' km/h';
          }
          seg.push(p);
          state.lastPoint = p;
          var idx = state.segments.length - 1;
          if (!segmentLines[idx]) {
            segmentLines = drawSegments(trackGroup, state.segments, '#dc2626');
            if (compare.active && compare.trackGroup2) {
              segmentLines2 = drawSegments(compare.trackGroup2, state.segments, '#dc2626');
            }
          } else {
            segmentLines[idx].addLatLng(latlng);
            if (compare.active && segmentLines2[idx]) segmentLines2[idx].addLatLng(latlng);
          }
          bringOverlaysToFront();
          saveSession();
        }
      }
      updateStats();
    }

    /* ----- Wake Lock ----- */
    function requestWakeLock() {
      if (!('wakeLock' in navigator)) return;
      navigator.wakeLock.request('screen').then(function (lock) {
        wakeLock = lock;
      }).catch(function () { /* nicht verfügbar – Hinweis steht in der UI */ });
    }
    function releaseWakeLock() {
      if (wakeLock) { wakeLock.release().catch(function () {}); wakeLock = null; }
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && state.status === 'recording') requestWakeLock();
      if (document.visibilityState === 'hidden') saveSession();
    });
    window.addEventListener('beforeunload', saveSession);

    /* ----- Aufzeichnung steuern ----- */
    function setStatus(s) { state.status = s; updateButtons(); updateStats(); }

    el['btn-start'].addEventListener('click', function () {
      if (!ensureWatch()) return;
      state.segments = [[]];
      state.activeMs = 0;
      state.startedAt = Date.now();
      state.lastResumeAt = Date.now();
      state.lastPoint = null;
      segmentLines = [];
      trackGroup.clearLayers();
      viewedGroup.clearLayers();
      setStatus('recording');
      requestWakeLock();
      saveSession();
    });

    el['btn-pause'].addEventListener('click', function () {
      state.activeMs = elapsedMs();
      state.lastResumeAt = null;
      setStatus('paused');
      releaseWakeLock();
      saveSession();
    });

    el['btn-resume'].addEventListener('click', function () {
      if (!ensureWatch()) return;
      var lastSeg = state.segments[state.segments.length - 1];
      if (!lastSeg || lastSeg.length > 0) state.segments.push([]); // neues Segment nach Pause
      state.lastResumeAt = Date.now();
      setStatus('recording');
      requestWakeLock();
      saveSession();
    });

    function resetRecording() {
      state.segments = []; state.activeMs = 0; state.lastResumeAt = null;
      state.startedAt = null; state.lastPoint = null; segmentLines = [];
      trackGroup.clearLayers();
      setStatus('idle');
      releaseWakeLock();
      clearSession();
    }

    el['btn-finish'].addEventListener('click', function () {
      if (state.status === 'recording') { state.activeMs = elapsedMs(); state.lastResumeAt = null; setStatus('paused'); }
      var st = computeStats(state.segments);
      if (st.pointCount < 2) {
        showMessage('Es wurden noch keine ausreichenden GPS-Punkte aufgezeichnet. Warte auf ein genaues GPS-Signal (Genauigkeit unter 50 m) und bewege dich ein paar Meter – oder verwirf die Aufzeichnung.', 10000);
        return;
      }
      var d = new Date();
      var def = 'Tour ' + d.toLocaleDateString('de-DE') + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      var name = window.prompt('Name der Tour:', def);
      if (name === null) return; // bleibt pausiert
      name = name.trim() || def;
      var track = {
        id: String(Date.now()),
        name: name,
        createdAt: new Date(state.startedAt || Date.now()).toISOString(),
        segments: state.segments,
        distanceM: st.distanceM,
        durationMs: state.activeMs,
        ascentM: st.ascentM
      };
      dbPut('tracks', track).then(function () {
        resetRecording();
        viewTrack(track);
        showMessage('Tour „' + name + '“ wurde lokal in diesem Browser gespeichert.', 6000);
        renderTours();
      }).catch(function () {
        showMessage('Die Tour konnte nicht gespeichert werden (lokaler Speicher nicht verfügbar). Bitte als GPX exportieren, sobald das möglich ist, oder Browser-Speicher prüfen.');
      });
    });

    el['btn-discard'].addEventListener('click', function () {
      if (window.confirm('Aufzeichnung wirklich verwerfen? Die aufgezeichneten Punkte gehen verloren.')) {
        resetRecording();
        showMessage('Aufzeichnung verworfen.', 4000);
      }
    });

    function updateFollowBtn() {
      el['btn-follow'].textContent = 'Karte folgt: ' + (state.follow ? 'an' : 'aus');
      el['btn-follow'].setAttribute('aria-pressed', state.follow ? 'true' : 'false');
    }
    el['btn-follow'].addEventListener('click', function () {
      state.follow = !state.follow; updateFollowBtn();
      if (state.follow && state.lastPos) map.panTo([state.lastPos.lat, state.lastPos.lng]);
    });
    map.on('dragstart', function () { if (state.follow) { state.follow = false; updateFollowBtn(); } });

    /* ----- Gespeicherte Touren ----- */
    function viewTrack(track) {
      drawSegments(viewedGroup, track.segments, '#1d4ed8');
      var pts = [];
      track.segments.forEach(function (seg) { seg.forEach(function (p) { pts.push([p.lat, p.lng]); }); });
      if (pts.length) {
        L.circleMarker(pts[0], { radius: 7, color: '#fff', weight: 2, fillColor: '#16a34a', fillOpacity: 1 }).addTo(viewedGroup).bindTooltip('Start');
        L.circleMarker(pts[pts.length - 1], { radius: 7, color: '#fff', weight: 2, fillColor: '#dc2626', fillOpacity: 1 }).addTo(viewedGroup).bindTooltip('Ziel');
        state.follow = false; updateFollowBtn();
        map.fitBounds(L.latLngBounds(pts), { padding: [30, 30] });
      }
      bringOverlaysToFront();
    }

    function exportGpx(track) {
      var blob = new Blob([buildGpx(track)], { type: 'application/gpx+xml' });
      var a = document.createElement('a');
      var safe = track.name.replace(/[^\wäöüÄÖÜß -]+/g, '').trim().replace(/\s+/g, '-') || 'tour';
      a.href = URL.createObjectURL(blob);
      a.download = safe + '.gpx';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }

    function renderTours() {
      return dbAll('tracks').catch(function () { return []; }).then(function (tracks) {
        tracks.sort(function (a, b) { return (b.createdAt || '').localeCompare(a.createdAt || ''); });
        el['tours-empty'].hidden = tracks.length > 0;
        el['tours-list'].innerHTML = '';
        tracks.forEach(function (track) {
          var li = document.createElement('li');
          var name = document.createElement('div'); name.className = 'tour-name'; name.textContent = track.name;
          var meta = document.createElement('div'); meta.className = 'tour-meta';
          meta.textContent = new Date(track.createdAt).toLocaleString('de-DE') + ' · ' +
            fmtKm(track.distanceM || 0) + ' · ' + fmtDuration(track.durationMs || 0) +
            ' · Anstieg ' + Math.round(track.ascentM || 0) + ' m';
          var actions = document.createElement('div'); actions.className = 'tour-actions';
          function btn(label, fn) {
            var b = document.createElement('button'); b.type = 'button'; b.textContent = label;
            b.addEventListener('click', fn); actions.appendChild(b);
          }
          btn('Ansehen', function () { el['tours-panel'].hidden = true; viewTrack(track); });
          btn('GPX-Export', function () { exportGpx(track); });
          btn('Umbenennen', function () {
            var n = window.prompt('Neuer Name:', track.name);
            if (n === null || !n.trim()) return;
            track.name = n.trim();
            dbPut('tracks', track).then(renderTours);
          });
          btn('Löschen', function () {
            if (!window.confirm('Tour „' + track.name + '“ wirklich löschen?')) return;
            dbDel('tracks', track.id).then(renderTours);
          });
          li.appendChild(name); li.appendChild(meta); li.appendChild(actions);
          el['tours-list'].appendChild(li);
        });
      });
    }

    el['btn-tours'].addEventListener('click', function () {
      el['tours-panel'].hidden = false;
      renderTours();
    });
    el['btn-close-tours'].addEventListener('click', function () { el['tours-panel'].hidden = true; });

    basemapSelect.addEventListener('change', function () { setBasemap(basemapSelect.value); });

    /* ----- Wischvergleich (Map-Swipe) -----
       Zwei Rasterkarten in derselben Karte, senkrechter Trennbalken:
       links die eine, rechts die andere. Die rechte Ebene wird per
       CSS clip beschnitten. Webkarte Vektor ist hier ausgenommen
       (MapLibre-Canvas lässt sich so nicht sauber beschneiden). */
    var swipe = { active: false, left: null, right: null, ratio: 0.5 };

    function updateSwipeClip() {
      if (!swipe.active || !swipe.right) return;
      var container = swipe.right.getContainer && swipe.right.getContainer();
      if (!container) return;
      var nw = map.containerPointToLayerPoint([0, 0]);
      var se = map.containerPointToLayerPoint(map.getSize());
      container.style.clip = swipeClipRect(nw, se, swipe.ratio);
      el['swipe-divider'].style.left = (swipe.ratio * 100) + '%';
    }

    function setSwipeSide(side, key) {
      var old = swipe[side];
      if (old) map.removeLayer(old);
      swipe[side] = makeBasemapOrOsm(key);
      if (key === 'dtk25') basemaps.dtk25 = swipe[side];
      swipe[side].addTo(map);
      bringOverlaysToFront();
      updateSwipeClip();
    }

    function setSwipe(on) {
      if (on === swipe.active) return;
      if (on && compare.active) setCompare(false);
      swipe.active = on;
      document.body.classList.toggle('swipe', on);
      el['btn-swipe'].setAttribute('aria-pressed', on ? 'true' : 'false');
      el['swipe-bar'].hidden = !on;
      el['swipe-divider'].hidden = !on;
      if (on) {
        if (currentBase) { map.removeLayer(currentBase); currentBase = null; }
        setSwipeSide('left', el['swipe-left'].value);
        setSwipeSide('right', el['swipe-right'].value);
      } else {
        ['left', 'right'].forEach(function (side) {
          if (swipe[side]) {
            var c = swipe[side].getContainer && swipe[side].getContainer();
            if (c) c.style.clip = '';
            map.removeLayer(swipe[side]);
            swipe[side] = null;
          }
        });
        setBasemap(el['swipe-left'].value);
      }
      setTimeout(function () { map.invalidateSize(); updateSwipeClip(); }, 60);
    }

    el['btn-swipe'].addEventListener('click', function () { setSwipe(!swipe.active); });
    el['swipe-left'].addEventListener('change', function () {
      if (swipe.active) setSwipeSide('left', el['swipe-left'].value);
    });
    el['swipe-right'].addEventListener('change', function () {
      if (swipe.active) setSwipeSide('right', el['swipe-right'].value);
    });
    map.on('move zoom resize', updateSwipeClip);

    (function initSwipeDrag() {
      var divider = el['swipe-divider'];
      var dragging = false;
      function ratioFromEvent(e) {
        var rect = map.getContainer().getBoundingClientRect();
        return clampRatio((e.clientX - rect.left) / rect.width);
      }
      divider.addEventListener('pointerdown', function (e) {
        dragging = true;
        divider.setPointerCapture(e.pointerId);
        swipe.ratio = ratioFromEvent(e);
        updateSwipeClip();
        e.preventDefault();
      });
      divider.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        swipe.ratio = ratioFromEvent(e);
        updateSwipeClip();
      });
      ['pointerup', 'pointercancel'].forEach(function (type) {
        divider.addEventListener(type, function () { dragging = false; });
      });
    })();

    /* ----- Kartenvergleich (zwei synchronisierte Karten) -----
       Zweite Karte unter- bzw. neben der ersten; Schwenken/Zoomen auf
       einer bewegt die andere mit. Position und Track werden gespiegelt. */
    var compare = { active: false, map2: null, base2: null, trackGroup2: null, syncing: false };

    function ensureMap2() {
      if (compare.map2) return;
      compare.map2 = L.map('map2', { zoomControl: false, maxZoom: 20 })
        .setView(map.getCenter(), map.getZoom());
      compare.map2.attributionControl.setPrefix(false);
      compare.map2.addControl(new GpsControl());
      compare.trackGroup2 = L.layerGroup().addTo(compare.map2);
      function sync(from, to) {
        from.on('move', function () {
          if (compare.syncing || !compare.active) return;
          compare.syncing = true;
          to.setView(from.getCenter(), from.getZoom(), { animate: false });
          compare.syncing = false;
        });
      }
      sync(map, compare.map2);
      sync(compare.map2, map);
      compare.map2.on('dragstart', function () {
        if (state.follow) { state.follow = false; updateFollowBtn(); }
      });
    }

    function setCompareBase2(key) {
      if (compare.base2) compare.map2.removeLayer(compare.base2);
      compare.base2 = makeBasemapOrOsm(key);
      if (key === 'dtk25') basemaps.dtk25 = compare.base2;
      compare.base2.addTo(compare.map2);
      if (compare.trackGroup2) {
        compare.trackGroup2.eachLayer(function (l) { if (l.bringToFront) l.bringToFront(); });
      }
    }

    function setCompare(on) {
      if (on === compare.active) return;
      if (on && swipe.active) setSwipe(false);
      compare.active = on;
      el['btn-compare'].setAttribute('aria-pressed', on ? 'true' : 'false');
      el['compare-bar'].hidden = !on;
      el['map2'].hidden = !on;
      document.body.classList.toggle('compare', on);
      if (on) {
        ensureMap2();
        el['compare-1'].value = currentBaseKey;
        setCompareBase2(el['compare-2'].value);
        segmentLines2 = drawSegments(compare.trackGroup2, state.segments, '#dc2626');
        if (state.lastPos && !posMarker2) {
          // Marker wird beim nächsten GPS-Fix angelegt; bis dahin zentrieren
          compare.map2.setView([state.lastPos.lat, state.lastPos.lng], map.getZoom());
        }
      }
      setTimeout(function () {
        map.invalidateSize();
        if (compare.map2) {
          compare.map2.invalidateSize();
          if (on) compare.map2.setView(map.getCenter(), map.getZoom(), { animate: false });
        }
        updateSwipeClip();
      }, 60);
    }

    el['btn-compare'].addEventListener('click', function () { setCompare(!compare.active); });
    el['compare-1'].addEventListener('change', function () { setBasemap(el['compare-1'].value); });
    el['compare-2'].addEventListener('change', function () {
      if (compare.active) setCompareBase2(el['compare-2'].value);
    });
    window.addEventListener('resize', function () {
      if (compare.map2 && compare.active) compare.map2.invalidateSize();
      updateSwipeClip();
    });

    /* ----- Vollbildmodus -----
       Blendet Kopfzeile und Nebenbedienung aus, sodass die Karte fast den
       ganzen Bildschirm nutzt. Wo der Browser es erlaubt (Desktop/Android),
       wird zusätzlich echtes Vollbild angefordert; auf dem iPhone in Safari
       gibt es das für Webseiten nicht, dort wirkt nur die kompakte Ansicht
       (als Home-Bildschirm-App läuft der Tracker ohnehin bildschirmfüllend). */
    function setFullscreen(on) {
      document.body.classList.toggle('fullscreen', on);
      el['btn-exit-fullscreen'].hidden = !on;
      el['btn-fullscreen'].setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(function () { /* kompakte Ansicht reicht */ });
      }
      if (!on && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(function () { /* ignorieren */ });
      }
      setTimeout(function () {
        map.invalidateSize();
        if (compare.map2 && compare.active) compare.map2.invalidateSize();
        updateSwipeClip();
      }, 60);
    }
    el['btn-fullscreen'].addEventListener('click', function () { setFullscreen(true); });
    el['btn-exit-fullscreen'].addEventListener('click', function () { setFullscreen(false); });
    document.addEventListener('fullscreenchange', function () {
      if (!document.fullscreenElement && document.body.classList.contains('fullscreen')) {
        setFullscreen(false);
      }
    });

    /* ----- Offline-Gebiet (DTK25) -----
       Ein Gebiet von 10×10 km um die Kartenmitte, Zoom 12–17.
       Logik: Erneutes Speichern lädt nur fehlende Kacheln nach (Resume);
       erst nach erfolgreichem Durchlauf werden Kacheln eines alten,
       verschobenen Gebiets gelöscht, sodass nie ein halb ersetztes
       Gebiet zurückbleibt. Abbrechen behält alles bis dahin Geladene. */
    var offlineState = { running: false, cancel: false };

    function fmtMB(bytes) {
      return (bytes / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 0 }) + ' MB';
    }

    function refreshOfflineInfo() {
      return Promise.all([
        dbGet('offline', 'dtk25-area').catch(function () { return null; }),
        dbAll('tiles').catch(function () { return []; })
      ]).then(function (res) {
        var meta = res[0], tiles = res[1];
        var bytes = tiles.reduce(function (sum, t) { return sum + (t.size || 0); }, 0);
        var text;
        if (meta && tiles.length) {
          text = 'Gespeichert: DTK25, 10 × 10 km um ' +
            meta.lat.toFixed(4).replace('.', ',') + ', ' + meta.lng.toFixed(4).replace('.', ',') +
            ' vom ' + new Date(meta.savedAt).toLocaleString('de-DE') + ' – ' +
            tiles.length.toLocaleString('de-DE') + ' von ' + meta.totalTiles.toLocaleString('de-DE') +
            ' Kacheln, ca. ' + fmtMB(bytes) + ' auf diesem Gerät.';
          if (tiles.length < meta.totalTiles) {
            text += ' Es fehlen noch Kacheln – „Gebiet offline speichern“ lädt nur die fehlenden nach.';
          }
        } else {
          text = 'Noch kein Gebiet gespeichert. Karte auf das gewünschte Gebiet schieben, dann unten speichern. ' +
            'Die DTK25 ist danach dort ohne Netz verfügbar (Zoom 12–17).';
        }
        if (navigator.storage && navigator.storage.estimate) {
          return navigator.storage.estimate().then(function (est) {
            if (est && est.quota) {
              text += ' Speicher insgesamt: ca. ' + fmtMB(est.usage || 0) + ' von ' + fmtMB(est.quota) + ' belegt.';
            }
            el['offline-info'].textContent = text;
            el['btn-offline-delete'].hidden = !(meta && tiles.length);
          }).catch(function () { el['offline-info'].textContent = text; });
        }
        el['offline-info'].textContent = text;
        el['btn-offline-delete'].hidden = !(meta && tiles.length);
      });
    }

    function setOfflineProgress(done, total, failed) {
      el['offline-progress-wrap'].hidden = false;
      el['offline-progress'].max = total;
      el['offline-progress'].value = done;
      el['offline-progress-text'].textContent =
        done.toLocaleString('de-DE') + ' von ' + total.toLocaleString('de-DE') + ' Kacheln' +
        (total ? ' (' + Math.round(done / total * 100) + ' %)' : '') +
        (failed ? ' – ' + failed.toLocaleString('de-DE') + ' fehlgeschlagen' : '');
    }

    function downloadOfflineArea() {
      if (offlineState.running) return;
      var center = map.getCenter();
      var tiles = tilesForArea(center.lat, center.lng, OFFLINE.sizeM, OFFLINE.minZoom, OFFLINE.maxZoom);
      var estMB = Math.round(tiles.length * OFFLINE.avgTileBytes / 1048576);
      var ok = window.confirm(
        'DTK25 für 10 × 10 km um die aktuelle Kartenmitte offline speichern?\n\n' +
        tiles.length.toLocaleString('de-DE') + ' Kacheln (Zoom ' + OFFLINE.minZoom + '–' + OFFLINE.maxZoom +
        '), geschätzt ca. ' + estMB + ' MB. Am besten im WLAN laden. ' +
        'Bereits vorhandene Kacheln werden übersprungen; ein früheres Gebiet wird danach ersetzt.');
      if (!ok) return;

      offlineState.running = true;
      offlineState.cancel = false;
      el['btn-offline-download'].disabled = true;
      el['btn-offline-cancel'].hidden = false;
      el['offline-panel'].hidden = false;
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(function () { /* best effort */ });
      }

      var meta = {
        key: 'dtk25-area', lat: center.lat, lng: center.lng,
        sizeM: OFFLINE.sizeM, minZoom: OFFLINE.minZoom, maxZoom: OFFLINE.maxZoom,
        totalTiles: tiles.length, savedAt: Date.now()
      };

      dbKeys('tiles').catch(function () { return []; }).then(function (existingKeys) {
        var existing = {};
        (existingKeys || []).forEach(function (k) { existing[k] = true; });
        var wanted = {};
        tiles.forEach(function (t) { wanted[tileKey(t)] = true; });
        var queue = tiles.filter(function (t) { return !existing[tileKey(t)]; });
        var done = tiles.length - queue.length;
        var failed = 0;
        var idx = 0;
        setOfflineProgress(done, tiles.length, 0);
        return dbPut('offline', meta).catch(function () {}).then(function () {
          function worker() {
            if (offlineState.cancel || idx >= queue.length) return Promise.resolve();
            var t = queue[idx++];
            return fetch(dtkTileUrl(t.z, t.x, t.y)).then(function (res) {
              if (!res.ok) throw new Error('HTTP ' + res.status);
              return res.blob();
            }).then(function (blob) {
              if (!blob || blob.size === 0 || (blob.type && blob.type.indexOf('image') !== 0)) {
                throw new Error('kein Bild');
              }
              return dbPut('tiles', { key: tileKey(t), blob: blob, size: blob.size, savedAt: Date.now() });
            }).then(function () {
              done++;
            }).catch(function () {
              failed++; done++;
            }).then(function () {
              setOfflineProgress(done, tiles.length, failed);
              return worker();
            });
          }
          var workers = [];
          for (var i = 0; i < 5; i++) workers.push(worker());
          return Promise.all(workers).then(function () {
            var cancelled = offlineState.cancel;
            var prune = Promise.resolve();
            if (!cancelled) {
              // Altes Gebiet ersetzen: Kacheln außerhalb des neuen Gebiets löschen.
              var stale = (existingKeys || []).filter(function (k) { return !wanted[k]; });
              prune = stale.reduce(function (p, k) {
                return p.then(function () { return dbDel('tiles', k).catch(function () {}); });
              }, Promise.resolve());
            }
            return prune.then(function () {
              offlineState.running = false;
              el['btn-offline-download'].disabled = false;
              el['btn-offline-cancel'].hidden = true;
              if (basemaps.dtk25 && map.hasLayer(basemaps.dtk25)) basemaps.dtk25.redraw();
              var msg = cancelled
                ? 'Download abgebrochen. ' + (done - failed).toLocaleString('de-DE') + ' Kacheln sind gespeichert; erneutes Speichern lädt nur den Rest nach.'
                : failed
                  ? 'Fertig, aber ' + failed.toLocaleString('de-DE') + ' Kacheln fehlen (Netzfehler). Einfach erneut „Gebiet offline speichern“ tippen – es wird nur das Fehlende nachgeladen.'
                  : 'Offline-Gebiet vollständig gespeichert. Die DTK25 funktioniert hier jetzt auch ohne Netz.';
              showMessage(msg, 10000);
              return refreshOfflineInfo();
            });
          });
        });
      }).catch(function () {
        offlineState.running = false;
        el['btn-offline-download'].disabled = false;
        el['btn-offline-cancel'].hidden = true;
        showMessage('Das Offline-Gebiet konnte nicht gespeichert werden (lokaler Speicher nicht verfügbar oder voll).', 10000);
      });
    }

    el['btn-offline'].addEventListener('click', function () {
      el['offline-panel'].hidden = false;
      refreshOfflineInfo();
    });
    el['btn-close-offline'].addEventListener('click', function () { el['offline-panel'].hidden = true; });
    el['btn-offline-download'].addEventListener('click', downloadOfflineArea);
    el['btn-offline-cancel'].addEventListener('click', function () { offlineState.cancel = true; });
    el['btn-offline-delete'].addEventListener('click', function () {
      if (!window.confirm('Gespeichertes Offline-Gebiet wirklich löschen? Die DTK25 braucht dort dann wieder Netz.')) return;
      Promise.all([dbClear('tiles'), dbDel('offline', 'dtk25-area')]).then(function () {
        if (basemaps.dtk25 && map.hasLayer(basemaps.dtk25)) basemaps.dtk25.redraw();
        showMessage('Offline-Gebiet gelöscht.', 5000);
        refreshOfflineInfo();
      }).catch(function () { showMessage('Löschen fehlgeschlagen.', 5000); });
    });

    /* ----- Start ----- */
    var savedBase = null;
    try { savedBase = localStorage.getItem('gpx-basemap'); } catch (e) { /* ignorieren */ }
    setBasemap(savedBase && basemaps[savedBase] ? savedBase : 'dop20c');
    updateButtons(); updateStats(); updateFollowBtn();
    setInterval(updateStats, 500);
    restoreSession();

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('sw.js').catch(function () { /* PWA optional */ });
    }
  })();
}
