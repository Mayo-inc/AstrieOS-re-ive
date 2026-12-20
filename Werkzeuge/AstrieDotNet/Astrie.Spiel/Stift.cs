using System.Numerics;
using System.Runtime.InteropServices;

namespace AstrieOS.Spiele;

/// <summary>Farbe als RGBA, je 8 Bit. Im Speicher liegt Rot zuerst.</summary>
public readonly struct Farbe(byte r, byte g, byte b, byte a = 255)
{
    public readonly uint Wert = r | (uint)g << 8 | (uint)b << 16 | (uint)a << 24;

    public static readonly Farbe Weiss = new(255, 255, 255);
    public static readonly Farbe Schwarz = new(0, 0, 0);
}

/// <summary>
/// Ein Sprite, so wie ihn die Grafikkarte bekommt (40 Byte). Reihenfolge und Größe müssen zu den
/// Zeichnern der Plattformen passen, siehe JavaScript/Astrie framework/Spiel_zeichner.js.
/// </summary>
[StructLayout(LayoutKind.Sequential, Pack = 4)]
public struct Sprite
{
    public const int Bytes = 40;

    public float X, Y;             // Mitte
    public float Breite, Hoehe;
    public float Drehung;          // Bogenmaß
    public float U0, V0, U1, V1;   // Ausschnitt im Bild, 0 bis 1. Bei Formen: U0 = -1, U1 = Eckenradius, V1 = Linienbreite
    public uint Farbe;
}

/// <summary>Aufeinanderfolgende Sprites mit demselben Bild: ein Zeichenaufruf.</summary>
[StructLayout(LayoutKind.Sequential, Pack = 4)]
public struct Stapel
{
    public int Bild;
    public int Anzahl;
}

/// <summary>Sammelt alles, was in einem Bild gezeichnet wird. Später Gezeichnetes liegt oben.</summary>
public sealed class Stift
{
    private const int MaxTexte = 128;

    private readonly Dictionary<(string, float), (Bild Bild, int Benutzt)> _texte = [];
    private IPlattform? _plattform;
    private int _bildNummer;
    private Sprite[] _sprites = new Sprite[1024];
    private Stapel[] _stapel = new Stapel[16];
    private int _anzahl;
    private int _stapelAnzahl;

    public Farbe Hintergrund { get; set; } = Farbe.Schwarz;

    public ReadOnlySpan<Sprite> Sprites => _sprites.AsSpan(0, _anzahl);
    public ReadOnlySpan<Stapel> Stapel => _stapel.AsSpan(0, _stapelAnzahl);

    public void Bild(Bild bild, Vector2 mitte) =>
        Bild(bild, mitte, new Vector2(bild.Breite, bild.Hoehe), 0, Farbe.Weiss);

    public void Bild(Bild bild, Vector2 mitte, Vector2 groesse, float drehung, Farbe farbe)
    {
        ref var s = ref Naechster(bild.Nummer);
        s.X = mitte.X;
        s.Y = mitte.Y;
        s.Breite = groesse.X;
        s.Hoehe = groesse.Y;
        s.Drehung = drehung;
        s.U0 = 0;
        s.V0 = 0;
        s.U1 = 1;
        s.V1 = 1;
        s.Farbe = farbe.Wert;
    }

    /// <param name="radius">Runde Ecken.</param>
    /// <param name="rand">Nur eine Linie in dieser Breite, 0 = gefüllt.</param>
    public void Rechteck(Vector2 mitte, Vector2 groesse, Farbe farbe, float radius = 0, float rand = 0, float drehung = 0)
    {
        ref var s = ref Naechster(0);
        s.X = mitte.X;
        s.Y = mitte.Y;
        s.Breite = groesse.X;
        s.Hoehe = groesse.Y;
        s.Drehung = drehung;
        s.U0 = -1;
        s.V0 = 0;
        s.U1 = Math.Min(radius, Math.Min(groesse.X, groesse.Y) / 2);
        s.V1 = rand;
        s.Farbe = farbe.Wert;
    }

    public void Kreis(Vector2 mitte, float radius, Farbe farbe, float rand = 0) =>
        Rechteck(mitte, new Vector2(radius * 2), farbe, radius, rand);

    /// <summary>Eine Zeile Text, an <paramref name="mitte"/> ausgerichtet.</summary>
    public void Text(string text, Vector2 mitte, float groesse, Farbe farbe)
    {
        if (text.Length == 0 || _plattform == null) return;
        var schluessel = (text, groesse);
        var bild = _texte.TryGetValue(schluessel, out var da) ? da.Bild : _plattform.TextErstellen(text, groesse);
        _texte[schluessel] = (bild, _bildNummer);
        Bild(bild, mitte, new Vector2(bild.Breite, bild.Hoehe), 0, farbe);
    }

    internal void Verbinden(IPlattform plattform) => _plattform = plattform;

    /// <summary>Textbilder wegwerfen: alle (neue Auflösung) oder nur die gerade unbenutzten.</summary>
    internal void TexteFreigeben(bool alle)
    {
        foreach (var (schluessel, (bild, benutzt)) in _texte.ToArray())
        {
            if (!alle && benutzt == _bildNummer) continue;
            _plattform!.BildFreigeben(bild);
            _texte.Remove(schluessel);
        }
    }

    /// <summary>Nach dem Zeichnen: Ein Zähler erzeugt ständig neue Texte, die alten dürfen sich nicht stapeln.</summary>
    internal void BildEnde()
    {
        if (_texte.Count > MaxTexte) TexteFreigeben(alle: false);
        _bildNummer++;
    }

    internal void Leeren()
    {
        _anzahl = 0;
        _stapelAnzahl = 0;
    }

    private ref Sprite Naechster(int bild)
    {
        if (_anzahl == _sprites.Length) Array.Resize(ref _sprites, _anzahl * 2);
        if (_stapelAnzahl == 0 || _stapel[_stapelAnzahl - 1].Bild != bild)
        {
            if (_stapelAnzahl == _stapel.Length) Array.Resize(ref _stapel, _stapelAnzahl * 2);
            _stapel[_stapelAnzahl++] = new Stapel { Bild = bild };
        }
        _stapel[_stapelAnzahl - 1].Anzahl++;
        return ref _sprites[_anzahl++];
    }
}
