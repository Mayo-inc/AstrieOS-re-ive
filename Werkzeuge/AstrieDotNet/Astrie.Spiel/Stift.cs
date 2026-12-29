using System.Numerics;
using System.Runtime.InteropServices;

namespace AstrieOS.Spiele;

/// <summary>Farbe als RGBA, je 8 Bit. Im Speicher liegt Rot zuerst.</summary>
public readonly struct Farbe(byte r, byte g, byte b, byte a = 255)
{
    public readonly uint Wert = r | (uint)g << 8 | (uint)b << 16 | (uint)a << 24;

    public static readonly Farbe Weiss = new(255, 255, 255);
    public static readonly Farbe Schwarz = new(0, 0, 0);
    public static readonly Farbe Durchsichtig = new(0, 0, 0, 0);

    public byte R => (byte)Wert;
    public byte G => (byte)(Wert >> 8);
    public byte B => (byte)(Wert >> 16);
    public byte A => (byte)(Wert >> 24);

    /// <summary>Aus „#rrggbb“ oder „#rrggbbaa“, wie im CSS.</summary>
    public static Farbe Hex(string hex)
    {
        var h = hex.AsSpan().TrimStart('#');
        if (h.Length is not (6 or 8)) throw new ArgumentException("Erwartet #rrggbb oder #rrggbbaa.", nameof(hex));
        var w = uint.Parse(h, System.Globalization.NumberStyles.HexNumber);
        if (h.Length == 6) w = w << 8 | 255;
        return new((byte)(w >> 24), (byte)(w >> 16), (byte)(w >> 8), (byte)w);
    }

    /// <summary>Gleiche Farbe, Deckkraft mal <paramref name="faktor"/> (0 bis 1).</summary>
    public Farbe MalAlpha(float faktor) =>
        faktor >= 1 ? this : new(R, G, B, (byte)(A * Math.Clamp(faktor, 0, 1) + 0.5f));

    /// <summary>Zwischen zwei Farben, t = 0 ist <paramref name="a"/>.</summary>
    public static Farbe Mischen(Farbe a, Farbe b, float t)
    {
        t = Math.Clamp(t, 0, 1);
        static byte M(byte x, byte y, float t) => (byte)(x + (y - x) * t + 0.5f);
        return new(M(a.R, b.R, t), M(a.G, b.G, t), M(a.B, b.B, t), M(a.A, b.A, t));
    }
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
    public float U0, V0, U1, V1;   // Ausschnitt im Bild, 0 bis 1. Bei Formen: U0 = -1, V0 = Weichheit, U1 = Eckenradius, V1 = Linienbreite
    public uint Farbe;
}

/// <summary>
/// Aufeinanderfolgende Sprites mit demselben Bild und Ausschnitt: ein Zeichenaufruf (24 Byte).
/// Formen lesen nie aus dem Bild, darum schließen sie sich jedem Stapel an.
/// </summary>
[StructLayout(LayoutKind.Sequential, Pack = 4)]
public struct Stapel
{
    public const int Bytes = 24;

    public int Bild;
    public int Anzahl;

    /// <summary>Nur innerhalb dieses Rechtecks zeichnen (Spiel-Einheiten). Breite unter 0: überall.</summary>
    public float AusX, AusY, AusBreite, AusHoehe;
}

/// <summary>Schriftstärke von Google Sans.</summary>
public enum Schnitt { Normal, Mittel, Halbfett, Fett }

/// <summary>Sammelt alles, was in einem Bild gezeichnet wird. Später Gezeichnetes liegt oben.</summary>
public sealed class Stift
{
    private const int MaxTexte = 400; // der Code-Editor zeichnet jedes Zeichen als eigenes Bild

    private const int SymbolArt = -1; // statt eines Schnitts im Schlüssel: Symbole liegen mit den Texten zusammen
    private readonly Dictionary<(string, float, int), (Bild? Bild, int Benutzt)> _texte = [];
    private Flaeche? _ausschnitt;
    private IPlattform? _plattform;
    private int _bildNummer;
    private Sprite[] _sprites = new Sprite[1024];
    private Stapel[] _stapel = new Stapel[16];
    private int _anzahl;
    private int _stapelAnzahl;

    public Farbe Hintergrund { get; set; } = Farbe.Schwarz;

    /// <summary>Zählt weiter, wenn Texte neu entstehen (andere Auflösung): Gemerkte Textmaße gelten dann nicht mehr.</summary>
    internal int Auflage { get => _auflage + _schriftWechsel; private set => _auflage = value - _schriftWechsel; }

    private int _auflage;
    private static int _schriftWechsel, _hauptschrift;

    /// <summary>
    /// Andere Schrift für alles, was mit einem der vier <see cref="Schnitt"/>e gezeichnet wird: Nummer einer Schrift der
    /// Plattform (Android: <c>EigeneSchrift.Anmelden</c>), 0 = die mitgelieferte.
    /// </summary>
    public static int Hauptschrift
    {
        get => _hauptschrift;
        set
        {
            if (_hauptschrift == value) return;
            _hauptschrift = value;
            _schriftWechsel++; // gemerkte Textmaße gelten nicht mehr
        }
    }

    private static Schnitt Wirklich(Schnitt s) => _hauptschrift > 0 && (uint)s < 4 ? (Schnitt)(_hauptschrift + 4 + (int)s) : s;

    // Eine deckende Fläche über den ganzen Bildschirm wird zur Farbe, mit der das Bild beginnt. Was darunter lag, fällt weg.
    private Farbe? _grund;
    private Vector2 _flaeche;
    internal Farbe Untergrund => _grund ?? Hintergrund;

    private bool Deckt(Vector2 mitte, Vector2 g)
    {
        const float Luft = 0.02f;
        bool Voll(Vector2 von, Vector2 bis) => von.X <= Luft && von.Y <= Luft && bis.X >= _flaeche.X - Luft && bis.Y >= _flaeche.Y - Luft;
        return _flaeche.X > 0 && Voll(mitte - g / 2, mitte + g / 2) && (_ausschnitt is not { } a || Voll(a.Ecke, a.Ecke + a.Groesse));
    }

    /// <summary>Alles danach Gezeichnete nur innerhalb dieses Rechtecks (null = überall). Gilt bis zum nächsten Setzen.</summary>
    public Flaeche? Ausschnitt
    {
        get => _ausschnitt;
        set => _ausschnitt = value;
    }

    private (Vector2 Mitte, float Winkel, float Cos, float Sin)? _drehung;

    /// <summary>
    /// Alles danach Gezeichnete um diesen Punkt (Spiel-Einheiten) drehen, auch Texte und Symbole. Gilt bis
    /// <see cref="Gerade"/>. Der <see cref="Ausschnitt"/> dreht sich nicht mit.
    /// </summary>
    /// <param name="winkel">Bogenmaß, im Uhrzeigersinn.</param>
    public void Drehen(Vector2 mitte, float winkel) => _drehung = winkel == 0 ? null : (mitte, winkel, MathF.Cos(winkel), MathF.Sin(winkel));

    public void Gerade() => _drehung = null;

    private void Gedreht(ref Sprite s)
    {
        if (_drehung is not { } d) return;
        var (x, y) = (s.X - d.Mitte.X, s.Y - d.Mitte.Y);
        (s.X, s.Y) = (d.Mitte.X + x * d.Cos - y * d.Sin, d.Mitte.Y + x * d.Sin + y * d.Cos);
        s.Drehung += d.Winkel;
    }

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
        s.U0 = bild.U0;
        s.V0 = bild.V0;
        s.U1 = bild.U1;
        s.V1 = bild.V1;
        s.Farbe = farbe.Wert;
        Gedreht(ref s);
    }

    /// <param name="radius">Runde Ecken.</param>
    /// <param name="rand">Nur eine Linie in dieser Breite, 0 = gefüllt.</param>
    /// <param name="weich">So viele Einheiten weicher Übergang am Rand, etwa für Schatten. Die Form wird dafür außen um die Hälfte größer.</param>
    public void Rechteck(Vector2 mitte, Vector2 groesse, Farbe farbe, float radius = 0, float rand = 0, float drehung = 0, float weich = 0)
    {
        // Mehrere Seiten liegen übereinander und füllen jede den ganzen Bildschirm: Das kostete mehr als alles darauf
        if (farbe.A == 255 && drehung == 0 && _drehung == null)
        {
            if (radius <= 0 && rand <= 0 && weich <= 0 && Deckt(mitte, groesse)) { (_anzahl, _stapelAnzahl, _grund) = (0, 0, farbe); return; }
            if (_anzahl == 0 && farbe.Wert == Untergrund.Wert && _flaeche.X > 0) return; // auf derselben Farbe nicht zu sehen
        }
        ref var s = ref Naechster(0);
        s.X = mitte.X;
        s.Y = mitte.Y;
        s.Breite = groesse.X;
        s.Hoehe = groesse.Y;
        s.Drehung = drehung;
        s.U0 = -1;
        s.V0 = Math.Max(0, weich);
        s.U1 = Math.Min(radius, Math.Min(groesse.X, groesse.Y) / 2);
        s.V1 = rand;
        s.Farbe = farbe.Wert;
        Gedreht(ref s);
    }

    public void Kreis(Vector2 mitte, float radius, Farbe farbe, float rand = 0, float weich = 0) =>
        Rechteck(mitte, new Vector2(radius * 2), farbe, radius, rand, 0, weich);

    /// <summary>Weicher Schatten unter einem abgerundeten Rechteck.</summary>
    public void Schatten(Vector2 mitte, Vector2 groesse, float radius, float weich, Farbe farbe) =>
        Rechteck(mitte, groesse, farbe, radius, 0, 0, weich);

    /// <summary>Eine Zeile Text, an <paramref name="mitte"/> ausgerichtet.</summary>
    /// <param name="skala">
    /// Fertiges Textbild vergrößern oder verkleinern, etwa für einen Knopf, der beim Drücken schrumpft.
    /// Anders als eine neue <paramref name="groesse"/> legt das kein neues Bild an.
    /// </param>
    public void Text(string text, Vector2 mitte, float groesse, Farbe farbe, float skala = 1, Schnitt schnitt = Schnitt.Halbfett)
    {
        if (TextBild(text, groesse, schnitt) is not { } bild) return;
        Bild(bild, mitte, new Vector2(bild.Breite, bild.Hoehe) * skala, 0, farbe);
    }

    /// <summary>Wie groß wird dieser Text? Legt das Bild dafür schon an, das spätere Zeichnen kostet dann nichts mehr.</summary>
    public Vector2 TextMessen(string text, float groesse, Schnitt schnitt = Schnitt.Halbfett)
    {
        if (text.Length == 0 || _plattform == null) return Vector2.Zero;
        var art = (int)Wirklich(schnitt);
        // Steht er schon da, weiß es das Bild. Sonst nur messen: Beim Umbrechen und außerhalb des Bildschirms braucht es keins
        ref var eben = ref Eben(text, art);
        if (ReferenceEquals(eben.Inhalt, text) && eben.Groesse == groesse && eben.Art == art && eben.Bild is { } da) return new(da.Breite, da.Hoehe);
        if (_plattform.TextMass(text, groesse, (Schnitt)art) is { } mass) return mass;
        return TextBild(text, groesse, schnitt) is { } bild ? new Vector2(bild.Breite, bild.Hoehe) : Vector2.Zero;
    }

    /// <summary>Das Bild eines Textes schon anlegen, bevor er gebraucht wird: Dann kostet das erste Zeigen nichts mehr.</summary>
    public void TextVorbereiten(string text, float groesse, Schnitt schnitt = Schnitt.Halbfett) => TextBild(text, groesse, schnitt);

    /// <summary>
    /// SVG-Symbol, an <paramref name="mitte"/> ausgerichtet, eingefärbt mit <paramref name="farbe"/> (am besten mit weißen
    /// Symbolen). Liefert die Plattform keins, bleibt die Stelle leer.
    /// </summary>
    public void Symbol(string svg, Vector2 mitte, float groesse, Farbe farbe, float skala = 1)
    {
        if (svg.Length == 0 || _plattform == null) return;
        if (Holen(svg, groesse, SymbolArt) is not { } bild) return;
        Bild(bild, mitte, new Vector2(groesse * skala), 0, farbe);
    }

    /// <summary>Breite ohne den Rand des Textbildes, nur gemessen (kein Bild). Für Cursor und Markierung.</summary>
    public float TextBreite(string text, float groesse, Schnitt schnitt = Schnitt.Halbfett) =>
        text.Length == 0 || _plattform == null ? 0 : _plattform.TextBreite(text, groesse, Wirklich(schnitt));

    /// <summary>So viele Textbilder liegen gerade bereit.</summary>
    public int TexteImSpeicher => _texte.Count;

    private Bild? TextBild(string text, float groesse, Schnitt schnitt) =>
        text.Length == 0 || _plattform == null ? null : Holen(text, groesse, (int)Wirklich(schnitt));

    // Dasselbe oft im selben Bild (tausende Kreise mit Ziffern): gleich nehmen, ohne jedes Mal den ganzen Text zu vergleichen
    private readonly (string? Inhalt, float Groesse, int Art, int Nummer, Bild? Bild)[] _eben = new (string?, float, int, int, Bild?)[64];

    private ref (string? Inhalt, float Groesse, int Art, int Nummer, Bild? Bild) Eben(string inhalt, int art) =>
        ref _eben[(System.Runtime.CompilerServices.RuntimeHelpers.GetHashCode(inhalt) ^ art) & 63];

    private Bild? Holen(string inhalt, float groesse, int art)
    {
        ref var eben = ref Eben(inhalt, art);
        if (ReferenceEquals(eben.Inhalt, inhalt) && eben.Groesse == groesse && eben.Art == art && eben.Nummer == _bildNummer) return eben.Bild;
        var schluessel = (inhalt, groesse, art);
        var bild = _texte.TryGetValue(schluessel, out var da) ? da.Bild
            : art == SymbolArt ? _plattform!.SymbolErstellen(inhalt, groesse) : _plattform!.TextErstellen(inhalt, groesse, (Schnitt)art);
        _texte[schluessel] = (bild, _bildNummer);
        eben = (inhalt, groesse, art, _bildNummer, bild);
        return bild;
    }

    internal void Verbinden(IPlattform plattform) => _plattform = plattform;

    /// <summary>Textbilder wegwerfen: alle (neue Auflösung) oder nur die ältesten, bis <paramref name="behalten"/> übrig sind.</summary>
    internal void TexteFreigeben(bool alle, int behalten = 0)
    {
        if (alle) Auflage++;
        Array.Clear(_eben);
        var alte = alle ? _texte.ToList() : [.. _texte.Where(t => t.Value.Benutzt != _bildNummer).OrderBy(t => t.Value.Benutzt).Take(_texte.Count - behalten)];
        foreach (var (schluessel, (bild, _)) in alte)
        {
            if (bild != null) _plattform!.BildFreigeben(bild);
            _texte.Remove(schluessel);
        }
    }

    private int _raeumenAb = MaxTexte;

    /// <summary>
    /// Nach dem Zeichnen: Ein Zähler erzeugt ständig neue Texte, die alten dürfen sich nicht stapeln. Nur die ältesten gehen,
    /// sonst entstünde beim Zurückscrollen alles auf einmal neu.
    /// </summary>
    internal void BildEnde()
    {
        if (_texte.Count > _raeumenAb)
        {
            TexteFreigeben(alle: false, MaxTexte * 3 / 4);
            _raeumenAb = Math.Max(MaxTexte, _texte.Count + 50); // stehen so viele zugleich da, nicht in jedem Bild neu suchen
        }
        _bildNummer++;
    }

    internal void Leeren(Vector2 flaeche = default)
    {
        (_grund, _flaeche) = (null, flaeche);
        _anzahl = 0;
        _stapelAnzahl = 0;
        _ausschnitt = null;
        _drehung = null;
    }

    private ref Sprite Naechster(int bild)
    {
        if (_anzahl == _sprites.Length) Array.Resize(ref _sprites, _anzahl * 2);
        var aus = _ausschnitt is { } a ? a : new Flaeche(Vector2.Zero, new Vector2(-1));
        ref var letzter = ref _stapelAnzahl > 0 ? ref _stapel[_stapelAnzahl - 1] : ref _leer;
        var gleicherAusschnitt = _stapelAnzahl > 0 && letzter.AusX == aus.Ecke.X && letzter.AusY == aus.Ecke.Y &&
            letzter.AusBreite == aus.Groesse.X && letzter.AusHoehe == aus.Groesse.Y;
        // Bild 0 (Formen) passt zu jedem Stapel, und ein Stapel nur aus Formen nimmt das nächste Bild an
        if (gleicherAusschnitt && (bild == 0 || letzter.Bild == bild || letzter.Bild == 0))
        {
            if (bild != 0) letzter.Bild = bild;
        }
        else
        {
            if (_stapelAnzahl == _stapel.Length) Array.Resize(ref _stapel, _stapelAnzahl * 2);
            _stapel[_stapelAnzahl++] = new Stapel { Bild = bild, AusX = aus.Ecke.X, AusY = aus.Ecke.Y, AusBreite = aus.Groesse.X, AusHoehe = aus.Groesse.Y };
        }
        _stapel[_stapelAnzahl - 1].Anzahl++;
        return ref _sprites[_anzahl++];
    }

    private Stapel _leer;
}
