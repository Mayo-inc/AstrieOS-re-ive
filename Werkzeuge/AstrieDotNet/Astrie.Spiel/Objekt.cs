using System.Numerics;

namespace AstrieOS.Spiele;

/// <summary>Ein Punkt in einem Rechteck, (0, 0) oben links bis (1, 1) unten rechts.</summary>
public readonly record struct Anker(float X, float Y)
{
    public static readonly Anker ObenLinks = new(0, 0), Oben = new(0.5f, 0), ObenRechts = new(1, 0),
        Links = new(0, 0.5f), Mitte = new(0.5f, 0.5f), Rechts = new(1, 0.5f),
        UntenLinks = new(0, 1), Unten = new(0.5f, 1), UntenRechts = new(1, 1);

    public Vector2 Vektor => new(X, Y);
}

[Flags]
public enum Achsen { Keine = 0, X = 1, Y = 2, Beide = X | Y }

/// <summary>Rechteck in Spiel-Einheiten.</summary>
public readonly record struct Flaeche(Vector2 Ecke, Vector2 Groesse)
{
    public Vector2 Ende => Ecke + Groesse;
    public Vector2 Mitte => Ecke + Groesse / 2;

    public bool Enthaelt(Vector2 p) => p.X >= Ecke.X && p.Y >= Ecke.Y && p.X < Ende.X && p.Y < Ende.Y;

    public bool Schneidet(Flaeche f) => f.Ecke.X < Ende.X && f.Ende.X > Ecke.X && f.Ecke.Y < Ende.Y && f.Ende.Y > Ecke.Y;

    public Flaeche Schnitt(Flaeche f)
    {
        var ecke = Vector2.Max(Ecke, f.Ecke);
        return new(ecke, Vector2.Max(Vector2.Zero, Vector2.Min(Ende, f.Ende) - ecke));
    }
}

/// <summary>Wie ein Objekt auf dem Bildschirm liegt: Bildschirm = Versatz + lokal × Skala.</summary>
public readonly record struct Lage(Vector2 Versatz, float Skala)
{
    public static readonly Lage Eins = new(Vector2.Zero, 1);

    public Vector2 Abbilden(Vector2 lokal) => Versatz + lokal * Skala;

    public Vector2 Lokal(Vector2 bildschirm) => (bildschirm - Versatz) / Skala;
}

/// <summary>Zeichnet in den eigenen Koordinaten eines Objekts: (0, 0) ist seine Ecke oben links, <see cref="Objekt.Mass"/> unten rechts.</summary>
public readonly struct Pinsel
{
    internal Pinsel(Stift stift, Lage lage, float alpha)
    {
        Stift = stift;
        Lage = lage;
        Alpha = alpha;
    }

    public Stift Stift { get; }
    public Lage Lage { get; }

    /// <summary>Deckkraft aller Eltern zusammen. Jede Farbe wird damit verrechnet.</summary>
    public float Alpha { get; }

    public void Rechteck(Vector2 ecke, Vector2 groesse, Farbe farbe, float radius = 0, float rand = 0, float weich = 0) =>
        Stift.Rechteck(Lage.Abbilden(ecke + groesse / 2), groesse * Lage.Skala, farbe.MalAlpha(Alpha), radius * Lage.Skala, rand * Lage.Skala, 0, weich * Lage.Skala);

    public void Kreis(Vector2 mitte, float radius, Farbe farbe, float rand = 0, float weich = 0) =>
        Stift.Kreis(Lage.Abbilden(mitte), radius * Lage.Skala, farbe.MalAlpha(Alpha), rand * Lage.Skala, weich * Lage.Skala);

    /// <summary>Weicher Schatten unter einem Rechteck, nach unten versetzt wie in CSS <c>box-shadow: 0 versatz weich</c>.</summary>
    public void Schatten(Vector2 ecke, Vector2 groesse, float radius, float weich, float versatz = 0, Farbe? farbe = null) =>
        Rechteck(ecke + new Vector2(0, versatz), groesse, farbe ?? new Farbe(0, 0, 0, 90), radius, 0, weich);

    public void Text(string text, Vector2 mitte, float groesse, Farbe farbe, Schnitt schnitt = Schnitt.Halbfett) =>
        Stift.Text(text, Lage.Abbilden(mitte), groesse, farbe.MalAlpha(Alpha), Lage.Skala, schnitt);

    public void Bild(Bild bild, Vector2 mitte, Vector2 groesse, float drehung, Farbe farbe) =>
        Stift.Bild(bild, Lage.Abbilden(mitte), groesse * Lage.Skala, drehung, farbe.MalAlpha(Alpha));
}

/// <summary>Eine laufende Animation. Den Startwert liest sie erst, wenn sie wirklich beginnt (nach <c>warten</c>).</summary>
public sealed class Animation
{
    internal Animation(string? art, float warten, float dauer, Kurve kurve, Func<Action<float>> beginnen)
    {
        Art = art;
        Warten = warten;
        Dauer = Math.Max(dauer, 0);
        Kurve = kurve;
        _beginnen = beginnen;
    }

    private readonly Func<Action<float>> _beginnen;
    private Action<float>? _anwenden;
    private Action? _dann;
    private float _zeit;

    /// <summary>Eine neue Animation derselben Art ersetzt diese (etwa zweimal „Position“).</summary>
    public string? Art { get; }
    public float Warten { get; }
    public float Dauer { get; }
    public Kurve Kurve { get; }
    public bool Fertig { get; private set; }

    /// <summary>Danach noch etwas tun, etwa die nächste Animation starten.</summary>
    public Animation Dann(Action aktion)
    {
        _dann += aktion;
        return this;
    }

    /// <returns>Ist sie fertig?</returns>
    internal bool Schritt(float dt)
    {
        _zeit += dt;
        if (_zeit < Warten) return false;
        _anwenden ??= _beginnen();
        var t = Dauer <= 0 ? 1 : (_zeit - Warten) / Dauer;
        _anwenden(Kurve.Wert(Math.Min(t, 1)));
        if (t < 1) return false;
        Fertig = true;
        _dann?.Invoke();
        return true;
    }

    /// <summary>Sofort ans Ziel, etwa weil eine neue derselben Art kommt.</summary>
    internal void Abbrechen() => Fertig = true;
}

/// <summary>
/// Etwas auf dem Bildschirm, mit Ort, Größe und Animationen, angelehnt an das osu!framework.
/// Liegt in einer <see cref="Gruppe"/>; ganz oben steht <see cref="Spiel.Wurzel"/>.
/// Ort und Größe beziehen sich auf das Innere der Eltern. Mit <see cref="Anker"/> und <see cref="Relativ"/>
/// passt sich alles von selbst an, wenn das Fenster oder Handy die Größe ändert.
/// </summary>
public class Objekt
{
    private List<Animation>? _animationen;

    /// <summary>Verschiebung vom Anker-Punkt der Eltern aus.</summary>
    public Vector2 Position { get; set; }

    /// <summary>Größe in Spiel-Einheiten. Auf den Achsen in <see cref="Relativ"/> ein Anteil der Eltern (1 = ganz).</summary>
    public Vector2 Groesse { get; set; }

    public Achsen Relativ { get; set; }

    /// <summary>Bei relativer Größe so viele Einheiten weniger, wie <c>calc(100% - 64px)</c> im CSS.</summary>
    public Vector2 RelativAbzug { get; set; }

    /// <summary>Auf diesen Achsen bestimmt der Inhalt die Größe (Text, Kinder einer Gruppe).</summary>
    public Achsen AutoGroesse { get; set; }

    /// <summary>Welcher Punkt der Eltern der Ausgangspunkt ist.</summary>
    public Anker Anker { get; set; } = Anker.ObenLinks;

    /// <summary>Welcher eigene Punkt dort liegt. Meist gleich dem <see cref="Anker"/>.</summary>
    public Anker Ursprung { get; set; } = Anker.ObenLinks;

    /// <summary>Anker und Ursprung zusammen setzen, der häufigste Fall.</summary>
    public Anker Ausrichtung
    {
        set => (Anker, Ursprung) = (value, value);
    }

    /// <summary>Vergrößern um die Mitte, mit allen Kindern.</summary>
    public float Skalierung { get; set; } = 1;

    public float Alpha { get; set; } = 1;
    public bool Sichtbar { get; set; } = true;

    /// <summary>Fängt Finger und Maus. Sonst gehen sie hindurch zu dem, was darunter liegt.</summary>
    public bool Interaktiv { get; set; }

    public Gruppe? Eltern { get; internal set; }

    /// <summary>Ausgerechnete Größe im letzten Bild.</summary>
    public Vector2 Mass { get; internal set; }

    /// <summary>Ausgerechnete Ecke oben links im letzten Bild, in Koordinaten der Eltern.</summary>
    public Vector2 Ort { get; internal set; }

    /// <summary>Wo es zuletzt auf dem Bildschirm war.</summary>
    public Flaeche Bildschirm { get; private set; }

    /// <summary>Steht der Mauszeiger darüber?</summary>
    public bool Ueber { get; private set; }

    /// <summary>Wie die eigenen Koordinaten zuletzt auf dem Bildschirm lagen (zum Umrechnen, etwa beim Ziehen).</summary>
    public Lage LetzteLage { get; private set; } = Lage.Eins;

    /// <summary>Wurde es im letzten Bild gezeichnet (sichtbar und nicht außerhalb einer <see cref="Rolle"/>)?</summary>
    public bool Gezeichnet { get; private set; }

    // ------------------------------------------------------------------ Animationen

    public bool Animiert => _animationen is { Count: > 0 };

    /// <summary>Eigene Animation. <paramref name="beginnen"/> läuft beim Start und gibt zurück, was für t (0 bis 1) zu tun ist.</summary>
    public Animation Animieren(string? art, float dauer, Kurve kurve, Func<Action<float>> beginnen, float warten = 0)
    {
        _animationen ??= [];
        if (art != null)
            foreach (var a in _animationen)
                if (a.Art == art) a.Abbrechen();
        var neu = new Animation(art, warten, dauer, kurve, beginnen);
        _animationen.Add(neu);
        return neu;
    }

    public Animation Bewegen(Vector2 ziel, float dauer, Kurve kurve = Kurve.AusQuint, float warten = 0) =>
        Animieren(nameof(Position), dauer, kurve, () => { var von = Position; return t => Position = Vector2.Lerp(von, ziel, t); }, warten);

    public Animation AlphaAuf(float ziel, float dauer, Kurve kurve = Kurve.AusQuint, float warten = 0) =>
        Animieren(nameof(Alpha), dauer, kurve, () => { var von = Alpha; return t => Alpha = von + (ziel - von) * t; }, warten);

    public Animation Einblenden(float dauer = 0.25f, Kurve kurve = Kurve.AusQuint, float warten = 0) => AlphaAuf(1, dauer, kurve, warten);

    public Animation Ausblenden(float dauer = 0.25f, Kurve kurve = Kurve.AusQuint, float warten = 0) => AlphaAuf(0, dauer, kurve, warten);

    public Animation SkalierenAuf(float ziel, float dauer, Kurve kurve = Kurve.AusQuint, float warten = 0) =>
        kurve == Kurve.AusElastisch && Stil.Federung != 1
            ? Animieren(nameof(Skalierung), dauer, Kurve.Linear, () =>
            {
                var (von, feder) = (Skalierung, Stil.Federung);
                return t => Skalierung = von + (ziel - von) * Kurven.Elastisch(t, feder);
            }, warten)
            : Animieren(nameof(Skalierung), dauer, kurve, () => { var von = Skalierung; return t => Skalierung = von + (ziel - von) * t; }, warten);

    public Animation GroesseAuf(Vector2 ziel, float dauer, Kurve kurve = Kurve.AusQuint, float warten = 0) =>
        Animieren(nameof(Groesse), dauer, kurve, () => { var von = Groesse; return t => Groesse = Vector2.Lerp(von, ziel, t); }, warten);

    /// <summary>Alle Animationen anhalten, wo sie gerade sind.</summary>
    public void AnimationenStoppen() => _animationen?.Clear();

    // ------------------------------------------------------------------ Zum Überschreiben

    /// <summary>Einmal pro Bild, nach den Animationen.</summary>
    protected virtual void Aktualisieren(float dt) { }

    /// <summary>Zeichnen in eigenen Koordinaten, siehe <see cref="Pinsel"/>.</summary>
    protected virtual void Malen(Pinsel p) { }

    /// <summary>Größe aus dem Inhalt, für die Achsen in <see cref="AutoGroesse"/>.</summary>
    /// <param name="vorgabe">Größe ohne AutoGroesse, etwa die Breite bei <c>Relativ = Achsen.X</c>. Text bricht dort um.</param>
    protected virtual Vector2 Eigengroesse(Stift s, Vector2 vorgabe) => Vector2.Zero;

    /// <summary>Ein Finger (oder die gedrückte Maus) setzt hier auf. Ort in eigenen Koordinaten.</summary>
    protected virtual void FingerRunter(Vector2 ort) { }

    protected virtual void FingerZiehen(Vector2 ort) { }

    /// <param name="drin">Ist der Finger noch über dem Objekt? Nur dann zählt es als Klick.</param>
    protected virtual void FingerHoch(Vector2 ort, bool drin) { }

    /// <summary>Ein Elternteil hat den Finger übernommen, etwa eine <see cref="Rolle"/> beim Wischen.</summary>
    protected virtual void FingerAbgebrochen() { }

    /// <summary>
    /// Ein Finger setzt auf diesem Objekt oder einem Kind davon auf. true = selbst nehmen, etwa um eine laufende
    /// Rolle anzuhalten, ohne dass darunter ein Knopf auslöst.
    /// </summary>
    protected virtual bool Beruehrt() => false;

    /// <summary>Soll dieses Objekt einem Kind den Finger abnehmen? <paramref name="weg"/>: so weit wurde schon gezogen.</summary>
    protected virtual bool Uebernehmen(Vector2 weg) => false;

    protected virtual void UeberGeaendert() { }

    // ------------------------------------------------------------------ Ablauf (von der Spielschleife)

    /// <returns>
    /// In wie vielen Sekunden es wieder ein Bild braucht: 0 = sofort (Animation läuft, <see cref="BrauchtBilder"/>),
    /// unendlich = erst nach einer Eingabe. Siehe <see cref="Spiel.NurBeiAenderung"/>.
    /// </returns>
    internal virtual float Schritt(float dt)
    {
        var unruhig = false;
        if (_animationen is { Count: > 0 } liste)
        {
            // Mit Zähler statt foreach: „Dann“ darf eine neue Animation anhängen, die gleich mitläuft
            for (var i = 0; i < liste.Count; i++)
                if (!liste[i].Fertig) liste[i].Schritt(dt);
            liste.RemoveAll(a => a.Fertig);
            unruhig = liste.Count > 0;
        }
        Aktualisieren(dt);
        return unruhig || BrauchtBilder ? 0 : NaechsteAenderung ?? float.PositiveInfinity;
    }

    /// <summary>Läuft hier oder in einem Kind gerade eine Animation (<see cref="Animieren"/>)?</summary>
    internal virtual bool NochAnimiert => _animationen is { Count: > 0 };

    /// <summary>Ändert es sich von selbst in so vielen Sekunden (etwa ein blinkender Cursor)? Dann weckt die Engine es rechtzeitig.</summary>
    protected virtual float? NaechsteAenderung => null;

    // ------------------------------------------------------------------ Fokus und Tastatur

    /// <summary>Kann den Fokus bekommen: mit Tab erreichbar, bekommt Tasten und getippten Text.</summary>
    public bool Fokussierbar { get; set; }

    public bool HatFokus { get; internal set; }

    /// <summary>Tippen darauf lässt den Fokus, wo er ist (Werkzeugleisten eines Textfelds).</summary>
    public bool FokusNeutral { get; set; }

    /// <summary>Das Spiel, in dessen <see cref="Spiel.Wurzel"/> das Objekt liegt (null, solange es nirgends hängt).</summary>
    public Spiel? Spiel
    {
        get
        {
            var o = this;
            while (o.Eltern != null) o = o.Eltern;
            return (o as Gruppe)?.Besitzer;
        }
    }

    /// <summary>Den Fokus hierher holen (bei einem Textfeld kommt dann die Bildschirmtastatur).</summary>
    public void Fokussieren() => Spiel?.FokusSetzen(this);

    /// <summary>Soll mit dem Fokus die Bildschirmtastatur kommen? Und holt ein Tippen darauf den Fokus?</summary>
    protected internal virtual bool WillTastatur => false;

    protected virtual void FokusGeaendert() { }

    /// <summary>Eine Taste mit Fokus. true = erledigt (sonst nutzt die Engine sie, etwa Tab zum Weiterspringen).</summary>
    protected virtual bool TasteGedrueckt(string taste) => false;

    /// <summary>Getippter Text mit Fokus.</summary>
    protected virtual void TextEmpfangen(TextAenderung aenderung) { }

    internal void MeldeFokus(bool an)
    {
        if (HatFokus == an) return;
        HatFokus = an;
        FokusGeaendert();
    }

    internal bool MeldeTaste(string taste) => TasteGedrueckt(taste);
    internal void MeldeText(TextAenderung a) => TextEmpfangen(a);

    // ------------------------------------------------------------------ Vorleseprogramme (TalkBack)

    /// <summary>Text für Vorleseprogramme, etwa bei einem Knopf nur mit Symbol. Ersetzt den eigenen Text.</summary>
    public string? Beschreibung { get; set; }

    /// <summary>Was es ist. Standard: interaktiv = Knopf, mit <see cref="Beschreibung"/> = Text, sonst unsichtbar für TalkBack.</summary>
    protected virtual Bedeutung Bedeutung => Interaktiv ? Bedeutung.Knopf : Beschreibung != null ? Bedeutung.Text : Bedeutung.Keine;

    /// <summary>Eigener Vorlesetext (Text eines Knopfs, einer Schrift).</summary>
    protected virtual string? Vorlesetext => null;

    /// <summary>Bei Schaltern: an oder aus.</summary>
    protected virtual bool? Zustand => null;

    protected virtual bool Bedienbar => true;

    /// <summary>Doppeltippen mit TalkBack (oder eine andere Hilfe) löst es aus. Standard: wie ein Tippen in die Mitte.</summary>
    protected virtual bool Aktivieren()
    {
        if (!Interaktiv) return false;
        FingerRunter(Mass / 2);
        FingerHoch(Mass / 2, true);
        return true;
    }

    /// <summary>Vor- oder zurückblättern (Wischen mit zwei Fingern unter TalkBack). Nur Listen.</summary>
    protected virtual bool Blaettern(bool vor) => false;

    internal int ZugangsId;
    internal Bedeutung ZugangsBedeutung => Bedeutung;
    internal string? ZugangsText => Beschreibung ?? Vorlesetext;
    internal bool? ZugangsAn => Zustand;
    internal bool ZugangsAktiv => Bedienbar;

    internal bool ZugangAusfuehren(ZugangsAktion aktion) => aktion switch
    {
        ZugangsAktion.Aktivieren => Aktivieren(),
        ZugangsAktion.Vor => Blaettern(true),
        _ => Blaettern(false)
    };

    // ------------------------------------------------------------------ Größe von außen (Flex)

    /// <summary>In einer <see cref="Reihe"/> oder <see cref="Spalte"/>: Anteil am freien Platz, wie <c>flex-grow</c>.</summary>
    public float Wachsen { get; set; }

    /// <summary>Vom Layout der Eltern vorgegebene Größe je Achse (NaN = keine). Gilt nur für ein Anordnen.</summary>
    internal Vector2 Erzwungen = new(float.NaN);

    /// <summary>
    /// Bewegt es sich gerade von selbst, ohne Animation (etwa eine Rolle im Schwung, ein Zähler)? Dann zeichnet die
    /// Engine weiter, auch wenn das Spiel nur bei Änderung zeichnet. Ändert ein Objekt sich auf andere Weise von
    /// außen, ruft man <see cref="Spiel.Neuzeichnen"/>.
    /// </summary>
    protected virtual bool BrauchtBilder => false;

    /// <summary>Für diesen Platz wurde es zuletzt angeordnet. Unsichtbares bleibt so liegen, bis es wieder zu sehen ist.</summary>
    internal Vector2 Angeordnet = new(float.NaN);

    /// <param name="innen">Platz im Inneren der Eltern.</param>
    internal virtual void Anordnen(Vector2 innen, Stift s)
    {
        Mass = MassAusrechnen(innen, s);
        OrtAusrechnen(innen);
    }

    private protected Vector2 MassAusrechnen(Vector2 innen, Stift s)
    {
        var g = Groesse;
        if (Relativ.HasFlag(Achsen.X)) g.X = g.X * innen.X - RelativAbzug.X;
        if (Relativ.HasFlag(Achsen.Y)) g.Y = g.Y * innen.Y - RelativAbzug.Y;
        if (AutoGroesse != Achsen.Keine)
        {
            var vorgabe = new Vector2(float.IsNaN(Erzwungen.X) ? g.X : Erzwungen.X, float.IsNaN(Erzwungen.Y) ? g.Y : Erzwungen.Y);
            var e = Eigengroesse(s, vorgabe);
            if (AutoGroesse.HasFlag(Achsen.X)) g.X = e.X;
            if (AutoGroesse.HasFlag(Achsen.Y)) g.Y = e.Y;
        }
        if (!float.IsNaN(Erzwungen.X)) g.X = Erzwungen.X;
        if (!float.IsNaN(Erzwungen.Y)) g.Y = Erzwungen.Y;
        return g;
    }

    private protected void OrtAusrechnen(Vector2 innen) => Ort = Anker.Vektor * innen + Position - Ursprung.Vektor * Mass;

    /// <summary>Lage der eigenen Koordinaten, wenn die Eltern bei <paramref name="eltern"/> liegen.</summary>
    internal Lage LageIn(Lage eltern) =>
        new(eltern.Versatz + eltern.Skala * (Ort + Mass * (1 - Skalierung) / 2), eltern.Skala * Skalierung);

    /// <param name="sicht">Nur was hier hineinragt, wird gezeichnet.</param>
    internal virtual void Zeichnen(Stift s, Lage eltern, float alpha, Flaeche sicht)
    {
        var lage = LageIn(eltern);
        LetzteLage = lage;
        Bildschirm = new Flaeche(lage.Versatz, Mass * lage.Skala);
        Gezeichnet = Sichtbar && Alpha > 0 && Bildschirm.Schneidet(sicht);
        if (Gezeichnet) Malen(new Pinsel(s, lage, alpha * Alpha));
    }

    /// <summary>Welches Objekt liegt an diesem Punkt ganz oben? Füllt <paramref name="kette"/> vom Treffer bis zur Wurzel.</summary>
    internal virtual bool Treffer(Vector2 punkt, List<Objekt> kette)
    {
        if (!Gezeichnet || !Interaktiv || !Bildschirm.Enthaelt(punkt)) return false;
        kette.Add(this);
        return true;
    }

    // Für den Verteiler: Die Methoden oben sind protected, damit Spiele sie überschreiben können.
    internal void MeldeRunter(Vector2 ort) => FingerRunter(ort);
    internal void MeldeZiehen(Vector2 ort) => FingerZiehen(ort);
    internal void MeldeHoch(Vector2 ort, bool drin) => FingerHoch(ort, drin);
    internal void MeldeAbbruch() => FingerAbgebrochen();
    internal bool FragBeruehrt() => Beruehrt();
    internal bool FragUebernehmen(Vector2 weg) => Uebernehmen(weg);

    internal void UeberSetzen(bool ueber)
    {
        if (Ueber == ueber) return;
        Ueber = ueber;
        UeberGeaendert();
    }
}
