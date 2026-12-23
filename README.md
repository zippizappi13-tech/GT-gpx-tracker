# GPX-Tracker (Web-Version)

Ein GPX-Tracker als statische Website mit [Leaflet](https://leafletjs.com/):
Live-GPS-Aufzeichnung auf Hintergrundkarten der Bayerischen
Vermessungsverwaltung (LDBV). Kein Build-Schritt, kein Server-Code –
einfach die Dateien ausliefern, z. B. über GitHub Pages.

## Funktionen

- **Hintergrundkarten** (oben umschaltbar, Standard beim Start:
  ⬇ Webkarte Vektor (downloadbar))
  - DOP20 Farbe (nur online) – WMS `https://geoservices.bayern.de/od/wms/dop/v1/dop20?`, Layer `by_dop20c`
  - ⬇ DTK25 (downloadbar) – WMS `https://geoservices.bayern.de/od/wms/dtk/v1/dtk25?`, Layer `by_dtk25`.
    Bei weitem Ausschnitt bleibt die DTK25 leer/weiß, deshalb zoomt
    die App beim Wechsel auf DTK25 (Hauptkarte, Swipe, Vergleich)
    unterhalb von Zoom 14 automatisch auf Zoom 14 (GPS-Position bzw.
    Kartenmitte); ab Zoom 14 bleibt der Ausschnitt unverändert.
  - ⬇ Webkarte Vektor Bayern (downloadbar) – Vector Tiles, Style
    `https://vtod1.bayernwolke.de/styles/by_style_standard.json`
    (MapLibre GL in Leaflet eingebettet)
  - ⬇ OSM (downloadbar) – OSM-Daten als Vector Tiles von
    OpenFreeMap (Style `https://tiles.openfreemap.org/styles/liberty`,
    MapLibre GL), offline speicherbar (siehe unten)
  - Wanderwege (Waymarked Trails, nur online) – OSM-Basiskarte plus
    transparentes Overlay
    `https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png`
    (nur online, kein Offline-Download)
  - OpenStreetMap (nur online) als Fallback außerhalb Bayerns
- **Live-GPS** per `navigator.geolocation.watchPosition`
  (hohe Genauigkeit), Positionsmarker mit Genauigkeitskreis und
  Anzeige der GPS-Genauigkeit. Beim ersten GPS-Fix zentriert die
  Karte einmalig auf die aktuelle Position (Zoom 17). Der runde
  ◎-Knopf unten rechts in jedem Kartenfenster (daumenfreundlich
  über dem Bedienpanel, im Wisch- und Kartenvergleich nur einmal unten rechts,
  Quellenangabe dafür unten links) schaltet GPS ein und wieder aus: Einschalten
  zentriert auf die Position und schaltet das Folgen an,
  Ausschalten stoppt die Ortung, blendet Marker und
  Genauigkeitskreis aus und zeigt „GPS aus“ im Status. Während
  einer laufenden Aufzeichnung bleibt GPS zum Schutz der Tour an
  (erst pausieren oder beenden). Seine Farbe zeigt den Zustand
  (weiß = aus, gelb = sucht, grün = aktiv, rot = Fehler). Zentriert wird auf die Mitte
  des sichtbaren Kartenbereichs zwischen Kopfzeile und Bedienpanel
  (auch im Vollbild und Kartenvergleich), nicht auf die geometrische
  Bildschirmmitte. Zoom-Knöpfe (+/−) gibt es
  nicht – Zoomen geht per Pinch oder Doppeltipp.
- **Wischvergleich (Map-Swipe):** „↔ Wischvergleich“ zeigt zwei
  Rasterkarten (Standard: DOP20 Farbe (nur online) links, ⬇ DTK25 (downloadbar) rechts) in einer
  Karte mit ziehbarem senkrechtem Trennbalken; links/rechts oben
  auswählbar (DOP20 Farbe (nur online), ⬇ DTK25 (downloadbar), OpenStreetMap (nur online),
  Wanderwege (nur online); die beiden
  Vektorkarten sind hier ausgenommen, weil sich ihr Canvas nicht
  sauber beschneiden lässt).
- **Kartenvergleich:** „▦ Kartenvergleich“ zeigt zwei Karten
  synchronisiert nebeneinander (links/rechts, auch auf dem iPhone
  im Hochformat), jede mit eigener
  Kartenauswahl (alle sechs Karten). Schwenken/Zoomen bewegt beide;
  GPS-Position und Track sind auf beiden sichtbar.
- **Kompaktes Bedienpanel:** Standardmäßig eingeklappt, damit die
  Karte den größten Teil des Bildschirms bekommt – sichtbar sind nur
  Menü-Zeile und Aufzeichnungs-Knopf; die Aufzeichnungs-Infos
  (Distanz, Dauer, Tempo, Höhe, Anstieg, GPS-Genauigkeit, Status)
  erscheinen erst, wenn wirklich aufgenommen wird. Über
  den Griff „⌃ Menü“ oben am Panel lassen sich alle weiteren Knöpfe
  (Karte folgt, Touren, Vollbild, Offline, Wisch-/Kartenvergleich,
  Zeichnen, Zeichnungen) und die vollständige Statistik ausklappen;
  der Zustand wird gemerkt. Ausgeklappt ist das Panel höchstens
  68 % des Bildschirms hoch und scrollt innen, oben bleibt immer
  Karte sichtbar; die Menü-Taste klebt am Panelkopf und bleibt
  immer erreichbar. Beim Einschalten von Wisch-/Kartenvergleich und beim Zeichnen
  klappt das Panel automatisch ein. Die GPS-Zentrierung
  berücksichtigt die jeweilige Panelhöhe (sichtbare Kartenmitte).
- **Vollbild:** Nur eine schmale, halbtransparente Leiste unten
  (Distanz, Dauer, Tempo, Status + Aufzeichnungs-Knopf). Nach 4 s
  ohne Berührung blenden sich alle Bedienelemente aus, die Karte ist
  dann zu 100 % sichtbar (nur die kleine Quellenangabe bleibt); ein
  Tipp auf die Karte blendet sie wieder ein. Die GPS-Zentrierung
  zielt auf die jeweils sichtbare Mitte und wandert beim Ein-/
  Ausblenden sanft mit.
- **Aufzeichnung** mit Start / Pause / Weiter / Beenden;
  Distanz, Dauer, aktuelles und durchschnittliches Tempo, Höhe und
  Anstieg. Punkte mit Genauigkeit über 50 m, Stillstand-Jitter und
  GPS-Sprünge werden herausgefiltert, Pausen trennen die Segmente.
- **Touren lokal speichern** (IndexedDB im Browser), ansehen,
  umbenennen, löschen und als **GPX 1.1** exportieren
  (`trkseg`/`trkpt`, mit Höhe und Zeit, wo vorhanden)
- **Wiederherstellung:** Eine laufende Aufzeichnung wird lokal
  zwischengespeichert und nach Neuladen der Seite (pausiert)
  wiederhergestellt.
- **⬇ Offline-Gebiete (downloadbar: ⬇ DTK25 + ⬇ Webkarte Vektor + ⬇ OSM):** Über „Gebiet offline
  speichern“ lassen sich Gebiete um die aktuelle Kartenmitte
  in die IndexedDB des Browsers laden – ⬇ DTK25 (downloadbar) 10 × 10 km, Zoom 12–17
  (ca. 3.300 Kacheln, grob 100 MB) und ⬇ Webkarte Vektor (downloadbar) 20 × 20 km,
  Zoom 10–15 inkl. Style, Sprites und Glyphen (ca. 1.130 Dateien,
  grob 100 MB; ältere 10×10-Vektor-Pakete werden beim erneuten
  Speichern nur ergänzt, nicht gelöscht) und ⬇ OSM (downloadbar)
  20 × 20 km, Zoom 10–14 inkl. Style, Sprites und Glyphen
  (ca. 260 Dateien, grob 20 MB) –
  mit Fortschrittsanzeige, Abbrechen und Nachladen nur der fehlenden
  Dateien. Alle drei Karten lesen danach zuerst aus dem lokalen Speicher
  (⬇ DTK25 (downloadbar) als Cache-first-Ebene, ⬇ Webkarte Vektor (downloadbar) und ⬇ OSM (downloadbar) über ein eigenes
  MapLibre-Protokoll) und fallen sonst aufs Netz zurück. Je Karte
  wird ein Gebiet gehalten; erneutes Speichern an anderer Stelle
  ersetzt es nach erfolgreichem Download. Löschen geht im selben
  Panel, getrennt je Karte. Die gespeicherte Fläche wird als
  gestrichelter Rahmen mit Beschriftung („⬇ DTK offline (downloadbar)“ orange,
  „⬇ Vektor offline (downloadbar)“ blau, „⬇ OSM offline (downloadbar)“ grün) auf der Karte angezeigt – auch im
  Kartenvergleich auf beiden Hälften; im Offline-Panel abschaltbar
  („Gebietsrahmen auf der Karte anzeigen“, Standard an). Nach einem
  Neuladen ohne Netz (Flugmodus) sind die Pakete automatisch wieder
  da: einfach oben ⬇ DTK25 (downloadbar), ⬇ Webkarte Vektor (downloadbar) bzw. ⬇ OSM (downloadbar) wählen.
- **Zeichnen + KML:** Über „✏ Zeichnen“ Linie, Fläche oder Punkt per
  Tipp auf die Karte setzen (mit Vorschau, Länge/Fläche und
  „Punkt zurück“), dann im Formular Name, **Kategorie** (z. B.
  Fahrwegspur, Wirtschaftsweg, Hauptwirtschaftsweg, Löschen,
  Löschwasser, Weg, Grenze, Fläche, Punkt, Sonstiges) und freien
  **Text** vergeben, lokal speichern und als **KML-Datei**
  exportieren/teilen. Kategorie und Text erscheinen als Beschriftung
  an der Zeichnung auf der Karte (abschaltbar), in der
  Zeichnungsliste (mit Suche und „Bearbeiten“) und im KML
  (Placemark-Description plus ExtendedData), sodass sie in GIS und
  Google Earth ankommen.
- **Wikipedia in der Nähe (nur online):** Der Knopf
  „W Wikipedia in der Nähe“ im Menü blendet W-Marker aller
  deutschsprachigen Wikipedia-Artikel mit Koordinaten im Umkreis
  von 5 km um die GPS-Position ein (ohne GPS um die Kartenmitte,
  mit Hinweis) – in Hauptkarte, Wischvergleich und beiden Hälften
  des Kartenvergleichs. Antippen zeigt Titel, Kurzbeschreibung,
  Entfernung, Vorschaubild (falls vorhanden) und einen Link
  „Artikel öffnen“. Bewegt sich die Position um mehr als 500 m,
  wird gedrosselt neu geladen; Aus/An lädt von Hand neu. Daten:
  GeoSearch der Wikipedia-API (`de.wikipedia.org/w/api.php`,
  `generator=geosearch`, Radius 5.000 m, max. 50 Artikel), kein
  API-Key. Nur online, nichts davon wird offline gespeichert.
  Solange Wikipedia-Orte eingeschaltet sind, ist der Knopf
  „Aufzeichnung starten“ ausgeblendet (außer eine Aufzeichnung
  läuft oder pausiert).
- **PWA:** `manifest.webmanifest` + Service Worker, der die komplette
  App-Shell inklusive der CDN-Bibliotheken (Leaflet, MapLibre GL)
  cached, damit die App auch im Flugmodus neu geladen werden kann;
  Kartenkacheln kommen offline aus der IndexedDB (Offline-Gebiete).
  Icons für den Home-Bildschirm.

> **Wichtig:** Bei gesperrtem Bildschirm pausiert die Aufzeichnung –
> das ist eine Grenze von Web-Apps auf dem iPhone. Die App versucht,
> den Bildschirm während der Aufzeichnung per Wake Lock wach zu
> halten, wo der Browser das unterstützt.

## Lokal testen

Im Repository-Verzeichnis einen kleinen Webserver starten
(Geolocation braucht `localhost` oder HTTPS):

```bash
python3 -m http.server 8000
# dann http://localhost:8000 im Browser öffnen
```

Auf dem iPhone im selben WLAN geht das zum Anschauen auch über die
IP-Adresse des Rechners – GPS funktioniert dort aber nur über HTTPS
oder `localhost`, deshalb für echte Tests am besten gleich über
GitHub Pages (HTTPS) gehen.

## Auf GitHub Pages veröffentlichen

Das Repository enthält einen GitHub-Actions-Workflow
(`.github/workflows/pages.yml`), der bei jedem Push auf `main` die
PNG-Icons aus `icons/icon.svg` erzeugt und die Seite per GitHub Pages
veröffentlicht (inklusive Aktivierung von Pages). Die Seite ist dann
erreichbar unter `https://<dein-name>.github.io/<repository>/`.

Alternativ geht es klassisch über **Settings → Pages → Build and
deployment → Source: „Deploy from a branch“ → Branch `main`, Ordner
`/ (root)`**; dann fehlen allerdings die generierten PNG-Icons
(das SVG-Icon funktioniert trotzdem).

## Auf dem iPhone zum Home-Bildschirm hinzufügen

1. Die GitHub-Pages-Adresse in **Safari** öffnen.
2. Auf **Teilen** (Quadrat mit Pfeil) tippen.
3. **„Zum Home-Bildschirm“** wählen und bestätigen.

Der Tracker startet dann im Vollbild wie eine App. Beim ersten Start
nach der Standortfreigabe fragen lassen und „Genauer Standort“
aktivieren (Einstellungen → Datenschutz & Sicherheit →
Ortungsdienste).

## Datenschutz

- Aufgezeichnete Touren und die laufende Aufzeichnung bleiben
  **lokal im Browser** (IndexedDB/localStorage). Es wird nichts an
  einen Server hochgeladen; ein GPX-Export entsteht nur, wenn du
  ihn selbst auslöst.
- Die Kartenbilder bzw. Vector Tiles lädt der Browser direkt von
  den Servern der Bayerischen Vermessungsverwaltung (LDBV) bzw.
  von OpenStreetMap. Dabei sehen diese Server – wie bei jeder
  Website – deine IP-Adresse und den Kartenausschnitt.
- Die Bibliotheken Leaflet und MapLibre GL werden von einem CDN
  (unpkg.com) geladen.
- Nur wenn „Wikipedia in der Nähe“ eingeschaltet ist, wird die
  aktuelle Position (bzw. Kartenmitte) an die Wikipedia-API
  gesendet, um Artikel im Umkreis zu finden.

## Lizenz- und Attributionshinweise

- DOP20 (nur online), ⬇ DTK25 (downloadbar) und ⬇ Webkarte Vektor Bayern (downloadbar):
  © Bayerische Vermessungsverwaltung (LDBV),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de).
  Die Attribution wird in der Karte sichtbar angezeigt.
- Wanderwege (nur online): waymarkedtrails.org / OpenStreetMap, nur online
  angezeigt, nicht offline gespeichert.
- OpenStreetMap (nur online): © OpenStreetMap-Mitwirkende,
  [ODbL](https://www.openstreetmap.org/copyright). Die normalen
  OSM-Rasterkacheln werden nur online angezeigt (die OSM-Server
  verbieten Bulk-Download/Offline).
- ⬇ OSM (downloadbar): OpenFreeMap © OpenMapTiles Data from
  OpenStreetMap. OpenFreeMap erlaubt Offline-Downloads bis
  3.000 Kacheln und 50 MB pro Download bei max. 4 parallelen
  Requests; das 20×20-km-Paket bleibt mit ca. 260 Dateien und
  grob 20 MB deutlich darunter.
- Wikipedia-Orte (nur online): Artikel und Bilder von
  [Wikipedia](https://de.wikipedia.org), CC BY-SA; die Quelle
  steht in jedem Marker-Popup.
- Leaflet (BSD-2-Clause) und MapLibre GL JS (BSD-3-Clause) werden
  per CDN eingebunden.
