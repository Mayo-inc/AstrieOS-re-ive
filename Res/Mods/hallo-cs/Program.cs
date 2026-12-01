// Beispiel-Mod in C#. Alles läuft über AstrieOS.Astrie (siehe MODDING.md).
using AstrieOS;

string[] gruesse =
[
    "Schön, dass du wieder da bist!",
    "Na, wieder osu! spielen?",
    "AstrieOS läuft – und C# auch."
];

Astrie.On("start", async daten =>
{
    var besuche = (int)(await Astrie.Speicher.Lesen("besuche")).Zahl(0) + 1;
    await Astrie.Speicher.Schreiben("besuche", besuche);
    Console.WriteLine($"Besuch Nummer {besuche}"); // landet im Mod-Log

    await Astrie.Untertitel.Zeigen($"Hallo aus C#! Das ist dein {besuche}. Besuch.", 3500, "Astrie");
    await Astrie.Warten(3800);
    await Astrie.Untertitel.Zeigen(gruesse[Random.Shared.Next(gruesse.Length)], 3500, "Astrie");
});

Astrie.On("kiai", async daten =>
{
    if (daten["type"].Text() != "start") return;
    await Astrie.Untertitel.Zeigen("Kiai! Los geht’s!", 2000, "Astrie");
    try
    {
        await Astrie.Audio.Abspielen("notification-done");
    }
    catch (AstrieFehler fehler)
    {
        // z. B. wenn „Audio erlaubnis“ in den Einstellungen aus ist
        Astrie.Warn(fehler.Message);
    }
});

// Alle 10 Minuten eine kleine Pause-Erinnerung.
Astrie.Alle(10 * 60 * 1000, () => Astrie.Untertitel.Zeigen("Kleine Pause? Kurz strecken tut gut.", 4000, "Astrie"));
