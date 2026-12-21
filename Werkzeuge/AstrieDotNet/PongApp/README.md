# Pong als Android-App

Dasselbe Spiel wie die Mod `Res/Mods/pong` – auch dieselbe Datei `Pong.cs` –, nur ohne Browser.

```sh
./werkzeuge.sh /pfad/AstrieWerkzeuge                                  # einmal: .NET 11, maui-android, Android-SDK, JDK
ASTRIE_WERKZEUGE=/pfad/AstrieWerkzeuge ./bauen.sh --installieren      # bin/pong.apk, per USB aufs Handy
```

| Teil | Wo |
|---|---|
| Spiel | `Res/Mods/pong/Pong.cs` (unverändert) |
| Engine-Kern | `../Astrie.Spiel` (unverändert) |
| Seite, Menüs, Pause-Knopf | `../Astrie.Spiel.Maui/SpielSeite.cs` (MAUI). `Auftrag(spiel => …)` bringt Arbeit von anderen Threads (etwa einem WebView) auf den Zeichen-Thread. |
| Zeichnen und Finger | `../Astrie.Spiel.Maui/Android` (OpenGL ES 3, eigener Zeichen-Thread, gleiche Shader wie im Web) |
| `Astrie.Audio`, `Astrie.Speicher` | `AndroidWirt.cs` – alle anderen `Astrie.*`-Funktionen gibt es nur in AstrieOS |

Messen: `adb shell setprop log.tag.AstrieSpiel DEBUG`, App neu starten, `adb logcat -s AstrieSpiel`.

## Messung vom 20.12.2026 (Galaxy S10+, Android 12)

Kaltstart bis zum ersten Bild 0,60 bis 0,71 s (5 Starts), rund 60 FPS, Prozessorzeit etwa 1 ms je Bild, längste Lücke
je 240 Bilder 21 bis 42 ms, 165 MB Arbeitsspeicher, APK 20 MB. Dasselbe Spiel in AstrieOS in Chrome: 60 FPS, Start des
Spiels 0,9 bis 1,9 s (ohne das Laden von AstrieOS).
