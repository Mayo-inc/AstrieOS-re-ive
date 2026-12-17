/* Besonderer Halloween-Monat – gruselig, aber nett, vom 1. Oktober bis zum 1. November. Unterbau: Saison.js
 *
 *  - Fledermäuse: ziehen ab und zu in kleinen Schwärmen vorbei und weichen der Maus aus. An Halloween öfter.
 *  - Geist:       guckt hinter Fenstern und Leisten hervor und winkt. Kommt die Maus, erschrickt er und taucht ab.
 *                 Am Handy und am Big Screen kommt er vom Bildschirmrand.
 *  - Spinne:      Netz in der Ecke oben rechts. Die Spinne klettert hoch, wenn die Maus kommt.
 *  - Nebel:       zieht unten über den Desktop.
 *  - Kürbis:      unten rechts, nur am PC. Er schaut der Maus nach, ein Klick lässt Fledermäuse heraus.
 *
 * Absichtlich ohne Töne und Schreckmomente. Testen: ?tag=2026-10-31 */
(() => {
    const { el, t } = Saison;
    const zufall = (von, bis) => von + Math.random() * (bis - von);
    const NETZ = 190;

    window.Halloween = Saison.neu({
        name: 'Halloween',
        schluessel: 'halloween',
        teile: ['fledermaus', 'geist', 'spinne', 'nebel', 'kuerbis'],
        frage: { titel: 'Darf es ein bisschen spuken?', text: 'Mit Fledermäusen, Geist, Spinne, Nebel und Kürbis. Du findest es auch unter Einstellungen → Desktop.' },

        zeit(heute) {
            const jahr = heute.getFullYear();
            if (heute < new Date(jahr, 9, 1) || heute > new Date(jahr, 10, 1)) return null;
            return { jahr, bis: Math.round((new Date(jahr, 9, 31) - heute) / 86_400_000) };
        },

        // ------------------------------------------------------------------ Aufbau

        bauen() {
            this.nebelBild = this.flaeche('Halloween-nebel');
            this.netz = this._netzBauen();
            this.tierBild = this.flaeche('Saison-voll');
            this.tiere = [];
            this.geist = null;
            this.spinneY = 0;
            this._geistAb = performance.now() + 6000;
            this._schwarmAb = performance.now() + 2500;
        },

        anpassen(zeit) {
            this.fest = zeit.bis <= 0;
            this.nebelBild.hidden = !this.teil('nebel');
            this.netz.hidden = !this.teil('spinne');
            this.tierBild.hidden = this.ruhig;
            if (!this.teil('fledermaus') && !this.teil('kuerbis')) this.tiere.length = 0;
            if (!this.teil('geist')) this.geist = null;
            if (!this.teil('kuerbis')) { this.kuerbis?.remove(); this.kuerbis = null; return; }
            this.kuerbis ||= this._kuerbisBauen();
            this.beschriften(this.kuerbis, zeit.bis > 0 ? 'Halloween' : t('Happy Halloween!'),
                zeit.bis > 1 ? t('Noch {1} Tage bis Halloween', zeit.bis) : zeit.bis === 1 ? t('Morgen ist Halloween') : '');
        },

        abbauen() { this.kuerbis = this.geist = null; this.tiere = []; },

        messen() {
            const { b, h } = this;
            this.g = this.stift(this.tierBild, b, this.ruhig ? 1 : h);
            this.sauber = true;
            this.nh = h * 0.4;
            // Nebel ist weich: ein Viertel der Auflösung reicht
            this.ng = this.stift(this.nebelBild, b, this.nh, 0.25);
            const menge = this.wenig ? 6 : 11;
            this.schwaden = Array.from({ length: menge }, (_, i) => ({ x: (i + Math.random()) / menge * (b + 500) - 250, y: this.nh * zufall(0.5, 0.98), w: zufall(380, 720), tempo: zufall(5, 17) * (i % 2 ? 1 : -1), dicht: zufall(0.5, 0.95), phase: Math.random() * 6.28 }));
            this._nebel(performance.now() / 1000, 0);
            this._spinneSetzen(0, 1);
        },

        bild(zeit, dt, gerade) {
            const sek = zeit / 1000;
            this._schwarm(zeit);
            this._geist(zeit, dt);
            // Die große Fläche nur anfassen, wenn wirklich jemand unterwegs ist
            if (this.tiere.length || this.geist) {
                const { g, s, b, h } = this;
                g.setTransform(s, 0, 0, s, 0, 0);
                g.clearRect(0, 0, b, h);
                this._tiereMalen(sek, dt);
                if (this.geist) this._geistMalen(sek);
                this.sauber = false;
            } else if (!this.sauber) {
                this.g.setTransform(1, 0, 0, 1, 0, 0);
                this.g.clearRect(0, 0, this.tierBild.width, this.tierBild.height);
                this.sauber = true;
            }
            if (!this.netz.hidden) this._spinneSetzen(sek, dt);
            if (!gerade) return;
            if (!this.nebelBild.hidden) this._nebel(sek, dt * 2);
            if (this.kuerbis) this._kuerbisSetzen(sek);
        },

        // ------------------------------------------------------------------ Fledermäuse

        _schwarm(zeit) {
            if (!this.teil('fledermaus') || zeit < this._schwarmAb) return;
            this._schwarmAb = zeit + (this.fest ? zufall(5000, 11_000) : zufall(10_000, 24_000));
            const links = Math.random() < 0.5, y = zufall(0.12, 0.6) * this.h;
            const menge = Math.round(zufall(3, this.fest ? 11 : 7) * (this.wenig ? 0.6 : 1));
            for (let i = 0; i < menge; i++) this._fledermaus(links ? -40 - i * zufall(20, 55) : this.b + 40 + i * zufall(20, 55), y + zufall(-80, 80), (links ? 1 : -1) * zufall(110, 190), zufall(-18, 10));
        },

        _fledermaus(x, y, vx, vy) {
            this.tiere.push({ x, y, vx, vy, ziel: vx, gross: zufall(7, 15), phase: Math.random() * 6.28, flatter: zufall(13, 19), alter: 0 });
        },

        _tiereMalen(sek, dt) {
            const { g, b, h, maus } = this;
            g.fillStyle = '#17101f';
            g.strokeStyle = 'rgb(196 160 255 / .5)';
            for (let i = this.tiere.length - 1; i >= 0; i--) {
                const f = this.tiere[i];
                f.alter += dt;
                const weg = this.mausAbstand(f.x, f.y);
                if (weg < 150) {
                    const kraft = (1 - weg / 150) * 900 * dt / Math.max(20, weg);
                    f.vx += (f.x - maus.x) * kraft * 1.4;
                    f.vy += (f.y - maus.y) * kraft * 1.4;
                }
                f.vx += (f.ziel - f.vx) * dt * 1.4;
                f.vy += (Math.sin(sek * 1.7 + f.phase) * 34 - f.vy) * dt * 1.6;
                f.x += f.vx * dt;
                f.y += f.vy * dt;
                if (f.x < -420 || f.x > b + 420 || f.y < -160 || f.y > h + 160 || f.alter > 40) { this.tiere.splice(i, 1); continue; }
                const schlag = Math.sin(sek * f.flatter + f.phase), spitze = -0.35 - schlag * 0.85;
                g.save();
                g.translate(f.x, f.y - schlag * f.gross * 0.18);
                g.rotate(Math.max(-0.4, Math.min(0.4, f.vy / 300)) * Math.sign(f.vx || 1));
                g.scale(f.gross, f.gross);
                g.lineWidth = 0.07;
                g.beginPath();
                for (const seite of [-1, 1]) {
                    g.moveTo(0, -0.2);
                    g.quadraticCurveTo(seite * 0.9, -0.55 + spitze * 0.5, seite * 2.1, spitze);
                    g.quadraticCurveTo(seite * 1.65, spitze * 0.5 + 0.1, seite * 1.45, 0.42 + spitze * 0.3);
                    g.quadraticCurveTo(seite * 1.1, 0.08, seite * 0.78, 0.5);
                    g.quadraticCurveTo(seite * 0.45, 0.16, 0, 0.46);
                }
                g.stroke();
                g.fill();
                g.beginPath();
                g.ellipse(0, 0.1, 0.3, 0.52, 0, 0, 6.283);
                g.moveTo(-0.28, -0.25); g.lineTo(-0.24, -0.78); g.lineTo(0, -0.42); g.lineTo(0.24, -0.78); g.lineTo(0.28, -0.25);
                g.fill();
                g.restore();
            }
        },

        // ------------------------------------------------------------------ Geist

        /** Guckt hervor, bleibt kurz und geht wieder. hoch: 0 = versteckt, 1 = ganz da */
        _geist(zeit, dt) {
            const q = this.geist;
            if (!q) {
                if (!this.teil('geist') || zeit < this._geistAb) return;
                this._geistAb = zeit + (this.fest ? zufall(8000, 18_000) : zufall(16_000, 38_000));
                const platz = this.platz(110, 70);
                if (platz && this.mausAbstand(platz.x, platz.y - 40) > 170) this.geist = { platz, x: platz.x, y: platz.y, dreh: 0, hoch: 0, ende: zeit + zufall(4500, 8000), schreck: false };
                else if (!platz) {
                    const links = Math.random() < 0.5;
                    this.geist = { x: links ? 0 : this.b, y: zufall(0.3, 0.75) * this.h, dreh: links ? Math.PI / 2 : -Math.PI / 2, hoch: 0, ende: zeit + zufall(4000, 7000), schreck: false };
                }
                return;
            }
            if (q.platz) {
                RenderKern.measure(() => this.platzMessen(q.platz));
                q.x = q.platz.x;
                // Fenster weg oder bewegt: sofort verschwinden
                if (q.platz.bewegt) { this.geist = null; return; }
            }
            const mitte = [q.x + Math.sin(q.dreh) * 38, q.y - Math.cos(q.dreh) * 38];
            if (!q.schreck && this.mausAbstand(...mitte) < 115) { q.schreck = true; q.ende = zeit + 450; }
            const da = zeit < q.ende;
            q.hoch += ((da ? 1 : 0) - q.hoch) * Math.min(1, dt * (q.schreck ? 11 : 3.4));
            if (!da && q.hoch < 0.02) this.geist = null;
        },

        _geistMalen(sek) {
            const { g, geist: q } = this, B = 29, H = 74;
            g.save();
            g.translate(q.x, q.y);
            g.rotate(q.dreh);
            // Nur über der Kante zeigen: Leisten sind durchsichtig
            g.beginPath();
            g.rect(-80, -150, 160, 150);
            g.clip();
            g.translate(Math.sin(sek * 1.6) * 3, (1 - q.hoch) * (H + 14) + Math.sin(sek * 2.3) * 2);
            this._schimmer ||= this.glut('#bda8ff', 0.4);
            g.globalAlpha = 0.5;
            g.drawImage(this._schimmer, -75, -H - 40, 150, 150);
            g.globalAlpha = 0.94;
            const v = g.createLinearGradient(0, -H, 0, 10);
            v.addColorStop(0, '#ffffff');
            v.addColorStop(1, '#c9c2ee');
            g.fillStyle = v;
            g.beginPath();
            g.moveTo(-B, 12);
            g.bezierCurveTo(-B, -30, -B - 1, -H, 0, -H);
            g.bezierCurveTo(B + 1, -H, B, -30, B, 12);
            g.fill();
            // Arme: einer winkt
            const wink = q.schreck ? 0.9 : Math.sin(sek * 7) * 0.4;
            for (const seite of [-1, 1]) {
                g.save();
                g.translate(seite * (B - 3), -26);
                g.rotate(seite * (seite > 0 || q.schreck ? -0.5 - wink : 0.5));
                g.beginPath();
                g.ellipse(seite * 8, 0, 11, 6, 0, 0, 6.283);
                g.fill();
                g.restore();
            }
            // Augen schauen der Maus nach
            let dx = 0, dy = 0;
            if (this.maus) {
                const w = Math.atan2(this.maus.y - q.y + 45, this.maus.x - q.x) - q.dreh;
                dx = Math.cos(w) * 3; dy = Math.sin(w) * 3;
            }
            const blinzelt = !q.schreck && (sek % 3.4) < 0.13;
            g.fillStyle = '#2a2140';
            for (const seite of [-1, 1]) {
                g.beginPath();
                g.ellipse(seite * 9.5 + dx, -48 + dy, q.schreck ? 5.2 : 4, blinzelt ? 0.8 : q.schreck ? 7 : 5.6, 0, 0, 6.283);
                g.fill();
            }
            g.beginPath();
            if (q.schreck) { g.ellipse(dx, -33 + dy, 4.4, 6, 0, 0, 6.283); g.fill(); }
            else { g.strokeStyle = '#2a2140'; g.lineWidth = 2; g.lineCap = 'round'; g.arc(dx, -38 + dy, 4.6, 0.25, 2.9); g.stroke(); }
            g.fillStyle = 'rgb(255 150 180 / .55)';
            for (const seite of [-1, 1]) { g.beginPath(); g.ellipse(seite * 16 + dx, -39 + dy, 4, 2.4, 0, 0, 6.283); g.fill(); }
            g.restore();
        },

        // ------------------------------------------------------------------ Netz und Spinne

        _netzBauen() {
            const netz = el('div', 'Halloween-netz');
            netz.setAttribute('aria-hidden', 'true');
            // Fäden laufen aus der Ecke oben rechts, dazwischen durchhängende Bögen
            const winkel = [0.02, 0.2, 0.42, 0.66, 0.92, 1.18, 1.4, 1.55], lang = [186, 168, 176, 160, 172, 158, 170, 184];
            const ort = (i, r) => [NETZ - Math.cos(winkel[i]) * lang[i] * r, Math.sin(winkel[i]) * lang[i] * r];
            let d = winkel.map((_, i) => `M${NETZ} 0L${ort(i, 1).map(z => z.toFixed(1)).join(' ')}`).join('');
            for (const r of [0.22, 0.4, 0.58, 0.76, 0.93]) for (let i = 0; i < winkel.length - 1; i++) {
                const a = ort(i, r), z = ort(i + 1, r), m = [NETZ + ((a[0] + z[0]) / 2 - NETZ) * 0.86, (a[1] + z[1]) / 2 * 0.86];
                d += `M${a.map(q => q.toFixed(1)).join(' ')}Q${[...m, ...z].map(q => q.toFixed(1)).join(' ')}`;
            }
            const beine = [[-1, -5], [-1, -1], [-1, 3], [-1, 7], [1, -5], [1, -1], [1, 3], [1, 7]].map(([s, y], i) => `M${s * 5} ${y * 0.6}Q${s * 14} ${y * 1.6 - 7} ${s * (15 + i % 4)} ${y * 2 + 4}`).join('');
            netz.innerHTML = `<svg class="Halloween-faeden" viewBox="0 0 ${NETZ} ${NETZ}"><path d="${d}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1"/></svg>
                <svg class="Halloween-spinne" viewBox="-24 -400 48 424"><path d="M0 -400V-8" stroke="#fff" stroke-opacity=".55"/><g><path d="${beine}" fill="none" stroke="#1b1424" stroke-width="2" stroke-linecap="round"/>
                <ellipse cx="0" cy="5" rx="9" ry="10" fill="#1b1424"/><circle cx="0" cy="-6" r="6.5" fill="#2a2036"/><circle cx="-2.6" cy="-6.5" r="2.3" fill="#fff"/><circle cx="2.6" cy="-6.5" r="2.3" fill="#fff"/><circle cx="-2.3" cy="-6" r="1.1"/><circle cx="2.9" cy="-6" r="1.1"/><path d="M-3 4l6 5M3 4l-6 5" stroke="#ff8a3c" stroke-width="1.6" stroke-linecap="round"/></g></svg>`;
            this.spinne = netz.querySelector('.Halloween-spinne');
            this.ebene.append(netz);
            return netz;
        },

        _spinneSetzen(sek, dt) {
            const tief = this.touch ? 105 : 150, rechts = this.touch ? 40 : 128;
            const weg = this.mausAbstand(this.b - rechts, this.spinneY);
            const ziel = this.ruhig ? tief : weg < 130 ? -30 : tief + Math.sin(sek * 0.5) * tief * 0.28;
            this.spinneY += (ziel - this.spinneY) * Math.min(1, dt * (ziel < this.spinneY - 20 ? 5 : 0.9));
            this.spinne.style.transform = `translateY(${this.spinneY.toFixed(1)}px) rotate(${(Math.sin(sek * 0.8) * 1.6).toFixed(2)}deg)`;
        },

        // ------------------------------------------------------------------ Nebel

        _nebel(sek, dt) {
            const { ng: g, b, nh } = this;
            this._schwade ||= this.vorlage(128, (c, n) => {
                const v = c.createRadialGradient(n / 2, n / 2, 2, n / 2, n / 2, n / 2);
                v.addColorStop(0, 'rgb(205 192 232 / .9)');
                v.addColorStop(0.5, 'rgb(188 174 220 / .38)');
                v.addColorStop(1, 'rgb(180 165 215 / 0)');
                c.fillStyle = v;
                c.fillRect(0, 0, n, n);
            });
            g.setTransform(0.25, 0, 0, 0.25, 0, 0);
            g.clearRect(0, 0, b, nh);
            for (const w of this.schwaden) {
                w.x += w.tempo * dt;
                if (w.x > b + w.w / 2) w.x = -w.w / 2; else if (w.x < -w.w / 2) w.x = b + w.w / 2;
                g.globalAlpha = w.dicht * (0.8 + 0.2 * Math.sin(sek * 0.3 + w.phase));
                const hoch = w.w * 0.42;
                g.drawImage(this._schwade, w.x - w.w / 2, w.y - hoch / 2 + Math.sin(sek * 0.2 + w.phase) * 8, w.w, hoch);
            }
            g.globalAlpha = 1;
        },

        // ------------------------------------------------------------------ Kürbis

        _kuerbisBauen() {
            const rippe = (x, rx, farbe) => `<ellipse cx="${x}" cy="116" rx="${rx}" ry="54" fill="${farbe}"/>`;
            const gesicht = farbe => `<g fill="${farbe}"><path d="M58 82L97 103Q82 114 65 106Z"/><path d="M162 82L123 103Q138 114 155 106Z"/><path d="M110 108l7 13h-14z"/>
                <path d="M54 124Q66 132 78 133L82 142L91 135Q110 139 128 135L137 142L141 133Q154 132 166 124Q158 158 128 163L122 153L112 165Q82 166 68 150Q58 140 54 124Z"/></g>`;
            const f = this.figur('Halloween-kuerbis', `<svg viewBox="0 0 220 184" role="button" tabindex="0" aria-label="${t('Kürbis')}"><defs>
                <radialGradient id="Hw-hof"><stop offset="0" stop-color="#ff9a2e" stop-opacity=".6"/><stop offset="1" stop-color="#ff7a1e" stop-opacity="0"/></radialGradient>
                <radialGradient id="Hw-glut" cx=".5" cy=".75" r=".8"><stop offset="0" stop-color="#fff3b0"/><stop offset=".45" stop-color="#ffc23d"/><stop offset="1" stop-color="#f0761a"/></radialGradient></defs>
                <ellipse cx="110" cy="168" rx="92" ry="13" fill="#000" opacity=".32"/>
                <circle class="Hw-hof" cx="110" cy="120" r="108" fill="url(#Hw-hof)"/>
                ${rippe(54, 38, '#b84a10')}${rippe(166, 38, '#b84a10')}${rippe(78, 42, '#d75f16')}${rippe(142, 42, '#d75f16')}${rippe(110, 40, '#ee7a22')}
                <path d="M96 66Q110 74 124 66Q118 52 128 34L111 30Q104 48 96 66Z" fill="#4b6b2c"/><path d="M112 34Q107 50 104 66" stroke="#6f9443" stroke-width="4" fill="none" stroke-linecap="round"/>
                <path d="M122 56q22 -16 34 2t20 -4" fill="none" stroke="#5c7f36" stroke-width="3.4" stroke-linecap="round"/>
                ${gesicht('#4a1a06')}<g class="Hw-licht" transform="translate(0 2)"><g transform="translate(110 122) scale(.93) translate(-110 -122)">${gesicht('url(#Hw-glut)')}</g></g>
                <g class="Hw-blick" fill="#4a1a06"><circle cx="77" cy="101" r="4"/><circle cx="143" cy="101" r="4"/></g></svg>`, 'svg', () => {
                const r = f.getBoundingClientRect();
                f.classList.remove('lacht');
                void f.offsetWidth;
                f.classList.add('lacht');
                if (!this.ruhig && this.tiere.length < 60) for (let i = 0; i < 8; i++) {
                    this._fledermaus(r.left + r.width / 2 + zufall(-20, 20), r.top + r.height * 0.4, -zufall(60, 260), -zufall(160, 420));
                }
                this.ton();
            });
            this.licht = f.querySelectorAll('.Hw-hof, .Hw-licht');
            this.blick = f.querySelector('.Hw-blick');
            return f;
        },

        _kuerbisSetzen(sek) {
            const hell = (0.86 + 0.1 * Math.sin(sek * 3.1) * Math.sin(sek * 1.7) + 0.05 * Math.sin(sek * 9)).toFixed(2);
            this.licht.forEach(n => n.setAttribute('opacity', hell));
            if (!this.maus) return;
            const w = Math.atan2(this.maus.y - (this.h - 110), this.maus.x - (this.b - 120));
            this.blick.setAttribute('transform', `translate(${(Math.cos(w) * 4).toFixed(1)} ${(Math.sin(w) * 2.5).toFixed(1)})`);
        }
    });
})();
