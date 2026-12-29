# Astrie.Spiel

2D-Spiel-Engine in C#. Spiele damit bauen: [MODDING.md → Spiele](../../../JavaScript/Astrie%20framework/MODDING.md#spiele), Beispiel: `Res/Mods/pong`.

| Ordner | Was |
|---|---|
| `Astrie.Spiel/` | Kern: Spielschleife, Sprites, Formen, Text, Menüs, Eingabe (Finger, Maus, Tasten). Kennt keinen Browser, alles Äußere läuft über `IPlattform`. |
| `Astrie.Spiel.Web/` | Anbindung an den Browser: `WebPlattform.cs` ↔ `Spiel_zeichner.js` und `Mod_worker.js` (in `JavaScript/Astrie framework`). |
| `Tempotest/` | Prüfungen und Messung: `Tempotest/starten.sh`, dann http://localhost:8095 öffnen. |

C# füllt pro Bild einen Puffer mit allen Sprites (je 40 Byte), JavaScript zeichnet ihn in einem Rutsch.

## Objekte (angelehnt an das osu!framework)

Statt alles selbst in `Zeichnen` zu malen, kann ein Spiel Objekte in `Wurzel` legen. Sie werden nach `Zeichnen` obendrauf gezeichnet; bleibt `Wurzel` leer, kostet es nichts (Pong nutzt es nicht).

| Datei | Was |
|---|---|
| `Objekt.cs` | `Objekt`: `Position`, `Groesse`, `Relativ` (Anteil der Eltern, mit `RelativAbzug` wie `calc(100% - 64px)`), `AutoGroesse`, `Anker`/`Ursprung`, `Skalierung`, `Alpha`. Animationen: `Bewegen`, `AlphaAuf`, `SkalierenAuf`, `GroesseAuf`, eigene mit `Animieren`, danach `.Dann(…)`. Finger: `FingerRunter/Ziehen/Hoch/Abgebrochen` zum Überschreiben. |
| `Gruppe.cs` | `Gruppe` (Kinder, `Innen`, `Hintergrund`), `Fluss` (untereinander oder Raster mit `Spalten`), `Rolle` (scrollen mit Schwung und Gummiband). |
| `Design.cs`, `Designs.g.cs` | Farben der Touch-Designs (Material, Expressive, Orbit, Sticker; hell/dunkel; eigene Farbe per OKLCH wie im Browser). `Designs.g.cs` erzeugt `../design_werte.py` aus `ui/Ui_css/Touch_*.css`, testen.py prüft, dass beides zusammenpasst. |
| `Bausteine.cs` | `Stil` (liest die Farben aus `Stil.Design`, dazu feste Maße; `Stil.Tempo` und `Stil.Federung` ändern, wie schnell und wie federnd Bausteine antworten), `Kasten`, `Schrift` (bricht bei fester Breite um, vier `Schnitt`-Stärken; weitere Schriften auf Android mit `EigeneSchrift.Anmelden`), `Symbol` (SVG wie Material Symbols), `Knopf`. |
| `Layout.cs` | `Reihe` und `Spalte` wie Flexbox: `Abstand`, `Verteilung` (Anfang, Mitte, Ende, Zwischen), `Quer` (… Strecken), `Objekt.Wachsen` wie `flex-grow`. |
| `Textfeld.cs` | Eine Zeile zum Tippen: Cursor, Markieren (Ziehen, Doppeltippen, langes Drücken mit Kopieren/Ausschneiden/Einfügen), Komponieren der Bildschirmtastatur, Strg+A/C/X/V, Pfeile, Pos1/Ende, `Geaendert`, `Bestaetigt`. |
| `Zugang.cs` | Für Vorleseprogramme (TalkBack): `Objekt.Beschreibung`, Bedeutung (Knopf, Text, Überschrift, Textfeld, Schalter, Bild, Liste), Aktivieren und Blättern. Die Engine meldet eine flache Liste, nur wenn sie sich ändert; auf Android macht `Android/Zugang.cs` daraus virtuelle Ansichten. |
| `Kurve.cs` | Animationskurven wie easings.net. |
| `Verteiler.cs` | Gibt Finger an das oberste Objekt; eine `Rolle` darf sie beim Wischen übernehmen, dann klickt der Knopf darunter nicht. |

```csharp
public override void Start() =>
    Wurzel.Hinzufuegen(new Knopf("Los!", Starten) { Haupt = true, Ausrichtung = Anker.Mitte });
```

Dazu: `Spiel.Zurueck()` (true = Zurück selbst erledigt, sonst Pause) und `Spiel.Leistung` (Rechen- und Zeichenzeit, Sprites, Verlauf der Bildabstände).

Für Oberflächen (native Hülle):
- `Gruppe.Beschneiden` schneidet wirklich ab: Jeder `Stapel` trägt einen Ausschnitt (24 Byte statt 8), Web und Android setzen ihn als Scissor.
- Weiche Kanten und Schatten: `V0` einer Form ist die Weichheit (`Stift.Schatten`, `Pinsel.Schatten`). Die Shader in `Spiel_zeichner.js` und `GlPlattform.cs` bleiben gleich (testen.py prüft das).
- Formen lesen nie aus dem Bild, darum schließen sie sich jedem Stapel an. Mit dem Textatlas auf Android (Texte und Symbole teilen sich 1024er-Seiten) wird eine ganze Seite zu wenigen Zeichenaufrufen.
- `Spiel.NurBeiAenderung`: zeichnet nur nach Eingaben, bei laufenden Animationen oder `Spiel.Neuzeichnen()`; in Ruhe steht die Ansicht (Akku).
- Fokus: `Objekt.Fokussierbar`, `Spiel.Fokus`; Tab springt weiter, Enter/Leertaste klickt einen Knopf, Escape und Zurück geben den Fokus ab. Tippen auf ein Textfeld holt Fokus und Bildschirmtastatur, Tippen daneben schließt sie (außer auf Objekte mit `FokusNeutral`).
- Tasten kommen in `Eingabe.Druecke` (in Reihenfolge, mit Wiederholung), Text in `Eingabe.Texte`. Auf Android gleicht `SpielAnsicht` ein echtes `Editable` mit der Bildschirmtastatur ab und schickt der Engine den ganzen Stand (`TextArt.Alles`).
- Ein Objekt kann sagen, wann es sich wieder ändert (`NaechsteAenderung`): Der Cursor blinkt, ohne dass dauernd gezeichnet wird (`Spielschleife.WeckenIn`).
- Bilder: `IPlattform.BildLaden` (JPEG/PNG, verkleinert auf `maxPixel`), `BildLadenNebenbei` (dekodiert auf Android in einem Hintergrund-Thread und lädt dann im Zeichen-Thread hoch; ein großes Foto hielt sonst das erste Bild eine Drittel Sekunde auf), `Bild.Ausschnitt` und `Bild.Abdeckend` (wie `object-fit: cover`). SVG-Symbole können Pfade, Kreise und Rechtecke, auch mit Linie.
- `Rolle.ObenFreigeben`: ganz oben runterziehen geht an die Eltern (eine App-Liste schließt sich so). `Spiel.PauseMitMenue = false`: Anhalten ohne Pause-Menü (Startbildschirm).
- Noch nicht: Textfelder im Web (der Browser schickt nur Tasten, keinen Text), Platz für die Bildschirmtastatur (sie liegt über der Seite), abgerundetes Abschneiden, sichere Ränder (Kamera-Aussparung), Symbole und Schriftstärken im Web (dort gilt weiter eine Schrift, Symbole bleiben leer).
Ausprobieren: der Prüfstand im nativen Client (`~/Projekte/Native/astrieos-re-ive-native/Pruefstand`).

## Messung vom 19.12.2026

Intel Celeron N4500 mit UHD Graphics, 1280×720, .NET 10 ohne AOT, Spiel wie eine Mod zur Laufzeit geladen.
Spiellogik in ms je Bild (Median), Chromium / Firefox:

| Szene | 500 | 2.000 | 5.000 | 10.000 |
|---|---|---|---|---|
| Bewegte Objekte | 0,3 / 0,4 | 1,0 / 1,3 | 1,9 / 3,5 | 5,5 / 6,8 |
| Kreise mit Kollision | 0,8 / 1,3 | 3,0 / 5,2 | 7,7 / 11,4 | 14,8 / 23,1 |
| Bewegte Objekte, reines JavaScript | 0,04 / 0,04 | 0,2 / 0,3 | 0,3 / 0,8 | 1,4 / 1,6 |

- Die Werte schwanken: In einem früheren Lauf war die Logik bei 5.000 und 10.000 Objekten gut doppelt so langsam.
- Bei vielen großen Sprites bremst die Grafikkarte, nicht C#: 10.000 Sprites mit 32 px brauchen samt Grafik rund
  27 ms (Chromium) und 34 ms (Firefox). Die 60 FPS, die Firefox dabei meldet, zählen nur die Aufrufe.
- Laufzeit laden: rund 1 bis 1,3 s vom lokalen Server.

### Galaxy S10+ (Android 12)

Spiellogik in ms je Bild (Median), in Klammern FPS:

| Szene | Sprites | Chrome 158 | Firefox 162 | Helium 156 |
|---|---|---|---|---|
| Bewegte Objekte | 500 | 0,8 (59) | 1,1 (60) | 6,4 (60) |
| Bewegte Objekte | 2.000 | 4,3 (60) | 4,7 (60) | 25,7 (37) |
| Kreise mit Kollision | 500 | 4,0 (60) | 4,9 (60) | 22,3 (42) |
| Kreise mit Kollision | 2.000 | 11,1 (59) | 13,1 (60) | 84,9 (11) |
| Bewegte Objekte, reines JavaScript | 2.000 | 0,8 (60) | 0,7 (59) | 5,6 (60) |

Helium ist auf dem Handy 6- bis 19-mal langsamer als Chrome, obwohl beide Chromium sind. Vermutung, nicht
bewiesen: Die Code-Optimierung (JIT) ist dort abgeschaltet. Am PC ist Helium schnell.

## Merken

- Der erste Aufruf von C# an AstrieOS kostet einmalig viel (S10+: Chrome 0,2 s, Helium 2 s). `Ereignisse.Aufwaermen` macht
  ihn hinter dem Ladebildschirm.
- Im Worker `addEventListener('message', …)` statt `self.onmessage`, sonst startet .NET nie.
- Nach Änderungen an der Engine: `Werkzeuge/AstrieDotNet/bauen.sh`, dann `Res/Mods/pong` neu bauen und `bin/mod-paket/pong.zip`
  nach `Res/Mods/pong.zip` kopieren. Prüfen mit `Tempotest/starten.sh` und `Werkzeuge/Test/testen.py`.
