using System.Globalization;
using System.Text.Json;

namespace AstrieOS;

/// <summary>
/// Ein Wert aus AstrieOS (Ereignisdaten, Speicher, Antworten):
/// <c>daten["type"].Text()</c>, <c>wert.Zahl(0)</c>, <c>liste[2]["name"].Text("?")</c>.
/// Ein fehlender Wert ist „leer“ statt null – Lesen wirft also nie eine NullReferenceException.
/// </summary>
public sealed class Wert
{
    /// <summary>Ein leerer Wert.</summary>
    public static readonly Wert Leer = new(null);

    private readonly JsonElement? element;

    private Wert(JsonElement? element)
    {
        this.element = element;
    }

    internal static Wert Lesen(string? json)
    {
        if (string.IsNullOrEmpty(json) || json == "null") return Leer; // die häufigste Antwort, ohne JSON-Leser
        using var dokument = JsonDocument.Parse(json);
        return new Wert(dokument.RootElement.Clone());
    }

    /// <summary>null, undefined oder nicht vorhanden.</summary>
    public bool IstLeer => element is not { } e || e.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined;

    /// <summary>Als Text (Zahlen und Objekte als JSON), oder <paramref name="standard"/> wenn leer.</summary>
    public string? Text(string? standard = null)
    {
        if (IstLeer) return standard;
        var e = element!.Value;
        return e.ValueKind == JsonValueKind.String ? e.GetString() : e.GetRawText();
    }

    /// <summary>Als Zahl, oder <paramref name="standard"/> wenn leer bzw. keine Zahl.</summary>
    public double Zahl(double standard = 0)
    {
        if (IstLeer) return standard;
        var e = element!.Value;
        if (e.ValueKind == JsonValueKind.Number) return e.GetDouble();
        if (e.ValueKind == JsonValueKind.String && double.TryParse(e.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var zahl)) return zahl;
        return standard;
    }

    /// <summary>Wahr wie in JavaScript: true, Zahl ≠ 0, nicht-leerer Text, Objekt, Liste.</summary>
    public bool Wahr()
    {
        if (IstLeer) return false;
        var e = element!.Value;
        return e.ValueKind switch
        {
            JsonValueKind.False => false,
            JsonValueKind.Number => e.GetDouble() != 0,
            JsonValueKind.String => e.GetString()!.Length > 0,
            _ => true
        };
    }

    /// <summary>Feld eines Objekts, z. B. <c>daten["title"]</c>.</summary>
    public Wert this[string feld] =>
        !IstLeer && element!.Value.ValueKind == JsonValueKind.Object && element.Value.TryGetProperty(feld, out var wert) ? new Wert(wert) : Leer;

    /// <summary>Element einer Liste.</summary>
    public Wert this[int index] =>
        !IstLeer && element!.Value.ValueKind == JsonValueKind.Array && index >= 0 && index < element.Value.GetArrayLength() ? new Wert(element.Value[index]) : Leer;

    /// <summary>Länge einer Liste (0, wenn keine Liste).</summary>
    public int Laenge => !IstLeer && element!.Value.ValueKind == JsonValueKind.Array ? element.Value.GetArrayLength() : 0;

    /// <summary>Alle Elemente einer Liste.</summary>
    public IEnumerable<Wert> Elemente()
    {
        for (var i = 0; i < Laenge; i++) yield return this[i];
    }

    /// <summary>Als JSON-Text.</summary>
    public string Json => IstLeer ? "null" : element!.Value.GetRawText();

    /// <summary>In einen eigenen Typ umwandeln, z. B. <c>wert.Als&lt;MeinRecord&gt;()</c>.</summary>
    public T? Als<T>() => IstLeer ? default : JsonSerializer.Deserialize<T>(Json, Astrie.JsonOptionen);

    public override string ToString() => IstLeer ? "null" : Text() ?? "null";
}
