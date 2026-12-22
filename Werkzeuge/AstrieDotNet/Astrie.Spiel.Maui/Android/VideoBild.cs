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
    private readonly MediaPlayer _spieler = new();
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
    public static VideoBild? Erstellen(IPlattform plattform, string datei) =>
        plattform is GlPlattform gl ? new VideoBild(gl, datei) : null;

    private VideoBild(GlPlattform gl, string datei)
    {
        _gl = gl;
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
        };
        try
        {
            _spieler.SetDataSource(datei);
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

    public void OnFrameAvailable(SurfaceTexture? flaeche) => _neu = true;

    /// <summary>Programm, Textur und Surface anlegen (auch nach einem Grafikverlust neu).</summary>
    private void GlAnlegen()
    {
        _kontext = _gl.Kontext;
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
            _spieler.SetSurface(_surface);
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

    private void Springen(double ms) => _spieler.SeekTo((long)Math.Max(0, ms), MediaPlayerSeekMode.Closest);

    /// <summary>Das neueste Videobild in das Bild der Engine malen.</summary>
    private void Kopieren()
    {
        _neu = false;
        if (Bild == null)
        {
            // Große Videos verkleinert kopieren: Mehr als 1280 Pixel sieht man hinter den Kreisen nicht
            var s = Math.Min(1, 1280f / Math.Max(_breite, _hoehe));
            Bild = _gl.LeeresBild((int)(_breite * s), (int)(_hoehe * s));
            FboVerbinden();
        }
        _flaeche!.UpdateTexImage();
        _flaeche.GetTransformMatrix(_matrix);
        GLES30.GlBindFramebuffer(GLES30.GlFramebuffer, _fbo);
        GLES30.GlViewport(0, 0, (int)Bild.Breite, (int)Bild.Hoehe);
        GLES30.GlDisable(GLES30.GlBlend);
        GLES30.GlDisable(GLES30.GlScissorTest);
        GLES30.GlUseProgram(_programm);
        GLES30.GlBindVertexArray(_vao);
        GLES30.GlActiveTexture(GLES30.GlTexture0);
        GLES30.GlBindTexture(GLES11Ext.GlTextureExternalOes, _oes);
        GLES30.GlUniformMatrix4fv(_uSt, 1, false, _matrix, 0);
        GLES30.GlDrawArrays(GLES30.GlTriangleStrip, 0, 4);
        GLES30.GlBindVertexArray(0);
        _gl.ZustandZurueck();
    }

    /// <summary>Alles freigeben (Zeichen-Thread). Danach nicht mehr benutzen.</summary>
    public void Freigeben()
    {
        try { _spieler.Stop(); } catch (Java.Lang.IllegalStateException) { }
        _spieler.Release();
        _surface?.Release();
        _flaeche?.Release();
        (_surface, _flaeche) = (null, null);
        if (_kontext == _gl.Kontext)
        {
            GLES30.GlDeleteTextures(1, [_oes], 0);
            GLES30.GlDeleteFramebuffers(1, [_fbo], 0);
            GLES30.GlDeleteVertexArrays(1, [_vao], 0);
            GLES30.GlDeleteProgram(_programm);
        }
        if (Bild != null) _gl.BildFreigeben(Bild);
        Bild = null;
        _kaputt = true;
    }
}
