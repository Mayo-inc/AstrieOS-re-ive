using System.Numerics;

namespace AstrieOS.Spiele;

/// <summary>Hält andere Objekte. Was später hinzukommt, liegt oben.</summary>
public class Gruppe : Objekt
{
    private readonly List<Objekt> _kinder = [];

    public IReadOnlyList<Objekt> Kinder => _kinder;

    /// <summary>Abstand vom Rand zu den Kindern, rundum.</summary>
    public float Innen { get; set; }

    /// <summary>Gefüllter Hintergrund, mit <see cref="Radius"/> abgerundet.</summary>
    public Farbe? Hintergrund { get; set; }

    public float Radius { get; set; }

    /// <summary>Kinder nur innerhalb der eigenen Fläche zeichnen und anklicken, wie <c>overflow: hidden</c>.</summary>
    public bool Beschneiden { get; set; }

    public T Hinzufuegen<T>(T kind) where T : Objekt
    {
        ArgumentNullException.ThrowIfNull(kind);
        if (kind == this) throw new ArgumentException("Eine Gruppe kann sich nicht selbst enthalten.", nameof(kind));
        kind.Eltern?._kinder.Remove(kind);
        _kinder.Add(kind);
        kind.Eltern = this;
        return kind;
    }

    public void Hinzufuegen(params ReadOnlySpan<Objekt> kinder)
    {
        foreach (var k in kinder) Hinzufuegen<Objekt>(k);
    }

    public bool Entfernen(Objekt kind)
    {
        if (!_kinder.Remove(kind)) return false;
        kind.Eltern = null;
        return true;
    }

    public void Leeren()
    {
        foreach (var k in _kinder) k.Eltern = null;
        _kinder.Clear();
    }

    /// <summary>Alle Objekte darin, auch die Kinder der Kinder.</summary>
    public int AnzahlAlle()
    {
        var n = 0;
        foreach (var k in _kinder) n += 1 + (k is Gruppe g ? g.AnzahlAlle() : 0);
        return n;
    }

    protected override void Malen(Pinsel p)
    {
        if (Hintergrund is { } h) p.Rechteck(Vector2.Zero, Mass, h, Radius);
    }

    internal override float Schritt(float dt)
    {
        var ruhe = base.Schritt(dt);
        // Mit Zähler: Ein Kind darf beim Schritt Geschwister hinzufügen (etwa ein Klick, der eine neue Seite öffnet)
        var kinder = float.PositiveInfinity;
        for (var i = 0; i < _kinder.Count; i++) kinder = Math.Min(kinder, _kinder[i].Schritt(dt));
        // Eine geschlossene App: Ihr Inhalt läuft mit, soll aber niemanden wachhalten. Nur Animationen müssen zu Ende kommen.
        if (!Sichtbar && !_kinder.Exists(k => k.NochAnimiert)) return ruhe;
        return Math.Min(ruhe, kinder);
    }

    internal override bool NochAnimiert => base.NochAnimiert || _kinder.Exists(k => k.NochAnimiert);

    /// <summary>Nur bei <see cref="Spiel.Wurzel"/> gesetzt.</summary>
    internal Spiel? Besitzer { get; set; }

    /// <summary>Alle Objekte in Zeichen-Reihenfolge, die gerade sichtbar sind.</summary>
    internal void Sammeln(List<Objekt> liste, Func<Objekt, bool> passt)
    {
        foreach (var k in _kinder)
        {
            if (!k.Gezeichnet) continue;
            if (passt(k)) liste.Add(k);
            if (k is Gruppe g) g.Sammeln(liste, passt);
        }
    }

    internal override void Anordnen(Vector2 innen, Stift s)
    {
        Mass = MassAusrechnen(innen, s);
        if (AutoGroesse == Achsen.Keine)
        {
            KinderAnordnen(Mass - new Vector2(2 * Innen), s);
        }
        else
        {
            // Auf den Achsen mit AutoGroesse ist noch kein Platz bekannt: Kinder dort nicht relativ machen.
            // Gibt das Layout der Eltern eine Größe vor (Erzwungen), gilt die statt der aus dem Inhalt
            var autoX = AutoGroesse.HasFlag(Achsen.X) && float.IsNaN(Erzwungen.X);
            var autoY = AutoGroesse.HasFlag(Achsen.Y) && float.IsNaN(Erzwungen.Y);
            var platz = Mass - new Vector2(2 * Innen);
            if (autoX) platz.X = 0;
            if (autoY) platz.Y = 0;
            var ende = KinderAnordnen(Vector2.Max(platz, Vector2.Zero), s);
            var m = Mass;
            if (autoX) m.X = ende.X + 2 * Innen;
            if (autoY) m.Y = ende.Y + 2 * Innen;
            Mass = m;
        }
        OrtAusrechnen(innen);
    }

    /// <summary>Kinder platzieren. Ihr Ort zählt ab der Innenkante, ohne <see cref="Innen"/>.</summary>
    /// <returns>Unterste rechte Ecke aller Kinder, für die AutoGroesse.</returns>
    private protected virtual Vector2 KinderAnordnen(Vector2 platz, Stift s)
    {
        var ende = Vector2.Zero;
        foreach (var k in _kinder)
        {
            if (!k.Sichtbar && k.Angeordnet == platz) continue;
            k.Anordnen(platz, s);
            k.Angeordnet = platz;
            k.Ort += new Vector2(Innen);
            if (k.Sichtbar) ende = Vector2.Max(ende, k.Ort + k.Mass - new Vector2(Innen));
        }
        return ende;
    }

    /// <summary>
    /// Vor (<c>true</c>) und nach (<c>false</c>) dem Zeichnen dieser Gruppe samt allen Kindern. Für Dinge, die nur in
    /// ihr gelten sollen, etwa ein eigenes <see cref="Stil.Design"/>.
    /// </summary>
    protected virtual void ZeichnenRahmen(bool vorher) { }

    internal override void Zeichnen(Stift s, Lage eltern, float alpha, Flaeche sicht)
    {
        ZeichnenRahmen(true);
        try { AllesZeichnen(s, eltern, alpha, sicht); }
        finally { ZeichnenRahmen(false); }
    }

    private void AllesZeichnen(Stift s, Lage eltern, float alpha, Flaeche sicht)
    {
        base.Zeichnen(s, eltern, alpha, sicht);
        if (!Gezeichnet) return;
        var lage = LetzteLage;
        if (!Beschneiden)
        {
            foreach (var k in _kinder) k.Zeichnen(s, lage, alpha * Alpha, sicht);
            return;
        }
        var innenSicht = sicht.Schnitt(Bildschirm);
        var vorher = s.Ausschnitt;
        s.Ausschnitt = vorher is { } v ? v.Schnitt(Bildschirm) : Bildschirm;
        foreach (var k in _kinder) k.Zeichnen(s, lage, alpha * Alpha, innenSicht);
        s.Ausschnitt = vorher;
    }

    internal override bool Treffer(Vector2 punkt, List<Objekt> kette)
    {
        if (!Gezeichnet || Beschneiden && !Bildschirm.Enthaelt(punkt)) return false;
        for (var i = _kinder.Count - 1; i >= 0; i--)
        {
            if (!_kinder[i].Treffer(punkt, kette)) continue;
            if (Interaktiv) kette.Add(this);
            return true;
        }
        return base.Treffer(punkt, kette);
    }
}

/// <summary>Ordnet Kinder nacheinander an: untereinander, oder nebeneinander mit Umbruch.</summary>
public class Fluss : Gruppe
{
    public Fluss()
    {
        Relativ = Achsen.X;
        Groesse = new Vector2(1, 0);
        AutoGroesse = Achsen.Y;
    }

    /// <summary>Nebeneinander mit Umbruch statt untereinander.</summary>
    public bool Waagrecht { get; set; }

    public float Abstand { get; set; }

    /// <summary>
    /// Nur waagrecht: so viele gleich breite Spalten wie ein Raster. Ein Kind mit <c>Relativ = Achsen.X</c> und
    /// Breite 1 füllt seine Spalte. 0 = jedes Kind so breit, wie es selbst ist.
    /// </summary>
    public int Spalten { get; set; }

    private protected override Vector2 KinderAnordnen(Vector2 platz, Stift s)
    {
        var ende = Vector2.Zero;
        var x = 0f;
        var y = 0f;
        var zeile = 0f;
        var spalte = Spalten > 0 ? (platz.X - (Spalten - 1) * Abstand) / Spalten : 0;
        foreach (var k in Kinder)
        {
            if (!k.Sichtbar) continue;
            k.Anordnen(Waagrecht && spalte > 0 ? new Vector2(spalte, platz.Y) : platz, s);
            Vector2 ort;
            if (Waagrecht)
            {
                var breite = spalte > 0 ? spalte : k.Mass.X;
                if (x > 0 && x + breite > platz.X + 0.5f)
                {
                    x = 0;
                    y += zeile + Abstand;
                    zeile = 0;
                }
                ort = new Vector2(x, y);
                x += breite + Abstand;
                zeile = Math.Max(zeile, k.Mass.Y);
            }
            else
            {
                // Untereinander zählt der Anker nur quer, etwa für mittige Überschriften
                ort = new Vector2(k.Ort.X, y);
                y += k.Mass.Y + Abstand;
            }
            k.Ort = ort + new Vector2(Innen);
            ende = Vector2.Max(ende, ort + k.Mass);
        }
        return ende;
    }
}

/// <summary>
/// Senkrecht scrollbarer Bereich, mit Schwung und Gummiband am Ende wie auf dem Handy.
/// Inhalt kommt in <see cref="Inhalt"/>; Knöpfe darin lösen nicht aus, wenn gewischt wird.
/// </summary>
public class Rolle : Gruppe
{
    private const float Schwelle = 8;          // ab so viel Weg ist es Wischen statt Tippen
    private readonly Queue<(float Zeit, float Y)> _spur = new();
    private float _uhr;
    private float _tempo;
    private bool _zieht;
    private float _startY, _startVersatz;

    public Rolle(Gruppe? inhalt = null)
    {
        Inhalt = inhalt ?? new Fluss();
        Hinzufuegen(Inhalt);
        Beschneiden = true;
        Interaktiv = true;
        Relativ = Achsen.Beide;
        Groesse = Vector2.One;
    }

    public Gruppe Inhalt { get; }

    /// <summary>So weit ist nach unten gescrollt.</summary>
    public float Versatz { get; private set; }

    public float MaxVersatz => Math.Max(0, Inhalt.Mass.Y - (Mass.Y - 2 * Innen));

    /// <summary>Läuft gerade ein Schwung oder Zurückfedern?</summary>
    public bool InBewegung => _zieht || MathF.Abs(_tempo) > 1 || Versatz < 0 || Versatz > MaxVersatz;

    protected override bool BrauchtBilder => InBewegung;

    protected override Bedeutung Bedeutung => Bedeutung.Liste;

    /// <summary>Eine Seite weiter (TalkBack: Wischen mit zwei Fingern).</summary>
    protected override bool Blaettern(bool vor)
    {
        var ziel = Math.Clamp(Versatz + (vor ? 1 : -1) * Mass.Y * 0.8f, 0, MaxVersatz);
        if (ziel == Versatz) return false;
        _tempo = 0;
        Versatz = ziel;
        return true;
    }

    public void NachOben() => (Versatz, _tempo) = (0, 0);

    /// <summary>
    /// Über dem Sichtbaren kam Inhalt dazu (<paramref name="hoehe"/> größer 0) oder ging weg: mitgehen, damit das Sichtbare
    /// stehen bleibt. Vor dem nächsten Bild rufen.
    /// </summary>
    public void Mitgehen(float hoehe) => (Versatz, _mitgegangen) = (Math.Max(0, Versatz + hoehe), true);

    // MaxVersatz stimmt erst nach dem nächsten Anordnen: so lange nicht zurückfedern
    private bool _mitgegangen;

    /// <summary>So weit scrollen, dass <paramref name="objekt"/> (irgendwo im Inhalt) oben steht, <paramref name="luft"/> darüber frei.</summary>
    public void ZuObjekt(Objekt objekt, float luft = 12)
    {
        var y = 0f;
        for (var o = objekt; o != Inhalt; o = o.Eltern)
        {
            y += o.Ort.Y;
            if (o.Eltern == null) return; // liegt nicht in dieser Rolle
        }
        (Versatz, _tempo) = (Math.Clamp(y - luft, 0, MaxVersatz), 0);
    }

    protected override bool Beruehrt()
    {
        // Wer in eine laufende Rolle tippt, will sie anhalten und nichts anklicken
        var halten = MathF.Abs(_tempo) > 120;
        _tempo = 0;
        return halten;
    }

    /// <summary>
    /// Ganz oben nach unten ziehen gibt die Rolle an ihre Eltern weiter, statt am Gummiband zu ziehen: So schließt sich
    /// etwa eine App-Liste, die von unten hereingeschoben wurde.
    /// </summary>
    public bool ObenFreigeben { get; set; }

    /// <summary>Solange nimmt sie einem Kind den Finger nicht weg (etwa beim Umsortieren in einer Liste).</summary>
    public bool Fest { get; set; }

    /// <summary>Um so viel weiterrollen, höchstens bis zum Rand.</summary>
    public void Rollen(float weg) => (Versatz, _tempo) = (Math.Clamp(Versatz + weg, 0, MaxVersatz), 0);

    protected override bool Uebernehmen(Vector2 weg) =>
        !Fest && MathF.Abs(weg.Y) > Schwelle && MathF.Abs(weg.Y) > MathF.Abs(weg.X) && !(ObenFreigeben && weg.Y > 0 && Versatz <= 0.5f);

    protected override void FingerRunter(Vector2 ort)
    {
        _zieht = true;
        _tempo = 0;
        _startY = ort.Y;
        _startVersatz = Versatz;
        _spur.Clear();
        _spur.Enqueue((_uhr, ort.Y));
    }

    protected override void FingerZiehen(Vector2 ort)
    {
        if (!_zieht) return;
        var roh = _startVersatz - (ort.Y - _startY);
        // Über den Rand hinaus nur noch halb so weit, wie Gummi
        Versatz = roh < 0 ? roh * 0.5f : roh > MaxVersatz ? MaxVersatz + (roh - MaxVersatz) * 0.5f : roh;
        _spur.Enqueue((_uhr, ort.Y));
        while (_spur.Count > 2 && _uhr - _spur.Peek().Zeit > 0.1f) _spur.Dequeue();
    }

    protected override void FingerHoch(Vector2 ort, bool drin)
    {
        FingerZiehen(ort);
        _zieht = false;
        if (_spur.Count < 2) return;
        var (t0, y0) = _spur.Peek();
        var dauer = _uhr - t0;
        if (dauer > 0) _tempo = -(ort.Y - y0) / Math.Max(dauer, 1 / 120f);
        _spur.Clear();
    }

    protected override void FingerAbgebrochen() => _zieht = false;

    protected override void Aktualisieren(float dt)
    {
        _uhr += dt;
        if (_zieht || _mitgegangen) return;
        var max = MaxVersatz;
        if (Versatz < 0 || Versatz > max)
        {
            // Zurückfedern; Schwung über den Rand hinaus schnell auffangen
            _tempo *= MathF.Exp(-dt * 20);
            Versatz += _tempo * dt;
            var ziel = Math.Clamp(Versatz, 0, max);
            Versatz += (ziel - Versatz) * (1 - MathF.Exp(-dt * 14));
            if (MathF.Abs(Versatz - ziel) < 0.3f && MathF.Abs(_tempo) < 20) (Versatz, _tempo) = (ziel, 0);
            return;
        }
        if (MathF.Abs(_tempo) < 8)
        {
            _tempo = 0;
            return;
        }
        Versatz += _tempo * dt;
        _tempo *= MathF.Exp(-dt * 2.2f); // Reibung: nach etwa einer Sekunde fast still
    }

    private protected override Vector2 KinderAnordnen(Vector2 platz, Stift s)
    {
        var ende = base.KinderAnordnen(platz, s);
        if (Inhalt.Sichtbar) Inhalt.Ort -= new Vector2(0, Versatz);
        _mitgegangen = false;
        return ende;
    }
}
