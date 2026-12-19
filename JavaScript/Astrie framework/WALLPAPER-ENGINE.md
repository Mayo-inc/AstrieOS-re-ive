# Wallpaper Engine guide

Wie Wallpaper aus [Wallpaper Engine](https://store.steampowered.com/app/431960/) (Steam) in AstrieOS laufen: was heute
schon geht, was geplant ist und was nicht möglich ist. Stand: 15. Dezember 2026.

**Kurz:** AstrieOS kann Wallpaper **nicht direkt aus dem Steam Workshop laden**. Du kannst aber Wallpaper, die du in Steam
abonniert hast, als Dateien von deinem PC holen. **Videos, Web-Wallpaper und einfache Szenen gehen heute schon.** Große Szenen
sind viel Arbeit, Windows-Programme gehen nie.

| Art | In `project.json` | Heute | Geplant |
|---|---|---|---|
| Video | `"type": "video"` | ja, Ordner, ZIP oder Videodatei importieren | – |
| Web (HTML/JS) | `"type": "web"` | ja, abgeschottet und ohne Internet, mit Musik und Reglern | – |
| Szene | `"type": "scene"` | ja, wenn sie einfach ist (eigener Renderer), sonst das Vorschaubild | mehr Effekte (siehe unten) |
| Live2D-Modell | kein `project.json` nötig | ja, Ordner oder ZIP mit `.model3.json` oder `.moc3` (ab Cubism 3) | – |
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

**Workshop-Link (gebaut, `Wallpaper_workshop.js`):** Man fügt im Import-Fenster einen Link ein. AstrieOS zeigt Titel, Art, Größe und Vorschaubild,
unter „Mehr Details“ auch, was läuft, und welcher Ordner auf dem PC dazugehört. Die Dateien kommen weiter vom PC. Ob der Ordner passt,
sagt `workshopid` in der `project.json` oder der Ordnername.

- Die Anfrage geht über `/__workshop` (`netlify.toml`, `astrie_server.py`), genau diese eine Abfrage. Andere Server brauchen dieselbe Regel.
  Fehlt sie, gehen die Schritte und der Ordner trotzdem, nur ohne Titel und Bild.
- Das Vorschaubild lädt der Browser direkt von Steams Bild-Servern, ohne Referrer. Bilder „Nur für Erwachsene“ sind erst unscharf.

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

Stufe 1 (`JavaScript/Apps/Wallpaper_import.js`) , Stufe 2 (`JavaScript/Desktop/Web_wallpaper.js`) und
der Anfang von Stufe 3 (`JavaScript/Desktop/Szenen_renderer.js`) sind gebaut. Reihenfolge nach Nutzen pro Aufwand:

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
| `userDirectoryFilesAddedOrChanged`, `…Removed`, `wallpaperRequestRandomFileForProperty` | Bilder und Videos aus einem Ordner, den du im Regler wählst (höchstens 300 Dateien, 500 MB) |
| RGB-Effekte | nicht, Aufruf läuft ins Leere statt abzustürzen |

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

- **Ziehen (Live2D, interaktive Wallpaper):** Die Maus kommt als Kopie an, mit gedrückter Taste (`buttons`), `movementX/Y` und nachgebautem
  `setPointerCapture`. Das Vorschaubild darunter darf der Browser nicht verschieben, sonst bricht er das Ziehen ab (`pointercancel`).
  In der Vorschau (`UiRuhe.vorschau`) geht Ziehen auch; ein Klick mit weniger als 8 Pixeln Bewegung beendet sie.
- **Grafikkarte verloren:** Das Wallpaper startet neu. Nach dem dritten Mal in 5 Minuten bleibt das Vorschaubild.
- **Kantenglättung** (WebGL) ist beim Start auf Stufe 2 oder kleiner aus.
- **Leistung:** Fünf Stufen (`STUFEN` in `Web_wallpaper.js`) von voller Auflösung bis 40 % und 20 FPS. Das iframe wird dafür kleiner und per
  CSS vergrößert, das wirkt bei jedem Wallpaper. „Automatisch“ misst die Bildrate und geht nur runter, nie von selbst hoch. Rechner
  mit 2 Kernen starten auf Stufe 2. Fest wählen: Zahnrad in der Galerie → „Leistung“.
- **Live2D-Texturen** werden ab Stufe 1 einmalig verkleinert (8192 → 4096 oder 2048 Pixel) und als `<id>_web_klein` gemerkt.
  Gemessen am Celeron N4500 mit Wallpaper 3851750553 in 1080p: AstrieOS 31 → 55 FPS.

- **Zu schwer:** Schafft ein Wallpaper auf der kleinsten Stufe keine 7 Bilder pro Sekunde, kommt das Vorschaubild zurück. Gemessen am Galaxy S10+
  mit 3851750553 (Live2D): Firefox 22 FPS, Titanium 2 FPS, weil dort reines Rechnen 7-mal langsamer ist (vermutlich JIT aus).
- **Touch und Big Screen:** Das iframe bleibt in der Bühne `.Ww-buehne`, denn Umhängen würde es neu laden. Nur ihr `z-index` wechselt auf
  eine Ebene unter die Startseite, deren Hintergrund dann durchsichtig ist (`ww-touch`, `ww-tv` am `<html>`). Am Handy kommen Tipper auf
  freie Stellen im Wallpaper an. Bei offener App oder TV-Ansicht ist Pause. Mit Unschärfe am Big Screen läuft mindestens Stufe 3.

- **Dateien vom CDN** (`Wallpaper_netz.js`): Beim Klick auf „Importieren“ holt AstrieOS jQuery, Three.js, Google-Schriften usw. einmal und legt sie
  zum Wallpaper. `netz` im Paket sagt der Brücke, welche Adresse welche Datei ist. Das Wallpaper selbst hat weiter kein Netz. Erlaubt sind nur
  die Verteiler in `HOSTS`. Schon importierte Wallpaper dafür neu importieren.
- **Eingebettete Seiten:** `<iframe src="uhr.html">` wird zu `srcdoc` mit derselben Brücke (`kind`). Die äußere Brücke reicht Dateien, Regler, Pause,
  Musik und Maus weiter. Beide Seiten können sich nur per `postMessage` erreichen, nicht direkt über `parent.…`.
- **Worker:** bekommen eine Karte aller Dateien, darum gehen `importScripts`, `fetch` und Importe mit relativem Pfad. Modul-Worker laufen als normaler
  Worker, der das Modul nachlädt, weil Chromium sie in der Abschottung sonst nicht startet.
- **Musik** kommt aus dem Mediaplayer oder, wenn der schweigt, aus dem Fenster-Player, mit Titel und Cover.

Geht noch nicht: Live-Daten aus dem Internet (Wetter, Nachrichten), fremde Webseiten in einem iframe und Module, die sich in einem Worker
gegenseitig importieren.

### Live-Daten (Wetter)

`Live_daten.js`, gebaut am 18.12.2026. Wallpaper bleiben ohne Netz. Fragt eins `api.open-meteo.com/v1/forecast`, schickt die Brücke nur die
Adresse an AstrieOS. `LiveDaten.antwort()` baut die Anfrage neu: nur bekannte Angaben, immer der Ort des Nutzers (auf etwa 1 km gerundet). Die
Ortssuche beantworten wir selbst, ohne Netz. Höchstens 20 Anfragen in der Minute, Antworten gelten 20 Minuten. Hauptschalter
`hintergrundLiveDaten` (anfangs aus), je Wallpaper `web.live`. Eigene Wallpaper: `astrieWallpaper.on('wetter', w => …)`. Nur `fetch`, kein XHR.

### Liedtexte

`JavaScript/Medien/Lyrics.js`, gebaut am 18.12.2026. Fragt ein Wallpaper `lrclib.net/api/get` oder `/api/search`, antwortet AstrieOS mit dem Text, den es selbst zum laufenden Lied gefunden hat, im Format von LRCLIB. Was das Wallpaper gefragt hat, geht nie ins Netz. Voraussetzung: Lyrics sind an, und „Live-Daten“ ist für das Wallpaper nicht abgeschaltet.

Eigene Wallpaper bekommen die Zeile direkt: `astrieWallpaper.on('lyrics', ({ zeile, danach, beginn, ende }) => …)`. `beginn` und `ende` sind Sekunden. Die Zeit des Lieds wird mit Nachkommastellen gemeldet, damit Texte pünktlich sind.

Spielt in AstrieOS nichts, kommen Titel, Zeit und Text aus anderen Programmen am PC (`JavaScript/Medien/Musik_helfer.js`, Anleitung in `Werkzeuge/Musik/README.md`). Deren Ton und Cover hat AstrieOS nicht: `audio` bleibt still.

### Stufe 3: Szenen (Anfang gebaut)

`Szenen_renderer.js` ist unser eigener Renderer (WebGL2). Er läuft in derselben Abschottung wie ein Web-Wallpaper, darum gelten Pause,
Leistungsstufen, Touch, Big Screen, Regler und Sicherung ohne Extra-Code.

- **Liest** `scene.pkg` und `gifscene.pkg`, Texturen als RGBA, DXT1/3/5, R8, RG8, PNG/JPG und animierte Bilder, auch LZ4-gepackt. Kann das
  Gerät kein DXT (viele Handys), wird es in JavaScript entpackt.
- **Zeichnet** Bilder mit Eltern, Farbe und Deckkraft, einfache Partikel und die Effekte `shake`, `opacity`, `pulse`, `scroll`, `waterwaves`,
  `waterflow`, `waterripple`, `foliagesway`, `twirl`, `tint`, `blend`, `clouds`, `reflection`, `godrays` (vereinfacht), `blur`, `blurprecise` (Stärke geschätzt), `blendgradient`,
  `lightshafts`, `cloudmotion`, `iris`, `depthparallax`, `wateroverlay`, dazu das Leuchten der Szene (`bloom`). `shake` und `pulse`
  reagieren auf Musik und passen sich an die Lautstärke des Lieds an.
- **Ebenen-Gruppen** (`composelayer`) verändern das bisher gezeichnete Bild: Es wird dafür einmal in eine Textur kopiert.
- **Ein Shader je Bild:** Alle Effekte eines Bildes werden zu einem Shader zusammengebaut, statt jeden in ein Zwischenbild zu zeichnen. Wichtig: Jeder Effekt darf den vorigen möglichst nur
  **einmal** aufrufen. Zwei Aufrufe verdoppeln den Shader, bei 15 Effekten hängt sonst der Compiler. Braucht ein Bild mehr als 16 Texturen,
  werden je vier Masken in die Farbkanäle einer Textur gepackt.
- **Zweite Stufe nur wo nötig:** Liest ein Effekt den vorigen mehrfach (`waterflow`, `reflection`, `blur`) oder reichen die Texturen nicht,
  schließt `abschliessen()` den Shader ab und zeichnet in ein Zwischenbild. Früher fielen überzählige Effekte einfach weg.
- **Nichts doppelt rechnen:** Werte, Matrizen und Uniforms gelten für einen `stand`, der nur bei Reglern oder neuer Größe hochzählt. Wer Werte
  ändert, muss `stand++` machen. Unbewegte Ebenen ganz unten werden ein fertiges Bild, Ebenen neben dem Bildschirm fallen weg, und eine
  ganz stille Szene wird nicht neu gezeichnet.
- **Effekt-Schalter:** Regler kommen schon vor dem Bauen an (`window.astrieWerte`). Schaltet einer später Effekte um, baut `umbauen()` neu.
- **Gemessen** am 17.12.2026 (Celeron mit Intel UHD, Firefox, 1280×720, selbst gebaute Testszenen, ms je Bild vorher → nachher): 31 stille Ebenen
  13,8 → 2,7, viele Ebenen mit 1500 Partikeln 19,9 → 11,6, sechs verkettete Wasser-Effekte 43,9 → 11,3.
- **Ausschnitt von selbst:** Passt die Szene nicht auf den Bildschirm (z. B. am Handy), sucht `ausschnittFinden()` das Vorschaubild in der
  Szene, denn das ist meist auf das Wichtige zugeschnitten. Richtige Treffer lagen bei 80–94 % Übereinstimmung, falsche bei 64 und 67 %, die
  Grenze ist 77 %. Der Wert landet im Regler „Ausschnitt“. Selbst gestellte Werte bleiben.
- **Ohne Dateien aus Wallpaper Engine:** Rauschen, Blüten, Punkte, Lichtstrahlen und Wassertropfen entstehen im Code und sehen darum etwas anders aus.
- **Lichtstrahlen als eigenes Objekt** (`shape: "quad"` ohne Bild, `formBauen`): Ihre Größe steht nicht in der Szene. Wir nehmen die Höhe der Szene, das ist geschätzt.
- **Tiefe** (`depthparallax`) folgt der Maus. Der Wert ist `zeiger: true`: Ohne Mausbewegung gilt die Ebene als ruhig. Am Handy geht die Suche in weniger Schritten.
- **Regen mit Brechung** (`REFRACT`): Alle Tropfen teilen sich eine Kopie vom Bild dahinter (`schirmGilt`), jede weitere Kopie ist am Handy teuer. Normalentexturen
  haben x in Alpha und y in Grün, Rot ist immer 255. Nebel ohne Normalentextur verzerrt nichts: Er wird in einem Viertel der Größe gesammelt und darübergelegt.
- **Kinder von Partikeln** laufen mit oder hängen an einzelnen Teilchen (gebaut am 19.12.2026): `eventfollow` zieht mit, `eventspawn` und `eventdeath` stoßen beim Entstehen und Verschwinden.
  Geprüft mit den Vorlagen in `assets/presets` (Feuerwerk, Funken, Glühwürmchen, Sternschnuppe, Regen). Vorschaubilder gibt es dort nicht, das Aussehen ist also nur gegen die Werte geprüft.
  - Jedes auslösende Teilchen bekommt im Kind eine Gruppe (`gruppen`), alle teilen sich Liste und Puffer. Höchstens `maxcount` Gruppen, sonst 10 (geschätzt).
  - `flags: 1` heißt: Teilchen bleiben stehen, wo sie entstanden (Schweif). Ohne hängen sie an ihrem Teilchen (Leuchten).
  - Emitter kennen `instantaneous` (Stoß) und `speedmin`/`speedmax` (vom Mittelpunkt weg). Größen-, Deckkraft- und Farbverläufe dürfen mehrfach vorkommen.
  - `ropetrail` zeichnet den geflogenen Weg der letzten `length` Sekunden in Stücken (`wegMerken`), nur flach und mit unserem Shader.
  - **Nicht:** `rope` (Blitze als Band), `controlpointattract` (Glühwürmchen weichen der Maus aus), `inheritinitialvaluefromevent`.
- **Am Handy messen:** Bilder pro Sekunde täuschen, sobald es warm ist und drosselt. Immer alt und neu abwechseln. Was eine Ebene kostet, zeigt eine Serie von
  20 Bildern mit einem `readPixels` am Ende. Nach jedem Bild warten taktet die Grafikkarte herunter und macht die Werte unbrauchbar.
- **Texte** (`textBauen`): auf ein 2D-Canvas gemalt und danach wie jedes Bild behandelt, also auch mit Effekten. Schriften aus dem Paket gehen,
  „systemfont_…“ nimmt die Schrift vom Gerät. Die Größe wird am gespeicherten Kasten (`size`) geeicht, ohne ihn geschätzt (300 dpi).
- **Uhr, Datum, Liedtitel:** schreibt das Skript der Szene. Läuft es nicht, sieht `skriptArt()` nach, welche Funktionen es benutzt, und wir
  schreiben das Ergebnis selbst.
- **Video-Texturen:** Die MP4 in der `.tex` läuft als stummes Video, hochgeladen wird nur, wenn es ein neues Bild gibt. Unsichtbare Videos stehen still.
- **Töne:** `loop`, `random` und `single`, nur mit „Live-Hintergrund-Audio“. Browser erlauben Ton erst nach dem ersten Klick.
  Töne mit `startsilent` startet erst ein Skript.
- **Skripte** (`Szenen_skripte.js`, gebaut am 18.12.2026): `SzenenSkripte(K, u)` läuft **nur im abgeschotteten iframe** der Szene, ohne Netz und
  ohne Zugriff auf AstrieOS. Das ist der Schutz. Dass `window` und `fetch` für Skripte verdeckt sind, ist nur wie im Original. Nie außerhalb ausführen.
  - Module werden zu `new Function` umgeschrieben. Befehle: Ebenen, Effekte, Texte, Töne, Partikel, Bildfolgen, Kamera, Maus, Musik, Zeitgeber,
    `shared`, `localStorage` (je Wallpaper in `web.ablage`, höchstens 20 000 Zeichen), dazu Animationskurven von Eigenschaften (weicher Verlauf geschätzt).
  - Jede Änderung meldet `u.geaendert(o, art)`. Der Renderer rechnet nur diese Ebene neu (`teilweise()`), gleiche Werte melden nichts.
  - Ein Skript mit 60 Fehlern in Folge wird abgeschaltet. Brauchen alle zusammen mehr als 7 ms je Bild, rechnen sie seltener.
  - Geprüft mit 359 Skripten aus sieben echten Szenen: alle starten, 0,3 bis 1,2 ms je Bild.
  - Zeitachsen melden ihre markierten Stellen (`options.events`) als `animationEvent`, erst nachdem alle Animationen weitergelaufen sind.
  - Platzhalter: `openUserShortcut`.
- **Knochen-Figuren** („Puppet Warp“, gebaut am 18.12.2026): `figurLesen()` liest `.mdl`, `Figur` mischt die Animations-Ebenen und der
  Vertex-Shader `KNOCHEN_V` biegt das Gitter. Effekte gelten im Bildraum, also vor dem Biegen.
  - Aufbau, selbst herausgefunden (Version `MDLV0023`): `MDLV` Gitter (80 Bytes je Punkt: Ort, Normale, Tangente, 4 Knochen, 4 Gewichte, Bildstelle), `MDLS`
    Gerippe (4×4 je Knochen, zum Eltern-Knochen), `MDAT` Befestigungspunkte, `MDLA` Animationen (je Bild Ort, Drehung, Größe) samt Ereignissen als JSON.
  - Geprüft an `cropoffset`: Die berechnete Stelle der angehängten Teile trifft das Original auf etwa einen halben Pixel.
  - Additive Ebenen zählen als Unterschied zur Ruhelage. Andere Versionen nur, wenn alles zusammenpasst, sonst bleibt das flache Bild.
  - Bewegt sich nur die Lage, rechnet `verrueckt` nur Matrizen neu, nicht Farben und Effekte.
- **Gruppen mit `copybackground: false`** zeigen nur ihre Kinder: Die landen erst in einem durchsichtigen Bild (`dingZeichnen`), dann kommen die Effekte.
- **Effekte aus dem Workshop** (`Szenen_shader.js`): Ihre Shader liegen im Paket der Szene. Wir übersetzen sie beim Laden in WebGL2: Zeichen lesen, `#if` auswerten,
  Baum bauen, Typen bestimmen, Umwandlungen einsetzen. Suchen und Ersetzen reicht nicht, denn sie mischen GLSL und HLSL und mogeln bei Typen. Nichts davon kommt ins Projekt.
  - Die Kopfdateien (`common.h`, `common_blending.h` …) fehlen im Paket. Unter `KOPF` stehen eigene Fassungen. Fehlt dort ein Name, fällt nur dieser Effekt weg.
  - Mehrere Durchgänge, Zwischenbilder (`fbos`, `bind`), das Bild anderer Ebenen (`_rt_imageLayerComposite_…`, `abbilden()`), Album-Cover und Musik-Spektren gehen.
  - Effekte, die nur an der eigenen Stelle lesen (Farbkorrektur, Vignette), kommen zusammen in einen Durchgang (`punktweise`, `verbinden`).
  - Geht nicht: `command`-Durchgänge (Bilder tauschen), `_rt_FullFrameBuffer` (zeigt Weiß), mehr als etwa 15 Verlaufsfarben.
- **Schwere Ebenen** (`leichter()`): Der Übersetzer schätzt Befehle × Schleifendurchläufe (`gewicht`). Ab `SCHWER` rechnet die Ebene in ein eigenes Zwischenbild. Kommt die Bildrate
  nicht mit, wird nur die teuerste Ebene kleiner (100 → 70 → 50 → 35 %). Text und Figuren bleiben scharf. Erst danach greift `STUFEN` in `Web_wallpaper.js`.
- **Nichts Unsichtbares rechnen** (gebaut am 19.12.2026, GPU-Zeit bei 1600×900: Tarkov 53 → 25 ms, Mario 62 → etwa 40 ms):
  - `sichtbaresFeld()`: Eine schwere Ebene füllt nur den Teil ihres Zwischenbilds, den man sieht (Schere). In voller Qualität geht sie ganz ohne Zwischenbild direkt auf den Bildschirm (`direkt`, `kurz`).
  - `leereFelder()`: Die Grafikkarte prüft einmal je Bild, welche von 32 × 32 Feldern ganz durchsichtig sind. Die werden ausgelassen. Nur bei Effekten, die nichts in leere Flächen ziehen (Liste in `bildBauen()`).
    Felder nicht zu größeren Rechtecken zusammenfassen: Bei gedrehten Ebenen entstehen sonst Risse.
  - `bildRechteck()`: „blend“ mit verschobenem Bild (Uhr, Knopf) kopiert und zeichnet nur sein Rechteck. `wirkungslos()`: Effekte mit Stärke 0 fallen weg.
  - So prüfen: dasselbe Bild mit und ohne zeichnen und Punkt für Punkt vergleichen. GPU-Zeit je Aufruf mit `EXT_disjoint_timer_query_webgl2` messen, sonst sucht man an der falschen Stelle.
  - Grenze: Video-Hintergründe entpackt der Browser (Tarkov: 2048 × 2048 mit 30 Bildern), das kostet unabhängig von uns.
- **DXT-Texturen am Handy** entpackt die Grafikkarte (`dxtEntpacken`), in JavaScript dauerte das bis zu einer Minute. Wichtig: `precision highp int`, sonst rechnen Handys mit 16 Bit
  und die Farben sind falsch. Am PC fällt das nicht auf.
- **Texturen verkleinern** macht die Grafikkarte (`verkleinern`). `createImageBitmap` mit neuer Größe verliert in Firefox die Durchsichtigkeit.
- **Federn und Schwerkraft an Knochen** (gebaut am 19.12.2026): `federLesen()` liest das JSON hinter jedem Knochen, `Figur.schwingen()` rechnet.
  - Felder: `se` Feder, `re` starr, `r`/`t` Drehen/Verschieben, `rs`/`ts` Steifheit, `rf`/`tf` Reibung, `ri`/`ti` Trägheit, `ge` `gd` `m` Schwerkraft, `tp` Spitze, `la…` Winkelgrenzen, `lt…` Kraftgrenze, `tm` Weite, `tax`/`tay`/`raz` Achsen.
  - Beschleunigung = −Steifheit · Weg − Reibung · Tempo. Am Gelee-Video der offiziellen Anleitung nachgemessen: 199 und 10, in der Datei stehen 200 und 10.
  - **Geschätzt** sind Trägheit (`t / (t + 10)`) und Schwerkraft beim Verschieben. Der Umhang im Samurai-Beispiel schwingt damit etwas weiter als im Video (222 statt etwa 180–200).
  - Skripte stellen Knochen mit `setBoneTransform` und Co., immer nur für ein Bild. Die Feder spannt sich dabei weiter und schnellt beim Loslassen zurück. Ruht alles, wird nichts gerechnet.
  - Die Zahl vor jeder Animationsspur ist ein Schalter: Bei 1 gehört der Knochen nicht zu dieser Animation, sonst überschreibt eine Ebene die andere mit der Ruhelage.
- **3D** (`Szenen_3d.js`, gebaut am 19.12.2026): `SzenenRaum()` wird wie Übersetzer und Skripte als Text ins iframe geschrieben. Eigene WebGL2-Schicht statt Three.js: So teilen sich 3D, Effekte,
  Texte und Skripte einen Kontext und dieselben Texturen.
  - `modellLesen()` liest `.mdl` (geprüft mit 71 Modellen, `MDLV0004`, `0014`, `0023`, `0026`): Schalterfeld je Punkt (1 Ort, 2 Normale, 4 Tangente, 8 Bildstelle, `0x20` zwei Bildstellen, `0x1800000` Knochen), dann Teile mit je einem Material.
    Ab 0023 stehen je Teil Maße und das Schalterfeld noch einmal davor. Teile mit gleichem Material werden zusammengelegt.
  - `general.orthogonalprojection: null` heißt: Die ganze Szene steht im Raum (`R.perspektive`). Sonst liegen Modelle zwischen flachen Bildern und bekommen dieselbe Kamera wie diese.
  - Gezeichnet wird in ein eigenes Bild mit Tiefe und geglätteten Kanten, Farben vormultipliziert. Erst alles Feste, dann Durchsichtiges, Partikel und Bilder in ihrer Reihenfolge. Ganzflächige Ebenen unterbrechen das.
  - Bilder und Texte im Raum benutzen dieselben Shader wie immer: Die 3×3-Matrix `lage` trägt die Perspektive in der dritten Zeile, `tief` liefert die Tiefe. In 2D-Szenen bleibt `tief` 0.
  - Licht: Punktlichter und Sonne (scheint entlang ihrer x-Achse), eine Schattenkarte für die Sonne, `ambientcolor` von unten, `skylightcolor` von oben. Maske: Rot Metall, Grün Rauheit, Alpha Leuchten, unbenutzt = 255.
  - Hochkant wird der Blickwinkel weiter (`R.bild`), aber nur nach oben: Der Himmel geht meistens weiter, der Boden hört oft auf. Flaches auf dem Bildschirm rechnet mit mindestens 720 Punkten an der kurzen Seite (`raumMass`), Skripte und Maus bekommen dieselben Maße (`schirmFaktor`).
  - Kamera: erste sichtbare Kamera, Fahrten aus `scripts/camera_paths_….json`, Skripte über `setCameraTransforms`. Kommt die Bildrate nicht mit, wird nur das 3D-Bild gröber (`STUFEN`).
  - **Geschätzt** sind Laub im Wind, Comic-Abstufung ohne Verlaufs-Textur, Spiegelung (nur Himmel und Boden) und das Aussehen des Feuers.
- **Eigene Shader** (gebaut am 19.12.2026), geprüft mit den 16 Beispielprojekten von Wallpaper Engine gegen ihre Vorschaubilder:
  - Modelle: `modell()` in `Szenen_shader.js` übersetzt sie wie Effekte, aber mit echten Punkten, Normalen und Knochen. `eigenBauen()` und `RAUMWERT` in `Szenen_3d.js` füllen Kamera, Lichter und Texturgrößen.
    Geht ein Shader nicht, zeichnet unser eigener Stoff.
  - Bilder: `bildShader()` macht aus dem Material einen Effekt an erster Stelle. Bildstellen enden dort am Rand des Bilds, nicht der aufgerundeten Textur (`anteil_`).
    Setzt der Shader `gl_Position` ohne Kamera, füllt das Bild den ganzen Bildschirm hinter allem (`ganz`).
  - Licht-Helfer aus `common_fragment.h` (`ComputeLightSpecular` …) sind eigene Fassungen, ihr Glanz ist geschätzt. `usershadervalues` verbindet Regler mit Werten (`vonReglern`).
  - `_rt_Reflection`: `spiegeln()` zeichnet die Modelle an y = 0 gespiegelt in halber Größe, nur wenn ein Material es liest. Bilder und Partikel fehlen darin.
  - Reihenfolge (`ordnen`): erst alles ohne Tiefe in Szenen-Reihenfolge (Himmel), dann Festes von vorne nach hinten, dann Durchsichtiges von hinten nach vorne.
  - Ältere Projekte: Die Szene heißt, wie `project.json` es sagt (`szeneName`). Bildgrößen stehen in der Modelldatei, Kamerafahrten unter `camera.paths` in Sekunden, und JSON darf Kommentare enthalten.
- **Eigene Partikel-Shader** (gebaut am 19.12.2026), geprüft mit „Shimmering Particles“ gegen das Vorschaubild:
  - `teilchenVon()` in `Szenen_shader.js` übersetzt, `teilchenEigen()` und `eigenZeichnen()` im Renderer füllen und zeichnen. Auch `pruefen()` fragt `teilchenVon()`. Geht ein Shader nicht, zeichnet unserer.
  - `common_particles.h` ist eine eigene Fassung. Solche Teilchen bekommen auch Tiefe, Richtung, gelebten Anteil und Drehung um alle drei Achsen (`FELDER_EIGEN`).
  - Sie starten gleichmäßig im Raum verteilt. Ballten sie sich in der Mitte, war das Bild überstrahlt.
  - Liegen leuchtende Teilchen mehr als fünffach übereinander (`kleinAb`), werden sie in halber Größe gesammelt: 22 → 33 FPS, im Bild kein sichtbarer Unterschied.
  - Der Vorlauf zählt bis 120 Sekunden (`starttime`), für alle Partikel. Bildbögen laufen über die Lebenszeit, außer `animationmode` ist `randomframe`.
  - Am Galaxy S10+ (Helium) laufen beide Stile mit 60 FPS.
  - Den Regler `schemecolor` bekommt eine Szene nur, wenn eine ihrer Dateien ihn nennt (`farbschema` in `pruefen()`). Ohne ihn waren diese Szenen weiß.
  - **Nicht:** Shader, die das Bild dahinter lesen (`_rt_…`). Spur, Bogen und 3D-Szenen sind übersetzt geprüft, aber mangels echter Beispiele nicht im Bild.
- **Schatten von Punktlichtern** (gebaut am 19.12.2026): Würfelkarte mit 512 Punkten je Seite (Handy 384), `punktSchatten()` und `karteZeichnen()`. Kostet bei Mario Party 1,5 ms GPU-Zeit je Bild.
  - Nur ein Licht hat eine Karte und behält sie, sonst springt der Schatten beim Schwenken. Erneuert wird jedes zweite Bild, Laub wirft keinen Schatten, auf der gröbsten Stufe fällt er weg.
  - Mit zwei Lichtern und vier Proben kostete es über 30 ms, und die Szene wurde deshalb unschärfer. Im Shader erst nachsehen, wenn das Licht die Stelle überhaupt trifft.
  - Kosten so vergleichen: gleiche Kamera, gleicher Moment, abwechselnd mit und ohne. Einzelne Läufe schwanken durch die Kamerafahrt zu stark.
- **Noch nicht:** der eingebaute Shader `flag` (meldet der Import), Schatten von mehr als einem Punktlicht, Formänderungen (`MDMP`), Knochen von 3D-Modellen per Skript stellen,
  Seile und Gelenkketten (`ik`), Mischregeln zwischen Knochen. `SzenenRenderer.pruefen()` entscheidet beim Import, ob die Szene live läuft oder das Vorschaubild bekommt.

Einen neuen Effekt einbauen: Namen in `EFFEKTE` eintragen und in `bauen()` seinen GLSL-Text ergänzen.

Hintergrund:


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

Davon laufen alle außer 3765081478, auch 1693556377 (Ocean Audio Visualizer) mit 30 FPS auf dem Celeron N4500. 3765081478 besteht aus eigenen Effekt-Shadern und bekommt das Vorschaubild.

### Live2D-Ordner (gebaut)

`Live2D_wallpaper.js` macht aus einem Modellordner ein Wallpaper. Der Import erkennt ihn von selbst, auch mehrere auf einmal.

- **Gespeichert** wird nur das aufbereitete Modell (`AstrieAvatar._vorbereiten`). Seite und Bibliotheken aus `Res/Lib/live2d` kommen bei jedem
  Start dazu (`laufzeit()`), es gilt also immer die neueste Fassung.
- **Bedienung:** Blick folgt der Maus, Antippen spielt eine Bewegung und einen Ausdruck, Ziehen verschiebt die Figur. Die Stelle merkt sich
  AstrieOS über `astrieMerken()`, das nur für eigene Seiten da ist und nur gültige Reglerwerte annimmt.
- **Regler:** Größe, Position, Verschieben, Blick, Mund zur Musik, Hintergrundfarbe und Hintergrundbild.
- **Vorschaubild** macht das Wallpaper beim ersten Start selbst. Zu sehen ist es ab dem nächsten Laden von AstrieOS.
- **Geht nicht:** Cubism 2 (`.moc`), weil wir die alte Laufzeit nicht mitliefern dürfen. Töne der Bewegungen werden weggelassen.
- **Geprüft** am 17.12.2026 in Firefox und Chromium mit Hiyori, Mao und Wanko aus dem offiziellen SDK. Diese Modelle gehören nicht ins Repo.

### Eigene Wallpaper ohne Wallpaper Engine

Der beste Weg für etwas, das man teilen darf: Wallpaper als Mod-Art in der **Modding Bibliothek**, im selben Format wie Stufe 2.
Dann funktioniert ein selbst gemachtes Web-Wallpaper in AstrieOS und in Wallpaper Engine.

### Braucht das PHP?

Nein. Alles oben läuft im Browser. Der einzige Server-Teil (Titel und Vorschaubild zu einem Workshop-Link) passt in den
vorhandenen Python-Server (`Werkzeuge/Server`) und auf Netlify in eine Function. Netlify führt PHP ohnehin nicht aus.

### Leistung

- Standard 30 FPS, Pause bei Vollbild-Fenster und verstecktem Tab, Standbild in der Qualitätsstufe „Leistung“.
- Jede Bewegung hinter Glasflächen kostet extra, weil die Unschärfe neu berechnet wird (siehe `Hintergrund-tracking.js`).
