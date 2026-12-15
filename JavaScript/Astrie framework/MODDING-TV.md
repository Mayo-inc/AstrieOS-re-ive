# Big Screen: Mods für den TV-Modus

AstrieOS hat einen **TV-Modus** („Big Screen“): große Oberfläche für den Fernseher, gesteuert mit dem
Controller. Diese Seite erklärt, wie er funktioniert und was deine Mod dort kann.
Die Grundlagen (mod.json, Erlaubnisse, Sprachen) stehen in [MODDING.md](MODDING.md).

Fertiges Beispiel: **`Res/Mods/tv-begleiter`** (auch als `.zip`). Es begrüßt dich im TV-Modus, zeigt deinen
Controller, zählt Tastendrücke als Widget auf der TV-Startseite und kennt den Konami-Code.

---

## Wie der TV-Modus funktioniert

### Starten

1. **Controller verbinden** (USB oder Bluetooth). Browser melden einen Controller erst, wenn auf ihm eine
   Taste gedrückt wurde. Dann zeigt AstrieOS eine Karte mit seinem Namen („DualShock 4“, „Xbox Wireless
   Controller“ …).
2. Bei **TV-Modus: Automatisch** startet danach der TV-Modus (A = sofort, B = abbrechen).
   Außerdem: Einstellungen → **Controller & TV** → „TV-Modus jetzt starten“ oder Schnellmenü (Start/Options).
3. Beenden: Kachel **„Zum Desktop“**, Schnellmenü oder Home halten → Ein/Aus.

### Was man sieht

| Teil | Was es ist |
|---|---|
| **Startseite** | Große App-Kacheln, „Geöffnet“, „Weiterspielen“ und **„Von deinen Mods“** (Widgets deiner Mods) |
| **TV-Ansichten** | Eigene Vollbild-Seiten für Mediaplayer, Datein, Erfolge, Mods, osu!-Songauswahl, Anpassen |
| **Einstellungen** | Die normalen Einstellungen als große Vollbild-Ansicht (◀ ▶ ändert Werte) |
| **Schnellmenü** | Start/Options: Musik, Lautstärke, Schalter, Leistung |
| **App-Wechsler** | Home zweimal (oder Ansicht/Share): offene Apps |
| **Ein/Aus** | Home halten: Sperren, Desktop, Konto wechseln, Neu laden |
| **Bildschirmtastatur** | Öffnet sich bei jedem Textfeld (A auf das Feld) |
| **Fenster** | Andere Apps (Browser, Changelog …) laufen als Fenster, im TV-Modus maximiert |

### Steuerung

| Taste | Xbox | PlayStation | Nintendo | Wirkung |
|---|---|---|---|---|
| `A` | A | ✕ | B | Auswählen |
| `B` | B | ○ | A | Zurück |
| `X` | X | □ | Y | Optionen (in Ansichten) |
| `Y` | Y | △ | X | Suchen / Adresse |
| `LB` `RB` | LB RB | L1 R1 | L R | Bereich, Tab, Lied wechseln |
| `LT` `RT` | LT RT | L2 R2 | ZL ZR | Spulen, Zoom |
| `START` | ≡ | Options | + | Schnellmenü |
| `ANSICHT` | ⧉ | Share | − | App-Wechsler |
| `HOME` | Xbox | PS | Home | Startseite (`HOME_DOPPELT`: App-Wechsler, `HOME_HALTEN`: Ein/Aus) |
| `HOCH` `RUNTER` `LINKS` `RECHTS` | Steuerkreuz / linker Stick | | | Fokus bewegen |
| `LS` `RS` | Stick drücken | L3 R3 | | – |
| rechter Stick | | | | Scrollen, im Mediaplayer Lautstärke |

**Nur Tastatur?** Geht auch: Pfeile = Steuerkreuz, Enter/Leertaste = `A`, Esc/Rücktaste = `B`, Q/E = `LB`/`RB`,
Bild↑/Bild↓ = `LT`/`RT`, X/Y = `X`/`Y`, M = `START`, H = `HOME`, W = App-Wechsler, P = Ein/Aus.
Gilt nur im TV-Modus und nie beim Tippen in ein Textfeld (dort holt Esc den Fokus zurück).
Die Tastenhilfe zeigt automatisch Tastatur-Tasten, sobald man die Tastatur benutzt.

Die Namen in der ersten Spalte bekommt deine Mod (siehe `controller.taste`). Sie stehen für die **Position**
auf dem Controller, nicht für die Beschriftung: `A` ist immer die untere Taste, auf PlayStation also ✕.

### Größe auf dem Fernseher

Die Oberfläche ist für **1366 × 768** gebaut und wächst auf größeren Bildschirmen mit (1080p ≈ 1,4×,
4K bei 100 % Zoom bis 2,8×). Dazu kommt die Einstellung **„Größe im TV-Modus“** (125–200 %).
`astrie.tv.info()` verrät beides (`groesse`, `skala`).

### Innen (für Neugierige)

```
Gamepad-API ──► Controller.js ──► oberste Ebene (Popup › Tastatur › Schnellmenü › Einstellungen › Fenster › TV-Ansicht › Startseite)
                   │                └─ bewegt den Fokus räumlich, A klickt, B „zurück“
                   └─► Ereignisse ──► Mod_kern.js ──► deine Mod (eigener Worker)
TV_modus.js      Startseite, Schnellmenü, Größe, Anpassen
TV_ansichten.js  Vollbild-Ansichten, App-Wechsler, Ein/Aus, osu! mit Controller
TV_tastatur.js   Bildschirmtastatur
```

Deine Mod läuft wie immer in einem **eigenen Worker** und sieht die Seite nicht. Sie bekommt nur Ereignisse
und darf die API aufrufen. Darum kann sie den TV-Modus nicht kaputt machen, und umgekehrt.

---

## Was deine Mod im TV-Modus kann

### Ereignisse

```js
astrie.on('tv', ({ aktiv }) => {});                       // TV-Modus an (true) oder aus (false)
astrie.on('controller', ({ ereignis, name, art }) => {});  // ereignis: 'verbunden' | 'getrennt'
                                                          // art: 'xbox' | 'playstation' | 'nintendo' | 'standard'
astrie.on('controller.taste', ({ taste }) => {});          // jede Taste – nur mit Erlaubnis „controller“
```

- `tv` und `controller` brauchen **keine Erlaubnis**.
- `controller.taste` braucht die Erlaubnis **`controller`** in der mod.json. Der Nutzer kann sie in den
  Einstellungen (Modding → Controller erlaubnis) für alle Mods abschalten. Grund: Mit jedem Tastendruck
  ließe sich z. B. nachverfolgen, was jemand auf der Bildschirmtastatur tippt.
- Steuerkreuz/Stick kommen **einmal pro Druck** (`HOCH`, `RUNTER`, …), nicht bei jeder Wiederholung.
- Deine Mod **hört nur mit**. Sie kann Tasten nicht abfangen oder umbelegen, AstrieOS reagiert immer selbst.
- Funktioniert auch **ohne** TV-Modus, sobald ein Controller benutzt wird.
- Im TV-Modus geht alles auch mit der **Tastatur** (Pfeile, Enter, Esc, Q/E …). Diese Tasten kommen mit
  denselben Namen an (`HOCH`, `A`, `B`, `LB` …), deine Mod muss nichts extra tun.

### Zustand abfragen

```js
const tv = await astrie.tv.info();
// {
//   aktiv: true,                  // läuft der TV-Modus?
//   groesse: 150,                 // „Größe im TV-Modus“ in %
//   skala: 1.41,                  // Bildschirm-Skala (1 = 1366 × 768)
//   ansicht: 'mediaplayer',       // offene TV-Ansicht, 'startseite' oder null
//   controller: ['DualShock 4'],  // Namen der verbundenen Controller
//   art: 'playstation'            // Art des zuletzt benutzten Controllers (oder null)
// }
```

### Widgets auf der TV-Startseite

Widgets (Erlaubnis `widget`, siehe [MODDING.md → Widgets](MODDING.md#widgets)) erscheinen im TV-Modus
automatisch in der Reihe **„Von deinen Mods“**, dieselben Karten wie auf dem Orbit-Desktop.
Mit dem Controller erreicht man sie mit ▼. **Knöpfe** im Widget lassen sich mit A drücken und kommen
wie gewohnt als `widget.knopf` bei deiner Mod an. Ein Widget ohne Knöpfe ist als Ganzes fokussierbar.

Der Nutzer kann die Reihe unter **Anpassen → „Von deinen Mods“ zeigen** ausblenden.

### Was sonst noch geht

- **`kiai`** kommt auch im TV-Modus (Mediaplayer-Ansicht und osu! mit Controller).
- **Toasts, Benachrichtigungen, Untertitel** erscheinen im TV-Modus groß genug für den Fernseher.
- **Töne** (`astrie.audio.abspielen`) sind auf dem Sofa ein schönes Feedback, z. B. bei einem Tastendruck-Combo.

### Was (noch) nicht geht

- Eigene Kacheln, Seiten oder Ansichten im TV-Modus. Mods liefern nur **Inhalt** (Widgets), nie HTML oder CSS.
- Den Fokus lesen oder setzen, Tasten umbelegen oder abfangen.
- Vibration (Rumble) und Controller-Licht.

Wünsche dafür? Gern als Issue oder Pull Request, siehe [README.md → Mitmachen](README.md#mitmachen).

---

## Beispiele

### JavaScript

```js
// mod.json: "erlaubnisse": ["widget", "controller"], "api": 2
let tasten = 0;

async function zeigen() {
    const tv = await astrie.tv.info();
    await astrie.widget.zeigen({
        titel: 'Sofa-Zähler',
        zahl: tasten, einheit: 'Tasten',
        untertitel: tv.aktiv ? `Mit ${tv.controller[0] || 'Controller'} im TV-Modus` : 'Am Desktop',
        knoepfe: [{ id: 'reset', text: 'Zurücksetzen' }]
    });
}

astrie.on('start', zeigen);
astrie.on('tv', zeigen);
astrie.on('controller.taste', ({ taste }) => { tasten++; if (taste === 'START') zeigen(); });
astrie.on('widget.knopf', ({ knopf }) => { if (knopf === 'reset') { tasten = 0; zeigen(); } });
```

### Lua

```lua
-- mod.json: "sprache": "lua", "erlaubnisse": ["controller", "audio"]
local folge = {}

astrie.on('tv', function(d)
  if d.aktiv then astrie.toast('Willkommen auf dem Sofa!', 'success') end
end)

astrie.on('controller.taste', function(d)
  table.insert(folge, d.taste)
  if #folge > 3 then table.remove(folge, 1) end
  if table.concat(folge, ',') == 'LB,RB,A' then
    pcall(astrie.audio.abspielen, 'notification-done')
  end
end)

astrie.on('start', function()
  local tv = astrie.tv.info()
  print('TV-Modus: ' .. tostring(tv.aktiv) .. ', Größe ' .. tv.groesse .. ' %')
end)
```

### Java

```java
// Astrie.java aus der Vorlage Res/Mods/hallo-java (enthält tvInfo())
Astrie.on("tv", daten -> {
    if (daten.wahr("aktiv")) Astrie.toast("Willkommen auf dem Sofa!", "success");
});
Astrie.on("controller", daten -> Astrie.log(daten.text("name", "?") + ": " + daten.text("ereignis", "")));
Wert tv = Astrie.tvInfo();
Astrie.log("Größe: " + tv.zahl("groesse", 150) + " %");
```

### C#

```csharp
Astrie.On("tv", async daten => {
    if (daten["aktiv"].Wahr()) await Astrie.Toast("Willkommen auf dem Sofa!", "success");
});
Astrie.On("controller.taste", daten => Astrie.Log($"Taste {daten["taste"].Text()}"));
// Astrie.TvInfo() steht im SDK-Quelltext (Werkzeuge/AstrieDotNet/Astrie.Sdk) und kommt mit dem nächsten
// Build von Werkzeuge/AstrieDotNet/bauen.sh. Die Ereignisse oben funktionieren schon jetzt.
```

### C++

```cpp
astrie::on("tv", [](const astrie::Wert& daten) -> astrie::Aufgabe<> {
    if (daten["aktiv"].wahr()) co_await astrie::toast("Willkommen auf dem Sofa!", "success");
    const auto tv = co_await astrie::tv::info();
    astrie::log("Größe:", tv["groesse"], "%");
});
astrie::on("controller.taste", [](const astrie::Wert& daten) { astrie::log("Taste", daten["taste"]); });
```

`Wert` liest Felder mit `wahr`/`text`/`zahl` (Java) bzw. `["feld"].Wahr()`/`.Text()`/`.Zahl()` (C#)
und `["feld"].wahr()`/`.text()`/`.zahl()` (C++), siehe die SDK-Vorlagen `Res/Mods/hallo-java`, `Res/Mods/hallo-cs` und
`Res/Mods/hallo-cpp`.

---

## Gute Mods für den Fernseher

- **Aus 3 Metern lesbar:** Widgets kurz halten. Eine große Zahl, ein Untertitel, höchstens 3 Zeilen.
  Lange Texte werden abgeschnitten.
- **Höchstens 3 Knöpfe** und klare Wörter („Zurücksetzen“, nicht „↺“). Mit dem Controller drückt man jeden
  Knopf einzeln an.
- **Nicht zu oft aktualisieren:** `widget.zeigen` geht 20× pro 10 s. Bei `controller.taste` lieber bündeln
  (wie `tv-begleiter`: höchstens alle 0,6 s).
- **Speicher sparsam:** nicht bei jedem Tastendruck `speicher.schreiben`, sondern gesammelt (ein Timer reicht).
- **Toasts sparsam:** Auf dem Fernseher sind sie groß. Lieber einmal „Willkommen“ als bei jeder Taste.
- **Farben mit Kontrast:** Die Widget-Farbe ist Akzent für Zahl und Balken. Helle, kräftige Farben wirken
  auf dunklem Grund am besten. Den Hintergrund und die Akzentfarbe des TV-Modus wählt der Nutzer selbst
  (Anpassen).
- **Ohne Controller denken:** Alles soll auch mit Maus und Tastatur gehen. Der TV-Modus läuft auch so.

## Testen ohne Fernseher

1. AstrieOS lokal starten (siehe [README.md → Loslegen](README.md#loslegen)).
2. Controller per USB oder Bluetooth anschließen und **eine Taste drücken**, erst dann sieht ihn der Browser.
3. TV-Modus starten (Karte „Controller verbunden“ oder Einstellungen → Controller & TV).
4. Browser-Fenster groß ziehen oder Vollbild (F11): So sieht man die Skala wie auf dem Fernseher.
5. Mod installieren (Einstellungen → Modding → Mod installieren) und in der Mod-Karte ins Log schauen.

Kein Controller zur Hand? Die Ereignisse `tv` kommen trotzdem: TV-Modus über die Einstellungen starten
und mit Maus/Tastatur bedienen. Nur `controller` und `controller.taste` brauchen einen echten Controller.
