package astrie;

import java.lang.reflect.Array;
import java.util.Map;

/** Kleiner JSON-Schreiber für Argumente an AstrieOS. */
final class Json {
    private Json() {
    }

    static String von(Object wert) {
        StringBuilder ziel = new StringBuilder();
        schreiben(ziel, wert, 0);
        return ziel.toString();
    }

    private static void schreiben(StringBuilder ziel, Object wert, int tiefe) {
        if (tiefe > 32) throw new AstrieFehler("Wert ist zu tief verschachtelt.");
        if (wert == null) {
            ziel.append("null");
        } else if (wert instanceof Wert) {
            ziel.append(((Wert) wert).json());
        } else if (wert instanceof String || wert instanceof Character) {
            text(ziel, wert.toString());
        } else if (wert instanceof Boolean) {
            ziel.append(wert);
        } else if (wert instanceof Number) {
            double zahl = ((Number) wert).doubleValue();
            if (Double.isNaN(zahl) || Double.isInfinite(zahl)) ziel.append("null");
            else if (zahl == Math.rint(zahl) && Math.abs(zahl) < 1e15) ziel.append((long) zahl);
            else ziel.append(zahl);
        } else if (wert instanceof Map) {
            ziel.append('{');
            boolean erstes = true;
            for (Map.Entry<?, ?> eintrag : ((Map<?, ?>) wert).entrySet()) {
                if (!erstes) ziel.append(',');
                erstes = false;
                text(ziel, String.valueOf(eintrag.getKey()));
                ziel.append(':');
                schreiben(ziel, eintrag.getValue(), tiefe + 1);
            }
            ziel.append('}');
        } else if (wert instanceof Iterable) {
            ziel.append('[');
            boolean erstes = true;
            for (Object element : (Iterable<?>) wert) {
                if (!erstes) ziel.append(',');
                erstes = false;
                schreiben(ziel, element, tiefe + 1);
            }
            ziel.append(']');
        } else if (wert.getClass().isArray()) {
            ziel.append('[');
            int laenge = Array.getLength(wert);
            for (int i = 0; i < laenge; i++) {
                if (i > 0) ziel.append(',');
                schreiben(ziel, Array.get(wert, i), tiefe + 1);
            }
            ziel.append(']');
        } else {
            text(ziel, wert.toString());
        }
    }

    private static void text(StringBuilder ziel, String text) {
        ziel.append('"');
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            switch (c) {
                case '"': ziel.append("\\\""); break;
                case '\\': ziel.append("\\\\"); break;
                case '\n': ziel.append("\\n"); break;
                case '\r': ziel.append("\\r"); break;
                case '\t': ziel.append("\\t"); break;
                default:
                    if (c < 0x20 || c == 0x2028 || c == 0x2029) { String hex = Integer.toHexString(c); ziel.append("\\u"); for (int n = hex.length(); n < 4; n++) ziel.append('0'); ziel.append(hex); }
                    else ziel.append(c);
            }
        }
        ziel.append('"');
    }
}
