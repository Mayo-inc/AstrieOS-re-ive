using System.Numerics;

namespace AstrieOS.Spiele;

public enum Phase { Beginn, Gehalten, Ende }

/// <summary>
/// Was die Tastatur am Text ändert. <see cref="Komponieren"/>: Die Bildschirmtastatur schlägt ein Wort vor, das noch
/// nicht fest ist (unterstrichen); es ersetzt das vorige Komponierte, bis <see cref="Einfuegen"/> oder
/// <see cref="Fertig"/> kommt.
/// </summary>
/// <see cref="Bereich"/>: Die Tastatur macht Zeichen <see cref="TextAenderung.Anzahl"/> bis <see cref="TextAenderung.Bis"/> wieder zum Komponierten
/// (etwa beim Löschen zurück in ein Wort). <see cref="Auswahl"/>: Cursor oder Markierung dorthin setzen.
/// <see cref="Alles"/>: Der ganze Stand des Textfelds kommt von der Bildschirmtastatur (Text, Auswahl Anzahl bis Bis,
/// komponiert KompStart bis KompEnde, -1 = nichts). So arbeitet Android: Die Tastatur ändert eine eigene Kopie.
public enum TextArt { Einfuegen, Komponieren, Fertig, LoeschenVor, LoeschenNach, Bereich, Auswahl, Alles }

/// <see cref="TextAenderung.Ausschnitt"/>: von welchem <see cref="TextStand"/> die Tastatur dabei ausging.
public readonly record struct TextAenderung(TextArt Art, string Text = "", int Anzahl = 0, int Bis = 0, int KompStart = -1, int KompEnde = -1, int Ausschnitt = 0);

/// <summary>Was für ein Text getippt wird: Bei Passwort und Code lernt und verbessert die Bildschirmtastatur nichts, bei Code macht Enter eine neue Zeile.</summary>
public enum TastaturArt { Text, Passwort, Code }

/// <summary>
/// Was die Bildschirmtastatur über das Feld mit Fokus weiß: Text, Auswahl und komponierter Bereich (-1 = keiner).
/// Bei langem Text darf es nur ein Ausschnitt sein; <paramref name="Ausschnitt"/> ist seine Nummer und kommt mit jeder
/// Änderung zurück, denn die Tastatur kann noch beim vorigen sein.
/// </summary>
public readonly record struct TextStand(string Text, int AuswahlStart, int AuswahlEnde, int KompStart = -1, int KompEnde = -1, int Ausschnitt = 0);

/// <summary>Ein Objekt, in das man tippt (<see cref="Textfeld"/>, der Code-Editor der Hülle).</summary>
public interface ITastaturText
{
    TextStand TastaturStand { get; }
    TastaturArt TastaturArt { get; }
}

/// <summary>Ein Finger auf dem Bildschirm. Die Maus ist auch einer, solange die Taste gedrückt ist.</summary>
/// <param name="Abgebrochen">Nicht losgelassen: Das System hat ihn weggenommen (etwa für die Zurück-Geste). Endet auch mit <see cref="Phase.Ende"/>, soll aber nichts auslösen.</param>
public readonly record struct Finger(int Id, Vector2 Position, Phase Phase, bool Abgebrochen = false);

/// <summary>Eingaben, für alle Plattformen gleich. Tasten heißen wie im Web („ArrowLeft“, „KeyA“, „Space“).</summary>
public sealed class Eingabe
{
    private readonly List<Finger> _finger = [];
    private readonly HashSet<int> _endeFolgt = [];
    private readonly HashSet<string> _gehalten = [];
    private readonly HashSet<string> _gerade = [];
    private readonly List<string> _druecke = [];
    private readonly List<TextAenderung> _texte = [];

    public IReadOnlyList<Finger> Finger => _finger;

    /// <summary>Mauszeiger, auch ohne gedrückte Taste. null = keine Maus (Touch) oder außerhalb der Spielfläche.</summary>
    public Vector2? Maus { get; private set; }

    public bool Gehalten(string taste) => _gehalten.Contains(taste);

    /// <summary>Alle Tastendrücke dieses Bildes in Reihenfolge, auch Wiederholungen beim Gedrückthalten. Für Textfelder.</summary>
    public IReadOnlyList<string> Druecke => _druecke;

    /// <summary>Getippter Text dieses Bildes (Hardware- und Bildschirmtastatur).</summary>
    public IReadOnlyList<TextAenderung> Texte => _texte;

    public bool Umschalt => Gehalten("ShiftLeft") || Gehalten("ShiftRight");
    public bool Strg => Gehalten("ControlLeft") || Gehalten("ControlRight") || Gehalten("MetaLeft") || Gehalten("MetaRight");

    /// <summary>Nur in dem Bild wahr, in dem die Taste gedrückt wurde, auch wenn sie schon wieder los ist.</summary>
    public bool GeradeGedrueckt(string taste) => _gerade.Contains(taste);

    /// <summary>Pfeiltasten oder WASD als Richtung, höchstens Länge 1. Y zeigt nach unten.</summary>
    public Vector2 Richtung
    {
        get
        {
            var r = new Vector2(
                Achse("ArrowRight", "KeyD") - Achse("ArrowLeft", "KeyA"),
                Achse("ArrowDown", "KeyS") - Achse("ArrowUp", "KeyW"));
            return r.LengthSquared() > 1 ? Vector2.Normalize(r) : r;
        }
    }

    private int Achse(string a, string b) => Gehalten(a) || Gehalten(b) ? 1 : 0;

    // ------------------------------------------------------------------ Von der Plattform gemeldet

    public void TasteMelden(string taste, bool gedrueckt)
    {
        if (!gedrueckt)
        {
            _gehalten.Remove(taste);
            return;
        }
        _druecke.Add(taste);
        if (_gehalten.Add(taste)) _gerade.Add(taste); // Tastenwiederholung zählt nicht neu
    }

    public void MausMelden(Vector2? position) => Maus = position;

    public void TextMelden(TextAenderung aenderung) => _texte.Add(aenderung);

    public void FingerMelden(int id, Vector2 position, Phase phase)
    {
        var i = _finger.FindIndex(f => f.Id == id);
        if (phase == Phase.Beginn)
        {
            _endeFolgt.Remove(id);
            if (i >= 0) _finger.RemoveAt(i);
            _finger.Add(new Finger(id, position, Phase.Beginn));
            return;
        }
        if (i < 0) return;
        var alt = _finger[i].Phase;
        // Kurzes Tippen beginnt und endet oft zwischen zwei Bildern. Das Spiel soll trotzdem beides sehen,
        // darum kommt das Ende dann erst im nächsten Bild.
        if (phase == Phase.Ende && alt == Phase.Beginn) _endeFolgt.Add(id);
        _finger[i] = _finger[i] with { Position = position, Phase = phase == Phase.Ende && alt != Phase.Beginn ? Phase.Ende : alt };
    }

    /// <summary>Das System nimmt den Finger weg: Er endet, ohne dass ein Knopf darunter auslöst.</summary>
    public void FingerAbbrechen(int id)
    {
        var i = _finger.FindIndex(f => f.Id == id);
        if (i < 0) return;
        _finger[i] = _finger[i] with { Abgebrochen = true };
        FingerMelden(id, _finger[i].Position, Phase.Ende);
    }

    /// <summary>Fenster verliert den Fokus: Nichts darf gedrückt hängen bleiben.</summary>
    public void AllesLoslassen()
    {
        _gehalten.Clear();
        Maus = null;
        for (var i = _finger.Count - 1; i >= 0; i--) FingerAbbrechen(_finger[i].Id);
    }

    internal void BildEnde()
    {
        _gerade.Clear();
        _druecke.Clear();
        _texte.Clear();
        for (var i = _finger.Count - 1; i >= 0; i--)
        {
            var f = _finger[i];
            if (f.Phase == Phase.Ende) _finger.RemoveAt(i);
            else _finger[i] = f with { Phase = _endeFolgt.Remove(f.Id) ? Phase.Ende : Phase.Gehalten };
        }
    }
}
