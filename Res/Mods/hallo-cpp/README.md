# Hallo C++ – Vorlage für AstrieOS-Mods in C++

```sh
bash bauen.sh          # fertige Mod
bash bauen.sh debug    # größer, dafür mit Funktionsnamen und Prüfungen beim Fehlersuchen
```

Braucht [Emscripten](https://emscripten.org) (`em++`), **oder** nur Podman bzw. Docker: Dann baut das Skript im
offiziellen Emscripten-Container (lädt beim ersten Mal, belegt etwa 2,4 GB). Unter Windows mit Docker Desktop:

```sh
docker run --rm -v "%cd%:/src" -w /src -e MOD_NAME=meine-mod emscripten/emsdk:7.0.5 bash bauen.sh
```

- `mod.wasm`: die gebaute Mod (führt AstrieOS aus, mit committen)
- `build/mod-paket/<ordner>.zip`: in AstrieOS unter Einstellungen → Modding → Mod installieren

Deine Mod steht in `src/` (alle `.cpp` darin werden gebaut). `sdk/astrie.hpp` ist das SDK, eine einzige Datei. Für eine
eigene Mod `mod.json` (id, name) anpassen. Bilder und Töne kommen nach `assets/`. Veröffentlichen: Topic `astrieos-mod`
und ein Release, siehe MODDING.md → C++ im AstrieOS-Repo.
