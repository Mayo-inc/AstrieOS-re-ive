namespace AstrieOS.Spiele;

/// <summary>Alles, was die Engine von außen braucht. Web: WebGL2 und DOM. Später nativ: OpenGL, Metal …</summary>
public interface IPlattform
{
    /// <summary>Bild aus RGBA-Pixeln (je 8 Bit, Alpha nicht eingerechnet) anlegen.</summary>
    Bild BildErstellen(int breite, int hoehe, ReadOnlySpan<byte> rgba);

    /// <summary>Eine Zeile Text in Weiß als Bild. Größe des Bildes in Spiel-Einheiten.</summary>
    Bild TextErstellen(string text, float groesse);

    /// <summary>Wie oben, in einer bestimmten Stärke. Plattformen mit nur einer Schrift lassen es weg.</summary>
    Bild TextErstellen(string text, float groesse, Schnitt schnitt) => TextErstellen(text, groesse);

    /// <summary>
    /// Symbol aus einer SVG-Datei (Pfade wie bei Material Symbols), quadratisch, scharf in dieser Größe.
    /// null = kann diese Plattform (noch) nicht.
    /// </summary>
    Bild? SymbolErstellen(string svg, float groesse) => null;

    /// <summary>Breite eines Textes ohne Rand, nur gemessen. Für Cursor und Markierung in Textfeldern.</summary>
    float TextBreite(string text, float groesse, Schnitt schnitt)
    {
        if (text.Length == 0) return 0;
        var bild = TextErstellen(text, groesse, schnitt);
        BildFreigeben(bild);
        return bild.Breite;
    }

    /// <summary>Bildschirmtastatur zeigen oder schließen (ein Textfeld hat den Fokus bekommen oder verloren).</summary>
    void TastaturZeigen(bool an) { }

    /// <summary>Was im Textfeld mit Fokus steht, damit die Bildschirmtastatur Vorschläge machen und löschen kann.</summary>
    void TextfeldStand(string text, int auswahlStart, int auswahlEnde, int kompStart, int kompEnde) { }

    /// <summary>Die Liste für Vorleseprogramme hat sich geändert (nur wenn <see cref="Spielschleife.ZugangGewuenscht"/>).</summary>
    void ZugangGeaendert(IReadOnlyList<ZugangsKnoten> knoten) { }

    string? ZwischenablageLesen() => null;

    void ZwischenablageSetzen(string text) { }

    void BildFreigeben(Bild bild);

    /// <summary>
    /// Ein fertiges Bild zeichnen. Alles kommt in einem Aufruf, weil jeder Wechsel zwischen C# und
    /// JavaScript Zeit kostet. Die Daten gelten nur während des Aufrufs.
    /// </summary>
    void Zeichnen(ReadOnlySpan<Sprite> sprites, ReadOnlySpan<Stapel> stapel, Farbe hintergrund, float breite, float hoehe);

    /// <summary>Menü über dem Spiel zeigen, null = weg. Ein Klick kommt über <see cref="Spielschleife.MenueKnopf"/> zurück.</summary>
    void MenueZeigen(Menue? menue, bool pause);
}

/// <summary>Ein geladenes Bild. Nummer 0 steht für Formen (Rechteck, Kreis) ohne eigenes Bild.</summary>
public sealed class Bild(int nummer, float breite, float hoehe)
{
    public static readonly Bild Form = new(0, 1, 1);

    /// <summary>Ein Teil eines größeren Bildes (Atlas), Ausschnitt von 0 bis 1.</summary>
    public Bild(int nummer, float breite, float hoehe, float u0, float v0, float u1, float v1) : this(nummer, breite, hoehe) =>
        (U0, V0, U1, V1) = (u0, v0, u1, v1);

    public int Nummer { get; } = nummer;
    public float Breite { get; } = breite;
    public float Hoehe { get; } = hoehe;
    public float U0 { get; } = 0;
    public float V0 { get; } = 0;
    public float U1 { get; } = 1;
    public float V1 { get; } = 1;
}
