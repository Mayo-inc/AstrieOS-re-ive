using System.Runtime.InteropServices.JavaScript;

namespace AstrieOS;

/// <summary>Verbindung zum Mod-Worker (Mod_worker.js → Modul „astrie“). Nicht für Mods gedacht.</summary>
internal static partial class Bruecke
{
    [JSImport("rufen", "astrie")]
    internal static partial Task<string> Rufen(string methode, string argsJson);

    [JSImport("log", "astrie")]
    internal static partial void Log(string stufe, string text);

    [JSImport("mod", "astrie")]
    internal static partial string? Mod(string feld);

    [JSImport("datei", "astrie")]
    internal static partial string? Datei(string pfad);

    [JSImport("abonnieren", "astrie")]
    internal static partial void Abonnieren(string name);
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
