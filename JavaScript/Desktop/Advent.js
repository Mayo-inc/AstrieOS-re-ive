/* Besonderer Advents-Monat – gemütliche Effekte vom 1. Advent bis zum 6. Januar. Unterbau: Saison.js
 *
 *  - Schnee:       fällt hinter den Fenstern, weicht der Maus aus und bleibt auf Fenstern und Leisten liegen.
 *                  Wer ein Fenster zieht oder schließt, schüttelt ihn ab.
 *  - Lichterkette: hängt am oberen Rand, funkelt, leuchtet bei der Maus heller und geht mit der Musik mit.
 *  - Adventskranz: unten rechts, nur am PC. An jedem Advent brennt eine Kerze mehr. Ein Klick pustet sie aus oder zündet sie an.
 *  - Kerzenschein: warmes, leicht flackerndes Licht vom unteren Rand.
 *
 * Testen: ?tag=2026-12-24 */
(() => {
    const { el, t, lesen, setzen } = Saison;
    const SCHNEE = 'adventSchnee';
    const MENGEN = { aus: 0, wenig: 70, normal: 150, viel: 300 };   // Flocken auf 1920 × 1080
    const NAMEN = { aus: 'Aus', wenig: 'Wenig', normal: 'Normal', viel: 'Viel' };
    const FARBEN = ['#ffd79a', '#ff6b5e', '#ffd79a', '#6fd39a', '#ffd79a', '#ffb347', '#ffd79a', '#8fb8ff'];
    const KASTEN = 6;           // Breite einer Schneesäule auf einer Kante (px)
    const HOCH = 13;            // so hoch wird der Schnee höchstens
    const LICHT_H = 92;         // Höhe der Lichterkette
    const TAG = 86_400_000;

    window.Advent = Saison.neu({
        name: 'Advent',
        schluessel: 'advent',
        teile: ['lichter', 'kranz', 'schein'],
        frage: { titel: 'Soll es gemütlich werden?', text: 'Mit Schnee, Lichterkette, Adventskranz und Kerzenschein. Du findest es auch unter Einstellungen → Desktop.' },
        MENGEN: Object.keys(MENGEN),

        // ------------------------------------------------------------------ Kalender

        /** null = gerade keine Adventszeit. kerzen: wie viele heute brennen, bis: Tage bis Heiligabend (danach negativ) */
        zeit(heute) {
            const jahr = heute.getMonth() === 0 ? heute.getFullYear() - 1 : heute.getFullYear();
            const heilig = new Date(jahr, 11, 24);
            // Der 4. Advent ist der letzte Sonntag bis einschließlich 24. Dezember
            const erster = new Date(jahr, 11, 24 - heilig.getDay() - 21);
            const start = Math.min(erster, new Date(jahr, 11, 1));
            if (heute < start || heute > new Date(jahr + 1, 0, 6)) return null;
            const tage = Math.round((heute - erster) / TAG);
            return { jahr, kerzen: tage < 0 ? 0 : Math.min(4, Math.floor(tage / 7) + 1), bis: Math.round((heilig - heute) / TAG), neujahr: heute.getMonth() === 0 };
        },

        // ------------------------------------------------------------------ Einstellungen

        menge() { const m = lesen(SCHNEE, 'normal'); return m in MENGEN ? m : 'normal'; },
        mengeSetzen(m) { if (m in MENGEN) { setzen(SCHNEE, m); this.anwenden(); } },

        _zeigen() {
            Object.getPrototypeOf(this)._zeigen.call(this);
            this.zeileZeigen('schnee', NAMEN[this.menge()]);
        },
        _binden() {
            Object.getPrototypeOf(this)._binden.call(this);
            this.zeileBinden('schnee', () => this.mengeSetzen(this.MENGEN[(this.MENGEN.indexOf(this.menge()) + 1) % this.MENGEN.length]));
        },

        // ------------------------------------------------------------------ Aufbau und Takt

        bauen() {
            this.schein = el('div', 'Advent-schein');
            this.schein.setAttribute('aria-hidden', 'true');
            this.ebene.append(this.schein);
            this.schneeBild = this.flaeche('Saison-voll');
            this.lichtBild = this.flaeche('Advent-lichter');
            this.flocken = [];
            this.kanten = new Map();
        },

        anpassen(zeit) {
            this.schein.hidden = !this.teil('schein');
            this.lichtBild.hidden = !this.teil('lichter');
            this.schneeBild.hidden = this.ruhig || this.menge() === 'aus';
            if (this.schneeBild.hidden) { this.flocken.length = 0; this.kanten.clear(); }
            this._kranzSetzen(zeit);
        },

        abbauen() {
            this.kranz = this.flammen = null;
            this.flocken = [];
            this.kanten.clear();
        },

        messen() {
            const { b, h } = this;
            this.g = this.stift(this.schneeBild, b, this.schneeBild.hidden ? 1 : h);
            this.lg = this.stift(this.lichtBild, b, LICHT_H);
            this._lichterBauen();
            this.soll = this.schneeBild.hidden ? 0 : Math.round(MENGEN[this.menge()] * Math.min(1.6, (b * h) / 2_073_600 + 0.12) * (this.wenig ? 0.5 : 1));
            while (this.flocken.length < this.soll) this.flocken.push(this._flocke({}, true));
            this.flocken.length = Math.min(this.flocken.length, this.soll);
            this._lichterMalen(performance.now());
        },

        bewegt() { return !(this.schneeBild.hidden && this.lichtBild.hidden && this.schein.hidden && !this.kranz); },

        bild(zeit, dt, gerade) {
            if (!this.schneeBild.hidden) {
                RenderKern.measure(() => this._kantenMessen());
                this._schnee(zeit, dt);
            }
            if (!gerade) return;
            if (!this.lichtBild.hidden) this._lichterMalen(zeit);
            this._flackern(zeit / 1000);
        },

        _flackern(sek) {
            if (!this.schein.hidden) this.schein.style.opacity = (0.86 + 0.1 * Math.sin(sek * 1.3) * Math.sin(sek * 2.9 + 1) + 0.04 * Math.sin(sek * 7.1)).toFixed(3);
            this.flammen?.forEach((flamme, i) => {
                const q = sek * (2.6 + i * 0.35) + i * 2;
                const zug = Math.sin(q) * 0.6 + Math.sin(q * 2.7) * 0.4;
                flamme.setAttribute('transform', `rotate(${(zug * 2.6).toFixed(2)}) scale(${(1 - zug * 0.05).toFixed(3)} ${(1 + zug * 0.08).toFixed(3)})`);
            });
        },

        // ------------------------------------------------------------------ Schnee

        _flocke(f, irgendwo) {
            const tiefe = Math.random();     // 0 = weit weg, 1 = nah
            f.tiefe = tiefe;
            f.r = 0.9 + tiefe * tiefe * 3.1;
            f.x = Math.random() * (this.b + 120) - 60;
            f.y = irgendwo ? Math.random() * this.h : -12 - Math.random() * 60;
            f.fall = 16 + tiefe * 42 + Math.random() * 10;
            f.phase = Math.random() * 6.28;
            f.pendel = 0.5 + Math.random() * 0.9;
            f.weite = 5 + Math.random() * 14;
            f.vx = f.vy = 0;
            f.stern = tiefe > 0.86;
            f.dreh = (Math.random() - 0.5) * 0.9;
            f.lose = false;
            return f;
        },

        /** Vorgemalte Flocken: weicher Punkt und sechsarmiger Stern. */
        _stempel() {
            if (this._bilder) return this._bilder;
            const malen = los => { const c = el('canvas'); c.width = c.height = 48; los(c.getContext('2d')); return c; };
            const punkt = malen(g => {
                const v = g.createRadialGradient(24, 24, 2, 24, 24, 24);
                v.addColorStop(0, 'rgb(255 255 255 / 1)');
                v.addColorStop(0.45, 'rgb(255 255 255 / .85)');
                v.addColorStop(1, 'rgb(225 236 255 / 0)');
                g.fillStyle = v;
                g.fillRect(0, 0, 48, 48);
            });
            const stern = malen(g => {
                g.translate(24, 24);
                g.strokeStyle = '#fff';
                g.lineWidth = 2.6;
                g.lineCap = 'round';
                for (let i = 0; i < 6; i++) {
                    g.rotate(Math.PI / 3);
                    g.beginPath();
                    g.moveTo(0, 0); g.lineTo(0, -20);
                    g.moveTo(0, -11); g.lineTo(-5, -16);
                    g.moveTo(0, -11); g.lineTo(5, -16);
                    g.stroke();
                }
            });
            return (this._bilder = { punkt, stern });
        },

        _schnee(zeit, dt) {
            const { g, s, b, h } = this;
            const sek = zeit / 1000;
            const { punkt, stern } = this._stempel();
            // Der Wind dreht langsam
            const wind = Math.sin(sek * 0.11) * 13 + Math.sin(sek * 0.037 + 2) * 10;
            const maus = this.maus;
            const stoss = maus && zeit - maus.zeit < 120 ? Math.min(1, Math.hypot(maus.vx, maus.vy) / 900) : 0;
            const bremse = Math.exp(-dt * 1.7);
            const kanten = [...this.kanten.values()];
            g.setTransform(s, 0, 0, s, 0, 0);
            g.clearRect(0, 0, b, h);
            const fl = this.flocken;
            for (let i = fl.length - 1; i >= 0; i--) {
                const f = fl[i];
                if (stoss) {
                    const dx = f.x - maus.x, dy = f.y - maus.y, weg = dx * dx + dy * dy;
                    if (weg < 19_600) {
                        const kraft = (1 - Math.sqrt(weg) / 140) * stoss * (0.4 + f.tiefe) * dt * 9;
                        f.vx += maus.vx * kraft * 0.35 + dx * kraft;
                        f.vy += maus.vy * kraft * 0.2 + dy * kraft;
                    }
                }
                f.vx *= bremse;
                f.vy = f.lose ? f.vy + 240 * dt : f.vy * bremse;
                const vorher = f.y;
                f.x += (wind * (0.35 + f.tiefe) + f.vx + Math.cos(sek * f.pendel + f.phase) * f.weite) * dt;
                f.y += (f.fall + f.vy) * dt;
                // Nur nahe Flocken bleiben liegen, die fernen fallen „weiter hinten“ vorbei
                if (!f.lose && f.tiefe > 0.45 && f.y > vorher) {
                    const k = kanten.find(q => vorher <= q.y && f.y >= q.y - 1 && f.x > q.x + 4 && f.x < q.x + q.w - 4);
                    if (k) { this._liegen(k, f); this._flocke(f); continue; }
                }
                if (f.y > h + 12 || f.y < -120) {
                    if (f.lose || fl.length > this.soll) { fl[i] = fl[fl.length - 1]; fl.pop(); continue; }
                    this._flocke(f);
                } else if (f.x < -70) f.x = b + 60;
                else if (f.x > b + 70) f.x = -60;

                g.globalAlpha = f.lose ? 0.9 : 0.32 + f.tiefe * 0.6;
                if (f.stern) {
                    const d = f.r * 3.2, w = sek * f.dreh + f.phase, c = Math.cos(w) * s, n = Math.sin(w) * s;
                    g.setTransform(c, n, -n, c, f.x * s, f.y * s);
                    g.drawImage(stern, -d / 2, -d / 2, d, d);
                    g.setTransform(s, 0, 0, s, 0, 0);
                } else {
                    const d = f.r * 2.7;
                    g.drawImage(punkt, f.x - d / 2, f.y - d / 2, d, d);
                }
            }
            g.globalAlpha = 1;
            for (const k of kanten) this._hauf(g, k);
        },

        _liegen(k, f) {
            const m = Math.floor((f.x - k.x) / k.w * k.hoch.length);
            for (let j = -4; j <= 4; j++) {
                const i = m + j;
                if (i < 0 || i >= k.hoch.length) continue;
                // Zu den Ecken hin liegt weniger
                const rand = Math.min(1, Math.min(i + 1, k.hoch.length - i) / 5);
                // Nie ganz eben: jede Stelle hat ihre eigene Höhe
                const huegel = 0.68 + 0.2 * Math.sin(i * 0.31 + k.w) + 0.12 * Math.sin(i * 0.83);
                k.hoch[i] = Math.min(HOCH * rand * huegel, k.hoch[i] + f.r * 0.42 * (1 - Math.abs(j) / 5));
            }
            k.voll = true;
        },

        _hauf(g, k) {
            if (!k.voll) return;
            const n = k.hoch.length, breit = k.w / n, unten = k.y + 2;
            g.beginPath();
            g.moveTo(k.x, unten);
            let px = k.x, py = unten;
            for (let i = 0; i < n; i++) {
                const x = k.x + (i + 0.5) * breit, y = k.y + 1 - k.hoch[i];
                g.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
                px = x; py = y;
            }
            g.quadraticCurveTo(px, py, k.x + k.w, unten);
            g.closePath();
            const v = g.createLinearGradient(0, k.y - HOCH, 0, unten);
            v.addColorStop(0, '#ffffff');
            v.addColorStop(1, '#cfdcf2');
            g.fillStyle = v;
            g.fill();
        },

        /** Was nicht mehr da ist, lässt seinen Schnee fallen. */
        kantenNeu(da) {
            if (this.schneeBild.hidden) return;
            for (const [node, k] of this.kanten) if (!da.includes(node)) { this._abschuetteln(k); this.kanten.delete(node); }
            for (const node of da) if (!this.kanten.has(node)) this.kanten.set(node, { x: 0, y: -99, w: 0, hoch: new Float32Array(0), voll: false, leiste: !node.matches('.Window-outline') });
        },

        _kantenMessen() {
            for (const [node, k] of this.kanten) {
                const r = node.getBoundingClientRect(), rund = 12;
                const x = r.left + rund, y = r.top, w = r.width - 2 * rund;
                if (w < 40 || y < 8) { k.y = -99; k.voll = false; k.hoch.fill(0); continue; }
                // Leisten ändern nur ihre Breite (Symbole wachsen beim Zeigen), Fenster werden wirklich bewegt
                if (!k.leiste && k.voll && Math.abs(x - k.x) + Math.abs(y - k.y) > 1.5) this._abschuetteln(k);
                const n = Math.max(6, Math.round(w / KASTEN));
                if (n !== k.hoch.length) {
                    const neu = new Float32Array(n), alt = k.hoch;
                    if (alt.length) for (let i = 0; i < n; i++) neu[i] = alt[Math.floor(i / n * alt.length)];
                    k.hoch = neu;
                }
                k.x = x; k.y = y; k.w = w;
            }
        },

        _abschuetteln(k) {
            if (!k.voll) return;
            k.voll = false;
            const breit = k.w / k.hoch.length;
            for (let i = 0; i < k.hoch.length; i += 2) {
                const dick = k.hoch[i];
                k.hoch[i] = 0;
                if (i + 1 < k.hoch.length) k.hoch[i + 1] = 0;
                if (dick < 0.8 || this.flocken.length > this.soll + 400) continue;
                const f = this._flocke({}, true);
                Object.assign(f, { x: k.x + i * breit, y: k.y - Math.random() * dick, r: 1.4 + Math.random() * Math.min(3, dick * 0.4), tiefe: 0.8, stern: false, lose: true, vx: (Math.random() - 0.5) * 70, vy: -Math.random() * 40 });
                this.flocken.push(f);
            }
        },

        // ------------------------------------------------------------------ Lichterkette

        _lichterBauen() {
            // Am Handy unter der Statuszeile und flacher, damit Uhr und Begrüßung frei bleiben
            this.lichtOben = this.touch ? 38 : 0;
            this.lichtBild.style.top = `${this.lichtOben}px`;
            const boegen = Math.max(2, Math.round(this.b / 250)), w = this.b / boegen;
            this.boegen = Array.from({ length: boegen }, (_, i) => ({ x: i * w, w, tief: (this.touch ? 10 : 30) + (i * 37 % (this.touch ? 6 : 17)) }));
            this.birnen = [];
            for (const bogen of this.boegen) {
                const n = Math.max(3, Math.round(w / 44));
                for (let i = 0; i < n; i++) {
                    const q = (i + 0.5) / n;
                    // Höhe auf der Kurve (quadratische Bézierkurve mit dem Griff in der Mitte)
                    this.birnen.push({ x: bogen.x + q * w, y: 2 + 2 * q * (1 - q) * bogen.tief * 2, farbe: this.birnen.length % FARBEN.length, phase: Math.random() * 6.28, tempo: 0.5 + Math.random() * 0.8, hell: 0.7, neig: (q - 0.5) * 0.5 });
                }
            }
        },

        _leuchten() {
            if (this._glut) return this._glut;
            this._glut = FARBEN.map(farbe => this.glut(farbe));
            return this._glut;
        },

        /** Bass der laufenden Musik, 0 bis 1. */
        _bass() {
            const mp = window.Mediaplayer, a = mp?.analyser;
            if (!a || !mp.audio || mp.audio.paused) return 0;
            const werte = this._toene?.length === a.frequencyBinCount ? this._toene : (this._toene = new Uint8Array(a.frequencyBinCount));
            a.getByteFrequencyData(werte);
            let summe = 0;
            for (let i = 4; i < 24; i++) summe += werte[i];
            const jetzt = summe / 20 / 255;
            // Nur was über dem Schnitt liegt, ist ein Schlag
            this._bassSchnitt = (this._bassSchnitt ?? jetzt) * 0.93 + jetzt * 0.07;
            return Math.max(0, Math.min(1, (jetzt - this._bassSchnitt) * 7));
        },

        _lichterMalen(zeit) {
            const { lg: g, s, b } = this;
            if (!g || this.lichtBild.hidden) return;
            const glut = this._leuchten(), sek = zeit / 1000, schlag = this.ruhig ? 0 : this._bass(), maus = this.maus;
            g.setTransform(s, 0, 0, s, 0, 0);
            g.clearRect(0, 0, b, LICHT_H);
            g.strokeStyle = 'rgb(20 34 26 / .9)';
            g.lineWidth = 2;
            g.beginPath();
            for (const q of this.boegen) { g.moveTo(q.x, 2); g.quadraticCurveTo(q.x + q.w / 2, 2 + q.tief * 2, q.x + q.w, 2); }
            g.stroke();
            this.birnen.forEach((l, i) => {
                let ziel = this.ruhig ? 0.8 : 0.5 + 0.35 * Math.sin(sek * l.tempo + l.phase) ** 2;
                if (schlag) ziel = Math.min(1.25, ziel * 0.75 + schlag * (i % 2 ? 0.95 : 0.6));
                if (maus && !this.ruhig) {
                    const weg = Math.hypot(maus.x - l.x, maus.y - this.lichtOben - l.y);
                    if (weg < 130) ziel = Math.max(ziel, 1.3 - weg / 220);
                }
                l.hell += (ziel - l.hell) * (ziel > l.hell ? 0.6 : 0.22);
                const gross = 34 + l.hell * 26;
                g.save();
                g.translate(l.x, l.y);
                g.rotate(l.neig);
                g.fillStyle = '#1c2f24';
                g.fillRect(-2.5, -1, 5, 6);
                g.globalAlpha = Math.min(1, l.hell * 0.8);
                g.drawImage(glut[l.farbe], -gross / 2, 12 - gross / 2, gross, gross);
                g.globalAlpha = Math.min(1, 0.55 + l.hell * 0.45);
                g.fillStyle = FARBEN[l.farbe];
                g.beginPath();
                g.ellipse(0, 12, 4.4, 7.2, 0, 0, 6.283);
                g.fill();
                g.globalAlpha = Math.min(0.9, l.hell * 0.75);
                g.fillStyle = '#fff8e8';
                g.beginPath();
                g.ellipse(0, 12.5, 2, 4, 0, 0, 6.283);
                g.fill();
                g.restore();
            });
        },

        // ------------------------------------------------------------------ Adventskranz

        _kranzSetzen(zeit) {
            if (!this.teil('kranz')) { this.kranz?.remove(); this.kranz = this.flammen = null; return; }
            if (!this.kranz) { this.kranz = this._kranzBauen(); this.flammen = [...this.kranz.querySelectorAll('.Advent-flamme')]; }
            this.kranz.querySelectorAll('.Advent-kerze').forEach((kerze, i) => {
                const darf = i < zeit.kerzen;
                kerze.classList.toggle('brennt', darf && !this.aus?.has(i));
                kerze.classList.toggle('darf', darf);
                kerze.setAttribute('aria-disabled', String(!darf));
                kerze.setAttribute('aria-pressed', String(kerze.classList.contains('brennt')));
                kerze.setAttribute('aria-label', t('Kerze {1}', i + 1));
            });
            const [titel, unter] = zeit.neujahr ? ['Frohes neues Jahr!', '']
                : zeit.bis < 0 ? ['Frohe Weihnachten!', '']
                : zeit.bis === 0 ? ['Heute ist Heiligabend', 'Frohe Weihnachten!']
                : [zeit.kerzen ? t('{1}. Advent', zeit.kerzen) : 'Bald ist Advent', zeit.bis === 1 ? 'Morgen ist Heiligabend' : t('Noch {1} Tage bis Heiligabend', zeit.bis)];
            this.beschriften(this.kranz, t(titel), unter ? t(unter) : '');
        },

        _kranzBauen() {
            // Feste Zufallszahlen: Der Kranz sieht immer gleich aus
            let saat = 7;
            const zufall = () => (saat = saat * 16807 % 2147483647) / 2147483647;
            const GRUEN = ['#1d4a30', '#27603d', '#2f7549', '#3f8a58', '#173c28'];
            const punkt = (w, r = 1) => [110 + Math.cos(w) * 80 * r, 138 + Math.sin(w) * 27 * r];
            const nadeln = (von, bis, menge) => Array.from({ length: menge }, () => {
                const w = von + zufall() * (bis - von), [x, y] = punkt(w, 0.84 + zufall() * 0.3);
                const r = w + (zufall() - 0.5) * 2.6, l = 9 + zufall() * 9;
                return `<path d="M${x.toFixed(1)} ${(y + 4 - zufall() * 11).toFixed(1)}l${(Math.cos(r) * l).toFixed(1)} ${(Math.sin(r) * l * 0.55 - 2).toFixed(1)}" stroke="${GRUEN[Math.floor(zufall() * 5)]}"/>`;
            }).join('');
            const beeren = liste => liste.map(([w, r]) => { const [x, y] = punkt(w, r); return `<circle cx="${x.toFixed(1)}" cy="${(y - 4).toFixed(1)}" r="4" fill="#c8323c"/><circle cx="${(x - 1.3).toFixed(1)}" cy="${(y - 5.4).toFixed(1)}" r="1.2" fill="#ffc9c9"/>`; }).join('');
            const kerze = (nr, x, y) => `<g class="Advent-kerze" data-nr="${nr}" role="button" tabindex="0" transform="translate(${x} ${y})">
                <circle class="Advent-hof" cx="0" cy="-58" r="34" fill="url(#Advent-hof)"/>
                <rect x="-10" y="-44" width="20" height="46" rx="3" fill="url(#Advent-wachs)"/>
                <ellipse cx="0" cy="-44" rx="10" ry="3.4" fill="#d8525a"/><ellipse class="Advent-schmelze" cx="0" cy="-44" rx="7" ry="2.2" fill="#ffc27d"/>
                <path d="M0 -44v-6" stroke="#2a1a16" stroke-width="1.6" stroke-linecap="round"/>
                <g transform="translate(0 -48)"><g class="Advent-flamme"><path d="M0 -20C5 -12 6.5 -7 6.5 -4A6.5 6.5 0 0 1 -6.5 -4C-6.5 -7 -4 -12 0 -20Z" fill="#ffb03b"/><path d="M0 -12C2.5 -8 3.6 -5 3.6 -3A3.6 3.6 0 0 1 -3.6 -3C-3.6 -5 -2 -8 0 -12Z" fill="#fff4c8"/></g></g>
                <path class="Advent-rauch" d="M0 -52c-5 -7 5 -11 0 -18s4 -10 1 -16" fill="none" stroke="#d9d9e2" stroke-width="2" stroke-linecap="round"/>
                <rect x="-15" y="-76" width="30" height="80" fill="transparent"/></g>`;
            this.aus = new Set();
            return this.figur('Advent-kranz', `<svg viewBox="0 0 220 184" role="group" aria-label="${t('Adventskranz')}"><defs>
                <radialGradient id="Advent-hof"><stop offset="0" stop-color="#ffc46b" stop-opacity=".75"/><stop offset=".4" stop-color="#ff9d3c" stop-opacity=".25"/><stop offset="1" stop-color="#ff9d3c" stop-opacity="0"/></radialGradient>
                <linearGradient id="Advent-wachs"><stop offset="0" stop-color="#8e1f2b"/><stop offset=".4" stop-color="#c9353f"/><stop offset="1" stop-color="#7c1a26"/></linearGradient></defs>
                <ellipse cx="110" cy="152" rx="96" ry="24" fill="#000" opacity=".28"/>
                <ellipse cx="110" cy="140" rx="80" ry="27" fill="none" stroke="#143322" stroke-width="22"/>
                <g fill="none" stroke-width="2.4" stroke-linecap="round">${nadeln(Math.PI, Math.PI * 2, 190)}</g>${beeren([[3.5, 1], [4.4, 1.05], [5.1, 0.98], [5.95, 1.02]])}
                ${kerze(0, 62, 124)}${kerze(1, 158, 124)}
                <g fill="none" stroke-width="2.4" stroke-linecap="round">${nadeln(0, Math.PI, 240)}</g>
                ${kerze(2, 78, 156)}${kerze(3, 142, 156)}
                <g fill="none" stroke-width="2.4" stroke-linecap="round">${nadeln(0.75, 2.4, 70)}</g>${beeren([[0.25, 1], [0.95, 1.1], [1.5, 1.08], [1.66, 1.14], [2.2, 1.1], [2.9, 1]])}
                </svg>`, '.Advent-kerze.darf', kerze => {
                const nr = Number(kerze.dataset.nr), an = !kerze.classList.contains('brennt');
                an ? this.aus.delete(nr) : this.aus.add(nr);
                kerze.classList.toggle('brennt', an);
                kerze.setAttribute('aria-pressed', String(an));
                kerze.classList.toggle('raucht', !an);
                this.ton();
            });
        }
    });
})();
