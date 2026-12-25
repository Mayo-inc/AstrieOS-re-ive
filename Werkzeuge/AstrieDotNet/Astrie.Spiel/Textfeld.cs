using System.Globalization;
using System.Numerics;

namespace AstrieOS.Spiele;

/// <summary>
/// Eine Zeile zum Tippen. Tippen setzt den Cursor und holt die Bildschirmtastatur, Ziehen markiert, Doppeltippen
/// markiert ein Wort, langes Drücken zeigt Kopieren, Ausschneiden und Einfügen. Mit Hardware-Tastatur: Pfeile,
/// Umschalt zum Markieren, Strg+A/C/X/V, Pos1/Ende, Enter = <see cref="Bestaetigt"/>.
/// </summary>
public class Textfeld : Objekt, ITastaturText
{
    private const float Rand = 14, Blinken = 0.55f;

    private string _text = "";
    private int _cursor, _anker;              // markiert ist alles zwischen _anker und _cursor
    private int _kompStart = -1, _kompEnde = -1;
    private float _versatz;                   // so weit ist der Text nach links geschoben
    private double _blinkStart;
    private Stift? _stift;
    private Gruppe? _leiste;
    private float _halten = -1;
    private Vector2 _druck;
    private bool _zieht;
    private double _letztesTippen = -1;

    public Textfeld(string platzhalter = "")
    {
        Platzhalter = platzhalter;
        Interaktiv = true;
        Fokussierbar = true;
        Relativ = Achsen.X;
        Groesse = new Vector2(1, Stil.KnopfHoehe);
    }

    public string Text
    {
        get => _text;
        set
        {
            _text = value ?? "";
            _cursor = _anker = _text.Length;
            KompWeg();
        }
    }

    public string Platzhalter { get; set; }

    /// <summary>Passwort: Punkte statt Zeichen, nichts zum Kopieren, und die Bildschirmtastatur lernt und schlägt nichts vor.</summary>
    public bool Passwort { get; init; }

    /// <summary>Das Passwort lesbar zeigen (Auge).</summary>
    public bool PasswortZeigen { get; set; }

    private bool Verdeckt => Passwort && !PasswortZeigen;
    private string Anzeige => Verdeckt ? new string('•', _text.Length) : _text;
    public float Schriftgroesse { get; set; } = Stil.TextNormal;
    public Schnitt Schnitt { get; set; } = Schnitt.Normal;

    /// <summary>Nach jeder Änderung am Text.</summary>
    public Action<string>? Geaendert { get; set; }

    /// <summary>Enter oder „Fertig“ auf der Bildschirmtastatur.</summary>
    public Action<string>? Bestaetigt { get; set; }

    public int AuswahlStart => Math.Min(_anker, _cursor);
    public int AuswahlEnde => Math.Max(_anker, _cursor);
    public string Markiert => _text[AuswahlStart..AuswahlEnde];

    /// <summary>Text, Auswahl und komponierter Bereich (-1 = keiner), wie ihn die Bildschirmtastatur kennt.</summary>
    public (string Text, int AuswahlStart, int AuswahlEnde, int KompStart, int KompEnde) Stand =>
        (_text, AuswahlStart, AuswahlEnde, _kompStart, _kompEnde);

    TextStand ITastaturText.TastaturStand => new(_text, AuswahlStart, AuswahlEnde, _kompStart, _kompEnde);
    TastaturArt ITastaturText.TastaturArt => Passwort ? TastaturArt.Passwort : TastaturArt.Text;

    protected internal override bool WillTastatur => true;

    protected override Bedeutung Bedeutung => Bedeutung.Textfeld;
    protected override string? Vorlesetext => _text.Length == 0 ? Platzhalter : Verdeckt ? $"{Platzhalter}, {_text.Length} Zeichen" : _text;

    protected override bool Aktivieren()
    {
        Fokussieren();
        return true;
    }

    private double Jetzt => Spiel?.Zeit ?? 0;

    /// <summary>Der Cursor blinkt, ohne dass dafür jedes Bild gezeichnet wird: Die Engine weckt nur zum Umschalten.</summary>
    protected override float? NaechsteAenderung
    {
        get
        {
            if (!HatFokus) return null;
            var phase = (float)((Jetzt - _blinkStart) % (2 * Blinken));
            return (phase < Blinken ? Blinken - phase : 2 * Blinken - phase) + 0.005f;
        }
    }

    // ------------------------------------------------------------------ Ändern

    public void AllesMarkieren()
    {
        (_anker, _cursor) = (0, _text.Length);
        KompWeg();
    }

    private void Ersetzen(int von, int bis, string neu)
    {
        von = Math.Clamp(von, 0, _text.Length);
        bis = Math.Clamp(bis, von, _text.Length);
        _text = string.Concat(_text.AsSpan(0, von), neu, _text.AsSpan(bis));
        _cursor = _anker = von + neu.Length;
        _blinkStart = Jetzt;
        LeisteZu();
        Geaendert?.Invoke(_text);
    }

    private void KompWeg() => (_kompStart, _kompEnde) = (-1, -1);

    private bool Komponiert => _kompStart >= 0;

    private void Einfuegen(string neu)
    {
        var umbruch = neu.IndexOfAny(['\n', '\r']);
        if (umbruch >= 0) neu = neu[..umbruch];
        if (Komponiert) Ersetzen(_kompStart, _kompEnde, neu);
        else Ersetzen(AuswahlStart, AuswahlEnde, neu);
        KompWeg();
        if (umbruch >= 0) Bestaetigt?.Invoke(_text);
    }

    protected override void TextEmpfangen(TextAenderung a)
    {
        switch (a.Art)
        {
            case TextArt.Einfuegen:
                Einfuegen(a.Text);
                break;
            case TextArt.Komponieren:
                var (von, bis) = Komponiert ? (_kompStart, _kompEnde) : (AuswahlStart, AuswahlEnde);
                Ersetzen(von, bis, a.Text);
                (_kompStart, _kompEnde) = a.Text.Length > 0 ? (Math.Min(von, _text.Length), Math.Min(von + a.Text.Length, _text.Length)) : (-1, -1);
                break;
            case TextArt.Fertig:
                KompWeg();
                break;
            case TextArt.LoeschenVor:
                if (AuswahlStart != AuswahlEnde) Ersetzen(AuswahlStart, AuswahlEnde, "");
                else Ersetzen(_cursor - a.Anzahl, _cursor, "");
                KompWeg();
                break;
            case TextArt.LoeschenNach:
                Ersetzen(_cursor, _cursor + a.Anzahl, "");
                KompWeg();
                break;
            case TextArt.Bereich:
                var (s, e) = (Math.Clamp(Math.Min(a.Anzahl, a.Bis), 0, _text.Length), Math.Clamp(Math.Max(a.Anzahl, a.Bis), 0, _text.Length));
                (_kompStart, _kompEnde) = s == e ? (-1, -1) : (s, e);
                break;
            case TextArt.Auswahl:
                (_anker, _cursor) = (Math.Clamp(a.Anzahl, 0, _text.Length), Math.Clamp(a.Bis, 0, _text.Length));
                break;
            case TextArt.Alles:
                var u = a.Text.IndexOfAny(['\n', '\r']);
                var neu = u >= 0 ? a.Text[..u] : a.Text;
                var anders = neu != _text;
                _text = neu;
                (_anker, _cursor) = (Math.Clamp(a.Anzahl, 0, _text.Length), Math.Clamp(a.Bis, 0, _text.Length));
                (_kompStart, _kompEnde) = a.KompStart >= 0 && a.KompEnde > a.KompStart && a.KompEnde <= _text.Length ? (a.KompStart, a.KompEnde) : (-1, -1);
                _blinkStart = Jetzt;
                if (!anders) break;
                LeisteZu();
                Geaendert?.Invoke(_text);
                if (u >= 0) Bestaetigt?.Invoke(_text);
                break;
        }
    }

    protected override bool TasteGedrueckt(string taste)
    {
        var e = Spiel?.Eingabe;
        var umschalt = e?.Umschalt == true;
        var strg = e?.Strg == true;
        switch (taste)
        {
            case "Backspace":
                if (AuswahlStart != AuswahlEnde) Ersetzen(AuswahlStart, AuswahlEnde, "");
                else if (_cursor > 0) Ersetzen(strg ? WortAnfang(_cursor) : Vor(_cursor), _cursor, "");
                break;
            case "Delete":
                if (AuswahlStart != AuswahlEnde) Ersetzen(AuswahlStart, AuswahlEnde, "");
                else if (_cursor < _text.Length) Ersetzen(_cursor, strg ? WortEnde(_cursor) : Nach(_cursor), "");
                break;
            case "ArrowLeft":
                Bewegen(AuswahlStart != AuswahlEnde && !umschalt ? AuswahlStart : strg ? WortAnfang(_cursor) : Vor(_cursor), umschalt);
                break;
            case "ArrowRight":
                Bewegen(AuswahlStart != AuswahlEnde && !umschalt ? AuswahlEnde : strg ? WortEnde(_cursor) : Nach(_cursor), umschalt);
                break;
            case "Home" or "ArrowUp":
                Bewegen(0, umschalt);
                break;
            case "End" or "ArrowDown":
                Bewegen(_text.Length, umschalt);
                break;
            case "Enter" or "NumpadEnter":
                KompWeg();
                Bestaetigt?.Invoke(_text);
                break;
            case "KeyA" when strg:
                AllesMarkieren();
                break;
            case "KeyC" when strg:
                Kopieren();
                break;
            case "KeyX" when strg:
                Ausschneiden();
                break;
            case "KeyV" when strg:
                AusZwischenablage();
                break;
            default:
                return false;
        }
        return true;
    }

    private void Bewegen(int ziel, bool markieren)
    {
        _cursor = Math.Clamp(ziel, 0, _text.Length);
        if (!markieren) _anker = _cursor;
        _blinkStart = Jetzt;
        KompWeg();
        LeisteZu();
    }

    public void Kopieren()
    {
        if (AuswahlStart != AuswahlEnde && !Passwort) Spiel?.ZwischenablageSetzen(Markiert);
    }

    public void Ausschneiden()
    {
        if (AuswahlStart == AuswahlEnde || Passwort) return;
        Kopieren();
        Ersetzen(AuswahlStart, AuswahlEnde, "");
    }

    public void AusZwischenablage()
    {
        if (Spiel?.ZwischenablageLesen() is { Length: > 0 } text) Einfuegen(text);
    }

    // Schritte über ganze Zeichen (Emoji, Akzente), nicht über einzelne UTF-16-Teile
    private int Nach(int i) => i >= _text.Length ? _text.Length : i + StringInfo.GetNextTextElementLength(_text, i);

    private int Vor(int i)
    {
        var vorher = 0;
        for (var p = 0; p < i; p = Nach(p)) vorher = p;
        return vorher;
    }

    private int WortAnfang(int i)
    {
        while (i > 0 && char.IsWhiteSpace(_text[i - 1])) i--;
        while (i > 0 && !char.IsWhiteSpace(_text[i - 1])) i--;
        return i;
    }

    private int WortEnde(int i)
    {
        while (i < _text.Length && char.IsWhiteSpace(_text[i])) i++;
        while (i < _text.Length && !char.IsWhiteSpace(_text[i])) i++;
        return i;
    }

    private void WortMarkieren()
    {
        if (Verdeckt) { AllesMarkieren(); return; } // Wortgrenzen würden etwas verraten
        var start = _cursor > 0 && (_cursor == _text.Length || char.IsWhiteSpace(_text[_cursor])) ? WortAnfang(_cursor) : WortAnfang(Math.Min(_text.Length, _cursor + 1));
        (_anker, _cursor) = (start, WortEnde(start));
        KompWeg();
    }

    // ------------------------------------------------------------------ Finger

    private float Breite(int bis) => _stift?.TextBreite(Anzeige[..bis], Schriftgroesse, Schnitt) ?? 0;

    /// <summary>Welche Stelle im Text liegt am nächsten an diesem Punkt?</summary>
    private int IndexBei(float x)
    {
        var ziel = x - Rand + _versatz;
        var (besser, abstand) = (0, float.MaxValue);
        for (var i = 0; ; i = Nach(i))
        {
            var d = MathF.Abs(Breite(i) - ziel);
            if (d < abstand) (besser, abstand) = (i, d);
            if (i >= _text.Length) break;
        }
        return besser;
    }

    protected override void FingerRunter(Vector2 ort)
    {
        LeisteZu();
        _druck = ort;
        _halten = 0;
        _zieht = false;
        var i = IndexBei(ort.X);
        if (Spiel?.Eingabe.Umschalt == true) _cursor = i;
        else _cursor = _anker = i;
        _blinkStart = Jetzt;
        KompWeg();
    }

    protected override void FingerZiehen(Vector2 ort)
    {
        if (!_zieht && Vector2.Distance(ort, _druck) < 8) return;
        _zieht = true;
        _halten = -1;
        _cursor = IndexBei(ort.X);
    }

    protected override void FingerHoch(Vector2 ort, bool drin)
    {
        _halten = -1;
        if (_zieht) return;
        if (Jetzt - _letztesTippen < 0.35)
        {
            WortMarkieren();
            LeisteAuf();
            _letztesTippen = -1;
            return;
        }
        _letztesTippen = Jetzt;
    }

    protected override void FingerAbgebrochen() => _halten = -1;

    protected override void FokusGeaendert()
    {
        _blinkStart = Jetzt;
        if (HatFokus) return;
        LeisteZu();
        KompWeg();
        _anker = _cursor;
    }

    protected override void Aktualisieren(float dt)
    {
        if (_halten < 0) return;
        _halten += dt;
        if (_halten < 0.5f) return;
        _halten = -1;
        if (_text.Length > 0) WortMarkieren();
        LeisteAuf();
    }

    // ------------------------------------------------------------------ Kopieren-Leiste

    private void LeisteAuf()
    {
        LeisteZu();
        if (Spiel is not { } spiel) return;
        var reihe = new Reihe { Relativ = Achsen.Keine, AutoGroesse = Achsen.Beide, Abstand = 2, Innen = 4, Hintergrund = Stil.Tief, Radius = 24, FokusNeutral = true };
        void Knopf(string text, Action aktion, bool aktiv = true) =>
            reihe.Hinzufuegen(new Knopf(text, () => { aktion(); LeisteZu(); })
            {
                Leise = true, Schriftgroesse = Stil.TextKlein, Groesse = new Vector2(0, 40), Polster = 10, Aktiv = aktiv, FokusNeutral = true
            });
        var markiert = AuswahlStart != AuswahlEnde && !Passwort;
        Knopf("Alles", () => { AllesMarkieren(); LeisteAuf(); });
        Knopf("Kopieren", Kopieren, markiert);
        Knopf("Ausschneiden", Ausschneiden, markiert);
        Knopf("Einfügen", AusZwischenablage);
        var oben = Bildschirm.Ecke.Y - 54;
        reihe.Position = new Vector2(Math.Max(4, Bildschirm.Ecke.X), oben < 4 ? Bildschirm.Ende.Y + 6 : oben);
        reihe.Alpha = 0;
        reihe.Einblenden(Stil.Schnell);
        _leiste = spiel.Wurzel.Hinzufuegen(reihe);
    }

    private void LeisteZu()
    {
        if (_leiste == null) return;
        _leiste.Eltern?.Entfernen(_leiste);
        _leiste = null;
    }

    // ------------------------------------------------------------------ Zeichnen

    private const int Stueck = 60;

    protected override void Malen(Pinsel p)
    {
        _stift = p.Stift;
        p.Rechteck(Vector2.Zero, Mass, Stil.Flaeche2, Stil.Rundung - 4);
        p.Rechteck(Vector2.Zero, Mass, HatFokus ? Stil.Akzent : Stil.Linie, Stil.Rundung - 4, HatFokus ? 2 : 1);
        var breite = Mass.X - 2 * Rand;
        var mitteY = Mass.Y / 2;

        var gesamt = Breite(_text.Length);
        var cursorX = Breite(_cursor);
        if (cursorX - _versatz > breite - 2) _versatz = cursorX - breite + 2;
        if (cursorX < _versatz) _versatz = cursorX;
        _versatz = Math.Clamp(_versatz, 0, Math.Max(0, gesamt - breite + 2));

        var s = p.Stift;
        var vorher = s.Ausschnitt;
        var feld = new Flaeche(p.Lage.Abbilden(new Vector2(Rand - 2, 0)), new Vector2(breite + 4, Mass.Y) * p.Lage.Skala);
        s.Ausschnitt = vorher is { } v ? v.Schnitt(feld) : feld;
        var links = Rand - _versatz;

        if (_text.Length == 0)
        {
            if (Platzhalter.Length > 0)
            {
                var g = s.TextMessen(Platzhalter, Schriftgroesse, Schnitt);
                var pad = (g.X - s.TextBreite(Platzhalter, Schriftgroesse, Schnitt)) / 2;
                p.Text(Platzhalter, new Vector2(Rand - pad + g.X / 2, mitteY), Schriftgroesse, Stil.TextSchwach, Schnitt);
            }
        }
        else
        {
            if (AuswahlStart != AuswahlEnde)
            {
                var x0 = Breite(AuswahlStart);
                p.Rechteck(new Vector2(links + x0, mitteY - Schriftgroesse * 0.75f), new Vector2(Breite(AuswahlEnde) - x0, Schriftgroesse * 1.5f), Stil.Akzent.MalAlpha(0.35f), 3);
            }
            // Langes (ein eingefügter Link) in Stücken: Als ein Textbild wäre es breiter, als die Grafik erlaubt, und unsichtbar
            var anzeige = Anzeige;
            for (int von = 0, bis; von < anzeige.Length; von = bis)
            {
                bis = Math.Min(anzeige.Length, von + Stueck);
                if (bis < anzeige.Length && char.IsLowSurrogate(anzeige[bis])) bis++; // kein Emoji zerschneiden
                var (x0, x1) = (Breite(von), Breite(bis));
                if (x1 < _versatz || x0 > _versatz + breite) continue;
                var teil = von == 0 && bis == anzeige.Length ? anzeige : anzeige[von..bis];
                p.Text(teil, new Vector2(links + (x0 + x1) / 2, mitteY), Schriftgroesse, Stil.Text, Schnitt);
            }
            if (Komponiert)
            {
                var k0 = Breite(_kompStart);
                p.Rechteck(new Vector2(links + k0, mitteY + Schriftgroesse * 0.62f), new Vector2(Breite(_kompEnde) - k0, 1.5f), Stil.TextLeise);
            }
        }
        var sichtbar = (Jetzt - _blinkStart) % (2 * Blinken) < Blinken;
        if (HatFokus && AuswahlStart == AuswahlEnde && sichtbar)
            p.Rechteck(new Vector2(links + cursorX - 1, mitteY - Schriftgroesse * 0.7f), new Vector2(2, Schriftgroesse * 1.4f), Stil.Akzent, 1);
        s.Ausschnitt = vorher;
    }
}
