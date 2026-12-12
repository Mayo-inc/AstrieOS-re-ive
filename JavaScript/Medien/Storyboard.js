/* osu!-Storyboards: einlesen (.osb + [Events] der .osu) und zeichnen.
 *
 *   const szene = await Storyboard.ausDateien(dateien, beatmap)   // dateien: [{ name, blob }]
 *   const bild  = Storyboard.erstellen(canvas, szene)            // WebGL, sonst Canvas 2D
 *   bild.zeichnen(zeitMs)  ·  bild.zerstoeren()
 *
 * Unterstützt: Sprite, Animation (LoopForever/LoopOnce), Ebenen Background/Pass/Foreground/Overlay
 * (Fail wird nie gezeigt – im Mediaplayer spielt niemand), alle Ursprünge, Variablen ($name=…),
 * Befehle F M MX MY S V R C P(H/V/A), Ketten-Kurzform („F,0,0,500,0,1,0“), Schleifen (L),
 * alle 35 Easings. Trigger (T) brauchen Gameplay und werden übersprungen, Samples ebenso.
 * Koordinaten: 640×480, Breitbild bis −107…747 („WidescreenStoryboard“). */
(() => {
    // Eigene Adresse merken (geht nur beim ersten Ausführen) – der Einlese-Worker lädt dieselbe Datei.
    const SKRIPT_URL = (typeof document !== 'undefined' && document.currentScript?.src) || '';
    const EBENEN = { background: 0, fail: 1, pass: 2, foreground: 3, overlay: 4 };
    const EBENE_NUMMER = ['background', 'fail', 'pass', 'foreground', 'overlay'];
    const URSPRUNG = {
        topleft: [0, 0], centre: [0.5, 0.5], center: [0.5, 0.5], centreleft: [0, 0.5], topright: [1, 0],
        bottomcentre: [0.5, 1], topcentre: [0.5, 0], custom: [0, 0], centreright: [1, 0.5],
        bottomleft: [0, 1], bottomright: [1, 1]
    };
    const URSPRUNG_NUMMER = ['topleft', 'centre', 'centreleft', 'topright', 'bottomcentre', 'topcentre', 'custom', 'centreright', 'bottomleft', 'bottomright'];
    const WERTE = { F: 1, S: 1, V: 2, R: 1, M: 2, MX: 1, MY: 1, C: 3 };
    const MAX_OBJEKTE = 40000;

    // ------------------------------------------------------------ Easings (osu!-Nummern 0–34)

    const { PI, sqrt, sin, cos, pow } = Math;
    const umkehren = f => t => 1 - f(1 - t);
    const inOut = f => t => (t < 0.5 ? f(2 * t) / 2 : 1 - f(2 - 2 * t) / 2);
    const bounceOut = t => {
        if (t < 1 / 2.75) return 7.5625 * t * t;
        if (t < 2 / 2.75) return 7.5625 * (t -= 1.5 / 2.75) * t + 0.75;
        if (t < 2.5 / 2.75) return 7.5625 * (t -= 2.25 / 2.75) * t + 0.9375;
        return 7.5625 * (t -= 2.625 / 2.75) * t + 0.984375;
    };
    const inQuad = t => t * t;
    const inCubic = t => t * t * t;
    const inQuart = t => t * t * t * t;
    const inQuint = t => t * t * t * t * t;
    const inSine = t => 1 - cos(t * PI / 2);
    const inExpo = t => (t === 0 ? 0 : pow(2, 10 * (t - 1)));
    const inCirc = t => 1 - sqrt(Math.max(0, 1 - t * t));
    const inBack = t => t * t * (2.70158 * t - 1.70158);
    const outElastic = t => pow(2, -10 * t) * sin((t - 0.075) * (2 * PI) / 0.3) + 1;
    const outElasticHalf = t => pow(2, -10 * t) * sin((0.5 * t - 0.075) * (2 * PI) / 0.3) + 1;
    const outElasticQuarter = t => pow(2, -10 * t) * sin((0.25 * t - 0.075) * (2 * PI) / 0.3) + 1;
    const inOutBack = t => {
        const c = 1.70158 * 1.525;
        return t < 0.5
            ? (pow(2 * t, 2) * ((c + 1) * 2 * t - c)) / 2
            : (pow(2 * t - 2, 2) * ((c + 1) * (t * 2 - 2) + c) + 2) / 2;
    };
    const EASING = [
        t => t,                                                        // 0 Linear
        umkehren(inQuad), inQuad,                                      // 1 Out, 2 In
        inQuad, umkehren(inQuad), inOut(inQuad),                       // 3–5 Quad
        inCubic, umkehren(inCubic), inOut(inCubic),                    // 6–8 Cubic
        inQuart, umkehren(inQuart), inOut(inQuart),                    // 9–11 Quart
        inQuint, umkehren(inQuint), inOut(inQuint),                    // 12–14 Quint
        inSine, umkehren(inSine), inOut(inSine),                       // 15–17 Sine
        inExpo, umkehren(inExpo), inOut(inExpo),                       // 18–20 Expo
        inCirc, umkehren(inCirc), inOut(inCirc),                       // 21–23 Circ
        umkehren(outElastic), outElastic, outElasticHalf, outElasticQuarter, inOut(umkehren(outElastic)), // 24–28 Elastic
        inBack, umkehren(inBack), inOutBack,                           // 29–31 Back
        umkehren(bounceOut), bounceOut, inOut(umkehren(bounceOut))     // 32–34 Bounce
    ];

    // ------------------------------------------------------------ Einlesen

    const pfadNormal = pfad => String(pfad || '').trim().replace(/^"|"$/g, '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();

    function abschnitte(text) {
        const ergebnis = {};
        let aktuell = null;
        String(text || '').split(/\r?\n/).forEach(zeile => {
            const kopf = zeile.match(/^\s*\[([^\]]+)\]\s*$/);
            if (kopf) {
                aktuell = kopf[1].toLowerCase();
                ergebnis[aktuell] ||= [];
                return;
            }
            if (aktuell) ergebnis[aktuell].push(zeile);
        });
        return ergebnis;
    }

    function variablen(zeilen = []) {
        const liste = [];
        zeilen.forEach(zeile => {
            const treffer = zeile.match(/^\s*(\$[^=\s]+)\s*=\s*(.*)$/);
            if (treffer) liste.push([treffer[1], treffer[2].trim()]);
        });
        // Längere Namen zuerst, damit $ab nicht von $a zerschnitten wird.
        return liste.sort((a, b) => b[0].length - a[0].length);
    }

    /** Eine Befehlszeile in Segmente zerlegen (inkl. Ketten-Kurzform). */
    function befehl(teile, versatz = 0) {
        const art = teile[0];
        const ease = Math.max(0, Math.min(34, Number(teile[1]) || 0));
        const start = Number(teile[2]);
        if (!Number.isFinite(start)) return null;
        const endeRoh = teile[3] === undefined || teile[3].trim() === '' ? start : Number(teile[3]);
        const ende = Number.isFinite(endeRoh) ? Math.max(start, endeRoh) : start;
        if (art === 'P') {
            const welche = String(teile[4] || '').trim().toUpperCase();
            return ['H', 'V', 'A'].includes(welche) ? [{ art: `P${welche}`, s: start + versatz, e: ende + versatz }] : null;
        }
        const n = WERTE[art];
        if (!n) return null;
        const zahlen = teile.slice(4).map(Number);
        if (zahlen.length < n || zahlen.some(z => !Number.isFinite(z))) return null;
        const zustaende = [];
        for (let i = 0; i + n <= zahlen.length; i += n) zustaende.push(n === 1 ? zahlen[i] : zahlen.slice(i, i + n));
        const dauer = ende - start;
        const segmente = [];
        if (zustaende.length === 1) {
            segmente.push({ s: start, e: ende, a: zustaende[0], b: zustaende[0], ease });
        } else {
            for (let i = 0; i < zustaende.length - 1; i++) {
                segmente.push({ s: start + dauer * i, e: ende + dauer * i, a: zustaende[i], b: zustaende[i + 1], ease });
            }
        }
        return segmente.flatMap(seg => {
            const s = seg.s + versatz;
            const e = seg.e + versatz;
            if (art === 'M') return [{ art: 'MX', s, e, a: seg.a[0], b: seg.b[0], ease }, { art: 'MY', s, e, a: seg.a[1], b: seg.b[1], ease }];
            return [{ art, s, e, a: seg.a, b: seg.b, ease }];
        });
    }

    function objektAnlegen(teile, quelle) {
        const typ = teile[0].trim();
        const istAnimation = typ === 'Animation' || typ === '6';
        if (!istAnimation && typ !== 'Sprite' && typ !== '4') return null;
        const ebeneRoh = String(teile[1] || '').trim().toLowerCase();
        const ebene = EBENEN[ebeneRoh] ?? EBENEN[EBENE_NUMMER[Number(ebeneRoh)]] ?? 0;
        const ursprungRoh = String(teile[2] || '').trim().toLowerCase();
        const ursprung = URSPRUNG[ursprungRoh] || URSPRUNG[URSPRUNG_NUMMER[Number(ursprungRoh)]] || URSPRUNG.topleft;
        const objekt = {
            ebene,
            quelle,
            ursprung,
            pfad: pfadNormal(teile[3]),
            x: Number(teile[4]) || 0,
            y: Number(teile[5]) || 0,
            animation: null,
            kanaele: {},
            start: Infinity,
            ende: -Infinity
        };
        if (istAnimation) {
            const bilder = Math.max(1, Math.floor(Number(teile[6]) || 1));
            objekt.animation = {
                bilder,
                verzoegerung: Math.max(1, Number(teile[7]) || 16),
                fuerImmer: !/^(LoopOnce|1)$/i.test(String(teile[8] || '').trim()),
                pfade: Array.from({ length: bilder }, (_, i) => objekt.pfad.replace(/(\.[^./]+)?$/, ext => `${i}${ext || ''}`))
            };
        }
        return objekt;
    }

    function segmentAnhaengen(objekt, seg) {
        (objekt.kanaele[seg.art] ||= []).push(seg);
        objekt.start = Math.min(objekt.start, seg.s);
        objekt.ende = Math.max(objekt.ende, seg.e);
    }

    /** Schleife ausrollen: Kinder-Befehle stehen relativ zum Schleifenstart. */
    function schleifeAusrollen(objekt, schleife) {
        if (!schleife.kinder.length) return;
        const anfang = Math.min(...schleife.kinder.map(k => k.s));
        const ende = Math.max(...schleife.kinder.map(k => k.e));
        const laenge = Math.max(0, ende - anfang);
        const durchgaenge = Math.min(10000, Math.max(1, schleife.anzahl));
        for (let i = 0; i < durchgaenge; i++) {
            const versatz = schleife.start + i * laenge;
            schleife.kinder.forEach(k => segmentAnhaengen(objekt, { ...k, s: k.s + versatz, e: k.e + versatz }));
            if (laenge === 0) break;
        }
    }

    function eventsLesen(zeilen, vars, quelle, objekte) {
        let objekt = null;
        let gruppe = null; // { typ: 'L'|'T', ... }
        const abschliessen = () => {
            if (gruppe?.typ === 'L' && objekt) schleifeAusrollen(objekt, gruppe);
            gruppe = null;
        };
        for (const roh of zeilen) {
            if (objekte.length >= MAX_OBJEKTE) break;
            if (!roh.trim() || roh.trimStart().startsWith('//')) continue;
            let zeile = roh;
            if (vars.length && zeile.includes('$')) vars.forEach(([name, wert]) => { zeile = zeile.split(name).join(wert); });
            const tiefe = zeile.match(/^[ _]*/)[0].length;
            const teile = zeile.slice(tiefe).split(',');

            if (tiefe === 0) {
                abschliessen();
                objekt = objektAnlegen(teile, quelle);
                if (objekt) objekte.push(objekt);
                continue;
            }
            if (!objekt) continue;
            const art = teile[0].trim();
            if (tiefe === 1) {
                abschliessen();
                if (art === 'L') {
                    gruppe = { typ: 'L', start: Number(teile[1]) || 0, anzahl: Number(teile[2]) || 1, kinder: [] };
                } else if (art === 'T') {
                    gruppe = { typ: 'T' }; // Trigger brauchen Gameplay – Kinder überspringen
                } else {
                    (befehl(teile.map(t => t.trim())) || []).forEach(seg => segmentAnhaengen(objekt, seg));
                }
                continue;
            }
            if (gruppe?.typ === 'L') (befehl(teile.map(t => t.trim())) || []).forEach(seg => gruppe.kinder.push(seg));
        }
        abschliessen();
    }

    function hintergrundAus(zeilen = []) {
        for (const zeile of zeilen) {
            const treffer = zeile.match(/^0\s*,\s*0\s*,\s*"?([^",]+)"?/);
            if (treffer) return pfadNormal(treffer[1]);
        }
        return '';
    }

    /** Text der .osb und .osu → Szene (ohne Bilder). */
    function lesen(osbText, osuText) {
        const osb = abschnitte(osbText);
        const osu = abschnitte(osuText);
        const vars = variablen(osb.variables || []);
        const objekte = [];
        if (osbText) eventsLesen(osb.events || [], vars, 'osb', objekte);
        if (osuText) eventsLesen(osu.events || [], vars, 'osu', objekte);

        const sichtbar = objekte.filter(o => o.ebene !== EBENEN.fail && Number.isFinite(o.start) && o.ende >= o.start);
        sichtbar.forEach(o => Object.values(o.kanaele).forEach(kanal => kanal.sort((a, b) => a.s - b.s)));
        // Zeichenreihenfolge: Ebene, dann Reihenfolge in der Datei (.osb vor .osu).
        sichtbar.forEach((o, i) => { o.reihe = i; });
        sichtbar.sort((a, b) => a.ebene - b.ebene || a.reihe - b.reihe);

        const general = Object.fromEntries((osu.general || []).map(z => z.split(':')).filter(t => t.length > 1).map(([k, ...v]) => [k.trim().toLowerCase(), v.join(':').trim()]));
        const hintergrund = hintergrundAus(osu.events);
        const pfade = new Set();
        sichtbar.forEach(o => (o.animation ? o.animation.pfade : [o.pfad]).forEach(p => pfade.add(p)));
        return {
            objekte: sichtbar,
            pfade: [...pfade],
            breitbild: general.widescreenstoryboard === '1',
            hintergrund,
            // Nutzt das Storyboard das Hintergrundbild selbst, blendet osu! das normale aus.
            hintergrundVerdeckt: Boolean(hintergrund && pfade.has(hintergrund))
        };
    }

    // ------------------------------------------------------------ Zustand zu einer Zeit

    function wert(kanal, t, standard) {
        if (!kanal) return standard;
        if (t < kanal[0].s) return kanal[0].a;
        let lo = 0;
        let hi = kanal.length - 1;
        while (lo < hi) {
            const mitte = (lo + hi + 1) >> 1;
            if (kanal[mitte].s <= t) lo = mitte;
            else hi = mitte - 1;
        }
        const seg = kanal[lo];
        if (t >= seg.e || seg.e <= seg.s) return seg.b;
        const p = EASING[seg.ease]((t - seg.s) / (seg.e - seg.s));
        if (typeof seg.a === 'number') return seg.a + (seg.b - seg.a) * p;
        return seg.a.map((a, i) => a + (seg.b[i] - a) * p);
    }

    function aktiv(kanal, t) {
        if (!kanal) return false;
        return kanal.some(seg => (seg.s === seg.e ? t >= seg.s : t >= seg.s && t < seg.e));
    }

    /** Alle sichtbaren Sprites zur Zeit t (ms) – für beide Zeichen-Wege gleich. */
    function sprites(szene, t, texturen) {
        const liste = [];
        for (const o of szene.objekte) {
            if (t < o.start || t > o.ende) continue;
            const k = o.kanaele;
            const alpha = wert(k.F, t, 1);
            if (alpha <= 0.001) continue;
            let pfad = o.pfad;
            if (o.animation) {
                let bild = Math.floor((t - o.start) / o.animation.verzoegerung);
                bild = o.animation.fuerImmer ? bild % o.animation.bilder : Math.min(bild, o.animation.bilder - 1);
                pfad = o.animation.pfade[Math.max(0, bild)];
            }
            const tex = texturen.get(pfad);
            if (!tex) continue;
            const s = wert(k.S, t, 1);
            const v = wert(k.V, t, null);
            const sx = s * (v ? v[0] : 1);
            const sy = s * (v ? v[1] : 1);
            if (sx === 0 || sy === 0) continue;
            const farbe = wert(k.C, t, null);
            liste.push({
                tex,
                x: wert(k.MX, t, o.x),
                y: wert(k.MY, t, o.y),
                sx,
                sy,
                r: wert(k.R, t, 0),
                ox: o.ursprung[0],
                oy: o.ursprung[1],
                alpha: Math.min(1, alpha),
                farbe: farbe ? [farbe[0] / 255, farbe[1] / 255, farbe[2] / 255] : [1, 1, 1],
                flipH: aktiv(k.PH, t),
                flipV: aktiv(k.PV, t),
                additiv: aktiv(k.PA, t)
            });
        }
        return liste;
    }

    /** Storyboard-Raum (640×480) → Canvas-Pixel. Breitbild zeigt −107…747. */
    function abbildung(breite, hoehe) {
        const k = breite / hoehe >= 4 / 3 ? hoehe / 480 : breite / 640;
        return { k, dx: breite / 2 - 320 * k, dy: hoehe / 2 - 240 * k };
    }

    // ------------------------------------------------------------ WebGL

    const VS = `#version 300 es
        in vec2 a_ecke;
        uniform vec2 u_aufloesung;
        uniform vec2 u_pos;      // Ursprungspunkt in Pixeln
        uniform vec2 u_groesse;  // Bildgröße * Skalierung in Pixeln (mit Vorzeichen)
        uniform vec2 u_ursprung; // 0…1
        uniform float u_drehung;
        uniform vec2 u_flip;
        out vec2 v_uv;
        void main() {
            vec2 lokal = (a_ecke - u_ursprung) * u_groesse;
            float c = cos(u_drehung), s = sin(u_drehung);
            vec2 welt = u_pos + vec2(lokal.x * c - lokal.y * s, lokal.x * s + lokal.y * c);
            vec2 clip = welt / u_aufloesung * 2.0 - 1.0;
            gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
            v_uv = mix(a_ecke, 1.0 - a_ecke, u_flip);
        }`;
    const FS = `#version 300 es
        precision mediump float;
        in vec2 v_uv;
        uniform sampler2D u_bild;
        uniform vec4 u_farbe; // rgb Tönung, a Deckkraft
        out vec4 farbe;
        void main() {
            vec4 t = texture(u_bild, v_uv); // vormultipliziert
            farbe = vec4(t.rgb * u_farbe.rgb, t.a) * u_farbe.a;
        }`;

    class WebGLBild {
        constructor(canvas, szene) {
            this.canvas = canvas;
            this.szene = szene;
            const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'low-power' });
            if (!gl) throw new Error('WebGL2 fehlt');
            this.gl = gl;
            const shader = (typ, quelle) => {
                const s = gl.createShader(typ);
                gl.shaderSource(s, quelle);
                gl.compileShader(s);
                if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
                return s;
            };
            const prog = gl.createProgram();
            gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
            gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
            gl.linkProgram(prog);
            if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
            this.prog = prog;
            this.u = Object.fromEntries(['u_aufloesung', 'u_pos', 'u_groesse', 'u_ursprung', 'u_drehung', 'u_flip', 'u_bild', 'u_farbe'].map(n => [n, gl.getUniformLocation(prog, n)]));
            this.vao = gl.createVertexArray();
            gl.bindVertexArray(this.vao);
            const puffer = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, puffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
            const ort = gl.getAttribLocation(prog, 'a_ecke');
            gl.enableVertexAttribArray(ort);
            gl.vertexAttribPointer(ort, 2, gl.FLOAT, false, 0, 0);
            gl.enable(gl.BLEND);
            this.texturen = new Map();
            this.maxTextur = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        }

        textur(pfad, bitmap) {
            const gl = this.gl;
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            this.texturen.set(pfad, { tex, b: bitmap.width, h: bitmap.height });
            bitmap.close?.();
        }

        zeichnen(t, breite, hoehe, hintergrundSchwarz) {
            const gl = this.gl;
            gl.viewport(0, 0, breite, hoehe);
            gl.disable(gl.SCISSOR_TEST);
            gl.clearColor(0, 0, 0, hintergrundSchwarz ? 1 : 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            const { k, dx, dy } = abbildung(breite, hoehe);
            if (!this.szene.breitbild) {
                gl.enable(gl.SCISSOR_TEST);
                // WebGL zählt von unten.
                gl.scissor(Math.round(dx), Math.round(hoehe - dy - 480 * k), Math.round(640 * k), Math.round(480 * k));
            }
            gl.useProgram(this.prog);
            gl.bindVertexArray(this.vao);
            gl.uniform2f(this.u.u_aufloesung, breite, hoehe);
            gl.uniform1i(this.u.u_bild, 0);
            gl.activeTexture(gl.TEXTURE0);
            let additiv = null;
            let letzteTex = null;
            const liste = sprites(this.szene, t, this.texturen);
            for (const sp of liste) {
                if (sp.additiv !== additiv) {
                    additiv = sp.additiv;
                    if (additiv) gl.blendFunc(gl.ONE, gl.ONE);
                    else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                }
                if (sp.tex !== letzteTex) {
                    gl.bindTexture(gl.TEXTURE_2D, sp.tex.tex);
                    letzteTex = sp.tex;
                }
                gl.uniform2f(this.u.u_pos, dx + sp.x * k, dy + sp.y * k);
                gl.uniform2f(this.u.u_groesse, sp.tex.b * sp.sx * k, sp.tex.h * sp.sy * k);
                gl.uniform2f(this.u.u_ursprung, sp.ox, sp.oy);
                gl.uniform1f(this.u.u_drehung, sp.r);
                gl.uniform2f(this.u.u_flip, sp.flipH ? 1 : 0, sp.flipV ? 1 : 0);
                gl.uniform4f(this.u.u_farbe, sp.farbe[0], sp.farbe[1], sp.farbe[2], sp.alpha);
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            }
            return liste.length;
        }

        zerstoeren() {
            const gl = this.gl;
            this.texturen.forEach(({ tex }) => gl.deleteTexture(tex));
            this.texturen.clear();
            gl.getExtension('WEBGL_lose_context')?.loseContext();
        }
    }

    // ------------------------------------------------------------ Canvas 2D (Ersatz ohne WebGL, ohne Farbtönung)

    class Canvas2DBild {
        constructor(canvas, szene) {
            this.canvas = canvas;
            this.szene = szene;
            this.ctx = canvas.getContext('2d');
            this.texturen = new Map();
            this.maxTextur = 8192;
        }

        textur(pfad, bitmap) {
            this.texturen.set(pfad, { bild: bitmap, b: bitmap.width, h: bitmap.height });
        }

        zeichnen(t, breite, hoehe, hintergrundSchwarz) {
            const ctx = this.ctx;
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = 'source-over';
            ctx.clearRect(0, 0, breite, hoehe);
            if (hintergrundSchwarz) {
                ctx.fillStyle = '#000';
                ctx.fillRect(0, 0, breite, hoehe);
            }
            const { k, dx, dy } = abbildung(breite, hoehe);
            ctx.save();
            if (!this.szene.breitbild) {
                ctx.beginPath();
                ctx.rect(dx, dy, 640 * k, 480 * k);
                ctx.clip();
            }
            const liste = sprites(this.szene, t, this.texturen);
            for (const sp of liste) {
                ctx.globalCompositeOperation = sp.additiv ? 'lighter' : 'source-over';
                ctx.globalAlpha = sp.alpha;
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.translate(dx + sp.x * k, dy + sp.y * k);
                ctx.rotate(sp.r);
                ctx.scale(sp.sx * k * (sp.flipH ? -1 : 1), sp.sy * k * (sp.flipV ? -1 : 1));
                const ox = sp.flipH ? 1 - sp.ox : sp.ox;
                const oy = sp.flipV ? 1 - sp.oy : sp.oy;
                ctx.drawImage(sp.tex.bild, -ox * sp.tex.b, -oy * sp.tex.h);
            }
            ctx.restore();
            return liste.length;
        }

        zerstoeren() {
            this.texturen.forEach(({ bild }) => bild.close?.());
            this.texturen.clear();
        }
    }

    // ------------------------------------------------------------ Öffentlich

    const Storyboard = {
        lesen,
        EASING,

        /**
         * Storyboard aus den Dateien einer Beatmap (Einträge mit name + blob).
         * beatmap.difficultyName wählt die passende .osu (deren [Events] gehören zur Schwierigkeit).
         */
        async ausDateien(dateien = [], beatmap = null) {
            const liste = dateien.filter(d => d && d.name && d.blob);
            const osb = liste.find(d => /\.osb$/i.test(d.name));
            const osus = liste.filter(d => /\.osu$/i.test(d.name));
            const name = beatmap?.difficultyName ? `[${beatmap.difficultyName}].osu`.toLowerCase() : '';
            const osu = (name && osus.find(d => d.name.toLowerCase().endsWith(name))) || osus[0];
            // Gleiche Map (Mediaplayer + Handy-Startseite + Orbit-Bühne): nur einmal einlesen.
            const schluessel = osu?.blob || osb?.blob;
            let laden = schluessel && this._cache.get(schluessel);
            if (!laden || laden.osb !== osb?.blob) {
                laden = this._einlesen(osb?.blob, osu?.blob);
                laden.osb = osb?.blob;
                if (schluessel) this._cache.set(schluessel, laden);
            }
            const szene = await laden;
            if (!szene?.objekte.length) return null;
            szene.dateien = new Map(liste.map(d => [pfadNormal(d.name), d.blob]));
            // Ordner aus Zip-Namen wie „Map/sb/bild.png“ abschneiden, falls die Pfade so nicht passen.
            szene.dateienKurz = new Map(liste.map(d => [pfadNormal(d.name).split('/').pop(), d.blob]));
            return szene;
        },

        _cache: new WeakMap(),

        /**
         * Text lesen und in Objekte übersetzen – im Worker, damit große Storyboards den Bildschirm nicht anhalten
         * (gemessen am Galaxy S10+: 830 ms am Stück im Haupt-Thread = fast eine Sekunde Standbild beim Start der Map).
         * Ohne Worker (oder wenn er scheitert) wie bisher direkt hier.
         */
        async _einlesen(osbBlob, osuBlob) {
            const [osbText, osuText] = await Promise.all([osbBlob?.text() || '', osuBlob?.text() || '']);
            if (typeof Worker !== 'undefined' && typeof document !== 'undefined') {
                try {
                    return await new Promise((fertig, fehler) => {
                        const skript = SKRIPT_URL || new URL('/JavaScript/Medien/Storyboard.js', location.href).href;
                        const url = URL.createObjectURL(new Blob([
                            `importScripts(${JSON.stringify(skript)});`,
                            'onmessage = e => postMessage(self.Storyboard._lesen(e.data[0], e.data[1]));'
                        ], { type: 'text/javascript' }));
                        const worker = new Worker(url);
                        URL.revokeObjectURL(url);
                        const ende = () => worker.terminate();
                        worker.onmessage = e => { ende(); fertig(e.data); };
                        worker.onerror = e => { ende(); fehler(e); };
                        worker.postMessage([osbText, osuText]);
                    });
                } catch (fehler) {
                    console.info('[Storyboard] Worker nicht nutzbar – lese im Haupt-Thread.', fehler?.message || fehler);
                }
            }
            return lesen(osbText, osuText);
        },

        _lesen: lesen,

        /** Zeichenfläche für eine Szene. Lädt die Bilder im Hintergrund nach. */
        erstellen(canvas, szene, { aufBildGeladen = null } = {}) {
            let bild;
            try {
                bild = new WebGLBild(canvas, szene);
            } catch (fehler) {
                console.info('[Storyboard] Ohne WebGL2 – zeichne mit Canvas 2D (ohne Farbtönung).', fehler.message);
                bild = new Canvas2DBild(canvas, szene);
            }
            let zerstoert = false;
            let letzteZeit = null;
            let letzteGroesse = '';
            let neuZeichnen = true;
            const statistik = { sprites: 0, bilder: 0, fehlend: 0, zeichnungen: 0 };
            const wartend = [];

            (async () => {
                for (const pfad of szene.pfade) {
                    if (zerstoert) return;
                    const blob = szene.dateien.get(pfad) || szene.dateienKurz.get(pfad.split('/').pop());
                    if (!blob) {
                        statistik.fehlend += 1;
                        continue;
                    }
                    try {
                        // Vormultipliziert: WebGL ignoriert UNPACK_PREMULTIPLY_ALPHA bei ImageBitmaps.
                        let bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'premultiply' });
                        if (zerstoert) return bitmap.close?.();
                        // Riesige Bilder verkleinern, damit die Grafikkarte sie annimmt.
                        if (bitmap.width > bild.maxTextur || bitmap.height > bild.maxTextur) {
                            const f = bild.maxTextur / Math.max(bitmap.width, bitmap.height);
                            const klein = await createImageBitmap(bitmap, { resizeWidth: Math.floor(bitmap.width * f), resizeHeight: Math.floor(bitmap.height * f), premultiplyAlpha: 'premultiply' });
                            bitmap.close?.();
                            bitmap = klein;
                        }
                        // Noch nicht hochladen: erst wenn gezeichnet wird (siehe zeichnen) – ein Storyboard, das
                        // gerade niemand sieht (Player zu), kostet so keine GPU-Uploads (40–50 ms je großem Bild).
                        wartend.push([pfad, bitmap]);
                    } catch { /* kaputtes Bild – Sprite bleibt unsichtbar */ }
                }
            })();

            return {
                szene,
                art: bild instanceof WebGLBild ? 'webgl' : 'canvas2d',
                statistik,
                /** Zeichnet, wenn sich Zeit, Größe oder Bilder geändert haben. */
                zeichnen(zeitMs) {
                    if (zerstoert) return;
                    // Höchstens ein Bild pro Frame auf die GPU (große Hintergründe brauchen am Handy ~40 ms).
                    if (wartend.length) {
                        const [pfad, bitmap] = wartend.shift();
                        bild.textur(pfad, bitmap);
                        statistik.bilder += 1;
                        neuZeichnen = true;
                        aufBildGeladen?.();
                    }
                    const dpr = Math.min(2, self.devicePixelRatio || 1);
                    const breite = Math.max(1, Math.round(canvas.clientWidth * dpr));
                    const hoehe = Math.max(1, Math.round(canvas.clientHeight * dpr));
                    const groesse = `${breite}x${hoehe}`;
                    if (groesse !== letzteGroesse) {
                        canvas.width = breite;
                        canvas.height = hoehe;
                        letzteGroesse = groesse;
                        neuZeichnen = true;
                    }
                    if (!neuZeichnen && zeitMs === letzteZeit) return;
                    letzteZeit = zeitMs;
                    neuZeichnen = false;
                    statistik.sprites = bild.zeichnen(zeitMs, breite, hoehe, szene.hintergrundVerdeckt);
                    statistik.zeichnungen += 1;
                },
                zerstoeren() {
                    zerstoert = true;
                    wartend.splice(0).forEach(([, bitmap]) => bitmap.close?.());
                    bild.zerstoeren();
                }
            };
        }
    };

    self.Storyboard = Storyboard;
})();
