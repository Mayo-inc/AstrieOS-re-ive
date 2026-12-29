namespace AstrieOS.Spiele;

/// <summary>
/// Wie eine Animation verläuft. Die Namen folgen easings.net: „Ein“ fängt langsam an, „Aus“ kommt sanft an,
/// „EinAus“ macht beides. „Zurueck“ schießt kurz über das Ziel hinaus, „Elastisch“ federt nach.
/// </summary>
public enum Kurve
{
    Linear,
    EinQuad, AusQuad, EinAusQuad,
    EinKubisch, AusKubisch, EinAusKubisch,
    EinQuint, AusQuint, EinAusQuint,
    EinExpo, AusExpo, EinAusExpo,
    EinZurueck, AusZurueck, EinAusZurueck,
    AusElastisch, AusSprung
}

public static class Kurven
{
    private const float C1 = 1.70158f, C2 = C1 * 1.525f, C3 = C1 + 1, C4 = 2 * MathF.PI / 3;

    /// <summary>Fortschritt <paramref name="t"/> von 0 bis 1 → Wert der Kurve (bei „Zurueck“ und „Elastisch“ auch etwas darüber).</summary>
    public static float Wert(this Kurve kurve, float t)
    {
        t = Math.Clamp(t, 0, 1);
        return kurve switch
        {
            Kurve.EinQuad => t * t,
            Kurve.AusQuad => 1 - (1 - t) * (1 - t),
            Kurve.EinAusQuad => t < 0.5f ? 2 * t * t : 1 - MathF.Pow(-2 * t + 2, 2) / 2,
            Kurve.EinKubisch => t * t * t,
            Kurve.AusKubisch => 1 - MathF.Pow(1 - t, 3),
            Kurve.EinAusKubisch => t < 0.5f ? 4 * t * t * t : 1 - MathF.Pow(-2 * t + 2, 3) / 2,
            Kurve.EinQuint => MathF.Pow(t, 5),
            Kurve.AusQuint => 1 - MathF.Pow(1 - t, 5),
            Kurve.EinAusQuint => t < 0.5f ? 16 * MathF.Pow(t, 5) : 1 - MathF.Pow(-2 * t + 2, 5) / 2,
            Kurve.EinExpo => t == 0 ? 0 : MathF.Pow(2, 10 * t - 10),
            Kurve.AusExpo => t == 1 ? 1 : 1 - MathF.Pow(2, -10 * t),
            Kurve.EinAusExpo => t is 0 or 1 ? t : t < 0.5f ? MathF.Pow(2, 20 * t - 10) / 2 : (2 - MathF.Pow(2, -20 * t + 10)) / 2,
            Kurve.EinZurueck => C3 * t * t * t - C1 * t * t,
            Kurve.AusZurueck => 1 + C3 * MathF.Pow(t - 1, 3) + C1 * MathF.Pow(t - 1, 2),
            Kurve.EinAusZurueck => t < 0.5f
                ? MathF.Pow(2 * t, 2) * ((C2 + 1) * 2 * t - C2) / 2
                : (MathF.Pow(2 * t - 2, 2) * ((C2 + 1) * (t * 2 - 2) + C2) + 2) / 2,
            Kurve.AusElastisch => t is 0 or 1 ? t : MathF.Pow(2, -10 * t) * MathF.Sin((t * 10 - 0.75f) * C4) + 1,
            Kurve.AusSprung => Sprung(t),
            _ => t
        };
    }

    /// <summary><see cref="Kurve.AusElastisch"/> mit wählbarer Stärke: 0 = sanft ankommen, 1 = wie gewohnt, darüber stärker.</summary>
    public static float Elastisch(float t, float staerke)
    {
        var sanft = Kurve.AusQuint.Wert(t);
        return sanft + (Kurve.AusElastisch.Wert(t) - sanft) * staerke;
    }

    private static float Sprung(float t)
    {
        const float n = 7.5625f, d = 2.75f;
        if (t < 1 / d) return n * t * t;
        if (t < 2 / d) return n * (t -= 1.5f / d) * t + 0.75f;
        if (t < 2.5f / d) return n * (t -= 2.25f / d) * t + 0.9375f;
        return n * (t -= 2.625f / d) * t + 0.984375f;
    }
}
