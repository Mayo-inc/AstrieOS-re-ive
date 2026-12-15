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
 *
 * Nichts davon ist aus Wallpaper Engine kopiert: eigene Shader, und fehlende Standard-Texturen (Rauschen, Blüten, Punkte) entstehen hier.
 * Skripte in Szenen werden nie ausgeführt, es gilt ihr gespeicherter Startwert. */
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
            if (film) throw new Error('Video-Texturen gehen noch nicht.');
            if (zahl < 1 || zahl > 1024) throw new Error('Textur ist beschädigt.');
            const bilder = [];
            for (let i = 0; i < zahl; i++) {
                const stufen = [];
                const n = l.i32();
                if (n < 1 || n > 32) throw new Error('Textur ist beschädigt.');
                for (let k = 0; k < n; k++) {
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

        const json = bytes => JSON.parse(dekoder.decode(bytes).replace(/^﻿/, ''));
        /** Die Szene im Paket: scene.json oder gifscene.json */
        const szeneLesen = paket => json(paket.get('scene.json') || paket.get('gifscene.json') || (() => { throw new Error('Im Paket fehlt die scene.json.'); })());
        const effektName = datei => String(datei || '').split('/').slice(-2)[0].replace(/_+$/, '');
        const EFFEKTE = ['shake', 'opacity', 'pulse', 'scroll', 'waterwaves', 'waterflow', 'waterripple', 'foliagesway', 'twirl', 'tint', 'blend'];

        return { Leser, paketLesen, texturLesen, szeneLesen, json, effektName, EFFEKTE };
    }

    // ================================================================== Zeichnen (läuft nur im iframe)

    function zeichner(K) {
        'use strict';
        const { paketLesen, texturLesen, szeneLesen, json, effektName, EFFEKTE } = K;
        const TAU = Math.PI * 2;
        const leinwand = document.getElementById('szene');
        const gl = leinwand.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
        if (!gl) throw new Error('WebGL2 fehlt.');
        const s3tc = gl.getExtension('WEBGL_compressed_texture_s3tc');
        const MAX = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        const EINHEITEN = Math.min(16, gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS));

        // -------------------------------------------------- Werte: Zahl, "r g b", { user, value } oder { script, value }

        const einstellungen = {};
        function wert(w) {
            if (!w || typeof w !== 'object' || Array.isArray(w)) return w;
            if (w.user != null) {
                const name = typeof w.user === 'object' ? w.user.name : w.user;
                if (Object.hasOwn(einstellungen, name)) {
                    const e = einstellungen[name];
                    return typeof w.user === 'object' && w.user.condition != null ? String(e) === String(w.user.condition) : e;
                }
            }
            return wert(w.value);
        }
        const zahl = (w, sonst) => { const n = Number(w = wert(w)); return w == null || w === '' || !Number.isFinite(n) ? sonst : n; };
        function vektor(w, sonst) {
            w = wert(w);
            const t = typeof w === 'number' ? [w] : typeof w === 'string' ? w.trim().split(/\s+/).map(Number) : [];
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

        async function hochladen(stufen, t, ziel) {
            // Auf kleinen Bildschirmen reicht eine kleinere Stufe: spart Speicher und Füllrate.
            let ab = 0;
            while (ab < stufen.length - 1 && (stufen[ab + 1].b >= ziel || stufen[ab].b > MAX || stufen[ab].h > MAX)) ab++;
            const s = stufen[ab];
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            let mips = true;
            const daten = s.daten();
            let b = s.b, h = s.h;
            if (t.datei) {
                let bild = await createImageBitmap(new Blob([daten]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
                const f = Math.min(1, Math.max(ziel, 256) / bild.width, MAX / bild.width, MAX / bild.height);
                if (f < 0.75) {
                    const klein = await createImageBitmap(new Blob([daten]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: Math.round(bild.width * f), resizeHeight: Math.round(bild.height * f), resizeQuality: 'high' });
                    bild.close();
                    bild = klein;
                }
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bild);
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
                } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, b, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, dxt(daten, b, h, t.format));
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

        /** Selbst gemachte Standard-Texturen */
        function eigene(name) {
            const n = /white|black|noflow/.test(name) ? 2 : /shaft/.test(name) ? 256 : 128;
            const px = new Uint8Array(n * n * 4);
            const setzen = fn => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) px.set(fn((x + 0.5) / n, (y + 0.5) / n).map(w => Math.max(0, Math.min(255, w * 255))), (y * n + x) * 4); };
            if (/white/.test(name)) setzen(() => [1, 1, 1, 1]);
            else if (/black/.test(name)) setzen(() => [0, 0, 0, 1]);
            else if (/noflow/.test(name)) setzen(() => [0.498, 0.498, 0, 1]);
            else if (/noise|cloud/.test(name)) {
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
            else setzen((x, y) => { const r = Math.hypot(x - 0.5, y - 0.5) * 2; return [1, 1, 1, Math.max(0, 1 - r) ** 1.6]; });
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
            gl.generateMipmap(gl.TEXTURE_2D);
            filtern(false, true);
            return { bilder: [{ tex, u: 1, v: 1 }], gif: null, b: n, h: n };
        }

        let paket = null;
        const texturen = new Map();
        /** Textur nach Namen, einmal geladen. ziel = so breit wird sie ungefähr gezeigt. */
        function textur(name, ziel) {
            const schluessel = String(name);
            if (!texturen.has(schluessel)) texturen.set(schluessel, (async () => {
                const bytes = paket.get(`materials/${schluessel}.tex`);
                if (!bytes) return eigene(schluessel);
                const t = texturLesen(bytes);
                const bilder = [];
                for (const stufen of t.bilder) bilder.push(await hochladen(stufen, t, t.gif ? MAX : ziel));
                return { bilder, gif: t.gif, tb: t.bilder[0][0].b, th: t.bilder[0][0].h, b: t.gif?.b || t.breite, h: t.gif?.h || t.hoehe };
            })());
            return texturen.get(schluessel);
        }

        // -------------------------------------------------- Shader aus Effekten bauen

        const KOPF = `#version 300 es
precision highp float;
in vec2 uv0;
out vec4 farbe;
uniform float zeit;
uniform vec4 toenung;
uniform vec4 bildAus;      // Ausschnitt der Textur: Ursprung, Größe
uniform vec2 bildDreh;
uniform float seiten;      // Breite / Höhe
uniform float ton[32];
const float TAU = 6.28318530718;
vec2 dreh(vec2 v, float w) { float s = sin(w), c = cos(w); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
float musik(int von, int bis, int kanal, vec2 grenzen, float hoch, float mal) {
    float s = 0.0, n = 0.0;
    for (int i = von; i <= bis; i++) { if (kanal != 2) { s += ton[i]; n += 1.0; } if (kanal != 1) { s += ton[16 + i]; n += 1.0; } }
    return clamp(pow(smoothstep(grenzen.x, grenzen.y, s / max(n, 1.0)), hoch), 0.0, 1.0) * mal;
}
vec4 wellen(float w) { return w * vec4(1.0, -0.16161616, 0.0083333, -0.00019841); }
vec4 wellen2(float w) { return w * vec4(-0.5, 0.041666666, -0.0013888889, 0.000024801587); }
vec4 hochz(vec4 v, float p) { return pow(abs(v), vec4(p)) * sign(v); }
`;
        const MISCHEN = {
            1: 'min(a, b)', 2: 'a * b', 3: 'max(1.0 - (1.0 - a) / max(b, 1e-4), 0.0)', 4: 'max(a + b - 1.0, 0.0)', 6: 'max(a, b)', 7: '1.0 - (1.0 - a) * (1.0 - b)',
            8: 'min(a / max(1.0 - b, 1e-4), 1.0)', 9: 'min(a + b, 1.0)', 11: 'mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, a))', 13: 'mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, b))',
            18: 'abs(a - b)', 19: 'a + b - 2.0 * a * b', 20: 'max(a + b - 1.0, 0.0)', 24: '(a + b) * 0.5', 30: 'max(a.r, max(a.g, a.b)) * b'
        };
        // Gleiche Werte heißen je nach Version anders: „ui_editor_properties_ripple_scale“ → „ripplescale“
        const schluesselKurz = k => k.replace(/^ui_editor_properties_/, '').replace(/_/g, '').toLowerCase();

        function bauen(effekte) {
            const uniformen = [];        // { name, wert() }
            const samplers = [];         // { name, textur, kacheln }
            let code = 'vec4 e0(vec2 u) { u = clamp(u, 0.0, 1.0); return texture(t0, bildAus.xy + vec2(u.x * bildAus.z + u.y * bildDreh.y, u.x * bildDreh.x + u.y * bildAus.w)); }\n';
            let nr = 0;
            const ausgelassen = [];
            for (const e of effekte) {
                const art = effektName(e.file);
                const p = e.passes?.[0] || {};
                if (!EFFEKTE.includes(art)) { ausgelassen.push(art); continue; }
                const konst = {};
                for (const [k, v] of Object.entries(p.constantshadervalues || {})) konst[schluesselKurz(k)] = v;
                const combo = {};
                for (const [k, v] of Object.entries(p.combos || {})) combo[k.toUpperCase()] = Number(v) || 0;
                const namen = p.textures || [];
                const neueTexturen = [];
                const U = (name, sonst) => {
                    const n = `w${uniformen.length}`;
                    const liste = Array.isArray(sonst);
                    uniformen.push({ name: n, n: liste ? sonst.length : 1, wert: () => liste ? vektor(konst[name], sonst) : [zahl(konst[name], sonst)] });
                    return n;
                };
                const T = (i, standard) => {
                    const name = namen[i] || standard;
                    if (!name || /^(_rt_|util\/white$)/.test(name)) return null;
                    const da = samplers.find(s => s.textur === name) || neueTexturen.find(s => s.textur === name);
                    if (da) return da.name;
                    const s = { name: `m${samplers.length + neueTexturen.length}`, textur: name };
                    neueTexturen.push(s);
                    return s.name;
                };
                const maske = t => t ? `texture(${t}, clamp(u, 0.0, 1.0) * ${t}s).r` : '1.0';
                const vorher = `e${nr}`;
                const puls = () => `musik(int(${U('frequencymin', 0)}), int(${U('frequencymax', 1)}), ${combo.AUDIOPROCESSING === 1 ? 1 : combo.AUDIOPROCESSING === 2 ? 2 : 3}, ${U('audiobounds', art === 'shake' ? [0, 1.2] : [0.5, 1])}, ${U('audioexponent', 1)}, ${U('audioamount', 1)})`;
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
                    k += `vec2 f = (texture(${fluss}, clamp(u, 0.0, 1.0) * ${fluss}s).rg - 0.498) * 2.0;
    return ${vorher}(u + o * ${staerke} * ${staerke} * f * ${maske(m)});`;
                } else if (art === 'opacity') k = `vec4 c = ${vorher}(u); c.a *= ${maske(T(1))} * ${U('alpha', 1)}; return c;`;
                else if (art === 'scroll') k = `vec2 v = vec2(${U('speedx', 0.2)}, ${U('speedy', 0.2)}); return ${vorher}(fract((u + sign(v) * v * v * zeit) * ${U('repeat', [1, 1])}));`;
                else if (art === 'waterwaves') {
                    const st = U('strength', 0.1), hoch = U('exponent', 1), per = U('perspective', 0);
                    k = `vec2 r = dreh(vec2(0.0, 1.0), ${U('direction', 0)});
    float ort = abs(dot(u - 0.5, r));
    float s = sin(zeit * ${U('speed', 5)} + dot(u, r) * (${U('scale', 200)} + ${per} * ort));
    s = pow(abs(s), ${hoch}) * sign(s);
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
                    k = `vec4 c = ${vorher}(u); vec3 a = c.rgb, b = ${U('color', [1, 0, 0])}; c.rgb = mix(a, ${MISCHEN[combo.BLENDMODE ?? 30] || 'b'}, ${m ? maske(m) : U('alpha', 1)}); return c;`;
                } else if (art === 'blend') {
                    const bild = T(1), m = T(2);
                    if (!bild) { ausgelassen.push(art); continue; }
                    k = `vec4 c = ${vorher}(u), x = texture(${bild}, clamp(u, 0.0, 1.0) * ${bild}s); vec3 a = c.rgb, b = x.rgb; c.rgb = mix(a, ${MISCHEN[combo.BLENDMODE ?? 0] || 'b'}, clamp(x.a * ${U('multiply', 1)} * ${maske(m)}, 0.0, 1.0)); return c;`;
                }
                if (samplers.length + neueTexturen.length + 1 > EINHEITEN) { ausgelassen.push(art); continue; }
                samplers.push(...neueTexturen);
                nr++;
                code += `vec4 e${nr}(vec2 u) {\n    ${k}\n}\n`;
            }
            const kopf = uniformen.map(x => `uniform ${x.n === 1 ? 'float' : `vec${x.n}`} ${x.name};`).join('\n') + '\nuniform sampler2D t0;\n' + samplers.map(s => `uniform sampler2D ${s.name};\nuniform vec2 ${s.name}s;`).join('\n');
            return { quelle: `${KOPF}${kopf}\n${code}void main() { farbe = e${nr}(uv0) * toenung; }`, uniformen, samplers, ausgelassen };
        }

        const ECKEN = `#version 300 es
in vec2 ecke;
uniform mat3 lage;
out vec2 uv0;
void main() { uv0 = vec2(ecke.x, 1.0 - ecke.y); gl_Position = vec4((lage * vec3(ecke - 0.5, 1.0)).xy, 0.0, 1.0); }`;
        const programme = new Map();
        function programm(vert, frag) {
            const s = vert + frag;
            if (programme.has(s)) return programme.get(s);
            const p = gl.createProgram();
            for (const [art, quelle] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
                const sh = gl.createShader(art);
                gl.shaderSource(sh, quelle);
                gl.compileShader(sh);
                if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Shader: ${gl.getShaderInfoLog(sh)}`);
                gl.attachShader(p, sh);
            }
            gl.bindAttribLocation(p, 0, 'ecke');
            gl.linkProgram(p);
            if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Shader: ${gl.getProgramInfoLog(p)}`);
            const orte = {};
            const aus = { p, ort: n => n in orte ? orte[n] : (orte[n] = gl.getUniformLocation(p, n)) };
            programme.set(s, aus);
            return aus;
        }

        // -------------------------------------------------- Matrizen (3×3, spaltenweise, 2D)

        const mal = (a, b) => [0, 3, 6].flatMap(s => [0, 1, 2].map(z => a[z] * b[s] + a[z + 3] * b[s + 1] + a[z + 6] * b[s + 2]));
        const einheit = [1, 0, 0, 0, 1, 0, 0, 0, 1];
        function lokal(o) {
            const [x, y] = vektor(o.origin, [0, 0, 0]), [sx, sy] = vektor(o.scale, [1, 1, 1]), w = vektor(o.angles, [0, 0, 0])[2];
            const c = Math.cos(w), s = Math.sin(w);
            return [c * sx, s * sx, 0, -s * sy, c * sy, 0, x, y, 1];
        }

        // -------------------------------------------------- Partikel

        const zufall = (a, b) => a + Math.random() * (b - a);
        const zufallV = (a, b, n = 3) => { const t = vektor(b, [0, 0, 0]), s = vektor(a, [0, 0, 0]); return Array.from({ length: n }, (_, i) => zufall(s[i], t[i])); };
        const PARTIKEL_MAX = 1500;
        const FELDER = 9;       // x, y, Größe, Drehung, r, g, b, a, Bild

        class Partikel {
            constructor(objekt, vorlage, tex, additiv) {
                this.o = objekt; this.v = vorlage; this.tex = tex; this.additiv = additiv;
                this.liste = [];
                this.offen = 0;
                const op = n => (vorlage.operator || []).find(x => x?.name === n);
                this.op = { beweg: op('movement'), dreh: op('angularmovement'), blende: op('alphafade'), ort: op('oscillateposition'), alpha: op('oscillatealpha'), groesse: op('oscillatesize'), wirbel: op('turbulence'), gr: op('sizechange'), al: op('alphachange'), fa: op('colorchange') };
                this.daten = new Float32Array(PARTIKEL_MAX * FELDER);
                this.vao = gl.createVertexArray();
                this.puffer = gl.createBuffer();
                gl.bindVertexArray(this.vao);
                gl.bindBuffer(gl.ARRAY_BUFFER, eckPuffer);
                gl.enableVertexAttribArray(0);
                gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
                gl.bindBuffer(gl.ARRAY_BUFFER, this.puffer);
                gl.bufferData(gl.ARRAY_BUFFER, this.daten.byteLength, gl.DYNAMIC_DRAW);
                [[1, 4, 0], [2, 4, 16], [3, 1, 32]].forEach(([ort, n, ab]) => { gl.enableVertexAttribArray(ort); gl.vertexAttribPointer(ort, n, gl.FLOAT, false, FELDER * 4, ab); gl.vertexAttribDivisor(ort, 1); });
                gl.bindVertexArray(null);
                // Vorlauf: Die Szene soll nicht leer anfangen.
                const vor = Math.min(20, zahl(vorlage.starttime, 0));
                for (let t = 0; t < vor; t += 0.25) this.schritt(0.25);
            }
            faktor(n) { return zahl(this.o.instanceoverride?.[n], 1); }
            neu(e) {
                const p = { x: 0, y: 0, vx: 0, vy: 0, w: 0, vw: 0, g: 20, r: 1, gr: 1, b: 1, a: 1, alter: 0, leben: 1, z: Math.random() * TAU, z2: Math.random(), bild: Math.random() };
                const [ox, oy] = vektor(e.origin, [0, 0, 0]);
                if (e.name === 'boxrandom') {
                    const m = vektor(e.distancemax, [0, 0, 0]);
                    p.x = zufall(-m[0], m[0]); p.y = zufall(-m[1], m[1]);
                } else {
                    const r = vektor(e.directions, [1, 1, 0]), w = Math.random() * TAU, vz = vektor(e.sign, [0, 0, 0]);
                    const d = zufall(zahl(e.distancemin, 0), zahl(e.distancemax, 0));
                    p.x = Math.cos(w) * r[0] * d; p.y = Math.sin(w) * r[1] * d;
                    if (vz[0]) p.x = Math.abs(p.x) * Math.sign(vz[0]);
                    if (vz[1]) p.y = Math.abs(p.y) * Math.sign(vz[1]);
                }
                p.x += ox; p.y += oy;
                for (const i of this.v.initializer || []) {
                    if (!i) continue;
                    if (i.name === 'lifetimerandom') p.leben = zufall(zahl(i.min, 1), zahl(i.max, 1));
                    else if (i.name === 'sizerandom') p.g = zahl(i.min, 0) + Math.random() ** zahl(i.exponent, 1) * (zahl(i.max, 20) - zahl(i.min, 0));
                    else if (i.name === 'velocityrandom') { const [x, y] = zufallV(i.min ?? '-32 -32 0', i.max ?? '32 32 0'); p.vx += x; p.vy += y; }
                    else if (i.name === 'colorrandom') { const t = Math.random(), a = vektor(i.min, [0, 0, 0]), b = vektor(i.max, [255, 255, 255]); [p.r, p.gr, p.b] = a.map((x, k) => (x + (b[k] - x) * t) / 255); }
                    else if (i.name === 'alpharandom') p.a = zufall(zahl(i.min, 0.05), zahl(i.max, 1));
                    else if (i.name === 'rotationrandom') p.w = zufall(vektor(i.min, [0, 0, 0])[2], vektor(i.max, [0, 0, TAU])[2]);
                    else if (i.name === 'angularvelocityrandom') p.vw = zufall(vektor(i.min, [0, 0, -5])[2], vektor(i.max, [0, 0, 5])[2]);
                    else if (i.name === 'turbulentvelocityrandom') { const w = Math.random() * TAU, v = zufall(zahl(i.speedmin, 100), zahl(i.speedmax, 250)) * Math.min(1, zahl(i.scale, 1)); p.vx += Math.cos(w) * v; p.vy += Math.sin(w) * v; }
                }
                const tempo = this.faktor('speed'), farbe = this.o.instanceoverride?.colorn;
                p.vx *= tempo; p.vy *= tempo;
                p.leben = Math.max(0.05, p.leben * this.faktor('lifetime'));
                p.g *= this.faktor('size');
                p.a *= this.faktor('alpha');
                if (farbe) { const f = vektor(farbe, [1, 1, 1]); p.r *= f[0]; p.gr *= f[1]; p.b *= f[2]; }
                return p;
            }
            schritt(dt) {
                const menge = Math.max(0, this.faktor('count'));
                const hoechstens = Math.min(PARTIKEL_MAX, Math.max(1, Math.round(zahl(this.v.maxcount, 100) * menge)));
                const schwer = vektor(this.op.beweg?.gravity, [0, 0, 0]), bremse = zahl(this.op.beweg?.drag, 0);
                const w = this.op.wirbel;
                this.liste = this.liste.filter(p => {
                    p.alter += dt;
                    if (p.alter >= p.leben) return false;
                    p.vx += schwer[0] * dt; p.vy += schwer[1] * dt;
                    if (bremse) { const f = Math.exp(-bremse * dt); p.vx *= f; p.vy *= f; }
                    if (w) {
                        const v = zufall(zahl(w.speedmin, 0), zahl(w.speedmax, 0));
                        const r = Math.sin(p.x * 0.011 + p.alter * 0.7 + p.z) * Math.PI + Math.cos(p.y * 0.013 + p.z) * Math.PI;
                        p.x += Math.cos(r) * v * dt; p.y += Math.sin(r) * v * dt;
                    }
                    p.x += p.vx * dt; p.y += p.vy * dt;
                    p.w += p.vw * dt;
                    return true;
                });
                if (menge > 0) for (const e of this.v.emitter || []) {
                    if (!e) continue;
                    // Mehr als PARTIKEL_MAX sieht niemand, kostet aber: dann lieber gleichmäßig weniger erzeugen.
                    const leben = (this.v.initializer || []).find(i => i?.name === 'lifetimerandom');
                    const dauer = (zahl(leben?.min, 1) + zahl(leben?.max, 1)) / 2 * this.faktor('lifetime');
                    this.offen += Math.min(zahl(e.rate, 5) * menge, hoechstens / Math.max(0.1, dauer)) * dt;
                    while (this.offen >= 1) {
                        this.offen--;
                        if (this.liste.length < hoechstens) { const p = this.neu(e); p.alter = Math.random() * dt; this.liste.push(p); }
                    }
                }
            }
            zeichnen(m) {
                const d = this.daten, o = this.op;
                const zwischen = (x, a) => { const s = zahl(x.starttime, 0), e = zahl(x.endtime, 1); return Math.max(0, Math.min(1, (a - s) / Math.max(1e-4, e - s))); };
                const schwing = (x, p) => { const f = zahl(x.frequencymin, 0) + p.z2 * (zahl(x.frequencymax, 10) - zahl(x.frequencymin, 0)); return Math.sin(p.alter * f + p.z); };
                this.liste.forEach((p, i) => {
                    const a = p.alter / p.leben;
                    let alpha = p.a, g = p.g, x = p.x, y = p.y, r = p.r, gr = p.gr, b = p.b;
                    if (o.blende) {
                        const ein = zahl(o.blende.fadeintime, 0.5), aus = zahl(o.blende.fadeouttime, 0.5);
                        if (a < ein) alpha *= a / ein;
                        if (a > aus) alpha *= (1 - a) / Math.max(1e-4, 1 - aus);
                    }
                    if (o.alpha) { const s = schwing(o.alpha, p) * 0.5 + 0.5, u = zahl(o.alpha.scalemin, 0), h = zahl(o.alpha.scalemax, 1); alpha *= u + s * (h - u); }
                    if (o.groesse) { const s = schwing(o.groesse, p) * 0.5 + 0.5, u = zahl(o.groesse.scalemin, 0.8), h = zahl(o.groesse.scalemax, 1.2); g *= u + s * (h - u); }
                    if (o.gr) { const t = zwischen(o.gr, a); g *= zahl(o.gr.startvalue, 1) * (1 - t) + zahl(o.gr.endvalue, 0) * t; }
                    if (o.al) { const t = zwischen(o.al, a); alpha *= zahl(o.al.startvalue, 1) * (1 - t) + zahl(o.al.endvalue, 0) * t; }
                    if (o.fa) { const t = zwischen(o.fa, a), s = vektor(o.fa.startvalue, [1, 1, 1]), e = vektor(o.fa.endvalue, [0, 0, 0]); r *= s[0] + (e[0] - s[0]) * t; gr *= s[1] + (e[1] - s[1]) * t; b *= s[2] + (e[2] - s[2]) * t; }
                    if (o.ort) { const s = schwing(o.ort, p) * zahl(o.ort.scalemax, 1), ma = vektor(o.ort.mask, [1, 1, 0]); x += s * ma[0]; y += s * ma[1]; }
                    d.set([x, y, g, p.w, r, gr, b, alpha, p.bild], i * FELDER);
                });
                if (!this.liste.length) return;
                const pr = programm(PARTIKEL_V, PARTIKEL_F);
                gl.useProgram(pr.p);
                gl.uniformMatrix3fv(pr.ort('lage'), false, m);
                const t = this.tex.bilder[0];
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, t.tex);
                gl.uniform1i(pr.ort('t0'), 0);
                const gif = this.tex.gif;
                // Bogen mit mehreren Bildern: gleich große Felder
                gl.uniform4f(pr.ort('feld'), gif ? gif.b / this.tex.tb : t.u, gif ? gif.h / this.tex.th : t.v, gif ? gif.bilder.length : 1, gif ? Math.max(1, Math.round(this.tex.tb / gif.b)) : 1);
                gl.blendFunc(gl.SRC_ALPHA, this.additiv ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
                gl.bindVertexArray(this.vao);
                gl.bindBuffer(gl.ARRAY_BUFFER, this.puffer);
                gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, this.liste.length * FELDER));
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.liste.length);
            }
        }
        const PARTIKEL_V = `#version 300 es
layout(location = 0) in vec2 ecke;
layout(location = 1) in vec4 ort;
layout(location = 2) in vec4 farb;
layout(location = 3) in float nummer;
uniform mat3 lage;
uniform vec4 feld;
out vec2 uv0;
out vec4 f;
void main() {
    vec2 e = (ecke - 0.5) * ort.z;
    float s = sin(ort.w), c = cos(ort.w);
    gl_Position = vec4((lage * vec3(ort.xy + vec2(e.x * c - e.y * s, e.x * s + e.y * c), 1.0)).xy, 0.0, 1.0);
    float n = floor(nummer * feld.z);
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

        // -------------------------------------------------- Szene

        const eckPuffer = gl.createBuffer();
        const eckVao = gl.createVertexArray();
        gl.bindVertexArray(eckVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, eckPuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);

        let szene = null, dinge = [], gross = [1920, 1080], mitte = [960, 540], laeuft = 0;
        const ton = new Float32Array(32);
        const maus = { x: 0, y: 0, zx: 0, zy: 0 };

        async function aufbauen() {
            szene = szeneLesen(paket);
            const auto = szene.general?.orthogonalprojection || {};
            const objekte = Array.isArray(szene.objects) ? szene.objects.slice(0, 2000) : [];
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
            const nachId = new Map(objekte.map(o => [o?.id, o]));
            const pixel = Math.max(innerWidth / gross[0], innerHeight / gross[1]) * Math.min(2, devicePixelRatio || 1);
            const neu = [];
            for (const o of objekte) {
                if (!o || typeof o !== 'object') continue;
                const kette = [];
                for (let x = o, n = 0; x && n < 32; x = nachId.get(x.parent), n++) kette.unshift(x);
                try {
                    if (typeof o.particle === 'string' && paket.has(o.particle)) {
                        const vorlage = json(paket.get(o.particle));
                        const mat = paket.has(vorlage.material) ? json(paket.get(vorlage.material)).passes?.[0] : null;
                        neu.push({ o, kette, partikel: new Partikel(o, vorlage, await textur(mat?.textures?.[0] || 'particle/punkt', 512), mat?.blending === 'additive') });
                    } else if (typeof o.image === 'string') {
                        const d = await bildBauen(o, pixel);
                        if (d) neu.push({ o, kette, ...d });
                    }
                } catch (fehler) { console.warn('[Szene]', o.name || o.id, fehler); }
            }
            if (!neu.length) throw new Error('In dieser Szene kann nichts gezeichnet werden.');
            dinge = neu;
        }

        async function bildBauen(o, pixel) {
            if (/composelayer|projectlayer|fullscreenlayer/.test(o.image)) return null;
            const modell = paket.has(o.image) ? json(paket.get(o.image)) : {};
            const pass = paket.has(modell.material) ? json(paket.get(modell.material)).passes?.[0] || {} : {};
            const name = o.instance?.textures?.[0] || pass.textures?.[0] || 'util/white';
            const [sx] = vektor(o.scale, [1, 1, 1]);
            const ziel = vektor(o.size, [gross[0], gross[1]])[0] * Math.abs(sx) * pixel;
            const t0 = await textur(name, ziel);
            const s = bauen((o.effects || []).filter(e => e && sichtbar(e.visible)));
            const masken = [];
            for (const x of s.samplers) masken.push({ ...x, t: await textur(x.textur, ziel) });
            return { t0, masken, uniformen: s.uniformen, prog: programm(ECKEN, s.quelle), additiv: pass.blending === 'additive' || zahl(o.colorBlendMode, 0) === 9 };
        }

        function groesseAnpassen() {
            const f = Math.min(2, devicePixelRatio || 1);
            const b = Math.max(1, Math.round(innerWidth * f)), h = Math.max(1, Math.round(innerHeight * f));
            if (leinwand.width !== b || leinwand.height !== h) { leinwand.width = b; leinwand.height = h; }
        }

        let uhr = 0, zuletzt = 0;
        function bild(jetzt) {
            laeuft = requestAnimationFrame(bild);
            if (gl.isContextLost()) return;
            const dt = Math.min(0.1, Math.max(0, (jetzt - (zuletzt || jetzt)) / 1000));      // nach einer Pause nicht springen
            zuletzt = jetzt;
            uhr += dt;
            groesseAnpassen();
            malen(leinwand.width, leinwand.height, einstellungen._astrie_anpassen === 'ganz', dt);
        }

        function malen(breite, hoehe, ganz, dt) {
            gl.viewport(0, 0, breite, hoehe);
            const [cr, cg, cb] = vektor(szene.general?.clearcolor, [0, 0, 0]);
            gl.clearColor(cr, cg, cb, 1);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.enable(gl.BLEND);
            // Szene füllt den Bildschirm. Was übersteht, verschiebt der Regler „Ausschnitt“.
            const verh = [breite / gross[0], hoehe / gross[1]];
            const mass = ganz ? Math.min(...verh) : Math.max(...verh);
            const sx = 2 * mass / breite, sy = 2 * mass / hoehe;
            const lage = Math.max(0, Math.min(100, zahl(einstellungen._astrie_lage, 50))) / 50 - 1;
            const ueber = [Math.max(0, gross[0] * sx / 2 - 1), Math.max(0, gross[1] * sy / 2 - 1)];
            const kamera = [sx, 0, 0, 0, sy, 0, -mitte[0] * sx - ueber[0] * lage, -mitte[1] * sy + ueber[1] * lage, 1];
            const par = wert(szene.general?.cameraparallax) === true ? zahl(szene.general.cameraparallaxamount, 0.5) * zahl(szene.general.cameraparallaxmouseinfluence, 0.5) * 0.1 : 0;
            maus.x += (maus.zx - maus.x) * Math.min(1, dt * 4);
            maus.y += (maus.zy - maus.y) * Math.min(1, dt * 4);
            for (const d of dinge) {
                if (!d.kette.every(x => sichtbar(x.visible))) continue;
                let m = kamera;
                if (par) { const [tx, ty] = vektor(d.o.parallaxDepth, [1, 1]); m = mal(m, [1, 0, 0, 0, 1, 0, -maus.x * tx * par * gross[0], maus.y * ty * par * gross[1], 1]); }
                for (const x of d.kette) m = mal(m, x._lokal ||= lokal(x));
                if (d.partikel) { d.partikel.schritt(dt); d.partikel.zeichnen(m); } else bildZeichnen(d, m);
            }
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
            malen(B, H, true, 0);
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

        function bildZeichnen(d, m) {
            const { t0, prog: p, o } = d;
            const [b, h] = vektor(o.size, [t0.b, t0.h]);
            gl.useProgram(p.p);
            gl.uniformMatrix3fv(p.ort('lage'), false, mal(m, [b, 0, 0, 0, h, 0, 0, 0, 1]));
            let t = t0.bilder[0], aus = [0, 0, t.u, t.v], dreh = [0, 0];
            if (t0.gif) {
                const g = t0.gif, jetzt = uhr % g.dauer;
                const f = g.bilder.find(x => jetzt < x.bis) || g.bilder[0];
                t = t0.bilder[f.bild] || t;
                aus = [f.x / t0.tb, f.y / t0.th, f.bx / t0.tb, f.hy / t0.th];
                dreh = [f.by / t0.th, f.hx / t0.tb];
            }
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, t.tex);
            gl.uniform1i(p.ort('t0'), 0);
            gl.uniform4fv(p.ort('bildAus'), aus);
            gl.uniform2fv(p.ort('bildDreh'), dreh);
            d.masken.forEach((x, i) => {
                gl.activeTexture(gl.TEXTURE1 + i);
                gl.bindTexture(gl.TEXTURE_2D, x.t.bilder[0].tex);
                gl.uniform1i(p.ort(x.name), i + 1);
                gl.uniform2f(p.ort(`${x.name}s`), x.t.bilder[0].u, x.t.bilder[0].v);
            });
            for (const u of d.uniformen) gl[`uniform${u.n}fv`](p.ort(u.name), u.jetzt ||= u.wert());
            const [r, g, bl] = vektor(o.color, [1, 1, 1]), hell = zahl(o.brightness, 1);
            gl.uniform4f(p.ort('toenung'), r * hell, g * hell, bl * hell, zahl(o.alpha, 1));
            gl.uniform1f(p.ort('zeit'), uhr);
            gl.uniform1f(p.ort('seiten'), b / h);
            gl.uniform1fv(p.ort('ton'), ton);
            gl.blendFunc(gl.SRC_ALPHA, d.additiv ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
            gl.bindVertexArray(eckVao);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        // -------------------------------------------------- Anschluss an die Brücke

        window.wallpaperPropertyListener = {
            applyUserProperties(p) {
                for (const [k, v] of Object.entries(p)) einstellungen[k] = v?.value;
                for (const d of dinge) { for (const u of d.uniformen || []) u.jetzt = null; for (const x of d.kette) x._lokal = null; }
            }
        };
        window.addEventListener('mousemove', e => { maus.zx = e.clientX / innerWidth - 0.5; maus.zy = e.clientY / innerHeight - 0.5; });
        leinwand.addEventListener('webglcontextlost', e => e.preventDefault());

        return async function starten() {
            const name = window.astrieSzene.datei;
            const antwort = async pfad => new Uint8Array(await (await fetch(pfad)).arrayBuffer());
            if (window.astrieSzene.lose) {
                paket = new Map();
                for (const pfad of window.astrieSzene.lose) paket.set(pfad, await antwort(pfad.split('/').map(encodeURIComponent).join('/')));
            } else paket = paketLesen(await antwort(name));
            await aufbauen();
            if (window.astrieSzene.suchen) {
                // Die Regler kommen erst gleich nach dem Start. Hat jemand den Ausschnitt schon selbst gestellt, sucht hier niemand.
                const n = await fetch(window.astrieSzene.suchen).then(a => a.blob()).then(ausschnittFinden).catch(() => null);
                if (n !== null) window.astrieAusschnitt = n;
            }
            if (/"AUDIOPROCESSING"\s*:\s*[1-3]/.test(JSON.stringify(szene))) window.wallpaperRegisterAudioListener(w => {
                for (let k = 0; k < 2; k++) for (let i = 0; i < 16; i++) { let s = 0; for (let j = 0; j < 4; j++) s += w[k * 64 + i * 4 + j]; ton[k * 16 + i] = s / 4; }
            });
            cancelAnimationFrame(laeuft);
            laeuft = requestAnimationFrame(bild);
            return { dinge: dinge.length };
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
            if (!dateien.some(d => /^(gif)?scene\.json$/.test(d.pfad))) return null;
            const noetig = dateien.filter(d => /\.(json|tex)$/i.test(d.pfad));
            const paket = new Map();
            for (const d of noetig) paket.set(d.pfad, new Uint8Array(await d.blob.arrayBuffer()));
            return { paket, datei: '', lose: noetig.map(d => d.pfad) };
        },

        /** Was geht, was fehlt? geht = es lohnt sich, die Szene live zu zeigen. */
        pruefen(paket) {
            const szene = K.szeneLesen(paket);
            const fehlt = new Set();
            const { width, height } = szene.general?.orthogonalprojection || {};
            let bilder = 0, partikel = 0, wichtig = 0;
            for (const o of Array.isArray(szene.objects) ? szene.objects : []) {
                if (!o || typeof o !== 'object') continue;
                if (o.particle) partikel++;
                else if (o.image && /composelayer|projectlayer|fullscreenlayer/.test(o.image)) { fehlt.add('Ebenen-Gruppen'); wichtig++; }
                else if (o.image) bilder++;
                else if (o.text) { fehlt.add('Texte'); wichtig++; }
                else if (o.model) { fehlt.add('3D-Modelle'); wichtig++; }
                else if (o.sound) fehlt.add('Töne');
                for (const e of o.effects || []) { const n = K.effektName(e?.file); if (!K.EFFEKTE.includes(n)) fehlt.add(n); }
                if (JSON.stringify(o).includes('"script"')) fehlt.add('Skripte');
            }
            return { bilder, partikel, hochkant: Number(height) > Number(width), fehlt: [...fehlt], geht: bilder > 0 && wichtig <= bilder / 4 };
        },

        /** Regler, die jede Szene zusätzlich bekommt. Hochkant-Szenen fangen weiter oben an: Dort ist meistens das Gesicht. */
        regler: hochkant => [
            { name: '_astrie_anpassen', art: 'combo', text: 'Größe', wert: 'fuellen', optionen: [{ text: 'Bildschirm füllen', wert: 'fuellen' }, { text: 'Ganze Szene zeigen', wert: 'ganz' }], ordnung: -2 },
            { name: '_astrie_lage', art: 'slider', text: 'Ausschnitt', wert: hochkant ? 20 : 50, min: 0, max: 100, schritt: 1, ordnung: -1 }
        ],

        /** suchen: Pfad des Vorschaubilds, wenn der Ausschnitt noch von selbst gewählt werden soll */
        quelltext({ datei, lose }, suchen = '') {
            const skript = `window.astrieSzene = ${JSON.stringify({ datei, lose, suchen })};\nconst K = (${kern})();\nwindow.astrieBereit = (async () => (${zeichner})(K)())();\nwindow.astrieBereit.catch(() => {});`;
            return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100%;height:100%}</style></head><body><canvas id="szene"></canvas><script>${skript.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script></body></html>`;
        }
    };

    window.SzenenRenderer = SzenenRenderer;
})();
