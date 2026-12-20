namespace AstrieOS.Spiele;

/// <summary>Grundlage für jedes Spiel: ableiten, Update und Zeichnen überschreiben.</summary>
public abstract class Spiel
{
    public Eingabe Eingabe { get; } = new();

    /// <summary>Größe der Spielfläche in Spiel-Einheiten. (0, 0) ist oben links.</summary>
    public float Breite { get; internal set; }
    public float Hoehe { get; internal set; }

    /// <summary>Ist gerade ein eigenes Menü offen? Das Spiel läuft dahinter weiter.</summary>
    public bool MenueOffen => Schleife.Offen is { Pause: false };

    protected IPlattform Plattform => Schleife.Plattform;

    internal Spielschleife Schleife { get; set; } = null!;

    /// <summary>Einmal vor dem ersten Bild.</summary>
    public virtual void Start() { }

    /// <param name="dt">Sekunden seit dem letzten Bild.</param>
    public virtual void Update(float dt) { }

    public virtual void Zeichnen(Stift s) { }

    /// <summary>Die Spielfläche hat eine neue Größe (Fenster gezogen, Handy gedreht).</summary>
    public virtual void GroesseGeaendert() { }

    /// <summary>Menü, wenn AstrieOS das Spiel anhält. „Weiterspielen“ steht immer als Erstes davor.</summary>
    public virtual Menue PauseMenue() => new("Pause");

    protected void MenueZeigen(Menue menue) => Schleife.Zeigen(menue, pause: false);

    protected void MenueSchliessen() => Schleife.Zeigen(null, pause: false);
}

/// <summary>Einstieg für jedes Spiel: <c>Spielfenster.Starten(new MeinSpiel());</c></summary>
public static class Spielfenster
{
    /// <summary>Setzt die Plattform (Browser, später App), bevor das Spiel startet.</summary>
    public static Action<Spiel>? Starter { get; set; }

    public static void Starten(Spiel spiel)
    {
        ArgumentNullException.ThrowIfNull(spiel);
        if (Starter == null) throw new InvalidOperationException("Kein Spielfenster da. Steht „spiel“ in der mod.json?");
        Starter(spiel);
    }
}

/// <summary>Treibt ein Spiel an. Die Plattform ruft für jedes Bild <see cref="Bild"/> auf.</summary>
public sealed class Spielschleife
{
    /// <summary>Nach einem Hänger soll nichts durch Wände springen.</summary>
    public const double MaxSchritt = 0.1;

    private readonly Stift _stift = new();
    private double? _letzteZeit;

    public Spielschleife(Spiel spiel, IPlattform plattform, float breite, float hoehe)
    {
        Spiel = spiel;
        Plattform = plattform;
        spiel.Schleife = this;
        _stift.Verbinden(plattform);
        spiel.Breite = breite;
        spiel.Hoehe = hoehe;
        spiel.Start();
    }

    public Spiel Spiel { get; }
    public IPlattform Plattform { get; }

    internal (Menue Menue, bool Pause)? Offen { get; private set; }

    public void Groesse(float breite, float hoehe)
    {
        Spiel.Breite = breite;
        Spiel.Hoehe = hoehe;
        _stift.TexteFreigeben(alle: true); // sonst unscharf: Textbilder gelten für eine Auflösung
        Spiel.GroesseGeaendert();
    }

    /// <summary>
    /// Anhalten: Fenster nicht mehr aktiv oder Pause-Knopf. Hat das Spiel selbst gerade ein Menü offen, bleibt es dabei.
    /// Die Pause zählt nicht als Spielzeit.
    /// </summary>
    public void Pause()
    {
        _letzteZeit = null;
        Spiel.Eingabe.AllesLoslassen();
        if (Offen != null) return;
        var eigenes = Spiel.PauseMenue();
        var menue = new Menue(eigenes.Titel, eigenes.Text).Knopf("Weiterspielen", () => { });
        foreach (var (text, aktion) in eigenes.Knoepfe) menue.Knopf(text, aktion);
        Zeigen(menue, pause: true);
    }

    /// <summary>Darf das Spiel laufen, oder wartet es im Pause-Menü auf einen Klick?</summary>
    public bool Laeuft => Offen is not { Pause: true };

    public void MenueKnopf(int nummer)
    {
        if (Offen is not { } offen || nummer < 0 || nummer >= offen.Menue.Knoepfe.Count) return;
        Zeigen(null, pause: false);
        offen.Menue.Knoepfe[nummer].Aktion();
    }

    internal void Zeigen(Menue? menue, bool pause)
    {
        Offen = menue == null ? null : (menue, pause);
        Plattform.MenueZeigen(menue, pause);
    }

    public void Bild(double zeitMs)
    {
        var dt = _letzteZeit is { } letzte ? Math.Clamp((zeitMs - letzte) / 1000, 0, MaxSchritt) : 0;
        _letzteZeit = zeitMs;
        Spiel.Update((float)dt);
        Spiel.Eingabe.BildEnde();
        Zeichnen();
    }

    /// <summary>Nur neu zeichnen, ohne dass Zeit vergeht (angehalten und Fenster gezogen).</summary>
    public void Zeichnen()
    {
        _stift.Leeren();
        Spiel.Zeichnen(_stift);
        Plattform.Zeichnen(_stift.Sprites, _stift.Stapel, _stift.Hintergrund, Spiel.Breite, Spiel.Hoehe);
        _stift.BildEnde();
    }
}
