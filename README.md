# WerkstattLabelGenerator

Offline-Etikettengenerator für Werkzeugkoffer (Systainer, L-BOXX, PACKOUT, Makpac, TSTAK …),
Sichtlagerkästen und Regale – mit echten, offline erzeugten QR-Codes, CSV-Stapelimport,
Projekt-Speicher und JSON-Backup.

Die App ist eine **Progressive Web App (PWA)**: Sie lässt sich wie eine normale App
installieren, startet in einem eigenen Fenster und läuft danach komplett **offline**.
Alle Daten bleiben lokal auf dem Gerät (Browser-Speicher), es wird nichts hochgeladen.

## Oberfläche

Gleicher Aufbau wie Gridfinity Generator, Werkzeug Shadowfoam und EtikettenGenerator:

- Kopfleiste mit Menü (**Speichern**, **Projekte**, **Anleitung**) und ↶ ↷ für Rückgängig und
  Wiederholen (auch Strg+Z / Strg+Y).
- Links fünf Schritte als Reiter: Beschriftung, Format, Aussehen, Feinschliff, Druck. Unten
  „Zurücksetzen“, „‹ Zurück“ und „Weiter ›“.
- Rechts die Vorschau mit „Drucken / PDF“, Zoom und der Schilder-Liste.
- Unter **Projekte** liegen die gespeicherten Projekte und die Datensicherung (Backup).
- Look von **CW Manufaktur** (wie der Bildkatalog): dunkles Blaupausen-Raster, CW-Logo in der
  Kopfleiste, blaue Leuchtlinie, Titelkarte mit dem Manufaktur-Bild und leuchtenden Eck-Winkeln.
  Akzentfarbe ist das CW-Blau (Orange steht für 3D-Druck, Rot für Laser).
- Standard ist dunkel; der Knopf ◐ rechts oben schaltet auf hell, die Wahl bleibt gespeichert.
- Schriften lokal und offline: Roboto für Text, Montserrat für Überschriften.
  Die gedruckten Etiketten sehen unverändert aus.

## Datenspeicher

- Einstellungen und Projekte liegen im `localStorage`, das hochgeladene Werkzeugbild als
  Binärdatei in **IndexedDB** (kein 5-MB-Limit, rund ein Drittel kleiner als eine Data-URL).
- Bilder aus Version 3.5 und älter werden beim ersten Start automatisch übernommen.
- Das JSON-Backup enthält das Bild weiterhin, ältere Backups lassen sich einspielen.
- Bilder werden nur hochgeladen, externe Bild-Adressen lädt die App nicht
  (Content-Security-Policy `img-src 'self' data: blob:`).

## Veröffentlichen (einmalig)

1. Diesen Stand in den Branch `main` übernehmen.
2. Auf GitHub: **Settings → Pages → Build and deployment → Source: „GitHub Actions“** wählen.
3. Der Workflow `.github/workflows/pages.yml` veröffentlicht die App bei jedem Push auf `main`
   unter `https://<benutzername>.github.io/<repository>/`.

> Hinweis: GitHub Pages ist bei privaten Repositories nur mit einem kostenpflichtigen
> GitHub-Plan verfügbar. Alternativ funktioniert jeder HTTPS-Webspace (Ordnerinhalt hochladen).

## Installieren

| Gerät | So geht's |
|---|---|
| **Windows / macOS / Linux** (Chrome, Edge) | Seite öffnen → Button **„📲 App installieren“** oben rechts, oder Installieren-Symbol in der Adressleiste |
| **Android** (Chrome) | Seite öffnen → Menü ⋮ → **„App installieren“** |
| **iPhone / iPad** (Safari) | Seite öffnen → Teilen-Symbol → **„Zum Home-Bildschirm“** |

Firefox am Desktop unterstützt die Installation von Web-Apps nicht – dort läuft die Seite normal im Browser.

## Lokal testen

```bash
python3 -m http.server 8000
```

Dann `http://localhost:8000` öffnen. (Direktes Öffnen der `index.html` per Doppelklick
funktioniert auch, dann aber ohne Installation und Offline-Cache.)

## Updates

Die `CACHE_VERSION` in `sw.js` wird beim Veröffentlichen automatisch gesetzt: Der Workflow
`pages.yml` bildet einen Hash über alle App-Dateien und ersetzt damit den Platzhalter
`werkstattlabel-dev`. Von Hand muss nichts erhöht werden. Ändern sich App-Dateien, laden
installierte Apps das Update beim nächsten Start (Hinweis „Update verfügbar“).

Die GitHub Actions im Workflow sind auf feste Commit-SHAs festgelegt. Dependabot
(`.github/dependabot.yml`) schlägt monatlich Aktualisierungen per Pull Request vor.

## Aufbau

| Datei | Inhalt |
|---|---|
| `index.html` | Oberfläche |
| `css/app.css` | Gestaltung inkl. Druck-Layout |
| `js/app.js` | Programmlogik, QR-Encoder, CSV-Import, Speicher |
| `js/cw-marke.js` | CW-Logos und Überschrift-Schrift, eingebettet für die Banner im CW-Look |
| `js/banner-marken.js` | Gestaltung der Markenbanner: Farben, Muster, Motive, Schrift je Marke |
| `js/banner-schriften.js` | Banner-Schriften, eingebettet (Lizenzen: `fonts/BANNER-SCHRIFTEN.txt`) |
| `js/theme.js` | Hell/Dunkel-Umschalter (läuft vor dem ersten Zeichnen) |
| `fonts/` | Roboto und Montserrat (SIL Open Font License, über @fontsource) |
| `manifest.webmanifest`, `icons/` | App-Name, Symbole, CW-Logo und Titelbild, Installationsdaten |
| `sw.js` | Service Worker (Offline-Betrieb) |

## Banner und Marken

Unter **Aussehen → Banner-Stil** gibt es diese Stile:

- **Holz (Werkbank Eiche)** und **Anthrazit (modern)**: eigene, markenneutrale Designs.
  Der Hersteller erscheint nur als schlichter Text.
- **Marken-Stil (Herstellerfarben)**: jede Marke mit eigenen Farben, Muster, Werkzeug-Motiv
  und Schrift (z. B. Gelb/Schwarz mit Warnstreifen, Rot mit Blitz). Der Etikettenrahmen
  bekommt die Markenfarbe. Es werden keine Original-Logos verwendet, alles ist selbst gezeichnet.
- **CW-Look** in drei Farben: **CW Manufaktur (Blau)**, **CW 3D Druck Werkstatt (Orange)** und
  **CW Laser Werkstatt (Rot)**, mit dem passenden Logo, dunklem Raster und Leuchtlinie. Der
  Hersteller erscheint als Text; bei „Neutral“ steht der eigene Name auf dem Banner, bei
  „Eigenes Banner“ der dort eingetragene Text. Logos: CW Manufaktur, keine freie Nutzung.

Mit **Banner-Schrift** lässt sich für jeden Stil eine andere Schrift wählen. Das eigene Banner hat
dafür eine eigene Auswahl (**Schriftstil**); im CW-Look gilt auch dort die Banner-Schrift.

**Etikett-Hintergrund**: Weiß mit schwarzer Schrift oder Anthrazit mit weißer Schrift. Bild und
QR-Code behalten immer ein helles Feld, damit der Code scannbar bleibt.

Der Marken-Stil ist für den privaten Eigengebrauch gedacht. Alle genannten Marken gehören
ihren jeweiligen Inhabern; die App steht in keiner Verbindung zu ihnen.
