using System.Runtime.InteropServices;

namespace AstrieOS.Spiele;

/// <summary>
/// Akku: Eine Szene darf auch dann nicht beliebig viel rechnen, wenn die Grafikkarte es ohne Ruckeln schafft. Gemessen wird die Zeit für die
/// Szene und gleich danach für ein festes kleines Vergleichsbild. Das Verhältnis ist die Arbeit, egal wie schnell der Chip gerade taktet
/// (sein Takt steigt mit der Last, die Zeit allein sagt darum nichts).
/// </summary>
public sealed unsafe partial class SzenenBild
{
    /// <summary>So viel Arbeit pro Sekunde darf es sein, in Vergleichsbildern; 0 = egal. Darüber werden die schwersten Ebenen gröber, danach das ganze Bild.</summary>
    public float Grenze { get; set; }

    /// <summary>Schmaler wird das Bild fürs Sparen nicht.</summary>
    public int MindestBreite { get; set; }

    /// <summary>Zuletzt gemessene Arbeit je Bild, in Vergleichsbildern.</summary>
    public float Arbeit { get; private set; }

    private const int SparProben = 7;
    private const int Nachsehen = 1800; // Bilder: Regen oder ein Menü kann sie später schwerer machen
    private const string VergleichF = "#version 300 es\nprecision highp float;\nin vec2 uv0;\nout vec4 farbe;\nuniform sampler2D t0;\nuniform vec2 schritt;\nuniform vec2 licht;\n"
        + "void main() { vec4 a = vec4(uv0, uv0.yx + licht) + texture(t0, uv0) * 0.001; for (int i = 0; i < 96; i++) a = fract(a * a.yzwx * 1.7 + vec4(0.31, 0.17, 0.71, 0.53)); farbe = a + schritt.xyxy; }";

    private readonly List<float> _proben = [];
    private uint _messSzene, _messVergleich;
    private Programm? _vergleich;
    private Zwischen? _vergleichsbild;
    private bool _misst, _wartet;
    private int _sparPause = 20; // Bilder, bis die nächste Messung sinnvoll ist
    private (Ding? Ding, float Teil, float Arbeit)? _sparVersuch;

    private static bool? _zeitMessbar;

    private bool SparenAn => Grenze > 0 && Soll > 0 && _versuch == null && (_zeitMessbar ??= Marshal.PtrToStringUTF8((nint)glGetString(0x1F03))?.Contains("GL_EXT_disjoint_timer_query") == true);

    // Rund um das Malen eines Bilds
    private void MessenAnfang()
    {
        _misst = false;
        if (!SparenAn || _wartet) return;
        if (--_sparPause > 0) return;
        if (_messSzene == 0) { uint a, b; glGenQueries(1, &a); glGenQueries(1, &b); (_messSzene, _messVergleich) = (a, b); }
        glBeginQuery(0x88BF, _messSzene);
        _misst = true;
    }

    private void MessenEnde()
    {
        if (!_misst) return;
        glEndQuery(0x88BF);
        glBeginQuery(0x88BF, _messVergleich);
        _vergleichsbild ??= ZwischenAnlegen(256, 256, 0x8058, 0x1908);
        glBindFramebuffer(0x8D40, _vergleichsbild.Fbo);
        glViewport(0, 0, 256, 256);
        glDisable(0x0BE2);
        GanzesBild(_vergleich ??= Kopierer(VergleichF), (uint)_gl.TexturVon(Bild!), 0, 0, 0.1f, 0.2f);
        glEndQuery(0x88BF);
        (_misst, _wartet) = (false, true);
    }

    // Das Ergebnis kommt ein paar Bilder später
    private void Sparen()
    {
        if (!_wartet) return;
        uint da = 0, szene = 0, vergleich = 0;
        glGetQueryObjectuiv(_messVergleich, 0x8867, &da);
        if (da == 0) return;
        _wartet = false;
        _sparPause = 2;
        glGetQueryObjectuiv(_messSzene, 0x8866, &szene);
        glGetQueryObjectuiv(_messVergleich, 0x8866, &vergleich);
        int gestoert = 0;
        glGetIntegerv(0x8FBB, &gestoert);
        if (gestoert != 0 || vergleich < 1000 || szene == 0) return;
        _proben.Add((float)szene / vergleich);
        if (_proben.Count < SparProben) return;
        _proben.Sort();
        Arbeit = _proben[SparProben / 2];
        _proben.Clear();
        global::Android.Util.Log.Debug("AstrieBild", $"Szene: Arbeit {Arbeit:0.0} je Bild ({szene / 1e6f:0.0} ms, Vergleich {vergleich / 1e6f:0.00} ms), {Arbeit * Soll:0} von {Grenze:0} je Sekunde");
        if (_sparVersuch is { } v)
        {
            _sparVersuch = null;
            if (v.Ding != null && Arbeit > v.Arbeit * 0.95f)
            {
                (v.Ding.Teil, v.Ding.Last) = (v.Teil, 0); // hat nichts gebracht: wieder scharf
                _fertigGilt = _gemalt = false;
                _sparPause = 8;
                return;
            }
        }
        if (Arbeit * Soll <= Grenze) { _sparPause = Nachsehen; return; }
        _sparPause = 8;
        var schwer = Jedes.Where(d => d.Last > 0 && !d.Draussen && d.Teil > 0.5f && d.Stufen.Length > 1).MaxBy(Flaeche);
        if (schwer != null && Flaeche(schwer) >= 10)
        {
            _sparVersuch = (schwer, schwer.Teil, Arbeit);
            schwer.Teil = schwer.Teil > 0.7f ? 0.7f : 0.5f;
            _fertigGilt = _gemalt = false;
            return;
        }
        if (_verkleinert < 2 && _b * 0.8f >= MindestBreite - 2) { _sparVersuch = (null, 1, Arbeit); Verkleinern(Soll); return; }
        _sparPause = Nachsehen; // mehr geht nicht
    }

    private static float Flaeche(Ding d) => d.Last * d.Teil * d.Teil * Math.Min(1, d.Anteil[0]) * Math.Min(1, d.Anteil[1]);

    private void SparenFreigeben()
    {
        foreach (var q in new[] { _messSzene, _messVergleich }) { var w = q; if (w != 0) glDeleteQueries(1, &w); }
        if (_vergleich != null) glDeleteProgram(_vergleich.Id);
        if (_vergleichsbild is { } z) { var (t, f) = (z.Tex, z.Fbo); glDeleteTextures(1, &t); glDeleteFramebuffers(1, &f); }
    }

    [DllImport(L)] private static extern byte* glGetString(uint a);
    [DllImport(L)] private static extern void glGetIntegerv(uint a, int* w);
    [DllImport(L)] private static extern void glGenQueries(int n, uint* q);
    [DllImport(L)] private static extern void glDeleteQueries(int n, uint* q);
    [DllImport(L)] private static extern void glBeginQuery(uint a, uint q);
    [DllImport(L)] private static extern void glEndQuery(uint a);
    [DllImport(L)] private static extern void glGetQueryObjectuiv(uint q, uint a, uint* w);
}
