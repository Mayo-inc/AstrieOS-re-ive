using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Android.Graphics;
using Color = Android.Graphics.Color;
using Paint = Android.Graphics.Paint;

namespace AstrieOS.Spiele;

/// <summary>
/// Texte einer Szene malen (Uhr, Titel vom Lied), wie textMalen in Szenen_renderer.js. Läuft auf dem Thread der Skripte: Sie fragen sofort
/// nach der Größe, und Malen dauert ein paar Millisekunden.
/// </summary>
public static partial class SzenenText
{
    private const float Zeile = 1.2f;
    private static readonly ConcurrentDictionary<string, Typeface> Schriften = [];

    /// <param name="auftrag">JSON aus Szenen_nativ.js (textMalen).</param>
    /// <param name="ausPaket">Schrift aus dem Paket der Szene, null = gibt es dort nicht.</param>
    /// <param name="ordner">Hier darf die Schrift als Datei liegen: Android liest sie nur so.</param>
    public static SzenenBild.TextBild Malen(string auftrag, Func<string, byte[]?> ausPaket, string ordner)
    {
        using var json = JsonDocument.Parse(auftrag);
        var a = json.RootElement;
        float Z(string n) => a.GetProperty(n).GetSingle();
        var (text, px, rand, randH, seite, deckend) = (a.GetProperty("text").GetString()!, Math.Clamp(Z("px"), 1, 4000), Z("rand"), Z("randH"), Z("seite"), a.GetProperty("deckend").GetBoolean());
        using var stift = new Paint(PaintFlags.AntiAlias | PaintFlags.SubpixelText);
        stift.SetTypeface(SchriftVon(a.GetProperty("schrift").GetString()!, ausPaket, ordner));
        stift.TextSize = px;
        var zeilen = Umbrechen(text, Z("breite"), stift).Take((int)Z("zeilen")).ToList();
        var hoch = px * Zeile;
        var b = Math.Max(1, zeilen.Max(z => stift.MeasureText(z))) + 2 * rand + px * 0.1f;
        var h = zeilen.Count * hoch + 2 * randH;
        // So fein, wie man es sieht, aber nie größer als nötig
        var f = Math.Max(0.05f, Math.Min(Z("fein"), Math.Min(4096 / b, 4096 / h)));
        var (pb, ph) = (Math.Clamp((int)MathF.Ceiling(b * f), 1, 4096), Math.Clamp((int)MathF.Ceiling(h * f), 1, 4096));
        using var bild = Bitmap.CreateBitmap(pb, ph, Bitmap.Config.Argb8888!)!;
        using var c = new Canvas(bild);
        c.Scale(pb / b, ph / h);
        if (deckend) c.DrawColor(Farbe(a.GetProperty("grund")));
        stift.Color = deckend ? Farbe(a.GetProperty("farbe")) : Color.White;
        stift.TextAlign = seite < 0 ? Paint.Align.Left! : seite > 0 ? Paint.Align.Right! : Paint.Align.Center!;
        var ort = seite < 0 ? rand + px * 0.05f : seite > 0 ? b - rand - px * 0.05f : b / 2;
        var m = stift.GetFontMetrics()!;
        for (var i = 0; i < zeilen.Count; i++) c.DrawText(zeilen[i].TrimEnd(), ort, randH + (i + 0.5f) * hoch - (m.Ascent + m.Descent) / 2, stift);
        var argb = new int[pb * ph];
        bild.GetPixels(argb, 0, pb, 0, 0, pb, ph);
        var aus = new byte[argb.Length * 4];
        // Ringsum weiß statt schwarz, sonst bekommen die Buchstaben dunkle Säume. Bunte Emojis bleiben, wie sie sind.
        var weiss = !deckend && !Emoji().IsMatch(text);
        for (var i = 0; i < argb.Length; i++)
        {
            var p = argb[i];
            (aus[i * 4], aus[i * 4 + 1], aus[i * 4 + 2], aus[i * 4 + 3]) = weiss ? ((byte)255, (byte)255, (byte)255, (byte)(p >>> 24)) : ((byte)(p >> 16), (byte)(p >> 8), (byte)p, (byte)(p >>> 24));
        }
        return new(aus, pb, ph, b, h);
    }

    private static Color Farbe(JsonElement f) => Color.Rgb((int)(Math.Clamp(f[0].GetSingle(), 0, 1) * 255 + 0.5f), (int)(Math.Clamp(f[1].GetSingle(), 0, 1) * 255 + 0.5f), (int)(Math.Clamp(f[2].GetSingle(), 0, 1) * 255 + 0.5f));

    private static IEnumerable<string> Umbrechen(string text, float breite, Paint stift)
    {
        foreach (var z in text.Replace("\r", "").Split('\n').Take(200))
        {
            if (breite <= 0) { yield return z; continue; }
            var jetzt = "";
            foreach (var w in Worte().Split(z))
            {
                if (jetzt.Length > 0 && stift.MeasureText((jetzt + w).TrimEnd()) > breite) { yield return jetzt; jetzt = w; }
                else jetzt += w;
            }
            yield return jetzt;
        }
    }

    private static Typeface SchriftVon(string name, Func<string, byte[]?> ausPaket, string ordner)
    {
        if (ausPaket(name) is not { } bytes) return Schriften.GetOrAdd(name, n =>
        {
            var system = System.IO.Path.GetFileNameWithoutExtension(n.StartsWith("systemfont_", StringComparison.OrdinalIgnoreCase) ? n[11..] : n);
            return Typeface.Create(Fest().IsMatch(system) ? "monospace" : Serifen().IsMatch(system) ? "serif" : "sans-serif", TypefaceStyle.Normal)!;
        });
        return Schriften.GetOrAdd(Convert.ToHexString(SHA256.HashData(bytes))[..24], k =>
        {
            var datei = System.IO.Path.Combine(ordner, $"szene-{k}.ttf");
            try
            {
                if (!File.Exists(datei)) File.WriteAllBytes(datei, bytes);
                return Typeface.CreateFromFile(datei) ?? Typeface.Default!;
            }
            catch (Exception e) when (e is IOException or Java.Lang.RuntimeException) { return Typeface.Default!; } // Android mag die Schrift nicht
        });
    }

    [GeneratedRegex("(?<=\\s)")] private static partial Regex Worte();
    [GeneratedRegex("consol|courier|mono", RegexOptions.IgnoreCase)] private static partial Regex Fest();
    [GeneratedRegex("times|georgia|serif", RegexOptions.IgnoreCase)] private static partial Regex Serifen();
    [GeneratedRegex("[☀-➿⬀-⯿]|\\uD83C[\\uDC00-\\uDFFF]|\\uD83D[\\uDC00-\\uDFFF]|\\uD83E[\\uDD00-\\uDFFF]")] private static partial Regex Emoji();
}
