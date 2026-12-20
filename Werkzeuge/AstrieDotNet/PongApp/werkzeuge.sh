#!/usr/bin/env bash
# Lädt alles zum Bauen der Android-App in einen eigenen Ordner (etwa 1,6 GB Download, 4 bis 6 GB entpackt).
# Am System ändert sich nichts; den Ordner löschen entfernt alles wieder.
#   ./werkzeuge.sh /pfad/AstrieWerkzeuge
# Dabei stimmst du der Lizenz des Android-SDK zu: https://developer.android.com/studio/terms
set -euo pipefail
HIER=$(dirname "$(readlink -f "$0")")
ZIEL=$(realpath -m "${1:?Zielordner angeben}")
mkdir -p "$ZIEL"/{tmp,nuget,cli,android-sdk,jdk}
cat > "$ZIEL/umgebung.sh" <<ENDE
# Benutzen: source umgebung.sh
export ASTRIE_WERKZEUGE="$ZIEL"
export DOTNET_ROOT="\$ASTRIE_WERKZEUGE/dotnet" DOTNET_CLI_HOME="\$ASTRIE_WERKZEUGE/cli" NUGET_PACKAGES="\$ASTRIE_WERKZEUGE/nuget" TMPDIR="\$ASTRIE_WERKZEUGE/tmp"
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
export ANDROID_HOME="\$ASTRIE_WERKZEUGE/android-sdk" AndroidSdkDirectory="\$ASTRIE_WERKZEUGE/android-sdk" JAVA_HOME="\$ASTRIE_WERKZEUGE/jdk" JavaSdkDirectory="\$ASTRIE_WERKZEUGE/jdk"
export PATH="\$DOTNET_ROOT:\$PATH"
ENDE
source "$ZIEL/umgebung.sh"
if [ ! -x "$DOTNET_ROOT/dotnet" ]; then
    curl -fsSL https://dot.net/v1/dotnet-install.sh -o "$TMPDIR/dotnet-install.sh"
    bash "$TMPDIR/dotnet-install.sh" --channel 11.0 --install-dir "$DOTNET_ROOT" --no-path
fi
dotnet workload list | grep -q maui-android || dotnet workload install maui-android
cd "$HIER"
dotnet build -t:InstallAndroidDependencies -f net11.0-android -p:AndroidSdkDirectory="$AndroidSdkDirectory" -p:JavaSdkDirectory="$JavaSdkDirectory" -p:AcceptAndroidSDKLicenses=True
du -sh "$ZIEL"
