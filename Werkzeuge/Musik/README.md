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

`--autostart` legt eine Kopie nach `~/.local/share/astrieos/`. Nach einem Update also den alten Helfer beenden und den Befehl einmal neu ausführen.

## Texte aus LiMusic

LiMusic sucht selbst nach Liedtexten, oft mit Zeiten für jedes Wort. Spielt LiMusic, nimmt AstrieOS diesen Text und fragt LRCLIB
nur, wenn es keinen gibt. Der Helfer liest dafür `~/.local/share/com.limusic.desktop/limusic.sqlite`: nur lesend, und nur die
Tabellen mit Liedern und Texten (`listen_songs`, `lyrics_cache`). Geprüft mit LiMusic 1.5.0. In LiMusic müssen Songtexte an sein.

## Der Text kommt zu früh oder zu spät?

Viele Programme melden ihre Position nur ab und zu, LiMusic etwa alle 3 Sekunden. Der Helfer rechnet dazwischen selbst weiter.
Direkt nach dem Start oder nach dem Spulen im anderen Programm braucht er dafür bis zu 3 Sekunden. Bleibt immer ein kleiner Rest,
stellst du ihn in AstrieOS unter Lyrics → **Programme** → Zeit für alle Lieder aus diesem Programm ein.

## Was er darf

- Er hört nur auf `127.0.0.1:47810`. Andere Geräte erreichen ihn nicht, und andere Webseiten bekommen keine Antwort.
- Er nennt AstrieOS auch die Adresse des Covers. Das Bild lädt der Browser dann direkt vom Anbieter (bei LiMusic: Google).
- Er schickt selbst nichts ins Internet. AstrieOS fragt mit Titel, Künstler und Länge bei LRCLIB nach dem Text, außer LiMusic hat schon einen.
- Er kann im laufenden Lied an eine Stelle springen, abspielen, anhalten und ein Lied vor oder zurück gehen, wenn du in AstrieOS die Tasten drückst. Sonst steuert er nichts.
- Browser sind in AstrieOS anfangs aus, weil dort auch jedes Video als „Lied“ zählt.

Windows und macOS gehen noch nicht.
