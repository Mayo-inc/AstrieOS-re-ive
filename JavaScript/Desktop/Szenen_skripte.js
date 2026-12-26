/* AstrieOS – Astrie Wallpaper: Skripte in Szenen (SceneScript) und Animationen von Eigenschaften.
 *
 *   window.SzenenSkripte(K, u)   → Laufzeit. Der Quelltext wird wie der Renderer in die Seite der Szene geschrieben (Szenen_renderer.js).
 *
 * Wo laufen fremde Skripte? Nur im abgeschotteten iframe von Web_wallpaper.js, wie jedes Web-Wallpaper: ohne eigene Herkunft, ohne
 * Netz (CSP) und ohne Zugriff auf AstrieOS. Diese Abschottung ist der Schutz. Dass ein Skript hier `window` oder `fetch` nicht sieht,
 * ist keine Sicherheit, sondern wie in Wallpaper Engine: Dort gibt es das auch nicht. Außerhalb der Seite darf nie etwas davon laufen.
 *
 * Aus Wallpaper Engine ist nichts kopiert, nur die Namen der Befehle sind gleich, sonst liefe kein Skript.
 *
 * u (vom Renderer): objekte, wert(w), vektor(w, sonst), einstellungen, paket(), gross, uhr(), geaendert(o, art), ebeneNeu(o, stelle),
 *   ebeneWeg(o), umsortiert(), groesseVon(o), bildfolge(o), film(o), tonVon(o), partikelVon(o), sprache(), weltZuLokal(o, x, y), ablage, ablageMerken(text) */
window.SzenenSkripte = function (K, u) {
    'use strict';
    const { wert, vektor, einstellungen } = u;
    const zahl = (w, sonst = 0) => { const n = Number(w); return Number.isFinite(n) ? n : sonst; };
    const begrenzt = (x, a, b) => Math.max(a, Math.min(b, x));
    const sanft = (a, b, x) => { const t = a === b ? Number(x >= b) : begrenzt((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

    // ================================================================== Vektoren und Matrizen

    /** Vec2, Vec3 und Vec4 unterscheiden sich nur in der Zahl ihrer Werte */
    function vecBauen(achsen) {
        const n = achsen.length;
        const von = (w, i) => typeof w === 'number' ? w : zahl(w?.[achsen[i]], 0);
        class V {
            constructor(...a) {
                let t = a;
                if (typeof a[0] === 'string') t = a[0].trim().split(/\s+/).map(Number);
                else if (Array.isArray(a[0])) t = a[0];
                else if (a[0] && typeof a[0] === 'object') { t = []; for (const w of a) if (w && typeof w === 'object') { for (const k of ['x', 'y', 'z', 'w']) if (typeof w[k] === 'number') t.push(w[k]); } else t.push(w); }
                const alle = t.length === 1;                // new Vec3(2) → 2 2 2
                for (let i = 0; i < n; i++) { const w = Number(alle ? t[0] : t[i]); this[achsen[i]] = t[alle ? 0 : i] == null ? 0 : w; }
            }
            _je(fn) { const v = Object.create(V.prototype); for (let i = 0; i < n; i++) v[achsen[i]] = fn(this[achsen[i]], i); return v; }
            _liste() { return achsen.map(k => this[k]); }
            copy() { return this._je(x => x); }
            add(o) { return this._je((x, i) => x + von(o, i)); }
            subtract(o) { return this._je((x, i) => x - von(o, i)); }
            multiply(o) { return this._je((x, i) => x * von(o, i)); }
            divide(o) { return this._je((x, i) => x / von(o, i)); }
            negate() { return this._je(x => -x); }
            abs() { return this._je(Math.abs); }
            sign() { return this._je(Math.sign); }
            round() { return this._je(Math.round); }
            floor() { return this._je(Math.floor); }
            ceil() { return this._je(Math.ceil); }
            fract() { return this._je(x => x - Math.floor(x)); }
            mod(o) { return this._je((x, i) => { const t = von(o, i); return x - t * Math.floor(x / t); }); }
            min(o) { return this._je((x, i) => Math.min(x, von(o, i))); }
            max(o) { return this._je((x, i) => Math.max(x, von(o, i))); }
            clamp(a, b) { return this._je((x, i) => begrenzt(x, von(a, i), von(b, i))); }
            step(a) { return this._je((x, i) => x < von(a, i) ? 0 : 1); }
            smoothStep(a, b) { return this._je((x, i) => sanft(von(a, i), von(b, i), x)); }
            mix(o, m) { return this._je((x, i) => x + (von(o, i) - x) * von(m, i)); }
            dot(o) { let s = 0; for (let i = 0; i < n; i++) s += this[achsen[i]] * von(o, i); return s; }
            lengthSqr() { return this.dot(this); }
            length() { return Math.sqrt(this.dot(this)); }
            distanceSqr(o) { return this.subtract(o).lengthSqr(); }
            distance(o) { return this.subtract(o).length(); }
            normalize() { const l = this.length(); return l ? this.divide(l) : this.copy(); }
            project(o) { const q = o.dot(o); return q ? new V(o).multiply(this.dot(o) / q) : this.multiply(0); }
            reflect(o) { return this.subtract(new V(o).multiply(2 * this.dot(o))); }
            angleBetween(o) { const l = this.length() * o.length(); return l ? Math.acos(begrenzt(this.dot(o) / l, -1, 1)) : 0; }
            equals(o) { return Boolean(o) && achsen.every(k => this[k] === o[k]); }
            isFinite() { return achsen.every(k => Number.isFinite(this[k])); }
            toString() { return this._liste().join(' '); }
            toJSON() { return this.toString(); }
        }
        return V;
    }
    class Vec2 extends vecBauen(['x', 'y']) {
        perpendicular() { return new Vec2(-this.y, this.x); }
        angle() { return Math.atan2(this.y, this.x); }
        rotate(w) { const c = Math.cos(w), s = Math.sin(w); return new Vec2(this.x * c - this.y * s, this.x * s + this.y * c); }
    }
    class Vec3 extends vecBauen(['x', 'y', 'z']) {
        static fromSpherical(r, t, p) { return new Vec3(r * Math.sin(p) * Math.cos(t), r * Math.sin(p) * Math.sin(t), r * Math.cos(p)); }
        toSpherical() { const r = this.length(); return new Vec3(r, Math.atan2(this.y, this.x), r ? Math.acos(this.z / r) : 0); }
        cross(o) { return new Vec3(this.y * o.z - this.z * o.y, this.z * o.x - this.x * o.z, this.x * o.y - this.y * o.x); }
        refract(o, eta) { const d = this.dot(o), k = 1 - eta * eta * (1 - d * d); return k < 0 ? new Vec3(0, 0, 0) : this.multiply(eta).subtract(o.multiply(eta * d + Math.sqrt(k))); }
    }
    class Vec4 extends vecBauen(['x', 'y', 'z', 'w']) {}
    // _je() soll wieder die richtige Klasse liefern, mit ihren eigenen Befehlen
    for (const [V, achsen] of [[Vec2, ['x', 'y']], [Vec3, ['x', 'y', 'z']], [Vec4, ['x', 'y', 'z', 'w']]]) V.prototype._je = function (fn) { const v = Object.create(V.prototype); for (let i = 0; i < achsen.length; i++) v[achsen[i]] = fn(this[achsen[i]], i); return v; };

    /** Matrizen, spaltenweise. Szenen sind flach, darum nur, was man für Drehen, Schieben und Größe braucht. */
    function matBauen(n) {
        return class M {
            constructor(w) {
                const t = typeof w === 'string' ? w.trim().split(/\s+/).map(Number) : Array.isArray(w) ? w : w?.m;
                this.m = Array.from({ length: n * n }, (_, i) => t ? zahl(t[i]) : i % (n + 1) ? 0 : 1);
            }
            static identity() { return new this(); }
            _neu(m) { return new this.constructor(m); }
            copy() { return this._neu(this.m); }
            add(o) { return this._neu(this.m.map((x, i) => x + o.m[i])); }
            subtract(o) { return this._neu(this.m.map((x, i) => x - o.m[i])); }
            transpose() { return this._neu(this.m.map((_, i) => this.m[(i % n) * n + Math.floor(i / n)])); }
            equals(o) { return this.m.every((x, i) => x === o?.m?.[i]); }
            toString() { return this.m.join(' '); }
            multiply(o) {
                if (typeof o === 'number') return this._neu(this.m.map(x => x * o));
                const spalte = v => Array.from({ length: n }, (_, z) => v.reduce((s, x, k) => s + this.m[k * n + z] * x, 0));
                if (!o.m) { const t = spalte(o._liste()); return n === 3 ? new Vec3(t) : new Vec4(t); }
                return this._neu(Array.from({ length: n }, (_, s) => spalte(o.m.slice(s * n, s * n + n))).flat());
            }
            /** Gauß-Jordan → { umkehr, det } */
            _loesen() {
                const a = Array.from({ length: n }, (_, z) => Array.from({ length: 2 * n }, (_, s) => s < n ? this.m[s * n + z] : Number(s - n === z)));
                let det = 1;
                for (let i = 0; i < n; i++) {
                    let p = i;
                    for (let z = i + 1; z < n; z++) if (Math.abs(a[z][i]) > Math.abs(a[p][i])) p = z;
                    if (p !== i) { [a[p], a[i]] = [a[i], a[p]]; det = -det; }
                    const t = a[i][i];
                    det *= t;
                    if (!t) return { umkehr: this._neu(), det: 0 };
                    a[i] = a[i].map(x => x / t);
                    for (let z = 0; z < n; z++) if (z !== i) { const f = a[z][i]; if (f) a[z] = a[z].map((x, s) => x - f * a[i][s]); }
                }
                return { umkehr: this._neu(Array.from({ length: n * n }, (_, i) => a[i % n][n + Math.floor(i / n)])), det };
            }
            inverse() { return this._loesen().umkehr; }
            determinant() { return this._loesen().det; }
        };
    }
    class Mat3 extends matBauen(3) {
        static fromTranslation(v) { return new Mat3([1, 0, 0, 0, 1, 0, v.x, v.y, 1]); }
        static fromScale(v) { return new Mat3([typeof v === 'number' ? v : v.x, 0, 0, 0, typeof v === 'number' ? v : v.y, 0, 0, 0, 1]); }
        static fromRotation(w) { const c = Math.cos(w), s = Math.sin(w); return new Mat3([c, s, 0, -s, c, 0, 0, 0, 1]); }
        static fromBasis(r, o) { return new Mat3([r.x, r.y, 0, o.x, o.y, 0, 0, 0, 1]); }
        static fromMat4(m) { m = m.m; return new Mat3([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]); }
        static compose(t, w, g) { return Mat3.fromTranslation(t).rotate(w).scale(g); }
        translation(v) { if (!v) return new Vec2(this.m[6], this.m[7]); this.m[6] = v.x; this.m[7] = v.y; return this; }
        right() { return new Vec3(this.m.slice(0, 3)); }
        up() { return new Vec3(this.m.slice(3, 6)); }
        forward() { return new Vec3(this.m.slice(6, 9)); }
        angle() { return Math.atan2(this.m[1], this.m[0]); }
        translate(v) { return this.multiply(Mat3.fromTranslation(v)); }
        rotate(w) { return this.multiply(Mat3.fromRotation(w)); }
        scale(v) { return this.multiply(Mat3.fromScale(v)); }
        transformPoint(v) { const m = this.m; return new Vec2(m[0] * v.x + m[3] * v.y + m[6], m[1] * v.x + m[4] * v.y + m[7]); }
        transformDirection(v) { const m = this.m; return new Vec2(m[0] * v.x + m[3] * v.y, m[1] * v.x + m[4] * v.y); }
        decompose() { const m = this.m; return { translation: this.translation(), rotation: this.angle(), scale: new Vec2(Math.hypot(m[0], m[1]), Math.hypot(m[3], m[4])) }; }
    }
    class Mat4 extends matBauen(4) {
        static fromTranslation(v) { return new Mat4([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, v.x, v.y, v.z || 0, 1]); }
        static fromScale(v) { const s = typeof v === 'number' ? new Vec3(v) : v; return new Mat4([s.x, 0, 0, 0, 0, s.y, 0, 0, 0, 0, s.z ?? 1, 0, 0, 0, 0, 1]); }
        static fromRotation(w, a) { const { x, y, z } = a.normalize(), c = Math.cos(w), s = Math.sin(w), t = 1 - c; return new Mat4([t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1]); }
        static fromEuler(x, y, z) { if (typeof x === 'object') ({ x, y, z } = x); return Mat4.fromRotation(z, new Vec3(0, 0, 1)).multiply(Mat4.fromRotation(y, new Vec3(0, 1, 0))).multiply(Mat4.fromRotation(x, new Vec3(1, 0, 0))); }
        static fromBasis(r, o, v) { return new Mat4([r.x, r.y, r.z, 0, o.x, o.y, o.z, 0, v.x, v.y, v.z, 0, 0, 0, 0, 1]); }
        static lookAt(a, m, o) { const v = a.subtract(m).normalize(), r = o.cross(v).normalize(); return Mat4.fromBasis(r, v.cross(r), v).translation(a).inverse(); }
        static compose(t, w, g) { return Mat4.fromTranslation(t).multiply(Mat4.fromEuler(w)).multiply(Mat4.fromScale(g)); }
        translation(v) { if (!v) return new Vec3(this.m.slice(12, 15)); this.m[12] = v.x; this.m[13] = v.y; this.m[14] = v.z || 0; return this; }
        right() { return new Vec3(this.m.slice(0, 3)); }
        up() { return new Vec3(this.m.slice(4, 7)); }
        forward() { return new Vec3(this.m.slice(8, 11)); }
        translate(v) { return this.multiply(Mat4.fromTranslation(v)); }
        rotate(w, a) { return this.multiply(Mat4.fromRotation(w, a)); }
        scale(v) { return this.multiply(Mat4.fromScale(v)); }
        transformPoint(v) { const t = this.multiply(new Vec4(v.x, v.y, v.z || 0, 1)); return new Vec3(t.x, t.y, t.z); }
        transformDirection(v) { const t = this.multiply(new Vec4(v.x, v.y, v.z || 0, 0)); return new Vec3(t.x, t.y, t.z); }
        normalMatrix() { return Mat3.fromMat4(this.inverse().transpose()); }
        extractEuler() { const r = this.right().normalize(), o = this.up().normalize(), v = this.forward().normalize(); return new Vec3(Math.atan2(o.z, v.z), Math.asin(begrenzt(-r.z, -1, 1)), Math.atan2(r.y, r.x)); }
        decompose() { return { translation: this.translation(), rotation: this.extractEuler(), scale: new Vec3(this.right().length(), this.up().length(), this.forward().length()) }; }
    }

    const raum = m => new Mat4([m[0], m[1], 0, 0, m[3], m[4], 0, 0, 0, 0, 1, 0, m[6], m[7], 0, 1]), flach = ({ m }) => new Mat3([m[0], m[1], 0, m[4], m[5], 0, m[12], m[13], 1]);

    const MODULE = {
        WEMath: { smoothStep: sanft, mix: (a, b, t) => a + (b - a) * t, deg2rad: Math.PI / 180, rad2deg: 180 / Math.PI },
        WEVector: { angleVector2: w => new Vec2(Math.cos(w), Math.sin(w)), vectorAngle2: v => Math.atan2(v.y, v.x) },
        WEColor: {
            rgb2hsv({ x: r, y: g, z: b }) {
                const h = Math.max(r, g, b), d = h - Math.min(r, g, b);
                const t = !d ? 0 : h === r ? ((g - b) / d + 6) % 6 : h === g ? (b - r) / d + 2 : (r - g) / d + 4;
                return new Vec3(t / 6, h ? d / h : 0, h);
            },
            hsv2rgb({ x: h, y: s, z: v }) { const f = n => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return new Vec3(f(5), f(3), f(1)); },
            normalizeColor: v => v.divide(255), expandColor: v => v.multiply(255)
        }
    };

    // ================================================================== Werte: In der Szene stehen Texte („1 0.5 0“), Skripte rechnen mit Vektoren

    const VECS = { 2: Vec2, 3: Vec3, 4: Vec4 };
    const TEXTE = new Set(['text', 'font', 'name', 'horizontalalign', 'verticalalign', 'alignment', 'anchor', 'playbackmode', 'blending']);
    /** Welche Art hat ein Wert? 'b' Schalter · 1 Zahl · 2–4 Vektor · 't' Text */
    function artVon(name, w) {
        w = wert(w);
        if (TEXTE.has(name)) return 't';
        if (typeof w === 'boolean' || name === 'visible') return 'b';
        if (typeof w === 'number') return 1;
        if (Array.isArray(w)) return w.length;
        const t = String(w ?? '').trim().split(/\s+/);
        return t.every(x => x !== '' && Number.isFinite(Number(x))) && t.length <= 4 ? t.length : 't';
    }
    const ja = w => w === true || w === 1 || w === 'true' || w === '1';
    const listeAus = w => w == null ? null : typeof w === 'number' ? [w] : typeof w === 'string' ? w.trim().split(/\s+/).map(Number) : Array.isArray(w) ? w : typeof w.x === 'number' ? ['x', 'y', 'z', 'w'].filter(k => typeof w[k] === 'number').map(k => w[k]) : null;
    function fuerSkript(art, w) {
        w = wert(w);
        if (art === 'b') return w == null || ja(w);
        if (art === 't') return w == null ? '' : String(w);
        if (art === 1) return zahl(Array.isArray(w) ? w[0] : w);
        return new VECS[art](vektor(w, Array(art).fill(0)));
    }
    /** Was ein Skript liefert → wie der Renderer es liest. undefined = passt nicht, dann bleibt der alte Wert. */
    function fuerSzene(art, w, alt) {
        if (w == null) return undefined;
        if (art === 'b') return typeof w === 'number' ? w > 0 : typeof w === 'string' ? ja(w) : Boolean(w);
        if (art === 't') return String(w).slice(0, 20000);
        const l = typeof w === 'boolean' ? [Number(w)] : listeAus(w);
        if (!l?.length) return undefined;
        if (art === 1) return Number.isFinite(l[0]) ? l[0] : undefined;
        const vor = vektor(alt, Array(art).fill(0));
        const neu = vor.map((x, i) => l.length === 1 ? l[0] : l[i] ?? x);
        return neu.every(Number.isFinite) ? neu : undefined;
    }
    const gleich = (a, b) => a === b || Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);

    // ================================================================== Animationen von Eigenschaften (Kurven aus dem Editor)

    const animationen = [];
    const passiert = [];            // [Objekt, Ereignis], gemeldet wird erst nach allen Animationen
    class Animation {
        constructor(roh, schluessel) {
            const o = roh.options || {};
            this.schluessel = schluessel;
            this.name = String(o.name || '');
            this.fps = Math.max(1, zahl(wert(o.fps), 30));
            this.frameCount = Math.max(1, zahl(wert(o.length), 60));
            this.duration = this.frameCount / this.fps;
            this.rate = 1;
            this.modus = o.mode || 'loop';
            this.relativ = Boolean(roh.relative);
            this.eltern = o.parent?.key || null;
            this.kurven = ['c0', 'c1', 'c2', 'c3'].map(k => roh[k]).filter(Array.isArray).map(k => k.filter(p => p && Number.isFinite(p.frame)).sort((a, b) => a.frame - b.frame));
            this.ereignisse = (Array.isArray(o.events) ? o.events : []).filter(x => x && x.name && Number.isFinite(x.frame));
            this.vor = -1e-6;          // bis hierhin sind die Ereignisse gemeldet
            this.frame = 0;
            this.richtung = 1;
            this.laeuft = !o.startpaused;
            this.neu = true;           // Wert muss einmal geschrieben werden, auch wenn sie steht
            animationen.push(this);
        }
        play() { if (this.modus === 'single' && this.frame >= this.frameCount) { this.frame = 0; this.vor = -1e-6; } this.laeuft = this.neu = true; }
        pause() { this.laeuft = false; }
        stop() { this.laeuft = false; this.vor = -1e-6; this.frame = 0; this.richtung = 1; this.neu = true; }
        isPlaying() { return this.laeuft; }
        getFrame() { return this.chef ? this.chef.frame : this.frame; }
        setFrame(n) { this.frame = begrenzt(zahl(n), 0, this.frameCount); this.vor = this.frame - 1e-6; this.neu = true; }
        /** Markierte Stellen, an denen sie seit dem letzten Mal vorbeigekommen ist. Skripte warten darauf („scene_change“). */
        melden(von, bis) { if (this.o) for (const x of this.ereignisse) if (x.frame > Math.min(von, bis) && x.frame <= Math.max(von, bis)) passiert.push([this.o, x]); this.vor = bis; }
        schritt(dt) {
            if (!this.laeuft) return;
            this.neu = true;
            this.frame += dt * this.fps * zahl(this.rate, 1) * this.richtung;
            const n = this.frameCount;
            if (this.frame >= 0 && this.frame < n) { this.melden(this.vor, this.frame); return; }
            this.melden(this.vor, this.frame < 0 ? -1e-6 : n);
            if (this.modus === 'single') { this.frame = begrenzt(this.frame, 0, n); this.laeuft = false; }
            else if (this.modus === 'mirror') { this.richtung = this.frame < 0 ? 1 : -1; this.frame = begrenzt(this.frame < 0 ? -this.frame : 2 * n - this.frame, 0, n); }
            else { this.frame = (this.frame % n + n) % n; if (this.richtung * zahl(this.rate, 1) > 0) this.melden(-1e-6, this.frame); }
            this.vor = this.frame;
        }
        /** Wert der Kurven an der jetzigen Stelle. Zwischen zwei Punkten weich, ohne Griffe gerade. */
        werte() {
            const f = this.getFrame();
            return this.kurven.map(k => {
                if (!k.length) return 0;
                let i = k.findIndex(p => p.frame > f);
                if (i < 0) return zahl(k.at(-1).value);
                if (!i) return zahl(k[0].value);
                const a = k[i - 1], b = k[i], d = b.frame - a.frame, t = (f - a.frame) / d;
                const weich = a.front?.enabled || b.back?.enabled ? t * t * (3 - 2 * t) : t;
                return a.value + (b.value - a.value) * weich;
            });
        }
    }
    /** Was Skripte davon sehen */
    const animSicht = a => a && (a.sicht ||= Object.freeze({
        get fps() { return a.fps; }, get frameCount() { return a.frameCount; }, get duration() { return a.duration; }, get name() { return a.name; },
        get rate() { return a.rate; }, set rate(w) { a.rate = zahl(w, 1); },
        play: () => a.play(), pause: () => a.pause(), stop: () => a.stop(), isPlaying: () => a.isPlaying(), getFrame: () => a.getFrame(), setFrame: n => a.setFrame(n)
    }));

    // ================================================================== Was Skripte von der Szene sehen

    let protokoll = 0;
    const melden = (art, ...t) => { if (protokoll++ < 60) console[art]('[Szenen-Skript]', ...t); };

    const ebenen = new WeakMap();           // Objekt der Szene → Ebene
    const zeiger = { x: 0, y: 0, unten: false, schirm: [0, 0] };
    /** Regler, an denen eine Eigenschaft hängt: Stellt jemand den Regler um, gilt wieder er und nicht der letzte Wert des Skripts. */
    const gebunden = [];
    function binden(ziel, name, o, art) {
        const roh = ziel[name];
        const regler = roh && typeof roh === 'object' && !Array.isArray(roh) ? reglerIn(roh) : [];
        if (regler.length && !gebunden.some(g => g.ziel === ziel && g.name === name)) gebunden.push({ ziel, name, roh, regler, o, art });
    }
    function reglerIn(w, aus = []) {
        for (let n = 0; w && typeof w === 'object' && n < 8; n++, w = w.value) if (w.user != null) aus.push(String(typeof w.user === 'object' ? w.user.name : w.user));
        return aus;
    }

    /** Eigenschaft setzen. Nur bei einer echten Änderung erfährt es der Renderer: Die meisten Skripte liefern jedes Bild dasselbe. */
    function setzen(o, ziel, name, art, w, was) {
        const neu = fuerSzene(art, w, ziel[name]);
        if (neu === undefined || gleich(neu, ziel[name])) return;
        binden(ziel, name, o, was);
        // Beim ersten Mal steht dort noch der Text aus der Szene
        const alt = wert(ziel[name]);
        const same = Array.isArray(neu) ? alt != null && gleich(neu, vektor(alt, neu.map(() => NaN))) : alt === neu;
        ziel[name] = neu;
        if (!same) u.geaendert(o, was);
    }
    const feld = (name, art, was, sonst) => ({
        configurable: true, enumerable: true,
        get() { return fuerSkript(art, this._o[name] ?? sonst); },
        set(w) { setzen(this._o, this._o, name, art, w, was); }
    });

    class Ebene {
        constructor(o) { Object.defineProperty(this, '_o', { value: o }); }
        get name() { return String(this._o.name ?? ''); }
        set name(n) { this._o.name = String(n); }
        get id() { return String(this._o.id ?? ''); }
        get size() { return this._o.particle ? 1 : new Vec2(u.groesseVon(this._o)); }
        set size(w) { setzen(this._o, this._o, 'size', 2, w, 'farbe'); }
        get visible() { return fuerSkript('b', this._o.visible); }
        set visible(w) { setzen(this._o, this._o, 'visible', 'b', w, 'sicht'); u.tonVon(this._o)?.auffrischen(); }
        get volume() { return zahl(wert(this._o.volume), 1); }
        set volume(w) { setzen(this._o, this._o, 'volume', 1, w, ''); u.tonVon(this._o)?.auffrischen(); }

        getAnimation(name) {
            const alle = eigenschaften.filter(e => e.o === this._o && e.anim);
            return animSicht((name == null ? alle[0] : alle.find(e => e.anim.name === String(name)) || alle.find(e => e.name === String(name)))?.anim) || null;       // ohne eigenen Namen heißt sie wie die Eigenschaft
        }
        getTransformMatrix() { const m = u.matrix(this._o); return new Mat4([m[0], m[1], 0, 0, m[3], m[4], 0, 0, 0, 0, 1, 0, m[6], m[7], 0, 1]); }
        rotateObjectSpace(w) { this.angles = this.angles.add(w); }
        lookAt(z) { const d = new Vec3(z).subtract(this.origin); this.angles = new Vec3(0, 0, Math.atan2(d.y, d.x)); }
        getParent() { return u.objekte.find(x => x?.id != null && x.id === this._o.parent) ? ebene(u.objekte.find(x => x?.id === this._o.parent)) : null; }
        getChildren() { return u.objekte.filter(x => x && this._o.id != null && x.parent === this._o.id).map(ebene); }
        setParent(p, ausgleichen) {
            const neu = p == null ? null : finden(p), alt = u.matrix(this._o);
            for (let x = neu, n = 0; x && n < 64; x = u.objekte.find(y => y?.id === x.parent), n++) if (x === this._o) return;       // kein Kreis
            if (neu) this._o.parent = neu.id; else delete this._o.parent;
            if (typeof ausgleichen === 'boolean' ? ausgleichen : arguments.length > 2 && arguments[2]) {
                const v = neu ? new Mat3([...u.matrix(neu)]).inverse().multiply(new Mat3([...alt])) : new Mat3([...alt]), t = v.decompose();
                this.origin = new Vec3(t.translation.x, t.translation.y, this.origin.z); this.angles = new Vec3(0, 0, t.rotation); this.scale = new Vec3(t.scale.x, t.scale.y, 1);
            }
            u.umsortiert();
        }
        _halt(n) { const f = u.figur(this._o), name = typeof n === 'number' ? [...f?.f.halter.keys() || []][n] : n; return new Mat3([...f?.halt(name) || [1, 0, 0, 0, 1, 0, 0, 0, 1]]); }
        getAttachmentIndex(n) { return [...u.figur(this._o)?.f.halter.keys() || []].indexOf(String(n)); }
        getAttachmentOrigin(n) { const t = new Mat3([...u.matrix(this._o)]).transformPoint(this._halt(n).translation()); return new Vec3(t.x, t.y, 0); }
        getAttachmentAngles(n) { return new Vec3(0, 0, new Mat3([...u.matrix(this._o)]).multiply(this._halt(n)).angle()); }
        getAttachmentMatrix(n) { const m = new Mat3([...u.matrix(this._o)]).multiply(this._halt(n)).m; return new Mat4([m[0], m[1], 0, 0, m[3], m[4], 0, 0, 0, 0, 1, 0, m[6], m[7], 0, 1]); }

        getEffectCount() { return (this._o.effects || []).length; }
        getEffect(n) {
            const l = this._o.effects || [];
            const e = typeof n === 'number' ? l[n] : l.find(x => x?.name === n) || l.find(x => K.effektName(x?.file) === n);
            return e ? effekt(this._o, e) : null;
        }

        getTextureAnimation() { return u.bildfolge(this._o); }
        getVideoTexture() { return u.film(this._o); }

        // Animationen der Knochen-Figuren
        getAnimationLayerCount() { return (this._o.animationlayers || []).length; }
        getAnimationLayer(n) {
            const l = this._o.animationlayers || [];
            const a = typeof n === 'number' ? l[n] : l.find(x => x?.name === n);
            return a ? figurEbene(a, this._o) : null;
        }
        createAnimationLayer(a, o) { const neu = { ...(a && typeof a === 'object' ? a : { animation: a }), ...o }; (this._o.animationlayers ||= []).push(neu); return figurEbene(neu, this._o); }
        playSingleAnimation(a, o) { const e = this.createAnimationLayer(a, o); e.play(); return e; }
        destroyAnimationLayer(a) { const l = this._o.animationlayers || [], i = typeof a === 'number' ? a : l.findIndex(x => x?.name === a || figurEbenen.get(x) === a); if (i < 0 || !l[i]) return false; l.splice(i, 1); return true; }
        getBoneCount() { return u.figur(this._o)?.zahl || 0; }
        getBoneIndex(n) { return u.figur(this._o)?.knochen(String(n)) ?? -1; }
        getBoneParentIndex(n) { const f = u.figur(this._o); return f?.f.gerippe[f.knochen(n)]?.eltern ?? -1; }
        /** fn(Figur, Nummer), wenn es den Knochen gibt */
        _knochen(n, fn) { const f = u.figur(this._o), k = f ? f.knochen(n) : -1; return k < 0 ? null : fn(f, k); }
        // Einzelne Knochen: „Transform“ gilt in der ganzen Szene, „Local“ vom Eltern-Knochen aus. Gestellt wird immer nur für ein Bild.
        getBoneTransform(n) { return this._knochen(n, (f, k) => raum(new Mat3([...u.matrix(this._o)]).multiply(new Mat3([...f.welt[k]])).m)) || new Mat4(); }
        setBoneTransform(n, m) { if (m?.m) this._knochen(n, (f, k) => f.hinstellen(k, new Mat3([...u.matrix(this._o)]).inverse().multiply(flach(m)).m)); }
        getLocalBoneTransform(n) { return this._knochen(n, (f, k) => raum(new Mat3([...f.elternWelt(k)]).inverse().multiply(new Mat3([...f.welt[k]])).m)) || new Mat4(); }
        setLocalBoneTransform(n, m) { if (m?.m) this._knochen(n, (f, k) => f.hinstellen(k, new Mat3([...f.elternWelt(k)]).multiply(flach(m)).m)); }
        getLocalBoneAngles(n) { const m = this.getLocalBoneTransform(n).m; return new Vec3(0, 0, Math.atan2(m[1], m[0])); }
        setLocalBoneAngles(n, w) { const t = this.getLocalBoneTransform(n).decompose(); this.setLocalBoneTransform(n, Mat4.compose(t.translation, new Vec3(0, 0, zahl(w?.z, 0)), t.scale)); }
        getLocalBoneOrigin(n) { return this.getLocalBoneTransform(n).translation(); }
        setLocalBoneOrigin(n, v) { if (v) this.setLocalBoneTransform(n, this.getLocalBoneTransform(n).translation(v)); }
        applyBonePhysicsImpulse(n, weg, winkel) {
            this._knochen(n, (f, k) => { const m = new Mat3([...u.matrix(this._o)]).inverse().m, x = zahl(weg?.x, 0), y = zahl(weg?.y, 0); f.stoss(k, [m[0] * x + m[3] * y, m[1] * x + m[4] * y], zahl(winkel?.z, 0)); });
        }
        resetBonePhysicsSimulation(n) { if (n == null) u.figur(this._o)?.beruhigen(); else this._knochen(n, (f, k) => f.beruhigen(k)); }
        getBlendShapeIndex() { return -1; }
        getBlendShapeWeight() { return 0; }

        // Töne, Partikel und Kamera teilen sich diese Namen
        _spieler() { return u.tonVon(this._o) || u.partikelVon(this._o); }
        play() { this._spieler()?.play(); }
        pause() { this._spieler()?.pause(); }
        stop() { this._spieler()?.stop(); }
        isPlaying() { return Boolean(this._spieler()?.isPlaying()); }
        emitParticles(n = 1) { u.partikelVon(this._o)?.emitParticles(begrenzt(zahl(n, 1), 0, 1000)); }
        get instance() {
            const o = this._o, zusatz = o.instanceoverride ||= {};
            return this._instanz ||= new Proxy({}, {
                get: (_, k) => k === 'colorn' ? fuerSkript(3, zusatz.colorn ?? '1 1 1') : /^controlpoint/.test(k) ? fuerSkript(3, zusatz[k] ?? '0 0 0') : zahl(wert(zusatz[k]), 1),
                set: (_, k, w) => { setzen(o, zusatz, String(k), k === 'colorn' || /^controlpoint/.test(k) ? 3 : 1, w, 'partikel'); return true; }
            });
        }
        getPathCount() { return 0; }
        getPath() { return null; }
        getCurrentPath() { return null; }
        toString() { return `[Ebene ${this.name}]`; }
    }
    for (const n of ['setBlendShapeWeight', 'lookAtSmooth', 'lookAtYaw', 'lookAtYawSmooth', 'playPath', 'queuePath', 'skipPath', 'restartSequence'])
        Ebene.prototype[n] = () => {};
    for (const [name, art, was, sonst] of [
        ['origin', 3, 'lage', '0 0 0'], ['scale', 3, 'lage', '1 1 1'], ['angles', 3, 'lage', '0 0 0'], ['parallaxDepth', 2, 'lage', '1 1'], ['alignment', 't', 'lage', 'center'],
        ['alpha', 1, 'farbe', 1], ['brightness', 1, 'farbe', 1], ['color', 3, 'farbe', '1 1 1'], ['zoom', 1, 'kamera', 1], ['fov', 1, '', 50],
        ['text', 't', 'text', ''], ['backgroundcolor', 3, 'textneu', '0 0 0'], ['opaquebackground', 'b', 'textneu', false], ['pointsize', 1, 'textneu', 32], ['font', 't', 'textneu', ''],
        ['horizontalalign', 't', 'textneu', 'center'], ['verticalalign', 't', 'textneu', 'center'], ['limitwidth', 'b', 'textneu', false], ['maxwidth', 1, 'textneu', 0], ['limitrows', 'b', 'textneu', false], ['maxrows', 1, 'textneu', 1],
        ['playbackmode', 't', '', 'loop'], ['mintime', 1, '', 0], ['maxtime', 1, '', 0], ['solid', 'b', '', true], ['disablepropagation', 'b', '', false]
    ]) Object.defineProperty(Ebene.prototype, name, feld(name, art, was, sonst));

    const ebene = o => { if (!o) return null; let e = ebenen.get(o); if (!e) ebenen.set(o, e = new Ebene(o)); return e; };
    /** Ebene, Name, Nummer → Objekt der Szene */
    function finden(w) {
        if (w instanceof Ebene) return u.objekte.includes(w._o) ? w._o : null;
        if (typeof w === 'number') return u.objekte[w] || null;
        return u.objekte.find(o => o?.name === w) || null;
    }

    const effekte = new WeakMap();
    function effekt(o, e) {
        let s = effekte.get(e);
        if (s) return s;
        const konst = k => {          // In welchem Durchgang steht der Wert? Namen dürfen sich in Groß und Klein unterscheiden.
            const kurz = String(k).toLowerCase();
            for (const p of e.passes || []) for (const n of Object.keys(p?.constantshadervalues || {})) if (n.toLowerCase() === kurz) return [p.constantshadervalues, n];
            return null;
        };
        const material = new Proxy({ getAnimation: () => null }, {
            get: (z, k) => { if (k in z || typeof k !== 'string') return z[k]; const t = konst(k); return t ? fuerSkript(artVon(t[1], t[0][t[1]]), t[0][t[1]]) : undefined; },
            set: (z, k, w) => { s.setMaterialProperty(k, w); return true; }
        });
        s = {
            get name() { return String(e.name || K.effektName(e.file)); },
            get visible() { return fuerSkript('b', e.visible); },
            set visible(w) { setzen(o, e, 'visible', 'b', w, 'schalter'); },
            getMaterialCount: () => (e.passes || []).length,
            getMaterial: i => (e.passes || [])[typeof i === 'number' ? i : 0] ? material : null,
            setMaterialProperty(k, w) {
                const da = konst(k);
                if (da) { setzen(o, da[0], da[1], Math.max(artVon(da[1], da[0][da[1]]), 1) || 1, w, 'werte'); return; }
                const l = listeAus(w);
                if (!l || !l.every(Number.isFinite)) return;
                const p = (e.passes ||= [{}])[0] ||= {};
                (p.constantshadervalues ||= {})[String(k)] = l.length === 1 ? l[0] : l;
                u.geaendert(o, 'neubau');          // den Wert kennt der Shader noch nicht
            },
            executeMaterialFunction() {},
            getAnimation(name) { return animSicht(eigenschaften.find(x => x.e === e && x.anim && (name == null || x.anim.name === name))?.anim) || null; }
        };
        effekte.set(e, s);
        return s;
    }

    const figurEbenen = new WeakMap(), figurUhren = new Set();
    function figurEbene(a, o) {
        let s = figurEbenen.get(a);
        if (s) return s;
        // Die Uhr gehört dem Renderer. Ohne lesbare Figur läuft hier eine eigene, damit die Skripte weiterkommen.
        const echt = u.figurEbene(o, a), z = echt || { frame: 0, laeuft: fuerSkript('b', a.visible), enden: [] };
        const n = echt ? echt.film.bilder : 60, fps = echt ? echt.film.fps : 30, hin = f => { z.frame = begrenzt(zahl(f), 0, n); z.vor = z.frame - 1e-6; z.rueck = false; z.neu = true; };
        s = {
            fps, frameCount: n, duration: n / fps, name: String(a.name || ''),
            get rate() { return zahl(wert(a.rate), 1); }, set rate(w) { a.rate = zahl(w, 1); },
            get blend() { return zahl(wert(a.blend), 1); }, set blend(w) { a.blend = zahl(w, 1); },
            get visible() { return fuerSkript('b', a.visible); }, set visible(w) { a.visible = Boolean(w); },
            additive: Boolean(a.additive), blendin: false, blendout: false, blendtime: 0,
            play() { if (!z.laeuft && (z.frame >= n || !z.frame)) hin(0); z.laeuft = true; }, pause() { z.laeuft = false; }, stop() { z.laeuft = false; hin(0); }, isPlaying: () => z.laeuft,
            getFrame: () => z.frame, setFrame: hin, addEndedCallback(fn) { if (typeof fn === 'function') z.enden.push(() => sicher(null, fn)); },
            setBlendParameter: () => false, getBlendParameter: () => 0, resetBlendParameter: () => false, resetBlendParameters: () => false,
            requestTarget: () => false, getTarget: () => '', getState: () => '', getAvailableTargetRequests: () => [],
            getAnimation(name) { const l = eigenschaften.filter(e => e.ziel === a && e.anim); return animSicht((name == null ? l[0] : l.find(e => e.anim.name === String(name)) || l.find(e => e.name === String(name)))?.anim) || null; }
        };
        if (!echt) z.schritt = dt => { if (!z.laeuft) return; z.frame += dt * 30 * s.rate; if (z.frame >= 60 || z.frame < 0) { z.frame = (z.frame % 60 + 60) % 60; z.enden.splice(0).forEach(fn => fn()); } };
        if (!echt) figurUhren.add(z);
        figurEbenen.set(a, s);
        return s;
    }

    /** registerAsset liefert einen Griff statt eines Namens. In neuen Ebenen steht dann wieder der Name. */
    const griffLos = w => w instanceof Griff ? w.file : w instanceof Vec2 || w instanceof Vec3 || w instanceof Vec4 ? w._liste() : w instanceof Ebene ? w._o.id : Array.isArray(w) ? w.map(griffLos) : w && typeof w === 'object' && !(w instanceof Mat4) ? Object.fromEntries(Object.entries(w).map(([k, v]) => [k, griffLos(v)])) : w;
    class Griff { constructor(file) { this.file = file; Object.freeze(this); } toString() { return this.file; } }
    let naechsteNr = -1;
    const MAX_EBENEN = 3000;
    const anfang = new Map();
    function neueEbene(w, stelle) {
        if (u.objekte.length >= MAX_EBENEN) { melden('warn', 'zu viele Ebenen'); return null; }
        let o = griffLos(w);
        if (typeof o === 'string') o = /\.(mp3|ogg|wav|flac|m4a)$/i.test(o) ? { sound: [o] } : /^particles\//.test(o) ? { particle: o } : { image: o };
        o = { image: o ? undefined : 'models/util/solidlayer.json', ...o };
        for (const k of Object.keys(o)) if (o[k] === undefined || typeof o[k] === 'function') delete o[k];
        o.id = naechsteNr--;
        if (o.parent != null && typeof o.parent === 'string') o.parent = finden(o.parent)?.id;
        u.ebeneNeu(o, Number.isInteger(stelle) ? begrenzt(stelle, 0, u.objekte.length) : u.objekte.length);
        const neu = sammeln(o);
        neu.forEach(starten);
        neu.forEach(anfangen);
        return ebene(o);
    }
    function ebeneWeg(w) {
        const o = finden(w);
        if (!o) return false;
        for (const x of u.objekte.filter(x => x && o.id != null && x.parent === o.id)) ebeneWeg(ebene(x));
        for (let i = eigenschaften.length - 1; i >= 0; i--) if (eigenschaften[i].o === o) {
            const e = eigenschaften[i];
            rufen(e, 'destroy');
            if (e.anim) animationen.splice(animationen.indexOf(e.anim), 1);
            eigenschaften.splice(i, 1);
        }
        empfaenger = null;
        u.ebeneWeg(o);
        return true;
    }

    const szene = {
        getLayer: w => ebene(finden(w)),
        getLayerByID: id => ebene(u.objekte.find(o => o?.id != null && String(o.id) === String(id))),
        getLayerCount: () => u.objekte.length,
        enumerateLayers: () => u.objekte.filter(Boolean).map(ebene),
        getLayerIndex: w => { const o = finden(w); return o ? u.objekte.indexOf(o) : -1; },
        getInitialLayerConfig: w => { const o = finden(w); return o ? JSON.parse(anfang.get(o) || JSON.stringify(o)) : null; },
        createLayer: neueEbene,
        duplicateLayer(w) { const o = finden(w); if (!o) return null; const k = JSON.parse(JSON.stringify(o)); return neueEbene(k, u.objekte.indexOf(o) + 1); },
        destroyLayer: ebeneWeg,
        sortLayer(w, stelle) {
            const o = finden(w);
            if (!o || !Number.isFinite(stelle)) return false;
            const von = u.objekte.indexOf(o), nach = begrenzt(Math.round(stelle), 0, u.objekte.length - 1);
            if (von === nach) return true;
            u.objekte.splice(von, 1);
            u.objekte.splice(nach, 0, o);
            u.umsortiert();
            return true;
        },
        getAnimation: name => animSicht(animationen.find(a => name == null || a.name === String(name))) || null,
        getActiveCamera: () => ebene(u.objekte.find(o => o?.camera)),
        setActiveCamera: () => false,
        getCameraTransforms() { const r = u.kameraLesen?.(); if (r) return { eye: new Vec3(...r.eye), center: new Vec3(...r.center), up: new Vec3(...r.up), zoom: 1, fov: r.fov }; const k = u.objekte.find(o => o?.camera), m = k ? vektor(k.origin, [0, 0, 0]) : [0, 0, 0]; return { eye: new Vec3(m[0], m[1], 1), center: new Vec3(m[0], m[1], 0), up: new Vec3(0, 1, 0), zoom: zahl(wert(k?.zoom), 1) }; },
        setCameraTransforms(t) {
            if (u.kameraSetzen?.(t)) return true;
            const k = u.objekte.find(o => o?.camera);
            if (!k) return false;
            if (t?.eye) setzen(k, k, 'origin', 3, t.eye, 'kamera');
            if (t?.zoom != null) setzen(k, k, 'zoom', 1, t.zoom, 'kamera');
            return true;
        },
        createModelData: () => ({ applyData() {}, replaceData() {} }), destroyModelData() {}
    };
    for (const [name, art, sonst] of [['bloom', 'b', false], ['bloomstrength', 1, 2], ['bloomthreshold', 1, 0.65], ['clearcolor', 3, '0 0 0'], ['clearenabled', 'b', true], ['ambientcolor', 3, '1 1 1'], ['skylightcolor', 3, '1 1 1'], ['camerashake', 'b', false],
        ['camerashakespeed', 1, 1], ['camerashakeamplitude', 1, 0.5], ['camerashakeroughness', 1, 1], ['cameraparallax', 'b', false], ['cameraparallaxamount', 1, 0.5], ['cameraparallaxdelay', 1, 0.1], ['cameraparallaxmouseinfluence', 1, 0.5], ['fov', 1, 50], ['nearz', 1, 0], ['farz', 1, 10000]])
        Object.defineProperty(szene, name, { enumerable: true, get: () => fuerSkript(art, u.allgemein[name] ?? sonst), set: w => setzen(null, u.allgemein, name, art, w, 'kamera') });

    // ------------------------------------------------------------------ engine, input, localStorage

    const uhren = new Set();
    function stellen(fn, ms, immer) {
        if (typeof fn !== 'function' || uhren.size > 5000) return null;
        const t = { fn, ab: Math.max(immer ? 1 / 120 : 0, zahl(ms, 0) / 1000), immer, von: aktiv };
        t.wann = laufzeit + t.ab;
        uhren.add(t);
        return () => uhren.delete(t);
    }
    let laufzeit = 0, bildzeit = 1 / 60, aktiv = null;
    const toene = {};
    const BEWEGUNG = { linear: t => t, easeIn: t => t * t, easeOut: t => t * (2 - t), easeInOut: t => t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2 };
    const engine = {
        AUDIO_RESOLUTION_16: 16, AUDIO_RESOLUTION_32: 32, AUDIO_RESOLUTION_64: 64,
        isRunningInEditor: () => false, isWallpaper: () => true, isScreensaver: () => false,
        isPortrait: () => innerHeight > innerWidth, isLandscape: () => innerWidth >= innerHeight,
        isMobileDevice: () => matchMedia('(pointer: coarse)').matches, isDesktopDevice: () => !matchMedia('(pointer: coarse)').matches,
        isObjectValid: o => o instanceof Ebene ? u.objekte.includes(o._o) : o != null,
        registerAsset: name => new Griff(String(name)),
        registerAudioBuffers(n = 64) { n = [16, 32, 64].includes(n) ? n : 64; return toene[n] ||= { left: new Float32Array(n), right: new Float32Array(n), average: new Float32Array(n) }; },
        setTimeout: (fn, ms) => stellen(fn, ms, false),
        setInterval: (fn, ms) => stellen(fn, ms, true),
        openUserShortcut: () => false,          // Verknüpfungen aufs Betriebssystem gibt es im Browser nicht
        /** animate(objekt, 'eigenschaft', [von,] nach, optionen) oder animate(lesen, schreiben, [von,] nach, optionen) */
        animate(a, b, ...rest) {
            const o = rest.pop() || {}, lesen = typeof a === 'function' ? a : () => a[b], schreiben = typeof a === 'function' ? b : w => { a[b] = w; };
            const nach = rest.pop(), von = rest.length ? rest.pop() : lesen();
            const dauer = Math.max(0.001, o.milliseconds != null ? zahl(o.milliseconds) / 1000 : zahl(o.seconds ?? o.duration, 1));
            const warten = o.delaymilliseconds != null ? zahl(o.delaymilliseconds) / 1000 : zahl(o.delayseconds ?? o.delay, 0), weg = BEWEGUNG[o.easing] || BEWEGUNG.linear;
            const ab = laufzeit + warten, danach = [];
            let fertig = false;
            const los = stellen(() => {
                if (laufzeit < ab) return;
                const t = Math.min(1, (laufzeit - ab) / dauer), w = weg(t);
                schreiben(typeof nach === 'number' ? von + (nach - von) * w : von.mix(nach, w));
                if (t < 1) return;
                fertig = true;
                los();
                o.onComplete?.();
                danach.forEach(fn => fn());
            }, 0, true);
            const griff = () => { if (fertig) return false; fertig = true; los(); o.onCancelled?.(); return true; };
            griff.then = fn => { if (typeof fn === 'function') danach.push(fn); return griff; };
            return griff;
        },
        get screenResolution() { const f = u.schirmFaktor?.() ?? 1; return new Vec2(innerWidth * f, innerHeight * f); },
        get canvasSize() { return new Vec2(u.gross[0], u.gross[1]); },
        get userProperties() { return reglerSicht(); },
        get timeOfDay() { const d = new Date(); return (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000) / 86400; },
        get frametime() { return bildzeit || 1 / 60; },        // nie 0: Skripte teilen dadurch
        get runtime() { return laufzeit; }
    };
    /** Regler, wie Skripte sie kennen: Farben als Vec3, ohne unsere eigenen */
    const ALS_FARBE = /^\s*-?[\d.]+(e-?\d+)?\s+-?[\d.]+(e-?\d+)?\s+-?[\d.]+(e-?\d+)?\s*$/i;
    const reglerWert = w => typeof w === 'string' && ALS_FARBE.test(w) ? new Vec3(w) : w;
    const reglerSicht = (namen = Object.keys(einstellungen)) => Object.fromEntries(namen.filter(k => !k.startsWith('_astrie')).map(k => [k, reglerWert(einstellungen[k])]));
    const input = {
        get cursorWorldPosition() { return new Vec3(zeiger.x, zeiger.y, 0); },
        get cursorScreenPosition() { const f = u.schirmFaktor?.() ?? 1; return new Vec2(zeiger.schirm[0] * f, zeiger.schirm[1] * f); },
        get cursorLeftDown() { return zeiger.unten; }
    };

    /** Was sich ein Wallpaper merkt (z. B. wohin jemand die Uhr gezogen hat). AstrieOS hebt es je Wallpaper auf, höchstens 20 000 Zeichen. */
    let gemerkt = new Map(), merkUhr = 0;
    try { gemerkt = new Map(Object.entries(JSON.parse(u.ablage || '{}'))); } catch { /* kaputt: leer anfangen */ }
    const schluessel = (k, ort) => `${ort === 'screen' ? 'screen:' : ''}${k}`;
    const merken = () => {
        clearTimeout(merkUhr);
        merkUhr = setTimeout(() => { const t = JSON.stringify(Object.fromEntries(gemerkt)); if (t.length <= 20000) u.ablageMerken?.(t); }, 800);
    };
    /** Vektoren kommen als Vektoren zurück, auch nach einem Neustart */
    const einpacken = w => w?._liste ? { _vec: w._liste() } : Array.isArray(w) ? w.map(einpacken) : w && typeof w === 'object' ? Object.fromEntries(Object.entries(w).map(([k, v]) => [k, einpacken(v)])) : w;
    const auspacken = w => Array.isArray(w?._vec) && VECS[w._vec.length] ? new VECS[w._vec.length](w._vec) : Array.isArray(w) ? w.map(auspacken) : w && typeof w === 'object' ? Object.fromEntries(Object.entries(w).map(([k, v]) => [k, auspacken(v)])) : w;
    const ablage = {
        LOCATION_GLOBAL: 'global', LOCATION_SCREEN: 'screen',
        get: (k, ort) => auspacken(gemerkt.get(schluessel(k, ort))),
        set(k, w, ort) { if (gemerkt.size < 500 || gemerkt.has(schluessel(k, ort))) { gemerkt.set(schluessel(k, ort), einpacken(w)); merken(); } },
        delete(k, ort) { const weg = gemerkt.delete(schluessel(k, ort)); if (weg) merken(); return weg; },
        clear() { gemerkt.clear(); merken(); return true; }
    };

    const konsole = { log: (...t) => melden('log', ...t), error: (...t) => melden('warn', ...t), warn: (...t) => melden('warn', ...t), info: (...t) => melden('log', ...t), debug() {} };
    const feste = o => Object.freeze(class { static { Object.assign(this, o); } });
    const geteilt = {};
    const UMGEBUNG = {
        engine, input, thisScene: szene, shared: geteilt, localStorage: ablage, console: konsole, print: konsole.log, Vec2, Vec3, Vec4, Mat3, Mat4, __modul: n => MODULE[n] || {},
        MediaPlaybackEvent: feste({ PLAYBACK_STOPPED: 0, PLAYBACK_PLAYING: 1, PLAYBACK_PAUSED: 2 }),
        MediaPropertiesEvent: feste({ CONTENT_TYPE_UNKNOWN: '', CONTENT_TYPE_MUSIC: 'music', CONTENT_TYPE_VIDEO: 'video', CONTENT_TYPE_IMAGE: 'image' }),
        MediaThumbnailEvent: feste({}), MediaTimelineEvent: feste({}), MediaStatusEvent: feste({}), CursorEvent: feste({}), CameraTransforms: feste({}),
        AnimationEvent: feste({ LIFECYCLE_ENTER: 'enter', LIFECYCLE_EXIT: 'exit' }),
        CameraEvent: feste({ TYPE_PATH_STARTED: 'pathstarted', TYPE_PATH_COMPLETED: 'pathcompleted', TYPE_ALL_PATHS_COMPLETED: 'allpathscompleted' }),
        ILayer: feste({}), IScene: feste({ BEFORE: 'before', AFTER: 'after' }), ISoundLayer: feste({ PLAYBACK_LOOP: 'loop', PLAYBACK_RANDOM: 'random', PLAYBACK_SINGLE: 'single' }),
        ITextLayer: feste({ HORIZONTAL_ALIGN_LEFT: 'left', HORIZONTAL_ALIGN_CENTER: 'center', HORIZONTAL_ALIGN_RIGHT: 'right', VERTICAL_ALIGN_CENTER: 'center', VERTICAL_ALIGN_TOP: 'top', VERTICAL_ALIGN_BOTTOM: 'bottom' }),
        IImageLayer: feste({ ALIGN_CENTER: 'center', ALIGN_TOP: 'top', ALIGN_BOTTOM: 'bottom', ALIGN_LEFT: 'left', ALIGN_RIGHT: 'right', ALIGN_TOP_LEFT: 'topleft', ALIGN_TOP_RIGHT: 'topright', ALIGN_BOTTOM_LEFT: 'bottomleft', ALIGN_BOTTOM_RIGHT: 'bottomright' }),
        IEngineAnimationOptions: feste({ EASING_LINEAR: 'linear', EASING_EASE_IN: 'easeIn', EASING_EASE_OUT: 'easeOut', EASING_EASE_IN_OUT: 'easeInOut' })
    };
    // Gibt es in Wallpaper Engine nicht. Manche Skripte prüfen darauf und nähmen sonst einen Weg, der hier nirgends hinführt.
    const VERDECKT = ['window', 'self', 'globalThis', 'document', 'parent', 'top', 'frames', 'location', 'navigator', 'fetch', 'XMLHttpRequest', 'WebSocket', 'Worker', 'indexedDB', 'sessionStorage', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'alert', 'name', 'status', 'event', 'origin'];

    // ================================================================== Skripte übersetzen

    const RUFE = ['init', 'update', 'destroy', 'resizeScreen', 'applyUserProperties', 'applyGeneralSettings', 'animationEvent', 'cursorEnter', 'cursorLeave', 'cursorMove', 'cursorDown', 'cursorUp', 'cursorClick',
        'mediaStatusChanged', 'mediaPlaybackChanged', 'mediaPropertiesChanged', 'mediaThumbnailChanged', 'mediaTimelineChanged'];
    const uebersetzt = new Map();
    /** Skripte sind Module (import/export). Für `new Function` wird daraus gewöhnlicher Code, der seine Funktionen zurückgibt. */
    function uebersetzen(js, wo) {
        if (uebersetzt.has(js)) return uebersetzt.get(js);
        const namen = new Map(RUFE.map(n => [n, n]));
        const code = js.replace(/^\uFEFF/, '')
            .replace(/^([ \t]*)import\s+\*\s*as\s+([\w$]+)\s+from\s*(['"])(\w+)\3[ \t]*;?/gm, '$1const $2 = __modul("$4");')
            .replace(/^([ \t]*)import\s*\{([^}]*)\}\s*from\s*(['"])(\w+)\3[ \t]*;?/gm, (_, ab, liste, __, m) => `${ab}const {${liste.replace(/([\w$]+)\s+as\s+([\w$]+)/g, '$1: $2')}} = __modul("${m}");`)
            .replace(/^[ \t]*import\s*(['"])[^'"]*\1[ \t]*;?/gm, '')
            .replace(/(^|[;}\n])([ \t]*)export\s+(?:default\s+)?(?=(?:async\s+)?(?:function|var|let|const|class)\b)/g, '$1$2')
            .replace(/(^|[;}\n])([ \t]*)export\s*\{([^}]*)\}[ \t]*;?/g, (_, vor, ab, liste) => { for (const t of liste.split(',')) { const [a, b] = t.trim().split(/\s+as\s+/); if (a && namen.has(b || a)) namen.set(b || a, a); } return vor + ab; });
        const zurueck = [...namen].map(([n, a]) => `${n}: typeof ${a} === 'function' ? ${a} : undefined`).join(', ');
        const alle = [...Object.keys(UMGEBUNG), 'thisLayer', 'thisObject', 'createScriptProperties', ...VERDECKT];
        let fn = null;
        // Das Skript bekommt einen eigenen inneren Bereich: Dort darf es Namen wie „input“ noch einmal vergeben.
        try { fn = new Function(...alle, `return (function () { 'use strict';\n${code}\n;return { ${zurueck} }; })();\n//# sourceURL=szene/${encodeURIComponent(wo).slice(0, 120)}.js`); }
        catch (fehler) { melden('warn', wo, fehler); }
        uebersetzt.set(js, fn);
        return fn;
    }

    /** createScriptProperties(): Das Skript nennt seine Regler, die Szene hat die Werte dazu – manche hängen an einem Regler des Wallpapers. */
    function skriptRegler(werte) {
        const aus = {}, bauer = {};
        const lesen = { addSlider: w => zahl(w), addCheckbox: w => ja(w), addText: w => w == null ? '' : String(w), addCombo: w => w == null ? '' : String(w), addColor: w => fuerSkript(3, w) };
        for (const [art, fn] of Object.entries(lesen)) bauer[art] = o => {
            const name = String(o?.name), sonst = o?.value ?? (art === 'addCombo' ? o?.options?.[0]?.value : undefined);
            let stand = -1, jetzt;
            Object.defineProperty(aus, name, {
                configurable: true, enumerable: true,
                get() {
                    if (stand !== reglerStand) { stand = reglerStand; jetzt = fn(Object.hasOwn(werte, name) ? wert(werte[name]) : sonst?._liste ? sonst._liste() : sonst); }
                    return art === 'addColor' ? jetzt.copy() : jetzt;
                },
                set(w) { jetzt = w; stand = reglerStand; }
            });
            return bauer;
        };
        bauer.finish = () => aus;
        return () => bauer;
    }
    let reglerStand = 0;

    // ================================================================== Eigenschaften mit Skript oder Animation

    const eigenschaften = [];       // { o, e (Effekt), ziel, name, art, was, anim, skript, rufe }
    const WAS = { origin: 'lage', scale: 'lage', angles: 'lage', parallaxDepth: 'lage', alpha: 'farbe', color: 'farbe', brightness: 'farbe', visible: 'sicht', text: 'text', zoom: 'kamera' };

    function sammeln(o) {
        const neu = [];
        const dazu = (ziel, name, was, e) => {
            const roh = ziel[name];
            if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return;
            const quelle = [roh, roh.value].find(x => x && typeof x === 'object' && (typeof x.script === 'string' || x.animation));
            if (!quelle) return;
            const p = { o, e, ziel, name, was, art: artVon(name, roh), basis: null, anim: null, rufe: {}, fehler: 0, js: typeof quelle.script === 'string' ? quelle.script : '', werte: quelle.scriptproperties || {} };
            p.basis = fuerSzene(p.art, wert(roh), wert(roh));
            if (quelle.animation) { p.anim = new Animation(quelle.animation, name); p.anim.o = o; }
            binden(ziel, name, o, was);
            neu.push(p);
        };
        anfang.set(o, JSON.stringify(o));
        for (const k of Object.keys(o)) if (k !== 'effects' && k !== 'instanceoverride' && k !== 'animationlayers') dazu(o, k, o.camera ? 'kamera' : WAS[k] ?? (o.text != null ? 'textneu' : 'lage'));
        for (const k of Object.keys(o.instanceoverride || {})) dazu(o.instanceoverride, k, 'partikel');
        for (const a of o.animationlayers || []) for (const k of Object.keys(a || {})) if (k !== 'animation') dazu(a, k, '');
        for (const e of o.effects || []) if (e) {
            dazu(e, 'visible', 'schalter', e);
            for (const p of e.passes || []) for (const k of Object.keys(p?.constantshadervalues || {})) dazu(p.constantshadervalues, k, 'werte', e);
        }
        // Verbundene Kurven (Ort und Deckkraft eines Titels) laufen mit der ersten mit
        for (const p of neu) if (p.anim?.eltern) p.anim.chef = neu.find(q => q !== p && q.anim && q.ziel === p.ziel && q.name === p.anim.eltern)?.anim || null;
        eigenschaften.push(...neu);
        return neu;
    }

    /** Aufruf ins Skript. Fehler treffen nur dieses Skript, und wer ständig Fehler macht, wird nicht mehr gefragt. */
    function rufen(p, name, ...werte) {
        const fn = p.rufe[name];
        if (!fn) return undefined;
        aktiv = p;
        try { const r = fn(...werte); if (name === 'update') p.fehler = 0; return r; } catch (fehler) {
            if (p.fehler++ < 2) melden('warn', `${p.o.name || p.o.id} · ${p.name} · ${name}`, fehler);
            if (p.fehler > 60) { p.rufe = {}; empfaenger = null; melden('warn', `${p.o.name || p.o.id} · ${p.name}: abgeschaltet`); }
            return undefined;
        } finally { aktiv = null; }
    }
    function sicher(p, fn) { aktiv = p; try { fn(); } catch (fehler) { melden('warn', p ? `${p.o.name || p.o.id} · ${p.name}` : '', fehler); } finally { aktiv = null; } }
    const schreiben = (p, w) => { if (w !== undefined) setzen(p.o, p.ziel, p.name, p.art, w, p.was); };
    const jetzigerWert = p => fuerSkript(p.art, p.ziel[p.name]);

    function starten(p) {
        if (!p.js) return;
        const fn = uebersetzen(p.js, `${p.o.name || p.o.id}/${p.name}`);
        if (!fn) return;
        const layer = ebene(p.o), basis = p.e ? effekt(p.o, p.e) : (p.o.animationlayers || []).includes(p.ziel) ? figurEbene(p.ziel, p.o) : layer;
        // thisObject.getAnimation() ohne Namen meint die Kurve dieser Eigenschaft
        const objekt = p.anim ? new Proxy(basis, { get: (z, k) => k === 'getAnimation' ? n => n == null ? animSicht(p.anim) : z.getAnimation(n) : Reflect.get(z, k, z), set: (z, k, w) => Reflect.set(z, k, w, z) }) : basis;
        const teile = { ...UMGEBUNG, thisLayer: layer, thisObject: objekt, createScriptProperties: skriptRegler(p.werte) };
        sicher(p, () => { p.rufe = fn(...Object.keys(UMGEBUNG).map(k => teile[k]), layer, objekt, teile.createScriptProperties) || {}; });
        p.laeuft = Object.values(p.rufe).some(Boolean);
    }
    function anfangen(p) {
        if (p.rufe.init) schreiben(p, rufen(p, 'init', jetzigerWert(p)));
        if (p.rufe.applyGeneralSettings) rufen(p, 'applyGeneralSettings', { language: u.sprache() });
        if (p.rufe.applyUserProperties) rufen(p, 'applyUserProperties', reglerSicht());
        for (const [art, wertE] of Object.entries(medienStand)) rufen(p, art, wertE);
        empfaenger = null;
    }

    // ------------------------------------------------------------------ Maus

    let empfaenger = null;          // Eigenschaften mit Maus-Funktionen, nach Ebene
    const MAUS = ['cursorEnter', 'cursorLeave', 'cursorMove', 'cursorDown', 'cursorUp', 'cursorClick'];
    const drin = new Set(), gehalten = new Set();
    const mausEbenen = () => empfaenger ||= (() => {
        const m = new Map();
        for (const p of eigenschaften) if (MAUS.some(n => p.rufe[n])) m.set(p.o, [...m.get(p.o) || [], p]);
        return m;
    })();
    /** art: move, down, up, click, weg */
    function maus(art, x, y, schirm) {
        Object.assign(zeiger, { x, y, schirm });
        if (art === 'down') zeiger.unten = true; else if (art === 'up' || art === 'weg') zeiger.unten = false;
        const alle = mausEbenen();
        if (!alle.size) return false;
        const geben = (o, name, lokal) => { const e = { worldPosition: new Vec3(x, y, 0), localPosition: new Vec3(lokal?.[0] ?? 0, lokal?.[1] ?? 0, 0), screenPosition: new Vec2(...schirm), button: 0, hitBox: '' }; for (const p of alle.get(o) || []) rufen(p, name, e); };
        // Oben liegende zuerst. Fängt eine Ebene den Klick ab, bekommt darunter niemand etwas.
        const unter = [];
        if (art !== 'weg') for (let i = u.objekte.length - 1; i >= 0; i--) {
            const o = u.objekte[i];
            if (!alle.has(o)) continue;
            const l = u.weltZuLokal(o, x, y);
            if (!l) continue;
            unter.push([o, l]);
            if (ja(wert(o.disablepropagation))) break;
        }
        const jetzt = new Set(unter.map(t => t[0]));
        for (const o of [...drin]) if (!jetzt.has(o)) { drin.delete(o); geben(o, 'cursorLeave'); }
        for (const [o, l] of unter) if (!drin.has(o)) { drin.add(o); geben(o, 'cursorEnter', l); }
        if (art === 'move') for (const [o, l] of [...unter, ...[...gehalten].filter(o => !jetzt.has(o)).map(o => [o])]) geben(o, 'cursorMove', l);
        else if (art === 'down') for (const [o, l] of unter) { gehalten.add(o); geben(o, 'cursorDown', l); }
        else if (art === 'up' || art === 'weg') { for (const [o, l] of unter) geben(o, 'cursorUp', l); for (const o of gehalten) if (!jetzt.has(o)) geben(o, 'cursorUp'); geklickt = new Set([...gehalten].filter(o => jetzt.has(o))); gehalten.clear(); }
        else if (art === 'click') { for (const [o, l] of unter) if (geklickt.has(o)) geben(o, 'cursorClick', l); geklickt.clear(); }
        return unter.length > 0;
    }
    let geklickt = new Set();

    // ------------------------------------------------------------------ Musik

    const medienStand = {};
    const alsFarbe = h => /^#[0-9a-f]{6}$/i.test(h) ? new Vec3([1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)) : new Vec3(0);
    function medien(art, w = {}) {
        const name = { status: 'mediaStatusChanged', titel: 'mediaPropertiesChanged', cover: 'mediaThumbnailChanged', wiedergabe: 'mediaPlaybackChanged', zeit: 'mediaTimelineChanged' }[art];
        const e = { ...w };
        if (art === 'cover') { e.hasThumbnail = String(w.thumbnail || '').length > 40; for (const k of ['primaryColor', 'secondaryColor', 'tertiaryColor', 'textColor', 'highContrastColor']) e[k] = alsFarbe(w[k]); delete e.thumbnail; }
        medienStand[name] = e;
        for (const p of [...eigenschaften]) rufen(p, name, e);
    }
    let spitze = 0;
    /** 128 Werte (64 links, 64 rechts) von der Brücke. Laut ist 1, egal wie leise das Lied aufgenommen ist. */
    function klang(w) {
        let laut = 0;
        for (let i = 0; i < 128; i++) if (w[i] > laut) laut = w[i];
        spitze = Math.max(laut, spitze * 0.994);
        const mal = spitze > 0.004 ? 1 / spitze : 0;
        for (const t of Object.values(toene)) {
            const n = t.left.length, je = 64 / n;
            for (let i = 0; i < n; i++) {
                let l = 0, r = 0;
                for (let k = 0; k < je; k++) { l += w[i * je + k]; r += w[64 + i * je + k]; }
                t.left[i] = l / je * mal; t.right[i] = r / je * mal; t.average[i] = (t.left[i] + t.right[i]) / 2;
            }
        }
    }

    // ================================================================== Ein Bild

    let dauer = 0, offen = 0, jedes = 1, nr = 0;
    function bild(dt) {
        // Brauchen die Skripte zu lange, rechnen sie nur jedes zweite oder vierte Bild. Gezeichnet wird trotzdem jedes.
        offen += dt;
        if (++nr % jedes) return;
        const ab = performance.now();
        bildzeit = Math.min(0.25, offen);
        offen = 0;
        laufzeit += bildzeit;
        for (const t of [...uhren]) if (laufzeit >= t.wann && uhren.has(t)) {
            if (t.immer) t.wann = Math.max(t.wann + t.ab, laufzeit); else uhren.delete(t);
            sicher(t.von, t.fn);
        }
        for (const a of animationen) if (!a.chef) a.schritt(bildzeit);
        for (const z of figurUhren) z.schritt(bildzeit);
        for (const [o, e] of passiert.splice(0)) ereignis(o, e);
        for (const p of [...eigenschaften]) {
            const a = p.anim;
            if (a && (a.chef ? a.chef.neu : a.neu)) {
                const w = a.werte(), basis = [p.basis].flat();
                schreiben(p, p.art === 'b' ? w[0] > 0 : p.art === 1 ? w[0] + (a.relativ ? zahl(basis[0]) : 0) : basis.map((x, i) => (w[i] ?? (a.relativ ? 0 : x)) + (a.relativ && i < w.length ? x : a.relativ ? x : 0)));
            }
            if (p.rufe.update) schreiben(p, rufen(p, 'update', jetzigerWert(p)));
        }
        for (const a of animationen) a.neu = false;
        dauer += (performance.now() - ab - dauer) * 0.05;
        if (nr % 120 === 0) jedes = dauer > 14 ? 4 : dauer > 7 ? 2 : jedes > 1 && dauer > 3.5 ? jedes : 1;
    }

    function ereignis(o, e) { for (const p of [...eigenschaften]) if (p.o === o && p.rufe.animationEvent) schreiben(p, rufen(p, 'animationEvent', { name: e.name, frame: e.frame }, jetzigerWert(p))); }

    return {
        /** Einmal, wenn die Szene gebaut ist */
        los() {
            for (const o of [...u.objekte]) if (o && typeof o === 'object') sammeln(o);
            const alle = [...eigenschaften];
            alle.forEach(starten);
            alle.forEach(anfangen);
        },
        bild, maus, medien, klang,
        hoert: name => eigenschaften.some(p => p.rufe[name]),
        get anzahl() { return eigenschaften.filter(p => p.laeuft).length; },
        /** Steuert hier wirklich etwas die Szene? Knochen-Animationen allein brauchen uns nicht. */
        get steuert() { return eigenschaften.some(p => p.laeuft || p.anim); },
        get dauer() { return dauer; },
        willKlang: () => Object.keys(toene).length > 0,
        /** Schreibt dieses Skript den Text selbst? Sonst macht es der Renderer (Uhr, Titel). */
        schreibtText: o => eigenschaften.some(p => p.o === o && p.name === 'text' && p.laeuft),
        regler(namen) {
            reglerStand++;
            for (const g of gebunden) if (g.regler.some(r => namen.includes(r))) {
                const p = eigenschaften.find(e => e.ziel === g.ziel && e.name === g.name);
                const neu = fuerSzene(p?.art ?? artVon(g.name, g.roh), wert(g.roh), wert(g.roh));
                if (p) p.basis = neu;
                g.ziel[g.name] = g.roh;
                if (g.o) u.geaendert(g.o, g.art);
            }
            const s = reglerSicht(namen);
            for (const p of [...eigenschaften]) rufen(p, 'applyUserProperties', s);
        },
        /** Eine Animation ist an einer markierten Stelle: „Taube fliegt los“ */
        animEreignis: ereignis,
        allgemein(w) { for (const p of [...eigenschaften]) rufen(p, 'applyGeneralSettings', w); },
        groesse() { for (const p of [...eigenschaften]) rufen(p, 'resizeScreen', new Vec2(innerWidth, innerHeight)); }
    };
};
