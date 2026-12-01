package hallo;

import astrie.Astrie;
import astrie.AstrieFehler;

/** Beispiel-Mod in Java. Alles läuft über {@link Astrie} (siehe MODDING.md). */
public class HalloJava {
    private static final String[] GRUESSE = {
        "Schön, dass du wieder da bist!",
        "Na, wieder osu! spielen?",
        "AstrieOS läuft – und Java auch."
    };

    public static void main(String[] args) {
        Astrie.on("start", daten -> {
            int besuche = (int) Astrie.Speicher.lesen("besuche").zahl(0) + 1;
            Astrie.Speicher.schreiben("besuche", besuche);
            System.out.println("Besuch Nummer " + besuche); // landet im Mod-Log

            Astrie.Untertitel.zeigen("Hallo aus Java! Das ist dein " + besuche + ". Besuch.", 3500, "Astrie");
            Astrie.warten(3800);
            Astrie.Untertitel.zeigen(GRUESSE[(int) (Math.random() * GRUESSE.length)], 3500, "Astrie");
        });

        Astrie.on("kiai", daten -> {
            if (!"start".equals(daten.text("type", ""))) return;
            Astrie.Untertitel.zeigen("Kiai! Los geht’s!", 2000, "Astrie");
            try {
                Astrie.Audio.abspielen("notification-done");
            } catch (AstrieFehler fehler) {
                // z. B. wenn „Audio erlaubnis“ in den Einstellungen aus ist
                Astrie.warn(fehler.getMessage());
            }
        });

        // Alle 10 Minuten eine kleine Pause-Erinnerung.
        Astrie.alle(10 * 60 * 1000, () ->
            Astrie.Untertitel.zeigen("Kleine Pause? Kurz strecken tut gut.", 4000, "Astrie"));
    }
}
