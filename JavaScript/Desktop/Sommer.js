/* Besonderer Sommer – warm und leicht, vom 1. Juni bis zum 31. August. Unterbau: Saison.js
 *
 *  - Sonnenstrahlen:  warmes Licht aus der Ecke oben rechts, am Tag.
 *  - Schmetterlinge:  am Tag. Sie setzen sich auf Fenster und Leisten und fliegen auf, wenn die Maus kommt oder sich das Fenster bewegt.
 *  - Glühwürmchen:    abends ab 21 Uhr. Sie kommen neugierig zur Maus.
 *  - Pusteblumen:     Samen treiben vorbei, die Maus pustet sie weg.
 *  - Sonnenblume:     unten rechts, nur am PC. Sie dreht sich zur Maus und schläft nachts. Ein Klick ruft die Schmetterlinge.
 *
 * Testen: ?tag=2026-07-10 oder abends ?tag=2026-07-10T22 */
(() => {
    const { el, t } = Saison;
    const zufall = (von, bis) => von + Math.random() * (bis - von);
    const FLUEGEL = [['#ff9d2e', '#5a2a0c'], ['#6fb7ff', '#1c3a6b'], ['#ffd84d', '#7a5a10'], ['#ff8fb8', '#7a2348'], ['#f4f1e6', '#5c5a52']];

    window.Sommer = Saison.neu({
        name: 'Sommer',
        schluessel: 'sommer',
        teile: ['strahlen', 'falter', 'gluehwurm', 'pusteblume', 'blume'],
        frage: { titel: 'Lust auf Sommer?', text: 'Mit Sonnenstrahlen, Schmetterlingen, Glühwürmchen und einer Sonnenblume. Du findest es auch unter Einstellungen → Desktop.' },

        zeit(heute) {
            const jahr = heute.getFullYear(), ende = new Date(jahr, 7, 31);
            if (heute < new Date(jahr, 5, 1) || heute > ende) return null;
            return { jahr, rest: Math.round((ende - heute) / 86_400_000), laengster: heute.getMonth() === 5 && heute.getDate() === 21 };
        },
        istNacht() { const stunde = this.jetzt().getHours(); return stunde >= 21 || stunde < 5; },
        abschnitt() { return `${this.heute().getTime()}-${this.istNacht()}`; },

        // ------------------------------------------------------------------ Aufbau

        bauen() {
            this.strahlBild = this.flaeche('Sommer-strahlen');
            this.tierBild = this.flaeche('Saison-voll');
            this.falter = [];
            this.wuermer = [];
            this.samen = [];
        },

        anpassen(zeit) {
            this.nacht = this.istNacht();
            this.strahlBild.hidden = this.nacht || !this.teil('strahlen');
            this.tierBild.hidden = this.ruhig || !(this.teil('pusteblume') || this.teil(this.nacht ? 'gluehwurm' : 'falter'));
            if (!this.teil('blume')) { this.blume?.remove(); this.blume = null; return; }
            this.blume ||= this._blumeBauen();
            this.blume.classList.toggle('schlaeft', this.nacht);
            this.beschriften(this.blume, t(this.nacht ? 'Schöne Sommernacht!' : 'Schönen Sommer!'),
                zeit.laengster ? t('Heute ist der längste Tag') : zeit.rest > 1 ? t('Noch {1} Tage Sommer', zeit.rest) : t(zeit.rest === 1 ? 'Morgen ist der letzte Sommertag' : 'Heute ist der letzte Sommertag'));
        },

        abbauen() { this.blume = null; this.falter = []; this.wuermer = []; this.samen = []; },

        messen() {
            const { b, h } = this;
            this.g = this.stift(this.tierBild, b, this.tierBild.hidden ? 1 : h);
            const fuellen = (liste, menge, neu) => {
                while (liste.length < menge) liste.push(neu(liste.length));
                liste.length = Math.min(liste.length, menge);
            };
            const klein = this.wenig || this.touch;
            fuellen(this.falter, !this.nacht && this.teil('falter') ? (klein ? 3 : 5) : 0, i => ({ x: Math.random() * b, y: Math.random() * h * 0.7, vx: 0, vy: 0, zx: b / 2, zy: h / 2, farbe: FLUEGEL[i % FLUEGEL.length], gross: zufall(12, 18), phase: Math.random() * 6.28, platz: null, sitzt: 0, wann: zufall(3, 12) }));
            fuellen(this.wuermer, this.nacht && this.teil('gluehwurm') ? (klein ? 16 : 34) : 0, () => ({ x: Math.random() * b, y: h * zufall(0.25, 1), w: Math.random() * 6.28, tempo: zufall(10, 26), phase: Math.random() * 6.28, takt: zufall(0.7, 1.5), gross: zufall(0.7, 1.3) }));
            fuellen(this.samen, this.teil('pusteblume') ? (klein ? 7 : 14) : 0, () => ({ x: Math.random() * b, y: Math.random() * h, vx: 0, vy: 0, gross: zufall(13, 27), phase: Math.random() * 6.28, steig: zufall(-7, 9) }));
            this._strahlenMalen();
        },

        bewegt() { return !this.tierBild.hidden || !this.strahlBild.hidden || Boolean(this.blume); },

        bild(zeit, dt, gerade) {
            const sek = zeit / 1000;
            if (!this.tierBild.hidden) {
                const { g, s, b, h } = this;
                g.setTransform(s, 0, 0, s, 0, 0);
                g.clearRect(0, 0, b, h);
                this._samen(sek, dt);
                if (this.nacht) this._wuermer(sek, dt); else this._falter(sek, dt);
            }
            if (!gerade) return;
            if (!this.strahlBild.hidden) this.strahlBild.style.opacity = (0.82 + 0.14 * Math.sin(sek * 0.35) + 0.04 * Math.sin(sek * 0.9)).toFixed(3);
            if (this.blume) this._blumeSetzen(sek, dt * 2);
        },

        // ------------------------------------------------------------------ Sonne

        /** Einmal gemalt, danach atmet nur die Deckkraft. */
        _strahlenMalen() {
            if (this.strahlBild.hidden) return;
            const { b, h } = this, g = this.stift(this.strahlBild, b, h, 0.25), x = b * 0.94, y = -h * 0.06, weit = Math.hypot(b, h) * 0.95;
            g.setTransform(0.25, 0, 0, 0.25, 0, 0);
            g.clearRect(0, 0, b, h);
            const schein = g.createRadialGradient(x, y, 10, x, y, weit * 0.6);
            schein.addColorStop(0, 'rgb(255 236 170 / .62)');
            schein.addColorStop(0.3, 'rgb(255 214 120 / .2)');
            schein.addColorStop(1, 'rgb(255 200 90 / 0)');
            g.fillStyle = schein;
            g.fillRect(0, 0, b, h);
            const v = g.createRadialGradient(x, y, 60, x, y, weit);
            v.addColorStop(0, 'rgb(255 240 190 / .3)');
            v.addColorStop(1, 'rgb(255 230 160 / 0)');
            g.fillStyle = v;
            [[1.72, 0.05], [1.9, 0.09], [2.1, 0.045], [2.27, 0.11], [2.5, 0.06], [2.68, 0.1], [2.9, 0.05]].forEach(([w, d]) => {
                // Drei Breiten übereinander machen weiche Ränder
                for (const f of [1, 0.66, 0.33]) {
                    g.beginPath();
                    g.moveTo(x, y);
                    g.lineTo(x + Math.cos(w - d * f) * weit, y + Math.sin(w - d * f) * weit);
                    g.lineTo(x + Math.cos(w + d * f) * weit, y + Math.sin(w + d * f) * weit);
                    g.globalAlpha = 0.42;
                    g.fill();
                }
            });
            g.globalAlpha = 1;
        },

        // ------------------------------------------------------------------ Schmetterlinge

        _falter(sek, dt) {
            const { g, b, h } = this;
            this.falter.forEach((f, i) => {
                const scheu = this.mausAbstand(f.x, f.y) < 95;
                if (f.platz?.node) RenderKern.measure(() => f.platz?.node && this.platzMessen(f.platz));
                if (f.platz && (scheu || f.platz.bewegt)) {
                    // Auf und weg
                    if (f.sitzt) f.vy = -150;
                    Object.assign(f, { platz: null, sitzt: 0, wann: zufall(5, 14), zx: zufall(0.1, 0.9) * b, zy: zufall(0.1, 0.5) * h });
                }
                if (f.sitzt) {
                    f.sitzt -= dt;
                    f.x = f.platz.x;
                    if (f.sitzt <= 0) Object.assign(f, { platz: null, sitzt: 0, vy: -90, wann: zufall(8, 22), zx: zufall(0.08, 0.92) * b, zy: zufall(0.1, 0.6) * h });
                } else {
                    f.wann -= dt;
                    if (!f.platz && f.wann <= 0) { f.platz = this.platz(40, 30); f.wann = zufall(6, 14); }
                    if (f.platz) { f.zx = f.platz.x; f.zy = f.platz.y - f.gross * 0.55; }
                    const dx = f.zx - f.x, dy = f.zy - f.y, weg = Math.hypot(dx, dy) || 1;
                    if (f.platz && weg < 9) Object.assign(f, { sitzt: zufall(5, 13), x: f.zx, y: f.zy, vx: 0, vy: 0 });
                    else if (!f.platz && weg < 60) { f.zx = zufall(0.06, 0.94) * b; f.zy = zufall(0.08, 0.7) * h; }
                    const tempo = f.platz ? Math.min(95, 24 + weg) : 85, unruhe = f.platz && weg < 90 ? 0.25 : 1;
                    f.vx += (dx / weg * tempo + Math.sin(sek * 2.1 + f.phase) * 55 * unruhe - f.vx) * dt * 3;
                    f.vy += (dy / weg * tempo + Math.sin(sek * 3.7 + f.phase * 2) * 75 * unruhe - f.vy) * dt * 3;
                    if (!f.sitzt) { f.x += f.vx * dt; f.y += f.vy * dt; }
                }
                const auf = f.sitzt ? 0.22 + 0.68 * Math.sin(sek * 1.5 + f.phase) ** 2 : 0.18 + 0.82 * Math.abs(Math.sin(sek * 11 + f.phase));
                g.save();
                g.translate(f.x, f.y);
                g.rotate(f.sitzt ? 0 : Math.max(-0.7, Math.min(0.7, f.vx / 130)));
                g.scale(f.gross, f.gross);
                this._falterMalen(g, f.farbe, auf);
                g.restore();
            });
        },

        _falterMalen(g, [hell, dunkel], auf) {
            for (const seite of [-1, 1]) {
                g.save();
                g.scale(seite * auf, 1);
                g.fillStyle = hell;
                g.strokeStyle = dunkel;
                g.lineWidth = 0.13;
                g.beginPath();
                g.moveTo(0.05, 0);
                g.bezierCurveTo(0.3, -1.1, 1.35, -1.35, 1.4, -0.7);
                g.bezierCurveTo(1.4, -0.2, 0.7, 0.1, 0.05, 0.05);
                g.moveTo(0.05, 0.05);
                g.bezierCurveTo(0.7, 0, 1.15, 0.35, 0.95, 0.8);
                g.bezierCurveTo(0.7, 1.15, 0.2, 0.75, 0.05, 0.1);
                g.fill();
                g.stroke();
                g.fillStyle = 'rgb(255 255 255 / .75)';
                g.beginPath();
                g.ellipse(1.06, -0.72, 0.13, 0.13, 0, 0, 6.283);
                g.ellipse(0.72, 0.55, 0.11, 0.11, 0, 0, 6.283);
                g.fill();
                g.restore();
            }
            g.fillStyle = g.strokeStyle = '#2b1d14';
            g.lineWidth = 0.07;
            g.beginPath();
            g.ellipse(0, 0.05, 0.1, 0.55, 0, 0, 6.283);
            g.fill();
            g.beginPath();
            g.moveTo(0, -0.45); g.quadraticCurveTo(-0.1, -0.9, -0.35, -1.05);
            g.moveTo(0, -0.45); g.quadraticCurveTo(0.1, -0.9, 0.35, -1.05);
            g.stroke();
        },

        // ------------------------------------------------------------------ Glühwürmchen

        _wuermer(sek, dt) {
            const { g, b, h, maus } = this;
            this._punkt ||= this.glut('#e4ff6b', 0.2);
            for (const f of this.wuermer) {
                f.w += (Math.sin(sek * 0.7 + f.phase) + Math.sin(sek * 1.9 + f.phase * 3) * 0.7) * dt * 1.5;
                let vx = Math.cos(f.w) * f.tempo, vy = Math.sin(f.w) * f.tempo * 0.7;
                const weg = this.mausAbstand(f.x, f.y);
                if (weg < 260 && weg > 45) { vx += (maus.x - f.x) / weg * 26; vy += (maus.y - f.y) / weg * 26; }
                f.x += vx * dt;
                f.y += vy * dt;
                if (f.x < -20) f.x = b + 20; else if (f.x > b + 20) f.x = -20;
                if (f.y < h * 0.15) f.w = Math.PI / 2; else if (f.y > h + 10) f.y = h + 10, f.w = -Math.PI / 2;
                const hell = Math.max(0, Math.sin(sek * f.takt + f.phase)) ** 1.6;
                const d = (12 + hell * 30) * f.gross;
                g.globalAlpha = 0.12 + hell * 0.88;
                g.drawImage(this._punkt, f.x - d / 2, f.y - d / 2, d, d);
                g.fillStyle = '#fbffd8';
                g.beginPath();
                g.arc(f.x, f.y, 1.5 * f.gross, 0, 6.283);
                g.fill();
            }
            g.globalAlpha = 1;
        },

        // ------------------------------------------------------------------ Pusteblumen

        _samen(sek, dt) {
            const { g, b, h, maus } = this;
            this._schirm ||= this.vorlage(64, c => {
                c.translate(32, 24);
                c.strokeStyle = 'rgb(255 255 255 / .9)';
                c.lineCap = 'round';
                c.lineWidth = 1.2;
                for (let i = -4; i <= 4; i++) {
                    const w = -Math.PI / 2 + i * 0.3, x = Math.cos(w) * 19, y = Math.sin(w) * 19;
                    c.beginPath(); c.moveTo(0, 0); c.lineTo(x, y);
                    for (const q of [-0.5, 0, 0.5]) { c.moveTo(x * 0.82, y * 0.82); c.lineTo(x * 0.82 + Math.cos(w + q) * 6, y * 0.82 + Math.sin(w + q) * 6); }
                    c.stroke();
                }
                c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 27); c.stroke();
                c.fillStyle = '#8a6a42';
                c.beginPath(); c.ellipse(0, 30, 2, 5, 0, 0, 6.283); c.fill();
            });
            const pusten = maus && performance.now() - maus.zeit < 120 ? Math.min(1, Math.hypot(maus.vx, maus.vy) / 900) : 0;
            const bremse = Math.exp(-dt * 1.1), wind = 15 + Math.sin(sek * 0.13) * 9;
            g.globalAlpha = this.nacht ? 0.45 : 0.85;
            for (const f of this.samen) {
                const weg = pusten ? this.mausAbstand(f.x, f.y) : Infinity;
                if (weg < 150) {
                    const kraft = (1 - weg / 150) * pusten * dt;
                    f.vx += (maus.vx * 2.4 + (f.x - maus.x) * 12) * kraft;
                    f.vy += (maus.vy * 1.5 + (f.y - maus.y) * 12) * kraft;
                }
                f.vx *= bremse;
                f.vy *= bremse;
                f.x += (wind + f.vx + Math.sin(sek * 0.6 + f.phase) * 9) * dt;
                f.y += (f.steig + f.vy + Math.cos(sek * 0.8 + f.phase) * 10) * dt;
                if (f.x > b + 40) f.x = -40; else if (f.x < -40) f.x = b + 40;
                if (f.y > h + 40) f.y = -40; else if (f.y < -40) f.y = h + 40;
                g.save();
                g.translate(f.x, f.y);
                g.rotate(0.25 + Math.sin(sek * 0.9 + f.phase) * 0.25 + Math.max(-0.8, Math.min(0.8, f.vx / 260)));
                g.drawImage(this._schirm, -f.gross / 2, -f.gross / 2, f.gross, f.gross);
                g.restore();
            }
            g.globalAlpha = 1;
        },

        // ------------------------------------------------------------------ Sonnenblume

        _blumeBauen() {
            const blatt = (menge, r, farbe, versatz) => Array.from({ length: menge }, (_, i) => `<path d="M0 0C-13 ${-r * 0.55} -8 ${-r * 0.9} 0 ${-r}C8 ${-r * 0.9} 13 ${-r * 0.55} 0 0Z" fill="${farbe}" transform="rotate(${((i + versatz) * 360 / menge).toFixed(1)})"/>`).join('');
            const kerne = Array.from({ length: 46 }, (_, i) => { const w = i * 2.39996, r = Math.sqrt(i / 46) * 24; return `<circle cx="${(Math.cos(w) * r).toFixed(1)}" cy="${(Math.sin(w) * r).toFixed(1)}" r="1.5"/>`; }).join('');
            const f = this.figur('Sommer-blume', `<svg viewBox="0 0 220 184" role="button" tabindex="0" aria-label="${t('Sonnenblume')}">
                <ellipse cx="110" cy="176" rx="46" ry="7" fill="#000" opacity=".28"/>
                <path class="So-stiel" d="M110 178Q116 140 110 84" fill="none" stroke="#4c8a3a" stroke-width="8" stroke-linecap="round"/>
                <path d="M112 152C134 124 164 128 174 134C164 154 138 162 112 152Z" fill="#5da348"/><path d="M111 162C88 138 60 144 50 152C62 168 88 172 111 162Z" fill="#4c8a3a"/>
                <path d="M112 152Q142 142 170 135M111 162Q82 156 54 152" stroke="#3a6e2c" stroke-width="1.6" fill="none"/>
                <g transform="translate(110 72)"><g class="So-kopf">${blatt(17, 66, '#f2a01c', 0.5)}${blatt(17, 60, '#ffca3a', 0)}
                <circle r="29" fill="#6b3d17"/><g fill="#4a280d">${kerne}</g><circle r="21" fill="#7d4a1e" opacity=".85"/>
                <g class="So-gesicht"><g class="So-wach" fill="#2a1507"><ellipse cx="-8" cy="-4" rx="3" ry="4.2"/><ellipse cx="8" cy="-4" rx="3" ry="4.2"/><circle cx="-7" cy="-5.6" r="1.1" fill="#fff"/><circle cx="9" cy="-5.6" r="1.1" fill="#fff"/></g>
                <path class="So-zu" d="M-12 -4q4 4 8 0M4 -4q4 4 8 0" fill="none" stroke="#2a1507" stroke-width="2" stroke-linecap="round"/>
                <path d="M-6 5q6 6.5 12 0" fill="none" stroke="#2a1507" stroke-width="2.2" stroke-linecap="round"/><g fill="#ff9a7a" opacity=".6"><ellipse cx="-14" cy="3" rx="3.4" ry="2.2"/><ellipse cx="14" cy="3" rx="3.4" ry="2.2"/></g></g></g></g></svg>`, 'svg', () => {
                f.classList.remove('lacht');
                void f.offsetWidth;
                f.classList.add('lacht');
                if (this.nacht) {
                    // Kurz aufgeweckt
                    f.classList.remove('schlaeft');
                    window.clearTimeout(this._schlaf);
                    this._schlaf = window.setTimeout(() => f.classList.toggle('schlaeft', this.nacht), 2200);
                }
                const r = f.getBoundingClientRect();
                // Feste Plätze auf den Blütenblättern (ohne node: nichts zu messen)
                this.falter.forEach((q, i) => Object.assign(q, { sitzt: 0, platz: { x: r.left + r.width * (0.5 + 0.2 * Math.cos(i * 1.3 + 3.4)), y: r.top + r.width * (0.32 + 0.17 * Math.sin(i * 1.3 + 3.4)), bewegt: false } }));
                this.ton();
            });
            this.kopf = f.querySelector('.So-kopf');
            this.gesicht = f.querySelector('.So-gesicht');
            this.dreh = 0;
            return f;
        },

        _blumeSetzen(sek, dt) {
            const schlaeft = this.blume.classList.contains('schlaeft');
            let dx = 0, dy = 0;
            if (this.maus && !schlaeft) {
                const w = Math.atan2(this.maus.y - (this.h - 130), this.maus.x - (this.b - 120));
                dx = Math.cos(w); dy = Math.sin(w);
            }
            const ziel = schlaeft ? 24 : dx * 11;
            this.dreh += (ziel - this.dreh) * Math.min(1, dt * 3);
            this.kopf.setAttribute('transform', `translate(${(this.dreh * 0.35).toFixed(1)} ${schlaeft ? 7 : 0}) rotate(${(this.dreh + Math.sin(sek * 0.9) * 1.6).toFixed(2)})`);
            this.gesicht.setAttribute('transform', `translate(${(dx * 4).toFixed(1)} ${(dy * 4).toFixed(1)})`);
        }
    });
})();
