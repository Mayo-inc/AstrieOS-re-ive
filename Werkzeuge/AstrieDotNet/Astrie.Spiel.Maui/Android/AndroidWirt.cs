using System.Text.Json;
using Android.Content;
using Android.Media;

namespace AstrieOS.Spiele;

/// <summary>
/// Spielt in der App die Rolle von AstrieOS: Töne aus dem Paket und Speicher. Alles andere gibt es hier nicht.
/// </summary>
public sealed class AndroidWirt : IWirt
{
    private const string EinstellungTonAus = "tonAus";

    private readonly Context _context;
    private readonly ISharedPreferences _speicher;
    private readonly SoundPool _toene;
    private readonly Dictionary<string, int> _tonNummer = [];
    private readonly string _id, _name, _version;

    private static ISharedPreferences? _einstellungen;
    private static bool _tonAus;

    public static bool TonAus
    {
        get => _tonAus;
        set
        {
            _tonAus = value;
            _einstellungen?.Edit()!.PutBoolean(EinstellungTonAus, value)!.Apply();
        }
    }

    /// <param name="tonOrdner">Ordner mit Tönen in den Assets. Alle laden sofort, damit der erste nicht zu spät kommt.</param>
    public AndroidWirt(Context context, string id, string name, string version, string tonOrdner = "ton")
    {
        (_context, _id, _name, _version) = (context, id, name, version);
        _speicher = context.GetSharedPreferences("speicher", FileCreationMode.Private)!;
        _einstellungen = context.GetSharedPreferences("einstellungen", FileCreationMode.Private)!;
        _tonAus = _einstellungen.GetBoolean(EinstellungTonAus, false);
        _toene = new SoundPool.Builder().SetMaxStreams(6)!
            .SetAudioAttributes(new AudioAttributes.Builder().SetUsage(AudioUsageKind.Game)!.SetContentType(AudioContentType.Sonification)!.Build()!)!.Build()!;
        foreach (var datei in context.Assets!.List(tonOrdner) ?? [])
        {
            using var fd = context.Assets.OpenFd($"{tonOrdner}/{datei}");
            _tonNummer[$"{tonOrdner}/{datei}"] = _toene.Load(fd, 1);
        }
    }

    public Task<string> Rufen(string methode, string argsJson)
    {
        using var dokument = JsonDocument.Parse(argsJson);
        var args = dokument.RootElement;
        string Text(int i) => i < args.GetArrayLength() ? args[i].ToString() : "";
        switch (methode)
        {
            case "audio.abspielen":
                if (TonAus) break;
                if (!_tonNummer.TryGetValue(Text(0), out var ton)) throw new AstrieFehler($"Ton „{Text(0)}“ ist nicht in der App.");
                _toene.Play(ton, 0.6f, 0.6f, 1, 0, 1);
                break;
            case "speicher.lesen":
                return Task.FromResult(_speicher.GetString(Text(0), null) ?? "null");
            case "speicher.schreiben":
                _speicher.Edit()!.PutString(Text(0), args.GetArrayLength() > 1 ? args[1].GetRawText() : "null")!.Apply();
                break;
            case "speicher.loeschen":
                _speicher.Edit()!.Remove(Text(0))!.Apply();
                break;
            case "speicher.schluessel":
                return Task.FromResult($"[{string.Join(',', _speicher.All!.Keys.Select(k => $"\"{JsonEncodedText.Encode(k)}\""))}]");
            default:
                throw new AstrieFehler($"astrie.{methode} gibt es nur in AstrieOS, nicht in der App.");
        }
        return Task.FromResult("null");
    }

    public void Log(string stufe, string text)
    {
        if (stufe == "fehler") global::Android.Util.Log.Error("AstrieMod", text);
        else global::Android.Util.Log.Info("AstrieMod", text);
    }

    public string? Mod(string feld) => feld switch { "id" => _id, "name" => _name, "version" => _version, _ => null };

    public string? Datei(string pfad)
    {
        try
        {
            using var leser = new StreamReader(_context.Assets!.Open(pfad));
            return leser.ReadToEnd();
        }
        catch (Java.IO.IOException) { return null; }
    }
}
