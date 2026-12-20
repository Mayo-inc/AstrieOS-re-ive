using System.Runtime.InteropServices.JavaScript;

namespace AstrieOS;

/// <summary>
/// Läuft die Mod ohne Browser (native App), übernimmt die App die Rolle von AstrieOS. Was sie nicht kann, meldet sie
/// mit einer <see cref="AstrieFehler"/>, so wie AstrieOS bei einer fehlenden Erlaubnis.
/// </summary>
public interface IWirt
{
    /// <param name="methode">Wie in JavaScript, z. B. „audio.abspielen“.</param>
    /// <param name="argsJson">Argumente als JSON-Liste.</param>
    /// <returns>Antwort als JSON.</returns>
    Task<string> Rufen(string methode, string argsJson);
    void Log(string stufe, string text);
    string? Mod(string feld);
    string? Datei(string pfad);
}

/// <summary>Verbindung nach draußen: zur App, sonst zum Mod-Worker (Mod_worker.js → Modul „astrie“). Nicht für Mods gedacht.</summary>
public static partial class Bruecke
{
    /// <summary>null = im Browser.</summary>
    public static IWirt? Wirt { get; set; }

    internal static Task<string> Rufen(string methode, string argsJson) => Wirt?.Rufen(methode, argsJson) ?? JsRufen(methode, argsJson);

    internal static void Log(string stufe, string text)
    {
        if (Wirt != null) Wirt.Log(stufe, text); else JsLog(stufe, text);
    }

    internal static string? Mod(string feld) => Wirt != null ? Wirt.Mod(feld) : JsMod(feld);

    internal static string? Datei(string pfad) => Wirt != null ? Wirt.Datei(pfad) : JsDatei(pfad);

    /// <summary>Ereignisse von AstrieOS gibt es nur im Browser.</summary>
    internal static void Abonnieren(string name)
    {
        if (Wirt == null) JsAbonnieren(name);
    }

    [JSImport("rufen", "astrie")]
    private static partial Task<string> JsRufen(string methode, string argsJson);

    [JSImport("log", "astrie")]
    private static partial void JsLog(string stufe, string text);

    [JSImport("mod", "astrie")]
    private static partial string? JsMod(string feld);

    [JSImport("datei", "astrie")]
    private static partial string? JsDatei(string pfad);

    [JSImport("abonnieren", "astrie")]
    private static partial void JsAbonnieren(string name);
}

/// <summary>Vom Worker aufgerufen, wenn ein abonniertes Ereignis eintrifft.</summary>
public static partial class Ereignisse
{
    [JSExport]
    public static Task Ausloesen(string name, string datenJson) => Astrie.Ausloesen(name, datenJson);

    /// <summary>
    /// Ein Probe-Aufruf. Der allererste richtet in .NET viel ein (am Handy 0,2 s, in Helium über 2 s). Bei Spielen
    /// passiert das so hinter dem Ladebildschirm und nicht mitten im Spiel beim ersten Ton.
    /// </summary>
    [JSExport]
    public static Task Aufwaermen() => Astrie.Speicher.Lesen("aufwaermen");
}
