#!/usr/bin/env bash
# Baut die Pong-App. Braucht den Werkzeug-Ordner (.NET 11 + maui-android, Android-SDK, JDK), siehe README.md.
#   ASTRIE_WERKZEUGE=/pfad/AstrieWerkzeuge ./bauen.sh                 → bin/pong.apk
#   ASTRIE_WERKZEUGE=/pfad/AstrieWerkzeuge ./bauen.sh --installieren  auch aufs angeschlossene Handy
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
: "${ASTRIE_WERKZEUGE:?Pfad zum Ordner AstrieWerkzeuge setzen}"
source "$ASTRIE_WERKZEUGE/umgebung.sh"
dotnet publish -c Release --nologo -v quiet
cp "$(find bin/Release -path '*publish*' -name '*-Signed.apk' | head -1)" bin/pong.apk
ls -lh bin/pong.apk
[ "${1:-}" != --installieren ] || adb install -r bin/pong.apk
