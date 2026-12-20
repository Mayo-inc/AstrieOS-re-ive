# Mods für AstrieOS

Eine Mod ist eine `.zip`-Datei mit einer `mod.json` und dem Code. Installiert wird sie in den
Einstellungen unter **Modding → Mod installieren**. Beispiele (Quelle + fertige .zip):

- `Res/Mods/hallo-lua/` → `Res/Mods/hallo-lua.zip`: Lua, mit eigenem Modul, Speicher, Timer, Untertiteln
- `Res/Mods/hallo-java/` → `Res/Mods/hallo-java.zip`: Java (Gradle-Vorlage mit SDK)
- `Res/Mods/hallo-cs/` → `Res/Mods/hallo-cs.zip`: C# (.NET-Vorlage mit SDK)
- `Res/Mods/pong/` → `Res/Mods/pong.zip`: **Spiel** in C# mit der Spiel-Engine (eigenes Fenster, Maus, Tasten, Touch)
- `Res/Mods/hallo-cpp/` → `Res/Mods/hallo-cpp.zip`: C++ (WebAssembly, Vorlage mit SDK)
- `Res/Mods/hallo-welt/` → `Res/Mods/hallo-welt.zip`: JavaScript
- `Res/Mods/beispiel-modpack/` → `Res/Mods/beispiel-modpack.zip`: **Modpack** mit zwei Mods, die miteinander reden
  (Kiai-Zähler in JavaScript, Widget-Anzeige in Lua, die den Zähler braucht)
- `Res/Mods/tv-begleiter/` → `Res/Mods/tv-begleiter.zip`: **Big Screen** – TV-Modus, Controller, Widget auf der TV-Startseite
- `Res/Mods/touch-begleiter/` → `Res/Mods/touch-begleiter.zip`: **Handy** – eigene App mit Symbol, Widget, Touch-Design

Mods für den TV-Modus (Fernseher + Controller): **[MODDING-TV.md](MODDING-TV.md)**.
Mods am Handy (Touch-Oberfläche, App-Symbole, eigene Apps): **[MODDING-TOUCH.md](MODDING-TOUCH.md)**.

Wie das Framework innen aufgebaut ist und wie du mithelfen kannst: [README.md](README.md).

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
    "braucht": { "andere.mod": "1.2.0" },
    "konflikte": ["streit.mod"],
    "api": 4
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | Eindeutig, nur `a–z 0–9 . _ -`. Gleiche ID = Update. |
| `name` | ja | Anzeigename |
| `sprache` | ja | `lua` (Lua 5.4), `java` (über TeaVM), `cs` (C#, .NET 10), `cpp` (C++, WebAssembly), `js` (JavaScript) – siehe unten |
| `einstieg` | ja | Datei, mit der die Mod startet |
| `erlaubnisse` | nein | Siehe unten. Ohne Erlaubnis gibt es nur Log, Toast, Benachrichtigung und Speicher. |
| `api` | nein | API-Version, die die Mod braucht (aktuell 6; `braucht`, `konflikte` und `astrie.mods` gibt es ab 2, `astrie.avatar` und `astrie.desktop` ab 3, `astrie.touch` ab 4, `astrie.wallpaper` ab 5, `spiel` ab 6) |
| `braucht` | nein | Andere Mods, ohne die diese nicht läuft: `{ "id": "Mindestversion" }` (`""` = egal) oder `["id", …]`. Höchstens 16. |
| `konflikte` | nein | Mods, mit denen diese nicht zusammen laufen kann: `["id", …]`. Höchstens 16. |
| `spiel` | nein | Die Mod ist ein Spiel mit eigenem Fenster: `{ "breite": 1000, "hoehe": 600, "flaeche": "handy" }`, siehe „Spiele“. Bisher nur C#. |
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

## Viele Mods & Modpacks

### Abhängigkeiten (`braucht`) und Konflikte (`konflikte`)

- Eine Mod mit `braucht` startet erst, wenn **jede** gebrauchte Mod installiert, eingeschaltet, in der
  passenden Version da ist und **läuft**. Bis dahin steht in der Mod-Karte, worauf sie wartet.
- Stoppt eine gebrauchte Mod (ausgeschaltet, abgestürzt, Update), werden die Mods, die sie brauchen,
  angehalten und starten von selbst wieder, sobald sie zurück ist.
- „Läuft“ heißt: Der Code der anderen Mod wurde ausgeführt. Ihr `astrie.on('start')` beginnt gleichzeitig
  mit deinem. Brauchst du Daten von ihr, frag per Nachricht nach (siehe unten), statt dich auf die
  Reihenfolge zu verlassen.
- Abhängigkeiten im Kreis (A braucht B, B braucht A) starten nie und werden als Fehler angezeigt.
- Bei einem Konflikt läuft nur die Mod, die zuerst läuft bzw. im Mod Loader weiter oben steht.
  Die andere bleibt aus, mit Hinweis.

### Mods untereinander (`astrie.mods`)

Keine Erlaubnis nötig. Nachrichten sind JSON (bis 32 KB), höchstens 30 pro Sekunde und Mod.

```js
await astrie.mods.liste();                         // → [{ id, name, version, laeuft, modpack }]
await astrie.mods.senden('punkte', { wert: 3 });   // an alle Mods mit 'nachricht'-Abo → Anzahl Empfänger
await astrie.mods.senden('punkte', { wert: 3 }, 'andere.mod'); // nur an eine Mod
astrie.on('nachricht', ({ von, kanal, daten }) => {});         // von = ID der sendenden Mod
astrie.on('mod.gestartet', ({ id, name }) => {});
astrie.on('mod.gestoppt', ({ id, name }) => {});
```

Lua: `astrie.mods.senden('punkte', { wert = 3 })`, Java: `Astrie.Mods.senden("punkte", Map.of("wert", 3))`,
C#: `await Mods.Senden("punkte", new { wert = 3 })`,
C++: `co_await astrie::mods::senden("punkte", astrie::objekt({ {"wert", 3} }))`.

Bewährtes Muster für „Daten von einer anderen Mod“: Die Mod mit den Daten schickt jede Änderung auf einem
Kanal (`zaehler`) und antwortet auf eine Frage (`zaehler.frage`) nur der fragenden Mod (`senden(…, von)`).
Neue Mods fragen beim Start einmal nach. So macht es `Res/Mods/beispiel-modpack`.

### Modpacks

Ein Modpack ist eine `.zip` mit einer `modpack.json` im obersten Ordner und den Mods darin, als Ordner
(je mit eigener `mod.json`) oder als eingebettete `.zip`:

```
mein-modpack.zip
├── modpack.json
├── kern/          (mod.json, main.js)
├── anzeige/       (mod.json, main.lua)
└── extra.zip      (eine fertige Mod-Zip geht auch)
```

```json
{
    "id": "deinname.mein-modpack",
    "name": "Mein Modpack",
    "version": "1.0.0",
    "autor": "Dein Name",
    "beschreibung": "Wird beim Installieren angezeigt.",
    "mods": ["kern", "anzeige", "extra.zip"]
}
```

- Installiert wird wie eine Mod (**Modding → Mod installieren**), mit **einer** Bestätigung für alle Mods
  und alle Erlaubnisse (mit Namen, welche Mod was will).
- `mods` gibt die Reihenfolge im Mod Loader vor. Ohne `mods` werden alle Ordner mit `mod.json` genommen.
- Jede Mod bleibt eine eigene Mod (eigener Worker, eigener Speicher, eigene Erlaubnisse) und ist im
  Mod Loader mit „Modpack …“ markiert. In der Mod-Karte gibt es **Ganzes Modpack entfernen**.
- Grenzen: höchstens 30 Mods und 8 GB pro Modpack, jede Mod einzeln wie unten bei „Grenzen“.

### Start

Mods starten über eine Warteschlange: höchstens **zwei gleichzeitig**, C#-Mods (große Laufzeit) einzeln,
gebrauchte Mods zuerst. In der Karte steht danach, wie lange der Start gedauert hat.

### Grenzen für alle Mods zusammen

Neben den Grenzen pro Mod gibt es welche für **alle Mods zusammen**, damit zehn Mods nicht zehnmal so viel
dürfen wie eine:

| Funktion | Alle Mods zusammen |
|---|---|
| `effekt.blitz` | 3 pro Sekunde und 8 pro 10 s (Schutz für lichtempfindliche Menschen) |
| `effekt.jumpscare` | 1 pro 30 s |
| `toast` | 8 pro 10 s |
| `benachrichtigen` | 5 pro 10 s |
| `audio.abspielen` | 16 pro 2 s |
| `hintergrund.setzen` | 3 pro 5 s |
| `untertitel.zeigen` | 12 pro 5 s |
| Widgets | 12 auf dem Desktop (3 pro Mod) |

Ist die gemeinsame Grenze voll, wirft der Aufruf einen Fehler wie bei der Grenze pro Mod. Setzen mehrere
Mods den Hintergrund, ist der der zuletzt setzenden Mod zu sehen; wird sie ausgeschaltet, kommt der der
vorigen Mod zurück.

## Erlaubnisse

Jede Erlaubnis wird beim Installieren angezeigt und kann in den Einstellungen **für alle Mods**
ausgeschaltet werden.

| Erlaubnis | Schalter in den Einstellungen | Erlaubt |
|---|---|---|
| `blitzlicht` | Flashing lights | `astrie.effekt.blitz` |
| `jumpscare` | Jumpscare | `astrie.effekt.jumpscare` |
| `hintergrund` | Hintergrund erlaubnis | `astrie.hintergrund.setzen`, eigene Wallpaper mit `astrie.wallpaper.*` |
| `wallpaper` | Wallpaper erlaubnis | `astrie.wallpaper.liste`, `waehlen`, `naechstes` – Namen der Wallpaper des Nutzers sehen und wechseln. Die Mod bekommt **nie** die Dateien. |
| `audio` | Audio erlaubnis | `astrie.audio.abspielen`, `astrie.klang.*` (Instrumente im Klangkasten) |
| `dateien` | Datein erlaubnis | `astrie.dateien.*` (nur lesen, ohne 🔐 private Dateien) |
| `untertitel` | Untertitel erlaubnis | `astrie.untertitel.zeigen` |
| `widget` | Widget erlaubnis | `astrie.widget.*` – Karten auf dem lebendigen Desktop (Orbit), der TV-Startseite und am Handy |
| `controller` | Controller erlaubnis | Ereignis `controller.taste` – jeder Tastendruck am Controller ([MODDING-TV.md](MODDING-TV.md)) |
| `avatar` | Avatar erlaubnis | `astrie.avatar.*` – ein Live2D-Modell über dem Desktop (siehe „Avatar“) |
| `kamera` | Kamera erlaubnis | `astrie.avatar.tracking(true)` – Face-Tracking über die Webcam. Die Mod bekommt **nie** Kamerabilder. |
| `mikrofon` | Mikrofon erlaubnis | `astrie.avatar.mikrofon(true)` – Lip-Sync: die Lautstärke bewegt den Mund; `astrie.avatar.untertitel(true)` – Live-Untertitel (Spracherkennung nur auf dem Gerät). Die Mod bekommt **nie** Ton oder erkannten Text. |
| `spiel` | Spiele erlaubnis | Eigenes Spielfenster (siehe „Spiele“). Tasten und Finger sieht die Mod nur dort und nur, solange es aktiv ist. |
| `desktop` | Desktop erlaubnis | `astrie.desktop.*` – Verknüpfungen (Symbole) auf dem Desktop, am Handy eigene Apps ([MODDING-TOUCH.md](MODDING-TOUCH.md)) |

## API (`astrie`)

Fast alles gibt ein Promise zurück und wirft einen Fehler mit deutscher Meldung, wenn etwas nicht erlaubt ist.

```js
astrie.log('Text'); astrie.warn('…'); astrie.fehler('…');   // erscheint in der Mod-Karte und in der Konsole
astrie.mod                                                   // { id, name, version }
astrie.datei('daten.json')                                   // Textdatei aus dem eigenen Paket (sofort)

astrie.on('start', () => {});                                // Mod ist bereit
astrie.on('stopp', () => {});                                // Mod wird ausgeschaltet (max. 0,4 s Zeit)
astrie.on('kiai', ({ type, style, count, complete }) => {}); // osu! Kiai: type = start | end | fountain
astrie.on('titel', ({ titel, kuenstler, beatmap }) => {});   // Mediaplayer spielt einen neuen Titel (beatmap = osu!-Map)
astrie.on('erfolg', ({ name, beschreibung }) => {});         // ein Erfolg wurde freigeschaltet
astrie.on('geschuettelt', ({ staerke }) => {});              // Handy geschüttelt (ab ~22, kräftig ab ~32)
astrie.on('tastenkuerzel', ({ kombi }) => {});               // eigenes Tastenkürzel gedrückt, siehe astrie.tastenkuerzel
astrie.on('fenster.geoeffnet', ({ id, title }) => {});
astrie.on('fenster.geschlossen', ({ id }) => {});
astrie.on('fenster.fokus', ({ id }) => {});
astrie.on('fenster.minimiert', ({ id }) => {});
astrie.on('inaktiv', ({ inactive }) => {});                  // Tab/Fenster verlassen
astrie.on('hintergrund', ({ type }) => {});
astrie.on('konto', () => {});                                // Konto gewechselt
astrie.on('tv', ({ aktiv }) => {});                          // TV-Modus an/aus – siehe MODDING-TV.md
astrie.on('controller', ({ ereignis, name, art }) => {});    // Controller verbunden/getrennt
astrie.on('controller.taste', ({ taste }) => {});            // jede Taste (controller)
astrie.on('touch', ({ aktiv, design }) => {});               // Touch-Oberfläche an/aus oder Design gewechselt – siehe MODDING-TOUCH.md

await astrie.toast('Hallo', 'success');                      // info | success | warning | error – max. 5 / 10 s
await astrie.benachrichtigen('Titel', 'Text');               // max. 3 / 10 s
await astrie.speicher.schreiben('punkte', 42);               // JSON, max. 64 KB pro Wert, 1 MB pro Mod
await astrie.speicher.lesen('punkte');                       // → 42 (oder null)
await astrie.speicher.loeschen('punkte');
await astrie.speicher.schluessel();                          // → ['punkte', …]
await astrie.audio.abspielen('notification-done');           // System-Sound oder Datei aus dem Paket (audio)
await astrie.hintergrund.setzen('bild.png');                 // Bild aus dem Paket, nur solange die Mod läuft (hintergrund)
await astrie.wallpaper.setzen('planet', { tempo: 60 });       // lebendiger Hintergrund aus dem Paket – siehe „Wallpaper“ (hintergrund)
await astrie.wallpaper.naechstes();                          // nächstes Wallpaper des Nutzers (wallpaper)
astrie.on('wallpaper', ({ art, name, eigenes }) => {});      // der Hintergrund hat gewechselt
await astrie.effekt.blitz('#ff0000', 300);                   // 80–1500 ms (blitzlicht)
await astrie.effekt.jumpscare('buh.png', 'schrei.mp3');      // max. 1 / 30 s (jumpscare)
await astrie.untertitel.zeigen('Text', 3000, 'Astrie');      // Sprecher optional, sonst Mod-Name (untertitel)
await astrie.dateien.liste();                                // → [{ id, name, ordner, art, typ, groesse }] (dateien)
await astrie.dateien.lesen(id);                              // Textdateien bis 1 MB (dateien)
await astrie.system.info();                                  // { astrieVersion, apiVersion, mods, sprache, renderModus, desktop, touch,
                                                             //   lautstaerke, uhrzeit: '22:00', datum: '2026-12-07', wochentag: 0–6, erlaubnisse }
await astrie.tastenkuerzel('Alt+K');                         // nur mit Alt (auch Strg/Umschalt dazu), A–Z/0–9, max. 4 pro Mod; null = alle weg
await astrie.geraet.vibrieren([60, 90, 60]);                 // Handy: ms oder Muster an/aus/an …, max. 8 Teile à 1 s
await astrie.tv.info();                                      // { aktiv, groesse, skala, ansicht, controller, art }
await astrie.touch.info();                                   // { aktiv, design, designName, modus, appOffen, geteilt, hochkant } (API 4)
await astrie.mods.liste();                                   // andere Mods – siehe „Viele Mods & Modpacks“
await astrie.mods.senden('kanal', { … }, 'ziel.mod');        // Nachricht an andere Mods (Ziel optional)
astrie.on('nachricht', ({ von, kanal, daten }) => {});       // Nachricht von einer anderen Mod
astrie.on('mod.gestartet', ({ id, name }) => {});            // eine andere Mod läuft jetzt (auch 'mod.gestoppt')
await astrie.klang.instrument({ id: 'synth', name: 'Synth', datei: 'synth.wav' }); // Instrument im Klangkasten (audio) – siehe „Klangkasten“
await astrie.klang.entfernen('synth');                       // ohne id: alle Instrumente dieser Mod
await astrie.widget.zeigen({ titel: 'Zähler', zahl: 42 });   // Karte auf dem Desktop, max. 3 pro Mod (widget)
await astrie.widget.entfernen();                             // alle Widgets dieser Mod (oder einen Schlüssel)
astrie.on('widget.knopf', ({ widget, knopf }) => {});        // Klick auf einen Knopf im eigenen Widget
await astrie.avatar.laden('modell/figur.model3.json');       // Live2D-Avatar – siehe „Avatar“ (avatar)
await astrie.desktop.verknuepfung({ id: 'start', name: 'Meine Mod', bild: 'icon.png' }); // Symbol auf dem Desktop (desktop)
astrie.on('desktop.verknuepfung', ({ id }) => {});           // Klick auf ein eigenes Symbol
```

## Mod-Werkstatt

Mods ohne Code: In der App **Mod-Werkstatt** steckt man „Wenn … dann …“-Blöcke zusammen
(Auslöser wie Kiai-Time, Titelwechsel, Erfolg, Uhrzeit, Tastenkürzel, Schütteln; Bedingungen wie Lautstärke
und Design; Aktionen wie Blitz, Widget, Untertitel, Ton, Vibrieren, Avatar). Daraus wird eine normale **Lua-Mod**
(`main.lua`, API 4) mit der ID `werkstatt.<name>`. „Testen“ installiert sie als `werkstatt.<name>-test`, solange die
Werkstatt offen ist. Das Paket enthält zusätzlich `werkstatt.json` (die Blöcke), damit es sich in der Werkstatt
wieder öffnen lässt. „Als Code öffnen“ zeigt das Lua – ein guter Startpunkt für eine eigene Mod.
Die Blöcke und die Übersetzung nach Lua stehen in `JavaScript/Apps/Modwerkstatt_bloecke.js`.

Java: `Astrie.tastenkuerzel("Alt+K")`, `Astrie.Geraet.vibrieren(60, 90, 60)`. C#: `Astrie.Tastenkuerzel("Alt+K")`, `Astrie.Geraet.Vibrieren(60, 90, 60)`.
C++: `astrie::tastenkuerzel("Alt+K")`, `astrie::geraet::vibrieren(astrie::liste({60, 90, 60}))`.

## Wallpaper

Ab **API 5** zeigt eine Mod lebendige Hintergründe, so wie sie auch aus Wallpaper Engine importiert werden ([WALLPAPER-ENGINE.md](WALLPAPER-ENGINE.md)).
Alles gilt nur, solange die Mod läuft. Danach kommt der vorige Hintergrund zurück.

**Eigenes Wallpaper** (Erlaubnis `hintergrund`): ein Ordner im Paket mit `project.json`.

```
meine-mod.zip
├── mod.json
├── main.js
└── planet/
    ├── project.json     { "title": "Planet", "type": "web", "file": "index.html", "preview": "vorschau.png", "general": { "properties": { … } } }
    ├── index.html
    └── vorschau.png     Farben, Login und schwache Geräte zeigen dieses Bild
```

```js
const w = await astrie.wallpaper.setzen('planet', { tempo: 60 });  // → { name, art: 'web' | 'szene' | 'video' | 'bild' }, auch eine einzelne .webm/.mp4
await astrie.wallpaper.regler({ tempo: 90, farbe: '#ff8ec7' });    // Regler aus der project.json, max. 40 / 2 s, → wie viele passten
await astrie.wallpaper.einstellungen();                            // Zahnrad-Fenster für den Nutzer öffnen
await astrie.wallpaper.entfernen();
await astrie.wallpaper.info();                                     // { art, name, eigenes, live, pausiert, fps }
```

Regler mit `"condition": "art.value == 'name'"` erscheinen nur, wenn die Bedingung stimmt (`==`, `!=`, `<`, `>`, `&&`, `||`, `!`, Klammern).
`"type": "group"` macht eine Überschrift. Ab drei Überschriften werden daraus Tabs.
`"type": "file"` lässt den Nutzer eine eigene Datei wählen, mit `"fileType"`: `"font"` (TTF, OTF, WOFF), `"video"` oder ohne Angabe ein Bild. Der Wert
ist ihr Pfad (leer = keine), laden mit `fetch('file:///' + wert)`. Die Datei bleibt im Browser des Nutzers, die Mod sieht sie nie.

Was der Nutzer im Zahnrad-Fenster einstellt, merkt sich AstrieOS, und es gewinnt beim nächsten Start gegen die Werte aus `setzen`. Werte aus
`regler` gelten nur bis zum nächsten Start. Erlaubt sind Web-Wallpaper ohne Internet, Szenen und Videos. Nimm nur Wallpaper, die du selbst
gemacht hast oder weitergeben darfst.

**Galerie des Nutzers** (Erlaubnis `wallpaper`):

```js
await astrie.wallpaper.liste();          // → [{ id, name, art, aktiv }]
await astrie.wallpaper.waehlen(id);      // → { id, name }
await astrie.wallpaper.naechstes(true);  // true = zufällig, zusammen mit waehlen max. 4 / 10 s je Befehl
```

**Takt, Kiai und Farben im Wallpaper:** Neben der API von Wallpaper Engine gibt es in Web-Wallpapern `window.astrieWallpaper`. In Wallpaper Engine
fehlt es, darum mit `?.` aufrufen.

```js
window.astrieWallpaper?.on('takt', t => {});    // bei jedem Schlag: { spielt, bpm, beat, laenge, seit, erster, kiai, genau }
window.astrieWallpaper?.on('kiai', k => {});    // { art: 'start' | 'ende' | 'fontaene', an }
window.astrieWallpaper?.on('farben', f => {});  // Material You: { an, farbe, akzent, hell, dunkel } als #rrggbb, sofort und bei Änderung
```

```js
window.astrieWallpaper?.on('bild', b => {});    // { art: 'beatmap' | 'cover' | '', bild: Blob | null } – Bild zum laufenden Lied, höchstens 1600 px
```

Wer `bild` benutzt, zeigt den Beatmap-Hintergrund selbst. Das osu!-Extra „Wallpaper-Override“ legt sich dann nicht darüber.

`laenge` ist die Schlaglänge in ms, `seit` wie viele ms der Schlag schon her ist, `erster` der erste Schlag im Takt. `genau` ist wahr, wenn eine
osu!-Beatmap läuft. Sonst ist der Takt aus dem Bass geschätzt. Bei Pause kommt einmal `spielt: false`.

In C# heißen die Befehle `Astrie.Wallpaper.Setzen`, `Entfernen`, `Regler`, `Einstellungen`, `Info`, `Liste`, `Waehlen` und `Naechstes`:

```csharp
var w = await Astrie.Wallpaper.Setzen("planet", new { tempo = 60 });
Astrie.Log(w["name"].Text("?"), w["art"].Text("?"));
await Astrie.Wallpaper.Regler(new { tempo = 90, farbe = "#ff8ec7" });
Astrie.On("wallpaper", daten => Astrie.Log($"Jetzt: {daten["name"].Text("?")}"));
```

Ältere C#-Vorlagen brauchen dafür die neue `lib/Astrie.Sdk.dll` aus `Res/Mods/hallo-cs/lib`.

## Klangkasten

Mit der Erlaubnis `audio` kann eine Mod dem Klangkasten eigene Instrumente geben. Jedes wird eine Spur im
Raster (und ein Pad am Handy) und klingt auch in „Speichern als …“ mit. Höchstens 4 pro Mod, 8 für alle Mods
zusammen; stoppt die Mod, verschwinden ihre Instrumente wieder.

```js
// Ton-Datei aus dem eigenen Paket (wav/ogg/mp3, kurz halten)
await astrie.klang.instrument({ id: 'glocke', name: 'Glocke', farbe: '#9fb4ff', datei: 'klang/glocke.wav' });

// oder ein kleiner Synthesizer – ganz ohne Datei
await astrie.klang.instrument({
    id: 'saege', name: 'Säge-Synth', farbe: '#ffb86b',
    welle: { form: 'saege', frequenz: 220, bis: 110, dauer: 0.3, rauschen: 0 }
    // form: sinus | rechteck | saege | dreieck · frequenz/bis: 20–4000 Hz · dauer: 0,02–2 s · rauschen: 0–1
});
```

Lua: `astrie.klang.instrument({ id = 'saege', name = 'Säge', welle = { form = 'saege', frequenz = 220 } })`,
Java: `Astrie.Klang.instrument(Map.of(...))`, C#: `await Astrie.Klang.Instrument(new { ... })`,
C++: `co_await astrie::klang::instrument(astrie::objekt({ ... }))`.

## Widgets

Mit der Erlaubnis `widget` legt eine Mod bis zu **drei Karten** auf den lebendigen Desktop von Orbit
(sichtbar, wenn kein Fenster offen ist), im TV-Modus in die Reihe „Von deinen Mods“ auf der Startseite und am Handy
unter „Von deinen Mods“ (App-Liste, bei Sticker auf der Startseite, siehe [MODDING-TOUCH.md](MODDING-TOUCH.md)). Ein Widget ist nur **Inhalt** – AstrieOS zeichnet es im eigenen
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
Java: `Astrie.Widget.zeigen(Map.of("titel", "…", "zahl", 42))`, C#: `Widget.Zeigen(new { titel = "…", zahl = 42 })`,
C++: `astrie::widget::zeigen(astrie::objekt({ {"titel", "…"}, {"zahl", 42} }))`.

## Avatar (Live2D, wie VTube Studio)

Mit der Erlaubnis `avatar` zeigt eine Mod ein **Live2D-Modell** über dem Desktop.
Es gibt **einen** Avatar; er gehört der Mod, die ihn zuerst lädt, bis sie ihn entfernt oder stoppt.
AstrieOS zeichnet ihn selbst (PixiJS 8 + untitled-pixi-live2d-engine + Live2D Cubism Core 6, lädt erst beim ersten Avatar).

**Formate** (für Modelle aus dem Mod-Paket und für eigene Modelle der Person):

| Was | Geht |
|---|---|
| Cubism 3.0 – 5.2 (`.model3.json` + `.moc3`) | ja |
| Cubism 5.3 (moc3 v6, Cubism Editor 5.3) | ja – die neuen Blend-Modi und Offscreen-Effekte werden angenähert, reine Ausschneide-Effekte ausgeblendet |
| nur `.moc3` ohne `.model3.json` | ja – Texturen, Physik, Pose, Ausdrücke und Bewegungen werden aus dem Ordner zusammengesucht |
| VTube-Studio-Ordner (`.vtube.json`) | ja – nimmt das Modell, auf das `.vtube.json` zeigt |
| Cubism 2 (`.model.json` + `.moc`, auch nur `.moc`) | nur mit der Cubism-2-Laufzeit `live2d.min.js`: AstrieOS darf sie nicht mitliefern (proprietär, seit 2019 nicht mehr verteilt). Wer sie hat, wählt sie in der Avatar-Leiste (Modell → „Cubism-2-Laufzeit hinzufügen…“, bleibt nur im Browser). Legt jemand ein Cubism-2-Modell ab, bietet AstrieOS das direkt an. |
| ZIP, Ordner, lose Dateien, Drag & Drop | ja (eigene Modelle über die Avatar-Leiste) |

Pfade werden tolerant aufgelöst: Groß-/Kleinschreibung, `\` statt `/`, `%20`, BOM in JSON, japanische Dateinamen
(auch Shift-JIS-ZIPs aus Windows). Fehlen Pflichtdateien (`.moc3`, Texturen), sagt die Meldung, welche.

Was die Person ohne Mod-Code kann: das Modell **ziehen**, mit dem **Mausrad** vergrößern, über die kleine Leiste
**eigene Modelle** hinzufügen und zwischen ihnen wechseln (Bibliothek im Modell-Menü; ein eigenes gewinnt immer gegen
das der Mod), **ausblenden**, mit der Erlaubnis `kamera` das **Face-Tracking** und mit `mikrofon` Lip-Sync und
**Live-Untertitel** einschalten. Ohne Tracking folgt der Blick der Maus.

Über das Zahnrad in der Leiste stellt die Person **jedes Modell einzeln** ein (gespeichert pro Modell):

| Reiter | Was |
|---|---|
| Physik | an/aus, Stärke (0–200 %), Wind |
| Toggles | Ausdrücke oder einzelne Parameter an-/ausschalten, mehrere gleichzeitig, mit Tastenkürzel (Alt+…). Hotkeys aus `.vtube.json` werden beim ersten Laden übernommen. |
| Tracking | Stärke von Kopf, Augen und Mund, Glättung, Spiegeln; Lip-Sync-Schwelle und -Verstärkung |
| Aussehen | Spiegeln, Drehung, Deckkraft; Idle-Bewegung, Atmen, Blinzeln; Parameter dauerhaft festlegen |
| Untertitel | Sprache (Deutsch/Englisch), als Untertitel unten oder als Sprechblase, Name vor dem Text |

Was eine Mod per `avatar.parameter()` setzt, gewinnt gegen die festgelegten Parameter.
Position und Größe merkt sich AstrieOS. Durchsichtige Stellen lassen Klicks zu den Fenstern dahinter durch.
Am Handy (Touch-Oberfläche): **antippen** löst `avatar.klick` aus und zeigt die Leiste, mit einem Finger **ziehen**,
mit **zwei Fingern** die Größe ändern. Ein Finger, der neben dem Modell landet, geht an die Startseite/App darunter.

```js
const info = await astrie.avatar.laden('modell/figur.model3.json'); // .model3.json/.model.json/.moc3/.moc; null = Modell der Person
// info: { geladen, quelle: 'mod' | 'eigenes' | 'keins', name, cubism: '2' | '3.0' … '5.3', erzeugt,
//         bewegungen: { Idle: 9, TapBody: 1 }, ausdruecke: ['f01', …], bereiche: ['Body', …],
//         parameter: ['ParamAngleX', …], sichtbar, tracking, mikrofon }
await astrie.avatar.bewegung('TapBody');           // Bewegung aus einer Gruppe (Index optional, sonst zufällig)
await astrie.avatar.ausdruck('f01');               // Ausdruck; null = zurücksetzen
await astrie.avatar.parameter({ ParamCheek: 1 }, 2000); // Parameter festhalten (ms; 0 = bis null), max. 60/s
await astrie.avatar.sprechen(1500);                // Mund bewegt sich wie beim Sprechen (passt zu Untertiteln)
await astrie.avatar.schauen(-0.7, 0.1, 1800);      // kurz in eine Richtung schauen (x/y −1…1)
await astrie.avatar.position({ x: 0.7, y: 0.4, groesse: 0.5 }); // linke obere Ecke + Höhe als Anteil des Bildschirms
await astrie.avatar.zeigen(false);                 // aus-/einblenden ohne neu zu laden
await astrie.avatar.tracking(true);                // Webcam-Tracking an (Erlaubnis „kamera“)
await astrie.avatar.mikrofon(true);                // Lip-Sync übers Mikrofon an (Erlaubnis „mikrofon“)
await astrie.avatar.untertitel(true);              // Live-Untertitel an (Erlaubnis „mikrofon“)
await astrie.avatar.modelle();                     // eigene Modelle der Person: [{ name, cubism, aktiv }]
await astrie.avatar.wechseln('naechstes');         // Name, null = Modell der Mod, 'naechstes' / 'vorheriges'
await astrie.avatar.toggle('Brille');              // Toggle der Person schalten (true/false, ohne = umschalten)
await astrie.avatar.info();
await astrie.avatar.entfernen();

astrie.on('avatar.klick', ({ bereich }) => {});    // Klick aufs Modell; bereich = HitArea-Name oder 'koerper'
astrie.on('avatar.tracking', ({ aktiv }) => {});   // Kamera an/aus (auch über die Leiste)
astrie.on('avatar.mikrofon', ({ aktiv }) => {});   // Mikrofon an/aus (auch über die Leiste)
astrie.on('avatar.untertitel', ({ aktiv }) => {}); // Live-Untertitel an/aus (auch über die Leiste)
astrie.on('avatar.toggle', ({ name, an }) => {});  // ein Toggle wurde geschaltet
astrie.on('avatar.sichtbar', ({ sichtbar }) => {}); // über die Leiste ausgeblendet
astrie.on('avatar.modell', ({ quelle, name, von }) => {}); // Modell gewechselt: 'eigenes' oder 'mod' (dann neu laden);
                                                   // von = 'person' | 'mod'
```

- **Face-Tracking** (MediaPipe Face Landmarker, ~19 MB, lädt erst beim Einschalten): Kopfwinkel, Augen, Blick,
  Brauen und Mund gehen auf die Standard-Parameter (`ParamAngleX/Y/Z`, `ParamEyeLOpen`, `ParamMouthOpenY`, …).
  Gespiegelt wie ein Spiegel. Die erste Sekunde gilt als Ruhehaltung; der Knopf „Kalibrieren“ setzt sie neu.
  Kamerabilder verlassen das Fenster nicht – auch die Mod bekommt nur `avatar.tracking` ({ aktiv }).
- **Lip-Sync**: Web Audio misst die Lautstärke; der Rauschboden passt sich von selbst an (Lüfter halten den Mund
  nicht offen). Der Mund geht auf die Parameter der Gruppe `LipSync` in der `.model3.json` (sonst `ParamMouthOpenY`).
  Kamera, Mikrofon und `sprechen()` lassen sich kombinieren – der größte Wert gewinnt.
- **Live-Untertitel** (Vosk, kleine Sprachmodelle für Deutsch/Englisch, je ~45 MB, laden beim ersten Einschalten
  und bleiben danach im Browser): Was die Person sagt, erscheint Wort für Wort als Untertitel oder Sprechblase.
  Läuft komplett auf dem Gerät; die Mod bekommt nur `avatar.untertitel` ({ aktiv }). Ist Lip-Sync aus, bewegt der
  erkannte Text den Mund.
- Teile eines Modells (`*.model3.json`, `*.motion3.json`, `*.physics3.json`, Cubism-2-JSON, `.vtube.json`, …) zählen **nicht** zu den 2 MB Text
  und gehen nicht in den Worker; `.moc3` und Texturen sind normale Dateien im Paket.
- Achte auf die Lizenz des Modells, bevor du es in eine Mod packst. Ohne Modell im Paket (`laden(null)`) sieht die
  Person einen Hinweis „Modell wählen“.
- Wird die Mod ausgeschaltet oder stürzt ab, verschwindet der Avatar, und die Kamera geht aus.

C#: `await Avatar.Laden("modell/figur.model3.json")`, `Avatar.Bewegung("TapBody")`,
`Avatar.Parameter(new Dictionary<string, double?> { ["ParamCheek"] = 1 }, 2000)`, `Avatar.Tracking(true)`, `Avatar.Mikrofon(true)`,
`Avatar.Untertitel(true)`, `Avatar.Modelle()`, `Avatar.Wechseln("naechstes")`, `Avatar.Toggle("Brille")`.
Java: `Astrie.Avatar.laden(…)`, `Astrie.Avatar.bewegung("TapBody")`, `Astrie.Avatar.wechseln("naechstes")`.
Lua: `astrie.avatar.laden(…)`, `astrie.avatar.wechseln('naechstes')`.
C++: `co_await astrie::avatar::laden("modell/figur.model3.json")`, `astrie::avatar::parameter(astrie::objekt({ {"ParamCheek", 1} }), 2000)`.

## Desktop-Verknüpfungen

Mit der Erlaubnis `desktop` legt eine Mod bis zu **vier Symbole** auf den Desktop (alle Mods zusammen höchstens 16):
im klassischen Re-ive!-Desktop links unter der Topbar, in Orbit oben in der Mitte. Am Handy wird jede Verknüpfung
eine **App** mit Symbol (App-Liste, Suche, bei Sticker als Kachel), siehe [MODDING-TOUCH.md](MODDING-TOUCH.md). Ein Klick schickt der Mod das
Ereignis `desktop.verknuepfung` – was passiert, entscheidet die Mod (z. B. Avatar ein-/ausblenden). Wie Widgets
gibt es Verknüpfungen nur, solange die Mod läuft; gleiche `id` = aktualisieren.

```js
await astrie.desktop.verknuepfung({
    id: 'avatar',                     // 1–24 Zeichen aus a–z 0–9 . _ -
    name: 'Avatar',                   // bis 32 Zeichen (sonst der Mod-Name)
    bild: 'assets/avatar.svg',        // Bild aus dem Paket (sonst das Cover der Mod oder der Anfangsbuchstabe)
    beschreibung: 'Avatar ausblenden',// Tooltip, bis 120 Zeichen
    farbe: '#6a4fd8'                  // Hintergrund des Symbols (optional)
});
astrie.on('desktop.verknuepfung', ({ id }) => {});
await astrie.desktop.entfernen('avatar');   // ohne id: alle Symbole dieser Mod
```

C#: `Desktop.Verknuepfung("avatar", "Avatar", "assets/avatar.svg")`, Java: `Astrie.Desktop.verknuepfung("avatar", "Avatar", "assets/avatar.svg")`,
C++: `astrie::desktop::verknuepfung(astrie::objekt({ {"id", "avatar"}, {"name", "Avatar"}, {"bild", "assets/avatar.svg"} }))`.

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

## Spiele

Mit der Spiel-Engine `Astrie.Spiel` bekommt eine C#-Mod ein eigenes Fenster. Vorlage und Beispiel: `Res/Mods/pong/`.
Ein Spiel **startet erst, wenn man es öffnet** (Symbol auf dem Desktop, am Handy in der App-Liste, oder „Spielen“ in der
Mod-Karte), und endet mit dem Fenster. Das Symbol legt AstrieOS selbst an, mit `cover` als Bild.

```json
"sprache": "cs",
"erlaubnisse": ["spiel", "audio"],
"spiel": { "breite": 1000, "hoehe": 600, "flaeche": "handy" },
"api": 6
```

`breite` × `hoehe` sind die Spiel-Einheiten. `flaeche` sagt, was bei anderen Fenstergrößen passiert:

| `flaeche` | Wirkung |
|---|---|
| `fest` (Standard) | Immer dieselben Einheiten, das Bild wird mit schwarzem Rand eingepasst. |
| `handy` | Am PC wie `fest`, am Handy füllt das Spiel den Bildschirm (Einheiten = CSS-Pixel). |
| `frei` | Füllt immer das Fenster. `Breite` und `Hoehe` ändern sich, dann kommt `GroesseGeaendert()`. |

```csharp
using System.Numerics;
using AstrieOS.Spiele;

Spielfenster.Starten(new MeinSpiel());

class MeinSpiel : Spiel
{
    Vector2 _ort = new(100, 100);

    public override void Start() => MenueZeigen(new Menue("Mein Spiel").Knopf("Los!", () => { }));

    public override void Update(float dt)          // dt = Sekunden seit dem letzten Bild
    {
        if (MenueOffen) return;
        _ort += Eingabe.Richtung * 300 * dt;       // Pfeiltasten oder WASD
        foreach (var f in Eingabe.Finger) _ort = f.Position;
    }

    public override void Zeichnen(Stift s)         // später Gezeichnetes liegt oben
    {
        s.Hintergrund = new Farbe(20, 16, 32);
        s.Kreis(_ort, 20, new Farbe(226, 183, 255));
        s.Text("Hallo!", new Vector2(Breite / 2, 40), 32, Farbe.Weiss);
    }
}
```

- **Zeichnen**: `Rechteck`, `Kreis` (beide auch nur als Linie mit `rand`), `Text`, `Bild`. Eigene Bilder bisher aus Pixeln:
  `Plattform.BildErstellen(breite, hoehe, rgba)`.
- **Eingabe**: `Finger` (mehrere, mit `Phase` Beginn/Gehalten/Ende; die gedrückte Maus zählt als Finger), `Maus`,
  `Gehalten("KeyA")`, `GeradeGedrueckt("Space")`. Namen wie `KeyboardEvent.code`. Esc ist immer Pause.
- **Menüs** beschreibst du nur, AstrieOS zeichnet sie: `MenueZeigen(new Menue("Titel", "Text").Knopf("Nochmal", Neu))`.
- **Pause** macht AstrieOS selbst, sobald das Fenster nicht mehr aktiv ist. Eigene Knöpfe dazu: `PauseMenue()` überschreiben.
- **Töne** und **Spielstände** gehen wie bei jeder Mod über `Astrie.Audio` und `Astrie.Speicher`. Wer am Fenster den Ton
  ausschaltet, hört nichts, ohne dass das Spiel etwas merkt.
- Ein unbehandelter Fehler in `Update` oder `Zeichnen` beendet das Spiel. AstrieOS bietet dann „Neu starten“ und das Log an.
- C# läuft im Browser interpretiert. Richtwert vom Galaxy S10+: 2.000 bewegte Sprites mit 60 FPS in Chrome und Firefox.
  In Helium für Android ist C# 6- bis 19-mal langsamer. Messen: `Werkzeuge/AstrieDotNet/Tempotest/starten.sh`.

## C++

Browser führen C++ nicht direkt aus, aber **WebAssembly**. [Emscripten](https://emscripten.org) übersetzt die Mod beim
Bauen zu einer Datei `mod.wasm`, und AstrieOS startet sie in derselben Sandbox wie alle anderen Mods. Anders als bei
Lua und C# muss dafür keine Laufzeit laden: Die Mod ist klein (ab etwa 50 KB, mit `<iostream>` um die 200 KB) und
startet sofort. C++ lohnt sich vor allem für Mods, die viel rechnen, und für vorhandene C++-Bibliotheken.

```sh
cp -r Res/Mods/hallo-cpp meine-mod && cd meine-mod
# mod.json anpassen (id, name, …)
bash bauen.sh           # braucht Emscripten – oder nur Podman/Docker, dann baut es im Container
```

Das ergibt `mod.wasm` (neben `mod.json`) und `build/mod-paket/<name>.zip` zum Installieren.
In der mod.json steht `"sprache": "cpp"` und `"einstieg": "mod.wasm"`. Das SDK ist eine einzige Datei, `sdk/astrie.hpp`.

```cpp
#include "astrie.hpp"
using astrie::Aufgabe, astrie::Wert;

// Eigene Coroutine: wartet, ohne AstrieOS zu blockieren. Parameter als Wert, nicht als Referenz.
Aufgabe<int> besucheZaehlen(std::string schluessel) {
    const int besuche = (co_await astrie::speicher::lesen(schluessel)).zahl(0) + 1;
    co_await astrie::speicher::schreiben(schluessel, besuche);
    co_return besuche;
}

ASTRIE_MOD {                                           // Einstieg, statt main()
    astrie::on("start", [](const Wert&) -> Aufgabe<> {
        const int besuche = co_await besucheZaehlen("besuche");
        co_await astrie::untertitel::zeigen("Besuch Nr. " + std::to_string(besuche), 3000, "Astrie");
        co_await astrie::warten(1000);
    });
    astrie::on("fenster.geoeffnet", [](const Wert& daten) { astrie::log("Offen:", daten["title"].text("?")); });
    astrie::on("kiai", [](const Wert&) -> Aufgabe<> {
        try { co_await astrie::audio::abspielen("notification-done"); }
        catch (const astrie::Fehler& fehler) { astrie::warn(fehler.what()); }   // z. B. Erlaubnis fehlt
    });
    const int id = astrie::alle(5000, [] { astrie::log("alle 5 s"); });
    astrie::nach(1000, [id] { astrie::stoppen(id); });
}
```

- **Namen** wie in JavaScript, nur mit `::` statt `.` – `astrie.speicher.lesen` heißt `astrie::speicher::lesen`.
- **Warten** mit `co_await` (C++20-Coroutinen). Wer `co_await` benutzt, gibt `astrie::Aufgabe<>` zurück, auch Lambdas:
  `[](const Wert& daten) -> Aufgabe<> { … }`. Ohne `co_await` läuft ein Aufruf nebenher; schlägt er fehl, steht das im Log.
- In eigenen Coroutinen **keine Referenzen, `string_view` oder Zeiger auf Lokales als Parameter**: Nach dem ersten
  `co_await` gibt es das Original vielleicht nicht mehr. Was `astrie::on` übergibt (und was das Lambda in `[…]`
  einfängt), bleibt gültig, bis der Handler fertig ist.
- Antworten und Ereignisdaten sind ein `Wert`: `daten["type"].text()`, `.zahl(0)`, `.wahr()`, `liste[2]`, `.laenge()`,
  `.elemente()`, `.felder()`, `.json()`. Ein fehlender Wert ist leer, Lesen wirft nie. `zahl()` ist ein `double`.
- Objekte und Listen bauen: `astrie::objekt({ {"titel", "Zähler"}, {"zahl", 42} })`, `astrie::liste({1, 2, 3})`.
  Eigenes JSON lesen: `Wert::lesen(astrie::datei("daten.json"))`.
- `std::cout`, `printf` und `std::cerr` landen zeilenweise im Mod-Log (Zeilenumbruch am Ende nicht vergessen).
- Es geht, was die C++23-Standardbibliothek ohne System kann (Container, Strings, `<random>`, `<chrono>`, `<algorithm>`,
  Exceptions …). Nicht: Dateien, Netzwerk, `std::thread`, `sleep_for` (nimm `astrie::warten`).
- **Abstürze**: Speicherfehler, `abort()`, endlose Rekursion oder eine Exception aus `noexcept` beenden nur diese Mod;
  sie startet neu wie nach einer Endlosschleife. `bash bauen.sh debug` schaltet Prüfungen ein (z. B. falscher
  Index bei `std::vector`) und schreibt Funktionsnamen in die Browser-Konsole.
- Eigene Build-Systeme: Wichtig sind `-std=c++20` oder neuer, `-fexceptions`, `-sSTANDALONE_WASM` und `--no-entry`.
  **Nicht** `-fwasm-exceptions`: Damit übersetzt der Compiler `try` + `co_await` in Schleifen falsch (Stand Emscripten
  7.0.5). Das SDK bricht den Build dann mit einer Meldung ab.
- Für die Modding Bibliothek muss die gebaute `mod.wasm` im Repo liegen (mit committen).

## Was eine Mod nicht kann

Jede Mod läuft in einem eigenen Worker und sieht weder die Seite noch Daten von AstrieOS.
`fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, `indexedDB`, `caches` und Co. sind gesperrt.
Zusätzlich verbietet ein Content-Security-Policy-Header Netzwerkzugriffe. Ihn schicken Netlify, der AstrieOS-Server und
der Service Worker. Fehlt er (z. B. `python3 -m http.server` beim allerersten Laden), starten JavaScript-, Java- und
C#-Mods nicht; nach einmal Neuladen geht es.

Reagiert eine Mod 6 Sekunden lang nicht (z. B. Endlosschleife, auch `while true do end` in Lua
oder `while (true) {}` in Java, C# und C++),
wird sie beendet und neu gestartet. In einem versteckten Tab dauert das länger, weil der Browser dort Timer bremst.
Dasselbe passiert, wenn sie mehr als 2000 Nachrichten pro Sekunde an AstrieOS schickt (Aufrufe zählen mit).
Nach 3 Abstürzen (ohne 10 Minuten stabilen Lauf dazwischen) bleibt sie aus, bis du in der Mod-Karte auf **Neu starten** klickst.

## Grenzen

Paket bis 4 GB und 500 Dateien, Textdateien zusammen bis 2 MB, DLLs (C#) zusammen bis 16 MB,
`mod.wasm` (C++) bis 16 MB.
Modpack bis 8 GB und 30 Mods. Pakete über 4 GB brauchen ZIP64 (macht jedes aktuelle Packprogramm automatisch).
Log: höchstens 60 Zeilen pro Sekunde, der Rest wird ausgelassen und gezählt.
Vor dem Installieren wird geprüft, ob im Browser genug Speicherplatz frei ist.
