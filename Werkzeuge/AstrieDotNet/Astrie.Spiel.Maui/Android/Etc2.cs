namespace AstrieOS.Spiele;

/// <summary>
/// Bilder für die Grafikkarte packen (ETC2, kann jede ab OpenGL ES 3): 4 × 4 Pixel in 8 Byte, mit Deckkraft 16. Ein Viertel bis ein
/// Achtel des Speichers, und die Grafikkarte liest schneller. Drei Arten je Block: zwei Hälften mit je einer Farbe und
/// Helligkeitsstufen (ETC1, einzeln oder als Differenz) und „planar“ für weiche Verläufe. T- und H-Blöcke lassen wir aus.
/// </summary>
public static class Etc2
{
    private static readonly int[][] Stufen = [[2, 8], [5, 17], [9, 29], [13, 42], [18, 60], [24, 80], [33, 106], [47, 183]];
    // Zeilen der Deckkraft-Tabelle (EAC)
    private static readonly int[][] Deck =
    [
        [-3, -6, -9, -15, 2, 5, 8, 14], [-3, -7, -10, -13, 2, 6, 9, 12], [-2, -5, -8, -13, 1, 4, 7, 12], [-2, -4, -6, -13, 1, 3, 5, 12], [-3, -6, -8, -12, 2, 5, 7, 11], [-3, -7, -9, -11, 2, 6, 8, 10],
        [-4, -7, -8, -11, 3, 6, 7, 10], [-3, -5, -8, -11, 2, 4, 7, 10], [-2, -6, -8, -10, 1, 5, 7, 9], [-2, -5, -8, -10, 1, 4, 7, 9], [-2, -4, -8, -10, 1, 3, 7, 9], [-2, -5, -7, -10, 1, 4, 6, 9],
        [-3, -4, -7, -10, 2, 3, 6, 9], [-1, -2, -3, -10, 0, 1, 2, 9], [-4, -6, -8, -9, 3, 5, 7, 8], [-3, -5, -7, -9, 2, 4, 6, 8]
    ];

    public static int Groesse(int b, int h, bool deckkraft) => (b + 3) / 4 * ((h + 3) / 4) * (deckkraft ? 16 : 8);

    /// <summary>Ist jeder Pixel ganz deckend? Dann reicht die halbe Größe.</summary>
    public static bool Deckend(ReadOnlySpan<byte> rgba)
    {
        for (var i = 3; i < rgba.Length; i += 4) if (rgba[i] != 255) return false;
        return true;
    }

    /// <param name="rgba">b × h Pixel, Zeile für Zeile.</param>
    public static byte[] Packen(byte[] rgba, int b, int h, bool deckkraft, int gleichzeitig)
    {
        var (bb, bh, je) = ((b + 3) / 4, (h + 3) / 4, deckkraft ? 16 : 8);
        var aus = new byte[bb * bh * je];
        Parallel.For(0, bh, new ParallelOptions { MaxDegreeOfParallelism = gleichzeitig }, y =>
        {
            Span<byte> px = stackalloc byte[64];
            for (var x = 0; x < bb; x++)
            {
                for (var j = 0; j < 4; j++)
                    for (var i = 0; i < 4; i++)
                    {
                        // Über den Rand hinaus gilt der letzte Pixel
                        var q = (Math.Min(h - 1, y * 4 + j) * b + Math.Min(b - 1, x * 4 + i)) * 4;
                        rgba.AsSpan(q, 4).CopyTo(px[((j * 4 + i) * 4)..]);
                    }
                var ziel = aus.AsSpan((y * bb + x) * je, je);
                if (deckkraft) DeckBlock(px, ziel);
                FarbBlock(px, ziel[^8..]);
            }
        });
        return aus;
    }

    private static void Schreiben(Span<byte> ziel, ulong bits) { for (var i = 0; i < 8; i++) ziel[i] = (byte)(bits >> 56 - 8 * i); }

    // ------------------------------------------------------------------ Deckkraft

    private static void DeckBlock(ReadOnlySpan<byte> px, Span<byte> ziel)
    {
        int min = 255, max = 0;
        for (var i = 3; i < 64; i += 4) { min = Math.Min(min, px[i]); max = Math.Max(max, px[i]); }
        if (min == max) { Schreiben(ziel, (ulong)min << 56 | Gleich); return; }
        var (bester, bits) = (int.MaxValue, 0UL);
        for (var t = 0; t < 16; t++)
        {
            var tab = Deck[t];
            // Die Tabelle reicht von tab[3] bis tab[7]: Mitte und Streckung so, dass sie min und max trifft
            var weite = tab[7] - tab[3];
            var mal = Math.Clamp((int)MathF.Round((max - min) / (float)weite), 1, 15);
            var mitte = Math.Clamp((int)MathF.Round(min - tab[3] * mal + ((max - min) - weite * mal) / 2f), 0, 255);
            var fehler = 0;
            var stellen = 0UL;
            for (var i = 0; i < 16 && fehler < bester; i++)
            {
                var a = px[i * 4 + 3];
                var (nah, k) = (int.MaxValue, 0);
                for (var s = 0; s < 8; s++)
                {
                    var d = Math.Clamp(mitte + tab[s] * mal, 0, 255) - a;
                    if (d * d < nah) (nah, k) = (d * d, s);
                }
                fehler += nah;
                // Reihenfolge der Pixel: Spalte für Spalte, der erste ganz oben in den Bits
                stellen |= (ulong)k << 45 - 3 * (i / 4 + i % 4 * 4);
            }
            if (fehler < bester) (bester, bits) = (fehler, (ulong)mitte << 56 | (ulong)mal << 52 | (ulong)t << 48 | stellen);
        }
        Schreiben(ziel, bits);
    }

    // Alle Pixel auf Stufe 4 der Tabelle 13 (Wert 0): genau die Mitte, dazu Streckung 1
    private static readonly ulong Gleich = 1UL << 52 | 13UL << 48 | Enumerable.Range(0, 16).Aggregate(0UL, (b, i) => b | 4UL << 45 - 3 * i);

    // ------------------------------------------------------------------ Farbe

    private static void FarbBlock(ReadOnlySpan<byte> px, Span<byte> ziel)
    {
        var (bester, bits) = (int.MaxValue, 0UL);
        Span<int> mittel = stackalloc int[6], f = stackalloc int[6];
        for (var flip = 0; flip < 2; flip++)
        {
            mittel.Clear();
            for (var i = 0; i < 16; i++)
            {
                var t = (flip == 0 ? i % 4 : i / 4) >> 1;
                for (var c = 0; c < 3; c++) mittel[t * 3 + c] += px[i * 4 + c];
            }
            // Als Differenz: 5 Bit je Kanal, wenn beide Hälften nah beieinander liegen; sonst einzeln mit 4 Bit
            var nah = true;
            for (var c = 0; c < 6; c++) f[c] = (mittel[c] * 31 + 1020) / 2040;
            for (var c = 0; c < 3; c++) if (f[3 + c] - f[c] is < -4 or > 3) nah = false;
            if (!nah) for (var c = 0; c < 6; c++) f[c] = (mittel[c] * 15 + 1020) / 2040;
            var (fehler, tabellen, stellen) = (0, 0UL, 0UL);
            for (var t = 0; t < 2; t++)
            {
                var (r, g, b) = nah ? (Fuenf(f[t * 3]), Fuenf(f[t * 3 + 1]), Fuenf(f[t * 3 + 2])) : (f[t * 3] * 17, f[t * 3 + 1] * 17, f[t * 3 + 2] * 17);
                var (hBest, hTab, hBits) = (int.MaxValue, 0, 0UL);
                for (var k = 0; k < 8; k++)
                {
                    var (klein, gross) = (Stufen[k][0], Stufen[k][1]);
                    var (summe, teil) = (0, 0UL);
                    for (var i = 0; i < 16 && summe < hBest; i++)
                    {
                        if (((flip == 0 ? i % 4 : i / 4) >> 1) != t) continue;
                        var (pr, pg, pb) = ((int)px[i * 4], (int)px[i * 4 + 1], (int)px[i * 4 + 2]);
                        var (best, stufe) = (int.MaxValue, 0);
                        for (var s = 0; s < 4; s++)
                        {
                            var v = s switch { 0 => klein, 1 => gross, 2 => -klein, _ => -gross };
                            var e = Abstand(pr - Kl(r + v), pg - Kl(g + v), pb - Kl(b + v));
                            if (e < best) (best, stufe) = (e, s);
                        }
                        summe += best;
                        var stelle = i / 4 + i % 4 * 4;
                        teil |= (ulong)(stufe >> 1) << 16 + stelle | (ulong)(stufe & 1) << stelle;
                    }
                    if (summe < hBest) (hBest, hTab, hBits) = (summe, k, teil);
                }
                fehler += hBest;
                tabellen |= (ulong)hTab << (t == 0 ? 37 : 34);
                stellen |= hBits;
            }
            if (fehler >= bester) continue;
            bester = fehler;
            bits = tabellen | stellen | (ulong)flip << 32;
            if (nah)
            {
                bits |= 1UL << 33;
                for (var c = 0; c < 3; c++) bits |= (ulong)f[c] << 59 - 8 * c | (ulong)(f[3 + c] - f[c] & 7) << 56 - 8 * c;
            }
            else for (var c = 0; c < 3; c++) bits |= (ulong)f[c] << 60 - 8 * c | (ulong)f[3 + c] << 56 - 8 * c;
        }
        if (bester > 60 && Planar(px, bester) is { } planar) bits = planar;
        Schreiben(ziel, bits);
    }

    private static int Fuenf(int x) => x << 3 | x >> 2;
    private static int Sechs(int x) => x << 2 | x >> 4;
    private static int Sieben(int x) => x << 1 | x >> 6;
    private static int Kl(int x) => x < 0 ? 0 : x > 255 ? 255 : x;
    private static int Abstand(int r, int g, int b) => 3 * r * r + 6 * g * g + b * b; // das Auge sieht Grün am besten

    /// <summary>Eine schräge Ebene durch die Farben: Ecke links oben, rechts und unten. null = nicht besser.</summary>
    private static ulong? Planar(ReadOnlySpan<byte> px, int bester)
    {
        Span<int> o = stackalloc int[3], re = stackalloc int[3], un = stackalloc int[3];
        Span<int> oo = stackalloc int[3], rr = stackalloc int[3], uu = stackalloc int[3];
        for (var c = 0; c < 3; c++)
        {
            // Ausgleichsgerade in x und y (Mitte bei 1,5; Summe der Quadrate 20 je Richtung)
            float m = 0, sx = 0, sy = 0;
            for (var i = 0; i < 16; i++) { float w = px[i * 4 + c]; m += w; sx += w * (i % 4 - 1.5f); sy += w * (i / 4 - 1.5f); }
            m /= 16; sx /= 20; sy /= 20;
            var ecke = m - 1.5f * (sx + sy);
            var hoch = c == 1 ? 127 : 63;
            int Q(float w) => Math.Clamp((int)MathF.Round(w * hoch / 255f), 0, hoch);
            (o[c], re[c], un[c]) = (Q(ecke), Q(ecke + 4 * sx), Q(ecke + 4 * sy));
            int A(int x) => hoch == 127 ? Sieben(x) : Sechs(x);
            (oo[c], rr[c], uu[c]) = (A(o[c]), A(re[c]), A(un[c]));
        }
        Span<int> d = stackalloc int[3];
        var fehler = 0;
        for (var i = 0; i < 16 && fehler < bester; i++)
        {
            var (x, y) = (i % 4, i / 4);
            for (var c = 0; c < 3; c++) d[c] = Kl(x * (rr[c] - oo[c]) + y * (uu[c] - oo[c]) + 4 * oo[c] + 2 >> 2) - px[i * 4 + c];
            fehler += Abstand(d[0], d[1], d[2]);
        }
        if (fehler >= bester) return null;
        // Erkannt wird „planar“ daran, dass Blau in der Differenz-Schreibweise überläuft; Rot und Grün dürfen das nicht. Dafür gibt es freie Bits.
        ulong r = (ulong)o[0], g = (ulong)o[1], b = (ulong)o[2], rh = (ulong)re[0], gh = (ulong)re[1], bh = (ulong)re[2], rv = (ulong)un[0], gv = (ulong)un[1], bv = (ulong)un[2];
        var bits = r << 57 | (g >> 6) << 56 | (g & 63) << 49 | (b >> 5) << 48 | (b >> 3 & 3) << 43 | (b & 7) << 39 | (rh >> 1) << 34 | 1UL << 33 | (rh & 1) << 32
            | gh << 25 | bh << 19 | rv << 13 | gv << 6 | bv;
        // Rot: Bit 63 so, dass nichts überläuft. Differenz steht in 58–56, Farbe in 63–59
        if (Ueberlauf(bits, 56)) bits |= 1UL << 63;
        if (Ueberlauf(bits, 48)) bits |= 1UL << 55;
        // Blau: 47–45 und 42 frei; hier soll es überlaufen
        for (var k = 0UL; k < 16; k++)
        {
            var mit = bits & ~(7UL << 45 | 1UL << 42) | (k >> 1) << 45 | (k & 1) << 42;
            if (Ueberlauf(mit, 40)) return !Ueberlauf(mit, 56) && !Ueberlauf(mit, 48) ? mit : null;
        }
        return null;
    }

    private static bool Ueberlauf(ulong bits, int ab)
    {
        var (farbe, weg) = ((int)(bits >> ab + 3 & 31), (int)(bits >> ab & 7));
        return farbe + (weg >= 4 ? weg - 8 : weg) is < 0 or > 31;
    }
}
