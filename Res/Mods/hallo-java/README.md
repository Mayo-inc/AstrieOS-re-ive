# Hallo Java – Vorlage für AstrieOS-Mods in Java

```sh
./gradlew modPaket
```

- `mod.js`: die von TeaVM übersetzte Mod (führt AstrieOS aus, mit committen)
- `build/mod-paket/hallo-java.zip`: in AstrieOS unter Einstellungen → Modding → Mod installieren

Deine Mod steht in `src/main/java/hallo/HalloJava.java`. Das SDK liegt in `src/main/java/astrie/`
(nicht ändern). Für eine eigene Mod `mod.json` (id, name …) und `mainClass` in `build.gradle.kts`
anpassen. Veröffentlichen: Topic `astrieos-mod` und ein Release, siehe MODDING.md im AstrieOS-Repo.
