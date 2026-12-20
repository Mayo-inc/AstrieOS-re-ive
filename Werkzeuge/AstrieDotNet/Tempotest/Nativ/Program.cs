using System.Diagnostics;
using System.Numerics;
using System.Runtime.CompilerServices;
using AstrieOS.Spiele;

// ---------------------------------------------------------------- Prüfungen
Pruefen(Unsafe.SizeOf<Sprite>() == Sprite.Bytes, "Sprite ist 40 Byte groß");

var probe = new Probe();
var merker = new OhneGrafik();
var schleife = new Spielschleife(probe, merker, 100, 100);
schleife.Bild(5000);
Pruefen(probe.Dt == 0, "erstes Bild: dt = 0");
schleife.Bild(5016);
Pruefen(Math.Abs(probe.Dt - 0.016f) < 1e-5, "dt in Sekunden");
schleife.Bild(9000);
Pruefen(Math.Abs(probe.Dt - 0.1f) < 1e-5, "Hänger wird begrenzt");
schleife.Pause();
Pruefen(!schleife.Laeuft && merker.Menue is { Knoepfe.Count: 2 }, "Pause zeigt Weiterspielen und den Knopf des Spiels");
schleife.Pause();
schleife.MenueKnopf(0);
Pruefen(schleife.Laeuft && merker.Menue == null && probe.Neu == 0, "Weiterspielen");
schleife.Pause();
schleife.MenueKnopf(1);
Pruefen(schleife.Laeuft && probe.Neu == 1, "Knopf des Spiels");
probe.Eigenes();
schleife.Pause();
Pruefen(schleife.Laeuft && merker.Menue?.Titel == "Eigenes", "eigenes Menü bleibt bei Pause stehen");
schleife.MenueKnopf(0);
Pruefen(merker.Menue?.Titel == "Zweites", "Knopf darf das nächste Menü öffnen");
schleife.MenueKnopf(0);
schleife.Bild(99000);
Pruefen(probe.Dt == 0, "Pause zählt nicht als Spielzeit");
Pruefen(merker.Stapel is [{ Bild: 0, Anzahl: 2 }, { Bild: 7, Anzahl: 1 }, { Bild: 0, Anzahl: 1 }], "Stapel je Bild, Reihenfolge bleibt");

// Kurzes Tippen zwischen zwei Bildern: Beginn und Ende müssen beide ankommen.
probe.Eingabe.FingerMelden(1, new Vector2(5, 5), Phase.Beginn);
probe.Eingabe.FingerMelden(1, new Vector2(6, 5), Phase.Ende);
schleife.Bild(99016);
Pruefen(probe.Finger is [{ Phase: Phase.Beginn }], "Tippen: Beginn");
schleife.Bild(99032);
Pruefen(probe.Finger is [{ Phase: Phase.Ende, Position.X: 6 }], "Tippen: Ende");
schleife.Bild(99048);
Pruefen(probe.Finger.Length == 0, "Tippen: danach weg");

probe.Eingabe.FingerMelden(1, default, Phase.Beginn);
probe.Eingabe.FingerMelden(2, new Vector2(50, 50), Phase.Beginn);
schleife.Bild(99064);
probe.Eingabe.FingerMelden(2, new Vector2(60, 50), Phase.Gehalten);
probe.Eingabe.FingerMelden(1, default, Phase.Ende);
schleife.Bild(99080);
Pruefen(probe.Finger is [{ Id: 1, Phase: Phase.Ende }, { Id: 2, Phase: Phase.Gehalten, Position.X: 60 }], "zwei Finger getrennt");

probe.Eingabe.TasteMelden("Space", true);
probe.Eingabe.TasteMelden("Space", false);
schleife.Bild(99096);
Pruefen(probe.Space, "kurzer Tastendruck kommt an");
schleife.Bild(99112);
Pruefen(!probe.Space, "aber nur einmal");
probe.Eingabe.TasteMelden("KeyD", true);
probe.Eingabe.TasteMelden("ArrowDown", true);
Pruefen(Math.Abs(probe.Eingabe.Richtung.Length() - 1) < 1e-5, "schräg nicht schneller");
probe.Eingabe.AllesLoslassen();
Pruefen(probe.Eingabe.Richtung == Vector2.Zero, "Fokus weg: nichts hängt");
for (var i = 0; i < 500; i++) { probe.Anzeige = $"{i}"; schleife.Bild(100000 + i); }
Pruefen(merker.Texte is > 0 and <= 129, $"alte Texte werden freigegeben ({merker.Texte})");
schleife.Groesse(50, 50);
Pruefen(merker.Texte == 0, "neue Auflösung: Texte neu malen");
Console.WriteLine("Alle Prüfungen bestanden.");

// ---------------------------------------------------------------- Tempo ohne Grafik
string[] namen = ["Objekte", "Daten", "Kollision"];
Console.WriteLine($"Nativ, .NET {Environment.Version}, nur Spiellogik (ms je Bild, Median)");
for (var szene = 0; szene < 3; szene++)
foreach (var anzahl in new[] { 500, 2000, 5000, 10000 })
{
    var s = new Spielschleife(new Testspiel(szene, anzahl), new OhneGrafik(), 1280, 720);
    var zeiten = new double[300];
    double t = 0;
    for (var i = 0; i < 300; i++) s.Bild(t += 16.667);
    for (var i = 0; i < zeiten.Length; i++)
    {
        var start = Stopwatch.GetTimestamp();
        s.Bild(t += 16.667);
        zeiten[i] = Stopwatch.GetElapsedTime(start).TotalMilliseconds;
    }
    Array.Sort(zeiten);
    Console.WriteLine($"{namen[szene],-10} {anzahl,6}  {zeiten[150]:0.000}");
}

static void Pruefen(bool ok, string was)
{
    if (ok) return;
    Console.Error.WriteLine($"FEHLER: {was}");
    Environment.Exit(1);
}

internal sealed class OhneGrafik : IPlattform
{
    public Stapel[] Stapel = [];
    public Menue? Menue;
    public int Texte;
    public Bild BildErstellen(int breite, int hoehe, ReadOnlySpan<byte> rgba) => new(7, breite, hoehe);
    public Bild TextErstellen(string text, float groesse) { Texte++; return new(8, text.Length * groesse, groesse); }
    public void BildFreigeben(Bild bild) => Texte--;
    public void MenueZeigen(Menue? menue, bool pause) => Menue = menue;
    public void Zeichnen(ReadOnlySpan<Sprite> sprites, ReadOnlySpan<Stapel> stapel, Farbe hintergrund, float breite, float hoehe) =>
        Stapel = stapel.ToArray();
}

internal sealed class Probe : Spiel
{
    public float Dt;
    public Finger[] Finger = [];
    public bool Space;
    public int Neu;
    public string Anzeige = "";
    public override Menue PauseMenue() => new Menue("Pause").Knopf("Neu", () => Neu++);
    public void Eigenes() => MenueZeigen(new Menue("Eigenes").Knopf("Weiter", () => MenueZeigen(new Menue("Zweites").Knopf("Zu", () => { }))));
    private Bild _bild = null!;

    public override void Start() => _bild = Plattform.BildErstellen(1, 1, new byte[4]);

    public override void Update(float dt)
    {
        Dt = dt;
        Finger = [.. Eingabe.Finger];
        Space = Eingabe.GeradeGedrueckt("Space");
    }

    public override void Zeichnen(Stift s)
    {
        s.Rechteck(default, Vector2.One, Farbe.Weiss);
        s.Rechteck(default, Vector2.One, Farbe.Weiss);
        s.Bild(_bild, default);
        s.Text(Anzeige, default, 10, Farbe.Weiss);
        s.Rechteck(default, Vector2.One, Farbe.Weiss);
    }
}
