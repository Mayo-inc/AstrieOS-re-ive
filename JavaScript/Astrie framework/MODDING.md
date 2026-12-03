# Mods für AstrieOS

Eine Mod ist eine `.zip`-Datei mit einer `mod.json` und dem Code. Installiert wird sie in den
Einstellungen unter **Modding → Mod installieren**. Beispiele (Quelle + fertige .zip):

- `Res/Mods/hallo-lua/` → `Res/Mods/hallo-lua.zip`: Lua, mit eigenem Modul, Speicher, Timer, Untertiteln
- `Res/Mods/hallo-java/` → `Res/Mods/hallo-java.zip`: Java (Gradle-Vorlage mit SDK)
- `Res/Mods/hallo-cs/` → `Res/Mods/hallo-cs.zip`: C# (.NET-Vorlage mit SDK)
- `Res/Mods/hallo-welt/` → `Res/Mods/hallo-welt.zip`: JavaScript

## mod.json

```json
{
    "id": "deinname.meine-mod",
    "name": "Meine Mod",
    "version": "1.0.0",
    "autor": "Dein Name",
    "beschreibung": "Was die Mod macht (wird beim Installieren angezeigt).",
    "sprache": "js",
    "einstieg": "main.js",
    "erlaubnisse": ["audio"],
    "api": 1
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | Eindeutig, nur `a–z 0–9 . _ -`. Gleiche ID = Update. |
| `name` | ja | Anzeigename |
| `sprache` | ja | `lua` (Lua 5.4), `java` (über TeaVM), `cs` (C#, .NET 10), `js` (JavaScript) – siehe unten |
| `einstieg` | ja | Datei, mit der die Mod startet |
| `erlaubnisse` | nein | Siehe unten. Ohne Erlaubnis gibt es nur Log, Toast, Benachrichtigung und Speicher. |
| `api` | nein | API-Version, die die Mod braucht (aktuell 1) |
| `cover` | nein | Bild im Paket, z. B. `cover.png` (16:9, etwa 1280×720). Erscheint in der Modding Bibliothek und im Mod Loader. |

## Veröffentlichen (Modding Bibliothek)

Die **Modding Bibliothek** in AstrieOS findet Mods auf GitHub und GitLab:

1. Öffentliches Repo anlegen, `mod.json` liegt im **obersten Ordner**.
2. Topic `astrieos-mod` setzen (GitHub: Zahnrad neben „About“, GitLab: Settings → General → Topics).
3. Optional Kategorien als weitere Topics: `astrieos-effekte`, `astrieos-sound`, `astrieos-design`,
   `astrieos-werkzeug`, `astrieos-spiel`, `astrieos-osu`, `astrieos-spass`, `astrieos-untertitel`.
4. Optional ein Cover über das Feld `cover` in der mod.json.
5. Ein **Release** mit Tag anlegen (z. B. `v1.0.0`). Nur Mods mit Release lassen sich installieren;
   AstrieOS lädt den Code dieses Tags. Ein neues Release erscheint bei Nutzern als „Update“.

Ohne Release zeigt die Bibliothek die Mod trotzdem an, mit „Quellcode ansehen“, aber ohne Installieren.
Neue Repos tauchen nach ein paar Minuten auf, wenn GitHub/GitLab sie in ihren Suchindex übernommen haben.

## Mod Loader

Im **Mod Loader** (Taskleiste) lassen sich installierte Mods an- und ausschalten, verschieben und löschen.
Die Reihenfolge zählt: Mods weiter oben starten zuerst und bekommen Ereignisse (`kiai`, `fenster.*`, …) zuerst.

## Erlaubnisse

Jede Erlaubnis wird beim Installieren angezeigt und kann in den Einstellungen **für alle Mods**
ausgeschaltet werden.

| Erlaubnis | Schalter in den Einstellungen | Erlaubt |
|---|---|---|
| `blitzlicht` | Flashing lights | `astrie.effekt.blitz` |
| `jumpscare` | Jumpscare | `astrie.effekt.jumpscare` |
| `hintergrund` | Hintergrund erlaubnis | `astrie.hintergrund.setzen` |
| `audio` | Audio erlaubnis | `astrie.audio.abspielen` |
| `dateien` | Datein erlaubnis | `astrie.dateien.*` (nur lesen, ohne 🔐 private Dateien) |
| `untertitel` | Untertitel erlaubnis | `astrie.untertitel.zeigen` |
| `widget` | Widget erlaubnis | `astrie.widget.*` – Karten auf dem lebendigen Desktop (Orbit) |

## API (`astrie`)

Fast alles gibt ein Promise zurück und wirft einen Fehler mit deutscher Meldung, wenn etwas nicht erlaubt ist.

```js
astrie.log('Text'); astrie.warn('…'); astrie.fehler('…');   // erscheint in der Mod-Karte und in der Konsole
astrie.mod                                                   // { id, name, version }
astrie.datei('daten.json')                                   // Textdatei aus dem eigenen Paket (sofort)

astrie.on('start', () => {});                                // Mod ist bereit
astrie.on('stopp', () => {});                                // Mod wird ausgeschaltet (max. 0,4 s Zeit)
astrie.on('kiai', ({ type, style, count, complete }) => {}); // osu! Kiai: type = start | end | fountain
astrie.on('fenster.geoeffnet', ({ id, title }) => {});
astrie.on('fenster.geschlossen', ({ id }) => {});
astrie.on('fenster.fokus', ({ id }) => {});
astrie.on('fenster.minimiert', ({ id }) => {});
astrie.on('inaktiv', ({ inactive }) => {});                  // Tab/Fenster verlassen
astrie.on('hintergrund', ({ type }) => {});
astrie.on('konto', () => {});                                // Konto gewechselt

await astrie.toast('Hallo', 'success');                      // info | success | warning | error – max. 5 / 10 s
await astrie.benachrichtigen('Titel', 'Text');               // max. 3 / 10 s
await astrie.speicher.schreiben('punkte', 42);               // JSON, max. 64 KB pro Wert, 1 MB pro Mod
await astrie.speicher.lesen('punkte');                       // → 42 (oder null)
await astrie.speicher.loeschen('punkte');
await astrie.speicher.schluessel();                          // → ['punkte', …]
await astrie.audio.abspielen('notification-done');           // System-Sound oder Datei aus dem Paket (audio)
await astrie.hintergrund.setzen('bild.png');                 // Bild aus dem Paket, nur solange die Mod läuft (hintergrund)
await astrie.effekt.blitz('#ff0000', 300);                   // 80–1500 ms (blitzlicht)
await astrie.effekt.jumpscare('buh.png', 'schrei.mp3');      // max. 1 / 30 s (jumpscare)
await astrie.untertitel.zeigen('Text', 3000, 'Astrie');      // Sprecher optional, sonst Mod-Name (untertitel)
await astrie.dateien.liste();                                // → [{ id, name, ordner, art, typ, groesse }] (dateien)
await astrie.dateien.lesen(id);                              // Textdateien bis 1 MB (dateien)
await astrie.system.info();                                  // { astrieVersion, apiVersion, sprache, renderModus, erlaubnisse }
await astrie.widget.zeigen({ titel: 'Zähler', zahl: 42 });   // Karte auf dem Desktop, max. 3 pro Mod (widget)
await astrie.widget.entfernen();                             // alle Widgets dieser Mod (oder einen Schlüssel)
astrie.on('widget.knopf', ({ widget, knopf }) => {});        // Klick auf einen Knopf im eigenen Widget
```

## Widgets

Mit der Erlaubnis `widget` legt eine Mod bis zu **drei Karten** auf den lebendigen Desktop von Orbit
(sichtbar, wenn kein Fenster offen ist). Ein Widget ist nur **Inhalt** – AstrieOS zeichnet es im eigenen
Stil, HTML oder CSS der Mod gibt es nicht. Ruf `zeigen` einfach erneut auf, um es zu aktualisieren
(max. 20× pro 10 s). Wird die Mod ausgeschaltet oder stürzt ab, verschwinden ihre Widgets.

```js
await astrie.widget.zeigen({
    titel: 'Besucher-Zähler',            // bis 40 Zeichen (sonst der Mod-Name)
    zahl: 42, einheit: 'Besuche',        // große Zahl – steht auch in der Mods-Liste neben dem Namen
    untertitel: 'Noch 8 bis 50',         // bis 80 Zeichen
    zeilen: [{ text: 'Heute', wert: '3' }], // bis 5 Zeilen
    fortschritt: 0.4,                    // 0–1, Balken
    farbe: '#8fe3a8',                    // Akzentfarbe (CSS-Farbe)
    bild: 'icon.png',                    // kleines Bild aus dem eigenen Paket
    knoepfe: [{ id: 'reset', text: 'Zurücksetzen' }] // bis 3 → astrie.on('widget.knopf', …)
}, 'haupt');                             // Schlüssel, falls die Mod mehrere Widgets hat
```

Gibt `{ orbit: true }` zurück, wenn Orbit gerade aktiv ist. Im klassischen Desktop bleibt das Widget gespeichert
und erscheint, sobald Orbit läuft. Beispiel: `Res/Mods/besucher-zaehler` (auch als .zip).
Java: `Astrie.Widget.zeigen(Map.of("titel", "…", "zahl", 42))`, C#: `Widget.Zeigen(new { titel = "…", zahl = 42 })`.

## Lua

Dieselbe API, nur ohne `await`: In Lua wartet jeder Aufruf von selbst auf das Ergebnis.
Fehler (z. B. fehlende Erlaubnis) fängst du mit `pcall`.

```lua
local texte = require('texte')                 -- lädt texte.lua aus dem Paket (require('ordner.datei') → ordner/datei.lua)

astrie.on('start', function()
  local besuche = (astrie.speicher.lesen('besuche') or 0) + 1
  astrie.speicher.schreiben('besuche', besuche)
  astrie.untertitel.zeigen('Hallo! Besuch Nr. ' .. besuche, 3000, 'Astrie')
  astrie.warten(1000)                          -- 1 s warten, ohne AstrieOS zu blockieren
end)

astrie.on('kiai', function(daten)
  if daten.type == 'start' then
    local ok, fehler = pcall(astrie.audio.abspielen, 'notification-done')
    if not ok then astrie.warn(fehler) end
  end
end)

local id = astrie.alle(5000, function() print('alle 5 s') end)   -- print = astrie.log
astrie.nach(1000, function() astrie.stoppen(id) end)              -- einmalig nach 1 s
```

- Tabellen gehen hin und zurück (`{ a = 1, liste = { 1, 2, 3 } }`), `null` aus AstrieOS wird zu `nil`.
- Nicht vorhanden: `io`, `debug`, `package`, `dofile`, `loadfile`, `string.dump`, `os` bis auf
  `os.time`, `os.clock`, `os.date`, `os.difftime`. `load` nimmt nur Text, keinen Bytecode.
- Die Lua-Engine (wasmoon, ~420 KB) lädt nur, wenn eine Lua-Mod startet, und bleibt danach im Cache.

## Java

Java läuft nicht als JVM im Browser. Beim Bauen übersetzt [TeaVM](https://teavm.org) die Mod zu
JavaScript (`mod.js`), und AstrieOS führt diese Datei in derselben Sandbox aus wie JS- und Lua-Mods.
Die Vorlage `Res/Mods/hallo-java/` enthält alles: Gradle-Projekt, SDK (Paket `astrie`) und eine Beispiel-Mod.

```sh
cp -r Res/Mods/hallo-java meine-mod && cd meine-mod
# mod.json anpassen (id, name, …) und in build.gradle.kts die mainClass
./gradlew modPaket      # braucht ein JDK ab 21; Gradle lädt TeaVM beim ersten Mal selbst
```

Das ergibt `mod.js` (neben `mod.json`) und `build/mod-paket/<name>.zip` zum Installieren.
In der mod.json steht `"sprache": "java"` und `"einstieg": "mod.js"`.

```java
import astrie.Astrie;
import astrie.AstrieFehler;

public class MeineMod {
    public static void main(String[] args) {
        Astrie.on("start", daten -> {
            int besuche = (int) Astrie.Speicher.lesen("besuche").zahl(0) + 1;
            Astrie.Speicher.schreiben("besuche", besuche);
            Astrie.Untertitel.zeigen("Besuch Nr. " + besuche, 3000, "Astrie");
            Astrie.warten(1000);                      // wartet, ohne AstrieOS zu blockieren
        });
        Astrie.on("fenster.geoeffnet", daten -> System.out.println(daten.text("title", "?")));
        Astrie.on("kiai", daten -> {
            try {
                Astrie.Audio.abspielen("notification-done");
            } catch (AstrieFehler fehler) {         // z. B. Erlaubnis fehlt oder ist aus
                Astrie.warn(fehler.getMessage());
            }
        });
        int id = Astrie.alle(5000, () -> Astrie.log("alle 5 s"));
        Astrie.nach(1000, () -> Astrie.stoppen(id));
    }
}
```

- Jeder Aufruf wartet von selbst auf das Ergebnis (wie in Lua). Ereignisse und Timer laufen in eigenen
  Java-Threads, die sich beim Warten abwechseln.
- Antworten und Ereignisdaten sind ein `Wert`: `text("feld", standard)`, `zahl(...)`, `wahr(...)`,
  `feld(...)`, `element(i)`, `laenge()`, `json()`. Ein fehlender Wert ist leer, nicht `null`.
- `Speicher.schreiben` nimmt Text, Zahlen, `boolean`, `null`, `Wert`, Listen, Maps und Arrays.
- `System.out` und `System.err` landen im Mod-Log. Unbehandelte Exceptions in Ereignissen und Timern
  werden mit Klassenname gemeldet, die Mod läuft weiter.
- Es geht, was TeaVM aus der Java-Standardbibliothek kann (Collections, Strings, Math, Lambdas …),
  aber kein Reflection-Laden fremder Klassen, keine Dateien und kein Netzwerk.
- Für die Modding Bibliothek muss die gebaute `mod.js` im Repo liegen (mit committen), denn AstrieOS
  installiert den Code des Release-Tags.

## C#

C#-Mods laufen auf einer echten .NET-10-Laufzeit (WebAssembly), die AstrieOS mitbringt
(`Res/Laufzeit/DotNet`, ~3 MB komprimiert; lädt nur, wenn eine C#-Mod startet). Eine Mod ist nur ihre
gebaute DLL – das SDK (`Astrie.Sdk`, Namespace `AstrieOS`) steckt schon in der Laufzeit.

```sh
cp -r Res/Mods/hallo-cs meine-mod && cd meine-mod
# mod.json anpassen (id, name, einstieg) sowie AssemblyName und ModPaketName im .csproj
dotnet build -c Release     # braucht das .NET 10 SDK
```

Das ergibt `<AssemblyName>.dll` (neben `mod.json`) und `bin/mod-paket/<name>.zip` zum Installieren.
In der mod.json steht `"sprache": "cs"` und `"einstieg": "MeineMod.dll"`. Das Projekt muss
`<OutputType>Exe</OutputType>` haben: AstrieOS ruft `Main` auf (auch Top-Level-Code mit `await`).

```csharp
using AstrieOS;

Astrie.On("start", async daten =>
{
    var besuche = (int)(await Astrie.Speicher.Lesen("besuche")).Zahl(0) + 1;
    await Astrie.Speicher.Schreiben("besuche", besuche);
    await Astrie.Untertitel.Zeigen($"Besuch Nr. {besuche}", 3000, "Astrie");
    await Astrie.Warten(1000);
});
Astrie.On("fenster.geoeffnet", daten => Console.WriteLine(daten["title"].Text("?")));
Astrie.On("kiai", async daten =>
{
    try { await Astrie.Audio.Abspielen("notification-done"); }
    catch (AstrieFehler fehler) { Astrie.Warn(fehler.Message); }   // z. B. Erlaubnis fehlt
});
var id = Astrie.Alle(5000, () => Astrie.Log("alle 5 s"));
Astrie.Nach(1000, () => Astrie.Stoppen(id));
```

- Alle Aufrufe sind `async` (`await Astrie.…`). Es gibt nur einen Thread: niemals `.Wait()` oder
  `.Result` benutzen – das wirft im Browser einen Fehler.
- Antworten und Ereignisdaten sind ein `Wert`: `daten["type"].Text()`, `.Zahl(0)`, `.Wahr()`,
  `liste[2]`, `.Laenge`, `.Elemente()`, `.Json`, `.Als<MeinRecord>()`.
- `Speicher.Schreiben` nimmt alles, was sich als JSON schreiben lässt (auch Records und Listen).
- `Console.WriteLine` / `Console.Error` landen im Mod-Log. Exceptions in Ereignissen und Timern werden
  mit Typ gemeldet, die Mod läuft weiter.
- Enthalten ist: CoreLib, Collections, LINQ, Regex, System.Text.Json, Memory, Threading/Tasks und
  JS-Interop (`JSImport`/`JSHost`, mit denselben Sperren wie JavaScript-Mods). Kein Netzwerk
  (`HttpClient`), keine Dateien. Eigene Bibliotheken: weitere `.dll` mit ins Paket legen.
- Für die Modding Bibliothek muss die gebaute DLL im Repo liegen (mit committen).
- Laufzeit neu bauen (nur für AstrieOS selbst): `Werkzeuge/AstrieDotNet/bauen.sh`.

## Was eine Mod nicht kann

Jede Mod läuft in einem eigenen Worker und sieht weder die Seite noch Daten von AstrieOS.
`fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, `indexedDB`, `caches` und Co. sind gesperrt.
Auf Netlify verbietet zusätzlich ein Content-Security-Policy-Header Netzwerkzugriffe.

Reagiert eine Mod 6 Sekunden lang nicht (z. B. Endlosschleife, auch `while true do end` in Lua
oder `while (true) {}` in Java und C#),
wird sie beendet und neu gestartet.
Nach 3 Abstürzen bleibt sie aus, bis du in der Mod-Karte auf **Neu starten** klickst.

## Grenzen

Paket bis 20 MB und 500 Dateien, Textdateien zusammen bis 2 MB, DLLs (C#) zusammen bis 16 MB.
