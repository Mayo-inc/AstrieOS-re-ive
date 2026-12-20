using System.Globalization;
using System.Runtime.InteropServices.JavaScript;
using System.Text;
using System.Text.Json;

namespace AstrieOS;

/// <summary>
/// Zugang zu AstrieOS für C#-Mods (API 6). Gegenstück zu <c>astrie</c> in JavaScript, Lua und Java.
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
    public const int ApiVersion = 6;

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
    /// "fenster.fokus", "fenster.minimiert", "inaktiv", "hintergrund", "wallpaper", "konto". Siehe MODDING.md.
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

    /// <summary>Handy: { aktiv, design, designName, modus, appOffen, geteilt, hochkant } – siehe MODDING-TOUCH.md</summary>
    public static Task<Wert> TouchInfo() => Rufen("touch.info");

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

    /// <summary>
    /// Lebendige Hintergründe (ab API 5), siehe MODDING.md → Wallpaper. Eigene Wallpaper brauchen die Erlaubnis
    /// „hintergrund“, die Galerie des Nutzers die Erlaubnis „wallpaper“.
    /// Wechsel: <c>Astrie.On("wallpaper", daten => …)</c> mit daten["art"], daten["name"], daten["eigenes"].
    /// </summary>
    public static class Wallpaper
    {
        /// <summary>
        /// Erlaubnis „hintergrund“: Ordner mit project.json oder Videodatei aus dem Paket zeigen, nur solange die Mod läuft.
        /// werte = Startwerte der Regler, z. B. <c>new { tempo = 60 }</c>. Ergebnis: { name, art } mit art "web", "szene",
        /// "video" oder "bild"; leer, wenn inzwischen ein anderes gesetzt wurde. Max. 2 / 5 s.
        /// </summary>
        public static Task<Wert> Setzen(string pfad, object? werte = null) => Rufen("wallpaper.setzen", pfad, werte);

        /// <summary>Eigenes Wallpaper wegnehmen, der vorige Hintergrund kommt zurück.</summary>
        public static Task Entfernen() => Rufen("wallpaper.entfernen");

        /// <summary>
        /// Erlaubnis „hintergrund“: Regler des eigenen Wallpapers, z. B. <c>new { tempo = 90, farbe = "#ff8ec7" }</c>.
        /// Ergebnis: wie viele übernommen wurden. Max. 40 / 2 s.
        /// </summary>
        public static async Task<int> Regler(object werte) => (int)(await Rufen("wallpaper.regler", werte)).Zahl(0);

        /// <summary>Erlaubnis „hintergrund“: Zahnrad-Fenster des eigenen Wallpapers öffnen. false = es ist schon ein Fenster offen.</summary>
        public static async Task<bool> Einstellungen() => (await Rufen("wallpaper.einstellungen")).Wahr();

        /// <summary>{ art, name, eigenes, live, pausiert, fps }. Fremde Namen nur mit der Erlaubnis „wallpaper“.</summary>
        public static Task<Wert> Info() => Rufen("wallpaper.info");

        /// <summary>Erlaubnis „wallpaper“: Galerie des Nutzers als Liste von { id, name, art, aktiv } (ohne Dateien).</summary>
        public static Task<Wert> Liste() => Rufen("wallpaper.liste");

        /// <summary>Erlaubnis „wallpaper“: Wallpaper aus der Galerie zeigen. Ergebnis: { id, name }. Max. 4 / 10 s.</summary>
        public static Task<Wert> Waehlen(string id) => Rufen("wallpaper.waehlen", id);

        /// <summary>Erlaubnis „wallpaper“: nächstes oder zufälliges Wallpaper der Galerie. { id, name }, leer ohne Galerie. Max. 4 / 10 s.</summary>
        public static Task<Wert> Naechstes(bool zufall = false) => Rufen("wallpaper.naechstes", zufall);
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

    /// <summary>Tastenkürzel mit Alt (z. B. "Alt+K"); kommt als Ereignis „tastenkuerzel“ mit { kombi }. Höchstens 4.</summary>
    public static Task Tastenkuerzel(string kombi) => Rufen("tastenkuerzel", kombi);

    public static class Geraet
    {
        /// <summary>Handy vibrieren lassen: Dauer in ms oder Muster an, aus, an … (höchstens 8 Teile à 1 s).</summary>
        public static Task Vibrieren(params int[] muster) => Rufen("geraet.vibrieren", muster);
    }

    /// <summary>
    /// Erlaubnis „audio“: ein eigenes Instrument im Klangkasten – eine Ton-Datei aus dem Paket
    /// (<c>new { id = "synth", name = "Synth", datei = "synth.wav" }</c>) oder eine Synthesizer-Welle
    /// (<c>new { id = "saege", name = "Säge", welle = new { form = "saege", frequenz = 220, dauer = 0.3 } }</c>).
    /// Höchstens 4 pro Mod; sie verschwinden, wenn die Mod stoppt.
    /// </summary>
    public static class Klang
    {
        public static Task Instrument(object daten) => Rufen("klang.instrument", daten);

        /// <summary>Ohne id: alle Instrumente dieser Mod entfernen.</summary>
        public static Task Entfernen(string? id = null) => Rufen("klang.entfernen", id);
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
    /// Erlaubnis „avatar“: ein Live2D-Modell (Cubism 3/4), das über dem Desktop schwebt – wie VTube Studio.
    /// Es gibt einen Avatar; er gehört der Mod, die ihn zuerst lädt. Die Person kann ihn ziehen, mit dem Mausrad
    /// vergrößern, ausblenden und ein eigenes Modell (.zip) wählen – das eigene Modell gewinnt dann immer.
    /// Modelle: Cubism 3/4/5 (.model3.json, auch Editor 5.3), Cubism 2 (.model.json, falls AstrieOS die Laufzeit hat),
    /// oder nur .moc3/.moc (Einstellungen werden aus dem Ordner erzeugt).
    /// Ereignisse: "avatar.klick" (daten["bereich"]), "avatar.tracking" und "avatar.mikrofon" (daten["aktiv"]),
    /// "avatar.sichtbar" (daten["sichtbar"]), "avatar.modell" (daten["quelle"]: "eigenes" | "mod").
    /// </summary>
    public static class Avatar
    {
        /// <summary>
        /// Modell laden: Pfad einer .model3.json / .model.json / .moc3 im eigenen Paket (z. B. "modell/hiyori.model3.json"),
        /// oder null = das Modell, das die Person selbst gewählt hat (sonst ein Hinweis „Modell wählen“).
        /// Ergebnis: { geladen, quelle, name, cubism ("2", "3.0" … "5.3"), erzeugt, bewegungen: { Gruppe: Anzahl },
        /// ausdruecke, bereiche, parameter, tracking, mikrofon }.
        /// </summary>
        public static Task<Wert> Laden(string? pfad = null) => Rufen("avatar.laden", pfad);

        public static Task Entfernen() => Rufen("avatar.entfernen");

        /// <summary>Ein- oder ausblenden, ohne das Modell neu zu laden.</summary>
        public static async Task<bool> Zeigen(bool an = true) => (await Rufen("avatar.zeigen", an)).Wahr();

        public static Task<Wert> Info() => Rufen("avatar.info");

        /// <summary>x/y = linke obere Ecke als Anteil des Bildschirms (0–1), groesse = Höhe als Anteil (0,15–1,2).</summary>
        public static Task Position(double? x = null, double? y = null, double? groesse = null) =>
            Rufen("avatar.position", new { x, y, groesse });

        /// <summary>Bewegung aus einer Gruppe der .model3.json (z. B. "TapBody"); ohne Index eine zufällige.</summary>
        public static async Task<bool> Bewegung(string gruppe, int? index = null) =>
            (await Rufen("avatar.bewegung", gruppe, index)).Wahr();

        /// <summary>Ausdruck (Name aus der .model3.json); null setzt zurück.</summary>
        public static async Task<bool> Ausdruck(string? name) => (await Rufen("avatar.ausdruck", name)).Wahr();

        /// <summary>
        /// Live2D-Parameter festhalten, z. B. <c>new Dictionary&lt;string, double?&gt; { ["ParamCheek"] = 1 }</c>.
        /// ms = 0: bis zum Zurücksetzen (Wert null). Höchstens 60 Aufrufe pro Sekunde.
        /// </summary>
        public static Task Parameter(IReadOnlyDictionary<string, double?> werte, int ms = 0) => Rufen("avatar.parameter", werte, ms);

        /// <summary>Mund bewegen, als würde der Avatar sprechen (passt zu Untertitel.Zeigen).</summary>
        public static Task Sprechen(int ms) => Rufen("avatar.sprechen", ms);

        /// <summary>Für ms Millisekunden in eine Richtung schauen (x/y von -1 bis 1, y = 1 ist oben). Sonst folgt er der Maus.</summary>
        public static Task Schauen(double x, double y, int ms = 2000) => Rufen("avatar.schauen", x, y, ms);

        /// <summary>
        /// Face-Tracking über die Webcam an/aus (braucht zusätzlich die Erlaubnis „kamera“). Die Mod bekommt keine
        /// Kamerabilder; AstrieOS gibt nur Kopfwinkel, Augen und Mund an das Modell.
        /// </summary>
        public static async Task<bool> Tracking(bool an) => (await Rufen("avatar.tracking", an)).Wahr();

        /// <summary>
        /// Lip-Sync über das Mikrofon an/aus (braucht zusätzlich die Erlaubnis „mikrofon“). Nur die Lautstärke bewegt
        /// den Mund; die Mod bekommt keinen Ton. Ereignis "avatar.mikrofon" (daten["aktiv"]).
        /// </summary>
        public static async Task<bool> Mikrofon(bool an) => (await Rufen("avatar.mikrofon", an)).Wahr();

        /// <summary>
        /// Live-Untertitel an/aus (Erlaubnis „mikrofon“): Was die Person sagt, erscheint als Untertitel. Die Erkennung
        /// läuft nur auf dem Gerät; die Mod bekommt weder Ton noch Text. Ereignis "avatar.untertitel" (daten["aktiv"]).
        /// </summary>
        public static async Task<bool> Untertitel(bool an) => (await Rufen("avatar.untertitel", an)).Wahr();

        /// <summary>Eigene Modelle der Person: Liste von { name, cubism, aktiv } (ohne Dateien).</summary>
        public static Task<Wert> Modelle() => Rufen("avatar.modelle");

        /// <summary>
        /// Modell wechseln: Name eines eigenen Modells, null = Modell der Mod, "naechstes" / "vorheriges" = der Reihe nach.
        /// Danach kommt das Ereignis "avatar.modell".
        /// </summary>
        public static Task<Wert> Wechseln(string? ziel) => Rufen("avatar.wechseln", ziel);

        /// <summary>Toggle aus den Modell-Einstellungen schalten (an = null: umschalten). Gibt den neuen Zustand zurück.</summary>
        public static async Task<bool> Toggle(string name, bool? an = null) => (await Rufen("avatar.toggle", name, an)).Wahr();
    }

    /// <summary>
    /// Erlaubnis „desktop“: Verknüpfungen (Symbole) auf dem Desktop, höchstens 4 pro Mod, nur solange die Mod läuft.
    /// Klick → <c>Astrie.On("desktop.verknuepfung", daten => …)</c> mit daten["id"].
    /// </summary>
    public static class Desktop
    {
        /// <summary>Gleiche id = aktualisieren. bild = Bild aus dem Paket (ohne: Cover der Mod oder Anfangsbuchstabe).</summary>
        public static Task Verknuepfung(string id, string name, string? bild = null, string? beschreibung = null, string? farbe = null) =>
            Rufen("desktop.verknuepfung", new { id, name, bild, beschreibung, farbe });

        /// <summary>Ohne id: alle Verknüpfungen dieser Mod entfernen.</summary>
        public static Task Entfernen(string? id = null) => Rufen("desktop.entfernen", id);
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
            json = await Bruecke.Rufen(methode, AlsJson(args));
        }
        catch (JSException fehler)
        {
            throw new AstrieFehler(fehler.Message.StartsWith("Error: ", StringComparison.Ordinal) ? fehler.Message[7..] : fehler.Message);
        }
        return Wert.Lesen(json);
    }

    /// <summary>
    /// Argumente als JSON-Liste. Einfache Werte ohne JsonSerializer: Dessen erster Aufruf bereitet sich per Reflection
    /// vor, das kostet am Handy spürbar Zeit.
    /// </summary>
    internal static string AlsJson(object?[] args)
    {
        var json = new StringBuilder("[");
        foreach (var wert in args)
        {
            if (json.Length > 1) json.Append(',');
            switch (wert)
            {
                case null: json.Append("null"); break;
                case string text: json.Append('"').Append(JsonEncodedText.Encode(text).Value).Append('"'); break;
                case bool wahr: json.Append(wahr ? "true" : "false"); break;
                case int zahl: json.Append(CultureInfo.InvariantCulture, $"{zahl}"); break;
                case double zahl when double.IsFinite(zahl): json.Append(CultureInfo.InvariantCulture, $"{zahl:R}"); break;
                default: return JsonSerializer.Serialize(args, JsonOptionen);
            }
        }
        return json.Append(']').ToString();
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
