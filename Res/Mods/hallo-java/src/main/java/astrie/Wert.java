package astrie;

import org.teavm.jso.JSBody;
import org.teavm.jso.JSObject;

/**
 * Ein Wert aus AstrieOS (Ereignisdaten, Speicher, Antworten). Liest Felder bequem aus:
 * {@code daten.text("type")}, {@code wert.zahl(0)}, {@code liste.element(2).text("name")}.
 * Ein fehlender Wert ist „leer“ statt null – Lesen wirft also nie eine NullPointerException.
 */
public final class Wert {
    private final JSObject js;

    Wert(JSObject js) {
        this.js = js;
    }

    /** null, undefined oder nicht vorhanden. */
    public boolean istLeer() {
        return js == null || leerJs(js);
    }

    /** Als Text, oder null wenn leer. */
    public String text() {
        return istLeer() ? null : textJs(js);
    }

    public String text(String standard) {
        String text = text();
        return text == null ? standard : text;
    }

    /** Als Zahl, oder {@code standard} wenn leer bzw. keine Zahl. */
    public double zahl(double standard) {
        if (istLeer()) return standard;
        double zahl = zahlJs(js);
        return Double.isNaN(zahl) ? standard : zahl;
    }

    public double zahl() {
        return zahl(0);
    }

    public boolean wahr() {
        return !istLeer() && wahrJs(js);
    }

    /** Feld eines Objekts, z. B. {@code daten.feld("title")}. */
    public Wert feld(String name) {
        return new Wert(istLeer() ? null : feldJs(js, name));
    }

    public String text(String feld, String standard) {
        return feld(feld).text(standard);
    }

    public double zahl(String feld, double standard) {
        return feld(feld).zahl(standard);
    }

    public boolean wahr(String feld) {
        return feld(feld).wahr();
    }

    /** Länge einer Liste (0, wenn keine Liste). */
    public int laenge() {
        return istLeer() ? 0 : laengeJs(js);
    }

    public Wert element(int index) {
        return new Wert(istLeer() ? null : elementJs(js, index));
    }

    /** Als JSON-Text, z. B. für das Log. */
    public String json() {
        return istLeer() ? "null" : jsonJs(js);
    }

    @Override
    public String toString() {
        return json();
    }

    @JSBody(params = "w", script = "return w === null || w === undefined;")
    private static native boolean leerJs(JSObject w);

    @JSBody(params = "w", script = "return typeof w === 'string' ? w : (typeof w === 'object' ? JSON.stringify(w) : String(w));")
    private static native String textJs(JSObject w);

    @JSBody(params = "w", script = "return typeof w === 'number' ? w : (typeof w === 'string' && w.trim() !== '' ? Number(w) : NaN);")
    private static native double zahlJs(JSObject w);

    @JSBody(params = "w", script = "return !!w;")
    private static native boolean wahrJs(JSObject w);

    @JSBody(params = { "w", "name" }, script = "var astrieFeld = (typeof w === 'object' && Object.prototype.hasOwnProperty.call(w, name)) ? w[name] : null; return astrieFeld === undefined ? null : astrieFeld;")
    private static native JSObject feldJs(JSObject w, String name);

    @JSBody(params = "w", script = "return Array.isArray(w) ? w.length : 0;")
    private static native int laengeJs(JSObject w);

    @JSBody(params = { "w", "i" }, script = "var astrieElement = Array.isArray(w) ? w[i] : null; return astrieElement === undefined ? null : astrieElement;")
    private static native JSObject elementJs(JSObject w, int i);

    @JSBody(params = "w", script = "try { return JSON.stringify(w); } catch (astrieGrund) { return String(w); }")
    private static native String jsonJs(JSObject w);
}
