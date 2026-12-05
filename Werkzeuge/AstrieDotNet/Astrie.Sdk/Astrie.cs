using System.Runtime.InteropServices.JavaScript;
using System.Text.Json;

namespace AstrieOS;

/// <summary>
/// Zugang zu AstrieOS für C#-Mods (API 1). Gegenstück zu <c>astrie</c> in JavaScript, Lua und Java.
/// Fehlt eine Erlaubnis oder ist ein Limit erreicht, wirft der Aufruf eine <see cref="AstrieFehler"/>.
/// </summary>
/// <example>
/// <code>
/// Astrie.On("start", async daten =>
/// {
///     var besuche = (int)(await Astrie.Speicher.Lesen("besuche")).Zahl(0) + 1;
///     await Astrie.Speicher.Schreiben("besuche", besuche);
///     await Astrie.Untertitel.Zeigen($"Hallo aus C#! Besuch Nr. {besuche}", 3000, "Astrie");
/// });
/// </code>
/// </example>
public static class Astrie
{
    /// <summary>Version der AstrieOS-Mod-API, gegen die dieses SDK gebaut ist.</summary>
    public const int ApiVersion = 1;

    internal static readonly JsonSerializerOptions JsonOptionen = new(JsonSerializerDefaults.Web);

    // ------------------------------------------------------------------ Log

    /// <summary>Schreibt in das Log der Mod (Mod-Karte und Konsole). Console.WriteLine geht auch.</summary>
    public static void Log(params object?[] teile) => Bruecke.Log("log", Verbinden(teile));

    public static void Warn(params object?[] teile) => Bruecke.Log("warn", Verbinden(teile));

    public static void Fehler(params object?[] teile) => Bruecke.Log("fehler", Verbinden(teile));

    // ------------------------------------------------------------------ Mod

    public static string ModId => Bruecke.Mod("id") ?? "";

    public static string ModName => Bruecke.Mod("name") ?? "";

    public static string ModVersion => Bruecke.Mod("version") ?? "";

    /// <summary>Textdatei aus dem eigenen Mod-Paket (z. B. Daten als JSON). Sofort, ohne Erlaubnis.</summary>
    public static string Datei(string pfad) =>
        Bruecke.Datei(pfad) ?? throw new AstrieFehler($"Datei „{pfad}“ ist nicht im Mod-Paket.");

    // ------------------------------------------------------------------ Ereignisse

    private static readonly Dictionary<string, List<Func<Wert, Task>>> Handler = new();

    /// <summary>
    /// Ereignis abonnieren: "start", "stopp", "kiai", "fenster.geoeffnet", "fenster.geschlossen",
    /// "fenster.fokus", "fenster.minimiert", "inaktiv", "hintergrund", "konto". Siehe MODDING.md.
    /// </summary>
    public static void On(string name, Func<Wert, Task> handler)
    {
        ArgumentException.ThrowIfNullOrEmpty(name);
        ArgumentNullException.ThrowIfNull(handler);
        if (!Handler.TryGetValue(name, out var liste))
        {
            Handler[name] = liste = new List<Func<Wert, Task>>();
            Bruecke.Abonnieren(name);
        }
        liste.Add(handler);
    }

    public static void On(string name, Action<Wert> handler)
    {
        ArgumentNullException.ThrowIfNull(handler);
        On(name, daten =>
        {
            handler(daten);
            return Task.CompletedTask;
        });
    }

    internal static async Task Ausloesen(string name, string datenJson)
    {
        if (!Handler.TryGetValue(name, out var liste)) return;
        var daten = Wert.Lesen(datenJson);
        foreach (var handler in liste.ToArray())
        {
            try
            {
                await handler(daten);
            }
            catch (Exception fehler)
            {
                Fehler($"Fehler in Astrie.On(\"{name}\"): {Beschreiben(fehler)}");
            }
        }
    }

    // ------------------------------------------------------------------ Warten & Timer

    /// <summary>Wartet <paramref name="ms"/> Millisekunden, ohne AstrieOS zu blockieren.</summary>
    public static Task Warten(int ms) => Task.Delay(Math.Max(0, ms));

    private static readonly Dictionary<int, CancellationTokenSource> Timer = new();
    private static int naechsterTimer = 1;

    /// <summary>Führt <paramref name="aufgabe"/> einmal nach <paramref name="ms"/> aus. ID für <see cref="Stoppen"/>.</summary>
    public static int Nach(int ms, Func<Task> aufgabe)
    {
        var (id, abbruch) = NeuerTimer();
        _ = Task.Run(async () =>
        {
            await Warten(ms);
            if (abbruch.IsCancellationRequested) return;
            Timer.Remove(id);
            await Ausfuehren(aufgabe);
        });
        return id;
    }

    public static int Nach(int ms, Action aufgabe) => Nach(ms, () => { aufgabe(); return Task.CompletedTask; });

    /// <summary>Führt <paramref name="aufgabe"/> alle <paramref name="ms"/> aus (mindestens 50 ms).</summary>
    public static int Alle(int ms, Func<Task> aufgabe)
    {
        var (id, abbruch) = NeuerTimer();
        var abstand = Math.Max(50, ms);
        _ = Task.Run(async () =>
        {
            while (!abbruch.IsCancellationRequested)
            {
                await Warten(abstand);
                if (abbruch.IsCancellationRequested) return;
                await Ausfuehren(aufgabe);
            }
        });
        return id;
    }

    public static int Alle(int ms, Action aufgabe) => Alle(ms, () => { aufgabe(); return Task.CompletedTask; });

    public static void Stoppen(int id)
    {
        if (Timer.Remove(id, out var abbruch)) abbruch.Cancel();
    }

    private static (int, CancellationTokenSource) NeuerTimer()
    {
        var id = naechsterTimer++;
        var abbruch = new CancellationTokenSource();
        Timer[id] = abbruch;
        return (id, abbruch);
    }

    private static async Task Ausfuehren(Func<Task> aufgabe)
    {
        try
        {
            await aufgabe();
        }
        catch (Exception fehler)
        {
            Fehler($"Fehler im Timer: {Beschreiben(fehler)}");
        }
    }

    // ------------------------------------------------------------------ Meldungen

    /// <summary>Kurze Meldung unten rechts. typ: "info", "success", "warning" oder "error". Max. 5 / 10 s.</summary>
    public static Task Toast(string text, string typ = "info") => Rufen("toast", text, typ);

    /// <summary>Benachrichtigung im Benachrichtigungszentrum. Max. 3 / 10 s.</summary>
    public static Task Benachrichtigen(string titel, string text) => Rufen("benachrichtigen", titel, text);

    /// <summary>{ astrieVersion, apiVersion, sprache, renderModus, erlaubnisse }</summary>
    public static Task<Wert> SystemInfo() => Rufen("system.info");

    /// <summary>Big Screen: { aktiv, groesse, skala, ansicht, controller, art } – siehe MODDING-TV.md</summary>
    public static Task<Wert> TvInfo() => Rufen("tv.info");

    // ------------------------------------------------------------------ Bereiche

    /// <summary>Eigener Speicher der Mod (JSON, max. 64 KB pro Wert, 1 MB pro Mod).</summary>
    public static class Speicher
    {
        /// <summary>Gespeicherter Wert oder ein leerer <see cref="Wert"/>.</summary>
        public static Task<Wert> Lesen(string schluessel) => Rufen("speicher.lesen", schluessel);

        /// <summary>Speichert alles, was sich als JSON schreiben lässt (Zahlen, Text, Listen, Records …).</summary>
        public static Task Schreiben(string schluessel, object? wert) => Rufen("speicher.schreiben", schluessel, wert);

        public static Task Loeschen(string schluessel) => Rufen("speicher.loeschen", schluessel);

        public static async Task<string[]> Schluessel() =>
            (await Rufen("speicher.schluessel")).Elemente().Select(w => w.Text() ?? "").ToArray();
    }

    /// <summary>Erlaubnis „audio“: Systemton (z. B. "notification-done") oder Datei aus dem Paket.</summary>
    public static class Audio
    {
        public static Task Abspielen(string name) => Rufen("audio.abspielen", name);
    }

    /// <summary>Erlaubnis „hintergrund“: Bild aus dem Paket, nur solange die Mod läuft.</summary>
    public static class Hintergrund
    {
        public static Task Setzen(string pfad) => Rufen("hintergrund.setzen", pfad);
    }

    public static class Effekt
    {
        /// <summary>Erlaubnis „blitzlicht“: Farbe wie "#ff0000", 80–1500 ms.</summary>
        public static Task Blitz(string farbe, int ms = 300) => Rufen("effekt.blitz", farbe, ms);

        /// <summary>Erlaubnis „jumpscare“: Bild und Ton aus dem Paket, max. 1 / 30 s.</summary>
        public static Task Jumpscare(string bild, string? ton = null) => Rufen("effekt.jumpscare", bild, ton);
    }

    /// <summary>Erlaubnis „untertitel“. Ohne Sprecher steht der Mod-Name davor.</summary>
    public static class Untertitel
    {
        public static async Task<bool> Zeigen(string text, int ms = 3000, string? sprecher = null) =>
            (await Rufen("untertitel.zeigen", text, ms, sprecher)).Wahr();
    }

    /// <summary>Erlaubnis „dateien“: Dateien aus dem AstrieOS-Dateimanager lesen.</summary>
    public static class Dateien
    {
        /// <summary>Liste von { id, name, ordner, art, typ, groesse }.</summary>
        public static Task<Wert> Liste() => Rufen("dateien.liste");

        /// <summary>Textdateien bis 1 MB.</summary>
        public static async Task<string> Lesen(string id) => (await Rufen("dateien.lesen", id)).Text() ?? "";
    }

    /// <summary>
    /// Erlaubnis „widget“: eine Karte auf dem lebendigen Desktop (Orbit), höchstens 3 pro Mod. Beispiel:
    /// <c>Widget.Zeigen(new { titel = "Zähler", zahl = 42, einheit = "Besuche", fortschritt = 0.4,
    /// zeilen = new[] { new { text = "Heute", wert = "3" } }, knoepfe = new[] { new { id = "reset", text = "Zurücksetzen" } } })</c>.
    /// Klicks auf Knöpfe: <c>Astrie.On("widget.knopf", daten => …)</c> mit daten["knopf"].
    /// </summary>
    public static class Widget
    {
        public static Task Zeigen(object inhalt, string schluessel = "haupt") => Rufen("widget.zeigen", inhalt, schluessel);

        /// <summary>Ohne Schlüssel: alle Widgets dieser Mod entfernen.</summary>
        public static Task Entfernen(string? schluessel = null) => Rufen("widget.entfernen", schluessel);
    }

    /// <summary>
    /// Andere Mods (z. B. im selben Modpack). Empfangen: <c>Astrie.On("nachricht", d => …)</c> mit
    /// <c>d["von"]</c>, <c>d["kanal"]</c>, <c>d["daten"]</c>; dazu "mod.gestartet" und "mod.gestoppt".
    /// </summary>
    public static class Mods
    {
        /// <summary>[{ id, name, version, laeuft, modpack }]</summary>
        public static Task<Wert> Liste() => Rufen("mods.liste");

        /// <summary>An alle Mods mit „nachricht“-Abo (oder nur an <paramref name="an"/>). Ergebnis: Anzahl Empfänger.</summary>
        public static async Task<int> Senden(string kanal, object? daten, string? an = null)
            => (int)(await Rufen("mods.senden", kanal, daten, an)).Zahl(0);
    }

    // ------------------------------------------------------------------ Hilfen

    internal static async Task<Wert> Rufen(string methode, params object?[] args)
    {
        string json;
        try
        {
            json = await Bruecke.Rufen(methode, JsonSerializer.Serialize(args, JsonOptionen));
        }
        catch (JSException fehler)
        {
            throw new AstrieFehler(fehler.Message.StartsWith("Error: ", StringComparison.Ordinal) ? fehler.Message[7..] : fehler.Message);
        }
        return Wert.Lesen(json);
    }

    private static string Verbinden(object?[] teile) =>
        string.Join(' ', teile.Select(teil => teil switch
        {
            null => "null",
            Exception fehler => Beschreiben(fehler),
            _ => teil.ToString()
        }));

    internal static string Beschreiben(Exception fehler) =>
        fehler is AstrieFehler ? fehler.Message : $"{fehler.GetType().Name}: {fehler.Message}";
}
