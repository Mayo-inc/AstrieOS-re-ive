package astrie;

/** AstrieOS hat einen Aufruf abgelehnt (fehlende Erlaubnis, Limit, ungültiger Wert …). */
public class AstrieFehler extends RuntimeException {
    public AstrieFehler(String nachricht) {
        super(nachricht);
    }
}
