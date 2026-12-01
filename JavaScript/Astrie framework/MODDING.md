# Mods für AstrieOS

Eine Mod ist eine `.zip`-Datei mit einer `mod.json` und dem Code. Installiert wird sie in den
Einstellungen unter **Modding → Mod installieren**. Beispiele (Quelle + fertige .zip):

- `Res/Mods/hallo-lua/` → `Res/Mods/hallo-lua.zip`: Lua, mit eigenem Modul, Speicher, Timer, Untertiteln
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
| `sprache` | ja | `lua` (Lua 5.4), `js` (JavaScript); `java`, `cs` kommen später |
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
| `dateien` | Datein erlaubnis | `astrie.dateien.*` (nur lesen) |
| `untertitel` | Untertitel erlaubnis | `astrie.untertitel.zeigen` |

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
```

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

## Was eine Mod nicht kann

Jede Mod läuft in einem eigenen Worker und sieht weder die Seite noch Daten von AstrieOS.
`fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, `indexedDB`, `caches` und Co. sind gesperrt.
Auf Netlify verbietet zusätzlich ein Content-Security-Policy-Header Netzwerkzugriffe.

Reagiert eine Mod 6 Sekunden lang nicht (z. B. Endlosschleife, auch `while true do end` in Lua),
wird sie beendet und neu gestartet.
Nach 3 Abstürzen bleibt sie aus, bis du in der Mod-Karte auf **Neu starten** klickst.

## Grenzen

Paket bis 20 MB und 500 Dateien, Textdateien zusammen bis 2 MB.
