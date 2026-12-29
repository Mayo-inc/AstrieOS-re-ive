using System.Diagnostics;
using System.Numerics;
using System.Runtime.CompilerServices;
using AstrieOS.Spiele;

// ---------------------------------------------------------------- Prüfungen
Pruefen(Unsafe.SizeOf<Sprite>() == Sprite.Bytes, "Sprite ist 40 Byte groß");

var probe = new Probe();
var merker = new OhneGrafik();
var schleife = new Spielschleife(probe, merker, 100, 100);
schleife.Bild(5000);
Pruefen(probe.Dt == 0, "erstes Bild: dt = 0");
schleife.Bild(5016);
Pruefen(Math.Abs(probe.Dt - 0.016f) < 1e-5, "dt in Sekunden");
schleife.Bild(9000);
Pruefen(Math.Abs(probe.Dt - 0.1f) < 1e-5, "Hänger wird begrenzt");
schleife.Pause();
Pruefen(!schleife.Laeuft && merker.Menue is { Knoepfe.Count: 2 }, "Pause zeigt Weiterspielen und den Knopf des Spiels");
schleife.Pause();
schleife.MenueKnopf(0);
Pruefen(schleife.Laeuft && merker.Menue == null && probe.Neu == 0, "Weiterspielen");
schleife.Pause();
schleife.MenueKnopf(1);
Pruefen(schleife.Laeuft && probe.Neu == 1, "Knopf des Spiels");
probe.Eigenes();
schleife.Pause();
Pruefen(schleife.Laeuft && merker.Menue?.Titel == "Eigenes", "eigenes Menü bleibt bei Pause stehen");
schleife.MenueKnopf(0);
Pruefen(merker.Menue?.Titel == "Zweites", "Knopf darf das nächste Menü öffnen");
schleife.MenueKnopf(0);
schleife.Bild(99000);
Pruefen(probe.Dt == 0, "Pause zählt nicht als Spielzeit");
Pruefen(merker.Stapel is [{ Bild: 7, Anzahl: 4, AusBreite: < 0 }], "Formen schließen sich dem Bild an: ein Stapel");
Pruefen(Unsafe.SizeOf<Stapel>() == Stapel.Bytes, "Stapel ist 24 Byte groß");

// Drehen: Mitte wandert um den Punkt, eigene Drehung kommt dazu, danach ist wieder alles gerade
var dreher = new Stift();
dreher.Drehen(new Vector2(10, 10), MathF.PI / 2);
dreher.Rechteck(new Vector2(20, 10), new Vector2(4, 2), Farbe.Weiss, drehung: 0.5f);
dreher.Gerade();
dreher.Rechteck(new Vector2(20, 10), new Vector2(4, 2), Farbe.Weiss);
Pruefen(Vector2.Distance(new(dreher.Sprites[0].X, dreher.Sprites[0].Y), new(10, 20)) < 1e-4 && MathF.Abs(dreher.Sprites[0].Drehung - 0.5f - MathF.PI / 2) < 1e-5
    && dreher.Sprites[1] is { X: 20, Y: 10, Drehung: 0 }, "Drehen um einen Punkt");

// Kurzes Tippen zwischen zwei Bildern: Beginn und Ende müssen beide ankommen.
probe.Eingabe.FingerMelden(1, new Vector2(5, 5), Phase.Beginn);
probe.Eingabe.FingerMelden(1, new Vector2(6, 5), Phase.Ende);
schleife.Bild(99016);
Pruefen(probe.Finger is [{ Phase: Phase.Beginn }], "Tippen: Beginn");
schleife.Bild(99032);
Pruefen(probe.Finger is [{ Phase: Phase.Ende, Position.X: 6 }], "Tippen: Ende");
schleife.Bild(99048);
Pruefen(probe.Finger.Length == 0, "Tippen: danach weg");

probe.Eingabe.FingerMelden(1, default, Phase.Beginn);
probe.Eingabe.FingerMelden(2, new Vector2(50, 50), Phase.Beginn);
schleife.Bild(99064);
probe.Eingabe.FingerMelden(2, new Vector2(60, 50), Phase.Gehalten);
probe.Eingabe.FingerMelden(1, default, Phase.Ende);
schleife.Bild(99080);
Pruefen(probe.Finger is [{ Id: 1, Phase: Phase.Ende }, { Id: 2, Phase: Phase.Gehalten, Position.X: 60 }], "zwei Finger getrennt");

probe.Eingabe.TasteMelden("Space", true);
probe.Eingabe.TasteMelden("Space", false);
schleife.Bild(99096);
Pruefen(probe.Space, "kurzer Tastendruck kommt an");
schleife.Bild(99112);
Pruefen(!probe.Space, "aber nur einmal");
probe.Eingabe.TasteMelden("KeyD", true);
probe.Eingabe.TasteMelden("ArrowDown", true);
Pruefen(Math.Abs(probe.Eingabe.Richtung.Length() - 1) < 1e-5, "schräg nicht schneller");
probe.Eingabe.AllesLoslassen();
Pruefen(probe.Eingabe.Richtung == Vector2.Zero, "Fokus weg: nichts hängt");
for (var i = 0; i < 500; i++) { probe.Anzeige = $"{i}"; schleife.Bild(100000 + i); }
Pruefen(merker.Texte is > 100 and <= 400, $"alte Texte werden freigegeben ({merker.Texte})");
schleife.Groesse(50, 50);
Pruefen(merker.Texte == 0, "neue Auflösung: Texte neu malen");

// ---------------------------------------------------------------- Objekte, Gruppen, Animationen
{
    var ui = new Leer();
    var g = new OhneGrafik();
    var sl = new Spielschleife(ui, g, 100, 100);
    double z = 0;
    void Bild(int n = 1) { for (var i = 0; i < n; i++) sl.Bild(z += 16); }
    void Tippen(Vector2 von, Vector2 bis, int id = 5)
    {
        ui.Eingabe.FingerMelden(id, von, Phase.Beginn); Bild();
        for (var i = 1; i <= 4; i++) { ui.Eingabe.FingerMelden(id, Vector2.Lerp(von, bis, i / 4f), Phase.Gehalten); Bild(); }
        ui.Eingabe.FingerMelden(id, bis, Phase.Ende); Bild(2);
    }

    var mitte = ui.Wurzel.Hinzufuegen(new Kasten { Groesse = new(20, 10), Ausrichtung = Anker.Mitte });
    var halb = ui.Wurzel.Hinzufuegen(new Kasten { Relativ = Achsen.X, Groesse = new(0.5f, 4), Ausrichtung = Anker.UntenRechts });
    Bild();
    Pruefen(mitte.Bildschirm == new Flaeche(new(40, 45), new(20, 10)), $"Anker Mitte ({mitte.Bildschirm})");
    Pruefen(halb.Bildschirm == new Flaeche(new(50, 96), new(50, 4)), $"relative Breite unten rechts ({halb.Bildschirm})");
    Pruefen(g.Stapel is [{ Bild: 0, Anzahl: 2 }], "Objekte landen im selben Stapel");
    sl.Groesse(200, 100);
    Bild();
    Pruefen(mitte.Bildschirm.Ecke == new Vector2(90, 45) && halb.Mass.X == 100, "passt sich der neuen Größe an");
    ui.Wurzel.Leeren();
    sl.Groesse(100, 100);

    var spalte = ui.Wurzel.Hinzufuegen(new Fluss { Abstand = 4, Innen = 2 });
    spalte.Hinzufuegen(new Kasten { Groesse = new(10, 10) }, new Kasten { Groesse = new(10, 20) }, new Kasten { Groesse = new(10, 10), Anker = Anker.Rechts, Ursprung = Anker.Rechts });
    Bild();
    Pruefen(spalte.Mass == new Vector2(100, 52), $"Fluss: Höhe aus dem Inhalt ({spalte.Mass})");
    Pruefen(spalte.Kinder[1].Bildschirm.Ecke == new Vector2(2, 16) && spalte.Kinder[2].Bildschirm.Ecke == new Vector2(88, 40), "Fluss: untereinander, Anker quer");
    ui.Wurzel.Leeren();

    var raster = ui.Wurzel.Hinzufuegen(new Fluss { Waagrecht = true, Spalten = 3, Abstand = 5 });
    for (var i = 0; i < 4; i++) raster.Hinzufuegen(new Kasten { Relativ = Achsen.X, Groesse = new(1, 10) });
    Bild();
    Pruefen(raster.Kinder[1].Bildschirm == new Flaeche(new(35, 0), new(30, 10)) && raster.Kinder[3].Bildschirm.Ecke == new Vector2(0, 15), "Raster mit 3 Spalten bricht um");
    ui.Wurzel.Leeren();

    var klicks = 0;
    var knopf = ui.Wurzel.Hinzufuegen(new Knopf("OK", () => klicks++) { Ausrichtung = Anker.Mitte });
    Bild();
    Pruefen(knopf.Mass.X == 2 * 16 + 2 * Stil.KnopfRadius, $"Knopf so breit wie sein Text ({knopf.Mass})");
    ui.Eingabe.FingerMelden(1, new(50, 50), Phase.Beginn);
    Bild(3);
    Pruefen(knopf.Gedrueckt && knopf.Skalierung < 1, "gedrückter Knopf schrumpft");
    ui.Eingabe.FingerMelden(1, new(50, 50), Phase.Ende);
    Bild();
    Pruefen(klicks == 1, "Tippen klickt");
    Bild(60);
    Pruefen(Math.Abs(knopf.Skalierung - 1) < 1e-3 && !knopf.Animiert, "Knopf federt zurück");
    Tippen(new(50, 50), new(50, 95));
    Pruefen(klicks == 1, "hinausgezogen: kein Klick");
    // Die Zurück-Geste nimmt den Finger weg: kein Klick, auch nicht wenn alles zwischen zwei Bildern passiert
    ui.Eingabe.FingerMelden(1, new(50, 50), Phase.Beginn);
    Bild();
    ui.Eingabe.FingerAbbrechen(1);
    Bild(2);
    Pruefen(!knopf.Gedrueckt && klicks == 1 && ui.Eingabe.Finger.Count == 0, "abgebrochen: kein Klick");
    ui.Eingabe.FingerMelden(1, new(50, 50), Phase.Beginn);
    ui.Eingabe.FingerAbbrechen(1);
    Bild(3);
    Pruefen(!knopf.Gedrueckt && klicks == 1 && ui.Eingabe.Finger.Count == 0, "sofort abgebrochen: kein Klick");
    ui.Eingabe.FingerMelden(1, new(50, 50), Phase.Beginn);
    Bild();
    sl.Pause();
    sl.MenueKnopf(0);
    Bild(30);
    Pruefen(!knopf.Gedrueckt && klicks == 1, "Pause lässt den Knopf los");
    ui.Wurzel.Leeren();

    // Knopf in einer Rolle: Wischen scrollt und klickt nicht, Tippen klickt
    var rolle = ui.Wurzel.Hinzufuegen(new Rolle());
    var inRolle = 0;
    for (var i = 0; i < 20; i++) ((Fluss)rolle.Inhalt).Hinzufuegen(new Knopf($"K{i}", () => inRolle++) { Relativ = Achsen.X, Groesse = new(1, 20), AutoGroesse = Achsen.Keine });
    Bild();
    Pruefen(Math.Abs(rolle.MaxVersatz - 300) < 1e-3, $"Rolle: so weit lässt sich scrollen ({rolle.MaxVersatz})");
    Tippen(new(50, 30), new(50, 30));
    Pruefen(inRolle == 1, "Rolle: Tippen klickt den Knopf");
    Tippen(new(50, 80), new(50, 20));
    Pruefen(inRolle == 1 && rolle.Versatz > 50, $"Rolle: Wischen scrollt ohne Klick ({rolle.Versatz})");
    Bild(200);
    Pruefen(rolle.Versatz is >= 0 and <= 300 && !rolle.InBewegung, $"Rolle kommt zur Ruhe ({rolle.Versatz})");
    Tippen(new(50, 20), new(50, 99));
    Tippen(new(50, 20), new(50, 99));
    Bild(200);
    Pruefen(rolle.Versatz == 0, $"Rolle federt oben zurück ({rolle.Versatz})");
    ui.Wurzel.Leeren();

    // Animationen
    var k = ui.Wurzel.Hinzufuegen(new Kasten { Groesse = new(10) });
    var fertig = 0;
    k.Bewegen(new(80, 0), 0.16f, Kurve.Linear).Dann(() => fertig++);
    Bild(6);
    Pruefen(k.Position.X is > 30 and < 60, $"Bewegen: unterwegs ({k.Position.X})");
    Bild(10);
    Pruefen(k.Position == new Vector2(80, 0) && fertig == 1 && !k.Animiert, "Bewegen: am Ziel, Dann läuft einmal");
    k.Bewegen(new(0, 0), 1);
    Bild(2);
    k.Bewegen(new(0, 50), 0.05f);
    Bild(10);
    Pruefen(k.Position == new Vector2(0, 50), "neue Animation ersetzt die alte derselben Art");
    k.AlphaAuf(0.5f, 0, warten: 0.1f);
    Bild(3);
    Pruefen(k.Alpha == 1, "Animation wartet");
    Bild(5);
    Pruefen(k.Alpha == 0.5f, "danach sofort");
    ui.Wurzel.Leeren();

    // Deckkraft und Skalierung gelten für Kinder mit
    var eltern = ui.Wurzel.Hinzufuegen(new Gruppe { Groesse = new(40), Alpha = 0.5f, Skalierung = 2, Position = new(30, 30) });
    var kind = eltern.Hinzufuegen(new Knopf("x", () => klicks++) { Groesse = new(10), AutoGroesse = Achsen.Keine, Position = new(30, 30) });
    Bild();
    Pruefen(kind.Bildschirm == new Flaeche(new(70, 70), new(20, 20)), $"Skalierung wirkt auf Kinder ({kind.Bildschirm})");
    Pruefen(Kurven.Wert(Kurve.AusQuint, 0) == 0 && Enum.GetValues<Kurve>().All(c => Math.Abs(c.Wert(1) - 1) < 1e-5 && Math.Abs(c.Wert(0)) < 1e-5), "alle Kurven gehen von 0 nach 1");
    Tippen(new(80, 80), new(80, 80));
    Pruefen(klicks == 2, "Klick trifft das skalierte Kind");
    ui.Wurzel.Leeren();

    // Abschneiden: eine Rolle bekommt eigene Stapel mit Ausschnitt, danach geht es ohne weiter
    var rolle2 = ui.Wurzel.Hinzufuegen(new Rolle { Relativ = Achsen.X, Groesse = new(1, 40), Position = new(0, 10) });
    ((Fluss)rolle2.Inhalt).Hinzufuegen(new Kasten { Groesse = new(10, 100) });
    ui.Wurzel.Hinzufuegen(new Kasten { Groesse = new(5), Position = new(0, 90) });
    Bild();
    Pruefen(g.Stapel is [{ AusBreite: 100, AusHoehe: 40, AusY: 10, Anzahl: 1 }, { AusBreite: < 0, Anzahl: 1 }], "Rolle schneidet ab, danach wieder alles");
    ui.Wurzel.Leeren();
    var weich = new Stift();
    weich.Schatten(default, new(10), 2, 6, Farbe.Schwarz);
    Pruefen(weich.Sprites[0] is { U0: -1, V0: 6, U1: 2 }, "Schatten: Weichheit steht in V0");

    // Umbrechen misst nur, gemalt wird allein, was zu sehen ist
    var gm = new OhneGrafik { Misst = true };
    var um = new Leer();
    var sm = new Spielschleife(um, gm, 100, 100);
    um.Wurzel.Hinzufuegen(new Schrift("eins zwei drei vier", 5) { Relativ = Achsen.X, Groesse = new(1, 0), AutoGroesse = Achsen.Y });
    um.Wurzel.Hinzufuegen(new Schrift("weit unten", 5) { Position = new(0, 900) });
    sm.Bild(16);
    Pruefen(um.Wurzel.Kinder[0].Mass.Y == 5 && gm.Texte == 1, $"nur sichtbarer Text wird gemalt ({gm.Texte})");
    ((Schrift)um.Wurzel.Kinder[0]).Text = "eins zwei drei vier fünf sechs";
    sm.Bild(32);
    Pruefen(um.Wurzel.Kinder[0].Mass.Y == 10 && gm.Texte == 2, $"Umbruch malt nur die neue Zeile ({gm.Texte})");

    // Nur bei Änderung zeichnen
    var ruhig = new Ruhig();
    var sr = new Spielschleife(ruhig, new OhneGrafik(), 100, 100);
    var k2 = ruhig.Wurzel.Hinzufuegen(new Knopf("x") { Ausrichtung = Anker.Mitte });
    double zr = 0;
    for (var i = 0; i < 5; i++) sr.Bild(zr += 16);
    Pruefen(!sr.BrauchtBild, "Oberfläche in Ruhe braucht keine Bilder");
    ruhig.Eingabe.FingerMelden(1, new(50, 50), Phase.Beginn);
    sr.Bild(zr += 5000);
    Pruefen(sr.BrauchtBild && k2.Gedrueckt, "Finger weckt sie");
    Pruefen(sr.Leistung.Abstand <= 1 / 60f + 1e-4, $"nach der Ruhe kein Zeitsprung ({sr.Leistung.Abstand})");
    ruhig.Eingabe.FingerMelden(1, new(50, 50), Phase.Ende);
    for (var i = 0; i < 80; i++) sr.Bild(zr += 16);
    Pruefen(!sr.BrauchtBild && !k2.Animiert, "nach der Feder-Animation wieder Ruhe");
    ruhig.Neuzeichnen();
    Pruefen(sr.BrauchtBild, "Neuzeichnen weckt sie");
    var ruhigFeld = ruhig.Wurzel.Hinzufuegen(new Textfeld());
    for (var i = 0; i < 3; i++) sr.Bild(zr += 16);
    sr.Pause();
    Pruefen(sr.Laeuft && g.Menue == null || ruhig.PauseMitMenue, "Pause ohne Menü, wenn das Spiel es so will");
    ruhigFeld.Fokussieren();
    for (var i = 0; i < 5; i++) sr.Bild(zr += 16);
    Pruefen(!sr.BrauchtBild && sr.WeckenIn is > 0 and < 0.6, $"Cursor blinkt ohne Dauerzeichnen ({sr.WeckenIn})");

    // Flex: Reihe und Spalte
    var reihe = ui.Wurzel.Hinzufuegen(new Reihe { Abstand = 5, Quer = Quer.Strecken, AutoGroesse = Achsen.Keine, Groesse = new(1, 20) });
    var r1 = reihe.Hinzufuegen(new Kasten { Groesse = new(20, 5) });
    var r2 = reihe.Hinzufuegen(new Kasten { Groesse = new(0, 5), Wachsen = 1 });
    var r3 = reihe.Hinzufuegen(new Kasten { Groesse = new(30, 5) });
    Bild();
    Pruefen(r2.Mass.X == 40 && r2.Bildschirm.Ecke.X == 25 && r3.Bildschirm.Ecke.X == 70, $"Reihe: Wachsen nimmt den Rest ({r2.Mass}, {r3.Bildschirm})");
    Pruefen(r1.Mass.Y == 20, "Reihe: quer strecken");
    ui.Wurzel.Leeren();
    var spalte2 = ui.Wurzel.Hinzufuegen(new Spalte { Verteilung = Verteilung.Mitte, Quer = Quer.Ende, Relativ = Achsen.Beide, Groesse = Vector2.One, AutoGroesse = Achsen.Keine });
    var s1 = spalte2.Hinzufuegen(new Kasten { Groesse = new(10, 20) });
    spalte2.Hinzufuegen(new Kasten { Groesse = new(10, 20) });
    Bild();
    Pruefen(s1.Bildschirm.Ecke == new Vector2(90, 30), $"Spalte: mittig verteilt, rechts ({s1.Bildschirm.Ecke})");
    ui.Wurzel.Leeren();

    // Textfeld, Fokus, Tab
    var feld = ui.Wurzel.Hinzufuegen(new Textfeld("Name") { Position = new(0, 10) });
    var ok = 0;
    var knopfOk = ui.Wurzel.Hinzufuegen(new Knopf("OK", () => ok++) { Position = new(0, 70) });
    Bild();
    Tippen(new(50, 30), new(50, 30));
    Pruefen(feld.HatFokus && ui.Fokus == feld && g.Tastatur == true, "Tippen ins Textfeld: Fokus und Tastatur");
    void Text(TextArt art, string t = "", int n = 0) { ui.Eingabe.TextMelden(new TextAenderung(art, t, n)); Bild(); }
    Text(TextArt.Einfuegen, "Hallo");
    Text(TextArt.Komponieren, " We");
    Text(TextArt.Komponieren, " Welt");
    Pruefen(feld.Text == "Hallo Welt" && feld.Stand.KompStart == 5, $"Komponieren ersetzt sich selbst ({feld.Text})");
    Text(TextArt.Fertig);
    ui.Eingabe.TasteMelden("Backspace", true); Bild(); ui.Eingabe.TasteMelden("Backspace", false);
    Pruefen(feld.Text == "Hallo Wel", "Backspace");
    ui.Eingabe.TasteMelden("ControlLeft", true); ui.Eingabe.TasteMelden("KeyA", true); Bild();
    ui.Eingabe.TasteMelden("KeyA", false); ui.Eingabe.TasteMelden("ControlLeft", false);
    Text(TextArt.Einfuegen, "x");
    Pruefen(feld.Text == "x", "Strg+A und tippen ersetzt alles");
    ui.Eingabe.TextMelden(new TextAenderung(TextArt.Alles, "Astrie", 2, 4, 0, 6)); Bild();
    Pruefen(feld.Text == "Astrie" && feld.Markiert == "tr" && feld.Stand.KompEnde == 6, "ganzer Stand von der Bildschirmtastatur");
    ui.Eingabe.TasteMelden("Tab", true); Bild(); ui.Eingabe.TasteMelden("Tab", false);
    Pruefen(knopfOk.HatFokus && g.Tastatur == false, "Tab springt zum Knopf, Tastatur geht zu");
    ui.Eingabe.TasteMelden("Enter", true); Bild(); ui.Eingabe.TasteMelden("Enter", false);
    Pruefen(ok == 1, "Enter klickt den Knopf mit Fokus");
    Bild(30); // sonst zählt das nächste Tippen als Doppeltippen (Wort markieren, Leiste geht auf)
    Tippen(new(50, 30), new(50, 30));
    Tippen(new(50, 98), new(50, 98));
    Pruefen(ui.Fokus == null && g.Tastatur == false, $"Tippen daneben: Fokus weg, Tastatur zu ({ui.Fokus}, {g.Tastatur}, {ok})");
    ui.Wurzel.Leeren();

    // Vorleseprogramme
    sl.ZugangGewuenscht = true;
    var vorlesen = ui.Wurzel.Hinzufuegen(new Rolle());
    var vl = (Fluss)vorlesen.Inhalt;
    vl.Hinzufuegen(new Schrift("Titel") { Ueberschrift = true });
    var gedrueckt = 0;
    vl.Hinzufuegen(new Knopf("Los", () => gedrueckt++) { Unterzeile = "jetzt" });
    vl.Hinzufuegen(new Knopf("Aus", () => gedrueckt += 10) { Aktiv = false });
    for (var i = 0; i < 20; i++) vl.Hinzufuegen(new Kasten { Groesse = new(10, 20) });
    Bild();
    var baum = g.Zugang;
    Pruefen(baum is [{ Bedeutung: Bedeutung.Liste, Blaetterbar: true }, { Bedeutung: Bedeutung.Ueberschrift, Text: "Titel" }, { Bedeutung: Bedeutung.Knopf, Text: "Los, jetzt", Aktiv: true }, { Aktiv: false }],
        $"Baum für Vorleseprogramme ({string.Join("; ", baum.Select(k => $"{k.Bedeutung} {k.Text}"))})");
    Pruefen(baum[1].Eltern == baum[0].Id, "Einträge hängen an ihrer Liste");
    sl.ZugangAusfuehren(baum[2].Id, ZugangsAktion.Aktivieren);
    sl.ZugangAusfuehren(baum[3].Id, ZugangsAktion.Aktivieren);
    Pruefen(gedrueckt == 1, "Doppeltippen löst nur aktive Knöpfe aus");
    var vorher = g.ZugangMeldungen;
    Bild();
    Pruefen(g.ZugangMeldungen == vorher, "gleiche Liste wird nicht neu gemeldet");
    Pruefen(sl.ZugangAusfuehren(baum[0].Id, ZugangsAktion.Vor) && vorlesen.Versatz > 0, "Blättern mit zwei Fingern scrollt");
    ui.Wurzel.Leeren();
    sl.ZugangGewuenscht = false;

    // Design-Werte aus dem CSS der Touch-Designs
    var dunkel = Design.Laden("material", dunkel: true);
    Pruefen(dunkel.P.Wert == Farbe.Hex("#dcb8ff").Wert && dunkel.S.Wert == Farbe.Hex("#151218").Wert, "Material dunkel wie im CSS");
    Pruefen(Design.Laden("orbit", false).S.Wert == Farbe.Hex("#f6f1fb").Wert && Design.Laden("sticker", false).P.Wert == Farbe.Hex("#d63a7d").Wert, "Orbit und Sticker wie im CSS");
    Pruefen(Design.Laden("gibtsnicht").Name == "material", "unbekanntes Design: Material");
    foreach (var farbProbe in new[] { "#7a4fa3", "#1b122b", "#e2b7ff", "#ffffff", "#9dc9ee" })
    {
        var (l, c, h) = Design.Oklch(Farbe.Hex(farbProbe));
        var zurueck = Design.AusOklch(l, c, h);
        var original = Farbe.Hex(farbProbe);
        Pruefen(Math.Abs(zurueck.R - original.R) <= 1 && Math.Abs(zurueck.G - original.G) <= 1 && Math.Abs(zurueck.B - original.B) <= 1, $"OKLCH hin und zurück: {farbProbe}");
    }
    // Vom Browser gerechnet (Helium, oklch(from #2e7d32 L C h) auf eine Canvas gemalt), 21.12.2026
    var (_, _, gruen) = Design.Oklch(Farbe.Hex("#2e7d32"));
    foreach (var (l, c, dreh, r, gg, b) in new[] { (0.82f, 0.1f, 0f, 156, 213, 155), (0.38f, 0.09f, 0f, 31, 78, 33), (0.17f, 0.02f, 0f, 10, 18, 10),
                 (0.91f, 0.055f, 70f, 184, 235, 247), (0.47f, 0.13f, 0f, 31, 109, 37), (0.75f, 0.1f, -30f, 173, 181, 105), (0.72f, 0.15f, 0f, 99, 188, 101) })
    {
        var f = Design.AusOklch(l, c, gruen + dreh);
        Pruefen(Math.Abs(f.R - r) <= 2 && Math.Abs(f.G - gg) <= 2 && Math.Abs(f.B - b) <= 2, $"oklch({l} {c} h{dreh:+0;-0}) wie im Browser: {f.R},{f.G},{f.B} statt {r},{gg},{b}");
    }
    var eigen = Design.Laden("material", true, Farbe.Hex("#2e7d32"));
    var (_, _, tonQuelle) = Design.Oklch(Farbe.Hex("#2e7d32"));
    var (lp, _, tonP) = Design.Oklch(eigen.P);
    Pruefen(Math.Abs(lp - 0.82f) < 0.01f && Math.Abs(tonP - tonQuelle) < 3, $"eigene Farbe: oklch(from Quelle 0.82 0.1 h) ({lp:0.000}, {tonP:0} statt {tonQuelle:0})");

    // Material You: Grau bleibt grau (Samsung liefert es bei schwarzem Hintergrund), Farbstile ändern nur Buntheit und Ton
    float Bunt(Farbe f) => Design.Oklch(f).C;
    var grau = Design.Laden("material", false, Farbe.Hex("#767676"));
    Pruefen(Bunt(grau.P) < 0.004f && Bunt(grau.S2) < 0.004f && Bunt(grau.Tert) < 0.004f, $"graue Quelle: graues Design ({Bunt(grau.P):0.000})");
    var quelleProbe = Farbe.Hex("#2e7d32");
    var stile = Enum.GetValues<Farbstil>().ToDictionary(s => s, s => Design.Laden("material", true, quelleProbe, s));
    Pruefen(stile[Farbstil.Ausgewogen].P.Wert == eigen.P.Wert && Bunt(stile[Farbstil.Sanft].P) < Bunt(eigen.P) && Bunt(eigen.P) < Bunt(stile[Farbstil.Kraeftig].P) && Bunt(stile[Farbstil.Grau].P) < 0.004f, "Farbstile: sanft < ausgewogen < kräftig, grau ohne Farbe");
    Pruefen(stile.Values.All(x => Math.Abs(Design.Oklch(x.P).L - lp) < 0.02f && Math.Abs(Design.Oklch(x.S).L - Design.Oklch(eigen.S).L) < 0.02f), "Farbstile ändern die Helligkeit nicht (Schrift bleibt lesbar)");
    Pruefen(stile[Farbstil.Kraeftig].Mit(null, false) is { Dunkel: false, Quelle: null, Farbstil: Farbstil.Kraeftig }, "Design.Mit behält den Farbstil");

    // Bilder: Ausschnitt und „abdeckend“ wie object-fit: cover
    var foto = new Bild(9, 400, 200);
    var quer = foto.Abdeckend(100, 100);
    Pruefen(quer.Nummer == 9 && Math.Abs(quer.U0 - 0.25f) < 1e-5 && Math.Abs(quer.U1 - 0.75f) < 1e-5 && quer.V0 == 0 && quer.V1 == 1, "Bild abdeckend: Mitte eines breiten Fotos");
    var hoch = foto.Abdeckend(400, 100);
    Pruefen(Math.Abs(hoch.V0 - 0.25f) < 1e-5 && Math.Abs(hoch.V1 - 0.75f) < 1e-5, "Bild abdeckend: Mitte eines hohen Ausschnitts");

    // Rolle oben: Runterziehen geht an die Eltern (App-Liste schließen)
    var schublade = ui.Wurzel.Hinzufuegen(new Nimmt());
    var oben = schublade.Hinzufuegen(new Rolle { ObenFreigeben = true });
    for (var i = 0; i < 20; i++) ((Fluss)oben.Inhalt).Hinzufuegen(new Knopf($"{i}") { Relativ = Achsen.X, Groesse = new(1, 20), AutoGroesse = Achsen.Keine });
    Bild();
    Tippen(new(50, 20), new(50, 80));
    Pruefen(oben.Versatz == 0 && schublade.Genommen, $"ObenFreigeben: Runterziehen geht an die Eltern ({oben.Versatz}, {schublade.Genommen})");
    Tippen(new(50, 80), new(50, 20));
    Pruefen(oben.Versatz > 30, "ObenFreigeben: nach oben scrollt sie weiter");
    ui.Wurzel.Leeren();

    sl.ZurueckGedrueckt();
    Pruefen(!sl.Laeuft, "Zurück ohne eigene Antwort: Pause");
    sl.MenueKnopf(0);
    ui.ZurueckErledigt = true;
    sl.ZurueckGedrueckt();
    Pruefen(sl.Laeuft && ui.Zurueckgegangen == 1, "Zurück: Spiel erledigt es selbst");
    Pruefen(sl.Leistung.Bilder > 0 && sl.Leistung.Rechenzeit >= 0, "Leistung wird gemessen");
}

// ---------------------------------------------------------------- Zufall: wilde Finger auf einer Oberfläche, die sich dauernd ändert
for (var saat = 1; saat <= 8; saat++)
{
    var r = new Random(saat);
    var ui = new Leer();
    var g = new OhneGrafik();
    var sl = new Spielschleife(ui, g, 400, 800);
    double z = 0;
    var alle = new List<Gruppe> { ui.Wurzel };
    void Neues()
    {
        var wo = alle[r.Next(alle.Count)];
        if (wo != ui.Wurzel && wo.Spiel == null) { alle.Remove(wo); return; }
        Objekt neu = r.Next(7) switch
        {
            0 => new Fluss { Abstand = 4, Innen = r.Next(8), Waagrecht = r.Next(2) == 0 },
            1 => new Rolle { Relativ = Achsen.X, Groesse = new(1, 200) },
            2 => new Gruppe { Groesse = new(r.Next(200), r.Next(200)), Beschneiden = r.Next(2) == 0, Skalierung = r.NextSingle() * 2 },
            3 => new Textfeld { Relativ = Achsen.X, Groesse = new(1, 40) },
            _ => new Knopf($"K{r.Next(900)}", () => { if (r.Next(3) == 0) Neues(); else if (r.Next(9) == 0) Weg(); })
        };
        (neu.Position, neu.Alpha) = (new(r.Next(300), r.Next(600)), r.Next(5) == 0 ? 0 : 1);
        wo.Hinzufuegen(neu);
        if (neu is Rolle ro) alle.Add(ro.Inhalt); else if (neu is Gruppe gr) alle.Add(gr);
    }
    void Weg()
    {
        var wo = alle[r.Next(alle.Count)];
        if (wo.Kinder.Count > 0 && wo is not Rolle) wo.Entfernen(wo.Kinder[r.Next(wo.Kinder.Count)]);
    }
    for (var n = 0; n < 4000; n++)
    {
        if (r.Next(4) == 0) Neues();
        if (r.Next(5) == 0) Weg();
        for (var f = r.Next(3); f > 0; f--)
        {
            var (id, ort) = (r.Next(4), new Vector2(r.Next(-20, 420), r.Next(-20, 820)));
            if (r.Next(12) == 0) ui.Eingabe.FingerAbbrechen(id); else ui.Eingabe.FingerMelden(id, ort, (Phase)r.Next(3));
        }
        if (r.Next(30) == 0) ui.Eingabe.TextMelden(new TextAenderung(TextArt.Einfuegen, "äß😀"));
        if (r.Next(30) == 0) ui.Eingabe.TasteMelden(r.Next(3) switch { 0 => "Backspace", 1 => "Tab", _ => "Enter" }, true);
        if (r.Next(200) == 0) { sl.Pause(); sl.MenueKnopf(0); }
        if (r.Next(300) == 0) sl.Groesse(r.Next(1, 900), r.Next(1, 900));
        if (r.Next(400) == 0) sl.GrafikNeu();
        if (ui.Wurzel.AnzahlAlle() > 400) { ui.Wurzel.Leeren(); alle.RemoveRange(1, alle.Count - 1); }
        sl.Bild(z += r.Next(50) == 0 ? 900 : 16);
        Pruefen(alle.TrueForAll(x => float.IsFinite(x.Mass.X + x.Mass.Y + x.Ort.X + x.Ort.Y)), $"Zufall {saat}: alle Maße sind Zahlen (Bild {n})");
    }
    for (var id = 0; id < 4; id++) ui.Eingabe.FingerAbbrechen(id);
    ui.Wurzel.Leeren();
    for (var i = 0; i < 3; i++) sl.Bild(z += 16);
    sl.GrafikNeu();
    Pruefen(ui.Eingabe.Finger.Count == 0 && g.Texte == 0, $"Zufall {saat}: nichts bleibt hängen ({ui.Eingabe.Finger.Count} Finger, {g.Texte} Texte)");
}
Console.WriteLine("Alle Prüfungen bestanden.");

// ---------------------------------------------------------------- Tempo ohne Grafik
string[] namen = ["Objekte", "Daten", "Kollision"];
Console.WriteLine($"Nativ, .NET {Environment.Version}, nur Spiellogik (ms je Bild, Median)");
for (var szene = 0; szene < 3; szene++)
foreach (var anzahl in new[] { 500, 2000, 5000, 10000 })
{
    var s = new Spielschleife(new Testspiel(szene, anzahl), new OhneGrafik(), 1280, 720);
    var zeiten = new double[300];
    double t = 0;
    for (var i = 0; i < 300; i++) s.Bild(t += 16.667);
    for (var i = 0; i < zeiten.Length; i++)
    {
        var start = Stopwatch.GetTimestamp();
        s.Bild(t += 16.667);
        zeiten[i] = Stopwatch.GetElapsedTime(start).TotalMilliseconds;
    }
    Array.Sort(zeiten);
    Console.WriteLine($"{namen[szene],-10} {anzahl,6}  {zeiten[150]:0.000}");
}

static void Pruefen(bool ok, string was)
{
    if (ok) return;
    Console.Error.WriteLine($"FEHLER: {was}");
    Environment.Exit(1);
}

internal sealed class OhneGrafik : IPlattform
{
    public Stapel[] Stapel = [];
    public Menue? Menue;
    public int Texte;
    public bool? Tastatur;
    public ZugangsKnoten[] Zugang = [];
    public int ZugangMeldungen;
    public void ZugangGeaendert(IReadOnlyList<ZugangsKnoten> knoten) { Zugang = [.. knoten]; ZugangMeldungen++; }
    public void TastaturZeigen(bool an) => Tastatur = an;
    public Bild BildErstellen(int breite, int hoehe, ReadOnlySpan<byte> rgba) => new(7, breite, hoehe);
    public bool Misst;
    public Vector2? TextMass(string text, float groesse, Schnitt schnitt) => Misst ? new(text.Length * groesse, groesse) : null;
    public Bild TextErstellen(string text, float groesse) { Texte++; return new(8, text.Length * groesse, groesse); }
    public void BildFreigeben(Bild bild) => Texte--;
    public void MenueZeigen(Menue? menue, bool pause) => Menue = menue;
    public void Zeichnen(ReadOnlySpan<Sprite> sprites, ReadOnlySpan<Stapel> stapel, Farbe hintergrund, float breite, float hoehe) =>
        Stapel = stapel.ToArray();
}

internal sealed class Probe : Spiel
{
    public float Dt;
    public Finger[] Finger = [];
    public bool Space;
    public int Neu;
    public string Anzeige = "";
    public override Menue PauseMenue() => new Menue("Pause").Knopf("Neu", () => Neu++);
    public void Eigenes() => MenueZeigen(new Menue("Eigenes").Knopf("Weiter", () => MenueZeigen(new Menue("Zweites").Knopf("Zu", () => { }))));
    private Bild _bild = null!;

    public override void Start() => _bild = Plattform.BildErstellen(1, 1, new byte[4]);

    public override void Update(float dt)
    {
        Dt = dt;
        Finger = [.. Eingabe.Finger];
        Space = Eingabe.GeradeGedrueckt("Space");
    }

    public override void Zeichnen(Stift s)
    {
        s.Rechteck(default, Vector2.One, Farbe.Weiss);
        s.Rechteck(default, Vector2.One, Farbe.Weiss);
        s.Bild(_bild, default);
        s.Text(Anzeige, default, 10, Farbe.Weiss);
        s.Rechteck(default, Vector2.One, Farbe.Weiss);
    }
}

internal sealed class Leer : Spiel
{
    public bool ZurueckErledigt;
    public int Zurueckgegangen;
    public override bool Zurueck() { if (ZurueckErledigt) Zurueckgegangen++; return ZurueckErledigt; }
}

internal sealed class Ruhig : Spiel
{
    public override bool NurBeiAenderung => true;
    public override bool PauseMitMenue => false;
}

/// <summary>Nimmt Finger, die nach unten ziehen (wie eine App-Liste, die sich so schließt).</summary>
internal sealed class Nimmt : Gruppe
{
    public bool Genommen;
    public Nimmt() { Relativ = Achsen.Beide; Groesse = Vector2.One; Interaktiv = true; }
    protected override bool Uebernehmen(Vector2 weg) => weg.Y > 12;
    protected override void FingerRunter(Vector2 ort) => Genommen = true;
}
