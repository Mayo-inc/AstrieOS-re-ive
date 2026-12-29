using System.Numerics;

namespace AstrieOS.Spiele;

/// <summary>
/// Gibt Finger und Maus an die Objekte unter <see cref="Spiel.Wurzel"/> weiter. Ein Finger gehört dem Objekt,
/// auf dem er aufsetzt, bis er losgelassen wird, auch wenn er hinausrutscht. Ein Elternteil darf ihn übernehmen
/// (<see cref="Objekt.Uebernehmen"/>), dann bekommt das Kind <see cref="Objekt.FingerAbgebrochen"/>.
/// </summary>
internal sealed class Verteiler
{
    private sealed class Zug(List<Objekt> kette, int besitzer, Vector2 start)
    {
        public readonly List<Objekt> Kette = kette;   // vom Treffer bis hinauf
        public int Besitzer = besitzer;
        public readonly Vector2 Start = start;
        public Vector2 Zuletzt = start;
    }

    private readonly Dictionary<int, Zug> _zuege = [];
    private readonly List<Objekt> _ueber = [], _neuUeber = [];

    public void Verteilen(Eingabe eingabe, Gruppe wurzel)
    {
        foreach (var f in eingabe.Finger)
        {
            if (f.Phase == Phase.Beginn)
            {
                if (_zuege.Remove(f.Id, out var alt)) alt.Kette[alt.Besitzer].MeldeAbbruch();
                var kette = new List<Objekt>();
                var getroffen = wurzel.Treffer(f.Position, kette);
                FokusNachTippen(wurzel.Besitzer, kette);
                if (!getroffen) continue;
                // Von außen nach innen fragen: Eine laufende Rolle hält an und nimmt den Finger, bevor ein Knopf darin auslöst
                var besitzer = 0;
                for (var i = kette.Count - 1; i >= 0; i--)
                    if (kette[i].FragBeruehrt()) { besitzer = i; break; }
                _zuege[f.Id] = new Zug(kette, besitzer, f.Position);
                kette[besitzer].MeldeRunter(Lokal(kette[besitzer], f.Position));
                continue;
            }
            if (!_zuege.TryGetValue(f.Id, out var zug)) continue;
            if (f.Position != zug.Zuletzt)
            {
                zug.Zuletzt = f.Position;
                var weg = f.Position - zug.Start;
                for (var i = zug.Besitzer + 1; i < zug.Kette.Count; i++)
                {
                    if (!zug.Kette[i].FragUebernehmen(weg)) continue;
                    zug.Kette[zug.Besitzer].MeldeAbbruch();
                    zug.Besitzer = i;
                    zug.Kette[i].MeldeRunter(Lokal(zug.Kette[i], zug.Start));
                    break;
                }
                zug.Kette[zug.Besitzer].MeldeZiehen(Lokal(zug.Kette[zug.Besitzer], f.Position));
            }
            if (f.Phase != Phase.Ende) continue;
            var o = zug.Kette[zug.Besitzer];
            if (f.Abgebrochen) o.MeldeAbbruch();
            else o.MeldeHoch(Lokal(o, f.Position), o.Gezeichnet && o.Bildschirm.Enthaelt(f.Position));
            _zuege.Remove(f.Id);
        }

        _neuUeber.Clear();
        if (eingabe.Maus is { } maus) wurzel.Treffer(maus, _neuUeber);
        foreach (var o in _ueber)
            if (!_neuUeber.Contains(o)) o.UeberSetzen(false);
        foreach (var o in _neuUeber) o.UeberSetzen(true);
        _ueber.Clear();
        _ueber.AddRange(_neuUeber);
    }

    /// <summary>Anhalten oder Fenster weg: Kein Knopf darf gedrückt hängen bleiben.</summary>
    public void Abbrechen()
    {
        foreach (var zug in _zuege.Values) zug.Kette[zug.Besitzer].MeldeAbbruch();
        _zuege.Clear();
        foreach (var o in _ueber) o.UeberSetzen(false);
        _ueber.Clear();
    }

    private static Vector2 Lokal(Objekt o, Vector2 bildschirm) => o.LetzteLage.Lokal(bildschirm);

    /// <summary>
    /// Tippen auf ein Textfeld holt den Fokus, Tippen woanders gibt ihn ab (Tastatur zu) – außer auf Objekte mit
    /// <see cref="Objekt.FokusNeutral"/>, etwa die Knöpfe „Kopieren“ und „Einfügen“ eines Textfelds.
    /// </summary>
    private static void FokusNachTippen(Spiel? spiel, List<Objekt> kette)
    {
        if (spiel == null || kette.Exists(o => o.FokusNeutral)) return;
        var ziel = kette.Find(o => o.Fokussierbar && o.WillTastatur);
        if (ziel == null && spiel.Fokus is { } f && kette.Contains(f)) return;
        spiel.FokusSetzen(ziel);
    }
}
