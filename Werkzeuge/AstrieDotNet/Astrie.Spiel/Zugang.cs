using System.Numerics;

namespace AstrieOS.Spiele;

/// <summary>Was ein Objekt für Vorleseprogramme (TalkBack) ist.</summary>
public enum Bedeutung { Keine, Text, Ueberschrift, Knopf, Textfeld, Schalter, Bild, Liste }

public enum ZugangsAktion { Aktivieren, Vor, Zurueck }

/// <summary>Ein Eintrag für Vorleseprogramme: Ort in Spiel-Einheiten, Text, Zustand. Id bleibt für dasselbe Objekt gleich.</summary>
public readonly record struct ZugangsKnoten(int Id, int Eltern, Flaeche Ort, Bedeutung Bedeutung, string Text, bool Aktiv, bool? An, bool Fokus, bool Blaetterbar);

/// <summary>
/// Baut aus den Objekten eine flache Liste für Vorleseprogramme. Selbst gezeichnete Oberflächen sind für TalkBack
/// sonst unsichtbar: Es sieht nur eine große Fläche.
/// </summary>
internal sealed class Zugang
{
    private static int _naechsteId;
    private readonly Dictionary<int, Objekt> _objekte = [];
    private List<ZugangsKnoten> _letzte = [];

    /// <returns>Die neue Liste, oder null, wenn sie gleich geblieben ist.</returns>
    public List<ZugangsKnoten>? Sammeln(Gruppe wurzel, Objekt? fokus)
    {
        _objekte.Clear();
        var liste = new List<ZugangsKnoten>();
        Durchgehen(wurzel, -1, liste, fokus);
        if (liste.SequenceEqual(_letzte)) return null;
        _letzte = liste;
        return liste;
    }

    private void Durchgehen(Gruppe gruppe, int eltern, List<ZugangsKnoten> liste, Objekt? fokus)
    {
        foreach (var k in gruppe.Kinder)
        {
            if (!k.Gezeichnet || k.Alpha < 0.05f) continue;
            var id = eltern;
            if (k.ZugangsBedeutung is var b and not Bedeutung.Keine)
            {
                if (k.ZugangsId == 0) k.ZugangsId = Interlocked.Increment(ref _naechsteId);
                id = k.ZugangsId;
                _objekte[id] = k;
                liste.Add(new ZugangsKnoten(id, eltern, k.Bildschirm, b, k.ZugangsText ?? "", k.ZugangsAktiv, k.ZugangsAn, k == fokus, b == Bedeutung.Liste));
            }
            if (k is Gruppe g) Durchgehen(g, id, liste, fokus);
        }
    }

    public bool Ausfuehren(int id, ZugangsAktion aktion) => _objekte.TryGetValue(id, out var o) && o.ZugangAusfuehren(aktion);
}
