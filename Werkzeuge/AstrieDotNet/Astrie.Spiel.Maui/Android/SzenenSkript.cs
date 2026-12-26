using System.Collections.Concurrent;
using System.Text;
using System.Text.Json;

namespace AstrieOS.Spiele;

// Szenen mit Skripten. Die Skripte laufen nicht hier, sondern auf einem eigenen Thread in einer JavaScript-Maschine (Hülle: SkriptLauf.cs);
// von dort kommen nur Änderungen (Aufbau der Liste: JavaScript/Desktop/Szenen_nativ.js). Hier werden sie angewendet: Lage, Farbe, Werte,
// Texte, Reihenfolge, neue Ebenen. Dieselbe Rechnung wie werteLesen, listeBauen und stillRechnen in Szenen_renderer.js.
public sealed unsafe partial class SzenenBild
{
    /// <summary>Ein fertig gemalter Text: Pixel (RGBA, Zeile 0 zuerst) und seine Größe in der Szene.</summary>
    public sealed record TextBild(byte[] Pixel, int PixelBreite, int PixelHoehe, float Breite, float Hoehe);

    private sealed class Objekt
    {
        public int Nr, Eltern;
        public float[] Lokal = [1, 0, 0, 0, 1, 0, 0, 0, 1], Farbe = [1, 1, 1], Tiefe = [1, 1], Groesse = [1, 1], Versatz = [0, 0];
        public float Alpha = 1, Hell = 1;
        public bool Sichtbar = true, EigeneFarbe, Neu = true, ElternNeu = true;
        // Hängt an einem Knochen
        public int HaltFigur, HaltKnochen;
        public float[] HaltM = [];
        public Dictionary<(int, int, string), float[]> Werte = [];
    }

    private readonly bool _mitSkript;
    private readonly JsonDocument? _kopf; // bleibt offen: Vorlagen für neue Ebenen und andere Stellungen der Effekte
    private readonly Dictionary<int, Objekt> _objekte = [];
    private readonly Dictionary<string, JsonElement> _vorlagen = [];
    private readonly List<Ding> _alle = [];
    private readonly Dictionary<int, Ding> _nachObjekt = [];
    private readonly ConcurrentQueue<JsonDocument> _post = new();
    private readonly ConcurrentDictionary<int, TextBild> _textBilder = new();
    private readonly Dictionary<string, (long Ab, int Lang)> _schriften = [];
    private int[] _ordnung = [];
    private int _textNr, _skriptChunk = -1;
    private bool _vomRegler; // die Änderungen, die gerade kommen, hat jemand am Regler gemacht
    private readonly Dictionary<string, float[]> _regler = [];
    private double _stillUhr;
    private bool _angefangen;
    private volatile bool _bewegtSich;

    /// <summary>
    /// Stehen alle Ebenen und Regler im Rezept (der Normalfall)? Dann muss jemand <see cref="SkriptDaten"/> laufen lassen und <see cref="Nachricht"/>
    /// füttern, mindestens einmal am Anfang. Sonst ist die Szene genau so, wie sie beim Rezept stand.
    /// </summary>
    public bool MitSkript => _mitSkript;

    /// <summary>Hat sie Skripte, die in jedem Bild laufen? Sonst ändert sich nur bei Reglern etwas.</summary>
    public bool Steuert { get; }

    /// <summary>Alle Regler, wie sie unverstellt stehen (JSON, Name → Wert).</summary>
    public string Standard { get; }

    /// <summary>Diese Stellung der Regler steht nicht im Rezept: Es braucht ein neues ("" = passt).</summary>
    public string Veraltet { get; private set; } = "";

    /// <summary>Gilt das Rezept für jede Stellung der Regler? Liest nur den Anfang der Datei.</summary>
    public static bool FuerAlleRegler(string pfad)
    {
        using var datei = File.OpenRead(pfad);
        var anfang = new byte[64];
        var n = datei.ReadAtLeast(anfang, 64, throwOnEndOfStream: false);
        return Encoding.UTF8.GetString(anfang, 4, Math.Max(0, n - 4)).Contains("\"mitSkript\":true", StringComparison.Ordinal);
    }

    /// <summary>Ein Ton der Szene, wie er gerade laufen soll. Abspielen muss ihn die App (Hülle: SzenenKlang.cs).</summary>
    public sealed record Ton1(int Nr, bool An, float Laut, int Neustart, string Art, float Von, float Bis, string[] Dateien);
    private readonly Dictionary<int, Ton1> _toene = [];
    private readonly Dictionary<string, (long Ab, int Lang)> _tonDateien = [];
    public IReadOnlyCollection<Ton1> Toene => _toene.Values;
    /// <summary>Zählt hoch, wenn sich an <see cref="Toene"/> etwas ändert.</summary>
    public int TonStand { get; private set; }
    public string Datei => _pfad;
    /// <summary>Wo der Ton in <see cref="Datei"/> steht, null = fehlt.</summary>
    public (long Ab, int Lang)? TonDatei(string name) => _tonDateien.TryGetValue(name, out var t) ? t : null;

    /// <summary>Alles für Szenen_nativ.js: Objekte der Szene samt Skripten, Regler, Angaben zu Bildern. Liest von der Platte.</summary>
    public string SkriptDaten()
    {
        using var datei = File.OpenRead(_pfad);
        return Encoding.UTF8.GetString(Roh<byte>(datei, _rohes, _skriptChunk));
    }

    /// <summary>Eine Schrift aus dem Paket, null = gibt es dort nicht (dann ist es eine vom Gerät).</summary>
    public byte[]? Schrift(string name)
    {
        if (!_schriften.TryGetValue(name, out var s)) return null;
        using var datei = File.OpenRead(_pfad);
        var aus = new byte[s.Lang];
        datei.Position = s.Ab;
        datei.ReadExactly(aus);
        return aus;
    }

    /// <summary>Von jedem Thread: Änderungen der Skripte, wie start() und bild() sie liefern.</summary>
    public void Nachricht(string liste)
    {
        if (liste.Length == 0) return;
        _post.Enqueue(JsonDocument.Parse(liste));
        if (Fertig && !_bewegtSich) Wecken(); // sonst kommt das nächste Bild ohnehin gleich
    }

    /// <summary>Von jedem Thread: ein gemalter Text. → Nummer für die Liste</summary>
    public int TextAblegen(TextBild bild)
    {
        var nr = Interlocked.Increment(ref _textNr);
        _textBilder[nr] = bild;
        return nr;
    }

    /// <summary>Haben die Skripte etwas geändert, das noch niemand gezeichnet hat?</summary>
    public bool HatNeues => !_post.IsEmpty;

    /// <summary>Stelle auf dem Bild (0–1, von links oben) → Stelle in der Szene, für die Skripte.</summary>
    public (float X, float Y) WeltStelle(float x, float y) => _kamera[8] == 0 ? (0, 0) : ((x * 2 - 1 - _kamera[6]) / _kamera[0], (y * 2 - 1 - _kamera[7]) / _kamera[4]);

    // ------------------------------------------------------------------ Lesen

    private void SkriptTeilLesen(JsonElement r, FileStream datei)
    {
        _skriptChunk = r.GetProperty("skript").GetInt32();
        foreach (var s in r.GetProperty("schriften").EnumerateObject()) _schriften[s.Name] = _rohes[s.Value.GetInt32()];
        foreach (var s in r.GetProperty("toene").EnumerateObject()) _tonDateien[s.Name] = _rohes[s.Value.GetInt32()];
        foreach (var h in r.GetProperty("halter").EnumerateObject())
        {
            var o = ObjektVon(int.Parse(h.Name));
            (o.HaltFigur, o.HaltKnochen, o.HaltM) = (h.Value.GetProperty("figur").GetInt32(), h.Value.GetProperty("knochen").GetInt32(), Zahlen(h.Value, "m"));
        }
        foreach (var e in r.GetProperty("dinge").EnumerateArray())
        {
            var onr = e.GetProperty("onr").GetInt32();
            _vorlagen.TryAdd(Text(e, "vorlage"), e);
            _vorlagen[$"#{onr}"] = e;
            if (onr > 100_000) continue; // hat ein Skript erzeugt: Das macht es hier gleich noch einmal
            var d = SkriptDing(e, datei);
            _alle.Add(d);
            _nachObjekt[onr] = d;
        }
    }

    private Objekt ObjektVon(int nr) => _objekte.TryGetValue(nr, out var o) ? o : _objekte[nr] = new Objekt { Nr = nr };

    private Ding SkriptDing(JsonElement e, FileStream datei)
    {
        var d = DingLesen(e, datei);
        d.Obj = ObjektVon(e.GetProperty("onr").GetInt32());
        d.Kette = [d.Obj];
        if (d.Schwarm == null) StellungLesen(d, e);
        return d;
    }

    // Alles, was an der Stellung der Effekte hängt
    private static void StellungLesen(Ding d, JsonElement e)
    {
        (d.Schalter, d.Halb, d.Still) = (Text(e, "schalter"), Ja(e, "halb"), Ja(e, "still"));
        d.Krumm = [.. e.GetProperty("krumm").EnumerateArray().Select(k => ((k[0].GetInt32(), k[1].GetInt32(), k[2].GetString()!), (float[])[.. k[3].EnumerateArray().Select(x => x.GetSingle())]))];
        d.Quellen = [];
        foreach (var w in d.Stufen.SelectMany(s => s.Werte))
            for (var i = 0; i < w.Quellen.Length; i++)
                if (w.Quellen[i] is { } q)
                {
                    if (!d.Quellen.TryGetValue((q.E, q.P, q.Name), out var l)) d.Quellen[(q.E, q.P, q.Name)] = l = [];
                    l.Add((w, i, q.Stelle));
                }
    }

    private static (int E, int P, string Name, int Stelle)?[] QuellenLesen(JsonElement w) => w.TryGetProperty("q", out var q)
        ? [.. q.EnumerateArray().Select(x => x.ValueKind == JsonValueKind.Array ? ((int, int, string, int)?)(x[0].GetInt32(), x[1].GetInt32(), x[2].GetString()!, x[3].GetInt32()) : null)] : [];

    // ------------------------------------------------------------------ Änderungen anwenden

    private void PostLesen()
    {
        var gab = false;
        var (ordnen, kamera) = (false, false);
        while (_post.TryDequeue(out var brief))
        {
            _vomRegler = !Steuert; // ohne Skripte kann es sonst niemand gewesen sein
            using (brief) foreach (var z in brief.RootElement.EnumerateArray()) Zeile(z, ref ordnen, ref kamera);
            gab = true;
        }
        if (!gab) return;
        if (kamera) _kamera = new float[9]; // rechnet beim nächsten Bild alles neu
        if (ordnen)
        {
            _alle.Clear();
            foreach (var nr in _ordnung) if (_nachObjekt.TryGetValue(nr, out var d)) _alle.Add(d);
        }
        if (ordnen || _objekte.Values.Any(o => o.Neu && o.ElternNeu)) foreach (var d in _alle) KetteBauen(d);
        var liste = ordnen;
        foreach (var d in _alle)
        {
            if (!d.Neu && !d.Kette.Any(o => o.Neu)) continue;
            var da = d.Da;
            Anwenden(d);
            liste |= da != d.Da;
            d.Neu = false;
        }
        foreach (var o in _objekte.Values) (o.Neu, o.ElternNeu) = (false, false);
        if (liste) ListeBauen();
        StillRechnen();
        _gemalt = false;
        if (_still < _fertigZahl || liste) _fertigGilt = false;
    }

    private void Zeile(JsonElement z, ref bool ordnen, ref bool kamera)
    {
        float F(int i) => z[i].ValueKind == JsonValueKind.Number ? z[i].GetSingle() : 0;
        var nr = z.GetArrayLength() > 1 && z[1].ValueKind == JsonValueKind.Number ? z[1].GetInt32() : 0;
        switch (z[0].GetString())
        {
            case "o":
                var o = ObjektVon(nr);
                if (o.Eltern != z[2].GetInt32()) (o.Eltern, o.ElternNeu) = (z[2].GetInt32(), true);
                var (c, s) = (MathF.Cos(F(7)), MathF.Sin(F(7)));
                o.Lokal = [c * F(5), s * F(5), 0, -s * F(6), c * F(6), 0, F(3), F(4), 1];
                (o.Sichtbar, o.Alpha, o.Hell, o.Farbe, o.Tiefe) = (z[8].GetBoolean(), F(9), F(10), [F(11), F(12), F(13)], [F(14), F(15)]);
                (o.Groesse, o.Versatz, o.EigeneFarbe, o.Neu) = ([F(16), F(17)], [F(18), F(19)], z[20].GetBoolean(), true);
                break;
            case "w":
                var ziel = ObjektVon(nr);
                var (stelle, werte) = ((z[2].GetInt32(), z[3].GetInt32(), z[4].GetString()!), (float[])[.. z[5].EnumerateArray().Select(x => x.GetSingle())]);
                ziel.Werte[stelle] = werte;
                if (_nachObjekt.TryGetValue(nr, out var dw)) WertSetzen(dw, stelle, werte);
                break;
            case "s": if (_nachObjekt.TryGetValue(nr, out var ds)) Schalten(ds, z[2].GetString()!); break;
            case "l": if (_nachObjekt.TryGetValue(nr, out var dl)) (dl.Wirkungslos, dl.Neu) = (z[2].GetBoolean(), true); break;
            case "t": if (_nachObjekt.TryGetValue(nr, out var dt)) TextSetzen(dt, z[2].GetInt32()); break;
            case "b": if (_nachObjekt.TryGetValue(nr, out var db)) (db.Folge, db.Neu) = (z[2].GetInt32(), true); break;
            case "f": if (_nachObjekt.TryGetValue(nr, out var df)) df.Figur?.EbenenSetzen(z[2]); break;
            case "p": if (_nachObjekt.TryGetValue(nr, out var dp)) dp.Schwarm?.Einstellen(F(2), F(3), F(4), F(5), F(6), F(7), [F(8), F(9), F(10)]); break;
            case "P": if (_nachObjekt.TryGetValue(nr, out var dq)) dq.Schwarm?.Befehl(z[2].GetString()!, (int)F(3)); break;
            case "n": NeueEbene(nr, z[2].GetString()!); break;
            case "x": Entfernen(nr); ordnen = true; break;
            case "r": _ordnung = [.. z[1].EnumerateArray().Select(x => x.GetInt32())]; ordnen = true; break;
            case "k":
                float[] Reihe(int i) => [.. z[i].EnumerateArray().Select(x => x.GetSingle())];
                (_farbe, _par, _auge, _leuchten, kamera) = (Reihe(1), F(2), Reihe(3), z[4].ValueKind == JsonValueKind.Array ? Reihe(4) : null, true);
                (_lage, _ganz) = (F(5), z[6].GetBoolean());
                break;
            case "regler": _vomRegler = true; break;
            case "neu": Veraltet = z[1].GetString() ?? "?"; break;
            case "R":
                float[] neu = [.. z[2].EnumerateArray().Select(x => x.GetSingle())];
                _regler[z[1].GetString()!] = neu;
                foreach (var d in _nachObjekt.Values) WertSetzen(d, (-1, 0, z[1].GetString()!), neu);
                break;
            case "T":
                _toene[nr] = new(nr, z[2].GetBoolean(), F(3), z[4].GetInt32(), z[5].GetString()!, F(6), F(7), [.. z[8].EnumerateArray().Select(x => x.GetString()!)]);
                TonStand++;
                break;
            case "nein": Aufgeben(z[1].GetString() ?? "?"); break;
        }
    }

    private void Aufgeben(string warum) { if (Kaputt.Length == 0) Kaputt = warum; }

    private void KetteBauen(Ding d)
    {
        var kette = new List<Objekt>();
        for (var o = d.Obj; o != null && kette.Count < 32; o = o.Eltern > 0 ? _objekte.GetValueOrDefault(o.Eltern) : null) kette.Insert(0, o);
        d.Kette = [.. kette];
        d.AnKnochen = d.Kette.Any(o => o.HaltFigur > 0 && o.HaltFigur == o.Eltern);
        d.Neu = true;
        _haengende = [.. _alle.Where(x => x.AnKnochen)];
    }

    private float[] LokalVon(Ding d)
    {
        float[]? m = null;
        foreach (var o in d.Kette)
        {
            if (m != null && o.HaltFigur > 0 && o.HaltFigur == o.Eltern && _nachObjekt.TryGetValue(o.HaltFigur, out var f) && f.Figur != null) m = Mal(Mal(m, f.Figur.Gerippe[o.HaltKnochen].Welt), o.HaltM);
            m = m == null ? o.Lokal : Mal(m, o.Lokal);
        }
        return m!;
    }

    // werteLesen
    private void Anwenden(Ding d)
    {
        var o = d.Obj!;
        var da = (d.Schwarm != null || d.Stufen.Length > 0) && d.Kette.All(x => x.Sichtbar);
        d.Tiefe = o.Tiefe;
        d.Lokal = LokalVon(d);
        if (d.Schwarm == null)
        {
            var a = o.Alpha * (d.Halb ? 0.5f : 1);
            da = da && (a > 0 || d.Benutzt) && !(d.IstText && d.TextTex == 0);
            d.Toenung = o.EigeneFarbe || d.Gruppe ? [o.Hell, o.Hell, o.Hell, a] : [o.Farbe[0] * o.Hell, o.Farbe[1] * o.Hell, o.Farbe[2] * o.Hell, a];
            (d.Groesse, d.Versatz) = (o.Groesse, o.Versatz);
            Ungueltig(d);
        }
        d.Da = da;
        d.Rege = _uhr;
        if (da && _angefangen) TexturenHolen(d);
        if (_kamera[8] != 0) LageRechnen(d);
    }

    // Die Programme müssen ihre Werte neu bekommen
    private static void Ungueltig(Ding d) { foreach (var s in d.Stufen) if (s.Prog != null && ReferenceEquals(s.Prog.Besitzer, s)) s.Prog.Besitzer = null; }

    private void WertSetzen(Ding d, (int, int, string) stelle, float[] werte)
    {
        foreach (var (wo, wie) in d.Krumm)
            if (wo == stelle && !wie.SequenceEqual(werte))
            {
                if (_vomRegler) Veraltet = "Wert"; else Aufgeben("Effekt-Wert durch Skript");
                return;
            }
        if (!d.Quellen.TryGetValue(stelle, out var ziele)) return;
        var anders = false;
        foreach (var (w, i, j) in ziele)
        {
            var neu = werte[Math.Min(j, werte.Length - 1)];
            if (i >= w.W.Length || w.W[i] == neu) continue;
            w.W[i] = neu;
            if (w.Ganz) w.Zahlen[i] = (int)neu;
            anders = true;
        }
        if (!anders) return;
        Ungueltig(d);
        d.Neu = true;
    }

    // Ein Skript hat Effekte an- oder ausgeschaltet: Dafür gibt es die Ebene im Rezept noch einmal mit anderen Shadern
    private void Schalten(Ding d, string schalter)
    {
        if (d.Schalter == schalter || d.Schwarm != null) return;
        var vorlage = _vorlagen[$"#{d.VorlageNr}"];
        var e = Text(vorlage, "schalter") == schalter ? vorlage : vorlage.GetProperty("varianten").EnumerateArray().FirstOrDefault(v => Text(v, "schalter") == schalter);
        if (e.ValueKind != JsonValueKind.Object)
        {
            if (_vomRegler) Veraltet = "Effekte"; else Aufgeben("Effekt durch Skript geschaltet");
            return;
        }
        Ungueltig(d);
        if (e.GetProperty("stufen").GetArrayLength() == 0) (d.Schalter, d.Stufen, d.Krumm, d.Quellen) = (schalter, [], [], []);
        else
        {
            var neu = DingLesen(e, null);
            (d.Stufen, d.Misch, d.Additiv, d.Kopie, d.Ruhig, d.Last, d.Teil, d.Felder) = (neu.Stufen, neu.Misch, neu.Additiv, neu.Kopie, neu.Ruhig, neu.Last, neu.Teil, neu.Felder);
            StellungLesen(d, e);
            DingBauen(d);
            foreach (var (stelle, werte) in d.Obj!.Werte) WertSetzen(d, stelle, werte);
            foreach (var (name, werte) in _regler) WertSetzen(d, (-1, 0, name), werte);
            if (d.Da) TexturenHolen(d);
        }
        d.Neu = true;
    }

    private void TextSetzen(Ding d, int bild)
    {
        if (d.TextTex != 0) { var alt = d.TextTex; glDeleteTextures(1, &alt); d.TextTex = 0; }
        d.Neu = d.IstText = true;
        if (bild == 0 || !_textBilder.TryRemove(bild, out var t)) return;
        uint id;
        glGenTextures(1, &id);
        glActiveTexture(0x84C0);
        glBindTexture(0x0DE1, id);
        glPixelStorei(0x0CF5, 4);
        fixed (byte* p = t.Pixel) glTexImage2D(0x0DE1, 0, 0x8058, t.PixelBreite, t.PixelHoehe, 0, 0x1908, 0x1401, p);
        glGenerateMipmap(0x0DE1);
        foreach (var (n, w) in new[] { (0x2801u, 0x2703), (0x2800u, 0x2601), (0x2802u, 0x812F), (0x2803u, 0x812F) }) glTexParameteri(0x0DE1, n, w);
        d.TextTex = id;
    }

    private void NeueEbene(int nr, string art)
    {
        // Zuerst genau die, die es im Web auch schon gab, sonst eine mit demselben Bild
        var schluessel = _vorlagen.TryGetValue($"#{nr}", out var genau) && Text(genau, "vorlage") == art ? $"#{nr}" : art;
        if (!_vorlagen.TryGetValue(schluessel, out var e)) { Aufgeben("Neue Ebene durch Skript"); return; }
        if (_nachObjekt.Count > 1500) { Aufgeben("Zu viele Ebenen"); return; }
        using var datei = File.OpenRead(_pfad);
        var d = DingLesen(e, datei);
        d.Obj = ObjektVon(nr);
        d.Kette = [d.Obj];
        if (d.Schwarm == null) StellungLesen(d, e); else d.Schwarm.Vorlaufen();
        DingBauen(d);
        if (d.Schwarm != null) SchwarmBauen(d.Schwarm);
        if (d.Figur != null) FigurBauen(d.Figur);
        d.Neu = true;
        foreach (var (name, werte) in _regler) WertSetzen(d, (-1, 0, name), werte);
        _nachObjekt[nr] = d;
        if (d.Figur != null) _figuren = [.. _figuren, d];
    }

    private void Entfernen(int nr)
    {
        if (_nachObjekt.Remove(nr, out var d))
        {
            if (d.TextTex != 0) { var t = d.TextTex; glDeleteTextures(1, &t); d.TextTex = 0; }
            if (d.Figur != null) _figuren = [.. _figuren.Where(x => x != d)];
        }
        _objekte.Remove(nr);
        if (_toene.Remove(nr)) TonStand++;
    }

    // Shader und Felder einer Ebene auf die Grafikkarte
    private void DingBauen(Ding d)
    {
        foreach (var s in d.Stufen) s.Prog = Bauen(s.Vert, s.Frag);
        d.FelderVao = d.Felder.Length > 0 ? VaoAus(d.Felder) : 0;
    }

    // Texturen erst dann laden, wenn man ihre Ebene sieht: Versteckte Ebenen sind oft die meisten
    private IEnumerable<Textur> TexturenVon(Ding d) => d.Bilder.Select(b => b.Tex).Concat(d.Stufen.SelectMany(s => s.Masken).Select(m => m.Tex))
        .Concat(Schwaerme(d.Schwarm).SelectMany(s => s.Masken.Select(m => m.Tex).Append(s.Tex).Append(s.Art == "brechung" ? (int)s.Optik[0] : -1)))
        .Where(n => n >= 0 && n < _texturen.Length).Select(n => _texturen[n]).Where(t => t.Id == 0 && t.Film < 0);

    private void TexturenHolen(Ding d) { foreach (var t in TexturenVon(d).Distinct().ToList()) Hochladen(t); }

    // listeBauen: Kinder einer Gruppe mit eigenem Bild zeichnet die Gruppe
    private void ListeBauen()
    {
        foreach (var d in _alle) if (d.Eigen) d.Kinder = [];
        var gruppen = _alle.Where(d => d.Eigen && d.Stufen.Length > 0).ToDictionary(d => d.Obj!);
        var kinder = new Dictionary<Ding, List<Ding>>();
        var oben = new List<Ding>();
        foreach (var d in _alle)
        {
            if (!d.Da) continue;
            Ding? g = null;
            for (var i = d.Kette.Length - 2; i >= 0 && g == null && gruppen.Count > 0; i--) gruppen.TryGetValue(d.Kette[i], out g);
            if (g == null) { oben.Add(d); continue; }
            if (!kinder.TryGetValue(g, out var l)) kinder[g] = l = [];
            l.Add(d);
        }
        foreach (var (g, l) in kinder) g.Kinder = [.. l];
        _dinge = [.. oben];
        _quellen = [.. _alle.Where(d => !d.Da && d.Benutzt && d.Stufen.Length > 0)];
    }

    // stillRechnen: Was ein Skript eben geändert hat, zählt zwei Sekunden lang als bewegt
    private void StillRechnen()
    {
        _stillUhr = _uhr;
        bool Steht(Ding d) => d.Kinder.All(Steht) && (d.Ruhig || (d.Still && d.Folge >= 0)) && d.Figur == null && d.Schwarm == null && Math.Abs(_uhr - d.Rege) >= 2;
        var n = Array.FindIndex(_dinge, d => !Steht(d));
        if (n < 0) n = _dinge.Length;
        if (n != _still) _fertigGilt = false;
        _still = n;
        _bewegtSich = n < _dinge.Length;
    }
}
