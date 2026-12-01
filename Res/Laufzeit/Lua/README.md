# Lua-Laufzeit für Mods

[wasmoon](https://github.com/ceifa/wasmoon) 1.16.0 (MIT, siehe LICENSE): das offizielle Lua 5.4 als WebAssembly.

- `wasmoon.js` = `dist/index.js` aus dem npm-Paket, unverändert
- `glue.wasm` = `dist/glue.wasm`

Wird nur im Mod-Worker geladen (`JavaScript/Astrie framework/Mod_worker.js`), und nur wenn eine Lua-Mod startet.
Aktualisieren: `npm pack wasmoon`, die beiden Dateien ersetzen und die Version hier eintragen.
