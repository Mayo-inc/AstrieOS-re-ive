# Touch: Mods am Handy

AstrieOS hat eine eigene **Touch-Oberfläche** für Handys und Tablets: Startseite statt Desktop, Apps im
Vollbild, Wischgesten und vier Designs zur Wahl. Diese Seite erklärt, wie sie funktioniert und wie deine Mod
dort aussieht: **App-Symbol, eigene App, Widgets** und das Ereignis `touch`.
Die Grundlagen (mod.json, Erlaubnisse, Sprachen) stehen in [MODDING.md](MODDING.md).

Fertiges Beispiel: **`Res/Mods/touch-begleiter`** (auch als `.zip`). Es legt eine eigene App mit Symbol an,
zählt, wie oft sie angetippt wird, und zeigt als Widget, welches Design gerade läuft.

---

## Wie die Touch-Oberfläche funktioniert

### Starten

- **Automatisch** auf Handys mit Touchscreen (Einstellung **Touch & Handy → Touch-Oberfläche: Automatisch**).
- **An**: immer, auch am PC. Praktisch zum Ausprobieren deiner Mod.
- **Aus**: nie. Dann gibt es auch am Handy den normalen Desktop.
- Zum schnellen Testen: `http://localhost:8080/?touch=an`.

### Die vier Designs

Das Design wählt man in den **Schnelleinstellungen → Design** (oder Einstellungen → Touch & Handy).
Dort gibt es auch das **Farbschema**: Wie das System (schaltet mit dem Handy um), Hell oder Dunkel. Es gilt für
alle Designs und die Apps.

| Design | Stil | Startseite |
|---|---|---|
| **Re-ive! Material** (`material`) | Weich & vertraut, Material You | Uhr, Suchleiste, App-Raster, Dock |
| **Orbit Touch** (`orbit`) | Glas & Licht (dunkles Glas oder helles Milchglas) | Uhr, „Läuft gerade“ mit Wellenform, Sternbilder, Dock mit Kern |
| **Sticker** (`sticker`) | Laut & verspielt, dicke Ränder | Begrüßung, „Weiter spielen“, bunte Kacheln, Tab-Leiste unten |
| **Expressive** (`expressive`) | Groß & lebendig, nach Material 3 Expressive | Breite Begrüßung, Musik-Karte mit Welle, Apps in Formen (Keks, Klee, Sonne, Blume) |

Alle vier teilen sich dasselbe Innenleben: Schnelleinstellungen (von oben wischen), App-Liste und Suche
(von unten wischen oder Suche antippen), Apps im Vollbild und „Zurück“.

### Gesten

| Geste | Wirkung |
|---|---|
| Von oben nach unten wischen | Schnelleinstellungen und Mitteilungen |
| Von unten nach oben wischen | App-Liste und Suche |
| Heimbalken unten hochwischen | Zur Startseite (Orbit Touch: weit hochwischen = Übersicht der offenen Apps) |
| Seitlich wischen (Orbit Touch) | Sternbild wechseln |
| Seitlich wischen (Expressive) | Startseite: nächste App-Seite · Musik-Karte: nächstes Lied · Alle Apps: nächster Filter |
| Seitlich wischen in Einstellungen und Konto | Nächster oder voriger Bereich bzw. Reiter |
| Seitlich wischen auf dem Cover im Mediaplayer | Nächstes oder voriges Lied |
| Karte in der Übersicht halten (Orbit Touch) | **Teilen**: zwei Apps übereinander, der Teiler in der Mitte lässt sich ziehen |
| Kachel halten (Sticker) | Kacheln wackeln und lassen sich umsortieren |
| Zurück-Taste / Zurück-Geste | Schließt das oberste Blatt, sonst zurück zur Startseite |

### Innen (für Neugierige)

```
Touch.js               Kern: an/aus, Designs, Gesten (Touch.wischen), Apps im Vollbild, Teilen
Touch_material.js      Design „Material“ – und die gemeinsame Basis: Schnelleinstellungen, App-Liste,
                       Suche, Mod-Apps und Mod-Widgets
Touch_orbit.js         Design „Orbit Touch“ (erbt von Material)
Touch_sticker.js       Design „Sticker“ (erbt von Material)
Touch_expressive.js    Design „Expressive“ (erbt von Material), Animationen in Touch_expressive_animation.js
Touch_gesten.js        Seitlich wischen in den Apps (Bereiche, Reiter, Lieder), für alle Designs
```

Deine Mod läuft wie immer in einem **eigenen Worker** und sieht die Seite nicht. Sie liefert nur **Inhalt**
(Name, Bild, Zahlen, Text), und jedes Design zeichnet ihn in seinem eigenen Stil.

---

## Was deine Mod am Handy kann

### Eine eigene App (mit Symbol)

Eine **Desktop-Verknüpfung** (Erlaubnis `desktop`, siehe [MODDING.md → Desktop-Verknüpfungen](MODDING.md#desktop-verknüpfungen))
ist am Handy eine **App**:

| Wo | Material | Orbit Touch | Sticker |
|---|---|---|---|
| **App-Liste**, Gruppe „Mods“ | ✓ | ✓ | ✓ |
| **Suche** (Name, Beschreibung, Mod-Name) | ✓ | ✓ | ✓ |
| **Kachel auf der Startseite** | – | – | ✓ hinten angehängt, lässt sich umsortieren |

```js
// mod.json: "erlaubnisse": ["desktop"], "api": 4
await astrie.desktop.verknuepfung({
    id: 'start',                      // gleiche id = aktualisieren
    name: 'Begleiter',                // Name unter dem Symbol (kurz halten, am Handy ~10 Zeichen sichtbar)
    bild: 'assets/icon.svg',          // App-Symbol aus deinem Paket
    beschreibung: 'Antippen zählt mit', // Untertitel in Suche und Sticker-Kachel
    farbe: '#ffd24a'                  // Hintergrund des Symbols
});
astrie.on('desktop.verknuepfung', ({ id }) => {
    // Die App wurde angetippt (am Desktop: das Symbol angeklickt)
});
```

**Wichtig:** Eine Mod-App öffnet **kein Fenster**. Antippen schickt nur das Ereignis
`desktop.verknuepfung`, und deine Mod entscheidet, was passiert (Toast, Widget auffrischen, Avatar ein- oder
ausblenden, Ton …). Eigene Seiten, HTML oder CSS gibt es für Mods nicht, weder am Desktop noch am Handy.
Reagiert die Mod nicht (gestoppt, abgestürzt), zeigt AstrieOS einen Hinweis.

Wie bei Widgets gibt es die App nur, **solange die Mod läuft**. Wird sie ausgeschaltet, verschwindet die App
aus Liste, Suche und Kacheln. Am Handy gelten dieselben Grenzen: bis zu 4 Apps pro Mod, 16 insgesamt.

### Das App-Symbol

Das Bild (`bild`) wird **randlos in das Symbol eingepasst** (`object-fit: cover`), jedes Design gibt ihm seine
Form:

| Design | Form | Größe auf dem Bildschirm |
|---|---|---|
| Material | abgerundetes Quadrat (22 px Radius) | 60 × 60 px |
| Orbit Touch | abgerundetes Quadrat auf Glas | 60 × 60 px |
| Sticker | Kachel-Symbol mit dicker schwarzer Kontur | 38 × 38 px, in der App-Liste 60 × 60 px |

So wird es gut:

- **Quadratisch** und randlos, also ohne eigenen Rand oder Schatten. Die Ecken schneidet AstrieOS ab.
- **SVG** ist am besten (scharf auf jedem Handy). PNG/WebP mindestens **192 × 192 px**.
- Das Motiv nicht ganz bis zum Rand ziehen, etwa 15 % Luft lassen.
- **Eigener Hintergrund** im Bild, oder `farbe` setzen: Die Farbe füllt das Symbol hinter durchsichtigen Stellen.
- Ohne `bild` (oder wenn es nicht lädt) zeigt das Symbol den **Anfangsbuchstaben** von `name` auf `farbe`
  (sonst auf der Akzentfarbe des Designs).
- Die System-Apps sind weiße Masken in der Akzentfarbe. Dein Symbol bleibt **so, wie du es malst**, also bunt.
  Das ist gewollt: Mods sollen sich abheben.

### Widgets

Widgets (Erlaubnis `widget`, siehe [MODDING.md → Widgets](MODDING.md#widgets)) erscheinen am Handy
automatisch unter **„Von deinen Mods“**:

| Design | Wo |
|---|---|
| Material | Oben in der App-Liste |
| Orbit Touch | Oben in der App-Liste (Glas, dunkel) |
| Sticker | Auf der Startseite unter den Kacheln, als bunte, leicht schiefe Sticker |

Es sind dieselben Daten wie auf dem Orbit-Desktop und im TV-Modus: Titel, große Zahl mit Einheit,
Untertitel, bis zu 5 Zeilen, Fortschrittsbalken und bis zu 3 Knöpfe. **Knöpfe** lassen sich antippen und kommen
wie gewohnt als `widget.knopf` bei deiner Mod an. Ein Update (`widget.zeigen` erneut) zeichnet das Widget sofort neu.

Alle Designs gibt es **hell und dunkel** (Einstellung „Farbschema“: Wie das System, Hell, Dunkel). Wähle die
Widget-`farbe` so, dass sie auf beiden lesbar ist (mittlere Helligkeit), oder frag `astrie.touch.info().dunkel` ab.
Die Widget-`farbe` färbt in Material und Orbit Touch die Zahl und den Balken. In Sticker bleibt beides
schwarz (Tinte), damit es auf jeder Sticker-Farbe lesbar ist.

### Ereignis `touch`

```js
astrie.on('touch', ({ aktiv, design }) => {});
// aktiv:  Touch-Oberfläche an (true) oder aus (false)
// design: 'material' | 'orbit' | 'sticker' | 'expressive' – kommt auch, wenn nur das Design gewechselt wird
```

Braucht **keine Erlaubnis**.

### Zustand abfragen

```js
const t = await astrie.touch.info();
// {
//   aktiv: true,                 // läuft die Touch-Oberfläche?
//   design: 'sticker',           // 'material' | 'orbit' | 'sticker' | 'expressive' (null, wenn aus)
//   designName: 'Sticker',       // Name zum Anzeigen ('Re-ive! Material', 'Orbit Touch', 'Sticker', 'Expressive')
//   modus: 'auto',               // Einstellung: 'auto' | 'an' | 'aus'
//   appOffen: false,             // ist gerade eine App (Fenster) im Vollbild offen?
//   geteilt: false,              // sind zwei Apps geteilt (übereinander)?
//   dunkel: false,               // dunkles Farbschema gerade aktiv?
//   schema: 'system',            // Einstellung Farbschema: 'system' | 'hell' | 'dunkel'
//   hochkant: true               // Bildschirm hochkant?
// }
```

`astrie.touch.info()` und das Ereignis `touch` gibt es ab **API 4** (`"api": 4` in der mod.json).
Für ältere AstrieOS-Versionen: `try { … } catch { }` um `astrie.touch.info()`.

### Was sonst noch geht

- **Toasts und Benachrichtigungen** erscheinen am Handy oben und landen in den Mitteilungen
  (von oben wischen). Bei Sticker zählt das Abzeichen am Tab „Neu“ mit.
- **`kiai`** kommt auch am Handy, wenn Musik läuft (Orbit Touch und Sticker pulsieren dann sichtbar mit).
- **Avatar, Untertitel, Töne, Hintergrund** funktionieren wie am Desktop. Den Avatar bedient man mit dem Finger:
  antippen (`avatar.klick`, zeigt die Leiste), ziehen, mit zwei Fingern vergrößern. Er liegt über Startseite und Apps,
  aber unter Schnelleinstellungen und App-Liste. Tipp: am Handy kleiner starten (`astrie.touch.info()` → `aktiv`).
- Die Ereignisse **`fenster.*`** kommen auch hier. Am Handy ist jedes Fenster eine Vollbild-App.

### Was (noch) nicht geht

- Eigene Startseiten, Designs, Gesten oder Fenster-Inhalte. Mods liefern nur **Inhalt** (App, Widget), nie HTML oder CSS.
- Eine Mod-App fest ins Dock legen (nur Sticker-Kacheln lassen sich frei sortieren).
- Vibration, Lage-Sensoren, Benachrichtigungen außerhalb von AstrieOS.

Wünsche dafür? Gern als Issue oder Pull Request, siehe [README.md → Mitmachen](README.md#mitmachen).

---

## Beispiele

### JavaScript

```js
// mod.json: "erlaubnisse": ["desktop", "widget"], "api": 4
let tipps = 0;

async function zeigen() {
    const t = await astrie.touch.info();
    await astrie.widget.zeigen({
        titel: 'Begleiter',
        zahl: tipps, einheit: 'Tipps',
        untertitel: t.aktiv ? `Am Handy · ${t.designName}` : 'Am Desktop',
        bild: 'assets/icon.svg'
    });
}

astrie.on('start', async () => {
    await astrie.desktop.verknuepfung({ id: 'start', name: 'Begleiter', bild: 'assets/icon.svg', farbe: '#ffd24a' });
    await zeigen();
});
astrie.on('desktop.verknuepfung', async () => { tipps++; await zeigen(); });
astrie.on('touch', zeigen);
```

### Lua

```lua
-- mod.json: "sprache": "lua", "erlaubnisse": ["desktop"], "api": 4
astrie.on('start', function()
  astrie.desktop.verknuepfung({ id = 'hallo', name = 'Hallo', bild = 'icon.png', farbe = '#8fb8ff' })
end)

astrie.on('desktop.verknuepfung', function(d)
  local t = astrie.touch.info()
  astrie.toast(t.aktiv and 'Hallo vom Handy!' or 'Hallo vom Desktop!', 'info')
end)

astrie.on('touch', function(d)
  if d.aktiv then print('Touch-Design: ' .. d.design) end
end)
```

### Java

```java
// Astrie.java aus der Vorlage Res/Mods/hallo-java (enthält touchInfo())
Astrie.Desktop.verknuepfung("hallo", "Hallo", "icon.png");
Astrie.on("desktop.verknuepfung", daten -> {
    Wert t = Astrie.touchInfo();
    Astrie.toast(t.wahr("aktiv") ? "Hallo vom Handy!" : "Hallo vom Desktop!", "info");
});
Astrie.on("touch", daten -> Astrie.log("Design: " + daten.text("design", "aus")));
```

### C#

```csharp
await Desktop.Verknuepfung("hallo", "Hallo", "icon.png");
Astrie.On("desktop.verknuepfung", async daten => await Astrie.Toast("Hallo vom Handy!", "info"));
Astrie.On("touch", daten => Astrie.Log($"Design: {daten["design"].Text()}"));
// Astrie.TouchInfo() steht im SDK-Quelltext (Werkzeuge/AstrieDotNet/Astrie.Sdk) und kommt mit dem nächsten
// Build von Werkzeuge/AstrieDotNet/bauen.sh. Das Ereignis oben funktioniert schon jetzt.
```

### C++

```cpp
astrie::desktop::verknuepfung(astrie::objekt({ {"id", "hallo"}, {"name", "Hallo"}, {"bild", "icon.png"} }));
astrie::on("desktop.verknuepfung", [](const astrie::Wert&) -> astrie::Aufgabe<> {
    const auto t = co_await astrie::touch::info();
    co_await astrie::toast(t["aktiv"].wahr() ? "Hallo vom Handy!" : "Hallo vom Desktop!", "info");
});
astrie::on("touch", [](const astrie::Wert& daten) { astrie::log("Design:", daten["design"].text("aus")); });
```

---

## Gute Mods fürs Handy

- **Kurze Namen:** Unter dem Symbol ist Platz für etwa 10 Zeichen. „Begleiter“ statt „Touch-Begleiter-App“.
- **Ein Symbol, das man mit dem Daumen trifft:** klares Motiv, kräftige Farbe, keine feinen Linien.
- **Antippen sofort beantworten:** Auf `desktop.verknuepfung` gleich reagieren (Toast, Ton, Widget). Sonst
  wirkt die App kaputt, weil sich kein Fenster öffnet.
- **Widgets kurz halten:** Am Handy ist das Widget so breit wie der Bildschirm. Eine Zahl, ein Untertitel,
  höchstens 3 Zeilen.
- **Knöpfe mit Wörtern:** „Zurücksetzen“ statt „↺“. Knöpfe sind am Handy mindestens 40 px hoch.
- **Akku schonen:** `widget.zeigen` nicht im Sekundentakt. Bei `inaktiv` ({ inactive: true }) Timer anhalten,
  denn am Handy wird der Tab oft in den Hintergrund geschoben.
- **Alle vier Designs ansehen, hell und dunkel:** Dein Symbol steht auf hellem und dunklem Grund (Material),
  auf Milchglas oder dunklem Glas (Orbit Touch) und mit dicker Kontur auf Farbe (Sticker).

## Testen ohne Handy

1. AstrieOS lokal starten (siehe [README.md → Loslegen](README.md#loslegen)).
2. `http://localhost:8080/?touch=an` öffnen, in den Entwicklerwerkzeugen die **Geräte-Ansicht** einschalten
   (Firefox: Strg + Umschalt + M, Chrome: Strg + Umschalt + M) und ein Handy wählen, z. B. 390 × 844.
3. Mod installieren: Einstellungen (in der App-Liste) → Modding → Mod installieren.
4. App-Liste öffnen (von unten wischen): Gruppe „Mods“ und „Von deinen Mods“.
5. Design wechseln (von oben wischen → Design) und dein Symbol in allen vier Designs ansehen.

Mit einem echten Handy im selben WLAN: `http://<IP deines PCs>:8080` öffnen. Über USB geht es mit
`adb reverse tcp:8080 tcp:8080` und `http://localhost:8080` im Handy-Browser, Fehler siehst du dann unter
`chrome://inspect` am PC.
