using System.Runtime.InteropServices;
using System.Text.Json;

namespace AstrieOS.Spiele;

// Knochen-Figuren einer Szene („Puppet Warp“): ein Netz aus Dreiecken, das Animationen und Federn an Knochen verbiegen. Dieselbe
// Rechnung wie class Bewegt und class Figur in Szenen_renderer.js, Änderungen immer an beiden Stellen.
public sealed unsafe partial class SzenenBild
{
    private sealed class Feder
    {
        public bool Dreht, Schiebt, AchseX, AchseY;
        public float[] Spitze = [], Starr = [], Reibung = [], Traege = [];
        public float[]? Schwer, Grenze;
        public float Weit, Kraft;
        // Stand
        public float X, Y, W, VX, VY, VW, ZielX, ZielY, ZielW;
        public bool HatZiel;
    }
    private sealed class Knochen { public int Eltern; public float[] Ruhe = [], Zurueck = [], Stellung = [], Welt = new float[9]; public Feder? Feder; }
    private sealed class Film { public int Id; public string Modus = ""; public float Fps; public int Bilder; public float[]?[] Spuren = []; }
    private sealed class FilmEbene { public Film Film = null!; public float Frame, Menge, Tempo; public bool Dazu, Rueck, Laeuft = true, Da = true; }

    private sealed class Figur
    {
        public Knochen[] Gerippe = [];
        public FilmEbene[] Ebenen = [];
        public Film[] Filme = [];
        public float[] Netz = [], Werte = [];
        public ushort[] Wer = [], Ecken = [];
        public uint Vao;
        private bool _neu = true, _wach;
        private readonly float[] _m = new float[9], _v = new float[9];

        public void Vorbereiten()
        {
            Werte = new float[Gerippe.Length * 6];
            var welt = new float[Gerippe.Length][];
            for (var i = 0; i < Gerippe.Length; i++)
            {
                var k = Gerippe[i];
                var m = welt[i] = k.Eltern < 0 ? k.Ruhe : Mal(welt[k.Eltern], k.Ruhe);
                var d = m[0] * m[4] - m[1] * m[3];
                if (d == 0) d = 1e-9f;
                k.Zurueck = [m[4] / d, -m[1] / d, 0, -m[3] / d, m[0] / d, 0, (m[3] * m[7] - m[4] * m[6]) / d, (m[1] * m[6] - m[0] * m[7]) / d, 1];
                // Ruhelage als Ort, Drehung, Größe, damit sich Animationen mischen lassen
                var r = k.Ruhe;
                var seite = r[0] * r[4] - r[1] * r[3];
                k.Stellung = [r[6], r[7], MathF.Atan2(r[1], r[0]), Lang(r[0], r[1]), Lang(r[3], r[4]) * (seite < 0 ? -1 : 1)];
            }
            Stellen(0);
        }

        /// <summary>Uhren aller Animationen weiter. → true, wenn sich etwas bewegt hat</summary>
        public bool Schritt(float dt)
        {
            foreach (var e in Ebenen)
            {
                if (!e.Laeuft || !e.Da) continue;
                var (f, n) = (e.Film, e.Film.Bilder);
                var neu = e.Frame + dt * f.Fps * e.Tempo * (e.Rueck ? -1 : 1);
                if (neu >= n || neu < 0)
                {
                    if (f.Modus == "loop") neu = (neu % n + n) % n;
                    else if (f.Modus == "mirror") { e.Rueck = neu >= n; neu = Math.Clamp(neu >= n ? 2 * n - neu : -neu, 0, n); }
                    else { neu = Math.Clamp(neu, 0, n); e.Laeuft = false; }
                }
                if (neu != e.Frame) _neu = true;
                e.Frame = neu;
            }
            if (!_neu && !_wach) return false;
            Stellen(dt);
            return true;
        }

        /// <summary>Was Skripte an den Animationen geändert haben: [film, bild oder null, läuft, tempo, menge, sichtbar, dazu, rückwärts].</summary>
        public void EbenenSetzen(JsonElement liste)
        {
            var alt = Ebenen;
            var neu = new List<FilmEbene>();
            foreach (var z in liste.EnumerateArray())
            {
                var film = Array.Find(Filme, f => f.Id == z[0].GetInt32());
                var e = neu.Count < alt.Length && alt[neu.Count].Film == film ? alt[neu.Count] : new FilmEbene { Film = film! };
                if (z[1].ValueKind == JsonValueKind.Number) (e.Frame, e.Laeuft, e.Rueck) = (z[1].GetSingle(), z[2].GetBoolean(), z[7].GetBoolean());
                (e.Tempo, e.Menge, e.Dazu, e.Da) = (z[3].GetSingle(), z[4].GetSingle(), z[6].GetBoolean(), film != null && z[5].GetBoolean());
                neu.Add(e);
            }
            (Ebenen, _neu) = ([.. neu], true);
        }

        private void Stellen(float dt)
        {
            _neu = _wach = false;
            Span<float> t = stackalloc float[5];
            for (var k = 0; k < Gerippe.Length; k++)
            {
                var g = Gerippe[k];
                var r = g.Stellung;
                r.AsSpan().CopyTo(t);
                foreach (var e in Ebenen)
                {
                    if (!e.Da || e.Film.Spuren[k] is not { } d) continue;
                    var letzte = d.Length / 5 - 1;
                    var i = Math.Min(letzte, (int)MathF.Floor(e.Frame));
                    var (j, z) = (Math.Min(letzte, i + 1), Math.Min(1, e.Frame - i));
                    for (var s = 0; s < 5; s++)
                    {
                        var von = d[i * 5 + s];
                        var weg = d[j * 5 + s] - von;
                        if (s == 2) weg -= Tau * MathF.Round(weg / Tau);
                        var w = von + weg * z;
                        if (!e.Dazu) t[s] += (w - t[s]) * e.Menge;
                        else if (s < 3) t[s] += (w - r[s]) * e.Menge; // additiv: Unterschied zur Ruhelage
                        else t[s] *= 1 + (w / (r[s] == 0 ? 1 : r[s]) - 1) * e.Menge;
                    }
                }
                var (c, sn) = (MathF.Cos(t[2]), MathF.Sin(t[2]));
                var m = _m;
                (m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]) = (c * t[3], sn * t[3], 0, -sn * t[4], c * t[4], 0, t[0], t[1], 1);
                if (g.Eltern < 0) m.AsSpan().CopyTo(g.Welt); else MalIn(Gerippe[g.Eltern].Welt, m, g.Welt);
                if (g.Feder != null) Schwingen(g.Feder, g.Welt, dt);
                MalIn(g.Welt, g.Zurueck, _v);
                (Werte[k * 6], Werte[k * 6 + 1], Werte[k * 6 + 2], Werte[k * 6 + 3], Werte[k * 6 + 4], Werte[k * 6 + 5]) = (_v[0], _v[3], _v[6], _v[1], _v[4], _v[7]);
            }
        }

        /// <summary>Federn und Schwerkraft: <paramref name="m"/> ist, wo die Animation den Knochen hinhaben will. Er bleibt träge zurück und schwingt nach.</summary>
        private void Schwingen(Feder f, float[] m, float dt)
        {
            var (sx, sy, px, py, wo) = (f.Spitze[0], f.Spitze[1], m[6], m[7], MathF.Atan2(m[1], m[0]));
            var (rx, ry) = (m[0] * sx + m[3] * sy, m[1] * sx + m[4] * sy);
            var lang = Lang(rx, ry) is > 0 and var l ? l : 1;
            var alt = f.W + f.X + f.Y;
            if (f.HatZiel)
            {
                var (dx, dy, dw) = (px - f.ZielX, py - f.ZielY, wo - f.ZielW);
                dw -= Tau * MathF.Round(dw / Tau);
                if (f.Schiebt) (f.X, f.Y) = (f.X - dx * f.Traege[1], f.Y - dy * f.Traege[1]);
                if (f.Dreht)
                {
                    // Wandert der Knochen, bleibt seine Spitze zurück: Das dreht ihn auch
                    var (c, s) = (MathF.Cos(f.W), MathF.Sin(f.W));
                    var (ax, ay) = (rx * c - ry * s, rx * s + ry * c);
                    f.W -= (dw + Math.Clamp((ax * dy - ay * dx) / (lang * lang), -1, 1)) * f.Traege[0];
                }
                var n = Math.Max(1, (int)MathF.Ceiling(dt * 120));
                var h = dt / n;
                for (var i = 0; i < n; i++)
                {
                    if (f.Dreht)
                    {
                        var (c, s) = (MathF.Cos(f.W), MathF.Sin(f.W));
                        var zug = f.Schwer != null ? ((rx * c - ry * s) * f.Schwer[1] - (rx * s + ry * c) * f.Schwer[0]) / lang : 0;
                        f.VW = (f.VW + Math.Clamp(zug - Math.Min(1e4f, f.Starr[0]) * f.W, -f.Kraft, f.Kraft) * h) / (1 + f.Reibung[0] * h);
                        f.W += f.VW * h;
                        if (f.Grenze != null && (f.W < f.Grenze[0] || f.W > f.Grenze[1])) (f.W, f.VW) = (Math.Max(f.Grenze[0], Math.Min(f.Grenze[1], f.W)), 0);
                    }
                    if (f.Schiebt)
                    {
                        var weich = Math.Min(1e4f, f.Starr[1]);
                        var (gx, gy) = f.Schwer != null ? (f.Schwer[0], f.Schwer[1]) : (0, 0);
                        f.VX = (f.VX + (gx * lang - weich * f.X) * h) / (1 + f.Reibung[1] * h);
                        f.VY = (f.VY + (gy * lang - weich * f.Y) * h) / (1 + f.Reibung[1] * h);
                        (f.X, f.Y) = (f.X + f.VX * h, f.Y + f.VY * h);
                    }
                }
            }
            if (f.Schiebt)
            {
                if (!f.AchseX || !f.AchseY)
                {
                    // Nur entlang der erlaubten Achse des Knochens
                    var i = f.AchseX ? 0 : 3;
                    var la = Lang(m[i], m[i + 1]) is > 0 and var q ? q : 1;
                    var (ax, ay) = (m[i] / la, m[i + 1] / la);
                    var an = f.AchseX || f.AchseY ? f.X * ax + f.Y * ay : 0;
                    (f.X, f.Y) = (ax * an, ay * an);
                }
                var weg = Lang(f.X, f.Y);
                if (weg > f.Weit) (f.X, f.Y, f.VX, f.VY) = (f.X * f.Weit / weg, f.Y * f.Weit / weg, 0, 0);
            }
            (f.ZielX, f.ZielY, f.ZielW, f.HatZiel) = (px, py, wo, true);
            if (MathF.Abs(f.VW) * lang + Lang(f.VX, f.VY) > 0.3f || MathF.Abs(f.W + f.X + f.Y - alt) > 1e-4f) _wach = true;
            else (f.VW, f.VX, f.VY) = (0, 0, 0);
            if (f.W != 0)
            {
                var (c, s) = (MathF.Cos(f.W), MathF.Sin(f.W));
                for (var i = 0; i <= 3; i += 3) (m[i], m[i + 1]) = (m[i] * c - m[i + 1] * s, m[i] * s + m[i + 1] * c);
            }
            m[6] += f.X;
            m[7] += f.Y;
        }
    }

    private static float Lang(float x, float y) => MathF.Sqrt(x * x + y * y);

    private static void MalIn(float[] a, float[] b, float[] aus)
    {
        for (var s = 0; s < 9; s += 3) for (var z = 0; z < 3; z++) aus[s + z] = a[z] * b[s] + a[z + 3] * b[s + 1] + a[z + 6] * b[s + 2];
    }

    // ------------------------------------------------------------------ Lesen und Hochladen

    private static T[] Roh<T>(FileStream datei, (long Ab, int Lang)[] daten, int nr) where T : unmanaged
    {
        var (ab, lang) = daten[nr];
        var aus = new T[lang / sizeof(T)];
        datei.Position = ab;
        datei.ReadExactly(MemoryMarshal.AsBytes(aus.AsSpan()));
        return aus;
    }

    private static Figur FigurLesen(JsonElement e, FileStream datei, (long, int)[] daten)
    {
        float[] Zahlenreihe(string n) => Roh<float>(datei, daten, e.GetProperty(n).GetInt32());
        ushort[] Nummern(string n) => Roh<ushort>(datei, daten, e.GetProperty(n).GetInt32());
        var (ort, uv, gewicht) = (Zahlenreihe("ort"), Zahlenreihe("uv"), Zahlenreihe("gewicht"));
        var f = new Figur { Wer = Nummern("knochen"), Ecken = Nummern("ecken") };
        var punkte = ort.Length / 2;
        if (uv.Length != punkte * 2 || gewicht.Length != punkte * 4 || f.Wer.Length != punkte * 4 || f.Ecken.Any(x => x >= punkte)) throw new InvalidDataException("Rezept: Figur kaputt");
        // Alles je Punkt nebeneinander: Ort, Bildstelle, Gewichte
        f.Netz = new float[punkte * 8];
        for (var i = 0; i < punkte; i++)
        {
            ort.AsSpan(i * 2, 2).CopyTo(f.Netz.AsSpan(i * 8));
            uv.AsSpan(i * 2, 2).CopyTo(f.Netz.AsSpan(i * 8 + 2));
            gewicht.AsSpan(i * 4, 4).CopyTo(f.Netz.AsSpan(i * 8 + 4));
        }
        f.Gerippe = [.. e.GetProperty("gerippe").EnumerateArray().Select((k, nr) => new Knochen
        {
            Eltern = k.GetProperty("eltern").GetInt32() is var v && v < nr ? v : throw new InvalidDataException("Rezept: Figur kaputt"),
            Ruhe = Zahlen(k, "ruhe"),
            Feder = k.GetProperty("feder") is { ValueKind: JsonValueKind.Object } x ? new Feder
            {
                Dreht = Ja(x, "dreht"), Schiebt = Ja(x, "schiebt"), AchseX = x.GetProperty("achsen")[0].GetBoolean(), AchseY = x.GetProperty("achsen")[1].GetBoolean(),
                Spitze = Zahlen(x, "spitze"), Starr = Zahlen(x, "starr"), Reibung = Zahlen(x, "reibung"), Traege = Zahlen(x, "traege"), Weit = Zahl(x, "weit"), Kraft = Zahl(x, "kraft"),
                Schwer = x.GetProperty("schwer").ValueKind == JsonValueKind.Array ? Zahlen(x, "schwer") : null, Grenze = x.GetProperty("grenze").ValueKind == JsonValueKind.Array ? Zahlen(x, "grenze") : null
            } : null
        })];
        if (f.Wer.Any(x => x >= f.Gerippe.Length)) throw new InvalidDataException("Rezept: Figur kaputt");
        Film[] filme = [.. e.GetProperty("filme").EnumerateArray().Select(x => new Film
        {
            Id = (int)Zahl(x, "id"), Modus = Text(x, "modus"), Fps = Zahl(x, "fps"), Bilder = Math.Max(1, x.GetProperty("bilder").GetInt32()),
            Spuren = [.. x.GetProperty("spuren").EnumerateArray().Select(s => s.GetInt32() is >= 0 and var nr && Roh<float>(datei, daten, nr) is { Length: >= 5 } w ? w : null)]
        })];
        if (filme.Any(x => x.Spuren.Length != f.Gerippe.Length)) throw new InvalidDataException("Rezept: Figur kaputt");
        f.Filme = filme;
        f.Ebenen = [.. e.GetProperty("ebenen").EnumerateArray().Select(x => new FilmEbene { Film = filme[x.GetProperty("film").GetInt32()], Frame = Zahl(x, "frame"), Menge = Zahl(x, "menge"), Tempo = Zahl(x, "tempo"), Dazu = Ja(x, "dazu") })];
        f.Vorbereiten();
        return f;
    }

    private void FigurBauen(Figur f)
    {
        uint vao;
        glGenVertexArrays(1, &vao);
        _vaos.Add(f.Vao = vao);
        glBindVertexArray(vao);
        uint Puffer(uint art, void* daten, int bytes)
        {
            uint p;
            glGenBuffers(1, &p);
            _puffer.Add(p);
            glBindBuffer(art, p);
            glBufferData(art, bytes, daten, 0x88E4);
            return p;
        }
        fixed (float* n = f.Netz) Puffer(0x8892, n, f.Netz.Length * 4);
        foreach (var (ort, n, ab) in new (uint, int, int)[] { (0, 2, 0), (1, 2, 8), (3, 4, 16) })
        {
            glEnableVertexAttribArray(ort);
            glVertexAttribPointer(ort, n, 0x1406, 0, 32, ab);
        }
        fixed (ushort* w = f.Wer) Puffer(0x8892, w, f.Wer.Length * 2);
        glEnableVertexAttribArray(2);
        glVertexAttribIPointer(2, 4, 0x1403, 0, 0);
        fixed (ushort* e = f.Ecken) Puffer(0x8893, e, f.Ecken.Length * 2);
        glBindVertexArray(0);
        glBindBuffer(0x8893, 0);
        f.Netz = [];
        f.Wer = [];
    }

    private void FigurZeichnen(Figur f, Programm p, Ding d)
    {
        glUniform2f(Ort(p, "figurMass"), d.Groesse[0], d.Groesse[1]);
        fixed (float* w = f.Werte) glUniform3fv(Ort(p, "knochen"), f.Werte.Length / 3, w);
        glBindVertexArray(f.Vao);
        glDrawElements(4, f.Ecken.Length, 0x1403, 0);
        glBindVertexArray(_ecken);
    }
}
