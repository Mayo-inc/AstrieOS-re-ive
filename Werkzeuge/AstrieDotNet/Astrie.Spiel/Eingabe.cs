using System.Numerics;

namespace AstrieOS.Spiele;

public enum Phase { Beginn, Gehalten, Ende }

/// <summary>Ein Finger auf dem Bildschirm. Die Maus ist auch einer, solange die Taste gedrückt ist.</summary>
public readonly record struct Finger(int Id, Vector2 Position, Phase Phase);

/// <summary>Eingaben, für alle Plattformen gleich. Tasten heißen wie im Web („ArrowLeft“, „KeyA“, „Space“).</summary>
public sealed class Eingabe
{
    private readonly List<Finger> _finger = [];
    private readonly HashSet<int> _endeFolgt = [];
    private readonly HashSet<string> _gehalten = [];
    private readonly HashSet<string> _gerade = [];

    public IReadOnlyList<Finger> Finger => _finger;

    /// <summary>Mauszeiger, auch ohne gedrückte Taste. null = keine Maus (Touch) oder außerhalb der Spielfläche.</summary>
    public Vector2? Maus { get; private set; }

    public bool Gehalten(string taste) => _gehalten.Contains(taste);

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
        if (!gedrueckt) _gehalten.Remove(taste);
        else if (_gehalten.Add(taste)) _gerade.Add(taste); // Tastenwiederholung zählt nicht neu
    }

    public void MausMelden(Vector2? position) => Maus = position;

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
        _finger[i] = new Finger(id, position, phase == Phase.Ende && alt != Phase.Beginn ? Phase.Ende : alt);
    }

    /// <summary>Fenster verliert den Fokus: Nichts darf gedrückt hängen bleiben.</summary>
    public void AllesLoslassen()
    {
        _gehalten.Clear();
        Maus = null;
        for (var i = _finger.Count - 1; i >= 0; i--) FingerMelden(_finger[i].Id, _finger[i].Position, Phase.Ende);
    }

    internal void BildEnde()
    {
        _gerade.Clear();
        for (var i = _finger.Count - 1; i >= 0; i--)
        {
            var f = _finger[i];
            if (f.Phase == Phase.Ende) _finger.RemoveAt(i);
            else _finger[i] = f with { Phase = _endeFolgt.Remove(f.Id) ? Phase.Ende : Phase.Gehalten };
        }
    }
}
