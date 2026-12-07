# Wetter-App (Regeln für Claude)

Kursaufgabe „AI Transformation Manager“, Tag 51, Option 1: Web-App, die Wetterdaten über die Open-Meteo-API abruft.

## Projekt
- Reine Web-App: HTML, CSS, JavaScript. Keine Build-Werkzeuge, keine Zusatzpakete (kein npm, kein Framework).
- Funktionen: Ortssuche, aktuelles Wetter, 24 Stunden, 7 Tage. Erweiterungen nur nach Wahl des Nutzers.
- Ordner: `index.html`, `css/` (gesamte Gestaltung), `js/` (gesamte Logik), `images/` (selbst erstellte SVG-Symbole).

## Arbeitsweise
- Auf Deutsch, knapp und sachlich. Nutzer der App mit „Sie“ ansprechen.
- In kleinen Runden arbeiten: pro Runde eine Änderung. Fachbegriffe kurz erklären.
- Gestaltung erst als Text vorschlagen (kein Mockup) und nach Freigabe umsetzen; Entscheidungen in einem Satz begründen.
- Bei Unklarheit erst nachfragen.

## Git und GitHub
- Commit und Push nur auf ausdrückliche Bitte. Kein `--force`, kein `reset --hard` ohne Rückfrage.
- Vor jedem Git- oder gh-Befehl kurz sagen, was er tut. `gh auth login` macht der Nutzer selbst; keine Passwörter oder Tokens in Dateien oder Befehle.

## Datenquelle Open-Meteo
- Ortssuche: `https://geocoding-api.open-meteo.com/v1/search?name=…&count=5&language=de` (Felder: name, admin1, country, latitude, longitude, timezone).
- Wetter: `https://api.open-meteo.com/v1/forecast` mit `timezone=auto`
  - `current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day`
  - `hourly=temperature_2m,precipitation_probability,weather_code,is_day` (24 Stunden ab jetzt, mit Symbolen)
  - `daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,sunrise,sunset,uv_index_max` (7 Tage)
- WMO-Wettercode → deutscher Text und eigenes SVG-Symbol (Codetabelle: https://open-meteo.com/en/docs).
- Luft und Pollen: `https://air-quality-api.open-meteo.com/v1/air-quality` mit `current=european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,olive_pollen,ragweed_pollen`, eigene Abfrage (Fehler betreffen nur diese Karte). Pollen nur in Europa und in der Saison. Quellenangabe Pflicht: „CAMS European air quality forecasts, ENSEMBLE data. Copernicus Atmosphere Monitoring Service (CAMS) Atmosphere Data Store (ADS)“ plus Verweis auf Open-Meteo.
- Weltkarte: `images/weltkarte.svg`, erzeugt aus Natural Earth `ne_110m_admin_0_countries.geojson` (gemeinfrei, https://www.naturalearthdata.com/, abgerufen am 2026-12-07 aus dem GitHub-Repository nvkelso/natural-earth-vector), auf 0,1° gerundet, mit Ländergrenzen und deutschen Namen der großen Länder und der Kontinente. Flache Karte: x = Länge, y = −Breite; ganze Welt 90° N bis 90° S. Karte mindestens 800 px breit (Namen mindestens 14 px), auf schmalen Bildschirmen seitlich scrollbar im eigenen Rahmen. Nennung im Fuß.
- Städtewetter auf der Weltkarte: 24 Städte (Liste `STAEDTE` in `js/app.js`), eine gemeinsame Forecast-Abfrage mit kommagetrennten Koordinaten und `current=temperature_2m,weather_code,is_day` (Open-Meteo zählt sie als etwa 24 Aufrufe, deshalb Zwischenspeicher). Kompakte Etiketten (Symbol + Temperatur, Farbe nach Temperatur), Name und Wetter im Tooltip; Klick lädt das Wetter der Stadt. Zugänglich über die aufklappbare Liste „Alle Städte als Liste“. Ländernamen in der Karte sind so gesetzt, dass sie die Etiketten nicht verdecken.
- Inhaltsbreite 1100 px.
- Versionsmarke: CSS und JS werden in `index.html` mit `?v=JJJJ-MM-TT` eingebunden (z. B. `app.css?v=2026-12-07`, bei weiteren Änderungen am selben Tag `-2`, `-3` …). Nach jeder Änderung an CSS oder JS die Marke auf das aktuelle Datum setzen, damit Browser keine alte Datei aus dem Zwischenspeicher zeigen.
- Lebendiges Design (freigegeben am 2026-12-07): Hauptkarte „Aktuelles Wetter“ mit Farbverlauf je Wetterlage (Klassen `lage-sonnig`, `-bewoelkt`, `-regen`, `-schnee`, `-gewitter`, `-nacht`, gesetzt in `js/app.js`), weiße Schrift mindestens 4,5 : 1 auch am hellen Ende, Symbol 128 px auf hellem Kreis. Himmelsverlauf oben im Hintergrund. Jede Karte mit farbigem 4-px-Balken oben und kleinem Symbol vor der Überschrift (`images/symbol-*.svg`, per CSS). Temperaturbalken und Kurve farbig von Blau (kalt) nach Orange/Rot (heiß), Funktion `tempFarbe` in `js/app.js`. Weltkarte: Meer Blau, Land Grün-Beige.
- Nutzung nur nicht-kommerziell, ohne API-Schlüssel. Grenzen: unter 10.000 Abfragen pro Tag, 5.000 pro Stunde, 600 pro Minute. Deshalb Ergebnisse 15 Minuten im Browser zwischenspeichern.
- Lizenz CC BY 4.0 (https://open-meteo.com/en/licence): neben den Daten Link „Wetterdaten: Open-Meteo.com“ (https://open-meteo.com/) und Link zur Lizenz CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); Änderungen kenntlich machen (z. B. „gerundet und zusammengefasst“). Die Ortssuche basiert auf GeoNames (https://www.geonames.org/) – nennen.

## Pflichten
- Nichts von fremden Servern laden: keine CDN, Schriften, Skripte oder Bilder. Einzige Ausnahme: Datenabfragen an Open-Meteo. Symbole selbst erstellt.
- Content-Security-Policy als `<meta http-equiv>`: nur `'self'`; `connect-src 'self' https://api.open-meteo.com https://geocoding-api.open-meteo.com https://air-quality-api.open-meteo.com` (Luftqualität freigegeben am 2026-12-07). Weitere Adressen nur nach Rückfrage.
- `<meta name="referrer" content="no-referrer">`.
- Kein `<style>`-Block, kein `style="…"`, kein Inline-JavaScript. Skript im `<head>` mit `defer`.
- Datenschutz-Hinweis in der App: Der Browser fragt Open-Meteo direkt ab, dabei wird die IP-Adresse übertragen. Die App setzt keine Cookies und hat kein Tracking.
- WCAG AA: Text mindestens 4,5 : 1, Bedienelemente 3 : 1. Alles per Tastatur bedienbar, Fokus sichtbar. Tippflächen mindestens 24 × 24 px. Bilder mit Alternativtext (schmückende `alt=""`).
- Bei 320 px Breite nichts seitlich scrollen.
- Fehlerfälle verständlich melden: Ort nicht gefunden, kein Netz, API-Fehler.

## Vorschau
- Lokaler Server: `node vorschau-server.js` → http://127.0.0.1:8100 (eigenes Skript ohne Pakete, nur lokal).
