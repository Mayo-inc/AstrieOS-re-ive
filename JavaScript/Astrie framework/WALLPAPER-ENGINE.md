# Wallpaper Engine guide

Wie Wallpaper aus [Wallpaper Engine](https://store.steampowered.com/app/431960/) (Steam) in AstrieOS laufen: was heute
schon geht, was geplant ist und was nicht möglich ist. Stand: 15. Dezember 2026.

**Kurz:** AstrieOS kann Wallpaper **nicht direkt aus dem Steam Workshop laden**. Du kannst aber Wallpaper, die du in Steam
abonniert hast, als Dateien von deinem PC holen. **Videos und Web-Wallpaper gehen heute schon.** Szenen sind viel Arbeit,
Windows-Programme gehen nie.

| Art | In `project.json` | Heute | Geplant |
|---|---|---|---|
| Video | `"type": "video"` | ja, Ordner, ZIP oder Videodatei importieren | – |
| Web (HTML/JS) | `"type": "web"` | ja, abgeschottet und ohne Internet, mit Musik und Reglern | – |
| Szene | `"type": "scene"` | nur das Vorschaubild | später, eigener Renderer (siehe unten) |
| Anwendung (`.exe`) | `"type": "application"` | nein | nie, Browser starten keine Programme |

---

## Heute: ein Video-Wallpaper benutzen

Du brauchst Wallpaper Engine auf Steam.

1. Wallpaper im Workshop **abonnieren**. Steam lädt es herunter.
2. In Wallpaper Engine: Rechtsklick auf das Wallpaper → **Im Explorer öffnen**. Der Ordner liegt hier:

   | System | Ordner |
   |---|---|
   | Windows | `C:\Program Files (x86)\Steam\steamapps\workshop\content\431960\<Nummer>` |
   | Linux | `~/.local/share/Steam/steamapps/workshop/content/431960/<Nummer>` |

   Die Nummer ist die `id` aus der Workshop-Adresse (`…/filedetails/?id=<Nummer>`). Liegt Steam auf einer anderen
   Festplatte, beginnt der Pfad mit deiner Steam-Bibliothek.
3. In AstrieOS: **Einstellungen → Desktop → Aus Wallpaper Engine importieren** und den Ordner hineinziehen.
4. Ton gibt es über **Live-Hintergrund-Audio**. Die Farben folgen dem Video mit **Live-Hintergrund Echtzeitfarben**.

Bleibt das Bild schwarz, kann dein Browser den Codec nicht (meist H.265). Umwandeln:

```sh
ffmpeg -i original.mp4 -c:v libvpx-vp9 -crf 32 -b:v 0 -c:a libopus wallpaper.webm
```

Bei einer Szene kannst du `preview.jpg` oder `preview.gif` aus dem Ordner als normalen Hintergrund nehmen.

## Warum nicht direkt aus dem Steam Workshop?

Nachgemessen am 15.12.2026 mit den Wallpapern der Workshop-Startseite:

| Was | Ergebnis |
|---|---|
| Titel, Tags, Größe, Vorschaubild (`GetPublishedFileDetails`) | geht ohne Schlüssel |
| Download-Link (`file_url`) | **leer bei 24 von 24** Wallpapern. Die Dateien gibt es nur über das Steam-Programm. |
| Aufruf aus einer Webseite | Steam schickt keine CORS-Freigabe, der Browser blockiert die Antwort. Es bräuchte einen Proxy auf unserem Server. |
| Workshop durchsuchen (`QueryFiles`) | 403, braucht einen geheimen API-Schlüssel. Der darf nie im Browser-Code stehen. |

Von den 24 waren 14 Szenen, 8 Videos und 2 Web-Wallpaper. Selbst mit Download-Links liefe also die Mehrheit noch nicht.

**Was wir nicht bauen:** Downloader, die sich mit Steam-Konten anmelden oder Wallpaper von fremden Spiegel-Seiten holen.
Das umgeht den Kauf, und niemand sollte seine Steam-Anmeldung in eine Webseite tippen.

**Was später ginge:** Man fügt einen Workshop-Link ein, unser Server holt Titel und Vorschaubild, und AstrieOS zeigt, welcher
Ordner auf dem PC dazugehört. Die Dateien kommen weiter vom PC.

## Rechte

Das ist keine Rechtsberatung, nur unsere Regel für AstrieOS:

- Wallpaper gehören ihren Erstellern. Steam erlaubt die **persönliche, nicht kommerzielle** Nutzung
  ([Steam-Nutzungsvertrag](https://store.steampowered.com/subscriber_agreement/), Abschnitt 2). Der
  [Workshop-Zusatz](https://store.steampowered.com/eula/431960_eula_0) von Wallpaper Engine nennt ausdrücklich nur das
  Übertragen auf eigene Mobilgeräte, andere Programme nicht.
- Darum: **nichts weitergeben.** Keine fremden Wallpaper ins Repo, in Mods, Modpacks oder in die Modding Bibliothek.
- **Achtung bei „Setup teilen“:** Dort kann dein Hintergrund mitgehen. Schalte ihn aus, wenn er aus dem Workshop kommt. Was
  über „Aus Wallpaper Engine importieren“ kommt, ist markiert (`nurLokal`) und wird von selbst weggelassen.
- Wir kopieren keinen Code und keine Dateien (`assets/`) aus Wallpaper Engine, und das Feature bekommt einen eigenen Namen
  („Astrie Wallpaper“), damit es nicht wie ein offizielles Produkt aussieht.

---

## Plan für Entwickler

Stufe 1 (`JavaScript/Apps/Wallpaper_import.js`) und Stufe 2 (`JavaScript/Desktop/Web_wallpaper.js`) sind gebaut, der Rest noch nicht. Reihenfolge nach Nutzen pro Aufwand:

### Stufe 1: Ordner-Import und Video (gebaut)

Ordner oder ZIP hineinziehen, `project.json` lesen, Art erkennen, Video und Vorschau speichern.

```json
{
    "title": "Mein Wallpaper",
    "type": "web",
    "file": "index.html",
    "preview": "preview.jpg",
    "general": { "properties": {
        "tempo": { "type": "slider", "text": "Tempo", "value": 50, "min": 0, "max": 100, "order": 1 }
    } }
}
```

- Jeder Wert ist fremde Eingabe: kürzen, prüfen, nur als `textContent` anzeigen, Pfade mit `..` ablehnen.
- `type` kann groß oder klein geschrieben sein. Fehlt `file` oder die Datei, klare Meldung statt schwarzem Bild.
- Speichern und Anzeigen gibt es schon: `Nutzerspeicher.speichereVideoAlsHintergrund()` und `ladeHintergrund()`.

### Stufe 2: Web-Wallpaper (gebaut)

Sie laufen in einem `<iframe sandbox="allow-scripts">`, **nie** mit `allow-same-origin`: Sonst könnte fremder Code Konten und
Dateien von AstrieOS lesen. Dazu eine CSP ohne Netzwerk. Vor dem Code des Wallpapers laden wir eine kleine Brücke, die die
[Web-API von Wallpaper Engine](https://docs.wallpaperengine.io/en/web/overview.html) nachbildet:

| Wallpaper Engine | Was AstrieOS liefert |
|---|---|
| `wallpaperPropertyListener.applyUserProperties` | Regler aus `project.json`: einmal alle nach dem Laden, danach nur geänderte, je `{ value }` |
| `….applyGeneralProperties` | `{ fps, language }`: 30 FPS oder dein FPS-Limit (höchstens 60). Auf schwachen Rechnern weniger. Wer selbst die Qualität „Leistung“ wählt, sieht nur das Standbild. |
| `….setPaused` | Fenster im Vollbild, Tab versteckt, Akku schonen |
| `wallpaperRegisterAudioListener` | etwa 30-mal pro Sekunde 128 Werte: 0–63 links, 64–127 rechts, je von Bass nach Höhen |
| `wallpaperRegisterMediaPropertiesListener` u. a. | Titel, Künstler und Cover aus dem Mediaplayer |
| RGB-Effekte, Ordner-Eigenschaft (`directory`) | nicht, Aufruf läuft ins Leere statt abzustürzen |

Musik-Reaktion heißt hier: Musik aus **AstrieOS**. Was andere Programme auf dem PC spielen, hört eine Webseite nicht.

So ist es gelöst:

- **Schicht über dem Bild:** Gespeichert ist ein Web-Wallpaper als normales Bild (Vorschaubild) plus Dateipaket
  (`<id>_web` in IndexedDB). Farben, Login, Handy und Mods sehen nur das Bild. `Web_wallpaper.js` legt das iframe darüber.
- **Zwei iframes ineinander**, beide nur `allow-scripts`. Das äußere hat kein Skript, aber eine CSP mit `frame-src 'none'`. Ohne es
  könnte sich das Wallpaper selbst auf eine fremde Seite umleiten und dabei Daten (z. B. Liedtitel) mitschicken.
- **Dateien laden:** Die Dateien kommen per `postMessage` hinein. Die Brücke (`Web_wallpaper_bruecke.js`) legt die `blob:`-Adressen an und
  tut so, als läge alles unter `https://wallpaper.invalid/`. Umgebogen werden HTML, CSS, Module (Import-Map), `src`-Setter,
  `innerHTML`, `fetch`, XHR, Worker und Schriften. So gehen auch Pfade, die ein Skript erst beim Laufen baut.
- **`localStorage`** ist ein Ersatz im Arbeitsspeicher, nach dem Neuladen leer.
- **Hänger:** Antwortet das Wallpaper 12 Sekunden nicht, wird es beendet. In Chromium läuft es in einem eigenen Prozess, in Firefox
  hängt die Seite mit. Hing es beim Start, bleibt es nach dem Neuladen beim Vorschaubild, bis man es neu auswählt.

- **Leistung:** Fünf Stufen (`STUFEN` in `Web_wallpaper.js`) von voller Auflösung bis 40 % und 20 FPS. Das iframe wird dafür kleiner und per
  CSS vergrößert, das wirkt bei jedem Wallpaper. „Automatisch“ misst die Bildrate und geht nur runter, nie von selbst hoch. Rechner
  mit 2 Kernen starten auf Stufe 2. Fest wählen: Zahnrad in der Galerie → „Leistung“.
- **Live2D-Texturen** werden ab Stufe 1 einmalig verkleinert (8192 → 4096 oder 2048 Pixel) und als `<id>_web_klein` gemerkt.
  Gemessen am Celeron N4500 mit Wallpaper 3851750553 in 1080p: AstrieOS 31 → 55 FPS.

- **Touch und Big Screen:** Das iframe bleibt in der Bühne `.Ww-buehne`, denn Umhängen würde es neu laden. Nur ihr `z-index` wechselt auf
  eine Ebene unter die Startseite, deren Hintergrund dann durchsichtig ist (`ww-touch`, `ww-tv` am `<html>`). Am Handy kommen Tipper auf
  freie Stellen im Wallpaper an. Bei offener App oder TV-Ansicht ist Pause. Mit Unschärfe am Big Screen läuft mindestens Stufe 3.

Geht noch nicht: Dateien aus dem Internet (CDN), `importScripts` mit relativem Pfad, eingebettete HTML-Seiten, die Regler-Arten
`file` und `directory`, Bedingungen (`condition`) bei Reglern und Musik aus dem Fenster-Player (nur der Mediaplayer zählt).

### Stufe 3: Szenen

`scene.pkg` ist ein eigenes Format mit Ebenen, Shadern, Partikeln und Skripten, ohne offizielle Beschreibung. Das freie Projekt
[linux-wallpaperengine](https://github.com/Almamu/linux-wallpaperengine) zeigt, dass ein Nachbau möglich ist, aber auch, wie
groß er ist: Es braucht zusätzlich die `assets/` aus einer gekauften Installation. Für uns wären es WebGL2 für die Bilder und eventuell
C++ als WebAssembly (siehe [MODDING.md → C++](MODDING.md)). Vor dem Übernehmen von Code die Lizenz prüfen, AstrieOS ist MIT.
Sinnvoller erster Schritt: nur Bild-Ebenen mit Parallax.

Nachgesehen am 15.12.2026 in sechs Szenen mit `scene.pkg` (alle mit Texturformat `TEXV0005`):

| Wallpaper | Objekte | Effekte | Skripte |
|---|---|---|---|
| 2025394824 | 5 Bilder | shake | nein |
| 3451913004 | 14 Bilder | shake, twirl, opacity | nein |
| 2868985820 | 6 Bilder | waterflow, waterwaves, waterripple, foliagesway, pulse, scroll, opacity | nein |
| 1693556377 | 5 Bilder | shake, tint, clouds, opacity, reflection, waterripple, godrays | nein |
| 2406282996 | 4 Bilder, 2 Partikel | pulse, blend, waterflow, blurprecise | 1 Objekt |
| 3765081478 | 76 Bilder, 7 Partikel, 11 Texte, 3 Töne, 16 sonstige | über 20 verschiedene | 70 Objekte |

Darum in dieser Reihenfolge: 1. `scene.pkg` und Texturen lesen, Bild-Ebenen zeichnen. 2. Eigene Shader für die häufigen Effekte (`shake`,
`opacity`, `pulse`, `scroll`, Wasser). 3. Partikel. 4. Skripte und Texte, falls überhaupt.

### Eigene Wallpaper ohne Wallpaper Engine

Der beste Weg für etwas, das man teilen darf: Wallpaper als Mod-Art in der **Modding Bibliothek**, im selben Format wie Stufe 2.
Dann funktioniert ein selbst gemachtes Web-Wallpaper in AstrieOS und in Wallpaper Engine.

### Braucht das PHP?

Nein. Alles oben läuft im Browser. Der einzige Server-Teil (Titel und Vorschaubild zu einem Workshop-Link) passt in den
vorhandenen Python-Server (`Werkzeuge/Server`) und auf Netlify in eine Function. Netlify führt PHP ohnehin nicht aus.

### Leistung

- Standard 30 FPS, Pause bei Vollbild-Fenster und verstecktem Tab, Standbild in der Qualitätsstufe „Leistung“.
- Jede Bewegung hinter Glasflächen kostet extra, weil die Unschärfe neu berechnet wird (siehe `Hintergrund-tracking.js`).
