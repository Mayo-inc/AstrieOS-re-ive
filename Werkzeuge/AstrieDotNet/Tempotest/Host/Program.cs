using System.Reflection;
using System.Runtime.InteropServices.JavaScript;
using AstrieOS.Spiele;

public static partial class Host
{
    private static Type? _spiel;

    public static void Main() { }

    [JSExport]
    public static void SpielLaden(byte[] dll) =>
        _spiel = Assembly.Load(dll).GetTypes().First(t => t.IsSubclassOf(typeof(Spiel)));

    [JSExport]
    public static void Starten(int szene, int anzahl, int breite, int hoehe) =>
        Laden((Spiel)Activator.CreateInstance(_spiel!, szene, anzahl)!, breite, hoehe);

    private static void Laden(Spiel spiel, int breite, int hoehe)
    {
        SpielBruecke.Vorbereiten(breite, hoehe);
        Spielfenster.Starten(spiel);
    }
}
