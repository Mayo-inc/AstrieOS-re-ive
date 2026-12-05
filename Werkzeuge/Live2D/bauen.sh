#!/bin/bash
# Holt alles, was der Avatar (Live2D + Face-Tracking, JavaScript/Astrie framework/Avatar.js) braucht:
#   → Res/Lib/live2d/     pixi.js 6 (MIT), pixi-live2d-display 0.4 nur Cubism 4 (MIT),
#                         Live2D Cubism Core („Redistributable Code“ der Live2D Proprietary Software License)
#   → Res/Lib/mediapipe/  MediaPipe Tasks Vision (Apache 2.0) + Face-Landmarker-Modell
# Alles lädt erst, wenn eine Mod den Avatar benutzt (Tracking erst, wenn die Kamera an ist).
# Aufruf: Werkzeuge/Live2D/bauen.sh
set -euo pipefail
PIXI=6.5.10
LIVE2D=0.4.0
MEDIAPIPE=1.3.0
HIER="$(cd "$(dirname "$0")" && pwd)"
LIB="$HIER/../../Res/Lib"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$TMP"
npm init -y >/dev/null
npm install --silent --ignore-scripts "pixi.js@$PIXI" "pixi-live2d-display@$LIVE2D" "@mediapipe/tasks-vision@$MEDIAPIPE" >/dev/null

rm -rf "$LIB/live2d" "$LIB/mediapipe"
mkdir -p "$LIB/live2d" "$LIB/mediapipe"

cp node_modules/pixi.js/dist/browser/pixi.min.js "$LIB/live2d/"
cp node_modules/pixi-live2d-display/dist/cubism4.min.js "$LIB/live2d/pixi-live2d-display.min.js"
cp node_modules/pixi.js/LICENSE "$LIB/live2d/LICENSE-pixi"
cp node_modules/pixi-live2d-display/LICENSE "$LIB/live2d/LICENSE-pixi-live2d-display"
curl -fsSL -o "$LIB/live2d/live2dcubismcore.min.js" https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js
cat > "$LIB/live2d/LICENSE-cubism-core.md" <<'EOF'
live2dcubismcore.min.js – Live2D Cubism Core, (C) Live2D Inc.
Weitergegeben als „Redistributable Code“ nach der Live2D Proprietary Software License Agreement:
https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html
Für Live2D-Modelle selbst gelten die Lizenzen ihrer Ersteller.
EOF
printf 'pixi.js %s\npixi-live2d-display %s\n' "$PIXI" "$LIVE2D" > "$LIB/live2d/VERSION"

cp node_modules/@mediapipe/tasks-vision/vision_bundle.mjs "$LIB/mediapipe/"
mkdir -p "$LIB/mediapipe/wasm"
cp node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm "$LIB/mediapipe/wasm/"
cp node_modules/@mediapipe/tasks-vision/LICENSE "$LIB/mediapipe/LICENSE"
curl -fsSL -o "$LIB/mediapipe/face_landmarker.task" https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
echo "$MEDIAPIPE" > "$LIB/mediapipe/VERSION"

du -sh "$LIB/live2d" "$LIB/mediapipe"
