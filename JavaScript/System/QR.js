/* AstrieOS – QR-Codes ohne Bibliothek (Byte-Modus, Version 1–40, Fehlerkorrektur L/M/Q/H).
 * Nach dem Verfahren aus ISO/IEC 18004, aufgebaut wie Nayukis „QR Code generator“ (MIT).
 *
 *   QR.matrix('text', 'M')            → { groesse, module: [[true/false …] …] }  (true = dunkel)
 *   QR.zeichnen(canvas, 'text', opt)  → zeichnet den Code (opt: { stufe, rand, farbe, hintergrund, px })
 */
(() => {
    const STUFEN = { L: 0, M: 1, Q: 2, H: 3 };
    const FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 };
    // [Stufe][Version]: Fehlerkorrektur-Bytes je Block und Anzahl der Blöcke
    const EC_JE_BLOCK = [
        [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
        [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
        [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
        [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
    ];
    const BLOECKE = [
        [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
        [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
        [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
        [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
    ];

    const rohModule = v => {
        let n = (16 * v + 128) * v + 64;
        if (v >= 2) {
            const a = Math.floor(v / 7) + 2;
            n -= (25 * a - 10) * a - 55;
            if (v >= 7) n -= 36;
        }
        return n;
    };
    const datenBytes = (v, s) => Math.floor(rohModule(v) / 8) - EC_JE_BLOCK[s][v] * BLOECKE[s][v];

    // ---------------------------------------------------------------- Reed-Solomon über GF(256)
    const mal = (x, y) => {
        let z = 0;
        for (let i = 7; i >= 0; i--) {
            z = (z << 1) ^ ((z >>> 7) * 0x11D);
            z ^= ((y >>> i) & 1) * x;
        }
        return z & 0xFF;
    };
    const rsDivisor = grad => {
        const r = new Array(grad).fill(0);
        r[grad - 1] = 1;
        let wurzel = 1;
        for (let i = 0; i < grad; i++) {
            for (let j = 0; j < r.length; j++) {
                r[j] = mal(r[j], wurzel);
                if (j + 1 < r.length) r[j] ^= r[j + 1];
            }
            wurzel = mal(wurzel, 0x02);
        }
        return r;
    };
    const rsRest = (daten, divisor) => {
        const r = divisor.map(() => 0);
        for (const b of daten) {
            const faktor = b ^ r.shift();
            r.push(0);
            divisor.forEach((c, i) => { r[i] ^= mal(c, faktor); });
        }
        return r;
    };

    // ---------------------------------------------------------------- Matrix
    function bauen(text, stufe = 'M', festeMaske = -1) {
        const s = STUFEN[stufe] ?? 1;
        const bytes = [...new TextEncoder().encode(String(text))];
        let version = 0;
        for (let v = 1; v <= 40; v++) {
            const zaehler = v <= 9 ? 8 : 16;
            if (4 + zaehler + bytes.length * 8 <= datenBytes(v, s) * 8) { version = v; break; }
        }
        if (!version) throw new Error('Zu viel Text für einen QR-Code.');
        const kapazitaet = datenBytes(version, s) * 8;

        // Bits: Modus „Byte“ (0100), Länge, Daten, Abschluss, Füllbytes
        const bits = [];
        const anhaengen = (wert, laenge) => { for (let i = laenge - 1; i >= 0; i--) bits.push((wert >>> i) & 1); };
        anhaengen(4, 4);
        anhaengen(bytes.length, version <= 9 ? 8 : 16);
        bytes.forEach(b => anhaengen(b, 8));
        anhaengen(0, Math.min(4, kapazitaet - bits.length));
        anhaengen(0, (8 - bits.length % 8) % 8);
        for (let f = 0xEC; bits.length < kapazitaet; f ^= 0xEC ^ 0x11) anhaengen(f, 8);
        const daten = [];
        for (let i = 0; i < bits.length; i += 8) daten.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

        // In Blöcke teilen, Fehlerkorrektur anhängen, verschränken
        const anzahl = BLOECKE[s][version];
        const ecLaenge = EC_JE_BLOCK[s][version];
        const roh = Math.floor(rohModule(version) / 8);
        const kurze = anzahl - roh % anzahl;
        const kurzLaenge = Math.floor(roh / anzahl);
        const divisor = rsDivisor(ecLaenge);
        const bloecke = [];
        for (let i = 0, k = 0; i < anzahl; i++) {
            const d = daten.slice(k, k + kurzLaenge - ecLaenge + (i < kurze ? 0 : 1));
            k += d.length;
            const ec = rsRest(d, divisor);
            if (i < kurze) d.push(0);
            bloecke.push(d.concat(ec));
        }
        const alle = [];
        for (let i = 0; i < bloecke[0].length; i++) {
            bloecke.forEach((b, j) => { if (i !== kurzLaenge - ecLaenge || j >= kurze) alle.push(b[i]); });
        }

        const n = version * 4 + 17;
        const modul = Array.from({ length: n }, () => new Array(n).fill(false));
        const fest = Array.from({ length: n }, () => new Array(n).fill(false));
        const setzen = (x, y, dunkel) => { modul[y][x] = dunkel; fest[y][x] = true; };

        // Taktlinien, Finder, Ausrichtung, Format/Version
        for (let i = 0; i < n; i++) { setzen(6, i, i % 2 === 0); setzen(i, 6, i % 2 === 0); }
        const finder = (cx, cy) => {
            for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
                const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
                if (x >= 0 && x < n && y >= 0 && y < n) setzen(x, y, d !== 2 && d !== 4);
            }
        };
        finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
        const positionen = (() => {
            if (version === 1) return [];
            const a = Math.floor(version / 7) + 2;
            const schritt = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (a * 2 - 2)) * 2;
            const p = [6];
            for (let pos = n - 7; p.length < a; pos -= schritt) p.splice(1, 0, pos);
            return p;
        })();
        positionen.forEach((x, i) => positionen.forEach((y, j) => {
            if ((i === 0 && j === 0) || (i === 0 && j === positionen.length - 1) || (i === positionen.length - 1 && j === 0)) return;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setzen(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }));
        const formatSetzen = maske => {
            const d = (FORMAT_BITS[stufe] ?? 0) << 3 | maske;
            let r = d;
            for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
            const b = ((d << 10) | r) ^ 0x5412;
            const bit = i => ((b >>> i) & 1) !== 0;
            for (let i = 0; i <= 5; i++) setzen(8, i, bit(i));
            setzen(8, 7, bit(6)); setzen(8, 8, bit(7)); setzen(7, 8, bit(8));
            for (let i = 9; i < 15; i++) setzen(14 - i, 8, bit(i));
            for (let i = 0; i < 8; i++) setzen(n - 1 - i, 8, bit(i));
            for (let i = 8; i < 15; i++) setzen(8, n - 15 + i, bit(i));
            setzen(8, n - 8, true);
        };
        formatSetzen(0); // reserviert die Felder
        if (version >= 7) {
            let r = version;
            for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
            const b = (version << 12) | r;
            for (let i = 0; i < 18; i++) {
                const dunkel = ((b >>> i) & 1) !== 0, a = n - 11 + i % 3, c = Math.floor(i / 3);
                setzen(a, c, dunkel); setzen(c, a, dunkel);
            }
        }

        // Daten im Zickzack eintragen
        let i = 0;
        for (let rechts = n - 1; rechts >= 1; rechts -= 2) {
            if (rechts === 6) rechts = 5;
            for (let senk = 0; senk < n; senk++) {
                for (let j = 0; j < 2; j++) {
                    const x = rechts - j;
                    const hoch = ((rechts + 1) & 2) === 0;
                    const y = hoch ? n - 1 - senk : senk;
                    if (!fest[y][x] && i < alle.length * 8) {
                        modul[y][x] = ((alle[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0;
                        i++;
                    }
                }
            }
        }

        const MASKEN = [
            (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
            (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
            (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0
        ];
        const maskieren = m => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fest[y][x] && MASKEN[m](x, y)) modul[y][x] = !modul[y][x]; };

        // Strafpunkte nach Norm – die Maske mit den wenigsten gewinnt
        const strafe = () => {
            let p = 0;
            const lauf = (zeile) => {
                let farbe = false, laenge = 0;
                const verlauf = [0, 0, 0, 0, 0, 0, 0];
                const hinzu = l => { if (verlauf[0] === 0) l += n; verlauf.pop(); verlauf.unshift(l); };
                const finderZahl = () => {
                    const m = verlauf[1];
                    const kern = m > 0 && verlauf[2] === m && verlauf[3] === m * 3 && verlauf[4] === m && verlauf[5] === m;
                    return (kern && verlauf[0] >= m * 4 && verlauf[6] >= m ? 1 : 0) + (kern && verlauf[6] >= m * 4 && verlauf[0] >= m ? 1 : 0);
                };
                for (const dunkel of zeile) {
                    if (dunkel === farbe) {
                        laenge++;
                        if (laenge === 5) p += 3; else if (laenge > 5) p++;
                    } else {
                        hinzu(laenge);
                        if (!farbe) p += finderZahl() * 40;
                        farbe = dunkel;
                        laenge = 1;
                    }
                }
                // Abschluss wie am Rand: helles Feld dazudenken
                if (farbe) { hinzu(laenge); laenge = 0; }
                laenge += n;
                hinzu(laenge);
                p += finderZahl() * 40;
            };
            for (let y = 0; y < n; y++) lauf(modul[y]);
            for (let x = 0; x < n; x++) lauf(modul.map(z => z[x]));
            for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
                const c = modul[y][x];
                if (c === modul[y][x + 1] && c === modul[y + 1][x] && c === modul[y + 1][x + 1]) p += 3;
            }
            const dunkel = modul.reduce((s, z) => s + z.filter(Boolean).length, 0);
            const gesamt = n * n;
            p += (Math.ceil(Math.abs(dunkel * 20 - gesamt * 10) / gesamt) - 1) * 10;
            return p;
        };
        let beste = 0, besteStrafe = Infinity;
        for (let m = 0; m < 8; m++) {
            maskieren(m); formatSetzen(m);
            const st = strafe();
            if (st < besteStrafe) { beste = m; besteStrafe = st; }
            maskieren(m);
        }
        if (festeMaske >= 0) beste = festeMaske;
        maskieren(beste); formatSetzen(beste);
        return { groesse: n, version, module: modul };
    }

    const QR = {
        matrix: (text, stufe = 'M', _maske = -1) => bauen(text, stufe, _maske),
        /** Zeichnet den Code scharf in ein Canvas. Gibt die Matrix zurück. */
        zeichnen(canvas, text, { stufe = 'M', rand = 3, farbe = '#1c1424', hintergrund = '#fff', px = 0 } = {}) {
            const q = bauen(text, stufe);
            const felder = q.groesse + rand * 2;
            const groesse = px || Math.max(felder * 4, 240);
            const zelle = Math.max(1, Math.floor(groesse / felder));
            canvas.width = canvas.height = zelle * felder;
            const c = canvas.getContext('2d');
            c.fillStyle = hintergrund;
            c.fillRect(0, 0, canvas.width, canvas.height);
            c.fillStyle = farbe;
            q.module.forEach((zeile, y) => zeile.forEach((dunkel, x) => { if (dunkel) c.fillRect((x + rand) * zelle, (y + rand) * zelle, zelle, zelle); }));
            return q;
        }
    };
    QR._intern = { EC_JE_BLOCK, BLOECKE, FORMAT_BITS, rohModule }; // für QR_lesen.js
    if (typeof window !== 'undefined') window.QR = QR;
    if (typeof module !== 'undefined') module.exports = QR;
})();
