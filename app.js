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

/* ----- Zeichnungen: Maße und KML-Export ----- */
function lineLengthM(points) {
  var sum = 0;
  for (var i = 1; i < (points || []).length; i++) sum += haversineM(points[i - 1], points[i]);
  return sum;
}

/* Polygonfläche auf der Kugel (Chamberlain/Duquette), Ergebnis in m². */
function polygonAreaM2(points) {
  if (!points || points.length < 3) return 0;
  var R = 6371000, total = 0;
  for (var i = 0; i < points.length; i++) {
    var p1 = points[i], p2 = points[(i + 1) % points.length];
    total += (p2.lng - p1.lng) * Math.PI / 180 *
      (2 + Math.sin(p1.lat * Math.PI / 180) + Math.sin(p2.lat * Math.PI / 180));
  }
  return Math.abs(total * R * R / 2);
}

function kmlCoords(points) {
  return (points || []).map(function (p) {
    return p.lng.toFixed(7) + ',' + p.lat.toFixed(7) + ',0';
  }).join(' ');
}

/* Vorgegebene Kategorien für Zeichnungen (Elmars Beispiele zuerst). */
var DRAWING_CATEGORIES = ['Fahrwegspur', 'Wirtschaftsweg', 'Hauptwirtschaftsweg',
  'Löschen', 'Löschwasser', 'Weg', 'Grenze', 'Fläche', 'Punkt', 'Sonstiges'];

/* Beschriftung einer Zeichnung auf der Karte: Kategorie und freier
   Text, sonst der Name. Alte Zeichnungen ohne Kategorie/Text fallen
   auf den Namen zurück. */
function drawingLabelText(drawing) {
  var parts = [];
  if (drawing.category) parts.push(String(drawing.category).trim());
  if (drawing.note) parts.push(String(drawing.note).trim());
  parts = parts.filter(function (p) { return p; });
  return parts.length ? parts.join(' · ') : (drawing.name || 'Zeichnung');
}

function buildKml(drawing) {
  var name = escapeXml(drawing.name || 'Zeichnung');
  var pts = drawing.points || [];
  var geom = '';
  if (drawing.type === 'point' && pts.length) {
    geom = '<Point><coordinates>' + kmlCoords([pts[0]]) + '</coordinates></Point>';
  } else if (drawing.type === 'polygon' && pts.length >= 3) {
    var ring = pts.slice();
    var first = ring[0], last = ring[ring.length - 1];
    if (first.lat !== last.lat || first.lng !== last.lng) ring.push(first);
    geom = '<Polygon><outerBoundaryIs><LinearRing><coordinates>' +
      kmlCoords(ring) + '</coordinates></LinearRing></outerBoundaryIs></Polygon>';
  } else {
    geom = '<LineString><tessellate>1</tessellate><coordinates>' +
      kmlCoords(pts) + '</coordinates></LineString>';
  }
  var measure = drawing.type === 'line'
    ? 'Länge: ' + (lineLengthM(pts) / 1000).toFixed(3).replace('.', ',') + ' km'
    : drawing.type === 'polygon'
      ? 'Fläche: ' + (polygonAreaM2(pts) / 10000).toFixed(3).replace('.', ',') + ' ha'
      : 'Punkt';
  var category = drawing.category ? String(drawing.category).trim() : '';
  var note = drawing.note ? String(drawing.note).trim() : '';
  var typeLabel = drawing.type === 'line' ? 'Linie' : drawing.type === 'polygon' ? 'Fläche' : 'Punkt';
  var descLines = [];
  if (category) descLines.push('Kategorie: ' + category);
  if (note) descLines.push(note);
  descLines.push(measure);
  var extended = '<ExtendedData>' +
    '<Data name="Typ"><value>' + escapeXml(typeLabel) + '</value></Data>' +
    (category ? '<Data name="Kategorie"><value>' + escapeXml(category) + '</value></Data>' : '') +
    (note ? '<Data name="Text"><value>' + escapeXml(note) + '</value></Data>' : '') +
    '</ExtendedData>';
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document>\n' +
    '<name>' + name + '</name>\n' +
    '<Style id="zeichnung"><LineStyle><color>ff2626dc</color><width>4</width></LineStyle>' +
    '<PolyStyle><color>552626dc</color></PolyStyle></Style>\n' +
    '<Placemark><name>' + name + '</name><description>' + escapeXml(descLines.join('\n')) + '</description>' +
    extended +
    '<styleUrl>#zeichnung</styleUrl>' + geom + '</Placemark>\n' +
    '</Document>\n</kml>\n';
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

/* Gebietsgrenzen eines Offline-Pakets als [[Süd, West], [Nord, Ost]] –
   dieselbe Rechnung wie in tilesForArea, damit der Rahmen auf der Karte
   genau die Fläche zeigt, für die Kacheln gespeichert sind. */
function offlineAreaBounds(centerLat, centerLng, sizeM) {
  var half = sizeM / 2;
  var dLat = half / 111320;
  var dLng = half / (111320 * Math.cos(centerLat * Math.PI / 180));
  return [[centerLat - dLat, centerLng - dLng], [centerLat + dLat, centerLng + dLng]];
}

/* ----- Offline-Paket Webkarte Vektor -----
   Zwei Vektorquellen des LDBV (by bis Zoom 15, by_hl/Schummerung bis
   Zoom 14; MapLibre-Zoom = Leaflet-Zoom - 1). Dazu Style, TileJSONs,
   Sprites und Glyphen der im Style genutzten Schriften (lateinische
   Bereiche), sonst fehlen offline Beschriftungen und Symbole. */
var VECTOR_OFFLINE = {
  sizeM: 20000, // 20×20 km (DTK25 bleibt 10×10 km, Vektorkacheln sind kleiner)
  base: 'https://vtod1.bayernwolke.de',
  styleUrl: 'https://vtod1.bayernwolke.de/styles/by_style_standard.json',
  sources: [
    { id: 'by', path: 'web_vektor_by', minZoom: 10, maxZoom: 15 },
    { id: 'by_hl', path: 'web_vektor_by_hl', minZoom: 10, maxZoom: 14 }
  ],
  fonts: ['Noto Sans Regular', 'Noto Sans Italic', 'Noto Sans Medium', 'Noto Sans Bold',
    'Roboto Regular', 'Roboto Italic', 'Roboto Medium', 'Roboto Bold'],
  glyphRanges: ['0-255', '256-511'],
  avgTileBytes: 90000 // Stichproben: by-Kacheln 40–200 KB, by_hl 24–116 KB
};

function vectorOfflineItems(centerLat, centerLng) {
  var items = [];
  VECTOR_OFFLINE.sources.forEach(function (src) {
    tilesForArea(centerLat, centerLng, VECTOR_OFFLINE.sizeM, src.minZoom, src.maxZoom)
      .forEach(function (t) {
        items.push({
          key: 'tile/' + src.id + '/' + t.z + '/' + t.x + '/' + t.y,
          url: VECTOR_OFFLINE.base + '/tiles/' + src.path + '/' + t.z + '/' + t.x + '/' + t.y + '.pbf'
        });
      });
    items.push({
      key: 'asset/tilejson-' + src.id,
      url: VECTOR_OFFLINE.base + '/tiles/' + src.path + '/' + src.path + '.json'
    });
  });
  items.push({ key: 'asset/style', url: VECTOR_OFFLINE.styleUrl });
  ['', '@2x'].forEach(function (suffix) {
    ['json', 'png'].forEach(function (ext) {
      items.push({
        key: 'asset/sprite' + suffix + '.' + ext,
        url: VECTOR_OFFLINE.base + '/sprites/sprites_by' + suffix + '.' + ext
      });
    });
  });
  VECTOR_OFFLINE.fonts.forEach(function (font) {
    VECTOR_OFFLINE.glyphRanges.forEach(function (range) {
      items.push({
        key: 'glyph/' + font + '/' + range,
        url: VECTOR_OFFLINE.base + '/fonts/' + encodeURIComponent(font) + '/' + range + '.pbf'
      });
    });
  });
  return items;
}

/* URL einer MapLibre-Anfrage auf den Offline-Schlüssel abbilden. */
function vectorKeyForUrl(url) {
  var m = /\/tiles\/(web_vektor_by_hl|web_vektor_by)\/(\d+)\/(\d+)\/(\d+)\.pbf/.exec(url);
  if (m) return 'tile/' + (m[1] === 'web_vektor_by_hl' ? 'by_hl' : 'by') + '/' + m[2] + '/' + m[3] + '/' + m[4];
  if (/\/styles\/by_style_standard\.json/.test(url)) return 'asset/style';
  m = /\/tiles\/(web_vektor_by_hl|web_vektor_by)\/\1\.json/.exec(url);
  if (m) return 'asset/tilejson-' + (m[1] === 'web_vektor_by_hl' ? 'by_hl' : 'by');
  m = /\/sprites\/sprites_by(@2x)?\.(json|png)/.exec(url);
  if (m) return 'asset/sprite' + (m[1] || '') + '.' + m[2];
  m = /\/fonts\/([^/]+)\/(\d+-\d+)\.pbf/.exec(url);
  if (m) return 'glyph/' + decodeURIComponent(m[1]) + '/' + m[2];
  return null;
}

/* ----- Offline-Paket OSM über OpenFreeMap -----
   Die OSM-eigenen Kachelserver verbieten Bulk-Download/Offline.
   OpenFreeMap liefert dieselben OSM-Daten als Vektorkacheln und
   erlaubt Offline-Downloads bis 3.000 Kacheln und 50 MB pro
   Download, max. 4 parallele Requests. 20×20 km, Zoom 10–14
   (darüber Overzoom), dazu Style, TileJSON, Sprites, Glyphen
   (lateinische Bereiche) und die Natural-Earth-Rasterkacheln
   der niedrigen Zoomstufen. Die Planet-Version in der Kachel-URL
   wechselt wöchentlich; sie wird beim Download aus dem TileJSON
   gelesen, der Offline-Schlüssel ist versionsunabhängig. */
var OSM_OFFLINE = {
  sizeM: 20000, minZoom: 10, maxZoom: 14,
  base: 'https://tiles.openfreemap.org',
  styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
  tileJsonUrl: 'https://tiles.openfreemap.org/planet',
  spriteBase: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm',
  fonts: ['Noto Sans Regular', 'Noto Sans Italic', 'Noto Sans Bold'],
  glyphRanges: ['0-255', '256-511'],
  avgTileBytes: 80000, // Schätzwert Vektorkachel, für die Größenangabe
  maxTiles: 3000, maxBytes: 50 * 1048576, parallel: 4 // OpenFreeMap-Limits
};

function osmOfflineItems(centerLat, centerLng, tileTemplate) {
  var items = [];
  tilesForArea(centerLat, centerLng, OSM_OFFLINE.sizeM, OSM_OFFLINE.minZoom, OSM_OFFLINE.maxZoom)
    .forEach(function (t) {
      items.push({
        key: 'tile/' + t.z + '/' + t.x + '/' + t.y,
        url: tileTemplate.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y)
      });
    });
  tilesForArea(centerLat, centerLng, OSM_OFFLINE.sizeM, 0, 6).forEach(function (t) {
    items.push({
      key: 'ne/' + t.z + '/' + t.x + '/' + t.y,
      url: OSM_OFFLINE.base + '/natural_earth/ne2sr/' + t.z + '/' + t.x + '/' + t.y + '.png'
    });
  });
  items.push({ key: 'asset/style', url: OSM_OFFLINE.styleUrl });
  items.push({ key: 'asset/tilejson', url: OSM_OFFLINE.tileJsonUrl });
  ['', '@2x'].forEach(function (suffix) {
    ['json', 'png'].forEach(function (ext) {
      items.push({ key: 'asset/sprite' + suffix + '.' + ext, url: OSM_OFFLINE.spriteBase + suffix + '.' + ext });
    });
  });
  OSM_OFFLINE.fonts.forEach(function (font) {
    OSM_OFFLINE.glyphRanges.forEach(function (range) {
      items.push({
        key: 'glyph/' + font + '/' + range,
        url: OSM_OFFLINE.base + '/fonts/' + encodeURIComponent(font) + '/' + range + '.pbf'
      });
    });
  });
  return items;
}

/* URL einer MapLibre-Anfrage auf den OSM-Offline-Schlüssel abbilden. */
function osmKeyForUrl(url) {
  var m = /\/planet\/[^/]+\/(\d+)\/(\d+)\/(\d+)\.pbf/.exec(url);
  if (m) return 'tile/' + m[1] + '/' + m[2] + '/' + m[3];
  m = /\/natural_earth\/ne2sr\/(\d+)\/(\d+)\/(\d+)\.png/.exec(url);
  if (m) return 'ne/' + m[1] + '/' + m[2] + '/' + m[3];
  if (/\/styles\/liberty($|\?)/.test(url)) return 'asset/style';
  if (/\/planet($|\?)/.test(url)) return 'asset/tilejson';
  m = /\/sprites\/ofm_f384\/ofm(@2x)?\.(json|png)/.exec(url);
  if (m) return 'asset/sprite' + (m[1] || '') + '.' + m[2];
  m = /\/fonts\/([^/]+)\/(\d+-\d+)\.pbf/.exec(url);
  if (m) return 'glyph/' + decodeURIComponent(m[1]) + '/' + m[2];
  return null;
}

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

/* DTK25 (1:25.000) ist bei weitem Ausschnitt leer/weiß: Der WMS
   liefert erst ab mittlerem/großem Maßstab ein Kartenbild. Beim
   Wechsel auf DTK25 deshalb unterhalb von Zoom 14 automatisch auf
   Zoom 14 gehen; ab Zoom 14 bleibt der Ausschnitt unverändert. */
var DTK25_MIN_DISPLAY_ZOOM = 14;
function dtk25TargetZoom(key, currentZoom) {
  if (key !== 'dtk25') return null;
  if (typeof currentZoom !== 'number' || !isFinite(currentZoom)) return DTK25_MIN_DISPLAY_ZOOM;
  return currentZoom < DTK25_MIN_DISPLAY_ZOOM ? DTK25_MIN_DISPLAY_ZOOM : null;
}

/* ----- Zentrierung auf den sichtbaren Kartenbereich -----
   Die Karte füllt den ganzen Bildschirm, Kopfzeile (oben) und
   Bedienpanel (unten) liegen darüber. Wer auf die geometrische
   Kartenmitte zentriert, legt den GPS-Punkt deshalb unterhalb der
   sichtbaren Mitte (in der kleinen Ansicht dicht über dem Panel).
   visibleCenterOffsetY liefert die Verschiebung in Pixeln, um die
   die Kartenmitte gegenüber dem Zielpunkt nach unten (positiv)
   versetzt werden muss, damit der Punkt in der Mitte des
   sichtbaren Bereichs liegt: (untere - obere Verdeckung) / 2. */
function visibleCenterOffsetY(topInset, bottomInset) {
  var top = (typeof topInset === 'number' && isFinite(topInset) && topInset > 0) ? topInset : 0;
  var bottom = (typeof bottomInset === 'number' && isFinite(bottomInset) && bottomInset > 0) ? bottomInset : 0;
  return (bottom - top) / 2;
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

/* ----- Wikipedia-Orte in der Nähe -----
   Deutschsprachige Wikipedia-Artikel mit Koordinaten im Umkreis von
   5 km (GeoSearch der MediaWiki-API, CORS per origin=*, kein Key).
   Nur online; neu geladen wird, wenn sich die Position seit dem
   letzten Laden um mehr als 500 m bewegt hat. */
var WIKIPEDIA = { radiusM: 5000, limit: 50, reloadDistanceM: 500 };

function wikipediaApiUrl(lat, lng) {
  return 'https://de.wikipedia.org/w/api.php?action=query&generator=geosearch' +
    '&ggscoord=' + encodeURIComponent(lat + '|' + lng) +
    '&ggsradius=' + WIKIPEDIA.radiusM + '&ggslimit=' + WIKIPEDIA.limit +
    // colimit=max: sonst liefert die API Koordinaten nur für 10 Artikel
    '&prop=coordinates%7Cdescription%7Cpageimages&colimit=max&piprop=thumbnail&pithumbsize=200' +
    '&format=json&origin=*';
}

/* API-Antwort in eine nach Entfernung sortierte Ortsliste wandeln. */
function parseWikipediaPages(data, origin) {
  var pages = (data && data.query && data.query.pages) || {};
  var places = [];
  Object.keys(pages).forEach(function (key) {
    var page = pages[key] || {};
    var coord = page.coordinates && page.coordinates[0];
    if (!page.title || !coord ||
        typeof coord.lat !== 'number' || typeof coord.lon !== 'number') return;
    var place = {
      title: page.title,
      description: page.description || '',
      lat: coord.lat,
      lng: coord.lon,
      thumbnail: (page.thumbnail && page.thumbnail.source) || null,
      url: 'https://de.wikipedia.org/wiki/' +
        encodeURIComponent(page.title.replace(/ /g, '_')),
      distanceM: origin ? haversineM(origin, { lat: coord.lat, lng: coord.lon }) : null
    };
    places.push(place);
  });
  places.sort(function (a, b) { return (a.distanceM || 0) - (b.distanceM || 0); });
  return places;
}

function wikipediaDistanceText(distanceM) {
  if (typeof distanceM !== 'number' || !isFinite(distanceM)) return '';
  if (distanceM < 1000) return Math.round(distanceM / 10) * 10 + ' m entfernt';
  return (distanceM / 1000).toLocaleString('de-DE',
    { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km entfernt';
}

/* Neu laden erst ab 500 m Bewegung seit dem letzten Laden. */
function shouldReloadWikipedia(lastCenter, position) {
  if (!lastCenter || !position) return true;
  return haversineM(lastCenter, position) > WIKIPEDIA.reloadDistanceM;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { haversineM: haversineM, computeStats: computeStats, shouldAcceptPoint: shouldAcceptPoint, buildGpx: buildGpx, escapeXml: escapeXml, tilesForArea: tilesForArea, dtkTileUrl: dtkTileUrl, tileKey: tileKey, offlineAreaBounds: offlineAreaBounds, OFFLINE: OFFLINE, clampRatio: clampRatio, swipeClipRect: swipeClipRect, VECTOR_OFFLINE: VECTOR_OFFLINE, vectorOfflineItems: vectorOfflineItems, vectorKeyForUrl: vectorKeyForUrl, OSM_OFFLINE: OSM_OFFLINE, osmOfflineItems: osmOfflineItems, osmKeyForUrl: osmKeyForUrl, lineLengthM: lineLengthM, polygonAreaM2: polygonAreaM2, buildKml: buildKml, drawingLabelText: drawingLabelText, DRAWING_CATEGORIES: DRAWING_CATEGORIES, visibleCenterOffsetY: visibleCenterOffsetY, DTK25_MIN_DISPLAY_ZOOM: DTK25_MIN_DISPLAY_ZOOM, dtk25TargetZoom: dtk25TargetZoom, WIKIPEDIA: WIKIPEDIA, wikipediaApiUrl: wikipediaApiUrl, parseWikipediaPages: parseWikipediaPages, wikipediaDistanceText: wikipediaDistanceText, shouldReloadWikipedia: shouldReloadWikipedia };
}

/* ---------- Browser-App ---------- */

if (typeof document !== 'undefined' && typeof L !== 'undefined') {
  (function init() {
    var LDBV_ATTR = '© Bayerische Vermessungsverwaltung (LDBV), <a href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noopener">CC BY 4.0</a>';
    var OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende';
    var WMT_ATTR = 'Wanderwege: <a href="https://waymarkedtrails.org" target="_blank" rel="noopener">waymarkedtrails.org</a> / OpenStreetMap';
    var OFM_ATTR = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © OpenMapTiles Data from OpenStreetMap';

    var map = L.map('map', { zoomControl: false, maxZoom: 20 })
      .setView([48.1372, 11.5756], 12); // München als Startansicht
    map.attributionControl.setPrefix(false);
    // Quellenangabe unten links, damit unten rechts der daumenfreundliche
    // GPS-Knopf frei über dem Bedienpanel sitzen kann.
    map.attributionControl.setPosition('bottomleft');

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

    /* Wanderwege (Waymarked Trails): OSM-Basiskarte plus transparentes
       Wanderwege-Overlay in einer Kachelebene (zwei Bilder je Kachel),
       damit sie sich wie andere Rasterkarten im Wischvergleich
       beschneiden lässt. Nur online – kein Offline-Download. */
    var HikingLayer = L.GridLayer.extend({
      createTile: function (coords, done) {
        var tile = document.createElement('div');
        tile.style.position = 'relative';
        var pending = 2, failed = false;
        function img(src, overlay) {
          var el = document.createElement('img');
          el.alt = '';
          el.style.position = 'absolute';
          el.style.left = '0'; el.style.top = '0';
          el.style.width = '256px'; el.style.height = '256px';
          el.onload = el.onerror = function (e) {
            if (e.type === 'error' && !overlay) failed = true;
            if (--pending === 0) done(failed ? new Error('Kachel fehlt') : null, tile);
          };
          el.src = src;
          return el;
        }
        tile.appendChild(img('https://tile.openstreetmap.org/' + coords.z + '/' + coords.x + '/' + coords.y + '.png', false));
        tile.appendChild(img('https://tile.waymarkedtrails.org/hiking/' + coords.z + '/' + coords.x + '/' + coords.y + '.png', true));
        return tile;
      }
    });

    /* Fabrik statt fester Instanzen: Wisch- und Kartenvergleich brauchen
       eigene Ebenen-Instanzen derselben Karte (eine Ebene kann nicht auf
       zwei Karten bzw. zweimal beschnitten in einer Karte liegen). */
    function makeBasemap(key) {
      if (key === 'dop20c') return wms('https://geoservices.bayern.de/od/wms/dop/v1/dop20?', 'by_dop20c');
      if (key === 'dtk25') return new DtkLayer({
        minNativeZoom: OFFLINE.minZoom, maxNativeZoom: OFFLINE.maxZoom,
        maxZoom: 20, attribution: LDBV_ATTR
      });
      if (key === 'webvektor' && typeof L.maplibreGL === 'function') {
        ensureVectorProtocol();
        return L.maplibreGL({
          // Eigenes Protokoll: Style/Kacheln/Sprites/Glyphen kommen
          // cache-first aus dem Offline-Speicher, sonst aus dem Netz.
          style: 'gpxoffline://' + VECTOR_OFFLINE.styleUrl,
          attribution: LDBV_ATTR,
          interactive: false,
          transformRequest: function (url) {
            if (url.indexOf(VECTOR_OFFLINE.base) === 0) {
              return { url: 'gpxoffline://' + url };
            }
            return { url: url };
          }
        });
      }
      if (key === 'hiking') return new HikingLayer({ maxZoom: 19, attribution: OSM_ATTR + ' | ' + WMT_ATTR });
      if (key === 'osmoffline' && typeof L.maplibreGL === 'function') {
        ensureVectorProtocol();
        return L.maplibreGL({
          // OSM-Daten als Vektorkacheln von OpenFreeMap, cache-first
          // aus dem Offline-Speicher (downloadbar), sonst Netz.
          style: 'gpxoffline://' + OSM_OFFLINE.styleUrl,
          attribution: OFM_ATTR,
          interactive: false,
          transformRequest: function (url) {
            if (url.indexOf(OSM_OFFLINE.base) === 0) {
              return { url: 'gpxoffline://' + url };
            }
            return { url: url };
          }
        });
      }
      return null;
    }
    function makeBasemapOrOsm(key) {
      return makeBasemap(key) || L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: OSM_ATTR });
    }
    var basemaps = { dtk25: null }; // nur für Offline-Redraw, siehe unten

    /* ----- MapLibre-Größe korrigieren -----
       Das leaflet-maplibre-gl-Plugin reagiert auf Leaflets resize-Event
       nur mit einem Canvas-Transform (_transitionEnd), ohne Container-
       Größe und -Position neu zu setzen. Nach Vollbild-Umschalten,
       Kartenvergleich oder Drehen blieb das Vektor-Canvas dadurch
       versetzt und abgeschnitten stehen (leere Fläche oben/links).
       Deshalb nach jeder Größenänderung gezielt nachziehen: Plugin-
       _update (setzt Containergröße/-position und ruft gl._resize),
       danach gl.resize() und den stehen gebliebenen Canvas-Transform
       zurücksetzen (im Ruhezustand ist er wirkungslos, Zoom-Animationen
       setzen ihn selbst neu). */
    function fixVectorLayer(layer) {
      if (!layer || typeof layer.getMaplibreMap !== 'function') return;
      var gl = null;
      try { gl = layer.getMaplibreMap(); } catch (e) { /* Ebene noch nicht bereit */ }
      if (!gl) return;
      if (typeof layer._update === 'function') layer._update();
      if (typeof gl.resize === 'function') gl.resize();
      var canvas = null;
      try { canvas = typeof layer.getCanvas === 'function' ? layer.getCanvas() : null; } catch (e) { /* ignorieren */ }
      if (canvas && canvas.style) canvas.style.transform = '';
      if (typeof gl.triggerRepaint === 'function') gl.triggerRepaint();
    }
    function fixVectorLayers() {
      fixVectorLayer(currentBase);
      if (typeof compare !== 'undefined' && compare) fixVectorLayer(compare.base2);
      if (typeof swipe !== 'undefined' && swipe) {
        fixVectorLayer(swipe.left);
        fixVectorLayer(swipe.right);
      }
    }
    var vectorFixTimer = null;
    function scheduleVectorFix() {
      // Nach dem Plugin-eigenen resize-Handler laufen (rAF + kurzer Timer,
      // damit auch Safari-Toolbar-/Fullscreen-Übergänge durch sind).
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(function () { fixVectorLayers(); });
      }
      if (vectorFixTimer) clearTimeout(vectorFixTimer);
      vectorFixTimer = setTimeout(fixVectorLayers, 120);
    }
    function refreshMapSize() {
      map.invalidateSize();
      if (typeof compare !== 'undefined' && compare && compare.map2 && compare.active) {
        compare.map2.invalidateSize();
      }
      scheduleVectorFix();
      if (typeof updateSwipeClip === 'function') {
        setTimeout(updateSwipeClip, 130);
      }
    }
    map.on('resize', scheduleVectorFix);

    /* ----- Auf GPS-Punkt zentrieren (sichtbare Mitte) -----
       Erst Kartengröße auf den aktuellen Stand bringen, dann im
       nächsten Frame zentrieren – sonst wird mit veralteter Größe
       (z. B. direkt nach Vollbild-Umschalten) gerechnet. Der Ziel-
       punkt landet in der Mitte des sichtbaren Bereichs zwischen
       Kopfzeile/Vergleichsleiste oben und Bedienpanel unten, nicht
       in der geometrischen Mitte des Vollbild-Kartenfensters. */
    function visibleInsets(m) {
      var cRect = m.getContainer().getBoundingClientRect();
      // Vollbild mit ausgeblendeten Bedienelementen: ganze Karte ist
      // sichtbar, GPS-Punkt gehört in die Bildschirmmitte.
      if (document.body.classList.contains('fullscreen') &&
          document.body.classList.contains('fs-ui-hidden')) {
        return { top: 0, bottom: 0 };
      }
      var top = 0;
      ['topbar', 'compare-bar', 'swipe-bar', 'draw-bar'].forEach(function (id) {
        var node = document.getElementById(id);
        if (!node || node.hidden) return;
        var r = node.getBoundingClientRect();
        if (r.height > 0) top = Math.max(top, r.bottom - cRect.top);
      });
      var panel = document.getElementById('panel');
      var bottom = 0;
      if (panel) {
        var pr = panel.getBoundingClientRect();
        if (pr.height > 0) bottom = Math.max(0, cRect.bottom - pr.top);
      }
      // Verdeckungen nie größer als die halbe Kartenhöhe annehmen
      var maxInset = Math.max(0, cRect.height / 2 - 40);
      return { top: Math.min(top, maxInset), bottom: Math.min(bottom, maxInset) };
    }
    function ensureMapSize() {
      var size = map.getSize();
      var rect = map.getContainer().getBoundingClientRect();
      var stale = Math.abs(rect.width - size.x) > 1 || Math.abs(rect.height - size.y) > 1;
      if (typeof compare !== 'undefined' && compare && compare.active && compare.map2) {
        var size2 = compare.map2.getSize();
        var rect2 = compare.map2.getContainer().getBoundingClientRect();
        if (Math.abs(rect2.width - size2.x) > 1 || Math.abs(rect2.height - size2.y) > 1) stale = true;
      }
      if (stale) refreshMapSize();
      return stale;
    }
    function centerMapOn(m, latlng, zoom, animate) {
      var insets = visibleInsets(m);
      var dy = visibleCenterOffsetY(insets.top, insets.bottom);
      var target = latlng;
      if (dy !== 0) {
        // Kartenmitte um dy Pixel südlich des Punkts legen, damit der
        // Punkt um dy über der geometrischen Mitte = sichtbare Mitte liegt.
        target = m.unproject(m.project(latlng, zoom).add([0, dy]), zoom);
      }
      if (animate && zoom === m.getZoom()) m.panTo(target, { animate: true });
      else m.setView(target, zoom, { animate: !!animate });
    }
    function centerOnPosition(latlng, zoom, animate) {
      ensureMapSize();
      var doCenter = function () { centerMapOn(map, latlng, zoom, animate); };
      // Nach einem Resize erst den nächsten Frame abwarten, damit
      // Leaflet mit der neuen Größe rechnet (Vergleichskarte folgt
      // per Synchronisation und hat dieselbe sichtbare Mitte).
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(doCenter);
      else doCenter();
    }
    /* Nach Layout-Wechseln (Vollbild, Vergleich, Drehen) den GPS-Punkt
       bei aktivem Folgen wieder in die sichtbare Mitte holen, weil
       sich die Panelhöhe und damit die sichtbare Mitte ändert. */
    function recenterIfFollowing() {
      if (typeof state === 'undefined' || !state.follow || !state.lastPos) return;
      centerOnPosition([state.lastPos.lat, state.lastPos.lng], map.getZoom(), false);
    }

    /* Beim Wechsel auf DTK25 bei zu kleinem Zoom auf Zoom 14 gehen
       (siehe dtk25TargetZoom), zentriert auf die GPS-Position, falls
       vorhanden, sonst auf die aktuelle Kartenmitte. Gilt für Haupt-
       karte, Swipe und beide Vergleichshälften (Vergleichskarten sind
       synchronisiert, ein Zoom auf der Hauptkarte bewegt beide).
       Beim Wegwechseln wird nicht zurückzoomen. */
    function ensureDtk25Zoom(key) {
      var target = dtk25TargetZoom(key, map.getZoom());
      if (target === null) return;
      ensureMapSize();
      if (typeof state !== 'undefined' && state && state.lastPos) {
        centerMapOn(map, [state.lastPos.lat, state.lastPos.lng], target, false);
      } else {
        map.setView(map.getCenter(), target, { animate: false });
      }
    }

    var currentBase = null;
    var currentBaseKey = 'webvektor';
    var basemapSelect = document.getElementById('basemap');
    function setBasemap(key) {
      if (['dop20c', 'dtk25', 'webvektor', 'osmoffline', 'hiking', 'osm'].indexOf(key) < 0) key = 'webvektor';
      if (!makeBasemap(key) && key !== 'osm') {
        showMessage('Die Vektorkarte konnte nicht geladen werden (WebGL/MapLibre nicht verfügbar). Es wird OpenStreetMap gezeigt.', 8000);
        key = 'osm';
      }
      currentBaseKey = key;
      basemapSelect.value = key;
      if (swipe.active) { // im Wischvergleich steuert die Hauptauswahl die linke Seite
        if (key !== 'webvektor' && key !== 'osmoffline') {
          el['swipe-left'].value = key;
          setSwipeSide('left', key);
        }
        return;
      }
      if (currentBase) map.removeLayer(currentBase);
      currentBase = makeBasemapOrOsm(key);
      if (key === 'dtk25') basemaps.dtk25 = currentBase;
      currentBase.addTo(map);
      ensureDtk25Zoom(key);
      if (compare.active) el['compare-1'].value = key;
      bringOverlaysToFront();
      scheduleVectorFix(); // Vektor-Canvas an aktuelle Kartengröße anpassen
    }

    var offlineFrameGroup = L.layerGroup().addTo(map); // Rahmen der Offline-Gebiete
    var wikipediaGroup = L.layerGroup().addTo(map);    // Wikipedia-Orte in der Nähe
    var trackGroup = L.layerGroup().addTo(map);   // laufende Aufzeichnung
    var viewedGroup = L.layerGroup().addTo(map);  // angesehene gespeicherte Tour
    var viewedTrackId = null;
    var segmentLines = [];
    var posMarker = null, accCircle = null;
    var firstFixDone = false;
    // Spiegel für die zweite Karte im Kartenvergleich
    var posMarker2 = null, accCircle2 = null, segmentLines2 = [];

    function bringOverlaysToFront() {
      [offlineFrameGroup, wikipediaGroup, viewedGroup, trackGroup].forEach(function (g) {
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
          var req = indexedDB.open('gpx-tracker', 5);
          req.onupgradeneeded = function () {
            var db = req.result;
            if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('session')) db.createObjectStore('session', { keyPath: 'key' });
            if (!db.objectStoreNames.contains('tiles')) db.createObjectStore('tiles', { keyPath: 'key' });
            if (!db.objectStoreNames.contains('offline')) db.createObjectStore('offline', { keyPath: 'key' });
            if (!db.objectStoreNames.contains('vectortiles')) db.createObjectStore('vectortiles', { keyPath: 'key' });
            if (!db.objectStoreNames.contains('drawings')) db.createObjectStore('drawings', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('osmtile')) db.createObjectStore('osmtile', { keyPath: 'key' });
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
    ['panel', 'btn-panel-toggle', 'panel-toggle-chevron',
     'message', 'stat-distance', 'stat-duration', 'stat-speed', 'stat-avg-speed', 'stat-ele',
     'stat-ascent', 'stat-accuracy', 'stat-status', 'btn-start', 'btn-pause', 'btn-resume',
     'btn-finish', 'btn-discard', 'btn-follow', 'btn-tours', 'tours-panel',
     'btn-close-tours', 'tours-list', 'tours-empty', 'btn-fullscreen',
     'btn-exit-fullscreen', 'btn-offline', 'offline-panel', 'btn-close-offline',
     'offline-info', 'offline-progress-wrap', 'offline-progress', 'offline-progress-text',
     'btn-offline-download', 'btn-offline-cancel', 'btn-offline-delete',
     'offline-vector-info', 'btn-offline-vector-download', 'btn-offline-vector-delete',
     'offline-osm-info', 'btn-offline-osm-download', 'btn-offline-osm-delete',
     'offline-frames-toggle',
     'btn-swipe', 'btn-compare', 'swipe-bar', 'compare-bar', 'swipe-left',
     'swipe-right', 'compare-1', 'compare-2', 'swipe-divider', 'map2',
     'btn-draw', 'draw-bar', 'draw-type', 'btn-draw-undo', 'btn-draw-finish',
     'btn-draw-cancel', 'draw-hint', 'btn-drawings', 'drawings-panel',
     'btn-close-drawings', 'drawings-list', 'drawings-empty',
     'drawings-search', 'drawing-labels-toggle', 'drawing-form-panel',
     'drawing-form-title', 'drawing-form-meta', 'drawing-form-name',
     'drawing-form-category', 'drawing-form-note',
     'btn-drawing-form-save', 'btn-drawing-form-cancel',
     'btn-wikipedia', 'wikipedia-status'].forEach(function (id) {
      el[id] = document.getElementById(id);
    });

    function showMessage(text, ms) {
      el['message'].textContent = text;
      el['message'].hidden = false;
      if (msgTimer) clearTimeout(msgTimer);
      if (ms) msgTimer = setTimeout(function () { el['message'].hidden = true; }, ms);
    }
    function hideMessage() { el['message'].hidden = true; }

    /* ----- Wikipedia-Orte in der Nähe (nur online) -----
       Knopf im Menü blendet W-Marker aller deutschsprachigen
       Wikipedia-Artikel mit Koordinaten im Umkreis von 5 km um die
       GPS-Position ein (ohne GPS um die Kartenmitte, mit Hinweis).
       Antippen zeigt Titel, Kurzbeschreibung, Entfernung, Bild und
       Link. Bewegt sich die Position um mehr als 500 m, wird
       gedrosselt neu geladen; Aus/An lädt von Hand neu. Marker
       erscheinen auf Hauptkarte (auch im Wischvergleich) und auf
       beiden Hälften des Kartenvergleichs. */
    var wikipedia = {
      active: false, loading: false, center: null, places: [],
      requestId: 0, lastLoadAt: 0
    };

    function setWikipediaStatus(text) {
      el['wikipedia-status'].textContent = text || '';
      el['wikipedia-status'].hidden = !text;
    }
    function updateWikipediaButton() {
      el['btn-wikipedia'].setAttribute('aria-pressed', wikipedia.active ? 'true' : 'false');
      el['btn-wikipedia'].textContent = wikipedia.loading
        ? 'W Wikipedia lädt …'
        : 'W Wikipedia in der Nähe' + (wikipedia.active ? ': an' : '');
    }
    function wikipediaPopupHtml(place) {
      var html = '<div class="wikipedia-popup">';
      if (place.thumbnail) {
        html += '<img src="' + escapeXml(place.thumbnail) + '" alt="" loading="lazy">';
      }
      html += '<strong>' + escapeXml(place.title) + '</strong>';
      if (place.description) html += '<p>' + escapeXml(place.description) + '</p>';
      var dist = wikipediaDistanceText(place.distanceM);
      if (dist) html += '<p class="wikipedia-distance">' + escapeXml(dist) + '</p>';
      html += '<p><a href="' + escapeXml(place.url) +
        '" target="_blank" rel="noopener">Artikel öffnen</a></p>' +
        '<p class="wikipedia-attr">Quelle: Wikipedia (CC BY-SA)</p></div>';
      return html;
    }
    function addWikipediaMarkers(group) {
      group.clearLayers();
      if (!wikipedia.active) return;
      var icon = L.divIcon({
        className: 'wikipedia-marker-wrap',
        html: '<div class="wikipedia-marker" aria-hidden="true">W</div>',
        iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -16]
      });
      wikipedia.places.forEach(function (place) {
        L.marker([place.lat, place.lng], { icon: icon, title: place.title })
          .bindPopup(wikipediaPopupHtml(place), { maxWidth: 260 })
          .addTo(group);
      });
    }
    function renderWikipedia() {
      addWikipediaMarkers(wikipediaGroup);
      if (typeof compare !== 'undefined' && compare && compare.wikipediaGroup2) {
        addWikipediaMarkers(compare.wikipediaGroup2);
      }
      bringOverlaysToFront();
    }
    function loadWikipedia() {
      var usedMapCenter = !state.lastPos;
      var center = state.lastPos
        ? { lat: state.lastPos.lat, lng: state.lastPos.lng }
        : { lat: map.getCenter().lat, lng: map.getCenter().lng };
      var requestId = ++wikipedia.requestId;
      wikipedia.loading = true;
      wikipedia.lastLoadAt = Date.now();
      updateWikipediaButton();
      setWikipediaStatus('Wikipedia-Orte werden geladen …');
      fetch(wikipediaApiUrl(center.lat, center.lng))
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (data) {
          if (requestId !== wikipedia.requestId || !wikipedia.active) return;
          wikipedia.center = center;
          wikipedia.places = parseWikipediaPages(data, center);
          renderWikipedia();
          var where = usedMapCenter
            ? ' um die Kartenmitte (kein GPS – ◎-Knopf für die eigene Position)'
            : '';
          setWikipediaStatus(wikipedia.places.length
            ? wikipedia.places.length + ' Wikipedia-Orte im Umkreis von 5 km' + where +
              '. Nur online, Quelle: Wikipedia (CC BY-SA).'
            : 'Keine Wikipedia-Orte im Umkreis von 5 km gefunden' + where + '.');
        })
        .catch(function () {
          if (requestId !== wikipedia.requestId || !wikipedia.active) return;
          setWikipediaStatus('Wikipedia-Orte konnten nicht geladen werden – bist du online? ' +
            'Knopf aus- und wieder einschalten versucht es erneut.');
        })
        .then(function () {
          if (requestId !== wikipedia.requestId) return;
          wikipedia.loading = false;
          updateWikipediaButton();
        });
    }
    function setWikipedia(on) {
      wikipedia.active = on;
      document.body.classList.toggle('wikipedia', on);
      if (!on) {
        wikipedia.requestId++; // laufende Antwort verwerfen
        wikipedia.loading = false;
        wikipedia.places = [];
        wikipedia.center = null;
        renderWikipedia();
        setWikipediaStatus('');
        updateWikipediaButton();
        return;
      }
      updateWikipediaButton();
      loadWikipedia();
    }
    /* Bei Bewegung um >500 m gedrosselt (höchstens alle 10 s) neu
       laden; watchPosition meldet laufend, ein übersprungener
       Versuch wird dadurch kurz danach nachgeholt. */
    function maybeReloadWikipedia(position) {
      if (!wikipedia.active || wikipedia.loading) return;
      if (!shouldReloadWikipedia(wikipedia.center, position)) return;
      if (Date.now() - wikipedia.lastLoadAt < 10000) return;
      loadWikipedia();
    }
    el['btn-wikipedia'].addEventListener('click', function () {
      setWikipedia(!wikipedia.active);
    });

    /* ----- GPS-Knopf auf jeder Karte -----
       Runder ◎-Knopf unten rechts in jedem Kartenfenster (Hauptkarte,
       im Wisch- und Kartenvergleich nur einmal unten rechts),
       daumenfreundlich über dem Bedienpanel bzw. der Vollbild-Leiste.
       Tippen schaltet GPS ein bzw. wieder aus (Toggle): Einschalten
       zentriert auf die Position und schaltet das Folgen an,
       Ausschalten stoppt watchPosition und das Folgen. Während einer
       laufenden Aufzeichnung bleibt GPS zum Schutz der Tour an.
       Farbe zeigt den Zustand: weiß = aus, gelb pulsierend = sucht,
       grün = GPS aktiv, rot = Fehler/kein Zugriff. Alle Knöpfe
       bleiben synchron, weil sie denselben Zustand anzeigen. */
    function updateGpsButtons() {
      var label = gpsState === 'active' ? 'GPS aktiv – tippen zum Ausschalten'
        : gpsState === 'waiting' ? 'GPS sucht Position – tippen zum Ausschalten'
        : gpsState === 'error' ? 'GPS nicht verfügbar – erneut versuchen'
        : 'GPS aktivieren und zur aktuellen Position springen';
      gpsButtons.forEach(function (btn) {
        btn.className = 'gps-btn gps-' + gpsState;
        btn.setAttribute('aria-pressed', gpsState === 'active' || gpsState === 'waiting' ? 'true' : 'false');
        btn.setAttribute('aria-label', label);
        btn.title = label;
      });
    }
    function setGpsState(s) { gpsState = s; updateGpsButtons(); updateStats(); }

    /* GPS ausschalten: watchPosition stoppen, Folgen aus, Marker und
       Genauigkeitskreis auf beiden Karten entfernen (keine veraltete
       Position vortäuschen), Anzeigen zurücksetzen. Die aufgezeichneten
       Punkte bleiben unberührt; beim Wiedereinschalten zentriert der
       erste neue Fix wieder auf die Position. */
    function stopGps() {
      if (watchId !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchId);
      }
      watchId = null;
      state.follow = false; updateFollowBtn();
      state.lastPos = null;
      firstFixDone = false;
      if (posMarker) { map.removeLayer(posMarker); posMarker = null; }
      if (accCircle) { map.removeLayer(accCircle); accCircle = null; }
      if (typeof compare !== 'undefined' && compare.map2) {
        if (posMarker2) { compare.map2.removeLayer(posMarker2); posMarker2 = null; }
        if (accCircle2) { compare.map2.removeLayer(accCircle2); accCircle2 = null; }
      } else { posMarker2 = null; accCircle2 = null; }
      el['stat-accuracy'].textContent = '– m';
      el['stat-ele'].textContent = '– m';
      el['stat-speed'].textContent = '0 km/h';
      setGpsState('off');
      updateStats();
      showMessage('GPS aus. Zum Einschalten auf den ◎-Knopf tippen.', 4000);
    }

    function locate() {
      if (gpsState === 'active' || gpsState === 'waiting') {
        if (state.status === 'recording') {
          /* Aufzeichnung schützen: GPS bleibt an, sonst entstünde eine
             Lücke in der Tour. Erst pausieren oder beenden, dann lässt
             sich GPS ausschalten. */
          showMessage('GPS bleibt während der Aufzeichnung an, damit keine Punkte fehlen. Erst pausieren oder beenden, dann kannst du GPS ausschalten.', 6000);
          return;
        }
        stopGps();
        return;
      }
      state.follow = true; updateFollowBtn();
      if (!ensureWatch()) return;
      if (state.lastPos) centerOnPosition([state.lastPos.lat, state.lastPos.lng], Math.max(map.getZoom(), 16), true);
      else showMessage('Position wird ermittelt …', 5000);
    }

    var GpsControl = L.Control.extend({
      options: { position: 'bottomright' },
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
        state.status === 'paused' ? '⏸ Pause' :
        gpsState === 'off' ? 'GPS aus' :
        gpsState === 'waiting' ? 'GPS sucht …' :
        gpsState === 'error' ? 'GPS-Fehler' : 'Bereit';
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
        if (watchId === null) return; // GPS wurde inzwischen ausgeschaltet
        if (err && err.code === 1) {
          /* Zugriff verweigert: Watch beenden, damit der nächste Tipp
             auf den ◎-Knopf einen neuen Versuch startet. */
          navigator.geolocation.clearWatch(watchId);
          watchId = null;
        }
        setGpsState('error');
        showMessage(geoErrorText(err));
      }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
      return true;
    }

    function onPosition(pos) {
      if (watchId === null) return; // späte Meldung nach GPS-aus ignorieren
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
        centerOnPosition(latlng, 17, true);
      } else if (state.follow) centerOnPosition(latlng, map.getZoom(), true);
      maybeReloadWikipedia(p);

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
      viewedTrackId = null;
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
      if (state.follow && state.lastPos) centerOnPosition([state.lastPos.lat, state.lastPos.lng], map.getZoom(), true);
    });
    map.on('dragstart', function () { if (state.follow) { state.follow = false; updateFollowBtn(); } });

    /* ----- Bedienpanel ein-/ausklappen -----
       Standard eingeklappt, damit die Karte den größten Teil des
       Bildschirms bekommt (nur kompakte Statistik + Aufzeichnungs-
       Knopf). Ausgeklappt sind alle weiteren Knöpfe erreichbar.
       Der Zustand wird gemerkt; nach dem Umschalten wird die
       sichtbare Kartenmitte neu vermessen und bei aktivem Folgen
       der GPS-Punkt wieder mittig geholt. */
    var panelExpanded = false;
    try { panelExpanded = localStorage.getItem('gpx-panel-expanded') === '1'; } catch (e) { /* ignorieren */ }
    function applyPanelExpanded() {
      document.body.classList.toggle('panel-expanded', panelExpanded);
      document.body.classList.toggle('panel-collapsed', !panelExpanded);
      el['btn-panel-toggle'].setAttribute('aria-expanded', panelExpanded ? 'true' : 'false');
      el['btn-panel-toggle'].setAttribute('aria-label', panelExpanded ? 'Menü ausblenden' : 'Menü anzeigen');
      el['panel-toggle-chevron'].textContent = panelExpanded ? '⌄' : '⌃';
    }
    applyPanelExpanded();
    function collapsePanel() {
      if (!panelExpanded) return;
      panelExpanded = false;
      applyPanelExpanded();
      try { localStorage.setItem('gpx-panel-expanded', '0'); } catch (e) { /* ignorieren */ }
    }
    /* Höhen der festen Leisten live messen und als CSS-Variablen
       bereitstellen: Die Kopfzeile ist auf dem Handy zweizeilig,
       die Vergleichsleisten sitzen darunter, das ausgeklappte Panel
       darf nur bis unter diese Leisten wachsen (max-height im CSS)
       und der GPS-Knopf sitzt über der echten Panelhöhe. Ohne
       Messung verdeckte die Vergleichsleiste Kartenauswahl und
       Menü-Taste und das Panel füllte den ganzen Bildschirm. */
    function updateChromeVars() {
      var root = document.documentElement.style;
      function setVar(name, px) {
        var value = Math.round(px) + 'px';
        if (root.getPropertyValue(name) !== value) root.setProperty(name, value);
      }
      var topbar = document.getElementById('topbar');
      var topbarH = topbar && !document.body.classList.contains('fullscreen')
        ? topbar.getBoundingClientRect().height : 0;
      if (topbarH > 0) setVar('--topbar-h', topbarH);
      var chromeTop = topbarH;
      ['compare-bar', 'swipe-bar', 'draw-bar'].forEach(function (id) {
        var node = document.getElementById(id);
        if (!node || node.hidden) return;
        var r = node.getBoundingClientRect();
        if (r.height > 0) chromeTop = Math.max(chromeTop, r.bottom);
      });
      if (chromeTop > 0) setVar('--chrome-top', chromeTop);
      var panel = document.getElementById('panel');
      if (panel) setVar('--panel-h', panel.getBoundingClientRect().height);
    }
    updateChromeVars();
    if (typeof ResizeObserver === 'function') {
      var chromeObserver = new ResizeObserver(updateChromeVars);
      ['topbar', 'compare-bar', 'swipe-bar', 'draw-bar', 'panel'].forEach(function (id) {
        var node = document.getElementById(id);
        if (node) chromeObserver.observe(node);
      });
    }
    window.addEventListener('resize', updateChromeVars);
    window.addEventListener('orientationchange', function () {
      setTimeout(updateChromeVars, 250);
    });
    el['btn-panel-toggle'].addEventListener('click', function () {
      panelExpanded = !panelExpanded;
      applyPanelExpanded();
      try { localStorage.setItem('gpx-panel-expanded', panelExpanded ? '1' : '0'); } catch (e) { /* ignorieren */ }
      requestAnimationFrame(function () { updateChromeVars(); refreshMapSize(); recenterIfFollowing(); });
      setTimeout(recenterIfFollowing, 120);
    });

    /* ----- Scroll-Hinweis: unten geht es noch weiter -----
       Weicher Verlauf plus sanft hüpfender ⌄-Pfeil in Menü-Farbe am
       unteren Rand, nur sichtbar, wenn im ausgeklappten Panel bzw.
       in einem Dialog (Touren/Zeichnungen/Offline/Formular) unterhalb
       noch Inhalt liegt; am Ende angekommen verschwindet er.
       pointer-events: none, blockiert also keine Taps. */
    function addScrollHint(node, zIndex, extraVisible) {
      if (!node) return;
      var hint = document.createElement('div');
      hint.className = 'scroll-hint';
      hint.setAttribute('aria-hidden', 'true');
      hint.style.zIndex = zIndex;
      var chevron = document.createElement('span');
      chevron.textContent = '⌄';
      hint.appendChild(chevron);
      document.body.appendChild(hint);
      function update() {
        var rect = node.getBoundingClientRect();
        var more = !node.hidden && rect.height > 0 &&
          node.scrollHeight - node.clientHeight - node.scrollTop > 8 &&
          (!extraVisible || extraVisible());
        hint.style.left = rect.left + 'px';
        hint.style.width = rect.width + 'px';
        hint.style.bottom = Math.max(0, window.innerHeight - rect.bottom) + 'px';
        hint.classList.toggle('show', !!more);
      }
      function schedule() { requestAnimationFrame(update); }
      node.addEventListener('scroll', update, { passive: true });
      window.addEventListener('resize', schedule);
      window.addEventListener('orientationchange', function () { setTimeout(update, 250); });
      document.addEventListener('click', schedule, true);
      if (typeof ResizeObserver === 'function') new ResizeObserver(schedule).observe(node);
      if (typeof MutationObserver === 'function') {
        new MutationObserver(schedule).observe(node, {
          childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'style']
        });
      }
      schedule();
      setTimeout(update, 300);
    }
    addScrollHint(el['panel'], 1015, function () {
      return panelExpanded && !document.body.classList.contains('fullscreen');
    });
    addScrollHint(el['tours-panel'], 1210);
    addScrollHint(el['drawings-panel'], 1210);
    addScrollHint(el['offline-panel'], 1210);
    addScrollHint(el['drawing-form-panel'], 1310);

    /* ----- Gespeicherte Touren ----- */
    var toursRenderSeq = 0;
    function viewTrack(track) {
      viewedTrackId = track.id;
      drawSegments(viewedGroup, track.segments, '#1d4ed8');
      var pts = [];
      track.segments.forEach(function (seg) { seg.forEach(function (p) { pts.push([p.lat, p.lng]); }); });
      if (pts.length) {
        L.circleMarker(pts[0], { radius: 7, color: '#fff', weight: 2, fillColor: '#16a34a', fillOpacity: 1 }).addTo(viewedGroup).bindTooltip('Start');
        L.circleMarker(pts[pts.length - 1], { radius: 7, color: '#fff', weight: 2, fillColor: '#dc2626', fillOpacity: 1 }).addTo(viewedGroup).bindTooltip('Ziel');
        state.follow = false; updateFollowBtn();
        var ins = visibleInsets(map);
        map.fitBounds(L.latLngBounds(pts), {
          paddingTopLeft: [30, ins.top + 20],
          paddingBottomRight: [30, ins.bottom + 20]
        });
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
      var seq = ++toursRenderSeq;
      return dbAll('tracks').catch(function () { return []; }).then(function (tracks) {
        if (seq !== toursRenderSeq) return; // veraltetes Ergebnis nicht anzeigen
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
            b.addEventListener('click', fn); actions.appendChild(b); return b;
          }
          btn('Ansehen', function () { el['tours-panel'].hidden = true; viewTrack(track); });
          btn('GPX-Export', function () { exportGpx(track); });
          btn('Umbenennen', function () {
            var n = window.prompt('Neuer Name:', track.name);
            if (n === null || !n.trim()) return;
            track.name = n.trim();
            dbPut('tracks', track).then(renderTours);
          });
          var deleteBtn = btn('Löschen', function () {
            if (!window.confirm('Tour „' + track.name + '“ wirklich löschen?')) return;
            deleteBtn.disabled = true;
            dbDel('tracks', track.id).then(function () {
              // Sofort aus Liste und von der Karte entfernen, dann frisch laden
              if (viewedTrackId === track.id) {
                viewedTrackId = null;
                viewedGroup.clearLayers();
              }
              li.remove();
              if (!el['tours-list'].children.length) el['tours-empty'].hidden = false;
              return renderTours();
            }).then(function () {
              showMessage('Tour „' + track.name + '“ gelöscht.', 4000);
            }).catch(function () {
              deleteBtn.disabled = false;
              showMessage('Tour konnte nicht gelöscht werden.', 5000);
              renderTours();
            });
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
      ensureDtk25Zoom(key);
      bringOverlaysToFront();
      updateSwipeClip();
    }

    function setSwipe(on) {
      if (on === swipe.active) return;
      if (on) collapsePanel(); // Karte sichtbar machen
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
      setTimeout(function () { refreshMapSize(); recenterIfFollowing(); }, 60);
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
    var compare = { active: false, map2: null, base2: null, trackGroup2: null, frameGroup2: null, wikipediaGroup2: null, syncing: false };

    function ensureMap2() {
      if (compare.map2) return;
      compare.map2 = L.map('map2', { zoomControl: false, maxZoom: 20 })
        .setView(map.getCenter(), map.getZoom());
      compare.map2.attributionControl.setPrefix(false);
      compare.map2.attributionControl.setPosition('bottomleft');
      compare.map2.on('resize', scheduleVectorFix);
      compare.map2.addControl(new GpsControl());
      compare.frameGroup2 = L.layerGroup().addTo(compare.map2);
      compare.wikipediaGroup2 = L.layerGroup().addTo(compare.map2);
      compare.trackGroup2 = L.layerGroup().addTo(compare.map2);
      renderOfflineFrames(); // Gebietsrahmen auch auf der zweiten Karte
      renderWikipedia();     // Wikipedia-Orte auch auf der zweiten Karte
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
      ensureDtk25Zoom(key); // synchronisiert: zoomt beide Hälften
      scheduleVectorFix();
      if (compare.frameGroup2) {
        compare.frameGroup2.eachLayer(function (l) { if (l.bringToFront) l.bringToFront(); });
      }
      if (compare.wikipediaGroup2) {
        compare.wikipediaGroup2.eachLayer(function (l) { if (l.bringToFront) l.bringToFront(); });
      }
      if (compare.trackGroup2) {
        compare.trackGroup2.eachLayer(function (l) { if (l.bringToFront) l.bringToFront(); });
      }
    }

    function setCompare(on) {
      if (on === compare.active) return;
      if (on) collapsePanel(); // Karte sichtbar machen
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
        renderWikipedia();
        segmentLines2 = drawSegments(compare.trackGroup2, state.segments, '#dc2626');
        if (state.lastPos && !posMarker2) {
          // Marker wird beim nächsten GPS-Fix angelegt; bis dahin zentrieren
          compare.map2.setView([state.lastPos.lat, state.lastPos.lng], map.getZoom());
        }
      }
      setTimeout(function () {
        refreshMapSize();
        if (compare.map2) {
          compare.map2.invalidateSize();
          if (on) compare.map2.setView(map.getCenter(), map.getZoom(), { animate: false });
          scheduleVectorFix();
        }
        recenterIfFollowing();
      }, 60);
    }

    el['btn-compare'].addEventListener('click', function () { setCompare(!compare.active); });
    el['compare-1'].addEventListener('change', function () { setBasemap(el['compare-1'].value); });
    el['compare-2'].addEventListener('change', function () {
      if (compare.active) setCompareBase2(el['compare-2'].value);
    });
    var resizeRecenterTimer = null;
    window.addEventListener('resize', function () {
      refreshMapSize();
      if (resizeRecenterTimer) clearTimeout(resizeRecenterTimer);
      resizeRecenterTimer = setTimeout(recenterIfFollowing, 150);
    });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () { refreshMapSize(); recenterIfFollowing(); }, 250); // Safari meldet neue Größe verzögert
    });

    /* ----- Vollbildmodus -----
       Blendet Kopfzeile und Nebenbedienung aus, sodass die Karte fast den
       ganzen Bildschirm nutzt; unten bleibt nur eine schmale Leiste.
       Nach 4 s ohne Berührung blenden sich alle Bedienelemente aus
       (Karte 100 % sichtbar), ein Tipp auf die Karte blendet sie wieder
       ein – so bleibt auch der Aufzeichnungs-Knopf jederzeit per Tipp
       erreichbar. Wo der Browser es erlaubt (Desktop/Android), wird
       zusätzlich echtes Vollbild angefordert; auf dem iPhone in Safari
       gibt es das für Webseiten nicht, dort wirkt nur die kompakte Ansicht
       (als Home-Bildschirm-App läuft der Tracker ohnehin bildschirmfüllend). */
    var fsUiTimer = null;
    function scheduleFsUiHide() {
      if (fsUiTimer) clearTimeout(fsUiTimer);
      fsUiTimer = setTimeout(function () {
        if (!document.body.classList.contains('fullscreen')) return;
        if (!el['draw-bar'].hidden) { scheduleFsUiHide(); return; } // beim Zeichnen sichtbar lassen
        document.body.classList.add('fs-ui-hidden');
        // Sichtbare Mitte wandert zur Bildschirmmitte: sanft
        // nachzentrieren statt springen.
        if (state.follow && state.lastPos) {
          centerOnPosition([state.lastPos.lat, state.lastPos.lng], map.getZoom(), true);
        }
      }, 4000);
    }
    function showFsUi() {
      if (!document.body.classList.contains('fullscreen')) return;
      var wasHidden = document.body.classList.contains('fs-ui-hidden');
      document.body.classList.remove('fs-ui-hidden');
      if (wasHidden && state.follow && state.lastPos) {
        centerOnPosition([state.lastPos.lat, state.lastPos.lng], map.getZoom(), true);
      }
      scheduleFsUiHide();
    }
    // Tipp (kurz, ohne Wischen) auf die Karte blendet die Elemente ein;
    // Berühren der Bedienelemente setzt nur den Ausblend-Timer zurück,
    // Schwenken/Zoomen der Karte lässt sie ausgeblendet.
    var fsTapStart = null;
    document.addEventListener('pointerdown', function (ev) {
      if (!document.body.classList.contains('fullscreen')) return;
      fsTapStart = { x: ev.clientX, y: ev.clientY, t: Date.now(), target: ev.target };
      if (ev.target.closest && ev.target.closest('#panel, #btn-exit-fullscreen, .compare-bar, .gps-btn, select, button')) {
        showFsUi();
      }
    }, true);
    document.addEventListener('pointerup', function (ev) {
      if (!document.body.classList.contains('fullscreen') || !fsTapStart) return;
      var dx = ev.clientX - fsTapStart.x, dy = ev.clientY - fsTapStart.y;
      var isTap = Math.sqrt(dx * dx + dy * dy) < 12 && Date.now() - fsTapStart.t < 500;
      fsTapStart = null;
      if (isTap) showFsUi();
    }, true);
    document.addEventListener('pointermove', function (ev) {
      if (ev.pointerType === 'mouse') showFsUi();
    }, true);
    function setFullscreen(on) {
      document.body.classList.toggle('fullscreen', on);
      document.body.classList.remove('fs-ui-hidden');
      if (fsUiTimer) clearTimeout(fsUiTimer);
      el['btn-exit-fullscreen'].hidden = !on;
      el['btn-fullscreen'].setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) scheduleFsUiHide();
      if (on && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(function () { /* kompakte Ansicht reicht */ });
      }
      if (!on && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(function () { /* ignorieren */ });
      }
      // Panelhöhe ändert sich mit dem Vollbild: erst Größe/ Layout
      // abwarten, dann GPS-Punkt wieder in die sichtbare Mitte holen.
      setTimeout(function () { refreshMapSize(); recenterIfFollowing(); }, 60);
      setTimeout(recenterIfFollowing, 250);
    }
    el['btn-fullscreen'].addEventListener('click', function () { setFullscreen(true); });
    el['btn-exit-fullscreen'].addEventListener('click', function () { setFullscreen(false); });
    document.addEventListener('fullscreenchange', function () {
      if (!document.fullscreenElement && document.body.classList.contains('fullscreen')) {
        setFullscreen(false);
      }
    });

    /* ----- Offline-Gebiete (DTK25 + Webkarte Vektor) -----
       Je ein Gebiet um die Kartenmitte (DTK25 10×10 km, Webkarte
       Vektor 20×20 km), getrennte Stores,
       damit sich die Pakete nicht gegenseitig löschen. Logik: Erneutes
       Speichern lädt nur Fehlendes nach (Resume); erst nach erfolgreichem
       Durchlauf werden Kacheln eines alten, verschobenen Gebiets
       gelöscht. Abbrechen behält alles bis dahin Geladene. */
    var offlineState = { running: false, cancel: false, kind: null };

    function fmtMB(bytes) {
      return (bytes / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 0 }) + ' MB';
    }

    function areaText(sizeM) {
      var km = Math.round((sizeM || 10000) / 1000);
      return km + ' × ' + km + ' km';
    }

    /* MapLibre-Protokoll: Vektor-Ressourcen cache-first aus IndexedDB. */
    var vectorProtocolReady = false;
    function ensureVectorProtocol() {
      if (vectorProtocolReady) return;
      if (typeof maplibregl === 'undefined' || typeof maplibregl.addProtocol !== 'function') return;
      vectorProtocolReady = true;
      maplibregl.addProtocol('gpxoffline', function (params, abortController) {
        var original = params.url.replace(/^gpxoffline:\/\//, '');
        var isOsm = original.indexOf(OSM_OFFLINE.base) === 0;
        var key = isOsm ? osmKeyForUrl(original) : vectorKeyForUrl(original);
        var store = isOsm ? 'osmtile' : 'vectortiles';
        function toData(blob) {
          if (/\.json($|\?)/.test(original) || key === 'asset/style' || key === 'asset/tilejson' || (key && key.indexOf('asset/tilejson-') === 0)) {
            return blob.text().then(function (text) { return { data: JSON.parse(text) }; });
          }
          return blob.arrayBuffer().then(function (buf) { return { data: buf }; });
        }
        function fromNetwork() {
          return fetch(original, abortController ? { signal: abortController.signal } : undefined)
            .then(function (res) {
              if (!res.ok) throw new Error('HTTP ' + res.status + ' für ' + original);
              return res.blob();
            }).then(toData);
        }
        if (!key) return fromNetwork();
        return dbGet(store, key).then(function (rec) {
          if (rec && rec.blob) return toData(rec.blob);
          return fromNetwork();
        }).catch(function (err) {
          if (err && err.name === 'AbortError') throw err;
          return fromNetwork();
        });
      });
    }

    var OFFLINE_KINDS = {
      dtk25: {
        label: 'DTK25', store: 'tiles', metaKey: 'dtk25-area', sizeM: OFFLINE.sizeM,
        frameLabel: '⬇ DTK offline (downloadbar)', frameColor: '#b45309',
        infoId: 'offline-info', downloadId: 'btn-offline-download', deleteId: 'btn-offline-delete',
        zoomText: 'Zoom 12–17',
        items: function (center) {
          return tilesForArea(center.lat, center.lng, OFFLINE.sizeM, OFFLINE.minZoom, OFFLINE.maxZoom)
            .map(function (t) { return { key: tileKey(t), url: dtkTileUrl(t.z, t.x, t.y) }; });
        },
        estimateBytes: function (items) { return items.length * OFFLINE.avgTileBytes; },
        validate: function (blob) {
          return blob && blob.size > 0 && (!blob.type || blob.type.indexOf('image') === 0);
        },
        onDone: function () {
          if (basemaps.dtk25 && map.hasLayer(basemaps.dtk25)) basemaps.dtk25.redraw();
        }
      },
      webvektor: {
        label: 'Webkarte Vektor', store: 'vectortiles', metaKey: 'webvektor-area', sizeM: VECTOR_OFFLINE.sizeM,
        frameLabel: '⬇ Vektor offline (downloadbar)', frameColor: '#1d4ed8',
        infoId: 'offline-vector-info', downloadId: 'btn-offline-vector-download', deleteId: 'btn-offline-vector-delete',
        zoomText: 'Zoom 10–15 inkl. Schriften und Symbole',
        items: function (center) { return vectorOfflineItems(center.lat, center.lng); },
        estimateBytes: function (items) { return items.length * VECTOR_OFFLINE.avgTileBytes; },
        validate: function (blob) { return blob && blob.size > 0; },
        onDone: function () {
          // Vektorebene neu aufbauen, damit sie aus dem Speicher lädt
          if (currentBaseKey === 'webvektor' && !swipe.active) setBasemap('webvektor');
          if (compare.active && el['compare-2'].value === 'webvektor') setCompareBase2('webvektor');
        }
      },
      osmo: {
        label: 'OSM (OpenFreeMap)', store: 'osmtile', metaKey: 'osm-area', sizeM: OSM_OFFLINE.sizeM,
        frameLabel: '⬇ OSM offline (downloadbar)', frameColor: '#15803d',
        infoId: 'offline-osm-info', downloadId: 'btn-offline-osm-download', deleteId: 'btn-offline-osm-delete',
        zoomText: 'Zoom 10–14 inkl. Schriften und Symbole',
        parallel: OSM_OFFLINE.parallel,
        items: function (center) {
          // Aktuelle Planet-Version aus dem TileJSON holen (wechselt
          // wöchentlich), dann Kachel-URLs daraus bauen.
          return fetch(OSM_OFFLINE.tileJsonUrl).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
          }).then(function (tj) {
            var template = tj && tj.tiles && tj.tiles[0];
            if (!template) throw new Error('Kein Kachel-Template im TileJSON');
            var items = osmOfflineItems(center.lat, center.lng, template);
            if (items.length > OSM_OFFLINE.maxTiles) throw new Error('OpenFreeMap-Limit überschritten');
            return items;
          });
        },
        estimateBytes: function (items) { return items.length * OSM_OFFLINE.avgTileBytes; },
        validate: function (blob) { return blob && blob.size > 0; },
        onDone: function () {
          if (currentBaseKey === 'osmoffline' && !swipe.active) setBasemap('osmoffline');
          if (compare.active && el['compare-2'].value === 'osmoffline') setCompareBase2('osmoffline');
        }
      }
    };

    /* ----- Rahmen der Offline-Gebiete auf der Karte -----
       Zeigt für jedes gespeicherte Paket seine Fläche (DTK 10×10 km,
       Vektor 20×20 km; ältere Vektor-Pakete 10×10 km) als
       gestrichelten Rahmen mit kleiner Beschriftung, damit klar ist,
       wo gecachte Kacheln vorhanden sind. Standardmäßig an, im
       Offline-Panel abschaltbar. Rahmen sind nicht interaktiv und
       blockieren weder Tippen noch Zeichnen. */
    var offlineAreas = { dtk25: null, webvektor: null, osmo: null };
    var showOfflineFrames = true;
    try { showOfflineFrames = localStorage.getItem('gpx-offline-frames') !== '0'; } catch (e) { /* ignorieren */ }

    function renderOfflineFrames() {
      [offlineFrameGroup, compare.frameGroup2].forEach(function (group) {
        if (!group) return;
        group.clearLayers();
        if (!showOfflineFrames) return;
        Object.keys(OFFLINE_KINDS).forEach(function (kind) {
          var meta = offlineAreas[kind];
          if (!meta || typeof meta.lat !== 'number' || typeof meta.lng !== 'number') return;
          var cfg = OFFLINE_KINDS[kind];
          var bounds = offlineAreaBounds(meta.lat, meta.lng, meta.sizeM || 10000);
          L.rectangle(bounds, {
            color: cfg.frameColor, weight: 3, dashArray: '8 6',
            fillColor: cfg.frameColor, fillOpacity: 0.05, interactive: false
          }).addTo(group);
          L.marker([bounds[1][0], bounds[0][1]], {
            interactive: false, keyboard: false,
            icon: L.divIcon({
              className: 'offline-frame-icon',
              html: '<span class="offline-frame-tag" style="background:' + cfg.frameColor + '">' +
                cfg.frameLabel + '</span>',
              iconSize: [0, 0]
            })
          }).addTo(group);
        });
      });
      bringOverlaysToFront();
    }

    /* Nur die Gebiets-Metadaten laden (nicht alle Kacheln), damit die
       Rahmen nach einem Offline-Reload sofort wieder da sind. */
    function loadOfflineFrames() {
      return Promise.all(Object.keys(OFFLINE_KINDS).map(function (kind) {
        return dbGet('offline', OFFLINE_KINDS[kind].metaKey)
          .then(function (meta) { offlineAreas[kind] = meta || null; })
          .catch(function () { offlineAreas[kind] = null; });
      })).then(renderOfflineFrames);
    }

    function refreshOfflineInfo() {
      var jobs = Object.keys(OFFLINE_KINDS).map(function (kind) {
        var cfg = OFFLINE_KINDS[kind];
        return Promise.all([
          dbGet('offline', cfg.metaKey).catch(function () { return null; }),
          dbAll(cfg.store).catch(function () { return []; })
        ]).then(function (res) {
          var meta = res[0], tiles = res[1];
          var bytes = tiles.reduce(function (sum, t) { return sum + (t.size || 0); }, 0);
          var text;
          if (meta && tiles.length) {
            text = 'Gespeichert: ' + cfg.label + ', ' + areaText(meta.sizeM) + ' um ' +
              meta.lat.toFixed(4).replace('.', ',') + ', ' + meta.lng.toFixed(4).replace('.', ',') +
              ' vom ' + new Date(meta.savedAt).toLocaleString('de-DE') + ' – ' +
              tiles.length.toLocaleString('de-DE') + ' von ' + meta.totalTiles.toLocaleString('de-DE') +
              ' Dateien, ca. ' + fmtMB(bytes) + ' auf diesem Gerät.';
            if (tiles.length < meta.totalTiles) {
              text += ' Es fehlen noch Dateien – erneut speichern lädt nur die fehlenden nach.';
            }
            if ((meta.sizeM || 10000) < cfg.sizeM) {
              text += ' Das ist noch ein kleineres altes Paket – erneut speichern vergrößert es auf ' +
                areaText(cfg.sizeM) + ' und lädt nur die fehlenden Dateien nach, Vorhandenes bleibt.';
            }
          } else {
            text = 'Noch kein ' + cfg.label + '-Gebiet gespeichert. Karte auf das gewünschte Gebiet schieben, dann unten speichern (' + cfg.zoomText + ').';
          }
          el[cfg.infoId].textContent = text;
          el[cfg.deleteId].hidden = !(meta && tiles.length);
          offlineAreas[kind] = (meta && tiles.length) ? meta : null;
        });
      });
      return Promise.all(jobs).then(function () { renderOfflineFrames(); });
    }

    function setOfflineProgress(done, total, failed) {
      el['offline-progress-wrap'].hidden = false;
      el['offline-progress'].max = total;
      el['offline-progress'].value = done;
      el['offline-progress-text'].textContent =
        done.toLocaleString('de-DE') + ' von ' + total.toLocaleString('de-DE') + ' Dateien' +
        (total ? ' (' + Math.round(done / total * 100) + ' %)' : '') +
        (failed ? ' – ' + failed.toLocaleString('de-DE') + ' fehlgeschlagen' : '');
    }

    function downloadOfflineArea(kind) {
      if (offlineState.running) return;
      var cfg = OFFLINE_KINDS[kind];
      var center = map.getCenter();
      offlineState.running = true; // auch während der Vorbereitung sperren
      Promise.resolve(cfg.items(center)).then(function (items) {
      var estMB = Math.round(cfg.estimateBytes(items) / 1048576);
      var ok = window.confirm(
        cfg.label + ' für ' + areaText(cfg.sizeM) + ' um die aktuelle Kartenmitte offline speichern?\n\n' +
        items.length.toLocaleString('de-DE') + ' Dateien (' + cfg.zoomText +
        '), geschätzt ca. ' + estMB + ' MB. Am besten im WLAN laden. ' +
        'Bereits Vorhandenes wird übersprungen; ein früheres ' + cfg.label + '-Gebiet wird danach ersetzt.');
      if (!ok) { offlineState.running = false; return; }

      offlineState.cancel = false;
      offlineState.kind = kind;
      el[cfg.downloadId].disabled = true;
      el['btn-offline-cancel'].hidden = false;
      el['offline-panel'].hidden = false;
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(function () { /* best effort */ });
      }

      var meta = {
        key: cfg.metaKey, lat: center.lat, lng: center.lng,
        sizeM: cfg.sizeM, totalTiles: items.length, savedAt: Date.now()
      };

      dbKeys(cfg.store).catch(function () { return []; }).then(function (existingKeys) {
        var existing = {};
        (existingKeys || []).forEach(function (k) { existing[k] = true; });
        var wanted = {};
        items.forEach(function (t) { wanted[t.key] = true; });
        var queue = items.filter(function (t) { return !existing[t.key]; });
        var done = items.length - queue.length;
        var failed = 0;
        var idx = 0;
        setOfflineProgress(done, items.length, 0);
        return dbPut('offline', meta).catch(function () {}).then(function () {
          function worker() {
            if (offlineState.cancel || idx >= queue.length) return Promise.resolve();
            var t = queue[idx++];
            return fetch(t.url).then(function (res) {
              if (!res.ok) throw new Error('HTTP ' + res.status);
              return res.blob();
            }).then(function (blob) {
              if (!cfg.validate(blob)) throw new Error('ungültige Datei');
              return dbPut(cfg.store, { key: t.key, blob: blob, size: blob.size, savedAt: Date.now() });
            }).then(function () {
              done++;
            }).catch(function () {
              failed++; done++;
            }).then(function () {
              setOfflineProgress(done, items.length, failed);
              return worker();
            });
          }
          var workers = [];
          for (var i = 0; i < (cfg.parallel || 5); i++) workers.push(worker());
          return Promise.all(workers).then(function () {
            var cancelled = offlineState.cancel;
            var prune = Promise.resolve();
            if (!cancelled) {
              var stale = (existingKeys || []).filter(function (k) { return !wanted[k]; });
              prune = stale.reduce(function (p, k) {
                return p.then(function () { return dbDel(cfg.store, k).catch(function () {}); });
              }, Promise.resolve());
            }
            return prune.then(function () {
              offlineState.running = false;
              offlineState.kind = null;
              el[cfg.downloadId].disabled = false;
              el['btn-offline-cancel'].hidden = true;
              cfg.onDone();
              var msg = cancelled
                ? 'Download abgebrochen. ' + (done - failed).toLocaleString('de-DE') + ' Dateien sind gespeichert; erneutes Speichern lädt nur den Rest nach.'
                : failed
                  ? 'Fertig, aber ' + failed.toLocaleString('de-DE') + ' Dateien fehlen (Netzfehler). Einfach erneut speichern – es wird nur das Fehlende nachgeladen.'
                  : cfg.label + '-Offline-Gebiet vollständig gespeichert. Die Karte funktioniert hier jetzt auch ohne Netz.';
              showMessage(msg, 10000);
              return refreshOfflineInfo();
            });
          });
        });
      }).catch(function () {
        offlineState.running = false;
        offlineState.kind = null;
        el[cfg.downloadId].disabled = false;
        el['btn-offline-cancel'].hidden = true;
        showMessage('Das Offline-Gebiet konnte nicht gespeichert werden (lokaler Speicher nicht verfügbar oder voll).', 10000);
      });
      }).catch(function () {
        offlineState.running = false;
        showMessage('Download konnte nicht vorbereitet werden (Netz nötig?). Bitte online erneut versuchen.', 8000);
      });
    }

    el['btn-offline'].addEventListener('click', function () {
      el['offline-panel'].hidden = false;
      refreshOfflineInfo();
    });
    el['btn-close-offline'].addEventListener('click', function () { el['offline-panel'].hidden = true; });
    el['offline-frames-toggle'].checked = showOfflineFrames;
    el['offline-frames-toggle'].addEventListener('change', function () {
      showOfflineFrames = el['offline-frames-toggle'].checked;
      try { localStorage.setItem('gpx-offline-frames', showOfflineFrames ? '1' : '0'); } catch (e) { /* ignorieren */ }
      renderOfflineFrames();
    });
    el['btn-offline-download'].addEventListener('click', function () { downloadOfflineArea('dtk25'); });
    el['btn-offline-vector-download'].addEventListener('click', function () { downloadOfflineArea('webvektor'); });
    el['btn-offline-osm-download'].addEventListener('click', function () { downloadOfflineArea('osmo'); });
    el['btn-offline-cancel'].addEventListener('click', function () { offlineState.cancel = true; });
    Object.keys(OFFLINE_KINDS).forEach(function (kind) {
      var cfg = OFFLINE_KINDS[kind];
      el[cfg.deleteId].addEventListener('click', function () {
        if (!window.confirm('Gespeichertes ' + cfg.label + '-Gebiet wirklich löschen? Die Karte braucht dort dann wieder Netz.')) return;
        Promise.all([dbClear(cfg.store), dbDel('offline', cfg.metaKey)]).then(function () {
          cfg.onDone();
          showMessage(cfg.label + '-Offline-Gebiet gelöscht.', 5000);
          refreshOfflineInfo();
        }).catch(function () { showMessage('Löschen fehlgeschlagen.', 5000); });
      });
    });


    /* ----- Zeichnen + KML-Export -----
       Linie, Fläche oder Punkt per Tipp auf die Karte setzen, lokal
       speichern und als KML-Datei exportieren/teilen. */
    var draw = { active: false, type: 'line', points: [] };
    var drawGroup = L.layerGroup().addTo(map);
    var viewedDrawingGroup = L.layerGroup().addTo(map);

    function drawMeasureText(type, points) {
      if (type === 'line' && points.length > 1) {
        return 'Länge: ' + (lineLengthM(points) / 1000).toLocaleString('de-DE', { maximumFractionDigits: 3 }) + ' km';
      }
      if (type === 'polygon' && points.length > 2) {
        return 'Fläche: ' + (polygonAreaM2(points) / 10000).toLocaleString('de-DE', { maximumFractionDigits: 3 }) + ' ha';
      }
      return points.length + (points.length === 1 ? ' Punkt' : ' Punkte');
    }

    function renderDrawPreview() {
      drawGroup.clearLayers();
      var latlngs = draw.points.map(function (p) { return [p.lat, p.lng]; });
      if (draw.type === 'polygon' && latlngs.length > 2) {
        L.polygon(latlngs, { color: '#dc2626', weight: 3, fillColor: '#dc2626', fillOpacity: 0.25 }).addTo(drawGroup);
      } else if (latlngs.length > 1) {
        L.polyline(latlngs, { color: '#dc2626', weight: 4 }).addTo(drawGroup);
      }
      latlngs.forEach(function (ll) {
        L.circleMarker(ll, { radius: 6, color: '#fff', weight: 2, fillColor: '#dc2626', fillOpacity: 1 }).addTo(drawGroup);
      });
      el['draw-hint'].textContent = draw.points.length
        ? drawMeasureText(draw.type, draw.points) + ' – weiter tippen oder „Fertig“'
        : 'Auf die Karte tippen setzt Punkte';
    }

    function setDrawMode(on) {
      if (on) collapsePanel(); // Karte sichtbar machen
      draw.active = on;
      el['btn-draw'].setAttribute('aria-pressed', on ? 'true' : 'false');
      el['draw-bar'].hidden = !on;
      if (map.doubleClickZoom) {
        if (on) map.doubleClickZoom.disable(); else map.doubleClickZoom.enable();
      }
      if (on) {
        draw.type = el['draw-type'].value;
        draw.points = [];
        renderDrawPreview();
      } else {
        draw.points = [];
        drawGroup.clearLayers();
      }
    }

    map.on('click', function (e) {
      if (!draw.active) return;
      if (draw.type === 'point') draw.points = [{ lat: e.latlng.lat, lng: e.latlng.lng }];
      else draw.points.push({ lat: e.latlng.lat, lng: e.latlng.lng });
      renderDrawPreview();
    });

    el['btn-draw'].addEventListener('click', function () { setDrawMode(!draw.active); });
    el['draw-type'].addEventListener('change', function () {
      draw.type = el['draw-type'].value;
      draw.points = [];
      renderDrawPreview();
    });
    el['btn-draw-undo'].addEventListener('click', function () {
      draw.points.pop();
      renderDrawPreview();
    });
    el['btn-draw-cancel'].addEventListener('click', function () { setDrawMode(false); });

    function exportKml(drawing) {
      var blob = new Blob([buildKml(drawing)], { type: 'application/vnd.google-earth.kml+xml' });
      var filename = (drawing.name || 'Zeichnung').replace(/[\\/:*?"<>|]+/g, '-').trim() + '.kml';
      if (navigator.canShare && typeof File !== 'undefined') {
        var file = new File([blob], filename, { type: blob.type });
        if (navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: filename }).catch(function () { /* abgebrochen */ });
          return;
        }
      }
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }

    /* Formular für Name, Kategorie und freien Text – beim Fertigstellen
       einer neuen Zeichnung und nachträglich zum Bearbeiten aus der Liste. */
    var drawingFormState = null; // { drawing, isNew }
    var viewedDrawing = null;
    var drawingLabelsOn = true;
    try { drawingLabelsOn = localStorage.getItem('gpx-drawing-labels') !== 'off'; } catch (e) { /* egal */ }
    el['drawing-labels-toggle'].checked = drawingLabelsOn;

    function openDrawingForm(drawing, isNew) {
      drawingFormState = { drawing: drawing, isNew: isNew };
      el['drawing-form-title'].textContent = isNew ? 'Zeichnung speichern' : 'Zeichnung bearbeiten';
      var label = drawing.type === 'line' ? 'Linie' : drawing.type === 'polygon' ? 'Fläche' : 'Punkt';
      el['drawing-form-meta'].textContent = label + ' · ' + drawMeasureText(drawing.type, drawing.points);
      el['drawing-form-name'].value = drawing.name || '';
      el['drawing-form-category'].value = drawing.category || '';
      el['drawing-form-note'].value = drawing.note || '';
      el['drawing-form-panel'].hidden = false;
    }
    function closeDrawingForm() {
      el['drawing-form-panel'].hidden = true;
      drawingFormState = null;
    }
    el['btn-drawing-form-cancel'].addEventListener('click', closeDrawingForm);
    el['btn-drawing-form-save'].addEventListener('click', function () {
      if (!drawingFormState) return;
      var drawing = drawingFormState.drawing;
      var isNew = drawingFormState.isNew;
      drawing.name = el['drawing-form-name'].value.trim() || drawing.name || 'Zeichnung';
      drawing.category = el['drawing-form-category'].value;
      drawing.note = el['drawing-form-note'].value.trim();
      dbPut('drawings', drawing).then(function () {
        closeDrawingForm();
        if (isNew) {
          setDrawMode(false);
          showDrawing(drawing);
          showMessage('Zeichnung „' + drawing.name + '“ gespeichert (' +
            drawMeasureText(drawing.type, drawing.points) + '). KML-Export startet …', 8000);
          exportKml(drawing);
        } else {
          showMessage('Zeichnung „' + drawing.name + '“ aktualisiert.', 5000);
          if (viewedDrawing && viewedDrawing.id === drawing.id) showDrawing(drawing, true);
          renderDrawings();
        }
      }).catch(function () {
        showMessage('Zeichnung konnte nicht gespeichert werden.', 6000);
      });
    });
    el['drawing-labels-toggle'].addEventListener('change', function () {
      drawingLabelsOn = el['drawing-labels-toggle'].checked;
      try { localStorage.setItem('gpx-drawing-labels', drawingLabelsOn ? 'on' : 'off'); } catch (e) { /* egal */ }
      if (viewedDrawing) showDrawing(viewedDrawing, true);
    });

    el['btn-draw-finish'].addEventListener('click', function () {
      var min = draw.type === 'point' ? 1 : draw.type === 'polygon' ? 3 : 2;
      if (draw.points.length < min) {
        showMessage('Bitte erst mindestens ' + min + ' Punkt' + (min > 1 ? 'e' : '') + ' auf der Karte setzen.', 6000);
        return;
      }
      var label = draw.type === 'line' ? 'Linie' : draw.type === 'polygon' ? 'Fläche' : 'Punkt';
      openDrawingForm({
        id: 'd' + Date.now(),
        name: label + ' ' + new Date().toLocaleDateString('de-DE'),
        category: '',
        note: '',
        type: draw.type,
        points: draw.points.slice(),
        createdAt: new Date().toISOString()
      }, true);
    });

    function showDrawing(drawing, keepView) {
      viewedDrawing = drawing;
      viewedDrawingGroup.clearLayers();
      var latlngs = drawing.points.map(function (p) { return [p.lat, p.lng]; });
      var layer;
      if (drawing.type === 'polygon') {
        layer = L.polygon(latlngs, { color: '#dc2626', weight: 3, fillColor: '#dc2626', fillOpacity: 0.25 });
      } else if (drawing.type === 'point') {
        layer = L.marker(latlngs[0]);
      } else {
        layer = L.polyline(latlngs, { color: '#dc2626', weight: 4 });
      }
      layer.addTo(viewedDrawingGroup);
      /* Beschriftung mit Kategorie/Text: Punkt daneben, Linie und
         Fläche in der Mitte (Leaflet setzt das Tooltip dort). */
      if (drawingLabelsOn) {
        layer.bindTooltip(drawingLabelText(drawing), {
          permanent: true,
          direction: drawing.type === 'point' ? 'right' : 'center',
          offset: drawing.type === 'point' ? [14, 0] : [0, 0],
          className: 'drawing-label',
          interactive: false
        });
      }
      if (keepView) return;
      if (layer.getBounds) {
        var ins2 = visibleInsets(map);
        map.fitBounds(layer.getBounds().pad(0.2), {
          paddingTopLeft: [30, ins2.top + 20],
          paddingBottomRight: [30, ins2.bottom + 20]
        });
      } else centerOnPosition(latlngs[0], Math.max(map.getZoom(), 16), true);
    }

    var drawingsRenderSeq = 0;
    function renderDrawings() {
      var seq = ++drawingsRenderSeq;
      return dbAll('drawings').catch(function () { return []; }).then(function (drawings) {
        if (seq !== drawingsRenderSeq) return; // veraltetes Ergebnis nicht anzeigen
        drawings.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
        var query = (el['drawings-search'].value || '').trim().toLowerCase();
        var visible = drawings.filter(function (drawing) {
          if (!query) return true;
          var hay = [drawing.name, drawing.category, drawing.note,
            drawing.type === 'line' ? 'Linie' : drawing.type === 'polygon' ? 'Fläche' : 'Punkt']
            .join(' ').toLowerCase();
          return hay.indexOf(query) >= 0;
        });
        el['drawings-empty'].hidden = visible.length > 0;
        el['drawings-empty'].textContent = drawings.length && query
          ? 'Keine Zeichnung passt zur Suche „' + el['drawings-search'].value.trim() + '“.'
          : 'Noch keine Zeichnungen. Über „✏ Zeichnen“ Linie, Fläche oder Punkt auf der Karte zeichnen und als KML exportieren.';
        el['drawings-list'].innerHTML = '';
        visible.forEach(function (drawing) {
          var li = document.createElement('li');
          var name = document.createElement('div');
          name.className = 'tour-name';
          name.textContent = drawing.name;
          li.appendChild(name);
          if (drawing.category) {
            var chip = document.createElement('span');
            chip.className = 'drawing-category';
            chip.textContent = drawing.category;
            li.appendChild(chip);
          }
          if (drawing.note) {
            var note = document.createElement('div');
            note.className = 'drawing-note';
            note.textContent = drawing.note;
            li.appendChild(note);
          }
          var meta = document.createElement('div');
          meta.className = 'tour-meta';
          var label = drawing.type === 'line' ? 'Linie' : drawing.type === 'polygon' ? 'Fläche' : 'Punkt';
          meta.textContent = label + ' · ' + drawMeasureText(drawing.type, drawing.points) + ' · ' +
            new Date(drawing.createdAt).toLocaleString('de-DE');
          li.appendChild(meta);
          var actions = document.createElement('div');
          actions.className = 'tour-actions';
          [['Ansehen', function () { el['drawings-panel'].hidden = true; showDrawing(drawing); }],
           ['Bearbeiten', function () { openDrawingForm(drawing, false); }],
           ['KML-Export', function () { exportKml(drawing); }],
           ['Löschen', function (ev) {
             if (!window.confirm('Zeichnung „' + drawing.name + '“ wirklich löschen?')) return;
             var deleteBtn = ev && ev.currentTarget;
             if (deleteBtn) deleteBtn.disabled = true;
             dbDel('drawings', drawing.id).then(function () {
               // Sofort aus Liste und von der Karte entfernen, dann frisch laden
               if (viewedDrawing && viewedDrawing.id === drawing.id) {
                 viewedDrawing = null;
                 viewedDrawingGroup.clearLayers();
               }
               if (drawingFormState && drawingFormState.drawing.id === drawing.id) closeDrawingForm();
               li.remove();
               if (!el['drawings-list'].children.length) el['drawings-empty'].hidden = false;
               return renderDrawings();
             }).then(function () {
               showMessage('Zeichnung „' + drawing.name + '“ gelöscht.', 4000);
             }).catch(function () {
               if (deleteBtn) deleteBtn.disabled = false;
               showMessage('Zeichnung konnte nicht gelöscht werden.', 5000);
               renderDrawings();
             });
           }]].forEach(function (pair) {
            var b = document.createElement('button');
            b.type = 'button';
            b.textContent = pair[0];
            b.addEventListener('click', pair[1]);
            actions.appendChild(b);
          });
          li.appendChild(actions);
          el['drawings-list'].appendChild(li);
        });
      });
    }
    el['drawings-search'].addEventListener('input', renderDrawings);

    el['btn-drawings'].addEventListener('click', function () {
      el['drawings-panel'].hidden = false;
      renderDrawings();
    });
    el['btn-close-drawings'].addEventListener('click', function () { el['drawings-panel'].hidden = true; });


    /* ----- Start ----- */
    // Standardansicht bei jedem Start: Webkarte Vektor (Elmars Wunsch),
    // unabhängig von der zuletzt gewählten Karte.
    setBasemap('webvektor');
    loadOfflineFrames(); // Gebietsrahmen auch nach Offline-Reload anzeigen
    updateButtons(); updateStats(); updateFollowBtn();
    setInterval(updateStats, 500);
    restoreSession();

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('sw.js').catch(function () { /* PWA optional */ });
    }
  })();
}
