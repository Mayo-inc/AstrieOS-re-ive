# Astrie framework

Das **Astrie framework** ist die eigene Engine-Schicht von AstrieOS. Es ist **kein eigener Browser**,
sondern eine Schicht über dem Browser. Sie macht drei Dinge:

1. **Rendern auf der GPU**: Effekte, die sonst das 2D-Canvas und das DOM quälen, laufen über WebGL2.
2. **Messen**: Ob AstrieOS wirklich flüssig ist und schnell lädt, wird gemessen statt geraten.
3. **Mods**: Code von anderen läuft abgeschottet, in **JavaScript, Lua, Java, C# und C++**, einzeln oder als
   ganzes **Modpack**.

Alles ist normales JavaScript ohne Build-Schritt, Framework oder Bundler. Ausnahmen sind die
mitgelieferten Sprach-Laufzeiten (Lua und .NET als WebAssembly). C++-Mods bringen ihr WebAssembly selbst mit.

> Du willst nur eine Mod schreiben? Dann reicht **[MODDING.md](MODDING.md)** (für den TV-Modus: **[MODDING-TV.md](MODDING-TV.md)**).
> Diese Datei ist für alle, die am Framework selbst mitbauen wollen.

---

## Die Teile

| Datei | Was sie macht |
|---|---|
| `../System/Render_kern.js` | Ein gemeinsamer Frame-Takt für alle Animationen (Lesen → Aufgaben → Schreiben). Schläft, wenn nichts zu tun ist. |
| `Main_render.js` | GPU-Ebene (WebGL2): Kiai-Sterne mit Instancing in einem Draw-Call, Blitz und Randglühen als Shader, Visualizer-Balken, osu!-Gameplay (Kreise, Slider, Skins als Textur-Atlas). Einstellung **Display → Web-Render**. Ohne WebGL2 fällt alles still auf „Normale“ zurück. Verwaltet die WebGL-Kontexte (siehe unten). |
| `Szene3d.js` | **3D-Ebene**: `AstrieSzene3d.erstellen(canvas)` → Szene mit Kamera, Licht und Modell-Laden (.glb, .gltf, .obj + .mtl, .stl). Das eigentliche 3D macht Three.js, das erst beim ersten Bedarf lädt (`Res/Lib/three/`, gebaut mit `Werkzeuge/Three/bauen.sh`). Benutzt vom 3D-Viewer im Dateimanager (`../Medien/Modell_viewer.js`). |
| `Messung.js` | Ladezeit (Navigation- und Paint-Timing, Marke `astrie-bereit`), Ziele (FPS, Ruckler, JS-Zeit pro Frame) und Render-Vergleich „Normale“ gegen „Astrie framework“. Die Ziele richten sich nach der gemessenen Bildrate (`bildschirmMessen()`, gedeckelt durch das FPS-Limit): ≥ 95 % davon, Ruckler = Frame länger als 1,5 Bilder, JS ≤ halbes Bild-Budget (höchstens 4 ms). Zu sehen im **Debug-Menü → Leistung**. |
| `Mod_kern.js` | Der Mod-Host im Hauptfenster: installieren (auch Modpacks), Warteschlange beim Start, Abhängigkeiten, Erlaubnisse, Grenzen, Watchdog und die ganze `astrie.*`-API. |
| `Mod_worker.js` | Hier läuft genau **eine** Mod, in einem eigenen Web Worker. Sperrt Netzwerk und Speicher und enthält die Laufzeiten (JS, Lua, Java/TeaVM, C#/.NET, C++/WebAssembly). |
| `Spiel_fenster.js` | **Spielfenster** für Mods mit `spiel` in der mod.json: Fenster, Spielfläche, Pause, Ton, Menüs, Eingaben, Ansicht nach einem Absturz. |
| `Spiel_zeichner.js` | Zeichner der Spiel-Engine (WebGL2). Läuft im Mod-Worker auf einem `OffscreenCanvas`, lädt nur für Spiele. Die Engine selbst ist C#: `Werkzeuge/AstrieDotNet/Astrie.Spiel`. |
| `Avatar.js` | **Avatar** für Mods (`astrie.avatar.*`): ein Live2D-Modell über dem Desktop wie bei VTube Studio – ziehen, Mausrad, eigenes Modell (ZIP, Ordner, Drag & Drop), Face-Tracking per Webcam, Lip-Sync übers Mikrofon. Formate: Cubism 3–5.3, nur `.moc3`, VTube-Studio-Ordner, Cubism 2 mit eigener `live2d.min.js` der Person (nur im Browser gespeichert, nicht im Repo). Enthält eine Anpassung für Cubism Core 6 (Render-Reihenfolge, Blend-Modi/Offscreens von 5.3 angenähert). PixiJS 8 + untitled-pixi-live2d-engine + Cubism Core (`Res/Lib/live2d/`) und MediaPipe (`Res/Lib/mediapipe/`) laden erst bei Bedarf, gebaut mit `Werkzeuge/Live2D/bauen.sh`. Dazu die Modell-Bibliothek (mehrere eigene Modelle, wechseln über das Menü oder `astrie.avatar.wechseln`). |
| `Avatar_einstellungen.js` | Einstellungen **pro Modell** (Zahnrad in der Avatar-Leiste, lädt erst beim ersten Avatar): Physik (Stärke, Wind), Toggles für Ausdrücke/Parameter mit Alt-Tastenkürzeln (übernimmt VTube-Studio-Hotkeys), Tracking-/Lip-Sync-Feinheiten, Bewegung und Aussehen. Gespeichert in den Einstellungen unter `avatarModelle`. |
| `Avatar_untertitel.js` | **Live-Untertitel** für den Avatar: lokale Spracherkennung mit Vosk (`Res/Lib/vosk/`, Deutsch/Englisch, Modelle laden beim ersten Einschalten und bleiben in IndexedDB), als Untertitel oder Sprechblase. Kein Ton und kein Text gehen an Mods. |
| `Mod_desktop.js` | **Desktop-Verknüpfungen** von Mods (`astrie.desktop.*`): Symbole auf dem Desktop (Re-ive! links, Orbit oben mittig), Klick → Ereignis an die Mod. Am Handy zeichnet die Touch-Oberfläche sie stattdessen als Apps. |
| `Mod_fenster.js` | Die Fenster **Mod Loader** (an/aus, Reihenfolge, löschen) und **Modding Bibliothek** (Mods von GitHub/GitLab über das Topic `astrieos-mod`). |
| `MODDING.md` | Anleitung und API für Mod-Autoren. |
| `MODDING-TV.md` | Big Screen: wie der TV-Modus funktioniert und was Mods dort können (Ereignisse `tv`, `controller`, `controller.taste`, `astrie.tv.info()`, Widgets auf der TV-Startseite). |
| `MODDING-TOUCH.md` | Handy: die Touch-Oberfläche mit vier Designs und was Mods dort können (eigene Apps mit Symbol, Widgets, Ereignis `touch`, `astrie.touch.info()`). Gezeichnet von `../Touch/Touch_material.js` (`_modApps`, `_modWidget`). |
| `WALLPAPER-ENGINE.md` | Wallpaper Engine guide: Wallpaper aus Steam benutzen (Videos heute, Web-Wallpaper geplant), warum der Workshop nicht direkt geht, Plan für Entwickler. |
| `../../Res/Laufzeit/` | Lua (wasmoon) und .NET (gebaut mit `Werkzeuge/AstrieDotNet/bauen.sh`). C++ braucht hier nichts. |
| `../../Res/Mods/` | Beispiel-Mods und -Vorlagen für jede Sprache plus `beispiel-modpack`. |

## Wie eine Mod läuft

```
 Hauptfenster (AstrieOS)                                   Web Worker (eine Mod)
┌──────────────────────────────────────┐                ┌───────────────────────────────┐
│ Mod_kern.js                          │                │ Mod_worker.js                 │
│  ├ Warteschlange (_pumpe)            │  start + Code  │  ├ Laufzeit laden (Lua/.NET)  │
│  │   max. 2 gleichzeitig, C# einzeln ├───────────────►│  ├ sperren(): kein fetch,     │
│  │   „braucht“ zuerst                │                │  │   kein IndexedDB, …        │
│  ├ API-Tabelle (astrie.*)            │◄───────────────┤  └ Mod-Code ruft astrie.*     │
│  │   1. Erlaubnis in mod.json?       │    aufruf      │                               │
│  │   2. Schalter in Einstellungen?   │                │                               │
│  │   3. Grenze für ALLE Mods frei?   │    antwort     │                               │
│  │   4. Grenze für DIESE Mod frei?   ├───────────────►│                               │
│  │   5. Eingaben prüfen → ausführen  │                │                               │
│  ├ Ereignisse (kiai, fenster.*, …)   ├───────────────►│  astrie.on(…)                 │
│  └ Watchdog: ping alle 2 s,          │  ping / pong   │                               │
│      6 s keine Antwort → beenden     │◄──────────────►│                               │
└──────────────────────────────────────┘                └───────────────────────────────┘
```

Eine Mod sieht **nie** die Seite, das DOM oder Daten von AstrieOS. Sie bekommt nur, was die API ausdrücklich
herausgibt, und zwar immer als einfache Werte (Text, Zahlen, JSON), nie als Objekte oder HTML.

## Für viele Mods gebaut (Modpacks)

Damit 20 Mods genauso sicher sind wie eine:

- **Grenzen pro Mod und für alle zusammen** (`GLOBAL_LIMITS`): Blitzlicht zum Beispiel höchstens 3-mal pro Sekunde,
  egal wie viele Mods blitzen wollen. Widgets: 3 pro Mod, 12 insgesamt.
- **Start-Warteschlange**: höchstens `START_PARALLEL` (2) Mods starten gleichzeitig, C#-Mods einzeln. So gibt
  es beim Laden von AstrieOS keine Lastspitze.
- **Abhängigkeiten** (`braucht`, `konflikte` in der mod.json): Starten in der richtigen Reihenfolge, Warten,
  wenn etwas fehlt, Anhalten und Neustarten, wenn eine gebrauchte Mod wegfällt. Kreise werden erkannt.
- **Mods reden miteinander** über `astrie.mods.senden(kanal, daten)`, auch über Sprachgrenzen hinweg
  (das Beispiel-Modpack hat einen JS-Zähler und eine Lua-Anzeige).
- **Gemeinsame Dinge sind geordnet**: Setzen mehrere Mods den Hintergrund, zeigt AstrieOS den der letzten.
  Geht sie aus, kommt der vorige zurück. Bei vielen Abstürzen erscheinen höchstens 3 Meldungen pro 10 s.
- **Modpacks** (`modpack.json`): installieren mehrere Mods mit einer Bestätigung und lassen sich zusammen entfernen.

## Rendern: worauf die GPU-Ebene achtet

- **Ein Kontext für alle**: Alle Ebenen (Visualizer, Kiai-Sterne, osu!-Gameplay) zeichnen mit **einem**
  WebGL2-Kontext auf einem unsichtbaren `OffscreenCanvas`. Jedes fertige Bild geht als `ImageBitmap` an das
  sichtbare Canvas der Ebene (Kontext `bitmaprenderer`). Shader gibt es nur einmal, und es gibt kein
  Kontext-Limit. Die Canvases bleiben normale Elemente in ihren Fenstern. Wohin eine Ebene zeichnet, steckt in
  ihrem **Ziel** (`AstrieZielGemeinsam` / `AstrieZielEigen`). Die Ebenen selbst sammeln nur und zeichnen in
  `end()`/`draw()` am Stück, weil der Kontext geteilt ist und jede Ebene ihren GL-Zustand selbst setzt (`_zustand`).
- **Selbsttest**: Nicht jeder Browser reicht das Bild billig weiter. Firefox kopiert es über die CPU zurück
  (gemessen etwa 7 ms für einen Visualizer-Streifen und 17 ms für Vollbild). Die ersten 35 Übergaben werden gemessen.
  Liegt der Median über `UEBERGABE_MAX_MS` (1,5 ms), schaltet AstrieOS auf **„je Canvas ein Kontext“** und merkt sich
  das pro Browser-Version (`localStorage: astrieos.gpu.uebergabe`).
- **Rückfall „je Canvas“**: höchstens `MAX_KONTEXTE` (12, Chrome erlaubt 16), Kontexte entfernter Canvases
  werden sofort freigegeben, darüber hinaus zeichnet ein Canvas in 2D.
- **Kontextverlust** (Treiber-Reset, Speicher voll): Die Ebenen bekommen beim nächsten Zeichnen ein frisches
  Canvas bzw. einen frischen gemeinsamen Kontext. Erst bei 3 Verlusten in 30 s läuft die Sitzung auf „Normale“,
  mit Grund im Debug-Menü.
- **Pro Frame ein frischer Puffer** (Buffer-Orphaning): kein Warten darauf, dass die GPU den letzten Frame
  gelesen hat.
- **Vollbild-Effekte** haben eine Pixeldichte nach Grafikqualität (`effektDpr`: Schön 2, Ausgewogen 1,5,
  Leistung 1). Ein 4K-Bildschirm mit doppelter Pixeldichte müsste sonst 8 Mio. Pixel pro Frame füllen.
- Shader lesen Texturen **außerhalb** von Verzweigungen (Mipmaps sind in Verzweigungen undefiniert).
- **Mehr als 60 Hz**: Der Render-Kern hat keine feste Bildrate. Animationen rechnen deshalb immer mit `delta`
  (Sekunden seit dem letzten Frame), nie „pro Frame“. Ein Abklingen um Faktor `k` pro 60-Hz-Frame wird zu
  `Math.pow(k, delta * 60)`. Pro Frame entsteht kein neuer Müll (Partikel werden an Ort und Stelle aussortiert,
  die Schreib-Listen des Kerns getauscht statt kopiert), denn bei 144 Hz läuft der GC sonst mehr als doppelt so oft.
- **Vollbild-Licht über die Deckkraft**: Blitz und Randglühen (Kiai) sind CSS-Verläufe, deren `opacity` sich ändert,
  in beiden Render-Modi. Die GPU-Ebene zeichnet nur, solange Sterne fliegen.
- **Kein Layout pro Frame**: nie `offsetWidth`/`getBoundingClientRect` nach einem Stil-Schreiben im selben Frame
  (Größen per `ResizeObserver` merken), keine `height`-Animationen für Listen (FLIP mit `translate`).
- **Unsichtbar heißt aus**: Was ausgeblendet bleibt (z. B. der Anmeldebildschirm), bekommt `visibility: hidden`,
  und Videos darin pausieren. `opacity: 0` allein lässt Unschärfe und Videos weiterlaufen.
- **3D-Szenen** haben je einen eigenen Kontext (Three.js braucht ihn für sich). Sie zeichnen nur, wenn sich
  etwas bewegt (Kamera, Animation, Drehen), pausieren bei minimiertem Fenster, richten Pixeldichte,
  Kantenglättung und Schatten nach der Grafikqualität und geben beim Schließen den Kontext sofort zurück.
- Zustand ansehen: **Debug-Menü → Render-Kern → GPU (Astrie framework)**: gemeinsam oder je Canvas,
  Ebenen, 3D-Szenen, Verluste und Grund.

## Mitmachen

**Ja, am Astrie framework kann jeder mitbauen.** Ideen, Bug-Meldungen, Doku und Code sind willkommen.

### Loslegen

```sh
git clone git@github.com:Mayo-inc/AstrieOS-re-ive.git
cd AstrieOS-re-ive
python3 Werkzeuge/Server/astrie_server.py   # oder: docker compose up -d · gebaut wird nichts
# → http://localhost:8080
```

- Der AstrieOS-Server (`Werkzeuge/Server`) macht dasselbe wie Netlify: Header, Mod-Worker-CSP und den Proxy
  für die Downloads der **Modding Bibliothek**. Mit `python3 -m http.server` geht alles außer diesen
  Downloads; Mods laufen dort erst nach einmal Neuladen (den Schutz-Header setzt dann der Service Worker).
  Selbst hosten, HTTPS, Handy: [Werkzeuge/Server/README.md](../../Werkzeuge/Server/README.md).
- Zum Ausprobieren von Mods: **Einstellungen → Modding → Mod installieren**, z. B. mit `Res/Mods/hallo-lua.zip`
  oder `Res/Mods/beispiel-modpack.zip`.
- Leistung messen: **Debug-Menü → Leistung** (Ladezeit und Render-Test).

### Wie der Code geschrieben ist

- **Normales JavaScript**, keine Frameworks, kein Bundler. Jedes Modul ist ein Objekt auf `window`
  (`window.AstrieMods`, `window.AstrieRender` …). Einzige Ausnahme ist Three.js für die 3D-Ebene: fertig
  gebündelt in `Res/Lib/three/`, damit niemand dafür npm braucht.
- **Deutsche Namen** für Variablen, Funktionen und Kommentare (`installieren`, `erlaubnisse`, `_pumpe`).
  Kommentare erklären **warum**, nicht was.
- **Fremde Texte nie als HTML.** Alles, was von Mods, Nutzern oder aus dem Netz kommt, geht über `textContent`,
  niemals über `innerHTML`.
- Eingaben von Mods werden **immer** gekürzt und geprüft (`_text`, `_zahl`, `CSS.supports` …), bevor sie
  irgendwo landen.
- Schwere Dinge (Lua, .NET, Skripte von Fenstern) laden **erst, wenn sie gebraucht werden**.

### Eine neue API-Funktion für Mods

1. In `Mod_kern.js` → `API` eintragen: `run(eintrag, …)`, dazu
   - `erlaubnis`, wenn sie etwas sieht, hört oder liest, was dem Nutzer gehört (neue Erlaubnis: `ERLAUBNISSE`
     plus Schalter in `ui/Einstellungen.html`),
   - `limit: [anzahl, ms]` für die einzelne Mod und, wenn man es sieht oder hört, einen Eintrag in `GLOBAL_LIMITS`.
2. In **allen fünf Sprachen** anbieten:
   - JavaScript: Objekt `astrie` in `Mod_worker.js`
   - Lua: `PRELUDE` in `Mod_worker.js`
   - Java: `Res/Mods/hallo-java/src/main/java/astrie/Astrie.java`
   - C#: `Werkzeuge/AstrieDotNet/Astrie.Sdk/Astrie.cs`, danach `Werkzeuge/AstrieDotNet/bauen.sh` laufen lassen
   - C++: `Res/Mods/hallo-cpp/sdk/astrie.hpp` (nur ein Header; gebaute Mods laufen unverändert weiter)
3. In `MODDING.md` beschreiben. Kann eine Mod damit etwas, das ältere AstrieOS-Versionen nicht können,
   `API_VERSION` erhöhen (Mods schreiben dann `"api": <neu>` in ihre mod.json).

### Eine neue Sprache

In `Mod_worker.js` einen Eintrag in `LAUFZEITEN` mit `vorbereiten()` und `ausfuehren(code, pfad, binaer)` anlegen:

- `vorbereiten()` läuft **vor** `sperren()` und darf die Engine laden, z. B. als WebAssembly aus `Res/Laufzeit/<Sprache>/`
  (mit README und Lizenz der Engine).
- `ausfuehren()` läuft **danach**. Ab hier gibt es kein Netzwerk mehr.
- Im Kern: `SPRACHEN` und `LAUFFAEHIG` ergänzen, Vorlage unter `Res/Mods/hallo-<sprache>/` anlegen.
- Endlosschleifen müssen den Worker blockieren dürfen. Der Watchdog beendet ihn dann, die Sprache braucht
  dafür nichts Eigenes.

### Wie C++ angebunden ist

Eine C++-Mod ist ein eigenständiges `.wasm` ohne JavaScript von Emscripten. `CppLaufzeit()` in `Mod_worker.js` gibt ihr
genau drei Gruppen von Funktionen, mehr sieht sie nicht:

| Import-Modul | Was |
|---|---|
| `astrie` | Die Brücke: `rufen`, `abonnieren`, `fertig`, `timer`, `stoppen`, `log`, `mod`, `datei`. Gegenstelle ist `sdk/astrie.hpp`. |
| `wasi_snapshot_preview1` | Das Wenige, was die Standardbibliothek braucht: Ausgabe (→ Mod-Log), Uhr, Zufall. Dateizugriffe schlagen fehl. |
| `env` | C++-Exceptions nach Emscriptens klassischem Verfahren (`-fexceptions`), nachgebaut nach `libexceptions.js`. |

```
 astrie::toast("Hi")  →  astrie.rufen(id, "toast", "[\"Hi\",\"info\"]")  →  aufruf() → Mod_kern.js
 co_await … läuft weiter  ←  astrie_antwort(id, ok, JSON)  ←  Antwort vom Kern
```

- Texte und JSON gehen als UTF-8 durch den Speicher der Mod: Der Worker holt sich mit `astrie_puffer(n)` einen Puffer, die
  Mod gibt ihn frei. Den Speicher nach jedem Aufruf neu ansehen (`bytes()`), weil er wachsen kann.
- **ABI**: Gebaute Mods liegen bei Nutzern. Neue Funktionen im Modul `astrie` sind in Ordnung; wer bestehende ändert, muss
  `ABI` in `Mod_worker.js` **und** `astrie.hpp` erhöhen. Alte Mods bekommen dann eine verständliche Meldung.
- **Absturz** (`typ: 'absturz'`): Nach einem WebAssembly-Fehler ist der Speicher der Mod unzuverlässig. Der Worker ruft sie
  nicht mehr auf, der Kern beendet sie und startet neu, mit denselben Grenzen wie der Watchdog.
- **Warum nicht `-fwasm-exceptions`?** Das wäre schneller, aber Emscripten (geprüft mit 6.0.13 und 7.0.5) übersetzt
  `try` + `co_await` in einer Schleife damit falsch: Das `catch` wird übersprungen, oder das `.wasm` ist ungültig. Ist das
  einmal behoben, kann `env` schrumpfen.

### Testen, bevor du einen Pull Request schickst

- Automatisch: `python3 Werkzeuge/Test/testen.py` prüft Abschottung, Watchdog, Grenzen, Schalter und die Beispiel-Mods in
  jedem gefundenen Browser (unsichtbar, eigenes Profil). Neue Fälle kommen in `Werkzeuge/Test/mods.js`.
- Alle Beispiel-Mods und `beispiel-modpack.zip` installieren. Sie müssen „Läuft“ zeigen, das Modpack-Widget
  zählt beim Kiai mit.
- Eine Mod mit Endlosschleife (`while (true) {}`) muss nach etwa 6 s beendet werden und darf nach 3 Abstürzen
  nicht mehr starten.
- Einen Erlaubnis-Schalter in den Einstellungen ausschalten: Der Aufruf muss mit einer verständlichen Meldung
  fehlschlagen.
- Wenn du am Rendern etwas änderst: Render-Test im Debug-Menü mit „Normale“ und „Astrie framework“.
- In Firefox **und** einem Chromium-Browser ausprobieren. In der Konsole dürfen keine Fehler stehen.

### Pull Requests

- Klein halten: eine Sache pro PR, mit kurzer Beschreibung, **was** und **warum**.
- Neue Funktionen kommen in den aktuellen Changelog in `changelogs/`.
- Bei Sicherheitsfragen, also allem, was die Abschottung der Mods betrifft, bitte zuerst ein Issue öffnen statt
  eines öffentlichen PRs mit Beispiel-Angriff.

### Wo Hilfe gerade besonders gut passt

- **Laufzeiten teilen**: Jede Lua- und jede C#-Mod lädt ihre Engine im eigenen Worker. Ein einmal
  kompiliertes `WebAssembly.Module` an alle Worker weiterzugeben, würde Start und Speicher bei großen Modpacks
  deutlich verbessern.
- **Modpacks in der Modding Bibliothek**: finden über ein Topic wie `astrieos-modpack` mit `modpack.json`,
  fehlende Abhängigkeiten gleich mit installieren.
- **Modpack exportieren**: die installierten Mods im Mod Loader als `modpack.zip` speichern.
- **Mehr Ereignisse** für Mods: Songwechsel, Beats und Takt (wie beim Orbit-Kern), Sternbild-Wechsel.
- **Messung pro Mod**: Wie viel CPU-Zeit und Speicher braucht jede Mod? Anzeige im Mod Loader.
- **Rendern im Worker**: Der gemeinsame Kontext könnte in einen Worker wandern (`transferControlToOffscreen`).
  Dann blockiert Zeichnen nie die Oberfläche, und Firefox reicht Bilder aus Workern womöglich billiger weiter.
  Zuerst messen.
- **GPU-Zeit messen** mit `EXT_disjoint_timer_query_webgl2`, damit der Render-Test nicht nur JS-Zeit sieht.
- **GPU-Ebene**: weitere Effekte auf WebGL2, später vielleicht WebGPU.
- **3D**: Draco- und KTX2-komprimierte glTF-Modelle (brauchen Decoder als WebAssembly), FBX, eine
  Vorschau als Vorschaubild im Dateimanager, und 3D für Mods (Three.js im Mod-Worker auf einem OffscreenCanvas).

### Lizenz

AstrieOS re-ive und das Astrie framework stehen unter der **MIT-Lizenz** (siehe [`LICENSE`](../../LICENSE)).
Wer einen Beitrag schickt, stellt ihn unter dieselbe Lizenz. Die mitgelieferten Laufzeiten behalten ihre
eigenen Lizenzen (wasmoon: MIT, .NET: MIT, siehe `Res/Laufzeit/*/`; Three.js: MIT, siehe `Res/Lib/three/`; vosk-browser und die
Vosk-Sprachmodelle: Apache 2.0, siehe `Res/Lib/vosk/`).
