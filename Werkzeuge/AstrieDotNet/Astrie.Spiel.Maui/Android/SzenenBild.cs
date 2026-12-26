using System.IO.MemoryMappedFiles;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using Android.Opengl;

namespace AstrieOS.Spiele;

/// <summary>
/// Eine Szene aus Wallpaper Engine als Bild der Engine, ohne Browser. Gezeichnet wird nach einem fertigen Rezept, das der Renderer
/// im Web einmal schreibt (AstrieOS, JavaScript/Desktop/Szenen_renderer.js, <c>rezept()</c>): Ebenen, übersetzte Shader, Werte, Pixel.
/// Hier steht nur noch, was sich je Bild ändert: Zeit, Blick und Finger. Die Namen sind dieselben wie dort, Änderungen immer an beiden Stellen.
/// Datei: Länge des Kopfs (4 Byte), Kopf als JSON, dann die Pixel aller Texturen hintereinander (RGBA, Zeile 0 zuerst), nach
/// <see cref="Packen"/> die großen als ETC2 mit allen kleineren Stufen.
/// Alles läuft auf dem Zeichen-Thread, nur <see cref="Lesen"/> nicht.
/// </summary>
public sealed unsafe class SzenenBild
{
    public const int Fassung = 1;
    private static readonly float[] Gespiegelt = [2, 0, 0, 0, -2, 0, 0, 0, 1], Einheit4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

    // ------------------------------------------------------------------ Rezept

    private sealed class Textur { public int B, H; public bool Pixelig, Mips, Kacheln; public long Ab; public uint Id; public int Art; public (int B, int H, int Lang)[] Stufen = []; } // Art: 0 = RGBA, 1 = ETC2, 2 = ETC2 mit Deckkraft
    private sealed record Ausschnitt(int Tex, float U, float V);
    private sealed class Maske { public string Name = "", Mass = "", Aufl = "", Bild = ""; public int Tex; public float U, V, B, H; }
    private sealed class Wert { public string Name = "", Ein = ""; public int N; public bool Mat, Ganz; public float Teiler = 1; public float[] W = []; public int[] Zahlen = []; }
    private sealed class Programm { public uint Id; public object? Besitzer; public readonly Dictionary<string, int> Orte = []; }
    private sealed class Stufe { public Programm Prog = null!; public int Vert, Frag; public float Teiler; public string Ziel = ""; public bool Fremd; public Maske[] Masken = []; public Wert[] Werte = []; }
    private sealed record GifBild(float Bis, int Bild, float[] Aus, float[] Dreh);
    private sealed class Ding
    {
        public float[] Lokal = [], Tiefe = [], Groesse = [], Versatz = [], Toenung = [], M = new float[9], Anteil = new float[2];
        public bool Voll, Gruppe, Eigen, Additiv, Kopie, Ruhig, Draussen;
        public string Misch = "";
        public float[] Felder = [];
        public uint FelderVao;
        public Ausschnitt[] Bilder = [];
        public float GifDauer;
        public GifBild[] Gif = [];
        public Stufe[] Stufen = [];
        public Ding[] Kinder = [];
    }

    private readonly string _pfad;
    private readonly Textur[] _texturen;
    private readonly string[] _texte;
    private readonly Ding[] _dinge;
    private readonly float[] _gross, _mitte, _auge, _farbe;
    private readonly float[]? _leuchten;
    private readonly float _par, _lage;
    private readonly bool _ganz, _zeiger;
    private readonly int _still;

    /// <summary>Rezept lesen und prüfen, ohne Grafik; darf auf jedem Thread laufen. Wirft, wenn die Datei nicht passt.</summary>
    public static SzenenBild Lesen(string pfad) => new(pfad);

    private SzenenBild(string pfad)
    {
        _pfad = pfad;
        using var datei = File.OpenRead(pfad);
        var vier = new byte[4];
        datei.ReadExactly(vier);
        var lang = BitConverter.ToInt32(vier);
        if (lang is <= 2 or > 64_000_000) throw new InvalidDataException("Rezept: Kopf kaputt");
        var kopf = new byte[lang];
        datei.ReadExactly(kopf);
        using var json = JsonDocument.Parse(kopf);
        var r = json.RootElement;
        if (r.GetProperty("fassung").GetInt32() != Fassung) throw new InvalidDataException("Rezept: andere Fassung");
        (_gross, _mitte, _auge, _farbe) = (Zahlen(r, "gross"), Zahlen(r, "mitte"), Zahlen(r, "auge"), Zahlen(r, "farbe"));
        _leuchten = r.GetProperty("leuchten").ValueKind == JsonValueKind.Array ? Zahlen(r, "leuchten") : null;
        (_par, _lage, _ganz, _still) = (Zahl(r, "par"), Zahl(r, "lage"), Ja(r, "ganz"), r.GetProperty("still").GetInt32());
        _texte = [.. r.GetProperty("texte").EnumerateArray().Select(t => t.GetString()!)];
        long ab = 4 + lang;
        _texturen = [.. r.GetProperty("texturen").EnumerateArray().Select(t =>
        {
            var x = new Textur { B = t.GetProperty("b").GetInt32(), H = t.GetProperty("h").GetInt32(), Pixelig = Ja(t, "pixelig"), Mips = Ja(t, "mips"), Kacheln = Ja(t, "kacheln"), Ab = ab };
            if (x.B is < 1 or > 16384 || x.H is < 1 or > 16384) throw new InvalidDataException("Rezept: Textur kaputt");
            if (t.TryGetProperty("art", out var art))
            {
                x.Art = art.GetInt32();
                x.Stufen = [.. t.GetProperty("stufen").EnumerateArray().Select(s => (s[0].GetInt32(), s[1].GetInt32(), s[2].GetInt32()))];
                if (x.Art is < 1 or > 2 || x.Stufen.Length == 0 || x.Stufen.Any(s => s.Lang != Etc2.Groesse(s.B, s.H, x.Art == 2))) throw new InvalidDataException("Rezept: Textur kaputt");
                ab += x.Stufen.Sum(s => (long)s.Lang);
            }
            else ab += (long)x.B * x.H * 4;
            return x;
        })];
        if (ab != datei.Length) throw new InvalidDataException("Rezept: Länge passt nicht");
        _dinge = [.. r.GetProperty("dinge").EnumerateArray().Select(DingLesen)];
        _zeiger = _par != 0 || Alle(_dinge).SelectMany(d => d.Stufen).SelectMany(s => s.Werte).Any(w => w.Ein == "blick" || w.Ein.StartsWith("g_Pointer", StringComparison.Ordinal) || w.Ein.StartsWith("g_Parallax", StringComparison.Ordinal));
    }

    private static IEnumerable<Ding> Alle(IEnumerable<Ding> dinge) => dinge.SelectMany(d => Alle(d.Kinder).Prepend(d));
    private static float Zahl(JsonElement e, string n) => e.TryGetProperty(n, out var w) && w.ValueKind == JsonValueKind.Number ? w.GetSingle() : 0;
    private static float[] Zahlen(JsonElement e, string n) => [.. e.GetProperty(n).EnumerateArray().Select(x => x.ValueKind == JsonValueKind.Number ? x.GetSingle() : 0)];
    private static bool Ja(JsonElement e, string n) => e.TryGetProperty(n, out var w) && w.ValueKind == JsonValueKind.True;
    private static string Text(JsonElement e, string n) => e.TryGetProperty(n, out var w) && w.ValueKind == JsonValueKind.String ? w.GetString()! : "";

    private Ding DingLesen(JsonElement e)
    {
        var gif = e.GetProperty("gif");
        return new Ding
        {
            Lokal = Zahlen(e, "lokal"), Tiefe = Zahlen(e, "tiefe"), Groesse = Zahlen(e, "groesse"), Versatz = Zahlen(e, "versatz"), Toenung = Zahlen(e, "toenung"),
            Voll = Ja(e, "voll"), Gruppe = Ja(e, "gruppe"), Eigen = Ja(e, "eigen"), Additiv = Ja(e, "additiv"), Kopie = Ja(e, "kopie"), Ruhig = Ja(e, "ruhig"), Misch = Text(e, "misch"), Felder = Zahlen(e, "felder"),
            Bilder = [.. e.GetProperty("bilder").EnumerateArray().Select(b => new Ausschnitt(b.GetProperty("tex").GetInt32(), Zahl(b, "u"), Zahl(b, "v")))],
            GifDauer = gif.ValueKind == JsonValueKind.Object ? Zahl(gif, "dauer") : 0,
            Gif = gif.ValueKind == JsonValueKind.Object ? [.. gif.GetProperty("bilder").EnumerateArray().Select(f => new GifBild(Zahl(f, "bis"), f.GetProperty("bild").GetInt32(), Zahlen(f, "aus"), Zahlen(f, "dreh")))] : [],
            Stufen = [.. e.GetProperty("stufen").EnumerateArray().Select(s => new Stufe
            {
                Vert = s.GetProperty("v").GetInt32(), Frag = s.GetProperty("f").GetInt32(), Teiler = Math.Max(1, Zahl(s, "teiler")), Ziel = Text(s, "ziel"), Fremd = Ja(s, "fremd"),
                Masken = [.. s.GetProperty("masken").EnumerateArray().Select(m => new Maske { Name = Text(m, "name"), Mass = Text(m, "mass"), Aufl = Text(m, "aufl"), Bild = Text(m, "bild"), Tex = m.GetProperty("tex").GetInt32(), U = Zahl(m, "u"), V = Zahl(m, "v"), B = Zahl(m, "b"), H = Zahl(m, "h") })],
                Werte = [.. s.GetProperty("werte").EnumerateArray().Select(w =>
                {
                    var x = new Wert { Name = Text(w, "name"), Ein = Text(w, "ein"), N = w.GetProperty("n").GetInt32(), Mat = Ja(w, "mat"), Ganz = Ja(w, "ganz"), Teiler = Math.Max(1, Zahl(w, "teiler")), W = Zahlen(w, "w") };
                    if (x.Ganz) x.Zahlen = [.. x.W.Select(f => (int)f)];
                    return x;
                })]
            })],
            Kinder = [.. e.GetProperty("kinder").EnumerateArray().Select(DingLesen)]
        };
    }

    /// <summary>
    /// Die großen Texturen eines frischen Rezepts packen (dauert Sekunden, nicht auf dem Zeichen-Thread). Kleine bleiben, wie sie sind:
    /// Rauschen und Richtungskarten vertragen das nicht, und sie wiegen kaum etwas.
    /// </summary>
    public static void Packen(string von, string nach, int gleichzeitig)
    {
        using var ein = File.OpenRead(von);
        var vier = new byte[4];
        ein.ReadExactly(vier);
        var kopf = new byte[Math.Clamp(BitConverter.ToInt32(vier), 0, 64_000_000)];
        ein.ReadExactly(kopf);
        var json = System.Text.Json.Nodes.JsonNode.Parse(kopf)!;
        // Der neue Kopf ist erst am Ende bekannt: Pixel solange daneben ablegen
        var pixel = nach + ".pixel";
        try
        {
            using (var daneben = File.Create(pixel))
                foreach (var t in json["texturen"]!.AsArray())
                {
                    var (b, h) = (t!["b"]!.GetValue<int>(), t["h"]!.GetValue<int>());
                    if (b is < 1 or > 16384 || h is < 1 or > 16384) throw new InvalidDataException("Rezept: Textur kaputt");
                    var px = new byte[b * h * 4];
                    ein.ReadExactly(px);
                    if ((long)b * h < 300_000 || t["pixelig"]!.GetValue<bool>()) { daneben.Write(px); continue; }
                    var deckkraft = !Etc2.Deckend(px);
                    var stufen = new System.Text.Json.Nodes.JsonArray();
                    for (var (sb, sh) = (b, h); ; (sb, sh) = (Math.Max(1, sb / 2), Math.Max(1, sh / 2)))
                    {
                        if (sb != b || sh != h) px = Halb(px, sb, sh, stufen[^1]!.AsArray());
                        var gepackt = Etc2.Packen(px, sb, sh, deckkraft, gleichzeitig);
                        daneben.Write(gepackt);
                        stufen.Add(new System.Text.Json.Nodes.JsonArray(sb, sh, gepackt.Length));
                        if (sb == 1 && sh == 1 || !t["mips"]!.GetValue<bool>()) break;
                    }
                    (t["art"], t["stufen"]) = (deckkraft ? 2 : 1, stufen);
                }
            using var aus = File.Create(nach);
            var neu = Encoding.UTF8.GetBytes(json.ToJsonString());
            aus.Write(BitConverter.GetBytes(neu.Length));
            aus.Write(neu);
            using (var daneben = File.OpenRead(pixel)) daneben.CopyTo(aus, 1 << 20);
        }
        finally { File.Delete(pixel); }
    }

    /// <summary>Die nächstkleinere Stufe: je vier Pixel gemittelt, wie glGenerateMipmap.</summary>
    private static byte[] Halb(byte[] px, int b, int h, System.Text.Json.Nodes.JsonArray vorige)
    {
        var (vb, vh) = (vorige[0]!.GetValue<int>(), vorige[1]!.GetValue<int>());
        var aus = new byte[b * h * 4];
        for (var y = 0; y < h; y++)
            for (var x = 0; x < b; x++)
            {
                var (x0, y0) = (Math.Min(vb - 1, x * 2), Math.Min(vh - 1, y * 2));
                var (x1, y1) = (Math.Min(vb - 1, x0 + 1), Math.Min(vh - 1, y0 + 1));
                for (var c = 0; c < 4; c++)
                    aus[(y * b + x) * 4 + c] = (byte)((px[(y0 * vb + x0) * 4 + c] + px[(y0 * vb + x1) * 4 + c] + px[(y1 * vb + x0) * 4 + c] + px[(y1 * vb + x1) * 4 + c] + 2) / 4);
            }
        return aus;
    }

    // ------------------------------------------------------------------ Auf die Grafikkarte, ein Stück je Bild

    private GlPlattform _gl = null!;
    private int _kontext, _b, _h, _schritt;
    private uint _fbo, _ecken, _eckPuffer;
    private readonly Dictionary<(int, int), Programm> _programme = [];
    private readonly List<uint> _puffer = [];
    private MemoryMappedFile? _karte;
    private MemoryMappedViewAccessor? _blick;
    private byte* _daten;

    /// <summary>Das fertige Bild; vorher null.</summary>
    public Bild? Bild { get; private set; }
    public bool Fertig { get; private set; }
    /// <summary>Shader oder Grafikkarte wollten nicht, oder der Grafik-Kontext ist weg: neu anfangen oder etwas anderes nehmen.</summary>
    public string Kaputt { get; private set; } = "";

    /// <summary>Bewegt sich etwas, auch ohne Finger? Sonst reicht ein Bild.</summary>
    public bool Lebt => _still < _dinge.Length;

    /// <summary>Der nächste Teil vom Laden: erst alle Shader, dann je Aufruf eine Textur. true = fertig (oder <see cref="Kaputt"/>).</summary>
    public bool Weiter(IPlattform plattform, int breite, int hoehe)
    {
        if (Fertig || Kaputt.Length > 0) return true;
        try
        {
            if (_schritt == 0)
            {
                if (plattform is not GlPlattform gl) { Kaputt = "keine Grafik"; return true; }
                (_gl, _kontext, _b, _h) = (gl, gl.Kontext, breite, hoehe);
                // Nur anstoßen: Der Treiber übersetzt sie nebeneinander, während die Texturen kommen
                foreach (var s in Alle(_dinge).SelectMany(d => d.Stufen)) s.Prog = Bauen(s.Vert, s.Frag);
                _ecken = VaoAus([0, 0, 1, 0, 0, 1, 1, 1]);
                foreach (var d in Alle(_dinge)) if (d.Felder.Length > 0) d.FelderVao = VaoAus(d.Felder);
                if (_texturen.Length > 0)
                {
                    _karte = MemoryMappedFile.CreateFromFile(_pfad, FileMode.Open, null, 0, MemoryMappedFileAccess.Read);
                    _blick = _karte.CreateViewAccessor(0, 0, MemoryMappedFileAccess.Read);
                    byte* d = null;
                    _blick.SafeMemoryMappedViewHandle.AcquirePointer(ref d);
                    _daten = d + _blick.PointerOffset;
                }
            }
            else if (_schritt <= _texturen.Length) Hochladen(_texturen[_schritt - 1]);
            else
            {
                KarteZu();
                foreach (var p in _programme.Values)
                {
                    int gut;
                    glGetProgramiv(p.Id, 0x8B82, &gut);
                    if (gut == 0) throw new InvalidOperationException($"Shader: {GLES30.GlGetProgramInfoLog((int)p.Id)}");
                }
                Bild = _gl.LeeresBild(_b, _h);
                _fbo = Rahmen((uint)_gl.TexturVon(Bild));
                glClearColor(_farbe[0], _farbe[1], _farbe[2], 1);
                glClear(0x4000);
                Fertig = true;
                if (glGetError() is not 0 and var fehler) throw new InvalidOperationException($"GL-Fehler {fehler:x}");
            }
            _schritt++;
        }
        catch (Exception f) when (f is InvalidOperationException or IOException)
        {
            KarteZu();
            Fertig = false;
            Kaputt = f.Message;
        }
        finally { Aufraeumen(); }
        return Fertig || Kaputt.Length > 0;
    }

    private void KarteZu()
    {
        if (_blick != null) { _blick.SafeMemoryMappedViewHandle.ReleasePointer(); _blick.Dispose(); }
        _karte?.Dispose();
        (_blick, _karte) = (null, null);
        _daten = null;
    }

    private Programm Bauen(int vert, int frag)
    {
        if (_programme.TryGetValue((vert, frag), out var da)) return da;
        return _programme[(vert, frag)] = new Programm { Id = Uebersetzen(_texte[vert], _texte[frag]) };
    }

    private static uint Uebersetzen(string vert, string frag)
    {
        var p = glCreateProgram();
        foreach (var (art, quelle) in new[] { (0x8B31u, vert), (0x8B30u, frag) })
        {
            var s = glCreateShader(art);
            var text = Encoding.UTF8.GetBytes(quelle);
            fixed (byte* q = text) { byte* z = q; var n = text.Length; glShaderSource(s, 1, &z, &n); }
            glCompileShader(s);
            glAttachShader(p, s);
            glDeleteShader(s);
        }
        fixed (byte* n = "ecke\0"u8) glBindAttribLocation(p, 0, n);
        glLinkProgram(p);
        return p;
    }

    private static int Ort(Programm p, string name)
    {
        if (p.Orte.TryGetValue(name, out var ort)) return ort;
        fixed (byte* n = Encoding.UTF8.GetBytes(name + "\0")) return p.Orte[name] = glGetUniformLocation(p.Id, n);
    }

    private uint VaoAus(float[] ecken)
    {
        uint vao, puffer;
        glGenVertexArrays(1, &vao);
        glBindVertexArray(vao);
        glGenBuffers(1, &puffer);
        _puffer.Add(puffer);
        glBindBuffer(0x8892, puffer);
        fixed (float* e = ecken) glBufferData(0x8892, ecken.Length * 4, e, 0x88E4);
        glEnableVertexAttribArray(0);
        glVertexAttribPointer(0, 2, 0x1406, 0, 0, 0);
        glBindVertexArray(0);
        return vao;
    }

    private void Hochladen(Textur t)
    {
        uint id;
        glGenTextures(1, &id);
        t.Id = id;
        glActiveTexture(0x84C0);
        glBindTexture(0x0DE1, id);
        glPixelStorei(0x0CF5, 4);
        if (t.Art == 0)
        {
            glTexImage2D(0x0DE1, 0, 0x8058, t.B, t.H, 0, 0x1908, 0x1401, _daten + t.Ab);
            if (t.Mips) glGenerateMipmap(0x0DE1);
        }
        else
        {
            var ab = t.Ab;
            for (var k = 0; k < t.Stufen.Length; k++)
            {
                var (b, h, lang) = t.Stufen[k];
                glCompressedTexImage2D(0x0DE1, k, t.Art == 1 ? 0x9274u : 0x9278u, b, h, 0, lang, _daten + ab);
                ab += lang;
            }
            glTexParameteri(0x0DE1, 0x813D, t.Stufen.Length - 1); // mehr Stufen gibt es nicht
        }
        glTexParameteri(0x0DE1, 0x2801, t.Pixelig ? 0x2600 : t.Mips ? 0x2703 : 0x2601);
        glTexParameteri(0x0DE1, 0x2800, t.Pixelig ? 0x2600 : 0x2601);
        glTexParameteri(0x0DE1, 0x2802, t.Kacheln ? 0x2901 : 0x812F);
        glTexParameteri(0x0DE1, 0x2803, t.Kacheln ? 0x2901 : 0x812F);
    }

    // ------------------------------------------------------------------ Ein Bild

    private sealed class Zwischen { public uint Tex, Fbo; public int B, H; }
    private readonly Dictionary<(string, int, int), Zwischen> _zwischen = [];
    private readonly List<Zwischen> _gruppen = [];
    private uint _schirm, _fertig, _ausgabe;
    private bool _fertigGilt, _gemalt;
    private double _uhr;
    private float _mx, _my, _zx, _zy; // Blick jetzt und wohin er will, −0,5 bis 0,5
    private float[] _kamera = new float[9];
    private Programm? _kopie, _helles, _weich;

    /// <summary>Finger auf dem Bild, 0 bis 1 von links oben.</summary>
    public void Zeiger(float x, float y) => (_zx, _zy) = (Math.Clamp(x, 0, 1) - 0.5f, Math.Clamp(y, 0, 1) - 0.5f);

    /// <summary>Von jedem Thread: Die App soll noch ein Bild zeichnen.</summary>
    public void Wecken() => _gl.BildAnfordern();

    /// <summary>Folgt der Blick gerade noch dem Finger?</summary>
    public bool Folgt => _zeiger && (_mx != _zx || _my != _zy);

    public void Zeichnen(float dt)
    {
        if (!Fertig) return;
        if (_kontext != _gl.Kontext) { (Fertig, Kaputt) = (false, "Grafik verloren"); return; }
        // Nach Stunden reicht die Genauigkeit im Shader nicht mehr
        if (_uhr > 14400) _uhr = 0;
        _uhr += dt;
        var (vx, vy) = (_mx, _my);
        if (_zeiger)
        {
            _mx = MathF.Abs(_zx - _mx) < 2e-4f ? _zx : _mx + (_zx - _mx) * Math.Min(1, dt * 4);
            _my = MathF.Abs(_zy - _my) < 2e-4f ? _zy : _my + (_zy - _my) * Math.Min(1, dt * 4);
        }
        var neu = _kamera[8] == 0;
        var bewegt = neu || vx != _mx || vy != _my;
        if (bewegt)
        {
            if (neu) KameraRechnen();
            foreach (var d in Alle(_dinge)) LageRechnen(d);
            _fertigGilt = _gemalt = false;
        }
        else if (_gemalt) return;
        try { Malen(bewegt && !neu); }
        finally { Aufraeumen(); }
    }

    /// <summary>
    /// Szene füllt das Bild; was übersteht, verschiebt der Regler „Ausschnitt“. Oben und unten vertauscht gegen das Web: Dort zeigt der
    /// Browser die Leinwand mit der letzten Zeile oben, ein Bild der Engine beginnt mit Zeile 0.
    /// </summary>
    private void KameraRechnen()
    {
        var (vb, vh) = (_b / _gross[0], _h / _gross[1]);
        var mass = _ganz ? Math.Min(vb, vh) : Math.Max(vb, vh);
        var (sx, sy, zoom) = (2 * mass / _b, 2 * mass / _h, _auge[2]);
        var (ux, uy) = (Math.Max(0, _gross[0] * sx / 2 - 1), Math.Max(0, _gross[1] * sy / 2 - 1));
        _kamera = [sx * zoom, 0, 0, 0, -sy * zoom, 0, -(_mitte[0] + _auge[0]) * sx * zoom - ux * _lage, (_mitte[1] + _auge[1]) * sy * zoom - uy * _lage, 1];
    }

    private static float[] Mal(float[] a, float[] b)
    {
        var aus = new float[9];
        for (var s = 0; s < 9; s += 3) for (var z = 0; z < 3; z++) aus[s + z] = a[z] * b[s] + a[z + 3] * b[s + 1] + a[z + 6] * b[s + 2];
        return aus;
    }

    private void LageRechnen(Ding d)
    {
        if (d.Voll) { (d.M, d.Draussen, d.Anteil) = ([2, 0, 0, 0, -2, 0, 0, 0, 1], false, [1, 1]); return; }
        var m = _kamera;
        if (_par != 0) m = Mal(m, [1, 0, 0, 0, 1, 0, -_mx * d.Tiefe[0] * _par * _gross[0], _my * d.Tiefe[1] * _par * _gross[1], 1]);
        m = d.M = Mal(Mal(m, d.Lokal), [d.Groesse[0], 0, 0, 0, d.Groesse[1], 0, d.Versatz[0], d.Versatz[1], 1]);
        var (x, y) = ((MathF.Abs(m[0]) + MathF.Abs(m[3])) / 2, (MathF.Abs(m[1]) + MathF.Abs(m[4])) / 2);
        d.Draussen = m[6] - x >= 1 || m[6] + x <= -1 || m[7] - y >= 1 || m[7] + y <= -1;
        d.Anteil = [MathF.Sqrt(m[0] * m[0] + m[1] * m[1]) / 2, MathF.Sqrt(m[3] * m[3] + m[4] * m[4]) / 2];
    }

    private void Malen(bool blick)
    {
        _ausgabe = _fbo;
        glBindFramebuffer(0x8D40, _fbo);
        glViewport(0, 0, _b, _h);
        glDisable(0x0C11);
        glEnable(0x0BE2);
        var ab = 0;
        if (_fertigGilt)
        {
            glDisable(0x0BE2);
            GanzesBild(_kopie ??= Kopierer(KopieF), _fertig, 0, 0, 0, 0);
            glEnable(0x0BE2);
            ab = _still;
        }
        else
        {
            glClearColor(_farbe[0], _farbe[1], _farbe[2], 1);
            glClear(0x4000);
        }
        for (var i = ab; i < _dinge.Length; i++)
        {
            // Die unteren Ebenen, die sich nicht bewegen, nur einmal malen (lohnt sich ab zwei Durchgängen)
            if (i == _still && i > ab && !blick && _dinge.Take(i).Sum(d => d.Draussen ? 0 : d.Stufen.Length) > 1)
            {
                SchirmKopieren(ref _fertig);
                _fertigGilt = true;
            }
            DingZeichnen(_dinge[i], 0);
        }
        if (_leuchten != null) Leuchten();
        if (_still == _dinge.Length) _gemalt = true;
    }

    private void DingZeichnen(Ding d, int tiefe)
    {
        if (d.Draussen) return;
        uint bild = 0;
        if (d.Eigen)
        {
            if (d.Kinder.Length == 0 || tiefe > 3) return;
            while (_gruppen.Count <= tiefe) _gruppen.Add(ZwischenAnlegen(_b, _h, 0x8058, 0x1908));
            var (z, vorher) = (_gruppen[tiefe], _ausgabe);
            _ausgabe = z.Fbo;
            glBindFramebuffer(0x8D40, z.Fbo);
            glViewport(0, 0, _b, _h);
            glClearColor(0, 0, 0, 0);
            glClear(0x4000);
            foreach (var k in d.Kinder) DingZeichnen(k, tiefe + 1);
            _ausgabe = vorher;
            glBindFramebuffer(0x8D40, vorher);
            glViewport(0, 0, _b, _h);
            bild = z.Tex;
        }
        else if (d.Gruppe)
        {
            SchirmKopieren(ref _schirm);
            bild = _schirm;
        }
        BildZeichnen(d, bild);
    }

    private void BildZeichnen(Ding d, uint gruppenBild)
    {
        var letzte = d.Stufen.Length - 1;
        if (letzte < 0) return;
        uint quelle;
        float u = 1, v = 1;
        GifBild? gif = null;
        if (d.Gruppe) quelle = gruppenBild;
        else
        {
            var b = d.Bilder[0];
            if (d.Gif.Length > 0)
            {
                var jetzt = (float)(_uhr % Math.Max(0.01f, d.GifDauer));
                gif = Array.Find(d.Gif, f => jetzt < f.Bis) ?? d.Gif[0];
                b = d.Bilder[Math.Clamp(gif.Bild, 0, d.Bilder.Length - 1)];
            }
            (quelle, u, v) = (Id(b.Tex), b.U, b.V);
        }
        var platz = 0;
        Dictionary<string, (uint Tex, float Teil)>? eigene = null;
        glBindVertexArray(_ecken);
        for (var nr = 0; nr <= letzte; nr++)
        {
            var s = d.Stufen[nr];
            var p = s.Prog;
            var dicht = d.FelderVao != 0 && nr >= letzte - 1;
            Zwischen? z = null;
            var schere = false;
            if (nr < letzte)
            {
                z = ZwischenHolen(s.Ziel.Length > 0 ? "f" + s.Ziel : platz == 0 ? "0" : "1", d.Anteil[0] * _b / s.Teiler, d.Anteil[1] * _h / s.Teiler);
                glDisable(0x0BE2);
                if (d.Kopie && nr == letzte - 1 && s.Ziel.Length == 0)
                {
                    if (SichtbaresFeld(d.M, z) is var (fx, fy, fb, fh)) { glEnable(0x0C11); glScissor(fx, fy, fb, fh); schere = true; }
                    if (d.FelderVao != 0) { glClearColor(0, 0, 0, 0); glClear(0x4000); }
                }
            }
            else if (nr > 0)
            {
                glBindFramebuffer(0x8D40, _ausgabe);
                glViewport(0, 0, _b, _h);
                glEnable(0x0BE2);
            }
            glUseProgram(p.Id);
            // Werte bleiben im Programm: neu nur, wenn ein anderes Bild es benutzt hat
            if (!ReferenceEquals(p.Besitzer, s))
            {
                p.Besitzer = s;
                glUniform1i(Ort(p, "t0"), 0);
                glUniform4f(Ort(p, "bildAus"), 0, 0, u, v);
                glUniform2f(Ort(p, "bildDreh"), 0, 0);
                glUniform4f(Ort(p, "toenung"), d.Toenung[0], d.Toenung[1], d.Toenung[2], d.Toenung[3]);
                glUniform2f(Ort(p, "masse"), d.Groesse[0], d.Groesse[1]);
                if (s.Fremd) glUniform2f(Ort(p, "masse_"), d.Groesse[0], d.Groesse[1]);
                glUniform1f(Ort(p, "seiten"), d.Groesse[0] / d.Groesse[1]);
                for (var i = 0; i < s.Masken.Length; i++)
                {
                    var x = s.Masken[i];
                    glUniform1i(Ort(p, x.Name), i + 1);
                    if (x.Mass.Length > 0) glUniform2f(Ort(p, x.Mass), x.U, x.V);
                    glUniform2f(Ort(p, x.Name + "g"), x.B, x.H);
                }
                foreach (var w in s.Werte) if (w.Ein.Length == 0) Setzen(p, w, w.W);
            }
            fixed (float* lage = z != null ? Gespiegelt : d.M) glUniformMatrix3fv(Ort(p, "lage"), 1, 0, lage);
            if (d.Gruppe && nr == 0) fixed (float* lage = d.M) glUniformMatrix3fv(Ort(p, "lageBild"), 1, 0, lage);
            if (gif != null && nr == 0) { glUniform4f(Ort(p, "bildAus"), gif.Aus[0], gif.Aus[1], gif.Aus[2], gif.Aus[3]); glUniform2f(Ort(p, "bildDreh"), gif.Dreh[0], gif.Dreh[1]); }
            foreach (var w in s.Werte) if (w.Ein.Length > 0) Setzen(p, w, Eingebaut(w, d));
            glUniform1f(Ort(p, "zeit"), (float)_uhr);
            for (var i = 0; i < s.Masken.Length; i++)
            {
                var x = s.Masken[i];
                var (tex, teil) = x.Bild.Length == 0 ? (Id(x.Tex), 1f) : x.Bild == "previous" ? (quelle, 1f) : eigene != null && eigene.TryGetValue(x.Bild, out var e) ? e : (0u, 1f);
                glActiveTexture((uint)(0x84C1 + i));
                glBindTexture(0x0DE1, tex);
                if (x.Aufl.Length == 0) continue;
                var (w, h, mu, mv) = x.Bild.Length > 0 ? (d.Groesse[0] / teil, d.Groesse[1] / teil, 1f, 1f) : (x.B, x.H, x.U > 0 ? x.U : 1, x.V > 0 ? x.V : 1);
                glUniform4f(Ort(p, x.Aufl), w / mu, h / mv, w, h);
            }
            glActiveTexture(0x84C0);
            glBindTexture(0x0DE1, quelle);
            if (z == null)
            {
                if (d.Misch == "mal") glBlendFunc(0x0306, 0x0303);
                else if (d.Misch == "schirm") glBlendFunc(1, 0x0301);
                else glBlendFuncSeparate(0x0302, d.Additiv ? 1u : 0x0303, d.Additiv ? 0u : 1u, d.Additiv ? 1u : 0x0303);
            }
            if (dicht && (nr == letzte || d.Kopie))
            {
                glBindVertexArray(d.FelderVao);
                glDrawArrays(4, 0, d.Felder.Length / 2);
                glBindVertexArray(_ecken);
            }
            else glDrawArrays(5, 0, 4);
            if (schere) glDisable(0x0C11);
            if (z == null) continue;
            if (s.Ziel.Length > 0) (eigene ??= [])[s.Ziel] = (z.Tex, s.Teiler);
            else { quelle = z.Tex; platz ^= 1; }
        }
    }

    private uint Id(int nr) => nr >= 0 && nr < _texturen.Length ? _texturen[nr].Id : 0;

    private static void Setzen(Programm p, Wert w, float[] werte)
    {
        var ort = Ort(p, w.Name);
        if (ort < 0 || werte.Length < w.N) return;
        if (w.Ganz) { fixed (int* z = w.Zahlen) switch (w.N) { case 1: glUniform1iv(ort, 1, z); break; case 2: glUniform2iv(ort, 1, z); break; case 3: glUniform3iv(ort, 1, z); break; case 4: glUniform4iv(ort, 1, z); break; } return; }
        fixed (float* f = werte)
        {
            if (w.Mat) switch (w.N) { case 4: glUniformMatrix2fv(ort, 1, 0, f); break; case 9: glUniformMatrix3fv(ort, 1, 0, f); break; case 16: glUniformMatrix4fv(ort, 1, 0, f); break; }
            else switch (w.N) { case 1: glUniform1fv(ort, 1, f); break; case 2: glUniform2fv(ort, 1, f); break; case 3: glUniform3fv(ort, 1, f); break; case 4: glUniform4fv(ort, 1, f); break; }
        }
    }

    // ------------------------------------------------------------------ Werte, die sich je Bild ändern (EINGEBAUT und L im Web)

    private static float[] Gross4(float[] m) => [m[0], m[1], 0, 0, m[3], m[4], 0, 0, 0, 0, 1, 0, m[6], m[7], 0, 1];

    private static float[] Umkehren4(float[] m)
    {
        var n = m[0] * m[5] - m[1] * m[4];
        if (n == 0) n = 1e-9f;
        return [m[5] / n, -m[1] / n, 0, 0, -m[4] / n, m[0] / n, 0, 0, 0, 0, 1, 0, (m[4] * m[13] - m[5] * m[12]) / n, (m[1] * m[12] - m[0] * m[13]) / n, 0, 1];
    }

    private static float[] AufSchirm(Ding d) => Gross4([d.M[0] / d.Groesse[0], d.M[1] / d.Groesse[0], 0, d.M[3] / d.Groesse[1], d.M[4] / d.Groesse[1], 0, d.M[6], d.M[7], 1]);

    private float[] Eingebaut(Wert w, Ding d)
    {
        float[] aus = w.Ein switch
        {
            "iris" => Iris(w.W),
            "blick" => [0.5f + _mx, 0.5f + _my],
            "g_Time" => [(float)_uhr],
            "g_FrameTime" => [1 / 60f],
            "g_Daytime" => [(float)DateTime.Now.TimeOfDay.TotalDays],
            "g_PointerPosition" => [0.5f + _zx, 0.5f - _zy],
            "g_PointerPositionLast" or "g_ParallaxPosition" => [0.5f + _mx, 0.5f - _my],
            "g_Texture0Resolution" => [d.Groesse[0], d.Groesse[1], d.Groesse[0], d.Groesse[1]],
            "g_TexelSize" => [w.Teiler / d.Groesse[0], w.Teiler / d.Groesse[1]],
            "g_TexelSizeHalf" => [w.Teiler / d.Groesse[0] / 2, w.Teiler / d.Groesse[1] / 2],
            "g_Screen" => [_gross[0], _gross[1], _gross[0] / _gross[1]],
            "g_ModelViewProjectionMatrix" or "g_EffectModelViewProjectionMatrix" => AufSchirm(d),
            "g_ModelViewProjectionMatrixInverse" or "g_EffectModelViewProjectionMatrixInverse" => Umkehren4(AufSchirm(d)),
            "g_ModelMatrix" or "g_LayerModelMatrix" or "g_EffectModelMatrix" => Gross4(d.Lokal),
            "g_ModelMatrixInverse" => Umkehren4(Gross4(d.Lokal)),
            "g_EffectTextureProjectionMatrix" or "g_EffectTextureProjectionMatrixInverse" => Einheit4,
            _ => [1, 1, 1, 1] // Helligkeit, Deckkraft und Farbe stecken schon in der Tönung
        };
        if (aus.Length < w.N) Array.Resize(ref aus, w.N);
        return aus;
    }

    /// <summary>Augen springen kurz von Punkt zu Punkt und ruhen dazwischen.</summary>
    private float[] Iris(float[] a)
    {
        if (a.Length < 6) return [0, 0];
        var t = _uhr * a[0] + a[1];
        var n = Math.Floor(t);
        var ruhe = 1 - Math.Max(0.01, a[5]);
        static (double X, double Y) Ziel(double i) => (Math.Sin(1.9 * i) + Math.Sin(2.5 * i + 1), Math.Sin(1.9 * i) + Math.Sin(2.5 * i + 2));
        var (von, nach) = (Ziel(n), Ziel(n + 1));
        var x = Math.Clamp((0.5 - 0.5 * Math.Cos((t - n) * Math.PI) - ruhe) / (1 - ruhe), 0, 1);
        x = x * x * (3 - 2 * x);
        return [(float)((von.X + (nach.X - von.X) * x + Math.Sin(t) * a[4]) * a[2] * 0.001), (float)((von.Y + (nach.Y - von.Y) * x + Math.Cos(t) * a[4]) * a[3] * 0.001)];
    }

    // ------------------------------------------------------------------ Zwischenbilder

    /// <summary>Teil einer Ebene, den man sieht, in Punkten ihres Zwischenbilds.</summary>
    private static (int X, int Y, int B, int H)? SichtbaresFeld(float[] m, Zwischen z)
    {
        var det = m[0] * m[4] - m[1] * m[3];
        if (m[2] != 0 || m[5] != 0 || m[8] != 1 || MathF.Abs(det) < 1e-9f) return null;
        float x0 = 1, x1 = 0, y0 = 1, y1 = 0;
        for (var cx = -1; cx <= 1; cx += 2)
            for (var cy = -1; cy <= 1; cy += 2)
            {
                var (dx, dy) = (cx - m[6], cy - m[7]);
                var (x, y) = ((m[4] * dx - m[3] * dy) / det + 0.5f, 0.5f - (m[0] * dy - m[1] * dx) / det);
                (x0, x1, y0, y1) = (Math.Min(x0, x), Math.Max(x1, x), Math.Min(y0, y), Math.Max(y1, y));
            }
        var (a, b) = (Math.Max(0, (int)MathF.Floor(x0 * z.B) - 3), Math.Max(0, (int)MathF.Floor(y0 * z.H) - 3));
        var (c, e) = (Math.Min(z.B, (int)MathF.Ceiling(x1 * z.B) + 3), Math.Min(z.H, (int)MathF.Ceiling(y1 * z.H) + 3));
        return (a, b, Math.Max(0, c - a), Math.Max(0, e - b));
    }

    private static uint Rahmen(uint tex)
    {
        uint f;
        glGenFramebuffers(1, &f);
        glBindFramebuffer(0x8D40, f);
        glFramebufferTexture2D(0x8D40, 0x8CE0, 0x0DE1, tex, 0);
        return f;
    }

    private static uint Leer(int b, int h, int innen, uint art)
    {
        uint t;
        glGenTextures(1, &t);
        glActiveTexture(0x84C0);
        glBindTexture(0x0DE1, t);
        glTexImage2D(0x0DE1, 0, innen, b, h, 0, art, 0x1401, null);
        foreach (var (n, w) in new[] { (0x2801u, 0x2601), (0x2800u, 0x2601), (0x2802u, 0x812F), (0x2803u, 0x812F) }) glTexParameteri(0x0DE1, n, w);
        return t;
    }

    private static Zwischen ZwischenAnlegen(int b, int h, int innen, uint art)
    {
        var t = Leer(b, h, innen, art);
        return new Zwischen { Tex = t, Fbo = Rahmen(t), B = b, H = h };
    }

    /// <summary>Alle Ebenen teilen sie sich. Auf 64 Pixel gerundet, damit es wenige verschiedene Größen gibt.</summary>
    private Zwischen ZwischenHolen(string platz, float breite, float hoehe)
    {
        static int Rund(float x) => Math.Clamp((int)MathF.Ceiling(x / 64) * 64, 64, 2048);
        var (b, h) = (Rund(breite), Rund(hoehe));
        if (!_zwischen.TryGetValue((platz, b, h), out var z)) z = _zwischen[(platz, b, h)] = ZwischenAnlegen(b, h, 0x8058, 0x1908);
        glBindFramebuffer(0x8D40, z.Fbo);
        glViewport(0, 0, b, h);
        return z;
    }

    private void SchirmKopieren(ref uint tex)
    {
        if (tex == 0) tex = Leer(_b, _h, 0x8051, 0x1907);
        glActiveTexture(0x84C0);
        glBindTexture(0x0DE1, tex);
        glCopyTexSubImage2D(0x0DE1, 0, 0, 0, 0, 0, _b, _h);
    }

    // ------------------------------------------------------------------ Leuchten (bloom)

    private const string EckenV = "#version 300 es\nin vec2 ecke;\nuniform mat3 lage;\nout vec2 uv0;\nvoid main() { uv0 = vec2(ecke.x, 1.0 - ecke.y); vec3 p = lage * vec3(ecke - 0.5, 1.0); gl_Position = vec4(p.xy, 0.0, p.z); }";
    private const string BildKopf = "#version 300 es\nprecision mediump float;\nin highp vec2 uv0;\nout vec4 farbe;\nuniform sampler2D t0;\nuniform highp vec2 schritt;\nuniform vec2 licht;\nvoid main() { ";
    private const string KopieF = BildKopf + "farbe = vec4(texture(t0, uv0).rgb, 1.0); }";
    private const string HellesF = BildKopf + "vec3 c = (texture(t0, uv0 + schritt).rgb + texture(t0, uv0 - schritt).rgb + texture(t0, uv0 + vec2(schritt.x, -schritt.y)).rgb + texture(t0, uv0 + vec2(-schritt.x, schritt.y)).rgb) * 0.25; farbe = vec4(c * clamp(max(c.r, max(c.g, c.b)) - licht.x, 0.0, 1.0) * licht.y, 1.0); }";
    private const string WeichF = BildKopf + "vec3 s = vec3(0.0); for (int i = -6; i <= 6; i++) s += texture(t0, uv0 + schritt * float(i)).rgb * exp(-float(i * i) / 12.0); farbe = vec4(s / 6.11, 1.0); }";

    private static Programm Kopierer(string frag) => new() { Id = Uebersetzen(EckenV, frag) };

    private void GanzesBild(Programm p, uint tex, float sx, float sy, float l0, float l1)
    {
        glUseProgram(p.Id);
        fixed (float* g = Gespiegelt) glUniformMatrix3fv(Ort(p, "lage"), 1, 0, g);
        glUniform2f(Ort(p, "schritt"), sx, sy);
        glUniform2f(Ort(p, "licht"), l0, l1);
        glUniform1i(Ort(p, "t0"), 0);
        glActiveTexture(0x84C0);
        glBindTexture(0x0DE1, tex);
        glBindVertexArray(_ecken);
        glDrawArrays(5, 0, 4);
    }

    /// <summary>Alles Helle noch einmal weich darüber, gerechnet in einem Viertel der Größe.</summary>
    private void Leuchten()
    {
        SchirmKopieren(ref _schirm);
        glDisable(0x0BE2);
        var z = ZwischenHolen("l0", _b / 4f, _h / 4f);
        GanzesBild(_helles ??= Kopierer(HellesF), _schirm, 1f / _b, 1f / _h, _leuchten![0], _leuchten[1]);
        var y = ZwischenHolen("l1", _b / 4f, _h / 4f);
        GanzesBild(_weich ??= Kopierer(WeichF), z.Tex, 1.5f / z.B, 0, 0, 0);
        ZwischenHolen("l0", _b / 4f, _h / 4f);
        GanzesBild(_weich, y.Tex, 0, 1.5f / z.H, 0, 0);
        glBindFramebuffer(0x8D40, _ausgabe);
        glViewport(0, 0, _b, _h);
        glEnable(0x0BE2);
        glBlendFunc(1, 0x0301);
        GanzesBild(_kopie ??= Kopierer(KopieF), z.Tex, 0, 0, 0, 0);
    }

    // ------------------------------------------------------------------ Farbprobe und Ende

    private const int ProbeSeite = 32;
    private Zwischen? _probe;
    private uint _probePuffer;
    private bool _probeOffen;

    /// <summary>Das Bild auf 32 × 32 Punkte verkleinert (ARGB), immer das vom vorigen Aufruf: So wartet nie jemand auf die Grafikkarte.</summary>
    public int[]? Farbprobe()
    {
        if (!Fertig || _kontext != _gl.Kontext) return null;
        const int bytes = ProbeSeite * ProbeSeite * 4;
        if (_probe == null)
        {
            _probe = ZwischenAnlegen(ProbeSeite, ProbeSeite, 0x8058, 0x1908);
            uint p;
            glGenBuffers(1, &p);
            _probePuffer = p;
            glBindBuffer(0x88EB, p);
            glBufferData(0x88EB, bytes, null, 0x88E1);
        }
        int[]? aus = null;
        glBindBuffer(0x88EB, _probePuffer);
        if (_probeOffen && glMapBufferRange(0x88EB, 0, bytes, 1) is var roh && roh != null)
        {
            aus = new int[ProbeSeite * ProbeSeite];
            for (var i = 0; i < aus.Length; i++) aus[i] = 255 << 24 | roh[i * 4] << 16 | roh[i * 4 + 1] << 8 | roh[i * 4 + 2];
            glUnmapBuffer(0x88EB);
        }
        glBindFramebuffer(0x8D40, _probe.Fbo);
        glViewport(0, 0, ProbeSeite, ProbeSeite);
        glDisable(0x0BE2);
        GanzesBild(_kopie ??= Kopierer(KopieF), (uint)_gl.TexturVon(Bild!), 0, 0, 0, 0);
        glReadPixels(0, 0, ProbeSeite, ProbeSeite, 0x1908, 0x1401, null);
        glBindBuffer(0x88EB, 0);
        _probeOffen = true;
        Aufraeumen();
        return aus;
    }

    /// <summary>Alles, was die Engine für ihre Sprites erwartet, wieder so hinstellen.</summary>
    private void Aufraeumen()
    {
        if (_gl == null) return;
        glBindVertexArray(0);
        glActiveTexture(0x84C0);
        glDisable(0x0C11);
        glBlendFunc(1, 0x0303);
        glPixelStorei(0x0CF5, 4);
        _gl.ZustandZurueck();
    }

    public void Freigeben()
    {
        KarteZu();
        if (_gl != null && _kontext == _gl.Kontext)
        {
            void Tex(uint t) { if (t != 0) glDeleteTextures(1, &t); }
            void Fbo(uint f) { if (f != 0) glDeleteFramebuffers(1, &f); }
            foreach (var t in _texturen) Tex(t.Id);
            foreach (var z in _zwischen.Values.Concat(_gruppen).Concat(_probe != null ? [_probe] : [])) { Tex(z.Tex); Fbo(z.Fbo); }
            Tex(_schirm);
            Tex(_fertig);
            Fbo(_fbo);
            foreach (var p in _programme.Values.Concat(new[] { _kopie, _helles, _weich }.OfType<Programm>())) glDeleteProgram(p.Id);
            foreach (var v in Alle(_dinge).Select(d => d.FelderVao).Append(_ecken)) { var w = v; if (w != 0) glDeleteVertexArrays(1, &w); }
            foreach (var b in _puffer.Append(_probePuffer)) { var w = b; if (w != 0) glDeleteBuffers(1, &w); }
            Aufraeumen();
        }
        if (Bild != null) _gl!.BildFreigeben(Bild);
        (Bild, Fertig) = (null, false);
        if (Kaputt.Length == 0) Kaputt = "weg";
    }

    // ------------------------------------------------------------------ OpenGL ES 3 direkt: Je Bild sind es einige hundert Aufrufe

    private const string L = "libGLESv3.so";
    [DllImport(L)] private static extern void glActiveTexture(uint a);
    [DllImport(L)] private static extern void glAttachShader(uint p, uint s);
    [DllImport(L)] private static extern void glBindAttribLocation(uint p, uint i, byte* n);
    [DllImport(L)] private static extern void glBindBuffer(uint a, uint b);
    [DllImport(L)] private static extern void glBindFramebuffer(uint a, uint f);
    [DllImport(L)] private static extern void glBindTexture(uint a, uint t);
    [DllImport(L)] private static extern void glBindVertexArray(uint a);
    [DllImport(L)] private static extern void glBlendFunc(uint a, uint b);
    [DllImport(L)] private static extern void glBlendFuncSeparate(uint a, uint b, uint c, uint d);
    [DllImport(L)] private static extern void glBufferData(uint a, nint n, void* d, uint u);
    [DllImport(L)] private static extern void glClear(uint a);
    [DllImport(L)] private static extern void glClearColor(float r, float g, float b, float a);
    [DllImport(L)] private static extern void glCompileShader(uint s);
    [DllImport(L)] private static extern void glCompressedTexImage2D(uint a, int l, uint innen, int b, int h, int rand, int n, void* p);
    [DllImport(L)] private static extern void glCopyTexSubImage2D(uint a, int l, int x, int y, int vx, int vy, int b, int h);
    [DllImport(L)] private static extern uint glCreateProgram();
    [DllImport(L)] private static extern uint glCreateShader(uint a);
    [DllImport(L)] private static extern void glDeleteBuffers(int n, uint* p);
    [DllImport(L)] private static extern void glDeleteFramebuffers(int n, uint* p);
    [DllImport(L)] private static extern void glDeleteProgram(uint p);
    [DllImport(L)] private static extern void glDeleteShader(uint s);
    [DllImport(L)] private static extern void glDeleteTextures(int n, uint* p);
    [DllImport(L)] private static extern void glDeleteVertexArrays(int n, uint* p);
    [DllImport(L)] private static extern void glDisable(uint a);
    [DllImport(L)] private static extern void glDrawArrays(uint a, int ab, int n);
    [DllImport(L)] private static extern void glEnable(uint a);
    [DllImport(L)] private static extern void glEnableVertexAttribArray(uint i);
    [DllImport(L)] private static extern void glFramebufferTexture2D(uint a, uint b, uint c, uint t, int l);
    [DllImport(L)] private static extern void glGenBuffers(int n, uint* p);
    [DllImport(L)] private static extern void glGenFramebuffers(int n, uint* p);
    [DllImport(L)] private static extern void glGenTextures(int n, uint* p);
    [DllImport(L)] private static extern void glGenVertexArrays(int n, uint* p);
    [DllImport(L)] private static extern void glGenerateMipmap(uint a);
    [DllImport(L)] private static extern uint glGetError();
    [DllImport(L)] private static extern void glGetProgramiv(uint p, uint a, int* w);
    [DllImport(L)] private static extern int glGetUniformLocation(uint p, byte* n);
    [DllImport(L)] private static extern void glLinkProgram(uint p);
    [DllImport(L)] private static extern byte* glMapBufferRange(uint a, nint ab, nint n, uint wie);
    [DllImport(L)] private static extern void glPixelStorei(uint a, int w);
    [DllImport(L)] private static extern void glReadPixels(int x, int y, int b, int h, uint f, uint t, void* p);
    [DllImport(L)] private static extern void glScissor(int x, int y, int b, int h);
    [DllImport(L)] private static extern void glShaderSource(uint s, int n, byte** q, int* l);
    [DllImport(L)] private static extern void glTexImage2D(uint a, int l, int innen, int b, int h, int rand, uint f, uint t, void* p);
    [DllImport(L)] private static extern void glTexParameteri(uint a, uint n, int w);
    [DllImport(L)] private static extern void glUniform1f(int o, float a);
    [DllImport(L)] private static extern void glUniform1fv(int o, int n, float* p);
    [DllImport(L)] private static extern void glUniform1i(int o, int a);
    [DllImport(L)] private static extern void glUniform1iv(int o, int n, int* p);
    [DllImport(L)] private static extern void glUniform2f(int o, float a, float b);
    [DllImport(L)] private static extern void glUniform2fv(int o, int n, float* p);
    [DllImport(L)] private static extern void glUniform2iv(int o, int n, int* p);
    [DllImport(L)] private static extern void glUniform3fv(int o, int n, float* p);
    [DllImport(L)] private static extern void glUniform3iv(int o, int n, int* p);
    [DllImport(L)] private static extern void glUniform4f(int o, float a, float b, float c, float d);
    [DllImport(L)] private static extern void glUniform4fv(int o, int n, float* p);
    [DllImport(L)] private static extern void glUniform4iv(int o, int n, int* p);
    [DllImport(L)] private static extern void glUniformMatrix2fv(int o, int n, byte t, float* p);
    [DllImport(L)] private static extern void glUniformMatrix3fv(int o, int n, byte t, float* p);
    [DllImport(L)] private static extern void glUniformMatrix4fv(int o, int n, byte t, float* p);
    [DllImport(L)] private static extern byte glUnmapBuffer(uint a);
    [DllImport(L)] private static extern void glUseProgram(uint p);
    [DllImport(L)] private static extern void glVertexAttribPointer(uint i, int n, uint t, byte norm, int s, nint ab);
    [DllImport(L)] private static extern void glViewport(int x, int y, int b, int h);
}
