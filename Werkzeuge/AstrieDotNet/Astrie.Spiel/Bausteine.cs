using System.Numerics;

namespace AstrieOS.Spiele;

/// <summary>
/// Gemeinsame Design-Werte: die Farben des gewählten Touch-Designs von AstrieOS (<see cref="Design"/>, aus dem CSS
/// erzeugt) und feste Maße. <see cref="Design"/> umstellen färbt alles beim nächsten Bild um.
/// </summary>
public static class Stil
{
    /// <summary>Aktuelles Design. Standard: Material, dunkel, feste Farben.</summary>
    public static Design Design { get; set; } = Design.Laden();

    public static Farbe Grund => Design.S;
    public static Farbe Tief => Farbe.Mischen(Design.S, Design.Dunkel ? Farbe.Schwarz : Design.T, Design.Dunkel ? 0.35f : 0.06f);
    public static Farbe Flaeche => Design.S1;
    public static Farbe Flaeche2 => Design.S2;
    public static Farbe Linie => Design.S3;
    public static Farbe Knopf => Design.Pc;
    public static Farbe AufKnopf => Design.OnPc;
    public static Farbe KnopfUeber => Farbe.Mischen(Design.Pc, Design.OnPc, 0.08f);
    public static Farbe Akzent => Design.P;
    public static Farbe AkzentUeber => Farbe.Mischen(Design.P, Farbe.Weiss, 0.2f);
    public static Farbe AufAkzent => Design.OnP;
    public static Farbe Text => Design.T;
    public static Farbe TextLeise => Design.T2;
    public static Farbe TextSchwach => Design.T2.MalAlpha(0.75f);
    public static Farbe Blau => Design.Info;
    public static Farbe Gruen => Design.Ok;
    public static Farbe Gelb => Design.Warnung;
    public static Farbe Rot => Design.Fehler;

    public const float KnopfHoehe = 52, KnopfRadius = 26, Rundung = 18, Abstand = 12;
    public const float TextKlein = 14, TextNormal = 16, TextGross = 22, Titel = 32;

    /// <summary>Wie lange Rückmeldungen dauern, in Sekunden.</summary>
    public static float Schnell => 0.12f / Tempo;
    public static float Mittel => 0.3f / Tempo;
    public static float Langsam => 0.5f / Tempo;

    /// <summary>Tempo der Rückmeldungen: 1 = normal, 2 = doppelt so schnell.</summary>
    public static float Tempo { get; set => field = Math.Clamp(value, 0.25f, 4); } = 1;

    /// <summary>Wie stark Bausteine nachfedern (<see cref="Objekt.SkalierenAuf"/> mit <see cref="Kurve.AusElastisch"/>): 0 = gar nicht, 1 = normal.</summary>
    public static float Federung { get; set => field = Math.Clamp(value, 0, 3); } = 1;
}

/// <summary>Ein Symbol aus einer SVG-Datei (Material Symbols), quadratisch und eingefärbt.</summary>
public class Symbol : Objekt
{
    public Symbol(string svg, float groesse = 24, Farbe? farbe = null)
    {
        Svg = svg;
        Groesse = new Vector2(groesse);
        _farbe = farbe;
    }

    private Farbe? _farbe;

    public string Svg { get; set; }

    /// <summary>Ohne eigene Farbe folgt es dem Text des aktuellen Designs.</summary>
    public Farbe Farbe
    {
        get => _farbe ?? Stil.Text;
        set => _farbe = value;
    }

    protected override Bedeutung Bedeutung => Beschreibung != null ? Bedeutung.Bild : Bedeutung.Keine;

    protected override void Malen(Pinsel p)
    {
        var g = Math.Min(Mass.X, Mass.Y);
        p.Stift.Symbol(Svg, p.Lage.Abbilden(Mass / 2), g, Farbe.MalAlpha(p.Alpha), p.Lage.Skala);
    }
}

/// <summary>Ein Rechteck oder Kreis (großer <see cref="Radius"/>), gefüllt oder nur als Linie.</summary>
public class Kasten : Objekt
{
    public Kasten() { }

    public Kasten(Farbe farbe, float radius = 0) => (Farbe, Radius) = (farbe, radius);

    public Farbe Farbe { get; set; } = Farbe.Weiss;
    public float Radius { get; set; }

    /// <summary>Linienbreite, 0 = gefüllt.</summary>
    public float Rand { get; set; }

    /// <summary>Drehung um die Mitte, Bogenmaß.</summary>
    public float Drehung { get; set; }

    protected override void Malen(Pinsel p)
    {
        if (Drehung == 0) p.Rechteck(Vector2.Zero, Mass, Farbe, Radius, Rand);
        else p.Stift.Rechteck(p.Lage.Abbilden(Mass / 2), Mass * p.Lage.Skala, Farbe.MalAlpha(p.Alpha), Radius * p.Lage.Skala, Rand * p.Lage.Skala, Drehung);
    }
}

/// <summary>
/// Text. Ist so groß wie der Text, außer man setzt <see cref="Objekt.AutoGroesse"/> anders. Mit fester oder relativer
/// Breite (etwa <c>Relativ = Achsen.X, Groesse = new(1, 0), AutoGroesse = Achsen.Y</c>) bricht er zwischen Wörtern um.
/// </summary>
public class Schrift : Objekt
{
    private string _text;
    private readonly List<string> _zeilen = [];
    private float _zeilenHoehe, _breiteste;
    private (string? Text, float Groesse, Schnitt Schnitt, float Breite, int Auflage) _umbruchFuer;

    public Schrift(string text, float groesse = Stil.TextNormal, Farbe? farbe = null)
    {
        _text = text;
        Schriftgroesse = groesse;
        _farbe = farbe;
        AutoGroesse = Achsen.Beide;
    }

    private Farbe? _farbe;

    public string Text
    {
        get => _text;
        set => _text = value ?? "";
    }

    public float Schriftgroesse { get; set; }

    /// <summary>Ohne eigene Farbe folgt sie dem Text des aktuellen Designs.</summary>
    public Farbe Farbe
    {
        get => _farbe ?? Stil.Text;
        set => _farbe = value;
    }

    public Schnitt Schnitt { get; set; } = Schnitt.Halbfett;

    /// <summary>Wo der Text in einer festen Breite steht: 0 links, 0,5 Mitte, 1 rechts.</summary>
    public float Bund { get; set; }

    /// <summary>Für Vorleseprogramme eine Überschrift (TalkBack springt von Überschrift zu Überschrift).</summary>
    public bool Ueberschrift { get; set; }

    protected override Bedeutung Bedeutung => _text.Length == 0 ? Bedeutung.Keine : Ueberschrift ? Bedeutung.Ueberschrift : Bedeutung.Text;

    protected override string? Vorlesetext => _text;

    protected override Vector2 Eigengroesse(Stift s, Vector2 vorgabe)
    {
        Umbrechen(s, AutoGroesse.HasFlag(Achsen.X) ? float.PositiveInfinity : vorgabe.X);
        return new Vector2(_breiteste, _zeilen.Count * _zeilenHoehe);
    }

    /// <summary>
    /// Wörter auf Zeilen verteilen. Ein Wort, das allein zu breit ist, bekommt seine eigene Zeile. Nur neu, wenn sich
    /// etwas daran ändert: Jedes Bild jeden Text zu messen war am Handy der größte Posten.
    /// </summary>
    private void Umbrechen(Stift s, float breite)
    {
        var fuer = (_text, Schriftgroesse, Schnitt, breite, s.Auflage);
        if (fuer == _umbruchFuer) return;
        _umbruchFuer = fuer;
        Verteilen(s, breite);
        _breiteste = 0;
        foreach (var z in _zeilen) _breiteste = Math.Max(_breiteste, s.TextMessen(z, Schriftgroesse, Schnitt).X);
    }

    private void Verteilen(Stift s, float breite)
    {
        _zeilen.Clear();
        _zeilenHoehe = s.TextMessen("Ag", Schriftgroesse, Schnitt).Y;
        if (s.TextMessen(_text, Schriftgroesse, Schnitt).X <= breite || !_text.Contains(' '))
        {
            _zeilen.Add(_text);
            return;
        }
        var zeile = "";
        foreach (var wort in _text.Split(' ', StringSplitOptions.RemoveEmptyEntries))
        {
            var probe = zeile.Length == 0 ? wort : zeile + " " + wort;
            if (zeile.Length > 0 && s.TextMessen(probe, Schriftgroesse, Schnitt).X > breite)
            {
                _zeilen.Add(zeile);
                zeile = wort;
            }
            else zeile = probe;
        }
        if (zeile.Length > 0) _zeilen.Add(zeile);
    }

    protected override void Malen(Pinsel p)
    {
        if (AutoGroesse == Achsen.Keine) Umbrechen(p.Stift, Mass.X); // sonst schon beim Anordnen geschehen
        var oben = (Mass.Y - _zeilen.Count * _zeilenHoehe) / 2;
        for (var i = 0; i < _zeilen.Count; i++)
        {
            var g = p.Stift.TextMessen(_zeilen[i], Schriftgroesse, Schnitt);
            p.Text(_zeilen[i], new Vector2(g.X / 2 + (Mass.X - g.X) * Bund, oben + (i + 0.5f) * _zeilenHoehe), Schriftgroesse, Farbe, Schnitt);
        }
    }
}

/// <summary>
/// Knopf im Stil von AstrieOS: schrumpft beim Drücken, federt beim Loslassen zurück und leuchtet unter der Maus.
/// Ein Klick zählt nur, wenn der Finger auf dem Knopf losgelassen wird.
/// </summary>
public class Knopf : Objekt
{
    private float _licht;      // helle Schicht beim Drücken und unter der Maus
    private bool _gedrueckt;

    public Knopf(string text, Action? klick = null)
    {
        Text = text;
        Klick = klick;
        Interaktiv = true;
        Fokussierbar = true;
        Groesse = new Vector2(0, Stil.KnopfHoehe);
        AutoGroesse = Achsen.X;
    }

    /// <summary>Enter oder Leertaste mit Fokus (Tab) klickt.</summary>
    protected override bool TasteGedrueckt(string taste)
    {
        if (taste is not ("Enter" or "NumpadEnter" or "Space") || !Aktiv) return false;
        SkalierenAuf(0.94f, Stil.Schnell).Dann(() => SkalierenAuf(1, Stil.Langsam, Kurve.AusElastisch));
        Klick?.Invoke();
        return true;
    }

    public string Text { get; set; }
    public Action? Klick { get; set; }

    /// <summary>Hauptknopf: hell in der Akzentfarbe, wie der erste Knopf in Spielmenüs.</summary>
    public bool Haupt { get; set; }

    /// <summary>Ohne Hintergrund, nur Text. Für „Zurück“ oder Nebensachen.</summary>
    public bool Leise { get; set; }

    public bool Aktiv { get; set; } = true;
    public float Schriftgroesse { get; set; } = Stil.TextNormal;
    public float Radius { get; set; } = Stil.KnopfRadius;

    /// <summary>Platz links und rechts vom Text, wenn der Knopf so breit wie sein Text ist.</summary>
    public float Polster { get; set; } = Stil.KnopfRadius;

    /// <summary>Kleine zweite Zeile unter dem Text, etwa ein Messwert.</summary>
    public string? Unterzeile { get; set; }

    /// <summary>Eigene Farbe statt der aus dem <see cref="Stil"/>.</summary>
    public Farbe? Farbe { get; set; }

    public bool Gedrueckt => _gedrueckt;

    protected override Bedeutung Bedeutung => Bedeutung.Knopf;
    protected override string? Vorlesetext => Unterzeile is { Length: > 0 } u ? $"{Text}, {u}" : Text;
    protected override bool Bedienbar => Aktiv;

    protected override bool Aktivieren()
    {
        if (!Aktiv) return false;
        Klick?.Invoke();
        return true;
    }

    protected override Vector2 Eigengroesse(Stift s, Vector2 vorgabe) =>
        new(s.TextMessen(Text, Schriftgroesse).X + 2 * Polster, Stil.KnopfHoehe);

    protected override void Malen(Pinsel p)
    {
        var aus = Aktiv ? 1 : 0.4f;
        var grund = Farbe ?? (Haupt ? Stil.Akzent : Stil.Knopf);
        var schrift = Farbe == null ? (Haupt ? Stil.AufAkzent : Stil.AufKnopf) : Stil.Text;
        if (!Leise) p.Rechteck(Vector2.Zero, Mass, grund.MalAlpha(aus), Radius);
        if (_licht > 0.001f) p.Rechteck(Vector2.Zero, Mass, (Haupt ? AstrieOS.Spiele.Farbe.Weiss : Stil.Akzent).MalAlpha(_licht * aus), Radius);
        // Fokusring wie :focus-visible in AstrieOS, nur mit Tab erreichbar (Tippen gibt Knöpfen keinen Fokus)
        if (HatFokus) p.Rechteck(new Vector2(-4), Mass + new Vector2(8), Stil.Text, Radius + 4, 2.5f);
        if (Unterzeile is { Length: > 0 } unter)
        {
            p.Text(Text, new Vector2(Mass.X / 2, Mass.Y / 2 - 9), Schriftgroesse, schrift.MalAlpha(aus));
            p.Text(unter, new Vector2(Mass.X / 2, Mass.Y / 2 + 12), Stil.TextKlein - 2, schrift.MalAlpha(0.75f * aus));
        }
        else p.Text(Text, Mass / 2, Schriftgroesse, (Leise ? Stil.Akzent : schrift).MalAlpha(aus));
    }

    protected override void FingerRunter(Vector2 ort)
    {
        if (!Aktiv) return;
        _gedrueckt = true;
        SkalierenAuf(0.94f, Stil.Schnell);
        LichtAuf(0.18f, Stil.Schnell);
    }

    protected override void FingerHoch(Vector2 ort, bool drin)
    {
        if (!_gedrueckt) return;
        Loslassen();
        if (drin && Aktiv) Klick?.Invoke();
    }

    protected override void FingerAbgebrochen()
    {
        if (_gedrueckt) Loslassen();
    }

    protected override void UeberGeaendert()
    {
        if (!_gedrueckt) LichtAuf(Ueber && Aktiv ? 0.08f : 0, Stil.Mittel);
    }

    private void Loslassen()
    {
        _gedrueckt = false;
        SkalierenAuf(1, Stil.Langsam + 0.2f, Kurve.AusElastisch);
        LichtAuf(Ueber ? 0.08f : 0, Stil.Mittel);
    }

    private void LichtAuf(float ziel, float dauer) =>
        Animieren("Licht", dauer, Kurve.AusQuint, () => { var von = _licht; return t => _licht = von + (ziel - von) * t; });
}
