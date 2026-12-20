using System.Numerics;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.JavaScript;

namespace AstrieOS.Spiele;

/// <summary>Zeichnet über WebGL2 (Spiel_zeichner.js), Menüs gehen über Mod_worker.js an das Fenster.</summary>
public sealed partial class WebPlattform : IPlattform
{
    public Bild BildErstellen(int breite, int hoehe, ReadOnlySpan<byte> rgba)
    {
        if (breite <= 0 || hoehe <= 0 || rgba.Length != breite * hoehe * 4)
            throw new ArgumentException("rgba braucht genau Breite × Höhe × 4 Byte.", nameof(rgba));
        return new Bild(JsBildErstellen(breite, hoehe, Beschreibbar(rgba)), breite, hoehe);
    }

    public Bild TextErstellen(string text, float groesse)
    {
        Span<double> masse = stackalloc double[2];
        var nummer = JsTextErstellen(text, groesse, masse);
        return new Bild(nummer, (float)masse[0], (float)masse[1]);
    }

    public void BildFreigeben(Bild bild) => JsBildFreigeben(bild.Nummer);

    public void Zeichnen(ReadOnlySpan<Sprite> sprites, ReadOnlySpan<Stapel> stapel, Farbe hintergrund, float breite, float hoehe) =>
        JsZeichnen(
            Beschreibbar(MemoryMarshal.AsBytes(sprites)),
            Beschreibbar(MemoryMarshal.Cast<Stapel, int>(stapel)),
            unchecked((int)hintergrund.Wert), breite, hoehe);

    public void MenueZeigen(Menue? menue, bool pause) =>
        JsMenue(menue?.Titel, menue?.Text ?? "", menue?.Knoepfe.Select(k => k.Text).ToArray() ?? [], pause);

    // JSImport kennt nur Span, nicht ReadOnlySpan. Spiel_zeichner.js liest nur.
    private static Span<T> Beschreibbar<T>(ReadOnlySpan<T> daten) =>
        MemoryMarshal.CreateSpan(ref MemoryMarshal.GetReference(daten), daten.Length);

    [JSImport("bildErstellen", "spiel")]
    private static partial int JsBildErstellen(int breite, int hoehe, [JSMarshalAs<JSType.MemoryView>] Span<byte> rgba);

    [JSImport("textErstellen", "spiel")]
    private static partial int JsTextErstellen(string text, float groesse, [JSMarshalAs<JSType.MemoryView>] Span<double> masse);

    [JSImport("bildFreigeben", "spiel")]
    private static partial void JsBildFreigeben(int nummer);

    [JSImport("zeichnen", "spiel")]
    private static partial void JsZeichnen(
        [JSMarshalAs<JSType.MemoryView>] Span<byte> sprites,
        [JSMarshalAs<JSType.MemoryView>] Span<int> stapel,
        int hintergrund, float breite, float hoehe);

    [JSImport("menue", "spiel")]
    private static partial void JsMenue(string? titel, string text, string[] knoepfe, bool pause);
}

/// <summary>Vom Browser aufgerufen: Bilder und Eingaben für das laufende Spiel.</summary>
public static partial class SpielBruecke
{
    private static Spielschleife? _schleife;

    /// <summary>Vor dem Start der Mod: Ab jetzt landet Spielfenster.Starten hier.</summary>
    [JSExport]
    public static void Vorbereiten(float breite, float hoehe) =>
        Spielfenster.Starter = spiel => _schleife = new Spielschleife(spiel, new WebPlattform(), breite, hoehe);

    [JSExport]
    public static bool Gestartet() => _schleife != null;

    [JSExport]
    public static void Bild(double zeitMs) => _schleife?.Bild(zeitMs);

    [JSExport]
    public static void Zeichnen() => _schleife?.Zeichnen();

    [JSExport]
    public static void Groesse(float breite, float hoehe) => _schleife?.Groesse(breite, hoehe);

    [JSExport]
    public static void Pause() => _schleife?.Pause();

    [JSExport]
    public static bool Laeuft() => _schleife?.Laeuft ?? false;

    [JSExport]
    public static void MenueKnopf(int nummer) => _schleife?.MenueKnopf(nummer);

    [JSExport]
    public static void Taste(string taste, bool gedrueckt) => _schleife?.Spiel.Eingabe.TasteMelden(taste, gedrueckt);

    [JSExport]
    public static void Maus(float x, float y, bool da) => _schleife?.Spiel.Eingabe.MausMelden(da ? new Vector2(x, y) : null);

    /// <param name="phase">0 = Beginn, 1 = bewegt, 2 = Ende</param>
    [JSExport]
    public static void Finger(int id, float x, float y, int phase) =>
        _schleife?.Spiel.Eingabe.FingerMelden(id, new Vector2(x, y), (Phase)phase);
}
