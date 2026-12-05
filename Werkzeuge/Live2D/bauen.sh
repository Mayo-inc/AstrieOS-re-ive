#!/bin/bash
# Holt alles, was der Avatar (Live2D + Face-Tracking, JavaScript/Astrie framework/Avatar.js) braucht:
#   → Res/Lib/live2d/     PixiJS 8 (MIT), untitled-pixi-live2d-engine (MIT, Cubism 2–5),
#                         Live2D Cubism Core 6 aus dem offiziellen Cubism SDK for Web
#                         („Redistributable Code“ der Live2D Proprietary Software License)
#   → Res/Lib/mediapipe/  MediaPipe Tasks Vision (Apache 2.0) + Face-Landmarker-Modell
# Alles lädt erst, wenn eine Mod den Avatar benutzt (Tracking erst, wenn die Kamera an ist).
#
# Cubism 2 (.model.json + .moc): braucht live2d.min.js aus dem alten Cubism 2 SDK. Die Datei ist proprietär
# (Live2D Inc.), wird seit 2019 nicht mehr verteilt und AstrieOS liefert sie NICHT mit. Normalerweise wählt jede
# Person ihre eigene Datei in der Avatar-Leiste (Modell → „Cubism-2-Laufzeit hinzufügen…“, bleibt im Browser).
# Nur zum lokalen Testen:  CUBISM2=1 Werkzeuge/Live2D/bauen.sh  (steht in .gitignore – nicht committen/deployen)
# Aufruf: Werkzeuge/Live2D/bauen.sh
set -euo pipefail
PIXI=8.23.0
ENGINE=1.5.1
CUBISM_SDK=5-r.5
MEDIAPIPE=1.3.0
HIER="$(cd "$(dirname "$0")" && pwd)"
LIB="$HIER/../../Res/Lib"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$TMP"
npm init -y >/dev/null
npm install --silent --ignore-scripts "pixi.js@$PIXI" "untitled-pixi-live2d-engine@$ENGINE" "@mediapipe/tasks-vision@$MEDIAPIPE" >/dev/null

rm -rf "$LIB/live2d" "$LIB/mediapipe"
mkdir -p "$LIB/live2d" "$LIB/mediapipe"

cp node_modules/pixi.js/dist/pixi.min.js "$LIB/live2d/"
cp node_modules/untitled-pixi-live2d-engine/dist/cubism.min.js "$LIB/live2d/live2d-engine-cubism.min.js"   # Cubism 3–5
cp node_modules/untitled-pixi-live2d-engine/dist/index.min.js "$LIB/live2d/live2d-engine.min.js"          # Cubism 2–5
cp node_modules/pixi.js/LICENSE "$LIB/live2d/LICENSE-pixi"
cp node_modules/untitled-pixi-live2d-engine/LICENSE "$LIB/live2d/LICENSE-live2d-engine"

# Cubism Core: die Datei unter cubism.live2d.com/sdk-web/cubismcore/ ist noch 5.1 (moc3 bis v5).
# Modelle aus dem Cubism Editor 5.3 (moc3 v6) brauchen Core 6 – die gibt es nur im SDK-Download.
curl -fsSL -o sdk.zip "https://cubism.live2d.com/sdk-web/bin/CubismSdkForWeb-$CUBISM_SDK.zip"
python3 -I -c "
import sys, zipfile
z = zipfile.ZipFile('sdk.zip')
for name in z.namelist():
    if name.endswith('/Core/live2dcubismcore.min.js'):
        open(sys.argv[1], 'wb').write(z.read(name))
        break
else:
    sys.exit('Core nicht im SDK gefunden')
" "$LIB/live2d/live2dcubismcore.min.js"
cat > "$LIB/live2d/LICENSE-cubism-core.md" <<EOF
live2dcubismcore.min.js – Live2D Cubism Core (aus Cubism SDK for Web $CUBISM_SDK), (C) Live2D Inc.
Weitergegeben als „Redistributable Code“ nach der Live2D Proprietary Software License Agreement:
https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html
Für Live2D-Modelle selbst gelten die Lizenzen ihrer Ersteller.
EOF

if [ "${CUBISM2:-0}" = "1" ]; then
    curl -fsSL -o "$LIB/live2d/live2d.min.js" https://cdn.jsdelivr.net/gh/dylanNew/live2d/webgl/Live2D/lib/live2d.min.js
    echo "Cubism 2: live2d.min.js geholt – nur lokal benutzen, nicht weitergeben (proprietär, siehe oben)"
fi
printf 'pixi.js %s\nuntitled-pixi-live2d-engine %s\nCubism SDK for Web %s\n' "$PIXI" "$ENGINE" "$CUBISM_SDK" > "$LIB/live2d/VERSION"

cp node_modules/@mediapipe/tasks-vision/vision_bundle.mjs "$LIB/mediapipe/"
mkdir -p "$LIB/mediapipe/wasm"
cp node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm "$LIB/mediapipe/wasm/"
cp node_modules/@mediapipe/tasks-vision/LICENSE "$LIB/mediapipe/LICENSE"
curl -fsSL -o "$LIB/mediapipe/face_landmarker.task" https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
echo "$MEDIAPIPE" > "$LIB/mediapipe/VERSION"

du -sh "$LIB/live2d" "$LIB/mediapipe"
