# English unterwegs

Englisch-Lernwebsite für erwachsene Anfängerinnen und Anfänger – Alltagssätze
für Reisen, Pferde, Radfahren, VW-Bus/Camping und ferne Länder.

- 9 Themen mit je 10 Sätzen (Deutsch, Englisch, Aussprachehilfe, Anhören-Knopf)
- Kleine Tests: Übersetzen, Verstehen, Hörfrage, Lückensatz
- Punkte sammeln, Tagesziel, Lernserie, Reise-Etappen und Abzeichen
- Anhören mit natürlicher Stimme: alle 90 Sätze als MP3 vorab erzeugt
  (themenweise in `audio/<thema>.js`, Base64; lädt beim ersten Anhören
  und bleibt danach im Cache/offline verfügbar; Fallback Browser-Stimme)
- Große Buttons und große Schrift, für Handy und Tablet
- Fortschritt wird lokal im Browser gespeichert (localStorage), kein Login
- Als App auf den Home-Bildschirm legbar (PWA), danach auch offline nutzbar

Statische Website ohne Framework: `index.html`, `styles.css`, `app.js`, `data.js`.
Veröffentlicht über GitHub Pages (Workflow in `.github/workflows/pages.yml`,
PNG-Icons werden dort aus `icons/icon.svg` erzeugt).
