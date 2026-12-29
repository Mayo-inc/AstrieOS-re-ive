using System.Runtime.InteropServices;
using Android.Content;
using Android.Graphics;
using Android.Opengl;
using Java.Nio;

namespace AstrieOS.Spiele;

/// <summary>
/// Zeichner für Android: OpenGL ES 3.0. Gleicher Aufbau und gleiche Shader wie im Web
/// (JavaScript/Astrie framework/Spiel_zeichner.js) – testen.py prüft, dass sie gleich bleiben.
/// Alles hier läuft auf dem Zeichen-Thread.
/// </summary>
internal sealed class GlPlattform(Context context, SpielFlaeche flaeche) : IPlattform
{
    private const string Vertex = """
#version 300 es
layout(location = 0) in vec2 mitte;
layout(location = 1) in vec2 groesse;
layout(location = 2) in float drehung;
layout(location = 3) in vec4 ausschnitt;
layout(location = 4) in vec4 farbe;
uniform vec2 flaeche;
uniform float skala;
out vec2 uv;
out vec2 lokal;
out vec4 ton;
flat out vec4 form;   // halbe Größe, Eckenradius, Linienbreite
flat out float istForm;
flat out float kante;  // Formen: 1 / Breite des Übergangs in Spiel-Einheiten (1 Pixel, bei Schatten breiter)
flat out float weich;  // 1 = weicher Rand (Schatten), sonst 0
void main() {
    vec2 ecke = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    istForm = ausschnitt.x < 0.0 ? 1.0 : 0.0;
    float w = ausschnitt.y * istForm;
    kante = skala / max(w * skala, 1.0);
    weich = w * skala > 1.0 ? 1.0 : 0.0;
    vec2 p = (ecke - 0.5) * (groesse + istForm * (2.0 / skala + w));   // Formen: Platz für weiche Kanten
    lokal = p;
    form = vec4(groesse * 0.5, ausschnitt.zw);
    float c = cos(drehung), s = sin(drehung);
    p = mitte + vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    gl_Position = vec4(p.x / flaeche.x * 2.0 - 1.0, 1.0 - p.y / flaeche.y * 2.0, 0.0, 1.0);
    // Leuchtend (Leuchten.Von): Der Ausschnitt ist um 4 verschoben. Ohne Alpha addiert sich die Farbe auf das, was darunter liegt
    float hell = ausschnitt.x > 2.5 ? 1.0 : 0.0;
    uv = mix(ausschnitt.xy, ausschnitt.zw, ecke) - vec2(hell * 4.0, 0.0);
    ton = vec4(farbe.rgb * farbe.a, farbe.a * (1.0 - hell));
}
""";

    private const string Fragment = """
#version 300 es
precision highp float;
uniform sampler2D bild;
uniform float skala;
in vec2 uv;
in vec2 lokal;
in vec4 ton;
flat in vec4 form;
flat in float istForm;
flat in float kante;
flat in float weich;
out vec4 ergebnis;
void main() {
    if (istForm < 0.5) { ergebnis = texture(bild, uv) * ton; return; }
    vec2 q = abs(lokal) - form.xy + form.z;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - form.z;
    if (form.w > 0.0) d = abs(d + form.w * 0.5) - form.w * 0.5;
    float a = clamp(0.5 - d * kante, 0.0, 1.0);
    if (weich > 0.5) a = a * a * (3.0 - 2.0 * a);
    ergebnis = ton * a;
}
""";

    private sealed class Textur(Action hochladen)
    {
        public int Id;
        public bool Text; // gibt es nach einem Grafikverlust nicht mehr, die Engine macht sie neu
        public readonly Action Hochladen = hochladen;
    }

    private readonly Dictionary<int, Textur> _bilder = [];
    private readonly int[] _eins = new int[1];
    /// <summary>Texte teilen sich große Bilder (Atlas): So passen viele Texte und Formen in einen Zeichenaufruf.</summary>
    private sealed class AtlasSeite(int nummer, Bitmap bild)
    {
        public readonly int Nummer = nummer;
        public readonly Bitmap Bild = bild;       // nur solange sie gefüllt wird
        public readonly Canvas Flaeche = new(bild);
        public int X, Y, Zeile, Lebend;
        public int NeuX0 = Atlas, NeuY0 = Atlas, NeuX1, NeuY1; // so viel fehlt der Grafikkarte noch

        public void Weg()
        {
            Flaeche.Dispose();
            Bild.Recycle();
            Bild.Dispose();
        }
    }

    // Nur hier, das Web zeichnet Kreislinien als ganze Fläche. „reif“ über 0: nur der Reif aus so vielen Stücken
    // (große, dünne Kreislinien)
    private static string VertexReif => Vertex
        .Replace("out vec2 uv;", "uniform float reif;\nout vec2 uv;")
        .Replace("    lokal = p;", """
                if (reif > 0.0) {
                    float aussen = groesse.x * 0.5 + 1.0 / skala;
                    float r = (gl_VertexID & 1) == 0 ? aussen / cos(3.14159265 / reif) : aussen - ausschnitt.w - 2.0 / skala;
                    float w = float(gl_VertexID >> 1) / reif * 6.2831853;
                    p = vec2(cos(w), sin(w)) * r;
                }
                lokal = p;
            """);

    /// <summary>
    /// Zweites Programm: dieselben Shader, aber jedes Sprite sagt selbst, aus welchem von <see cref="Faecher"/> Bildern es
    /// liest. Wechseln sich zwei Bilder tausendfach ab (Kreis, Zahl, Kreis, Zahl …), wäre sonst jeder Wechsel ein eigener
    /// Zeichenaufruf: Das kostete 50 ms je Bild, die Flächen selbst fast nichts.
    /// </summary>
    private const int Faecher = 16; // so viele kann jedes Gerät mit OpenGL ES 3.0; ein osu!-Skin braucht 12 (Kreis, Overlay, 10 Ziffern)
    private static string VertexMehr => Vertex
        .Replace("out vec2 uv;", "layout(location = 5) in float fach;\nflat out float platz;\nout vec2 uv;")
        .Replace("void main() {", "void main() {\n    platz = fach;");
    private static string FragmentMehr => Fragment
        .Replace("uniform sampler2D bild;", string.Concat(Enumerable.Range(0, Faecher).Select(i => $"uniform sampler2D {FachName(i)};\n")) + "flat in float platz;")
        .Replace("texture(bild, uv)", FachWahl(0, Faecher));

    private static string FachName(int i) => i == 0 ? "bild" : $"bild{i}";

    // Halbieren statt der Reihe nach fragen: vier Vergleiche für 16 Bilder.
    // Es gibt keine Verkleinerungsstufen, Stufe 0 ist immer richtig (in Verzweigungen darf man sie nicht raten lassen).
    private static string FachWahl(int von, int bis) => bis - von == 1 ? $"textureLod({FachName(von)}, uv, 0.0)"
        : $"(platz < {(von + bis) / 2 - 1}.5 ? {FachWahl(von, (von + bis) / 2)} : {FachWahl((von + bis) / 2, bis)})";

    private int _mehr, _mFlaeche, _mSkala, _fachPuffer;
    private byte[] _fach = [];

    private const int Atlas = 1024, Luecke = 2;
    private readonly Typeface[] _schriften = Schriften(context);
    private readonly List<AtlasSeite> _seiten = [];
    private readonly Dictionary<Bild, AtlasSeite> _imAtlas = new(ReferenceEqualityComparer.Instance);
    private int _naechstes = 1;
    private int _uFlaeche, _uSkala, _uReif, _programm, _puffernummer;
    private float _skala = 1;

    public int PixelBreite { get; private set; }
    public int PixelHoehe { get; private set; }

    /// <summary>Neuer Grafik-Kontext: Programm, Puffer und alle Bilder (neu) anlegen.</summary>
    public void Aufbauen()
    {
        _mehr = Programm(VertexMehr, FragmentMehr);
        GLES30.GlUseProgram(_mehr);
        _mFlaeche = GLES30.GlGetUniformLocation(_mehr, "flaeche");
        _mSkala = GLES30.GlGetUniformLocation(_mehr, "skala");
        for (var i = 0; i < Faecher; i++) GLES30.GlUniform1i(GLES30.GlGetUniformLocation(_mehr, FachName(i)), i);
        GLES30.GlGenBuffers(1, _eins, 0);
        _fachPuffer = _eins[0];
        var programm = Programm(VertexReif, Fragment);
        GLES30.GlUseProgram(programm);
        _programm = programm;
        Kontext++;
        _uFlaeche = GLES30.GlGetUniformLocation(programm, "flaeche");
        _uSkala = GLES30.GlGetUniformLocation(programm, "skala");
        _uReif = GLES30.GlGetUniformLocation(programm, "reif");
        GLES30.GlGenBuffers(1, _eins, 0);
        GLES30.GlBindBuffer(GLES30.GlArrayBuffer, _eins[0]);
        _puffernummer = _eins[0];
        for (var i = 0; i < 5; i++)
        {
            GLES30.GlEnableVertexAttribArray(i);
            GLES30.GlVertexAttribDivisor(i, 1);
        }
        GLES30.GlVertexAttribDivisor(5, 1); // Fach: nur an, während das zweite Programm zeichnet
        GLES30.GlEnable(GLES30.GlBlend);
        GLES30.GlBlendFunc(GLES30.GlOne, GLES30.GlOneMinusSrcAlpha); // Farben haben Alpha schon eingerechnet
        if (_bilder.Count == 0) Anlegen(0, Pixel(1, 1, [255, 255, 255, 255])); // Nummer 0: Formen, das Bild wird nie gelesen
        else
        {
            // Texte macht die Engine neu (Spielschleife.GrafikNeu)
            foreach (var nummer in _bilder.Where(b => b.Value.Text).Select(b => b.Key).ToList()) _bilder.Remove(nummer);
            if (_seiten.Count > 0) _seiten[^1].Weg();
            _seiten.Clear();
            _imAtlas.Clear();
            foreach (var t in _bilder.Values) Laden(t);
        }
    }

    /// <summary>Zählt jeden neuen Grafik-Kontext: Wer eigene GL-Dinge hat (Video), legt sie danach neu an.</summary>
    internal int Kontext { get; private set; }

    /// <summary>Nach eigenem Zeichnen (Video in seine Textur): Programm, Puffer und Mischen wie zum Zeichnen der Sprites.</summary>
    internal void ZustandZurueck()
    {
        GLES30.GlBindFramebuffer(GLES30.GlFramebuffer, 0);
        GLES30.GlUseProgram(_programm);
        GLES30.GlBindBuffer(GLES30.GlArrayBuffer, _puffernummer);
        GLES30.GlEnable(GLES30.GlBlend);
    }

    /// <summary>Von jedem Thread: noch ein Bild zeichnen, auch wenn sich sonst nichts ändert.</summary>
    internal void BildAnfordern() => flaeche.Ansicht?.RequestRender();

    /// <summary>Ein leeres Bild, in das man selbst zeichnet (Video). Bleibt nach einem Grafikverlust leer erhalten.</summary>
    internal Bild LeeresBild(int breite, int hoehe) =>
        new(Anlegen(_naechstes++, () => GLES30.GlTexImage2D(GLES30.GlTexture2d, 0, GLES30.GlRgba, breite, hoehe, 0, GLES30.GlRgba, GLES30.GlUnsignedByte, null)), breite, hoehe);

    /// <summary>Die GL-Nummer der Textur hinter einem Bild (0 = gibt es nicht).</summary>
    internal int TexturVon(Bild bild) => _bilder.TryGetValue(bild.Nummer, out var t) ? t.Id : 0;

    /// <returns>Hat sich etwas geändert?</returns>
    public bool Groesse(int breite, int hoehe, float dichte)
    {
        if (breite == PixelBreite && hoehe == PixelHoehe) return false;
        (PixelBreite, PixelHoehe, _skala) = (breite, hoehe, dichte);
        return true;
    }

    private int Programm(string vertex, string fragment)
    {
        var programm = GLES30.GlCreateProgram();
        GLES30.GlAttachShader(programm, Shader(GLES30.GlVertexShader, vertex));
        GLES30.GlAttachShader(programm, Shader(GLES30.GlFragmentShader, fragment));
        GLES30.GlLinkProgram(programm);
        GLES30.GlGetProgramiv(programm, GLES30.GlLinkStatus, _eins, 0);
        return _eins[0] != 0 ? programm : throw new InvalidOperationException($"Shader: {GLES30.GlGetProgramInfoLog(programm)}");
    }

    private static int Shader(int art, string quelle)
    {
        var shader = GLES30.GlCreateShader(art);
        GLES30.GlShaderSource(shader, quelle);
        GLES30.GlCompileShader(shader);
        var ok = new int[1];
        GLES30.GlGetShaderiv(shader, GLES30.GlCompileStatus, ok, 0);
        return ok[0] != 0 ? shader : throw new InvalidOperationException($"Shader: {GLES30.GlGetShaderInfoLog(shader)}");
    }

    // ------------------------------------------------------------------ Bilder

    public Bild BildErstellen(int breite, int hoehe, ReadOnlySpan<byte> rgba)
    {
        if (breite <= 0 || hoehe <= 0 || rgba.Length != breite * hoehe * 4)
            throw new ArgumentException("rgba braucht genau Breite × Höhe × 4 Byte.", nameof(rgba));
        return new Bild(Anlegen(_naechstes++, Pixel(breite, hoehe, rgba)), breite, hoehe);
    }

    /// <summary>
    /// Je Schnitt „schrift-normal.ttf“, „schrift-mittel.ttf“, „schrift-halbfett.ttf“, „schrift-fett.ttf“ in den Assets.
    /// Fehlt einer, gilt „spiel.ttf“, sonst die Systemschrift. Dazu als fünfte (Schnitt 4, nur hier auf Android, etwa für
    /// die Konsole der Hülle) „schrift-mono.ttf“, sonst die Monospace-Schrift von Android.
    /// </summary>
    private static Typeface[] Schriften(Context context)
    {
        Typeface? Laden(string name)
        {
            try { return Typeface.CreateFromAsset(context.Assets, name); }
            catch (Java.Lang.RuntimeException) { return null; }
        }
        var ersatz = Laden("spiel.ttf") ?? Typeface.DefaultBold!;
        return [.. new[] { "normal", "mittel", "halbfett", "fett" }.Select(n => Laden($"schrift-{n}.ttf") ?? ersatz), Laden("schrift-mono.ttf") ?? Typeface.Monospace!];
    }

    private Typeface SchriftVon(Schnitt schnitt) => EigeneSchrift.Ist(schnitt) ? EigeneSchrift.Holen(schnitt) ?? _schriften[0] : _schriften[(int)schnitt];

    public Bild TextErstellen(string text, float groesse) => TextErstellen(text, groesse, Schnitt.Halbfett);

    /// <summary>Zum Messen des Starts: Zeit (ms) und Anzahl für Texte, Symbole und Fotos seit dem Start.</summary>
    internal static readonly double[] Messung = new double[6];

    public Bild TextErstellen(string text, float groesse, Schnitt schnitt)
    {
        var uhr = System.Diagnostics.Stopwatch.StartNew();
        try { return TextErstellenEcht(text, groesse, schnitt); }
        finally { Messung[0] += uhr.Elapsed.TotalMilliseconds; Messung[1]++; }
    }

    // Ein Stift für alle Texte: Neu angelegt und eingestellt kostete er mehr als das Malen selbst
    private readonly global::Android.Graphics.Paint _textStift = new(PaintFlags.AntiAlias) { TextAlign = global::Android.Graphics.Paint.Align.Center, Color = global::Android.Graphics.Color.White };
    private (float Px, Schnitt Schnitt) _textStiftAn;
    private readonly Dictionary<(float Px, Schnitt Schnitt), (float Hoch, float Tief)> _schriftMasse = [];

    private void TextStiftAuf(float px, Schnitt schnitt)
    {
        if (_textStiftAn == (px, schnitt)) return;
        _textStift.TextSize = px;
        _textStift.SetTypeface(SchriftVon(schnitt));
        _textStiftAn = (px, schnitt);
    }

    /// <summary>Größe des Textbilds in Pixeln und wo darin die Grundlinie liegt.</summary>
    private (int Breite, int Hoehe, float Grund) TextPixel(string text, float groesse, Schnitt schnitt, float px)
    {
        if (!_schriftMasse.TryGetValue((px, schnitt), out var m))
        {
            TextStiftAuf(px, schnitt);
            _schriftMasse[(px, schnitt)] = m = (_textStift.Ascent(), _textStift.Descent());
        }
        var breite = Math.Min(4096, (int)MathF.Ceiling(TextBreite(text, groesse, schnitt) * px / groesse) + 4);
        var hoehe = (int)MathF.Ceiling(px * 1.3f) + 2;
        if (EigeneSchrift.Ist(schnitt))
        {
            // Fremde Schriften ragen weiter hinaus: Schwünge zur Seite, hohe Ober- und Unterlängen
            breite = Math.Min(4096, breite + (int)(px * 0.5f));
            hoehe = Math.Max(hoehe, Math.Min((int)(px * 3), (int)MathF.Ceiling(m.Tief - m.Hoch) + 4));
        }
        return (breite, hoehe, hoehe / 2f - (m.Hoch + m.Tief) / 2);
    }

    public System.Numerics.Vector2? TextMass(string text, float groesse, Schnitt schnitt)
    {
        var px = Math.Clamp(groesse * _skala, 1, 512);
        var (breite, hoehe, _) = TextPixel(text, groesse, schnitt, px);
        return new System.Numerics.Vector2(breite, hoehe) * (groesse / px);
    }

    private Bild TextErstellenEcht(string text, float groesse, Schnitt schnitt)
    {
        var px = Math.Clamp(groesse * _skala, 1, 512);
        var (breite, hoehe, grund) = TextPixel(text, groesse, schnitt, px);
        TextStiftAuf(px, schnitt);
        var einheit = groesse / px;
        if (breite + Luecke > Atlas || hoehe + Luecke > Atlas)
        {
            var bitmap = Bitmap.CreateBitmap(breite, hoehe, Bitmap.Config.Argb8888!)!;
            using (var eigene = new Canvas(bitmap)) eigene.DrawText(text, breite / 2f, grund, _textStift);
            var eigenes = Anlegen(_naechstes++, () => GLUtils.TexImage2D(GLES30.GlTexture2d, 0, bitmap, 0));
            _bilder[eigenes].Text = true;
            bitmap.Recycle();
            bitmap.Dispose();
            return new Bild(eigenes, breite * einheit, hoehe * einheit);
        }
        var seite = Platz(breite, hoehe, out var x, out var y);
        var flaeche = seite.Flaeche;
        flaeche.Save();
        flaeche.ClipRect(x, y, x + breite, y + hoehe);
        flaeche.DrawText(text, x + breite / 2f, y + grund, _textStift);
        flaeche.Restore();
        return AusDemAtlas(seite, x, y, breite, hoehe, breite * einheit, hoehe * einheit);
    }

    private Bild AusDemAtlas(AtlasSeite seite, int x, int y, int b, int h, float breite, float hoehe)
    {
        (seite.NeuX0, seite.NeuY0) = (Math.Min(seite.NeuX0, x), Math.Min(seite.NeuY0, y));
        (seite.NeuX1, seite.NeuY1) = (Math.Max(seite.NeuX1, x + b), Math.Max(seite.NeuY1, y + h));
        seite.Lebend++;
        var bild = new Bild(seite.Nummer, breite, hoehe, x / (float)Atlas, y / (float)Atlas, (x + b) / (float)Atlas, (y + h) / (float)Atlas);
        _imAtlas[bild] = seite;
        return bild;
    }

    /// <summary>
    /// Alles seit dem letzten Mal Gemalte in einem Zug an die Grafikkarte, vor dem Zeichnen. Einzeln hochgeladen kostete
    /// jeder Text am S10+ gut 1 ms, und eine neue Seite hat Dutzende.
    /// </summary>
    private unsafe void AtlasHochladen()
    {
        if (_seiten.Count == 0 || _seiten[^1] is not { NeuX1: > 0 } seite) return;
        var (x, y, b, h) = (seite.NeuX0, seite.NeuY0, seite.NeuX1 - seite.NeuX0, seite.NeuY1 - seite.NeuY0);
        (seite.NeuX0, seite.NeuY0, seite.NeuX1, seite.NeuY1) = (Atlas, Atlas, 0, 0);
        var zeile = seite.Bild.RowBytes;
        var punkte = (byte*)seite.Bild.LockPixels();
        try
        {
            Gl.glBindTexture(GLES30.GlTexture2d, _bilder[seite.Nummer].Id);
            Gl.glPixelStorei(GLES30.GlUnpackAlignment, 4);
            Gl.glPixelStorei(GLES30.GlUnpackRowLength, zeile / 4);
            Gl.glTexSubImage2D(GLES30.GlTexture2d, 0, x, y, b, h, GLES30.GlRgba, GLES30.GlUnsignedByte, punkte + y * zeile + x * 4);
            Gl.glPixelStorei(GLES30.GlUnpackRowLength, 0);
        }
        finally { seite.Bild.UnlockPixels(); }
    }

    /// <summary>Der Wert von name="…". Von Hand statt mit Regex: Deren erster Gebrauch hielt den Start auf.</summary>
    private static string? Attribut(string text, string name)
    {
        for (var i = 0; (i = text.IndexOf(name, i, StringComparison.Ordinal)) >= 0; i += name.Length)
        {
            var wert = i + name.Length + 2;
            if ((i > 0 && (char.IsLetterOrDigit(text[i - 1]) || text[i - 1] is '-' or '_')) || string.CompareOrdinal(text, wert - 2, "=\"", 0, 2) != 0) continue;
            var ende = text.IndexOf('"', wert);
            return ende < 0 ? null : text[wert..ende];
        }
        return null;
    }

    private static IEnumerable<(string Art, string Text)> SvgFormen(string svg)
    {
        for (var i = 0; (i = svg.IndexOf('<', i)) >= 0;)
        {
            var ende = svg.IndexOf('>', i);
            if (ende < 0) yield break;
            foreach (var art in (string[])["path", "circle", "rect"])
                if (string.CompareOrdinal(svg, i + 1, art, 0, art.Length) == 0 && !char.IsLetterOrDigit(svg[i + 1 + art.Length])) yield return (art, svg[(i + 1 + art.Length)..ende]);
            i = ende;
        }
    }

    public Bild? BildLaden(ReadOnlySpan<byte> datei, int maxPixel = 2048)
    {
        var uhr = System.Diagnostics.Stopwatch.StartNew();
        try { return BildLadenEcht(datei, maxPixel); }
        finally { Messung[4] += uhr.Elapsed.TotalMilliseconds; Messung[5]++; }
    }

    public void BildLadenNebenbei(byte[] datei, int maxPixel, Action<Bild?> fertig)
    {
        Task.Run(() =>
        {
            Bitmap? bitmap = null;
            try { bitmap = Dekodieren(datei, maxPixel); }
            catch (Exception fehler) { global::Android.Util.Log.Warn("AstrieSpiel", $"Bild nebenbei: {fehler.Message}"); }
            // Hochladen geht nur im Zeichen-Thread; fehlt die Ansicht (beendet), bleibt es eben weg
            if (flaeche.Ansicht is not { } ansicht) { bitmap?.Recycle(); return; }
            ansicht.Auftrag(_ => fertig(bitmap == null ? null : Hochladen(bitmap, datei, maxPixel)));
        });
    }

    /// <summary>
    /// Die Pixel braucht nur die Grafikkarte. Geht sie verloren, wird die Datei noch einmal gelesen: Eine Kopie jedes Fotos
    /// im Arbeitsspeicher kostete mit ein paar offenen Apps 100 MB.
    /// </summary>
    private Bild Hochladen(Bitmap bitmap, byte[] datei, int maxPixel)
    {
        var (breite, hoehe, erst) = (bitmap.Width, bitmap.Height, (Bitmap?)bitmap);
        var nummer = Anlegen(_naechstes++, () =>
        {
            var b = erst ?? Dekodieren(datei, maxPixel);
            erst = null;
            if (b == null) return;
            GLUtils.TexImage2D(GLES30.GlTexture2d, 0, b, 0);
            b.Recycle();
            b.Dispose();
        });
        return new Bild(nummer, breite, hoehe);
    }

    private Bild? BildLadenEcht(ReadOnlySpan<byte> datei, int maxPixel)
    {
        var bytes = datei.ToArray();
        return Dekodieren(bytes, maxPixel) is { } bitmap ? Hochladen(bitmap, bytes, maxPixel) : null;
    }

    private static Bitmap? Dekodieren(byte[] bytes, int maxPixel)
    {
        // Erst nur die Größe lesen, dann so verkleinert laden, dass es nicht unnötig Speicher frisst
        using var masse = new BitmapFactory.Options { InJustDecodeBounds = true };
        BitmapFactory.DecodeByteArray(bytes, 0, bytes.Length, masse);
        if (masse.OutWidth <= 0 || masse.OutHeight <= 0) return null;
        var faktor = 1;
        while (Math.Max(masse.OutWidth, masse.OutHeight) / (faktor * 2) >= maxPixel) faktor *= 2;
        using var laden = new BitmapFactory.Options { InSampleSize = faktor, InPreferredConfig = Bitmap.Config.Argb8888 };
        Bitmap? bitmap;
        try { bitmap = BitmapFactory.DecodeByteArray(bytes, 0, bytes.Length, laden); }
        catch (Java.Lang.OutOfMemoryError) { return null; } // lieber ohne Foto als gar nicht
        if (bitmap == null) return null;
        if (Math.Max(bitmap.Width, bitmap.Height) > maxPixel)
        {
            var s = maxPixel / (float)Math.Max(bitmap.Width, bitmap.Height);
            var kleiner = Bitmap.CreateScaledBitmap(bitmap, Math.Max(1, (int)(bitmap.Width * s)), Math.Max(1, (int)(bitmap.Height * s)), true)!;
            bitmap.Recycle();
            bitmap = kleiner;
        }
        return bitmap;
    }

    /// <summary>
    /// SVG mit Pfaden (Material Symbols): viewBox, fill, fill-rule. Kreise, Verläufe und Gruppen-Verschiebungen
    /// kann es nicht, dann wird das Symbol unvollständig.
    /// </summary>
    public Bild? SymbolErstellen(string svg, float groesse)
    {
        var uhr = System.Diagnostics.Stopwatch.StartNew();
        try { return SymbolErstellenEcht(svg, groesse); }
        finally { Messung[2] += uhr.Elapsed.TotalMilliseconds; Messung[3]++; }
    }

    private sealed record SymbolTeil(global::Android.Graphics.Path Pfad, global::Android.Graphics.Color? Fuellung, global::Android.Graphics.Color? Linie, float Breite);

    // Schon gelesene Symbole: Dasselbe kommt in mehreren Größen vor und nach einer Weile wieder
    private readonly Dictionary<string, (float X, float Y, float Breite, float Hoehe, SymbolTeil[] Teile)?> _symbole = [];
    private readonly global::Android.Graphics.Paint _symbolStift = new(PaintFlags.AntiAlias);

    private Bild? SymbolErstellenEcht(string svg, float groesse)
    {
        if (!_symbole.TryGetValue(svg, out var symbol))
        {
            if (_symbole.Count >= 500) _symbole.Clear();
            _symbole[svg] = symbol = SymbolLesen(svg);
        }
        if (symbol is not { } sy) return null;
        var px = (int)Math.Clamp(MathF.Ceiling(groesse * _skala), 1, 512);
        var seite = Platz(px, px, out var x, out var y);
        var flaeche = seite.Flaeche;
        flaeche.Save();
        flaeche.ClipRect(x, y, x + px, y + px);
        flaeche.Translate(x, y);
        flaeche.Scale(px / sy.Breite, px / sy.Hoehe);
        flaeche.Translate(-sy.X, -sy.Y);
        foreach (var teil in sy.Teile)
        {
            if (teil.Fuellung is { } f)
            {
                _symbolStift.SetStyle(global::Android.Graphics.Paint.Style.Fill);
                _symbolStift.Color = f;
                flaeche.DrawPath(teil.Pfad, _symbolStift);
            }
            if (teil.Linie is { } l)
            {
                _symbolStift.SetStyle(global::Android.Graphics.Paint.Style.Stroke);
                _symbolStift.StrokeWidth = teil.Breite;
                _symbolStift.Color = l;
                flaeche.DrawPath(teil.Pfad, _symbolStift);
            }
        }
        flaeche.Restore();
        return AusDemAtlas(seite, x, y, px, px, groesse, groesse);
    }

    private static (float X, float Y, float Breite, float Hoehe, SymbolTeil[] Teile)? SymbolLesen(string svg)
    {
        static string? Wert(string text, string name) => Attribut(text, name);
        static float Zahl(string? z) => float.TryParse(z, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var f) ? f : 0;
        var kopf = svg[..Math.Max(0, svg.IndexOf('>'))];
        var box = (Wert(kopf, "viewBox") ?? "0 0 24 24").Split([' ', ','], StringSplitOptions.RemoveEmptyEntries).Select(Zahl).ToArray();
        if (box.Length != 4 || box[2] <= 0 || box[3] <= 0) return null;
        var grundFarbe = Wert(kopf, "fill") ?? "#ffffff";
        var teile = new List<SymbolTeil>();
        foreach (var (art, a) in SvgFormen(svg))
        {
            var pfad = art switch
            {
                "path" when Wert(a, "d") is { } d => AndroidX.Core.Graphics.PathParser.CreatePathFromPathData(d),
                "circle" => Kreis(Zahl(Wert(a, "cx")), Zahl(Wert(a, "cy")), Zahl(Wert(a, "r"))),
                "rect" => Eckig(Zahl(Wert(a, "x")), Zahl(Wert(a, "y")), Zahl(Wert(a, "width")), Zahl(Wert(a, "height")), Zahl(Wert(a, "rx"))),
                _ => null
            };
            if (pfad == null) continue;
            if (Wert(a, "fill-rule") == "evenodd") pfad.SetFillType(global::Android.Graphics.Path.FillType.EvenOdd!);
            var fuellung = Wert(a, "fill") ?? grundFarbe;
            var linie = Wert(a, "stroke") is { } l && l != "none" ? l : null;
            teile.Add(new(pfad, fuellung == "none" ? null : Farbwert(fuellung), linie == null ? null : Farbwert(linie), Wert(a, "stroke-width") is { } w ? Zahl(w) : 1));
        }
        return (box[0], box[1], box[2], box[3], [.. teile]);
    }

    private static global::Android.Graphics.Color Farbwert(string farbe)
    {
        try { return global::Android.Graphics.Color.ParseColor(farbe); }
        catch (Java.Lang.IllegalArgumentException) { return global::Android.Graphics.Color.White; }
    }

    private static global::Android.Graphics.Path Kreis(float x, float y, float r)
    {
        var p = new global::Android.Graphics.Path();
        p.AddCircle(x, y, r, global::Android.Graphics.Path.Direction.Cw!);
        return p;
    }

    private static global::Android.Graphics.Path Eckig(float x, float y, float b, float h, float r)
    {
        var p = new global::Android.Graphics.Path();
        p.AddRoundRect(new global::Android.Graphics.RectF(x, y, x + b, y + h), r, r, global::Android.Graphics.Path.Direction.Cw!);
        return p;
    }

    /// <summary>Zeilenweise füllen. Frei wird eine Seite erst, wenn keiner ihrer Texte mehr gebraucht wird.</summary>
    private AtlasSeite Platz(int breite, int hoehe, out int x, out int y)
    {
        var seite = _seiten.Count > 0 ? _seiten[^1] : null;
        if (seite != null && seite.X + breite > Atlas)
        {
            seite.X = 0;
            seite.Y += seite.Zeile + Luecke;
            seite.Zeile = 0;
        }
        if (seite == null || seite.Y + hoehe > Atlas)
        {
            if (seite != null) SeiteVoll(seite);
            var bitmap = Bitmap.CreateBitmap(Atlas, Atlas, Bitmap.Config.Argb8888!)!;
            seite = new AtlasSeite(_naechstes++, bitmap);
            Anlegen(seite.Nummer, () => GLUtils.TexImage2D(GLES30.GlTexture2d, 0, bitmap, 0));
            _bilder[seite.Nummer].Text = true;
            _seiten.Add(seite);
        }
        (x, y) = (seite.X, seite.Y);
        seite.X += breite + Luecke;
        seite.Zeile = Math.Max(seite.Zeile, hoehe);
        return seite;
    }

    // Eine volle Seite ändert sich nicht mehr: Ihre Kopie im Arbeitsspeicher (4 MB) kann weg
    private void SeiteVoll(AtlasSeite seite)
    {
        AtlasHochladen();
        seite.Weg();
        if (seite.Lebend > 0) return;
        _seiten.Remove(seite);
        TexturWeg(seite.Nummer);
    }

    public int AtlasSeiten => _seiten.Count;

    // Gemessene Breiten. Ohne sie entstand je Text und Bild ein Paint in Java; räumte .NET die auf, wartete der nächste
    // Aufruf darauf (am S10+ 30–40 ms, alle paar Sekunden)
    private const int MaxBreiten = 4096;
    private readonly Dictionary<(string Text, float Px, Schnitt Schnitt), float> _breiten = [];
    private readonly global::Android.Graphics.Paint _messStift = new(PaintFlags.AntiAlias);

    public float TextBreite(string text, float groesse, Schnitt schnitt)
    {
        if (text.Length == 0) return 0;
        var px = Math.Clamp(groesse * _skala, 1, 512);
        lock (_breiten)
        {
            if (!_breiten.TryGetValue((text, px, schnitt), out var breite))
            {
                if (_breiten.Count >= MaxBreiten) _breiten.Clear();
                _messStift.TextSize = px;
                _messStift.SetTypeface(SchriftVon(schnitt));
                _breiten[(text, px, schnitt)] = breite = _messStift.MeasureText(text);
            }
            return breite * groesse / px;
        }
    }

    /// <summary>Von SpielAnsicht gesetzt: Bildschirmtastatur und Textabgleich laufen dort (UI-Thread).</summary>
    public Action<bool>? Tastatur;
    public Action<IReadOnlyList<ZugangsKnoten>>? Zugang;

    public void ZugangGeaendert(IReadOnlyList<ZugangsKnoten> knoten) => Zugang?.Invoke(knoten);
    public Action<TextStand>? Textstand;

    public void TastaturZeigen(bool an) => Tastatur?.Invoke(an);

    public Action<TastaturArt>? TastaturArt;
    public void TastaturArtSetzen(TastaturArt art) => TastaturArt?.Invoke(art);

    public void TextfeldStand(TextStand stand) => Textstand?.Invoke(stand);

    private global::Android.Content.ClipboardManager Ablage =>
        (global::Android.Content.ClipboardManager)context.GetSystemService(Context.ClipboardService)!;

    public string? ZwischenablageLesen()
    {
        var clip = Ablage.PrimaryClip;
        return clip is { ItemCount: > 0 } ? clip.GetItemAt(0)?.CoerceToText(context)?.ToString() : null;
    }

    public void ZwischenablageSetzen(string text) => Ablage.PrimaryClip = ClipData.NewPlainText("AstrieOS", text);

    public void BildFreigeben(Bild bild)
    {
        if (!_imAtlas.Remove(bild, out var seite)) { TexturWeg(bild.Nummer); return; }
        if (--seite.Lebend > 0) return;
        if (seite == _seiten[^1])
        {
            // Die Seite, die gerade gefüllt wird, bleibt und fängt leer von vorn an
            (seite.X, seite.Y, seite.Zeile) = (0, 0, 0);
            seite.Bild.EraseColor(0);
            (seite.NeuX0, seite.NeuY0, seite.NeuX1, seite.NeuY1) = (0, 0, Atlas, Atlas);
            return;
        }
        _seiten.Remove(seite);
        TexturWeg(seite.Nummer);
    }

    private void TexturWeg(int nummer)
    {
        if (!_bilder.Remove(nummer, out var t)) return;
        _eins[0] = t.Id;
        GLES30.GlDeleteTextures(1, _eins, 0);
    }

    private int Anlegen(int nummer, Action hochladen)
    {
        var t = _bilder[nummer] = new Textur(hochladen);
        Laden(t);
        return nummer;
    }

    private void Laden(Textur t)
    {
        GLES30.GlGenTextures(1, _eins, 0);
        t.Id = _eins[0];
        GLES30.GlBindTexture(GLES30.GlTexture2d, t.Id);
        t.Hochladen();
        GLES30.GlTexParameteri(GLES30.GlTexture2d, GLES30.GlTextureMinFilter, GLES30.GlLinear);
        GLES30.GlTexParameteri(GLES30.GlTexture2d, GLES30.GlTextureMagFilter, GLES30.GlLinear);
        GLES30.GlTexParameteri(GLES30.GlTexture2d, GLES30.GlTextureWrapS, GLES30.GlClampToEdge);
        GLES30.GlTexParameteri(GLES30.GlTexture2d, GLES30.GlTextureWrapT, GLES30.GlClampToEdge);
    }

    /// <summary>Anders als im Browser muss man Alpha hier selbst einrechnen.</summary>
    private static Action Pixel(int breite, int hoehe, ReadOnlySpan<byte> rgba)
    {
        var fertig = rgba.ToArray();
        for (var i = 0; i < fertig.Length; i += 4)
            for (var k = 0; k < 3; k++) fertig[i + k] = (byte)((fertig[i + k] * fertig[i + 3] + 127) / 255);
        return () =>
        {
            using var puffer = Puffer(fertig.Length);
            Kopieren(fertig, puffer);
            GLES30.GlTexImage2D(GLES30.GlTexture2d, 0, GLES30.GlRgba, breite, hoehe, 0, GLES30.GlRgba, GLES30.GlUnsignedByte, puffer);
        };
    }

    private static ByteBuffer Puffer(int bytes) => ByteBuffer.AllocateDirect(bytes)!.Order(ByteOrder.NativeOrder()!)!;

    private static unsafe void Kopieren(ReadOnlySpan<byte> von, ByteBuffer nach) =>
        von.CopyTo(new Span<byte>((void*)nach.GetDirectBufferAddress(), nach.Capacity()));

    // ------------------------------------------------------------------ Zeichnen

    public unsafe void Zeichnen(ReadOnlySpan<Sprite> sprites, ReadOnlySpan<Stapel> stapel, Farbe hintergrund, float breite, float hoehe)
    {
        AtlasHochladen();
        Gl.glViewport(0, 0, PixelBreite, PixelHoehe);
        var f = hintergrund.Wert;
        Gl.glClearColor((f & 255) / 255f, (f >> 8 & 255) / 255f, (f >> 16 & 255) / 255f, 1);
        Gl.glDisable(GLES30.GlScissorTest);
        Gl.glClear(GLES30.GlColorBufferBit);
        if (sprites.IsEmpty) return;
        var skala = PixelBreite / breite;
        Gl.glUniform2f(_uFlaeche, breite, hoehe);
        Gl.glUniform1f(_uSkala, skala);
        fixed (Sprite* daten = sprites) Gl.glBufferData(GLES30.GlArrayBuffer, (nint)sprites.Length * Sprite.Bytes, daten, GLES30.GlStreamDraw);
        var scheren = false;
        var start = 0;
        for (var nr = 0; nr < stapel.Length; nr++)
        {
            ref readonly var s = ref stapel[nr];
            if (s.AusBreite < 0) { if (scheren) Gl.glDisable(GLES30.GlScissorTest); scheren = false; }
            else
            {
                if (!scheren) Gl.glEnable(GLES30.GlScissorTest);
                scheren = true;
                int x = (int)MathF.Floor(s.AusX * skala), y = (int)MathF.Floor(s.AusY * skala);
                int r = (int)MathF.Ceiling((s.AusX + s.AusBreite) * skala), u = (int)MathF.Ceiling((s.AusY + s.AusHoehe) * skala);
                Gl.glScissor(x, PixelHoehe - u, Math.Max(0, r - x), Math.Max(0, u - y));
            }
            var (zahl, viele) = Zusammen(stapel[nr..], start, sprites.Length, breite, hoehe, skala);
            if (zahl > 0)
            {
                nr += zahl - 1;
                start += viele;
                continue;
            }
            Gl.glBindTexture(GLES30.GlTexture2d, _bilder.TryGetValue(s.Bild, out var t) ? t.Id : 0);
            // Viele große, dünne Kreise hintereinander (Anflugkreise): nur ihren Reif, sonst rechnet die Grafikkarte
            // für jeden die ganze leere Mitte
            for (int von = start, ende = start + s.Anzahl; von < ende;)
            {
                var bis = von;
                while (bis < ende && IstReif(sprites[bis], skala)) bis++;
                if (bis - von >= 6) { Malen(von, bis - von, true); von = bis; continue; }
                // Bis zum nächsten lohnenden Reif in einem Zug
                var reihe = 0;
                for (bis = Math.Max(bis, von + 1); bis < ende && reihe < 6; bis++) reihe = IstReif(sprites[bis], skala) ? reihe + 1 : 0;
                if (reihe >= 6) bis -= reihe;
                Malen(von, bis - von, false);
                von = bis;
            }
            start += s.Anzahl;
        }
    }

    private const int KleinerStapel = 64, LohntAb = 8;

    /// <summary>
    /// Kleine Stapel hintereinander, die sich höchstens <see cref="Faecher"/> Bilder teilen, in einem Zug zeichnen.
    /// Gibt zurück, wie viele Stapel und Sprites das waren (0 = lohnt nicht, normal zeichnen).
    /// </summary>
    private unsafe (int Zahl, int Sprites) Zusammen(ReadOnlySpan<Stapel> stapel, int start, int alle, float breite, float hoehe, float skala)
    {
        Span<int> bilder = stackalloc int[Faecher];
        int belegt = 0, zahl = 0, sprites = 0;
        ref readonly var erster = ref stapel[0];
        for (; zahl < stapel.Length; zahl++)
        {
            ref readonly var s = ref stapel[zahl];
            if (s.Anzahl > KleinerStapel || s.AusX != erster.AusX || s.AusY != erster.AusY || s.AusBreite != erster.AusBreite || s.AusHoehe != erster.AusHoehe) break;
            var fach = bilder[..belegt].IndexOf(s.Bild);
            if (fach < 0)
            {
                if (belegt == Faecher) break;
                bilder[fach = belegt++] = s.Bild;
            }
            if (_fach.Length < alle) Array.Resize(ref _fach, Math.Max(alle, 1024) * 2);
            _fach.AsSpan(start + sprites, s.Anzahl).Fill((byte)fach);
            sprites += s.Anzahl;
        }
        if (zahl < LohntAb) return (0, 0);
        for (var i = belegt - 1; i >= 0; i--) // Fach 0 zuletzt: Es bleibt das aktive für alle anderen
        {
            Gl.glActiveTexture(GLES30.GlTexture0 + i);
            Gl.glBindTexture(GLES30.GlTexture2d, _bilder.TryGetValue(bilder[i], out var t) ? t.Id : 0);
        }
        Gl.glUseProgram(_mehr);
        Gl.glUniform2f(_mFlaeche, breite, hoehe);
        Gl.glUniform1f(_mSkala, skala);
        Gl.glBindBuffer(GLES30.GlArrayBuffer, _fachPuffer);
        fixed (byte* f = &_fach[start]) Gl.glBufferData(GLES30.GlArrayBuffer, sprites, f, GLES30.GlStreamDraw);
        Gl.glEnableVertexAttribArray(5);
        Gl.glVertexAttribPointer(5, 1, GLES30.GlUnsignedByte, 0, 1, 0);
        Gl.glBindBuffer(GLES30.GlArrayBuffer, _puffernummer);
        Malen(start, sprites, false);
        Gl.glDisableVertexAttribArray(5);
        Gl.glUseProgram(_programm);
        return (zahl, sprites);
    }

    private const int ReifStuecke = 24;

    private static bool IstReif(in Sprite s, float skala) =>
        s.U0 < 0 && s.V0 == 0 && s.V1 > 0 && s.Breite == s.Hoehe && s.Breite * skala > 80 && s.U1 >= s.Breite * 0.499f && s.V1 < s.Breite * 0.1f;

    private void Malen(int start, int anzahl, bool reif)
    {
        var o = start * Sprite.Bytes;
        Gl.glVertexAttribPointer(0, 2, GLES30.GlFloat, 0, Sprite.Bytes, o);
        Gl.glVertexAttribPointer(1, 2, GLES30.GlFloat, 0, Sprite.Bytes, o + 8);
        Gl.glVertexAttribPointer(2, 1, GLES30.GlFloat, 0, Sprite.Bytes, o + 16);
        Gl.glVertexAttribPointer(3, 4, GLES30.GlFloat, 0, Sprite.Bytes, o + 20);
        Gl.glVertexAttribPointer(4, 4, GLES30.GlUnsignedByte, 1, Sprite.Bytes, o + 36);
        if (reif) Gl.glUniform1f(_uReif, ReifStuecke);
        Gl.glDrawArraysInstanced(GLES30.GlTriangleStrip, 0, reif ? 2 * ReifStuecke + 2 : 4, anzahl);
        if (reif) Gl.glUniform1f(_uReif, 0);
    }

    /// <summary>
    /// Was in jedem Bild viele Male gerufen wird, geht direkt an die Grafik-Bibliothek. Der Weg über die Java-Klasse
    /// GLES30 kostet je Aufruf ein Vielfaches davon.
    /// </summary>
    private static unsafe partial class Gl
    {
        private const string Lib = "libGLESv3.so";
        [DllImport(Lib)] public static extern void glViewport(int x, int y, int b, int h);
        [DllImport(Lib)] public static extern void glClearColor(float r, float g, float b, float a);
        [DllImport(Lib)] public static extern void glClear(int was);
        [DllImport(Lib)] public static extern void glEnable(int was);
        [DllImport(Lib)] public static extern void glDisable(int was);
        [DllImport(Lib)] public static extern void glScissor(int x, int y, int b, int h);
        [DllImport(Lib)] public static extern void glBindTexture(int ziel, int textur);
        [DllImport(Lib)] public static extern void glActiveTexture(int fach);
        [DllImport(Lib)] public static extern void glUseProgram(int programm);
        [DllImport(Lib)] public static extern void glPixelStorei(int was, int wert);
        [DllImport(Lib)] public static extern void glTexSubImage2D(int ziel, int stufe, int x, int y, int b, int h, int form, int art, void* daten);
        [DllImport(Lib)] public static extern void glBindBuffer(int ziel, int puffer);
        [DllImport(Lib)] public static extern void glEnableVertexAttribArray(int nummer);
        [DllImport(Lib)] public static extern void glDisableVertexAttribArray(int nummer);
        [DllImport(Lib)] public static extern void glUniform1f(int ort, float a);
        [DllImport(Lib)] public static extern void glUniform2f(int ort, float a, float b);
        [DllImport(Lib)] public static extern void glBufferData(int ziel, nint bytes, void* daten, int art);
        [DllImport(Lib)] public static extern void glVertexAttribPointer(int nummer, int anzahl, int art, byte normal, int schritt, nint ab);
        [DllImport(Lib)] public static extern void glDrawArraysInstanced(int art, int ab, int ecken, int anzahl);
    }

    public void MenueZeigen(Menue? menue, bool pause) => flaeche.MenueGeaendert?.Invoke(menue, pause);
}
