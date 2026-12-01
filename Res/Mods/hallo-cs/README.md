# Hallo C# – Vorlage für AstrieOS-Mods in C#

```sh
dotnet build -c Release
```

- `HalloCs.dll`: die gebaute Mod (führt AstrieOS aus, mit committen)
- `bin/mod-paket/hallo-cs.zip`: in AstrieOS unter Einstellungen → Modding → Mod installieren

Deine Mod steht in `Program.cs`. `lib/Astrie.Sdk.dll` ist das SDK (nur Referenz, steckt schon in
AstrieOS). Für eine eigene Mod `mod.json` (id, name, einstieg) sowie `AssemblyName` und `ModPaketName`
im .csproj anpassen. Veröffentlichen: Topic `astrieos-mod` und ein Release, siehe MODDING.md im AstrieOS-Repo.
