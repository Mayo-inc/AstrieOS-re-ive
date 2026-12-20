# JavaScript – was wo liegt

| Ordner | Was drin ist | Dateien |
|---|---|---|
| `System/` | Das Fundament: Fenster, Speicher, Konten, Popups, Sounds, Laden, Updates, Debug | `Window_system`, `Ui_runtime`, `ui`, `Render_kern`, `Nutzerspeicher`, `Nutzerkonto`, `popup`, `Soundeffekt`, `Animationen`, `Wurfphysik`, `Lauftext`, `Ladenoverlay`, `Update_herunterladen`, `Hosting`, `kernel-died`, `Debug-menu` |
| `Desktop/` | Der klassische Re-ive!-Desktop: Taskleiste, Menü, Gretter (Anmeldung), Benachrichtigungen, Untertitel | `Menue`, `Taskleiste` (Stile der Taskleiste, + `Taskleiste_extras`, `Taskleiste_flaechen`), `Fensterleiste`, `Gretter`, `toggle`, `Nutzeruhr`, `Hintergrund-tracking`, `Benachrichtigen`, `Untertitel_system`, `Erfolg_animation` |
| `Apps/` | Apps mit eigenem Fenster | `Browser`, `Dateimanager`, `Einstellungen`, `Erfolgen`, `Markdown_changelog`, `Rueckblick`, `Sternwarte` (+ `Astronomie`), `Klangkasten` (+ `Klangkasten_klang`), `Modwerkstatt` (+ `Modwerkstatt_bloecke`), `Sicherung` |
| `Medien/` | Musik, osu!, Videos, 3D | `Mediaplayer` (Wiedergabe), `Musik_extras` (Warteschlange, Listen, Timer), `Fenster_player`, `Osu`, `Storyboard`, `Modell_viewer` |
| `Orbit/` | Der Desktop-Manager Orbit [in-dev] | `Orbit` (Kern) und `Orbit_*` (Bühne, Desktop, Einstellungen, Sternbilder, Takt, Wurf …) |
| `Expressive/` | Der Desktop-Manager Expressive (Material 3 Expressive) | `Expressive` (Fenster, Startbildschirm, Leiste, Blätter), `Expressive_hintergrund` (Formen-Hintergrund und Editor), `Expressive_system` (Anmeldung, Sperrbildschirm, Lautstärke, Rechtsklick auf Dateien) |
| `Touch/` | Die Oberfläche fürs Handy | `Touch` (Kern), `Touch_material`, `Touch_orbit`, `Touch_sticker`, `Touch_expressive` (+ `Touch_expressive_animation`), `Touch_gesten` |
| `TV/` | Big Screen: TV-Modus mit Controller | `TV_modus`, `TV_ansichten`, `TV_tastatur`, `Controller` |
| `Astrie framework/` | Eigene Engine-Schicht: GPU-Rendern, 3D, Mods (Kern, Worker, Avatar) und die Modding-Doku | siehe [Astrie framework/README.md](Astrie%20framework/README.md) |

## Neue Datei?

1. In den passenden Ordner legen. Gehört sie zu einem Bereich (Orbit, Touch, TV), dann dorthin, sonst nach Art
   (Fundament → `System/`, App mit Fenster → `Apps/`, Musik/Video → `Medien/`).
2. In `index.html` einbinden (oder als `scriptUrls` in `System/ui.js`, wenn sie erst beim Öffnen laden soll).
3. In `service-worker.js` in die Liste `APP_SHELL` eintragen, damit sie offline da ist.

Pfade immer vollständig ab der Wurzel schreiben (`/JavaScript/Medien/Mediaplayer.js`). Die Reihenfolge der
`<script>`-Tags in `index.html` zählt (z. B. `Render_kern` und `Window_system` ganz vorn): Eine neue Datei kommt
hinter die Dateien, die sie benutzt.
