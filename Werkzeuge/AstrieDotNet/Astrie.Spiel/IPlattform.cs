namespace AstrieOS.Spiele;

/// <summary>Alles, was die Engine von außen braucht. Web: WebGL2 und DOM. Später nativ: OpenGL, Metal …</summary>
public interface IPlattform
{
    /// <summary>Bild aus RGBA-Pixeln (je 8 Bit, Alpha nicht eingerechnet) anlegen.</summary>
    Bild BildErstellen(int breite, int hoehe, ReadOnlySpan<byte> rgba);

    /// <summary>Eine Zeile Text in Weiß als Bild. Größe des Bildes in Spiel-Einheiten.</summary>
    Bild TextErstellen(string text, float groesse);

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

    public int Nummer { get; } = nummer;
    public float Breite { get; } = breite;
    public float Hoehe { get; } = hoehe;
}
