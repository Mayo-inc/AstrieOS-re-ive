/* 3D für Szenen aus Wallpaper Engine: Modelle (.mdl), Kamera mit Fahrten, Licht, Schatten, Nebel, Knochen und Laub.
 *
 *   window.SzenenRaum()   → { modellLesen(bytes), bauen(h) }. Der Quelltext wird wie der Renderer als Text in das abgeschottete iframe
 *                           geschrieben: Hier darf nichts von außerhalb benutzt werden. `h` sind die Helfer des Renderers.
 *
 * Alles selbst geschrieben. Das Format der Modelle ist nirgends beschrieben und an echten Szenen herausgefunden, siehe
 * „Astrie framework/WALLPAPER-ENGINE.md“. Passt etwas nicht zusammen, wirft modellLesen(), und nur dieses Modell fehlt.
 *
 * Gezeichnet wird in ein eigenes Bild mit Tiefe und geglätteten Kanten. Es liegt danach über dem, was schon auf der Leinwand ist.
 * Farben sind mit der Deckkraft vormultipliziert, damit auch Leuchtendes und halb Durchsichtiges stimmt.
 */
window.SzenenRaum = function () {
    'use strict';
    const TAU = Math.PI * 2;

    // ================================================================== Matrizen (4×4, spaltenweise) und Drehungen (Quaternionen)

    const EINS = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    function mal4(a, b, aus = new Float32Array(16)) {
        for (let s = 0; s < 16; s += 4) {
            const x = b[s], y = b[s + 1], z = b[s + 2], w = b[s + 3];
            for (let i = 0; i < 4; i++) aus[s + i] = a[i] * x + a[i + 4] * y + a[i + 8] * z + a[i + 12] * w;
        }
        return aus;
    }
    /** Umkehrung einer Lage (letzte Zeile 0 0 0 1) */
    function umkehr4(m, aus = new Float32Array(16)) {
        const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C || 1e-12;
        const r = [A / det, (c * h - b * i) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, (c * d - a * f) / det, C / det, (b * g - a * h) / det, (a * e - b * d) / det];
        aus.set([r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, -(r[0] * x + r[3] * y + r[6] * z), -(r[1] * x + r[4] * y + r[7] * z), -(r[2] * x + r[5] * y + r[8] * z), 1]);
        return aus;
    }
    /** Winkel: erst um x, dann y, dann z */
    function winkelQ(x, y, z) {
        const a = Math.cos(x / 2), b = Math.sin(x / 2), c = Math.cos(y / 2), d = Math.sin(y / 2), e = Math.cos(z / 2), f = Math.sin(z / 2);
        return [b * c * e - a * d * f, a * d * e + b * c * f, a * c * f - b * d * e, a * c * e + b * d * f];
    }
    const malQ = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
    function zwischenQ(a, b, t) {
        const v = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -t : t, u = 1 - t;
        const q = [a[0] * u + b[0] * v, a[1] * u + b[1] * v, a[2] * u + b[2] * v, a[3] * u + b[3] * v], l = Math.hypot(...q) || 1;
        return q.map(x => x / l);
    }
    function lageM(p, q, g, aus = new Float32Array(16)) {
        const [x, y, z, w] = q, [sx, sy, sz] = g;
        aus[0] = (1 - 2 * (y * y + z * z)) * sx; aus[1] = 2 * (x * y + z * w) * sx; aus[2] = 2 * (x * z - y * w) * sx; aus[3] = 0;
        aus[4] = 2 * (x * y - z * w) * sy; aus[5] = (1 - 2 * (x * x + z * z)) * sy; aus[6] = 2 * (y * z + x * w) * sy; aus[7] = 0;
        aus[8] = 2 * (x * z + y * w) * sz; aus[9] = 2 * (y * z - x * w) * sz; aus[10] = (1 - 2 * (x * x + y * y)) * sz; aus[11] = 0;
        aus[12] = p[0]; aus[13] = p[1]; aus[14] = p[2]; aus[15] = 1;
        return aus;
    }
    /** Lage → { p, q, g } */
    function zerlegen(m) {
        const g = [Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])].map(x => x || 1e-9);
        if (m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]) < 0) g[0] = -g[0];
        const a = m[0] / g[0], b = m[1] / g[0], c = m[2] / g[0], d = m[4] / g[1], e = m[5] / g[1], f = m[6] / g[1], h = m[8] / g[2], i = m[9] / g[2], j = m[10] / g[2], sp = a + e + j;
        let q;
        if (sp > 0) { const s = Math.sqrt(sp + 1) * 2; q = [(f - i) / s, (h - c) / s, (b - d) / s, s / 4]; }
        else if (a > e && a > j) { const s = Math.sqrt(1 + a - e - j) * 2; q = [s / 4, (b + d) / s, (h + c) / s, (f - i) / s]; }
        else if (e > j) { const s = Math.sqrt(1 + e - a - j) * 2; q = [(b + d) / s, s / 4, (f + i) / s, (h - c) / s]; }
        else { const s = Math.sqrt(1 + j - a - e) * 2; q = [(h + c) / s, (f + i) / s, s / 4, (b - d) / s]; }
        return { p: [m[12], m[13], m[14]], q, g };
    }
    const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], eins = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
    /** Blick von `auge` nach `ziel` */
    function blickM(auge, ziel, oben) {
        const z = eins(minus(auge, ziel)), x = eins(kreuz(Math.abs(punkt(z, eins(oben))) > 0.9999 ? [0, 0, 1] : oben, z)), y = kreuz(z, x);
        return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -punkt(x, auge), -punkt(y, auge), -punkt(z, auge), 1]);
    }
    const weitwinkel = (grad, verh, nah, fern) => { const f = 1 / Math.tan(Math.max(1, Math.min(170, grad)) * Math.PI / 360); return new Float32Array([f / verh, 0, 0, 0, 0, f, 0, 0, 0, 0, (fern + nah) / (nah - fern), -1, 0, 0, 2 * fern * nah / (nah - fern), 0]); };
    const gerade = (r, nah, fern) => new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, 2 / (nah - fern), 0, 0, 0, (fern + nah) / (nah - fern), 1]);

    // ================================================================== Modelle lesen

    /** .mdl → { je, netz, ecken, teile: [{ material, ab, zahl, rechts }], hat, box, gerippe, halter, filme }
     *  Aufbau: Kennung „MDLV0026“, Schalterfeld (welche Werte jeder Punkt hat), Teile mit je einem Material, dann Gerippe und Animationen. */
    function modellLesen(bytes) {
        const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), dekoder = new TextDecoder(), kaputt = t => { throw new Error(`Unbekanntes Modellformat (${t}).`); };
        const kennung = ab => dekoder.decode(bytes.subarray(ab, ab + 8));
        if (!/^MDLV\d{4}/.test(kennung(0))) kaputt('Kennung');
        let o = 9;
        const i32 = () => { o += 4; return v.getInt32(o - 4, true); };
        const text = () => { const ab = o; while (o < bytes.length && bytes[o]) o++; return dekoder.decode(bytes.subarray(ab, o++)); };
        const PUNKT = [[1, 'ort', 12], [2, 'normale', 12], [4, 'tangente', 16], [0x800000, 'wer', 16], [0x1000000, 'wieviel', 16], [8, 'stelle', 8], [0x20, 'stelle', 16]];      // 0x20: zwei Bildstellen hintereinander
        const aufbau = s => {
            if (!(s & 1) || s & ~0x180002f || (s & 0x28) === 0x28) kaputt(`Punkte ${s.toString(16)}`);
            const hat = {};
            let je = 0;
            for (const [bit, name, n] of PUNKT) if (s & bit) { hat[name] = je; je += n; }
            return { hat, je };
        };
        const schalter = i32(), runden = i32(), anzahl = i32();
        if (anzahl < 1 || anzahl > 2000 || runden < 1) kaputt('Teile');
        let { hat, je } = aufbau(schalter);
        const roh = [], box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        for (let t = 0; t < anzahl; t++) {
            const material = text();
            for (let k = 1; k < runden && k < 16; k++) text();         // weitere Materialien zur Auswahl, wir nehmen das erste
            o += 4;
            // Neuere Dateien haben hier Maße und noch einmal das Schalterfeld.
            let n = 0;
            const neu = v.getInt32(o + 24, true), lang = v.getInt32(o + 28, true);
            if ((neu & ~0x180002f) === 0 && neu & 1 && lang > 0 && lang < bytes.length - o && lang % aufbau(neu).je === 0) {
                const a = aufbau(neu);
                if (t && a.je !== je) kaputt('gemischte Punkte');
                ({ hat, je } = a);
                o += 28;
            }
            n = i32();
            if (n < je * 3 || n % je || o + n + 4 > bytes.length) kaputt('Länge');
            const netzAb = o, punkte = n / je;
            o += n;
            const m = i32(), weit = punkte > 65535 ? 4 : 2;
            if (m < weit * 3 || m % (weit * 3) || o + m > bytes.length) kaputt('Dreiecke');
            const ecken = new Uint32Array(m / weit);
            for (let k = 0; k < ecken.length; k++) { ecken[k] = weit === 2 ? v.getUint16(o + k * 2, true) : v.getUint32(o + k * 4, true); if (ecken[k] >= punkte) kaputt('Ecke'); }
            o += m;
            for (let k = 0; k < punkte; k++) for (let a = 0; a < 3; a++) { const w = v.getFloat32(netzAb + k * je + a * 4, true); if (!Number.isFinite(w)) kaputt('Ort'); box[a] = Math.min(box[a], w); box[a + 3] = Math.max(box[a + 3], w); }
            // Welche Seite ist außen? Das sagen die Normalen.
            let stimmen = 0;
            if (hat.normale != null) for (let k = 0, s = Math.max(1, Math.floor(ecken.length / 900)) * 3; k < ecken.length; k += s) {
                const p = [0, 1, 2].map(e => [0, 1, 2].map(a => v.getFloat32(netzAb + ecken[k + e] * je + a * 4, true))), nn = [0, 1, 2].map(a => v.getFloat32(netzAb + ecken[k] * je + hat.normale + a * 4, true));
                stimmen += Math.sign(punkt(kreuz(minus(p[1], p[0]), minus(p[2], p[0])), nn));
            }
            roh.push({ material, netzAb, n, punkte, ecken, rechts: stimmen >= 0 });
            if (t < anzahl - 1) { let k = 0; while (k < 64 && dekoder.decode(bytes.subarray(o, o + 10)) !== 'materials/') { o++; k++; } if (k === 64) kaputt('nächstes Teil'); }
        }
        // Teile mit gleichem Material zusammenlegen: weniger Aufrufe an die Grafikkarte
        const netz = new Uint8Array(roh.reduce((s, t) => s + t.n, 0)), gruppen = new Map();
        let platz = 0, basis = 0;
        for (const t of roh) {
            netz.set(bytes.subarray(t.netzAb, t.netzAb + t.n), platz);
            t.basis = basis;
            platz += t.n; basis += t.punkte;
            const k = `${t.material}|${t.rechts}`;
            gruppen.has(k) ? gruppen.get(k).push(t) : gruppen.set(k, [t]);
        }
        const alle = roh.reduce((s, t) => s + t.ecken.length, 0), ecken = basis > 65535 ? new Uint32Array(alle) : new Uint16Array(alle), teile = [];
        let ab = 0;
        for (const l of gruppen.values()) {
            const teil = { material: l[0].material, rechts: l[0].rechts, ab, zahl: 0 };
            for (const t of l) { for (let k = 0; k < t.ecken.length; k++) ecken[ab + k] = t.ecken[k] + t.basis; ab += t.ecken.length; teil.zahl += t.ecken.length; }
            teile.push(teil);
        }
        const aus = { je, netz, punkte: basis, ecken, teile, hat, box, gerippe: [], halter: new Map(), filme: [] };
        if (hat.wer == null) return aus;

        // ---- Gerippe
        const suchen = (name, von) => { const c = [...name].map(x => x.charCodeAt(0)); for (let i = von; i < bytes.length - 8; i++) if (bytes[i] === c[0] && bytes[i + 1] === c[1] && bytes[i + 2] === c[2] && bytes[i + 3] === c[3] && bytes[i + 4] === 48) return i; return -1; };
        const mdls = suchen('MDLS', o);
        if (mdls < 0) kaputt('Gerippe fehlt');
        const matrix = () => Float32Array.from({ length: 16 }, () => { o += 4; return v.getFloat32(o - 4, true); });
        o = mdls + 9;
        const ende = i32(), zahl = i32();
        if (zahl < 1 || zahl > 1024) kaputt('Knochen');
        for (let i = 0; i < zahl; i++) {
            const name = text();
            o += 4;
            const eltern = i32();
            if (i32() !== 64 || eltern >= i) kaputt('Knochen');
            aus.gerippe.push({ name, eltern, ruhe: matrix(), feder: federLesen(text()) });
        }
        for (let i = 0; i < basis; i++) for (let a = 0; a < 4; a++) if (new DataView(netz.buffer).getUint32(i * je + hat.wer + a * 4, true) >= zahl) new DataView(netz.buffer).setUint32(i * je + hat.wer + a * 4, 0, true);
        o = Math.max(o, ende);
        if (o + 11 < bytes.length && kennung(o).startsWith('MDAT')) {
            o += 13;
            const n = v.getUint16(o, true);
            o += 2;
            for (let k = 0; k < n; k++) { const an = v.getUint16(o, true); o += 2; aus.halter.set(text(), { knochen: an, m: matrix() }); }
        }
        const mdla = suchen('MDLA', ende);
        if (mdla >= 0) try { filmeLesen(mdla + 9); } catch { /* die Figur steht dann still */ }
        return aus;

        function filmeLesen(von) {
            o = von;
            const schluss = Math.min(bytes.length, i32() || bytes.length), n = i32();
            const kopf = ab => {
                o = ab;
                const id = i32();
                if (id < 1 || i32() !== 0) return null;
                let k = 0;
                while (k < 200 && bytes[o + k]) k++;
                if (k >= 200) return null;
                const f = { id, name: text(), modus: text().slice(0, 12) };
                return /^(single|loop|mirror)$/.test(f.modus) ? Object.assign(f, { fps: (o += 4, v.getFloat32(o - 4, true)), bilder: i32(), _: i32(), spuren: i32(), ereignisse: [] }) : null;
            };
            const ereignisse = (a, b) => [...dekoder.decode(bytes.subarray(a, b)).matchAll(/\{[^{}\0]*\}/g)].flatMap(([t]) => { try { const e = JSON.parse(t); return Number.isFinite(e.frame) && e.name ? [{ frame: e.frame, name: String(e.name) }] : []; } catch { return []; } });
            let ab = o;
            for (let i = 0; i < n && i < 500; i++) {
                const vorher = ab;
                let f = null;
                while (ab < schluss - 24 && !(f = kopf(ab))) ab++;
                if (i) aus.filme.at(-1).ereignisse = ereignisse(vorher, f ? ab : schluss);
                if (!f || !(f.fps > 0) || f.bilder < 1 || f.spuren !== zahl) break;
                f.daten = [];
                for (let k = 0; k < f.spuren; k++) {
                    const ohne = i32() & 1, laenge = i32(), z = laenge / 36;       // 1: gehört nicht zu dieser Animation
                    if (!Number.isInteger(z) || o + laenge > bytes.length) return;
                    const d = new Float32Array(z * 10);                             // Ort, Drehung, Größe
                    for (let q = 0; q < z; q++) { const w = s => v.getFloat32(o + q * 36 + s * 4, true); d.set([w(0), w(1), w(2), ...winkelQ(w(3), w(4), w(5)), w(6), w(7), w(8)], q * 10); }
                    o += laenge;
                    f.daten.push(ohne || !z ? null : d);
                }
                aus.filme.push(f);
                ab = o;
                if (i === n - 1) f.ereignisse = ereignisse(ab, schluss);
            }
        }
    }
    /** Feder eines Knochens. Dieselben Felder wie bei flachen Figuren, nur in drei Richtungen. */
    function federLesen(text) {
        let j;
        try { j = JSON.parse(text); } catch { return null; }
        if (!j || !(j.se || j.re) || j.ik || j.r !== true && j.t !== true) return null;
        const z = (w, sonst) => w != null && Number.isFinite(Number(w)) ? Number(w) : sonst, v3 = (w, sonst) => { const t = String(w ?? '').trim().split(/\s+/).map(Number); return t.length === 3 && t.every(Number.isFinite) ? t : sonst; };
        const weich = Boolean(j.se), kurz = t => Math.max(0, t) / (Math.max(0, t) + 10);
        let spitze = v3(j.tp, null);
        if (!spitze || Math.hypot(...spitze) < 1e-6) spitze = v3(j.a, [1, 0, 0]);
        if (z(j.s, 0) > 0) { const l = Math.hypot(...spitze); spitze = spitze.map(x => x / l * z(j.s, 0)); }
        return {
            dreht: j.r === true, schiebt: j.t === true, spitze, starr: [weich ? Math.max(0, z(j.rs, 200)) : 0, weich ? Math.max(0, z(j.ts, 200)) : 0], reibung: [Math.max(0, z(j.rf, 20)), Math.max(0, z(j.tf, 20))],
            traege: [kurz(z(j.ri, 30)), kurz(z(j.ti, 30))], weit: Math.max(0, z(j.tm, 100)), schwer: j.ge ? v3(j.gd, [0, -1, 0]).map(x => x * z(j.m, 20)) : null,
            grenze: j.la ? Math.min(Math.PI, Math.max(...v3(j.lamax, [Math.PI, Math.PI, Math.PI]).map(Math.abs))) : Math.PI
        };
    }

    // ================================================================== Shader

    const LICHTER = 6;
    const VERT = `precision highp float;
precision highp int;
layout(location = 0) in vec3 ort;
#ifdef NORMALE
layout(location = 1) in vec3 normale;
#endif
#ifdef TANGENTE
layout(location = 2) in vec4 tangente;
#endif
#ifdef KNOCHEN
layout(location = 3) in uvec4 wer;
layout(location = 4) in vec4 wieviel;
uniform highp sampler2D knochen;
uniform int zeile;
mat4 knochenM(uint k) { int x = int(k) * 3; vec4 a = texelFetch(knochen, ivec2(x, zeile), 0), b = texelFetch(knochen, ivec2(x + 1, zeile), 0), c = texelFetch(knochen, ivec2(x + 2, zeile), 0); return transpose(mat4(a, b, c, vec4(0.0, 0.0, 0.0, 1.0))); }
#endif
#ifdef STELLE
layout(location = 5) in vec2 stelle;
#endif
uniform mat4 welt;
uniform mat4 sicht;
uniform vec4 bildAus;      // Anteil der Textur, Verschiebung
#ifdef LAUB
uniform vec4 laub;         // Zeit × Tempo Stamm, Zeit × Tempo Blätter, Stärke Stamm, Stärke Blätter
uniform vec4 laubMass;     // Höhe, Phase, Größe der Wellen, Richtung
uniform int laubArt;
#endif
out vec3 p0;
out vec3 n0;
out vec4 t0;
out vec2 uv0;
void main() {
    vec4 p = vec4(ort, 1.0);
    vec3 n = vec3(0.0, 1.0, 0.0), t = vec3(1.0, 0.0, 0.0);
    float hand = 1.0;
#ifdef NORMALE
    n = normale;
#endif
#ifdef TANGENTE
    t = tangente.xyz; hand = tangente.w;
#endif
    uv0 = vec2(0.0);
#ifdef STELLE
    uv0 = stelle;
#endif
#ifdef KNOCHEN
    mat4 k = knochenM(wer.x) * wieviel.x + knochenM(wer.y) * wieviel.y + knochenM(wer.z) * wieviel.z + knochenM(wer.w) * wieviel.w;
    p = k * p; n = mat3(k) * n; t = mat3(k) * t;
#endif
#ifdef LAUB
    float hoch = clamp(p.y / laubMass.x, 0.0, 1.0), ph = laubMass.y + dot(welt[3].xyz, vec3(1.7, 0.3, 2.3));
    vec2 wind = vec2(cos(laubMass.w), sin(laubMass.w));
    float blatt = laubArt == 1 ? 1.0 - uv0.y : laubArt == 2 ? uv0.y : laubArt == 3 ? uv0.x : laubArt == 4 ? 1.0 - uv0.x : 0.0;
    p.xz += wind * (sin(laub.x + ph) + 0.4 * sin(laub.x * 2.3 + ph * 1.7)) * laub.z * hoch * hoch * laubMass.x;
    p.xyz += vec3(sin(laub.y + dot(p.xyz, vec3(laubMass.z)) + ph), 0.7 * cos(laub.y * 1.3 + p.x * laubMass.z + ph), cos(laub.y * 0.9 + p.y * laubMass.z + ph)) * laub.w * clamp(blatt, 0.0, 1.0) * laubMass.x * 0.5;
#endif
    uv0 = uv0 * bildAus.xy + bildAus.zw;
    vec4 w = welt * p;
    p0 = w.xyz; n0 = mat3(welt) * n; t0 = vec4(mat3(welt) * t, hand);
    gl_Position = sicht * w;
}`;
    const FRAG = `precision highp float;
precision highp int;
in vec3 p0;
in vec3 n0;
in vec4 t0;
in vec2 uv0;
uniform sampler2D bild;
uniform sampler2D woelbung;
uniform sampler2D maske;
uniform sampler2D verlauf;
uniform vec4 farbton;       // Farbe und Deckkraft
uniform vec4 stoff;         // Rauheit, Metall, Rand-Stärke, Rand-Schärfe
uniform vec3 glut;
uniform vec3 auge;
uniform vec3 blickrichtung; // ohne Perspektive: überall gleich
uniform float flach;
uniform vec3 boden;
uniform vec3 himmel;
uniform int lichter;
uniform int lichtMaske;     // welche davon dieses Modell überhaupt erreichen
uniform vec4 lichtOrt[${LICHTER}];    // Ort und Reichweite, Reichweite 0: Sonne, dann steht hier die Richtung zum Licht
uniform vec4 lichtFarbe[${LICHTER}];
uniform vec4 nebel;         // ab, bis, Dichte vorne, Dichte hinten
uniform vec3 nebelFarbe;
#ifdef SCHATTEN
uniform highp sampler2DShadow schatten;
uniform mat4 schattenM;
uniform float schattenPunkt;
uniform bool schattenAn;
float imLicht(vec3 n) {
    vec4 s = schattenM * vec4(p0 + n * schattenPunkt * 2.0, 1.0);
    vec3 q = s.xyz * 0.5 + 0.5;
    if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) return 1.0;
    float e = 1.0 / float(textureSize(schatten, 0).x), a = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) a += texture(schatten, vec3(q.xy + vec2(x, y) * e * 1.25, q.z - 0.0006));
    return a / 9.0;
}
#endif
#ifdef PUNKTSCHATTEN
uniform highp samplerCubeShadow punktKarte;
uniform int punktNr;        // zu welchem Licht sie gehört, -1 = keins
uniform vec4 punktOrt;      // Ort beim Zeichnen der Karte, Reichweite
float punktWert(vec3 r) {
    vec3 a = abs(r);
    float m = max(a.x, max(a.y, a.z)), f = punktOrt.w, n = f * 0.04, z = ((f + n) / (f - n) - 2.0 * f * n / ((f - n) * max(m, 1e-4))) * 0.5 + 0.5;
    return texture(punktKarte, vec4(r, min(z - 0.0012, 1.0)));
}
float imPunktlicht(vec3 n) {
    vec3 r = p0 - punktOrt.xyz;
    float e = length(r) * 2.0 / PUNKT_N;
    r += n * e * 2.0;
    vec3 x = vec3(r.z, 0.4 * r.x, -r.x) * (e / max(length(r), 1e-4));        // quer zum Licht, für einen weicheren Rand
    return (punktWert(r + x) + punktWert(r - x)) * 0.5;
}
#endif
out vec4 farbe;
void main() {
    vec4 c = texture(bild, uv0);
#ifdef AUSSTANZEN
    float a = c.a * farbton.a;
    a = clamp((a - 0.5) / max(fwidth(a), 1e-3) + 0.5, 0.0, 1.0);
    if (a < 0.02) discard;
#else
    float a = c.a * farbton.a;
#endif
#ifdef NUR_TIEFE
#ifdef AUSSTANZEN
    if (a < 0.5) discard;
#endif
    farbe = vec4(1.0);
    return;
#endif
#ifndef DICHT
    if (a < 0.004) discard;
#endif
    c.rgb *= farbton.rgb;
    vec3 v = normalize(mix(auge - p0, blickrichtung, flach));
#ifdef LICHT
    vec3 n = normalize(n0);
#ifdef WOELBUNG
    vec3 tx = normalize(t0.xyz - n * dot(n, t0.xyz)), ty = cross(n, tx) * t0.w, w = vec3(0.0);
    vec4 roh = texture(woelbung, uv0);
    w.xy = (WOELBUNG_XY) * 2.0 - 1.0;
    w.z = sqrt(max(1.0 - dot(w.xy, w.xy), 0.0));
    n = normalize(tx * w.x + ty * w.y + n * w.z);
#endif
#ifdef BEIDSEITIG
    if (dot(n, v) < 0.0) n = -n;
#endif
    float rau = stoff.x, metall = stoff.y;
#ifdef MASKE
    vec4 m = texture(maske, uv0);
    metall *= m.r; rau *= m.g;
#endif
    rau = clamp(rau, 0.05, 1.0);
    float nv = max(dot(n, v), 1e-3), r2 = rau * rau * rau * rau;
    vec3 f0 = mix(vec3(0.04), c.rgb, metall), summe = vec3(0.0);
    for (int i = 0; i < ${LICHTER}; i++) {
        if (i >= lichter) break;
        if ((lichtMaske & (1 << i)) == 0) continue;
        vec3 l = lichtOrt[i].xyz;
        float staerke = 1.0, frei = 1.0;
        if (lichtOrt[i].w > 0.0) { l -= p0; float d = length(l); l /= max(d, 1e-5); staerke = pow(max(1.0 - d / lichtOrt[i].w, 0.0), lichtFarbe[i].w); if (staerke <= 0.0) continue; }
#ifdef SCHATTEN
        else if (i == 0 && schattenAn) frei = imLicht(normalize(n0));
#endif
        float nl = dot(n, l);
#ifndef STUFEN
        if (nl <= 0.0) continue;
#endif
#ifdef PUNKTSCHATTEN
        if (i == punktNr && staerke > 0.01) frei = imPunktlicht(normalize(n0));
#endif
#ifdef STUFEN
        nl = STUFEN_WERT(min(max(nl, 0.0), frei));
        frei = 1.0;
#else
        nl = max(nl, 0.0);
#endif
        if (nl <= 0.0) continue;
        vec3 h = normalize(l + v);
        float nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0), q = nh * nh * (r2 - 1.0) + 1.0, k = (rau + 1.0) * (rau + 1.0) / 8.0;
        float s5 = 1.0 - vh, s2 = s5 * s5;
        vec3 f = f0 + (1.0 - f0) * (s2 * s2 * s5);
        float glanz = r2 / (3.14159265 * q * q) / (4.0 * (nv * (1.0 - k) + k) * (max(dot(n, l), 1e-3) * (1.0 - k) + k));
        vec3 licht = lichtFarbe[i].rgb * staerke * frei;
        summe += ((1.0 - f) * (1.0 - metall) * c.rgb / TEILER + f * glanz) * licht * nl;
#ifdef RAND
        summe += c.rgb * licht * pow(1.0 - nv, stoff.w) * stoff.z * nl / TEILER;
#endif
    }
    vec3 um = mix(boden, himmel, n.y * 0.5 + 0.5);
    vec3 fertig = c.rgb * um + summe;
#ifdef SPIEGELT
    fertig += f0 * um * (1.0 - rau) * (0.4 + 0.6 * smoothstep(-0.1, 0.6, reflect(-v, n).y));        // grob: Himmel und Boden statt des echten Bilds
#endif
#else
    vec3 fertig = c.rgb;
#endif
#ifdef GLUT
    fertig += c.rgb * glut * texture(maske, uv0).a;
#endif
#ifdef NEBEL
    float weg = mix(distance(auge, p0), 0.0, flach);
    fertig = mix(fertig, nebelFarbe, clamp(mix(nebel.z, nebel.w, clamp((weg - nebel.x) / max(nebel.y - nebel.x, 1e-4), 0.0, 1.0)), 0.0, 1.0));
#endif
#ifdef DICHT
    a = 1.0;
#endif
#ifdef LEUCHTET
    farbe = vec4(fertig * a, 0.0);
#else
    farbe = vec4(fertig * a, a);
#endif
}`;
    /** Teilchen zeigen immer zur Kamera */
    const TEILCHEN_V = `#version 300 es
precision highp float;
layout(location = 0) in vec2 ecke;
layout(location = 1) in vec4 ort;
layout(location = 2) in vec4 farb;
layout(location = 3) in vec3 nummer;
uniform mat4 welt;
uniform mat4 sicht;
uniform vec3 rechts;
uniform vec3 oben;
uniform vec4 feld;
out vec2 uv0;
out vec4 f;
void main() {
    vec2 e = (ecke - 0.5) * ort.z;
    float s = sin(ort.w), c = cos(ort.w);
    e = vec2(e.x * c - e.y * s, e.x * s + e.y * c) * length(welt[0].xyz);
    vec4 p = welt * vec4(ort.xy, nummer.z, 1.0);
    gl_Position = sicht * vec4(p.xyz + rechts * e.x + oben * e.y, 1.0);
    float n = floor(nummer.x * feld.z);
    uv0 = (vec2(ecke.x, 1.0 - ecke.y) + vec2(mod(n, feld.w), floor(n / feld.w))) * feld.xy;
    f = farb;
}`;

    // ================================================================== Zeichnen. Läuft nur im iframe.

    /** h: { gl, wert, zahl, vektor, sichtbar, json, textur, programm, programmFertig, ganzesBild, KOPIEREN, GESPIEGELT, TOUCH, Bewegt, figuren,
     *       paket(), szene(), objekte(), nachId(), kette(o), uhr(), maus, kamera2d(), versatz2d(o) } */
    function bauen(h) {
        const { gl, wert, zahl, vektor, sichtbar, TOUCH } = h;
        const allgemein = h.szene().general || {}, R = {};
        /** Ohne feste Zeichenfläche ist die Szene ganz dreidimensional. Sonst stehen Modelle zwischen flachen Bildern. */
        R.perspektive = !(h.szene().general?.orthogonalprojection);
        let bildNr = 0;

        // -------------------------------------------------- Lage der Objekte

        const lagen = new WeakMap();
        /** Lage eines Objekts zu seinem Eltern-Objekt. Neu gerechnet nur, wenn sich ein Wert ändert. */
        function lokal4(o) {
            let z = lagen.get(o);
            if (!z) lagen.set(o, z = { m: new Float32Array(16), w: new Float32Array(16), nr: -1 });
            const a = wert(o.origin), b = wert(o.angles), c = wert(o.scale);
            if (z.a !== a || z.b !== b || z.c !== c || typeof a === 'object' || typeof b === 'object' || typeof c === 'object' || !z.da) {
                Object.assign(z, { a, b, c, da: true });
                lageM(vektor(a, [0, 0, 0]), winkelQ(...vektor(b, [0, 0, 0])), vektor(c, [1, 1, 1]), z.m);
            }
            return z;
        }
        /** Lage in der Szene. Je Bild einmal. */
        function welt4(o, tiefe = 0) {
            const z = lokal4(o);
            if (z.nr === bildNr) return z.w;
            z.nr = bildNr;
            const eltern = o.parent != null && tiefe < 32 ? h.nachId().get(o.parent) : null;
            if (!eltern) { z.w.set(z.m); return z.w; }
            let m = welt4(eltern, tiefe + 1);
            const halt = o.attachment != null && h.figuren.get(eltern)?.halt4?.(o.attachment);
            if (halt) m = mal4(m, halt);
            return mal4(m, z.m, z.w);
        }
        R.welt4 = welt4;

        // -------------------------------------------------- Modelle und Materialien

        const netze = new Map(), stoffe = new Map();
        const KNOCHEN_MAX = 256, gerippe = [];      // alle Figuren teilen sich eine Textur: je Figur eine Zeile
        let knochenTex = null, knochenDaten = null, knochenNeu = false;

        function netzBauen(pfad) {
            if (!netze.has(pfad)) netze.set(pfad, (async () => {
                const bytes = h.paket()?.get(pfad);
                if (!bytes) throw new Error(`Modell fehlt: ${pfad}`);
                const m = modellLesen(bytes), vao = gl.createVertexArray(), puffer = [gl.createBuffer(), gl.createBuffer()];
                if (m.gerippe.length > KNOCHEN_MAX) throw new Error('zu viele Knochen');
                gl.bindVertexArray(vao);
                gl.bindBuffer(gl.ARRAY_BUFFER, puffer[0]);
                gl.bufferData(gl.ARRAY_BUFFER, m.netz, gl.STATIC_DRAW);
                for (const [ort, name, n] of [[0, 'ort', 3], [1, 'normale', 3], [2, 'tangente', 4], [4, 'wieviel', 4], [5, 'stelle', 2]]) if (m.hat[name] != null) { gl.enableVertexAttribArray(ort); gl.vertexAttribPointer(ort, n, gl.FLOAT, false, m.je, m.hat[name]); }
                if (m.hat.wer != null) { gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_INT, m.je, m.hat.wer); }
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, puffer[1]);
                gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.ecken, gl.STATIC_DRAW);
                gl.bindVertexArray(null);
                const [a, b, c, d, e, f] = m.box, mitte = [(a + d) / 2, (b + e) / 2, (c + f) / 2];
                const netz = { vao, art: m.ecken instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, je: m.ecken.BYTES_PER_ELEMENT, mitte, radius: Math.hypot(d - a, e - b, f - c) / 2, hoch: Math.max(1e-3, e), modell: m, teile: [] };
                for (const t of m.teile) netz.teile.push({ ...t, stoff: await stoffBauen(t.material, m.hat) });
                m.netz = m.ecken = null;            // liegt jetzt auf der Grafikkarte
                return netz;
            })());
            return netze.get(pfad);
        }

        async function stoffBauen(pfad, hat) {
            const k = `${pfad}|${Object.keys(hat)}`;
            if (stoffe.has(k)) return stoffe.get(k);
            const roh = h.paket()?.get(pfad), p = (roh ? h.json(roh).passes?.[0] : null) || {}, namen = p.textures || [], w = {}, combo = p.combos || {};
            for (const [n, x] of Object.entries(p.constantshadervalues || {})) w[n.toLowerCase()] = x;
            const shader = String(p.shader || ''), licht = /^(generic\d?|foliage\d?)$/.test(shader) && combo.LIGHTING !== 0 && hat.normale != null, laub = /^foliage/.test(shader);
            const art = ['translucent', 'additive', 'alphatocoverage'].includes(p.blending) ? p.blending : 'normal';
            const eigeneTextur = (p.usertextures || [])[0]?.name, ersatz = namen[0] || 'util/white', groesse = TOUCH ? 512 : 1024;
            const hol = (n, ziel = groesse) => !n || /^_rt_(?!image)/.test(n) ? null : h.textur(n, ziel);
            for (const [n, x] of Object.entries(h.fremde?.vonReglern(p) || {})) w[n.toLowerCase()] = x;
            const s = {
                pfad, w, art, laub, uvmodus: Number(combo.LEAVESUVMODE) || 0, zweiseitig: p.cullmode === 'nocull', tiefe: p.depthtest !== 'disabled', tiefeSchreiben: p.depthwrite !== 'disabled', wirft: p.castshadow !== false && art !== 'translucent' && art !== 'additive' && licht,
                rollt: Number(combo.UVSCROLLING) ? true : false,
                bild: await hol(typeof eigeneTextur === 'string' && eigeneTextur[0] === '$' ? `${eigeneTextur}|${ersatz}` : ersatz),
                woelbung: licht && hat.tangente != null ? await hol(namen[1]) : null, maske: await hol(namen[2], 512),
                verlauf: namen[4] && h.paket()?.has(`materials/${namen[4]}.tex`) ? await hol(namen[4], 256) : null
            };
            s.eigen = !BEKANNT.test(shader) && h.fremde && h.paket()?.has(`shaders/${shader}.vert`) && h.paket().has(`shaders/${shader}.frag`) ? await eigenBauen(p, shader, hat, art, hol) : null;
            if (s.eigen) { s.prog = [s.eigen.prog, s.eigen.prog]; s.wurf = null; s.wirft = false; stoffe.set(k, s); return s; }
            const glut = s.maske && (w.emissivecolor != null || w.emissivebrightness != null), nebelAn = wert(allgemein.fogdistance) === true && combo.FOG !== 0;
            const def = [hat.normale != null && 'NORMALE', hat.tangente != null && 'TANGENTE', hat.wer != null && 'KNOCHEN', hat.stelle != null && 'STELLE', laub && 'LAUB', art === 'alphatocoverage' && 'AUSSTANZEN', art === 'normal' && 'DICHT', art === 'additive' && 'LEUCHTET', nebelAn && 'NEBEL', glut && 'GLUT',
                licht && 'LICHT', licht && s.maske && 'MASKE', licht && s.woelbung && 'WOELBUNG', licht && (s.zweiseitig || Number(combo.DOUBLESIDEDLIGHTING)) && 'BEIDSEITIG', licht && Number(combo.RIMLIGHTING) && 'RAND', licht && Number(combo.REFLECTION) && 'SPIEGELT', licht && Number(combo.SHADINGGRADIENT) && 'STUFEN'].filter(Boolean);
            // Die ersten Fassungen von „generic“ teilen das Licht nicht durch π.
            const werte = [`#define TEILER ${/^generic2?$/.test(shader) ? '1.0' : '3.14159265'}`, s.woelbung && `#define WOELBUNG_XY ${s.woelbung.zweiKanaele ? 'roh.rg' : 'roh.ag'}`, `#define STUFEN_WERT(x) ${s.verlauf ? 'texture(verlauf, vec2(clamp(x, 0.01, 0.99), 0.5)).r' : '(0.55 * smoothstep(0.02, 0.12, x) + 0.45 * smoothstep(0.42, 0.55, x))'}`].filter(Boolean);
            const kopf = d => `#version 300 es\n${d.map(x => `#define ${x}`).join('\n')}\n${werte.join('\n')}\n`;
            const karten = licht ? [h.objekte().some(o => o?.light && o.castshadow === true && /directional/.test(o.light)) && 'SCHATTEN', h.objekte().some(wirftPunkt) && 'PUNKTSCHATTEN', `PUNKT_N ${PUNKT_N}.0`].filter(Boolean) : [];
            s.prog = [false, true].map(mit => !mit || karten.length > 1 ? h.programm(kopf(mit ? [...def, ...karten] : def) + VERT, kopf(mit ? [...def, ...karten] : def) + FRAG) : null);
            s.prog[1] ||= s.prog[0];
            const kurz = def.filter(x => ['KNOCHEN', 'STELLE', 'LAUB', 'AUSSTANZEN'].includes(x)).concat('NUR_TIEFE');
            s.wurf = s.wirft ? h.programm(kopf(kurz) + VERT, kopf(kurz) + FRAG) : null;
            stoffe.set(k, s);
            return s;
        }

        const BEKANNT = /^(generic|foliage|genericimage|unlit)\d?$/;
        const ENDE = { normal: 'farbe = vec4(x_gl_FragColor.rgb, 1.0);', translucent: 'vec4 c = clamp(x_gl_FragColor, 0.0, 1.0); if (c.a < 0.002) discard; farbe = vec4(c.rgb * c.a, c.a);', additive: 'vec4 c = clamp(x_gl_FragColor, 0.0, 1.0); farbe = vec4(c.rgb * c.a, 0.0);', alphatocoverage: 'if (x_gl_FragColor.a < 0.5) discard; farbe = vec4(x_gl_FragColor.rgb, 1.0);' };
        /** Modell mit eigenem Shader aus dem Paket. Geht er nicht, zeichnet unser eigener Stoff: lieber schlicht als gar nicht. */
        async function eigenBauen(p, shader, hat, art, hol) {
            try {
                const text = n => { const b = h.paket().get(n); return b ? new TextDecoder().decode(b) : null; }, namen = p.textures || [], gefuellt = namen.flatMap((n, i) => n ? [i] : []);
                const u = h.fremde.modell(text(`shaders/${shader}.vert`), text(`shaders/${shader}.frag`), p.combos || {}, gefuellt, n => text(`shaders/${n}`), hat, ENDE[art]);
                const prog = h.programm(u.vert, u.frag), quellen = [h.fremde.vonReglern(p), p.constantshadervalues].filter(Boolean), texturen = [];
                await h.programmFertig(prog);
                for (const t of u.texturen) if (t.nr >= 0) { const n = namen[t.nr] || t.default || 'util/white'; texturen.push({ name: t.name, nr: t.nr, t: n === '_rt_Reflection' ? spiegel.textur : await hol(/^_rt_(?!image)/.test(n) ? 'util/black' : n) }); }
                if (u.ton) h.tonAn();
                const uniformen = u.uniformen.map(x => {
                    const m = x.name.match(/^g_Texture(\d+)Resolution$/), fn = m ? () => { const t = texturen.find(t => t.nr === Number(m[1]))?.t, b = t?.bilder[0]; return t ? [t.b / (b?.u || 1), t.h / (b?.v || 1), t.b, t.h] : [1, 1, 1, 1]; } : RAUMWERT[x.name], angabe = u.werte[x.name];
                    const aus = h.fremdWert(x, angabe, quellen, 1);
                    return fn && !angabe?.material ? { ...aus, wert: (d, w) => fn(d, w, x.typ) } : aus;
                });
                return { prog, uniformen, texturen, spiegelt: texturen.some(t => t.t === spiegel.textur) };
            } catch (fehler) { console.warn('[Szene] Shader', shader, fehler.message); return null; }
        }
        const alsM = (m, typ) => typ.n === 3 ? [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]] : m;
        const vier = (n, fn) => Array.from({ length: 4 }, (_, i) => licht[i] ? fn(licht[i]) : Array(n).fill(0)).flat();
        /** Werte, die Wallpaper Engine für Modelle selbst füllt */
        const RAUMWERT = {
            g_ModelMatrix: (d, w, t) => alsM(w, t), g_ModelMatrixInverse: (d, w, t) => alsM(umkehr4(w), t), g_ViewProjectionMatrix: (d, w, t) => alsM(jetzt.sicht, t), g_ModelViewProjectionMatrix: (d, w, t) => alsM(mal4(jetzt.sicht, w), t),
            g_EyePosition: () => jetzt.auge, g_ViewRight: () => jetzt.rechts, g_ViewUp: () => jetzt.oben, g_ViewForward: () => jetzt.vor, g_Alpha: d => [zahl(d.o.alpha, 1)], g_Brightness: d => [zahl(d.o.brightness, 1)],
            g_TexelSize: () => [1 / bildRaum.b, 1 / bildRaum.h], g_TexelSizeHalf: () => [0.5 / bildRaum.b, 0.5 / bildRaum.h],
            g_LightsPosition: () => vier(3, l => l.sonne ? l.ort.map(x => x * 1e4) : l.ort), g_LightsColorRadius: () => vier(4, l => [...l.farbe, l.sonne ? 1e6 : l.weit]),
            g_LightAmbientColor: () => vektor(allgemein.ambientcolor, [0.3, 0.3, 0.3]), g_LightSkylightColor: () => vektor(allgemein.skylightcolor, [0.3, 0.3, 0.3])
        };
        function eigenZeichnen(d, t, w) {
            const s = t.stoff, e = s.eigen, p = e.prog;
            gl.useProgram(p.p);
            e.texturen.forEach((x, i) => { binden(i, x.t?.bilder[0]); gl.uniform1i(p.ort(x.name), i); });
            if (d.figur) { gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, knochenTex); gl.uniform1i(p.ort('knochen'), 8); gl.uniform1i(p.ort('zeile'), d.figur.zeile); }
            for (const u of e.uniformen) h.setzen(p, u, u.wert(d, w));
            zustand(d, t);
            gl.bindVertexArray(d.netz.vao);
            gl.drawElements(gl.TRIANGLES, t.zahl, d.netz.art, t.ab * d.netz.je);
        }
        function zustand(d, t) {
            const s = t.stoff;
            if (s.zweiseitig) gl.disable(gl.CULL_FACE); else { gl.enable(gl.CULL_FACE); gl.frontFace(t.rechts === !d.gespiegelt ? gl.CCW : gl.CW); }
            if (s.tiefe) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
        }

        /** Modell einer Ebene → { netz, figur } */
        R.modellBauen = async o => {
            const netz = await netzBauen(o.model);
            for (const t of netz.teile) for (const p of [...t.stoff.prog, t.stoff.wurf]) if (p) await h.programmFertig(p);
            const figur = netz.modell.gerippe.length ? new Figur3(o, netz) : null;
            if (figur) h.figuren.set(o, figur);
            return { netz, figur };
        };

        // -------------------------------------------------- Figuren: Uhr der Animationen kommt vom Renderer (Bewegt)

        class Figur3 extends h.Bewegt {
            constructor(o, netz) {
                super(o, netz.modell);
                const g = this.f.gerippe;
                this.zahl = g.length;
                this.zeile = gerippe.length;
                gerippe.push(this);
                this.welt = g.map(() => new Float32Array(16));
                g.forEach((k, i) => k.eltern < 0 ? this.welt[i].set(k.ruhe) : mal4(this.welt[k.eltern], k.ruhe, this.welt[i]));
                this.zurueck = this.welt.map(m => umkehr4(m));
                this.ruhe = g.map(k => zerlegen(k.ruhe));
                this.umRuhe = this.ruhe.map(r => [-r.q[0], -r.q[1], -r.q[2], r.q[3]]);
                this.federn = g.map(k => k.feder && { d: [0, 0, 0], vd: [0, 0, 0], w: [0, 0, 0], vw: [0, 0, 0], ziel: null });
                const n = gerippe.length;
                if (!knochenDaten || knochenDaten.length < n * KNOCHEN_MAX * 12) { const alt = knochenDaten; knochenDaten = new Float32Array(Math.max(8, n * 2) * KNOCHEN_MAX * 12); if (alt) knochenDaten.set(alt); if (knochenTex) gl.deleteTexture(knochenTex); knochenTex = null; }
                this.stellen();
            }
            stellen(dt = 0) {
                this.neu = this.wach = false;
                const g = this.f.gerippe, an = (this.o.animationlayers || []).map(a => [a, a && this.ebene(a)]).filter(([a, e]) => e?.film && sichtbar(a.visible)).map(([a, e]) => ({ e, menge: Math.max(0, zahl(a.blend, 1)), dazu: wert(a.additive) === true })).filter(x => x.menge > 0);
                for (let k = 0; k < this.zahl; k++) {
                    const r = this.ruhe[k];
                    let p = r.p.slice(), q = r.q, s = r.g.slice();
                    for (const { e, menge, dazu } of an) {
                        const d = e.film.daten[k];
                        if (!d) continue;
                        const letzte = d.length / 10 - 1, i = Math.min(letzte, Math.floor(e.frame)), j = Math.min(letzte, i + 1), z = Math.min(1, e.frame - i), a = i * 10, b = j * 10, u = 1 - z;
                        const wq = zwischenQ([d[a + 3], d[a + 4], d[a + 5], d[a + 6]], [d[b + 3], d[b + 4], d[b + 5], d[b + 6]], z);
                        for (let c = 0; c < 3; c++) {
                            const wp = d[a + c] * u + d[b + c] * z, wg = d[a + 7 + c] * u + d[b + 7 + c] * z;
                            if (dazu) { p[c] += (wp - r.p[c]) * menge; s[c] *= 1 + (wg / (r.g[c] || 1) - 1) * menge; }
                            else { p[c] += (wp - p[c]) * menge; s[c] += (wg - s[c]) * menge; }
                        }
                        q = dazu ? malQ(q, zwischenQ([0, 0, 0, 1], malQ(this.umRuhe[k], wq), Math.min(1, menge))) : menge >= 1 ? wq : zwischenQ(q, wq, menge);
                    }
                    const m = this.welt[k], eltern = g[k].eltern;
                    if (eltern < 0) lageM(p, q, s, m); else mal4(this.welt[eltern], lageM(p, q, s, H1), m);
                    if (this.federn[k]) this.schwingen(k, dt);
                    const v = mal4(m, this.zurueck[k], H2), ab = (this.zeile * KNOCHEN_MAX + k) * 12;
                    for (let z = 0; z < 3; z++) for (let c = 0; c < 4; c++) knochenDaten[ab + z * 4 + c] = v[c * 4 + z];
                }
                knochenNeu = true;
                return true;
            }
            /** Wie bei flachen Figuren (Figur.schwingen im Renderer), nur mit drei Achsen */
            schwingen(k, dt) {
                const f = this.f.gerippe[k].feder, z = this.federn[k], m = this.welt[k], p = [m[12], m[13], m[14]], r = [0, 1, 2].map(i => m[i] * f.spitze[0] + m[i + 4] * f.spitze[1] + m[i + 8] * f.spitze[2]), lang = Math.hypot(...r) || 1;
                const q = zerlegen(m).q;
                if (z.ziel) {
                    const weg = minus(p, z.ziel.p);
                    if (f.schiebt) z.d = z.d.map((x, i) => x - weg[i] * f.traege[1]);
                    if (f.dreht) {
                        let d = malQ(q, [-z.ziel.q[0], -z.ziel.q[1], -z.ziel.q[2], z.ziel.q[3]]);
                        if (d[3] < 0) d = d.map(x => -x);
                        const zug = kreuz(r, weg).map(x => x / (lang * lang));
                        z.w = z.w.map((x, i) => x - (d[i] * 2 + Math.max(-1, Math.min(1, zug[i]))) * f.traege[0]);
                    }
                    const n = Math.max(1, Math.ceil(dt * 120)), t = dt / n, schwer = f.schwer || [0, 0, 0], dreh = f.schwer ? kreuz(r, schwer).map(x => x / lang) : [0, 0, 0];
                    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) {
                        if (f.dreht) { z.vw[a] = (z.vw[a] + (dreh[a] - Math.min(1e4, f.starr[0]) * z.w[a]) * t) / (1 + f.reibung[0] * t); z.w[a] += z.vw[a] * t; }
                        if (f.schiebt) { z.vd[a] = (z.vd[a] + (schwer[a] * lang - Math.min(1e4, f.starr[1]) * z.d[a]) * t) / (1 + f.reibung[1] * t); z.d[a] += z.vd[a] * t; }
                    }
                    const w = Math.hypot(...z.w), d = Math.hypot(...z.d);
                    if (w > f.grenze) { z.w = z.w.map(x => x * f.grenze / w); z.vw = [0, 0, 0]; }
                    if (d > f.weit) { z.d = z.d.map(x => x * f.weit / d); z.vd = [0, 0, 0]; }
                }
                z.ziel = { p, q };
                if (Math.hypot(...z.vw) * lang + Math.hypot(...z.vd) > lang * 0.003 || Math.hypot(...z.w) > 1e-3 && f.schwer == null) this.wach = true;
                const w = Math.hypot(...z.w);
                if (w > 1e-6) { const s = Math.sin(w / 2) / w, dreh = lageM([0, 0, 0], [z.w[0] * s, z.w[1] * s, z.w[2] * s, Math.cos(w / 2)], [1, 1, 1], H3), alt = H4; alt.set(m); alt[12] = alt[13] = alt[14] = 0; mal4(dreh, alt, m); m[12] = p[0]; m[13] = p[1]; m[14] = p[2]; }
                for (let i = 0; i < 3; i++) m[12 + i] += z.d[i];
            }
            halt4(name) { const x = this.f.halter.get(String(name)); return x && this.welt[x.knochen] ? mal4(this.welt[x.knochen], x.m) : null; }
            knochen(n) { const k = typeof n === 'number' ? n : this.f.gerippe.findIndex(x => x.name === String(n)); return this.f.gerippe[k] ? k : -1; }
            weg() { h.figuren.delete(this.o); }
        }
        const H1 = new Float32Array(16), H2 = new Float32Array(16), H3 = new Float32Array(16), H4 = new Float32Array(16);

        function knochenHochladen() {
            if (!knochenNeu || !knochenDaten) return;
            knochenNeu = false;
            gl.activeTexture(gl.TEXTURE0);
            if (!knochenTex) {
                knochenTex = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, knochenTex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, KNOCHEN_MAX * 3, knochenDaten.length / (KNOCHEN_MAX * 12), 0, gl.RGBA, gl.FLOAT, null);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            }
            gl.bindTexture(gl.TEXTURE_2D, knochenTex);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, KNOCHEN_MAX * 3, gerippe.length, gl.RGBA, gl.FLOAT, knochenDaten);
        }

        // -------------------------------------------------- Kamera und Fahrten

        const fahrten = new Map();          // Kamera-Objekt → ihre Fahrten
        const eigene = { eye: null, center: null, up: null, fov: null };        // vom Skript gesetzt
        R.fahrtenLesen = () => {
            alteFahrten();
            for (const o of h.objekte()) if (o?.camera && typeof o.path === 'string' && h.paket()?.has(o.path)) try {
                const l = (h.json(h.paket().get(o.path)).paths || []).filter(p => p && p.visible !== false && p.eye && p.center);
                if (l.length) fahrten.set(o, { liste: l, nr: -1, t: 0, offen: [] });
            } catch { /* dann steht die Kamera eben */ }
        };
        /** Ältere Szenen: Fahrten der eingebauten Kamera, je Punkt Zeit in Sekunden, Auge, Ziel und oben */
        function alteFahrten() {
            const liste = [];
            for (const pfad of h.szene().camera?.paths || []) if (typeof pfad === 'string' && h.paket()?.has(pfad)) try {
                for (const p of h.json(h.paket().get(pfad)).paths || []) {
                    const t = (p.transforms || []).filter(x => x?.eye && x.center), lang = zahl(t.at(-1)?.timestamp, 0) || zahl(p.duration, 5);
                    if (!t.length) continue;
                    const k = n => Object.fromEntries([0, 1, 2].map(i => [`c${i}`, t.map(x => ({ frame: zahl(x.timestamp, 0), value: vektor(x[n], n === 'up' ? [0, 1, 0] : [0, 0, 0])[i] }))]));
                    liste.push({ eye: k('eye'), center: k('center'), up: k('up'), options: { length: lang, fps: 1 } });
                }
            } catch { /* dann steht die Kamera eben */ }
            if (liste.length) fahrten.set(SZENE, { liste, nr: -1, t: 0, offen: [] });
        }
        const SZENE = { queuemode: 'sequential', get fov() { return allgemein.fov; } };
        const punkte = new WeakMap();
        function kurve(k, f, sonst) {
            if (!Array.isArray(k) || !k.length) return sonst;
            let l = punkte.get(k);
            if (!l) punkte.set(k, l = k.filter(p => p && Number.isFinite(p.frame)).sort((a, b) => a.frame - b.frame));
            const i = l.findIndex(p => p.frame > f);
            if (i < 0) return zahl(l.at(-1)?.value, sonst);
            if (!i) return zahl(l[0].value, sonst);
            const a = l[i - 1], b = l[i], t = (f - a.frame) / (b.frame - a.frame), w = a.front?.enabled || b.back?.enabled ? t * t * (3 - 2 * t) : t;
            return a.value + (b.value - a.value) * w;
        }
        const ort3 = (k, f, sonst) => ['c0', 'c1', 'c2'].map((c, i) => kurve(k?.[c], f, sonst[i]));
        function fahren(o, dt) {
            const z = fahrten.get(o);
            if (!z) return null;
            const lang = p => Math.max(0.1, zahl(p.options?.length, 1)) / Math.max(1, zahl(p.options?.fps, 30));
            if (z.nr < 0 || z.t >= lang(z.liste[z.nr])) {
                if (z.nr >= 0 && !z.offen.length && wert(o.repeatsequence) === false) z.t = lang(z.liste[z.nr]);
                else {
                    if (!z.offen.length) { z.offen = z.liste.map((_, i) => i); if (o.queuemode === 'random') for (let i = z.offen.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [z.offen[i], z.offen[j]] = [z.offen[j], z.offen[i]]; } if (z.offen.length > 1 && z.offen[0] === z.nr) z.offen.push(z.offen.shift()); }
                    z.nr = z.offen.shift();
                    z.t = 0;
                }
            }
            const p = z.liste[z.nr], f = Math.min(zahl(p.options?.length, 1), z.t * Math.max(1, zahl(p.options?.fps, 30)));
            z.t += dt;
            return { eye: ort3(p.eye, f, [0, 0, 0]), center: ort3(p.center, f, [0, 0, -1]), up: ort3(p.up, f, [0, 1, 0]), fov: kurve(p.fov, f, zahl(o.fov, 50)) };
        }
        /** Die Kamera, die gerade gilt: die erste sichtbare Kamera der Szene, sonst die eingebaute (Skripte dürfen sie stellen) */
        const kameraObjekt = () => h.objekte().find(o => o?.camera && h.kette(o).every(x => sichtbar(x.visible)));
        function kameraRechnen(dt) {
            const o = kameraObjekt();
            let k = o && fahren(o, dt);
            if (o && !k) {
                const m = welt4(o), p = [m[12], m[13], m[14]], vor = eins([m[8], m[9], m[10]]);
                k = { eye: p, center: minus(p, vor), up: [m[4], m[5], m[6]], fov: zahl(o.fov, 50) / Math.max(0.05, zahl(o.zoom, 1)) };
            }
            if (!k && !eigene.eye) k = fahren(SZENE, dt);
            if (!k) { const c = h.szene().camera || {}; k = { eye: eigene.eye || vektor(c.eye, [0, 0, 1]), center: eigene.center || vektor(c.center, [0, 0, 0]), up: eigene.up || vektor(c.up, [0, 1, 0]), fov: eigene.fov || zahl(allgemein.fov, 50) }; }
            if (![...k.eye, ...k.center, ...k.up, k.fov].every(Number.isFinite) || Math.hypot(...minus(k.eye, k.center)) < 1e-6) k = { eye: [0, 1, 5], center: [0, 1, 0], up: [0, 1, 0], fov: 50 };
            return k;
        }
        R.kameraLesen = () => jetzt.k || kameraRechnen(0);
        R.kameraSetzen = t => { for (const n of ['eye', 'center', 'up']) if (t?.[n] && [t[n].x, t[n].y, t[n].z].every(Number.isFinite)) eigene[n] = [t[n].x, t[n].y, t[n].z]; if (Number(t?.fov) > 0) eigene.fov = Number(t.fov); };

        const jetzt = { k: null, sicht: EINS(), auge: [0, 0, 0], rechts: [1, 0, 0], oben: [0, 1, 0], vor: [0, 0, -1] };
        /** Neues Bild: Kamera stellen. Muss vor allem anderen laufen. */
        R.bild = (dt, verh) => {
            bildNr++;
            if (!R.perspektive) return;
            const k = jetzt.k = kameraRechnen(dt), blick = blickM(k.eye, k.center, k.up);
            // Hochkant bliebe von einer breit gebauten Szene nur ein schmaler Streifen: den Blick weiter öffnen.
            const grad = verh < 1 ? Math.min(110, Math.atan(Math.tan(Math.min(170, k.fov) * Math.PI / 360) / verh ** 0.65) * 360 / Math.PI) : k.fov;
            const bild = weitwinkel(grad, verh, Math.max(0.02, zahl(allgemein.nearz, 0.1)), Math.min(50000, zahl(allgemein.farz, 10000)));
            // Nur nach oben: Der Himmel geht meistens weiter, der Boden hört oft auf.
            if (verh < 1) bild[9] = 1 - 1.04 * Math.tan(Math.min(170, k.fov) * Math.PI / 360) / Math.tan(grad * Math.PI / 360);
            if (bild[9] < 0) bild[9] = 0;
            mal4(bild, blick, jetzt.sicht);
            Object.assign(jetzt, { auge: k.eye, rechts: [blick[0], blick[4], blick[8]], oben: [blick[1], blick[5], blick[9]], vor: [-blick[2], -blick[6], -blick[10]], fov: k.fov });
        };
        /** Flache Ebene im Raum → 3×3-Matrix für die Shader der Bilder und die Tiefe dazu */
        R.ebene = (o, b, hoehe, versatz = [0, 0]) => {
            const m = mal4(jetzt.sicht, welt4(o)), [vx, vy] = versatz, w = i => m[12 + i] + m[i] * vx + m[4 + i] * vy;
            return { m: new Float32Array([m[0] * b, m[1] * b, m[3] * b, m[4] * hoehe, m[5] * hoehe, m[7] * hoehe, w(0), w(1), w(3)]), tief: new Float32Array([m[2] * b, m[6] * hoehe, w(2)]) };
        };

        // -------------------------------------------------- Licht

        function lichterSammeln() {
            const l = [];
            for (const o of h.objekte()) {
                if (!o?.light || !h.kette(o).every(x => sichtbar(x.visible))) continue;
                const m = welt4(o), hell = zahl(o.intensity, 1), farbe = vektor(o.color, [1, 1, 1]).map(x => x * hell);
                if (hell <= 0) continue;
                if (/directional/.test(o.light)) l.push({ o, sonne: true, ort: eins([-m[0], -m[1], -m[2]]), weit: 0, farbe, scharf: 1, wirft: o.castshadow === true, rang: 1e9 });       // scheint entlang ihrer x-Achse
                else { const p = [m[12], m[13], m[14]], g = R.perspektive ? Math.hypot(m[0], m[1], m[2]) : 1, weit = Math.max(1e-3, zahl(o.radius, 1)) * (o.parent != null ? 1 : g); l.push({ o, ort: p, weit, farbe, scharf: Math.max(0.01, zahl(o.exponent, 2)), rang: (farbe[0] + farbe[1] + farbe[2]) * weit / (1 + Math.hypot(...minus(p, jetzt.auge))) }); }
            }
            l.sort((a, b) => b.rang - a.rang);
            const i = l.findIndex(x => x.sonne && x.wirft);
            if (i > 0) l.unshift(...l.splice(i, 1));        // Schatten hat nur das erste Licht
            return l.slice(0, LICHTER);
        }

        // -------------------------------------------------- Schatten der Sonne

        const schatten = { tex: null, puffer: null, n: 0, m: EINS(), an: false, punkt: 0 };
        function schattenZeichnen(sonne, modelle) {
            const n = TOUCH || stufe > 2 ? 1024 : 2048;
            if (schatten.n !== n) {
                if (schatten.tex) gl.deleteTexture(schatten.tex);
                schatten.n = n;
                schatten.tex = gl.createTexture();
                schatten.puffer ||= gl.createFramebuffer();
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, schatten.tex);
                gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, n, n);
                for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
                gl.bindFramebuffer(gl.FRAMEBUFFER, schatten.puffer);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, schatten.tex, 0);
            }
            // Ein Würfel um das, was vor der Kamera liegt. Auf ganze Punkte gerundet, sonst flimmern die Ränder beim Fahren.
            const r = Math.max(4, Math.min(60, zahl(sonne.o.cascadedistance1, 20) * 0.7)), abstand = Math.hypot(...minus(jetzt.k.center, jetzt.auge));
            const weit = Math.max(r * 0.85, Math.min(abstand, r * 3)), mitte = jetzt.auge.map((x, i) => x + jetzt.vor[i] * weit), licht = blickM(sonne.ort, [0, 0, 0], [0, 1, 0]), schritt = 2 * r / n;
            const m = [0, 1, 2].map(i => licht[i] * mitte[0] + licht[i + 4] * mitte[1] + licht[i + 8] * mitte[2]);
            licht[12] = -Math.round(m[0] / schritt) * schritt; licht[13] = -Math.round(m[1] / schritt) * schritt; licht[14] = -m[2];
            mal4(gerade(r, -r * 3, r * 3), licht, schatten.m);
            schatten.punkt = schritt;
            gl.bindFramebuffer(gl.FRAMEBUFFER, schatten.puffer);
            gl.viewport(0, 0, n, n);
            gl.enable(gl.DEPTH_TEST);
            gl.depthMask(true);
            gl.depthFunc(gl.LEQUAL);
            gl.clear(gl.DEPTH_BUFFER_BIT);
            gl.disable(gl.BLEND);
            gl.disable(gl.CULL_FACE);
            for (const d of modelle) {
                if (d.o.castshadow === false) continue;
                const w = welt4(d.o), [x, y, z, rr] = kugel(d, w), s = schatten.m, cx = s[0] * x + s[4] * y + s[8] * z + s[12], cy = s[1] * x + s[5] * y + s[9] * z + s[13];
                if (Math.abs(cx) > 1 + rr / r || Math.abs(cy) > 1 + rr / r) continue;
                for (const t of d.netz.teile) if (t.stoff.wurf) teilZeichnen(d, t, t.stoff.wurf, w, schatten.m, null);
            }
        }

        // -------------------------------------------------- Schatten von Punktlichtern (Feuer, Lampen)

        /* Ein Punktlicht leuchtet in alle Richtungen, also sechs Karten als Würfel. Das kostet, darum hat nur das wichtigste Licht eine, und Laub wirft darin keinen Schatten. */
        const PUNKT_N = TOUCH ? 384 : 512, wirftPunkt = o => Boolean(o?.light) && o.castshadow === true && !/directional/.test(o.light), punkt = { tex: null, puffer: null, o: null, ort: [0, 0, 0], weit: 1, nr: -1, wann: -9 };
        const SEITEN = [[[1, 0, 0], [0, -1, 0]], [[-1, 0, 0], [0, -1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, -1, 0]], [[0, 0, -1], [0, -1, 0]]];
        function punktKarte() {
            if (punkt.tex) return;
            punkt.tex = gl.createTexture();
            punkt.puffer = gl.createFramebuffer();
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_CUBE_MAP, punkt.tex);
            gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.DEPTH_COMPONENT24, PUNKT_N, PUNKT_N);
            for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_CUBE_MAP, a, b);
            gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
        }
        /** Welches Licht bekommt Schatten? Wer ihn hat, behält ihn, sonst springt er beim Schwenken. → gibt es einen? */
        function punktSchatten(modelle) {
            punkt.nr = -1;
            if (!R.perspektive || stufe > 4) return false;
            const da = licht.filter(l => wirftPunkt(l.o)), l = da.find(l => l.o === punkt.o) || da[0];
            if (!l) return false;
            punktKarte();
            punkt.nr = licht.indexOf(l);
            // Jedes zweite Bild reicht. Die Karte merkt sich, wo das Licht dabei war.
            if (punkt.o === l.o && bildNr - punkt.wann < 2) return true;
            Object.assign(punkt, { o: l.o, ort: l.ort, weit: l.weit, wann: bildNr });
            karteZeichnen(punkt, modelle);
            return true;
        }
        function karteZeichnen(k, modelle) {
            const wirft = t => t.stoff.wurf && !t.stoff.laub;
            const nah = modelle.flatMap(d => {
                if (d.o.castshadow === false || !d.netz.teile.some(wirft)) return [];
                const w = welt4(d.o), [x, y, z, r] = kugel(d, w);
                return Math.hypot(x - k.ort[0], y - k.ort[1], z - k.ort[2]) < k.weit + r ? [{ d, w }] : [];
            });
            const blick = weitwinkel(90, 1, k.weit * 0.04, k.weit);
            gl.bindFramebuffer(gl.FRAMEBUFFER, k.puffer);
            gl.viewport(0, 0, PUNKT_N, PUNKT_N);
            gl.enable(gl.DEPTH_TEST);
            gl.depthMask(true);
            gl.depthFunc(gl.LEQUAL);
            gl.disable(gl.BLEND);
            gl.disable(gl.CULL_FACE);
            SEITEN.forEach(([vor, oben], i) => {
                const m = mal4(blick, blickM(k.ort, k.ort.map((x, a) => x + vor[a]), oben));
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, k.tex, 0);
                gl.clear(gl.DEPTH_BUFFER_BIT);
                for (const { d, w } of nah) if (imBild(d, w, m)) for (const t of d.netz.teile) if (wirft(t)) teilZeichnen(d, t, t.stoff.wurf, w, m, null);
            });
        }

        // -------------------------------------------------- Eigenes Bild mit Tiefe

        let stufe = 0;                      // 0 = volle Schärfe. Kommt die Bildrate nicht mit, wird nur der 3D-Teil gröber.
        const STUFEN = [[1, 4], [1, 2], [0.85, 2], [0.7, 2], [0.55, 0], [0.42, 0]], bildRaum = { b: 0, h: 0, art: -1 }, groessteProbe = gl.getParameter(gl.MAX_SAMPLES);
        R.leichter = () => { if (stufe >= STUFEN.length - 1) return false; stufe++; return true; };
        R.stufe = () => stufe;
        function bildAnpassen(breite, hoehe) {
            const [teil, proben] = STUFEN[stufe], b = Math.max(16, Math.round(breite * teil)), hh = Math.max(16, Math.round(hoehe * teil)), z = bildRaum, n = Math.min(proben, groessteProbe);
            if (z.b === b && z.h === hh && z.art === n) return z;
            for (const x of [z.farbe, z.tiefe]) if (x) gl.deleteRenderbuffer(x);
            if (z.tex) gl.deleteTexture(z.tex);
            z.puffer ||= gl.createFramebuffer(); z.glatt ||= gl.createFramebuffer();
            Object.assign(z, { b, h: hh, art: n, tex: gl.createTexture(), farbe: null, tiefe: gl.createRenderbuffer(), leer: true });
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, z.tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, b, hh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            for (const [a, w] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, w);
            gl.bindFramebuffer(gl.FRAMEBUFFER, z.puffer);
            gl.bindRenderbuffer(gl.RENDERBUFFER, z.tiefe);
            gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, b, hh);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z.tiefe);
            if (n) {
                z.farbe = gl.createRenderbuffer();
                gl.bindRenderbuffer(gl.RENDERBUFFER, z.farbe);
                gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA8, b, hh);
                gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, z.farbe);
            } else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, z.tex, 0);
            gl.bindFramebuffer(gl.FRAMEBUFFER, z.glatt);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, z.tex, 0);
            return z;
        }

        /** Spiegelung am Boden (y = 0), wie sie manche Shader als „_rt_Reflection“ lesen: die Szene noch einmal auf dem Kopf, in halber Größe. */
        const spiegel = { textur: { bilder: [{ tex: null, u: 1, v: 1 }], b: 1, h: 1 }, puffer: null, tiefe: null };
        function spiegeln(modelle, breite, hoehe) {
            const b = Math.max(16, breite >> 1), hh = Math.max(16, hoehe >> 1), t = spiegel.textur;
            if (t.b !== b || t.h !== hh) {
                if (t.bilder[0].tex) { gl.deleteTexture(t.bilder[0].tex); gl.deleteRenderbuffer(spiegel.tiefe); }
                Object.assign(t, { b, h: hh });
                t.bilder[0].tex = gl.createTexture();
                spiegel.puffer ||= gl.createFramebuffer();
                spiegel.tiefe = gl.createRenderbuffer();
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, t.bilder[0].tex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, b, hh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                for (const [a, w] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, w);
                gl.bindFramebuffer(gl.FRAMEBUFFER, spiegel.puffer);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.bilder[0].tex, 0);
                gl.bindRenderbuffer(gl.RENDERBUFFER, spiegel.tiefe);
                gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, b, hh);
                gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, spiegel.tiefe);
            }
            const { sicht, auge } = jetzt, kopf = EINS();
            kopf[5] = -1;
            jetzt.sicht = mal4(sicht, kopf);
            jetzt.auge = [auge[0], -auge[1], auge[2]];
            gl.bindFramebuffer(gl.FRAMEBUFFER, spiegel.puffer);
            gl.viewport(0, 0, b, hh);
            gl.depthMask(true);
            gl.depthFunc(gl.LEQUAL);
            gl.clearColor(...vektor(allgemein.clearcolor, [0, 0, 0]), 1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            const teile = [], spaet = [];
            for (const d of modelle) {
                const w = welt4(d.o);
                if (!imBild(d, w)) continue;
                lageMerken(d, w);
                d.gespiegelt = !d.gespiegelt;
                for (const t of d.netz.teile) if (!t.stoff.eigen?.spiegelt) (durchsichtig(t) ? spaet : teile).push({ d, t, w, vorne: 0 });
            }
            ordnen(teile, spaet);
            gl.disable(gl.BLEND);
            for (const x of teile) { gl.depthMask(x.t.stoff.tiefeSchreiben); teilZeichnen(x.d, x.t, x.t.stoff.prog[0], x.w, jetzt.sicht, true); }
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            for (const x of spaet) { gl.depthMask(x.t.stoff.tiefeSchreiben && x.t.stoff.art === 'translucent'); teilZeichnen(x.d, x.t, x.t.stoff.prog[0], x.w, jetzt.sicht, true); }
            gl.depthMask(true);
            Object.assign(jetzt, { sicht, auge });
        }
        const durchsichtig = t => t.stoff.art === 'translucent' || t.stoff.art === 'additive';
        /** Lage, Lichter und Entfernung eines Modells für dieses Bild */
        function lageMerken(d, w) {
            const [x, y, z, r] = kugel(d, w);
            d.weg = Math.hypot(x - jetzt.auge[0], y - jetzt.auge[1], z - jetzt.auge[2]);
            d.licht = licht.reduce((m, l, i) => l.weit && Math.hypot(l.ort[0] - x, l.ort[1] - y, l.ort[2] - z) > l.weit + r ? m : m | 1 << i, 0);
            d.gespiegelt = w[0] * (w[5] * w[10] - w[6] * w[9]) - w[1] * (w[4] * w[10] - w[6] * w[8]) + w[2] * (w[4] * w[9] - w[5] * w[8]) < 0;
            return Math.max(0, d.weg - r) + r * 0.2;        // Großes wie Himmel und Boden zuletzt
        }
        function ordnen(teile, spaet) {
            // Was keine Tiefe prüft oder schreibt (Himmel, Hintergrund), kommt in seiner Reihenfolge zuerst.
            const hinten = x => !x.t.stoff.tiefe || !x.t.stoff.tiefeSchreiben;
            // Dann von vorne nach hinten: Was verdeckt ist, muss die Grafikkarte nicht beleuchten. Ausgestanztes danach, es kann das schlechter.
            teile.sort((a, b) => hinten(b) - hinten(a) || (hinten(a) ? 0 : (a.t.stoff.art === 'alphatocoverage') - (b.t.stoff.art === 'alphatocoverage') || a.vorne - b.vorne));
            // Durchsichtige Modelle hintereinander: das fernste zuerst. Bilder und Teilchen dazwischen bleiben an ihrem Platz.
            for (let i = 0; i < spaet.length; i++) if (spaet[i].t && R.perspektive) {
                let bis = i;
                while (spaet[bis]?.t) bis++;
                spaet.splice(i, bis - i, ...spaet.slice(i, bis).sort((a, b) => b.d.weg - a.d.weg));
                i = bis;
            }
        }

        /** Mitte und Radius eines Modells in der Szene */
        function kugel(d, w) {
            const [x, y, z] = d.netz.mitte, g = Math.max(Math.hypot(w[0], w[1], w[2]), Math.hypot(w[4], w[5], w[6]), Math.hypot(w[8], w[9], w[10]));
            return [w[0] * x + w[4] * y + w[8] * z + w[12], w[1] * x + w[5] * y + w[9] * z + w[13], w[2] * x + w[6] * y + w[10] * z + w[14], d.netz.radius * g * (d.figur ? 1.8 : 1.05)];
        }
        function imBild(d, w, m = jetzt.sicht) {
            const [x, y, z, r] = kugel(d, w);
            for (const [i, v] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1]]) {
                const a = m[3] + v * m[i], b = m[7] + v * m[4 + i], c = m[11] + v * m[8 + i];
                if (a * x + b * y + c * z + m[15] + v * m[12 + i] < -r * Math.hypot(a, b, c)) return false;
            }
            return true;
        }

        const NULL4 = [0, 0, 0, 0];
        let licht = [], weiss = null, punktAn = false;
        function binden(platz, t) {
            gl.activeTexture(gl.TEXTURE0 + platz);
            gl.bindTexture(gl.TEXTURE_2D, t?.tex || weiss.bilder[0].tex);
        }
        /** Was für alle Teile mit demselben Programm gleich bleibt, einmal je Bild */
        function bildWerte(p, sicht) {
            gl.useProgram(p.p);
            if (p.raumNr === bildNr && p.raumSicht === sicht) return;
            p.raumNr = bildNr; p.raumSicht = sicht;
            gl.uniformMatrix4fv(p.ort('sicht'), false, sicht);
            for (const [n, i] of [['bild', 0], ['woelbung', 1], ['maske', 2], ['verlauf', 3], ['knochen', 4], ['schatten', 9], ['punktKarte', 10]]) if (p.ort(n)) gl.uniform1i(p.ort(n), i);
            gl.uniform3fv(p.ort('auge'), jetzt.auge);
            gl.uniform1f(p.ort('flach'), R.perspektive ? 0 : 1);
            gl.uniform3f(p.ort('blickrichtung'), 0, 0, 1);
            gl.uniform3fv(p.ort('boden'), vektor(allgemein.ambientcolor, [0.3, 0.3, 0.3]));
            gl.uniform3fv(p.ort('himmel'), vektor(allgemein.skylightcolor, [0.3, 0.3, 0.3]));
            gl.uniform1i(p.ort('lichter'), licht.length);
            licht.forEach((l, i) => { gl.uniform4f(p.ort(`lichtOrt[${i}]`), ...l.ort, l.weit); gl.uniform4f(p.ort(`lichtFarbe[${i}]`), ...l.farbe, l.scharf); });
            if (p.ort('nebel')) {
                gl.uniform4f(p.ort('nebel'), zahl(allgemein.fogdistancestart, 0), zahl(allgemein.fogdistanceend, 100), zahl(allgemein.fogdistancestartdensity, 0), zahl(allgemein.fogdistanceenddensity, 1));
                gl.uniform3fv(p.ort('nebelFarbe'), vektor(allgemein.fogdistancecolor, [0, 0, 0]));
            }
            if (p.ort('schattenAn')) gl.uniform1i(p.ort('schattenAn'), schatten.an ? 1 : 0);
            if (p.ort('punktNr')) {
                gl.uniform1i(p.ort('punktNr'), punkt.nr);
                gl.uniform4f(p.ort('punktOrt'), ...punkt.ort, punkt.weit);
            }
            if (p.ort('schattenM')) { gl.uniformMatrix4fv(p.ort('schattenM'), false, schatten.m); gl.uniform1f(p.ort('schattenPunkt'), schatten.punkt); }
        }
        function teilZeichnen(d, t, p, w, sicht, ganz) {
            if (t.stoff.eigen) { eigenZeichnen(d, t, w); return; }
            const s = t.stoff, b = s.bild.bilder[0], uhr = h.uhr();
            bildWerte(p, sicht);
            gl.uniformMatrix4fv(p.ort('welt'), false, w);
            binden(0, b);
            const rolle = s.rollt ? vektor(s.w.uvscrollspeed, [0, 0]) : NULL4;
            gl.uniform4f(p.ort('bildAus'), b?.u || 1, b?.v || 1, rolle[0] * uhr % 1, rolle[1] * uhr % 1);
            const f = vektor(s.w.color, [1, 1, 1]), hell = zahl(s.w.brightness, 1), deck = zahl(s.w.alpha, 1) * zahl(d.o.alpha, 1);
            gl.uniform4f(p.ort('farbton'), f[0] * hell, f[1] * hell, f[2] * hell, s.art === 'normal' ? 1 : deck);
            if (d.figur) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, knochenTex); gl.uniform1i(p.ort('zeile'), d.figur.zeile); }
            if (s.laub) {
                const hoch = Math.min(d.netz.hoch, Math.max(0.01, zahl(s.w.foliageheight, 5)));
                gl.uniform4f(p.ort('laub'), uhr * zahl(s.w.foliagespeedbase, 1), uhr * zahl(s.w.foliagespeedleaves, 5), zahl(s.w.strengthbase, 0.04), zahl(s.w.strengthleaves, 0.015));
                gl.uniform4f(p.ort('laubMass'), hoch, zahl(s.w.foliagephase, 0), zahl(s.w.foliagescale, 3) / hoch * 4, zahl(s.w.scrolldirection, 0));
                gl.uniform1i(p.ort('laubArt'), s.uvmodus);
            }
            if (ganz) {
                if (s.woelbung) binden(1, s.woelbung.bilder[0]);
                if (s.maske) binden(2, s.maske.bilder[0]);
                if (s.verlauf) binden(3, s.verlauf.bilder[0]);
                gl.uniform1i(p.ort('lichtMaske'), d.licht);
                gl.uniform4f(p.ort('stoff'), zahl(s.w.roughness, 0.7), zahl(s.w.metallic, 0), zahl(s.w.rimamount, 2), zahl(s.w.rimexponent, 4));
                if (p.ort('glut')) { const g = vektor(s.w.emissivecolor, [1, 1, 1]), e = zahl(s.w.emissivebrightness, 1); gl.uniform3f(p.ort('glut'), g[0] * e, g[1] * e, g[2] * e); }
                zustand(d, t);
            }
            gl.bindVertexArray(d.netz.vao);
            gl.drawElements(gl.TRIANGLES, t.zahl, d.netz.art, t.ab * d.netz.je);
        }

        /** Eine Reihe von Ebenen im Raum. Erst alles Feste, dann Durchsichtiges, Teilchen und Bilder in ihrer Reihenfolge.
         *  anders(d, breite, hoehe) zeichnet, was kein Modell ist. Danach liegt das Ergebnis auf `ziel`. */
        R.zeichnen = (liste, breite, hoehe, ziel, erste, anders, setzeAusgabe) => {
            weiss = R.weiss;
            const modelle = liste.filter(d => d.netz);
            if (!R.perspektive) {
                // Flache Szene: dieselbe Kamera wie die Bilder, dazu die Tiefe. Pixel der Szene sind hier Längen.
                const k = h.kamera2d();
                jetzt.sicht.set([k[0], 0, 0, 0, 0, k[4], 0, 0, 0, 0, -1e-4, 0, k[6], k[7], 0, 1]);
                jetzt.auge = [0, 0, 1e5];
            }
            licht = lichterSammeln();
            knochenHochladen();
            const sonne = licht[0]?.sonne && licht[0].wirft && stufe < 5 && R.perspektive;
            schatten.an = Boolean(sonne);
            if (sonne && erste) schattenZeichnen(licht[0], modelle);
            if (erste) punktAn = punktSchatten(modelle);
            const karten = sonne || punktAn ? 1 : 0;
            if (erste && R.perspektive && modelle.some(d => d.netz.teile.some(t => t.stoff.eigen?.spiegelt))) spiegeln(modelle, breite, hoehe);
            const z = bildAnpassen(breite, hoehe);
            setzeAusgabe(z.puffer);
            gl.bindFramebuffer(gl.FRAMEBUFFER, z.puffer);
            gl.viewport(0, 0, z.b, z.h);
            gl.clearColor(0, 0, 0, 0);
            gl.depthMask(true);
            gl.clear(erste || z.leer ? gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT);
            z.leer = false;
            gl.depthFunc(gl.LEQUAL);
            gl.activeTexture(gl.TEXTURE9);
            gl.bindTexture(gl.TEXTURE_2D, sonne ? schatten.tex : null);
            if (punkt.tex) { gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_CUBE_MAP, punkt.tex); }
            const teile = [], spaet = [];
            for (const d of liste) {
                if (!d.netz) { spaet.push({ d }); continue; }
                let w = welt4(d.o);
                if (!R.perspektive) { const [x, y] = h.versatz2d(d.o); if (x || y) { w = Float32Array.from(w); w[12] += x; w[13] += y; } }
                else if (!imBild(d, w)) continue;
                const vorne = lageMerken(d, w);
                for (const t of d.netz.teile) {
                    const spaeter = durchsichtig(t);
                    if (spaeter && !t.stoff.eigen && zahl(t.stoff.w.alpha, 1) * zahl(d.o.alpha, 1) <= 0.002) continue;         // unsichtbare Hilfsflächen sollen auch nichts verdecken
                    (spaeter ? spaet : teile).push({ d, t, w, vorne });
                }
            }
            ordnen(teile, spaet);
            gl.disable(gl.BLEND);
            for (const { d, t, w } of teile) {
                const stanzt = t.stoff.art === 'alphatocoverage';
                if (stanzt && z.art) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
                gl.depthMask(t.stoff.tiefeSchreiben);
                teilZeichnen(d, t, t.stoff.prog[karten], w, jetzt.sicht, true);
                if (stanzt && z.art) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
            }
            gl.enable(gl.BLEND);
            for (const { d, t, w } of spaet) {
                if (d.netz) {
                    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                    gl.depthMask(t.stoff.tiefeSchreiben && t.stoff.art === 'translucent');
                    teilZeichnen(d, t, t.stoff.prog[karten], w, jetzt.sicht, true);
                    continue;
                }
                gl.disable(gl.CULL_FACE);
                gl.depthMask(false);
                if (d.tiefePruefen === false) gl.disable(gl.DEPTH_TEST); else gl.enable(gl.DEPTH_TEST);
                anders(d, z.b, z.h);
                gl.enable(gl.BLEND);
            }
            gl.disable(gl.DEPTH_TEST);
            gl.disable(gl.CULL_FACE);
            gl.depthMask(true);
            gl.bindVertexArray(null);
            if (z.art) {
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, z.puffer);
                gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, z.glatt);
                gl.blitFramebuffer(0, 0, z.b, z.h, 0, 0, z.b, z.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            }
            setzeAusgabe(ziel);
            gl.bindFramebuffer(gl.FRAMEBUFFER, ziel);
            gl.viewport(0, 0, breite, hoehe);
            gl.enable(gl.BLEND);
            gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            h.ganzesBild(h.KOPIEREN, z.tex, h.GESPIEGELT);
        };
        /** Lage für Teilchen mit eigenem Shader: Achsen der Kamera und ihr Ort, gesehen vom Teilchen aus */
        R.teilchenLage = o => {
            const w = welt4(o), dreh = v => eins([0, 4, 8].map(i => (w[i] * v[0] + w[i + 1] * v[1] + w[i + 2] * v[2]) / (Math.hypot(w[i], w[i + 1], w[i + 2]) || 1))), u = umkehr4(w), a = jetzt.auge;
            return { welt: w, alles: mal4(jetzt.sicht, w), rechts: dreh(jetzt.rechts), oben: dreh(jetzt.oben), vorn: dreh(jetzt.vor.map(x => -x)), auge: [0, 1, 2].map(i => u[i] * a[0] + u[i + 4] * a[1] + u[i + 8] * a[2] + u[i + 12]) };
        };
        /** Teilchen im Raum: die Daten kommen vom Renderer, hier nur Kamera und Lage */
        R.teilchen = (o, frag) => {
            const p = h.programm(TEILCHEN_V, frag);
            gl.useProgram(p.p);
            gl.uniformMatrix4fv(p.ort('welt'), false, welt4(o));
            gl.uniformMatrix4fv(p.ort('sicht'), false, jetzt.sicht);
            gl.uniform3fv(p.ort('rechts'), jetzt.rechts);
            gl.uniform3fv(p.ort('oben'), jetzt.oben);
            return p;
        };
        return R;
    }

    return { modellLesen, bauen };
};
