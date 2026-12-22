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

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { haversineM: haversineM, computeStats: computeStats, shouldAcceptPoint: shouldAcceptPoint, buildGpx: buildGpx, escapeXml: escapeXml };
}

/* ---------- Browser-App ---------- */

if (typeof document !== 'undefined' && typeof L !== 'undefined') {
  (function init() {
    var LDBV_ATTR = '© Bayerische Vermessungsverwaltung (LDBV), <a href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noopener">CC BY 4.0</a>';
    var OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende';

    var map = L.map('map', { zoomControl: true, maxZoom: 20 })
      .setView([48.1372, 11.5756], 12); // München als Startansicht
    map.attributionControl.setPrefix(false);

    function wms(url, layer) {
      return L.tileLayer.wms(url, {
        layers: layer, format: 'image/png', transparent: false,
        version: '1.3.0', maxZoom: 20, attribution: LDBV_ATTR
      });
    }

    var basemaps = {
      dop20c: wms('https://geoservices.bayern.de/od/wms/dop/v1/dop20?', 'by_dop20c'),
      dop20g: wms('https://geoservices.bayern.de/od/wms/dop/v1/dop20?', 'by_dop20g'),
      dtk25: wms('https://geoservices.bayern.de/od/wms/dtk/v1/dtk25?', 'by_dtk25'),
      osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: OSM_ATTR })
    };
    if (typeof L.maplibreGL === 'function') {
      basemaps.webvektor = L.maplibreGL({
        style: 'https://vtod1.bayernwolke.de/styles/by_style_standard.json',
        attribution: LDBV_ATTR,
        interactive: false
      });
    }

    var currentBase = null;
    var basemapSelect = document.getElementById('basemap');
    function setBasemap(key) {
      if (!basemaps[key]) {
        showMessage('Die Webkarte Vektor konnte nicht geladen werden (WebGL/MapLibre nicht verfügbar). Es wird OpenStreetMap gezeigt.', 8000);
        key = 'osm';
      }
      if (currentBase) map.removeLayer(currentBase);
      currentBase = basemaps[key];
      currentBase.addTo(map);
      basemapSelect.value = key;
      try { localStorage.setItem('gpx-basemap', key); } catch (e) { /* ignorieren */ }
      bringOverlaysToFront();
    }

    var trackGroup = L.layerGroup().addTo(map);   // laufende Aufzeichnung
    var viewedGroup = L.layerGroup().addTo(map);  // angesehene gespeicherte Tour
    var segmentLines = [];
    var posMarker = null, accCircle = null;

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
          var req = indexedDB.open('gpx-tracker', 1);
          req.onupgradeneeded = function () {
            var db = req.result;
            if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('session')) db.createObjectStore('session', { keyPath: 'key' });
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

    var el = {};
    ['message', 'stat-distance', 'stat-duration', 'stat-speed', 'stat-avg-speed', 'stat-ele',
     'stat-ascent', 'stat-accuracy', 'stat-status', 'btn-start', 'btn-pause', 'btn-resume',
     'btn-finish', 'btn-discard', 'btn-locate', 'btn-follow', 'btn-tours', 'tours-panel',
     'btn-close-tours', 'tours-list', 'tours-empty', 'btn-fullscreen',
     'btn-exit-fullscreen'].forEach(function (id) {
      el[id] = document.getElementById(id);
    });

    function showMessage(text, ms) {
      el['message'].textContent = text;
      el['message'].hidden = false;
      if (msgTimer) clearTimeout(msgTimer);
      if (ms) msgTimer = setTimeout(function () { el['message'].hidden = true; }, ms);
    }
    function hideMessage() { el['message'].hidden = true; }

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
        showMessage('Dieses Gerät bzw. dieser Browser unterstützt keine Standortbestimmung (Geolocation).');
        return false;
      }
      watchId = navigator.geolocation.watchPosition(onPosition, function (err) {
        showMessage(geoErrorText(err));
      }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
      return true;
    }

    function onPosition(pos) {
      hideMessage();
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
      if (state.follow) map.panTo(latlng, { animate: true });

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
          } else {
            segmentLines[idx].addLatLng(latlng);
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
      showMessage('Aufzeichnung läuft. Bei gesperrtem Bildschirm pausiert sie – Bildschirm bitte anlassen.', 6000);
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

    el['btn-locate'].addEventListener('click', function () {
      state.follow = true; updateFollowBtn();
      if (!ensureWatch()) return;
      if (state.lastPos) map.setView([state.lastPos.lat, state.lastPos.lng], Math.max(map.getZoom(), 16));
      else showMessage('Position wird ermittelt …', 5000);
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
      setTimeout(function () { map.invalidateSize(); }, 60);
    }
    el['btn-fullscreen'].addEventListener('click', function () { setFullscreen(true); });
    el['btn-exit-fullscreen'].addEventListener('click', function () { setFullscreen(false); });
    document.addEventListener('fullscreenchange', function () {
      if (!document.fullscreenElement && document.body.classList.contains('fullscreen')) {
        setFullscreen(false);
      }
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
