/* Orbit – Fenster mit Schwung werfen.
 *
 * Wer ein Fenster an der Titelleiste schnell zieht und dabei loslässt, wirft es: Das Fenster gleitet mit
 * Reibung weiter und prallt an den Bildschirmrändern ab (oben, links, rechts und über der Leiste).
 * Fliegt es mit Schwung nach unten und trifft dabei ein Sternbild in der Leiste, landet es dort („Korbwurf“).
 * Ein Griff ins fliegende Fenster fängt es auf. Gekachelte Sternbilder und „weniger Bewegung“ werfen nicht.
 *
 * Ereignisse für Erfolge: window 'astrie-orbit' mit detail.art = 'fenster-wurf' { abpraller } · 'fenster-korb'.
 * Erweitert window.Orbit (Orbit.js und Orbit_sternbilder.js müssen vorher geladen sein). */
(() => {
    const Orbit = window.Orbit;
    if (!Orbit) return;

    const WURF_AB = 850;          // px/s beim Loslassen, darunter bleibt das Fenster einfach liegen
    const MAX_TEMPO = 4200;       // px/s
    const REIBUNG = 3.1;          // 1/s – wie schnell ein Fenster ausrollt
    const ABPRALL = 0.6;          // Anteil der Geschwindigkeit nach einem Randtreffer
    const RUHE = 45;              // px/s, darunter ist der Flug vorbei
    const PROBEN_MS = 90;         // so weit zurück zählt die Wurfbewegung
    const KORB_AB = 520;          // px/s nach unten, um in ein Sternbild zu fallen
    const FEDER = 28;             // 1/s² – zieht ein Fenster zurück ins Bild, das außerhalb liegt

    const wm = () => window.WindowManager;
    const ton = (name, tempo = 1, lautstaerke) => {
        if (typeof Sound === 'undefined') return;
        lautstaerke == null ? Sound.play(name, tempo) : Sound.play(name, tempo, lautstaerke);
    };
    const reduziert = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const beide = (win, fn) => { fn(win.outline); fn(win.content); };

    Object.assign(Orbit, {
        wfProben: [],
        wfFlug: null,

        // ------------------------------------------------------------------ Ziehen beobachten

        /** Jede Zeigerbewegung beim Verschieben zählt (nicht nur eine pro Bild) – so stimmt das Tempo auch bei wenig FPS. */
        _wfZiehen(event) {
            const aktion = wm()?._interaction;
            if (!aktion || aktion.type !== 'move' || aktion.pointerId !== event.pointerId) return;
            if (this._wfId !== aktion.id) {
                this._wfId = aktion.id;
                // Wo am Fenster wurde gegriffen? (bleibt beim Flug die „Hand“)
                this._wfGriff = { x: aktion.startX - aktion.pos.x, y: aktion.startY - aktion.pos.y };
                this.wfProben = [];
            }
            const jetzt = performance.now();
            this.wfProben.push({ t: jetzt, x: event.clientX, y: event.clientY });
            while (this.wfProben.length > 2 && jetzt - this.wfProben[0].t > PROBEN_MS) this.wfProben.shift();
        },

        /** Tempo der letzten Bewegung – gemessen am Moment des Loslassens (nicht später, Layout kann dauern). */
        _wfTempo() {
            const jetzt = this._wfLos || performance.now();
            const proben = this.wfProben.filter(p => jetzt - p.t <= PROBEN_MS);
            // Zuletzt stillgehalten → kein Wurf
            if (proben.length < 2 || jetzt - proben[proben.length - 1].t > 60) return { vx: 0, vy: 0 };
            const a = proben[0];
            const b = proben[proben.length - 1];
            const dt = Math.max(16, b.t - a.t) / 1000;
            let vx = (b.x - a.x) / dt;
            let vy = (b.y - a.y) / dt;
            const tempo = Math.hypot(vx, vy);
            if (tempo > MAX_TEMPO) {
                vx *= MAX_TEMPO / tempo;
                vy *= MAX_TEMPO / tempo;
            }
            return { vx, vy };
        },

        _wfAbgelegt({ id, type, x, y, startPos }) {
            // Tempo zuerst, bevor irgendetwas das Layout abfragt
            const { vx, vy } = this._wfTempo();
            this._wfId = null;
            this._wfLos = 0;
            this.wfProben = [];
            if (type !== 'move' || reduziert()) return;
            const win = wm()?.windows[id];
            if (!win || win.state === 'maximized' || win.minimized) return;
            // Auf ein Sternbild abgelegt? Das erledigt Orbit_sternbilder.js.
            if (this._sbUnter?.(x, y)) return;
            if (this.sternbild?.(this.zuordnung?.get(id))?.kacheln) return;
            if (Math.hypot(vx, vy) < WURF_AB) return;
            this._wfStarten(win, vx, vy, startPos);
        },

        // ------------------------------------------------------------------ Flug

        _wfStarten(win, vx, vy, startPos) {
            this._wfStopp();
            const griff = this._wfGriff || { x: win.size.w / 2, y: win.headerHeight / 2 };
            this.wfFlug = {
                id: win.id, vx, vy, abpraller: 0,
                x: win.pos.x, y: win.pos.y,
                start: { ...win.pos },          // Position beim Loslassen (Bezug für translate)
                vorWurf: startPos ? { ...startPos } : { ...win.pos }, // vor dem Ziehen – für den Korbwurf
                griff, zeit: performance.now(), beginn: performance.now()
            };
            beide(win, node => node.classList.add('orbit-fliegt'));
            ton('default-hover', 0.8 + Math.min(0.6, Math.hypot(vx, vy) / 6000));
            RenderKern.run('orbit-wurf', () => this._wfSchritt(), { priority: 20 });
        },

        _wfWaende(win) {
            const bounds = wm()._availableBounds();
            const hoehe = win.headerHeight + win.size.h;
            const xMax = bounds.width - win.size.w;
            const yMax = bounds.height - hoehe;
            return {
                xMin: Math.min(0, xMax), xMax: Math.max(0, xMax),
                yMin: 0, yMax: Math.max(0, yMax)
            };
        },

        _wfSchritt() {
            const flug = this.wfFlug;
            const win = flug && wm()?.windows[flug.id];
            if (!flug || !win || win.minimized || win.state === 'maximized' || !this.aktiv) {
                this._wfStopp();
                return false;
            }
            const jetzt = performance.now();
            const dt = Math.min(0.05, (jetzt - flug.zeit) / 1000);
            flug.zeit = jetzt;
            const daempfung = Math.exp(-REIBUNG * dt);
            flug.vx *= daempfung;
            flug.vy *= daempfung;
            const vorher = { x: flug.x, y: flug.y };
            flug.x += flug.vx * dt;
            flug.y += flug.vy * dt;

            const w = this._wfWaende(win);
            // Unten wartet die Leiste: mit Schwung über einem Sternbild → hinein damit
            if (flug.y > w.yMax && flug.vy > KORB_AB && this._wfKorb(win, flug)) return false;
            // Abprall: War das Fenster eben noch im Bild, wird es an der Wand gespiegelt (kein Überstehen).
            // Lag es schon außerhalb (z. B. halb aus dem Bild geworfen), zieht eine Feder es weich zurück.
            let treffer = 0;
            const achse = (pos, alt, v, min, max) => {
                if (pos < min && alt >= min - 0.5) {
                    v = Math.abs(v) * ABPRALL;
                    pos = min + (min - pos) * ABPRALL;
                    treffer = Math.max(treffer, v);
                } else if (pos > max && alt <= max + 0.5) {
                    v = -Math.abs(v) * ABPRALL;
                    pos = max - (pos - max) * ABPRALL;
                    treffer = Math.max(treffer, -v);
                } else if (pos < min) {
                    if (v < 0) v = -v * ABPRALL;
                    v += (min - pos) * FEDER * dt;
                } else if (pos > max) {
                    if (v > 0) v = -v * ABPRALL;
                    v -= (pos - max) * FEDER * dt;
                }
                return [pos, v];
            };
            [flug.x, flug.vx] = achse(flug.x, vorher.x, flug.vx, w.xMin, w.xMax);
            [flug.y, flug.vy] = achse(flug.y, vorher.y, flug.vy, w.yMin, w.yMax);
            if (treffer > 60) {
                flug.abpraller += 1;
                ton('notch-tick', 0.9 + Math.random() * 0.3, Math.min(0.5, 0.08 + treffer / 4000));
            }

            win.pos = { x: Math.round(flug.x), y: Math.round(flug.y) };
            const versatz = `${win.pos.x - flug.start.x}px ${win.pos.y - flug.start.y}px`;
            beide(win, node => { node.style.translate = versatz; });
            this._wfZielZeigen(win, flug);

            const drin = flug.x >= w.xMin - 1 && flug.x <= w.xMax + 1 && flug.y >= w.yMin - 1 && flug.y <= w.yMax + 1;
            if ((Math.hypot(flug.vx, flug.vy) < RUHE && drin) || jetzt - flug.beginn > 6000) {
                this._wfStopp();
                return false;
            }
            return true;
        },

        /** Hand (Griffpunkt) über einem Sternbild? Während des Flugs nach unten leuchtet es schon auf. */
        _wfZielUnter(win, flug) {
            const leiste = this.leiste?.getBoundingClientRect();
            if (!leiste) return null;
            const handX = flug.x + flug.griff.x;
            const knoepfe = [...(this.sbLeiste?.querySelectorAll('.Orbit-sb') || [])];
            return knoepfe.find(k => {
                const r = k.getBoundingClientRect();
                return handX >= r.left - 14 && handX <= r.right + 14 && k.dataset.id !== this.zuordnung?.get(win.id);
            }) || null;
        },

        _wfZielZeigen(win, flug) {
            const nahe = flug.vy > KORB_AB && flug.y > this._wfWaende(win).yMax - 160;
            const ziel = nahe ? this._wfZielUnter(win, flug) : null;
            this.sbLeiste?.querySelectorAll('.Orbit-sb.ziel').forEach(k => { if (k !== ziel) k.classList.remove('ziel'); });
            ziel?.classList.add('ziel');
        },

        _wfKorb(win, flug) {
            const knopf = this._wfZielUnter(win, flug);
            if (!knopf) return false;
            const sbId = knopf.dataset.id;
            this.wfFlug = null;
            RenderKern.stop?.('orbit-wurf');
            knopf.classList.remove('ziel');
            // Ins Sternbild „fallen“: schrumpfen Richtung Leiste, dann am alten Platz im neuen Sternbild ablegen.
            const r = knopf.getBoundingClientRect();
            const mitte = { x: flug.x + win.size.w / 2, y: flug.y + (win.headerHeight + win.size.h) / 2 };
            const nach = `${win.pos.x - flug.start.x + (r.left + r.width / 2 - mitte.x) * 0.6}px ${win.pos.y - flug.start.y + 120}px`;
            beide(win, node => {
                node.classList.add('orbit-korb');
                node.style.translate = nach;
            });
            ton('menu-open', 1.25);
            window.setTimeout(() => {
                if (!wm()?.windows[win.id]) return;
                beide(win, node => {
                    node.classList.remove('orbit-fliegt', 'orbit-korb');
                    node.style.translate = '';
                });
                wm()._setGeometry(win, flug.vorWurf, win.size);
                this.fensterVerschieben?.(win.id, sbId);
                window.dispatchEvent(new CustomEvent('astrie-orbit', { detail: { art: 'fenster-korb' } }));
            }, 280);
            return true;
        },

        /** Flug beenden und die Position fest übernehmen (wie nach dem Ziehen). */
        _wfStopp() {
            const flug = this.wfFlug;
            this.wfFlug = null;
            RenderKern.stop?.('orbit-wurf');
            this.sbLeiste?.querySelectorAll('.Orbit-sb.ziel').forEach(k => k.classList.remove('ziel'));
            const win = flug && wm()?.windows[flug.id];
            if (!win) return;
            // in den Bereich, den der WindowManager auch beim Ziehen erlaubt
            const m = wm();
            const bounds = m._availableBounds();
            win.pos = {
                x: m._clamp(win.pos.x, m.edgePadding - win.size.w + 96, bounds.width - 96),
                y: m._clamp(win.pos.y, 0, bounds.height - win.headerHeight)
            };
            m._setGeometry(win, win.pos, win.size);
            beide(win, node => {
                node.style.translate = '';
                node.classList.remove('orbit-fliegt');
            });
            window.dispatchEvent(new CustomEvent('astrie-orbit', { detail: { art: 'fenster-wurf', abpraller: flug.abpraller } }));
        }
    });

    // ------------------------------------------------------------------ Einhängen

    const nurOrbit = fn => event => { if (Orbit.aktiv && event.detail) fn(event.detail); };
    document.addEventListener('pointermove', event => { if (Orbit.aktiv) Orbit._wfZiehen(event); }, { passive: true });
    // Zeitpunkt des Loslassens merken (Capture: vor dem WindowManager, der beim Loslassen ablegt)
    window.addEventListener('pointerup', () => { if (Orbit._wfId) Orbit._wfLos = performance.now(); }, true);
    window.addEventListener('pointercancel', () => { if (Orbit._wfId) Orbit._wfLos = performance.now(); }, true);
    window.addEventListener('astrie-window-dropped', nurOrbit(d => Orbit._wfAbgelegt(d)));
    // Ins fliegende Fenster greifen: auffangen, bevor der WindowManager die Position liest
    document.addEventListener('pointerdown', event => {
        const flug = Orbit.wfFlug;
        const win = flug && wm()?.windows[flug.id];
        if (win && (win.outline.contains(event.target) || win.content.contains(event.target))) Orbit._wfStopp();
    }, true);
    ['astrie-window-closed', 'astrie-window-minimized', 'astrie-window-state-changed'].forEach(name => window.addEventListener(name, event => {
        if (Orbit.wfFlug && event.detail?.id === Orbit.wfFlug.id) Orbit._wfStopp();
    }));
    window.addEventListener('astrie-orbit', event => {
        if (event.detail?.art === 'sternbild' && Orbit.wfFlug) Orbit._wfStopp();
    });
    window.addEventListener('resize', () => Orbit.wfFlug && Orbit._wfStopp());
    const anwenden = Orbit.anwenden;
    Orbit.anwenden = function (modus) {
        anwenden.call(this, modus);
        if (!this.aktiv && this.wfFlug) this._wfStopp();
    };
})();
