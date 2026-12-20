# Pong – Beispiel und Vorlage für Spiele in C#

```sh
dotnet build -c Release
```

- `Pong.dll`: das gebaute Spiel (führt AstrieOS aus, mit committen)
- `bin/mod-paket/pong.zip`: in AstrieOS unter Einstellungen → Modding → Mod installieren

Das Spiel steht in `Program.cs`. `lib/Astrie.Spiel.dll` (Engine) und `lib/Astrie.Sdk.dll` sind nur Referenzen, beide
stecken schon in AstrieOS. Für ein eigenes Spiel `mod.json` (id, name, einstieg, spiel) sowie `AssemblyName` und
`ModPaketName` im .csproj anpassen. Anleitung: MODDING.md → Spiele im AstrieOS-Repo.
