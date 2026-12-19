/* AstrieOS – Astrie Wallpaper: Effekte aus dem Workshop. Übersetzt die Shader einer Szene in WebGL2 (GLSL ES 3.00).
 *
 *   window.SzenenShader()   → { uebersetzen(vert, frag, schalter, gefuellt, datei), vorgaben(vert, frag) }. Der Quelltext wird wie der
 *                             Renderer in die Seite der Szene geschrieben (Szenen_renderer.js) und benutzt nichts von außen.
 *
 * Warum ein richtiger Übersetzer? Die Shader sind in einer Mischung aus GLSL und HLSL geschrieben und nehmen es mit Typen nicht genau:
 * `float x = 9 * y`, `int i = step(a, b)`, `(tiefe < 0.6) * 6.0`, vec4 × vec3. WebGL lehnt jede dieser Zeilen ab. Darum: Zeichen lesen,
 * Schalter (#if) auswerten, Baum bauen, Typen bestimmen, beim Schreiben Umwandlungen einsetzen.
 *
 * Aus Wallpaper Engine ist nichts kopiert. Die Shader liegen im Paket der Szene und bleiben dort. Die Kopfdateien (common.h usw.) gibt
 * es nicht im Paket: Unter KOPF stehen eigene Fassungen mit denselben Namen. Fehlt ein Name, scheitert nur dieser eine Effekt.
 *
 * Alle Namen aus fremden Shadern bekommen ein `x_` davor. So stoßen sie nie mit GLSL-Wörtern oder unseren eigenen Namen zusammen. */
window.SzenenShader = function () {
    'use strict';

    // ================================================================== Kopfdateien

    const MISCHUNG = {
        1: 'min(a, b)', 2: 'a * b', 3: 'max(1.0 - (1.0 - a) / max(b, 1e-4), 0.0)', 4: 'max(a + b - 1.0, 0.0)', 5: 'a * b', 6: 'max(a, b)', 7: '1.0 - (1.0 - a) * (1.0 - b)',
        8: 'min(a / max(1.0 - b, 1e-4), 1.0)', 9: 'min(a + b, 1.0)', 10: 'max(a, b)', 11: 'mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, a))',
        12: 'BlendSoftLight(a, b)', 13: 'mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, b))',
        14: 'mix(max(1.0 - (1.0 - a) / max(2.0 * b, 1e-4), 0.0), min(a / max(2.0 - 2.0 * b, 1e-4), 1.0), step(0.5, b))', 15: 'clamp(a + 2.0 * b - 1.0, 0.0, 1.0)',
        16: 'mix(min(a, 2.0 * b), max(a, 2.0 * b - 1.0), step(0.5, b))', 17: 'step(1.0, a + b)', 18: 'abs(a - b)', 19: 'a + b - 2.0 * a * b', 20: 'max(a + b - 1.0, 0.0)',
        21: 'min(a * a / max(1.0 - b, 1e-4), 1.0)', 22: 'min(b * b / max(1.0 - a, 1e-4), 1.0)', 23: 'min(a, b) - max(a, b) + 1.0', 24: '(a + b) * 0.5', 25: '1.0 - abs(1.0 - a - b)',
        26: 'hsv2rgb(vec3(rgb2hsv(b).x, rgb2hsv(a).yz))', 27: 'hsv2rgb(vec3(rgb2hsv(a).x, rgb2hsv(b).y, rgb2hsv(a).z))', 28: 'hsv2rgb(vec3(rgb2hsv(b).xy, rgb2hsv(a).z))',
        29: 'hsv2rgb(vec3(rgb2hsv(a).xy, rgb2hsv(b).z))', 30: 'CAST3(max(a.r, max(a.g, a.b))) * b', 31: 'a + b', 32: 'a + b'
    };
    const KOPF = {
        'common.h': `
#define M_PI 3.14159265359
#define M_PI_HALF 1.57079632679
#define M_PI_2 6.28318530718
#define SQRT_2 1.41421356237
#define SQRT_3 1.73205080756
vec2 rotateVec2(vec2 v, float r) { float c = cos(r), s = sin(r); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
float greyscale(vec3 c) { return dot(c, vec3(0.11, 0.59, 0.3)); }
vec3 hsv2rgb(vec3 c) { vec3 p = abs(fract(c.xxx + vec3(1.0, 0.6666667, 0.3333333)) * 6.0 - 3.0); return c.z * mix(CAST3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }
vec3 rgb2hsv(vec3 c) {
    float hoch = max(c.r, max(c.g, c.b)), weite = hoch - min(c.r, min(c.g, c.b)), f = 0.0;
    if (weite > 1e-6) {
        if (hoch == c.r) f = (c.g - c.b) / weite; else if (hoch == c.g) f = 2.0 + (c.b - c.r) / weite; else f = 4.0 + (c.r - c.g) / weite;
    }
    return vec3(fract(f / 6.0 + 1.0), weite / max(hoch, 1e-6), hoch);
}
`,
        'common_blending.h': `
#include "common.h"
vec3 BlendSoftLight(vec3 a, vec3 b) { return mix(a - (1.0 - 2.0 * b) * a * (1.0 - a), a + (2.0 * b - 1.0) * (sqrt(max(a, 0.0)) - a), step(0.5, b)); }
vec3 RGBToHSL(vec3 c) { float hoch = max(c.r, max(c.g, c.b)), tief = min(c.r, min(c.g, c.b)), l = (hoch + tief) * 0.5; return vec3(rgb2hsv(c).x, (hoch - tief) / max(1.0 - abs(2.0 * l - 1.0), 1e-5), l); }
vec3 HSLToRGB(vec3 c) { vec3 p = clamp(abs(fract(c.xxx + vec3(1.0, 0.6666667, 0.3333333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); return c.z + c.y * (p - 0.5) * (1.0 - abs(2.0 * c.z - 1.0)); }
vec3 BlendLinearDodge(vec3 a, vec3 b) { return min(a + b, 1.0); }
vec3 BlendOverlay(vec3 a, vec3 b) { return ${MISCHUNG[11]}; }
vec3 BlendHardLight(vec3 a, vec3 b) { return ${MISCHUNG[13]}; }
vec3 BlendMultiply(vec3 a, vec3 b) { return a * b; }
vec3 BlendScreen(vec3 a, vec3 b) { return ${MISCHUNG[7]}; }
vec3 BlendTransparency(vec3 a, vec3 b, float o) { return mix(a, b, o); }
#define BlendOpacity(a, b, art, o) mix(a, art(a, b), o)
vec3 ApplyBlending(int art, vec3 a, vec3 b, float o) {
    vec3 c = b;
    ${Object.entries(MISCHUNG).map(([nr, x]) => `if (art == ${nr}) c = ${x};`).join('\n    ')}
    return mix(a, c, o);
}
`,
        'common_perspective.h': `
mat3 squareToQuad(vec2 a, vec2 b, vec2 c, vec2 d) {
    vec2 p = b - c, q = d - c, r = a - b + c - d;
    float n = p.x * q.y - q.x * p.y, g = (r.x * q.y - q.x * r.y) / n, h = (p.x * r.y - r.x * p.y) / n;
    return mat3(b.x - a.x + g * b.x, b.y - a.y + g * b.y, g, d.x - a.x + h * d.x, d.y - a.y + h * d.y, h, a.x, a.y, 1.0);
}
`,
        'common_fragment.h': `
vec3 DecompressNormal(vec4 n) { vec2 v = n.wy * 2.0 - 1.0; return vec3(v, sqrt(max(0.0, 1.0 - dot(v, v)))); }
vec4 DecompressNormalWithMask(vec4 n) { vec2 v = n.wy * 2.0 - 1.0; return vec4(v, sqrt(max(0.0, 1.0 - dot(v, v))), n.z); }
float ConvertSampleR8(vec4 c) { return c.r; }
vec4 ConvertTexture0Format(vec4 c) { return c; }
float ComputeMaterialSpecularPower(float rau, float metall) { return mix(90.0, 5.0, rau) * (1.0 + metall); }
float ComputeMaterialSpecularStrength(float rau, float metall) { return (1.0 - rau) * mix(0.6, 1.0, metall); }
vec3 ComputeLightSpecular(vec3 n, vec3 weg, vec3 farbe, float weit, vec3 v, float scharf, float stark, float halb, float metall, inout vec3 glanz) {
    float d = length(weg), nah = saturate(1.0 - d / max(weit, 1e-4));
    vec3 l = weg / max(d, 1e-5);
    float nl = dot(n, l), hell = max(mix(nl, nl * 0.5 + 0.5, halb), 0.0);
    nah *= nah;
    glanz += farbe * pow(max(dot(n, normalize(l + v)), 0.0), scharf) * stark * nah * step(0.0, nl);
    return farbe * hell * nah * (1.0 - 0.5 * metall);
}
vec4 ConvertTextureFormat(float f, vec4 c) { return c; }
`,
        'common_vertex.h': `
mat3 BuildTangentSpace(mat3 m, vec3 n, vec4 t) { vec3 c = normalize(mul(n, m)), a = normalize(mul(t.xyz, m)); return mat3(a, cross(c, a) * t.w, c); }
`,
        // Teilchen: g_Orientation… sind die Achsen der Kamera im Raum des Teilchens, g_RenderVar0 = Spur (je Tempo, höchstens, mindestens),
        // g_RenderVar1 = Bogen (Breite und Höhe eines Felds, Anzahl, Seitenverhältnis). Gefüllt werden sie im Renderer (Partikel).
        'common_particles.h': `
uniform mat4 g_ModelViewProjectionMatrix;
uniform mat4 g_ModelMatrixInverse;
uniform vec3 g_OrientationUp;
uniform vec3 g_OrientationRight;
uniform vec3 g_OrientationForward;
uniform vec3 g_ViewUp;
uniform vec3 g_ViewRight;
uniform vec3 g_EyePosition;
uniform vec4 g_RenderVar0;
uniform vec4 g_RenderVar1;
uniform vec4 g_Texture0Resolution;
void ComputeParticleTangents(vec3 rotation, out vec3 right, out vec3 up) {
    vec3 s = sin(rotation), c = cos(rotation);
    vec3 a = vec3(c.y * c.z, c.y * s.z, -s.y), b = vec3(s.x * s.y * c.z - c.x * s.z, s.x * s.y * s.z + c.x * c.z, s.x * c.y);
    right = g_OrientationRight * a.x + g_OrientationUp * a.y + g_OrientationForward * a.z;
    up = g_OrientationRight * b.x + g_OrientationUp * b.y + g_OrientationForward * b.z;
}
void ComputeParticleTrailTangents(vec3 ort, vec3 tempo, out vec3 right, out vec3 up) {
    float v = length(tempo);
    vec3 d = v > 0.001 ? tempo / v : g_OrientationUp * -1.0, q = cross(g_OrientationForward, d);
    right = q / max(length(q), 0.0001);
    up = d * -max(max(0.1, g_RenderVar0.z), min(g_RenderVar0.y, v * g_RenderVar0.x));
}
vec3 ComputeParticlePosition(vec2 uv, float verhaeltnis, vec4 ort, vec3 right, vec3 up) { return ort.xyz + (right * (uv.x - 0.5) - up * ((uv.y - 0.5) * verhaeltnis)) * ort.w; }
vec4 ComputeParticleProjectedPosition(vec3 ort) { return mul(vec4(ort, 1.0), g_ModelViewProjectionMatrix); }
vec4 ComputeParticleProjectedPosition(vec3 ort, out float nah) { nah = 1.0; return mul(vec4(ort, 1.0), g_ModelViewProjectionMatrix); }
vec2 feldVon(float n) { float je = max(1.0, floor(1.0 / g_RenderVar1.x + 0.5)); return vec2(mod(n, je), floor(n / je)) * g_RenderVar1.xy; }
void ComputeSpriteFrame(float leben, out vec4 uvs, out vec2 feld, out float misch) {
    float n = max(1.0, g_RenderVar1.z), f = clamp(leben, 0.0, 0.9999) * n;
    uvs = vec4(feldVon(floor(f)), feldVon(min(floor(f) + 1.0, n - 1.0)));
    feld = g_RenderVar1.xy;
    misch = fract(f);
}
`,
        'common_composite.h': `
#include "common_blending.h"
vec2 ApplyCompositeOffset(vec2 u, vec2 g) { return u; }
vec4 ApplyComposite(vec4 vorher, vec4 neu) {
#if COMPOSITE == 1
    return vec4(ApplyBlending(BLENDMODE, vorher.rgb, neu.rgb, neu.a), vorher.a);
#elif COMPOSITE == 2
    return vec4(mix(neu.rgb, vorher.rgb, vorher.a), max(vorher.a, neu.a));
#elif COMPOSITE == 3
    return vec4(neu.rgb, neu.a * (1.0 - vorher.a));
#endif
    return neu;
}
`,
        'common_blur.h': `
vec4 blurN(vec2 u, vec2 d, float n) { vec4 s = CAST4(0.0); float g = 0.0; for (float i = -n; i <= n; i += 1.0) { float w = exp(-2.0 * i * i / (n * n)); s += texSample2D(g_Texture0, u + d * i) * w; g += w; } return s / g; }
vec4 blur13a(vec2 u, vec2 d) { return blurN(u, d, 6.0); }
vec4 blur7a(vec2 u, vec2 d) { return blurN(u, d, 3.0); }
vec4 blur3a(vec2 u, vec2 d) { return blurN(u, d, 1.0); }
vec3 blur13(vec2 u, vec2 d) { return blurN(u, d, 6.0).rgb; }
vec3 blur7(vec2 u, vec2 d) { return blurN(u, d, 3.0).rgb; }
vec3 blur3(vec2 u, vec2 d) { return blurN(u, d, 1.0).rgb; }
`
    };

    // ================================================================== Zeichen lesen und Schalter auswerten

    const ohneKommentare = t => t.replace(/\r\n?/g, '\n').replace(/\\\n/g, ' ').replace(/\/\*[\s\S]*?\*\//g, x => x.replace(/[^\n]/g, '') || ' ').replace(/\/\/[^\n]*/g, '');
    const ZEICHEN = /\s*(?:([A-Za-z_][A-Za-z0-9_]*)|(0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?:[fFhHuUlL]+)?|(<<=|>>=|\+\+|--|&&|\|\||\^\^|[-+*\/%<>=!&|^]=|<<|>>|[^\s]))/gy;
    function zerlegen(text) {
        const aus = [];
        ZEICHEN.lastIndex = 0;
        for (let m; ZEICHEN.lastIndex < text.length && (m = ZEICHEN.exec(text));) {
            if (m[1]) aus.push({ a: 'n', t: m[1] });
            else if (m[2]) aus.push({ a: 'z', t: m[2] });
            else if (m[3]) aus.push({ a: 'o', t: m[3] });
        }
        return aus;
    }

    /** #if, #define, #include: gibt die übrigen Zeichen zurück, Makros eingesetzt */
    function vorarbeiten(text, schalter, datei) {
        const makros = new Map(Object.entries({ GLSL: 1, HLSL: 0, ...schalter }).map(([k, v]) => [k, { w: zerlegen(String(v)) }]));
        const aus = [], drin = new Set();
        let schritte = 0;

        function einsetzen(liste, aussen = new Set()) {
            const r = [];
            for (let i = 0; i < liste.length; i++) {
                const z = liste[i], m = z.a === 'n' && !aussen.has(z.t) && makros.get(z.t);
                if (!m) { r.push(z); continue; }
                if (++schritte > 2e5) throw new Error('Makros drehen sich im Kreis');
                if (!m.p) { r.push(...einsetzen(m.w, new Set([...aussen, z.t]))); continue; }
                if (liste[i + 1]?.t !== '(') { r.push(z); continue; }
                const werte = [[]];
                let tief = 0;
                for (i++; i < liste.length; i++) {
                    const t = liste[i].t;
                    if (t === '(' && tief++ === 0) continue;
                    if (t === ')' && --tief === 0) break;
                    if (t === ',' && tief === 1) werte.push([]); else werte.at(-1).push(liste[i]);
                }
                const fertig = werte.map(w => einsetzen(w, aussen));
                r.push(...einsetzen(m.w.flatMap(x => { const n = x.a === 'n' ? m.p.indexOf(x.t) : -1; return n < 0 ? [x] : fertig[n] || []; }), new Set([...aussen, z.t])));
            }
            return r;
        }
        function gilt(rest) {
            const liste = zerlegen(rest), l = [];
            for (let i = 0; i < liste.length; i++) {
                if (liste[i].t !== 'defined') { l.push(liste[i]); continue; }
                const k = liste[i + 1]?.t === '(';
                l.push({ a: 'z', t: makros.has(liste[i + (k ? 2 : 1)]?.t) ? '1' : '0' });
                i += k ? 3 : 1;
            }
            const z = einsetzen(l);
            let i = 0;
            const STUFE = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
            const R = { '||': (a, b) => +(a || b ? 1 : 0), '&&': (a, b) => a && b ? 1 : 0, '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b), '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b), '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => b ? a / b : 0, '%': (a, b) => b ? a % b : 0 };
            const eins = () => {
                const t = z[i++];
                if (!t) return 0;
                if (t.t === '!') return eins() ? 0 : 1;
                if (t.t === '-') return -eins();
                if (t.t === '+') return eins();
                if (t.t === '(') { const w = teil(0); if (z[i]?.t === ')') i++; return w; }
                if (t.a === 'z') return Number(t.t) || 0;
                if (t.a === 'n' && z[i]?.t === '(') { i++; const w = teil(0); if (z[i]?.t === ')') i++; return Math.trunc(w); }       // int(1)
                return 0;                                                      // unbekannter Name
            };
            const teil = s => { if (s >= STUFE.length) return eins(); let w = teil(s + 1); while (STUFE[s].includes(z[i]?.t)) { const o = z[i++].t; w = R[o](w, teil(s + 1)); } return w; };
            return Boolean(teil(0));
        }
        function lesen(t, tiefe) {
            if (tiefe > 12) return;
            const stapel = [];          // { an, schon, aussen }
            const an = () => !stapel.length || stapel.at(-1).an;
            let offen = '';             // Makros dürfen über Zeilen gehen
            const leeren = () => { if (offen.trim()) { aus.push(...einsetzen(zerlegen(offen))); } offen = ''; };
            for (const zeile of ohneKommentare(t).split('\n')) {
                const m = zeile.match(/^\s*#\s*(\w+)\s*(.*)$/);
                if (!m) { if (an()) offen += `${zeile}\n`; continue; }
                leeren();
                const [, art, rest] = m;
                if (art === 'if' || art === 'ifdef' || art === 'ifndef') {
                    const aussen = an(), w = aussen && (art === 'if' ? gilt(rest) : makros.has(rest.trim().split(/\s/)[0]) === (art === 'ifdef'));
                    stapel.push({ an: w, schon: w, aussen });
                } else if (art === 'elif') { const s = stapel.at(-1); if (s) { s.an = s.aussen && !s.schon && gilt(rest); s.schon ||= s.an; } }
                else if (art === 'else') { const s = stapel.at(-1); if (s) { s.an = s.aussen && !s.schon; s.schon = true; } }
                else if (art === 'endif') stapel.pop();
                else if (!an()) continue;
                else if (art === 'define') {
                    const d = rest.match(/^([A-Za-z_]\w*)(\(([^)]*)\))?\s*(.*)$/);
                    if (d) makros.set(d[1], { p: d[2] ? d[3].split(',').map(x => x.trim()).filter(Boolean) : null, w: zerlegen(d[4]) });
                } else if (art === 'undef') makros.delete(rest.trim());
                else if (art === 'include') {
                    const name = rest.replace(/["<>\s]/g, '');
                    if (drin.has(name)) continue;
                    drin.add(name);
                    lesen(KOPF[name] ?? datei?.(name) ?? '', tiefe + 1);
                }
            }
            leeren();
        }
        lesen(text, 0);
        return aus;
    }

    // ================================================================== Typen

    // Ein Typ ist { b: 'f' | 'i' | 'b', n: 1–4 } oder { b: 'm', n, z } (Matrix), dazu s (Sampler), v (void), feld (Länge)
    const T = { float: ['f', 1], half: ['f', 1], fixed: ['f', 1], double: ['f', 1], int: ['i', 1], uint: ['i', 1], bool: ['b', 1] };
    const TYPEN = new Map([['void', { v: true }], ['sampler2D', { s: true }], ['sampler2DComparison', { s: true }]]);
    for (const [k, [b]] of Object.entries(T)) {
        TYPEN.set(k, { b, n: 1 });
        for (const n of [2, 3, 4]) { TYPEN.set(`${k}${n}`, { b, n }); if (b === 'f') for (const z of [2, 3, 4]) TYPEN.set(`${k}${n}x${z}`, { b: 'm', n, z }); }
    }
    for (const n of [2, 3, 4]) {
        for (const [v, b] of [['vec', 'f'], ['ivec', 'i'], ['uvec', 'i'], ['bvec', 'b']]) TYPEN.set(`${v}${n}`, { b, n });
        TYPEN.set(`mat${n}`, { b: 'm', n, z: n });
        for (const z of [2, 3, 4]) TYPEN.set(`mat${n}x${z}`, { b: 'm', n, z });
    }
    const F = { b: 'f', n: 1 }, I = { b: 'i', n: 1 }, B = { b: 'b', n: 1 };
    const typName = t => t.v ? 'void' : t.s ? 'sampler2D' : t.b === 'm' ? (t.n === t.z ? `mat${t.n}` : `mat${t.n}x${t.z}`) : t.n === 1 ? { f: 'float', i: 'int', b: 'bool' }[t.b] : `${{ f: '', i: 'i', b: 'b' }[t.b]}vec${t.n}`;
    const gleich = (a, b) => a.b === b.b && a.n === b.n && a.z === b.z && !a.s === !b.s && !a.v === !b.v;

    // ================================================================== Baum

    const RANG = { '||': 1, '^^': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };
    const ZUWEISEN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);
    const BEIWERK = new Set(['const', 'uniform', 'varying', 'attribute', 'in', 'out', 'inout', 'static', 'highp', 'mediump', 'lowp', 'precision', 'flat', 'smooth', 'centroid', 'inline', 'row_major', 'column_major', 'extern', 'shared', 'volatile']);

    function baum(z) {
        let i = 0;
        const da = t => z[i]?.t === t && z[i].a !== 'z', weiter = () => z[i++] || (() => { throw new Error('Shader endet zu früh'); })();
        const soll = t => { if (!da(t)) throw new Error(`„${t}“ erwartet, nicht „${z[i]?.t ?? 'Ende'}“ nach „${z.slice(Math.max(0, i - 6), i).map(x => x.t).join(' ')}“`); i++; };
        const istTyp = n => z[n]?.a === 'n' && TYPEN.has(z[n].t);

        function beiwerk() { const s = new Set(); while (z[i]?.a === 'n' && BEIWERK.has(z[i].t)) s.add(z[i++].t); return s; }
        function felder() { let r = null; while (da('[')) { i++; r = da(']') ? { a: 'offen' } : ausdruck(); soll(']'); } return r; }

        function datei() {
            const r = [];
            while (i < z.length) {
                if (da(';')) { i++; continue; }
                if (da('precision')) { while (!da(';')) i++; continue; }
                const q = beiwerk();
                if (!istTyp(i)) throw new Error(`Unbekannter Typ „${z[i]?.t}“`);
                const typ = TYPEN.get(weiter().t), feld = felder(), name = weiter().t;
                if (da('(')) {
                    i++;
                    const p = [];
                    while (!da(')')) {
                        const pq = beiwerk();
                        if (da('void') && z[i + 1]?.t === ')') { i++; break; }
                        if (!istTyp(i)) throw new Error(`Unbekannter Typ „${z[i]?.t}“`);
                        const pt = TYPEN.get(weiter().t), pf = felder(), pn = z[i]?.a === 'n' ? weiter().t : `_${p.length}`;
                        p.push({ typ: pt, name: pn, feld: felder() || pf, raus: pq.has('inout') ? 'inout' : pq.has('out') ? 'out' : '' });
                        if (da('=')) { i++; p.at(-1).sonst = zuweisung(); }
                        if (da(',')) i++;
                    }
                    soll(')');
                    if (da(':')) i += 2;
                    if (da(';')) { i++; continue; }                             // nur angekündigt: Wir schreiben Ankündigungen selbst
                    r.push({ a: 'funktion', typ, name, p, block: block() });
                } else r.push({ a: 'global', q, typ, namen: namen(name, feld) });
            }
            return r;
        }
        function namen(erster, feld) {
            const l = [];
            for (let name = erster; ;) {
                if (da('.')) i += 2;                                           // „varying vec4 v_Size.xy;“ kommt wirklich vor
                const x = { name, feld: felder() || feld };
                if (da(':')) i += 2;                                           // HLSL: „: TEXCOORD0“
                if (da('=')) { i++; x.wert = da('{') ? liste() : zuweisung(); }
                l.push(x);
                if (!da(',')) break;
                i++;
                name = weiter().t;
            }
            soll(';');
            return l;
        }
        function liste() { soll('{'); const l = []; while (!da('}')) { l.push(da('{') ? liste() : zuweisung()); if (da(',')) i++; } i++; return { a: 'liste', l }; }
        function block() { soll('{'); const l = []; while (!da('}')) l.push(anweisung()); i++; return { a: 'block', l }; }
        const istAnlegen = () => { let n = i; while (z[n]?.a === 'n' && BEIWERK.has(z[n].t)) n++; return istTyp(n) && (z[n + 1]?.a === 'n' || z[n + 1]?.t === '[') || n > i; };
        function anweisung() {
            if (da('{')) return block();
            if (da(';')) { i++; return { a: 'block', l: [] }; }
            while (da('[') && z[i + 1]?.a === 'n') { while (!da(']')) i++; i++; }        // HLSL: [unroll], [branch]
            const t = z[i]?.t;
            if (da('if')) { i++; soll('('); const b = ausdruck(); soll(')'); const ja = anweisung(); let nein = null; if (da('else')) { i++; nein = anweisung(); } return { a: 'wenn', b, ja, nein }; }
            if (da('for')) {
                i++; soll('(');
                const start = da(';') ? (i++, null) : istAnlegen() ? anlegen() : (x => (soll(';'), { a: 'tun', x }))(ausdruck());
                const b = da(';') ? null : ausdruck(); soll(';');
                const s = da(')') ? null : ausdruck(); soll(')');
                return { a: 'fuer', start, b, s, rumpf: anweisung() };
            }
            if (da('while')) { i++; soll('('); const b = ausdruck(); soll(')'); return { a: 'solange', b, rumpf: anweisung() }; }
            if (da('do')) { i++; const rumpf = anweisung(); soll('while'); soll('('); const b = ausdruck(); soll(')'); soll(';'); return { a: 'erst', b, rumpf }; }
            if (da('return')) { i++; const x = da(';') ? null : ausdruck(); soll(';'); return { a: 'zurueck', x }; }
            if (t === 'break' || t === 'continue' || t === 'discard') { i++; soll(';'); return { a: 'wort', t }; }
            if (istAnlegen()) return anlegen();
            const x = ausdruck();
            soll(';');
            return { a: 'tun', x };
        }
        function anlegen() { const q = beiwerk(); if (!istTyp(i)) throw new Error(`Unbekannter Typ „${z[i]?.t}“`); const typ = TYPEN.get(weiter().t), feld = felder(); return { a: 'anlegen', typ, fest: q.has('const'), namen: namen(weiter().t, feld) }; }
        function ausdruck() { let x = zuweisung(); while (da(',')) { i++; x = { a: 'komma', l: x, r: zuweisung() }; } return x; }
        function zuweisung() {
            const l = frage();
            if (z[i]?.a === 'o' && ZUWEISEN.has(z[i].t)) { const o = z[i++].t; return { a: 'setzen', o, l, r: zuweisung() }; }
            return l;
        }
        function frage() { const b = zwei(1); if (!da('?')) return b; i++; const ja = zuweisung(); soll(':'); return { a: 'frage', b, ja, nein: zuweisung() }; }
        function zwei(rang) {
            let l = eins();
            for (let o; z[i]?.a === 'o' && (o = RANG[z[i].t]) >= rang;) { const t = z[i++].t; l = { a: 'zwei', o: t, l, r: zwei(o + 1) }; }
            return l;
        }
        function eins() {
            if (z[i]?.a === 'o' && ['-', '+', '!', '~', '++', '--'].includes(z[i].t)) { const o = z[i++].t; return { a: 'eins', o, x: eins() }; }
            if (da('(') && istTyp(i + 1) && z[i + 2]?.t === ')') { i++; const typ = TYPEN.get(weiter().t); i++; return { a: 'form', typ, l: [eins()] }; }      // HLSL: (float)x
            let x = grund();
            for (;;) {
                if (da('.')) { i++; x = { a: 'teil', x, t: weiter().t }; }
                else if (da('[')) { i++; x = { a: 'stelle', x, i: ausdruck() }; soll(']'); }
                else if (da('++') || da('--')) x = { a: 'nach', o: z[i++].t, x };
                else return x;
            }
        }
        function grund() {
            const t = weiter();
            if (t.a === 'z') return { a: 'zahl', t: t.t };
            if (t.t === '(') { const x = ausdruck(); soll(')'); return { a: 'klammer', x }; }
            if (t.a !== 'n') throw new Error(`„${t.t}“ passt hier nicht, nach „${z.slice(Math.max(0, i - 7), i - 1).map(x => x.t).join(' ')}“`);
            if (TYPEN.has(t.t) && da('[')) { felder(); soll('('); const l = []; while (!da(')')) { l.push(zuweisung()); if (da(',')) i++; } i++; return { a: 'liste', l }; }       // vec2[4](…)
            if (t.t === 'true' || t.t === 'false') return { a: 'bool', t: t.t };
            if (!da('(')) return { a: 'name', t: t.t };
            i++;
            const l = [];
            while (!da(')')) { l.push(zuweisung()); if (da(',')) i++; else if (!da(')')) soll(')'); }
            i++;
            return TYPEN.has(t.t) ? { a: 'form', typ: TYPEN.get(t.t), l } : { a: 'ruf', t: t.t, l };
        }
        return datei();
    }

    // ================================================================== Schreiben

    const ANDERS = { saturate: 'saettigen', frac: 'fract', lerp: 'mix', atan2: 'atan', ddx: 'dFdx', ddy: 'dFdy', rsqrt: 'inversesqrt' };
    // Alle Werte gleich groß und vom Typ float
    const GLEICHE = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'pow', 'exp', 'log', 'exp2', 'log2', 'sqrt', 'inversesqrt', 'abs', 'sign', 'floor', 'ceil', 'fract', 'mod', 'min', 'max', 'clamp', 'mix', 'step', 'smoothstep', 'radians', 'degrees', 'trunc', 'round', 'dFdx', 'dFdy', 'fwidth', 'normalize', 'reflect', 'faceforward']);
    const GANZE = new Set(['abs', 'sign', 'min', 'max', 'clamp']);          // gehen auch mit int
    const LESEN = { texSample2D: 'texture', texture2D: 'texture', tex2D: 'texture', texture: 'texture', texSample2DBias: 'texture', texSample2DLod: 'textureLod', tex2Dlod: 'textureLod', texture2DLod: 'textureLod', textureLod: 'textureLod', texSample2DGrad: 'textureGrad' };
    const name = n => `x_${n.replace(/__+/g, m => `_${m.length}u_`)}`;
    const TEIL = /^([xyzw]{1,4}|[rgba]{1,4}|[stpq]{1,4})$/;

    function schreiben(teile, art, vorne) {
        const welt = new Map();               // globale Namen → { typ, feld }
        const funktionen = new Map();         // Name → [{ typ, p, … }]
        const uniformen = [], samplers = [], varyings = [], attribute = [];
        const kopf = [], start = [], rumpf = [], ankuendigung = [];
        let sicht = [welt], ergebnis = null, schleife = 0, ort = '';
        const lesungen = { haupt: 0, sonst: 0 };            // so oft wird g_Texture0 gelesen: einfach in main() oder in Schleifen, Funktionen, als Parameter
        // Wie teuer ist der Shader? Befehle mal Schleifendurchläufe, grob geschätzt. Der Renderer rechnet schwere Ebenen kleiner.
        const last = new Map();                             // Funktion → { eigen, rufe: [[Name, mal]] }
        let mal = 1;
        const wiegen = (n, ruft) => { const l = last.get(ort) || last.set(ort, { eigen: 0, rufe: [] }).get(ort); if (ruft) l.rufe.push([ruft, mal]); else l.eigen += n * mal; };
        const gewicht = (f, tiefe = 0) => { const l = last.get(f); return !l || tiefe > 12 ? 0 : l.eigen + l.rufe.reduce((s, [n, m]) => s + m * gewicht(n, tiefe + 1), 0); };
        const festeZahl = e => e?.a === 'zahl' ? Number(e.t) : e?.a === 'klammer' ? festeZahl(e.x) : e?.a === 'eins' && e.o === '-' ? -festeZahl(e.x) : e?.a === 'form' ? festeZahl(e.l[0]) : e?.a === 'name' ? festeZahl(suchen(e.t)?.ausdruck) : e?.a === 'zwei' ? { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b }[e.o]?.(festeZahl(e.l), festeZahl(e.r)) ?? NaN : NaN;
        function runden(s) {
            const von = festeZahl(s.start?.a === 'anlegen' ? s.start.namen[0]?.wert : s.start?.x?.r), bis = festeZahl(s.b?.r), je = s.s?.a === 'setzen' ? festeZahl(s.s.r) : 1, n = Math.abs(bis - von) / Math.abs(je || 1);
            return Number.isFinite(n) ? Math.max(1, Math.min(512, n)) : 8;
        }
        const suchen = n => { for (let i = sicht.length - 1; i >= 0; i--) { const x = sicht[i].get(n); if (x) return x; } return null; };
        welt.set('gl_FragColor', { typ: { b: 'f', n: 4 } });
        welt.set('gl_Position', { typ: { b: 'f', n: 4 } });
        welt.set('gl_FragCoord', { typ: { b: 'f', n: 4 }, als: 'gl_FragCoord' });

        /** Ausdruck x = { c, typ, fest } auf Typ t bringen */
        function als(x, t) {
            const v = x.typ;
            if (t.s || t.v || v.s || v.v || gleich(v, t)) return x.c;
            if (v.b === 'm' || t.b === 'm') return v.b === 'm' && t.b === 'm' ? `${typName(t)}(${x.c})` : v.b === 'm' ? x.c : v.n === 1 ? `${typName(t)}(${x.c})` : x.c;
            if (v.n === 1) {
                if (t.b === 'f' && v.b === 'i' && /^\d+$/.test(x.c)) return t.n === 1 ? `${x.c}.0` : `${typName(t)}(${x.c}.0)`;
                if (t.b === 'b') return t.n === 1 ? `(${x.c} != ${v.b === 'f' ? '0.0' : '0'})` : `${typName(t)}(${x.c})`;
                return `${typName(t)}(${x.c})`;
            }
            if (t.n === 1) return als({ c: `${x.c}.x`, typ: { b: v.b, n: 1 } }, t);             // HLSL nimmt die erste Zahl
            if (v.n > t.n) return als({ c: `${x.c}.${'xyzw'.slice(0, t.n)}`, typ: { b: v.b, n: t.n } }, t);
            if (v.n < t.n) return `${typName(t)}(${[x.c, ...Array(t.n - v.n).fill('0.0')].join(', ')})`;
            return `${typName(t)}(${x.c})`;
        }
        /** Gemeinsame Größe: Einzelne Zahlen dehnen sich, sonst gilt die kürzere */
        const groesse = l => { const g = l.map(x => x.typ.n).filter(n => n > 1); return g.length ? Math.min(...g) : 1; };
        const zahlB = x => x.typ.b === 'b' ? { c: als(x, { b: 'i', n: x.typ.n }), typ: { b: 'i', n: x.typ.n } } : x;

        function x(e) {
            switch (e.a) {
                case 'zahl': return /^0x/i.test(e.t) || /^\d+$/.test(e.t) ? { c: String(Number(e.t)), typ: I } : { c: /[.eE]/.test(e.t) ? e.t.replace(/^\./, '0.').replace(/\.(?=$|[eE])/, '.0') : `${e.t}.0`, typ: F };
                case 'bool': return { c: e.t, typ: B };
                case 'klammer': { const y = x(e.x); return { ...y, c: `(${y.c})` }; }
                case 'name': {
                    const v = suchen(e.t);
                    if (!v) throw new Error(`„${e.t}“ gibt es nicht`);
                    if (e.t === 'g_Texture0') lesungen.sonst++;
                    return { c: v.als || name(e.t), typ: v.typ, feld: v.feld };
                }
                case 'komma': { const l = x(e.l), r = x(e.r); return { c: `${l.c}, ${r.c}`, typ: r.typ }; }
                case 'teil': {
                    const y = x(e.x);
                    if (y.typ.b === 'm') { const m = e.t.match(/^_m?(\d)(\d)$/); if (m) { const a = e.t[1] === 'm' ? 0 : 1; return { c: `${y.c}[${m[2] - a}][${m[1] - a}]`, typ: F }; } }
                    if (!TEIL.test(e.t)) throw new Error(`„.${e.t}“ gibt es nicht`);
                    if (y.typ.n === 1 && !y.typ.s) return e.t.length === 1 ? y : { c: `${typName({ b: y.typ.b, n: e.t.length })}(${y.c})`, typ: { b: y.typ.b, n: e.t.length } };        // float.xxx
                    const kurz = [...e.t].map(b => 'xyzw'[Math.max('xyzw'.indexOf(b), 'rgba'.indexOf(b), 'stpq'.indexOf(b))]).join('');
                    return { c: `${e.x.a === 'zwei' || e.x.a === 'eins' ? `(${y.c})` : y.c}.${kurz}`, typ: { b: y.typ.b, n: kurz.length } };
                }
                case 'stelle': {
                    const y = x(e.x), i = als(x(e.i), I);
                    if (y.feld) return { c: `${y.c}[${i}]`, typ: y.typ };
                    return { c: `${y.c}[${i}]`, typ: y.typ.b === 'm' ? { b: 'f', n: y.typ.z } : { b: y.typ.b, n: 1 } };
                }
                case 'eins': {
                    const y = x(e.x);
                    if (e.o === '!') return y.typ.n > 1 ? { c: `not(${als(y, { b: 'b', n: y.typ.n })})`, typ: { b: 'b', n: y.typ.n } } : { c: `!${als(y, B)}`, typ: B };
                    if (e.o === '++' || e.o === '--') return { c: `${e.o}${y.c}`, typ: y.typ };
                    const v = y.typ.b === 'm' ? y : zahlB(y);
                    return { c: e.o === '+' ? v.c : `${e.o}${/^[-+]/.test(v.c) || e.x.a === 'zwei' ? `(${v.c})` : v.c}`, typ: v.typ };
                }
                case 'nach': { const y = x(e.x); return { c: `${y.c}${e.o}`, typ: y.typ }; }
                case 'zwei': return zwei(e.o, x(e.l), x(e.r));
                case 'frage': {
                    const b = x(e.b), l = x(e.ja), r = x(e.nein), t = gemeinsam(l, r);
                    if (b.typ.n > 1) return { c: `mix(${als(r, { b: 'f', n: b.typ.n })}, ${als(l, { b: 'f', n: b.typ.n })}, ${typName({ b: 'f', n: b.typ.n })}(${b.c}))`, typ: { b: 'f', n: b.typ.n } };
                    return { c: `(${als(b, B)} ? ${als(l, t)} : ${als(r, t)})`, typ: t };
                }
                case 'setzen': {
                    const l = x(e.l), r = x(e.r);
                    if (e.l.a === 'teil' && l.typ.n === 1 && suchen(e.l.x.t)?.typ.n === 1) l.c = suchen(e.l.x.t).als || name(e.l.x.t);
                    if (e.o === '=' || l.typ.b === 'm') return { c: `${l.c} ${e.o} ${als(r, e.o === '*=' && r.typ.n === 1 && r.typ.b !== 'm' ? F : l.typ)}`, typ: l.typ };
                    if (e.o === '%=' || r.typ.b === 'm' || l.typ.b !== r.typ.b && l.typ.b !== 'f') return { c: `${l.c} = ${als(zwei(e.o.slice(0, -1), l, { ...r, c: `(${r.c})` }), l.typ)}`, typ: l.typ };
                    return { c: `${l.c} ${e.o} ${als(r, r.typ.n === 1 ? { b: l.typ.b, n: 1 } : l.typ)}`, typ: l.typ };
                }
                case 'form': return form(e.typ, e.l.map(x));
                case 'ruf': return ruf(e);
                case 'liste': throw new Error('Werteliste an dieser Stelle');
                default: throw new Error(`Unbekannt: ${e.a}`);
            }
        }
        function gemeinsam(l, r) { if (l.typ.b === 'm') return l.typ; if (r.typ.b === 'm') return r.typ; const b = l.typ.b === 'f' || r.typ.b === 'f' ? 'f' : l.typ.b === 'i' || r.typ.b === 'i' ? 'i' : 'b'; return { b, n: groesse([l, r]) }; }
        function zwei(o, l, r) {
            if (o === '&&' || o === '||' || o === '^^') return { c: `(${als(l, B)} ${o} ${als(r, B)})`, typ: B };
            if (l.typ.b === 'm' || r.typ.b === 'm') {
                const t = l.typ.b === 'm' && r.typ.b === 'm' ? { b: 'm', n: r.typ.n, z: l.typ.z } : l.typ.b === 'm' ? (r.typ.n === 1 ? l.typ : { b: 'f', n: l.typ.z }) : l.typ.n === 1 ? r.typ : { b: 'f', n: r.typ.n };
                const g = (y, m) => y.typ.b === 'm' ? y.c : y.typ.n === 1 ? als(y, F) : als(y, { b: 'f', n: m });
                return { c: `(${g(l, r.typ.z)} ${o} ${g(r, l.typ.n)})`, typ: t };
            }
            if (['==', '!=', '<', '>', '<=', '>='].includes(o)) {
                const t = gemeinsam(zahlB(l), zahlB(r));
                if (t.n === 1) return { c: `(${als(l, t)} ${o} ${als(r, t)})`, typ: B };
                return { c: `${{ '==': 'equal', '!=': 'notEqual', '<': 'lessThan', '>': 'greaterThan', '<=': 'lessThanEqual', '>=': 'greaterThanEqual' }[o]}(${als(l, t)}, ${als(r, t)})`, typ: { b: 'b', n: t.n } };
            }
            l = zahlB(l); r = zahlB(r);
            if (['&', '|', '^', '<<', '>>'].includes(o)) { const t = { b: 'i', n: groesse([l, r]) }; return { c: `(${als(l, t)} ${o} ${als(r, t)})`, typ: t }; }
            const t = gemeinsam(l, r), k = y => y.typ.n === 1 ? als(y, { b: t.b, n: 1 }) : als(y, t);
            if (o === '%' && t.b === 'f') return { c: `rest_(${als(l, t)}, ${als(r, t)})`, typ: t };
            if (o === '/' && t.b === 'i') return { c: `(${k(l)} / max(1, ${k(r)}))`.replace(/max\(1, (\d+)\)/, (m, d) => Number(d) ? d : '1'), typ: t };
            return { c: `(${k(l)} ${o} ${k(r)})`, typ: t };
        }
        function form(t, l) {
            if (t.b === 'm') return { c: `${typName(t)}(${l.map(y => y.typ.b === 'm' ? y.c : als(y, { b: 'f', n: y.typ.n })).join(', ')})`, typ: t };
            if (l.length === 1) return { c: l[0].typ.n === 1 || l[0].typ.b === 'm' ? `${typName(t)}(${l[0].c})` : als(l[0], t), typ: t };
            return { c: `${typName(t)}(${l.map(y => y.typ.b === t.b ? y.c : als(y, { b: t.b, n: y.typ.n })).join(', ')})`, typ: t };
        }
        function ruf(e) {
            let n = e.t;
            const eigen = funktionen.get(n);
            if (eigen) { wiegen(0, n); return eigeneRufen(e, eigen); }
            const lesen = LESEN[n];
            wiegen(lesen ? 4 : 1);
            if (lesen) {
                const s = e.l[0], null0 = s?.a === 'name' && s.t === 'g_Texture0' && !suchen('g_Texture0')?.lokal, vor = lesungen.sonst;
                const l = e.l.map(x), uv = als(l[1], { b: 'f', n: 2 });
                if (null0 && lesen === 'texture' && l.length === 2) {
                    lesungen.sonst = vor;
                    if (ort === 'main' && !schleife) lesungen.haupt++; else lesungen.sonst++;
                    return { c: `vorher_(${uv})`, typ: { b: 'f', n: 4 } };
                }
                return { c: `${lesen}(${[l[0].c, n === 'tex2Dlod' ? als(l[1], { b: 'f', n: 4 }) + '.xy' : uv, ...(n === 'tex2Dlod' ? [`${l[1].c}.w`] : l.slice(2).map(y => als(y, lesen === 'textureGrad' ? { b: 'f', n: 2 } : F)))].join(', ')})`, typ: { b: 'f', n: 4 } };
            }
            const l = e.l.map(x);
            let m = n.match(/^CAST([234])$/);
            if (m) return { c: als(l[0], { b: 'f', n: Number(m[1]) }), typ: { b: 'f', n: Number(m[1]) } };
            m = n.match(/^CAST3X3$/);
            if (m) return { c: `mat3(${l[0].c})`, typ: { b: 'm', n: 3, z: 3 } };
            if (n === 'mul') {
                // HLSL schreibt mul(Vektor, Matrix), GLSL Matrix × Vektor
                return zwei('*', { ...l[1], c: `(${l[1].c})` }, { ...l[0], c: `(${l[0].c})` });
            }
            n = ANDERS[n] || n;
            if (n === 'saettigen') { const t = { b: 'f', n: l[0].typ.n }; return { c: `clamp(${als(l[0], t)}, 0.0, 1.0)`, typ: t }; }
            if (n === 'fmod') return zwei('%', { ...l[0], c: als(l[0], { b: 'f', n: l[0].typ.n }), typ: { b: 'f', n: l[0].typ.n } }, l[1]);
            if (n === 'log10') { const t = { b: 'f', n: l[0].typ.n }; return { c: `(log(${als(l[0], t)}) * 0.4342944819)`, typ: t }; }
            if (n === 'rcp') { const t = { b: 'f', n: l[0].typ.n }; return { c: `(1.0 / ${als(l[0], t)})`, typ: t }; }
            if (n === 'mad') return zwei('+', zwei('*', l[0], l[1]), l[2]);
            if (n === 'clip') return { c: `if (${als(l[0], F)} < 0.0) discard`, typ: { v: true } };
            if (n === 'dot' || n === 'distance') { const t = { b: 'f', n: groesse(l) }; return { c: `${n}(${l.map(y => als(y, t)).join(', ')})`, typ: F }; }
            if (n === 'length') return { c: `length(${als(l[0], { b: 'f', n: l[0].typ.n })})`, typ: F };
            if (n === 'cross') { const t = { b: 'f', n: 3 }; return { c: `cross(${l.map(y => als(y, t)).join(', ')})`, typ: t }; }
            if (n === 'refract') { const t = { b: 'f', n: groesse(l.slice(0, 2)) }; return { c: `refract(${als(l[0], t)}, ${als(l[1], t)}, ${als(l[2], F)})`, typ: t }; }
            if (n === 'any' || n === 'all') return l[0].typ.n === 1 ? { c: als(l[0], B), typ: B } : { c: `${n}(${als(l[0], { b: 'b', n: l[0].typ.n })})`, typ: B };
            if (n === 'not') return { c: `not(${l[0].c})`, typ: l[0].typ };
            if (n === 'isnan' || n === 'isinf') return { c: `${n}(${l[0].c})`, typ: { b: 'b', n: l[0].typ.n } };
            if (/^(less|greater)Than(Equal)?$|^(notE|e)qual$/.test(n)) { const t = gemeinsam(l[0], l[1]); return { c: `${n}(${als(l[0], t)}, ${als(l[1], t)})`, typ: { b: 'b', n: t.n } }; }
            if (n === 'transpose' || n === 'inverse') return { c: `${n}(${l[0].c})`, typ: n === 'inverse' ? l[0].typ : { b: 'm', n: l[0].typ.z, z: l[0].typ.n } };
            if (n === 'determinant') return { c: `determinant(${l[0].c})`, typ: F };
            if (n === 'textureSize') return { c: `textureSize(${l[0].c}, ${l[1] ? als(l[1], I) : '0'})`, typ: { b: 'i', n: 2 } };
            if (GLEICHE.has(n)) {
                const ganz = GANZE.has(n) && l.every(y => y.typ.b === 'i'), t = { b: ganz ? 'i' : 'f', n: groesse(l) };
                return { c: `${n}(${l.map(y => als(y, t)).join(', ')})`, typ: t };
            }
            throw new Error(`Funktion „${e.t}“ gibt es nicht`);
        }
        function eigeneRufen(e, wahl) {
            const l = e.l.map(x);
            let best = null, punkte = -1;
            for (const f of wahl) {
                if (l.length > f.p.length || f.p.slice(l.length).some(p => !p.sonst)) continue;
                const w = f.p.reduce((s, p, i) => s + (!l[i] ? 1 : gleich(l[i].typ, p.typ) ? 4 : l[i].typ.n === p.typ.n && l[i].typ.b !== 'm' && p.typ.b !== 'm' ? 2 : 0), 0);
                if (w > punkte) { best = f; punkte = w; }
            }
            if (!best) throw new Error(`„${e.t}“ mit ${l.length} Werten gibt es nicht`);
            return { c: `${name(e.t)}(${best.p.map((p, i) => l[i] ? (p.raus ? l[i].c : als(l[i], p.typ)) : als(x(p.sonst), p.typ)).join(', ')})`, typ: best.typ };
        }

        // -------------------------------------------------- Anweisungen

        /** Steht der Wert schon beim Übersetzen fest? Nur dann darf ein globaler Name in WebGL `const` sein. */
        const steht = e => !e || (e.a === 'zahl' || e.a === 'bool' ? true : e.a === 'name' ? Boolean(suchen(e.t)?.fest) : e.a === 'klammer' || e.a === 'eins' ? !['++', '--'].includes(e.o) && steht(e.x) : e.a === 'teil' ? steht(e.x) : e.a === 'zwei' ? steht(e.l) && steht(e.r) : e.a === 'form' ? e.l.every(steht) : e.a === 'liste' ? e.l.every(steht) : e.a === 'ruf' ? !funktionen.has(e.t) && !LESEN[e.t] && e.l.every(steht) : false);
        function wertVon(n, typ) {
            if (n.wert.a === 'liste') {
                if (!n.feld && typ.n > 1) return form(typ, n.wert.l.map(x)).c;
                return `${typName(typ)}[](${n.wert.l.map(y => als(y.a === 'liste' ? form(typ, y.l.map(x)) : x(y), typ)).join(', ')})`;
            }
            return als(x(n.wert), n.feld ? {} : typ);
        }
        const feldText = f => !f ? '' : f.a === 'offen' ? '[]' : `[${als(x(f), I)}]`;
        function anlegen(s) {
            return s.namen.map(n => {
                const wert = n.wert ? ` = ${wertVon(n, s.typ)}` : '';
                sicht.at(-1).set(n.name, { typ: s.typ, feld: n.feld, lokal: true, fest: s.fest && n.wert && steht(n.wert) });
                return `${s.fest && n.wert && steht(n.wert) ? 'const ' : ''}${typName(s.typ)} ${name(n.name)}${feldText(n.feld)}${wert}`;
            });
        }
        function eigenerRaum(fn) { sicht.push(new Map()); try { return fn(); } finally { sicht.pop(); } }
        const alsBlock = s => s.a === 'block' ? anw(s) : eigenerRaum(() => `{ ${anw(s)} }`);
        function anw(s) {
            switch (s.a) {
                case 'block': return eigenerRaum(() => `{\n${s.l.map(anw).join('\n')}\n}`);
                case 'anlegen': return `${anlegen(s).join('; ')};`;
                case 'tun': return `${x(s.x).c};`;
                case 'wenn': return `if (${als(x(s.b), B)}) ${alsBlock(s.ja)}${s.nein ? ` else ${alsBlock(s.nein)}` : ''}`;
                case 'fuer': return eigenerRaum(() => {
                    let vor = '', erst = '';
                    if (s.start?.a === 'anlegen') { const l = anlegen({ ...s.start, fest: false }); if (l.length === 1) erst = l[0]; else vor = `${l.join('; ')}; `; } else if (s.start) erst = x(s.start.x).c;
                    const vorher = mal;
                    mal *= runden(s);
                    schleife++;
                    const t = `for (${erst}; ${s.b ? als(x(s.b), B) : ''}; ${s.s ? x(s.s).c : ''}) ${alsBlock(s.rumpf)}`;
                    schleife--;
                    mal = vorher;
                    return vor ? `{ ${vor}${t} }` : t;
                });
                case 'solange': { const vorher = mal; mal *= 8; schleife++; const t = `while (${als(x(s.b), B)}) ${alsBlock(s.rumpf)}`; schleife--; mal = vorher; return t; }
                case 'erst': { schleife++; const t = `do ${alsBlock(s.rumpf)} while (${als(x(s.b), B)});`; schleife--; return t; }
                case 'zurueck': return s.x && !ergebnis.v ? `return ${als(x(s.x), ergebnis)};` : 'return;';
                case 'wort': return s.t === 'discard' && art === 'vert' ? 'return;' : `${s.t};`;
                default: throw new Error(`Unbekannt: ${s.a}`);
            }
        }

        // -------------------------------------------------- Globales, dann Funktionen

        for (const t of teile) if (t.a === 'global') for (const n of t.namen) {
            const eintrag = { typ: t.typ, feld: n.feld }, schon = welt.get(n.name);
            if (schon && (t.q.has('uniform') || t.q.has('varying'))) continue;
            welt.set(n.name, eintrag);
            if (t.typ.s) { samplers.push(n.name); kopf.push(`uniform sampler2D ${name(n.name)};`); }
            else if (t.q.has('uniform')) { const anzahl = n.feld ? Number(als(x(n.feld), I)) || 1 : 0; uniformen.push({ name: n.name, glsl: name(n.name), typ: t.typ, feld: anzahl }); kopf.push(`uniform ${typName(t.typ)} ${name(n.name)}${anzahl ? `[${anzahl}]` : ''};`); }
            else if (t.q.has('varying') || art === 'frag' && t.q.has('in') || art === 'vert' && t.q.has('out')) varyings.push({ name: n.name, typ: t.typ, feld: n.feld ? Number(als(x(n.feld), I)) || 1 : 0 });
            else if (t.q.has('attribute') || art === 'vert' && t.q.has('in')) attribute.push({ name: n.name, typ: t.typ });
            else {
                const fest = t.q.has('const') && n.wert && steht(n.wert);
                eintrag.fest = fest;
                if (fest) eintrag.ausdruck = n.wert;
                if (fest) kopf.push(`const ${typName(t.typ)} ${name(n.name)}${feldText(n.feld)} = ${wertVon(n, t.typ)};`);
                else { rumpf.push(`${typName(t.typ)} ${name(n.name)}${feldText(n.feld)};`); if (n.wert) start.push(() => `${name(n.name)} = ${wertVon(n, t.typ)};`); }
            }
        }
        // Doppelt geschriebene Funktionen gibt es wirklich: Die letzte gilt.
        const alle = new Map();
        for (const t of teile) if (t.a === 'funktion') alle.set(`${t.name}(${t.p.map(p => typName(p.typ)).join()})`, t);
        for (const t of alle.values()) { if (!funktionen.has(t.name)) funktionen.set(t.name, []); funktionen.get(t.name).push(t); }
        if (!funktionen.has('main')) throw new Error('main() fehlt');
        const starten = start.map(f => f());
        for (const t of alle.values()) {
            const neu = new Map();
            for (const p of t.p) neu.set(p.name, { typ: p.typ, feld: p.feld, lokal: true });
            const zeile = `${typName(t.typ)} ${name(t.name)}(${t.p.map(p => `${p.raus ? `${p.raus} ` : ''}${typName(p.typ)} ${name(p.name)}${feldText(p.feld)}`).join(', ')})`;
            ergebnis = t.typ; ort = t.name; schleife = 0;
            sicht = [welt, neu];
            const text = anw(t.block);
            sicht = [welt];
            ankuendigung.push(`${zeile};`);
            rumpf.push(`${zeile} ${text}`);
        }
        return { kopf, rumpf, ankuendigung, starten, uniformen, samplers, varyings, attribute, lesungen, gewicht: gewicht('main') };
    }

    // ================================================================== Angaben in Kommentaren

    function angabe(text) { try { return JSON.parse(text); } catch { try { return JSON.parse(text.replace(/,\s*([}\]])/g, '$1').slice(0, text.lastIndexOf('}') + 1)); } catch { return null; } } }
    /** Schalter mit ihren Vorgaben und was über Uniforms und Texturen in den Kommentaren steht */
    function vorgaben(vert, frag) {
        const schalter = {}, werte = {}, texturen = {};
        for (const t of [vert, frag]) {
            for (const m of t.matchAll(/^\s*\/\/\s*\[COMBO\]\s*(\{.*)$/gm)) { const a = angabe(m[1].trim()); if (a?.combo) schalter[a.combo] = Number(a.default) || 0; }
            for (const m of t.matchAll(/^\s*uniform\s+(?:(?:low|medium|high)p\s+)?(\w+)\s+(\w+)\s*(?:\[[^\]]*\])?\s*;[ \t]*\/\/\s*(\{.*)$/gm)) {
                const a = angabe(m[3].trim());
                if (!a) continue;
                if (m[1].startsWith('sampler')) { const nr = Number(m[2].match(/^g_Texture(\d+)$/)?.[1]); if (Number.isFinite(nr)) texturen[nr] = { ...texturen[nr], ...a }; } else werte[m[2]] = { ...werte[m[2]], ...a };
            }
        }
        return { schalter, werte, texturen };
    }

    // ================================================================== Zusammensetzen

    const HILFEN = [1, 2, 3, 4].map(n => { const t = n === 1 ? 'float' : `vec${n}`; return `${t} rest_(${t} a, ${t} b) { return a - b * trunc(a / b); }`; }).join('\n');

    /** vert, frag: Quelltexte. schalter: Werte aus Material und Szene. gefuellt: Nummern der Texturplätze, die ein Bild haben.
     *  → { vert, frag(vorher), uniformen, texturen, einfach } – frag bekommt den GLSL-Text, der das bisherige Bild liest. */
    function uebersetzen(vert, frag, schalter = {}, gefuellt = [], datei = null) {
        const v = vorgaben(vert, frag), an = { ...v.schalter };
        for (const [nr, t] of Object.entries(v.texturen)) if (t.combo) an[t.combo] = gefuellt.includes(Number(nr)) ? 1 : 0;
        for (const [k, w] of Object.entries(schalter)) an[k.toUpperCase() in an || !(k in an) ? (k in an ? k : k.toUpperCase()) : k] = Number(w) || 0;
        const a = schreiben(baum(vorarbeiten(vert, an, datei)), 'vert'), b = schreiben(baum(vorarbeiten(frag, an, datei)), 'frag');
        // Werte vom Vertex- zum Fragment-Teil: Beide sehen normale Variablen. Passen die Größen nicht, gleicht das die Übergabe aus.
        // Zusammen passen nur etwa 15 × 4 Zahlen durch, darum liegen sie dicht gepackt.
        const faecher = [], aus = [], ein = [], weltA = [], weltB = [];
        const fach = n => { let f = faecher.findIndex(x => x + n <= 4); if (f < 0) f = faecher.push(0) - 1; const ab = faecher[f]; faecher[f] += n; return `v_${f}.${'xyzw'.slice(ab, ab + n)}`; };
        for (const x of a.varyings) weltA.push(`${typName(x.typ)} ${name(x.name)}${x.feld ? `[${x.feld}]` : ''};`);
        for (const x of b.varyings) {
            weltB.push(`${typName(x.typ)} ${name(x.name)}${x.feld ? `[${x.feld}]` : ''};`);
            const y = a.varyings.find(z => z.name === x.name && z.typ.b !== 'm');
            for (let i = 0; i < (x.feld || 1); i++) {
                const stelle = z => `${name(z.name)}${z.feld ? `[${i}]` : ''}`, t = typName(x.typ);
                if (!y || x.typ.b === 'm' || i >= (y.feld || 1)) { ein.push(`${stelle(x)} = ${t}(0);`); continue; }
                const n = Math.min(x.typ.n, y.typ.n), p = fach(n), f = n === 1 ? 'float' : `vec${n}`;
                aus.push(`${p} = ${f}(${stelle(y)}${y.typ.n > n ? `.${'xyzw'.slice(0, n)}` : ''});`);
                ein.push(`${stelle(x)} = ${t}(${[p, ...Array(x.typ.n - n).fill('0')].join(', ')});`);
            }
        }
        const hin = faecher.map((x, i) => `out vec4 v_${i};`), her = faecher.map((x, i) => `in vec4 v_${i};`);
        aus.unshift(...faecher.map((x, i) => `v_${i} = vec4(0.0);`));
        const attr = a.attribute.map(x => {
            const t = typName(x.typ), n = x.typ.n;
            if (/TexCoord|uv/i.test(x.name)) return `${t} ${name(x.name)} = ${n === 2 ? 'uv0' : n === 1 ? 'uv0.x' : `${t}(uv0, ${Array(n - 2).fill('0.0').join(', ')})`};`;
            if (/Position/i.test(x.name)) return `${t} ${name(x.name)} = ${n === 2 ? 'ort' : n === 1 ? 'ort.x' : `${t}(ort, ${n === 3 ? '0.0' : '0.0, 1.0'})`};`;
            return `${t} ${name(x.name)} = ${t}(${/Color|Normal/i.test(x.name) ? 1 : 0});`;
        });
        for (const x of b.uniformen) {
            const y = a.uniformen.find(z => z.name === x.name);
            if (!y || gleich(y.typ, x.typ) && y.feld === x.feld) continue;
            const alt = new RegExp(`\\b${x.glsl}\\b`, 'g'), neu = `y_${x.glsl}`;
            for (const l of [b.kopf, b.rumpf, b.starten]) l.forEach((t, i) => { l[i] = t.replace(alt, neu); });
            x.glsl = neu;
        }
        const namen = new Set(), uniformen = [...a.uniformen, ...b.uniformen].filter(x => !namen.has(x.glsl) && namen.add(x.glsl));
        const texturen = [...new Set([...a.samplers, ...b.samplers])].map(n => ({ name: name(n), nr: Number(n.match(/^g_Texture(\d+)$/)?.[1] ?? -1), ...v.texturen[n.match(/^g_Texture(\d+)$/)?.[1]] }));
        const lesen0 = `vec4 vorher_(vec2 u) { return texture(x_g_Texture0, u); }`;
        const brauchtA = a.rumpf.some(t => t.includes('vorher_(')), hatB = b.samplers.includes('g_Texture0');
        return {
            werte: v.werte, uniformen, texturen, gewicht: b.gewicht,
            // Liest main() das vorige Bild nur ein paar Mal direkt, können eigene Effekte davor in denselben Shader.
            einfach: hatB && !a.samplers.includes('g_Texture0') && !b.lesungen.sonst ? b.lesungen.haupt : 0,
            zeit: uniformen.some(x => /^g_(Time|FrameTime|Daytime)$/.test(x.name)), maus: uniformen.some(x => /^g_(PointerPosition|PointerPositionLast|ParallaxPosition)$/.test(x.name)), ton: uniformen.some(x => /^g_AudioSpectrum/.test(x.name)),
            punktweise: istPunktweise(a, b), faecher: faecher.length, teile: { a, b, hin, her, aus, ein, attr, weltA, weltB, brauchtA, hatB, lesen0 },
            vert: vertBauen([{ a, b, hin, aus, attr, weltA, brauchtA, lesen0 }]), frag: (vorher, ende) => fragBauen([{ b, her, ein, weltB, hatB, lesen0 }], vorher, ende)
        };
    }

    /** Liest der Effekt das vorige Bild nur genau an der eigenen Stelle (Farbkorrektur, Vignette)? Dann passt er mit seinem Vorgänger in einen Durchgang. */
    function istPunktweise(a, b) {
        const text = b.rumpf.join('\n'), vert = a.rumpf.join('\n');
        if (b.lesungen.sonst || !b.lesungen.haupt || a.samplers.length || /\bdiscard\b/.test(text)) return false;
        const uv = a.attribute.find(x => /TexCoord/i.test(x.name));
        if (!uv) return false;
        return [...text.matchAll(/\bvorher_\(/g)].every(m => {
            const w = text.slice(m.index + 8).match(/^((x_\w+)(?:\.xy)?)\)/);
            if (!w || !b.varyings.some(x => name(x.name) === w[2])) return false;
            const setzt = t => [...t.matchAll(new RegExp(`\\b${w[2]}(?:\\.(\\w+))?\\s*(?:[-+*/]?=(?!=)|\\+\\+|--)\\s*([^;]*);`, 'g'))].filter(x => !x[1] || /[xyrgst]/.test(x[1]));
            const vorn = setzt(vert);
            return !setzt(text).length && vorn.length === 1 && vorn[0][0].includes(' = ') && (!vorn[0][1] || /^xy/.test(vorn[0][1])) && new RegExp(`^(vec4\\()?${name(uv.name)}(\\.xy(xy)?)?(,.*\\))?$`).test(vorn[0][2].trim());
        });
    }
    function vertBauen(l) {
        return `#version 300 es
precision highp float;
in vec2 ecke;
uniform mat3 lage;
uniform vec3 tief;
uniform vec2 masse_;
out vec2 uv0;
${HILFEN}
${l.map((t, k) => umbenennen(`${t.hin.join('\n')}
${t.a.kopf.join('\n')}
${t.brauchtA ? t.lesen0 : ''}
vec4 x_gl_Position;
${t.weltA.join('\n')}
${t.a.attribute.map(x => `${typName(x.typ)} ${name(x.name)};`).join('\n')}
${t.a.ankuendigung.join('\n')}
${t.a.rumpf.join('\n')}`, k)).join('\n')}
void main() {
    uv0 = vec2(ecke.x, 1.0 - ecke.y);
    vec2 ort = (ecke - 0.5) * masse_;
    ${l.map((t, k) => umbenennen(`${t.attr.map(x => x.replace(/^\S+ /, '')).join('\n    ')}
    ${t.a.starten.join('\n    ')}
    x_main();
    ${t.aus.join('\n    ')}`, k)).join('\n    ')}
    vec3 wohin_ = lage * vec3(ecke - 0.5, 1.0);
    gl_Position = vec4(wohin_.xy, dot(tief, vec3(ecke - 0.5, 1.0)), wohin_.z);
}`;
    }
    /** Shader für ein 3D-Modell: wie uebersetzen(), aber mit den echten Punkten. `hat` sagt, welche Werte das Netz mitbringt. Knochen biegen wir vorher. */
    function modell(vert, frag, schalter, gefuellt, datei, hat, ende) {
        const u = uebersetzen(vert, frag, schalter, gefuellt, datei), t = u.teile, da = n => hat[n] != null;
        const attr = t.a.attribute.map(x => {
            const n = x.typ.n, typ = typName(x.typ), voll = /Position/i.test(x.name) ? ['p_', 3, '1.0'] : /Normal/i.test(x.name) ? ['n_', 3, '0.0'] : /Bitangent/i.test(x.name) ? ['(cross(n_, t_.xyz) * t_.w)', 3, '0.0'] : /Tangent/i.test(x.name) ? ['t_', 4, '0.0'] : /TexCoord|uv/i.test(x.name) ? ['uv_', 2, '0.0'] : /Color/i.test(x.name) ? ['vec4(1.0)', 4, '1.0'] : ['vec4(0.0)', 4, '0.0'];
            const [w, hatN, rest] = voll, c = n === hatN ? w : n < hatN ? `${w}.${'xyzw'.slice(0, n)}` : `vec${n}(${[w, ...Array(n - hatN - 1).fill('0.0'), rest].join(', ')})`;
            return `${name(x.name)} = ${x.typ.b === 'f' ? c : `${typ}(${c})`};`;
        });
        return { ...u, vert: `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 ort;
${da('normale') ? 'layout(location = 1) in vec3 normale;' : ''}
${da('tangente') ? 'layout(location = 2) in vec4 tangente;' : ''}
${da('wer') ? 'layout(location = 3) in uvec4 wer;\nlayout(location = 4) in vec4 wieviel;\nuniform highp sampler2D knochen;\nuniform int zeile;\nmat4 knochenM(uint k) { int x = int(k) * 3; return transpose(mat4(texelFetch(knochen, ivec2(x, zeile), 0), texelFetch(knochen, ivec2(x + 1, zeile), 0), texelFetch(knochen, ivec2(x + 2, zeile), 0), vec4(0.0, 0.0, 0.0, 1.0))); }' : ''}
${da('stelle') ? 'layout(location = 5) in vec2 stelle;' : ''}
${HILFEN}
${t.hin.join('\n')}
${t.a.kopf.join('\n')}
${t.brauchtA ? t.lesen0 : ''}
vec4 x_gl_Position;
${t.weltA.join('\n')}
${t.a.attribute.map(x => `${typName(x.typ)} ${name(x.name)};`).join('\n')}
${t.a.ankuendigung.join('\n')}
${t.a.rumpf.join('\n')}
void main() {
    vec3 p_ = ort, n_ = ${da('normale') ? 'normale' : 'vec3(0.0, 1.0, 0.0)'};
    vec4 t_ = ${da('tangente') ? 'tangente' : 'vec4(1.0, 0.0, 0.0, 1.0)'};
    vec2 uv_ = ${da('stelle') ? 'stelle' : 'vec2(0.0)'};
    ${da('wer') ? 'mat4 k_ = knochenM(wer.x) * wieviel.x + knochenM(wer.y) * wieviel.y + knochenM(wer.z) * wieviel.z + knochenM(wer.w) * wieviel.w;\n    p_ = (k_ * vec4(p_, 1.0)).xyz; n_ = mat3(k_) * n_; t_.xyz = mat3(k_) * t_.xyz;' : ''}
    ${attr.join('\n    ')}
    ${t.a.starten.join('\n    ')}
    x_main();
    ${t.aus.join('\n    ')}
    gl_Position = x_gl_Position;
}`, frag: `#version 300 es
precision highp float;
precision highp int;
out vec4 farbe;
${fragBauen([{ b: t.b, her: t.her, ein: t.ein, weltB: t.weltB, hatB: t.hatB, lesen0: t.lesen0 }], null, ende)}` };
    }
    /** Shader für Teilchen: eine Ecke je Punkt, alles andere je Teilchen (Partikel im Renderer). Flach bleibt die Tiefe 0, sonst schnitte die Grafikkarte Teilchen weg. */
    function teilchen(vert, frag, schalter, gefuellt, datei, flach) {
        const u = uebersetzen(vert, frag, schalter, gefuellt, datei), t = u.teile;
        // Was hinter den Teilchen liegt, gibt es für fremde Shader nicht.
        if (u.texturen.some(x => /^_rt_/.test(x.default || '') && !gefuellt.includes(x.nr))) throw new Error('braucht das Bild dahinter');
        const WERT = { a_Position: 'vec4(ort.xy, nummer.z, 1.0)', a_TexCoordVec4: 'vec4(ecke.x, 1.0 - ecke.y, ort.w, ort.z)', a_TexCoordC2: 'vec4(drehung, 0.0, 0.0)', a_TexCoordVec4C1: 'tempo', a_TexCoord: 'vec4(ecke.x, 1.0 - ecke.y, 0.0, 0.0)', a_Color: 'farb' };
        const attr = t.a.attribute.map(x => {
            if (!WERT[x.name] || x.typ.b !== 'f') throw new Error(`„${x.name}“ kennen Teilchen nicht`);
            return `${name(x.name)} = (${WERT[x.name]})${x.typ.n < 4 ? `.${'xyzw'.slice(0, x.typ.n)}` : ''};`;
        });
        return { ...u, vert: `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec2 ecke;
layout(location = 1) in vec4 ort;
layout(location = 2) in vec4 farb;
layout(location = 3) in vec3 nummer;
layout(location = 4) in vec4 tempo;       // Richtung, gelebter Anteil
layout(location = 5) in vec2 drehung;
${HILFEN}
${t.hin.join('\n')}
${t.a.kopf.join('\n')}
${t.brauchtA ? t.lesen0 : ''}
vec4 x_gl_Position;
${t.weltA.join('\n')}
${t.a.attribute.map(x => `${typName(x.typ)} ${name(x.name)};`).join('\n')}
${t.a.ankuendigung.join('\n')}
${t.a.rumpf.join('\n')}
void main() {
    ${attr.join('\n    ')}
    ${t.a.starten.join('\n    ')}
    x_main();
    ${t.aus.join('\n    ')}
    gl_Position = ${flach ? 'vec4(x_gl_Position.xy, 0.0, x_gl_Position.w)' : 'x_gl_Position'};
}`, frag: `#version 300 es
precision highp float;
precision highp int;
out vec4 farbe;
${fragBauen([{ b: t.b, her: t.her, ein: t.ein, weltB: t.weltB, hatB: t.hatB, lesen0: t.lesen0 }], null, 'farbe = clamp(x_gl_FragColor, 0.0, 1.0);')}` };
    }
    /** Teilchen aus dem Paket → { u, texturen } oder null, wenn unser eigener Shader reicht. Wirft, wenn etwas davon nicht geht. Auch pruefen() fragt hier. */
    function teilchenVon(mat, paket, { bogen = false, spur = false, flach = true } = {}) {
        const s = String(mat?.shader || ''), text = n => { const b = paket.get(`shaders/${n}`); return b ? dekoder.decode(b) : null; };
        if (!s || /^generic/.test(s)) return null;
        const vert = text(`${s}.vert`), frag = text(`${s}.frag`), namen = mat.textures || [];
        if (!vert || !frag) throw new Error('Shader fehlt');
        if (namen.some(n => /^_rt_/.test(n || ''))) throw new Error('braucht das Bild dahinter');
        return { namen, u: teilchen(vert, frag, { ...mat.combos, SPRITESHEET: bogen ? 1 : 0, TRAILRENDERER: spur ? 1 : 0, THICKFORMAT: bogen || spur ? 1 : 0 }, namen.flatMap((n, i) => n ? [i] : []), text, flach) };
    }
    function fragBauen(l, vorher, ende) {
        return `${HILFEN}
${l.map((t, k) => umbenennen(`${vorher || k ? t.b.kopf.filter(x => x !== 'uniform sampler2D x_g_Texture0;').join('\n') : `${t.b.kopf.join('\n')}\n${t.hatB ? t.lesen0 : ''}`}
${k ? 'vec4 davor_;\nvec4 vorher_(vec2 u) { return davor_; }' : vorher || ''}
${t.her.join('\n')}
vec4 x_gl_FragColor;
${t.weltB.join('\n')}
${t.b.ankuendigung.join('\n')}
${t.b.rumpf.join('\n')}`, k)).join('\n')}
void main() {
    ${l.map((t, k) => `${k ? `davor${k}_ = clamp(${umbenennen('x_gl_FragColor', k - 1)}, 0.0, 1.0);` : ''}
    ${umbenennen(`x_gl_FragColor = vec4(0.0);
    ${t.ein.join('\n    ')}
    ${t.b.starten.join('\n    ')}
    x_main();`, k)}`).join('\n    ')}
    ${l.length > 1 ? `x_gl_FragColor = ${umbenennen('x_gl_FragColor', l.length - 1)};` : ''}
    ${ende}
}`;
    }
    /** Namen des k-ten Effekts in einem gemeinsamen Shader */
    function umbenennen(t, k) { return k ? t.replace(/\b(x_|y_x_|v_(?=\d)|vorher_|davor_)/g, m => `${m.slice(0, -1)}${k}_`) : t; }
    /** Mehrere Effekte in einen Durchgang: Alle nach dem ersten müssen punktweise sein. */
    const verbinden = l => l.length === 1 ? l[0] : { ...l[0], vert: vertBauen(l.map(u => u.teile)), frag: (vorher, ende) => fragBauen(l.map(u => u.teile), vorher, ende) };

    /** „usershadervalues“: Regler → Name im Shader. Der Regler gewinnt, sonst gilt der feste Wert. */
    function vonReglern(mat) {
        const l = Object.entries(mat.usershadervalues || {}).filter(([, n]) => typeof n === 'string');
        return l.length ? Object.fromEntries(l.map(([regler, n]) => [n, { user: regler, value: mat.constantshadervalues?.[n] }])) : null;
    }

    // ================================================================== Ein ganzer Effekt

    const dekoder = new TextDecoder();
    const gemerkt = new Map();
    /** Effekt aus der Szene + Paket → { paesse: [{ u, namen, werte, ziel, binde }], fbos }. Wirft, wenn etwas davon nicht geht. */
    function effekt(e, paket, json) {
        const text = pfad => { const b = paket.get(pfad); return b ? dekoder.decode(b) : null; };
        if (!paket.has(e.file)) throw new Error('Effekt fehlt im Paket');
        const plan = json(paket.get(e.file)), paesse = [];
        for (const [i, p] of (plan.passes || []).entries()) {
            if (p.command) throw new Error(`Befehl „${p.command}“ geht noch nicht`);
            const mat = paket.has(p.material) ? json(paket.get(p.material)).passes?.[0] : null;
            if (!mat) throw new Error('Material fehlt');
            const vert = text(`shaders/${mat.shader}.vert`), frag = text(`shaders/${mat.shader}.frag`), sz = e.passes?.[i] || {};
            if (!vert || !frag) throw new Error('Shader fehlt');
            const namen = [];
            for (const l of [mat.textures, sz.textures]) (l || []).forEach((n, k) => { if (n) namen[k] = n; });
            (sz.usertextures || mat.usertextures || []).forEach((n, k) => { const w = typeof n === 'object' ? n?.name : n; if (w === '$mediaThumbnail' || w === '$mediaPreviousThumbnail') namen[k] = `${w}|${namen[k] || ''}`; });
            const binde = {};
            for (const b of p.bind || []) binde[b.index] = b.name;
            const gefuellt = [...new Set([...Object.keys(namen).filter(k => namen[k]), ...Object.keys(binde)])].map(Number), schalter = { ...mat.combos, ...sz.combos };
            const schluessel = JSON.stringify([mat.shader, schalter, gefuellt]);
            if (!gemerkt.has(schluessel)) gemerkt.set(schluessel, uebersetzen(vert, frag, schalter, gefuellt, n => text(`shaders/${n}`)));
            paesse.push({ u: gemerkt.get(schluessel), namen, binde, werte: [vonReglern(mat), sz.constantshadervalues, mat.constantshadervalues].filter(Boolean), ziel: p.target || null });
        }
        if (!paesse.length) throw new Error('Effekt ist leer');
        if (paesse.at(-1).ziel) throw new Error('Effekt hat keine Ausgabe');
        const fbos = new Map((plan.fbos || []).map(f => [f.name, Math.max(1, Number(f.scale) || 1)]));
        return { paesse, fbos };
    }

    return { uebersetzen, vorgaben, effekt, verbinden, umbenennen, modell, teilchenVon, vonReglern };
};
