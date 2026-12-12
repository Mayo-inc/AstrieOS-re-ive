/* AstrieOS – QR-Codes lesen, ohne Bibliothek (Gegenstück zu QR.js).
 *
 *   QRLesen.lesen({ data, width, height })        → Text oder null (RGBA-Bild, z. B. aus einem Canvas)
 *   await QRLesen.starten(videoElement, { gefunden(text), rueckseite }) → { stop() }   (Kamera/Webcam)
 *
 * Am Handy nimmt starten() den eingebauten BarcodeDetector, wenn es ihn gibt; sonst (z. B. Chromium unter Linux,
 * Firefox) liest dieser eigene Leser: Schwellwert je Bildblock → Finder-Muster (1:1:3:1:1) → Ausrichtungsmuster →
 * Perspektive entzerren → Format lesen → Maske weg → Blöcke entflechten → Reed-Solomon-Korrektur → Byte-Modus.
 * Reed-Solomon nach „Reed–Solomon codes for coders“ (Wikiversity).
 */
(() => {
    const Q = () => (typeof window !== 'undefined' ? window.QR : require('./QR.js'));

    // ---------------------------------------------------------------- GF(256)
    const EXP = new Uint8Array(512);
    const LOG = new Uint8Array(256);
    for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
    const gmul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
    const gdiv = (a, b) => (a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0);
    const gpow = (a, n) => EXP[((LOG[a] * n) % 255 + 255) % 255];
    const ginv = a => EXP[255 - LOG[a]];
    const pScale = (p, x) => p.map(c => gmul(c, x));
    const pAdd = (p, q) => {
        const r = new Array(Math.max(p.length, q.length)).fill(0);
        p.forEach((c, i) => { r[i + r.length - p.length] = c; });
        q.forEach((c, i) => { r[i + r.length - q.length] ^= c; });
        return r;
    };
    const pMul = (p, q) => {
        const r = new Array(p.length + q.length - 1).fill(0);
        for (let j = 0; j < q.length; j++) for (let i = 0; i < p.length; i++) r[i + j] ^= gmul(p[i], q[j]);
        return r;
    };
    const pEval = (p, x) => { let y = p[0]; for (let i = 1; i < p.length; i++) y = gmul(y, x) ^ p[i]; return y; };
    const pDivRest = (a, b) => {
        const m = [...a];
        for (let i = 0; i < a.length - (b.length - 1); i++) {
            const c = m[i];
            if (c) for (let j = 1; j < b.length; j++) if (b[j]) m[i + j] ^= gmul(b[j], c);
        }
        return m.slice(m.length - (b.length - 1));
    };

    /** Reed-Solomon: korrigiert bis zu nsym/2 falsche Bytes. Gibt das korrigierte Feld oder null. */
    function rsKorrigieren(msg, nsym) {
        const synd = [0];
        let fehler = false;
        for (let i = 0; i < nsym; i++) { const s = pEval(msg, EXP[i]); synd.push(s); if (s) fehler = true; }
        if (!fehler) return msg;
        // Berlekamp-Massey
        let errLoc = [1];
        let oldLoc = [1];
        for (let i = 0; i < nsym; i++) {
            const K = i + 1;
            let delta = synd[K];
            for (let j = 1; j < errLoc.length; j++) delta ^= gmul(errLoc[errLoc.length - 1 - j], synd[K - j]);
            oldLoc = [...oldLoc, 0];
            if (delta) {
                if (oldLoc.length > errLoc.length) {
                    const neu = pScale(oldLoc, delta);
                    oldLoc = pScale(errLoc, ginv(delta));
                    errLoc = neu;
                }
                errLoc = pAdd(errLoc, pScale(oldLoc, delta));
            }
        }
        while (errLoc.length && errLoc[0] === 0) errLoc.shift();
        const errs = errLoc.length - 1;
        if (errs * 2 > nsym) return null;
        // Chien-Suche
        const umgedreht = [...errLoc].reverse();
        const pos = [];
        for (let i = 0; i < msg.length; i++) if (pEval(umgedreht, gpow(2, i)) === 0) pos.push(msg.length - 1 - i);
        if (pos.length !== errs) return null;
        // Forney
        const coef = pos.map(p => msg.length - 1 - p);
        let eLoc = [1];
        coef.forEach(i => { eLoc = pMul(eLoc, pAdd([1], [gpow(2, i), 0])); });
        const sr = [...synd].reverse();
        const eEval = pDivRest(pMul(sr, eLoc), [1, ...new Array(eLoc.length).fill(0)]).reverse();
        const X = coef.map(c => gpow(2, -(255 - c)));
        const aus = [...msg];
        for (let i = 0; i < X.length; i++) {
            const xi = ginv(X[i]);
            let prime = 1;
            for (let j = 0; j < X.length; j++) if (j !== i) prime = gmul(prime, 1 ^ gmul(xi, X[j]));
            if (!prime) return null;
            const y = gmul(X[i], pEval([...eEval].reverse(), xi));
            aus[pos[i]] ^= gdiv(y, prime);
        }
        // Prüfen
        for (let i = 0; i < nsym; i++) if (pEval(aus, EXP[i])) return null;
        return aus;
    }

    // ---------------------------------------------------------------- Bild → schwarz/weiß

    function binaer(bild) {
        const { data, width: w, height: h } = bild;
        const lum = new Uint8Array(w * h);
        for (let i = 0, j = 0; i < lum.length; i++, j += 4) lum[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
        const B = 8;
        const bw = Math.ceil(w / B), bh = Math.ceil(h / B);
        const mittel = new Float32Array(bw * bh);
        for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
            let sum = 0, min = 255, max = 0, n = 0;
            for (let y = by * B; y < Math.min(h, by * B + B); y++) for (let x = bx * B; x < Math.min(w, bx * B + B); x++) {
                const v = lum[y * w + x]; sum += v; n++; if (v < min) min = v; if (v > max) max = v;
            }
            let m = sum / n;
            if (max - min <= 24) {
                // gleichmäßige Fläche: eher hell, außer die Nachbarn sagen anderes
                m = min / 2;
                if (by > 0 && bx > 0) {
                    const nb = (mittel[(by - 1) * bw + bx] + 2 * mittel[by * bw + bx - 1] + mittel[(by - 1) * bw + bx - 1]) / 4;
                    if (min < nb) m = nb;
                }
            }
            mittel[by * bw + bx] = m;
        }
        const bin = new Uint8Array(w * h);
        for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
            let s = 0, n = 0;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
                const yy = by + dy, xx = bx + dx;
                if (yy >= 0 && yy < bh && xx >= 0 && xx < bw) { s += mittel[yy * bw + xx]; n++; }
            }
            const schwelle = s / n;
            for (let y = by * B; y < Math.min(h, by * B + B); y++) for (let x = bx * B; x < Math.min(w, bx * B + B); x++) bin[y * w + x] = lum[y * w + x] <= schwelle ? 1 : 0;
        }
        return { bin, w, h };
    }

    // ---------------------------------------------------------------- Finder-Muster

    const verhaeltnis = (a, mitte3 = true) => {
        const total = a.reduce((s, x) => s + x, 0);
        if (total < 7) return 0;
        const m = total / 7;
        const v = m / 1.5;
        const ok = Math.abs(a[0] - m) < v && Math.abs(a[1] - m) < v && Math.abs(a[2] - (mitte3 ? 3 * m : m)) < (mitte3 ? 3 * v : v) && Math.abs(a[3] - m) < v && Math.abs(a[4] - m) < v;
        return ok ? total : 0;
    };

    function quer(b, x, y, dx, dy, max) {
        // zählt von (x,y) aus in beide Richtungen: schwarz-mitte, weiß, schwarz
        const { bin, w, h } = b;
        const px = (xx, yy) => (xx >= 0 && yy >= 0 && xx < w && yy < h ? bin[yy * w + xx] : -1);
        const c = [0, 0, 0, 0, 0];
        let xx = x, yy = y;
        while (px(xx, yy) === 1) { c[2]++; xx -= dx; yy -= dy; }
        if (px(xx, yy) === -1) return null;
        while (px(xx, yy) === 0 && c[1] <= max) { c[1]++; xx -= dx; yy -= dy; }
        if (px(xx, yy) === -1 || c[1] > max) return null;
        while (px(xx, yy) === 1 && c[0] <= max) { c[0]++; xx -= dx; yy -= dy; }
        if (c[0] > max) return null;
        xx = x + dx; yy = y + dy;
        while (px(xx, yy) === 1) { c[2]++; xx += dx; yy += dy; }
        if (px(xx, yy) === -1) return null;
        while (px(xx, yy) === 0 && c[3] <= max) { c[3]++; xx += dx; yy += dy; }
        if (px(xx, yy) === -1 || c[3] > max) return null;
        while (px(xx, yy) === 1 && c[4] <= max) { c[4]++; xx += dx; yy += dy; }
        if (c[4] > max) return null;
        const total = verhaeltnis(c);
        if (!total) return null;
        // Mitte in Zählrichtung
        const ende = (dx ? xx : yy) - (dx || dy) * (c[4] + c[3]);
        return { mitte: ende - (dx || dy) * c[2] / 2, total };
    }

    function finderSuchen(b) {
        const { bin, w, h } = b;
        const kand = [];
        const schritt = Math.max(1, Math.floor(h / 400));
        for (let y = 0; y < h; y += schritt) {
            // Lauflängen der Zeile
            const laengen = [], starts = [], farben = [];
            let x = 0;
            while (x < w) {
                const f = bin[y * w + x];
                const s = x;
                while (x < w && bin[y * w + x] === f) x++;
                laengen.push(x - s); starts.push(s); farben.push(f);
            }
            for (let i = 0; i + 4 < laengen.length; i++) {
                if (farben[i] !== 1) continue;
                const a = laengen.slice(i, i + 5);
                const tH = verhaeltnis(a);
                if (!tH) continue;
                const cx = Math.round(starts[i + 2] + laengen[i + 2] / 2);
                const v = quer(b, cx, y, 0, 1, laengen[i + 2] * 2);
                if (!v || Math.abs(v.total - tH) * 5 > 2 * tH) continue;
                const cy = Math.round(v.mitte);
                const hz = quer(b, cx, cy, 1, 0, laengen[i + 2] * 2);
                if (!hz) continue;
                const fx = hz.mitte, fy = v.mitte;
                const m = (hz.total + v.total) / 14;
                const da = kand.find(k => Math.abs(k.x - fx) <= m * 1.5 && Math.abs(k.y - fy) <= m * 1.5 && Math.abs(k.m - m) <= Math.max(1, k.m * 0.5));
                if (da) { da.x = (da.x * da.n + fx) / (da.n + 1); da.y = (da.y * da.n + fy) / (da.n + 1); da.m = (da.m * da.n + m) / (da.n + 1); da.n++; }
                else kand.push({ x: fx, y: fy, m, n: 1 });
            }
        }
        return kand;
    }

    function dreiWaehlen(kand) {
        const liste = kand.filter(k => k.n >= 2).sort((a, b) => b.n - a.n).slice(0, 12);
        if (liste.length < 3) return null;
        let beste = null;
        const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
        for (let i = 0; i < liste.length; i++) for (let j = i + 1; j < liste.length; j++) for (let k = j + 1; k < liste.length; k++) {
            const t = [liste[i], liste[j], liste[k]];
            const ms = t.map(p => p.m);
            const mMax = Math.max(...ms), mMin = Math.min(...ms);
            if (mMax > mMin * 1.6) continue;
            // B = Ecke gegenüber der längsten Seite
            const seiten = [[0, 1, 2], [0, 2, 1], [1, 2, 0]].map(([a, c, bb]) => ({ a: t[a], c: t[c], b: t[bb], l: d(t[a], t[c]) }));
            seiten.sort((x, y) => y.l - x.l);
            const { a, c, b: ecke } = seiten[0];
            const d1 = d(ecke, a), d2 = d(ecke, c);
            const rechterWinkel = Math.abs(d1 * d1 + d2 * d2 - seiten[0].l * seiten[0].l) / (seiten[0].l * seiten[0].l);
            const quadrat = Math.abs(d1 - d2) / Math.max(d1, d2);
            if (rechterWinkel > 0.35 || quadrat > 0.4) continue;
            const m = (ms[0] + ms[1] + ms[2]) / 3;
            if (d1 / m < 12) continue;
            const wert = rechterWinkel + quadrat + (mMax - mMin) / m - Math.min(t[0].n, t[1].n, t[2].n) * 0.002;
            if (!beste || wert < beste.wert) beste = { wert, a, b: ecke, c, m };
        }
        if (!beste) return null;
        let { a, b, c } = beste;
        // Reihenfolge: b = oben links, c = oben rechts, a = unten links
        const kreuz = (c.x - b.x) * (a.y - b.y) - (c.y - b.y) * (a.x - b.x);
        if (kreuz < 0) [a, c] = [c, a];
        return { ol: b, or: c, ul: a, m: beste.m };
    }

    // ---------------------------------------------------------------- Perspektive

    function homographie(von, nach) {
        // 8 Gleichungen, Gauß-Elimination
        const A = [];
        for (let i = 0; i < 4; i++) {
            const [u, v] = von[i], [x, y] = nach[i];
            A.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
            A.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
        }
        for (let c = 0; c < 8; c++) {
            let p = c;
            for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
            if (Math.abs(A[p][c]) < 1e-12) return null;
            [A[c], A[p]] = [A[p], A[c]];
            for (let r = 0; r < 8; r++) if (r !== c) {
                const f = A[r][c] / A[c][c];
                for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
            }
        }
        const h = A.map((r, i) => r[8] / r[i]);
        return (u, v) => {
            const z = h[6] * u + h[7] * v + 1;
            return [(h[0] * u + h[1] * v + h[2]) / z, (h[3] * u + h[4] * v + h[5]) / z];
        };
    }

    function ausrichtungSuchen(b, ex, ey, m) {
        const { bin, w, h } = b;
        const px = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < w && y < h ? bin[y * w + x] : -1; };
        const schritt = Math.max(1, m / 3);
        for (const faktor of [4, 8, 14]) {
            const r = Math.max(4, m * faktor);
            const t = suche(r);
            if (t) return t;
        }
        return null;

        function suche(r) {
        let beste = null;
        for (let y = ey - r; y <= ey + r; y += schritt) for (let x = ex - r; x <= ex + r; x += schritt) {
            if (px(x, y) !== 1) continue;
            let p = 0;
            for (let k = 0; k < 8; k++) {
                const wi = k * Math.PI / 4;
                if (px(x + Math.cos(wi) * m, y + Math.sin(wi) * m) === 0) p++;
                if (px(x + Math.cos(wi) * m * 2, y + Math.sin(wi) * m * 2) === 1) p++;
            }
            const abstand = Math.hypot(x - ex, y - ey) / r;
            const wert = p - abstand;
            if (p >= 13 && (!beste || wert > beste.wert)) beste = { x, y, wert };
        }
        return beste;
        }
    }

    // ---------------------------------------------------------------- Matrix → Text

    const MASKEN = [
        (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
        (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
        (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0
    ];
    const FORMATE = [];
    for (let d = 0; d < 32; d++) {
        let r = d;
        for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
        FORMATE.push(((d << 10) | r) ^ 0x5412);
    }
    const bits = x => { let n = 0; while (x) { n += x & 1; x >>>= 1; } return n; };

    function ausrichtungPositionen(version, n) {
        if (version === 1) return [];
        const a = Math.floor(version / 7) + 2;
        const schritt = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (a * 2 - 2)) * 2;
        const p = [6];
        for (let pos = n - 7; p.length < a; pos -= schritt) p.splice(1, 0, pos);
        return p;
    }

    function festeFelder(version, n) {
        const f = Array.from({ length: n }, () => new Uint8Array(n));
        const s = (x, y) => { if (x >= 0 && y >= 0 && x < n && y < n) f[y][x] = 1; };
        for (let i = 0; i < n; i++) { s(6, i); s(i, 6); }
        [[3, 3], [n - 4, 3], [3, n - 4]].forEach(([cx, cy]) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) s(cx + dx, cy + dy); });
        const pos = ausrichtungPositionen(version, n);
        pos.forEach((x, i) => pos.forEach((y, j) => {
            if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) return;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) s(x + dx, y + dy);
        }));
        for (let i = 0; i <= 8; i++) { s(8, i); s(i, 8); }
        for (let i = 0; i < 8; i++) { s(n - 1 - i, 8); s(8, n - 1 - i); }
        if (version >= 7) for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, c = Math.floor(i / 3); s(a, c); s(c, a); }
        return f;
    }

    function formatLesen(m, n) {
        const g = (x, y) => (m[y][x] ? 1 : 0);
        let a = 0, b = 0;
        for (let i = 0; i <= 5; i++) a |= g(8, i) << i;
        a |= g(8, 7) << 6; a |= g(8, 8) << 7; a |= g(7, 8) << 8;
        for (let i = 9; i < 15; i++) a |= g(14 - i, 8) << i;
        for (let i = 0; i < 8; i++) b |= g(n - 1 - i, 8) << i;
        for (let i = 8; i < 15; i++) b |= g(8, n - 15 + i) << i;
        let beste = null;
        FORMATE.forEach((f, d) => [a, b].forEach(x => {
            const abw = bits(f ^ x);
            if (!beste || abw < beste.abw) beste = { abw, d };
        }));
        if (!beste || beste.abw > 3) return null;
        const stufe = ['M', 'L', 'H', 'Q'][beste.d >> 3];
        return { stufe, maske: beste.d & 7 };
    }

    function matrixLesen(m) {
        const n = m.length;
        const version = (n - 17) / 4;
        if (!Number.isInteger(version) || version < 1 || version > 40) return null;
        const fmt = formatLesen(m, n);
        if (!fmt) return null;
        const { EC_JE_BLOCK, BLOECKE, rohModule } = Q()._intern;
        const s = { L: 0, M: 1, Q: 2, H: 3 }[fmt.stufe];
        const fest = festeFelder(version, n);
        const maske = MASKEN[fmt.maske];
        const roh = Math.floor(rohModule(version) / 8);
        const bytes = new Array(roh).fill(0);
        let i = 0;
        for (let rechts = n - 1; rechts >= 1; rechts -= 2) {
            if (rechts === 6) rechts = 5;
            for (let senk = 0; senk < n; senk++) for (let j = 0; j < 2; j++) {
                const x = rechts - j;
                const y = ((rechts + 1) & 2) === 0 ? n - 1 - senk : senk;
                if (fest[y][x] || i >= roh * 8) continue;
                const bit = (m[y][x] ? 1 : 0) ^ (maske(x, y) ? 1 : 0);
                if (bit) bytes[i >>> 3] |= 0x80 >>> (i & 7);
                i++;
            }
        }
        // Blöcke entflechten
        const anzahl = BLOECKE[s][version], ec = EC_JE_BLOCK[s][version];
        const kurze = anzahl - roh % anzahl, kurz = Math.floor(roh / anzahl);
        const bloecke = Array.from({ length: anzahl }, (_, j) => new Array(kurz + (j < kurze ? 0 : 1)));
        let k = 0;
        for (let p = 0; p < kurz + 1; p++) for (let j = 0; j < anzahl; j++) {
            if (p === kurz - ec && j < kurze) continue;
            const idx = j < kurze && p > kurz - ec ? p - 1 : p;
            if (idx < bloecke[j].length) bloecke[j][idx] = bytes[k++];
        }
        const daten = [];
        for (const blk of bloecke) {
            const ok = rsKorrigieren(blk, ec);
            if (!ok) return null;
            daten.push(...ok.slice(0, ok.length - ec));
        }
        return segmente(daten, version);
    }

    function segmente(daten, version) {
        let pos = 0;
        const lies = n => {
            let v = 0;
            for (let i = 0; i < n; i++) { const b = pos >> 3; v = (v << 1) | (b < daten.length ? (daten[b] >> (7 - (pos & 7))) & 1 : 0); pos++; }
            return v;
        };
        const aus = [];
        const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
        while (pos + 4 <= daten.length * 8) {
            const modus = lies(4);
            if (modus === 0) break;
            if (modus === 4) {
                const n = lies(version <= 9 ? 8 : 16);
                for (let i = 0; i < n; i++) aus.push(lies(8));
            } else if (modus === 1) {
                let n = lies(version <= 9 ? 10 : version <= 26 ? 12 : 14);
                let t = '';
                while (n >= 3) { t += String(lies(10)).padStart(3, '0'); n -= 3; }
                if (n === 2) t += String(lies(7)).padStart(2, '0'); else if (n === 1) t += String(lies(4));
                aus.push(...new TextEncoder().encode(t));
            } else if (modus === 2) {
                let n = lies(version <= 9 ? 9 : version <= 26 ? 11 : 13);
                let t = '';
                while (n >= 2) { const v = lies(11); t += ALNUM[Math.floor(v / 45)] + ALNUM[v % 45]; n -= 2; }
                if (n) t += ALNUM[lies(6)];
                aus.push(...new TextEncoder().encode(t));
            } else if (modus === 7) {
                lies(8); // ECI: nehmen UTF-8 an
            } else return null;
        }
        try { return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(aus)); } catch { return null; }
    }

    function abtasten(b, abbild, n) {
        const { bin, w, h } = b;
        const m = Array.from({ length: n }, () => new Array(n).fill(false));
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            const [px, py] = abbild(x + 0.5, y + 0.5);
            const xi = Math.round(px), yi = Math.round(py);
            if (xi < 0 || yi < 0 || xi >= w || yi >= h) return null;
            m[y][x] = bin[yi * w + xi] === 1;
        }
        return m;
    }

    /** Modulgröße entlang der Linie zwischen zwei Finder-Mitten: von der Mitte bis zum Außenrand sind es 3,5 Module. */
    function modulEntlang(b, von, nach) {
        const { bin, w, h } = b;
        const l = Math.hypot(nach.x - von.x, nach.y - von.y);
        const dx = (nach.x - von.x) / l, dy = (nach.y - von.y) / l;
        let farbe = 1, wechsel = 0;
        for (let t = 0; t < l / 2; t += 0.5) {
            const x = Math.round(von.x + dx * t), y = Math.round(von.y + dy * t);
            if (x < 0 || y < 0 || x >= w || y >= h) return null;
            const f = bin[y * w + x];
            if (f !== farbe) { farbe = f; wechsel++; if (wechsel === 3) return t / 3.5; }
        }
        return null;
    }

    function lesen(bild) {
        const b = binaer(bild);
        const f = dreiWaehlen(finderSuchen(b));
        if (!f) return null;
        const { ol, or, ul } = f;
        const messungen = [modulEntlang(b, ol, or), modulEntlang(b, or, ol), modulEntlang(b, ol, ul), modulEntlang(b, ul, ol)].filter(x => x > 0.5);
        const m = messungen.length >= 2 ? messungen.reduce((s, x) => s + x, 0) / messungen.length : f.m;
        const d1 = Math.hypot(or.x - ol.x, or.y - ol.y) / m;
        const d2 = Math.hypot(ul.x - ol.x, ul.y - ol.y) / m;
        let dim = Math.round((d1 + d2) / 2) + 7;
        const r = dim & 3;
        if (r === 0) dim++; else if (r === 2) dim--; else if (r === 3) dim -= 2;
        for (const n of [dim, dim + 4, dim - 4, dim + 8, dim - 8]) {
            if (n < 21 || n > 177) continue;
            const ziel = [[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5]];
            const bild3 = [[ol.x, ol.y], [or.x, or.y], [ul.x, ul.y]];
            const urX = or.x - ol.x + ul.x, urY = or.y - ol.y + ul.y;
            let vierte = [[n - 3.5, n - 3.5], [urX, urY]];
            if (n > 21) {
                const korr = 1 - 3 / (n - 7);
                const ex = ol.x + korr * (urX - ol.x), ey = ol.y + korr * (urY - ol.y);
                const a = ausrichtungSuchen(b, ex, ey, m);
                if (a) vierte = [[n - 6.5, n - 6.5], [a.x, a.y]];
            }
            const H = homographie([...ziel, vierte[0]], [...bild3, vierte[1]]);
            if (!H) continue;
            const mat = abtasten(b, H, n);
            if (!mat) continue;
            const t = matrixLesen(mat);
            if (t !== null) return t;
        }
        return null;
    }

    // ---------------------------------------------------------------- Kamera

    async function starten(video, { gefunden, rueckseite = false } = {}) {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Keine Kamera');
        const strom = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: rueckseite ? 'environment' : 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false
        });
        video.srcObject = strom;
        await video.play().catch(() => {});
        let detektor = null;
        try {
            if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) detektor = new BarcodeDetector({ formats: ['qr_code'] });
        } catch { detektor = null; }
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        let aus = false;
        let zuletzt = '';
        const runde = async () => {
            if (aus) return;
            try {
                if (video.readyState >= 2 && video.videoWidth) {
                    let text = null;
                    if (detektor) {
                        const r = await detektor.detect(video);
                        text = r?.[0]?.rawValue || null;
                    } else {
                        const s = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
                        canvas.width = Math.round(video.videoWidth * s);
                        canvas.height = Math.round(video.videoHeight * s);
                        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                        const bild = ctx.getImageData(0, 0, canvas.width, canvas.height);
                        text = lesen(bild);
                        if (text === null) {
                            // gespiegelt (Selfie-Kamera zeigt manchmal spiegelverkehrt)
                            ctx.setTransform(-1, 0, 0, 1, canvas.width, 0);
                            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                            ctx.setTransform(1, 0, 0, 1, 0, 0);
                            text = lesen(ctx.getImageData(0, 0, canvas.width, canvas.height));
                        }
                    }
                    if (text && text !== zuletzt) { zuletzt = text; gefunden?.(text); }
                }
            } catch { /* nächstes Bild */ }
            if (!aus) window.setTimeout(runde, detektor ? 120 : 60);
        };
        runde();
        return {
            eingebaut: Boolean(detektor),
            stop() {
                aus = true;
                strom.getTracks().forEach(t => t.stop());
                video.srcObject = null;
            }
        };
    }

    const QRLesen = { lesen, starten, _rs: rsKorrigieren, _matrix: matrixLesen, _teile: { binaer, finderSuchen, dreiWaehlen, ausrichtungSuchen, homographie, abtasten } };
    if (typeof window !== 'undefined') window.QRLesen = QRLesen;
    if (typeof module !== 'undefined') module.exports = QRLesen;
})();
