namespace AstrieOS.Spiele;

/// <summary>
/// Menü über dem Spiel. AstrieOS zeichnet es selbst: So sieht es überall gleich aus und geht mit
/// Tastatur, Touch und Vorleseprogrammen.
/// </summary>
/// <example><code>MenueZeigen(new Menue("Pong").Knopf("Los!", Starten));</code></example>
public sealed class Menue(string titel, string text = "")
{
    private readonly List<(string Text, Action Aktion)> _knoepfe = [];

    public string Titel { get; } = titel;
    public string Text { get; } = text;
    public IReadOnlyList<(string Text, Action Aktion)> Knoepfe => _knoepfe;

    /// <summary>Der erste Knopf ist der wichtigste. Nach dem Klick geht das Menü zu.</summary>
    public Menue Knopf(string text, Action aktion)
    {
        _knoepfe.Add((text, aktion));
        return this;
    }
}
