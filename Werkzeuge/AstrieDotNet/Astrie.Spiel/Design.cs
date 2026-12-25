namespace AstrieOS.Spiele;

/// <summary>Wie aus einer Farbe ein ganzes Design wird (wie die Farbstile von Material You).</summary>
public enum Farbstil
{
    /// <summary>Die Werte aus dem CSS, wie im Web.</summary>
    Ausgewogen,
    Sanft,
    Kraeftig,
    /// <summary>Flächen und zweite Farbe in anderen Tönen.</summary>
    Ausdruck,
    /// <summary>So bunt wie die Quelle selbst.</summary>
    Treu,
    Grau
}

/// <summary>
/// Farben eines Touch-Designs von AstrieOS (Material, Expressive, Orbit, Sticker), hell oder dunkel, auf Wunsch aus
/// einer eigenen Farbe (Material You). Die Werte kommen aus dem CSS (Designs.g.cs, erzeugt von design_werte.py),
/// so sehen Web und Engine gleich aus. Namen wie im CSS ohne „--tm-“: p, onp, pc, onpc, s, s1–s3, t, t2, tert …
/// </summary>
public sealed partial class Design
{
    public static readonly string[] Namen = ["material", "expressive", "orbit", "sticker"];

    private readonly Dictionary<string, Farbe> _werte = [];

    private Design(string name, bool dunkel, Farbe? quelle, Farbstil farbstil) => (Name, Dunkel, Quelle, Farbstil) = (name, dunkel, quelle, farbstil);

    public string Name { get; }
    public bool Dunkel { get; }

    /// <summary>Eigene Farbe (Material You), aus der die Regeln mit oklch rechnen. null = feste Farben.</summary>
    public Farbe? Quelle { get; }

    /// <summary>Wie bunt die Farben aus <see cref="Quelle"/> werden.</summary>
    public Farbstil Farbstil { get; }

    /// <summary>Dasselbe Design mit anderer Quelle oder anderem Schema; der Farbstil bleibt.</summary>
    public Design Mit(Farbe? quelle, bool? dunkel = null) => Laden(Name, dunkel ?? Dunkel, quelle, Farbstil);

    /// <summary>Ab so viel Buntheit (OKLCH) hat eine Farbe einen Ton. Darunter ist sie grau, ihr Ton nur Rundung.</summary>
    public const float Grau = 0.012f;

    public static Design Laden(string name = "material", bool dunkel = true, Farbe? quelle = null, Farbstil farbstil = Farbstil.Ausgewogen)
    {
        if (!Namen.Contains(name)) name = "material";
        var d = new Design(name, dunkel, quelle, farbstil);
        foreach (var f in Fest)
            if (f.Design == name && f.Dunkel == dunkel) d._werte[f.Name] = f.Farbe;
        if (quelle is { } q)
        {
            var (_, bunt, ton) = Oklch(q);
            foreach (var f in AusQuelle)
                if (f.Design == name && f.Dunkel == dunkel) d._werte[f.Name] = Mischen(f.L, f.C, f.Drehung);

            // Eine graue Quelle gibt ein graues Design; dazwischen geht es weich über
            Farbe Mischen(float l, float c, float drehung)
            {
                var flaeche = c <= 0.035f; // Hintergründe und leise Schrift, der Rest sind Akzente
                var (staerke, mehr) = farbstil switch
                {
                    Farbstil.Sanft => (0.45f, 0f),
                    Farbstil.Kraeftig => (flaeche ? 1.9f : 1.4f, 0f),
                    Farbstil.Ausdruck => (flaeche ? 1.7f : 1.15f, drehung != 0 ? 80f : flaeche ? 25f : 0f),
                    Farbstil.Treu => (Math.Clamp(bunt / 0.13f, 0.25f, 1.7f), 0f),
                    Farbstil.Grau => (0f, 0f),
                    _ => (1f, 0f)
                };
                return AusOklch(l, c * staerke * Math.Clamp((bunt - Grau) / 0.018f, 0, 1), ton + drehung + mehr);
            }
        }
        return d;
    }

    /// <summary>Ein Wert nach Namen. Unbekannt: grell pink, damit es auffällt.</summary>
    public Farbe this[string name] => _werte.TryGetValue(name, out var f) ? f : new Farbe(255, 0, 255);

    public IReadOnlyDictionary<string, Farbe> Alle => _werte;

    public Farbe P => this["p"];
    public Farbe OnP => this["onp"];
    public Farbe Pc => this["pc"];
    public Farbe OnPc => this["onpc"];
    public Farbe S => this["s"];
    public Farbe S1 => this["s1"];
    public Farbe S2 => this["s2"];
    public Farbe S3 => this["s3"];
    public Farbe T => this["t"];
    public Farbe T2 => this["t2"];
    public Farbe Tert => this["tert"];
    public Farbe OnTert => this["ontert"];
    public Farbe Karte => this["karte"];
    public Farbe Fehler => this["fehler"];
    public Farbe Ok => this["ok"];
    public Farbe Info => this["info"];
    public Farbe Warnung => this["warnung"];

    // ------------------------------------------------------------------ OKLCH wie im Browser (CSS Color 4)

    /// <summary>sRGB → Helligkeit (0–1), Buntheit, Farbton in Grad.</summary>
    public static (float L, float C, float H) Oklch(Farbe f)
    {
        static double Linear(byte k) => k / 255.0 is var x && x <= 0.04045 ? x / 12.92 : Math.Pow((x + 0.055) / 1.055, 2.4);
        double r = Linear(f.R), g = Linear(f.G), b = Linear(f.B);
        var l = Math.Cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
        var m = Math.Cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
        var s = Math.Cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
        var L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
        var A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
        var B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
        var h = Math.Atan2(B, A) * 180 / Math.PI;
        return ((float)L, (float)Math.Sqrt(A * A + B * B), (float)(h < 0 ? h + 360 : h));
    }

    /// <summary>OKLCH → sRGB. Liegt die Farbe außerhalb von sRGB, wird wie im Browser die Buntheit verringert.</summary>
    public static Farbe AusOklch(float L, float C, float H, byte alpha = 255)
    {
        if (Rgb(L, C, H) is { } direkt) return Bauen(direkt, alpha);
        double unten = 0, oben = C;
        for (var i = 0; i < 24; i++)
        {
            var mitte = (unten + oben) / 2;
            if (Rgb(L, mitte, H) != null) unten = mitte;
            else oben = mitte;
        }
        return Bauen(Rgb(L, unten, H) ?? (L, L, L), alpha);
    }

    private static Farbe Bauen((double R, double G, double B) c, byte alpha)
    {
        static byte K(double x)
        {
            x = Math.Clamp(x, 0, 1);
            var v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.Pow(x, 1 / 2.4) - 0.055;
            return (byte)Math.Round(Math.Clamp(v, 0, 1) * 255);
        }
        return new Farbe(K(c.R), K(c.G), K(c.B), alpha);
    }

    /// <summary>Lineares sRGB, oder null, wenn es außerhalb liegt.</summary>
    private static (double R, double G, double B)? Rgb(double L, double C, double H)
    {
        var w = H * Math.PI / 180;
        double a = C * Math.Cos(w), b = C * Math.Sin(w);
        var l = Math.Pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
        var m = Math.Pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
        var s = Math.Pow(L - 0.0894841775 * a - 1.2914855480 * b, 3);
        var r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
        var g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
        var bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
        const double toleranz = 1e-4;
        return r < -toleranz || g < -toleranz || bl < -toleranz || r > 1 + toleranz || g > 1 + toleranz || bl > 1 + toleranz ? null : (r, g, bl);
    }
}
