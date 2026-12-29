using System.Diagnostics;
using System.Numerics;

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

    /// <summary>
    /// Oberste Gruppe für Objekte (Knöpfe, Texte, Animationen). Sie füllt die ganze Spielfläche und wird nach
    /// <see cref="Zeichnen"/> obendrauf gezeichnet. Bleibt sie leer, kostet sie nichts.
    /// </summary>
    public Gruppe Wurzel { get; } = new() { Relativ = Achsen.Beide, Groesse = Vector2.One };

    /// <summary>
    /// Nur zeichnen, wenn sich etwas ändert: nach Eingaben, solange Animationen laufen oder ein Objekt
    /// <c>BrauchtBilder</c> meldet, und nach <see cref="Neuzeichnen"/>. Für Oberflächen; spart Akku. Spiele lassen es aus.
    /// </summary>
    public virtual bool NurBeiAenderung => false;

    /// <summary>
    /// Zeigt Anhalten (App im Hintergrund, Pause-Knopf) das Pause-Menü? Oberflächen wie ein Startbildschirm lassen es
    /// aus: Dann steht nur die Zeit still, und es geht beim Zurückkommen einfach weiter.
    /// </summary>
    public virtual bool PauseMitMenue => true;

    /// <summary>Bei <see cref="NurBeiAenderung"/>: Etwas hat sich ohne Eingabe oder Animation geändert, bitte neu zeichnen.</summary>
    public void Neuzeichnen() => Schleife.Neuzeichnen();

    /// <summary>Messwerte vom letzten Bild.</summary>
    public Leistung Leistung => Schleife.Leistung;

    protected Spiel() => Wurzel.Besitzer = this;

    /// <summary>Sekunden seit dem Start, echte Zeit (läuft auch in Ruhe und Pause weiter).</summary>
    public double Zeit { get; internal set; }

    public string? ZwischenablageLesen() => Plattform.ZwischenablageLesen();

    public void ZwischenablageSetzen(string text) => Plattform.ZwischenablageSetzen(text);

    /// <summary>Wer Tasten und getippten Text bekommt. Ein Textfeld mit Fokus holt die Bildschirmtastatur.</summary>
    public Objekt? Fokus { get; private set; }

    public void FokusSetzen(Objekt? objekt)
    {
        if (Fokus == objekt) return;
        var alt = Fokus;
        Fokus = objekt;
        alt?.MeldeFokus(false);
        objekt?.MeldeFokus(true);
        Schleife?.FokusGewechselt(objekt);
    }

    internal Spielschleife Schleife { get; set; } = null!;

    /// <summary>Einmal vor dem ersten Bild.</summary>
    public virtual void Start() { }

    /// <param name="dt">Sekunden seit dem letzten Bild.</param>
    public virtual void Update(float dt) { }

    public virtual void Zeichnen(Stift s) { }

    /// <summary>Die Spielfläche hat eine neue Größe (Fenster gezogen, Handy gedreht).</summary>
    public virtual void GroesseGeaendert() { }

    /// <summary>
    /// Zurück-Taste oder -Geste. true = selbst erledigt (etwa eine Seite zurück). Sonst hält das Spiel an wie bisher.
    /// </summary>
    public virtual bool Zurueck() => false;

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
    private readonly Verteiler _verteiler = new();
    private double? _letzteZeit;
    private double _zeichenzeit;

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

    public Leistung Leistung { get; } = new();

    private int _nochBilder = 2;
    private bool _ruhte;

    /// <summary>
    /// Soll die Plattform weiter Bild für Bild zeichnen? false = erst wieder nach einer Eingabe oder
    /// <see cref="Spiel.Neuzeichnen"/> (dann ruft sie <see cref="Bild"/> wieder auf).
    /// </summary>
    public bool BrauchtBild => !Spiel.NurBeiAenderung || _nochBilder > 0 || Spiel.Eingabe.Finger.Count > 0;

    /// <summary>Kommt von außen eine Änderung (Eingabe, Größe), sollen noch ein paar Bilder folgen.</summary>
    public void Neuzeichnen() => _nochBilder = Math.Max(_nochBilder, 2);

    public void Groesse(float breite, float hoehe)
    {
        Spiel.Breite = breite;
        Spiel.Hoehe = hoehe;
        _stift.TexteFreigeben(alle: true); // sonst unscharf: Textbilder gelten für eine Auflösung
        Spiel.GroesseGeaendert();
        Neuzeichnen();
    }

    /// <summary>Die Plattform hat ihre Grafik neu aufgebaut: Textbilder gibt es dort nicht mehr.</summary>
    public void GrafikNeu()
    {
        _stift.TexteFreigeben(alle: true);
        Neuzeichnen();
    }

    /// <summary>
    /// Anhalten: Fenster nicht mehr aktiv oder Pause-Knopf. Hat das Spiel selbst gerade ein Menü offen, bleibt es dabei.
    /// Die Pause zählt nicht als Spielzeit.
    /// </summary>
    public void Pause()
    {
        _letzteZeit = null;
        Spiel.Eingabe.AllesLoslassen();
        _verteiler.Abbrechen();
        if (Offen != null || !Spiel.PauseMitMenue) return;
        var eigenes = Spiel.PauseMenue();
        var menue = new Menue(eigenes.Titel, eigenes.Text).Knopf("Weiterspielen", () => { });
        foreach (var (text, aktion) in eigenes.Knoepfe) menue.Knopf(text, aktion);
        Zeigen(menue, pause: true);
    }

    /// <summary>Darf das Spiel laufen, oder wartet es im Pause-Menü auf einen Klick?</summary>
    public bool Laeuft => Offen is not { Pause: true };

    /// <summary>Zurück-Taste: erst das Spiel fragen, sonst anhalten. Ist schon ein Menü offen, macht die Plattform es zu.</summary>
    public void ZurueckGedrueckt()
    {
        if (Offen != null) return;
        // Erst verliert ein Textfeld den Fokus (Tastatur zu), dann fragt es das Spiel
        if (Spiel.Fokus?.WillTastatur == true) Spiel.FokusSetzen(null);
        else if (!Spiel.Zurueck()) Pause();
        Neuzeichnen();
    }

    private readonly Zugang _zugang = new();

    /// <summary>Läuft ein Vorleseprogramm? Dann sammelt die Engine nach jedem Bild die Liste für <see cref="IPlattform.ZugangGeaendert"/>.</summary>
    public bool ZugangGewuenscht { get; set; }

    /// <summary>Vom Vorleseprogramm: Knopf auslösen, Liste blättern. Danach zeichnet es neu.</summary>
    public bool ZugangAusfuehren(int id, ZugangsAktion aktion)
    {
        var ok = _zugang.Ausfuehren(id, aktion);
        Neuzeichnen();
        return ok;
    }

    private bool _tastatur;
    private TextStand? _textStand;

    internal void FokusGewechselt(Objekt? neu)
    {
        Neuzeichnen();
        var tastatur = neu?.WillTastatur == true;
        _textStand = null;
        // Erst den Inhalt des neuen Felds, dann die Tastatur: Sonst übernimmt sie den Text des vorigen Felds
        TextStandMelden();
        if (tastatur == _tastatur && !tastatur) return;
        _tastatur = tastatur;
        Plattform.TastaturArtSetzen((neu as ITastaturText)?.TastaturArt ?? TastaturArt.Text);
        Plattform.TastaturZeigen(tastatur);
    }

    /// <summary>Tasten und Text an den Fokus, sonst Tab (weiter) und Escape (Fokus weg).</summary>
    private void TastenVerteilen()
    {
        var e = Spiel.Eingabe;
        if (Spiel.Fokus is { } f && (f.Spiel != Spiel || !f.Gezeichnet)) Spiel.FokusSetzen(null);
        foreach (var taste in e.Druecke)
        {
            if (Spiel.Fokus is { } fokus && fokus.MeldeTaste(taste)) continue;
            if (taste == "Tab") FokusWeiter(rueckwaerts: e.Umschalt);
            else if (taste == "Escape" && Spiel.Fokus != null) Spiel.FokusSetzen(null);
        }
        foreach (var t in e.Texte) Spiel.Fokus?.MeldeText(t);
        if (e.Druecke.Count > 0 || e.Texte.Count > 0) Neuzeichnen();
    }

    private void FokusWeiter(bool rueckwaerts)
    {
        var alle = new List<Objekt>();
        Spiel.Wurzel.Sammeln(alle, o => o.Fokussierbar);
        if (alle.Count == 0) return;
        var i = Spiel.Fokus is { } f ? alle.IndexOf(f) : -1;
        i = i < 0 ? (rueckwaerts ? alle.Count - 1 : 0) : (i + (rueckwaerts ? -1 : 1) + alle.Count) % alle.Count;
        Spiel.FokusSetzen(alle[i]);
    }

    /// <summary>Hat ein Textfeld den Fokus, erfährt die Bildschirmtastatur, was darin steht (für Vorschläge und Löschen).</summary>
    private void TextStandMelden()
    {
        if (Spiel.Fokus is not ITastaturText feld) return;
        var stand = feld.TastaturStand;
        if (_textStand == stand) return;
        _textStand = stand;
        Plattform.TextfeldStand(stand);
    }

    /// <summary>
    /// Braucht es gerade kein Bild (<see cref="BrauchtBild"/>), aber in so vielen Sekunden wieder (etwa für einen
    /// blinkenden Cursor)? Dann soll die Plattform zu diesem Zeitpunkt <see cref="Bild"/> aufrufen. null = erst nach einer Eingabe.
    /// </summary>
    public double? WeckenIn { get; private set; }

    public void MenueKnopf(int nummer)
    {
        if (Offen is not { } offen || nummer < 0 || nummer >= offen.Menue.Knoepfe.Count) return;
        Zeigen(null, pause: false);
        offen.Menue.Knoepfe[nummer].Aktion();
        Neuzeichnen();
    }

    internal void Zeigen(Menue? menue, bool pause)
    {
        Offen = menue == null ? null : (menue, pause);
        Plattform.MenueZeigen(menue, pause);
    }

    public void Bild(double zeitMs)
    {
        var dt = _letzteZeit is { } letzte ? Math.Clamp((zeitMs - letzte) / 1000, 0, MaxSchritt) : 0;
        // Nach einer Ruhe ist die Zeit seit dem letzten Bild keine Spielzeit: Eine Animation soll von vorn beginnen
        if (_ruhte) dt = Math.Min(dt, 1 / 60.0);
        _letzteZeit = zeitMs;
        Spiel.Zeit = zeitMs / 1000;
        var start = Stopwatch.GetTimestamp();
        if (Spiel.Wurzel.Kinder.Count > 0) _verteiler.Verteilen(Spiel.Eingabe, Spiel.Wurzel);
        TastenVerteilen();
        var hatteFinger = Spiel.Eingabe.Finger.Count > 0;
        Spiel.Update((float)dt);
        var ruhe = Spiel.Wurzel.Schritt((float)dt);
        var unruhig = ruhe <= 0;
        Spiel.Eingabe.BildEnde();
        if (unruhig || hatteFinger) _nochBilder = 2;
        else if (_nochBilder > 0) _nochBilder--;
        _ruhte = !BrauchtBild;
        WeckenIn = _ruhte && float.IsFinite(ruhe) ? ruhe : null;
        Zeichnen();
        var gesamt = Stopwatch.GetElapsedTime(start).TotalMilliseconds;
        Leistung.Bild((float)dt, gesamt - _zeichenzeit, _zeichenzeit);
    }

    /// <summary>Nur neu zeichnen, ohne dass Zeit vergeht (angehalten und Fenster gezogen).</summary>
    public void Zeichnen()
    {
        _stift.Leeren(new Vector2(Spiel.Breite, Spiel.Hoehe));
        Spiel.Zeichnen(_stift);
        var w = Spiel.Wurzel;
        if (w.Kinder.Count > 0)
        {
            var flaeche = new Vector2(Spiel.Breite, Spiel.Hoehe);
            w.Anordnen(flaeche, _stift);
            w.Zeichnen(_stift, Lage.Eins, 1, new Flaeche(Vector2.Zero, flaeche));
        }
        TextStandMelden();
        if (ZugangGewuenscht && _zugang.Sammeln(w, Spiel.Fokus) is { } knoten) Plattform.ZugangGeaendert(knoten);
        Leistung.Sprites = _stift.Sprites.Length;
        Leistung.Stapel = _stift.Stapel.Length;
        Leistung.Texte = _stift.TexteImSpeicher;
        var start = Stopwatch.GetTimestamp();
        Plattform.Zeichnen(_stift.Sprites, _stift.Stapel, _stift.Untergrund, Spiel.Breite, Spiel.Hoehe);
        _zeichenzeit = Stopwatch.GetElapsedTime(start).TotalMilliseconds;
        _stift.BildEnde();
    }
}

/// <summary>Was das letzte Bild gekostet hat. Für Anzeigen im Spiel und den Prüfstand.</summary>
public sealed class Leistung
{
    private readonly float[] _abstaende = new float[120];
    private int _n;

    /// <summary>Millisekunden für Eingabe, Update, Objekte und das Sammeln der Sprites: die Arbeit der Engine.</summary>
    public double Rechenzeit { get; private set; }

    /// <summary>
    /// Millisekunden im Zeichner der Plattform (OpenGL, WebGL). Darin steckt auch, wie lange der Treiber wartet,
    /// bis die Grafikkarte das vorige Bild fertig hat: bei 60 FPS oft der Großteil eines Bildes, ohne dass es etwas kostet.
    /// </summary>
    public double Zeichenzeit { get; private set; }

    /// <summary>Sekunden seit dem Bild davor.</summary>
    public float Abstand { get; private set; }

    public int Sprites { get; internal set; }

    /// <summary>Zeichenaufrufe: ein Stapel je Wechsel des Bildes.</summary>
    public int Stapel { get; internal set; }

    /// <summary>Textbilder im Speicher.</summary>
    public int Texte { get; internal set; }

    public long Bilder { get; private set; }

    /// <summary>Abstände der letzten 120 Bilder in Sekunden, das neueste bei <see cref="Neuestes"/>.</summary>
    public ReadOnlySpan<float> Verlauf => _abstaende;

    public int Neuestes => (_n + _abstaende.Length - 1) % _abstaende.Length;

    internal void Bild(float abstand, double rechenzeit, double zeichenzeit)
    {
        Rechenzeit = rechenzeit;
        Zeichenzeit = zeichenzeit;
        Abstand = abstand;
        Bilder++;
        _abstaende[_n] = abstand;
        _n = (_n + 1) % _abstaende.Length;
    }
}
