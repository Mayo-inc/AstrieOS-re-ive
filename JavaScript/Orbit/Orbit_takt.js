/**
 * Orbit: Kern im Takt – der Kern in der Leiste und der große Kern im Gretter pulsieren mit der Musik,
 * dazu ein Ring aus Frequenz-Balken rundherum (Logo-Visualizer).
 *
 *  - Beatmap (osu!): exakt im BPM der Map – Takt aus den Timing-Points (Osu.timelineFor),
 *    der erste Schlag im Takt ist stärker, im Kiai pulsiert alles kräftiger.
 *    Kiai-Blitz: zu Beginn der Kiai-Time und dann auf jedem Beat ein kurzes, weiches Weiß auf Kern und Ring
 *    (Stärke folgt dem Kiai-Blitzlicht-Regler in osu! misc, 0 % = aus).
 *  - Normale Musik: Bass-Schläge aus dem Analyser des Mediaplayers.
 * Einstellung „orbitTakt“ (Display → Desktop, Standard an). Aus bei Animationen „Ruhig“,
 * „Bewegung reduzieren“, verstecktem Tab oder Pause. Der Ring fällt im Leistungs-Modus weg.
 */
(() => {
    const EINSTELLUNG = 'orbitTakt';
    const BALKEN = 56;

    const OrbitTakt = {
        laeuft: false,
        ziele: new Map(), // Element → { canvas, ctx, groesse }
        uhr: { ct: -1, perf: 0 },
        bass: { schnitt: 0, puls: 0, zuletzt: 0 },
        blitz: { wert: 0, beat: null, kiai: false, zeit: 0 },
        werte: new Float32Array(BALKEN),
        daten: null,

        an() {
            return window.Nutzerspeicher?.getSetting?.(EINSTELLUNG, true) !== false;
        },

        setzen(wert) {
            window.Nutzerspeicher?.setSetting?.(EINSTELLUNG, Boolean(wert));
            this._schalterZeigen();
            this.pruefen();
        },

        _schalterZeigen() {
            const span = document.getElementById('Orbit-schalter-takt');
            if (!span) return;
            const an = this.an();
            span.textContent = an ? 'an' : 'aus';
            span.closest('.Placeholder-btn')?.setAttribute('aria-checked', String(an));
        },

        _schalterBinden() {
            const knopf = document.getElementById('Orbit-schalter-takt')?.closest('.Placeholder-btn');
            if (knopf && !knopf.dataset.taktBinden) {
                knopf.dataset.taktBinden = '1';
                knopf.setAttribute('role', 'switch');
                knopf.tabIndex = 0;
                const umschalten = () => {
                    this.setzen(!this.an());
                    try { window.Sound?.play?.('default-select'); } catch { /* nur Beiwerk */ }
                };
                knopf.addEventListener('click', umschalten);
                knopf.addEventListener('keydown', event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        umschalten();
                    }
                });
            }
            this._schalterZeigen();
        },

        /** Welche Kerne sind gerade zu sehen? */
        _sichtbareKerne() {
            // Gretter offen → nur dessen großer Kern (die Leiste liegt verdeckt darunter)
            const gretter = document.querySelector('.Gretter-ui.orbit-gretter:not(.fertig)');
            const og = gretter?.querySelector('.Og-kern');
            if (og && og.getClientRects().length && getComputedStyle(gretter).display !== 'none') return [og];
            // Am Handy: nur der Kern von Orbit Touch, solange die Startseite zu sehen ist (die Desktop-Leiste ist versteckt)
            const html = document.documentElement;
            if (html.classList.contains('touch')) {
                const offen = html.classList.contains('touch-app-offen');
                const tk = offen ? null
                    : html.classList.contains('touch-orbit') ? document.querySelector('.To:not([hidden]) .To-kern')
                    // Sticker: das Cover auf der Bühne hüpft im Takt
                    : html.classList.contains('touch-sticker') ? document.querySelector('.Ts:not([hidden]) .Ts-buehne:not([hidden]) .Ts-cover-huelle') : null;
                return tk ? [tk] : [];
            }
            if (document.body?.classList.contains('is-orbit')) {
                const k = document.querySelector('.Orbit-leiste:not([hidden]) .Orbit-kern');
                if (k) return [k];
            }
            return [];
        },

        _darf() {
            const mp = window.Mediaplayer;
            if (!this.an() || window.Animationen?.ruhig?.()) return false;
            if (document.visibilityState === 'hidden') return false;
            return Boolean(mp?.audio && !mp.audio.paused && mp.tracks?.[mp.currentIndex]);
        },

        /** Startet/stoppt die Schleife. Wird regelmäßig und bei Ereignissen aufgerufen. */
        pruefen() {
            const kerne = this._darf() ? this._sichtbareKerne() : [];
            // Nicht mehr sichtbare Kerne aufräumen
            [...this.ziele.keys()].forEach(el => { if (!kerne.includes(el)) this._loesen(el); });
            kerne.forEach(el => { if (!this.ziele.has(el)) this._anbinden(el); });
            if (kerne.length && !RenderKern.isActive('orbit-takt')) {
                this.laeuft = true;
                // Im Render-Kern statt eigener rAF-Schleife: gleicher Frame wie alle anderen, FPS-Limit gilt,
                // und die Kosten tauchen im Debug-Menü auf.
                RenderKern.run('orbit-takt', (zeit, delta) => this._bild(zeit, delta), { priority: 65 });
            }
        },

        _anbinden(el) {
            const ring = !document.documentElement.classList.contains('quality-leistung') && !('taktOhneRing' in el.dataset);
            let canvas = null;
            if (ring) {
                canvas = document.createElement('canvas');
                canvas.className = 'Orbit-takt-ring';
                canvas.setAttribute('aria-hidden', 'true');
                el.append(canvas);
            }
            el.classList.add('im-takt');
            // Größe des Kerns merken statt pro Frame offsetWidth zu lesen: Das stand direkt nach den
            // style.setProperty-Schreibzugriffen und erzwang so jeden Frame ein komplettes Layout.
            const z = { canvas, ctx: canvas?.getContext('2d') || null, groesse: 0, kern: el.offsetWidth || 46, beobachter: null };
            if (typeof ResizeObserver === 'function') {
                z.beobachter = new ResizeObserver(([eintrag]) => {
                    const breite = eintrag?.borderBoxSize?.[0]?.inlineSize ?? eintrag?.contentRect?.width;
                    if (breite) z.kern = breite;
                });
                z.beobachter.observe(el);
            }
            this.ziele.set(el, z);
        },

        _loesen(el) {
            const z = this.ziele.get(el);
            z?.beobachter?.disconnect();
            z?.canvas?.remove();
            el.classList.remove('im-takt', 'takt-kiai');
            el.style.removeProperty('--takt');
            el.style.removeProperty('--takt-blitz');
            this.ziele.delete(el);
        },

        /** Hörbare Zeit in ms – glatt zwischen den currentTime-Sprüngen, abzüglich Ausgabe-Latenz. */
        _zeit(audio, jetzt) {
            const ct = audio.currentTime;
            if (ct !== this.uhr.ct) this.uhr = { ct, perf: jetzt };
            const ctx = window.Mediaplayer?.audioContext;
            const latenz = (ctx?.outputLatency || 0) + (ctx?.baseLatency || 0);
            return (ct + ((jetzt - this.uhr.perf) / 1000) * (audio.playbackRate || 1) - latenz) * 1000;
        },

        /** 0…1: wie stark gerade geschlagen wird. */
        _puls(track, ms, spektrum, frames = 1) {
            const timeline = track.beatmap && window.Osu?.timelineFor ? Osu.timelineFor(track.beatmap) : null;
            if (timeline?.length) {
                const p = Osu._stateAt(timeline, ms);
                if (p?.beatLength > 0) {
                    const beat = (ms - (p.beatOffset || 0)) / p.beatLength;
                    const n = Math.floor(beat);
                    const phase = beat - n;
                    const meter = p.meter || 4;
                    const erster = ((n % meter) + meter) % meter === 0;
                    const abfall = Math.exp(-phase * (p.beatLength < 330 ? 7 : 5));
                    return { puls: abfall * (erster ? 1 : 0.62), kiai: Boolean(p.kiai), beat: n, erster };
                }
            }
            // Ohne Beatmap: Bass-Schläge erkennen (Energie deutlich über dem gleitenden Schnitt)
            if (!spektrum) return { puls: 0, kiai: false };
            let summe = 0;
            for (let i = 2; i < 24; i++) summe += spektrum[i];
            const energie = summe / 22 / 255;
            const b = this.bass;
            // Pro Frame 6 % bei 60 Hz – über `frames` auf jeder Bildrate gleich schnell.
            b.schnitt += (energie - b.schnitt) * (1 - Math.pow(0.94, frames));
            const jetzt = performance.now();
            if (energie > b.schnitt * 1.18 + 0.03 && jetzt - b.zuletzt > 240) {
                b.puls = Math.min(1, 0.55 + (energie - b.schnitt) * 3);
                b.zuletzt = jetzt;
            } else {
                b.puls *= Math.pow(0.88, frames);
            }
            return { puls: b.puls, kiai: false };
        },

        _spektrum() {
            const analyser = window.Mediaplayer?.analyser;
            if (!analyser) return null;
            if (!this.daten || this.daten.length !== analyser.frequencyBinCount) this.daten = new Uint8Array(analyser.frequencyBinCount);
            try { analyser.getByteFrequencyData(this.daten); } catch { return null; }
            return this.daten;
        },

        _bild(jetzt, delta = 1 / 60) {
            if (!this._darf() || !this.ziele.size) {
                this.laeuft = false;
                // Erst nach diesem Frame neu prüfen: ein Neustart innerhalb der Aufgabe würde vom Kern sofort beendet.
                queueMicrotask(() => this.pruefen());
                return false;
            }
            const frames = delta * 60; // 1 bei 60 Hz, 0,42 bei 144 Hz
            const mp = window.Mediaplayer;
            const track = mp.tracks[mp.currentIndex];
            const ms = this._zeit(mp.audio, jetzt);
            const spektrum = this._spektrum();
            const { puls, kiai, beat = null, erster = false } = this._puls(track, ms, spektrum, frames);
            const wert = Math.max(0, Math.min(1, puls * (kiai ? 1.35 : 1)));
            const blitz = this._blitz(kiai, beat, erster, jetzt);

            // Ring-Balken: logarithmisch über ~40 Hz … 11 kHz, weich fallend, gespiegelt (links = rechts)
            if (spektrum) {
                const haelfte = BALKEN / 2;
                const max = Math.min(spektrum.length - 1, 2000);
                for (let i = 0; i < haelfte; i++) {
                    const von = Math.floor(8 * Math.pow(max / 8, i / haelfte));
                    const bis = Math.max(von + 1, Math.floor(8 * Math.pow(max / 8, (i + 1) / haelfte)));
                    let spitze = 0;
                    for (let k = von; k < bis; k++) spitze = Math.max(spitze, spektrum[k]);
                    const ziel = Math.pow(spitze / 255, 1.6) * (0.85 + i / haelfte * 0.6);
                    const alt = this.werte[i];
                    const neu = ziel > alt ? ziel : Math.max(ziel, alt - 0.035 * frames);
                    this.werte[i] = neu;
                    this.werte[BALKEN - 1 - i] = neu;
                }
            }

            this.ziele.forEach((z, el) => {
                el.style.setProperty('--takt', wert.toFixed(3));
                el.style.setProperty('--takt-blitz', blitz.toFixed(3));
                el.classList.toggle('takt-kiai', kiai);
                if (z.ctx) this._ring(z, el, wert, kiai, jetzt, blitz);
            });
            return true;
        },

        /** 0…1: weißer Kiai-Blitz – voll beim Kiai-Start, danach auf jedem Beat (Taktanfang stärker), schnell abklingend. */
        _blitz(kiai, beat, erster, jetzt) {
            const b = this.blitz;
            const dt = Math.min(200, Math.max(0, jetzt - (b.zeit || jetzt)));
            b.zeit = jetzt;
            b.wert *= Math.exp(-dt / 150);
            if (kiai && !b.kiai) b.wert = 1;
            else if (kiai && beat !== null && beat !== b.beat) b.wert = Math.max(b.wert, erster ? 0.55 : 0.3);
            b.kiai = kiai;
            b.beat = beat;
            if (!kiai && b.wert < 0.01) b.wert = 0;
            // Regler „Kiai-Blitzlicht“ (Standard 40 %) skaliert mit, 0 % schaltet den Blitz ab
            const regler = window.Osu?.kiaiFlash?.();
            const staerke = Number.isFinite(regler) ? Math.min(1.5, regler / 40) : 1;
            return Math.min(1, b.wert * staerke);
        },

        _ring(z, el, wert, kiai, jetzt, blitz = 0) {
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            const kern = z.kern || 46;
            const groesse = Math.round(kern * 2.3);
            if (z.groesse !== groesse * dpr) {
                z.groesse = groesse * dpr;
                z.canvas.width = z.canvas.height = groesse * dpr;
                z.canvas.style.width = z.canvas.style.height = `${groesse}px`;
                z.farbe = getComputedStyle(el).getPropertyValue('--orbit-akzent').trim() || '#bd82eb';
            }
            // Farbe selten neu lesen (Material You / Kontofarbe können wechseln)
            if (!z.farbeZeit || jetzt - z.farbeZeit > 1500) {
                z.farbe = getComputedStyle(el).getPropertyValue('--orbit-akzent').trim() || '#bd82eb';
                z.farbeZeit = jetzt;
            }
            const ctx = z.ctx;
            const s = z.groesse;
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, s, s);
            ctx.translate(s / 2, s / 2);
            ctx.rotate(jetzt / 9000); // langsames Drehen
            const r0 = (kern / 2) * dpr * (1 + wert * 0.07) + 2 * dpr;
            const laenge = (s / 2 - r0 - 1 * dpr);
            const breite = Math.max(1.5 * dpr, (2 * Math.PI * r0 / BALKEN) * 0.5);
            ctx.lineCap = 'round';
            ctx.lineWidth = breite;
            ctx.beginPath();
            for (let i = 0; i < BALKEN; i++) {
                const v = this.werte[i];
                if (v < 0.02) continue;
                const winkel = (i / BALKEN) * Math.PI * 2;
                const l = Math.max(1, v * laenge);
                const c = Math.cos(winkel);
                const sn = Math.sin(winkel);
                ctx.moveTo(c * r0, sn * r0);
                ctx.lineTo(c * (r0 + l), sn * (r0 + l));
            }
            ctx.strokeStyle = z.farbe;
            ctx.globalAlpha = kiai ? 0.85 : 0.6;
            ctx.stroke();
            if (blitz > 0.02) {
                // Kiai-Blitz: dieselben Balken weiß drüber, dazu ein feiner weißer Kreis am Kern
                ctx.strokeStyle = '#fff';
                ctx.globalAlpha = blitz * 0.75;
                ctx.stroke();
                ctx.beginPath();
                ctx.lineWidth = 2 * dpr;
                ctx.globalAlpha = blitz * 0.6;
                ctx.arc(0, 0, r0 - 1 * dpr, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        },

        init() {
            document.addEventListener('settings-template-ready', () => this._schalterBinden());
            document.addEventListener('DOMContentLoaded', () => this._schalterBinden(), { once: true });
            this._schalterBinden();
            // Billig: einmal pro halbe Sekunde schauen, ob Musik läuft und ein Kern zu sehen ist.
            window.setInterval(() => {
                const kerne = this._sichtbareKerne();
                if (!RenderKern.isActive('orbit-takt') || kerne.length !== this.ziele.size || kerne.some(k => !this.ziele.has(k))) this.pruefen();
            }, 500);
            document.addEventListener('play', () => this.pruefen(), true);
            document.addEventListener('visibilitychange', () => this.pruefen());
            window.addEventListener('astrie-animationen', () => this.pruefen());
        }
    };

    window.OrbitTakt = OrbitTakt;
    OrbitTakt.init();
})();
