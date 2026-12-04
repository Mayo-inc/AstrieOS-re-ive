#!/bin/bash
# Baut /Res/Lib/three/astrie-three.min.js aus Three.js (npm) – ein ES-Modul, minifiziert.
# Aufruf: Werkzeuge/Three/bauen.sh [version]   (Standard: die Version unten)
set -euo pipefail
VERSION="${1:-0.187.0}"
HIER="$(cd "$(dirname "$0")" && pwd)"
ZIEL="$HIER/../../Res/Lib/three"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$TMP"
npm init -y >/dev/null
npm install --silent "three@$VERSION" esbuild@0.28 >/dev/null
cp "$HIER/eintrag.js" .
npx esbuild eintrag.js --bundle --format=esm --minify --legal-comments=none --target=es2022 --outfile="$ZIEL/astrie-three.min.js"
cp node_modules/three/LICENSE "$ZIEL/LICENSE"
echo "$VERSION" > "$ZIEL/VERSION"
ls -la "$ZIEL"
