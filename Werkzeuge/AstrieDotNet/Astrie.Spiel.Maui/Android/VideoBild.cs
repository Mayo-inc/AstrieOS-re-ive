using Android.Graphics;
using Android.Media;
using Android.Opengl;
using Surface = Android.Views.Surface;

namespace AstrieOS.Spiele;

/// <summary>
/// Ein Video als Bild der Engine (nur Android): MediaPlayer dekodiert in eine SurfaceTexture, die bei jedem neuen
/// Videobild in ein normales Bild kopiert wird. So zeichnet man es wie jedes andere Bild (abdunkeln, zuschneiden,
/// unter allem anderen) und die Shader der Engine bleiben gleich. Ohne Ton: Den spielt das Spiel selbst.
/// Alles außer den Meldungen von MediaPlayer läuft auf dem Zeichen-Thread.
/// Mit <see cref="Flaeche"/> gibt es statt eines Videos eine leere <see cref="Surface"/>, in die jemand anders zeichnet.
/// </summary>
public sealed class VideoBild : Java.Lang.Object, SurfaceTexture.IOnFrameAvailableListener
{
    private const string Vertex = """
#version 300 es
uniform mat4 st;
out vec2 uv;
void main() {
    vec2 e = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    uv = (st * vec4(e.x, 1.0 - e.y, 0.0, 1.0)).xy;   // Zeile 0 des Bildes = oben im Video, wie bei Fotos
    gl_Position = vec4(e * 2.0 - 1.0, 0.0, 1.0);
}
""";

    private const string Fragment = """
#version 300 es
#extension GL_OES_EGL_image_external_essl3 : require
precision mediump float;
uniform samplerExternalOES bild;
in vec2 uv;
out vec4 ergebnis;
void main() { ergebnis = vec4(texture(bild, uv).rgb, 1.0); }
""";

    private readonly GlPlattform _gl;
    private readonly MediaPlayer _spieler = null!; // null bei einer Fläche: dann nur Schleife, nie Abgleichen
    private SurfaceTexture? _flaeche;
    private Surface? _surface;
    private int _kontext = -1, _oes, _programm, _uSt, _vao, _fbo;
    private readonly float[] _matrix = new float[16];
    private volatile bool _bereit, _neu, _kaputt;
    private int _breite, _hoehe, _dauer;
    private bool _spielt;
    private float _tempo = 1;
    private long _letzterAbgleich;

    /// <summary>Das Videobild, sobald das erste Bild da ist; vorher null.</summary>
    public Bild? Bild { get; private set; }

    /// <summary>Ließ sich das Video nicht öffnen oder abspielen?</summary>
    public bool Kaputt => _kaputt;

    /// <summary>Länge in ms (0, solange es lädt).</summary>
    public int Dauer => _dauer;

    /// <summary>Video aus einer Datei. null = diese Plattform kann keine Videos (nicht OpenGL auf Android).</summary>
    /// <param name="groesste">Längste Seite des Bilds in Pixeln; größere Videos werden verkleinert kopiert.</param>
    /// <param name="ab">Mit <paramref name="lang"/>: Das Video steckt mitten in einer Datei.</param>
    /// <param name="wecken">Bei jedem neuen Videobild ein Bild der App anfordern (für Spiele, die nur bei Änderungen zeichnen).</param>
    public static VideoBild? Erstellen(IPlattform plattform, string datei, int groesste = 1280, bool wecken = false, long ab = 0, long lang = 0) =>
        plattform is GlPlattform gl ? new VideoBild(gl, datei, groesste, wecken, ab, lang) : null;

    /// <summary>Eine Fläche, in die etwas anderes zeichnet (ein WebView über ein VirtualDisplay). Jedes neue Bild weckt die App.</summary>
    public static VideoBild? Flaeche(IPlattform plattform, int breite, int hoehe) => plattform is GlPlattform gl ? new VideoBild(gl, breite, hoehe) : null;

    private VideoBild(GlPlattform gl, int breite, int hoehe)
    {
        (_gl, _groesste, _wecken) = (gl, Math.Max(breite, hoehe), true);
        (_breite, _hoehe, _bereit) = (breite, hoehe, true);
        GlAnlegen();
        _flaeche!.SetDefaultBufferSize(breite, hoehe);
    }

    /// <summary>Wohin gezeichnet wird, wenn es eine <see cref="Flaeche"/> ist.</summary>
    public Surface? Ziel => _surface;

    /// <summary>Wie viele Bilder schon kamen.</summary>
    public int Bilder => _bilder;
    private volatile int _bilder;

    private readonly int _groesste;
    private readonly bool _wecken;

    private VideoBild(GlPlattform gl, string datei, int groesste, bool wecken, long ab, long lang)
    {
        (_gl, _groesste, _wecken) = (gl, groesste, wecken);
        _spieler = new MediaPlayer();
        _spieler.Error += (_, e) =>
        {
            global::Android.Util.Log.Warn("AstrieSpiel", $"Video: Fehler {e.What}/{e.Extra}");
            _kaputt = true;
            e.Handled = true;
        };
        _spieler.Prepared += (_, _) =>
        {
            (_breite, _hoehe, _dauer) = (_spieler.VideoWidth, _spieler.VideoHeight, _spieler.Duration);
            _bereit = _breite > 0 && _hoehe > 0;
            if (!_bereit) _kaputt = true;
            if (_wecken) _gl.BildAnfordern(); // sonst fängt es erst an, wenn die App von selbst wieder zeichnet
        };
        try
        {
            if (lang > 0)
            {
                using var strom = new Java.IO.FileInputStream(datei);
                _spieler.SetDataSource(strom.FD!, ab, lang);
                strom.Close();
            }
            else _spieler.SetDataSource(datei);
            _spieler.SetVolume(0, 0);
            GlAnlegen();
            _spieler.PrepareAsync();
        }
        catch (Exception fehler)
        {
            global::Android.Util.Log.Warn("AstrieSpiel", $"Video: {fehler.Message}");
            _kaputt = true;
        }
    }

    public void OnFrameAvailable(SurfaceTexture? flaeche)
    {
        _neu = true;
        _bilder++;
        if (_wecken) _gl.BildAnfordern();
    }

    /// <summary>Programm, Textur und Surface anlegen (auch nach einem Grafikverlust neu).</summary>
    private void GlAnlegen()
    {
        _kontext = _gl.Kontext;
        (_probeFbo, _probeOffen) = (0, false);
        var eins = new int[1];
        GLES30.GlGenTextures(1, eins, 0);
        _oes = eins[0];
        GLES30.GlBindTexture(GLES11Ext.GlTextureExternalOes, _oes);
        GLES30.GlTexParameteri(GLES11Ext.GlTextureExternalOes, GLES30.GlTextureMinFilter, GLES30.GlLinear);
        GLES30.GlTexParameteri(GLES11Ext.GlTextureExternalOes, GLES30.GlTextureMagFilter, GLES30.GlLinear);
        GLES30.GlTexParameteri(GLES11Ext.GlTextureExternalOes, GLES30.GlTextureWrapS, GLES30.GlClampToEdge);
        GLES30.GlTexParameteri(GLES11Ext.GlTextureExternalOes, GLES30.GlTextureWrapT, GLES30.GlClampToEdge);
        if (_flaeche == null)
        {
            _flaeche = new SurfaceTexture(_oes);
            _flaeche.SetOnFrameAvailableListener(this);
            _surface = new Surface(_flaeche);
            _spieler?.SetSurface(_surface);
        }
        else
        {
            // Die alte Textur gehörte zum verlorenen Kontext
            try { _flaeche.DetachFromGLContext(); } catch (Java.Lang.Exception) { }
            _flaeche.AttachToGLContext(_oes);
            _neu = true;
        }
        _programm = GLES30.GlCreateProgram();
        GLES30.GlAttachShader(_programm, Shader(GLES30.GlVertexShader, Vertex));
        GLES30.GlAttachShader(_programm, Shader(GLES30.GlFragmentShader, Fragment));
        GLES30.GlLinkProgram(_programm);
        _uSt = GLES30.GlGetUniformLocation(_programm, "st");
        GLES30.GlGenVertexArrays(1, eins, 0);
        _vao = eins[0];
        GLES30.GlGenFramebuffers(1, eins, 0);
        _fbo = eins[0];
        if (Bild != null) FboVerbinden();
        _gl.ZustandZurueck();
    }

    private static int Shader(int art, string quelle)
    {
        var shader = GLES30.GlCreateShader(art);
        GLES30.GlShaderSource(shader, quelle);
        GLES30.GlCompileShader(shader);
        var ok = new int[1];
        GLES30.GlGetShaderiv(shader, GLES30.GlCompileStatus, ok, 0);
        return ok[0] != 0 ? shader : throw new InvalidOperationException($"Video-Shader: {GLES30.GlGetShaderInfoLog(shader)}");
    }

    private void FboVerbinden()
    {
        GLES30.GlBindFramebuffer(GLES30.GlFramebuffer, _fbo);
        GLES30.GlFramebufferTexture2D(GLES30.GlFramebuffer, GLES30.GlColorAttachment0, GLES30.GlTexture2d, _gl.TexturVon(Bild!), 0);
        GLES30.GlBindFramebuffer(GLES30.GlFramebuffer, 0);
    }

    /// <summary>
    /// Einmal pro Bild, vor dem Zeichnen: Das Video läuft an der Stelle <paramref name="ms"/> (negativ = noch nicht),
    /// mit diesem Tempo, oder steht (<paramref name="laeuft"/> = false). Weicht es zu weit ab, springt es hin.
    /// </summary>
    public void Abgleichen(double ms, bool laeuft, float tempo = 1)
    {
        if (_kaputt || _flaeche == null) return;
        if (_kontext != _gl.Kontext) GlAnlegen();
        if (!_bereit) return;
        try
        {
            var imVideo = ms >= 0 && ms < _dauer - 30;
            var jetzt = Java.Lang.JavaSystem.NanoTime();
            if (laeuft && imVideo)
            {
                if (!_spielt)
                {
                    Springen(ms);
                    _spieler.Start();
                    _spielt = true;
                    _tempo = 0; // gleich unten setzen
                    _letzterAbgleich = jetzt;
                }
                if (Math.Abs(_tempo - tempo) > 0.001f)
                {
                    _tempo = tempo;
                    _spieler.PlaybackParams = new PlaybackParams().SetSpeed(tempo)!;
                }
                if (jetzt - _letzterAbgleich > 500_000_000)
                {
                    _letzterAbgleich = jetzt;
                    if (Math.Abs(_spieler.CurrentPosition - ms) > 160 * Math.Max(1, tempo)) Springen(ms + 40 * tempo);
                }
            }
            else
            {
                if (_spielt) { _spieler.Pause(); _spielt = false; }
                // Stehen geblieben (Pause, Spulen): das passende Bild zeigen
                if (ms >= 0 && jetzt - _letzterAbgleich > 200_000_000)
                {
                    _letzterAbgleich = jetzt;
                    var ziel = Math.Min(ms, Math.Max(0, _dauer - 30));
                    if (Math.Abs(_spieler.CurrentPosition - ziel) > 60) Springen(ziel);
                }
            }
        }
        catch (Java.Lang.IllegalStateException) { _kaputt = true; return; }
        if (_neu) Kopieren();
    }

    /// <summary>Statt <see cref="Abgleichen"/>: einmal pro Bild, das Video läuft in Schleife oder steht (Hintergründe).</summary>
    public void Schleife(bool laeuft)
    {
        if (_kaputt || _flaeche == null) return;
        if (_kontext != _gl.Kontext) GlAnlegen();
        if (!_bereit) return;
        if (_spieler != null) try
        {
            if (laeuft && !_spielt) { _spieler.Looping = true; _spieler.Start(); }
            else if (!laeuft && _spielt) _spieler.Pause();
            _spielt = laeuft;
        }
        catch (Java.Lang.IllegalStateException) { _kaputt = true; return; }
        if (_neu) Kopieren();
    }

    /// <summary>Anhalten, ohne zu zeichnen (die App geht in den Hintergrund). <see cref="Schleife"/> lässt es weiterlaufen.</summary>
    public void Halten()
    {
        if (!_spielt || _kaputt || _spieler == null) return;
        try { _spieler.Pause(); } catch (Java.Lang.IllegalStateException) { }
        _spielt = false;
    }

    // ------------------------------------------------------------------ Farbprobe

    private const int ProbeSeite = 32;
    private int _probeFbo, _probeBild, _probePuffer;
    private bool _probeOffen;

    /// <summary>
    /// Das Videobild von eben, auf 32 × 32 Punkte verkleinert (ARGB); null, wenn es noch unterwegs ist. Jeder Aufruf holt die
    /// Probe vom letzten und gibt die nächste in Auftrag: So wartet nie jemand auf die Grafikkarte.
    /// </summary>
    public int[]? Farbprobe()
    {
        if (_kaputt || _flaeche == null || Bild == null || _kontext != _gl.Kontext) return null;
        const int bytes = ProbeSeite * ProbeSeite * 4;
        if (_probeFbo == 0)
        {
            var eins = new int[1];
            GLES30.GlGenTextures(1, eins, 0);
            _probeBild = eins[0];
            GLES30.GlBindTexture(GLES30.GlTexture2d, _probeBild);
            GLES30.GlTexStorage2D(GLES30.GlTexture2d, 1, GLES30.GlRgba8, ProbeSeite, ProbeSeite);
            GLES30.GlGenFramebuffers(1, eins, 0);
            _probeFbo = eins[0];
            GLES30.GlBindFramebuffer(GLES30.GlFramebuffer, _probeFbo);
            GLES30.GlFramebufferTexture2D(GLES30.GlFramebuffer, GLES30.GlColorAttachment0, GLES30.GlTexture2d, _probeBild, 0);
            GLES30.GlGenBuffers(1, eins, 0);
            _probePuffer = eins[0];
            GLES30.GlBindBuffer(GLES30.GlPixelPackBuffer, _probePuffer);
            GLES30.GlBufferData(GLES30.GlPixelPackBuffer, bytes, null, GLES30.GlStreamRead);
        }
        int[]? aus = null;
        GLES30.GlBindBuffer(GLES30.GlPixelPackBuffer, _probePuffer);
        if (_probeOffen && GLES30.GlMapBufferRange(GLES30.GlPixelPackBuffer, 0, bytes, GLES30.GlMapReadBit) is Java.Nio.ByteBuffer puffer)
        {
            var roh = new byte[bytes];
            puffer.Get(roh);
            GLES30.GlUnmapBuffer(GLES30.GlPixelPackBuffer);
            aus = new int[ProbeSeite * ProbeSeite];
            for (var i = 0; i < aus.Length; i++) aus[i] = 255 << 24 | roh[i * 4] << 16 | roh[i * 4 + 1] << 8 | roh[i * 4 + 2];
        }
        Malen(_probeFbo, ProbeSeite, ProbeSeite);
        GLES30.GlBindFramebuffer(GLES30.GlFramebuffer, _probeFbo);
        GLES30.GlReadPixels(0, 0, ProbeSeite, ProbeSeite, GLES30.GlRgba, GLES30.GlUnsignedByte, 0);
        GLES30.GlBindBuffer(GLES30.GlPixelPackBuffer, 0);
        _probeOffen = true;
        _gl.ZustandZurueck();
        return aus;
    }

    private void Springen(double ms) => _spieler.SeekTo((long)Math.Max(0, ms), MediaPlayerSeekMode.Closest);

    /// <summary>Das neueste Videobild in das Bild der Engine malen.</summary>
    private void Kopieren()
    {
        _neu = false;
        if (Bild == null)
        {
            // Große Videos verkleinert kopieren: In osu! sieht man hinter den Kreisen nicht mehr als 1280 Pixel
            var s = Math.Min(1, (float)_groesste / Math.Max(_breite, _hoehe));
            Bild = _gl.LeeresBild((int)(_breite * s), (int)(_hoehe * s));
            FboVerbinden();
        }
        _flaeche!.UpdateTexImage();
        _flaeche.GetTransformMatrix(_matrix);
        Malen(_fbo, (int)Bild.Breite, (int)Bild.Hoehe);
        _gl.ZustandZurueck();
    }

    private void Malen(int ziel, int breite, int hoehe)
    {
        GLES30.GlBindFramebuffer(GLES30.GlFramebuffer, ziel);
        GLES30.GlViewport(0, 0, breite, hoehe);
        GLES30.GlDisable(GLES30.GlBlend);
        GLES30.GlDisable(GLES30.GlScissorTest);
        GLES30.GlUseProgram(_programm);
        GLES30.GlBindVertexArray(_vao);
        GLES30.GlActiveTexture(GLES30.GlTexture0);
        GLES30.GlBindTexture(GLES11Ext.GlTextureExternalOes, _oes);
        GLES30.GlUniformMatrix4fv(_uSt, 1, false, _matrix, 0);
        GLES30.GlDrawArrays(GLES30.GlTriangleStrip, 0, 4);
        GLES30.GlBindVertexArray(0);
    }

    /// <summary>Alles freigeben (Zeichen-Thread). Danach nicht mehr benutzen.</summary>
    public void Freigeben()
    {
        try { _spieler?.Stop(); } catch (Java.Lang.IllegalStateException) { }
        _spieler?.Release();
        _surface?.Release();
        _flaeche?.Release();
        (_surface, _flaeche) = (null, null);
        if (_kontext == _gl.Kontext)
        {
            GLES30.GlDeleteTextures(1, [_oes], 0);
            GLES30.GlDeleteFramebuffers(1, [_fbo], 0);
            GLES30.GlDeleteVertexArrays(1, [_vao], 0);
            GLES30.GlDeleteProgram(_programm);
            if (_probeFbo != 0)
            {
                GLES30.GlDeleteFramebuffers(1, [_probeFbo], 0);
                GLES30.GlDeleteTextures(1, [_probeBild], 0);
                GLES30.GlDeleteBuffers(1, [_probePuffer], 0);
            }
        }
        if (Bild != null) _gl.BildFreigeben(Bild);
        Bild = null;
        _kaputt = true;
    }
}
