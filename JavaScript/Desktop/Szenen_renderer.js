/* AstrieOS – Astrie Wallpaper, Stufe 3: eigener Renderer für Szenen aus Wallpaper Engine (WebGL2).
 *
 *   SzenenRenderer.lesen(blob | dateien)   Paket öffnen (scene.pkg, gifscene.pkg oder lose scene.json)
 *   SzenenRenderer.pruefen(paket)          was davon gezeichnet werden kann → { bilder, partikel, fehlt: [...], geht }
 *   SzenenRenderer.quelltext()             HTML-Seite für Web_wallpaper.js
 *
 * Der Renderer läuft wie ein Web-Wallpaper im abgeschotteten iframe. Pause, FPS-Stufen, Touch, Big Screen, Musik und Regler
 * kommen darum von dort. `kern` und `zeichner` benutzen nichts von außen: Ihr Quelltext wird in die Seite geschrieben.
 *
 * Schnell auf schwachen Rechnern: Wallpaper Engine zeichnet jeden Effekt in ein Zwischenbild. Hier wird aus allen Effekten eines
 * Bildes EIN Shader gebaut (e1 ruft e0 an einer verschobenen Stelle auf usw.) – ein Durchgang je Bild, nur in Bildschirmgröße.
 * Nur wo das teurer wäre (Effekte, die den vorigen mehrfach lesen) oder die Texturen nicht reichen, gibt es eine zweite Stufe mit
 * Zwischenbild. Ebenen ganz unten, die sich nicht bewegen, werden einmal gemalt und danach als fertiges Bild benutzt. Was außerhalb
 * liegt, wird ausgelassen, und steht die ganze Szene still, wird gar nicht neu gezeichnet. Werte aus der Szene werden nur dann neu
 * gelesen, wenn sich ein Regler geändert hat (`stand`).
 *
 * Nichts davon ist aus Wallpaper Engine kopiert: eigene Shader, und fehlende Standard-Texturen (Rauschen, Blüten, Punkte) entstehen hier.
 * Skripte der Szene führt Szenen_skripte.js aus, nur hier im abgeschotteten iframe. Ändern sie etwas, wird nur diese Ebene neu
 * gerechnet (`schmutzig`). Läuft ein Text-Skript nicht, schaut skriptArt() nach, ob es eine Uhr, ein Datum oder den laufenden Titel
 * zeigt. Das schreiben wir dann selbst hin. */
(() => {
    // ================================================================== Format lesen (läuft in AstrieOS und im iframe)

    function kern() {
        const dekoder = new TextDecoder();
        const MAX_TEXTUR = 16384;

        class Leser {
            constructor(bytes) { this.b = bytes; this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); this.o = 0; }
            i32() { const w = this.v.getInt32(this.o, true); this.o += 4; return w; }
            f32() { const w = this.v.getFloat32(this.o, true); this.o += 4; return w; }
            bytes(n) {
                if (n < 0 || this.o + n > this.b.length) throw new Error('Datei ist abgeschnitten.');
                const w = this.b.subarray(this.o, this.o + n);
                this.o += n;
                return w;
            }
            text(n) { return dekoder.decode(this.bytes(n)); }
            kennung() { const t = this.text(8); this.o++; return t; }              // „TEXV0005“ + Nullbyte
            nulltext() { let n = 0; while (this.b[this.o + n]) n++; const t = this.text(n); this.o++; return t; }
        }

        /** scene.pkg → Map(Name → Bytes) */
        function paketLesen(bytes) {
            const l = new Leser(bytes);
            const kopf = l.text(Math.min(64, l.i32()));
            if (!/^PKGV/.test(kopf)) throw new Error('Das ist kein Szenen-Paket.');
            const zahl = l.i32();
            if (zahl < 0 || zahl > 20000) throw new Error('Das Szenen-Paket ist beschädigt.');
            const liste = [];
            for (let i = 0; i < zahl; i++) { const n = l.i32(); if (n > 4096) throw new Error('Das Szenen-Paket ist beschädigt.'); liste.push([l.text(n), l.i32(), l.i32()]); }
            const basis = l.o;
            const aus = new Map();
            for (const [name, ab, laenge] of liste) if (ab >= 0 && laenge >= 0 && basis + ab + laenge <= bytes.length) aus.set(name, bytes.subarray(basis + ab, basis + ab + laenge));
            return aus;
        }

        function lz4(quelle, groesse) {
            const aus = new Uint8Array(groesse);
            let i = 0, o = 0;
            while (i < quelle.length) {
                const marke = quelle[i++];
                let n = marke >> 4;
                if (n === 15) { let b; do { b = quelle[i++]; n += b; } while (b === 255); }
                if (o + n > groesse) throw new Error('Textur ist beschädigt.');
                aus.set(quelle.subarray(i, i + n), o);
                i += n;
                o += n;
                if (i >= quelle.length) break;
                const zurueck = quelle[i] | quelle[i + 1] << 8;
                i += 2;
                let m = marke & 15;
                if (m === 15) { let b; do { b = quelle[i++]; m += b; } while (b === 255); }
                m += 4;
                if (!zurueck || zurueck > o || o + m > groesse) throw new Error('Textur ist beschädigt.');
                if (zurueck >= m) { aus.copyWithin(o, o - zurueck, o - zurueck + m); o += m; }
                else for (let k = 0; k < m; k++, o++) aus[o] = aus[o - zurueck];
            }
            return aus;
        }

        /** Video-Texturen enthalten eine ganze MP4. Davor steht je nach Version Verschiedenes, darum nach ihrem Anfang („ftyp“) suchen. */
        function mp4Finden(bytes, ab) {
            for (let i = ab + 4; i < Math.min(bytes.length - 4, ab + 65536); i++) {
                if (bytes[i] !== 0x66 || bytes[i + 1] !== 0x74 || bytes[i + 2] !== 0x79 || bytes[i + 3] !== 0x70) continue;
                const start = i - 4, v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
                const laenge = start >= 4 ? v.getInt32(start - 4, true) : 0;
                return bytes.subarray(start, laenge > 8 && start + laenge <= bytes.length ? start + laenge : bytes.length);
            }
            throw new Error('In der Video-Textur fehlt das Video.');
        }

        const mp4Da = (bytes, ab) => { for (let i = ab + 4; i < Math.min(bytes.length - 4, ab + 4096); i++) if (bytes[i] === 0x66 && bytes[i + 1] === 0x74 && bytes[i + 2] === 0x79 && bytes[i + 3] === 0x70) return true; return false; };
        /** .tex → { format, flags, breite, hoehe (Bild), bilder: [[{ b, h, daten() }…]], datei: steckt PNG/JPG darin?, gif } */
        function texturLesen(bytes) {
            const l = new Leser(bytes);
            if (!/^TEXV/.test(l.kennung()) || !/^TEXI/.test(l.kennung())) throw new Error('Unbekanntes Texturformat.');
            const format = l.i32(), flags = l.i32(), tb = l.i32(), th = l.i32(), breite = l.i32(), hoehe = l.i32();
            l.i32();
            const art = l.kennung();
            const version = Number(art.slice(4));
            if (!/^TEXB/.test(art) || version < 1 || version > 4) throw new Error('Unbekanntes Texturformat.');
            const zahl = l.i32();
            let datei = -1, film = 0;
            if (version >= 3) datei = l.i32();
            if (version >= 4) film = l.i32();
            // Das Feld „film“ ist nicht immer gesetzt, das Zeichen 32 schon.
            const bedingt = version >= 4 && film === 1 && !(flags & 32) && !mp4Da(bytes, l.o);        // je Stufe steht eine Bedingung davor („nur bei Regler x“)
            if (film && !bedingt || flags & 32) return { format, flags, breite, hoehe, bilder: [], gif: null, video: mp4Finden(bytes, l.o) };
            if (zahl < 1 || zahl > 1024) throw new Error('Textur ist beschädigt.');
            const bilder = [];
            for (let i = 0; i < zahl; i++) {
                const stufen = [];
                const n = l.i32();
                if (n < 1 || n > 32) throw new Error('Textur ist beschädigt.');
                for (let k = 0; k < n; k++) {
                    if (bedingt) { l.o += 8; l.nulltext(); l.o += 4; }
                    const b = l.i32(), h = l.i32();
                    if (b < 1 || h < 1 || b > MAX_TEXTUR || h > MAX_TEXTUR) throw new Error('Textur ist beschädigt.');
                    let gepackt = 0, voll = 0;
                    if (version >= 2) { gepackt = l.i32(); voll = l.i32(); }
                    const roh = l.bytes(l.i32());
                    if (gepackt && (voll < 0 || voll > b * h * 4 + 1024)) throw new Error('Textur ist beschädigt.');
                    stufen.push({ b, h, daten: () => gepackt ? lz4(roh, voll) : roh });
                }
                bilder.push(stufen);
            }
            let gif = null;
            if (flags & 4 && l.o + 13 <= bytes.length) {
                const v = Number(l.kennung().slice(4));
                const anzahl = l.i32();
                gif = { b: breite, h: hoehe, bilder: [], dauer: 0 };
                if (v >= 3) { gif.b = l.i32(); gif.h = l.i32(); }
                for (let i = 0; i < Math.min(anzahl, 5000) && l.o + 32 <= bytes.length; i++) {
                    const bild = l.i32(), zeit = Math.max(0.01, l.f32());
                    const [x, y, bx, by, hx, hy] = Array.from({ length: 6 }, () => l.f32());
                    gif.bilder.push({ bild, bis: gif.dauer += zeit, x, y, bx, by, hx, hy });
                }
                if (!gif.bilder.length) gif = null;
                else if (v < 3) { gif.b = Math.abs(gif.bilder[0].bx) || breite; gif.h = Math.abs(gif.bilder[0].hy) || hoehe; }
            }
            return { format, flags, tb, th, breite, hoehe, datei: datei >= 0, bilder, gif };
        }

        /** Knochen-Figur (.mdl, „Puppet Warp“) → { ort, uv, knochen, gewicht, ecken, gerippe, halter, filme }. Alles ist in Pixeln des Bildes, Mitte = 0.
         *  Das Format hat keine Beschreibung. Darum wird geprüft, ob alles zusammenpasst, und sonst aufgegeben: Dann bleibt es beim flachen Bild. */
        function figurLesen(bytes) {
            const l = new Leser(bytes), kaputt = () => { throw new Error('Unbekanntes Figurenformat.'); };
            const suchen = (kennung, ab) => { for (let i = ab; i < bytes.length - 8; i++) if (bytes[i] === 77 && bytes[i + 1] === 68 && bytes[i + 2] === 76 + (kennung === 'MDAT' ? -11 : 0) && bytes[i + 3] === kennung.charCodeAt(3)) return i; return -1; };
            if (!/^MDLV/.test(l.kennung())) kaputt();
            l.o += 12;
            l.nulltext();                                    // Name des Materials
            const mdls = suchen('MDLS', l.o);
            if (mdls < 0) kaputt();
            // Davor steht je nach Version Verschiedenes: die Längenangabe suchen, hinter der wirklich Punkte und Dreiecke liegen.
            const GROESSEN = [[80, 40, 56, 72], [52, 12, 28, 44]];      // Bytes je Punkt, dann wo Knochen, Gewichte und Bildstelle stehen
            let gitter = null;
            for (let ab = l.o; ab < l.o + 64 && !gitter; ab++) for (const [je, k, g, t] of GROESSEN) {
                const n = l.v.getInt32(ab, true), punkte = n / je, i0 = ab + 4 + n;
                if (n < je * 3 || !Number.isInteger(punkte) || i0 + 4 > mdls) continue;
                const m = l.v.getInt32(i0, true);
                if (m < 6 || m % 6 || i0 + 4 + m > mdls) continue;
                gitter = { punkte, je, ab: ab + 4, k, g, t, i0: i0 + 4, m: m / 2 };
                break;
            }
            if (!gitter || gitter.punkte > 65535) kaputt();
            const n = gitter.punkte, ort = new Float32Array(n * 2), uv = new Float32Array(n * 2), knochen = new Uint16Array(n * 4), gewicht = new Float32Array(n * 4);
            for (let i = 0; i < n; i++) {
                const p = gitter.ab + i * gitter.je;
                for (let a = 0; a < 2; a++) { ort[i * 2 + a] = l.v.getFloat32(p + a * 4, true); uv[i * 2 + a] = l.v.getFloat32(p + gitter.t + a * 4, true); }
                let summe = 0;
                for (let a = 0; a < 4; a++) { knochen[i * 4 + a] = l.v.getUint32(p + gitter.k + a * 4, true); summe += gewicht[i * 4 + a] = l.v.getFloat32(p + gitter.g + a * 4, true); }
                if (!(Math.abs(summe - 1) < 0.02) || !Number.isFinite(ort[i * 2] + ort[i * 2 + 1] + uv[i * 2] + uv[i * 2 + 1])) kaputt();
            }
            const ecken = Uint16Array.from({ length: gitter.m }, (_, i) => l.v.getUint16(gitter.i0 + i * 2, true));
            if (ecken.some(e => e >= n)) kaputt();

            const matrix = () => { const m = Array.from({ length: 16 }, () => l.f32()); return [m[0], m[1], 0, m[4], m[5], 0, m[12], m[13], 1]; };      // flach gemacht
            l.o = mdls + 9;
            const ende = l.i32(), zahl = l.i32(), gerippe = [];
            if (zahl < 1 || zahl > 512) kaputt();
            for (let i = 0; i < zahl; i++) {
                const name = l.nulltext();
                l.o += 4;
                const eltern = l.i32();
                if (l.i32() !== 64 || eltern >= i) kaputt();
                gerippe.push({ name, eltern, ruhe: matrix(), feder: federLesen(l.nulltext()) });
            }
            if (knochen.some((k, i) => k >= zahl && gewicht[i])) kaputt();
            l.o = ende;
            const halter = new Map(), filme = [];
            if (l.o + 9 < bytes.length && l.kennung().startsWith('MDAT')) {
                l.o += 4;
                for (let i = l.v.getUint16(l.o, true), k = (l.o += 2, 0); k < i; k++) { const an = l.v.getUint16(l.o, true); l.o += 2; halter.set(l.nulltext(), { knochen: an, m: matrix() }); }
            }
            const mdla = suchen('MDLA', ende);
            if (mdla >= 0) try {
                l.o = mdla + 9;
                const schluss = Math.min(bytes.length, l.i32() || bytes.length), anzahl = l.i32();
                const kopf = ab => {            // Steht hier wirklich der Anfang einer Animation?
                    l.o = ab;
                    const id = l.i32();
                    if (id < 1 || l.i32() !== 0) return null;
                    let n = 0; while (n < 200 && bytes[l.o + n]) n++;
                    if (n >= 200) return null;
                    const f = { id, name: l.nulltext(), modus: l.nulltext().slice(0, 12) };
                    if (!/^(single|loop|mirror)$/.test(f.modus)) return null;
                    return Object.assign(f, { fps: l.f32(), bilder: l.i32(), _: l.i32(), spuren: l.i32() });
                };
                for (let i = 0, ab = l.o; i < anzahl && i < 200; i++) {
                    let f = null, von = ab;
                    while (ab < schluss - 24 && !(f = kopf(ab))) ab++;
                    if (i) filme.at(-1).ereignisse = ereignisse(bytes.subarray(von, f ? ab : schluss));
                    if (!f || !(f.fps > 0) || f.bilder < 1 || f.spuren !== zahl) break;
                    f.daten = [];
                    for (let k = 0; k < f.spuren; k++) {
                        const ohne = l.i32() & 1, laenge = l.i32();         // 1: Dieser Knochen gehört nicht zur Animation, andere Ebenen behalten ihn.
                        if (laenge % 36) kaputt();
                        // je Bild: Ort, Drehung, Größe → flach: x, y, Drehung, Größe x, Größe y
                        const b = l.bytes(laenge), v = new DataView(b.buffer, b.byteOffset, laenge), d = new Float32Array(laenge / 36 * 5);
                        for (let q = 0; q < laenge / 36; q++) { const z = s => v.getFloat32(q * 36 + s * 4, true); d.set([z(0), z(1), z(5), z(6) * Math.cos(z(4)), z(7) * Math.cos(z(3))], q * 5); }
                        f.daten.push(ohne || !laenge ? null : d);
                    }
                    filme.push(f);
                    ab = l.o;
                    if (i === anzahl - 1) f.ereignisse = ereignisse(bytes.subarray(ab, schluss));
                }
            } catch { /* die Figur steht dann still */ }
            return { ort, uv, knochen, gewicht, ecken, gerippe, halter, filme };
        }
        /** Feder eines Knochens: JSON mit kurzen Namen → Werte oder null. `se` = Feder (zieht zurück), `re` = starr (bleibt, wo es ist), `r` = dreht, `t` = verschiebt. */
        function federLesen(text) {
            let j;
            try { j = JSON.parse(text); } catch { return null; }
            if (!j || !(j.se || j.re) || j.ik) return null;
            const dreht = j.r === true && j.raz !== false, schiebt = j.t === true;
            if (!dreht && !schiebt) return null;
            const z = (w, sonst) => w != null && Number.isFinite(Number(w)) ? Number(w) : sonst, v = (w, sonst) => { const t = String(w ?? '').trim().split(/\s+/).map(Number); return t.length > 1 && t.slice(0, 3).every(Number.isFinite) ? t : sonst; };
            const weich = Boolean(j.se), richtung = v(j.a, [1, 0]);
            let spitze = v(j.tp, null)?.slice(0, 2);          // Schwerpunkt, vom Knochen aus
            if (!spitze || Math.hypot(...spitze) < 1e-3) spitze = [richtung[0] * 100, richtung[1] * 100];
            const lang = Math.hypot(...spitze) || 1, soll = z(j.s, 0);
            if (soll > 0) spitze = spitze.map(x => x / lang * soll);
            return {
                dreht, schiebt, spitze, starr: [weich ? Math.max(0, z(j.rs, 200)) : 0, weich ? Math.max(0, z(j.ts, 200)) : 0], reibung: [Math.max(0, z(j.rf, 20)), Math.max(0, z(j.tf, 20))],
                traege: [z(j.ri, 30), z(j.ti, 30)].map(t => Math.max(0, t) / (Math.max(0, t) + 10)), achsen: [j.tax !== false, j.tay !== false], weit: Math.max(0, z(j.tm, 100)),
                schwer: j.ge ? v(j.gd, [0, -1]).slice(0, 2).map(x => x * z(j.m, 20)) : null,
                grenze: j.la ? [v(j.lamin, [0, 0, -Math.PI])[2] ?? -Math.PI, v(j.lamax, [0, 0, Math.PI])[2] ?? Math.PI] : null, kraft: j.lt ? Math.max(0, z(j.ltmax, 100)) : Infinity
            };
        }
        function ereignisse(bytes) {
            const aus = [];
            for (const [t] of dekoder.decode(bytes).matchAll(/\{[^{}\0]*\}/g)) try { const e = JSON.parse(t); if (Number.isFinite(e.frame) && e.name) aus.push({ frame: e.frame, name: String(e.name) }); } catch { /* kein Ereignis */ }
            return aus;
        }

        /** Wallpaper Engine nimmt es nicht genau: Kommentare und Kommas am Ende kommen vor. */
        function json(bytes) {
            const text = dekoder.decode(bytes).replace(/^\uFEFF/, '');
            try { return JSON.parse(text); } catch (fehler) {
                const sauber = text.replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, t) => t || '').replace(/("(?:[^"\\]|\\.)*")|,(?=\s*[}\]])/g, (_, t) => t || '');
                try { return JSON.parse(sauber); } catch { throw fehler; }
            }
        }
        /** Die Szene im Paket: scene.json oder gifscene.json */
        const szeneLesen = paket => json(paket.get(szeneName([...paket.keys()], paket)) || (() => { throw new Error('Im Paket fehlt die scene.json.'); })());
        /** Meistens scene.json. Manche Projekte nennen sie anders, dann steht der Name in der project.json. */
        function szeneName(namen, paket = null) {
            const fest = ['scene.json', 'gifscene.json'].find(n => namen.includes(n));
            if (fest) return fest;
            try { const n = paket?.has('project.json') && json(paket.get('project.json')).file; if (typeof n === 'string' && namen.includes(n)) return n; } catch { /* dann raten */ }
            return namen.find(n => /^[^/]+\.json$/.test(n) && n !== 'project.json' && (() => { try { return Array.isArray(json(paket.get(n)).objects); } catch { return false; } })());
        }
        /** Bild mit eigenem Shader im Paket → als ob es ein Effekt wäre, oder null */
        function bildShader(paket, modell) {
            const pass = paket.has(modell?.material) ? json(paket.get(modell.material)).passes?.[0] : null, shader = String(pass?.shader || '');
            if (!shader || /^(generic|solid|composelayer|projectlayer|fullscreenlayer|util)/.test(shader) || !paket.has(`shaders/${shader}.vert`) || !paket.has(`shaders/${shader}.frag`)) return null;
            const file = `eigen/bild_${modell.material.replace(/[^\w]/g, '_')}/effect.json`;
            const ganz = /gl_Position\s*=\s*vec4\s*\(\s*a_Position/.test(dekoder.decode(paket.get(`shaders/${shader}.vert`)));        // füllt ohne Kamera den ganzen Bildschirm
            if (!paket.has(file)) paket.set(file, new TextEncoder().encode(JSON.stringify({ passes: [{ material: modell.material }] })));
            return { file, ganz, anteil: [1, 1], visible: true, passes: [{}] };
        }
        const effektName = datei => String(datei || '').split('/').slice(-2)[0].replace(/_+$/, '');
        const EFFEKTE = ['shake', 'opacity', 'pulse', 'scroll', 'waterwaves', 'waterflow', 'waterripple', 'foliagesway', 'twirl', 'tint', 'blend', 'clouds', 'reflection', 'godrays', 'blur', 'blurprecise', 'blendgradient', 'lightshafts', 'cloudmotion', 'iris', 'depthparallax', 'wateroverlay'];

        /** Was schreibt das Skript eines Textes? → { art: 'zeit', … } | { art: 'titel', felder } | null (unbekannt). Nur nachsehen, nie ausführen. */
        function skriptArt(text) {
            const js = typeof text?.script === 'string' ? text.script : '';
            if (!js) return null;
            if (/mediaPropertiesChanged/.test(js)) {
                const felder = ['title', 'artist', 'albumTitle'].map(f => [f, js.search(new RegExp(`\\.${f}\\b`))]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]).map(x => x[0]);
                return felder.length ? { art: 'titel', felder } : null;
            }
            const hat = re => re.test(js), zeit = hat(/toLocaleTimeString/), tag = hat(/toLocaleDateString/);
            const t = {
                stunde: zeit || hat(/get(UTC)?Hours|getTimeOfDay/), minute: zeit || hat(/get(UTC)?Minutes|getTimeOfDay/), sekunde: zeit || hat(/get(UTC)?Seconds/),
                wochentag: hat(/get(UTC)?Day\b/), tag: tag || hat(/get(UTC)?Date\b/), monat: tag || hat(/get(UTC)?Month/), jahr: tag || hat(/get(UTC)?FullYear/)
            };
            if (!Object.values(t).some(Boolean)) return null;
            // Einstellungen des Skripts heißen in der Uhr-Vorlage von Wallpaper Engine so
            const p = text.scriptproperties || {}, gibt = n => Object.hasOwn(p, n);
            return { art: 'zeit', ...t, p, mitSekunden: gibt('showSeconds') ? 'showSeconds' : hat(/showSeconds/) ? false : t.sekunde };
        }

        return { Leser, paketLesen, texturLesen, figurLesen, szeneLesen, szeneName, bildShader, json, effektName, EFFEKTE, skriptArt };
    }

    // ================================================================== Zeichnen (läuft nur im iframe)

    function zeichner(K, skripte, shader, raumBauer) {
        'use strict';
        const { paketLesen, texturLesen, figurLesen, szeneLesen, json, effektName, EFFEKTE, skriptArt } = K;
        const TAU = Math.PI * 2;
        const fremde = shader?.();              // Übersetzer für Effekte aus dem Workshop (Szenen_shader.js)
        const kaputteEffekte = new Set();       // Shader, die die Grafikkarte nicht mochte: beim zweiten Bauen weglassen
        const TOUCH = matchMedia('(pointer: coarse)').matches;
        const leinwand = document.getElementById('szene');
        const SCHWER = 130;                     // ab dieser geschätzten Last bekommt eine Ebene ihr eigenes Zwischenbild
        const gl = leinwand.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
        if (!gl) throw new Error('WebGL2 fehlt.');
        const s3tc = gl.getExtension('WEBGL_compressed_texture_s3tc');
        const fein = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');        // Zwischenbilder mit Werten über 1
        const parallel = gl.getExtension('KHR_parallel_shader_compile');
        const MAX = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        const EINHEITEN = Math.min(16, gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS));

        // -------------------------------------------------- Werte: Zahl, "r g b", { user, value } oder { script, value }

        const einstellungen = {};
        let lauscht = null;         // Menge: welche Regler gerade gelesen werden (rezept)
        function wert(w) {
            if (!w || typeof w !== 'object' || Array.isArray(w)) return w;
            if (w.user != null) {
                const name = typeof w.user === 'object' ? w.user.name : w.user;
                lauscht?.add(String(name));
                if (Object.hasOwn(einstellungen, name)) {
                    const e = einstellungen[name];
                    return typeof w.user === 'object' && w.user.condition != null ? String(e) === String(w.user.condition) : e;
                }
            }
            return wert(w.value);
        }
        const zahl = (w, sonst) => { const n = Number(w = wert(w)); return w == null || w === '' || !Number.isFinite(n) ? sonst : n; };
        // Jedes neue Teilchen fragt nach denselben Texten: zerlegt merken
        const zerlegt = new Map();
        function zahlenAus(text) {
            let t = zerlegt.get(text);
            if (!t) { if (zerlegt.size > 3000) zerlegt.clear(); zerlegt.set(text, t = text.trim().split(/\s+/).map(Number)); }
            return t;
        }
        function vektor(w, sonst) {
            w = wert(w);
            const t = Array.isArray(w) ? w : typeof w === 'number' ? [w] : typeof w === 'string' ? zahlenAus(w) : [];
            return sonst.map((s, i) => Number.isFinite(t[i]) ? t[i] : t.length === 1 && Number.isFinite(t[0]) ? t[0] : s);
        }
        const sichtbar = w => { const s = wert(w); return s == null || s === true || s === 1 || s === 'true'; };

        // -------------------------------------------------- Texturen

        function dxt(daten, b, h, art) {
            const aus = new Uint8Array(b * h * 4);
            const f = new Uint8Array(16), a = new Uint8Array(8);
            let p = 0;
            for (let by = 0; by < h; by += 4) for (let bx = 0; bx < b; bx += 4) {
                const alpha = p;
                if (art !== 7) p += 8;
                const c0 = daten[p] | daten[p + 1] << 8, c1 = daten[p + 2] | daten[p + 3] << 8;
                [c0, c1].forEach((c, i) => { f[i * 4] = (c >> 11) * 255 / 31; f[i * 4 + 1] = (c >> 5 & 63) * 255 / 63; f[i * 4 + 2] = (c & 31) * 255 / 31; f[i * 4 + 3] = 255; });
                const drei = art === 7 && c0 <= c1;
                for (let k = 0; k < 3; k++) {
                    f[8 + k] = drei ? (f[k] + f[4 + k]) / 2 : (2 * f[k] + f[4 + k]) / 3;
                    f[12 + k] = drei ? 0 : (f[k] + 2 * f[4 + k]) / 3;
                }
                f[11] = 255;
                f[15] = drei ? 0 : 255;
                if (art === 4) {
                    a[0] = daten[alpha]; a[1] = daten[alpha + 1];
                    if (a[0] > a[1]) for (let k = 1; k < 7; k++) a[k + 1] = ((7 - k) * a[0] + k * a[1]) / 7;
                    else { for (let k = 1; k < 5; k++) a[k + 1] = ((5 - k) * a[0] + k * a[1]) / 5; a[6] = 0; a[7] = 255; }
                }
                for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
                    if (bx + x >= b || by + y >= h) continue;
                    const i = y * 4 + x, o = ((by + y) * b + bx + x) * 4;
                    const c = (daten[p + 4 + y] >> x * 2 & 3) * 4;
                    aus[o] = f[c]; aus[o + 1] = f[c + 1]; aus[o + 2] = f[c + 2];
                    if (art === 7) aus[o + 3] = f[c + 3];
                    else if (art === 6) aus[o + 3] = (daten[alpha + (i >> 1)] >> (i & 1) * 4 & 15) * 17;
                    else {
                        const bit = i * 3, stelle = alpha + 2 + (bit >> 3);
                        aus[o + 3] = a[(daten[stelle] | (daten[stelle + 1] || 0) << 8) >> (bit & 7) & 7];
                    }
                }
                p += 8;
            }
            return aus;
        }

        const ENTPACKEN = `#version 300 es
precision highp float;
precision highp int;          // sonst rechnen Handys nur mit 16 Bit
precision highp usampler2D;
uniform usampler2D bloecke;
uniform int art;          // 4 = DXT5, 6 = DXT3, 7 = DXT1
out vec4 farbe;
vec3 rgb565(uint c) { return vec3(float(c >> 11u) / 31.0, float((c >> 5u) & 63u) / 63.0, float(c & 31u) / 31.0); }
void main() {
    ivec2 p = ivec2(gl_FragCoord.xy), q = p & 3;
    uvec4 d = texelFetch(bloecke, p >> 2, 0);
    uvec2 f = art == 7 ? d.xy : d.zw;
    uint c0 = f.x & 65535u, c1 = f.x >> 16u, nr = (f.y >> uint(q.y * 8 + q.x * 2)) & 3u;
    vec3 a = rgb565(c0), b = rgb565(c1);
    bool drei = art == 7 && c0 <= c1;
    vec4 c = nr == 0u ? vec4(a, 1.0) : nr == 1u ? vec4(b, 1.0) : nr == 2u ? vec4(drei ? (a + b) * 0.5 : (2.0 * a + b) / 3.0, 1.0) : drei ? vec4(0.0) : vec4((a + 2.0 * b) / 3.0, 1.0);
    int i = q.y * 4 + q.x;
    if (art == 6) c.a = float(((i < 8 ? d.x : d.y) >> uint((i & 7) * 4)) & 15u) / 15.0;
    else if (art == 4) {
        float a0 = float(d.x & 255u), a1 = float((d.x >> 8u) & 255u);
        int bit = 16 + i * 3;                                  // 48 Bit hinter den beiden Grenzwerten, drei je Punkt
        uint k = (bit < 32 ? (d.x >> uint(bit)) | (bit > 29 ? d.y << uint(32 - bit) : 0u) : d.y >> uint(bit - 32)) & 7u;
        float n = float(k), w = k == 0u ? a0 : k == 1u ? a1 : a0 > a1 ? ((8.0 - n) * a0 + (n - 1.0) * a1) / 7.0 : k == 6u ? 0.0 : k == 7u ? 255.0 : ((6.0 - n) * a0 + (n - 1.0) * a1) / 5.0;
        c.a = w / 255.0;
    }
    farbe = c;
}`;
        /** Handys kennen dieses PC-Format nicht. In JavaScript dauerte das Entpacken großer Szenen eine Minute, die Grafikkarte macht es nebenbei. */
        function dxtEntpacken(ziel, daten, b, h, art) {
            const bb = Math.ceil(b / 4), bh = Math.ceil(h / 4), zahlen = art === 7 ? 2 : 4, noetig = bb * bh * zahlen * 4;
            const ganz = () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, b, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, dxt(daten, b, h, art));
            if (daten.length < noetig || bb > MAX || bh > MAX) { ganz(); return; }
            const roh = daten.byteOffset % 4 ? daten.slice(0, noetig) : daten, worte = new Uint32Array(roh.buffer, roh.byteOffset, noetig / 4);
            const quelle = gl.createTexture(), puffer = gl.createFramebuffer();
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, b, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.bindTexture(gl.TEXTURE_2D, quelle);
            if (zahlen === 2) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32UI, bb, bh, 0, gl.RG_INTEGER, gl.UNSIGNED_INT, worte);
            else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, bb, bh, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, worte);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.bindFramebuffer(gl.FRAMEBUFFER, puffer);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ziel, 0);
            const gut = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
            if (gut) {
                const p = programm(ECKEN, ENTPACKEN);
                gl.viewport(0, 0, b, h);
                gl.disable(gl.BLEND);
                gl.useProgram(p.p);
                gl.uniformMatrix3fv(p.ort('lage'), false, GESPIEGELT);
                gl.uniform1i(p.ort('bloecke'), 0);
                gl.uniform1i(p.ort('art'), art);
                gl.bindVertexArray(eckVao);
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.deleteFramebuffer(puffer);
            gl.deleteTexture(quelle);
            gl.bindTexture(gl.TEXTURE_2D, ziel);
            if (!gut) ganz();
        }

        /** Kleinere Kopie einer Textur, spart Speicher. Nicht mit createImageBitmap: Firefox verliert dabei die Durchsichtigkeit und es bleiben Kästen im Bild. */
        function verkleinern(gross, b, h) {
            gl.generateMipmap(gl.TEXTURE_2D);
            filtern(false, false);
            const klein = gl.createTexture(), puffer = gl.createFramebuffer();
            gl.bindTexture(gl.TEXTURE_2D, klein);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, b, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.bindFramebuffer(gl.FRAMEBUFFER, puffer);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, klein, 0);
            gl.viewport(0, 0, b, h);
            gl.disable(gl.BLEND);
            ganzesBild(GENAU, gross, GESPIEGELT);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.deleteFramebuffer(puffer);
            gl.deleteTexture(gross);
            gl.bindTexture(gl.TEXTURE_2D, klein);
            return klein;
        }

        async function hochladen(stufen, t, ziel) {
            // Auf kleinen Bildschirmen reicht eine kleinere Stufe: spart Speicher und Füllrate.
            let ab = 0;
            while (ab < stufen.length - 1 && (stufen[ab + 1].b >= ziel || stufen[ab].b > MAX || stufen[ab].h > MAX)) ab++;
            const s = stufen[ab];
            let tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            let mips = true;
            const daten = s.daten();
            let b = s.b, h = s.h;
            if (t.datei) {
                let bild = await createImageBitmap(new Blob([daten]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
                const f = Math.min(1, Math.max(ziel, 256) / bild.width, MAX / bild.width, MAX / bild.height);
                if (bild.width > MAX || bild.height > MAX) {        // passt sonst gar nicht auf die Grafikkarte
                    const klein = await createImageBitmap(new Blob([daten]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: Math.round(bild.width * f), resizeHeight: Math.round(bild.height * f), resizeQuality: 'high' });
                    bild.close();
                    bild = klein;
                }
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bild);
                const kb = Math.max(1, Math.round(bild.width * f)), kh = Math.max(1, Math.round(bild.height * f));
                if (kb < bild.width * 0.75) tex = verkleinern(tex, kb, kh);
                bild.close();
                b = s.b; h = s.h;
            } else if (t.format === 0) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, b, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, daten);
            else if (t.format === 8) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, b, h, 0, gl.RG, gl.UNSIGNED_BYTE, daten);
            else if (t.format === 9) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, b, h, 0, gl.RED, gl.UNSIGNED_BYTE, daten);
            else if ([4, 6, 7].includes(t.format)) {
                const art = s3tc && { 4: s3tc.COMPRESSED_RGBA_S3TC_DXT5_EXT, 6: s3tc.COMPRESSED_RGBA_S3TC_DXT3_EXT, 7: s3tc.COMPRESSED_RGBA_S3TC_DXT1_EXT }[t.format];
                if (art && b % 4 === 0 && h % 4 === 0) {
                    let letzte = 0;
                    for (let k = ab; k < stufen.length; k++) {
                        const m = stufen[k];
                        if (m.b !== Math.max(1, b >> k - ab) || m.h !== Math.max(1, h >> k - ab)) break;
                        gl.compressedTexImage2D(gl.TEXTURE_2D, k - ab, art, m.b, m.h, 0, k === ab ? daten : m.daten());
                        letzte = k - ab;
                    }
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, letzte);
                    mips = false;
                } else dxtEntpacken(tex, daten, b, h, t.format);
            } else throw new Error(`Texturformat ${t.format} geht noch nicht.`);
            if (mips) gl.generateMipmap(gl.TEXTURE_2D);
            filtern(t.flags & 1, !(t.flags & 2));
            // Anteil, den das Bild in der (oft aufgerundeten) Textur füllt
            const voll = stufen[0];
            return { tex, u: t.gif ? 1 : Math.min(1, t.breite / voll.b), v: t.gif ? 1 : Math.min(1, t.hoehe / voll.h) };
        }
        function filtern(pixelig, kacheln) {
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, pixelig ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, pixelig ? gl.NEAREST : gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, kacheln ? gl.REPEAT : gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, kacheln ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        }

        /** Wolken: mehrere Lagen Rauschen, kachelbar, mit kräftigem Kontrast (der Effekt multipliziert zwei davon) */
        function wolken(setzen) {
            let saat = 11;
            const zufall = () => (saat = saat * 16807 % 2147483647) / 2147483647;
            const lagen = [4, 8, 16, 32, 64].map(g => ({ g, w: Array.from({ length: g * g }, zufall) }));
            const weich = t => t * t * (3 - 2 * t);
            setzen((x, y) => {
                let s = 0, summe = 0;
                lagen.forEach(({ g, w }, i) => {
                    const gx = x * g, gy = y * g, x0 = Math.floor(gx) % g, y0 = Math.floor(gy) % g, fx = weich(gx % 1), fy = weich(gy % 1);
                    const an = (a, b) => w[(b % g) * g + a % g], st = 0.46 ** i;
                    s += ((an(x0, y0) * (1 - fx) + an(x0 + 1, y0) * fx) * (1 - fy) + (an(x0, y0 + 1) * (1 - fx) + an(x0 + 1, y0 + 1) * fx) * fy) * st;
                    summe += st;
                });
                const v = weich(Math.max(0, Math.min(1, (s / summe - 0.1) / 0.64)));
                return [v, v, v, 1];
            });
        }

        /** Wassertropfen: Farbe und Deckkraft, und unter „…_normal“ die Wölbung, die das Bild dahinter bricht. Bögen haben 4 × 4 verschiedene Tropfen. */
        const tropfenBilder = new Map();
        function tropfen(name) {
            const art = name.replace(/_normal.*$/, ''), woelbung = art !== name;
            if (!tropfenBilder.has(art)) {
                const bogen = /sheet/.test(art), teile = bogen ? 4 : 1, N = bogen ? 256 : 128, f = N / teile, hoch = new Float32Array(N * N);
                let saat = 5;
                const zufall = () => (saat = saat * 16807 % 2147483647) / 2147483647;
                for (let ty = 0; ty < teile; ty++) for (let tx = 0; tx < teile; tx++) {
                    // Ein Tropfen ist eine Kuppel aus ein paar Kreisen, unten etwas schwerer
                    const kreise = bogen ? Array.from({ length: 1 + Math.floor(zufall() * 3) }, () => [0.5 + (zufall() - 0.5) * 0.26, 0.54 + (zufall() - 0.5) * 0.3, 0.15 + zufall() * 0.14]) : [[0.5, 0.5, /halo/.test(art) ? 0.42 : 0.34]];
                    const schmal = /halo/.test(art) || bogen ? 1 : 1.5;
                    for (let y = 0; y < f; y++) for (let x = 0; x < f; x++) {
                        let h = 0;
                        for (const [mx, my, r] of kreise) { const dx = ((x + 0.5) / f - mx) / r * schmal, dy = ((y + 0.5) / f - my) / r * (my > (y + 0.5) / f ? 0.86 : 1.06), q = 1 - dx * dx - dy * dy; if (q > 0) h = Math.max(h, Math.sqrt(q) * r) + Math.min(h, Math.sqrt(q) * r) * 0.2; }
                        hoch[(ty * f + y) * N + tx * f + x] = h;
                    }
                }
                tropfenBilder.set(art, { N, f, teile, hoch });
            }
            const { N, f, teile, hoch } = tropfenBilder.get(art), px = new Uint8Array(N * N * 4), an = (x, y) => hoch[Math.max(0, Math.min(N - 1, y)) * N + Math.max(0, Math.min(N - 1, x))];
            for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
                const i = (y * N + x) * 4, h = an(x, y), dx = (an(x - 1, y) - an(x + 1, y)) * f / 2, dy = (an(x, y - 1) - an(x, y + 1)) * f / 2, l = Math.hypot(dx, dy, 1);
                if (woelbung) px.set([255, dy / l * 127 + 128, 0, dx / l * 127 + 128], i);       // wie in den Paketen: x in Alpha, y in Grün
                else { const glanz = Math.max(0, (-dx * 0.5 - dy * 0.75 + 0.45) / l) ** 14, v = Math.min(255, 246 + 120 * glanz - 26 * (1 - 1 / l)); px.set([v, v, v, Math.min(1, h * f / 2.5) * 255], i); }
            }
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
            gl.generateMipmap(gl.TEXTURE_2D);
            filtern(false, false);
            return { bilder: [{ tex, u: 1, v: 1 }], gif: teile > 1 ? { b: f, h: f, bilder: new Array(teile * teile), bogen: true } : null, b: f, h: f, tb: N, th: N };
        }

        /** Selbst gemachte Standard-Texturen */
        function eigene(name) {
            const n = /white|black|noflow/.test(name) ? 2 : /shaft|cloud|koernig|gradient/.test(name) ? 256 : 128;
            const px = new Uint8Array(n * n * 4);
            const setzen = fn => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) px.set(fn((x + 0.5) / n, (y + 0.5) / n).map(w => Math.max(0, Math.min(255, w * 255))), (y * n + x) * 4); };
            if (/white/.test(name)) setzen(() => [1, 1, 1, 1]);
            else if (/black/.test(name)) setzen(() => [0, 0, 0, 1]);
            else if (/noflow/.test(name)) setzen(() => [0.498, 0.498, 0, 1]);
            else if (/koernig/.test(name)) { let saat = 23; setzen(() => { const v = (saat = saat * 16807 % 2147483647) / 2147483647; return [v, v, v, 1]; }); }        // jeder Punkt für sich: gestreckt werden daraus einzelne Strahlen
            else if (/gradient/.test(name)) setzen(x => [0, 1, 2].map(k => 0.72 + 0.28 * Math.cos(TAU * (x * 1.1 + k / 3 + 0.08))).concat(1));        // schillernd, in Pastell
            else if (/^tropfen\//.test(name)) return tropfen(name);
            // Wölbung eines Rings (Druckwelle): x in Alpha, y in Grün, 0,5 = eben. Jede andere unbekannte Wölbung ist eben.
            else if (/normal/.test(name)) setzen((x, y) => { const dx = x - 0.5, dy = y - 0.5, r = Math.hypot(dx, dy), s = /ring/.test(name) ? Math.exp(-(((r - 0.34) / 0.07) ** 2)) * Math.sign(r - 0.34) * Math.min(1, Math.abs(r - 0.34) * 24) / 2 / Math.max(r, 1e-3) : 0; return [1, 0.5 - dy * s, 0, 0.5 + dx * s]; });
            else if (/cloud/.test(name)) wolken(setzen);
            else if (/noise|perlin/.test(name)) {
                let saat = 7;
                const zufall = () => (saat = saat * 16807 % 2147483647) / 2147483647;
                const gitter = [4, 8, 16, 32].map(g => ({ g, w: Array.from({ length: g * g * 4 }, zufall) }));
                const weich = t => t * t * (3 - 2 * t);
                setzen((x, y) => [0, 1, 2, 3].map(k => gitter.reduce((s, { g, w }, i) => {
                    const gx = x * g, gy = y * g, x0 = Math.floor(gx) % g, y0 = Math.floor(gy) % g, fx = weich(gx % 1), fy = weich(gy % 1);
                    const an = (a, b) => w[((b % g) * g + a % g) * 4 + k];
                    return s + ((an(x0, y0) * (1 - fx) + an(x0 + 1, y0) * fx) * (1 - fy) + (an(x0, y0 + 1) * (1 - fx) + an(x0 + 1, y0 + 1) * fx) * fy) / 2 ** (i + 1);
                }, 0) * 1.07));
            } else if (/petal|leaf|leaves/.test(name)) setzen((x, y) => {
                const dx = (x - 0.5) * 2, dy = (y - 0.5) * 2;
                const breit = 0.55 * Math.sqrt(Math.max(0, 1 - dy * dy)) * (1 - 0.35 * dy);
                const a = Math.max(0, Math.min(1, (breit - Math.abs(dx)) * 14)) * (dy < -0.72 && Math.abs(dx) < (-0.72 - dy) * 0.9 ? 0 : 1);
                const l = 0.82 + 0.18 * (1 - Math.abs(dx)) - 0.1 * dy;
                return [l, l, l, a];
            });
            else if (/shaft|ray/.test(name)) setzen((x, y) => {
                const quer = Math.max(0, 1 - Math.abs(x - 0.5) / (0.08 + 0.4 * y));
                return [1, 1, 1, quer ** 2 * Math.sin(Math.PI * Math.min(1, y * 1.02)) * (0.75 + 0.25 * Math.sin(x * 46))];
            });
            else if (/fire|flame/.test(name)) setzen((x, y) => { const dx = (x - 0.5) * 2, dy = (y - 0.55) * 2, r = Math.hypot(dx * (dy < 0 ? 1.25 - dy * 0.5 : 1.1), dy * 1.05); return [1, 1, 1, 0.2 * Math.max(0, 1 - r) ** 1.4]; });       // Zunge, unten breiter. Viele übereinander ergeben das Feuer.
            else if (/flare|glow|star/.test(name)) setzen((x, y) => {
                const dx = Math.abs(x - 0.5) * 2, dy = Math.abs(y - 0.5) * 2, r = Math.hypot(dx, dy);      // kleiner heller Kern mit zarten Strahlen
                return [1, 1, 1, Math.min(1, Math.exp(-r * r * 90) + 0.22 * Math.exp(-r * 7) + 0.35 * Math.exp(-Math.min(dx, dy) * 60 - Math.max(dx, dy) * 6)) * Math.max(0, 1 - r)];
            });
            else setzen((x, y) => { const r = Math.hypot(x - 0.5, y - 0.5) * 2; return [1, 1, 1, Math.max(0, 1 - r) ** 1.6]; });
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
            gl.generateMipmap(gl.TEXTURE_2D);
            filtern(false, true);
            return { eigen: true, bilder: [{ tex, u: 1, v: 1 }], gif: null, b: n, h: n, feuer: /fire|flame/.test(name) };
        }

        let paket = null;
        const texturen = new Map(), breiten = new Map();       // Name → größte Breite, in der sie irgendwo gezeigt wird
        /** Textur nach Namen, einmal geladen. ziel = so breit wird sie ungefähr gezeigt. */
        function textur(name, ziel) {
            const schluessel = String(name);
            if (!texturen.has(schluessel)) texturen.set(schluessel, (async () => {
                const ebene = ebenenName(schluessel);
                if (ebene !== null) return ebenenTextur(ebene);
                if (schluessel[0] === '$') return coverTextur(...schluessel.split('|'), ziel);
                const bytes = paket.get(`materials/${schluessel}.tex`);
                if (!bytes) return eigene(schluessel);
                const t = texturLesen(bytes);
                if (t.video) return filmLaden(t);
                const bilder = [];
                for (const stufen of t.bilder) bilder.push(await hochladen(stufen, t, t.gif ? MAX : Math.max(ziel, breiten.get(schluessel) || 0)));
                return { bilder, zweiKanaele: t.format === 8, gif: t.gif, tb: t.bilder[0][0].b, th: t.bilder[0][0].h, b: t.gif?.b || t.breite, h: t.gif?.h || t.hoehe };
            })());
            return texturen.get(schluessel);
        }

        const ebenenName = n => { const m = String(n).match(/^_rt_imageLayerComposite_(\d+)(?:_[ab])?$/); return m ? Number(m[1]) : null; };
        const abgebildet = d => Boolean(d.zahl || d.gruppe || d.t0?.gif);        // ihr Bild ist nicht einfach die Textur
        const gefragt = new Set();              // Ebenen, deren fertiges Bild eine andere als Textur benutzt
        /** Das Bild einer anderen Ebene. Ohne Effekte ist es einfach ihre Textur, sonst zeichnet abbilden() es extra. */
        function ebenenTextur(id) {
            gefragt.add(id);
            const leer = { tex: null, u: 1, v: 1 }, quelle = () => { const o = nachId.get(id); return o && dinge.find(d => d.o === o); };
            let d = null, wann = -1;
            const von = () => { if (wann !== stand || !d) { d = quelle(); wann = stand; } return d; };
            return {
                lebt: true, gif: null, ebene: von,
                get bilder() { const q = von(); return q?.abbild ? [q.abbild] : q?.t0?.bilder && !abgebildet(q) ? q.t0.bilder : [leer]; },
                get b() { return von()?.groesse?.[0] || von()?.t0?.b || 1; }, get h() { return von()?.groesse?.[1] || von()?.t0?.h || 1; }
            };
        }
        const cover = { $mediaThumbnail: null, $mediaPreviousThumbnail: null };
        async function coverTextur(art, ersatz, ziel) {
            const t = await textur(ersatz || 'util/white', ziel), von = () => cover[art] || t;
            coverGefragt = true;
            return { lebt: true, gif: null, cover: Object.keys(cover).indexOf(art), ersatz: t, get bilder() { return von().bilder; }, get b() { return von().b; }, get h() { return von().h; } };
        }
        let coverGefragt = false, coverNr = 0;
        async function coverSetzen(w) {
            const nr = ++coverNr, quelle = String(w?.thumbnail || '');
            let neu = null;
            if (quelle.length > 40) try {
                const bild = new Image();
                bild.src = quelle;
                await bild.decode();
                if (nr !== coverNr) return;
                const tex = gl.createTexture();
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bild);
                gl.generateMipmap(gl.TEXTURE_2D);
                filtern(false, false);
                neu = { bilder: [{ tex, u: 1, v: 1 }], b: bild.naturalWidth, h: bild.naturalHeight };
            } catch { return; }
            const alt = cover.$mediaPreviousThumbnail;
            if (alt && alt !== cover.$mediaThumbnail) gl.deleteTexture(alt.bilder[0].tex);
            cover.$mediaPreviousThumbnail = cover.$mediaThumbnail;
            cover.$mediaThumbnail = neu;
            stand++;
        }
        const lebt = t => t.film || t.lebt;

        // -------------------------------------------------- Videos als Textur

        const filme = [];
        /** Pause, Wiederaufnahme und Stummschalten übernimmt die Brücke, wie bei jedem Video in einem Wallpaper. */
        async function filmLaden(t) {
            const v = document.createElement('video');
            v.muted = v.loop = v.playsInline = true;
            v.preload = 'auto';
            const blob = new Blob([t.video], { type: 'video/mp4' }), url = URL.createObjectURL(blob);
            await new Promise((ok, fehler) => {
                const uhr = setTimeout(() => fehler(new Error('Das Video lädt nicht.')), 15000);
                v.onloadeddata = () => { clearTimeout(uhr); ok(); };
                v.onerror = () => { clearTimeout(uhr); fehler(new Error('Dieses Video kann der Browser nicht abspielen.')); };
                v.src = url;
            });
            v.onloadeddata = v.onerror = null;
            const film = { v, blob, tex: gl.createTexture(), neu: true, zeit: -1 };
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, film.tex);
            einfach();
            filmHochladen(film);
            // Nur hochladen, wenn es wirklich ein neues Bild gibt: Videos haben oft 24 oder 30 Bilder, nicht 60.
            if (v.requestVideoFrameCallback) { const merken = () => { film.neu = true; v.requestVideoFrameCallback(merken); }; film.meldet = true; v.requestVideoFrameCallback(merken); }
            filme.push(film);
            return { bilder: [{ tex: film.tex, u: 1, v: 1 }], gif: null, film, b: t.breite || v.videoWidth, h: t.hoehe || v.videoHeight, tb: v.videoWidth, th: v.videoHeight };
        }
        function filmHochladen(f) {
            if (f.meldet ? !f.neu : f.v.currentTime === f.zeit) return;
            if (f.v.readyState < 2) return;
            f.neu = false;
            f.zeit = f.v.currentTime;
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, f.tex);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, f.v);
        }
        /** Was niemand sieht, muss auch niemand entpacken. */
        function filmeSteuern() {
            for (const f of filme) {
                const an = dinge.some(d => d.da && (d.t0?.film === f || d.partikel?.tex.film === f || d.stufen?.some(s => s.masken.some(m => m.t.film === f))));
                if (an === f.an) continue;
                f.an = an;
                if (an) f.v.play().catch(() => {}); else f.v.pause();
            }
        }

        // -------------------------------------------------- Texte

        const schriften = new Map(), schriftBytes = new Map();
        let sprache = window.astrieSprache || 'de-de', lied = {};
        const farbeCss = v => `rgb(${v.map(x => Math.round(Math.max(0, Math.min(1, x)) * 255)).join(' ')})`;
        /** Schrift aus dem Paket, oder eine vom Gerät („systemfont_arial“) */
        function schrift(name) {
            name = String(name || '');
            if (!schriften.has(name)) schriften.set(name, (async () => {
                const bytes = paket.get(name);
                if (bytes) schriftBytes.set(name, bytes.slice());
                if (bytes) try {
                    const f = new FontFace(`szene${schriften.size}`, bytes.slice().buffer);
                    document.fonts.add(await f.load());
                    return `"${f.family}", sans-serif`;
                } catch (fehler) { console.warn('[Szene] Schrift', name, fehler); }
                const system = name.replace(/^systemfont_/i, '').replace(/^.*\//, '').replace(/\.\w+$/, '').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/_/g, ' ');
                return `${system ? `"${system}", ` : ''}${/consol|courier|mono/i.test(system) ? 'monospace' : /times|georgia|serif/i.test(system) ? 'serif' : 'sans-serif'}`;
            })());
            return schriften.get(name);
        }

        /** Was gerade dort stehen soll */
        function textJetzt(x) {
            const alt = String(wert(x.o.text) ?? ''), s = x.skript;
            if (!s) return alt;
            if (s.art === 'titel') return s.felder.map(f => lied[f]).filter(Boolean).join(' – ');
            const j = new Date(), zwei = n => String(n).padStart(2, '0');
            const an = (name, sonst) => { const w = wert(s.p[name]); return w == null ? sonst : w === true || w === 'true'; };
            let zeit = '', datum = '';
            if (s.stunde || s.minute || s.sekunde) {
                const h = j.getHours(), sekunden = typeof s.mitSekunden === 'string' ? an(s.mitSekunden, false) : s.mitSekunden, trenner = wert(s.p.delimiter);
                zeit = [s.stunde && zwei(an('use24hFormat', true) ? h : h % 12 || 12), s.minute && zwei(j.getMinutes()), sekunden && zwei(j.getSeconds())].filter(Boolean).join(typeof trenner === 'string' ? trenner : ':');
            }
            if (s.wochentag || s.tag || s.monat || s.jahr) datum = j.toLocaleDateString(sprache, {
                ...(s.wochentag && { weekday: 'long' }), ...(s.tag && { day: 'numeric' }), ...(s.monat && { month: 'long' }), ...(s.jahr && { year: 'numeric' }) });
            const neu = [datum, zeit].filter(Boolean).join(' ');
            return /\p{Lu}{2}/u.test(alt) && alt === alt.toUpperCase() ? neu.toUpperCase() : neu;
        }

        const stift = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        function umbrechen(text, breite) {
            const zeilen = text.replace(/\r/g, '').split('\n').slice(0, 200);
            return !breite ? zeilen : zeilen.flatMap(z => {
                const aus = [''];
                for (const w of z.split(/(?<=\s)/)) { if (aus.at(-1) && stift.measureText((aus.at(-1) + w).trimEnd()).width > breite) aus.push(w); else aus[aus.length - 1] += w; }
                return aus;
            });
        }
        const ZEILE = 1.2;
        /** Schriftgröße in Pixeln der Szene. „size“ ist der Kasten, den der Text beim Speichern hatte: daran eichen. Sonst schätzen (300 dpi). */
        const geeicht = new WeakMap();          // beim Umbauen steht dort womöglich schon ein anderer Text
        function schriftGroesse(o, familie, rand) {
            const punkt = zahl(o.pointsize, 32), da = geeicht.get(o);
            if (da) return da.px * punkt / da.punkt;
            const px = schriftEichen(o, familie, rand);
            geeicht.set(o, { px, punkt });
            return px;
        }
        function schriftEichen(o, familie, rand) {
            const geschaetzt = zahl(o.pointsize, 32) * 300 / 72, [b, h] = vektor(o.size, [0, 0]).map((x, i) => x - 2 * rand[i]);
            const alt = String(wert(o.text) ?? '').trim();
            if (!(b > 0 && h > 0) || !alt || o.limitwidth) return geschaetzt;
            stift.font = `100px ${familie}`;
            const zeilen = umbrechen(alt, 0), breit = Math.max(...zeilen.map(z => stift.measureText(z).width));
            const g = Math.min(h / zeilen.length / ZEILE, breit ? b / breit * 100 : Infinity);
            return g > geschaetzt / 8 && g < geschaetzt * 4 ? g : geschaetzt;
        }

        /** Text neu malen, falls er sich geändert hat → true */
        function textMalen(x) {
            const { o, t0 } = x, text = textJetzt(x).slice(0, 5000);
            if (x.zuletzt === text) return false;
            x.zuletzt = text;
            x.leer = !text.trim();
            if (x.leer) return true;
            stift.font = `${x.px}px ${x.familie}`;
            const zeilen = umbrechen(text, o.limitwidth ? zahl(o.maxwidth, 0) : 0).slice(0, o.limitrows ? Math.max(1, zahl(o.maxrows, 1)) : 200);
            const hoch = x.px * ZEILE, b = Math.max(1, ...zeilen.map(z => stift.measureText(z).width)) + 2 * x.rand + x.px * 0.1, h = zeilen.length * hoch + 2 * x.randH;
            // So fein, wie man es sieht, aber nie größer als nötig
            const f = Math.max(0.05, Math.min(pixelMass * (raum?.perspektive ? 1.5 : Math.abs(vektor(o.scale, [1, 1])[0])), Math.min(4096, MAX) / b, Math.min(4096, MAX) / h));
            const c = stift.canvas;
            c.width = Math.max(1, Math.ceil(b * f));
            c.height = Math.max(1, Math.ceil(h * f));
            stift.scale(c.width / b, c.height / h);
            x.eigeneFarbe = Boolean(wert(o.opaquebackground));
            if (x.eigeneFarbe) { stift.fillStyle = farbeCss(vektor(o.backgroundcolor, [0, 0, 0])); stift.fillRect(0, 0, b, h); }
            stift.fillStyle = x.eigeneFarbe ? farbeCss(vektor(o.color, [1, 1, 1])) : '#fff';
            stift.font = `${x.px}px ${x.familie}`;
            stift.textBaseline = 'middle';
            const seite = x.waagerecht;
            stift.textAlign = seite < 0 ? 'left' : seite > 0 ? 'right' : 'center';
            const ort = seite < 0 ? x.rand + x.px * 0.05 : seite > 0 ? b - x.rand - x.px * 0.05 : b / 2;
            zeilen.forEach((z, i) => stift.fillText(z.trimEnd(), ort, x.randH + (i + 0.5) * hoch));
            const bild = stift.getImageData(0, 0, c.width, c.height);
            // Ringsum weiß statt schwarz, sonst bekommen die Buchstaben dunkle Säume. Bunte Emojis bleiben, wie sie sind.
            if (!x.eigeneFarbe && !/\p{Extended_Pictographic}/u.test(text)) for (let i = 0; i < bild.data.length; i += 4) bild.data[i] = bild.data[i + 1] = bild.data[i + 2] = 255;
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, t0.bilder[0].tex);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bild);
            gl.generateMipmap(gl.TEXTURE_2D);
            filtern(false, false);
            t0.b = b;
            t0.h = h;
            // Links ausgerichtet heißt: Der Text wächst von seiner Stelle aus nach rechts.
            x.versatz = [-seite * b / 2, -x.senkrecht * h / 2];
            return true;
        }
        async function textBauen(o) {
            const familie = await schrift(wert(o.font)), [rand, randH] = vektor(o.padding, [0, 0]).map(x => Math.max(0, x)), schalter = effektSchalter(o);
            const misch = { 2: 'mal', 7: 'schirm' }[zahl(o.colorBlendMode, 0)];
            const s = bauen((o.effects || []).filter(e => e && sichtbar(e.visible)), false, Boolean(misch), false, false, o);
            const stufen = s.stufen.map(x => ({ ...x, prog: programm(x.vert || ECKEN, x.quelle) }));
            await maskenLaden(stufen, zielBreite(o));
            const t0 = { bilder: [{ tex: gl.createTexture(), u: 1, v: 1 }], gif: null, b: 1, h: 1 };
            const text = {
                o, t0, familie, rand, randH, px: schriftGroesse(o, familie, [rand, randH]), skript: laufzeit?.schreibtText(o) ? null : skriptArt(o.text), versatz: [0, 0],
                waagerecht: { left: -1, right: 1 }[wert(o.horizontalalign)] || 0, senkrecht: { bottom: -1, top: 1 }[wert(o.verticalalign)] || 0
            };
            textMalen(text);
            return { t0, text, stufen, schalter, misch, zahl: s.zahl, ruhig: stufen.every(x => x.ruhig && !x.masken.some(m => lebt(m.t))), additiv: false };
        }
        /** Uhren weiterstellen: zweimal pro Sekunde nachsehen, gezeichnet wird nur bei einer Änderung. */
        let textBlick = 0;
        function texteAuffrischen(jetzt) {
            if (jetzt - textBlick < 500 && jetzt >= textBlick) return;
            textBlick = jetzt;
            let neu = false;
            for (const d of dinge) if (d.text?.skript && textMalen(d.text)) neu = true;
            if (neu) stand++;
        }

        // -------------------------------------------------- Töne

        const TONARTEN = { mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac', m4a: 'audio/mp4' };
        const toene = [], tonBytes = new Map();
        let tonAn = false;
        function tonBauen(o) {
            const dateien = [o.sound].flat().filter(n => typeof n === 'string' && paket.has(n));
            const still = wert(o.startsilent) === true;         // den Ton startet erst ein Skript
            if (!dateien.length || still && !laufzeit) return;
            for (const n of dateien) if (!tonBytes.has(n)) tonBytes.set(n, new Blob([paket.get(n)]));
            const adressen = dateien.map(n => URL.createObjectURL(new Blob([paket.get(n)], { type: TONARTEN[n.split('.').pop().toLowerCase()] || '' })));
            const a = new Audio(), art = wert(o.playbackmode) || 'loop', t = { o, a, art, adressen, nr: -1, uhr: 0, laeuft: false, gespielt: false, kaputt: 0, gewollt: !still };
            a.preload = 'auto';
            a.loop = art === 'loop' && adressen.length === 1;
            t.naechster = () => {
                t.nr = art === 'random' ? Math.floor(Math.random() * adressen.length) : (t.nr + 1) % adressen.length;
                a.src = adressen[t.nr];
                a.play().catch(() => {});
            };
            a.onended = () => {
                t.kaputt = 0;
                if (!t.laeuft) return;
                if (art === 'single' && t.nr === adressen.length - 1) { t.gespielt = true; return; }
                const von = art === 'random' ? Math.max(0, zahl(o.mintime, 0)) : 0, bis = art === 'random' ? Math.max(von, zahl(o.maxtime, von)) : 0;
                t.uhr = setTimeout(() => { if (t.laeuft) t.naechster(); }, (von + Math.random() * (bis - von)) * 1000);
            };
            a.onerror = () => { if (++t.kaputt < adressen.length) a.onended(); else console.warn('[Szene] Ton', o.name || o.id); };
            t.auffrischen = toeneSteuern;
            t.play = () => { if (t.gespielt || t.a.ended || t.laeuft && art === 'single') { t.gespielt = false; t.nr = -1; t.laeuft = false; } t.gewollt = true; toeneSteuern(); };
            t.pause = () => { t.gewollt = false; toeneSteuern(); };
            t.stop = () => { t.pause(); t.nr = -1; t.gespielt = false; };
            t.isPlaying = () => t.gewollt && !t.gespielt;
            toene.push(t);
        }
        function tonWeg(t) {
            t.stop();
            t.a.removeAttribute('src');
            t.adressen.forEach(x => URL.revokeObjectURL(x));
            toene.splice(toene.indexOf(t), 1);
        }
        /** Läuft nur, wenn „Live-Hintergrund-Audio“ an ist. Lautstärke und Pause regelt zusätzlich die Brücke. */
        function toeneSteuern() {
            for (const t of toene) {
                t.a.volume = Math.max(0, Math.min(1, zahl(t.o.volume, 1)));
                const an = tonAn && t.gewollt && sichtbar(t.o.visible) && !t.gespielt;
                // Vor dem ersten Klick verbietet der Browser Ton. Darum beim nächsten Anlass nochmal versuchen.
                if (an && t.laeuft && t.a.paused && !t.a.ended && t.a.src) t.a.play().catch(() => {});
                if (an === t.laeuft) continue;
                t.laeuft = an;
                if (!an) { clearTimeout(t.uhr); t.a.pause(); } else if (t.nr < 0 || t.a.ended) t.naechster(); else t.a.play().catch(() => {});
            }
        }
        window.astrieTonWechsel = an => { tonAn = an; toeneSteuern(); };

        // -------------------------------------------------- Shader aus Effekten bauen

        const KOPF = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv0;
out vec4 farbe;
uniform float zeit;
uniform vec4 toenung;
uniform vec4 bildAus;      // Ausschnitt der Textur: Ursprung, Größe
uniform vec2 bildDreh;
uniform float seiten;      // Breite / Höhe
uniform vec2 masse;        // Breite, Höhe in Pixeln der Szene
const float TAU = 6.28318530718;
vec2 dreh(vec2 v, float w) { float s = sin(w), c = cos(w); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
vec4 wellen(float w) { return w * vec4(1.0, -0.16161616, 0.0083333, -0.00019841); }
vec4 wellen2(float w) { return w * vec4(-0.5, 0.041666666, -0.0013888889, 0.000024801587); }
vec4 hochz(vec4 v, float p) { return pow(abs(v), vec4(p)) * sign(v); }
`;
        const MISCHEN = {
            1: 'min(a, b)', 2: 'a * b', 3: 'max(1.0 - (1.0 - a) / max(b, 1e-4), 0.0)', 4: 'max(a + b - 1.0, 0.0)', 6: 'max(a, b)', 7: '1.0 - (1.0 - a) * (1.0 - b)',
            8: 'min(a / max(1.0 - b, 1e-4), 1.0)', 9: 'min(a + b, 1.0)', 11: 'mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, a))', 13: 'mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, b))',
            12: 'mix(a - (1.0 - 2.0 * b) * a * (1.0 - a), a + (2.0 * b - 1.0) * (sqrt(max(a, 0.0)) - a), step(0.5, b))', 14: 'mix(max(1.0 - (1.0 - a) / max(2.0 * b, 1e-4), 0.0), min(a / max(2.0 - 2.0 * b, 1e-4), 1.0), step(0.5, b))',
            15: 'clamp(a + 2.0 * b - 1.0, 0.0, 1.0)', 16: 'mix(min(a, 2.0 * b), max(a, 2.0 * b - 1.0), step(0.5, b))', 17: 'step(1.0, a + b)',
            18: 'abs(a - b)', 19: 'a + b - 2.0 * a * b', 20: 'max(a + b - 1.0, 0.0)', 24: '(a + b) * 0.5', 31: 'a + b', 30: 'max(a.r, max(a.g, a.b)) * b'
        };
        // Gleiche Werte heißen je nach Version anders: „ui_editor_properties_ripple_scale“ → „ripplescale“
        const schluesselKurz = k => k.replace(/^ui_editor_properties_/, '').replace(/_/g, '').toLowerCase();

        /** Wolken auf einer gekippten Ebene: die vier Ecken (x, y, Tiefe) aus den Werten „perspective warp“ */
        function ebene([x0, y0, x1, y1]) {
            const p = [[x1, 1 - y0], [1 - x1, 1 - y1], [1 - x0, y1], [x0, y0]];
            const ax = p[2][0] - p[0][0], ay = p[2][1] - p[0][1], bx = p[3][0] - p[1][0], by = p[3][1] - p[1][1];
            const kreuz = ax * by - ay * bx || 1e-6, cx = p[0][0] - p[1][0], cy = p[0][1] - p[1][1];
            const s = (ax * cy - ay * cx) / kreuz, t = (bx * cy - by * cx) / kreuz, teil = w => 1 / (Math.abs(w) < 1e-6 ? 1e-6 : w);
            return [[0, 0, teil(s)], [1, 0, teil(t)], [0, 1, teil(1 - t)], [1, 1, teil(1 - s)]].map(([u, v, q]) => [
                ((u - 0.5) * 0.5 * teil(0.5 - (v ? x1 : x0)) + 0.5) * q, ((v - 0.5) * 0.5 * teil(0.5 - (u ? y1 : y0)) + 0.5) * q, q]);
        }

        /** Vier Ecken eines Vierecks → Matrix (zeilenweise), die es auf das Einheitsquadrat zieht. Ecken: links oben, rechts oben, rechts unten, links unten. */
        function viereck([x0, y0], [x1, y1], [x2, y2], [x3, y3]) {
            const ax = x1 - x2, bx = x3 - x2, cx = x0 - x1 + x2 - x3, ay = y1 - y2, by = y3 - y2, cy = y0 - y1 + y2 - y3, n = ax * by - bx * ay || 1e-6;
            const g = (cx * by - bx * cy) / n, h = (ax * cy - cx * ay) / n;
            const m = [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1], [a, b, c, d, e, f, k, l, o] = m;
            const det = a * (e * o - f * l) - b * (d * o - f * k) + c * (d * l - e * k) || 1e-6;       // umkehren
            return [[e * o - f * l, c * l - b * o, b * f - c * e], [f * k - d * o, a * o - c * k, c * d - a * f], [d * l - e * k, b * k - a * l, a * e - b * d]].map(z => z.map(w => w / det));
        }

        /** gruppe: zeigt kein eigenes Bild, sondern verändert das bisher Gezeichnete darunter (composelayer). leer: fängt ohne Bild an. */
        function bauen(effekte, gruppe, premult, eigen = false, leer = false, wer = null) {
            let uniformen = [];          // { name, wert() }
            let samplers = [];           // { name, textur, kacheln }
            const stufen = [];           // jede außer der letzten zeichnet in ein Zwischenbild
            let code = leer ? 'vec4 e0(vec2 u) { return vec4(0.0); }\n' : eigen ? 'vec4 e0(vec2 u) { vec2 p = (lageBild * vec3(u.x - 0.5, 0.5 - u.y, 1.0)).xy * 0.5 + 0.5; vec4 c = texture(t0, p); c.rgb /= max(c.a, 1e-4); return c; }\n' : gruppe ? 'vec4 e0(vec2 u) { vec2 p = (lageBild * vec3(u.x - 0.5, 0.5 - u.y, 1.0)).xy * 0.5 + 0.5; return vec4(texture(t0, clamp(p, 0.001, 0.999)).rgb, 1.0); }\n' : `vec4 e0(vec2 u) { u = clamp(u, 0.0, 1.0); vec2 p = bildAus.xy + vec2(u.x * bildAus.z + u.y * bildDreh.y, u.x * bildDreh.x + u.y * bildAus.w); ${effekte.some(e => effektName(e.file) === 'scroll')
                // Wo fract() springt, hielte die Grafikkarte die Textur für winzig und zeigte eine Naht. Darum die Schrittweite ohne Sprung.
                ? 'return textureGrad(t0, p, dFdx(uv0) * bildAus.zw, dFdy(uv0) * bildAus.zw);' : 'return texture(t0, p);'} }\n`;
            let nr = 0, gesamt = 0, kosten = 1;       // kosten: so viele Texturzugriffe braucht ein Aufruf von e<nr> ungefähr
            const ausgelassen = [];
            /** Bisheriges als eigene Stufe abschließen. Zwischenbilder sind vormultipliziert, sonst bekämen Kanten dunkle Säume. */
            const abschliessen = (gerade = false) => {
                stufen.push(fertigstellen(false, gerade));
                neuAnfangen(gerade);
            };
            let zwischen = false;        // e0 liest schon ein Zwischenbild
            const neuAnfangen = gerade => {
                uniformen = []; samplers = [];
                code = `vec4 e0(vec2 u) { vec4 c = texture(t0, clamp(u, 0.0, 1.0)); ${gerade ? '' : 'c.rgb /= max(c.a, 1e-4); '}return c; }\n`;
                nr = 0; kosten = 1; zwischen = true;
            };
            // Ein fremder Effekt wartet mit seinem letzten Durchgang: Kommt nichts mehr, zeichnet er gleich auf den Bildschirm.
            let haengt = null;
            let last = 0, weich = 0;          // geschätzte Kosten je Bildpunkt; stark weichgezeichnet
            const abhaengen = letzte => { const f = haengt; haengt = null; stufen.push(f(letzte)); neuAnfangen(true); };
            // Weichzeichnen geht in zwei Durchgängen: erst quer, dann hoch.
            const liste = effekte.flatMap(e => /^blur/.test(effektName(e.file)) ? [{ e, achse: 0 }, { e, achse: 1 }] : [{ e }]);
            for (let stelle = 0; stelle < liste.length; stelle++) {
                const { e, achse } = liste[stelle];
                const art = effektName(e.file);
                // So oft liest der Effekt den vorigen. Lohnt sich ein Zwischenbild?
                const rufe = { waterflow: 3, reflection: 2, blur: 9, blurprecise: 9 }[art] || 1;
                const selbst = EFFEKTE.includes(art) && !(art === 'blend' && blendSchwer(e));
                if (haengt) { if (!selbst && fremdAnhaengen(e)) { gesamt++; continue; } abhaengen(false); }
                if (nr && (rufe - 1) * (kosten - 1) > 8) abschliessen();
                const p = e.passes?.[0] || {};
                if (!selbst) { if (fremdBauen(e)) gesamt++; else ausgelassen.push(art); continue; }
                // Nachsehen statt abschreiben: Skripte ändern diese Werte beim Laufen.
                const konst = {};
                const uebernehmen = (quelle, vor = '', auch = true) => {
                    for (const k of Object.keys(quelle || {})) { const n = vor + schluesselKurz(k); if (auch || konst[n] === undefined) Object.defineProperty(konst, n, { configurable: true, enumerable: true, get: () => quelle[k] }); }
                };
                uebernehmen(p.constantshadervalues);
                const combo = {};
                for (const [k, v] of Object.entries(p.combos || {})) combo[k.toUpperCase()] = Number(v) || 0;
                const namen = [...p.textures || []];
                (p.usertextures || []).forEach((n, i) => { const w = typeof n === 'object' ? n?.name : n; if (typeof w === 'string' && !(w in cover)) starr.add(w); if (w in cover) namen[i] = `${w}|${namen[i] || ''}`; });
                const neueTexturen = [];
                const U = (name, sonst) => {
                    const n = `w${uniformen.length}`;
                    const liste = Array.isArray(sonst);
                    uniformen.push({ name: n, n: liste ? sonst.length : 1, wert: () => liste ? vektor(konst[name], sonst) : [zahl(konst[name], sonst)] });
                    return n;
                };
                const T = (i, standard) => {
                    const name = namen[i] || standard;
                    const ebene = ebenenName(name);
                    if (!name || ebene === null && /^(_rt_|util\/white$)/.test(name) || ebene !== null && (ebene === wer?.id || !nachId.has(ebene))) return null;
                    const da = samplers.find(s => s.textur === name) || neueTexturen.find(s => s.textur === name);
                    if (da) return da.name;
                    const s = { name: `m${samplers.length + neueTexturen.length}`, textur: name };
                    neueTexturen.push(s);
                    return s.name;
                };
                // Wo die Maske steht, ist je nach Effekt verschieden: nach dem Namen suchen
                const maskeFinden = () => (e.passes || []).flatMap(x => x?.textures || []).find(n => /^masks\//.test(n || ''));
                const maske = (t, ort = 'u') => t ? `maske_${t}(${ort})` : '1.0';
                const vorher = `e${nr}`;
                // Die Musik ist für alle Pixel gleich: einmal je Bild hier ausrechnen statt im Shader.
                const puls = () => {
                    const name = `w${uniformen.length}`, kanal = combo.AUDIOPROCESSING;
                    uniformen.push({ name, n: 1, live: true, ein: 'puls', angaben: () => [zahl(konst.frequencymin, 0) | 0, zahl(konst.frequencymax, 1) | 0, kanal, ...vektor(konst.audiobounds, art === 'shake' ? [0, 1.2] : [0.5, 1]), zahl(konst.audioexponent, 1), zahl(konst.audioamount, 1)], wert: () => {
                        const von = Math.max(0, Math.min(15, zahl(konst.frequencymin, 0) | 0)), bis = Math.max(von, Math.min(15, zahl(konst.frequencymax, 1) | 0));
                        let summe = 0, n = 0;
                        for (let i = von; i <= bis; i++) { if (kanal !== 2) { summe += ton[i]; n++; } if (kanal !== 1) { summe += ton[16 + i]; n++; } }
                        const [a, b] = vektor(konst.audiobounds, art === 'shake' ? [0, 1.2] : [0.5, 1]);
                        const t = Math.max(0, Math.min(1, (summe / n - a) / Math.max(1e-4, b - a)));
                        return [Math.min(1, (t * t * (3 - 2 * t)) ** zahl(konst.audioexponent, 1)) * zahl(konst.audioamount, 1)];
                    } });
                    return name;
                };
                /** Wert, der je Bild einmal hier statt für jeden Punkt im Shader gerechnet wird. zeiger: ändert sich nur mit der Maus. ein und angaben: So heißt er im Rezept, dort rechnet ihn die App. */
                const L = (n, fn, zeiger = false, ein = '', angaben = null) => { const name = `w${uniformen.length}`; uniformen.push({ name, n, live: true, zeiger, wert: fn, ein, angaben }); return name; };
                let k = '';
                if (art === 'shake') {
                    const fluss = T(1, 'util/noflow'), phase = T(2), m = T(3);
                    const r = combo.DIRECTION || 0;
                    if (combo.AUDIOPROCESSING) k = `float o = ${r === 1 ? '1.0 - ' : r === 2 ? '-' : ''}${puls()};`;
                    else {
                        const reib = U('friction', [1, 1]), grenz = U('bounds', [0, 1]);
                        k = `float w = ${U('speed', 1)} * zeit + ${phase ? `${maske(phase)} * TAU` : '0.0'};
    float o = sin(w) * 0.498 + 0.5;
    o = cos(w) < 0.0 ? 1.0 - pow(1.0 - o, ${reib}.x) : pow(o, ${reib}.y);
    o = clamp((o - ${grenz}.x) / max(${grenz}.y - ${grenz}.x, 1e-4), 0.0, 1.0);
    ${r === 0 ? 'o = o * 2.0 - 1.0;' : r === 2 ? 'o -= 1.0;' : ''}`;
                    }
                    const staerke = U('strength', 0.1);
                    // Nur EIN Aufruf des vorigen Effekts: Der Compiler setzt Funktionen ein, zwei Aufrufe verdoppeln den Shader jedes Mal.
                    k += `vec2 d = vec2(0.0);
    if (o != 0.0) {
        vec2 f = (texture(${fluss}, clamp(u, 0.0, 1.0) * ${fluss}s).rg - 0.498) * 2.0;
        d = o * ${staerke} * ${staerke} * f;
        d *= ${maske(m, 'u + d')};
    }
    return ${vorher}(u + d);`;
                } else if (art === 'opacity') k = `float s = ${maske(T(1))} * ${U('alpha', 1)};\n    if (s < 0.002) return vec4(0.0);        // unsichtbar: alle Effekte davor sparen\n    vec4 c = ${vorher}(u); c.a *= s; return c;`;
                else if (art === 'scroll') k = `vec2 v = vec2(${U('speedx', 0.2)}, ${U('speedy', 0.2)}); return ${vorher}(fract((u + sign(v) * v * v * zeit) * ${U('repeat', [1, 1])}));`;
                else if (art === 'waterwaves') {
                    const st = U('strength', 0.1), hoch = U('exponent', 1), per = U('perspective', 0);
                    k = `vec2 r = dreh(vec2(0.0, 1.0), ${U('direction', 0)});
    float ort = abs(dot(u - 0.5, r));
    float s = sin(zeit * ${U('speed', 5)} + dot(u, r) * (${U('scale', 200)} + ${per} * ort));
    s = pow(abs(s), ${hoch}) * sign(s);${combo.DUALWAVES ? `
    float s2 = sin((zeit + ${U('offset2', 0)}) * ${U('speed2', 3)} + dot(u, dreh(vec2(0.0, 1.0), ${U('direction2', 0)})) * ${U('scale2', 66)});
    s *= pow(abs(s2), ${U('exponent2', 1)}) * sign(s2);` : ''}
    return ${vorher}(u + s * vec2(r.y, -r.x) * (${st} * ${st} + ${per} * ort) * ${maske(T(1))});`;
                } else if (art === 'waterflow') {
                    const fluss = T(1, 'util/noflow'), phase = T(2, 'util/noise');
                    k = `vec2 f = (texture(${fluss}, clamp(u, 0.0, 1.0) * ${fluss}s).rg - 0.498) * 2.0;
    float menge = min(length(f), 1.0);
    if (menge < 0.012) return ${vorher}(u);
    float ph = smoothstep(0.2, 0.8, texture(${phase}, u * ${U('phasescale', 2)}).r) * 0.25;
    float t = zeit * ${U('speed', 1)} + ph;
    float a = fract(t), b = fract(t + 0.5);
    vec2 d = f * ${U('strength', 1)} * 0.1;
    return mix(${vorher}(u), mix(${vorher}(u + d * (a - 0.5)), ${vorher}(u + d * (b - 0.5)), 2.0 * abs(a - 0.5)), menge);`;
                } else if (art === 'waterripple') {
                    const m = T(1), normal = T(2, 'util/noise');
                    const tempo = U('animationspeed', 0.15), lauf = U('scrollspeed', 0), st = U('ripplestrength', 0.1);
                    const gross = U(konst.ripplescale != null ? 'ripplescale' : 'scale', 1);
                    k = `vec2 l = dreh(vec2(0.0, 1.0), ${U('scrolldirection', 0)}) * ${lauf} * ${lauf} * zeit;
    vec2 g = ${gross} * vec2(seiten, ${U('ratio', 1)});
    vec3 n1 = texture(${normal}, (u + zeit * ${tempo} * ${tempo} + l) * g).xyz * 2.0 - 1.0;
    vec3 n2 = texture(${normal}, (u * 1.333 - zeit * ${tempo} * ${tempo} + l) * g).xyz * 2.0 - 1.0;
    return ${vorher}(u + normalize(vec3(n1.xy + n2.xy, n1.z + 1e-4)).xy * ${st} * ${st} * ${maske(m)});`;
                } else if (art === 'foliagesway') {
                    const m = T(1), rausch = T(2, 'util/noise');
                    const r = U('scrolldirection', 0), ph = U('phase', 0.5), tempo = U('speeduv', 5), hoch = U('power', 1), st = U('strength', 0.4);
                    k = `vec2 q = dreh(u, ${r});
    float w = (texture(${rausch}, u * ${U('scale', 0.05)}).g * TAU + q.x * 10.0 + q.y * 5.0) * ${ph};
    float asp = seiten * ${U('ratio', 0.3)};
    vec2 z = dreh(vec2(1.0 / asp, asp), ${r}) * ${st} * ${st} * 0.005 * ${maske(m)};
    vec2 o = vec2(dot(hochz(sin(w + wellen(${tempo} * zeit)), ${hoch}), vec4(1.0)), dot(hochz(sin(0.4 + w + wellen2(${tempo} * zeit)), ${hoch}), vec4(1.0)));
    return ${vorher}(u + z * o);`;
                } else if (art === 'twirl') {
                    const mitte = U('center', [0.5, 0.5]), gross = U('size', 0.5), weich = U('feather', 0.002), achse = U('angle', 0), verh = U('ratio', 1);
                    const ell = combo.ELLIPTICAL !== 0;
                    k = `vec2 q = (u - ${mitte}) * vec2(seiten, 1.0);
    ${ell ? `q = dreh(q, ${achse}); q.x *= ${verh};` : ''}
    float d = length(q), rand = 1.0 - smoothstep(${gross} - ${weich}, ${gross} + ${weich} + 1e-5, d);
    q = dreh(q, sin(zeit * ${U('speed', 1)} + ${U('phase', 0)} * TAU) * ${U('amount', 1)} * ${combo.INNER ? `${gross} / max(d, 1e-4)` : `d / ${gross}`});
    ${ell ? `q.x /= ${verh}; q = dreh(q, -${achse});` : ''}
    q = q / vec2(seiten, 1.0) + ${mitte};
    ${combo.REPEAT !== 0 ? 'q = fract(q);' : ''}
    return ${vorher}(mix(u, q, rand * ${maske(T(1))}));`;
                } else if (art === 'pulse') {
                    const rausch = T(1, 'util/noise'), m = T(2), versatz = T(3);
                    const grenz = U('bounds', [0, 1]);
                    const p = combo.AUDIOPROCESSING ? puls() : `pow(max(smoothstep(${grenz}.x, ${grenz}.y, sin(zeit * ${U('speed', 3)} + ${U('phase', 0)} + ${versatz ? `${maske(versatz)} * TAU` : '0.0'}) * 0.5 + 0.5) * ${U('amount', 1)} + texture(${rausch}, vec2(zeit, zeit * 0.333) * ${U('noisespeed', 0.1)}).r * ${U('noiseamount', 0)}, 0.0), ${U('power', 1)})`;
                    k = `vec4 c = ${vorher}(u), v = c; float p = ${p};
    ${combo.PULSECOLOR !== 0 ? `{ vec3 a = c.rgb * ${U('tintlow', [1, 1, 1])}, b = c.rgb * ${U('tinthigh', [1, 1, 1])}; c.rgb = mix(a, ${MISCHEN[combo.BLENDMODE ?? 9] || 'b'}, p); }` : ''}
    ${combo.PULSEALPHA ? 'c.a *= p;' : ''}
    return max(mix(v, c, ${maske(m)}), 0.0);`;
                } else if (art === 'tint') {
                    const m = T(1);
                    k = `vec4 c = ${vorher}(u); vec3 a = c.rgb, b = ${U('color', [1, 0, 0])}; c.rgb = mix(a, ${MISCHEN[combo.BLENDMODE ?? 30] || 'b'}, ${m ? `${maske(m)} * ` : ''}${U('alpha', 1)}); return c;`;
                } else if (art === 'blend') {
                    const bild = T(1), m = T(2);
                    if (!bild) { ausgelassen.push(art); continue; }
                    k = `vec4 c = ${vorher}(u), x = texture(${bild}, clamp(u, 0.0, 1.0) * ${bild}s); vec3 a = c.rgb, b = x.rgb; c.rgb = mix(a, ${MISCHEN[combo.BLENDMODE ?? 0] || 'b'}, clamp(x.a * ${U('multiply', 1)} * ${maske(m)}, 0.0, 1.0)); return c;`;
                }
                else if (art === 'clouds') {
                    const bild = T(1, 'util/clouds_256'), m = T(2), st = U('alpha', 1), ab = U('threshold', 0);
                    const tempo = combo.PERSPECTIVE ? U('speed', [0.01, 0.01, -0.02, -0.02]) : U('speed', [0.01, -0.02]), gross = U('scale', [1.3, 1.3, 0.5, 0.5]);
                    let ort = `vec4 w = vec4((u + zeit * ${tempo}.x) * ${gross}.xy, (u + zeit * ${tempo}.y) * ${gross}.zw); w.xz *= seiten;`;
                    if (combo.PERSPECTIVE) {
                        const ecken = [0, 1, 2, 3].map(i => {
                            const name = `w${uniformen.length}`;
                            uniformen.push({ name, n: 3, wert: () => ebene(vektor(konst.perspectivewarp, [0, 0, 0, 0]))[i] });
                            return name;
                        });
                        ort = `vec3 e = mix(mix(${ecken[0]}, ${ecken[1]}, u.x), mix(${ecken[2]}, ${ecken[3]}, u.x), u.y);
    vec2 q = e.xy / e.z;
    vec4 w = (q.xyxy + zeit * ${tempo}) * ${gross};`;
                    }
                    k = `vec4 c = ${vorher}(u);
    ${ort}
    float l = ${U('smoothness', 0)}, x = textureLod(${bild}, w.xy, l).r * textureLod(${bild}, vec2(-w.w, w.z), l).r;
    float s = smoothstep(${ab}, ${ab} + max(${U('feather', 0.5)}, 1e-3), x) * ${st};
    vec3 a = c.rgb, b = mix(${U('colorend', [1, 1, 1])}, ${U('colorstart', [1, 1, 1])}, s)${combo.SHADING === 0 ? '' : ' * x'};
    s *= ${maske(m)};
    c.rgb = mix(a, ${MISCHEN[combo.BLENDMODE ?? 0] || 'b'}, s);
    ${combo.WRITEALPHA ? 'c.a = s;' : ''}
    return c;`;
                } else if (art === 'reflection') {
                    const m = T(1);
                    k = `vec4 c = ${vorher}(u); float s = ${m ? maske(m) : '0.0'};
    if (s < 0.004) return c;
    vec2 d = u - 0.5;
    vec4 r = ${vorher}(0.5 + dreh(vec2(d.x, -(d.y + ${U('offset', 0)})), ${U('direction', 0)}));
    return clamp(mix(mix(c, r, s), c + r * s, ${U('additive', 1)}), 0.0, 1.0);`;
                } else if (art === 'godrays') {
                    // Das Original rechnet fünf Durchgänge mit Zwischenbildern. Hier: acht Proben entlang des Strahls aus dem Bild darunter.
                    const teile = e.passes || [], strahl = teile[1] || {}, sc = {};
                    for (const [x, v] of Object.entries(strahl.combos || {})) sc[x.toUpperCase()] = Number(v) || 0;
                    uebernehmen(strahl.constantshadervalues, 'strahl');
                    const proben = zahl(konst.strahlraylength, 0.5) < 0.03 ? 1 : 8;          // ganz kurze Strahlen sieht man nicht einzeln
                    const m = T(1), rausch = T(2, 'util/clouds_256'), tempo = U('noisespeed', 0.15), weich = U('noisesmoothness', 0.2);
                    k = `vec4 c = ${vorher}(u);
    vec2 r = ${sc.CASTER ? `dreh(vec2(0.0, -0.5), ${U('strahldirection', 0)})` : `${U('strahlcenter', [0.5, 0.5])} - u`} * min(${U('strahlraylength', 0.5)}, 1.0);
    vec4 s = vec4(0.0);
    for (int i = 0; i < ${proben}; i++) {
        vec2 p = u + r * (float(i) + 0.5) / ${proben}.0;
        vec4 x = e0(p);
        s += vec4(x.rgb * x.a, 1.0) * step(${U('raythreshold', 0.5)}, dot(x.rgb, vec3(0.11, 0.59, 0.3))) * ${m ? maske(m, 'p') : '1.0'} * (${proben}.0 - float(i)) / ${proben * (proben + 1) / 2}.0;
    }
    vec2 n = ${U('noisescale', 3)} * (u + zeit * ${tempo}), n2 = ${U('noisescale', 3)} * (vec2(-u.x, u.y) * 0.633 + 0.5 * zeit * ${tempo} * vec2(1.0, -1.0));
    float z = mix(1.0, texture(${rausch}, n).r * texture(${rausch}, n2).r, ${U('noiseamount', 0.4)});
    s.a *= smoothstep(0.5 - ${weich}, 0.5 + ${weich}, z);
    s *= 1.5 * ${U('strahlrayintensity', 1)};
    vec3 a = c.rgb, b = s.rgb * ${U('strahlcolor', [1, 1, 1])};
    c.rgb = mix(a, ${MISCHEN[9]}, clamp(s.a, 0.0, 1.0));
    return c;`;
                }
                else if (art === 'blendgradient') {
                    // Ein Bild blendet entlang einer Maske ein: erst die dunklen Stellen, zuletzt die hellen.
                    const bild = T(1), verlauf = T(2, 'util/clouds_256'), m = T(3), breite = U('gradientscale', 0.05), weit = U('multiply', 1);
                    const ort = combo.TRANSFORMUV ? `vec2 q = dreh(u - ${U('blendoffset', [0, 0])} / masse - 0.5, ${U('blendangle', 0)}) * masse / ${bild ? `${bild}g` : 'masse'} / max(${U('blendscale', 1)}, 1e-3) + 0.5;` : 'vec2 q = u;';
                    k = `vec4 c = ${vorher}(u);
    ${ort}
    ${combo.TRANSFORMUV && combo.TRANSFORMREPEAT === 1 ? 'q = fract(q);' : ''}
    float g = ${maske(verlauf, 'q')}, m = ${maske(m)};
    float s = smoothstep(clamp(g - ${breite}, 0.0, 1.0), clamp(g + ${breite}, 0.0, 1.0) + 1e-4, ${weit} + 1e-4) * m;
    ${combo.TRANSFORMUV && !combo.TRANSFORMREPEAT ? 's *= step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);' : ''}
    vec4 x = ${bild ? `texture(${bild}, clamp(q, 0.0, 1.0) * ${bild}s)` : 'vec4(1.0)'};
    ${combo.WRITEALPHA ? `float deck = mix(c.a, x.a, s); c.rgb = deck > 1e-4 ? mix(c.rgb * c.a, x.rgb * x.a, s) / deck : c.rgb; c.a = deck;` : `vec3 a = c.rgb, b = x.rgb; c.rgb = mix(a, ${MISCHEN[combo.BLENDMODE ?? 0] || 'b'}, s * x.a);`}
    ${combo.EDGEGLOW ? `c.rgb = max(mix(c.rgb, ${U('edgecolor', [1, 0.75, 0])}, step(abs(g - ${weit}), ${breite} * 0.5) * step(0.01, ${weit}) * step(${weit}, 0.999) * m * ${U('edgebrightness', 1)}), 0.0);` : ''}
    return c;`;
                } else if (art === 'lightshafts') {
                    // Strahlen in einem frei gezogenen Viereck. Zwei Lagen Körnung, quer fein und längs weit gestreckt, ziehen gegeneinander.
                    const korn = namen[1] ? T(1) : T(-1, 'eigene/koernig'), farben = combo.RENDERING ? T(2, 'gradient/gradient_iridescent') : null, m = T(3), rund = combo.RAYMODE || 0;
                    const ecken = [0, 1, 2].map(i => { const name = `w${uniformen.length}`; uniformen.push({ name, n: 3, wert: () => viereck(...[['point0', [0.677, 0.013]], ['point1', [0.76, 0.14]], ['point2', [0.467, 1.096]], ['point3', [0.164, 0.449]]].map(([x, sonst]) => vektor(konst[x], sonst)))[i] }); return name; });
                    const weich = U('rayfeather', [0.05, 0.2]), innen = U('rayradius', 0.2), glatt = U('raysmoothness', 0.75), gross = U('rayscale', [0.5, 0.1]), tempo = U('rayspeed', 0.2);
                    const rand = `smoothstep(0.50001, 0.5 - ${weich}.x, abs(q.x - 0.5)) * smoothstep(0.50001, 0.5 - ${weich}.y, abs(q.y - 0.5))`;
                    k = `vec4 c = ${vorher}(u);
    vec3 e = vec3(dot(${ecken[0]}, vec3(u, 1.0)), dot(${ecken[1]}, vec3(u, 1.0)), dot(${ecken[2]}, vec3(u, 1.0)));
    if (e.z <= 0.0) return c;
    vec2 q = e.xy / e.z, g = ${gross};
    ${rund === 1 ? `vec2 d = q - 0.5; g.x *= 4.0;
    q = vec2(atan(d.y, d.x) / TAU + 0.5, smoothstep(${innen}, 1.0, length(d) * 2.0));
    float s = smoothstep(${U('rayzstartangle', 0)} - 1e-5, ${U('rayzstartangle', 0)} + ${weich}.x, q.x) * smoothstep(${U('rayzzendangle', 1)} + 1e-5, ${U('rayzzendangle', 1)} - ${weich}.x, q.x) * smoothstep(0.50001, 0.5 - ${weich}.y, abs(q.y - 0.5));`
    : rund === 2 ? `vec2 d = ${['q', 'vec2(1.0 - q.x, q.y)', 'vec2(q.x, 1.0 - q.y)', '1.0 - q'][combo.RAYCORNER || 0]}; g.x *= 4.0;
    q.x = atan(d.y, d.x) / TAU * 4.0;
    q.y = smoothstep(${innen}, 1.0, max(d.x, d.y) + (texture(${korn}, vec2(q.x * 0.054 * ${U('noisescale', 1)}, 0.0)).r - 0.5) * ${U('noiseamount', 0.33)});
    float s = ${rand};` : `float s = ${rand};`}
    s *= (1.0 - q.y) * ${maske(m)};
    if (s <= 0.0) return c;
    float w = texture(${korn}, q * vec2(0.054, 0.0031) * g + zeit * ${tempo} * vec2(0.003, 0.00038)).r * texture(${korn}, q * vec2(0.073, 0.006) * g - zeit * ${tempo} * vec2(0.0047, 0.00074)).r;
    s *= smoothstep((1.0 - ${glatt}) * 0.3, 0.3 + ${glatt} * 0.7, pow(w, ${U('colorwexponent', 1)}));
    vec3 a = c.rgb, b = ${farben ? `texture(${farben}, vec2(clamp(q.y, 0.002, 0.998), 0.5)).rgb` : `mix(${U('colorastart', [1, 1, 1])}, ${U('colorend', [0.5, 0.8, 1])}, q.y)`} * ${U('colorwintensity', 1)};
    ${leer ? 'return vec4(b, s);' : `c.rgb = mix(a, ${MISCHEN[combo.BLENDMODE ?? 31] || 'b'}, s); c.a = ${combo.WRITEALPHA ? 's' : 'max(c.a, s)'}; return c;`}`;
                } else if (art === 'cloudmotion') {
                    const m = T(1), rausch = T(2, 'util/perlin_256');
                    k = `float r = texture(${rausch}, vec2(u.x * seiten * ${U('granularityhorizontal', 0.5)}, u.y) * ${U('granularity', 2)} + vec2(zeit * ${U('speed', 0.02)}, 0.0)).r * 2.0 - 1.0;
    vec2 d = dreh(vec2(0.0, r), ${U('direction', TAU / 4)}) * ${U('amount', 0.1)} * ${maske(m)};
    ${m ? `d *= ${maske(m, 'u + d')};` : ''}
    return ${vorher}(u + d);`;
                } else if (art === 'iris') {
                    // Augen springen kurz von Punkt zu Punkt und ruhen dazwischen. Für alle Punkte gleich, darum hier gerechnet.
                    const m = T(1);
                    const weg = L(2, () => {
                        const t = uhr * zahl(konst.speed, 1) + zahl(konst.phase, 0), n = Math.floor(t), [gx, gy] = vektor(konst.scale, [1, 1]), wackeln = zahl(konst.noiseamount, 0.5), ruhe = 1 - Math.max(0.01, zahl(konst.rough, 0.2));
                        const ziel = i => [Math.sin(1.9 * i) + Math.sin(2.5 * i + 1), Math.sin(1.9 * i) + Math.sin(2.5 * i + 2)], von = ziel(n), nach = ziel(n + 1);
                        let x = Math.max(0, Math.min(1, (0.5 - 0.5 * Math.cos((t - n) * Math.PI) - ruhe) / (1 - ruhe)));
                        x = x * x * (3 - 2 * x);
                        return [(von[0] + (nach[0] - von[0]) * x + Math.sin(t) * wackeln) * gx * 0.001, (von[1] + (nach[1] - von[1]) * x + Math.cos(t) * wackeln) * gy * 0.001];
                    }, false, 'iris', () => [zahl(konst.speed, 1), zahl(konst.phase, 0), ...vektor(konst.scale, [1, 1]), zahl(konst.noiseamount, 0.5), zahl(konst.rough, 0.2)]);
                    k = `vec2 p = u + ${weg} * ${maske(m)}; vec4 c = ${vorher}(p);
    ${combo.BACKGROUND && m ? `c.rgb = mix(${U('color', [1, 1, 1])}, c.rgb, ${maske(m, 'p')});` : ''}
    return c;`;
                } else if (art === 'wateroverlay') {
                    // Sanftes Schwappen aus ein paar Sinuswellen. Zum Rand hin ruhig, damit nichts von außen hereinrutscht.
                    const st = U('strength', 0.3);
                    k = `vec2 q = vec2(u.x * seiten, u.y) * TAU * ${U('scale', 0.666)}; float t = zeit * ${U('animationspeed', 0.5)};
    vec2 h = ${st} * 0.04 * vec2(1.0 / seiten, 1.0), w = vec2(0.5 * sin(q.y + t) + 0.28 * sin(2.3 * q.y - 1.4 * t) + 0.22 * sin(1.7 * q.x + 0.8 * t), 0.5 * sin(1.1 * q.x - 0.9 * t) + 0.26 * sin(2.7 * q.x + 1.2 * t) + 0.24 * sin(1.9 * q.y - 1.5 * t));
    vec2 rand = smoothstep(vec2(0.0), 2.0 * h + 1e-4, u) * smoothstep(vec2(0.0), 2.0 * h + 1e-4, 1.0 - u);
    return ${vorher}(u + w * h * rand * ${maske(T(1))});`;
                } else if (art === 'depthparallax') {
                    // Tiefe aus einer Graustufen-Karte: Wir gehen den Blick Schicht für Schicht entlang, bis wir auf etwas treffen.
                    const karte = T(1), m = T(2);
                    if (!karte) { ausgelassen.push(art); continue; }
                    const blick = L(2, () => [0.5 + maus.x, 0.5 + maus.y], true, 'blick'), gross = U('scale', [1, 1]), persp = U('sens', 1), zoom = U('zoom', 1), N = (combo.QUALITY === 2 ? 40 : 20) * (TOUCH ? 0.6 : 1);      // am Handy gröber, das gleicht der letzte Schritt aus
                    k = combo.QUALITY === 0 ? `return ${vorher}(u + (${maske(karte)} * 2.0 - 1.0) * (vec2(u.x, 1.0 - u.y) - vec2(${blick}.x, 1.0 - ${blick}.y)) * vec2(-0.08, 0.08) * ${gross} * ${maske(m)});`
                    : `vec2 z = ${blick} - 0.5;
    float vorn = step(0.0, ${persp}), st = clamp(abs(${persp}), 0.0, 1.0);
    vec2 p = (u - 0.5) / max(0.1, mix(1.0, 1.0 + ${persp} * 0.2, vorn) * (0.5 + 0.5 * ${zoom})) + 0.5;
    z *= 1.0 - 2.0 * vorn;                      // ab hier: wohin der Blick geht
    p += z * ${U('center', 0.3)} * 0.1 * ${gross} * mix(-1.0, -${persp}, st) * vec2(1.0, -1.0);
    vec2 d = mix(vec2(-z.x, z.y), (vec2(0.5 - u.x, u.y - 0.5) - z) * vec2(${persp}, -${persp}), st) * ${gross} * ${maske(m)} * ${(0.1 / N).toFixed(6)};
    float hoch = 1.0, davor = 1.0, t = maske_${karte}(p);
    for (int i = 0; i < ${N} && hoch > t; i++) { davor = t; p -= d; hoch -= ${(1 / N).toFixed(6)}; t = maske_${karte}(p); }
    float nach = t - hoch, vor = davor - hoch - ${(1 / N).toFixed(6)};
    p += d * clamp(nach / max(nach - vor, 1e-4), 0.0, 1.0);
    return ${vorher}(p);`;
                }
                else if (art === 'blur' || art === 'blurprecise') {
                    // Die Maske macht den Radius kleiner, so bleibt Unmaskiertes scharf. „blur“ rechnet im Original in Viertelgröße.
                    const m = T(-1, maskeFinden());
                    for (const x of e.passes || []) uebernehmen(x?.constantshadervalues, '', false);
                    k = `vec2 d = ${achse ? 'vec2(0.0, 1.0)' : 'vec2(1.0, 0.0)'} * ${U('scale', [1, 1])} * ${art === 'blur' ? '3.0' : '0.75'} / masse * ${maske(m)};
    vec4 s = vec4(0.0);
    float g = 0.0;
    for (int i = -8; i <= 8; i += 2) {       // Abstand 2 reicht: Die Kurve ist dafür glatt genug
        float w = exp(-float(i * i) / 24.0);
        vec4 x = ${vorher}(clamp(u + d * float(i), 0.0, 1.0));
        s += vec4(x.rgb * x.a, x.a) * w;
        g += w;
    }
    return vec4(s.rgb / max(s.a, 1e-4), s.a / g);`;
                }
                // Passt es noch? Reine Masken lassen sich später zu viert in eine Textur packen.
                const alle = [...samplers, ...neueTexturen], roh = t => (code + k).includes(`(${t.name},`);
                if (alle.filter(roh).length + Math.ceil(alle.filter(t => !roh(t)).length / 4) + 1 > EINHEITEN) {
                    if (nr) { abschliessen(); stelle--; } else ausgelassen.push(art);       // in einer eigenen Stufe ist wieder Platz
                    continue;
                }
                samplers.push(...neueTexturen);
                nr++;
                gesamt++;
                last += 4 * (rufe + neueTexturen.length);
                if (art === 'depthparallax' && combo.QUALITY !== 0) last += 120;
                if (art === 'godrays') last += 60;
                if (art === 'blur' && !maskeFinden()) weich = Math.max(weich, Math.min(...vektor(konst.scale, [1, 1])));
                kosten = kosten * rufe + neueTexturen.length + (art === 'godrays' || art === 'depthparallax' && combo.QUALITY !== 0 ? 10 : 1);
                code += `vec4 e${nr}(vec2 u) {\n    ${k}\n}\n`;
            }
            // Figuren mit Knochen brauchen am Ende unseren eigenen Vertex-Teil.
            if (haengt && wer?.animationlayers?.length) abhaengen(false);
            // Schwere Ebenen rechnen in ein Zwischenbild, dessen Größe sich nach dem Gerät richtet (leichter()). Danach nur noch abmalen.
            const schwer = !gruppe && Boolean(wer) && typeof wer.image === 'string' && (last >= SCHWER || weich >= 0.6);
            // In voller Qualität ist der Umweg unnötig: Dafür gibt es denselben Durchgang noch einmal direkt für den Bildschirm.
            let direkt = null;
            if (schwer && haengt && weich < 0.6 && samplers.length + 1 <= EINHEITEN) { const davor = code; direkt = haengt(true); code = davor; }
            if (schwer) { if (haengt) abhaengen(false); else if (nr) abschliessen(); }
            if (haengt) abhaengen(true); else stufen.push(fertigstellen(true));
            return { stufen, ausgelassen, zahl: gesamt, last: schwer ? last : 0, kopie: schwer, direkt, teil: weich >= 0.6 && (schwer || gruppe) ? (weich >= 1.5 ? 0.35 : 0.5) : 1 };

            /** Effekt aus dem Workshop: jeder Durchgang ist eine Stufe. Sie rechnen ohne vormultipliziertes Alpha, wie im Original. */
            function fremdBauen(e) {
                if (!fremde || !paket || kaputteEffekte.has(e.file)) return false;
                let f;
                try { f = fremde.effekt(e, paket, json); } catch (fehler) { console.warn('[Szene] Effekt', e.file, fehler.message); kaputteEffekte.add(e.file); return false; }
                const erster = f.paesse[0], direkt = f.paesse.length === 1 && (!erster.binde[0] || erster.binde[0] === 'previous') ? erster.u.einfach : 0;
                const passt = direkt && (direkt - 1) * kosten <= 4 && samplers.length + erster.u.texturen.length < EINHEITEN;
                if (!passt && (nr || !zwischen)) abschliessen(true);
                f.paesse.forEach((p, i) => {
                    last += p.u.gewicht / (p.ziel ? f.fbos.get(p.ziel) || 1 : 1) ** 2;
                    const stufe = fremdStufe([{ e, p }], passt, f.fbos);
                    if (i < f.paesse.length - 1) stufen.push(stufe(false)); else haengt = Object.assign(stufe, { glieder: [{ e, p }], verbunden: passt });
                });
                return true;
            }
            /** Liest der nächste Effekt nur an der eigenen Stelle, kommt er mit in den wartenden Durchgang: spart jedes Mal einen ganzen Bildschirm. */
            function fremdAnhaengen(e) {
                if (!fremde || !paket || kaputteEffekte.has(e.file)) return false;
                let f;
                try { f = fremde.effekt(e, paket, json); } catch { return false; }       // meldet fremdBauen()
                const p = f.paesse[0], glieder = [...haengt.glieder, { e, p }], verbunden = haengt.verbunden;
                if (f.paesse.length > 1 || !p.u.punktweise || p.binde[0] && p.binde[0] !== 'previous' || kaputteEffekte.has(verbundName(glieder))) return false;
                if (glieder.reduce((n, g) => n + g.p.u.texturen.length, samplers.length) >= EINHEITEN || glieder.reduce((n, g) => n + g.p.u.faecher, 0) > 12) return false;
                last += p.u.gewicht;
                haengt = Object.assign(fremdStufe(glieder, verbunden, f.fbos), { glieder, verbunden });
                return true;
            }
            function verbundName(glieder) { return glieder.map(g => g.e.file).join(' + '); }
            function fremdStufe(glieder, verbunden, fbos) {
                const eigene = [], bilder = [], letztes = glieder.at(-1).p, u = fremde.verbinden(glieder.map(g => g.p.u));
                let ruhig = true, zeiger = false;
                glieder.forEach(({ p }, k) => {
                    const um = t => fremde.umbenennen(t, k);
                    for (const t of p.u.texturen) {
                        if (t.nr === 0 && (verbunden || k)) continue;
                        const gebunden = p.binde[t.nr] || (t.nr === 0 ? 'previous' : null), da = p.namen[t.nr] || t.default, ebene = da ? ebenenName(da) : null, aufl = um(`x_g_Texture${t.nr}Resolution`);
                        if (gebunden || ebene !== null && ebene === wer?.id) bilder.push({ name: um(t.name), bild: gebunden || 'previous', aufl });
                        else bilder.push({ name: um(t.name), textur: da && (ebene === null || nachId.has(ebene)) && !/^_rt_(?!image)/.test(da) ? String(da) : 'util/white', aufl, fremd: true });
                    }
                    for (const x of p.u.uniformen) { if (/^g_Texture\d+Resolution$/.test(x.name) && x.name !== 'g_Texture0Resolution') continue; eigene.push({ ...fremdWert(x, p.u.werte[x.name], p.werte, p.ziel ? fbos.get(p.ziel) || 1 : 1), name: um(x.glsl) }); }
                    if (p.u.ton) tonGefragt = true;
                    if (p.u.zeit || p.u.ton || p.u.maus) ruhig = false;
                    if (p.u.maus) zeiger = true;
                });
                // Shader eines Bilds rechnen mit Bildstellen, die am Rand des Bilds enden, nicht am Rand der oft aufgerundeten Textur.
                const anteil = glieder[0].e.anteil;
                if (anteil) eigene.push({ name: 'anteil_', n: 2, wert: () => anteil });
                const vert = anteil ? u.vert.replace('uniform vec2 masse_;', 'uniform vec2 masse_;\nuniform vec2 anteil_;').replace(/(\bx_\w*TexCoord\w* = (?:vec\d\()?)uv0\b/g, '$1uv0 * anteil_') : u.vert;
                return letzte => {
                    const ende = letzte ? `farbe = x_gl_FragColor * toenung;${premult ? ' farbe.rgb *= farbe.a;' : ''}` : 'farbe = clamp(x_gl_FragColor, 0.0, 1.0);';
                    const s = verbunden ? fertigstellen(letzte, true, { rumpf: code => u.frag(`${code}\n${anteil ? 'uniform vec2 anteil_;\n' : ''}vec4 vorher_(vec2 u) { return e${nr}(u${anteil ? ' / anteil_' : ''}); }`, ende), eigene, bilder, ruhig, zeiger })
                        : { quelle: `${KOPF}uniform sampler2D t0;\n${u.frag(null, ende)}`, uniformen: eigene, samplers: bilder, ruhig, zeiger };
                    return Object.assign(s, { vert, fremd: verbundName(glieder), ziel: letztes.ziel, teiler: letztes.ziel ? fbos.get(letztes.ziel) || 1 : 1 });
                };
            }

            function fertigstellen(letzte, gerade = false, fremd = null) {
                // Zu viele Texturen für die Grafikkarte: je vier Masken werden die Farbkanäle einer gemeinsamen Textur.
                const packen = samplers.length + 1 > EINHEITEN, pakete = [];
                let masken = '';
                for (const s of samplers) {
                    const roh = code.includes(`(${s.name},`);
                    if (!packen || roh) { masken += `float maske_${s.name}(vec2 u) { return texture(${s.name}, clamp(u, 0.0, 1.0) * ${s.name}s).r; }\n`; continue; }
                    if (!pakete.length || pakete.at(-1).teile.length === 4) pakete.push({ name: `p${pakete.length}`, teile: [] });
                    const p = pakete.at(-1);
                    masken += `float maske_${s.name}(vec2 u) { return texture(${p.name}, clamp(u, 0.0, 1.0)).${'rgba'[p.teile.length]}; }\n`;
                    p.teile.push(s);
                }
                const gepackt = new Set(pakete.flatMap(p => p.teile));
                samplers.splice(0, samplers.length, ...samplers.filter(s => !gepackt.has(s)), ...pakete);
                // Ohne Zeit und ohne Musik kommt immer dasselbe heraus
                const ruhig = !/\bzeit\b/.test(code) && !uniformen.some(u => u.live && !u.zeiger) && (fremd?.ruhig ?? true), zeiger = uniformen.some(u => u.zeiger) || Boolean(fremd?.zeiger);
                code = masken + code;
                const kopf = `${gruppe && !stufen.length ? 'uniform mat3 lageBild;\n' : ''}` + uniformen.map(x => `uniform ${x.n === 1 ? 'float' : `vec${x.n}`} ${x.name};`).join('\n') + '\nuniform sampler2D t0;\n' + samplers.map(s => `uniform sampler2D ${s.name};\nuniform vec2 ${s.name}s;${code.includes(`${s.name}g`) ? ` uniform vec2 ${s.name}g;` : ''}`).join('\n');
                const ende = letzte ? `farbe = e${nr}(uv0) * toenung;${premult ? ' farbe.rgb *= farbe.a;' : ''}` : `farbe = clamp(e${nr}(uv0), 0.0, 1.0);${gerade ? '' : ' farbe.rgb *= farbe.a;'}`;
                if (fremd) return { quelle: `${KOPF}${kopf}\n${fremd.rumpf(code)}`, uniformen: [...uniformen, ...fremd.eigene], samplers: [...samplers, ...fremd.bilder], ruhig, zeiger };
                return { quelle: `${KOPF}${kopf}\n${code}void main() { ${ende} }`, uniformen, samplers, ruhig, zeiger };
            }
        }

        // -------------------------------------------------- Werte für Effekte aus dem Workshop

        let tonGefragt = false;
        const spektrum = new Float32Array(128), spektren = new Map();          // 64 links, 64 rechts
        function spektrumVon(n, seite) {
            const k = `${n}${seite}`, a = spektren.get(k) || spektren.set(k, new Float32Array(n)).get(k), je = 64 / n;
            for (let i = 0; i < n; i++) { let x = 0; for (let j = 0; j < je; j++) x += spektrum[(seite === 'Right' ? 64 : 0) + i * je + j]; a[i] = x / je; }
            return a;
        }
        /** 3×3-Matrix der Szene als 4×4 für fremde Shader */
        const gross4 = m => [m[0], m[1], 0, 0, m[3], m[4], 0, 0, 0, 0, 1, 0, m[6], m[7], 0, 1];
        const EINS4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
        const umkehren4 = m => { const [a, b, , , c, d] = m, n = a * d - b * c || 1e-9; return [d / n, -b / n, 0, 0, -c / n, a / n, 0, 0, 0, 0, 1, 0, (c * m[13] - d * m[12]) / n, (b * m[12] - a * m[13]) / n, 0, 1]; };
        const aufSchirm = d => { const m = d.m, [b, h] = d.groesse; return gross4([m[0] / b, m[1] / b, 0, m[3] / h, m[4] / h, 0, m[6], m[7], 1]); };
        // Werte, die Wallpaper Engine selbst füllt. zeiger: ändert sich nur mit der Maus.
        const EINGEBAUT = {
            g_Time: () => [uhr], g_FrameTime: () => [1 / 60], g_Daytime: () => { const t = new Date(); return [(t.getHours() * 3600 + t.getMinutes() * 60 + t.getSeconds()) / 86400]; },
            g_PointerPosition: () => [0.5 + maus.zx, 0.5 - maus.zy], g_PointerPositionLast: () => [0.5 + maus.x, 0.5 - maus.y], g_ParallaxPosition: () => [0.5 + maus.x, 0.5 - maus.y],
            g_Texture0Resolution: d => [d.groesse[0], d.groesse[1], d.groesse[0], d.groesse[1]], g_TexelSize: (d, teil) => [teil / d.groesse[0], teil / d.groesse[1]], g_TexelSizeHalf: (d, teil) => [teil / d.groesse[0] / 2, teil / d.groesse[1] / 2],
            g_Screen: () => [gross[0], gross[1], gross[0] / gross[1]], g_TextureReductionScale: () => [1], g_Brightness: () => [1], g_Alpha: () => [1], g_UserAlpha: () => [1], g_Color: () => [1, 1, 1], g_Color4: () => [1, 1, 1, 1],
            g_ModelViewProjectionMatrix: aufSchirm, g_EffectModelViewProjectionMatrix: aufSchirm, g_ModelMatrix: d => gross4(d.lokal), g_LayerModelMatrix: d => gross4(d.lokal), g_ModelMatrixInverse: d => umkehren4(gross4(d.lokal)),
            g_ModelViewProjectionMatrixInverse: d => umkehren4(aufSchirm(d)), g_EffectModelViewProjectionMatrixInverse: d => umkehren4(aufSchirm(d)), g_EffectModelMatrix: d => gross4(d.lokal), g_EffectTextureProjectionMatrix: () => EINS4, g_EffectTextureProjectionMatrixInverse: () => EINS4
        };
        /** „blend“ verschoben, verkleinert oder mit mehreren Bildern: Das macht der Shader aus dem Paket der Szene. */
        const blendSchwer = e => { const c = e.passes?.[0]?.combos || {}; return Boolean((c.TRANSFORMUV || c.NUMBLENDTEXTURES > 1) && fremde && paket?.has('shaders/effects/blend.frag')); };
        const passend = (w, n) => w.length === n ? w : Array.from({ length: n }, (_, i) => w[i] ?? 0);
        /** Uniform eines fremden Shaders: Angabe aus der Szene, sonst Vorgabe aus dem Shader, sonst ein eingebauter Wert */
        function fremdWert(x, angabe, quellen, teiler) {
            const mat = x.typ.b === 'm', n = mat ? x.typ.n * x.typ.z : x.typ.n, aus = { name: x.glsl, n, fremd: true, art: mat ? `Matrix${x.typ.n === x.typ.z ? x.typ.n : `${x.typ.n}x${x.typ.z}`}fv` : `${n}${x.typ.b === 'f' ? 'f' : 'i'}v`, mat };
            const ton = x.name.match(/^g_AudioSpectrum(\d+)(Left|Right)$/);
            if (ton) return { ...aus, live: true, ein: 'spektrum', angaben: () => [Number(ton[1]), Number(ton[2] === 'Right')], wert: () => spektrumVon(Number(ton[1]), ton[2]) };
            if (!angabe?.material && EINGEBAUT[x.name]) {
                const fn = EINGEBAUT[x.name], gross = x.feld ? x.feld * n : n;
                return { ...aus, live: true, ein: x.name, teiler, zeiger: /^g_(Pointer|Parallax)/.test(x.name), wert: d => passend(fn(d, teiler), mat ? n : gross) };
            }
            const lesbar = w => typeof w === 'string' ? w.replace(/,/g, ' ') : w, kurz = angabe?.material ? schluesselKurz(angabe.material) : null;
            const sonst = passend(vektor(lesbar(angabe?.default ?? 0), Array(n).fill(0)), n);
            return { ...aus, wert: () => {
                for (const q of quellen) {
                    let k = angabe?.material;
                    if (k && !(k in q)) k = Object.keys(q).find(y => schluesselKurz(y) === kurz);
                    if (k && k in q) { const w = wert(q[k]); return vektor(typeof w === 'boolean' ? Number(w) : lesbar(w), sonst); }
                }
                return sonst;
            } };
        }

        const ECKEN = `#version 300 es
in vec2 ecke;
uniform mat3 lage;
out vec2 uv0;
uniform vec3 tief;      // Tiefe im Raum, nur in 3D-Szenen
void main() { uv0 = vec2(ecke.x, 1.0 - ecke.y); vec3 p = lage * vec3(ecke - 0.5, 1.0); gl_Position = vec4(p.xy, dot(tief, vec3(ecke - 0.5, 1.0)), p.z); }`;
        const PACKEN = `#version 300 es
precision highp float;
in vec2 uv0;
out vec4 farbe;
uniform sampler2D q0; uniform sampler2D q1; uniform sampler2D q2; uniform sampler2D q3;
uniform vec2 s0; uniform vec2 s1; uniform vec2 s2; uniform vec2 s3;
void main() { farbe = vec4(texture(q0, uv0 * s0).r, texture(q1, uv0 * s1).r, texture(q2, uv0 * s2).r, texture(q3, uv0 * s3).r); }`;
        const programme = new Map();
        /** Nur anstoßen: Der Treiber übersetzt so alle Shader nebeneinander, statt dass die Seite auf jeden einzeln wartet. */
        function programm(vert, frag) {
            const s = vert + frag;
            if (programme.has(s)) return programme.get(s);
            const p = gl.createProgram(), teile = [];
            for (const [art, quelle] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
                const sh = gl.createShader(art);
                gl.shaderSource(sh, quelle);
                gl.compileShader(sh);
                gl.attachShader(p, sh);
                teile.push(sh);
            }
            gl.bindAttribLocation(p, 0, 'ecke');
            gl.linkProgram(p);
            const orte = {};
            const aus = { p, teile, quellen: [vert, frag], besitzer: null, ort: n => n in orte ? orte[n] : (orte[n] = gl.getUniformLocation(p, n)) };
            programme.set(s, aus);
            return aus;
        }
        /** Warten, bis es übersetzt ist, ohne den Browser anzuhalten. Wirft, wenn der Shader nicht geht. */
        async function programmFertig(x) {
            const ende = performance.now() + 30000;
            while (parallel && !gl.isContextLost() && !gl.getProgramParameter(x.p, parallel.COMPLETION_STATUS_KHR) && performance.now() < ende) await new Promise(ok => setTimeout(ok, 10));
            if (!gl.getProgramParameter(x.p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Shader: ${x.teile.map(t => gl.getShaderInfoLog(t)).join(' ') || gl.getProgramInfoLog(x.p)}`);
            x.teile.splice(0).forEach(t => gl.deleteShader(t));
        }

        // -------------------------------------------------- Matrizen (3×3, spaltenweise, 2D)

        function mal(a, b, aus = new Float32Array(9)) {
            for (let s = 0; s < 9; s += 3) for (let z = 0; z < 3; z++) aus[s + z] = a[z] * b[s] + a[z + 3] * b[s + 1] + a[z + 6] * b[s + 2];
            return aus;
        }
        function lokal(o) {
            const [x, y] = vektor(o.origin, [0, 0, 0]), [sx, sy] = vektor(o.scale, [1, 1, 1]), w = vektor(o.angles, [0, 0, 0])[2];
            const c = Math.cos(w), s = Math.sin(w);
            return [c * sx, s * sx, 0, -s * sy, c * sy, 0, x, y, 1];
        }
        /** Lage einer ganzen Kette. Hängt etwas an einer Figur („attachment“), geht es mit dem Knochen mit. */
        function ketteRechnen(kette) {
            let m = null;
            for (const o of kette) {
                const halt = o.attachment != null && figuren.get(nachId.get(o.parent))?.halt?.(o.attachment);
                if (halt) m = mal(m, halt);
                m = m ? mal(m, lokal(o)) : lokal(o);
            }
            return m;
        }

        // -------------------------------------------------- Knochen-Figuren

        const figuren = new Map();          // Objekt → Figur
        const KNOCHEN_MAX = 100;
        const KNOCHEN_V = zahl => `#version 300 es
layout(location = 0) in vec2 ort;
layout(location = 1) in vec2 stelle;
layout(location = 2) in uvec4 wer;
layout(location = 3) in vec4 wieviel;
uniform mat3 lage;
uniform vec3 tief;
uniform vec2 figurMass;
uniform vec3 knochen[${zahl * 2}];
out vec2 uv0;
void main() {
    vec3 p = vec3(ort, 1.0);
    vec2 q = vec2(0.0);
    for (int i = 0; i < 4; i++) { int k = int(wer[i]) * 2; q += wieviel[i] * vec2(dot(knochen[k], p), dot(knochen[k + 1], p)); }
    uv0 = stelle;
    vec3 w = lage * vec3(q / figurMass, 1.0);
    gl_Position = vec4(w.xy, dot(tief, vec3(q / figurMass, 1.0)), w.z);
}`;
        /** Uhr der Animations-Ebenen. Flache Figuren und 3D-Modelle teilen sie sich, stellen() rechnet jede für sich. */
        class Bewegt {
            constructor(o, f) { Object.assign(this, { o, f, ebenen: new Map(), neu: true }); }
            /** Uhr einer Animations-Ebene aus der Szene */
            ebene(a) {
                let e = this.ebenen.get(a);
                if (!e) {
                    const film = this.f.filme.find(x => x.id === Number(wert(a.animation))) || null;
                    this.ebenen.set(a, e = { film, frame: 0, vor: -1, laeuft: true, enden: [] });
                }
                return e;
            }
            schritt(dt) {
                for (const a of this.o.animationlayers || []) {
                    const e = a && this.ebene(a);
                    if (!e?.film || !sichtbar(a.visible)) { if (e && e.da) { e.da = false; this.neu = true; } continue; }
                    if (!e.da) e.da = this.neu = true;
                    const menge = zahl(a.blend, 1);
                    if (menge !== e.menge) { e.menge = menge; this.neu = true; }
                    if (e.neu) { e.neu = false; this.neu = true; }
                    if (!e.laeuft) continue;
                    const f = e.film, n = f.bilder, weg = dt * f.fps * zahl(a.rate, 1);
                    let neu = e.frame + weg * (e.rueck ? -1 : 1), melden = [[e.vor, neu]];
                    if (neu >= n || neu < 0) {
                        if (f.modus === 'loop') { neu = (neu % n + n) % n; melden = [[e.vor, n], [-1, neu]]; }
                        else if (f.modus === 'mirror') { e.rueck = neu >= n; neu = Math.max(0, Math.min(n, neu >= n ? 2 * n - neu : -neu)); }
                        else { neu = Math.max(0, Math.min(n, neu)); e.laeuft = false; }
                        e.enden.splice(0).forEach(fn => fn());
                    }
                    if (neu !== e.frame) this.neu = true;
                    e.frame = e.vor = neu;
                    if (laufzeit) for (const x of f.ereignisse || []) if (melden.some(([von, bis]) => x.frame > von && x.frame <= bis)) laufzeit.animEreignis(this.o, x);
                }
                return (this.neu || this.wach) && this.stellen(dt);
            }
        }
        class Figur extends Bewegt {
            constructor(o, f) {
                super(o, f);
                Object.assign(this, { zahl: f.gerippe.length, ecken: f.ecken.length });
                this.vao = gl.createVertexArray();
                gl.bindVertexArray(this.vao);
                this.puffer = [];
                const puffer = (art, daten) => { const b = gl.createBuffer(); gl.bindBuffer(art, b); gl.bufferData(art, daten, gl.STATIC_DRAW); this.puffer.push(b); };
                puffer(gl.ARRAY_BUFFER, f.ort); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
                puffer(gl.ARRAY_BUFFER, f.uv); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
                puffer(gl.ARRAY_BUFFER, f.knochen); gl.enableVertexAttribArray(2); gl.vertexAttribIPointer(2, 4, gl.UNSIGNED_SHORT, 0, 0);
                puffer(gl.ARRAY_BUFFER, f.gewicht); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
                puffer(gl.ELEMENT_ARRAY_BUFFER, f.ecken);
                gl.bindVertexArray(null);
                const umkehr = m => { const d = m[0] * m[4] - m[1] * m[3] || 1e-9; return [m[4] / d, -m[1] / d, 0, -m[3] / d, m[0] / d, 0, (m[3] * m[7] - m[4] * m[6]) / d, (m[1] * m[6] - m[0] * m[7]) / d, 1]; };
                const welt = [];
                for (const k of f.gerippe) welt.push(k.eltern < 0 ? k.ruhe : mal(welt[k.eltern], k.ruhe));
                this.zurueck = welt.map(umkehr);
                // Ruhelage als Ort, Drehung, Größe, damit sich Animationen mischen lassen
                this.ruhe = f.gerippe.map(({ ruhe: m }) => [m[6], m[7], Math.atan2(m[1], m[0]), Math.hypot(m[0], m[1]), Math.hypot(m[3], m[4]) * Math.sign(m[0] * m[4] - m[1] * m[3] || 1)]);
                this.welt = f.gerippe.map(() => new Float32Array(9));
                this.federn = f.gerippe.map(k => k.feder && { x: 0, y: 0, w: 0, vx: 0, vy: 0, vw: 0, ziel: null, fest: false });
                this.hand = new Map();          // Knochen, die ein Skript für dieses Bild gestellt hat
                this.werte = new Float32Array(this.zahl * 6);
                this.stellen();
            }
            /** Aus den Animationen und Federn die Lage aller Knochen rechnen → true */
            stellen(dt = 0) {
                this.neu = this.hand.size > 0;          // Was ein Skript stellt, gilt nur für ein Bild.
                this.wach = false;
                const { gerippe } = this.f, an = (this.o.animationlayers || []).map(a => [a, a && this.ebene(a)]).filter(([a, e]) => e?.film && sichtbar(a.visible));
                for (let k = 0; k < this.zahl; k++) {
                    const r = this.ruhe[k], t = r.slice();
                    for (const [a, e] of an) {
                        const d = e.film.daten[k];
                        if (!d) continue;
                        const letzte = d.length / 5 - 1, i = Math.min(letzte, Math.floor(e.frame)), j = Math.min(letzte, i + 1), z = Math.min(1, e.frame - i), menge = zahl(a.blend, 1), dazu = wert(a.additive) === true;
                        for (let s = 0; s < 5; s++) {
                            const von = d[i * 5 + s];
                            let weg = d[j * 5 + s] - von;
                            if (s === 2) weg -= TAU * Math.round(weg / TAU);
                            const w = von + weg * z;
                            if (!dazu) t[s] += (w - t[s]) * menge;
                            else if (s < 3) t[s] += (w - r[s]) * menge;        // additiv: Unterschied zur Ruhelage
                            else t[s] *= 1 + (w / (r[s] || 1) - 1) * menge;
                        }
                    }
                    const c = Math.cos(t[2]), s = Math.sin(t[2]), m = [c * t[3], s * t[3], 0, -s * t[4], c * t[4], 0, t[0], t[1], 1], p = gerippe[k].eltern;
                    if (p < 0) this.welt[k].set(m); else mal(this.welt[p], m, this.welt[k]);
                    if (this.hand.has(k)) this.welt[k].set(this.hand.get(k));
                    if (this.federn[k]) this.schwingen(k, dt);
                    const v = mal(this.welt[k], this.zurueck[k], HILFE);
                    this.werte.set([v[0], v[3], v[6], v[1], v[4], v[7]], k * 6);
                }
                this.hand.clear();
                return true;
            }
            /** Federn und Schwerkraft: `welt[k]` ist, wo die Animation den Knochen hinhaben will. Er bleibt träge zurück und schwingt nach.
             *  Wie stark die Trägheit wirkt, ist geschätzt. Steifheit und Reibung passen zu den Videos der Anleitung. */
            schwingen(k, dt) {
                const f = this.f.gerippe[k].feder, z = this.federn[k], m = this.welt[k], [sx, sy] = f.spitze;
                const px = m[6], py = m[7], wo = Math.atan2(m[1], m[0]), rx = m[0] * sx + m[3] * sy, ry = m[1] * sx + m[4] * sy, lang = Math.hypot(rx, ry) || 1;
                const alt = z.w + z.x + z.y;
                if (z.ziel) {
                    const dx = px - z.ziel[0], dy = py - z.ziel[1];
                    let dw = wo - z.ziel[2];
                    dw -= TAU * Math.round(dw / TAU);
                    if (f.schiebt && !z.fest) { z.x -= dx * f.traege[1]; z.y -= dy * f.traege[1]; }
                    if (f.dreht && !z.fest) {
                        // Wandert der Knochen, bleibt seine Spitze zurück: Das dreht ihn auch.
                        const c = Math.cos(z.w), s = Math.sin(z.w), ax = rx * c - ry * s, ay = rx * s + ry * c;
                        z.w -= (dw + Math.max(-1, Math.min(1, (ax * dy - ay * dx) / (lang * lang)))) * f.traege[0];
                    }
                    // Hält ein Skript den Knochen fest, spannt sich die Feder trotzdem: Beim Loslassen schnellt er los, wie im Original.
                    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n, frei = z.fest ? 0 : h;
                    for (let i = 0; i < n; i++) {
                        if (f.dreht) {
                            const c = Math.cos(z.w), s = Math.sin(z.w), zug = f.schwer ? ((rx * c - ry * s) * f.schwer[1] - (rx * s + ry * c) * f.schwer[0]) / lang : 0;
                            z.vw = (z.vw + Math.max(-f.kraft, Math.min(f.kraft, zug - Math.min(1e4, f.starr[0]) * z.w)) * h) / (1 + f.reibung[0] * h);
                            z.w += z.vw * frei;
                            if (f.grenze && (z.w < f.grenze[0] || z.w > f.grenze[1])) { z.w = Math.max(f.grenze[0], Math.min(f.grenze[1], z.w)); z.vw = 0; }
                        }
                        if (f.schiebt) {
                            const weich = Math.min(1e4, f.starr[1]), [gx, gy] = f.schwer ? f.schwer : [0, 0];
                            z.vx = (z.vx + (gx * lang - weich * z.x) * h) / (1 + f.reibung[1] * h);
                            z.vy = (z.vy + (gy * lang - weich * z.y) * h) / (1 + f.reibung[1] * h);
                            z.x += z.vx * frei; z.y += z.vy * frei;
                        }
                    }
                }
                if (f.schiebt) {
                    if (!f.achsen[0] || !f.achsen[1]) {         // nur entlang der erlaubten Achse des Knochens
                        const i = f.achsen[0] ? 0 : 3, l = Math.hypot(m[i], m[i + 1]) || 1, ax = m[i] / l, ay = m[i + 1] / l, an = f.achsen[0] || f.achsen[1] ? z.x * ax + z.y * ay : 0;
                        z.x = ax * an; z.y = ay * an;
                    }
                    const weg = Math.hypot(z.x, z.y);
                    if (weg > f.weit) { z.x *= f.weit / weg; z.y *= f.weit / weg; z.vx = z.vy = 0; }
                }
                z.ziel = [px, py, wo];
                const schnell = Math.abs(z.vw) * lang + Math.hypot(z.vx, z.vy);
                if (z.fest || schnell > 0.3 || Math.abs(z.w + z.x + z.y - alt) > 1e-4) this.wach = true; else z.vw = z.vx = z.vy = 0;
                z.fest = false;
                if (z.w) { const c = Math.cos(z.w), s = Math.sin(z.w); for (const i of [0, 3]) { const a = m[i], b = m[i + 1]; m[i] = a * c - b * s; m[i + 1] = a * s + b * c; } }
                m[6] += z.x; m[7] += z.y;
            }
            /** Für Skripte: Name oder Nummer → Nummer, sonst -1 */
            knochen(n) { const k = typeof n === 'number' ? n : this.f.gerippe.findIndex(x => x.name === String(n)); return this.f.gerippe[k] ? k : -1; }
            /** Knochen an diese Stelle setzen (in der Ebene). Mit Feder schwingt er von dort zurück, sobald das Skript loslässt. */
            hinstellen(k, m) {
                const f = this.f.gerippe[k].feder, z = this.federn[k], ziel = z?.ziel;
                if (!m.every(Number.isFinite)) return;
                if (ziel) {
                    if (f.schiebt) { z.x = m[6] - ziel[0]; z.y = m[7] - ziel[1]; }
                    if (f.dreht) { z.w = Math.atan2(m[1], m[0]) - ziel[2]; z.w -= TAU * Math.round(z.w / TAU); }
                    z.fest = true;
                }
                if (!ziel || !f.schiebt && Math.hypot(m[6] - this.welt[k][6], m[7] - this.welt[k][7]) > 1e-3) this.hand.set(k, Float32Array.from(m));
                this.welt[k].set(m);
                this.neu = true;
            }
            elternWelt(k) { const p = this.f.gerippe[k].eltern; return p < 0 ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : this.welt[p]; }
            stoss(k, [x, y], w) { const f = this.f.gerippe[k].feder, z = this.federn[k]; if (!z || ![x, y, w].every(Number.isFinite)) return; if (f.schiebt) { z.vx += x; z.vy += y; } if (f.dreht) z.vw += w; this.neu = true; }
            beruhigen(k) { this.federn.forEach((z, i) => { if (z && (k == null || k === i)) Object.assign(z, { x: 0, y: 0, w: 0, vx: 0, vy: 0, vw: 0, ziel: null }); }); this.neu = true; }
            halt(name) { const h = this.f.halter.get(String(name)); return h && this.welt[h.knochen] ? mal(this.welt[h.knochen], h.m) : null; }
            weg() { gl.deleteVertexArray(this.vao); this.puffer.forEach(b => gl.deleteBuffer(b)); figuren.delete(this.o); }
        }
        const HILFE = new Float32Array(9);
        function figurVon(o, modell) {
            if (figuren.has(o)) return figuren.get(o);
            const bytes = typeof modell.puppet === 'string' && paket.get(modell.puppet);
            if (!bytes) return null;
            try { const f = figurLesen(bytes); if (f.gerippe.length > KNOCHEN_MAX) throw new Error('zu viele Knochen'); figuren.set(o, new Figur(o, f)); } catch (fehler) { console.warn('[Szene] Figur', o.name || o.id, fehler); return null; }
            return figuren.get(o);
        }
        /** Alle Figuren ein Stück weiter. Was an ihnen hängt, wandert mit. */
        function figurenSchritt(dt) {
            for (const f of figuren.values()) {
                const d = dingVon(f.o);
                if (d?.netz && !d.da) continue;           // unsichtbares Modell
                if (!f.schritt(dt)) continue;
                if (d) d.rege = uhr;
                figurBewegt = true;
                for (const o of f.kinder ||= objekte.filter(x => x?.attachment != null && nachId.get(x.parent) === f.o)) vormerken(o, true, verrueckt);
            }
        }

        /** Deckkraft getrennt mischen: In Gruppen mit eigenem Bild zählt sie. */
        const mischen = additiv => gl.blendFuncSeparate(gl.SRC_ALPHA, additiv ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, additiv ? gl.ZERO : gl.ONE, additiv ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);

        // -------------------------------------------------- Partikel

        const zufall = (a, b) => a + Math.random() * (b - a);
        const zufallV = (a, b, n = 3) => { const t = vektor(b, [0, 0, 0]), s = vektor(a, [0, 0, 0]); return Array.from({ length: n }, (_, i) => zufall(s[i], t[i])); };
        const PARTIKEL_MAX = TOUCH ? 800 : 1500;
        const FELDER = 11;      // x, y, Größe, Drehung, r, g, b, a, Bild, Länge, z (nur im Raum)
        const FELDER_EIGEN = FELDER + 6;        // dazu Richtung x y z, gelebter Anteil, Drehung um x und y

        class Partikel {
            /** eigen: Shader aus dem Paket (teilchenEigen). Er bekommt zu jedem Teilchen auch Tiefe, Richtung und Drehung um alle Achsen.
             *  brechung: { normal, staerke, hell } für Tropfen, die das Bild dahinter verzerren
             *
             *  Kinder mit Ereignis (kind.ereignis) hängen an einzelnen Teilchen: „folgt“ zieht mit, „start“ und „ende“ stoßen beim Entstehen und Verschwinden.
             *  Für jedes solche Teilchen hat das Kind eine Gruppe { von, x, y, h, … }. Alle Gruppen teilen sich eine Liste und einen Puffer. */
            constructor(objekt, vorlage, tex, additiv, brechung = null, eigen = null) {
                this.o = objekt; this.v = vorlage; this.tex = tex; this.additiv = additiv; this.nebel = brechung?.normal ? null : brechung; this.brechung = brechung?.normal ? brechung : null;
                this.kinder = [];
                this.gruppen = []; this.ereignis = null; this.grenze = 10; this.chance = 1; this.versatz = [0, 0, 0]; this.mass = 1; this.stoss = true;
                this.welt = Boolean(Number(vorlage.flags) & 1);       // Teilchen bleiben, wo sie entstanden sind. Sonst hängen sie an ihrer Gruppe.
                this.eigen = eigen; this.tief = Boolean(raum || eigen); this.kleinAb = 5; this.felder = eigen ? FELDER_EIGEN : FELDER;
                this.feuer = tex.feuer;         // im Raum halb so viele, dafür kräftiger: liegt großflächig übereinander
                const spur = (vorlage.renderer || []).filter(Boolean);
                this.spur = spur.length && spur.every(r => r.name === 'spritetrail') ? spur[0] : null;       // in Flugrichtung gestreckt
                // Schweif: der geflogene Weg der letzten Sekunden, in Stücken
                const schweif = !eigen && !raum && spur.length && spur.every(r => r.name === 'ropetrail') ? spur[0] : null;
                this.schweif = schweif && { n: Math.max(2, Math.min(TOUCH ? 8 : 14, zahl(schweif.segments, 14))), dauer: Math.max(0.02, zahl(schweif.length, 0.5)) };
                this.liste = [];
                this.offen = 0;
                this.zufallsbild = /random/.test(vorlage.animationmode || ''); this.folgeTempo = Math.max(0.01, zahl(vorlage.sequencemultiplier, 1));      // sonst läuft der Bogen einmal durch, solange das Teilchen lebt
                const op = n => (vorlage.operator || []).find(x => x?.name === n);
                this.op = { beweg: op('movement'), dreh: op('angularmovement'), blende: op('alphafade'), ort: op('oscillateposition'), alpha: op('oscillatealpha'), groesse: op('oscillatesize'), wirbel: op('turbulence') };
                const ops = n => (vorlage.operator || []).filter(x => x?.name === n);
                this.verlaeufe = { gr: ops('sizechange'), al: ops('alphachange'), fa: ops('colorchange') };        // dürfen mehrfach vorkommen: erst wachsen, dann schrumpfen
                this.treiben = (vorlage.operator || []).filter(x => x?.name === 'remapvalue' && (x.output === 'velocity' || x.output === 'speed'));
                this.daten = new Float32Array(PARTIKEL_MAX * this.felder);
                this.vao = gl.createVertexArray();
                this.puffer = gl.createBuffer();
                gl.bindVertexArray(this.vao);
                gl.bindBuffer(gl.ARRAY_BUFFER, eckPuffer);
                gl.enableVertexAttribArray(0);
                gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
                gl.bindBuffer(gl.ARRAY_BUFFER, this.puffer);
                gl.bufferData(gl.ARRAY_BUFFER, this.daten.byteLength, gl.DYNAMIC_DRAW);
                [[1, 4, 0], [2, 4, 16], [3, 3, 32], ...eigen ? [[4, 4, 44], [5, 2, 60]] : []].forEach(([ort, n, ab]) => { gl.enableVertexAttribArray(ort); gl.vertexAttribPointer(ort, n, gl.FLOAT, false, this.felder * 4, ab); gl.vertexAttribDivisor(ort, 1); });
                gl.bindVertexArray(null);
            }
            /** Die Szene soll nicht leer anfangen. Erst wenn die Kinder da sind: Auch ihre Schweife sollen schon stehen. */
            vorlauf() {
                const vor = Math.min(120, zahl(this.v.starttime, 0)), je = Math.max(0.25, vor / 80);
                for (let t = 0; t < vor; t += je) this.schritt(je, true);
            }
            /** Alle Zahlen aus der Vorlage, einmal gelesen statt für jedes Teilchen in jedem Bild */
            werte() {
                if (this.gelesen === stand) return this.k;
                this.gelesen = stand;
                const o = this.op, l = this.verlaeufe, v = this.v, spanne = (x, a, b) => x && [zahl(x[a[0]], b[0]), zahl(x[a[1]], b[1])];
                const schwing = (x, tief, hoch) => x && { f0: zahl(x.frequencymin, 0), f1: zahl(x.frequencymax, 10), tief: zahl(x.scalemin, tief), hoch: zahl(x.scalemax, hoch) };
                const verlauf = (liste, lesen) => liste.length && liste.map(x => ({ ab: zahl(x.starttime, 0), bis: zahl(x.endtime, 1), ...lesen(x) }));
                const von = x => ({ a: zahl(x.startvalue, 1), b: zahl(x.endvalue, 0) });
                const menge = Math.max(0, this.faktor('count'));
                const hoechstens = Math.min(PARTIKEL_MAX, Math.max(1, Math.round(zahl(v.maxcount, 100) * menge)));
                // Mehr als PARTIKEL_MAX sieht niemand, kostet aber: dann lieber gleichmäßig weniger erzeugen.
                const leben = (v.initializer || []).find(i => i?.name === 'lifetimerandom');
                const dauer = (zahl(leben?.min, 1) + zahl(leben?.max, 1)) / 2 * this.faktor('lifetime');
                return this.k = {
                    hoechstens, schwer: vektor(o.beweg?.gravity, [0, 0, 0]), bremse: zahl(o.beweg?.drag, 0),
                    wirbel: spanne(o.wirbel, ['speedmin', 'speedmax'], [0, 0]), blende: spanne(o.blende, ['fadeintime', 'fadeouttime'], [0.5, 0.5]),
                    emitter: menge > 0 ? (v.emitter || []).filter(Boolean).map(e => ({ e, stoss: Math.round(zahl(e.instantaneous, 0) * menge), dauer: zahl(e.duration, 1), rate: Math.min(zahl(e.rate, 5) * (raum && this.feuer ? 0.5 : 1) * menge * Math.max(0, this.faktor('rate')), hoechstens / Math.max(0.1, dauer)) })) : [],
                    alpha: schwing(o.alpha, 0, 1), groesse: schwing(o.groesse, 0.8, 1.2), ort: o.ort && { ...schwing(o.ort, 0, 1), maske: vektor(o.ort.mask, [1, 1, 0]) },
                    treiben: this.treiben.map(r => r.output === 'velocity' ? { a: vektor(r.outputrangemin, [0, 0, 0]), b: vektor(r.outputrangemax, [1, 1, 1]) } : { tempo: [zahl(r.outputrangemin, 0), zahl(r.outputrangemax, 1)] }),
                    gr: verlauf(l.gr, von), al: verlauf(l.al, von), fa: verlauf(l.fa, x => ({ a: vektor(x.startvalue, [1, 1, 1]), b: vektor(x.endvalue, [0, 0, 0]) }))
                };
            }
            neuLesen() { this.gelesen = 0; this.kinder.forEach(k => k.neuLesen()); }
            faktor(n) { return zahl(this.o.instanceoverride?.[n], 1); }
            neu(e) {
                const p = { x: 0, y: 0, h: 0, vh: 0, vx: 0, vy: 0, w: 0, vw: 0, wx: 0, wy: 0, vwx: 0, vwy: 0, g: 20, r: 1, gr: 1, b: 1, a: 1, alter: 0, leben: 1, z: Math.random() * TAU, z2: Math.random(), bild: Math.random() };
                const [ox, oy, oh] = vektor(e.origin, [0, 0, 0]);
                if (e.name === 'boxrandom') {
                    const m = vektor(e.distancemax, [0, 0, 0]);
                    p.x = zufall(-m[0], m[0]); p.y = zufall(-m[1], m[1]); if (this.tief) p.h = zufall(-m[2], m[2]);
                } else {
                    const r = vektor(e.directions, [1, 1, 0]), w = Math.random() * TAU, vz = vektor(e.sign, [0, 0, 0]);
                    const von = zahl(e.distancemin, 0), bis = zahl(e.distancemax, 0), d = this.eigen ? Math.cbrt(zufall(von ** 3, bis ** 3)) : zufall(von, bis);       // eigen: gleichmäßig im Raum verteilt, sonst ballen sich große Teilchen in der Mitte
                    p.x = Math.cos(w) * r[0] * d; p.y = Math.sin(w) * r[1] * d;
                    if (this.tief) { const c = Math.random() * 2 - 1, s = Math.sqrt(1 - c * c); p.x *= s; p.y *= s; p.h = c * r[2] * d; }       // Kugel statt Kreis
                    if (vz[0]) p.x = Math.abs(p.x) * Math.sign(vz[0]);
                    if (vz[1]) p.y = Math.abs(p.y) * Math.sign(vz[1]);
                    const tempo = zufall(zahl(e.speedmin, 0), zahl(e.speedmax, 0));
                    if (tempo) {        // vom Mittelpunkt weg, bei negativem Tempo auf ihn zu
                        p.vx = Math.cos(w) * r[0] * tempo; p.vy = Math.sin(w) * r[1] * tempo;
                        if (vz[0]) p.vx = Math.abs(p.vx) * Math.sign(vz[0] * tempo);
                        if (vz[1]) p.vy = Math.abs(p.vy) * Math.sign(vz[1] * tempo);
                    }
                }
                p.x += ox; p.y += oy; p.h += oh;
                for (const i of this.v.initializer || []) {
                    if (!i) continue;
                    if (i.name === 'lifetimerandom') p.leben = zufall(zahl(i.min, 1), zahl(i.max, 1));
                    else if (i.name === 'sizerandom') p.g = zahl(i.min, 0) + Math.random() ** zahl(i.exponent, 1) * (zahl(i.max, 20) - zahl(i.min, 0));
                    else if (i.name === 'velocityrandom') { const [x, y, z] = zufallV(i.min ?? '-32 -32 0', i.max ?? '32 32 0'); p.vx += x; p.vy += y; p.vh += z; }
                    else if (i.name === 'colorrandom') { const t = Math.random(), a = vektor(i.min, [0, 0, 0]), b = vektor(i.max, [255, 255, 255]); [p.r, p.gr, p.b] = a.map((x, k) => (x + (b[k] - x) * t) / 255); }
                    else if (i.name === 'alpharandom') p.a = zufall(zahl(i.min, 0.05), zahl(i.max, 1));
                    else if (i.name === 'rotationrandom') { const n = this.drehen(i, [0, 0, 0], [0, 0, TAU]); p.w = n[2]; if (this.eigen) [p.wx, p.wy] = n; }
                    else if (i.name === 'angularvelocityrandom') { const n = this.drehen(i, [0, 0, -5], [0, 0, 5]); p.vw = n[2]; if (this.eigen) [p.vwx, p.vwy] = n; }
                    else if (i.name === 'turbulentvelocityrandom') { const w = Math.random() * TAU, v = zufall(zahl(i.speedmin, 100), zahl(i.speedmax, 250)) * Math.min(1, zahl(i.scale, 1)); p.vx += Math.cos(w) * v; p.vy += Math.sin(w) * v; if (this.tief) p.vh += (Math.random() - 0.5) * v; }
                }
                const tempo = this.faktor('speed'), farbe = this.o.instanceoverride?.colorn;
                p.vx *= tempo; p.vy *= tempo; p.vh *= tempo;
                if (this.mass !== 1) for (const n of ['x', 'y', 'h', 'vx', 'vy', 'vh', 'g']) p[n] *= this.mass;
                p.x += this.versatz[0]; p.y += this.versatz[1]; p.h += this.versatz[2];
                p.leben = Math.max(0.05, p.leben * this.faktor('lifetime'));
                p.g *= this.faktor('size');
                p.a *= this.faktor('alpha');
                if (farbe) { const f = vektor(farbe, [1, 1, 1]); p.r *= f[0]; p.gr *= f[1]; p.b *= f[2]; }
                if (this.regler) { const f = vektor(this.regler, [1, 1, 1]); p.r *= f[0]; p.gr *= f[1]; p.b *= f[2]; }
                return p;
            }
            drehen(i, von, bis) { const a = vektor(i.min, von), b = vektor(i.max, bis), hoch = zahl(i.exponent, 1); return a.map((x, n) => x + Math.random() ** hoch * (b[n] - x)); }
            /** Wo ist dieses Teilchen gerade? Samt Schaukeln, damit ein Schweif genau dort entsteht, wo man es sieht. */
            ortVon(p) {
                const k = this.werte().ort, s = k ? Math.sin(p.alter * (k.f0 + p.z2 * (k.f1 - k.f0)) + p.z) * k.hoch : 0, q = this.welt ? null : p.q;
                return [p.x + (k ? s * k.maske[0] : 0) + (q ? q.x : 0), p.y + (k ? s * k.maske[1] : 0) + (q ? q.y : 0), p.h + (q ? q.h : 0)];
            }
            /** Ein Teilchen des Elternsystems ist entstanden oder vergangen. von: solange es lebt, zieht die Gruppe mit. */
            gruppeNeu(x, y, h, von = null, sys = null) {
                if (this.gruppen.length >= this.grenze || Math.random() >= this.chance) return;
                this.gruppen.push({ von, sys, x, y, h, ax: x, ay: y, ah: h, alter: 0, zahl: 0, stoss: true, offen: [] });
                for (const kind of this.kinder) if (kind.ereignis === 'mit') kind.gruppeNeu(x, y, h, von, sys);
            }
            melden(art, p) {
                const ort = this.ortVon(p);
                for (const kind of this.kinder) if (kind.ereignis === art) kind.gruppeNeu(...ort); else if (art === 'start' && kind.ereignis === 'folgt') kind.gruppeNeu(...ort, p, this);
            }
            dazu(p) { this.liste.push(p); if (this.kinder.length) this.melden('start', p); }
            /** Neue Teilchen für jede Gruppe, entlang des Wegs seit dem letzten Bild: So reißt ein Schweif auch bei wenig Bildern nicht ab. */
            gruppenSchritt(dt, k) {
                let n = 0;
                for (const q of this.gruppen) {
                    q.alter += dt;
                    q.ax = q.x; q.ay = q.y; q.ah = q.h;
                    if (q.von && !q.von.tot) [q.x, q.y, q.h] = q.sys.ortVon(q.von); else if (q.von) q.zu = true;
                    if (!q.zu) k.emitter.forEach(({ e, rate, stoss, dauer }, i) => {
                        const neu = (alter, t) => {
                            if (q.zahl >= k.hoechstens || this.liste.length >= PARTIKEL_MAX) return;
                            const p = this.neu(e);
                            if (this.welt) { p.x += q.ax + (q.x - q.ax) * t; p.y += q.ay + (q.y - q.ay) * t; p.h += q.ah + (q.h - q.ah) * t; }
                            p.alter = alter; p.q = q; q.zahl++;
                            this.dazu(p);
                        };
                        if (q.stoss) for (let j = 0; j < stoss; j++) neu(0, 1);
                        if (!q.von && q.alter > dauer) return;
                        q.offen[i] = (q.offen[i] || 0) + rate * dt;
                        for (; q.offen[i] >= 1; q.offen[i]--) { const t = Math.random(); neu((1 - t) * dt, t); }
                    });
                    q.stoss = false;
                    if (!q.von && k.emitter.every(x => !x.rate || q.alter > x.dauer)) q.zu = true;
                    if (!q.zu || q.zahl) this.gruppen[n++] = q;
                }
                this.gruppen.length = n;
            }
            /** vor: Vorlauf. Kinder ohne Ereignis haben ihren eigenen. */
            schritt(dt, vor = false) {
                if (!vor) for (const kind of this.kinder) if (!kind.ereignis) kind.schritt(dt);
                this.bewegen(dt);
                for (const kind of this.kinder) if (kind.ereignis) kind.schritt(dt, vor);
            }
            bewegen(dt) {
                const k = this.werte(), liste = this.liste, [gx, gy, gh] = k.schwer, f = k.bremse ? Math.exp(-k.bremse * dt) : 1;
                let n = 0;
                for (const p of liste) {
                    p.alter += dt;
                    if (p.alter >= p.leben) { p.tot = true; if (p.q) p.q.zahl--; if (this.kinder.length) this.melden('ende', p); continue; }
                    if (this.schweif) this.wegMerken(p);
                    p.vx = (p.vx + gx * dt) * f; p.vy = (p.vy + gy * dt) * f;
                    if (this.tief) { p.vh = (p.vh + gh * dt) * f; p.h += p.vh * dt; }
                    if (k.wirbel) {
                        const v = zufall(k.wirbel[0], k.wirbel[1]) * dt;
                        const r = (Math.sin(p.x * 0.011 + p.alter * 0.7 + p.z) + Math.cos(p.y * 0.013 + p.z)) * Math.PI;
                        p.x += Math.cos(r) * v; p.y += Math.sin(r) * v;
                    }
                    if (this.treiben.length) {
                        // Tropfen an der Scheibe: mal laufen sie, mal bleiben sie hängen
                        const n = tempo => Math.max(0, Math.min(1, 0.5 + 0.34 * Math.sin(p.alter * tempo + p.z) + 0.26 * Math.sin(p.alter * tempo * 2.3 + p.z * 3)));
                        let vx = p.vx, vy = p.vy;
                        for (const { a, b, tempo } of k.treiben) {
                            if (tempo) { const q = Math.max(0, tempo[0] + (tempo[1] - tempo[0]) * n(1.7)) / Math.max(1e-3, Math.abs(tempo[1])); vx *= q; vy *= q; }
                            else { vx = a[0] + (b[0] - a[0]) * n(0.7); vy = a[1] + (b[1] - a[1]) * n(1.1); }
                        }
                        p.sx = vx; p.sy = vy;
                        p.x += vx * dt; p.y += vy * dt;
                    } else { p.x += p.vx * dt; p.y += p.vy * dt; }
                    p.w += p.vw * dt;
                    if (this.eigen) { p.wx += p.vwx * dt; p.wy += p.vwy * dt; }
                    liste[n++] = p;
                }
                liste.length = n;
                if (this.ereignis) { this.gruppenSchritt(dt, k); return; }
                if (!this.aus) for (const { e, rate, stoss } of k.emitter) {
                    if (this.stoss) for (let i = 0; i < stoss && liste.length < k.hoechstens; i++) this.dazu(this.neu(e));
                    this.offen += rate * dt;
                    while (this.offen >= 1) {
                        this.offen--;
                        if (liste.length < k.hoechstens) { const p = this.neu(e); p.alter = Math.random() * dt; this.dazu(p); }
                    }
                }
                if (!this.aus) this.stoss = false;
            }
            /** Stützpunkte für den Schweif, der neueste zuerst */
            wegMerken(p) {
                const { n, dauer } = this.schweif, je = dauer / n, w = p.weg ||= [];
                if (w.length && p.alter - w[0][2] < je) return;
                w.unshift([...this.ortVon(p).slice(0, 2), p.alter]);
                if (w.length > n + 1) w.length = n + 1;
            }
            weg() { gl.deleteVertexArray(this.vao); gl.deleteBuffer(this.puffer); this.kinder.forEach(k => k.weg()); }
            // Für Skripte
            play() { if (this.aus) this.stoss = true; this.aus = false; }
            pause() { this.aus = true; }
            stop() { this.aus = true; this.liste.length = this.gruppen.length = 0; this.kinder.forEach(k => k.stop()); this.kinder.forEach(k => { k.aus = false; }); }
            isPlaying() { return !this.aus; }
            emitParticles(n) { const { emitter, hoechstens } = this.werte(); for (let i = 0; emitter.length && i < n && this.liste.length < hoechstens; i++) this.dazu(this.neu(emitter[i % emitter.length].e)); }
            zeichnen(m, breite, hoehe) {
                const d = this.daten, k = this.werte(), spur = this.spur, lang = spur && [zahl(spur.length, 0.05), zahl(spur.minlength, 0), zahl(spur.maxlength, 10)];
                const zwischen = (x, a) => Math.max(0, Math.min(1, (a - x.ab) / Math.max(1e-4, x.bis - x.ab)));
                const schwing = (x, p) => Math.sin(p.alter * (x.f0 + p.z2 * (x.f1 - x.f0)) + p.z);
                // Was neben dem Bildschirm liegt, braucht niemand: Hochkant ist das der größte Teil der Szene.
                const im = raum?.perspektive, [m0, m1, , m3, m4, , m6, m7] = im ? VOLLBILD : m, weit = (lang ? Math.max(1, lang[2]) : 1) * (k.groesse ? Math.max(1, k.groesse.hoch) : 1) * (k.gr ? k.gr.reduce((s, g) => s * Math.max(1, g.a, g.b), 1) : 1), schweif = this.schweif;
                const rx = (Math.abs(m0) + Math.abs(m3)) * weit, ry = (Math.abs(m1) + Math.abs(m4)) * weit, ortX = k.ort ? Math.abs(k.ort.hoch) : 0;
                let i = 0;
                for (const p of this.liste) {
                    if (i >= d.length) break;
                    const q = this.welt ? null : p.q, px = q ? p.x + q.x : p.x, py = q ? p.y + q.y : p.y;
                    const g0 = p.g + ortX, sx = px * m0 + py * m3 + m6, sy = px * m1 + py * m4 + m7;
                    if (!im && !schweif && (sx > 1 + g0 * rx || sx < -1 - g0 * rx || sy > 1 + g0 * ry || sy < -1 - g0 * ry)) continue;
                    const a = p.alter / p.leben;
                    let alpha = p.a, g = p.g, x = px, y = py, r = p.r, gr = p.gr, b = p.b;
                    if (k.blende) {
                        const [ein, aus] = k.blende;
                        if (a < ein) alpha *= a / ein;
                        if (a > aus) alpha *= (1 - a) / Math.max(1e-4, 1 - aus);
                    }
                    if (k.alpha) alpha *= k.alpha.tief + (schwing(k.alpha, p) * 0.5 + 0.5) * (k.alpha.hoch - k.alpha.tief);
                    if (k.groesse) g *= k.groesse.tief + (schwing(k.groesse, p) * 0.5 + 0.5) * (k.groesse.hoch - k.groesse.tief);
                    if (k.gr) for (const v of k.gr) g *= v.a + (v.b - v.a) * zwischen(v, a);
                    if (k.al) for (const v of k.al) alpha *= v.a + (v.b - v.a) * zwischen(v, a);
                    if (k.fa) for (const v of k.fa) { const t = zwischen(v, a), s = v.a, e = v.b; r *= s[0] + (e[0] - s[0]) * t; gr *= s[1] + (e[1] - s[1]) * t; b *= s[2] + (e[2] - s[2]) * t; }
                    if (k.ort) { const s = schwing(k.ort, p) * k.ort.hoch; x += s * k.ort.maske[0]; y += s * k.ort.maske[1]; }
                    if (schweif) {
                        // Jedes Stück zeigt seinen Streifen der Textur, zusammen ergeben sie den ganzen Schweif
                        let vx = x, vy = y, nr = 0;
                        for (const [nx, ny, wann] of p.weg || []) {
                            const alt = p.alter - wann;
                            let ex = nx, ey = ny;
                            if (alt > schweif.dauer) { const vorher = p.weg[nr - 1]?.[2] ?? p.alter, t = Math.max(0, Math.min(1, (schweif.dauer - (p.alter - vorher)) / Math.max(1e-4, vorher - wann))); ex = vx + (nx - vx) * t; ey = vy + (ny - vy) * t; }
                            const lx = vx - ex, ly = vy - ey, lang = Math.hypot(lx, ly);
                            if (nr < schweif.n && lang > 0.01 && i < d.length) { d[i++] = (vx + ex) / 2; d[i++] = (vy + ey) / 2; d[i++] = g; d[i++] = Math.atan2(ly, lx) - Math.PI / 2; d[i++] = r; d[i++] = gr; d[i++] = b; d[i++] = alpha; d[i++] = (nr + (this.tex.eigen ? schweif.n : 0) + 0.5) / (this.tex.eigen ? schweif.n * 2 : schweif.n); d[i++] = lang / Math.max(0.01, g); d[i++] = p.h; }
                            vx = ex; vy = ey; nr++;
                        }
                        continue;
                    }
                    let w = p.w, l = 1;
                    if (lang) {
                        const vx = p.sx ?? p.vx, vy = p.sy ?? p.vy, v = Math.hypot(vx, vy);
                        l = Math.max(0.1, lang[1], Math.min(lang[2], v * lang[0]));
                        if (v > 1) w = Math.atan2(vy, vx) + Math.PI / 2;
                    }
                    d[i++] = x; d[i++] = y; d[i++] = g; d[i++] = w; d[i++] = r; d[i++] = gr; d[i++] = b; d[i++] = alpha; d[i++] = this.zufallsbild ? p.bild : a * this.folgeTempo % 1; d[i++] = l; d[i++] = q ? p.h + q.h : p.h;
                    if (this.eigen) { d[i++] = p.sx ?? p.vx; d[i++] = p.sy ?? p.vy; d[i++] = p.vh; d[i++] = this.zufallsbild ? p.bild : a * this.folgeTempo % 1; d[i++] = p.wx; d[i++] = p.wy; }
                }
                for (const kind of this.kinder) kind.zeichnen(m, breite, hoehe);
                const zahlT = i / this.felder;
                if (!zahlT) return;
                if (this.eigen) { this.eigenZeichnen(m, im, d, i, zahlT, lang, breite, hoehe); return; }
                const br = !im && this.brechung, nebel = !im && this.nebel, pr = im ? raum.teilchen(this.o, PARTIKEL_F) : programm(PARTIKEL_V, nebel ? NEBEL_F : br ? BRECHUNG_F : PARTIKEL_F);
                // Tropfen teilen sich eine Kopie vom Bild dahinter. Andere Teilchen dazwischen fehlen darin, das fällt nicht auf.
                if (br && !schirmGilt) { schirmKopieren(breite, hoehe); schirmGilt = true; }
                // Nebel ist weich und seine Flächen liegen vielfach übereinander: klein sammeln, einmal darüberlegen
                let klein = null;
                if (nebel && fein) { klein = zwischenbild('nebel', breite / 4, hoehe / 4); gl.clearColor(0.5, 0.5, 0.5, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
                gl.useProgram(pr.p);
                if (!im) gl.uniformMatrix3fv(pr.ort('lage'), false, m);
                const t = this.tex.bilder[0];
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, t.tex);
                gl.uniform1i(pr.ort('t0'), 0);
                if (nebel) gl.uniform1f(pr.ort('hell'), zahl(nebel.hell, 1));
                if (br) {
                    gl.activeTexture(gl.TEXTURE1);
                    gl.bindTexture(gl.TEXTURE_2D, br.normal.bilder[0].tex);
                    gl.activeTexture(gl.TEXTURE2);
                    gl.bindTexture(gl.TEXTURE_2D, schirm.tex);
                    gl.uniform1i(pr.ort('normal'), 1);
                    gl.uniform1i(pr.ort('dahinter'), 2);
                    gl.uniform4f(pr.ort('optik'), 1 / breite, 1 / hoehe, zahl(br.staerke, 0.05), zahl(br.hell, 1));
                    gl.uniform2f(pr.ort('form'), hoehe / breite, 1);
                }
                // Bogen mit mehreren Bildern: gleich große Felder. Schweif: Streifen von vorn nach hinten. Unsere eigenen Punkte sind in der Mitte am hellsten, dort fängt er an.
                gl.uniform4fv(pr.ort('feld'), this.feld());
                if (nebel) { gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA); } else mischen(this.additiv);
                gl.bindVertexArray(this.vao);
                gl.bindBuffer(gl.ARRAY_BUFFER, this.puffer);
                gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW, 0, i);      // frischer Puffer: nicht auf die Grafikkarte warten
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, zahlT);
                if (klein) {
                    gl.bindFramebuffer(gl.FRAMEBUFFER, ausgabe);
                    gl.viewport(0, 0, breite, hoehe);
                    gl.blendFunc(gl.DST_COLOR, gl.SRC_COLOR);       // Ziel × 2 × Quelle: 0,5 ändert nichts
                    ganzesBild(KOPIE, klein.tex, GESPIEGELT);
                }
            }
            feld() {
                const { tex, schweif } = this, t = tex.bilder[0], gif = tex.gif, n = schweif && (tex.eigen ? schweif.n * 2 : schweif.n);
                return schweif ? [t.u, t.v / n, n, 1] : [gif ? gif.b / tex.tb : t.u, gif ? gif.h / tex.th : t.v, gif ? gif.bilder.length : 1, gif ? Math.max(1, Math.round(tex.tb / gif.b)) : 1];
            }
            /** Alles, was ein Shader aus dem Paket über die Lage und das Bild wissen will */
            eigenLage(m, im, lang) {
                const t = this.tex.bilder[0], gif = this.tex.gif, b = this.tex.b, h = this.tex.h;
                let lage;
                if (im) lage = raum.teilchenLage(this.o);
                else {
                    // Flach zählt nur x und y. Die Tiefe im Raum rechnen trotzdem manche Shader aus (Unschärfe).
                    const k = ketteRechnen(ketteVon(this.o)), w = gross4(k), [wx, wy] = vektor(this.o.angles, [0, 0, 0]), s = vektor(this.o.scale, [1, 1, 1]);
                    w[2] = -Math.sin(wy) * s[0]; w[6] = Math.cos(wy) * Math.sin(wx) * s[1]; w[10] = Math.cos(wy) * Math.cos(wx) * s[2]; w[14] = vektor(this.o.origin, [0, 0, 0])[2];
                    lage = { welt: w, alles: gross4(m), rechts: [1, 0, 0], oben: [0, 1, 0], vorn: [0, 0, 1], auge: [0, 0, 1000] };
                }
                return { ...lage, d: { groesse: [b, h], m, lokal: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, bild: [b / (t.u || 1), h / (t.v || 1), b, h], spur: lang ? [lang[0], lang[2], lang[1], 0] : [0, 1, 0, 0],
                    bogen: gif ? [gif.b / this.tex.tb, gif.h / this.tex.th, gif.bilder.length, gif.h / gif.b] : [1, 1, 1, h / b] };
            }
            eigenZeichnen(m, im, d, i, zahlT, lang, breite, hoehe) {
                const { prog, uniformen, texturen } = this.eigen, L = this.eigenLage(m, im, lang);
                // Große weiche Kreise liegen oft zwanzigfach übereinander: dann in halber Größe sammeln und einmal dazuzählen
                let klein = null;
                if (!im && this.additiv) {
                    let schichten = 0;
                    const je = Math.abs(m[0] * m[4] - m[1] * m[3]) / 4;
                    for (let n = 2; n < i; n += this.felder) schichten += d[n] * d[n] * je;
                    if (schichten > this.kleinAb) { klein = zwischenbild('teilchen', breite / 2, hoehe / 2); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
                }
                gl.useProgram(prog.p);
                texturen.forEach((x, n) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, (x.t || this.tex).bilder[0].tex); gl.uniform1i(prog.ort(x.name), n); });
                for (const u of uniformen) setzen(prog, u, u.teil ? u.teil(L) : u.wert(L.d));
                mischen(this.additiv);
                gl.bindVertexArray(this.vao);
                gl.bindBuffer(gl.ARRAY_BUFFER, this.puffer);
                gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW, 0, i);
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, zahlT);
                if (klein) {
                    gl.bindFramebuffer(gl.FRAMEBUFFER, ausgabe);
                    gl.viewport(0, 0, breite, hoehe);
                    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
                    ganzesBild(KOPIE, klein.tex, GESPIEGELT);
                }
            }
        }
        /** Werte, die nur Teilchen haben (siehe common_particles.h in Szenen_shader.js) */
        const TEILWERT = {
            g_ModelViewProjectionMatrix: L => L.alles, g_ModelMatrix: L => L.welt, g_OrientationRight: L => L.rechts, g_OrientationUp: L => L.oben, g_OrientationForward: L => L.vorn,
            g_ViewRight: L => L.rechts, g_ViewUp: L => L.oben, g_ViewForward: L => L.vorn.map(x => -x), g_EyePosition: L => L.auge, g_RenderVar0: L => L.spur, g_RenderVar1: L => L.bogen, g_Texture0Resolution: L => L.bild
        };
        /** Teilchen mit eigenem Shader → { prog, uniformen, texturen }. Geht er nicht, zeichnet unserer: lieber schlicht als gar nicht. */
        async function teilchenEigen(mat, tex, spur) {
            try {
                const e = fremde?.teilchenVon(mat, paket, { bogen: tex.gif?.bilder.length > 1, spur, flach: !raum?.perspektive });
                if (!e) return null;
                const { u, namen } = e, prog = programm(u.vert, u.frag), quellen = [fremde.vonReglern(mat), mat.constantshadervalues].filter(Boolean);
                await programmFertig(prog);
                const texturen = [];
                for (const t of u.texturen) texturen.push({ name: t.name, t: t.nr === 0 ? null : await textur(namen[t.nr] || t.default || 'util/white', 512) });
                if (u.ton) tonGefragt = true;
                return { prog, texturen, uniformen: u.uniformen.map(x => {
                    const nr = Number(x.name.match(/^g_Texture([1-9])Resolution$/)?.[1]), t = nr && texturen.find(t => t.name.endsWith(`g_Texture${nr}`))?.t, fn = t ? () => [t.b, t.h, t.b, t.h] : u.werte[x.name]?.material ? null : TEILWERT[x.name], aus = fremdWert(x, u.werte[x.name], quellen, 1);
                    return fn ? { ...aus, teil: L => passend(fn(L), aus.n), lage: !t && x.name === 'g_ModelViewProjectionMatrix' } : aus;
                }) };
            } catch (fehler) { console.warn('[Szene] Teilchen-Shader', mat?.shader, fehler.message); return null; }
        }
        const PARTIKEL_V = `#version 300 es
layout(location = 0) in vec2 ecke;
layout(location = 1) in vec4 ort;
layout(location = 2) in vec4 farb;
layout(location = 3) in vec3 nummer;      // Bild im Bogen, Länge der Spur, Tiefe
uniform mat3 lage;
uniform vec4 feld;
out vec2 uv0;
out vec4 f;
out vec2 achse;
void main() {
    vec2 e = (ecke - 0.5) * ort.z * vec2(1.0, nummer.y);
    float s = sin(ort.w), c = cos(ort.w);
    gl_Position = vec4((lage * vec3(ort.xy + vec2(e.x * c - e.y * s, e.x * s + e.y * c), 1.0)).xy, 0.0, 1.0);
    achse = vec2(c, s);
    float n = floor(nummer.x * feld.z);
    uv0 = (vec2(ecke.x, 1.0 - ecke.y) + vec2(mod(n, feld.w), floor(n / feld.w))) * feld.xy;
    f = farb;
}`;
        const PARTIKEL_F = `#version 300 es
precision mediump float;
in vec2 uv0;
in vec4 f;
uniform sampler2D t0;
out vec4 farbe;
void main() { farbe = texture(t0, uv0) * f; }`;

        /** Hellt auf, was dahinter liegt. Gemischt wird mit Ziel × Quelle + Ziel × (1 − Deckkraft). */
        const NEBEL_F = `#version 300 es
precision highp float;
in vec2 uv0;
in vec4 f;
uniform sampler2D t0;
uniform float hell;
out vec4 farbe;
void main() { vec4 c = texture(t0, uv0) * f; farbe = vec4(c.rgb * c.a * hell, c.a); }`;
        const BRECHUNG_F = `#version 300 es
precision highp float;
in vec2 uv0;
in vec4 f;
in vec2 achse;
uniform sampler2D t0;
uniform sampler2D normal;
uniform sampler2D dahinter;
uniform vec4 optik;        // Punktgröße, Stärke, Helligkeit
uniform vec2 form;       // Seitenverhältnis, und wo oben ist
out vec4 farbe;
void main() {
    vec4 c = texture(t0, uv0) * f;
    if (c.a < 0.004) discard;
    vec2 n = texture(normal, uv0).ag * 2.0 - 1.0;
    n = vec2(n.x * achse.x + n.y * achse.y, n.x * achse.y - n.y * achse.x);       // mit dem Tropfen gedreht, y nach oben
    vec3 b = texture(dahinter, clamp(gl_FragCoord.xy * optik.xy + n * optik.z * form, 0.001, 0.999)).rgb;
    farbe = vec4(b * c.rgb * optik.w, c.a);
}`;

        // -------------------------------------------------- Szene

        const eckPuffer = gl.createBuffer();
        const eckVao = gl.createVertexArray();
        gl.bindVertexArray(eckVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, eckPuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);

        let stand = 1;              // zählt hoch, wenn sich Werte ändern. Alles Zwischengespeicherte merkt sich, für welchen Stand es gilt.
        let raum = null;            // 3D (Szenen_3d.js), nur wenn die Szene Modelle hat
        let szene = null, objekte = [], nachId = new Map(), laufzeit = null, dinge = [], gross = [1920, 1080], mitte = [960, 540], laeuft = 0;
        const ton = new Float32Array(32);
        const maus = { x: 0, y: 0, zx: 0, zy: 0 };

        async function aufbauen() {
            szene = szeneLesen(paket);
            const auto = szene.general?.orthogonalprojection || {};
            objekte = Array.isArray(szene.objects) ? szene.objects.slice(0, 2000) : [];
            const erstes = objekte.find(o => o?.image);
            gross = [zahl(auto.width, 0), zahl(auto.height, 0)];
            mitte = [gross[0] / 2, gross[1] / 2];
            const auto0 = !(gross[0] > 0 && gross[1] > 0);
            if (auto0 || objekte.length === 1 && erstes && !erstes.parent) {
                // „auto“ (GIF-Szenen): so groß wie das Bild. Besteht die Szene nur aus einem Bild und das ist kleiner als sie,
                // zählt ebenfalls das Bild – sonst gäbe es auf anderen Bildschirmformen schwarze Streifen.
                const [b, h] = vektor(erstes?.size, [1920, 1080]), [sx, sy] = vektor(erstes?.scale, [1, 1]);
                const bild = [Math.abs(b * sx) || 1920, Math.abs(h * sy) || 1080];
                gross = auto0 ? bild : gross.map((g, i) => Math.min(g, bild[i]));
                mitte = vektor(erstes?.origin, [gross[0] / 2, gross[1] / 2]);
            }
            nachId = new Map(objekte.map(o => [o?.id, o]));
            objekte.forEach((o, i) => { if (o && typeof o === 'object') nummer.set(o, i + 1); });
            allgemeinText = JSON.stringify(szene.general || {});
            if (raumBauer && objekte.some(o => typeof o?.model === 'string')) {
                raum = raumBauer().bauen({ gl, wert, zahl, vektor, sichtbar, json, textur, programm, programmFertig, ganzesBild, fremde, fremdWert, setzen, tonAn: () => { tonGefragt = true; }, KOPIEREN: GENAU, GESPIEGELT, TOUCH, Bewegt, figuren, paket: () => paket, szene: () => szene, objekte: () => objekte, nachId: () => nachId, kette: ketteVon, uhr: () => uhr,
                    kamera2d: () => rechnung._kamera, versatz2d: o => { const t = vektor(o.parallaxDepth, [1, 1]), p = rechnung._par; return [-maus.x * t[0] * p * gross[0], maus.y * t[1] * p * gross[1]]; } });
                raum.weiss = await textur('util/white', 2);
                raum.fahrtenLesen();
                raumMass();
            }
            if (skripte && /"(script|animation)":/.test(JSON.stringify(objekte))) laufzeit = skripte(K, umgebung());
            const pixel = Math.max(innerWidth / gross[0], innerHeight / gross[1]) * Math.min(2, devicePixelRatio || 1) * (window.astrieSzene?.fein || 1);
            pixelMass = pixel;
            for (const o of objekte) if (typeof o?.image === 'string') {
                const b = zielBreite(o);
                for (const n of [grundTextur(o).name, ...(o.effects || []).flatMap(e => e?.passes?.[0]?.textures || [])]) if (n) breiten.set(String(n), Math.max(b, breiten.get(String(n)) || 0));
            }
            const neu = new Array(objekte.length);
            const einzeln = async (o, i) => { const d = await dingBauen(o); if (d) neu[i] = d; };
            // Drei nebeneinander: Bilder entpackt der Browser in eigenen Threads. Mehr würde nur Speicher kosten.
            let naechstes = 0;
            await Promise.all([1, 2, 3].map(async () => { while (naechstes < objekte.length) { const i = naechstes++; await einzeln(objekte[i], i); } }));
            for (const [i, d] of neu.entries()) if (d?.stufen) neu[i] = await stufenFertig(d);
            dinge = neu.filter(Boolean);
            if (!dinge.some(d => d.partikel || d.stufen || d.netz)) throw new Error('In dieser Szene kann nichts gezeichnet werden.');
            // Das entpackte Paket ist oft über 100 MB groß. Gebraucht wird es nur noch, wenn ein Regler Effekte an- und ausschaltet.
            const effektSkripte = new Set(objekte.flatMap(o => o?.effects || []).filter(e => e?.visible && typeof e.visible === 'object'));       // vor dem Start nachsehen: Skripte ersetzen diese Werte
            if (laufzeit) { objekte.forEach(o => { if (typeof o?.image === 'string') texturInfo(o); }); laufzeit.los(); }
            for (const d of dinge) if (d.text && laufzeit?.schreibtText(d.o)) { d.text.skript = null; textMalen(d.text); }
            // Auch Skripte schalten Effekte oder holen neue Ebenen aus dem Paket.
            const schaltet = objekte.some(o => (o?.effects || []).some(e => e?.visible && typeof e.visible === 'object' || effektSkripte.has(e)));
            if (!schaltet && !/createLayer|duplicateLayer|getEffect|\.font|pointsize|horizontalalign/.test(skriptText)) paket = null;
        }
        /** Im Raum gibt es keine feste Zeichenfläche: Was flach auf dem Bildschirm liegt, rechnet mit dessen Größe, so wie die Skripte. */
        function raumMass() {
            if (!raum?.perspektive) return;
            // Diese Wallpaper setzen Uhr und Knöpfe mit festen Pixeln für Monitore. Ein Handy zählt nur etwa 375 Punkte, dort wäre alles riesig.
            const f = Math.max(1, 720 / Math.max(1, Math.min(innerWidth, innerHeight)));
            gross[0] = Math.max(1, innerWidth) * f; gross[1] = Math.max(1, innerHeight) * f;
            mitte[0] = gross[0] / 2; mitte[1] = gross[1] / 2;
        }
        /** Warten, bis die Shader eines Dings übersetzt sind. Mag die Grafikkarte einen fremden Effekt nicht, fehlt nur der, nicht das ganze Bild. */
        async function stufenFertig(d) {
            for (let mal = 0; d && mal < 12; mal++) {
                let schuld = null;
                await direktFertig(d);
                for (const s of d.stufen || []) try { await programmFertig(s.prog); } catch (fehler) {
                    console.warn('[Szene]', d.o.name || d.o.id, s.fremd || '', fehler.message);
                    if (!s.fremd || kaputteEffekte.has(s.fremd)) return null;
                    schuld = s.fremd;
                    break;
                }
                if (!schuld) return d;
                kaputteEffekte.add(schuld);
                d = await dingBauen(d.o);
            }
            return d;
        }
        /** Geht der direkte Weg nicht, bleibt der über das Zwischenbild. */
        async function direktFertig(d) { if (d.direkt) try { await programmFertig(d.direkt.prog); } catch { d.direkt = d.kurz = null; } }
        /** Ein Objekt der Szene → was davon gezeichnet wird, oder null */
        async function dingBauen(o) {
            if (!o || typeof o !== 'object') return null;
            const kette = ketteVon(o);
            try {
                if (typeof o.particle === 'string' && paket.has(o.particle)) {
                    const vorlage = json(paket.get(o.particle));
                    const mat = paket.has(vorlage.material) ? json(paket.get(vorlage.material)).passes?.[0] : null;
                    return { o, kette, partikel: await partikelBauen(o, vorlage, mat) };
                }
                if (o.shape && typeof o.image !== 'string' && o.effects?.length) return { o, kette, ...await formBauen(o) };
                if (typeof o.image !== 'string' && o.text != null) return { o, kette, ...await textBauen(o) };
                if (typeof o.model === 'string') return raum ? { o, kette, ...await raum.modellBauen(o) } : null;
                if (o.sound) { if (!toene.some(t => t.o === o)) tonBauen(o); } else if (typeof o.image === 'string') return { o, kette, ...await bildBauen(o) };
            } catch (fehler) { console.warn('[Szene]', o.name || o.id, fehler); }
            return null;
        }
        const EREIGNIS = { eventfollow: 'folgt', eventspawn: 'start', eventdeath: 'ende' };
        /** Partikel samt Kindern. Manche laufen einfach mit, andere hängen an einzelnen Teilchen (EREIGNIS). */
        async function partikelBauen(o, vorlage, mat, tiefe = 0, ereignis = null) {
            const bild = mat?.textures?.[0] || 'particle/punkt', werte = {};
            for (const [k, v] of Object.entries(mat?.constantshadervalues || {})) werte[schluesselKurz(k)] = v;
            // Nur hier sind es Tropfen: Dieselben Namen heißen ohne Brechung einfach „leuchtender Punkt“.
            const bricht = Number(mat?.combos?.REFRACT), echt = n => bricht && !paket.has(`materials/${n}.tex`) && /drop|halo/.test(n) ? `tropfen/${n}` : n;
            // Ohne Wölbung (Nebel) wird das Bild dahinter nur heller: Das geht beim Mischen, ohne es zu kopieren.
            const brechung = bricht ? { normal: mat.textures?.[1] ? await textur(echt(mat.textures[1]), 512) : null, staerke: werte.refractamount ?? 0.05, hell: werte.overbright ?? 1 } : null;
            const tex = await textur(echt(bild), 512), art = (vorlage.renderer || []).filter(Boolean);
            const p = new Partikel(o, vorlage, tex, mat?.blending === 'additive', brechung, await teilchenEigen(mat, tex, art.length > 0 && art.every(r => r.name === 'spritetrail')));
            const r = fremde?.vonReglern(mat || {});
            p.regler = r && (r.tint || r.color);
            for (const w of Object.values(r || {})) if (w?.user) starr.add(String(w.user));
            p.ereignis = ereignis;
            if (tiefe < 3) for (const kind of vorlage.children || []) {
                const art = EREIGNIS[kind?.type];
                if (!kind?.name || kind.type && kind.type !== 'static' && !art || !paket.has(kind.name)) continue;
                const v = json(paket.get(kind.name));
                const k = await partikelBauen(o, v, paket.has(v.material) ? json(paket.get(v.material)).passes?.[0] : null, tiefe + 1, art || (ereignis ? 'mit' : null));
                k.versatz = vektor(kind.origin, [0, 0, 0]); k.mass = vektor(kind.scale, [1, 1, 1])[0] || 1; k.grenze = Math.max(1, zahl(kind.maxcount, 10)); k.chance = zahl(kind.probability, 1);
                p.kinder.push(k);
            }
            if (!ereignis) p.vorlauf();
            return p;
        }
        function ketteVon(o) {
            const kette = [];
            for (let x = o, n = 0; x && n < 32; x = nachId.get(x.parent), n++) kette.unshift(x);
            return kette;
        }

        // -------------------------------------------------- Anschluss an die Skripte (Szenen_skripte.js)

        let skriptText = '', allgemeinText = '{}';
        const starr = new Set();                 // Regler, die beim Bauen stecken bleiben: Für sie braucht die App ein neues Rezept
        const nummer = new WeakMap();            // Objekt → Nummer für die Android-App, siehe rezept()
        const objektNr = o => !o ? 0 : nummer.get(o) || (o.id < 0 ? 100000 - o.id : 0);        // von Skripten erzeugte zählen in der Reihenfolge, in der sie entstehen
        const schmutzig = new Set();             // Dinge, die ein Skript seit dem letzten Bild geändert hat
        let nachfahren = null;                   // Objekt → Dinge, die an ihm hängen
        const folgen = new WeakMap();            // Objekt → vom Skript gesteuerte Bildfolge
        const infos = new Map();
        /** Größe und Einzelbilder einer Textur, ohne sie zu laden */
        function texturInfo(o) {
            const name = folgenName.get(o) || (paket ? String(grundTextur(o).name).replace(/^\$\w+\|/, '') : '');
            folgenName.set(o, name);
            if (!infos.has(name)) {
                let i = null;
                try { const b = paket?.get(`materials/${name}.tex`); if (b) { const t = texturLesen(b); i = { b: t.gif?.b || t.breite, h: t.gif?.h || t.hoehe, gif: t.gif }; } } catch { /* kaputt: keine Angaben */ }
                infos.set(name, i);
            }
            return infos.get(name);
        }
        const folgenName = new WeakMap();
        const dingVon = o => dinge.find(d => d.o === o);
        function groesseVon(o) {
            const d = o.text != null && typeof o.image !== 'string' ? dingVon(o) : null;
            if (d) return [d.t0.b, d.t0.h];
            const i = typeof o.image === 'string' && o.size == null ? (m => m ? { b: m[0], h: m[1] } : texturInfo(o))(dingVon(o)?.mass) : null;
            return vektor(o.size, i ? [i.b, i.h] : /composelayer|projectlayer|fullscreenlayer/.test(o.image) ? gross : [0, 0]);
        }
        /** Wo der Ursprung einer Ebene in ihrem Bild liegt: „bottom“ heißt, sie steht auf ihm */
        function ausrichtung(o, b, h) {
            const a = typeof o.image === 'string' ? String(wert(o.alignment) || '') : '';
            return [/left/.test(a) ? b / 2 : /right/.test(a) ? -b / 2 : 0, /bottom/.test(a) ? h / 2 : /top/.test(a) ? -h / 2 : 0];
        }
        const matrix = o => ketteRechnen(ketteVon(o));
        const verrueckt = new Set();             // … oder nur verschoben, gedreht, vergrößert: Farben und Effekte gelten weiter
        let figurBewegt = false;
        const vormerken = (o, kinder, wohin = schmutzig) => {
            if (!kinder) { const d = dingVon(o); if (d) wohin.add(d); return; }
            if (!nachfahren) { nachfahren = new Map(); for (const d of dinge) for (const x of d.kette) nachfahren.has(x) ? nachfahren.get(x).push(d) : nachfahren.set(x, [d]); }
            for (const d of nachfahren.get(o) || []) wohin.add(d);
        };
        function umsortiert() {
            const platz = new Map(objekte.map((o, i) => [o, i]));
            dinge = dinge.filter(d => platz.has(d.o)).sort((a, b) => platz.get(a.o) - platz.get(b.o));
            for (const d of dinge) d.kette = ketteVon(d.o);
            for (const f of figuren.values()) f.kinder = null;
            nachfahren = null;
            stand++;
        }

        /** Texturen von Ebenen, die ein Skript wieder entfernt hat. Die letzten paar bleiben, denn oft kommt dieselbe Pose gleich wieder. */
        const abgelegt = [];
        function texturAblegen(d) {
            const name = folgenName.get(d.o);
            if (!name || !d.t0 || d.gruppe || d.t0.film || d.t0.lebt || !texturen.has(name) || dinge.some(x => x !== d && (x.t0 === d.t0 || x.partikel?.tex === d.t0 || x.stufen?.some(s => s.masken.some(m => m.t === d.t0))))) return;
            abgelegt.push({ name, t: d.t0 });
            while (abgelegt.length > 6) {
                const x = abgelegt.shift();
                if (abgelegt.some(y => y.name === x.name) || dinge.some(y => y.t0 === x.t)) continue;
                x.t.bilder.forEach(b => gl.deleteTexture(b.tex));
                texturen.delete(x.name);
            }
        }

        function umgebung() {
            return {
                get objekte() { return objekte; }, wert, vektor, einstellungen, gross, allgemein: szene.general ||= {}, matrix, groesseVon, umsortiert,
                ablage: window.astrieAblage, ablageMerken: window.astrieAblageMerken, sprache: () => sprache,
                geaendert(o, art) {
                    if (o?.camera && raum?.perspektive) return;         // die Kamera im Raum liest ihre Werte in jedem Bild
                    if (!o || art === 'kamera') { stand++; return; }
                    if (art === 'lage') { vormerken(o, true, verrueckt); return; }
                    if (art === 'sicht') { vormerken(o, true); return; }
                    if (!art) return;
                    const d = dingVon(o);
                    if (!d) return;
                    if (art === 'partikel') d.partikel && d.partikel.neuLesen();
                    else if (art === 'textneu' || art === 'neubau' || art === 'schalter') { if (art !== 'schalter' || d.schalter !== effektSchalter(o)) { d.schalter = effektSchalter(o); umbauen(d); } }
                    else { if (art === 'text' && d.text && !textMalen(d.text)) return; schmutzig.add(d); }
                },
                ebeneNeu(o, stelle) {
                    objekte.splice(stelle, 0, o);
                    nachId.set(o.id, o);
                    if (o.sound) { tonBauen(o); toeneSteuern(); return; }
                    dingBauen(o).then(async d => {
                        if (!d) return;
                        d = await stufenFertig(d);
                        if (!d) return;
                        if (typeof o.image === 'string') texturInfo(o);
                        if (!objekte.includes(o)) { texturAblegen(d); return; }        // inzwischen wieder entfernt
                        dinge.push(d);
                        umsortiert();
                    }).catch(fehler => console.warn('[Szene]', o.name || o.id, fehler));
                },
                ebeneWeg(o) {
                    objekte.splice(objekte.indexOf(o), 1);
                    nachId.delete(o.id);
                    const d = dingVon(o), t = toene.find(x => x.o === o);
                    if (t) tonWeg(t);
                    figuren.get(o)?.weg();
                    if (!d) return;
                    umsortiert();
                    if (d.text) gl.deleteTexture(d.t0.bilder[0].tex);
                    else if (d.partikel) d.partikel.weg(); else texturAblegen(d);
                },
                /** Uhr und Angaben einer Animations-Ebene, oder null ohne Figur */
                figurEbene(o, a) { const f = figuren.get(o); if (!f) return null; const e = f.ebene(a); return e.film ? e : null; },
                figur: o => { const f = figuren.get(o); return f?.halt4 ? null : f; },      // Knochen von 3D-Modellen können Skripte noch nicht stellen
                schirmFaktor: () => raum?.perspektive ? gross[1] / Math.max(1, innerHeight) : 1,
                kameraLesen: () => raum?.perspektive ? raum.kameraLesen() : null, kameraSetzen: t => raum?.perspektive ? (raum.kameraSetzen(t), true) : false,
                tonVon: o => toene.find(t => t.o === o),
                partikelVon: o => dingVon(o)?.partikel,
                bildfolge(o) {
                    if (folgen.has(o)) return folgen.get(o).sicht;
                    const g = typeof o.image === 'string' && texturInfo(o)?.gif;
                    if (!g) return null;
                    const n = g.bilder.length, nr = t => { const i = g.bilder.findIndex(b => t < b.bis); return i < 0 ? n - 1 : i; };
                    const f = { zeit: 0, nr: 0, laeuft: true };
                    const hin = i => { if (i === f.nr) return; f.nr = i; vormerken(o); };
                    f.schritt = dt => { if (!f.laeuft) return; f.zeit = ((f.zeit + dt * f.sicht.rate) % g.dauer + g.dauer) % g.dauer; hin(nr(f.zeit)); };
                    f.sicht = {
                        frameCount: n, duration: g.dauer, rate: 1, play() { f.laeuft = true; }, pause() { f.laeuft = false; }, stop() { f.laeuft = false; f.zeit = 0; hin(0); }, isPlaying: () => f.laeuft,
                        getFrame: () => f.nr, setFrame(i) { i = Math.max(0, Math.min(n - 1, Math.floor(Number(i)) || 0)); f.zeit = i ? g.bilder[i - 1].bis : 0; hin(i); }, join() {}
                    };
                    folgen.set(o, f);
                    gesteuert.add(f);
                    vormerken(o);
                    return f.sicht;
                },
                film(o) {
                    const v = dingVon(o)?.t0?.film?.v;
                    return v ? { get duration() { return v.duration || 0; }, get rate() { return v.playbackRate; }, set rate(x) { v.playbackRate = Math.max(0.1, Math.min(8, Number(x) || 1)); }, get loop() { return v.loop; }, set loop(x) { v.loop = Boolean(x); },
                        play() { v.play().catch(() => {}); }, pause() { v.pause(); }, stop() { v.pause(); v.currentTime = 0; }, isPlaying: () => !v.paused, getCurrentTime: () => v.currentTime, setCurrentTime(x) { v.currentTime = Number(x) || 0; },
                        addEndedCallback(fn) { v.addEventListener('ended', () => fn()); } } : null;
                },
                /** Liegt die Stelle der Szene auf dieser Ebene? → Stelle in der Ebene oder null */
                weltZuLokal(o, x, y) {
                    if (raum?.perspektive) return /fullscreenlayer/.test(o.image) ? [x - mitte[0], y - mitte[1]] : null;
                    const [b, h] = groesseVon(o), m = matrix(o), det = m[0] * m[4] - m[1] * m[3];
                    if (!(b > 0 && h > 0) || Math.abs(det) < 1e-12) return null;
                    const dx = x - m[6], dy = y - m[7], [vx, vy] = dingVon(o)?.text?.versatz || ausrichtung(o, b, h);
                    const lx = (m[4] * dx - m[3] * dy) / det, ly = (m[0] * dy - m[1] * dx) / det;
                    return Math.abs(lx - vx) <= b / 2 && Math.abs(ly - vy) <= h / 2 ? [lx, ly] : null;
                }
            };
        }
        const gesteuert = new Set();
        /** Stelle auf dem Bildschirm (0–1) → Stelle in der Szene */
        const weltStelle = (x, y) => { const k = rechnung._kamera; return k ? [(x * 2 - 1 - k[6]) / k[0], (1 - y * 2 - k[7]) / k[4]] : [0, 0]; };
        let mausNeu = null;
        function mausMelden(art, e) {
            const [x, y] = weltStelle(e.clientX / innerWidth, e.clientY / innerHeight);
            mausNeu = null;
            laufzeit.maus(art, x, y, [e.clientX, e.clientY]);
        }

        let pixelMass = 1;
        const zielBreite = o => raum?.perspektive ? Math.max(256, vektor(o.size, [512, 512])[0]) : vektor(o.size, [gross[0], gross[1]])[0] * Math.abs(vektor(o.scale, [1, 1, 1])[0]) * pixelMass;
        function grundTextur(o) {
            const modell = paket.has(o.image) ? json(paket.get(o.image)) : {};
            const pass = paket.has(modell.material) ? json(paket.get(modell.material)).passes?.[0] || {} : {};
            const name = o.instance?.textures?.[0] || pass.textures?.[0] || 'util/white', von = (o.instance?.usertextures || pass.usertextures)?.[0], art = von?.name ?? von;
            return { pass, modell, name: typeof art === 'string' && art in cover ? `${art}|${name}` : name };       // Cover vom laufenden Lied, sonst das Ersatzbild
        }
        const effektSchalter = o => (o.effects || []).map(e => e && sichtbar(e.visible) ? 1 : 0).join('');

        async function bildBauen(o) {
            const gruppe = /composelayer|projectlayer|fullscreenlayer/.test(o.image);
            const eigen = gruppe && wert(o.copybackground) === false;       // zeigt nicht den Hintergrund, sondern nur seine eigenen Kinder
            const { pass, name, modell } = grundTextur(o), ziel = zielBreite(o), schalter = effektSchalter(o);
            const modus = zahl(o.colorBlendMode, 0), misch = { 2: 'mal', 7: 'schirm' }[modus];
            const selbst = gruppe ? null : K.bildShader(paket, modell);
            const s = bauen([selbst, ...o.effects || []].filter(e => e && sichtbar(e.visible)), gruppe, Boolean(misch), eigen, false, o);
            if (gruppe && !s.zahl) return { schalter, stufen: null };          // würde nur sich selbst zeichnen
            const figur = gruppe ? null : figurVon(o, modell);
            const stufen = s.stufen.map((x, i) => ({ ...x, prog: programm(figur && i === s.stufen.length - 1 ? KNOCHEN_V(figur.zahl) : x.vert || ECKEN, x.quelle) }));        // übersetzt, während die Texturen laden
            const t0 = gruppe ? { bilder: [eigen ? { tex: null, u: 1, v: 1 } : schirm], gif: null, b: gross[0], h: gross[1] } : await textur(name, ziel);
            const direkt = s.direkt && { ...s.direkt, prog: programm(s.direkt.vert || ECKEN, s.direkt.quelle) };
            await maskenLaden(direkt ? [...stufen, direkt] : stufen, ziel);
            if (selbst) { selbst.anteil[0] = t0.bilder[0].u; selbst.anteil[1] = t0.bilder[0].v; }
            const wirkt = (o.effects || []).filter(e => e && sichtbar(e.visible));
            // Leere Flächen überspringen geht nur, wenn kein Effekt etwas in sie hineinzieht.
            const felder = !gruppe && !selbst && !figur && !t0.gif && !t0.film && !t0.lebt && wirkt.every(e => ['opacity', 'pulse', 'tint', 'chromaticaberration', 'filmgrain'].includes(effektName(e.file))) ? leereFelder(t0) : null;
            const klein = gruppe && !eigen && /fullscreenlayer/.test(o.image) && stufen.length === 1 && !misch && wirkt.length > 0 && wirkt.every(kleinesBild);
            // Ältere Szenen nennen die Größe nur in der Modelldatei.
            const mass = !gruppe && Number(modell.width) > 0 && Number(modell.height) > 0 ? [Number(modell.width), Number(modell.height)] : t0.ersatz ? [t0.ersatz.b, t0.ersatz.h] : null;
            return { mass, ganz: selbst?.ganz || false, felder, klein, kopie: s.kopie, direkt, kurz: direkt && [...stufen.slice(0, -2), direkt], t0, stufen, schalter, gruppe, eigen, misch, figur, pruefeTiefe: pass.depthtest === 'enabled' || !pass.shader && /depthtest/.test(modell.material || ''), zahl: s.zahl, last: s.last, teil: s.teil, ruhig: !t0.gif && !t0.film && stufen.every(x => x.ruhig && !x.masken.some(m => lebt(m.t))), still: !t0.film && stufen.every(x => x.ruhig && !x.masken.some(m => lebt(m.t))), halb: modus === 24, additiv: pass.blending === 'additive' || modus === 9 };
        }

        /** Fläche ohne Bild, die erst ein Effekt füllt (Lichtstrahlen). Ihre Größe steht nicht in der Szene: so hoch wie sie, das trifft die Vorschaubilder am besten. */
        async function formBauen(o) {
            const schalter = effektSchalter(o), s = bauen(o.effects.filter(e => e && sichtbar(e.visible)), false, false, false, true, o);
            if (!s.zahl) return { schalter, stufen: null };
            const stufen = s.stufen.map(x => ({ ...x, prog: programm(x.vert || ECKEN, x.quelle) }));
            await maskenLaden(stufen, 512);
            return { t0: { ...await textur('util/black', 2), b: gross[1], h: gross[1] }, stufen, schalter, ruhig: stufen.every(x => x.ruhig), still: stufen.every(x => x.ruhig) };
        }

        async function maskenLaden(stufen, ziel) {
            for (const x of stufen) {
                x.masken = [];
                for (const m of x.samplers) if (m.bild) x.masken.push({ textur: null, name: m.name, aufl: m.aufl, bild: m.bild, mass: '', t: { bilder: [{ tex: null, u: 1, v: 1 }], b: 1, h: 1 } }); else x.masken.push({ textur: m.textur, name: m.name, aufl: m.aufl, mass: `${m.name}s`, t: m.teile ? await maskenPacken(m.teile, ziel) : await textur(m.textur, ziel) });
            }
        }

        /** Ein Regler hat Effekte an- oder ausgeschaltet: Dieses Bild braucht andere Shader. Bis sie fertig sind, bleibt das alte. */
        async function umbauen(d) {
            const nr = d.umbau = (d.umbau || 0) + 1;
            try {
                const neu = await (d.text ? textBauen(d.o) : d.o.image ? bildBauen(d.o) : formBauen(d.o));
                await direktFertig(neu);
                for (const s of neu.stufen || []) try { await programmFertig(s.prog); } catch (fehler) { if (!s.fremd || kaputteEffekte.has(s.fremd)) throw fehler; kaputteEffekte.add(s.fremd); console.warn('[Szene] Effekt', s.fremd, fehler.message); umbauen(d); return; }
                if (d.umbau !== nr) { if (d.text) gl.deleteTexture(neu.t0.bilder[0].tex); return; }
                if (d.text) gl.deleteTexture(d.t0.bilder[0].tex);
                if (d.teil < neu.teil) neu.teil = d.teil;          // was zu langsam war, bleibt es
                Object.assign(d, neu);
                stand++;
            } catch (fehler) { console.warn('[Szene]', d.o.name || d.o.id, fehler); }
        }

        /** Bis zu vier Graustufen-Masken in eine Textur zeichnen (je ein Farbkanal) */
        async function maskenPacken(teile, ziel) {
            const t = [];
            for (const x of teile) t.push(await textur(x.textur, ziel));
            const b = Math.min(1024, Math.max(...t.map(x => Math.round(x.tb * x.bilder[0].u) || 2))), h = Math.max(1, Math.round(b * t[0].h / t[0].b));
            const tex = gl.createTexture(), puffer = gl.createFramebuffer();
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, b, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            filtern(false, false);
            gl.bindFramebuffer(gl.FRAMEBUFFER, puffer);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            gl.viewport(0, 0, b, h);
            gl.disable(gl.BLEND);
            const p = programm(ECKEN, PACKEN);
            gl.useProgram(p.p);
            gl.uniformMatrix3fv(p.ort('lage'), false, [2, 0, 0, 0, -2, 0, 0, 0, 1]);      // gespiegelt: Zeile 0 ist oben
            [0, 1, 2, 3].forEach(i => {
                const x = (t[i] || t[0]).bilder[0];
                gl.activeTexture(gl.TEXTURE0 + i);
                gl.bindTexture(gl.TEXTURE_2D, x.tex);
                gl.uniform1i(p.ort(`q${i}`), i);
                gl.uniform2f(p.ort(`s${i}`), x.u, x.v);
            });
            gl.bindVertexArray(eckVao);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            p.besitzer = null;
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.deleteFramebuffer(puffer);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.generateMipmap(gl.TEXTURE_2D);
            return { bilder: [{ tex, u: 1, v: 1 }], gif: null, b, h };
        }

        /** Was bisher gezeichnet ist, als Textur für eine Ebenen-Gruppe */
        const schirm = { tex: null, u: 1, v: 1, b: 0, h: 0 };
        let schirmGilt = false;     // `schirm` zeigt genau, was gerade auf der Leinwand ist
        const fertigBild = { tex: null, b: 0, h: 0, stand: 0, zahl: 0 };       // die unteren Ebenen, die sich nicht bewegen
        function schirmKopieren(b, h, z = schirm, rechtecke = null) {
            gl.activeTexture(gl.TEXTURE0);
            if (!z.tex) z.tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, z.tex);
            if (z.b !== b || z.h !== h) {
                Object.assign(z, { b, h });
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, b, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
                einfach();
            }
            for (const [x, y, w, l] of rechtecke || [[0, 0, b, h]]) gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x, y, x, y, w, l);
        }
        function einfach() {
            for (const [x, w] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, x, w);
        }

        /** Welche Felder eines Bilds sind ganz durchsichtig? Die Grafikkarte sieht jeden Punkt an und schreibt 32 × 32 Höchstwerte.
         *  → { vao, zahl }: Dreiecke nur dort, wo etwas ist, mit einem Feld Rand. Oder null, wenn es sich nicht lohnt. */
        const FELD = 32, FELDER_F = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D t0;
uniform vec2 anteil;
out vec4 farbe;
void main() {
    ivec2 g = textureSize(t0, 0);
    vec2 je = vec2(g) * anteil / ${FELD}.0, ab = floor(gl_FragCoord.xy) * je;
    ivec2 a = max(ivec2(floor(ab)) - 1, ivec2(0)), b = min(ivec2(ceil(ab + je)) + 1, g);
    float m = 0.0;
    for (int y = a.y; y < b.y; y++) for (int x = a.x; x < b.x; x++) m = max(m, texelFetch(t0, ivec2(x, y), 0).a);
    farbe = vec4(m);
}`;
        function leereFelder(t) {
            if (t.felder !== undefined) return t.felder;
            t.felder = null;
            const b = t.bilder[0];
            if (!b?.tex || t.zweiKanaele || t.b < 256 || t.h < 256) return null;
            const z = zwischenbild('felder', 64, 64), p = programm(ECKEN, FELDER_F), px = new Uint8Array(FELD * FELD * 4);
            gl.viewport(0, 0, FELD, FELD);
            gl.disable(gl.BLEND);
            gl.useProgram(p.p);
            gl.uniformMatrix3fv(p.ort('lage'), false, GESPIEGELT);
            gl.uniform2f(p.ort('anteil'), b.u, b.v);
            gl.uniform1i(p.ort('t0'), 0);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, b.tex);
            gl.bindVertexArray(eckVao);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            gl.readPixels(0, 0, FELD, FELD, gl.RGBA, gl.UNSIGNED_BYTE, px);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            p.besitzer = null;
            const voll = (x, y) => { for (let j = Math.max(0, y - 1); j <= Math.min(FELD - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(FELD - 1, x + 1); i++) if (px[(j * FELD + i) * 4]) return true; return false; };
            // Jedes Feld für sich: Größere Rechtecke hätten Ecken mitten auf fremden Kanten, und dort blieben bei gedrehten Ebenen Risse.
            const ecken = [];
            let flaeche = 0;
            for (let y = 0; y < FELD; y++) for (let x = 0; x < FELD; x++) if (voll(x, y)) {
                const a = x / FELD, c = (x + 1) / FELD, o = 1 - y / FELD, u = 1 - (y + 1) / FELD;
                ecken.push(a, u, c, u, a, o, a, o, c, u, c, o);
                flaeche++;
            }
            if (flaeche > FELD * FELD * 0.85 || !flaeche) return null;
            const vao = gl.createVertexArray();
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ecken), gl.STATIC_DRAW);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            gl.bindVertexArray(null);
            return t.felder = { vao, ecken, zahl: ecken.length / 2, flaeche: flaeche / FELD / FELD };
        }

        /** Zwischenbilder teilen sich alle Ebenen. Auf 64 Pixel gerundet, damit es wenige verschiedene Größen gibt. */
        const zwischenbilder = new Map();
        let ausgabe = null;         // wohin malen() gerade zeichnet: null = Leinwand
        function zwischenbild(platz, b, h) {
            b = Math.max(64, Math.min(2048, MAX, Math.ceil(b / 64) * 64));
            h = Math.max(64, Math.min(2048, MAX, Math.ceil(h / 64) * 64));
            const name = `${platz}:${b}x${h}`;
            let z = zwischenbilder.get(name);
            if (!z) {
                z = { tex: gl.createTexture(), puffer: gl.createFramebuffer(), b, h };
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, z.tex);
                if (platz === 'nebel') gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, b, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
                else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, b, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                einfach();
                gl.bindFramebuffer(gl.FRAMEBUFFER, z.puffer);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, z.tex, 0);
                zwischenbilder.set(name, z);
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, z.puffer);
            gl.viewport(0, 0, z.b, z.h);
            return z;
        }
        function zwischenbilderWeg() {
            for (const z of zwischenbilder.values()) { gl.deleteTexture(z.tex); gl.deleteFramebuffer(z.puffer); }
            zwischenbilder.clear();
        }

        // -------------------------------------------------- Leuchten (bloom)

        const GESPIEGELT = [2, 0, 0, 0, -2, 0, 0, 0, 1];       // ECKEN dreht um, das dreht zurück: Zeile 0 bleibt Zeile 0
        const bildShader = text => `#version 300 es
precision mediump float;
in vec2 uv0;
out vec4 farbe;
uniform sampler2D t0;
uniform highp vec2 schritt;
uniform vec2 licht;
void main() { ${text} }`;
        const GENAU = bildShader('farbe = texture(t0, uv0);');
        const KOPIE = bildShader('farbe = vec4(texture(t0, uv0).rgb, 1.0);');
        const HELLES = bildShader(`vec3 c = (texture(t0, uv0 + schritt).rgb + texture(t0, uv0 - schritt).rgb + texture(t0, uv0 + vec2(schritt.x, -schritt.y)).rgb + texture(t0, uv0 + vec2(-schritt.x, schritt.y)).rgb) * 0.25;
    farbe = vec4(c * clamp(max(c.r, max(c.g, c.b)) - licht.x, 0.0, 1.0) * licht.y, 1.0);`);
        const WEICH = bildShader('vec3 s = vec3(0.0); for (int i = -6; i <= 6; i++) s += texture(t0, uv0 + schritt * float(i)).rgb * exp(-float(i * i) / 12.0); farbe = vec4(s / 6.11, 1.0);');
        function ganzesBild(quelle, tex, lage, schritt = [0, 0], licht = [0, 0]) {
            const p = programm(ECKEN, quelle);
            gl.useProgram(p.p);
            gl.uniformMatrix3fv(p.ort('lage'), false, lage);
            gl.uniform2fv(p.ort('schritt'), schritt);
            gl.uniform2fv(p.ort('licht'), licht);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.uniform1i(p.ort('t0'), 0);
            gl.bindVertexArray(eckVao);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        const leuchtet = () => sichtbar(szene.general?.bloom ?? false) && zahl(szene.general.bloomstrength, 2) > 0;
        /** Alles Helle noch einmal weich darüber, gerechnet in einem Viertel der Größe */
        function leuchten(b, h) {
            schirmKopieren(b, h);
            gl.disable(gl.BLEND);
            const z = zwischenbild('l0', b / 4, h / 4);
            ganzesBild(HELLES, schirm.tex, GESPIEGELT, [1 / b, 1 / h], [zahl(szene.general.bloomthreshold, 0.65), zahl(szene.general.bloomstrength, 2)]);
            const y = zwischenbild('l1', b / 4, h / 4);
            ganzesBild(WEICH, z.tex, GESPIEGELT, [1.5 / z.b, 0]);
            zwischenbild('l0', b / 4, h / 4);
            ganzesBild(WEICH, y.tex, GESPIEGELT, [0, 1.5 / z.h]);
            gl.bindFramebuffer(gl.FRAMEBUFFER, ausgabe);
            gl.viewport(0, 0, b, h);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);       // hellt auf, brennt aber nicht aus
            ganzesBild(KOPIE, z.tex, GESPIEGELT);
        }

        function groesseAnpassen() {
            const f = Math.min(2, devicePixelRatio || 1);
            const b = Math.max(1, Math.round(innerWidth * f)), h = Math.max(1, Math.round(innerHeight * f));
            if (leinwand.width !== b || leinwand.height !== h) { leinwand.width = b; leinwand.height = h; stand++; zwischenbilderWeg(); raumMass(); }
        }

        let uhr = 0, zuletzt = 0;
        function bild(jetzt) {
            laeuft = requestAnimationFrame(bild);
            if (gl.isContextLost()) return;
            // Nach Stunden reicht die Genauigkeit im Shader nicht mehr und alles ruckelt: in einer Pause neu anfangen, sonst nach 4 Stunden.
            if (uhr > 14400 || uhr > 1800 && jetzt - zuletzt > 1000) uhr = 0;
            const dt = Math.min(0.1, Math.max(0, (jetzt - (zuletzt || jetzt)) / 1000));      // nach einer Pause nicht springen
            zuletzt = jetzt;
            uhr += dt;
            groesseAnpassen();
            if (laufzeit) {
                if (mausNeu) mausMelden('move', mausNeu);
                laufzeit.bild(dt);
                for (const f of gesteuert) f.schritt(dt);
            }
            figurenSchritt(dt);
            texteAuffrischen(jetzt);
            leichter(jetzt);
            malen(leinwand.width, leinwand.height, einstellungen._astrie_anpassen === 'ganz', dt);
        }

        // -------------------------------------------------- Zu langsam? Erst die schweren Ebenen kleiner rechnen

        /* Wer bremst, wird unscharf, nicht die ganze Szene: Ein Meer aus Strahlen darf weicher werden, Uhr und Figur bleiben scharf.
         * Erst wenn das nicht reicht, senkt die Brücke (Web_wallpaper.js) Auflösung und Bildrate für alles. Hoch geht es nie, sonst pendelt es. */
        let wunschFps = 30;
        const tempo = { seit: 0, bilder: 0, schlecht: 0 };
        function leichter(jetzt) {
            if (!tempo.seit || jetzt - tempo.letztes > 400) { tempo.seit = jetzt; tempo.bilder = 0; tempo.letztes = jetzt; return; }       // Start oder Pause
            tempo.letztes = jetzt;
            tempo.bilder++;
            if (jetzt - tempo.seit < 900) return;
            const fps = tempo.bilder / (jetzt - tempo.seit) * 1000;
            tempo.seit = 0;
            if (fps >= wunschFps * 0.88) { tempo.schlecht = 0; return; }
            if (++tempo.schlecht < 2) return;
            // Größte Ersparnis zuerst: geschätzte Last × Fläche
            const flaeche = d => d.last * (d.teil || 1) ** 2 * Math.min(1, d.anteil[0]) * Math.min(1, d.anteil[1]);
            const bremst = (rechnung._alle || []).reduce((s, d) => s + (d.last && d.anteil && !d.draussen ? flaeche(d) : 0), 0);
            if (raum && (raum.perspektive || bremst < 60) && raum.leichter()) { tempo.schlecht = fps < wunschFps * 0.6 ? 1 : 0; return; }
            const d = (rechnung._alle || []).filter(d => d.last && d.anteil && !d.draussen && (d.teil || 1) > 0.35).sort((a, b) => flaeche(b) - flaeche(a))[0];
            if (!d || flaeche(d) < 10) return;
            d.teil = d.teil > 0.7 ? 0.7 : d.teil > 0.5 ? 0.5 : 0.35;
            fertigBild.stand = gemalt = 0;
            tempo.schlecht = fps < wunschFps * 0.6 ? 1 : 0;        // weit weg: beim nächsten Mal gleich weiter
        }

        const mausBild = { x: 0, y: 0 };        // Mausstelle des letzten Bilds
        const verschoben = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
        const rechnung = {};                    // für den jetzigen Stand ausgerechnet. Nicht in `szene` ablegen: Die wird als JSON durchsucht.
        let gemalt = 0;                         // Stand, für den die ganze (stille) Szene schon auf der Leinwand ist
        function malen(breite, hoehe, ganz, dt) {
            raum?.bild(dt, breite / hoehe);
            const neu = rechnung._stand !== stand, tief = raum?.perspektive;
            if (neu) {
                // Szene füllt den Bildschirm. Was übersteht, verschiebt der Regler „Ausschnitt“.
                const verh = [breite / gross[0], hoehe / gross[1]];
                const mass = ganz ? Math.min(...verh) : Math.max(...verh);
                const sx = 2 * mass / breite, sy = 2 * mass / hoehe;
                const lage = Math.max(0, Math.min(100, zahl(einstellungen._astrie_lage, 50))) / 50 - 1;
                const ueber = [Math.max(0, gross[0] * sx / 2 - 1), Math.max(0, gross[1] * sy / 2 - 1)];
                const auge = objekte.find(o => o?.camera && sichtbar(o.visible)), [kx, ky] = auge ? vektor(auge.origin, [0, 0]) : [0, 0], zoom = auge ? Math.max(0.05, zahl(auge.zoom, 1)) : 1;
                Object.assign(rechnung, {
                    _stand: stand, _farbe: vektor(szene.general?.clearcolor, [0, 0, 0]), _leuchtet: leuchtet(),
                    _kamera: [sx * zoom, 0, 0, 0, sy * zoom, 0, -(mitte[0] + kx) * sx * zoom - ueber[0] * lage, -(mitte[1] + ky) * sy * zoom + ueber[1] * lage, 1],
                    _par: wert(szene.general?.cameraparallax) === true ? zahl(szene.general.cameraparallaxamount, 0.5) * zahl(szene.general.cameraparallaxmouseinfluence, 0.5) * 0.1 : 0
                });
                for (const d of dinge) werteLesen(d);
                filmeSteuern();
                listeBauen();
                fertigBild.stand = 0;
                stillRechnen();
            } else if (schmutzig.size || verrueckt.size || figurBewegt) teilweise();
            else if (laufzeit && Math.abs(uhr - stillZeit) > 1) stillRechnen();
            schmutzig.clear();
            verrueckt.clear();
            figurBewegt = false;
            const par = rechnung._par;
            for (const a of ['x', 'y']) { const weg = maus[`z${a}`] - maus[a]; maus[a] = Math.abs(weg) < 2e-4 ? maus[`z${a}`] : maus[a] + weg * Math.min(1, dt * 4); }
            const bewegt = neu || tief || (par !== 0 || rechnung._zeiger) && (maus.x !== mausBild.x || maus.y !== mausBild.y);
            mausBild.x = maus.x; mausBild.y = maus.y;
            if (bewegt) { fertigBild.stand = gemalt = 0; for (const d of rechnung._alle) lageRechnen(d, par); for (const d of rechnung._quellen) lageRechnen(d, par); }
            else if (gemalt === stand && !ausgabe) return;       // nichts bewegt sich: Das Bild auf der Leinwand stimmt noch

            for (const f of filme) if (f.an) filmHochladen(f);
            gl.viewport(0, 0, breite, hoehe);
            gl.enable(gl.BLEND);
            const liste = rechnung._dinge;
            let ab = 0;
            schirmGilt = false;
            if (fertigBild.stand === stand && !ausgabe) {
                gl.disable(gl.BLEND);
                ganzesBild(KOPIE, fertigBild.tex, GESPIEGELT);
                gl.enable(gl.BLEND);
                ab = fertigBild.zahl;
            } else {
                gl.clearColor(...rechnung._farbe, 1);
                gl.clear(gl.COLOR_BUFFER_BIT);
            }
            for (const d of rechnung._quellen) abbilden(d, breite, hoehe);
            let erste = true;
            const imRaum = d => raum && d && !d.gruppe && !d.eigen && (tief || d.netz);
            for (let i = ab; i <= liste.length; i++) {
                // Lohnt sich ab zwei Durchgängen. Bewegt sich gerade die Maus, gälte das Bild nur für diesen Moment.
                if (i === rechnung._still && i > ab && i < liste.length && !bewegt && !ausgabe && liste.slice(0, i).reduce((n, d) => n + (d.draussen ? 0 : d.stufen.length), 0) > 1) {
                    schirmKopieren(breite, hoehe, fertigBild);
                    fertigBild.stand = stand;
                    fertigBild.zahl = i;
                }
                const d = liste[i];
                if (!d) break;
                if (imRaum(d)) {
                    let bis = i + 1;
                    while (imRaum(liste[bis])) bis++;
                    const ziel = ausgabe;
                    try { raum.zeichnen(liste.slice(i, bis), breite, hoehe, ziel, erste, (x, b, h) => { try { dingZeichnen(x, b, h, dt); } catch (fehler) { console.warn('[Szene]', x.o.name || x.o.id, fehler); x.kaputt = true; stand++; } }, p => { ausgabe = p; }); } finally { ausgabe = ziel; }
                    erste = schirmGilt = false;
                    i = bis - 1;
                    continue;
                }
                try { dingZeichnen(d, breite, hoehe, dt); } catch (fehler) {          // ein kaputtes Ding soll nicht den Rest der Szene mitnehmen
                    console.warn('[Szene]', d.o.name || d.o.id, fehler);
                    d.kaputt = true;
                    stand++;
                    gl.bindFramebuffer(gl.FRAMEBUFFER, ausgabe);
                    gl.viewport(0, 0, breite, hoehe);
                    gl.enable(gl.BLEND);
                }
            }
            if (rechnung._leuchtet && !ausgabe) leuchten(breite, hoehe);
            if (rechnung._still === liste.length && rechnung._stand === stand) gemalt = stand;
        }

        /** „blend“ legt nur ein verschobenes Bild auf den Bildschirm (Uhr, Knopf): Außerhalb davon ändert sich nichts. */
        function kleinesBild(e) {
            const p = e.passes?.[0] || {}, c = p.combos || {};
            return effektName(e.file) === 'blend' && Number(c.TRANSFORMUV) === 1 && !Number(c.TRANSFORMREPEAT) && !(c.NUMBLENDTEXTURES > 1) && !Number(c.WRITEALPHA) && Boolean(p.textures?.[1]) && !p.textures?.[7];
        }
        /** Wo auf dem Bildschirm dieses Bild liegt → [x, y, Breite, Höhe] in Punkten, unten = 0, oder null */
        function bildRechteck(d, e, breite, hoehe) {
            const p = e.passes[0], w = p.constantshadervalues || {}, t = d.stufen[0].masken.find(m => m.textur === p.textures[1])?.t;
            if (!t) return [0, 0, breite, hoehe];
            const [b, h] = d.groesse, [vx, vy] = vektor(w.blendoffset, [0, 0]), mass = Math.abs(zahl(w.blendscale, 1)), winkel = zahl(w.blendangle, 0), c = Math.abs(Math.cos(winkel)), s = Math.abs(Math.sin(winkel));
            const hx = t.b * mass / b / 2, hy = t.h * mass / h / 2, mx = (vx + t.b / 2) / b, my = (vy + t.h / 2) / h, rx = hx * c + hy * s, ry = hx * s + hy * c;
            const x0 = Math.max(0, Math.floor((mx - rx) * breite) - 2), x1 = Math.min(breite, Math.ceil((mx + rx) * breite) + 2), y0 = Math.max(0, Math.floor((1 - my - ry) * hoehe) - 2), y1 = Math.min(hoehe, Math.ceil((1 - my + ry) * hoehe) + 2);
            return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
        }
        /** Teil einer Ebene, den man auf dem Bildschirm sieht, in Punkten ihres Zwischenbilds */
        function sichtbaresFeld(m, z) {
            if (m[2] || m[5] || m[8] !== 1) return null;
            const det = m[0] * m[4] - m[1] * m[3];
            if (Math.abs(det) < 1e-9) return null;
            let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
            for (const cx of [-1, 1]) for (const cy of [-1, 1]) {
                const dx = cx - m[6], dy = cy - m[7], x = (m[4] * dx - m[3] * dy) / det + 0.5, y = 0.5 - (m[0] * dy - m[1] * dx) / det;
                x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
            }
            x0 = Math.max(0, Math.floor(x0 * z.b) - 3); y0 = Math.max(0, Math.floor(y0 * z.h) - 3); x1 = Math.min(z.b, Math.ceil(x1 * z.b) + 3); y1 = Math.min(z.h, Math.ceil(y1 * z.h) + 3);
            return [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
        }
        /** Ändert dieser Effekt gerade gar nichts? Ausgeblendet, oder mit Stärke 0 wie ein fertiges „Fade“ */
        function wirkungslos(e) {
            if (!e || !sichtbar(e.visible)) return true;
            const w = e.passes?.[0]?.constantshadervalues || {}, c = e.passes?.[0]?.combos || {}, art = effektName(e.file);
            return art === 'tint' && w.alpha != null && zahl(w.alpha, 1) === 0 || art === 'blend' && !(c.NUMBLENDTEXTURES > 1) && !c.WRITEALPHA && w.multiply != null && zahl(w.multiply, 1) === 0;
        }
        /** Leere durchsichtige Bilder in Bildschirmgröße, je Verschachtelung eins */
        const gruppenBilder = [];
        function dingZeichnen(d, breite, hoehe, dt, tiefe = 0) {
            if (d.partikel) { d.partikel.schritt(dt); d.partikel.zeichnen(d.m, breite, hoehe); return; }
            if (d.gruppe && !d.eigen && !gefragt.has(d.o.id) && d.o.effects?.every(wirkungslos)) return;        // spart das Kopieren des ganzen Bilds
            schirmGilt = false;
            if (d.draussen) return;
            if (d.eigen) {
                if (!d.kinder?.length || tiefe > 3) return;
                let z = gruppenBilder[tiefe];
                if (!z || z.b !== breite || z.h !== hoehe) {
                    if (z) gl.deleteTexture(z.tex); else z = gruppenBilder[tiefe] = { puffer: gl.createFramebuffer() };
                    Object.assign(z, { tex: gl.createTexture(), b: breite, h: hoehe });
                    gl.activeTexture(gl.TEXTURE0);
                    gl.bindTexture(gl.TEXTURE_2D, z.tex);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, breite, hoehe, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                    einfach();
                    gl.bindFramebuffer(gl.FRAMEBUFFER, z.puffer);
                    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, z.tex, 0);
                }
                const vorher = ausgabe;
                ausgabe = z.puffer;
                try {
                    gl.bindFramebuffer(gl.FRAMEBUFFER, ausgabe);
                    gl.viewport(0, 0, breite, hoehe);
                    gl.clearColor(0, 0, 0, 0);
                    gl.clear(gl.COLOR_BUFFER_BIT);
                    for (const k of d.kinder) dingZeichnen(k, breite, hoehe, dt, tiefe + 1);
                } finally {
                    ausgabe = vorher;
                    gl.bindFramebuffer(gl.FRAMEBUFFER, ausgabe);
                    gl.viewport(0, 0, breite, hoehe);
                }
                d.t0.bilder[0].tex = z.tex;
            } else if (d.gruppe) {
                const teile = d.klein && !gefragt.has(d.o.id) && d.toenung.every(x => x === 1) ? d.o.effects.map(e => wirkungslos(e) ? null : bildRechteck(d, e, breite, hoehe)).filter(Boolean) : null;
                schirmKopieren(breite, hoehe, schirm, teile);
                if (teile) {
                    gl.enable(gl.SCISSOR_TEST);
                    for (const r of teile) { gl.scissor(...r); bildZeichnen(d, breite, hoehe); }
                    gl.disable(gl.SCISSOR_TEST);
                    return;
                }
            }
            bildZeichnen(d, breite, hoehe);
            if (gefragt.has(d.o.id) && abgebildet(d)) abbilden(d, breite, hoehe);
        }

        /** Bis zu welcher Ebene bewegt sich gerade nichts? Was ein Skript eben geändert hat, zählt zwei Sekunden lang als bewegt. */
        let stillZeit = 0;
        /** Was wird gezeichnet? Kinder einer Gruppe mit eigenem Bild zeichnet die Gruppe. */
        function listeBauen() {
            const gruppen = new Map(dinge.filter(d => d.eigen && d.stufen && !d.kaputt).map(d => [d.o, d]));
            for (const g of gruppen.values()) g.kinder = [];
            rechnung._alle = dinge.filter(d => d.da);
            rechnung._quellen = gefragt.size ? dinge.filter(d => !d.da && d.groesse && gefragt.has(d.o.id) && abgebildet(d)) : [];
            for (const d of rechnung._alle) if (d.t0 && d.tiefePruefen === undefined) d.tiefePruefen = d.text ? true : d.pruefeTiefe !== false;
            rechnung._zeiger = rechnung._alle.some(d => d.stufen?.some(x => x.zeiger));
            rechnung._dinge = rechnung._alle.filter(d => {
                const g = gruppen.size && d.kette.slice(0, -1).reverse().map(o => gruppen.get(o)).find(Boolean);
                if (g) g.kinder.push(d);
                return !g;
            });
        }
        function stillRechnen() {
            stillZeit = uhr;
            const steht = d => !d.kinder?.some(k => !steht(k)) && (d.ruhig || d.still && folgen.has(d.o)) && !(d.rege != null && Math.abs(uhr - d.rege) < 2);
            const erstes = raum?.perspektive ? 0 : rechnung._dinge.findIndex(d => !steht(d)), n = erstes < 0 ? rechnung._dinge.length : erstes;
            if (n !== rechnung._still) fertigBild.stand = 0;
            rechnung._still = n;
        }
        /** Ein Skript hat einzelne Ebenen geändert: nur die neu rechnen. */
        function teilweise() {
            let andere = false;
            for (const d of schmutzig) {
                const da = d.da;
                werteLesen(d);
                d.version = (d.version || 0) + 1;
                d.rege = uhr;
                if (d.da) lageRechnen(d, rechnung._par);
                if (da !== d.da) andere = true;
            }
            for (const d of verrueckt) {
                if (!d.da || schmutzig.has(d)) continue;
                d.lokal = ketteRechnen(d.kette);
                d.tiefe = vektor(d.o.parallaxDepth, [1, 1]);
                d.rege = uhr;
                lageRechnen(d, rechnung._par);
            }
            if (andere) { listeBauen(); filmeSteuern(); fertigBild.stand = 0; }
            stillRechnen();
            if (rechnung._still < fertigBild.zahl) fertigBild.stand = 0;
            gemalt = 0;
        }

        /** Was sich nur mit den Reglern ändert */
        function werteLesen(d) {
            const o = d.o;
            d.da = !d.kaputt && Boolean(d.partikel || d.stufen || d.netz) && d.kette.every(x => sichtbar(x.visible));
            const quelle = gefragt.has(o.id) && Boolean(d.stufen) && !d.kaputt, versteckt = quelle && !d.da;       // unsichtbar, aber eine andere Ebene zeigt ihr Bild
            if (!d.da && !quelle || d.netz) return;
            d.lokal = ketteRechnen(d.kette);
            d.tiefe = vektor(o.parallaxDepth, [1, 1]);
            if (d.partikel) return;
            const [r, g, b] = vektor(o.color, [1, 1, 1]), hell = zahl(o.brightness, 1), a = zahl(o.alpha, 1) * (d.halb ? 0.5 : 1);       // „Average“ = halb durchsichtig
            d.da = (a > 0 || quelle) && !d.text?.leer && !versteckt;
            d.toenung = d.text?.eigeneFarbe || d.gruppe ? [hell, hell, hell, a] : [r * hell, g * hell, b * hell, a];
            d.groesse = d.text ? [d.t0.b, d.t0.h] : vektor(o.size, d.mass || [d.t0.b, d.t0.h]);
            for (const s of d.direkt ? [...d.stufen, d.direkt] : d.stufen) for (const u of s.uniformen) if (!u.live) u.jetzt = u.wert();
        }
        const FLACH = [0, 0, 0], HINTEN = [0, 0, 0.99999];      // HINTEN: hinter allem anderen im Raum
        const VOLLBILD = new Float32Array([2, 0, 0, 0, 2, 0, 0, 0, 1]);
        /** Lage einer flachen Ebene im Raum, mit Perspektive */
        function raumLage(d) {
            if (d.partikel) return;
            if (d.ganz) { Object.assign(d, { m: VOLLBILD, tief: HINTEN, draussen: false, anteil: [1, 1], tiefePruefen: true }); return; }
            const [b, h] = d.groesse, e = raum.ebene(d.o, b, h, d.text?.versatz || ausrichtung(d.o, b, h)), m = d.m = e.m;
            d.tief = e.tief;
            let hinten = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
                const w = m[2] * x + m[5] * y + m[8];
                if (w <= 1e-4) { hinten++; continue; }
                const px = (m[0] * x + m[3] * y + m[6]) / w, py = (m[1] * x + m[4] * y + m[7]) / w;
                x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
            }
            d.draussen = hinten === 4 || !hinten && (x0 > 1 || x1 < -1 || y0 > 1 || y1 < -1);
            d.anteil = hinten ? [1, 1] : [Math.min(1.5, (x1 - x0) / 2), Math.min(1.5, (y1 - y0) / 2)];
        }
        function lageRechnen(d, par) {
            if (d.netz) return;
            if (raum?.perspektive && !d.gruppe) { raumLage(d); return; }
            let m = rechnung._kamera;
            if (par) {
                verschoben[6] = -maus.x * d.tiefe[0] * par * gross[0];
                verschoben[7] = maus.y * d.tiefe[1] * par * gross[1];
                m = mal(m, verschoben);
            }
            if (d.ganz || /fullscreenlayer/.test(d.o.image)) { d.m = VOLLBILD; d.draussen = false; d.anteil = [1, 1]; return; }       // liegt immer genau auf dem Bildschirm
            m = d.m = mal(m, d.lokal);
            if (d.partikel) return;
            const [b, h] = d.groesse;
            m = d.m = mal(m, [b, 0, 0, 0, h, 0, ...(d.text?.versatz || ausrichtung(d.o, b, h)), 1]);
            // Liegt es ganz neben dem Bildschirm? Dann gar nicht erst zeichnen.
            const x = (Math.abs(m[0]) + Math.abs(m[3])) / 2, y = (Math.abs(m[1]) + Math.abs(m[4])) / 2;
            d.draussen = !d.figur && (m[6] - x >= 1 || m[6] + x <= -1 || m[7] - y >= 1 || m[7] + y <= -1);        // Knochen können eine Figur weit aus ihrem Bild schieben
            d.anteil = [Math.hypot(m[0], m[1]) / 2, Math.hypot(m[3], m[4]) / 2];
        }

        /** Wo ist das Wichtige? Das Vorschaubild hat der Ersteller darauf zugeschnitten: diesen Ausschnitt in der Szene suchen.
         *  → Reglerwert 0–100 für diesen Bildschirm, oder null (nicht gefunden oder nichts abgeschnitten). */
        async function ausschnittFinden(vorschau) {
            const verh = [innerWidth / gross[0], innerHeight / gross[1]], achse = verh[0] < verh[1] ? 0 : 1;
            const sichtbarTeil = Math.min(...verh) / Math.max(...verh);
            if (sichtbarTeil > 0.97) return null;
            // Szene ganz klein zeichnen und als Graustufen lesen
            const f = 96 / Math.max(...gross), B = Math.max(8, Math.round(gross[0] * f)), H = Math.max(8, Math.round(gross[1] * f));
            const tex = gl.createTexture(), puffer = gl.createFramebuffer(), px = new Uint8Array(B * H * 4);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, B, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.bindFramebuffer(gl.FRAMEBUFFER, puffer);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            ausgabe = puffer;
            stand++;
            try { malen(B, H, true, 0); } finally { ausgabe = null; stand++; }
            gl.readPixels(0, 0, B, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.deleteFramebuffer(puffer);
            gl.deleteTexture(tex);
            const grau = (d, i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
            const bildG = Float32Array.from({ length: B * H }, (_, i) => grau(px, ((H - 1 - Math.floor(i / B)) * B + i % B) * 4));
            const erstes = await createImageBitmap(vorschau);
            const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
            const seite = erstes.width / erstes.height, N = 14, M = Math.max(4, Math.round(N / seite));
            c.width = N; c.height = M;
            g.imageSmoothingQuality = 'high';
            g.drawImage(erstes, 0, 0, N, M);
            erstes.close();
            const roh = g.getImageData(0, 0, N, M).data;
            const muster = Float32Array.from({ length: N * M }, (_, i) => grau(roh, i * 4));
            const normieren = v => { let s = 0; for (const x of v) s += x; s /= v.length; let q = 0; for (let i = 0; i < v.length; i++) { v[i] -= s; q += v[i] * v[i]; } q = Math.sqrt(q) || 1; for (let i = 0; i < v.length; i++) v[i] /= q; return v; };
            normieren(muster);
            let best = { wert: 0 };
            const probe = new Float32Array(N * M);
            const voll = Math.min(H, B / seite);
            for (let h = voll; h >= voll * 0.35; h *= 0.92) {
                const b = h * seite;
                for (let y = 0; y <= H - h + 0.01; y += 2) for (let x = 0; x <= B - b + 0.01; x += 2) {
                    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) probe[j * N + i] = bildG[Math.min(H - 1, Math.floor(y + (j + 0.5) / M * h)) * B + Math.min(B - 1, Math.floor(x + (i + 0.5) / N * b))];
                    normieren(probe);
                    let w = 0;
                    for (let i = 0; i < probe.length; i++) w += probe[i] * muster[i];
                    if (w > best.wert) best = { wert: w, mitte: achse ? (y + h / 2) / H : (x + b / 2) / B };
                }
            }
            if (best.wert < 0.77) return null;         // lieber die Mitte als falsch geraten
            const ab = Math.max(0, Math.min(1 - sichtbarTeil, best.mitte - sichtbarTeil / 2));
            return Math.round(ab / (1 - sichtbarTeil) * 100);
        }

        /** Fertiges Bild einer Ebene für andere, die sie als Textur benutzen. tex steht richtig herum: Zeile 0 ist oben. */
        function abbilden(d, breite, hoehe) {
            const b = Math.max(16, Math.min(1024, Math.ceil(d.groesse[0]))), h = Math.max(16, Math.min(1024, Math.ceil(d.groesse[1])));
            let z = d.abbild;
            if (!z || z.b !== b || z.h !== h) {
                if (z) { gl.deleteTexture(z.tex); gl.deleteFramebuffer(z.puffer); }
                z = d.abbild = { tex: gl.createTexture(), puffer: gl.createFramebuffer(), b, h, u: 1, v: 1 };
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, z.tex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, b, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                einfach();
                gl.bindFramebuffer(gl.FRAMEBUFFER, z.puffer);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, z.tex, 0);
                gl.bindFramebuffer(gl.FRAMEBUFFER, ausgabe);
            }
            if (d.gruppe && !d.eigen) schirmKopieren(breite, hoehe);
            bildZeichnen(d, breite, hoehe, z);
        }

        function bildZeichnen(d, breite, hoehe, ziel = null) {
            const { t0, m } = d, stufen = d.kurz && !ziel && (d.teil || 1) === 1 ? d.kurz : d.stufen, letzte = stufen.length - 1, kopie = d.kopie && stufen === d.stufen;
            let t = t0.bilder[0], aus = null, dreh = null;
            if (t0.gif) {
                const g = t0.gif, jetzt = uhr % g.dauer, folge = folgen.get(d.o);
                const f = (folge ? g.bilder[folge.nr] : g.bilder.find(x => jetzt < x.bis)) || g.bilder[0];
                t = t0.bilder[f.bild] || t;
                aus = [f.x / t0.tb, f.y / t0.th, f.bx / t0.tb, f.hy / t0.th];
                dreh = [f.by / t0.th, f.hx / t0.tb];
            }
            let quelle = t.tex, platz = 0;
            const fbo = {}, anteil = (ziel ? [ziel.b / breite, ziel.h / hoehe] : d.anteil).map(x => x * (d.teil || 1));
            gl.bindVertexArray(eckVao);
            stufen.forEach((s, nr) => {
                const p = s.prog, dicht = d.felder && !ziel && nr >= letzte - 1;
                let z = null, schere = false;
                if (nr < letzte) {
                    const teil = s.teiler || 1;
                    z = zwischenbild(s.ziel ? `f${s.ziel}` : platz, anteil[0] * breite / teil, anteil[1] * hoehe / teil);       // so groß, wie man es sieht
                    gl.disable(gl.BLEND);
                    if (kopie && nr === letzte - 1 && !ziel && !s.ziel) {
                        const feld = sichtbaresFeld(m, z);
                        if (feld) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...feld); schere = true; }
                        if (d.felder) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
                    }
                } else if (ziel) {
                    gl.bindFramebuffer(gl.FRAMEBUFFER, ziel.puffer);
                    gl.viewport(0, 0, ziel.b, ziel.h);
                    gl.disable(gl.BLEND);
                } else if (nr) {
                    gl.bindFramebuffer(gl.FRAMEBUFFER, ausgabe);
                    gl.viewport(0, 0, breite, hoehe);
                    gl.enable(gl.BLEND);
                }
                gl.useProgram(p.p);
                // Werte bleiben im Programm gespeichert. Neu setzen nur nach einer Änderung oder wenn ein anderes Bild es benutzt hat.
                if (p.besitzer !== s || s.stand !== stand || s.version !== d.version) {
                    p.besitzer = s;
                    s.stand = stand;
                    s.version = d.version;
                    gl.uniform1i(p.ort('t0'), 0);
                    gl.uniform4fv(p.ort('bildAus'), [0, 0, t.u, t.v]);
                    gl.uniform2fv(p.ort('bildDreh'), [0, 0]);
                    gl.uniform4fv(p.ort('toenung'), d.toenung);
                    gl.uniform2fv(p.ort('masse'), d.groesse);
                    if (s.fremd) gl.uniform2fv(p.ort('masse_'), d.groesse);
                    gl.uniform1f(p.ort('seiten'), d.groesse[0] / d.groesse[1]);
                    s.masken.forEach((x, i) => {
                        gl.uniform1i(p.ort(x.name), i + 1);
                        if (x.mass) gl.uniform2f(p.ort(x.mass), x.t.bilder[0].u, x.t.bilder[0].v);
                        if (p.ort(`${x.name}g`)) gl.uniform2f(p.ort(`${x.name}g`), x.t.b, x.t.h);
                    });
                    for (const u of s.uniformen) if (!u.live) setzen(p, u, u.jetzt);
                }
                // Eine Gruppe liest in der ersten Stufe den Bildschirm dort, wo sie liegt – das Zwischenbild selbst füllt sie ganz aus.
                gl.uniformMatrix3fv(p.ort('lage'), false, z || ziel ? GESPIEGELT : m);
                if (raum) gl.uniform3fv(p.ort('tief'), z || ziel || !d.tief ? FLACH : d.tief);
                if (d.gruppe && !nr) gl.uniformMatrix3fv(p.ort('lageBild'), false, m);
                if (aus && !nr) { gl.uniform4fv(p.ort('bildAus'), aus); gl.uniform2fv(p.ort('bildDreh'), dreh); }
                for (const u of s.uniformen) if (u.live) setzen(p, u, u.wert(d));
                gl.uniform1f(p.ort('zeit'), uhr);
                s.masken.forEach((x, i) => {
                    const b = x.bild ? (x.bild === 'previous' ? { tex: quelle } : fbo[x.bild]) : x.t.bilder[0];
                    gl.activeTexture(gl.TEXTURE1 + i);
                    gl.bindTexture(gl.TEXTURE_2D, b?.tex || null);
                    if (x.aufl && p.ort(x.aufl)) { const [w, h] = x.bild ? [d.groesse[0] / (b?.teil || 1), d.groesse[1] / (b?.teil || 1)] : [x.t.b, x.t.h]; gl.uniform4f(p.ort(x.aufl), w / (b?.u || 1), h / (b?.v || 1), w, h); }
                });
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, quelle);
                if (raum && (z || ziel)) gl.disable(gl.DEPTH_TEST); else if (raum?.perspektive && ausgabe && !d.gruppe) { if (d.tiefePruefen === false) gl.disable(gl.DEPTH_TEST); else gl.enable(gl.DEPTH_TEST); }
                if (!z && !ziel) {
                    if (d.misch === 'mal') gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
                    else if (d.misch === 'schirm') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
                    else mischen(d.additiv);
                }
                if (d.figur && !z && !ziel) {
                    gl.uniform2fv(p.ort('figurMass'), d.groesse);
                    gl.uniform3fv(p.ort('knochen'), d.figur.werte);
                    gl.bindVertexArray(d.figur.vao);
                    gl.drawElements(gl.TRIANGLES, d.figur.ecken, gl.UNSIGNED_SHORT, 0);
                    gl.bindVertexArray(eckVao);
                } else if (dicht && (nr === letzte || kopie)) {
                    gl.bindVertexArray(d.felder.vao);
                    gl.drawArrays(gl.TRIANGLES, 0, d.felder.zahl);
                    gl.bindVertexArray(eckVao);
                } else gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
                if (schere) gl.disable(gl.SCISSOR_TEST);
                if (z && s.ziel) fbo[s.ziel] = { tex: z.tex, teil: s.teiler }; else if (z) { quelle = z.tex; platz ^= 1; }
            });
            if (ziel) { gl.bindFramebuffer(gl.FRAMEBUFFER, ausgabe); gl.viewport(0, 0, breite, hoehe); gl.enable(gl.BLEND); }
        }
        function setzen(p, u, w) {
            const ort = p.ort(u.name);
            if (!ort) return;
            if (!u.art) gl[`uniform${u.n}fv`](ort, w); else if (u.mat) gl[`uniform${u.art}`](ort, false, w); else gl[`uniform${u.art}`](ort, w);
        }

        // -------------------------------------------------- Anschluss an die Brücke

        window.wallpaperPropertyListener = {
            applyUserProperties(p) {
                const anders = Object.keys(p).filter(k => einstellungen[k] !== p[k]?.value);
                for (const [k, v] of Object.entries(p)) einstellungen[k] = v?.value;
                stand++;
                if (anders.length) laufzeit?.regler(anders);
                for (const d of dinge) if (d.text) { if (d.text.eigeneFarbe || Boolean(wert(d.o.opaquebackground))) d.text.zuletzt = null; textMalen(d.text); }
                toeneSteuern();
                for (const d of dinge) if (paket && 'schalter' in d && d.schalter !== effektSchalter(d.o)) { d.schalter = effektSchalter(d.o); umbauen(d); }
            },
            applyGeneralProperties(p) { if (p.fps > 0) wunschFps = p.fps; laufzeit?.allgemein({ language: p.language }); if (p.language && p.language !== sprache) { sprache = p.language; textBlick = -Infinity; } }
        };
        window.addEventListener('mousemove', e => { maus.zx = e.clientX / innerWidth - 0.5; maus.zy = e.clientY / innerHeight - 0.5; mausNeu = { clientX: e.clientX, clientY: e.clientY }; });
        for (const [typ, art] of [['mousedown', 'down'], ['mouseup', 'up'], ['click', 'click']]) window.addEventListener(typ, e => { if (laufzeit) mausMelden(art, e); });
        window.addEventListener('resize', () => laufzeit?.groesse());
        leinwand.addEventListener('webglcontextlost', e => e.preventDefault());

        // -------------------------------------------------- Rezept für die Android-App (Huelle: SzenenBild.cs)

        /** Alles, was zum Zeichnen nötig ist, fertig ausgerechnet: Ebenen, Shader, Werte und Pixel. Die App zeichnet die Szene danach
         *  selbst, ohne Browser. Was sie noch nicht kann, steht in `grund`, dann läuft sie weiter hier.
         *  → { grund } oder { rezept, pixel: [Uint8Array je Textur, RGBA] } */
        const REZEPT = 4;
        async function rezept(knapp = false) {
            // Skripte und Regler können jede Ebene jederzeit zeigen: dann alle mitgeben, das Rezept gilt für jede Stellung der Regler.
            // Die App rechnet Änderungen selbst (Szenen_nativ.js). knapp: nur, was man jetzt sieht, für Szenen, die sonst zu groß wären.
            // Holt ein Skript Bilder, die in keiner Ebene der Szene stehen, kommen später noch andere: Die alle mitzugeben wäre zu viel.
            const nachgeladen = () => { const da = new Set(JSON.parse(skriptText).map(o => o?.image)); return objekte.some(o => o?.id < 0 && typeof o.image === 'string' && !da.has(o.image) && !/^models\/util\//.test(o.image)); };
            const steuert = Boolean(laufzeit?.steuert), mitSkript = !knapp && !raum, kannSein = d => (d.partikel || d.stufen) && !d.kaputt;
            const teile = mitSkript ? dinge.filter(kannSein) : [...dinge.filter(d => d.da), ...rechnung._quellen], stufenAlle = teile.flatMap(d => d.stufen || []);
            const grund = raum ? '3D' : steuert && /BoneTransform|LocalBone|BonePhysics|getAttachment(Origin|Angles|Matrix)/.test(skriptText) ? 'Knochen durch Skripte' : steuert && filme.length && /getVideoTexture/.test(skriptText) ? 'Video durch Skripte' : steuert && nachgeladen() ? 'Neue Bilder durch Skripte'
                : teile.some(d => d.text?.skript) ? 'Uhr' : stufenAlle.some(s => s.uniformen.some(u => u.live && !u.ein)) ? 'Unbekannter Wert' : '';
            if (grund) return { grund };
            const texte = [], texturenListe = [], nummern = new Map();
            const text = s => { let i = texte.indexOf(s); if (i < 0) i = texte.push(s) - 1; return i; };
            const tex = x => { if (!x?.tex) return -1; if (!nummern.has(x.tex)) { nummern.set(x.tex, texturenListe.length); texturenListe.push(x.tex); } return nummern.get(x.tex); };
            const zahlen = w => Array.from(w, Number);
            const daten = [], dazu = async w => { daten.push(w); return daten.length - 1; };
            /** Woher ein Bild kommt: feste Textur, das fertige Bild einer anderen Ebene oder das Cover vom laufenden Lied */
            const benutzt = d => gefragt.has(d.o.id) && abgebildet(d);
            const herkunft = t => {
                if (t.cover >= 0) return { tex: tex(t.ersatz.bilder[0]), cover: t.cover + 1 };
                const q = t.ebene?.();
                return q && benutzt(q) ? { tex: -1, ebene: dinge.indexOf(q) + 1 } : { tex: tex(t.bilder[0]) };
            };
            /** Welcher Wert der Szene steckt in welchem Wert der Shader? Ausprobieren statt nachbauen: einen Wert verstellen und sehen, was sich ändert.
             *  quellen: Uniform → je Zahl [Effekt, Durchgang, Name, Stelle] oder 0. → [[Effekt, Durchgang, Name, jetziger Wert]], die umgerechnet ankommen: Ändert ein Skript sie, geht es nativ nicht. */
            const quellen = new Map();
            const zuordnen = (o, liste) => {
                const lesen = () => liste.map(u => u.teil || u.live && !u.angaben ? null : zahlen(u.ein ? u.angaben() : u.wert())), vorher = lesen(), krumm = [];
                (o.effects || []).forEach((e, ei) => (e?.passes || []).forEach((p, pi) => {
                    const c = p?.constantshadervalues;
                    for (const k of Object.keys(c || {})) {
                        const alt = c[k], jetzt = wert(alt), l = typeof jetzt === 'number' ? [jetzt] : Array.isArray(jetzt) ? jetzt : typeof jetzt === 'string' ? zahlenAus(jetzt) : [], schalter = typeof jetzt === 'boolean';
                        if (!schalter && (!l.length || l.length > 4 || !l.every(Number.isFinite))) continue;
                        const probe = l.length > 1 ? [1001.125, 1002.25, 1003.5, 1004.75].slice(0, l.length) : [1001.125];
                        let neu, aus = vorher;
                        try { c[k] = schalter ? true : l.length > 1 ? probe : probe[0]; neu = lesen(); if (schalter) { c[k] = false; aus = lesen(); } } finally { c[k] = alt; }
                        let schief = false;
                        liste.forEach((u, i) => neu[i]?.forEach((x, n) => {
                            if (x === aus[i][n] || Number.isNaN(x) && Number.isNaN(aus[i][n])) return;
                            const j = schalter ? (x === 1 && aus[i][n] === 0 ? 0 : -1) : probe.findIndex(y => Math.abs(y - x) < 1e-3);
                            if (j < 0) { schief = true; return; }
                            if (!quellen.has(u)) quellen.set(u, vorher[i].map(() => 0));
                            quellen.get(u)[n] = [ei, pi, k, j];
                        }));
                        if (schief) krumm.push([ei, pi, k, schalter ? [Number(jetzt)] : l]);
                    }
                }));
                // Werte aus dem Material hängen direkt an einem Regler, nicht an der Ebene
                lauscht = new Set();
                lesen();
                const namen = [...lauscht].filter(n => Object.hasOwn(einstellungen, n));
                lauscht = null;
                for (const n of namen) {
                    const alt = einstellungen[n], l = typeof alt === 'number' ? [alt] : typeof alt === 'string' ? zahlenAus(alt) : [], schalter = typeof alt === 'boolean';
                    if (!schalter && (!l.length || l.length > 4 || !l.every(Number.isFinite))) { starr.add(n); continue; }
                    const probe = l.length > 1 ? [1001.125, 1002.25, 1003.5, 1004.75].slice(0, l.length) : [1001.125];
                    let neu, aus = vorher;
                    try { einstellungen[n] = schalter ? true : l.length > 1 ? probe.join(' ') : probe[0]; neu = lesen(); if (schalter) { einstellungen[n] = false; aus = lesen(); } } finally { einstellungen[n] = alt; }
                    liste.forEach((u, i) => neu[i]?.forEach((x, k) => {
                        if (x === aus[i][k] || Number.isNaN(x) && Number.isNaN(aus[i][k]) || quellen.get(u)?.[k]) return;
                        const j = schalter ? (x === 1 && aus[i][k] === 0 ? 0 : -1) : probe.findIndex(y => Math.abs(y - x) < 1e-3);
                        if (j < 0) { if (!krumm.length) starr.add(n); return; }
                        if (!quellen.has(u)) quellen.set(u, vorher[i].map(() => 0));
                        quellen.get(u)[k] = [-1, 0, n, j];
                        reglerDirekt.add(n);
                    }));
                }
                return krumm;
            };
            const reglerDirekt = new Set();
            const werte = (liste, L = null) => liste.map(u => ({ name: u.name, n: u.n, mat: Boolean(u.mat), ganz: Boolean(u.art) && !u.mat && u.art.includes('i'),
                ...(u.teil ? u.lage ? { ein: 'lage', w: [] } : { w: zahlen(u.teil(L)) } : u.ein ? { ein: u.ein, teiler: u.teiler || 1, w: u.angaben ? zahlen(u.angaben()) : [] } : { w: zahlen(L ? u.wert(L.d) : mitSkript ? u.wert() : u.jetzt) }), ...(quellen.has(u) && { q: quellen.get(u) }) }));
            /** Ein Teilchen-System samt Kindern: seine Zahlen, nicht die Teilchen selbst */
            const teilchen = p => {
                const k = p.werte(), v = p.v, o = p.o, br = p.brechung, nb = p.nebel, lang = p.spur && [zahl(p.spur.length, 0.05), zahl(p.spur.minlength, 0), zahl(p.spur.maxlength, 10)];
                const start = (v.initializer || []).filter(Boolean).map(i => {
                    const art = i.name, aus = (a, b, hoch = 1) => ({ art, a, b, hoch });
                    if (art === 'lifetimerandom') return aus([zahl(i.min, 1)], [zahl(i.max, 1)]);
                    if (art === 'sizerandom') return aus([zahl(i.min, 0)], [zahl(i.max, 20)], zahl(i.exponent, 1));
                    if (art === 'velocityrandom') return aus(vektor(i.min ?? '-32 -32 0', [0, 0, 0]), vektor(i.max ?? '32 32 0', [0, 0, 0]));
                    if (art === 'colorrandom') return aus(vektor(i.min, [0, 0, 0]), vektor(i.max, [255, 255, 255]));
                    if (art === 'alpharandom') return aus([zahl(i.min, 0.05)], [zahl(i.max, 1)]);
                    if (art === 'rotationrandom') return aus(vektor(i.min, [0, 0, 0]), vektor(i.max, [0, 0, TAU]), zahl(i.exponent, 1));
                    if (art === 'angularvelocityrandom') return aus(vektor(i.min, [0, 0, -5]), vektor(i.max, [0, 0, 5]), zahl(i.exponent, 1));
                    if (art === 'turbulentvelocityrandom') return aus([zahl(i.speedmin, 100)], [zahl(i.speedmax, 250)], Math.min(1, zahl(i.scale, 1)));
                    return null;
                }).filter(Boolean);
                const alleE = mitSkript && !k.emitter.length ? (v.emitter || []).filter(Boolean).map(e => ({ e, stoss: 0, dauer: zahl(e.duration, 1), rate: 0 })) : k.emitter;
                const emitter = alleE.map(({ e, stoss, dauer, rate }) => ({ stoss, dauer, rate, kasten: e.name === 'boxrandom', ort: vektor(e.origin, [0, 0, 0]), mass: vektor(e.distancemax, [0, 0, 0]), richtung: vektor(e.directions, [1, 1, 0]), seite: vektor(e.sign, [0, 0, 0]),
                    weite: [zahl(e.distancemin, 0), zahl(e.distancemax, 0)], tempo: [zahl(e.speedmin, 0), zahl(e.speedmax, 0)] }));
                const farbe = [o.instanceoverride?.colorn, p.regler].filter(Boolean).map(f => vektor(f, [1, 1, 1])).reduce((a, b) => a.map((x, i) => x * b[i]), [1, 1, 1]);
                const e = p.eigen, frag = nb ? NEBEL_F : br ? BRECHUNG_F : PARTIKEL_F, L = e && p.eigenLage(VOLLBILD, false, lang);
                return {
                    start, emitter, farbe, tempo: p.faktor('speed'), leben: p.faktor('lifetime'), groesse: p.faktor('size'), alpha: p.faktor('alpha'),
                    hoechstens: k.hoechstens, grenzeAlle: PARTIKEL_MAX, schwer: k.schwer, bremse: k.bremse, wirbel: k.wirbel || [], blende: k.blende || [], schwingAlpha: k.alpha, schwingGroesse: k.groesse, schwingOrt: k.ort,
                    treiben: k.treiben, gr: k.gr || [], al: k.al || [], fa: k.fa || [],
                    welt: p.welt, zufallsbild: p.zufallsbild, folgeTempo: p.folgeTempo, spur: lang || [], schweif: p.schweif ? [p.schweif.n, p.schweif.dauer, Number(Boolean(p.tex.eigen))] : [], additiv: p.additiv, vorlauf: p.ereignis ? 0 : Math.min(120, zahl(v.starttime, 0)),
                    ...(mitSkript && { roh: { hoechstens: zahl(v.maxcount, 100), leben: (l => (zahl(l?.min, 1) + zahl(l?.max, 1)) / 2)((v.initializer || []).find(i => i?.name === 'lifetimerandom')), farbe: p.regler ? vektor(p.regler, [1, 1, 1]) : [1, 1, 1],
                        emitter: (v.emitter || []).filter(Boolean).map(e => [zahl(e.instantaneous, 0), zahl(e.rate, 5)]) } }),
                    ereignis: p.ereignis || '', versatz: p.versatz, mass: p.mass, grenze: p.grenze, chance: p.chance,
                    v: text(e ? e.prog.quellen[0] : PARTIKEL_V), f: text(e ? e.prog.quellen[1] : frag), tex: tex(p.tex.bilder[0]), feld: p.feld(), art: e ? 'eigen' : nb ? 'nebel' : br ? 'brechung' : '',
                    optik: br ? [tex(br.normal.bilder[0]), zahl(br.staerke, 0.05), zahl(br.hell, 1)] : nb ? [0, 0, zahl(nb.hell, 1)] : [],
                    eigen: e ? { masken: e.texturen.map(x => ({ name: x.name, tex: tex((x.t || p.tex).bilder[0]) })), werte: werte(e.uniformen, L) } : null, bild: [p.tex.b, p.tex.h],
                    kinder: p.kinder.map(teilchen)
                };
            };
            /** Knochen-Figur: Netz und Bewegungen als rohe Zahlen, weil es viele sind */
            const figur = async d => {
                const g = d.figur, f = g.f;
                const ebenen = (d.o.animationlayers || []).map(a => [a, a && g.ebene(a)]).filter(([a, e]) => e?.film && sichtbar(a.visible));
                const filme = mitSkript ? f.filme : [...new Set(ebenen.map(([, e]) => e.film))], aus = [];
                for (const x of filme) { const spuren = []; for (const y of x.daten) spuren.push(y ? await dazu(y) : -1); aus.push({ id: x.id, modus: x.modus, fps: x.fps, bilder: x.bilder, spuren }); }
                return {
                    ort: await dazu(f.ort), uv: await dazu(f.uv), knochen: await dazu(f.knochen), gewicht: await dazu(f.gewicht), ecken: await dazu(f.ecken), filme: aus,
                    gerippe: f.gerippe.map(k => ({ eltern: k.eltern, ruhe: zahlen(k.ruhe), feder: k.feder && { ...k.feder, kraft: Math.min(1e9, k.feder.kraft) } })),
                    ebenen: mitSkript ? [] : ebenen.map(([a, e]) => ({ film: filme.indexOf(e.film), frame: e.frame, menge: zahl(a.blend, 1), tempo: zahl(a.rate, 1), dazu: wert(a.additive) === true }))
                };
            };
            /** Hängt es an einem Knochen? Dann die Kette in Stücken: feste Matrizen, dazwischen Knochen. */
            const verborgen = new Set();        // Figuren, die man nicht sieht, an denen aber etwas hängt
            const haengt = d => {
                const teile = [];
                let m = [1, 0, 0, 0, 1, 0, 0, 0, 1];
                for (const o of d.kette) {
                    const g = o.attachment != null && figuren.get(nachId.get(o.parent)), h = g?.f?.halter?.get(String(o.attachment)), nr = h && dinge.findIndex(x => x.o === g.o) + 1;
                    if (!nr && g?.halt?.(o.attachment)) m = mal(m, g.halt(o.attachment));       // Figur ohne eigene Ebene: bleibt so stehen
                    if (nr && g.welt?.[h.knochen]) { if (!dinge[nr - 1].da) verborgen.add(dinge[nr - 1]); teile.push({ m: zahlen(m) }, { figur: nr, knochen: h.knochen }); m = h.m; }
                    m = mal(m, lokal(o));
                }
                return teile.length ? [...teile, { m: zahlen(m) }] : [];
            };
            const stufe = s => ({
                v: text(s.prog.quellen[0]), f: text(s.prog.quellen[1]), teiler: s.teiler || 1, ziel: s.ziel || '', fremd: Boolean(s.fremd),
                masken: s.masken.map(m => ({ name: m.name, mass: m.mass, aufl: m.aufl || '', bild: m.bild || '', ...(m.bild ? { tex: -1 } : herkunft(m.t)), u: m.t.bilder[0].u, v: m.t.bilder[0].v, b: m.t.b, h: m.t.h })),
                werte: werte(s.uniformen)
            });
            /** Lassen sich Effekte an- und ausschalten, braucht die Ebene je Stellung andere Shader. Skripte: alle Stellungen von bis zu drei Schaltern.
             *  Regler: ebenso, bei mehr nur jeder einzeln umgelegt. Fehlt eine Stellung, holt sich die App ein neues Rezept. */
            let uebrig = 40;
            const varianten = async d => {
                const o = d.o, roh = original[objektNr(o) - 1], jetzt = effektSchalter(o), aus = [];
                const hat = (w, was) => Boolean(w && typeof w === 'object' && (was(w) || hat(w.value, was))), finden = was => (roh?.effects || []).flatMap((e, i) => hat(e?.visible, was) && o.effects?.[i] ? [i] : []);
                const vomSkript = steuert ? finden(w => typeof w.script === 'string' || w.animation) : [], vomRegler = finden(w => w.user != null).filter(i => !vomSkript.includes(i));
                if (vomSkript.length > 3) throw new Error('Viele Effekte durch Skripte');
                const alle = [...vomSkript, ...vomRegler], stellungen = new Set(), an = i => jetzt[i] === '1';
                if (!alle.length) return [];
                const stellung = f => alle.map(i => Number(f(i))).join('');
                if (alle.length <= 3) for (let n = 0; n < 1 << alle.length; n++) stellungen.add(stellung(i => n >> alle.indexOf(i) & 1));
                else for (let n = 0; n < 1 << vomSkript.length; n++) for (const um of [-1, ...vomRegler]) stellungen.add(stellung(i => vomSkript.includes(i) ? n >> vomSkript.indexOf(i) & 1 : an(i) !== (i === um)));
                const vorher = alle.map(i => o.effects[i].visible);
                try {
                    for (const x of stellungen) {
                        if (!vomSkript.length && uebrig <= 0) break;
                        alle.forEach((i, k) => { o.effects[i].visible = x[k] === '1'; });
                        if (effektSchalter(o) === jetzt) continue;
                        if (!vomSkript.length) uebrig--;
                        const neu = await stufenFertig({ o, kette: d.kette, ...await (d.text ? textBauen(o) : typeof o.image === 'string' ? bildBauen(o) : formBauen(o)) });
                        aus.push(neu?.stufen ? await ding({ ...neu, figur: d.figur, groesse: d.groesse, toenung: d.toenung }, true) : { schalter: effektSchalter(o), stufen: [] });
                    }
                } finally { alle.forEach((i, k) => { o.effects[i].visible = vorher[k]; }); }
                return aus;
            };
            const original = JSON.parse(skriptText);
            const alleVon = async liste => { const aus = []; for (const d of liste) aus.push(await ding(d)); return aus; };
            const ding = async (d, alsVariante = false) => {
                const nr = dinge.indexOf(d) + 1, o = d.o, extra = mitSkript && { onr: objektNr(o), da: Boolean(d.da), vorlage: String(o.image || o.particle || (o.text != null ? 'text' : '')) };
                if (d.partikel) return { nr, ...extra, haengt: [], lokal: zahlen(ketteRechnen(d.kette)), tiefe: vektor(o.parallaxDepth, [1, 1]), groesse: [1, 1], versatz: [0, 0], toenung: [1, 1, 1, 1], teilchen: teilchen(d.partikel), felder: [], bilder: [], gif: null, stufen: [], kinder: [] };
                const kurz = d.kurz && (d.teil || 1) === 1 && !benutzt(d), g = d.t0.gif, stufen = kurz ? d.kurz : d.stufen;
                const groesse = d.groesse || (d.text ? [d.t0.b, d.t0.h] : vektor(o.size, d.mass || [d.t0.b, d.t0.h]));
                if (mitSkript) {
                    Object.assign(extra, { krumm: zuordnen(o, stufen.flatMap(s => s.uniformen)), schalter: effektSchalter(o), halb: Boolean(d.halb), still: Boolean(d.still) });
                    if (!alsVariante) extra.varianten = await varianten(d);
                }
                return {
                    ...extra,
                    nr, last: d.last || 0, teil: d.teil || 1, haengt: mitSkript ? [] : haengt(d), benutzt: benutzt(d), figur: d.figur && !alsVariante ? await figur(d) : null,
                    lokal: zahlen(d.lokal || ketteRechnen(d.kette)), tiefe: zahlen(d.tiefe || vektor(o.parallaxDepth, [1, 1])), groesse: zahlen(groesse), versatz: d.text?.versatz || ausrichtung(d.o, ...groesse), toenung: zahlen(d.toenung || [1, 1, 1, 1]), voll: Boolean(d.ganz) || /fullscreenlayer/.test(d.o.image || ''),
                    gruppe: Boolean(d.gruppe), eigen: Boolean(d.eigen), misch: d.misch || '', additiv: Boolean(d.additiv), kopie: Boolean(d.kopie) && !kurz, felder: d.felder ? d.felder.ecken : [], ruhig: Boolean(d.ruhig),
                    bilder: d.gruppe ? [] : d.t0.lebt ? [{ ...herkunft(d.t0), u: d.t0.bilder[0].u, v: d.t0.bilder[0].v }] : d.t0.bilder.map(b => ({ tex: tex(b), u: b.u, v: b.v })),
                    gif: g ? { dauer: g.dauer, bilder: g.bilder.map(f => ({ bis: f.bis, bild: f.bild, aus: [f.x / d.t0.tb, f.y / d.t0.th, f.bx / d.t0.tb, f.hy / d.t0.th], dreh: [f.by / d.t0.th, f.hx / d.t0.tb] })) } : null,
                    stufen: stufen.map(stufe), kinder: mitSkript ? [] : await alleVon((d.kinder || []).filter(zeigen))
                };
            };
            const zeigen = d => d.partikel || d.stufen && !(d.gruppe && !d.eigen && !benutzt(d) && d.o.effects?.every(wirkungslos));
            const auge = objekte.find(o => o?.camera && sichtbar(o.visible)), g = szene.general || {};
            if (mitSkript) cancelAnimationFrame(laeuft);
            const aus = {
                fassung: REZEPT, mitSkript, steuert, gross, mitte, auge: auge ? [...vektor(auge.origin, [0, 0]), Math.max(0.05, zahl(auge.zoom, 1))] : [0, 0, 1], farbe: rechnung._farbe, par: rechnung._par, still: rechnung._dinge.slice(0, rechnung._still).filter(zeigen).length,
                ganz: einstellungen._astrie_anpassen === 'ganz', lage: Math.max(0, Math.min(100, zahl(einstellungen._astrie_lage, 50))) / 50 - 1, leuchten: rechnung._leuchtet ? [zahl(g.bloomthreshold, 0.65), zahl(g.bloomstrength, 2)] : null,
                dinge: await alleVon(mitSkript ? teile : rechnung._dinge.filter(zeigen)), quellen: mitSkript ? [] : await alleVon(rechnung._quellen), texte
            };
            if (mitSkript) {
                laeuft = requestAnimationFrame(bild);
                const info = d => ({ mass: d.mass || (d.t0 && !d.text ? [d.t0.b, d.t0.h] : null), gif: (g => g && { dauer: g.dauer, bis: g.bilder.map(b => b.bis) })(d.t0?.gif), gruppe: Boolean(d.gruppe && !d.eigen), text: d.text ? geeicht.get(d.o) || null : null, partikel: Boolean(d.partikel) });
                const infosAus = {}, vorlagen = {}, figurenAus = {}, halter = {};
                for (const d of teile) { infosAus[objektNr(d.o)] = info(d); if (d.o.image && !d.gruppe) vorlagen[d.o.image] ||= info(d); }
                for (const g of figuren.values()) figurenAus[objektNr(g.o)] = g.f.filme.map(x => ({ id: x.id, fps: x.fps, bilder: x.bilder, modus: x.modus, ereignisse: x.ereignisse || [] }));
                for (const o of objekte) {
                    const e = o?.attachment != null && nachId.get(o.parent), h = e && figuren.get(e)?.f?.halter?.get(String(o.attachment));
                    if (h) halter[objektNr(o)] = { figur: objektNr(e), knochen: h.knochen, m: zahlen(h.m), jetzt: zahlen(figuren.get(e).halt(o.attachment) || h.m) };
                }
                if (/\.font\s*=/.test(skriptText) && paket) for (const [n, b] of paket) if (/\.(ttf|otf)$/i.test(n) && !schriftBytes.has(n)) schriftBytes.set(n, b.slice());
                aus.schriften = {};
                for (const [n, b] of schriftBytes) aus.schriften[n] = await dazu(b);
                // Töne: nur die Dateien, wann sie laufen, sagt Szenen_nativ.js
                aus.toene = {};
                let laut = 0;
                for (const [n, b] of tonBytes) if ((laut += b.size) < 4e7) aus.toene[n] = await dazu(new Uint8Array(await b.arrayBuffer()));
                const rest = { reglerDirekt: [...reglerDirekt], starr: [...starr], allgemein: JSON.parse(allgemeinText), einstellungen, sprache, ablage: window.astrieAblage || '', gross, mitte, pixelMass, infos: infosAus, vorlagen, figuren: figurenAus, halter };
                aus.halter = halter;
                aus.skript = await dazu(new TextEncoder().encode(`{"objekte":${skriptText},${JSON.stringify(rest).slice(1)}`));
            }
            aus.knochen = [];
            for (const d of verborgen) aus.knochen.push({ nr: dinge.indexOf(d) + 1, figur: await figur({ o: d.o, figur: figuren.get(d.o) }) });
            // Pixel zurückholen, eine Textur nach der anderen. Über einen Shader, weil gepackte Texturen (PC) kein Ziel sein können.
            const pixel = [], angaben = [], puffer = gl.createFramebuffer();
            const LESEN = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D t0;
uniform int art;
out vec4 farbe;
void main() { ivec2 g = textureSize(t0, 0); farbe = art == 0 ? vec4(g.x & 255, g.x >> 8, g.y & 255, g.y >> 8) / 255.0 : texelFetch(t0, ivec2(gl_FragCoord.xy), 0); }`;
            const p = programm(ECKEN, LESEN);
            await programmFertig(p);
            let seit = performance.now(), gesamt = 0;
            for (const q of texturenListe) {
                const film = filme.find(f => f.tex === q);
                if (film) { angaben.push({ b: film.v.videoWidth, h: film.v.videoHeight, film: await dazu(new Uint8Array(await film.blob.arrayBuffer())) }); continue; }
                const lesen = (art, b, h) => {
                    const z = gl.createTexture(), px = new Uint8Array(b * h * 4);
                    gl.activeTexture(gl.TEXTURE0);
                    gl.bindTexture(gl.TEXTURE_2D, z);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, b, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                    einfach();
                    gl.bindFramebuffer(gl.FRAMEBUFFER, puffer);
                    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, z, 0);
                    gl.viewport(0, 0, b, h);
                    gl.disable(gl.BLEND);
                    gl.useProgram(p.p);
                    gl.uniformMatrix3fv(p.ort('lage'), false, [2, 0, 0, 0, 2, 0, 0, 0, 1]);
                    gl.uniform1i(p.ort('t0'), 0);
                    gl.uniform1i(p.ort('art'), art);
                    gl.bindTexture(gl.TEXTURE_2D, q);
                    gl.bindVertexArray(eckVao);
                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
                    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
                    gl.readPixels(0, 0, b, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
                    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                    gl.deleteTexture(z);
                    return px;
                };
                const m = lesen(0, 1, 1), b = m[0] | m[1] << 8, h = m[2] | m[3] << 8;
                if ((gesamt += b * h * 4) > 4e8) { gl.deleteFramebuffer(puffer); stand++; throw new Error('Zu viele Bilder'); }
                gl.bindTexture(gl.TEXTURE_2D, q);
                const min = gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER);
                angaben.push({ b, h, pixelig: min === gl.NEAREST, mips: min === gl.LINEAR_MIPMAP_LINEAR, kacheln: gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S) === gl.REPEAT });
                pixel.push(lesen(1, b, h));
                if (performance.now() - seit > 40) { await new Promise(ok => setTimeout(ok, 0)); seit = performance.now(); }      // das Wallpaper läuft dabei weiter
            }
            gl.deleteFramebuffer(puffer);
            stand++;
            // Danach rohe Zahlen und Videos, jeweils auf 4 Byte aufgefüllt
            for (const w of daten) { const b = new Uint8Array(w.buffer, w.byteOffset, w.byteLength), voll = new Uint8Array(Math.ceil(b.length / 4) * 4); voll.set(b); pixel.push(voll); }
            return { rezept: { ...aus, texturen: angaben, daten: daten.map(w => w.byteLength) }, pixel };
        }
        // Geht mittendrin etwas schief, muss die Szene hier weiterlaufen
        window.astrieRezept = async () => {
            const versuch = knapp => rezept(knapp).catch(fehler => { lauscht = null; cancelAnimationFrame(laeuft); laeuft = requestAnimationFrame(bild); return { grund: fehler.message }; });
            const r = await versuch(false);
            return r.grund && !raum && !laufzeit?.steuert && r.grund !== 'Uhr' ? versuch(true) : r;
        };

        return async function starten() {
            const name = window.astrieSzene.datei;
            const antwort = async pfad => new Uint8Array(await (await fetch(pfad)).arrayBuffer());
            if (window.astrieSzene.lose) {
                paket = new Map();
                for (const pfad of window.astrieSzene.lose) paket.set(pfad, await antwort(pfad.split('/').map(encodeURIComponent).join('/')));
            } else paket = paketLesen(await antwort(name));
            // Regler schon vor dem Bauen: Sie entscheiden, welche Effekte überhaupt in die Shader kommen.
            for (const [k, v] of Object.entries(window.astrieWerte || {})) einstellungen[k] = v?.value;
            skriptText = JSON.stringify(szeneLesen(paket).objects || []);
            const mitMusik = /"AUDIOPROCESSING"\s*:\s*[1-3]/.test(skriptText);
            await aufbauen();
            if (window.astrieSzene.suchen) {
                // Die Regler kommen erst gleich nach dem Start. Hat jemand den Ausschnitt schon selbst gestellt, sucht hier niemand.
                const n = await fetch(window.astrieSzene.suchen).then(a => a.blob()).then(ausschnittFinden).catch(() => null);
                if (n !== null) window.astrieAusschnitt = n;
            }
            const selbst = dinge.some(d => d.text?.skript?.art === 'titel');
            if (selbst || laufzeit?.hoert('mediaPropertiesChanged')) window.wallpaperRegisterMediaPropertiesListener(t => { lied = t || {}; textBlick = -Infinity; laufzeit?.medien('titel', t || {}); });
            if (laufzeit) for (const [ruf, art, name] of [['mediaStatusChanged', 'status', 'Status'], ['mediaThumbnailChanged', 'cover', 'Thumbnail'], ['mediaPlaybackChanged', 'wiedergabe', 'Playback'], ['mediaTimelineChanged', 'zeit', 'Timeline']])
                if (laufzeit.hoert(ruf) || art === 'cover' && coverGefragt) window[`wallpaperRegisterMedia${name}Listener`](w => { if (art === 'cover' && coverGefragt) coverSetzen(w); laufzeit.medien(art, w || {}); });
            if (!laufzeit && coverGefragt) window.wallpaperRegisterMediaThumbnailListener(coverSetzen);
            let spitze = 0;
            const neu = new Float32Array(32);
            if (mitMusik || tonGefragt || laufzeit?.willKlang()) window.wallpaperRegisterAudioListener(w => {
                laufzeit?.klang(w);
                let laut = 0;
                for (let k = 0; k < 2; k++) for (let i = 0; i < 16; i++) {
                    let s = 0;
                    for (let j = 0; j < 4; j++) s += w[k * 64 + i * 4 + j];
                    neu[k * 16 + i] = s / 4 * (1 + i * 0.25);         // Höhen sind in Musik von Natur aus viel leiser
                    laut = Math.max(laut, neu[k * 16 + i]);
                }
                // An die Lautstärke des Lieds anpassen: die lauteste Stelle der letzten Sekunden schlägt voll aus. Stille bleibt Stille.
                spitze = Math.max(laut, spitze * 0.994);
                const mal = spitze > 0.004 ? 1.15 / spitze : 0;
                for (let i = 0; i < 32; i++) { const z = neu[i] * mal; ton[i] += (z - ton[i]) * (z > ton[i] ? 0.65 : 0.22); if (ton[i] < 0.002) ton[i] = 0; }
                if (tonGefragt) for (let i = 0; i < 128; i++) { const z = Math.min(1.2, w[i] * (1 + (i & 63) / 16) * mal); spektrum[i] += (z - spektrum[i]) * (z > spektrum[i] ? 0.65 : 0.22); if (spektrum[i] < 0.002) spektrum[i] = 0; }
            });
            cancelAnimationFrame(laeuft);
            laeuft = requestAnimationFrame(bild);
            return { dinge: dinge.length, skripte: laufzeit?.anzahl || 0 };
        };
    }

    // ================================================================== Seite in AstrieOS

    const K = kern();
    const PAKETE = ['scene.pkg', 'gifscene.pkg'];

    const SzenenRenderer = {
        /** dateien: [{ pfad, blob }] eines Wallpapers (Pfade ab seinem Ordner) → { paket: Map, datei, lose } oder null */
        async lesen(dateien) {
            const pkg = dateien.find(d => PAKETE.includes(d.pfad.toLowerCase()));
            if (pkg) return { paket: K.paketLesen(new Uint8Array(await pkg.blob.arrayBuffer())), datei: pkg.pfad, lose: null };
            // Die Szene heißt meistens scene.json, sonst sagt es die project.json.
            let name = dateien.find(d => /^(gif)?scene\.json$/.test(d.pfad))?.pfad;
            if (!name) try { const n = K.json(new Uint8Array(await dateien.find(d => d.pfad === 'project.json').blob.arrayBuffer())).file; if (/^[^/]+\.json$/.test(n) && dateien.some(d => d.pfad === n)) name = n; } catch { /* keine Szene */ }
            if (!name) return null;
            const noetig = dateien.filter(d => /\.(json|tex|mdl|vert|frag|h|ttf|otf|woff2?|mp3|ogg|wav|flac|m4a)$/i.test(d.pfad));
            const paket = new Map();
            for (const d of noetig) paket.set(d.pfad, new Uint8Array(await d.blob.arrayBuffer()));
            return { paket, datei: '', lose: noetig.map(d => d.pfad) };
        },

        /** Was geht, was fehlt? geht = es lohnt sich, die Szene live zu zeigen. */
        pruefen(paket) {
            const szene = K.szeneLesen(paket);
            const fehlt = new Set();
            const { width, height } = szene.general?.orthogonalprojection || {};
            let bilder = 0, partikel = 0, wichtig = 0, texte = 0, toene = 0, figuren = 0, modelle = 0;
            const fremde = window.SzenenShader?.(), raum = window.SzenenRaum?.(), netze = new Map();
            const netzGeht = pfad => { if (!netze.has(pfad)) { let gut = false; try { const m = raum?.modellLesen(paket.get(pfad));
                        gut = Boolean(m);
                        // Modelle mit eigenem Shader sehen ohne ihn falsch aus.
                        for (const t of m?.teile || []) { const s = paket.has(t.material) && K.json(paket.get(t.material)).passes?.[0]?.shader; if (!s || /^(generic|foliage|genericimage|unlit)\d?$/.test(s)) continue;
                            try { const q = n => { const b = paket.get(`shaders/${n}`); return b ? new TextDecoder().decode(b) : null; }, p = K.json(paket.get(t.material)).passes[0]; fremde.modell(q(`${s}.vert`), q(`${s}.frag`), p.combos || {}, (p.textures || []).flatMap((x, i) => x ? [i] : []), q, m.hat, ''); } catch { gut = false; fehlt.add('Eigene 3D-Effekte'); } } } catch { /* geht nicht */ } netze.set(pfad, gut); } return netze.get(pfad); };
            const sicht = w => { while (w && typeof w === 'object') w = w.value; return w !== false; };
            const bekannt = new Map();
            /** Können wir diesen Effekt? Fremde werden probeweise übersetzt. */
            const kann = e => {
                if (K.EFFEKTE.includes(K.effektName(e?.file))) return true;
                const k = JSON.stringify([e?.file, (e?.passes || []).map(p => [p?.combos, (p?.textures || []).map(Boolean)])]);
                if (!bekannt.has(k)) { let gut = false; try { gut = Boolean(fremde?.effekt(e, paket, K.json)); } catch { /* geht nicht */ } bekannt.set(k, gut); }
                return bekannt.get(k);
            };
            for (const o of Array.isArray(szene.objects) ? szene.objects : []) {
                if (!o || typeof o !== 'object') continue;
                if (o.sound) toene++;
                if (o.particle) {
                    partikel++;
                    let mat = null;
                    try { mat = K.json(paket.get(K.json(paket.get(o.particle)).material)).passes[0]; } catch { /* fehlt im Paket: Das merkt der Renderer */ }
                    if (mat && !/^generic/.test(mat.shader || 'generic')) try { fremde.teilchenVon(mat, paket); } catch { fehlt.add('Eigene Partikel-Shader'); wichtig++; }
                }
                else if (o.image && /composelayer|projectlayer|fullscreenlayer/.test(o.image)) {
                    // Gruppen verändern das ganze Bild: Fehlt dort ein Effekt, fällt es auf.
                    if ((o.effects || []).some(e => !kann(e))) wichtig++;
                }
                else if (o.image) {
                    bilder++;
                    // Einfarbige Fläche über die ganze Szene, die erst ein Effekt zum Bild macht. Ohne ihn bliebe nur Weiß.
                    const [b, h] = String(o.size || '').split(' ').map(Number), modell = paket.has(o.image) ? K.json(paket.get(o.image)) : {};
                    // Shader, der weder bekannt ist noch im Paket liegt
                    const eigen = paket.has(modell.material) ? K.json(paket.get(modell.material)).passes?.[0]?.shader : null;
                    if (eigen && !/^(generic|solid|util|composelayer|projectlayer|fullscreenlayer)/.test(eigen) && !paket.has(`shaders/${eigen}.frag`)) { fehlt.add('Eigene Bild-Shader'); wichtig++; }
                    if (modell.solidlayer && b >= Number(width) * 0.9 && h >= Number(height) * 0.9 && sicht(o.visible) && (o.effects || []).some(e => sicht(e?.visible) && !kann(e))) wichtig = Infinity;
                }
                else if (o.text != null) texte++;
                else if (o.model) { if (netzGeht(o.model)) modelle++; else { if (!fehlt.has('Eigene 3D-Effekte')) fehlt.add('3D-Modelle'); wichtig++; } }
                for (const e of o.effects || []) { const n = K.effektName(e?.file); if (!kann(e)) fehlt.add(n || 'Workshop-Effekt'); }
                if ((o.animationlayers || []).length && paket.has(o.image)) try { K.figurLesen(paket.get(K.json(paket.get(o.image)).puppet)); figuren++; } catch { fehlt.add('Bewegliche Figuren mit Knochen'); }
            }
            const roh = JSON.stringify(szene.objects || []), text = new TextDecoder();
            return {
                breite: Math.round(Number(width)) || 0, hoehe: Math.round(Number(height)) || 0, texte, toene, figuren, skripte: (roh.match(/"script":/g) || []).length, // Jedes Wallpaper hat den Regler „Farbschema“, aber nur wenige Szenen benutzen ihn.
                farbschema: [...paket].some(([pfad, b]) => pfad !== 'project.json' && pfad.endsWith('.json') && text.decode(b).includes('schemecolor')),
                musik: /"AUDIOPROCESSING":[1-3]|registerAudioBuffers/.test(roh),
                bilder, modelle, partikel, hochkant: Number(height) > Number(width), fehlt: [...fehlt], geht: bilder + modelle > 0 ? wichtig <= (bilder + modelle) / 4 : partikel > 0 && !wichtig
            };
        },

        /** Regler, die jede Szene zusätzlich bekommt. Hochkant-Szenen fangen weiter oben an: Dort ist meistens das Gesicht. */
        regler: hochkant => [
            { name: '_astrie_anpassen', art: 'combo', text: 'Größe', wert: 'fuellen', optionen: [{ text: 'Bildschirm füllen', wert: 'fuellen' }, { text: 'Ganze Szene zeigen', wert: 'ganz' }], ordnung: -2 },
            { name: '_astrie_lage', art: 'slider', text: 'Ausschnitt', wert: hochkant ? 20 : 50, min: 0, max: 100, schritt: 1, ordnung: -1 }
        ],

        /** suchen: Pfad des Vorschaubilds, wenn der Ausschnitt noch von selbst gewählt werden soll */
        quelltext({ datei, lose }, suchen = '', fein = 1) {
            const skript = `window.astrieSzene = ${JSON.stringify({ datei, lose, suchen, fein })};\nconst K = (${kern})();\nwindow.astrieBereit = (async () => (${zeichner})(K, ${window.SzenenSkripte || 'null'}, ${window.SzenenShader || 'null'}, ${window.SzenenRaum || 'null'})())();\nwindow.astrieBereit.catch(() => {});`;
            return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100%;height:100%}</style></head><body><canvas id="szene"></canvas><script>${skript.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script></body></html>`;
        }
    };

    window.SzenenRenderer = SzenenRenderer;
})();
