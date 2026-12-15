# Wallpaper Engine guide

Wie Wallpaper aus [Wallpaper Engine](https://store.steampowered.com/app/431960/) (Steam) in AstrieOS laufen: was heute
schon geht, was geplant ist und was nicht möglich ist. Stand: 15. Dezember 2026.

**Kurz:** AstrieOS kann Wallpaper **nicht direkt aus dem Steam Workshop laden**. Du kannst aber Wallpaper, die du in Steam
abonniert hast, als Dateien von deinem PC holen. **Videos gehen heute schon.** Web-Wallpaper sind geplant, Szenen sind
viel Arbeit, Windows-Programme gehen nie.

| Art | In `project.json` | Heute | Geplant |
|---|---|---|---|
| Video | `"type": "video"` | ja, Videodatei hochladen | Ordner-Import mit Name und Vorschau |
| Web (HTML/JS) | `"type": "web"` | nein | ja, abgeschottet, mit Musik und Reglern |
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
3. In AstrieOS: **Einstellungen → Desktop → Laden dein Hintergrund!** und die `.mp4`- oder `.webm`-Datei wählen.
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
- **Achtung bei „Setup teilen“:** Dort kann dein Hintergrund mitgehen. Schalte ihn aus, wenn er aus dem Workshop kommt. Der geplante
  Import soll solche Wallpaper markieren und von selbst weglassen.
- Wir kopieren keinen Code und keine Dateien (`assets/`) aus Wallpaper Engine, und das Feature bekommt einen eigenen Namen
  („Astrie Wallpaper“), damit es nicht wie ein offizielles Produkt aussieht.

---

## Plan für Entwickler

Noch nichts davon ist gebaut. Reihenfolge nach Nutzen pro Aufwand:

### Stufe 1: Ordner-Import und Video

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

### Stufe 2: Web-Wallpaper

Sie laufen in einem `<iframe sandbox="allow-scripts">`, **nie** mit `allow-same-origin`: Sonst könnte fremder Code Konten und
Dateien von AstrieOS lesen. Dazu eine CSP ohne Netzwerk. Vor dem Code des Wallpapers laden wir eine kleine Brücke, die die
[Web-API von Wallpaper Engine](https://docs.wallpaperengine.io/en/web/overview.html) nachbildet:

| Wallpaper Engine | Was AstrieOS liefert |
|---|---|
| `wallpaperPropertyListener.applyUserProperties` | Regler aus `project.json`: einmal alle nach dem Laden, danach nur geänderte, je `{ value }` |
| `….applyGeneralProperties` | `{ fps }` nach Grafikqualität und FPS-Limit |
| `….setPaused` | Fenster im Vollbild, Tab versteckt, Akku schonen |
| `wallpaperRegisterAudioListener` | etwa 30-mal pro Sekunde 128 Werte: 0–63 links, 64–127 rechts, je von Bass nach Höhen |
| `wallpaperRegisterMediaPropertiesListener` u. a. | Titel, Künstler und Cover aus dem Mediaplayer |
| RGB-Effekte, Ordner-Eigenschaft (`directory`) | nicht, Aufruf läuft ins Leere statt abzustürzen |

Musik-Reaktion heißt hier: Musik aus **AstrieOS**. Was andere Programme auf dem PC spielen, hört eine Webseite nicht.

Zuerst mit einem Prototyp klären:

- **Dateien laden:** Ohne `allow-same-origin` darf das iframe keine `blob:`-Adressen von AstrieOS öffnen. Idee: Die Dateien per
  `postMessage` hineingeben, die Brücke legt die `blob:`-Adressen selbst an und ersetzt relative Pfade. Pfade, die ein Skript erst
  beim Laufen zusammenbaut, sind der schwierige Teil.
- **`localStorage`** wirft in so einem iframe einen Fehler und braucht einen Ersatz im Speicher.
- **Hängt das Wallpaper**, kann je nach Browser die ganze Seite hängen. Anders als bei Mods gibt es keinen Worker, den man beendet.

### Stufe 3: Szenen

`scene.pkg` ist ein eigenes Format mit Ebenen, Shadern, Partikeln und Skripten, ohne offizielle Beschreibung. Das freie Projekt
[linux-wallpaperengine](https://github.com/Almamu/linux-wallpaperengine) zeigt, dass ein Nachbau möglich ist, aber auch, wie
groß er ist: Es braucht zusätzlich die `assets/` aus einer gekauften Installation. Für uns wären es WebGL2 für die Bilder und eventuell
C++ als WebAssembly (siehe [MODDING.md → C++](MODDING.md)). Vor dem Übernehmen von Code die Lizenz prüfen, AstrieOS ist MIT.
Sinnvoller erster Schritt: nur Bild-Ebenen mit Parallax.

### Eigene Wallpaper ohne Wallpaper Engine

Der beste Weg für etwas, das man teilen darf: Wallpaper als Mod-Art in der **Modding Bibliothek**, im selben Format wie Stufe 2.
Dann funktioniert ein selbst gemachtes Web-Wallpaper in AstrieOS und in Wallpaper Engine.

### Braucht das PHP?

Nein. Alles oben läuft im Browser. Der einzige Server-Teil (Titel und Vorschaubild zu einem Workshop-Link) passt in den
vorhandenen Python-Server (`Werkzeuge/Server`) und auf Netlify in eine Function. Netlify führt PHP ohnehin nicht aus.

### Leistung

- Standard 30 FPS, Pause bei Vollbild-Fenster und verstecktem Tab, Standbild in der Qualitätsstufe „Leistung“.
- Jede Bewegung hinter Glasflächen kostet extra, weil die Unschärfe neu berechnet wird (siehe `Hintergrund-tracking.js`).
