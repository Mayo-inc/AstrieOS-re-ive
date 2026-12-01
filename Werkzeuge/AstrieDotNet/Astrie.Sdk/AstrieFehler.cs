namespace AstrieOS;

/// <summary>AstrieOS hat einen Aufruf abgelehnt (fehlende Erlaubnis, Limit, ungültiger Wert …).</summary>
public sealed class AstrieFehler : Exception
{
    public AstrieFehler(string nachricht) : base(nachricht)
    {
    }
}
