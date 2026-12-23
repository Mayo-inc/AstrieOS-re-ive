// Kiai-Time von osu!: Sternfontänen, Blitz, Druckwelle und Glut im Takt. Erweitert Osu (Osu.js).
//
// Zwei Wege, damit es flüssig bleibt:
//   Licht   (_aufleuchten)  CSS-Verläufe, die der Compositor abspielt. Kostet kein Skript pro Bild.
//   Sterne  (_renderFx)     ein Canvas (2D oder GPU-Ebene des Astrie frameworks), läuft nur, solange Sterne fliegen.
Object.assign(Osu, {
    _updateKiai(beatmap, now) {
        const point = this._stateAt(this.timelineFor(beatmap), now);
        const kiai = Boolean(point.kiai);
        if (kiai !== this.state.kiai) {
            this.state.kiai = kiai;
            if (kiai) this._kiaiStart();
            else this._kiaiEnd(true);
        }
        if (!kiai || !(point.beatLength > 0)) return;

        const beat = Math.floor((now - point.beatOffset) / point.beatLength + 0.001);
        if (beat === this.state.lastBeat) return;
        const first = this.state.lastBeat === null;
        this.state.lastBeat = beat;
        if (first) return;
        const meter = point.meter || 4;
        const inBar = ((beat % meter) + meter) % meter;
        this._schlag(inBar === 0);
        const bar = Math.floor(beat / meter);
        if (inBar === 0 && bar % this.KIAI.burstEveryBars === 0) {
            const side = (bar / this.KIAI.burstEveryBars) % 2 ? 'right' : 'left';
            this._burst(side, 0.55, this.KIAI.rebustSeconds);
            this._playKiaiSound(0.5, side);
        }
    },

    /**
     * Kiai-Effekte ohne Beatmap – für den Klangkasten. Folgt denselben Einstellungen (Fontänen, Blitzlicht, Ton).
     * art: 'start' (Blitz + Fontänen links/rechts), 'takt' (starker Blitz), 'beat' (leichter Blitz),
     *      'regen' (Nachschub-Fontäne, z. B. beim Halten), 'ende' (Fontänen und Ton auslaufen lassen)
     */
    kiaiEffekt(art, seite) {
        this._ohneBeatmap = true;
        try { this._kiaiEffekt(art, seite); } finally { this._ohneBeatmap = false; }
    },

    _kiaiEffekt(art, seite) {
        if (art === 'start') {
            this._stilWaehlen();
            this._auftakt();
        } else if (art === 'takt' || art === 'beat') {
            this._schlag(art === 'takt');
        } else if (art === 'regen') {
            const side = seite === 'right' ? 'right' : 'left';
            this._burst(side, 0.55, this.KIAI.rebustSeconds);
            this._playKiaiSound(0.5, side);
        } else if (art === 'ende') {
            this.fx.spawners = [];
            this._stopLoop();
        }
    },

    // Für Erfolge (Erfolgen.js hört auf „astrie-kiai“).
    _announce(type, detail = {}) {
        window.dispatchEvent(new CustomEvent('astrie-kiai', { detail: { type, ...detail } }));
    },

    _kiaiStart() {
        this._stilWaehlen();
        this.state.kiaiNatural = true;
        this._announce('start', { fountains: this.effect('starFountains'), style: this.fx.style });
        this._auftakt();
        document.querySelector('.Mediaplayer-cover')?.classList.add('is-kiai');
    },

    _kiaiEnd(reachedEnd = false) {
        if (this.state.kiaiNatural) this._announce('end', { complete: reachedEnd });
        this.state.kiaiNatural = false;
        this.fx.spawners = [];
        this._stopLoop();
        document.querySelector('.Mediaplayer-cover')?.classList.remove('is-kiai');
    },

    _reducedMotion() {
        return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    },

    _flashColor() {
        if (!document.documentElement.classList.contains('material-you-enabled')) return '255, 255, 255';
        const probe = document.createElement('span');
        probe.style.color = 'var(--material-you-light)';
        document.body.append(probe);
        const match = getComputedStyle(probe).color.match(/\d+(\.\d+)?/g);
        probe.remove();
        return match ? match.slice(0, 3).join(', ') : '255, 255, 255';
    },

    // ------------------------------------------------------------------ Takt und Licht

    _stilWaehlen() {
        const styles = this.KIAI.styles.filter(style => style !== this.fx.style);
        this.fx.style = styles[Math.floor(Math.random() * styles.length)];
        // „gerade-drehen“ und „spirale“: pro Kiai zufällig links- oder rechtsherum.
        this.fx.turn = Math.random() < 0.5 ? -1 : 1;
    },

    _auftakt() {
        this.fx.flashColor = this._flashColor();
        this._flash(this.KIAI.flashStrong * 1.4);
        this._druckwelle(1);
        this._burst('left', 1, this.KIAI.startBurstSeconds);
        this._burst('right', 1, this.KIAI.startBurstSeconds);
        this._playKiaiSound(1);
    },

    /** Ein Schlag im Kiai: Blitz, am Taktanfang eine Druckwelle. Wer mag, lässt die Sterne mithüpfen (sterneTanzen, anfangs aus: Es stört die Bahnen der Stile). */
    _schlag(stark) {
        this._beatSalvo();
        this._flash(stark ? this.KIAI.flashStrong : this.KIAI.flashWeak);
        if (stark) this._druckwelle(0.6);
        if (this.options().sterneTanzen === true && !this._reducedMotion()) this.fx.stoss = stark ? 1 : 0.55;
    },

    // Regler „Blitzlicht-Stärke“: 40 % entspricht den Grundwerten.
    _blitzRegler() { return this.kiaiFlash() / this.KIAI.flashDefault; },

    _flash(baseStrength) {
        if (!this.effect('kiaiFlash') || this._reducedMotion()) return;
        const strength = baseStrength * this._blitzRegler();
        if (strength <= 0.001) return;
        const cover = document.querySelector('.Mediaplayer-cover');
        if (cover) {
            let flash = cover.querySelector('.Osu-kiai-cover-flash');
            if (!flash) {
                flash = document.createElement('span');
                flash.className = 'Osu-kiai-cover-flash';
                flash.setAttribute('aria-hidden', 'true');
                cover.append(flash);
            }
            const farbe = `rgb(${this.fx.flashColor})`;
            if (flash.style.getPropertyValue('--osu-flash-color') !== farbe) flash.style.setProperty('--osu-flash-color', farbe);
            flash.animate([{ opacity: Math.min(0.9, strength * 2.4) }, { opacity: 0 }], { duration: 260, easing: 'ease-out' });
        }
        this._aufleuchten('blitz', Math.min(0.6, strength), 420);
    },

    /**
     * Ein Licht (siehe _lichtAnlegen) aufleuchten und abklingen lassen. Das macht der Compositor allein: Kein Skript pro
     * Bild, keine Stil-Berechnung, und es bleibt auch flüssig, wenn die Seite gerade zu tun hat.
     */
    _aufleuchten(teil, staerke, dauer, frames = [{ opacity: staerke }, { opacity: 0 }]) {
        // Unter einer Vollbild-Unschärfe (offene Einstellungen …) zwänge jedes neue Bild den Browser, alles neu weichzuzeichnen.
        if (staerke <= 0.002 || window.AstrieRender?.verdeckt?.()) return;
        this._ensureLayer();
        const licht = this.fx.licht;
        if (licht.farbe !== this.fx.flashColor) {
            licht.farbe = this.fx.flashColor;
            licht.el.style.setProperty('--osu-flash-color', `rgb(${this.fx.flashColor})`);
        }
        licht.laeuft[teil]?.cancel();
        licht.laeuft[teil] = licht[teil].animate(frames, { duration: dauer, easing: 'cubic-bezier(.1, .5, .4, 1)' });
    },

    /** Ring, der von unten über den Bildschirm läuft. Klein angelegt und nur vergrößert, das kostet die Grafikkarte wenig. */
    _druckwelle(staerke) {
        if (!this.effect('kiaiFlash') || this._reducedMotion()) return;
        const s = Math.min(0.5, 0.3 * staerke * this._blitzRegler());
        this._aufleuchten('welle', s, 900, [{ opacity: s, transform: 'scale(.15)' }, { opacity: 0, transform: 'scale(1)' }]);
    },

    /** Warmer Schein an der Mündung, solange eine Fontäne sprüht. */
    _glut(side, strength, seconds) {
        if (!this.effect('kiaiFlash') || this._reducedMotion() || ['wand', 'regen'].includes(this.fx.style)) return;
        const s = Math.min(0.7, 0.45 * strength * this._blitzRegler());
        this._aufleuchten(side === 'left' ? 'glutLeft' : 'glutRight', s, seconds * 1000 + 500, [{ opacity: 0 }, { opacity: s, offset: 0.12 }, { opacity: s * 0.75, offset: 0.65 }, { opacity: 0 }]);
    },

    // ------------------------------------------------------------------ Sterne

    /** Alle Teilchen haben dieselben Felder in derselben Reihenfolge, damit der Browser die Schleife gut übersetzen kann. */
    _teilchen({ x, y, vx, vy, rotation = Math.random() * Math.PI * 2, spin = 0, size, life, gravity = 1, drag = 0, wobble = null, rocket = 0, schweif = false, funke = false }) {
        return {
            x, y, vx, vy, rotation, spin, size, life, age: 0, gravity, drag, rocket, schweif, funke,
            weite: wobble?.amplitude || 0, tempo: wobble?.frequency || 0, phase: wobble?.phase || 0,
            glitzern: Math.random() * Math.PI * 2
        };
    },

    /** Kleine, schnelle Funken neben den Sternen. Nur Beiwerk: zählt nicht zur eingestellten Anzahl und fällt zuerst weg. */
    _funken(stern, out, dpr) {
        if (this.fx.sparsam || Math.random() > 0.55) return;
        out.push(this._teilchen({
            x: stern.x, y: stern.y,
            vx: stern.vx * (0.7 + Math.random() * 0.5) + (Math.random() - 0.5) * 260 * dpr,
            vy: stern.vy * (0.55 + Math.random() * 0.45),
            size: (4 + Math.random() * 5) * dpr, life: 0.6 + Math.random() * 0.5, spin: 6, drag: 0.6, gravity: 0.8 * stern.gravity, funke: true
        }));
    },

    _burst(side, strength, seconds) {
        if (!this.effect('starFountains')) return;
        const reduced = this._reducedMotion();
        const quality = window.RenderQualitaet ? RenderQualitaet.profile().particles : 1;
        const { min, max } = this.kiaiStarRange();
        // Eingestellte Anzahl für diese Fontäne; Nachschub-Fontänen (strength < 1) fallen kleiner aus,
        // Grafikqualität und „weniger Bewegung“ reduzieren zusätzlich.
        const configured = Math.round((min + Math.random() * (max - min)) * strength);
        const count = Math.round(configured * quality * (reduced ? 0.25 : 1));
        if (count <= 0) return;
        const style = this.fx.style || 'wellen';
        const spawner = {
            side, strength, seconds, style, carry: 0, elapsed: 0,
            turn: this.fx.turn || 1,
            nummer: 0,
            remaining: count,
            // „wand“ platzt fast auf einmal auf, alles andere strömt über die Dauer.
            rate: count / (style === 'wand' ? 0.28 : seconds)
        };
        if (style === 'takt') {
            spawner.rate = 0;
            spawner.salvoSize = Math.max(1, Math.ceil(count / this.KIAI.salvos));
            spawner.pending = spawner.salvoSize; // erste Salve sofort
            spawner.sinceSalvo = 0;
        }
        if (style === 'wand' && this.effect('kiaiFlash') && !reduced) {
            // Kurzes Aufglühen am aufplatzenden Rand (folgt dem Blitzlicht-Regler).
            this._aufleuchten(side, Math.min(0.8, 0.5 * strength * this._blitzRegler()), 650);
        }
        this._glut(side, strength, seconds);
        this.fx.spawners.push(spawner);
        this._announce('fountain', { count, configured, style });
        this._startFx();
    },

    // „takt“: auf jedem Beat feuert jede laufende Fontäne die nächste Salve.
    _beatSalvo() {
        this.fx.spawners.forEach(spawner => {
            if (spawner.style !== 'takt') return;
            spawner.pending += spawner.salvoSize;
            spawner.sinceSalvo = 0;
        });
    },

    // Erzeugt die nächsten Sterne eines Spawners und gibt zurück, wie viele Sterne verbraucht wurden.
    _emit(spawner, out, width, height, dpr) {
        if (spawner.style === 'feuerwerk') {
            const payload = Math.max(1, Math.min(spawner.remaining, Math.round(8 + Math.random() * 10)));
            out.push(this._spawnRocket(spawner, payload, width, height, dpr));
            return payload;
        }
        out.push(this._spawnStar(spawner, width, height, dpr));
        return 1;
    },

    _spawnStar(spawner, width, height, dpr) {
        const left = spawner.side === 'left';
        const inward = left ? 1 : -1;
        const power = 0.75 + 0.25 * spawner.strength;
        let angle;
        let speed;
        let x = left ? width * 0.03 : width * 0.97;
        let wobble = null;
        let extra = null;
        if (spawner.style === 'wand') {
            // Trümmer platzen über die ganze Randhöhe nach innen und fallen dann herunter.
            const y = height * (0.12 + Math.random() * 0.82);
            return this._teilchen({
                x: left ? -6 * dpr : width + 6 * dpr,
                y,
                vx: inward * width * (0.22 + Math.random() * 0.38) * power,
                vy: -height * (0.15 + Math.random() * 0.55) * power,
                rotation: Math.random() * Math.PI * 2,
                spin: (Math.random() - 0.5) * 22,
                size: (10 + Math.random() * 30) * dpr,
                life: 1.4 + Math.random() * 0.8,
                drag: 0.9
            });
        }
        if (spawner.style === 'regen') {
            // Sternschnuppen: fallen schräg von oben herein und ziehen einen Schweif.
            return this._teilchen({
                x: left ? width * (-0.05 + Math.random() * 0.5) : width * (1.05 - Math.random() * 0.5),
                y: -20 * dpr,
                vx: inward * width * (0.1 + Math.random() * 0.14),
                vy: height * (0.35 + Math.random() * 0.3) * power,
                spin: inward * (3 + Math.random() * 4),
                size: (12 + Math.random() * 22) * dpr,
                life: 1.7 + Math.random() * 0.7,
                gravity: 0.22,
                schweif: true
            });
        }
        if (spawner.style === 'takt') {
            // Fächer: die Sterne einer Salve verteilen sich gleichmäßig von senkrecht bis schräg zur Mitte.
            const n = spawner.salvoCount || 1;
            const t = n > 1 ? (spawner.salvoIndex || 0) / (n - 1) : 0.5;
            angle = -Math.PI / 2 + inward * (0.04 + t * 0.78) + (Math.random() - 0.5) * 0.03;
            speed = height * (1.15 + Math.random() * 0.2) * power;
            extra = { size: (16 + Math.random() * 12) * dpr };
        } else if (spawner.style === 'gerade-drehen') {
            // Gerade Säule, die über die Fontänen-Dauer von einer Seite zur anderen dreht.
            x = left ? width * 0.06 : width * 0.94;
            const progress = Math.min(1, spawner.elapsed / spawner.seconds);
            angle = -Math.PI / 2 + spawner.turn * (progress * 2 - 1) * 0.42 + (Math.random() - 0.5) * 0.03;
            speed = height * (1.1 + Math.random() * 0.3) * power;
            extra = { spin: spawner.turn * (7 + Math.random() * 5) };
        } else if (spawner.style === 'spirale') {
            // Zwei Stränge, die sich umeinander winden: Jeder zweite Stern läuft genau gegenläufig.
            x = left ? width * 0.1 : width * 0.9;
            angle = -Math.PI / 2 + inward * 0.06;
            speed = height * 1.28 * power;
            const strang = spawner.nummer++ % 2;
            wobble = { amplitude: Math.min(width * 0.07, height * 0.08), frequency: 6.5, phase: strang * Math.PI + spawner.turn * spawner.elapsed * 5 };
            extra = { size: (strang ? 15 : 22) * dpr, life: 1.7 };
        } else if (spawner.style === 'gerade' || spawner.style === 'gerade-wellen') {
            x = left ? width * 0.06 : width * 0.94;
            angle = -Math.PI / 2 + inward * 0.03 + (Math.random() - 0.5) * 0.04;
            speed = height * (1.1 + Math.random() * 0.3) * power;
            if (spawner.style === 'gerade-wellen') {
                wobble = {
                    amplitude: (16 + Math.random() * 14) * dpr,
                    frequency: 7 + Math.random() * 3,
                    // Beide Seiten gegenläufig, damit es symmetrisch wirkt.
                    phase: (left ? 0 : Math.PI) + spawner.elapsed * 0.5
                };
            }
        } else {
            // Wellen: Abschusswinkel schwenkt sinusförmig zwischen fast senkrecht und schräg zur Mitte.
            const sweep = 0.5 + 0.5 * Math.sin(spawner.elapsed * Math.PI * 2 * 1.1 + (left ? 0 : Math.PI));
            angle = -Math.PI / 2 + inward * (0.08 + sweep * 0.5) + (Math.random() - 0.5) * 0.06;
            speed = height * (1.1 + Math.random() * 0.25) * power;
        }
        return this._teilchen({
            x,
            y: height + 12 * dpr,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            rotation: Math.random() * Math.PI * 2,
            spin: (Math.random() - 0.5) * 8,
            size: (14 + Math.random() * 18) * dpr,
            life: 1.4 + Math.random() * 0.7,
            schweif: Math.random() < 0.3,
            wobble,
            ...extra
        });
    },

    // „feuerwerk“: eine Rakete steigt auf und zerplatzt am höchsten Punkt in `payload` Sterne.
    _spawnRocket(spawner, payload, width, height, dpr) {
        const left = spawner.side === 'left';
        const inward = left ? 1 : -1;
        const rise = height * (0.4 + Math.random() * 0.32) * (0.8 + 0.2 * spawner.strength);
        const speed = Math.sqrt(2 * height * 1.25 * rise); // gleiche Schwerkraft wie in _renderFx
        const angle = -Math.PI / 2 + inward * (0.04 + Math.random() * 0.16);
        return this._teilchen({
            x: left ? width * (0.04 + Math.random() * 0.22) : width * (0.96 - Math.random() * 0.22),
            y: height + 12 * dpr,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            rotation: 0,
            spin: 0,
            size: 12 * dpr,
            life: 4,
            rocket: payload
        });
    },

    _explode(rocket, out, height, dpr) {
        const n = rocket.rocket;
        const ring = height * (0.3 + Math.random() * 0.14);
        const offset = Math.random() * Math.PI * 2;
        for (let i = 0; i < n; i++) {
            const a = offset + (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
            const speed = ring * (0.85 + Math.random() * 0.3);
            out.push(this._teilchen({
                x: rocket.x,
                y: rocket.y,
                vx: Math.cos(a) * speed + rocket.vx * 0.15,
                vy: Math.sin(a) * speed + rocket.vy * 0.15,
                rotation: Math.random() * Math.PI * 2,
                spin: (Math.random() - 0.5) * 10,
                size: (10 + Math.random() * 12) * dpr,
                life: 0.9 + Math.random() * 0.5,
                gravity: 0.3,
                drag: 1.8
            }));
        }
    },

    // Zeichenebene: 2D-Canvas („Normale“) oder GPU-Ebene des Astrie frameworks („Web-Render“).
    // Wechselt der Modus, wird die Ebene neu angelegt – ein Canvas kann nicht 2D und WebGL zugleich sein.
    _ensureLayer() {
        const wantGpu = Boolean(window.AstrieRender?.useGpu());
        if (this.fx.canvas?.isConnected && this.fx.wantGpu === wantGpu && !this.fx.gpu?.lost) return this.fx.canvas;
        this.fx.canvas?.remove();
        this.fx.licht?.el.remove();
        this.fx.licht = null;
        const canvas = document.createElement('canvas');
        canvas.className = 'Osu-kiai-layer';
        canvas.style.setProperty('--mh-z', document.querySelector('.Mediaplayer-placeholder')?.style.getPropertyValue('--mh-z') || '');        // Ebene des großen Players am Handy (Touch_musik.js)
        canvas.setAttribute('aria-hidden', 'true');
        document.body.append(canvas);
        this.fx.canvas = canvas;
        this.fx.wantGpu = wantGpu;
        this.fx.gpu = wantGpu ? AstrieRender.createSpriteLayer(canvas) : null;
        this.fx.context = this.fx.gpu ? null : canvas.getContext('2d');
        this.fx.schmutz = null;
        this.fx.gpuLeer = true;
        // Alles Licht liegt in BEIDEN Modi in CSS-Verläufen, siehe _aufleuchten().
        this.fx.licht = this._lichtAnlegen(canvas);
        if (!this.fx.star) {
            this.fx.star = new Image();
            this.fx.star.src = this.ASSETS.star;
        }
        return canvas;
    },

    _lichtAnlegen(canvas) {
        const el = document.createElement('div');
        el.className = 'Osu-kiai-licht';
        el.style.setProperty('--mh-z', document.querySelector('.Mediaplayer-placeholder')?.style.getPropertyValue('--mh-z') || '');
        el.setAttribute('aria-hidden', 'true');
        const teil = name => {
            const span = document.createElement('span');
            span.className = name;
            el.append(span);
            return span;
        };
        const licht = { el, blitz: teil('Osu-kiai-blitz'), left: teil('Osu-kiai-rand is-links'), right: teil('Osu-kiai-rand is-rechts'), glutLeft: teil('Osu-kiai-glut is-links'), glutRight: teil('Osu-kiai-glut is-rechts'), welle: teil('Osu-kiai-welle'), farbe: '', laeuft: {} };
        canvas.before(el);
        return licht;
    },

    // Nur den Bereich löschen, in dem letztes Bild etwas stand (statt jedes Mal den ganzen Bildschirm).
    _leeren2d(context) {
        const s = this.fx.schmutz;
        this.fx.schmutz = null;
        if (!s) return;
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
    },

    _schmutzig(x, y, r) {
        const s = this.fx.schmutz;
        if (!s) this.fx.schmutz = { x0: x - r, y0: y - r, x1: x + r, y1: y + r };
        else {
            if (x - r < s.x0) s.x0 = x - r;
            if (y - r < s.y0) s.y0 = y - r;
            if (x + r > s.x1) s.x1 = x + r;
            if (y + r > s.y1) s.y1 = y + r;
        }
    },

    _startFx() {
        if (RenderKern.isActive('osu-kiai-fx')) return;
        this._ensureLayer();
        const fx = this.fx;
        fx.bildzeit = 0.016;
        // Solange Sterne fliegen, verzichten Fenster auf ihr Glas (siehe index.css „astrie-effekt-laeuft“).
        // Die Klasse kostet eine Stil-Berechnung der ganzen Seite, darum nur für Sterne und nicht für jeden Blitz.
        document.documentElement.classList.add('astrie-effekt-laeuft');
        RenderKern.run('osu-kiai-fx', (time, delta) => {
            // Kommt das Gerät nicht mit, fallen Funken und Schweife weg, bevor es ruckelt.
            fx.bildzeit += (Math.min(0.1, delta) - fx.bildzeit) * 0.08;
            fx.sparsam = fx.sparsam ? fx.bildzeit > 0.019 : fx.bildzeit > 0.025;
            const weiter = this._renderFx(Math.min(0.05, delta));
            if (!weiter) document.documentElement.classList.remove('astrie-effekt-laeuft');
            return weiter;
        }, { priority: 70 });
    },

    /** Neue Sterne je nach Kiai-Stil erzeugen (siehe KIAI.styles). */
    _spruehen(delta, width, height, dpr) {
        const fx = this.fx, out = fx.particles;
        const beiwerk = !this._reducedMotion() && (window.RenderQualitaet ? RenderQualitaet.profile().particles : 1) >= 0.6;
        fx.spawners = fx.spawners.filter(spawner => {
            const ab = out.length;
            spawner.elapsed += delta;
            if (spawner.style === 'takt') {
                spawner.sinceSalvo += delta;
                if (spawner.sinceSalvo > this.KIAI.salvoFallback) {
                    spawner.pending += spawner.salvoSize;
                    spawner.sinceSalvo = 0;
                }
                const n = Math.min(spawner.pending, spawner.remaining);
                spawner.salvoCount = n;
                for (let i = 0; i < n; i++) {
                    spawner.salvoIndex = i;
                    out.push(this._spawnStar(spawner, width, height, dpr));
                }
                spawner.remaining -= n;
                spawner.pending = 0;
            } else {
                spawner.carry += spawner.rate * delta;
                while (spawner.carry >= 1 && spawner.remaining > 0) {
                    const used = this._emit(spawner, out, width, height, dpr);
                    spawner.carry -= used;
                    spawner.remaining -= used;
                }
            }
            if (beiwerk) for (let i = ab, bis = out.length; i < bis; i++) if (!out[i].rocket) this._funken(out[i], out, dpr);
            return spawner.remaining > 0;
        });
    },

    // Läuft im Render-Kern, solange Sterne fliegen; true = weiterzeichnen.
    _renderFx(delta) {
        const fx = this.fx;
        const canvas = this._ensureLayer();
        const context = fx.context;
        const gpu = fx.gpu;
        // Vollbild-Ebene: Pixeldichte nach Grafikqualität gedeckelt (4K mit dpr 2 = 8 Mio. Pixel pro Frame)
        const dpr = window.AstrieRender?.effektDpr?.() || window.devicePixelRatio || 1;
        const width = Math.round(window.innerWidth * dpr);
        const height = Math.round(window.innerHeight * dpr);
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
            fx.schmutz = null; // neue Größe = Canvas ist schon leer
        }
        this._spruehen(delta, width, height, dpr);

        const star = fx.star?.complete && fx.star.naturalWidth ? fx.star : null;
        if (gpu) {
            gpu.begin(width, height);
            if (star) gpu.setTexture(star);
        } else {
            this._leeren2d(context);
            context.globalCompositeOperation = 'lighter';
            context.lineCap = 'round';
            context.strokeStyle = `rgb(${fx.flashColor})`;
        }
        // Unter einer Vollbild-Unschärfe nur rechnen, nicht zeichnen (siehe AstrieRender.verdeckt).
        const verdeckt = Boolean(window.AstrieRender?.verdeckt?.());
        const gravity = height * 1.25, unten = height + 60 * dpr, ohneSchweif = fx.sparsam;
        const stoss = fx.stoss || 0;
        fx.stoss = 0;
        fx.puls = Math.max(stoss, (fx.puls || 0) * Math.exp(-delta * 7));
        const gross = 1 + 0.22 * fx.puls;

        const particles = fx.particles, anzahl = particles.length;
        let behalten = 0;
        const born = this._fxBorn || (this._fxBorn = []);
        born.length = 0;
        // An Ort und Stelle aussortieren statt filter(): kein neues Array pro Frame.
        for (let i = 0; i < anzahl; i++) {
            const p = particles[i];
            p.age += delta;
            if (p.age >= p.life || p.y > unten && p.vy > 0) continue;
            // Auf dem Schlag bekommt alles, was oben schwebt oder schon fällt, einen Schubs (nur mit „Sterne tanzen im Takt“).
            if (stoss && !p.rocket && !p.funke && p.vy > -height * 0.25) p.vy = Math.min(p.vy, height * 0.2) * 0.5 - height * 0.26 * stoss * Math.min(1, p.gravity);
            p.vy += gravity * p.gravity * delta;
            if (p.drag) {
                const keep = Math.exp(-p.drag * delta);
                p.vx *= keep;
                p.vy *= keep;
            }
            if (p.rocket && p.vy > -height * 0.06) {
                // Höchster Punkt erreicht: zerplatzen.
                this._explode(p, born, height, dpr);
                continue;
            }
            p.x += p.vx * delta;
            p.y += p.vy * delta;
            p.rotation += p.spin * delta;
            particles[behalten++] = p;
            if (verdeckt) continue;

            // Seitliches Schlängeln, weich eingeblendet.
            const x = p.weite ? p.x + Math.sin(p.age * p.tempo + p.phase) * p.weite * Math.min(1, p.age * 3) : p.x;
            const fade = Math.min(1, p.age / 0.12) * Math.min(1, (p.life - p.age) / 0.45);
            const hell = p.rocket ? fade : fade * (0.82 + 0.18 * Math.sin(p.age * 11 + p.glitzern));
            const size = p.rocket ? p.size : p.size * gross;
            const strich = p.rocket ? 0.55 * fade : p.schweif && !ohneSchweif ? 0.2 * fade * Math.min(1, (Math.abs(p.vx) + Math.abs(p.vy)) / (height * 0.7)) : 0;
            const lang = p.rocket ? 0.07 : 0.055, dick = p.rocket ? 2.5 * dpr : size * 0.16;
            if (gpu) {
                if (strich > 0.02) gpu.trail(x - p.vx * lang, p.y - p.vy * lang, x, p.y, dick, strich);
                gpu.sprite(x, p.y, size, p.rotation, hell);
                continue;
            }
            const halb = size / 2;
            this._schmutzig(x, p.y, Math.max(halb * 1.42, strich > 0.02 ? Math.hypot(p.vx, p.vy) * lang + dick : 0) + 2);
            if (strich > 0.02) {
                context.setTransform(1, 0, 0, 1, 0, 0);
                context.globalAlpha = strich;
                context.lineWidth = dick;
                context.beginPath();
                context.moveTo(x - p.vx * lang, p.y - p.vy * lang);
                context.lineTo(x, p.y);
                context.stroke();
            }
            const cos = Math.cos(p.rotation), sin = Math.sin(p.rotation);
            context.globalAlpha = hell;
            context.setTransform(cos, sin, -sin, cos, x, p.y);
            if (star) context.drawImage(star, -halb, -halb, size, size);
            else {
                context.fillStyle = '#fff2a8';
                context.fillRect(-halb / 2, -halb / 2, halb, halb);
            }
        }
        particles.length = behalten;
        for (let i = 0; i < born.length; i++) particles.push(born[i]);
        born.length = 0;

        const weiter = particles.length > 0 || fx.spawners.length > 0;
        if (gpu) {
            // Keine Sterne: Ebene einmal leeren, danach nichts mehr zeichnen.
            if (weiter && gpu.count) {
                gpu.end(this._rgbUnit(fx.flashColor));
                fx.gpuLeer = false;
            } else if (!fx.gpuLeer) {
                gpu.clear();
                fx.gpuLeer = true;
            }
        } else {
            context.setTransform(1, 0, 0, 1, 0, 0);
            context.globalAlpha = 1;
            context.globalCompositeOperation = 'source-over';
            if (!weiter) this._leeren2d(context);
        }
        return weiter;
    },

    // „r, g, b“ (0–255) → [r, g, b] (0–1) für die GPU; das Ergebnis wird gemerkt.
    _rgbUnit(text) {
        if (this._rgbCache?.text !== text) {
            const parts = text.split(',').map(value => Math.max(0, Math.min(255, Number(value) || 0)) / 255);
            this._rgbCache = { text, value: [parts[0] ?? 1, parts[1] ?? 1, parts[2] ?? 1] };
        }
        return this._rgbCache.value;
    }
});
