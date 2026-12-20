using System.Numerics;
using AstrieOS.Spiele;

/// <summary>
/// Szene 0 „Objekte“: ein Objekt mit virtuellem Update je Sprite, so wie man Spiele meistens schreibt.
/// Szene 1 „Daten“: dieselbe Bewegung in einem struct-Array.
/// Szene 2 „Kollision“: Kreise, die über ein Gitter aneinander abprallen.
/// </summary>
public sealed class Testspiel(int szene, int anzahl) : Spiel
{
    private Bild _bild = null!;
    private Ding[] _dinge = [];
    private Teilchen[] _teilchen = [];
    private float _radius;
    private int[] _zellen = [], _sortiert = [], _zelleVon = [];
    private int _spalten, _zeilen;

    public override void Start()
    {
        _bild = Plattform.BildErstellen(32, 32, Kreis(32));
        var zufall = new Random(1);
        if (szene == 0)
        {
            _dinge = new Ding[anzahl];
            for (var i = 0; i < anzahl; i++) _dinge[i] = new Springer(Neu(zufall));
            return;
        }
        _teilchen = new Teilchen[anzahl];
        for (var i = 0; i < anzahl; i++) _teilchen[i] = Neu(zufall);
        if (szene != 2) return;
        // Immer 20 % der Fläche gefüllt, sonst wächst mit der Anzahl auch die Dichte.
        _radius = MathF.Sqrt(Breite * Hoehe * 0.2f / (anzahl * MathF.PI));
        _spalten = (int)(Breite / (2 * _radius)) + 1;
        _zeilen = (int)(Hoehe / (2 * _radius)) + 1;
        _zellen = new int[_spalten * _zeilen + 1];
        _sortiert = new int[anzahl];
        _zelleVon = new int[anzahl];
    }

    private Teilchen Neu(Random z) => new()
    {
        Ort = new Vector2(z.NextSingle() * Breite, z.NextSingle() * Hoehe),
        Tempo = new Vector2(z.NextSingle() - 0.5f, z.NextSingle() - 0.5f) * 400,
        Drehtempo = (z.NextSingle() - 0.5f) * 6,
        Farbe = new Farbe((byte)z.Next(80, 256), (byte)z.Next(80, 256), (byte)z.Next(80, 256))
    };

    public override void Update(float dt)
    {
        if (szene == 0)
        {
            foreach (var d in _dinge) d.Update(dt, Breite, Hoehe);
            return;
        }
        for (var i = 0; i < _teilchen.Length; i++) _teilchen[i].Bewegen(dt, Breite, Hoehe);
        if (szene == 2) Kollisionen();
    }

    public override void Zeichnen(Stift s)
    {
        s.Hintergrund = new Farbe(18, 18, 28);
        if (szene == 0)
        {
            foreach (var d in _dinge) d.Zeichnen(s, _bild);
            return;
        }
        var groesse = new Vector2(szene == 2 ? _radius * 2 : 32);
        foreach (ref var t in _teilchen.AsSpan()) s.Bild(_bild, t.Ort, groesse, t.Drehung, t.Farbe);
    }

    private void Kollisionen()
    {
        // Nach Zellen sortieren (Counting Sort), dann nur Nachbarzellen vergleichen.
        Array.Clear(_zellen);
        var kante = 2 * _radius;
        for (var i = 0; i < _teilchen.Length; i++)
        {
            var z = (int)(_teilchen[i].Ort.Y / kante) * _spalten + (int)(_teilchen[i].Ort.X / kante);
            _zelleVon[i] = z;
            _zellen[z + 1]++;
        }
        for (var z = 1; z < _zellen.Length; z++) _zellen[z] += _zellen[z - 1];
        for (var i = _teilchen.Length - 1; i >= 0; i--) _sortiert[--_zellen[_zelleVon[i] + 1]] = i;
        // _zellen[z + 1] ist jetzt der Anfang von Zelle z; das Ende ist der Anfang der nächsten.

        for (var zeile = 0; zeile < _zeilen; zeile++)
        for (var spalte = 0; spalte < _spalten; spalte++)
        {
            var hier = zeile * _spalten + spalte;
            for (var a = Anfang(hier); a < Anfang(hier + 1); a++)
            {
                for (var b = a + 1; b < Anfang(hier + 1); b++) Paar(_sortiert[a], _sortiert[b]);
                if (spalte + 1 < _spalten) MitZelle(_sortiert[a], hier + 1);
                if (zeile + 1 >= _zeilen) continue;
                if (spalte > 0) MitZelle(_sortiert[a], hier + _spalten - 1);
                MitZelle(_sortiert[a], hier + _spalten);
                if (spalte + 1 < _spalten) MitZelle(_sortiert[a], hier + _spalten + 1);
            }
        }
    }

    private int Anfang(int zelle) => zelle + 1 < _zellen.Length ? _zellen[zelle + 1] : _sortiert.Length;

    private void MitZelle(int a, int zelle)
    {
        var ende = Anfang(zelle + 1);
        for (var b = Anfang(zelle); b < ende; b++) Paar(a, _sortiert[b]);
    }

    private void Paar(int a, int b)
    {
        ref var p = ref _teilchen[a];
        ref var q = ref _teilchen[b];
        var abstand = q.Ort - p.Ort;
        var d2 = abstand.LengthSquared();
        if (d2 >= 4 * _radius * _radius || d2 == 0) return;
        var normale = abstand / MathF.Sqrt(d2);
        var aufeinanderZu = Vector2.Dot(p.Tempo - q.Tempo, normale);
        if (aufeinanderZu <= 0) return;
        p.Tempo -= normale * aufeinanderZu;
        q.Tempo += normale * aufeinanderZu;
    }

    private static byte[] Kreis(int n)
    {
        var rgba = new byte[n * n * 4];
        for (var y = 0; y < n; y++)
        for (var x = 0; x < n; x++)
        {
            var d = Vector2.Distance(new Vector2(x + 0.5f, y + 0.5f), new Vector2(n / 2f));
            var i = (y * n + x) * 4;
            var hell = (byte)(x > n / 2 ? 255 : 190); // zweifarbig, damit man die Drehung sieht
            rgba[i] = rgba[i + 1] = rgba[i + 2] = hell;
            rgba[i + 3] = (byte)(Math.Clamp(n / 2f - d, 0, 1) * 255);
        }
        return rgba;
    }
}

internal struct Teilchen
{
    public Vector2 Ort, Tempo;
    public float Drehung, Drehtempo;
    public Farbe Farbe;

    public void Bewegen(float dt, float breite, float hoehe)
    {
        Ort += Tempo * dt;
        Drehung += Drehtempo * dt;
        if (Ort.X < 0) { Ort.X = 0; Tempo.X = -Tempo.X; }
        else if (Ort.X > breite) { Ort.X = breite; Tempo.X = -Tempo.X; }
        if (Ort.Y < 0) { Ort.Y = 0; Tempo.Y = -Tempo.Y; }
        else if (Ort.Y > hoehe) { Ort.Y = hoehe; Tempo.Y = -Tempo.Y; }
    }
}

internal abstract class Ding
{
    public abstract void Update(float dt, float breite, float hoehe);
    public abstract void Zeichnen(Stift s, Bild bild);
}

internal sealed class Springer(Teilchen t) : Ding
{
    private Teilchen _t = t;
    public override void Update(float dt, float breite, float hoehe) => _t.Bewegen(dt, breite, hoehe);
    public override void Zeichnen(Stift s, Bild bild) => s.Bild(bild, _t.Ort, new Vector2(32), _t.Drehung, _t.Farbe);
}
