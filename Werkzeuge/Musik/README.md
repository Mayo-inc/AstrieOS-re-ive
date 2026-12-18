# Musik-Helfer

Zeigt Lyrics in AstrieOS auch zu Musik aus anderen Programmen: YouTube Music, Spotify, VLC und alles, was sich unter Linux
mit den Medientasten steuern lässt (MPRIS).

Eine Webseite darf nicht sehen, was andere Programme spielen. Darum läuft dieses kleine Programm auf deinem PC und sagt es AstrieOS.

## Einrichten

1. `playerctl` installieren: `sudo dnf install playerctl` (Fedora, Nobara), `sudo apt install playerctl` (Ubuntu, Mint) oder `sudo pacman -S playerctl` (Arch).
2. Starten:

   ```sh
   python3 astrie_musik.py --autostart
   ```

3. In AstrieOS: Lyrics → **Programme** → einschalten. Fragt der Browser nach Zugriff auf dieses Gerät, erlauben.

| Was | Befehl |
|---|---|
| Nur dieses Mal | `python3 astrie_musik.py` |
| Autostart abschalten | `python3 astrie_musik.py --autostart-weg` |
| AstrieOS auf einer eigenen Adresse | `python3 astrie_musik.py --erlauben https://mein-server.de` |

`--autostart` legt eine Kopie nach `~/.local/share/astrieos/`. Nach einem Update also einmal neu ausführen.

## Was er darf

- Er hört nur auf `127.0.0.1:47810`. Andere Geräte erreichen ihn nicht, und andere Webseiten bekommen keine Antwort.
- Er schickt selbst nichts ins Internet. AstrieOS fragt mit Titel, Künstler und Länge bei LRCLIB nach dem Text.
- Er kann im laufenden Lied an eine Stelle springen, wenn du in AstrieOS auf eine Zeile klickst. Sonst steuert er nichts.
- Browser sind in AstrieOS anfangs aus, weil dort auch jedes Video als „Lied“ zählt.

Windows und macOS gehen noch nicht.
