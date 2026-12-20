#!/usr/bin/env bash
# Baut die .NET-Laufzeit für C#-Mods und das SDK für die Mod-Vorlage.
#   → Res/Laufzeit/DotNet/          (dotnet.js + WebAssembly, lädt Mod_worker.js nur für C#-Mods)
#   → Res/Mods/hallo-cs/lib/        (Astrie.Sdk.dll + Doku, Referenz für Mod-Projekte)
#   → Res/Mods/pong/lib/            (dazu Astrie.Spiel.dll, Referenz für Spiele)
# Braucht das .NET 10 SDK. Den Workload „wasm-tools“ braucht es nicht.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
REPO=$(cd ../.. && pwd)
ZIEL="$REPO/Res/Laufzeit/DotNet"
VORLAGE="$REPO/Res/Mods/hallo-cs/lib"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

dotnet publish AstrieHost -c Release -o "$TMP/pub" --nologo -v quiet
rm -rf "$ZIEL"
mkdir -p "$ZIEL" "$VORLAGE"
cp "$TMP/pub/wwwroot/_framework/"* "$ZIEL/"
cp LIZENZ-DOTNET.txt "$ZIEL/LICENSE.TXT"
cp README-LAUFZEIT.md "$ZIEL/README.md"
# Stempel in die Adresse, sonst behalten Browser nach einem Update die alte dotnet.js (testen.py prüft ihn)
STAND=$(sha256sum "$ZIEL/dotnet.js" | cut -c1-8)
sed -i "s/const STAND = '[0-9a-f]\{8\}';/const STAND = '$STAND';/" "$REPO/JavaScript/Astrie framework/Mod_worker.js"

dotnet build Astrie.Sdk -c Release -o "$TMP/sdk" --nologo -v quiet
cp "$TMP/sdk/Astrie.Sdk.dll" "$TMP/sdk/Astrie.Sdk.xml" "$VORLAGE/"

SPIEL="$REPO/Res/Mods/pong/lib"
mkdir -p "$SPIEL"
dotnet build Astrie.Spiel -c Release -o "$TMP/spiel" --nologo -v quiet
cp "$TMP/sdk/Astrie.Sdk.dll" "$TMP/sdk/Astrie.Sdk.xml" "$TMP/spiel/Astrie.Spiel.dll" "$TMP/spiel/Astrie.Spiel.xml" "$SPIEL/"

echo "Laufzeit: $(du -sh "$ZIEL" | cut -f1) in $ZIEL"
