/* Astronomie – kleiner Himmelsrechner für die Sternwarte (JavaScript/Apps/Sternwarte.js).
 *
 * Sonne, Mond und die hellen Planeten nach Paul Schlyter, „How to compute planetary positions“
 * (Genauigkeit etwa 1–2 Bogenminuten, beim Mond mit den wichtigsten Störungen und Parallaxe),
 * dazu Sternzeit, Umrechnung in Höhe/Azimut und Auf-/Untergänge.
 * Winkel in Grad, Zeiten als Date bzw. Millisekunden. Azimut: 0 = Nord, 90 = Ost. */
(() => {
    const RAD = Math.PI / 180;
    const sin = g => Math.sin(g * RAD);
    const cos = g => Math.cos(g * RAD);
    const atan2 = (y, x) => Math.atan2(y, x) / RAD;
    const asin = x => Math.asin(Math.max(-1, Math.min(1, x))) / RAD;
    const norm = g => ((g % 360) + 360) % 360;

    /** Tage seit 2000-01-00 0:00 UT (Schlyters d) */
    const tageSeit2000 = ms => ms / 86_400_000 + 2440587.5 - 2451543.5;

    /** Mittlere Sternzeit Greenwich in Grad */
    function sternzeitGreenwich(ms) {
        const jd = ms / 86_400_000 + 2440587.5;
        const t = (jd - 2451545) / 36525;
        return norm(280.46061837 + 360.98564736629 * (jd - 2451545) + 0.000387933 * t * t);
    }

    function kepler(M, e) {
        let E = M + e / RAD * sin(M) * (1 + e * cos(M));
        for (let i = 0; i < 8; i++) {
            const dE = (E - e / RAD * sin(E) - M) / (1 - e * cos(E));
            E -= dE;
            if (Math.abs(dE) < 1e-6) break;
        }
        return E;
    }

    const ELEMENTE = {
        merkur: d => ({ N: 48.3313 + 3.24587e-5 * d, i: 7.0047 + 5.0e-8 * d, w: 29.1241 + 1.01444e-5 * d, a: 0.387098, e: 0.205635 + 5.59e-10 * d, M: 168.6562 + 4.0923344368 * d }),
        venus: d => ({ N: 76.6799 + 2.4659e-5 * d, i: 3.3946 + 2.75e-8 * d, w: 54.891 + 1.38374e-5 * d, a: 0.72333, e: 0.006773 - 1.302e-9 * d, M: 48.0052 + 1.6021302244 * d }),
        mars: d => ({ N: 49.5574 + 2.11081e-5 * d, i: 1.8497 - 1.78e-8 * d, w: 286.5016 + 2.92961e-5 * d, a: 1.523688, e: 0.093405 + 2.516e-9 * d, M: 18.6021 + 0.5240207766 * d }),
        jupiter: d => ({ N: 100.4542 + 2.76854e-5 * d, i: 1.303 - 1.557e-7 * d, w: 273.8777 + 1.64505e-5 * d, a: 5.20256, e: 0.048498 + 4.469e-9 * d, M: 19.895 + 0.0830853001 * d }),
        saturn: d => ({ N: 113.6634 + 2.3898e-5 * d, i: 2.4886 - 1.081e-7 * d, w: 339.3939 + 2.97661e-5 * d, a: 9.55475, e: 0.055546 - 9.499e-9 * d, M: 316.967 + 0.0334442282 * d })
    };
    const HELLIGKEIT = {
        merkur: (r, R, fv) => -0.36 + 5 * Math.log10(r * R) + 0.027 * fv + 2.2e-13 * fv ** 6,
        venus: (r, R, fv) => -4.34 + 5 * Math.log10(r * R) + 0.013 * fv + 4.2e-7 * fv ** 3,
        mars: (r, R, fv) => -1.51 + 5 * Math.log10(r * R) + 0.016 * fv,
        jupiter: (r, R, fv) => -9.25 + 5 * Math.log10(r * R) + 0.014 * fv,
        saturn: (r, R, fv) => -9.0 + 5 * Math.log10(r * R) + 0.044 * fv
    };

    function schiefe(d) { return 23.4393 - 3.563e-7 * d; }

    /** Sonne: ekliptikale Länge, Abstand (AE) und rechtwinklige Koordinaten */
    function sonneEkliptik(d) {
        const w = 282.9404 + 4.70935e-5 * d;
        const e = 0.016709 - 1.151e-9 * d;
        const M = norm(356.047 + 0.9856002585 * d);
        const E = kepler(M, e);
        const xv = cos(E) - e;
        const yv = Math.sqrt(1 - e * e) * sin(E);
        const v = atan2(yv, xv);
        const r = Math.hypot(xv, yv);
        const lon = norm(v + w);
        return { lon, r, M, w, x: r * cos(lon), y: r * sin(lon) };
    }

    function ekliptikZuAequator(x, y, z, d) {
        const ecl = schiefe(d);
        const xe = x;
        const ye = y * cos(ecl) - z * sin(ecl);
        const ze = y * sin(ecl) + z * cos(ecl);
        return { ra: norm(atan2(ye, xe)), dec: atan2(ze, Math.hypot(xe, ye)), abstand: Math.hypot(xe, ye, ze) };
    }

    function sonne(ms) {
        const d = tageSeit2000(ms);
        const s = sonneEkliptik(d);
        return { id: 'sonne', ...ekliptikZuAequator(s.x, s.y, 0, d), lon: s.lon, hell: -26.7 };
    }

    function mond(ms) {
        const d = tageSeit2000(ms);
        const N = norm(125.1228 - 0.0529538083 * d);
        const i = 5.1454;
        const w = norm(318.0634 + 0.1643573223 * d);
        const a = 60.2666;
        const e = 0.0549;
        const M = norm(115.3654 + 13.0649929509 * d);
        const E = kepler(M, e);
        const xv = a * (cos(E) - e);
        const yv = a * Math.sqrt(1 - e * e) * sin(E);
        const v = atan2(yv, xv);
        let r = Math.hypot(xv, yv);
        const xh = r * (cos(N) * cos(v + w) - sin(N) * sin(v + w) * cos(i));
        const yh = r * (sin(N) * cos(v + w) + cos(N) * sin(v + w) * cos(i));
        const zh = r * (sin(v + w) * sin(i));
        let lon = atan2(yh, xh);
        let lat = atan2(zh, Math.hypot(xh, yh));
        // Störungen
        const s = sonneEkliptik(d);
        const Ms = s.M, Mm = M;
        const Ls = norm(Ms + s.w), Lm = norm(Mm + w + N);
        const D = Lm - Ls, F = Lm - N;
        lon += -1.274 * sin(Mm - 2 * D) + 0.658 * sin(2 * D) - 0.186 * sin(Ms) - 0.059 * sin(2 * Mm - 2 * D)
            - 0.057 * sin(Mm - 2 * D + Ms) + 0.053 * sin(Mm + 2 * D) + 0.046 * sin(2 * D - Ms) + 0.041 * sin(Mm - Ms)
            - 0.035 * sin(D) - 0.031 * sin(Mm + Ms) - 0.015 * sin(2 * F - 2 * D) + 0.011 * sin(Mm - 4 * D);
        lat += -0.173 * sin(F - 2 * D) - 0.055 * sin(Mm - F - 2 * D) - 0.046 * sin(Mm + F - 2 * D) + 0.033 * sin(F + 2 * D) + 0.017 * sin(2 * Mm + F);
        r += -0.58 * cos(Mm - 2 * D) - 0.46 * cos(2 * D);
        const x = cos(lon) * cos(lat), y = sin(lon) * cos(lat), z = sin(lat);
        const aeq = ekliptikZuAequator(x, y, z, d);
        // Phase: Winkel Sonne–Mond in der Ekliptik (0 = Neumond, 180 = Vollmond)
        const elong = norm(lon - s.lon);
        const beleuchtet = (1 - cos(elong)) / 2;
        return { id: 'mond', ra: aeq.ra, dec: aeq.dec, lon: norm(lon), erdradien: r, parallaxe: asin(1 / r), elong, beleuchtet, hell: -12.7 };
    }

    function planet(id, ms) {
        const d = tageSeit2000(ms);
        const p = ELEMENTE[id](d);
        const M = norm(p.M);
        const E = kepler(M, p.e);
        const xv = p.a * (cos(E) - p.e);
        const yv = p.a * Math.sqrt(1 - p.e * p.e) * sin(E);
        const v = atan2(yv, xv);
        const r = Math.hypot(xv, yv);
        let xh = r * (cos(p.N) * cos(v + p.w) - sin(p.N) * sin(v + p.w) * cos(p.i));
        let yh = r * (sin(p.N) * cos(v + p.w) + cos(p.N) * sin(v + p.w) * cos(p.i));
        let zh = r * (sin(v + p.w) * sin(p.i));
        if (id === 'jupiter' || id === 'saturn') {
            const Mj = norm(ELEMENTE.jupiter(d).M), Ms = norm(ELEMENTE.saturn(d).M);
            let lon = atan2(yh, xh), lat = atan2(zh, Math.hypot(xh, yh));
            if (id === 'jupiter') {
                lon += -0.332 * sin(2 * Mj - 5 * Ms - 67.6) - 0.056 * sin(2 * Mj - 2 * Ms + 21) + 0.042 * sin(3 * Mj - 5 * Ms + 21)
                    - 0.036 * sin(Mj - 2 * Ms) + 0.022 * cos(Mj - Ms) + 0.023 * sin(2 * Mj - 3 * Ms + 52) - 0.016 * sin(Mj - 5 * Ms - 69);
            } else {
                lon += 0.812 * sin(2 * Mj - 5 * Ms - 67.6) - 0.229 * cos(2 * Mj - 4 * Ms - 2) + 0.119 * sin(Mj - 2 * Ms - 3)
                    + 0.046 * sin(2 * Mj - 6 * Ms - 69) + 0.014 * sin(Mj - 3 * Ms + 32);
                lat += -0.02 * cos(2 * Mj - 4 * Ms - 2) + 0.018 * sin(2 * Mj - 6 * Ms - 49);
            }
            xh = r * cos(lon) * cos(lat);
            yh = r * sin(lon) * cos(lat);
            zh = r * sin(lat);
        }
        const s = sonneEkliptik(d);
        const xg = xh + s.x, yg = yh + s.y, zg = zh;
        const aeq = ekliptikZuAequator(xg, yg, zg, d);
        const R = aeq.abstand;
        const fv = Math.acos(Math.max(-1, Math.min(1, (r * r + R * R - s.r * s.r) / (2 * r * R)))) / RAD;
        return { id, ra: aeq.ra, dec: aeq.dec, abstand: R, sonnenabstand: r, hell: HELLIGKEIT[id](r, R, fv) };
    }

    /** Äquatorial → Horizont (Höhe, Azimut) für Ort und Zeit */
    function horizont(ra, dec, ms, ort) {
        const lst = norm(sternzeitGreenwich(ms) + ort.lon);
        return horizontMitSternzeit(ra, dec, lst, ort.lat);
    }

    function horizontMitSternzeit(ra, dec, lst, lat) {
        const H = lst - ra;
        const sinAlt = sin(dec) * sin(lat) + cos(dec) * cos(lat) * cos(H);
        const alt = asin(sinAlt);
        const az = norm(atan2(-sin(H) * cos(dec), sin(dec) * cos(lat) - cos(dec) * sin(lat) * cos(H)));
        return { alt, az };
    }

    /** Lage eines Objekts (Funktion ms → {ra, dec}) am Ort; Mond mit Parallaxe */
    function lage(objekt, ms, ort) {
        const h = horizont(objekt.ra, objekt.dec, ms, ort);
        if (objekt.parallaxe) h.alt -= objekt.parallaxe * cos(h.alt);
        return h;
    }

    /**
     * Wann geht etwas auf/unter? Sucht in [von, bis] in Schritten von `schritt` Minuten.
     * position: ms → {ra, dec, parallaxe?}; hoehe: Grenzhöhe (Sonne −0,833, Sterne −0,567).
     * Ergibt { auf: ms|null, unter: ms|null, immer: bool, nie: bool }.
     */
    function aufUnter(position, ort, von, bis, hoehe = -0.567, schritt = 10) {
        const dt = schritt * 60_000;
        let vorher = lage(position(von), von, ort).alt - hoehe;
        const anfangOben = vorher > 0;
        let auf = null, unter = null, jemalsOben = anfangOben, jemalsUnten = !anfangOben;
        for (let t = von + dt; t <= bis + 1; t += dt) {
            const jetzt = lage(position(t), t, ort).alt - hoehe;
            if (jetzt > 0) jemalsOben = true; else jemalsUnten = true;
            if ((vorher <= 0) !== (jetzt <= 0)) {
                const zeit = t - dt + dt * (vorher / (vorher - jetzt));
                if (jetzt > 0 && auf === null) auf = zeit;
                if (jetzt <= 0 && unter === null) unter = zeit;
            }
            vorher = jetzt;
        }
        return { auf, unter, immer: !jemalsUnten, nie: !jemalsOben, anfangOben };
    }

    /** Nächster Sonnenunter- bzw. -aufgang nach `ab` (Suche bis 36 h). */
    function sonnenZeiten(ort, ab, hoehe = -0.833) {
        const r = aufUnter(sonne, ort, ab, ab + 36 * 3_600_000, hoehe, 6);
        return r;
    }

    const PHASEN = [
        [0, 'Neumond'], [22.5, 'Zunehmende Sichel'], [67.5, 'Erstes Viertel'], [112.5, 'Zunehmender Mond'],
        [157.5, 'Vollmond'], [202.5, 'Abnehmender Mond'], [247.5, 'Letztes Viertel'], [292.5, 'Abnehmende Sichel'], [337.5, 'Neumond']
    ];
    function mondPhaseName(elong) {
        let name = PHASEN[0][1];
        PHASEN.forEach(([ab, text]) => { if (elong >= ab) name = text; });
        return name;
    }

    /** Himmelsrichtung als Text (8 Richtungen, deutsch) */
    const RICHTUNGEN = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];
    const KURZ = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
    const richtung = az => RICHTUNGEN[Math.round(norm(az) / 45) % 8];
    const richtungKurz = az => KURZ[Math.round(norm(az) / 45) % 8];

    /** Einheitsvektor im Horizontsystem (x = Ost, y = Nord, z = oben) */
    const vektor = (alt, az) => [cos(alt) * sin(az), cos(alt) * cos(az), sin(alt)];

    window.Astronomie = {
        RAD, norm, sin, cos, asin, atan2,
        tageSeit2000, sternzeitGreenwich, sonne, mond, planet, horizont, horizontMitSternzeit, lage, aufUnter, sonnenZeiten,
        mondPhaseName, richtung, richtungKurz, vektor,
        PLANETEN: ['merkur', 'venus', 'mars', 'jupiter', 'saturn']
    };
})();
