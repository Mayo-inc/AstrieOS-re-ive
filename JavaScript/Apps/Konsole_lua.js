/* Konsole – Lua 5.4 zum Ausprobieren (Befehl `lua` in der Konsole). Läuft als eigener Worker.
 *
 * Gleiche Laufzeit wie die Lua-Mods (wasmoon, Res/Laufzeit/Lua), aber ohne astrie.*-API: Hier wird nur
 * gerechnet und ausprobiert. print() und Fehler gehen als Nachricht zurück an die Konsole.
 * Hängt ein Skript (Endlosschleife), beendet die Konsole den Worker bei Strg+C und startet einen neuen.
 *
 * Nachrichten:  → { id, code, name }           ← { id, art: 'aus', text } · { id, art: 'fertig', wert, fehler } · { art: 'bereit' }
 *               → { id, pruefen, name } (Astrie Code: nur Syntax prüfen)  ← { id, art: 'pruefung', fehler } */
'use strict';
self.setImmediate ??= fn => setTimeout(fn, 0);
importScripts('/Res/Laufzeit/Lua/wasmoon.js');

let engine = null;
let aktuell = null;

const text = wert => {
    if (wert === undefined || wert === null) return 'nil';
    if (typeof wert === 'object') {
        try { return JSON.stringify(wert); } catch { return String(wert); }
    }
    return String(wert);
};

const bereit = (async () => {
    const factory = new self.wasmoon.LuaFactory('/Res/Laufzeit/Lua/glue.wasm');
    engine = await factory.createEngine({ enableProxy: false });
    engine.global.set('print', (...werte) => {
        self.postMessage({ id: aktuell, art: 'aus', text: werte.map(text).join('\t') });
    });
    // io.write ohne Zeilenumbruch gibt es im Browser nicht – wie print behandeln
    await engine.doString('io = io or {}; io.write = function(...) print(...) end; os.exit = function() error("os.exit gibt es hier nicht – tippe exit") end');
    self.postMessage({ art: 'bereit' });
})();

self.onmessage = async event => {
    const { id, code, name, pruefen } = event.data || {};
    await bereit;
    // Astrie Code: nur übersetzen, nicht ausführen → Syntaxfehler mit Zeile („main.lua:12: … near 'end'“)
    if (typeof pruefen === 'string') {
        try {
            engine.global.set('__pruef_code', pruefen);
            engine.global.set('__pruef_name', `=${String(name || 'datei').slice(0, 80)}`);
            const fehler = await engine.doString('local f, e = load(__pruef_code, __pruef_name, "t") __pruef_code = nil return e');
            self.postMessage({ id, art: 'pruefung', fehler: fehler ?? null });
        } catch (fehler) {
            self.postMessage({ id, art: 'pruefung', fehler: String(fehler?.message || fehler) });
        }
        return;
    }
    aktuell = id;
    try {
        // Wie die echte Lua-REPL: erst als Ausdruck versuchen („1 + 2“ zeigt 3), sonst als Anweisung
        let wert;
        let alsAusdruck = !/^\s*(local\s|function\s|for\s|while\s|if\s|repeat\b|return\b|do\b)/.test(code) && !code.includes('\n');
        if (alsAusdruck) {
            try {
                wert = await engine.doString(`return ${code}`);
            } catch (fehler) {
                if (/syntax|unexpected|expected|near/i.test(String(fehler?.message || fehler))) alsAusdruck = false;
                else throw fehler;
            }
        }
        if (!alsAusdruck) wert = await engine.doString(code);
        self.postMessage({ id, art: 'fertig', wert: wert === undefined ? undefined : text(wert), name });
    } catch (fehler) {
        self.postMessage({ id, art: 'fertig', fehler: String(fehler?.message || fehler).replace(/^\[string "[^"]*"\]:/, `${name || 'eingabe'}:`) });
    }
};
