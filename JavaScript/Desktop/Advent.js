/* Besonderer Advents-Monat – gemütliche Effekte vom 1. Advent bis zum 6. Januar, freiwillig (Standard: aus).
 *
 *  - Schnee:       fällt hinter den Fenstern, weicht der Maus aus und bleibt auf Fenstern und Leisten liegen.
 *                  Wer ein Fenster zieht oder schließt, schüttelt ihn ab.
 *  - Lichterkette: hängt am oberen Rand, funkelt, leuchtet bei der Maus heller und geht mit der Musik mit.
 *  - Adventskranz: unten rechts, nur am PC. An jedem Advent brennt eine Kerze mehr. Ein Klick pustet sie aus oder zündet sie an.
 *  - Kerzenschein: warmes, leicht flackerndes Licht vom unteren Rand.
 *
 * Einstellungen → Desktop → „Besonderer Advents-Monat“. Einmal pro Jahr fragt eine Meldung, ob man es einschalten möchte.
 * Alles liegt in `.Advent` (ui/Ui_css/Advent.css) hinter den Fenstern und gehört für Ui_ruhe.js zum Bild.
 * Takt: RenderKern-Aufgabe „advent“. Pause, wenn der Tab versteckt ist oder etwas den ganzen Bildschirm verdeckt.
 * „Ruhig“ (Animationen) oder weniger Bewegung im System: kein Schneefall, Lichter und Kerzen stehen still.
 * Testen an einem anderen Tag: ?advent=2026-12-24 */
(() => {
    const AN = 'advent', TEILE = 'adventTeile', SCHNEE = 'adventSchnee', GEFRAGT = 'adventGefragt';
    const MENGEN = { aus: 0, wenig: 70, normal: 150, viel: 300 };   // Flocken auf 1920 × 1080
    const NAMEN = { aus: 'Aus', wenig: 'Wenig', normal: 'Normal', viel: 'Viel' };
    const FARBEN = ['#ffd79a', '#ff6b5e', '#ffd79a', '#6fd39a', '#ffd79a', '#ffb347', '#ffd79a', '#8fb8ff'];
    const KASTEN = 6;           // Breite einer Schneesäule auf einer Kante (px)
    const HOCH = 13;            // so hoch wird der Schnee höchstens
    const LICHT_H = 92;         // Höhe der Lichterkette
    const TAG = 86_400_000;

    const el = (tag, klasse, text) => {
        const n = document.createElement(tag);
        if (klasse) n.className = klasse;
        if (text) n.textContent = text;
        return n;
    };
    const t = (text, ...werte) => (window.Sprache?.t ? Sprache.t(text, ...werte) : text.replace(/\{(\d)\}/g, (_, i) => werte[i - 1]));
    const lesen = (name, sonst) => window.Nutzerspeicher?.getSetting?.(name, sonst) ?? sonst;
    const setzen = (name, wert) => window.Nutzerspeicher?.setSetting?.(name, wert);

    const Advent = {
        MENGEN: Object.keys(MENGEN),

        // ------------------------------------------------------------------ Kalender

        heute() {
            const test = /^(\d{4})-(\d\d)-(\d\d)$/.exec(new URLSearchParams(location.search).get('advent') || '');
            const d = test ? new Date(+test[1], +test[2] - 1, +test[3]) : new Date();
            return new Date(d.getFullYear(), d.getMonth(), d.getDate());
        },

        /** null = gerade keine Adventszeit. kerzen: wie viele heute brennen, bis: Tage bis Heiligabend (danach negativ) */
        zeit(heute = this.heute()) {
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

        an() { return lesen(AN, false) === true; },
        teil(name) { return lesen(TEILE, {})?.[name] !== false; },
        menge() { const m = lesen(SCHNEE, 'normal'); return m in MENGEN ? m : 'normal'; },

        anSetzen(an) {
            setzen(AN, Boolean(an));
            if (an) setzen(GEFRAGT, this.zeit()?.jahr ?? 0);
            this.anwenden();
        },
        teilSetzen(name, an) { setzen(TEILE, { ...lesen(TEILE, {}), [name]: Boolean(an) }); this.anwenden(); },
        mengeSetzen(m) { if (m in MENGEN) { setzen(SCHNEE, m); this.anwenden(); } },

        _zeigen() {
            const an = this.an();
            const text = (id, wert) => {
                const span = document.getElementById(id);
                if (!span) return;
                if (span.textContent !== wert) span.textContent = wert;
                const zeile = span.closest('.Placeholder-btn');
                if (id !== 'Advent-an') zeile.hidden = !an;
                if (id !== 'Advent-schnee') zeile.setAttribute('aria-pressed', String(wert === 'an'));
            };
            text('Advent-an', an ? 'an' : 'aus');
            text('Advent-schnee', NAMEN[this.menge()]);
            for (const name of ['lichter', 'kranz', 'schein']) text(`Advent-${name}`, this.teil(name) ? 'an' : 'aus');
        },

        _binden() {
            const knopf = (id, los) => {
                const k = document.getElementById(id)?.closest('.Placeholder-btn');
                if (!k || k.dataset.adventBinden) return;
                k.dataset.adventBinden = '1';
                k.addEventListener('click', () => {
                    los();
                    try { window.Sound?.play?.('default-select'); } catch { /* nur Beiwerk */ }
                });
            };
            knopf('Advent-an', () => this.anSetzen(!this.an()));
            knopf('Advent-schnee', () => this.mengeSetzen(this.MENGEN[(this.MENGEN.indexOf(this.menge()) + 1) % this.MENGEN.length]));
            for (const name of ['lichter', 'kranz', 'schein']) knopf(`Advent-${name}`, () => this.teilSetzen(name, !this.teil(name)));
            this._zeigen();
        },

        // ------------------------------------------------------------------ Auf- und abbauen

        anwenden() {
            this._zeigen();
            const zeit = this.zeit();
            if (!this.an() || !zeit) return this._abbauen();
            const ruhig = Boolean(window.Animationen?.ruhig?.());
            if (!this.ebene) {
                this.ebene = el('div', 'Advent');
                this.schein = el('div', 'Advent-schein');
                this.schneeBild = el('canvas', 'Advent-schnee');
                this.lichtBild = el('canvas', 'Advent-lichter');
                for (const n of [this.schein, this.schneeBild, this.lichtBild]) n.setAttribute('aria-hidden', 'true');
                this.ebene.append(this.schein, this.schneeBild, this.lichtBild);
                document.body.append(this.ebene);
                this.flocken = [];
                this.kanten = new Map();
                this._uhr = window.setInterval(() => this._nachsehen(), 1000);
            }
            this.ebene.classList.toggle('ist-ruhig', ruhig);
            this.ruhig = ruhig;
            this.schein.hidden = !this.teil('schein');
            this.lichtBild.hidden = !this.teil('lichter');
            this.schneeBild.hidden = ruhig || this.menge() === 'aus';
            if (this.schneeBild.hidden) { this.flocken.length = 0; this.kanten.clear(); }
            this._kranzSetzen(zeit);
            this._tag = this.heute().getTime();
            this._messen();
            this._los();
        },

        _abbauen() {
            if (!this.ebene) return;
            window.RenderKern?.stop('advent');
            window.clearInterval(this._uhr);
            this.ebene.remove();
            this.ebene = this.kranz = this.flammen = null;
            this.flocken = [];
            this.kanten.clear();
        },

        _messen() {
            if (!this.ebene) return;
            const b = this.b = window.innerWidth, h = this.h = window.innerHeight;
            const wenig = document.documentElement.classList.contains('quality-leistung');
            this.sparsam = document.documentElement.classList.contains('quality-ausgewogen');
            const s = this.s = wenig ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
            const bild = (c, hoehe) => {
                const pb = Math.round(b * s), ph = Math.round(hoehe * s);
                if (c.width !== pb || c.height !== ph) { c.width = pb; c.height = ph; }
                return c.getContext('2d');
            };
            this.g = bild(this.schneeBild, this.schneeBild.hidden ? 1 : h);
            this.lg = bild(this.lichtBild, LICHT_H);
            this._lichterBauen();
            const menge = this.schneeBild.hidden ? 0 : Math.round(MENGEN[this.menge()] * Math.min(1.6, (b * h) / 2_073_600 + 0.12) * (wenig ? 0.5 : 1));
            this.soll = menge;
            while (this.flocken.length < menge) this.flocken.push(this._flocke({}, true));
            this.flocken.length = Math.min(this.flocken.length, Math.max(menge, 0));
            this._lichterMalen(performance.now());
        },

        // ------------------------------------------------------------------ Takt

        _los() {
            if (!this.ebene || this._verdeckt()) return;
            // Stehen alle Teile still, reicht das eine Bild aus _messen()
            if (this.ruhig || (this.schneeBild.hidden && this.lichtBild.hidden && this.schein.hidden && !this.kranz)) { window.RenderKern?.stop('advent'); return; }
            if (window.RenderKern && !RenderKern.isActive('advent')) RenderKern.run('advent', zeit => this._bild(zeit), { priority: 70 });
        },

        /** Liegt etwas über dem ganzen Bildschirm? Dann lohnt sich das Malen nicht. */
        _verdeckt() {
            const html = document.documentElement;
            if (document.fullscreenElement || html.classList.contains('touch-app-offen')) return true;
            return [...document.querySelectorAll('.Window-content.maximized.Open:not(.minimized)')].length > 0 && !window.UiRuhe?.ruht;
        },

        _nachsehen() {
            if (this.heute().getTime() !== this._tag) return this.anwenden();
            this._kantenSuchen();
            if (this._verdeckt()) window.RenderKern?.stop('advent');
            else this._los();
        },

        /** Schnee 30-mal, Lichter und Flammen 15-mal pro Sekunde, immer im selben Bild: Jede Änderung hinter einem
         *  Fenster lässt den Browser dessen Unschärfe neu rechnen. Mit CSS-Animationen wäre das jedes Bild.
         *  In „Ausgewogen“ mit offenen Fenstern reichen 20. */
        _bild(zeit) {
            if (!this.ebene) return false;
            const weit = zeit - (this._bildZeit || 0);
            if (weit < (this.sparsam && this.fenster ? 48 : 30)) return true;
            this._bildZeit = zeit;
            this._gerade = !this._gerade;
            if (!this.schneeBild.hidden) {
                RenderKern.measure(() => this._kantenMessen());
                this._schnee(zeit, Math.min(0.05, weit / 1000));
            }
            if (this._gerade) {
                if (!this.lichtBild.hidden) this._lichterMalen(zeit);
                this._flackern(zeit / 1000);
            }
            return true;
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

        /** Alles, worauf Schnee liegen bleibt. Was weg ist, lässt ihn fallen. */
        _kantenSuchen() {
            if (!this.ebene || this.schneeBild.hidden) return;
            const html = document.documentElement.classList;
            const da = window.UiRuhe?.ruht || html.contains('touch') || html.contains('tv-modus') ? [] :
                [...document.querySelectorAll('.Window-outline.Open:not(.minimized, .maximized), .Taskbar-content, .Topbar-content, .Orbit-leiste:not([hidden])')].filter(n => n.getClientRects().length);
            this.fenster = da.some(node => node.matches('.Window-outline'));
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
            const touch = document.documentElement.classList.contains('touch');
            this.lichtOben = touch ? 38 : 0;
            this.lichtBild.style.top = `${this.lichtOben}px`;
            const boegen = Math.max(2, Math.round(this.b / 250)), w = this.b / boegen;
            this.boegen = Array.from({ length: boegen }, (_, i) => ({ x: i * w, w, tief: (touch ? 10 : 30) + (i * 37 % (touch ? 6 : 17)) }));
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
            this._glut = FARBEN.map(farbe => {
                const c = el('canvas');
                c.width = c.height = 64;
                const g = c.getContext('2d'), v = g.createRadialGradient(32, 32, 1, 32, 32, 32);
                v.addColorStop(0, farbe);
                v.addColorStop(0.25, `${farbe}88`);
                v.addColorStop(1, `${farbe}00`);
                g.fillStyle = v;
                g.fillRect(0, 0, 64, 64);
                return c;
            });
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
            if (!this.kranz) { this.kranz = this._kranzBauen(); this.ebene.append(this.kranz); this.flammen = [...this.kranz.querySelectorAll('.Advent-flamme')]; }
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
            this.kranz.querySelector('b').textContent = t(titel);
            this.kranz.querySelector('small').textContent = unter ? t(unter) : '';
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
            const huelle = el('div', 'Advent-kranz');
            huelle.innerHTML = `<svg viewBox="0 0 220 184" role="group"><defs>
                <radialGradient id="Advent-hof"><stop offset="0" stop-color="#ffc46b" stop-opacity=".75"/><stop offset=".4" stop-color="#ff9d3c" stop-opacity=".25"/><stop offset="1" stop-color="#ff9d3c" stop-opacity="0"/></radialGradient>
                <linearGradient id="Advent-wachs"><stop offset="0" stop-color="#8e1f2b"/><stop offset=".4" stop-color="#c9353f"/><stop offset="1" stop-color="#7c1a26"/></linearGradient></defs>
                <ellipse cx="110" cy="152" rx="96" ry="24" fill="#000" opacity=".28"/>
                <ellipse cx="110" cy="140" rx="80" ry="27" fill="none" stroke="#143322" stroke-width="22"/>
                <g fill="none" stroke-width="2.4" stroke-linecap="round">${nadeln(Math.PI, Math.PI * 2, 190)}</g>${beeren([[3.5, 1], [4.4, 1.05], [5.1, 0.98], [5.95, 1.02]])}
                ${kerze(0, 62, 124)}${kerze(1, 158, 124)}
                <g fill="none" stroke-width="2.4" stroke-linecap="round">${nadeln(0, Math.PI, 240)}</g>
                ${kerze(2, 78, 156)}${kerze(3, 142, 156)}
                <g fill="none" stroke-width="2.4" stroke-linecap="round">${nadeln(0.75, 2.4, 70)}</g>${beeren([[0.25, 1], [0.95, 1.1], [1.5, 1.08], [1.66, 1.14], [2.2, 1.1], [2.9, 1]])}
                </svg><p><b></b><small></small></p>`;
            huelle.querySelector('svg').setAttribute('aria-label', 'Adventskranz');
            this.aus = new Set();
            const los = event => {
                const kerze = event.target.closest?.('.Advent-kerze');
                if (!kerze || (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ')) return;
                event.preventDefault();
                if (!kerze.classList.contains('darf')) return;
                const nr = Number(kerze.dataset.nr), an = !kerze.classList.contains('brennt');
                an ? this.aus.delete(nr) : this.aus.add(nr);
                kerze.classList.toggle('brennt', an);
                kerze.setAttribute('aria-pressed', String(an));
                kerze.classList.toggle('raucht', !an);
                try { window.Sound?.play?.('default-select'); } catch { /* nur Beiwerk */ }
            };
            huelle.addEventListener('click', los);
            huelle.addEventListener('keydown', los);
            return huelle;
        },

        // ------------------------------------------------------------------ Einmal pro Jahr fragen

        _fragen() {
            const zeit = this.zeit();
            if (!zeit || this.an() || lesen(GEFRAGT, 0) === zeit.jahr || !window.Benachrichtigungen) return;
            const gretter = document.querySelector('.Gretter-ui:not(.fertig)');
            if (document.hidden || (gretter?.getClientRects().length && getComputedStyle(gretter).visibility !== 'hidden')) { window.setTimeout(() => this._fragen(), 5000); return; }
            setzen(GEFRAGT, zeit.jahr);
            Benachrichtigungen.zeigen({
                titel: 'Soll es gemütlich werden?',
                text: 'Mit Schnee, Lichterkette, Adventskranz und Kerzenschein. Du findest es auch unter Einstellungen → Desktop.',
                dauer: 14_000,
                aktionen: [{ text: 'Einschalten', primaer: true, run: () => this.anSetzen(true) }]
            });
        },

        init() {
            document.addEventListener('settings-template-ready', () => this._binden());
            window.addEventListener('pointermove', event => {
                if (!this.ebene) return;
                const zeit = performance.now(), alt = this.maus, dt = alt ? Math.max(8, zeit - alt.zeit) / 1000 : 1;
                this.maus = { x: event.clientX, y: event.clientY, vx: alt ? (event.clientX - alt.x) / dt : 0, vy: alt ? (event.clientY - alt.y) / dt : 0, zeit };
            }, { passive: true });
            document.documentElement.addEventListener('pointerleave', () => { this.maus = null; });
            let uhr = 0;
            const spaeter = () => { window.clearTimeout(uhr); uhr = window.setTimeout(() => this._messen(), 150); };
            ['resize', 'astrie-quality-change', 'astrie-orbit', 'astrie-touch', 'astrie-tv-modus'].forEach(typ => window.addEventListener(typ, spaeter));
            ['astrie-animationen', 'astrie-account-changed', 'storage'].forEach(typ => window.addEventListener(typ, () => this.anwenden()));
            window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => this.anwenden());
            window.addEventListener('astrie-ui-ruhe', () => this._kantenSuchen());
            this._binden();
            const start = () => { this.anwenden(); window.setTimeout(() => this._fragen(), 6000); };
            window.RenderKern?.nachStart ? RenderKern.nachStart(start) : start();
        }
    };

    window.Advent = Advent;
    Advent.init();
})();
