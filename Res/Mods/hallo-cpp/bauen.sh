#!/usr/bin/env bash
# Baut die Mod: src/**/*.cpp → mod.wasm (neben mod.json, die führt AstrieOS aus) und build/mod-paket/<ordner>.zip zum Installieren.
#
#   bash bauen.sh           fertige Mod (klein und schnell)
#   bash bauen.sh debug     mit Funktionsnamen und Prüfungen – Abstürze sind dann lesbar
#
# Nimmt em++ (Emscripten), wenn es installiert ist. Sonst baut es im offiziellen Emscripten-Container mit Podman oder
# Docker; dann musst du nichts weiter installieren.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
MODUS=${1:-fertig}
NAME=${MOD_NAME:-$(basename "$PWD")}
BILD=docker.io/emscripten/emsdk:7.0.5

if ! command -v em++ >/dev/null; then
    for c in podman docker; do
        command -v "$c" >/dev/null || continue
        # Dateien sollen dir gehören: Podman bildet dich auf root im Container ab, Docker braucht deine Nutzer-ID.
        nutzer=(); [ "$c" = docker ] && nutzer=(-u "$(id -u):$(id -g)")
        exec "$c" run --rm "${nutzer[@]}" --security-opt label=disable -e MOD_NAME="$NAME" -v "$PWD:/src" -w /src "$BILD" bash bauen.sh "$MODUS"
    done
    echo "Zum Bauen brauchst du Emscripten (https://emscripten.org), Podman oder Docker." >&2
    exit 1
fi

if [ "$MODUS" = debug ]; then OPT=(-O1 -g2 -sASSERTIONS=1 -sSTACK_OVERFLOW_CHECK=1 -D_LIBCPP_HARDENING_MODE=_LIBCPP_HARDENING_MODE_DEBUG)
else OPT=(-Oz); fi

mapfile -d '' QUELLEN < <(find src -name '*.cpp' -print0 | sort -z)

# -fexceptions, nicht -fwasm-exceptions: Damit übersetzt der Compiler try + co_await in Schleifen falsch.
# STANDALONE_WASM + --no-entry: nur ein .wasm, kein JavaScript von Emscripten. Die Verbindung zu AstrieOS steckt in sdk/astrie.hpp.
em++ "${QUELLEN[@]}" -o mod.wasm -std=c++23 -Isdk -Wall -Wextra -fexceptions "${OPT[@]}" \
    -sSTANDALONE_WASM --no-entry -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=512MB -sSTACK_SIZE=512KB

# Paket: mod.json, mod.wasm, Quelltext, dazu cover.* und assets/
python3 - "$NAME" <<'PY'
import sys, zipfile
from pathlib import Path
ziel = Path('build/mod-paket') / f'{sys.argv[1]}.zip'
ziel.parent.mkdir(parents=True, exist_ok=True)
dateien = [Path('mod.json'), Path('mod.wasm'), *sorted(Path('.').glob('cover.*'))]
for ordner in ('src', 'assets'):
    dateien += sorted(p for p in Path(ordner).rglob('*') if p.is_file())
with zipfile.ZipFile(ziel, 'w', zipfile.ZIP_DEFLATED) as z:
    for datei in dateien:
        z.write(datei, datei.as_posix())
print(f'mod.wasm: {Path("mod.wasm").stat().st_size / 1024:.0f} KB · Mod-Paket: {ziel}')
PY
