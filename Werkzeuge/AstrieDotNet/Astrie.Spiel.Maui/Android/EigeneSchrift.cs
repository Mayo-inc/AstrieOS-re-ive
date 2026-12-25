using System.Collections.Concurrent;
using Android.Graphics;

namespace AstrieOS.Spiele;

/// <summary>
/// Weitere Schriften neben denen aus den Assets, zur Laufzeit an- und abgemeldet (etwa eigene Dateien). Sie gelten als
/// <see cref="Schnitt"/>: Überall, wo ein Schnitt steht, geht auch einer von hier.
/// </summary>
public static class EigeneSchrift
{
    private const int Ab = 1000; // darunter liegen die festen Schnitte

    private static readonly ConcurrentDictionary<int, Func<int, Typeface?>> Quellen = new();
    private static readonly ConcurrentDictionary<int, Typeface?> Fertig = new();
    private static int _naechste = Ab;

    /// <param name="laden">Bekommt die Stärke (100 bis 900) und lädt die Schrift dafür, erst wenn sie gebraucht wird. null = Standard.</param>
    /// <returns>Nummer der Schrift für <see cref="In"/>. Sie wird nie noch einmal vergeben, fertige Textbilder hängen daran.</returns>
    public static int Anmelden(Func<int, Typeface?> laden)
    {
        var nummer = Interlocked.Add(ref _naechste, 10);
        Quellen[nummer] = laden;
        return nummer;
    }

    public static void Abmelden(int nummer)
    {
        Quellen.TryRemove(nummer, out _);
        for (var i = 1; i < 10; i++) Fertig.TryRemove(nummer + i, out _);
    }

    /// <summary>Diese Schrift in einer Stärke von 100 bis 900.</summary>
    public static Schnitt In(int nummer, int staerke) => (Schnitt)(nummer + Math.Clamp((staerke + 50) / 100, 1, 9));

    internal static bool Ist(Schnitt s) => (int)s >= Ab;

    internal static Typeface? Holen(Schnitt s)
    {
        var (nummer, staerke) = ((int)s / 10 * 10, (int)s % 10 * 100);
        if (!Quellen.TryGetValue(nummer, out var laden)) return null;
        return Fertig.GetOrAdd((int)s, _ =>
        {
            try { return laden(staerke); }
            catch (Exception f) { global::Android.Util.Log.Warn("AstrieSpiel", $"Schrift: {f.Message}"); return null; }
        });
    }
}
