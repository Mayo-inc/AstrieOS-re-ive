// Astrie framework – Messung (Schritt 1 des Plans): Ladezeit, Ziele und Render-Vergleich.
//
// - Ladezeit: Navigation Timing + Paint Timing + eigene Marke „astrie-bereit“ (Ladebildschirm weg).
// - Ziele: was „flüssig“ und „schnell geladen“ für AstrieOS heißt, mit Häkchen.
//   „Flüssig“ richtet sich nach dem Bildschirm: 60 Hz, 120 Hz, 144 Hz, 240 Hz … (oder dem FPS-Limit).
// - Render-Test: Kiai-Sterne und Visualizer-Balken je 4 s mit „Normale“ und „Astrie framework“,
//   gemessen werden Bildrate, ruckelnde Frames und JavaScript-Arbeit pro Frame.
// Angezeigt wird alles im Debug-Menü unter „Leistung“.
const AstrieMessung = {
    ZIELE: {
        bereitWiederholtMs: 1000,  // Ladebildschirm weg, ab dem zweiten Besuch
        bereitErstbesuchMs: 3000,  // Ladebildschirm weg, erster Besuch
        fpsAnteil: 0.95,           // Ø Bildrate ≥ 95 % der Bildschirm-Bildrate (bzw. des FPS-Limits)
        ruckelnAnteil: 0.05,       // höchstens 5 % Frames, die länger als 1,5 Bilder dauern (60 Hz: 25 ms)
        ruckelnFaktor: 1.5,
        jsArbeitAnteil: 0.5,       // Ø JavaScript-Arbeit pro Frame ≤ halbes Bild-Budget …
        jsArbeitMs: 4              // … und nie mehr als 4 ms
    },
    TEST_MS: 4000,

    letzterTest: null,
    laeuft: false,
    bildschirm: null,              // { hz, ms } – gemessen, siehe bildschirmMessen()

    // ------------------------------------------------------------------ Bildschirm

    // Bildrate des Bildschirms: eigene rAF-Schleife (nicht der Render-Kern, der ein FPS-Limit haben kann).
    // Gezählt werden die schnellen Frames (20 %-Quantil), damit ein einzelner Hänger das Ergebnis nicht senkt.
    bildschirmMessen(frames = 40) {
        if (this._bildschirmLaeuft) return this._bildschirmLaeuft;
        this._bildschirmLaeuft = new Promise(resolve => {
            const abstaende = [];
            let vorher = 0;
            const schritt = time => {
                if (vorher) abstaende.push(time - vorher);
                vorher = time;
                if (abstaende.length < frames && !document.hidden) return requestAnimationFrame(schritt);
                this._bildschirmLaeuft = null;
                if (abstaende.length < 10) return resolve(this.bildschirm);
                const sortiert = abstaende.sort((a, b) => a - b);
                const ms = Math.max(2, sortiert[Math.floor(sortiert.length * 0.2)]);
                this.bildschirm = { hz: Math.round(1000 / ms), ms };
                resolve(this.bildschirm);
            };
            requestAnimationFrame(schritt);
        });
        return this._bildschirmLaeuft;
    },

    // Wogegen gemessen wird: Bildschirm-Bildrate, gedeckelt durch ein gesetztes FPS-Limit.
    zielBild() {
        const hz = this.bildschirm?.hz || 60;
        const limit = window.RenderKern?.fpsLimit || 0;
        const fps = limit ? Math.min(limit, hz) : hz;
        const ms = 1000 / fps;
        return {
            hz,
            fps,
            gemessen: Boolean(this.bildschirm),
            fpsMin: fps * this.ZIELE.fpsAnteil,
            ruckelnMs: ms * this.ZIELE.ruckelnFaktor,
            jsMaxMs: Math.min(this.ZIELE.jsArbeitMs, ms * this.ZIELE.jsArbeitAnteil)
        };
    },

    // ------------------------------------------------------------------ Ladezeit

    ladezeit() {
        const nav = performance.getEntriesByType('navigation')[0];
        const paint = name => performance.getEntriesByName(name)[0]?.startTime ?? null;
        const bereit = performance.getEntriesByName('astrie-bereit')[0]?.startTime ?? null;
        const resources = performance.getEntriesByType('resource');
        let netz = 0;
        let gesamt = 0;
        let ausCache = 0;
        resources.forEach(entry => {
            netz += entry.transferSize || 0;
            gesamt += entry.decodedBodySize || 0;
            // transferSize 0 bei vorhandenem Inhalt = aus Browser-Cache oder Service Worker.
            if (!entry.transferSize && entry.decodedBodySize) ausCache += 1;
        });
        const groesste = [...resources]
            .sort((a, b) => (b.decodedBodySize || 0) - (a.decodedBodySize || 0))
            .slice(0, 6)
            .map(entry => ({ name: this._kurzname(entry.name), bytes: entry.decodedBodySize || 0, ms: entry.duration }));
        const langsamste = [...resources]
            .sort((a, b) => b.duration - a.duration)
            .slice(0, 6)
            .map(entry => ({ name: this._kurzname(entry.name), bytes: entry.decodedBodySize || 0, ms: entry.duration }));
        return {
            wiederholt: Boolean(navigator.serviceWorker?.controller) || (resources.length > 0 && ausCache / resources.length > 0.5),
            serviceWorker: Boolean(navigator.serviceWorker?.controller),
            ttfb: nav ? nav.responseStart : null,
            domFertig: nav ? nav.domContentLoadedEventEnd : null,
            load: nav ? nav.loadEventEnd || null : null,
            fcp: paint('first-contentful-paint'),
            bereit,
            anfragen: resources.length + 1,
            ausCache,
            bytesNetz: netz + (nav?.transferSize || 0),
            bytesGesamt: gesamt + (nav?.decodedBodySize || 0),
            groesste,
            langsamste
        };
    },

    _kurzname(url) {
        try {
            const path = decodeURIComponent(new URL(url).pathname);
            return path.length > 42 ? `…${path.slice(-40)}` : path;
        } catch {
            return url;
        }
    },

    // ------------------------------------------------------------------ Render-Test

    // Läuft nacheinander: Kiai (Normale, Astrie) und Balken (Normale, Astrie). onFortschritt(text) für die Anzeige.
    async renderTest(onFortschritt = () => {}) {
        if (this.laeuft) return this.letzterTest;
        this.laeuft = true;
        const vorher = AstrieRender.mode;
        const ergebnisse = [];
        const modi = AstrieRender.supported() ? ['normal', 'astrie'] : ['normal'];
        try {
            onFortschritt('Bildschirm messen …');
            await this.bildschirmMessen();
            for (const szene of ['kiai', 'balken']) {
                for (const modus of modi) {
                    onFortschritt(`${szene === 'kiai' ? 'Kiai-Sterne' : 'Visualizer-Balken'} · ${AstrieRender.LABELS[modus]} …`);
                    AstrieRender.mode = modus;
                    // Kurz warten, damit der Wechsel (neues Canvas) nicht in die Messung fällt.
                    await this._warten(300);
                    ergebnisse.push({ szene, modus, ...(await (szene === 'kiai' ? this._kiaiSzene() : this._balkenSzene())) });
                }
            }
        } finally {
            AstrieRender.mode = vorher;
            AstrieRender._renderControls();
            this.laeuft = false;
        }
        this.letzterTest = { zeit: new Date(), ziel: this.zielBild(), ergebnisse };
        onFortschritt('Fertig');
        return this.letzterTest;
    },

    _warten(ms) {
        return new Promise(resolve => window.setTimeout(resolve, ms));
    },

    // Misst Frame-Abstände und JS-Arbeit des Render-Kerns, solange `schritt()` true liefert.
    _messen(schritt) {
        return new Promise(resolve => {
            const abstaende = [];
            const arbeit = [];
            let vorher = 0;
            const start = performance.now();
            RenderKern.run('astrie-messung', time => {
                if (vorher) {
                    abstaende.push(time - vorher);
                    arbeit.push(RenderKern.stats.lastWork);
                }
                vorher = time;
                const weiter = performance.now() - start < this.TEST_MS && schritt(time) !== false;
                if (!weiter) resolve(this._auswerten(abstaende, arbeit));
                return weiter;
            }, { priority: 0 });
        });
    },

    _auswerten(abstaende, arbeit) {
        if (!abstaende.length) return { fps: 0, ruckeln: 1, jsArbeit: 0, p95: 0, frames: 0 };
        const { ruckelnMs } = this.zielBild();
        const summe = abstaende.reduce((a, b) => a + b, 0);
        const sortiert = [...abstaende].sort((a, b) => a - b);
        return {
            frames: abstaende.length,
            fps: 1000 / (summe / abstaende.length),
            p95: sortiert[Math.floor(sortiert.length * 0.95)],
            ruckeln: abstaende.filter(ms => ms > ruckelnMs).length / abstaende.length,
            // lastWork ist die Arbeit des VORIGEN Frames inkl. aller Aufgaben – also auch des Effekts.
            jsArbeit: arbeit.reduce((a, b) => a + b, 0) / Math.max(1, arbeit.length)
        };
    },

    // Viele Sterne (Stil „wellen“, ohne Blitz): alle 0,5 s je eine Fontäne links und rechts mit 260 Sternen.
    async _kiaiSzene() {
        const osu = window.Osu;
        if (!osu) return { fehlt: 'osu!-Engine nicht geladen' };
        const backup = { effect: osu.effect, range: osu.kiaiStarRange, style: osu.fx.style, announce: osu._announce };
        osu.effect = key => key === 'starFountains';
        osu.kiaiStarRange = () => ({ min: 260, max: 260 });
        osu._announce = () => {};
        osu.fx.style = 'wellen';
        let naechste = 0;
        try {
            return await this._messen(time => {
                if (time >= naechste) {
                    osu._burst('left', 1, 1.2);
                    osu._burst('right', 1, 1.2);
                    naechste = time + 500;
                }
            });
        } finally {
            Object.assign(osu, { effect: backup.effect, kiaiStarRange: backup.range, _announce: backup.announce });
            osu.fx.style = backup.style;
            osu.fx.spawners = [];
            osu.fx.particles = [];
        }
    },

    // 256 Balken über die ganze Breite (wie der Desktop-Visualizer), Höhen per Sinus statt Musik.
    async _balkenSzene() {
        let canvas = document.createElement('canvas');
        canvas.className = 'Astrie-messung-balken';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.cssText = 'position:fixed;left:0;right:0;bottom:0;width:100%;height:180px;z-index:20;pointer-events:none';
        document.body.append(canvas);
        const count = 256;
        const heights = new Float32Array(count);
        const gpu = AstrieRender.useGpu();
        try {
            return await this._messen(time => {
                const dpr = window.devicePixelRatio || 1;
                const width = Math.round(canvas.clientWidth * dpr);
                const height = Math.round(canvas.clientHeight * dpr);
                if (canvas.width !== width || canvas.height !== height) {
                    canvas.width = width;
                    canvas.height = height;
                }
                for (let i = 0; i < count; i++) heights[i] = 0.5 + 0.45 * Math.sin(time / 180 + i * 0.21) * Math.cos(time / 410 + i * 0.05);
                const gap = Math.max(1, Math.round(2 * dpr));
                const barWidth = Math.max(1, (width - gap * (count - 1)) / count);
                const surface = AstrieRender.barCanvas(canvas, gpu);
                canvas = surface.canvas;
                if (surface.layer) {
                    surface.layer.draw({ width, height, count, barWidth, gap, thickness: height, length: width, heights, colors: null });
                } else {
                    const context = surface.context;
                    context.clearRect(0, 0, width, height);
                    for (let i = 0; i < count; i++) {
                        const h = heights[i] * height;
                        context.fillStyle = `hsl(${260 + i / count * 80} 85% 78%)`;
                        context.fillRect(i * (barWidth + gap), height - h, barWidth, h);
                    }
                }
            });
        } finally {
            canvas.remove();
        }
    },

    // ------------------------------------------------------------------ Ziele

    // [{ name, wert, ziel, ok }] – ok = null, wenn noch nicht messbar.
    ziele() {
        const lade = this.ladezeit();
        const ziel = this.ZIELE;
        const liste = [];
        const ms = value => value == null ? '—' : `${Math.round(value)} ms`;
        const bereitZiel = lade.wiederholt ? ziel.bereitWiederholtMs : ziel.bereitErstbesuchMs;
        liste.push({
            name: `Ladezeit (${lade.wiederholt ? 'wiederholter Besuch' : 'erster Besuch'})`,
            wert: ms(lade.bereit),
            ziel: `< ${bereitZiel} ms`,
            ok: lade.bereit == null ? null : lade.bereit < bereitZiel
        });
        const test = this.letzterTest?.ergebnisse || [];
        // Ziel des letzten Tests (Bildschirm/Limit von damals), sonst das aktuelle.
        const bild = this.letzterTest?.ziel || this.zielBild();
        liste.push({
            name: 'Bildschirm',
            wert: bild.gemessen ? `${bild.hz} Hz` : 'noch nicht gemessen (60 Hz angenommen)',
            ziel: window.RenderKern?.fpsLimit ? `${bild.fps} FPS (Limit)` : `${bild.fps} FPS`,
            ok: bild.gemessen ? true : null
        });
        const besterLauf = szene => {
            const laeufe = test.filter(lauf => lauf.szene === szene && lauf.fps);
            return laeufe.sort((a, b) => b.fps - a.fps)[0] || null;
        };
        [['kiai', 'Kiai-Sterne'], ['balken', 'Visualizer']].forEach(([szene, name]) => {
            const lauf = besterLauf(szene);
            liste.push({
                name: `${name} flüssig`,
                wert: lauf ? `${Math.round(lauf.fps)} FPS · ${Math.round(lauf.ruckeln * 100)} % Ruckler · JS ${lauf.jsArbeit.toFixed(1)} ms · ${AstrieRender.LABELS[lauf.modus]}` : 'Render-Test starten',
                ziel: `≥ ${Math.floor(bild.fpsMin)} FPS, ≤ ${ziel.ruckelnAnteil * 100} % Ruckler (> ${bild.ruckelnMs.toFixed(1)} ms), JS ≤ ${bild.jsMaxMs.toFixed(1)} ms`,
                ok: lauf ? lauf.fps >= bild.fpsMin && lauf.ruckeln <= ziel.ruckelnAnteil && lauf.jsArbeit <= bild.jsMaxMs : null
            });
        });
        return liste;
    }
};

window.AstrieMessung = AstrieMessung;
// Einmal nach dem Start (wenn der Browser Luft hat) die Bildrate messen, damit die Ziele stimmen.
if (window.RenderKern?.nachStart) RenderKern.nachStart(() => AstrieMessung.bildschirmMessen(), 1500);
