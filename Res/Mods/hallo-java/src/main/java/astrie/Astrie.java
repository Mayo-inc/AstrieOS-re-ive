package astrie;

import java.util.ArrayList;
import java.util.List;
import java.util.HashSet;
import java.util.Set;

import org.teavm.interop.Async;
import org.teavm.interop.AsyncCallback;
import org.teavm.jso.JSBody;
import org.teavm.jso.JSFunctor;
import org.teavm.jso.JSObject;

/**
 * Zugang zu AstrieOS für Java-Mods (API 3). Gegenstück zu {@code astrie} in JavaScript und Lua.
 *
 * <p>Alle Aufrufe warten von selbst auf das Ergebnis – kein Callback nötig. Fehlt eine Erlaubnis
 * oder ist ein Limit erreicht, wird eine {@link AstrieFehler} geworfen.
 *
 * <pre>{@code
 * Astrie.on("start", daten -> {
 *     double besuche = Astrie.Speicher.lesen("besuche").zahl(0) + 1;
 *     Astrie.Speicher.schreiben("besuche", besuche);
 *     Astrie.Untertitel.zeigen("Hallo aus Java!", 3000, "Astrie");
 * });
 * }</pre>
 */
public final class Astrie {
    private Astrie() {
    }

    /** Version der AstrieOS-Mod-API, gegen die dieses SDK gebaut ist. */
    public static final int API_VERSION = 6;

    // ------------------------------------------------------------------ Log

    /** Schreibt in das Log der Mod (Mod-Karte und Konsole). Wie {@code System.out.println}. */
    public static void log(Object... teile) {
        logJs("log", verbinden(teile));
    }

    public static void warn(Object... teile) {
        logJs("warn", verbinden(teile));
    }

    public static void fehler(Object... teile) {
        logJs("fehler", verbinden(teile));
    }

    // ------------------------------------------------------------------ Mod

    public static String modId() {
        return modFeld("id");
    }

    public static String modName() {
        return modFeld("name");
    }

    public static String modVersion() {
        return modFeld("version");
    }

    /** Textdatei aus dem eigenen Mod-Paket (z. B. Daten als JSON). Sofort, ohne Erlaubnis. */
    public static String datei(String pfad) {
        String text = dateiJs(pfad);
        if (text == null) throw new AstrieFehler("Datei „" + pfad + "“ ist nicht im Mod-Paket.");
        return text;
    }

    // ------------------------------------------------------------------ Ereignisse

    /** Funktion für {@link #on}. Läuft in einem eigenen Java-Thread, darf also warten. */
    @FunctionalInterface
    public interface Ereignis {
        void behandeln(Wert daten) throws Exception;
    }

    /**
     * Ereignis abonnieren: "start", "stopp", "kiai", "fenster.geoeffnet", "fenster.geschlossen",
     * "fenster.fokus", "fenster.minimiert", "inaktiv", "hintergrund", "konto". Siehe MODDING.md.
     */
    public static void on(String name, Ereignis ereignis) {
        onJs(name, (daten, fertig) -> new Thread(() -> {
            try {
                ereignis.behandeln(new Wert(daten));
            } catch (Throwable fehler) {
                fehler("Fehler in Astrie.on(\"" + name + "\"): " + beschreiben(fehler));
            } finally {
                fertig.fertig();
            }
        }).start());
    }

    // ------------------------------------------------------------------ Warten & Timer

    /** Wartet {@code ms} Millisekunden, ohne AstrieOS zu blockieren. */
    public static void warten(long ms) {
        try {
            Thread.sleep(Math.max(0, ms));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    // JavaScript hat nur einen echten Thread: Java-Threads wechseln sich nur beim Warten ab, ein HashSet reicht.
    private static final Set<Integer> TIMER = new HashSet<>();
    private static int naechsterTimer = 1;

    /** Führt {@code aufgabe} einmal nach {@code ms} aus. Gibt eine ID für {@link #stoppen} zurück. */
    public static int nach(long ms, Runnable aufgabe) {
        int id = naechsterTimer++;
        TIMER.add(id);
        new Thread(() -> {
            warten(ms);
            if (TIMER.remove(id)) ausfuehren(aufgabe);
        }).start();
        return id;
    }

    /** Führt {@code aufgabe} alle {@code ms} aus (mindestens 50 ms). */
    public static int alle(long ms, Runnable aufgabe) {
        int id = naechsterTimer++;
        long abstand = Math.max(50, ms);
        TIMER.add(id);
        new Thread(() -> {
            while (true) {
                warten(abstand);
                if (!TIMER.contains(id)) return;
                ausfuehren(aufgabe);
            }
        }).start();
        return id;
    }

    public static void stoppen(int id) {
        TIMER.remove(id);
    }

    private static void ausfuehren(Runnable aufgabe) {
        try {
            aufgabe.run();
        } catch (Throwable fehler) {
            fehler("Fehler im Timer: " + beschreiben(fehler));
        }
    }

    // ------------------------------------------------------------------ Meldungen

    /** Kurze Meldung unten rechts. typ: "info", "success", "warning" oder "error". Max. 5 / 10 s. */
    public static void toast(String text, String typ) {
        rufen("toast", text, typ);
    }

    public static void toast(String text) {
        toast(text, "info");
    }

    /** Benachrichtigung im Benachrichtigungszentrum. Max. 3 / 10 s. */
    public static void benachrichtigen(String titel, String text) {
        rufen("benachrichtigen", titel, text);
    }

    // ------------------------------------------------------------------ Bereiche

    /** Eigener Speicher der Mod (JSON, max. 64 KB pro Wert, 1 MB pro Mod). */
    public static final class Speicher {
        private Speicher() {
        }

        /** Gespeicherter Wert oder ein leerer {@link Wert}. */
        public static Wert lesen(String schluessel) {
            return rufen("speicher.lesen", schluessel);
        }

        /** Speichert String, Zahl, boolean, null, {@link Wert}, Listen, Maps oder Arrays. */
        public static void schreiben(String schluessel, Object wert) {
            rufen("speicher.schreiben", schluessel, wert);
        }

        public static void loeschen(String schluessel) {
            rufen("speicher.loeschen", schluessel);
        }

        public static List<String> schluessel() {
            Wert liste = rufen("speicher.schluessel");
            List<String> ergebnis = new ArrayList<>();
            for (int i = 0; i < liste.laenge(); i++) ergebnis.add(liste.element(i).text());
            return ergebnis;
        }
    }

    /** Erlaubnis „audio“: Systemton (z. B. "notification-done") oder Datei aus dem Paket. */
    public static final class Audio {
        private Audio() {
        }

        public static void abspielen(String name) {
            rufen("audio.abspielen", name);
        }
    }

    /** Erlaubnis „hintergrund“: Bild aus dem Paket, nur solange die Mod läuft. */
    public static final class Hintergrund {
        private Hintergrund() {
        }

        public static void setzen(String pfad) {
            rufen("hintergrund.setzen", pfad);
        }
    }

    public static final class Effekt {
        private Effekt() {
        }

        /** Erlaubnis „blitzlicht“: Farbe wie "#ff0000", 80–1500 ms. */
        public static void blitz(String farbe, int ms) {
            rufen("effekt.blitz", farbe, ms);
        }

        /** Erlaubnis „jumpscare“: Bild und Ton aus dem Paket, max. 1 / 30 s. */
        public static void jumpscare(String bild, String ton) {
            rufen("effekt.jumpscare", bild, ton);
        }
    }

    /** Erlaubnis „untertitel“. Ohne Sprecher steht der Mod-Name davor. */
    public static final class Untertitel {
        private Untertitel() {
        }

        public static boolean zeigen(String text, int ms, String sprecher) {
            return rufen("untertitel.zeigen", text, ms, sprecher).wahr();
        }

        public static boolean zeigen(String text, int ms) {
            return zeigen(text, ms, null);
        }

        public static boolean zeigen(String text) {
            return zeigen(text, 3000, null);
        }
    }

    /** Erlaubnis „dateien“: Dateien aus dem AstrieOS-Dateimanager lesen. */
    public static final class Dateien {
        private Dateien() {
        }

        /** Liste von { id, name, ordner, art, typ, groesse }. */
        public static Wert liste() {
            return rufen("dateien.liste");
        }

        /** Textdateien bis 1 MB. */
        public static String lesen(String id) {
            return rufen("dateien.lesen", id).text();
        }
    }

    /**
     * Erlaubnis „widget“: eine Karte auf dem lebendigen Desktop (Orbit), höchstens 3 pro Mod.
     * Inhalt als Map: titel, zahl, einheit, untertitel, zeilen (Liste von Maps mit text/wert),
     * fortschritt (0–1), farbe ("#8fe3a8"), bild (Bild aus dem Paket), knoepfe (Liste von Maps mit id/text).
     * Klicks auf Knöpfe: {@code Astrie.on("widget.knopf", daten -> …)} mit daten.feld("knopf").
     */
    /**
     * Erlaubnis „audio“: ein eigenes Instrument im Klangkasten – eine Ton-Datei aus dem Paket
     * ({@code Map.of("id", "synth", "name", "Synth", "datei", "synth.wav")}) oder eine Synthesizer-Welle
     * ({@code Map.of("id", "saege", "name", "Säge", "welle", Map.of("form", "saege", "frequenz", 220, "dauer", 0.3))}).
     * Höchstens 4 pro Mod; sie verschwinden, wenn die Mod stoppt.
     */
    /** Tastenkürzel mit Alt (z. B. "Alt+K"); kommt als Ereignis "tastenkuerzel" mit { kombi }. Höchstens 4. */
    public static void tastenkuerzel(String kombi) {
        rufen("tastenkuerzel", kombi);
    }

    /** Handy vibrieren lassen. */
    public static final class Geraet {
        private Geraet() {
        }

        /** Dauer in ms oder Muster an, aus, an … (höchstens 8 Teile à 1 s). */
        public static void vibrieren(int... muster) {
            java.util.List<Integer> liste = new java.util.ArrayList<>();
            for (int ms : muster) liste.add(ms);
            rufen("geraet.vibrieren", liste);
        }
    }

    public static final class Klang {
        private Klang() {
        }

        public static void instrument(java.util.Map<String, ?> daten) {
            rufen("klang.instrument", daten);
        }

        /** Alle Instrumente dieser Mod entfernen. */
        public static void entfernen() {
            rufen("klang.entfernen");
        }

        public static void entfernen(String id) {
            rufen("klang.entfernen", id);
        }
    }

    public static final class Widget {
        private Widget() {
        }

        public static void zeigen(java.util.Map<String, ?> inhalt) {
            zeigen(inhalt, "haupt");
        }

        public static void zeigen(java.util.Map<String, ?> inhalt, String schluessel) {
            rufen("widget.zeigen", inhalt, schluessel);
        }

        /** Alle Widgets dieser Mod entfernen. */
        public static void entfernen() {
            rufen("widget.entfernen");
        }

        public static void entfernen(String schluessel) {
            rufen("widget.entfernen", schluessel);
        }
    }

    /**
     * Erlaubnis „avatar“: ein Live2D-Modell (Cubism 3/4) über dem Desktop, wie VTube Studio.
     * Ereignisse: "avatar.klick" (bereich), "avatar.tracking"/"avatar.mikrofon" (aktiv), "avatar.sichtbar" (sichtbar), "avatar.modell" (quelle).
     */
    public static final class Avatar {
        private Avatar() {
        }

        /** Pfad einer .model3.json im Paket, oder null = das Modell, das die Person selbst gewählt hat. */
        public static Wert laden(String pfad) {
            return rufen("avatar.laden", pfad);
        }

        public static void entfernen() {
            rufen("avatar.entfernen");
        }

        public static boolean zeigen(boolean an) {
            return rufen("avatar.zeigen", an).wahr();
        }

        public static Wert info() {
            return rufen("avatar.info");
        }

        /** x/y = linke obere Ecke (0–1 vom Bildschirm), groesse = Höhe (0,15–1,2); null = unverändert. */
        public static void position(Double x, Double y, Double groesse) {
            java.util.Map<String, Object> wo = new java.util.HashMap<>();
            wo.put("x", x);
            wo.put("y", y);
            wo.put("groesse", groesse);
            rufen("avatar.position", wo);
        }

        public static boolean bewegung(String gruppe) {
            return rufen("avatar.bewegung", gruppe, null).wahr();
        }

        public static boolean bewegung(String gruppe, int index) {
            return rufen("avatar.bewegung", gruppe, index).wahr();
        }

        /** null setzt den Ausdruck zurück. */
        public static boolean ausdruck(String name) {
            return rufen("avatar.ausdruck", name).wahr();
        }

        /** Parameter-ID → Wert (null = zurücksetzen); ms = 0: bis zum Zurücksetzen. */
        public static void parameter(java.util.Map<String, ?> werte, int ms) {
            rufen("avatar.parameter", werte, ms);
        }

        public static void sprechen(int ms) {
            rufen("avatar.sprechen", ms);
        }

        public static void schauen(double x, double y, int ms) {
            rufen("avatar.schauen", x, y, ms);
        }

        /** Face-Tracking über die Webcam (Erlaubnis „kamera“). Die Mod bekommt keine Kamerabilder. */
        public static boolean tracking(boolean an) {
            return rufen("avatar.tracking", an).wahr();
        }

        /** Lip-Sync über das Mikrofon (Erlaubnis „mikrofon“). Die Mod bekommt keinen Ton. */
        public static boolean mikrofon(boolean an) {
            return rufen("avatar.mikrofon", an).wahr();
        }

        /** Live-Untertitel (Erlaubnis „mikrofon“). Erkennung nur auf dem Gerät, die Mod bekommt weder Ton noch Text. */
        public static boolean untertitel(boolean an) {
            return rufen("avatar.untertitel", an).wahr();
        }

        /** Eigene Modelle der Person: Liste von { name, cubism, aktiv }. */
        public static Wert modelle() {
            return rufen("avatar.modelle");
        }

        /** Name eines eigenen Modells, null = Modell der Mod, "naechstes" / "vorheriges". */
        public static Wert wechseln(String ziel) {
            return rufen("avatar.wechseln", ziel);
        }

        /** Toggle aus den Modell-Einstellungen umschalten. */
        public static boolean toggle(String name) {
            return rufen("avatar.toggle", name).wahr();
        }

        public static boolean toggle(String name, boolean an) {
            return rufen("avatar.toggle", name, an).wahr();
        }
    }

    /**
     * Erlaubnis „desktop“: Verknüpfungen auf dem Desktop, höchstens 4 pro Mod.
     * Klick: {@code Astrie.on("desktop.verknuepfung", daten -> daten.text("id", ""))}.
     */
    public static final class Desktop {
        private Desktop() {
        }

        public static void verknuepfung(String id, String name, String bild) {
            java.util.Map<String, Object> inhalt = new java.util.HashMap<>();
            inhalt.put("id", id);
            inhalt.put("name", name);
            inhalt.put("bild", bild);
            rufen("desktop.verknuepfung", inhalt);
        }

        /** Alle Verknüpfungen dieser Mod entfernen. */
        public static void entfernen() {
            rufen("desktop.entfernen");
        }

        public static void entfernen(String id) {
            rufen("desktop.entfernen", id);
        }
    }

    /**
     * Andere Mods (z. B. im selben Modpack). Empfangen: Astrie.on("nachricht", d -> d.text("kanal", "")),
     * dazu die Ereignisse "mod.gestartet" und "mod.gestoppt".
     */
    public static final class Mods {
        private Mods() {
        }

        /** [{ id, name, version, laeuft, modpack }] */
        public static Wert liste() {
            return rufen("mods.liste");
        }

        /** An alle Mods, die "nachricht" abonniert haben. Gibt zurück, wie viele sie bekommen haben. */
        public static int senden(String kanal, Object daten) {
            return (int) rufen("mods.senden", kanal, daten).zahl(0);
        }

        /** Nur an die Mod mit der ID {@code an}. */
        public static int senden(String kanal, Object daten, String an) {
            return (int) rufen("mods.senden", kanal, daten, an).zahl(0);
        }
    }

    /** { astrieVersion, apiVersion, sprache, renderModus, erlaubnisse } */
    public static Wert systemInfo() {
        return rufen("system.info");
    }

    /** Big Screen: { aktiv, groesse, skala, ansicht, controller, art } – siehe MODDING-TV.md */
    public static Wert tvInfo() {
        return rufen("tv.info");
    }

    /** Handy: { aktiv, design, designName, modus, appOffen, geteilt, hochkant } – siehe MODDING-TOUCH.md */
    public static Wert touchInfo() {
        return rufen("touch.info");
    }

    /** Lebendige Hintergründe (API 5) – siehe MODDING.md → Wallpaper. Ereignis: {@code Astrie.on("wallpaper", …)} */
    public static final class Wallpaper {
        private Wallpaper() {
        }

        /** Erlaubnis „hintergrund“: Ordner mit project.json oder Videodatei aus dem Paket. Gibt { name, art } zurück. */
        public static Wert setzen(String pfad) {
            return rufen("wallpaper.setzen", pfad);
        }

        /** Eigenes Wallpaper wegnehmen, der vorige Hintergrund kommt zurück. */
        public static void entfernen() {
            rufen("wallpaper.entfernen");
        }

        /** Regler des eigenen Wallpapers (Objekt, z. B. { tempo: 80 }). Gibt zurück, wie viele übernommen wurden. */
        public static int regler(Object werte) {
            return (int) rufen("wallpaper.regler", werte).zahl(0);
        }

        /** Zahnrad-Fenster des eigenen Wallpapers öffnen. */
        public static void einstellungen() {
            rufen("wallpaper.einstellungen");
        }

        /** { art, name, eigenes, live, pausiert, fps } */
        public static Wert info() {
            return rufen("wallpaper.info");
        }

        /** Erlaubnis „wallpaper“: [{ id, name, art, aktiv }] */
        public static Wert liste() {
            return rufen("wallpaper.liste");
        }

        /** Erlaubnis „wallpaper“: { id, name } */
        public static Wert waehlen(String id) {
            return rufen("wallpaper.waehlen", id);
        }

        /** Erlaubnis „wallpaper“: nächstes oder zufälliges Wallpaper der Galerie. */
        public static Wert naechstes(boolean zufall) {
            return rufen("wallpaper.naechstes", zufall);
        }
    }

    // ------------------------------------------------------------------ Brücke zu JavaScript

    /** Ruft astrie.&lt;methode&gt;(…) im Worker auf und wartet auf das Ergebnis. */
    static Wert rufen(String methode, Object... args) {
        return new Wert(warteAuf(methode, Json.von(args)));
    }

    @Async
    private static native JSObject warteAuf(String methode, String argsJson);

    private static void warteAuf(String methode, String argsJson, AsyncCallback<JSObject> callback) {
        rufenJs(methode, argsJson, callback::complete, text -> callback.error(new AstrieFehler(text)));
    }

    @JSFunctor
    interface Erfolg extends JSObject {
        void ok(JSObject wert);
    }

    @JSFunctor
    interface Misserfolg extends JSObject {
        void fehl(String text);
    }

    @JSFunctor
    interface Fertig extends JSObject {
        void fertig();
    }

    @JSFunctor
    interface Handler extends JSObject {
        void aufruf(JSObject daten, Fertig fertig);
    }

    @JSBody(params = { "methode", "argsJson", "ok", "fehl" }, script = ""
            // TeaVM benennt die Parameter um (b, c, d, e …) – innere Namen deshalb lang halten.
            + "var astrieTeile = methode.split('.'), astrieZiel = astrie, astrieBesitzer = null;"
            + "for (var astrieIndex = 0; astrieIndex < astrieTeile.length; astrieIndex++) {"
            + " astrieBesitzer = astrieZiel; astrieZiel = astrieZiel[astrieTeile[astrieIndex]]; }"
            + "Promise.resolve().then(function () { return astrieZiel.apply(astrieBesitzer, JSON.parse(argsJson)); })"
            + ".then(function (astrieWert) { ok(astrieWert === undefined ? null : astrieWert); },"
            + " function (astrieGrund) { fehl(String(astrieGrund && astrieGrund.message || astrieGrund)); });")
    private static native void rufenJs(String methode, String argsJson, Erfolg ok, Misserfolg fehl);

    @JSBody(params = { "name", "fn" }, script = ""
            + "astrie.on(name, function (astrieDaten) { return new Promise(function (astrieFertig) {"
            + " fn(astrieDaten === undefined ? null : astrieDaten, astrieFertig); }); });")
    private static native void onJs(String name, Handler fn);

    @JSBody(params = { "stufe", "text" }, script = "astrie[stufe](text);")
    private static native void logJs(String stufe, String text);

    @JSBody(params = "feld", script = "var astrieMod = astrie.mod; return astrieMod ? String(astrieMod[feld]) : null;")
    private static native String modFeld(String feld);

    @JSBody(params = "pfad", script = "try { return astrie.datei(pfad); } catch (astrieGrund) { return null; }")
    private static native String dateiJs(String pfad);

    // ------------------------------------------------------------------ Hilfen

    private static String verbinden(Object[] teile) {
        StringBuilder text = new StringBuilder();
        for (Object teil : teile) {
            if (text.length() > 0) text.append(' ');
            text.append(teil instanceof Throwable ? beschreiben((Throwable) teil) : String.valueOf(teil));
        }
        return text.toString();
    }

    static String beschreiben(Throwable fehler) {
        String nachricht = fehler.getMessage();
        if (fehler instanceof AstrieFehler) return nachricht;
        String name = fehler.getClass().getSimpleName();
        return nachricht == null ? name : name + ": " + nachricht;
    }
}
