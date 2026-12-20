#!/usr/bin/env bash
# Baut den Tempo-Test der Spiel-Engine und liefert ihn auf http://localhost:8095 aus.
#   ./starten.sh            bauen, prüfen, ausliefern
#   ./starten.sh --nur-bauen
#   ADRESSE=0.0.0.0 ./starten.sh   auch fürs Handy im selben WLAN (oder: adb reverse tcp:8095 tcp:8095)
# Braucht nur das .NET SDK, keinen Workload. Ändert nichts an Res/Laufzeit.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
ZIEL=bin/web

dotnet run --project Nativ -c Release
dotnet publish Host -c Release -o bin/pub --nologo -v quiet
rm -rf "$ZIEL"
mkdir -p "$ZIEL"
cp -r bin/pub/wwwroot/_framework "$ZIEL/"
cp web/* "../../../JavaScript/Astrie framework/Spiel_zeichner.js" Testspiel/bin/Release/net10.0/Testspiel.dll "$ZIEL/"
[ "${1:-}" = --nur-bauen ] || exec python3 server.py "$ZIEL" "${PORT:-8095}" "${ADRESSE:-127.0.0.1}"
