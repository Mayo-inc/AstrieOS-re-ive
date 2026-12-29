using System.Collections.Concurrent;
using System.Numerics;
using Android.Content;
using Android.Opengl;
using Android.Text;
using Android.Views;
using Android.Views.InputMethods;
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
        Focusable = true;
        FocusableInTouchMode = true;
        _wecker = new Java.Lang.Runnable(RequestRender);
        _zugang = new ZugangsHelfer(this, _dichte) { Gefragt = ZugangAnfragen };
        AndroidX.Core.View.ViewCompat.SetAccessibilityDelegate(this, _zugang);
        SetEGLContextClientVersion(3);
        PreserveEGLContextOnPause = true;
        SetRenderer(this);
        RenderMode = Rendermode.Continuously;
        // Erst nach SetRenderer: ZugangAnfragen ruft RequestRender
        var dienste = (global::Android.Views.Accessibility.AccessibilityManager)context.GetSystemService(Context.AccessibilityService)!;
        if (dienste.IsEnabled) ZugangAnfragen();
    }

    // ------------------------------------------------------------------ Bildrate

    /// <summary>
    /// Bilder pro Sekunde für alle Ansichten: 0 = im Takt des Bildschirms (ruhig, spart Akku), größer 0 = höchstens so
    /// viele, kleiner 0 = ohne Grenze. Ohne den Bildschirmtakt wartet kein fertiges Bild in der Schlange: Gezeigt wird
    /// immer das neueste, Eingaben sind dadurch früher zu sehen. Mehr Bilder, als der Bildschirm kann, sieht man nicht.
    /// </summary>
    public static int BildGrenze { get; set; }

    private int _grenzeAn;       // was für die jetzige Oberfläche gilt (eine neue beginnt im Bildschirmtakt)
    private long _naechstesBild; // Nanosekunden
    private double _letzteZeit;

    /// <summary>Zu Beginn eines Bildes: Grenze anwenden. Gewartet wird vor dem Lesen der Eingaben, nicht danach.</summary>
    private void BildrateHalten()
    {
        var grenze = BildGrenze;
        if (grenze != 0 && _grenzeAn == 0) EGL14.EglSwapInterval(EGL14.EglGetCurrentDisplay(), 0);
        else if (grenze == 0 && _grenzeAn != 0)
        {
            // Zurück zum Takt: Am S10+ (Android 12) wirkt das auf derselben Oberfläche nicht, sie lief mit über 100 Bildern
            // weiter. Eine neue Oberfläche beginnt im Takt; der Kontext mit allen Bildern bleibt (PreserveEGLContextOnPause).
            EGL14.EglSwapInterval(EGL14.EglGetCurrentDisplay(), 1);
            Post(() =>
            {
                if (!IsAttachedToWindow || WindowVisibility != ViewStates.Visible) return;
                OnPause();
                OnResume();
            });
        }
        _grenzeAn = grenze;
        if (grenze <= 0) return;
        var dauer = 1_000_000_000L / grenze;
        while (true)
        {
            var rest = _naechstesBild - Java.Lang.JavaSystem.NanoTime();
            if (rest <= 0) break;
            // Schlafen dauert gern etwas länger als gewünscht: das letzte Stück aktiv warten
            if (rest > 400_000) Java.Util.Concurrent.Locks.LockSupport.ParkNanos(rest - 300_000);
            else Java.Lang.Thread.Yield();
        }
        _naechstesBild = Math.Max(_naechstesBild + dauer, Java.Lang.JavaSystem.NanoTime());
    }

    // ------------------------------------------------------------------ Vom UI-Thread

    public void Pause() => Auftrag(() => _schleife?.Pause());

    public void Zurueck() => Auftrag(() => _schleife?.ZurueckGedrueckt());

    public void MenueKnopf(int nummer) => Auftrag(() => _schleife?.MenueKnopf(nummer));

    public void Halten()
    {
        Auftrag(() =>
        {
            if (_gehalten) return;
            _gehalten = true;
            _schleife?.Pause();
        });
        GrafikverlustProben();
    }

    /// <summary>
    /// Zum Testen, ob nach einem Grafikverlust alles wiederkommt (sonst sehr selten): adb shell setprop log.tag.AstrieGrafikweg DEBUG,
    /// dann verliert die App sie bei jedem Verlassen.
    /// </summary>
    private void GrafikverlustProben()
    {
        if (!global::Android.Util.Log.IsLoggable("AstrieGrafikweg", global::Android.Util.LogPriority.Debug)) return;
        PostDelayed(() =>
        {
            PreserveEGLContextOnPause = false;
            OnPause();
            PreserveEGLContextOnPause = true;
            OnResume();
        }, 300);
    }

    public void Weiter() => Auftrag(() => _gehalten = false);

    public void NeuStarten() => Auftrag(() =>
    {
        _abgestuerzt = false;
        _schleife = null;
        Starten();
    });

    /// <summary>Von einem beliebigen Thread: läuft vor dem nächsten Bild auf dem Zeichen-Thread, danach zeichnet es neu.</summary>
    public void Auftrag(Action<Spiel> arbeit) => Auftrag(() =>
    {
        if (_schleife == null) return;
        arbeit(_schleife.Spiel);
        _schleife.Neuzeichnen();
    });

    /// <summary>
    /// Wie <see cref="Auftrag(Action{Spiel})"/>, läuft aber auch, solange die App im Hintergrund ist und nichts zeichnet
    /// (etwa Musik). Dort gibt es keinen GL-Kontext: Die Arbeit darf keine Bilder anlegen.
    /// </summary>
    public void AuftragAuchHinten(Action<Spiel> arbeit) => QueueEvent(() =>
    {
        if (_schleife == null || _abgestuerzt) { Auftrag(arbeit); return; }
        Sicher(() =>
        {
            arbeit(_schleife.Spiel);
            _schleife.Neuzeichnen();
        });
        RequestRender();
    });

    private void Auftrag(Action arbeit)
    {
        _auftraege.Enqueue(arbeit);
        RequestRender();
    }

    public override bool OnTouchEvent(MotionEvent? e)
    {
        if (e == null) return false;
        // Android sammelt Bewegungen sonst bis zum nächsten Bildschirmtakt
        if (BildGrenze != 0 && e.ActionMasked == MotionEventActions.Down) RequestUnbufferedDispatch(e);
        var i = e.ActionIndex;
        switch (e.ActionMasked)
        {
            case MotionEventActions.Down or MotionEventActions.PointerDown: Melden(e, i, Phase.Beginn); break;
            case MotionEventActions.Up or MotionEventActions.PointerUp or MotionEventActions.Cancel:
                if (e.ActionMasked != MotionEventActions.Cancel) Melden(e, i, Phase.Ende);
                else for (var n = 0; n < e.PointerCount; n++)
                {
                    var id = e.GetPointerId(n);
                    Auftrag(() => _schleife?.Spiel.Eingabe.FingerAbbrechen(id));
                }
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

    // ------------------------------------------------------------------ Tasten und Bildschirmtastatur (UI-Thread)

    private static readonly Dictionary<Keycode, string> Codes = TastenCodes();
    private readonly SpannableStringBuilder _editierbar = new();
    private readonly Java.Lang.Runnable _wecker;
    private readonly ZugangsHelfer _zugang;
    private bool _zugangAn; // UI-Thread

    /// <summary>Ein Vorleseprogramm fragt: ab jetzt sammelt die Engine die Liste nach jedem Bild.</summary>
    private void ZugangAnfragen()
    {
        if (_zugangAn) return;
        _zugangAn = true;
        Auftrag(() => { if (_schleife != null) _schleife.ZugangGewuenscht = true; });
    }

    internal void ZugangAusfuehren(int id, ZugangsAktion aktion) => Auftrag(() => _schleife?.ZugangAusfuehren(id, aktion));

    protected override bool DispatchHoverEvent(MotionEvent? e) => (e != null && _zugang.DispatchHoverEvent(e)) || base.DispatchHoverEvent(e);

    protected override void OnFocusChanged(bool fokus, FocusSearchDirection richtung, global::Android.Graphics.Rect? vorher)
    {
        base.OnFocusChanged(fokus, richtung, vorher);
        _zugang.OnFocusChanged(fokus, (int)richtung, vorher);
    }
    private bool _tastaturAn;
    private int _imeVersion, _verarbeitet; // _verarbeitet nur auf dem Zeichen-Thread

    private InputMethodManager Ime => (InputMethodManager)Context!.GetSystemService(Context.InputMethodService)!;

    /// <summary>Tasten heißen wie im Web (KeyboardEvent.code), damit Spiele überall dieselben Namen sehen.</summary>
    private static Dictionary<Keycode, string> TastenCodes()
    {
        var d = new Dictionary<Keycode, string>
        {
            [Keycode.Space] = "Space", [Keycode.Enter] = "Enter", [Keycode.NumpadEnter] = "NumpadEnter", [Keycode.Del] = "Backspace",
            [Keycode.ForwardDel] = "Delete", [Keycode.Tab] = "Tab", [Keycode.Escape] = "Escape",
            [Keycode.DpadLeft] = "ArrowLeft", [Keycode.DpadRight] = "ArrowRight", [Keycode.DpadUp] = "ArrowUp", [Keycode.DpadDown] = "ArrowDown",
            [Keycode.MoveHome] = "Home", [Keycode.MoveEnd] = "End", [Keycode.PageUp] = "PageUp", [Keycode.PageDown] = "PageDown",
            [Keycode.ShiftLeft] = "ShiftLeft", [Keycode.ShiftRight] = "ShiftRight", [Keycode.CtrlLeft] = "ControlLeft", [Keycode.CtrlRight] = "ControlRight",
            [Keycode.AltLeft] = "AltLeft", [Keycode.AltRight] = "AltRight", [Keycode.MetaLeft] = "MetaLeft", [Keycode.MetaRight] = "MetaRight"
        };
        for (var c = 'A'; c <= 'Z'; c++) d[Keycode.A + (c - 'A')] = $"Key{c}";
        for (var n = 0; n <= 9; n++) d[Keycode.Num0 + n] = $"Digit{n}";
        return d;
    }

    public override bool OnKeyDown(Keycode code, KeyEvent? e) => Taste(code, e, true) || base.OnKeyDown(code, e);

    public override bool OnKeyUp(Keycode code, KeyEvent? e) => Taste(code, e, false) || base.OnKeyUp(code, e);

    private bool Taste(Keycode code, KeyEvent? e, bool runter)
    {
        if (e == null) return false;
        // Getippte Zeichen kommen zusätzlich als Text, außer mit Strg (dann ist es ein Kürzel wie Strg+C)
        var zeichen = runter && !e.IsCtrlPressed && e.UnicodeChar is var u and >= 32 ? char.ConvertFromUtf32(u) : null;
        // Tasten ohne eigenen Namen (', ä, ß …) kommen nur als Zeichen
        if (!Codes.TryGetValue(code, out var name) && zeichen == null) return false;
        Auftrag(() =>
        {
            if (_schleife == null) return;
            if (name != null) _schleife.Spiel.Eingabe.TasteMelden(name, runter);
            if (zeichen != null) _schleife.Spiel.Eingabe.TextMelden(new TextAenderung(TextArt.Einfuegen, zeichen));
        });
        return true;
    }

    public override bool OnCheckIsTextEditor() => _tastaturAn;

    public override IInputConnection? OnCreateInputConnection(EditorInfo? info)
    {
        if (info == null || !_tastaturAn) return null;
        info.InputType = _tastaturArt switch
        {
            TastaturArt.Passwort => InputTypes.ClassText | InputTypes.TextVariationPassword | InputTypes.TextFlagNoSuggestions,
            // Sichtbares Passwort: Nur so lässt Gboard Großschreiben, Wortvorschläge und Wischen wirklich sein
            TastaturArt.Code => InputTypes.ClassText | InputTypes.TextVariationVisiblePassword | InputTypes.TextFlagMultiLine | InputTypes.TextFlagNoSuggestions,
            _ => InputTypes.ClassText | InputTypes.TextFlagAutoCorrect
        };
        info.ImeOptions = ImeFlags.NoExtractUi | ImeFlags.NoFullscreen | (_tastaturArt == TastaturArt.Code ? ImeFlags.NoEnterAction | (ImeFlags)ImeAction.None : (ImeFlags)ImeAction.Done);
        info.InitialSelStart = Selection.GetSelectionStart(_editierbar);
        info.InitialSelEnd = Selection.GetSelectionEnd(_editierbar);
        return new Verbindung(this);
    }

    private TastaturArt _tastaturArt;
    private int _imeAusschnitt; // zu welchem Ausschnitt des Texts die Kopie der Tastatur gehört

    private void TastaturUmschalten(bool an)
    {
        _tastaturAn = an;
        if (an)
        {
            RequestFocus();
            Ime.RestartInput(this);
            Ime.ShowSoftInput(this, ShowFlags.Implicit);
        }
        else
        {
            Ime.HideSoftInputFromWindow(WindowToken, HideSoftInputFlags.None);
            Ime.RestartInput(this);
        }
    }

    /// <summary>Die Tastatur hat ihre Kopie geändert: ganzen Stand an die Engine.</summary>
    private void TastaturGeaendert()
    {
        var version = ++_imeVersion;
        var text = _editierbar.ToString();
        var (a, b) = (Selection.GetSelectionStart(_editierbar), Selection.GetSelectionEnd(_editierbar));
        var (k0, k1) = (BaseInputConnection.GetComposingSpanStart(_editierbar), BaseInputConnection.GetComposingSpanEnd(_editierbar));
        var ausschnitt = _imeAusschnitt;
        Auftrag(() =>
        {
            _verarbeitet = version;
            _schleife?.Spiel.Eingabe.TextMelden(new TextAenderung(TextArt.Alles, text, Math.Max(0, a), Math.Max(0, b), k0, k1, ausschnitt));
        });
    }

    /// <summary>Die Engine hat den Text geändert (Tippen auf eine Stelle, Einfügen, Hardware-Taste): Kopie der Tastatur nachziehen.</summary>
    private void StandUebernehmen(int version, TextStand stand)
    {
        if (version != _imeVersion) return; // die Tastatur ist schon weiter, ihr nächster Stand kommt gleich
        var (text, a, b, k0, k1, ausschnitt) = stand;
        _imeAusschnitt = ausschnitt;
        var textAnders = _editierbar.ToString() != text;
        if (textAnders) _editierbar.Replace(0, _editierbar.Length(), text);
        if (!textAnders && Selection.GetSelectionStart(_editierbar) == a && Selection.GetSelectionEnd(_editierbar) == b &&
            BaseInputConnection.GetComposingSpanStart(_editierbar) == k0) return;
        Selection.SetSelection(_editierbar, Math.Clamp(a, 0, text.Length), Math.Clamp(b, 0, text.Length));
        if (k0 < 0) BaseInputConnection.RemoveComposingSpans(_editierbar);
        // Nur melden, nicht neu starten: Ein Neustart bricht ab, was die Tastatur gerade tut (etwa gehaltenes Löschen)
        if (_tastaturAn) Ime.UpdateSelection(this, a, b, k0, k1);
    }

    /// <summary>
    /// Löschtaste der Bildschirmtastatur (auch gehalten, dann kommt sie wiederholt): direkt in unserer Kopie löschen,
    /// wie es ein Android-Textfeld tut, und den neuen Stand melden.
    /// </summary>
    private void Loeschen(bool rueckwaerts)
    {
        var (a, b) = (Selection.GetSelectionStart(_editierbar), Selection.GetSelectionEnd(_editierbar));
        if (a < 0) return;
        if (a > b) (a, b) = (b, a);
        if (a == b)
        {
            if (rueckwaerts && a > 0) a -= a >= 2 && char.IsLowSurrogate(_editierbar.CharAt(a - 1)) && char.IsHighSurrogate(_editierbar.CharAt(a - 2)) ? 2 : 1;
            else if (!rueckwaerts && b < _editierbar.Length()) b += b + 1 < _editierbar.Length() && char.IsHighSurrogate(_editierbar.CharAt(b)) ? 2 : 1;
            else return;
        }
        _editierbar.Delete(a, b);
        Selection.SetSelection(_editierbar, a);
        TastaturGeaendert();
        Ime.UpdateSelection(this, a, a, BaseInputConnection.GetComposingSpanStart(_editierbar), BaseInputConnection.GetComposingSpanEnd(_editierbar));
    }

    /// <summary>
    /// Verbindung zur Bildschirmtastatur. BaseInputConnection macht alle Arbeit (Komponieren, Löschen, Auswahl) auf
    /// unserer Kopie, danach geht der ganze Stand an die Engine.
    /// </summary>
    private sealed class Verbindung(SpielAnsicht ansicht) : BaseInputConnection(ansicht, true)
    {
        public override IEditable? Editable => ansicht._editierbar;

        private bool Danach(bool ok)
        {
            ansicht.TastaturGeaendert();
            return ok;
        }

        public override bool CommitText(Java.Lang.ICharSequence? text, int pos) => Danach(base.CommitText(text, pos));
        public override bool SetComposingText(Java.Lang.ICharSequence? text, int pos) => Danach(base.SetComposingText(text, pos));
        public override bool SetComposingRegion(int start, int end) => Danach(base.SetComposingRegion(start, end));
        public override bool FinishComposingText() => Danach(base.FinishComposingText());
        public override bool DeleteSurroundingText(int vor, int nach) => Danach(base.DeleteSurroundingText(vor, nach));
        public override bool DeleteSurroundingTextInCodePoints(int vor, int nach) => Danach(base.DeleteSurroundingTextInCodePoints(vor, nach));
        public override bool SetSelection(int start, int end) => Danach(base.SetSelection(start, end));

        public override bool SendKeyEvent(KeyEvent? e)
        {
            if (e?.KeyCode is not (Keycode.Del or Keycode.ForwardDel)) return base.SendKeyEvent(e);
            if (e.Action == KeyEventActions.Down) ansicht.Loeschen(e.KeyCode == Keycode.Del);
            return true;
        }

        public override bool PerformEditorAction(ImeAction aktion)
        {
            ansicht.Auftrag(() =>
            {
                ansicht._schleife?.Spiel.Eingabe.TasteMelden("Enter", true);
                ansicht._schleife?.Spiel.Eingabe.TasteMelden("Enter", false);
            });
            return true;
        }
    }

    // ------------------------------------------------------------------ Auf dem Zeichen-Thread

    public void OnSurfaceCreated(IGL10? gl, Javax.Microedition.Khronos.Egl.EGLConfig? config) => Sicher(() =>
    {
        // Vorrang wie Androids eigener Zeichen-Thread, sonst landet er gern auf den langsamen Kernen
        global::Android.OS.Process.SetThreadPriority(global::Android.OS.ThreadPriority.Display);
        // Auch nach einem Grafikverlust: Dann legt der Zeichner alle Bilder neu an, das Spiel läuft weiter.
        if (_plattform == null)
        {
            _plattform = new GlPlattform(Context!, _flaeche);
            _plattform.Tastatur = an => Post(() => TastaturUmschalten(an));
            _plattform.TastaturArt = art => Post(() => _tastaturArt = art);
            _plattform.Zugang = knoten => Post(() => _zugang.Setzen(knoten));
            _plattform.Textstand = stand =>
            {
                var version = _verarbeitet; // auf dem Zeichen-Thread gelesen: so weit kennt die Engine die Tastatur
                Post(() => StandUebernehmen(version, stand));
            };
        }
        _plattform.Aufbauen();
        _schleife?.GrafikNeu();
        Startzeit("Grafik bereit");
    });

    private bool _erstesBild;

    /// <summary>Für den Start: Millisekunden seit dem Start des App-Prozesses, einmal ins Logcat (adb logcat -s AstrieSpiel).</summary>
    private static void Startzeit(string was)
    {
        var ms = global::Android.OS.SystemClock.ElapsedRealtime() - global::Android.OS.Process.StartElapsedRealtime;
        global::Android.Util.Log.Info(Protokoll, $"Start {ms} ms: {was}");
    }

    public void OnSurfaceChanged(IGL10? gl, int breite, int hoehe) => Sicher(() =>
    {
        _grenzeAn = 0;
        var neu = _plattform!.Groesse(breite, hoehe, _dichte);
        if (_schleife == null) { Starten(); neu = false; }
        if (Display?.RefreshRate is > 20 and var hz) _proBild = (long)(1e9 / hz);
        if (_schleife != null && neu) _schleife.Groesse(breite / _dichte, hoehe / _dichte);
    });

    private void Starten()
    {
        var p = _plattform!;
        Startzeit("Spiel wird angelegt");
        _schleife = new Spielschleife(_flaeche.Erzeugen(), p, p.PixelBreite / _dichte, p.PixelHoehe / _dichte) { ZugangGewuenscht = _zugangAn };
        Startzeit("Spiel gestartet");
    }

    public void OnDrawFrame(IGL10? gl) => Sicher(() =>
    {
        BildrateHalten();
        var start = Java.Lang.JavaSystem.NanoTime();
        var cpu = global::Android.OS.Debug.ThreadCpuTimeNanos();
        var (texte, symbole, fotos, zahlTexte, zahlSymbole, muell) = _messung == null ? default : (GlPlattform.Messung[0], GlPlattform.Messung[2], GlPlattform.Messung[4], GlPlattform.Messung[1], GlPlattform.Messung[3], GC.CollectionCount(0));
        while (_auftraege.TryDequeue(out var arbeit)) arbeit();
        if (_schleife == null) return;
        var auftraege = (Java.Lang.JavaSystem.NanoTime() - start) / 1e6;
        var laeuft = !_gehalten && _schleife.Laeuft;
        if (laeuft) _schleife.Bild(_letzteZeit = Math.Max(_letzteZeit, (_grenzeAn == 0 ? Takt(start) : start) / 1e6)); // beim Umschalten nie rückwärts
        else _schleife.Zeichnen();
        if (_messung != null && (Java.Lang.JavaSystem.NanoTime() - start) / 1e6 is > 20 and var lang)
        {
            // Wo ein Ruckler herkommt: Aufträge von außen, Rechnen (darin neue Texte und Symbole) oder Zeichnen
            var (l, m) = (_schleife.Leistung, GlPlattform.Messung);
            global::Android.Util.Log.Debug(Protokoll, FormattableString.Invariant($"lang {lang:0} ms: Aufträge {auftraege:0}, Rechnen {l.Rechenzeit:0} (Texte {m[1] - zahlTexte}× {m[0] - texte:0}, Symbole {m[3] - zahlSymbole}× {m[2] - symbole:0}, Fotos {m[4] - fotos:0}), Zeichnen {l.Zeichenzeit:0}, aufgeräumt {GC.CollectionCount(0) - muell}×"));
        }
        if (!_erstesBild)
        {
            _erstesBild = true;
            var m = GlPlattform.Messung;
            Startzeit($"erstes Bild gezeichnet (Rechnen {_schleife.Leistung.Rechenzeit:0} ms, Zeichnen {_schleife.Leistung.Zeichenzeit:0} ms; bis hier Texte {m[1]}× {m[0]:0} ms, Symbole {m[3]}× {m[2]:0} ms, Fotos {m[5]}× {m[4]:0} ms)");
        }
        // Im Pause-Menü und bei Oberflächen in Ruhe muss nicht 60-mal pro Sekunde dasselbe gezeichnet werden.
        // Eine Eingabe oder ein Auftrag weckt die Ansicht wieder (RequestRender).
        var modus = laeuft && _schleife.BrauchtBild ? Rendermode.Continuously : Rendermode.WhenDirty;
        if (RenderMode != modus) RenderMode = modus;
        if (modus == Rendermode.WhenDirty) _messung?.Unterbrechen();
        // In Ruhe, aber gleich ändert sich etwas von selbst (blinkender Cursor): zu diesem Zeitpunkt ein Bild
        if (modus == Rendermode.WhenDirty && laeuft && _schleife.WeckenIn is { } sekunden)
        {
            RemoveCallbacks(_wecker);
            PostDelayed(_wecker, (long)(sekunden * 1000) + 1);
        }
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
                $"fps={1000 * Anzahl / a.Sum():0.0} p95={a[Anzahl * 95 / 100]:0.0} max={a[^1]:0.0} rechnen={r[Anzahl / 2]:0.00} rechnen95={r[Anzahl * 95 / 100]:0.00} rechnenMax={r[^1]:0.0} speicher={GC.GetTotalMemory(false) / 1e6:0}+{GC.GetGCMemoryInfo().HeapSizeBytes / 1e6:0}"));
            _letzter = 0; // das Schreiben selbst nicht mitmessen
        }
    }
}
