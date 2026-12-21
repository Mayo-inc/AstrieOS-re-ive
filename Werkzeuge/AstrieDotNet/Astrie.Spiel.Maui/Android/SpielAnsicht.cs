using System.Collections.Concurrent;
using System.Numerics;
using Android.Content;
using Android.Opengl;
using Android.Views;
using Javax.Microedition.Khronos.Egl;
using Javax.Microedition.Khronos.Opengles;

namespace AstrieOS.Spiele;

/// <summary>
/// Spielfläche für Android. Das Spiel läuft komplett auf dem Zeichen-Thread von GLSurfaceView: So ruckelt es nicht,
/// wenn MAUI auf dem UI-Thread etwas tut. Alles von außen kommt über eine Warteschlange dorthin.
/// Gegenstück im Web: Spielsteuerung in Mod_worker.js.
/// </summary>
public sealed class SpielAnsicht : GLSurfaceView, GLSurfaceView.IRenderer
{
    private const string Protokoll = "AstrieSpiel";

    private readonly SpielFlaeche _flaeche;
    private readonly ConcurrentQueue<Action> _auftraege = new();
    private readonly float _dichte;
    private readonly Messung? _messung;
    private GlPlattform? _plattform;
    private Spielschleife? _schleife;
    private bool _gehalten;     // nur auf dem Zeichen-Thread
    private bool _abgestuerzt;
    private bool _gemeldet;
    private long _takt;         // Zeitpunkt dieses Bildes im Raster des Bildschirms (Nanosekunden)
    private long _proBild = 16_666_667;

    public SpielAnsicht(Context context, SpielFlaeche flaeche) : base(context)
    {
        _flaeche = flaeche;
        _dichte = context.Resources!.DisplayMetrics!.Density;
        // Einschalten: adb shell setprop log.tag.AstrieSpiel DEBUG, dann App neu starten und adb logcat -s AstrieSpiel
        if (global::Android.Util.Log.IsLoggable(Protokoll, global::Android.Util.LogPriority.Debug)) _messung = new Messung(Protokoll);
        SetEGLContextClientVersion(3);
        PreserveEGLContextOnPause = true;
        SetRenderer(this);
        RenderMode = Rendermode.Continuously;
    }

    // ------------------------------------------------------------------ Vom UI-Thread

    public void Pause() => Auftrag(() => _schleife?.Pause());

    public void Zurueck() => Auftrag(() => _schleife?.ZurueckGedrueckt());

    public void MenueKnopf(int nummer) => Auftrag(() => _schleife?.MenueKnopf(nummer));

    public void Halten() => Auftrag(() =>
    {
        if (_gehalten) return;
        _gehalten = true;
        _schleife?.Pause();
    });

    public void Weiter() => Auftrag(() => _gehalten = false);

    public void NeuStarten() => Auftrag(() =>
    {
        _abgestuerzt = false;
        _schleife = null;
        Starten();
    });

    private void Auftrag(Action arbeit)
    {
        _auftraege.Enqueue(arbeit);
        RequestRender();
    }

    public override bool OnTouchEvent(MotionEvent? e)
    {
        if (e == null) return false;
        var i = e.ActionIndex;
        switch (e.ActionMasked)
        {
            case MotionEventActions.Down or MotionEventActions.PointerDown: Melden(e, i, Phase.Beginn); break;
            case MotionEventActions.Up or MotionEventActions.PointerUp or MotionEventActions.Cancel:
                if (e.ActionMasked != MotionEventActions.Cancel) Melden(e, i, Phase.Ende);
                else for (var n = 0; n < e.PointerCount; n++) Melden(e, n, Phase.Ende);
                break;
            case MotionEventActions.Move:
                for (var n = 0; n < e.PointerCount; n++) Melden(e, n, Phase.Gehalten);
                break;
        }
        return true;
    }

    private void Melden(MotionEvent e, int index, Phase phase)
    {
        var id = e.GetPointerId(index);
        var ort = new Vector2(e.GetX(index), e.GetY(index)) / _dichte;
        Auftrag(() => { if (!_gehalten) _schleife?.Spiel.Eingabe.FingerMelden(id, ort, phase); });
    }

    // ------------------------------------------------------------------ Auf dem Zeichen-Thread

    public void OnSurfaceCreated(IGL10? gl, Javax.Microedition.Khronos.Egl.EGLConfig? config) => Sicher(() =>
    {
        // Auch nach einem Grafikverlust: Dann legt der Zeichner alle Bilder neu an, das Spiel läuft weiter.
        if (_plattform == null) _plattform = new GlPlattform(Context!, _flaeche);
        _plattform.Aufbauen();
    });

    public void OnSurfaceChanged(IGL10? gl, int breite, int hoehe) => Sicher(() =>
    {
        var neu = _plattform!.Groesse(breite, hoehe, _dichte);
        if (_schleife == null) { Starten(); neu = false; }
        if (Display?.RefreshRate is > 20 and var hz) _proBild = (long)(1e9 / hz);
        if (_schleife != null && neu) _schleife.Groesse(breite / _dichte, hoehe / _dichte);
    });

    private void Starten()
    {
        var p = _plattform!;
        _schleife = new Spielschleife(_flaeche.Erzeugen(), p, p.PixelBreite / _dichte, p.PixelHoehe / _dichte);
    }

    public void OnDrawFrame(IGL10? gl) => Sicher(() =>
    {
        var start = Java.Lang.JavaSystem.NanoTime();
        var cpu = global::Android.OS.Debug.ThreadCpuTimeNanos();
        while (_auftraege.TryDequeue(out var arbeit)) arbeit();
        if (_schleife == null) return;
        var laeuft = !_gehalten && _schleife.Laeuft;
        if (laeuft) _schleife.Bild(Takt(start) / 1e6);
        else _schleife.Zeichnen();
        // Im Pause-Menü und bei Oberflächen in Ruhe muss nicht 60-mal pro Sekunde dasselbe gezeichnet werden.
        // Eine Eingabe oder ein Auftrag weckt die Ansicht wieder (RequestRender).
        var modus = laeuft && _schleife.BrauchtBild ? Rendermode.Continuously : Rendermode.WhenDirty;
        if (RenderMode != modus) RenderMode = modus;
        if (modus == Rendermode.WhenDirty) _messung?.Unterbrechen();
        if (laeuft && !_schleife.Spiel.MenueOffen) _messung?.Bild(start, global::Android.OS.Debug.ThreadCpuTimeNanos() - cpu);
        else _messung?.Unterbrechen();
        if (_gemeldet) return;
        _gemeldet = true;
        Post(() => Microsoft.Maui.ApplicationModel.Platform.CurrentActivity?.ReportFullyDrawn()); // „Fully drawn“ im Logcat
    });

    /// <summary>
    /// Wann dieses Bild beginnt, schwankt um ein paar Millisekunden, gezeigt wird es aber im festen Takt des Bildschirms.
    /// Auf ganze Takte gerundet bewegt sich alles gleichmäßig.
    /// </summary>
    private long Takt(long jetzt)
    {
        var bilder = Math.Max(1, (long)Math.Round((jetzt - _takt) / (double)_proBild));
        _takt += bilder * _proBild;
        if (Math.Abs(jetzt - _takt) > 2 * _proBild) _takt = jetzt;
        return _takt;
    }

    /// <summary>Ein Fehler im Spiel soll ein Menü zeigen und nicht die ganze App beenden.</summary>
    private void Sicher(Action arbeit)
    {
        if (_abgestuerzt)
        {
            // Nur noch Aufträge: „Neu starten“ ist einer davon
            while (_abgestuerzt && _auftraege.TryDequeue(out var a)) a();
            return;
        }
        try { arbeit(); }
        catch (Exception fehler)
        {
            _abgestuerzt = true;
            RenderMode = Rendermode.WhenDirty;
            global::Android.Util.Log.Error(Protokoll, fehler.ToString());
            _flaeche.Abgestuerzt?.Invoke(fehler);
        }
    }

    /// <summary>Alle 240 Bilder eine Zeile ins Logcat: FPS, längste Lücke und Prozessorzeit (ohne Warten auf den Bildschirm).</summary>
    private sealed class Messung(string protokoll)
    {
        private const int Anzahl = 240;
        private readonly double[] _abstand = new double[Anzahl], _rechnen = new double[Anzahl];
        private long _letzter;
        private int _n;

        public void Unterbrechen() => _letzter = 0;

        public void Bild(long start, long cpu)
        {
            if (_letzter != 0)
            {
                _abstand[_n] = (start - _letzter) / 1e6;
                _rechnen[_n++] = cpu / 1e6;
            }
            _letzter = start;
            if (_n < Anzahl) return;
            _n = 0;
            var (a, r) = ((double[])_abstand.Clone(), (double[])_rechnen.Clone());
            Array.Sort(a);
            Array.Sort(r);
            global::Android.Util.Log.Debug(protokoll, FormattableString.Invariant(
                $"fps={1000 * Anzahl / a.Sum():0.0} p95={a[Anzahl * 95 / 100]:0.0} max={a[^1]:0.0} rechnen={r[Anzahl / 2]:0.00} rechnen95={r[Anzahl * 95 / 100]:0.00} rechnenMax={r[^1]:0.0}"));
            _letzter = 0; // das Schreiben selbst nicht mitmessen
        }
    }
}
