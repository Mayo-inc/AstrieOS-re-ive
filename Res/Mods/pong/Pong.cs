// Pong mit der Spiel-Engine von AstrieOS. Doku: JavaScript/Astrie framework/MODDING.md → Spiele.
// Dieselbe Datei steckt auch in der Android-App (Werkzeuge/AstrieDotNet/PongApp).
using System.Numerics;
using AstrieOS;
using AstrieOS.Spiele;

/// <summary>
/// Gerechnet wird in „längs“ (von Schläger zu Schläger) und „quer“. So ist es am PC und am Handy hochkant
/// dasselbe Spiel, nur Ort() dreht es: Am Handy hochkant spielst du unten, sonst links.
/// </summary>
internal sealed class Pong : Spiel
{
    private const int Siegpunkte = 5;
    private const float BallRadius = 11;

    private static readonly Farbe Grund = new(0x1b, 0x12, 0x2b), Mitte1 = new(0x25, 0x1a, 0x3a), Mitte2 = new(0x2f, 0x21, 0x49),
        Ring = new(0x33, 0x23, 0x4e), Linie = new(0x6d, 0x56, 0x91), Lila = new(0xe2, 0xb7, 0xff), Blau = new(0x9d, 0xc9, 0xee);

    private enum Stand { Menue, Spielt, Ende }

    private Stand _stand = Stand.Menue;
    private bool _zuZweit;
    private int _punkteA, _punkteB;
    private float _a, _b;                    // Mitte der Schläger, quer
    private Vector2 _ball, _tempo;           // X = längs, Y = quer
    private float _warten;
    private readonly Queue<Vector2> _spur = new();
    private readonly Dictionary<int, bool> _fingerB = []; // Finger → gehört er zu Spieler B?
    private Vector2? _maus;
    private Bild _planet = null!;

    private bool Hochkant => Hoehe > Breite;
    private float Laenge => Hochkant ? Hoehe : Breite;
    private float Quer => Hochkant ? Breite : Hoehe;
    private float Schlaeger => Math.Clamp(Quer * 0.2f, 76, 110);
    // Am Handy weiter weg vom Rand: unten Platz für den Daumen, oben für den Pause-Knopf.
    private float RandA => Hochkant ? Laenge * 0.15f : Math.Max(36, Laenge * 0.06f);
    private float RandB => Hochkant ? Laenge * 0.12f : Math.Max(36, Laenge * 0.06f);

    private Vector2 Ort(float laengs, float quer) => Hochkant ? new(quer, Hoehe - laengs) : new(laengs, quer);

    public override void Start()
    {
        _planet = PlanetMalen(96);
        _a = _b = Quer / 2;
        Hauptmenue();
    }

    // ------------------------------------------------------------------ Menüs

    private void Hauptmenue()
    {
        _stand = Stand.Menue;
        MenueZeigen(new Menue("Pong", Hochkant
                ? "Zieh mit dem Finger irgendwo, dein Schläger folgt. Zu zweit: Handy zwischen euch legen, jeder spielt auf seiner Hälfte."
                : "Maus, Finger, W und S oder Pfeiltasten bewegen deinen Schläger. Zu zweit: W und S links, Pfeiltasten rechts.")
            .Knopf("Gegen Astrie", () => Neu(false))
            .Knopf("Zu zweit", () => Neu(true)));
    }

    public override Menue PauseMenue() => new Menue("Pause", $"{_punkteA} : {_punkteB}")
        .Knopf("Neu anfangen", () => Neu(_zuZweit))
        .Knopf("Zum Menü", Hauptmenue);

    private void Neu(bool zuZweit)
    {
        _zuZweit = zuZweit;
        _punkteA = _punkteB = 0;
        _a = _b = Quer / 2;
        _stand = Stand.Spielt;
        _fingerB.Clear();
        _maus = Eingabe.Maus;
        Anstoss(Random.Shared.Next(2) == 0 ? 1 : -1);
    }

    private void Anstoss(int richtung)
    {
        _ball = new Vector2(Laenge, Quer) / 2;
        _tempo = new Vector2(richtung, (Random.Shared.NextSingle() - 0.5f) * 0.8f) * Laenge * 0.48f;
        _warten = 0.7f;
        _spur.Clear();
    }

    public override void GroesseGeaendert()
    {
        // Gedreht oder gezogen: Die alten Orte passen nicht mehr, der Spielstand bleibt.
        _a = _b = Quer / 2;
        _fingerB.Clear();
        if (_stand == Stand.Spielt) Anstoss(_tempo.X < 0 ? -1 : 1);
        if (_stand == Stand.Menue && MenueOffen) Hauptmenue();
    }

    // ------------------------------------------------------------------ Ablauf

    public override void Update(float dt)
    {
        if (_stand != Stand.Spielt) return;
        Steuern(dt);
        if ((_warten -= dt) > 0) return;

        _spur.Enqueue(_ball);
        while (_spur.Count > 14) _spur.Dequeue();

        // In kleinen Schritten, damit ein schneller Ball nie durch einen Schläger springt.
        var schritte = Math.Max(1, (int)MathF.Ceiling(_tempo.Length() * dt / BallRadius));
        for (var i = 0; i < schritte && _stand == Stand.Spielt && _warten <= 0; i++) Bewegen(dt / schritte);
    }

    private void Steuern(float dt)
    {
        var schnell = Quer * 1.25f * dt;
        _a += Achse("KeyS", "KeyW") * schnell;
        if (_zuZweit) _b += Achse("ArrowDown", "ArrowUp") * schnell;
        else _a += Achse("ArrowDown", "ArrowUp") * schnell;

        foreach (var f in Eingabe.Finger)
        {
            var laengs = Hochkant ? Hoehe - f.Position.Y : f.Position.X;
            var quer = Hochkant ? f.Position.X : f.Position.Y;
            if (!_fingerB.TryGetValue(f.Id, out var b)) _fingerB[f.Id] = b = _zuZweit && laengs > Laenge / 2;
            if (b) _b = quer; else _a = quer;
            if (f.Phase == Phase.Ende) _fingerB.Remove(f.Id);
        }
        // Die Maus zählt nur, wenn sie sich bewegt. Sonst kämen die Tasten nicht gegen sie an.
        if (!_zuZweit && Eingabe.Maus is { } maus && maus != _maus) _a = Hochkant ? maus.X : maus.Y;
        _maus = Eingabe.Maus;

        if (!_zuZweit)
        {
            var ziel = _tempo.X > 0 ? _ball.Y : Quer / 2;
            var max = Quer * 0.62f * dt;
            _b += Math.Clamp(ziel - _b, -max, max);
        }
        var halb = Schlaeger / 2 + 6;
        _a = Math.Clamp(_a, halb, Quer - halb);
        _b = Math.Clamp(_b, halb, Quer - halb);
    }

    private int Achse(string plus, string minus) => (Eingabe.Gehalten(plus) ? 1 : 0) - (Eingabe.Gehalten(minus) ? 1 : 0);

    private void Bewegen(float dt)
    {
        _ball += _tempo * dt;
        if (_ball.Y < BallRadius && _tempo.Y < 0 || _ball.Y > Quer - BallRadius && _tempo.Y > 0)
        {
            _tempo.Y = -_tempo.Y;
            Ton("wand");
        }
        Treffer(RandA, -1, _a);
        Treffer(Laenge - RandB, 1, _b);
        if (_ball.X > -20 && _ball.X < Laenge + 20) return;

        var fuerA = _ball.X > 0;
        if (fuerA) _punkteA++; else _punkteB++;
        Ton("punkt");
        Anstoss(fuerA ? 1 : -1);
        if (Math.Max(_punkteA, _punkteB) >= Siegpunkte) Ende();
    }

    private void Treffer(float linie, int seite, float schlaeger)
    {
        var halb = Schlaeger / 2 + BallRadius;
        if (Math.Sign(_tempo.X) != seite || Math.Abs(_ball.X - linie) > BallRadius + 7 || Math.Abs(_ball.Y - schlaeger) > halb) return;
        // Wo der Ball trifft, bestimmt den Winkel. Mit jedem Treffer wird er etwas schneller.
        var tempo = Math.Min(_tempo.Length() * 1.05f, Laenge * 1.15f);
        var winkel = (_ball.Y - schlaeger) / halb * 0.95f;
        _tempo = new Vector2(-seite * MathF.Cos(winkel), MathF.Sin(winkel)) * tempo;
        Ton("schlag");
    }

    private void Ende()
    {
        _stand = Stand.Ende;
        var a = _punkteA > _punkteB;
        MenueZeigen(new Menue(_zuZweit ? a ? "Lila gewinnt!" : "Blau gewinnt!" : a ? "Du gewinnst!" : "Astrie gewinnt!", $"{_punkteA} : {_punkteB}")
            .Knopf("Nochmal", () => Neu(_zuZweit))
            .Knopf("Zum Menü", Hauptmenue));
    }

    private static async void Ton(string name)
    {
        try { await Astrie.Audio.Abspielen($"ton/{name}.wav"); }
        catch (AstrieFehler) { } // Töne sind in den Einstellungen aus oder gerade zu viele: Das Spiel geht weiter.
    }

    // ------------------------------------------------------------------ Zeichnen

    public override void Zeichnen(Stift s)
    {
        s.Hintergrund = Grund;
        var mitte = new Vector2(Breite, Hoehe) / 2;
        s.Kreis(mitte, Quer * 0.4f, Mitte1);
        s.Kreis(mitte, Quer * 0.22f, Mitte2);
        s.Kreis(mitte, Quer * 0.455f, Ring, rand: 5);
        s.Kreis(mitte, Quer * 0.492f, Ring, rand: 2);
        for (var q = 16f; q < Quer - 8; q += 18) s.Kreis(Ort(Laenge / 2, q), 2.5f, Linie);

        if (_stand == Stand.Spielt)
        {
            var ab = Hochkant ? Laenge * 0.16f : Quer * 0.24f;
            var quer = Hochkant ? Quer / 2 : Quer * 0.16f;
            s.Text($"{_punkteA}", Ort(Laenge / 2 - ab, quer), Quer * 0.17f, Lila);
            s.Text($"{_punkteB}", Ort(Laenge / 2 + ab, quer), Quer * 0.17f, Blau);
        }

        var groesse = Hochkant ? new Vector2(Schlaeger, 14) : new Vector2(14, Schlaeger);
        s.Rechteck(Ort(RandA, _a), groesse, Lila, radius: 7);
        s.Rechteck(Ort(Laenge - RandB, _b), groesse, Blau, radius: 7);
        if (_stand != Stand.Spielt) return;

        var i = 0;
        foreach (var p in _spur) s.Kreis(Ort(p.X, p.Y), 3 + i * 0.5f, new Farbe(0xdf, 0x9d, 0xff, (byte)(i++ * 6)));
        s.Bild(_planet, Ort(_ball.X, _ball.Y), new Vector2(44), 0, Farbe.Weiss);
    }

    /// <summary>Der Ball: ein kleiner Planet mit schrägem Ring, einmal beim Start in ein Bild gerechnet.</summary>
    private Bild PlanetMalen(int n)
    {
        var rgba = new byte[n * n * 4];
        var einheit = 44f / n;
        var (sin, cos) = MathF.SinCos(0.45f);
        for (var y = 0; y < n; y++)
        for (var x = 0; x < n; x++)
        {
            var p = new Vector2(x + 0.5f - n / 2f, y + 0.5f - n / 2f) * einheit;
            var kugel = Deckung(p.Length() - BallRadius);
            var glanz = Deckung((p - new Vector2(-2, -3)).Length() - 5);
            var q = new Vector2(p.X * cos - p.Y * sin, p.X * sin + p.Y * cos);
            var e = new Vector2(q.X / 19, q.Y / 5.5f);
            var steigung = new Vector2(q.X / (19 * 19), q.Y / (5.5f * 5.5f)).Length() / Math.Max(e.Length(), 0.001f);
            var ring = Deckung(Math.Abs(e.Length() - 1) / Math.Max(steigung, 0.001f) - 1.3f);
            var farbe = Vector3.Lerp(Vector3.Lerp(new(0xed, 0xc8, 0xff), new(255), glanz), new(0xdf, 0x9d, 0xff), ring);
            var i = (y * n + x) * 4;
            rgba[i] = (byte)farbe.X;
            rgba[i + 1] = (byte)farbe.Y;
            rgba[i + 2] = (byte)farbe.Z;
            rgba[i + 3] = (byte)(Math.Max(kugel, ring) * 255);
        }
        return Plattform.BildErstellen(n, n, rgba);

        float Deckung(float abstand) => Math.Clamp(0.5f - abstand / einheit, 0, 1);
    }
}
