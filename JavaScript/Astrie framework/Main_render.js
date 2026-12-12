// Astrie framework – eigene Render-Schicht über dem Browser.
//
// Schritt 1: GPU-Ebene (WebGL2) für Effekte. Statt jeden Stern einzeln mit save/rotate/drawImage auf ein
// 2D-Canvas zu malen, landen alle Sterne in einem Puffer und werden mit einem einzigen Draw-Call
// gezeichnet (Instancing). Blitzlicht und Randglühen sind ein Shader über den ganzen Bildschirm statt
// zwei Canvas-Verläufe pro Frame.
//
// Schritt 2: Visualizer-Balken (Mediaplayer + Audio-Fenster) ebenfalls auf der GPU: alle Balken eines
// Canvas in einem Draw-Call, Farbverlauf im Shader statt Canvas-Gradient.
//
// Schritt 3: osu!-Gameplay im Mediaplayer: Kreise, Slider, Approach-Circles, Zahlen und Skin-Bilder in zwei
// Draw-Calls statt dutzender DOM-Elemente. Skin-Bilder und Zahlen liegen zusammen in einer Textur (Atlas).
//
// Einstellungen › Display › „Web-Render“: „Normale“ (2D-Canvas wie bisher) oder „Astrie framework“ (GPU).
// Ohne WebGL2 fällt alles still auf „Normale“ zurück.
//
// Ein Kontext für alle: ALLE Ebenen zeichnen mit EINEM WebGL2-Kontext auf einem unsichtbaren OffscreenCanvas.
// Nach jedem Bild wird es als ImageBitmap an das sichtbare Canvas der Ebene weitergereicht („bitmaprenderer“,
// ohne Kopie auf der CPU). Shader gibt es nur einmal, und das Kontext-Limit der Browser (Chrome 16) spielt keine
// Rolle mehr. Die sichtbaren Canvases bleiben normale Elemente in ihren Fenstern (Überlappen, Tiling …).
// Wohin eine Ebene zeichnet, kapselt ihr „Ziel“: AstrieZielGemeinsam (Standard) oder AstrieZielEigen
// (Rückfall ohne OffscreenCanvas: ein Kontext pro Canvas, höchstens MAX_KONTEXTE, darüber 2D).
// Verliert der Kontext sich (Treiber-Reset, Speicher), melden alle Ebenen `lost`, die Aufrufer legen sie neu an,
// und es gibt einen frischen Kontext. Erst nach VERLUST_GRENZE Verlusten in kurzer Zeit → „Normale“.
// Selbsttest: Nicht jeder Browser reicht das Bild billig weiter – Firefox kopiert es über die CPU zurück
// (gemessen: ~7 ms für einen Visualizer-Streifen, ~17 ms für den ganzen Bildschirm). Die ersten Übergaben werden
// gemessen; sind sie langsamer als UEBERGABE_MAX_MS, wechselt AstrieOS auf „je Canvas ein Kontext“ und merkt sich
// das pro Browser-Version (localStorage), damit der Test nicht jedes Mal läuft.
const AstrieRender = {
    MODES: ['normal', 'astrie'],
    LABELS: { normal: 'Normale', astrie: 'Astrie framework' },

    mode: 'normal',
    GEMEINSAM: true,               // ein Kontext für alle Ebenen (wenn der Browser OffscreenCanvas kann)
    MAX_KONTEXTE: 12,              // nur im Rückfall (Kontext je Canvas): unter Chromes Grenze von 16
    VERLUST_GRENZE: [3, 30000],    // so viele Kontextverluste in so vielen ms → GPU für diese Sitzung aus
    _supported: null,
    _ebenen: new Set(),            // alle lebenden GPU-Ebenen
    _szenen3d: new Set(),          // 3D-Szenen (Szene3d.js): je ein eigener Kontext von Three.js
    _gpu: null,                    // der gemeinsame Kontext: { canvas (OffscreenCanvas), gl, verloren, gezaehlt }
    UEBERGABE_MAX_MS: 1.5,         // Median der Bildübergabe; darüber ist „je Canvas“ schneller
    UEBERGABE_PROBEN: 30,
    UEBERGABE_SPEICHER: 'astrieos.gpu.uebergabe',
    // Ob die Übergabe schnell ist, hängt nicht nur am Browser, sondern auch daran, ob er die GPU zum Zusammensetzen
    // benutzt (Firefox: „WebRender“ oder „WebRender (Software)“). Das sieht JavaScript nicht, und die Browser-Version
    // ändert sich dabei nicht. Darum gilt ein „langsam“ nur einen Tag, ein „schnell“ 30 Tage, dann wird neu gemessen.
    UEBERGABE_GUELTIG_MS: { langsam: 24 * 3600 * 1000, schnell: 30 * 24 * 3600 * 1000 },
    _uebergabe: [],
    _gemeinsamAus: '',             // Grund, warum der gemeinsame Kontext für diesen Browser aus ist
    _verluste: [],
    _verlusteGesamt: 0,
    _ohneGpuGrund: '',
    _barLayers: new WeakMap(),
    _colors: new Map(),
    // Vollbild-Ebenen mit backdrop-filter. Ist eine davon offen, muss der Browser bei JEDER Änderung darunter den
    // ganzen Bildschirm neu weichzeichnen (gemessen: Kiai-Sterne unter offenen Einstellungen 24 statt 59 FPS). Effekte fragen verdeckt() und zeichnen solange nicht.
    VERDECKT: [
        '.Einstellungen-placeholder.Open:not(.Of-im-fenster)',
        '.PLaceholder-nutzercenter.Open:not(.Of-im-fenster)',
        '.On.Open:not(.Of-im-fenster)',
        '.Orbit-kern-ebene.Open'
    ],
    _verdeckt: { frame: -1, zeit: 0, wert: false },

    init() {
        this._uebergabeLaden();
        const saved = typeof Nutzerspeicher !== 'undefined' ? Nutzerspeicher.getSetting('webRender', 'normal') : 'normal';
        this.mode = this.MODES.includes(saved) ? saved : 'normal';
        document.addEventListener('click', event => {
            const option = event.target.closest?.('[data-web-render]');
            if (option) this.setMode(option.dataset.webRender);
        });
        document.addEventListener('settings-template-ready', () => this._renderControls());
        this._renderControls();
        if (window.RenderKern?.nachStart) RenderKern.nachStart(() => this.uebergabeVorabTesten(), 1500);
    },

    setMode(mode) {
        this.mode = this.MODES.includes(mode) ? mode : 'normal';
        if (typeof Nutzerspeicher !== 'undefined') Nutzerspeicher.setSetting('webRender', this.mode);
        const menu = document.querySelector('.Einstellungen-render-display');
        if (menu?.classList.contains('Open')) {
            menu.classList.remove('Open');
            if (typeof Sound !== 'undefined') Sound.play('menu-close');
        }
        window.dispatchEvent(new CustomEvent('astrie-render-change', { detail: { mode: this.mode, gpu: this.useGpu() } }));
        this._renderControls();
        if (this.mode === 'astrie') window.setTimeout(() => this.uebergabeVorabTesten(), 300);
    },

    /** Für Debug-Menü und Messung: Wie geht es der GPU-Ebene? */
    status() {
        this._aufraeumen();
        const gemeinsam = this._gemeinsamMoeglich();
        return {
            gpu: this.useGpu(),
            gemeinsam,
            gemeinsamAus: this._gemeinsamAus,
            ebenen: this._ebenen.size,
            kontexte: gemeinsam ? (this._gpu && !this._gpu.verloren && !this._gpu.gl.isContextLost() ? 1 : 0) : this._ebenen.size,
            szenen3d: this._szenen3d.size,
            max: gemeinsam ? 1 : this.MAX_KONTEXTE,
            verluste: this._verlusteGesamt,
            grund: this._ohneGpuGrund
        };
    },

    /**
     * Liegt gerade eine Vollbild-Unschärfe über dem Desktop (Einstellungen, Nutzercenter, Kern-Palette)?
     * Einmal pro Frame geprüft. Mods und eigene Effekte können weitere Selektoren in VERDECKT eintragen.
     */
    verdeckt() {
        const frame = window.RenderKern?.stats?.frames ?? -1;
        const jetzt = performance.now();
        if (this._verdeckt.frame === frame && jetzt - this._verdeckt.zeit < 50) return this._verdeckt.wert;
        let wert = false;
        try { wert = Boolean(document.querySelector(this.VERDECKT.join(', '))); } catch { /* ungültiger Selektor */ }
        this._verdeckt = { frame, zeit: jetzt, wert };
        return wert;
    },

    /** Pixeldichte für Vollbild-Effekte: so scharf wie der Bildschirm, aber gedeckelt nach Grafikqualität. */
    effektDpr() {
        const bildschirm = window.devicePixelRatio || 1;
        const deckel = window.RenderQualitaet?.profile?.().effektDpr ?? 2;
        return Math.max(0.5, Math.min(bildschirm, deckel));
    },

    // ------------------------------------------------------------------ Ebenen & Kontexte

    /**
     * Legt eine GPU-Ebene an, wenn das Kontext-Budget es erlaubt.
     * → { layer } oder { layer: null, grund: 'budget' | 'kontext' | 'fehler' }
     *   kontext = Canvas gab keinen WebGL2-Kontext (hat schon 2D, oder der Browser hat keinen mehr).
     */
    _ebeneAnlegen(Klasse, canvas) {
        this._aufraeumen();
        const gemeinsam = this._gemeinsamMoeglich();
        if (!gemeinsam && this._ebenen.size + this._szenen3d.size >= this.MAX_KONTEXTE) return { layer: null, grund: 'budget' };
        let ziel;
        if (gemeinsam) {
            const gpu = this._gemeinsamerKontext();
            if (!gpu) return { layer: null, grund: this._ebenen.size ? 'fehler' : 'kontext' };
            ziel = new AstrieZielGemeinsam(canvas, gpu);
        } else {
            ziel = new AstrieZielEigen(canvas, Klasse.KONTEXT);
        }
        if (!ziel.gl) return { layer: null, grund: 'kontext' };
        let layer;
        try {
            layer = new Klasse(ziel);
        } catch (error) {
            console.warn('[AstrieRender] GPU-Ebene konnte nicht gebaut werden:', error);
            return { layer: null, grund: ziel.verloren ? 'kontext' : 'fehler' };
        }
        this._ebenen.add(layer);
        if (!gemeinsam) {
            canvas.addEventListener('webglcontextlost', event => {
                event.preventDefault();
                this._ebenen.delete(layer);
                if (!layer.freigegeben) this._verlust();
            });
        }
        return { layer };
    },

    _gemeinsamMoeglich() {
        return this.GEMEINSAM && !this._gemeinsamAus && typeof OffscreenCanvas === 'function'
            && typeof OffscreenCanvas.prototype.transferToImageBitmap === 'function'
            && typeof ImageBitmapRenderingContext === 'function';
    },

    /** Der eine Kontext für alle Ebenen – nach einem Verlust ein frischer. null = kein WebGL2. */
    _gemeinsamerKontext() {
        const alt = this._gpu;
        if (alt && !alt.verloren && !alt.gl.isContextLost()) return alt;
        if (alt && !alt.gezaehlt) {
            alt.gezaehlt = true;
            this._verlust();
            if (this._supported === false) return null;
        }
        let canvas;
        let gl = null;
        try {
            canvas = new OffscreenCanvas(1, 1);
            gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: true, stencil: false });
        } catch { /* gibt es nicht */ }
        if (!gl) return null;
        const gpu = { canvas, gl, verloren: false, gezaehlt: false };
        canvas.addEventListener?.('webglcontextlost', event => {
            event.preventDefault();
            gpu.verloren = true;
        });
        this._gpu = gpu;
        return gpu;
    },

    // ------------------------------------------------------------------ Selbsttest der Bildübergabe

    _uebergabeLaden() {
        try {
            const gemerkt = JSON.parse(localStorage.getItem(this.UEBERGABE_SPEICHER) || 'null');
            if (gemerkt?.ua !== navigator.userAgent) return; // anderer Browser oder neue Version → neu messen
            const gueltig = this.UEBERGABE_GUELTIG_MS[gemerkt.langsam ? 'langsam' : 'schnell'];
            if (!(Date.now() - (gemerkt.zeit || 0) < gueltig)) return; // abgelaufen → neu messen
            this._uebergabeEntschieden = true;
            if (gemerkt.langsam) this._gemeinsamAus = `Bildübergabe zu langsam (${Number(gemerkt.median).toFixed(1)} ms pro Bild)`;
        } catch { /* kein localStorage → einfach messen */ }
    },

    /** Läuft der Selbsttest gerade? Dann zählen Ruckler nicht für die automatische Grafikqualität. */
    selbsttestLaeuft() {
        return Boolean(this._vorabTest) || (!this._uebergabeEntschieden && this._uebergabe.length > 0);
    },

    /**
     * Selbsttest VOR dem ersten Effekt: nach dem Start, wenn der Browser Luft hat, 35 Übergaben in Vollbildgröße auf
     * ein unsichtbares Canvas. Früher lief der Test im ersten echten Effekt (meist dem ersten Kiai) – in Firefox
     * hieß das ~1 s Ruckeln (bis 28 ms pro Bild) und die automatische Grafikqualität stufte dauerhaft herunter.
     */
    uebergabeVorabTesten() {
        if (this._uebergabeEntschieden || this._vorabTest || !this.useGpu() || !this._gemeinsamMoeglich()) return;
        const gpu = this._gemeinsamerKontext();
        if (!gpu) return;
        const canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
        let ziel;
        try {
            document.body.append(canvas);
            ziel = new AstrieZielGemeinsam(canvas, gpu);
        } catch { /* egal */ }
        if (!ziel?.gl) {
            canvas.remove();
            return;
        }
        this._vorabTest = true;
        const ende = () => {
            this._vorabTest = false;
            RenderKern.stop('astrie-uebergabe-test');
            canvas.remove();
        };
        RenderKern.run('astrie-uebergabe-test', () => {
            // Ein echter Effekt hat übernommen oder der Test ist entschieden → aufhören.
            if (this._uebergabeEntschieden || ziel.verloren || this.mode !== 'astrie') {
                ende();
                return false;
            }
            const dpr = this.effektDpr();
            ziel.vorbereiten(window.innerWidth * dpr, window.innerHeight * dpr);
            const gl = ziel.gl;
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            ziel.abgeben();
            if (this._uebergabeEntschieden) {
                ende();
                return false;
            }
            return true;
        }, { priority: 95 });
    },

    /** Von AstrieZielGemeinsam nach jeder Übergabe aufgerufen, bis entschieden ist. */
    _uebergabeGemessen(ms) {
        if (this._uebergabeEntschieden) return;
        this._uebergabe.push(ms);
        if (this._uebergabe.length < this.UEBERGABE_PROBEN + 5) return;
        const proben = this._uebergabe.slice(5).sort((a, b) => a - b); // die ersten 5 (Aufwärmen) zählen nicht
        const median = proben[Math.floor(proben.length / 2)];
        const langsam = median > this.UEBERGABE_MAX_MS;
        this._uebergabeEntschieden = true;
        this._uebergabe = [];
        try {
            localStorage.setItem(this.UEBERGABE_SPEICHER, JSON.stringify({ ua: navigator.userAgent, langsam, median, zeit: Date.now() }));
        } catch { /* nicht schlimm */ }
        console.info(`[AstrieRender] Bildübergabe: ${median.toFixed(2)} ms pro Bild → ${langsam ? 'je Canvas ein Kontext' : 'ein Kontext für alle'}`);
        if (langsam) this._gemeinsamAbschalten(`Bildübergabe zu langsam (${median.toFixed(1)} ms pro Bild)`);
    },

    /**
     * Selbsttest von vorn (Debug-Menü → Leistung → „GPU neu prüfen“), z. B. nachdem im Browser die
     * Hardware-Beschleunigung eingeschaltet wurde. Ebenen mit eigenem Kontext werden freigegeben und beim
     * nächsten Bild im gemeinsamen Kontext neu angelegt, dort messen die ersten Übergaben wieder.
     */
    uebergabeNeuTesten() {
        try { localStorage.removeItem(this.UEBERGABE_SPEICHER); } catch { /* egal */ }
        this._uebergabeEntschieden = false;
        this._uebergabe = [];
        this._gemeinsamAus = '';
        this._ebenen.forEach(ebene => { if (ebene.ziel instanceof AstrieZielEigen) this._freigeben(ebene); });
        window.dispatchEvent(new CustomEvent('astrie-render-change', { detail: { mode: this.mode, gpu: this.useGpu(), gemeinsam: this._gemeinsamMoeglich() } }));
        return this._gemeinsamMoeglich();
    },

    /** Alle Ebenen im gemeinsamen Kontext abmelden – die Aufrufer legen sie beim nächsten Bild je Canvas neu an. */
    _gemeinsamAbschalten(grund) {
        this._gemeinsamAus = grund;
        this._ebenen.forEach(ebene => {
            if (!(ebene.ziel instanceof AstrieZielGemeinsam)) return;
            this._freigeben(ebene);
        });
        const gpu = this._gpu;
        this._gpu = null;
        if (gpu) {
            gpu.gezaehlt = true; // kein Verlust, Absicht
            try { gpu.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* egal */ }
        }
        window.dispatchEvent(new CustomEvent('astrie-render-change', { detail: { mode: this.mode, gpu: this.useGpu(), gemeinsam: false } }));
    },

    /** Programm pro Kontext nur einmal bauen (im gemeinsamen Kontext teilen sich alle Ebenen einer Art eins). */
    _programm(gl, schluessel, vertexSource, fragmentSource) {
        if (!this._programme) this._programme = new WeakMap();
        let liste = this._programme.get(gl);
        if (!liste) this._programme.set(gl, liste = new Map());
        if (!liste.has(schluessel)) liste.set(schluessel, astrieProgram(gl, vertexSource, fragmentSource));
        return liste.get(schluessel);
    },

    /** Ebenen, deren Canvas nicht mehr auf der Seite ist, geben ihre GPU-Sachen sofort zurück (nicht erst beim GC). */
    _aufraeumen() {
        this._ebenen.forEach(layer => { if (layer.lost || !layer.canvas.isConnected) this._freigeben(layer); });
    },

    _freigeben(layer) {
        this._ebenen.delete(layer);
        if (layer.freigegeben) return;
        layer.freigegeben = true;
        layer.lost = true;
        layer.ziel?.freigeben(layer);
    },

    _verlust() {
        const [anzahl, fenster] = this.VERLUST_GRENZE;
        const jetzt = performance.now();
        this._verlusteGesamt += 1;
        this._verluste = this._verluste.filter(t => jetzt - t < fenster);
        this._verluste.push(jetzt);
        console.warn(`[AstrieRender] WebGL-Kontext verloren (${this._verlusteGesamt}. Mal) – die Ebene startet neu.`);
        if (this._verluste.length >= anzahl) this._ohneGpu('fehler', `${anzahl}× Kontext verloren in ${fenster / 1000} s`);
    },

    /** Keine Ebene bekommen: Nur wenn WebGL2 wirklich fehlt oder kaputt ist, für die Sitzung auf 2D. */
    _ohneGpu(grund, text = '') {
        if (grund === 'budget') return;
        // „kontext“ mit lebenden Ebenen = Browser hat gerade keinen mehr frei, nicht „kein WebGL2“
        if (grund === 'kontext' && this._ebenen.size) return;
        if (this._supported === false) return;
        this._supported = false;
        this._ohneGpuGrund = text || (grund === 'kontext' ? 'kein WebGL2-Kontext' : 'GPU-Fehler');
        console.warn(`[AstrieRender] Web-Render läuft bis zum Neuladen auf „Normale“: ${this._ohneGpuGrund}`);
        this._renderControls();
        window.dispatchEvent(new CustomEvent('astrie-render-change', { detail: { mode: this.mode, gpu: false, grund: this._ohneGpuGrund } }));
    },

    // GPU nur, wenn gewählt und WebGL2 da ist.
    useGpu() {
        return this.mode === 'astrie' && this.supported();
    },

    supported() {
        if (this._supported === null) {
            try {
                const probe = document.createElement('canvas');
                const gl = probe.getContext('webgl2');
                this._supported = Boolean(gl);
                gl?.getExtension('WEBGL_lose_context')?.loseContext();
            } catch {
                this._supported = false;
            }
        }
        return this._supported;
    },

    _renderControls() {
        const fallback = this.mode === 'astrie' && !this.supported();
        const label = fallback ? 'Normale (kein WebGL2)' : this.LABELS[this.mode];
        document.querySelectorAll('#data-render-main, #Early-access-render').forEach(element => { element.textContent = label; });
        document.querySelectorAll('[data-web-render]').forEach(option => {
            option.setAttribute('aria-pressed', String(option.dataset.webRender === this.mode));
        });
    },

    // Ein Canvas kann nur EINEN Kontext-Typ haben (2D oder WebGL). Liefert das Canvas samt passendem
    // Zeichner; passt der Typ nicht (z. B. nach dem Umschalten), wird es gegen eine frische Kopie getauscht.
    // Rückgabe: { canvas, layer } für die GPU oder { canvas, context } für 2D.
    barCanvas(canvas, gpu = this.useGpu()) {
        if (gpu) {
            const known = this._barLayers.get(canvas);
            if (known && !known.lost) return { canvas, layer: known };
            // Verlorener Kontext: Ein Canvas bekommt nie wieder einen neuen → frische Kopie.
            let target = known ? this._swapCanvas(canvas) : canvas;
            let { layer, grund } = this._ebeneAnlegen(AstrieBarLayer, target);
            if (!layer && grund === 'kontext' && target === canvas) {
                // Canvas hatte schon einen 2D-Kontext → frische Kopie probieren
                target = this._swapCanvas(canvas);
                ({ layer, grund } = this._ebeneAnlegen(AstrieBarLayer, target));
            }
            if (layer) {
                this._barLayers.set(target, layer);
                return { canvas: target, layer };
            }
            this._ohneGpu(grund);
            canvas = target;
        }
        const context = canvas.getContext('2d');
        if (context) return { canvas, context };
        const fresh = this._swapCanvas(canvas);
        return { canvas: fresh, context: fresh.getContext('2d') };
    },

    // GPU-Zeichner fürs osu!-Gameplay (oder null ohne WebGL2). Das Canvas ist nur dafür da, nie 2D.
    // Achtung: Nach einem Kontextverlust ist layer.canvas ein frisches Canvas an derselben Stelle.
    gameplayLayer(canvas) {
        const known = this._barLayers.get(canvas);
        if (known instanceof AstrieGameplayLayer && !known.lost) return known;
        const target = known ? this._swapCanvas(canvas) : canvas;
        const { layer, grund } = this._ebeneAnlegen(AstrieGameplayLayer, target);
        if (layer) {
            this._barLayers.set(target, layer);
            return layer;
        }
        this._ohneGpu(grund);
        return null;
    },

    // Packt Bilder (Image, Canvas, ImageBitmap) zeilenweise in eine Textur-Fläche.
    // items: [{ key, source, width, height }] → { canvas, rects: Map(key → [u0, v0, u1, v1]) }
    packAtlas(items, maxWidth = 2048, padding = 8) {
        const placed = [];
        let x = padding;
        let y = padding;
        let row = 0;
        let width = 0;
        items.forEach(item => {
            const fit = Math.min(1, 512 / Math.max(item.width, item.height));
            const w = Math.max(1, Math.round(item.width * fit));
            const h = Math.max(1, Math.round(item.height * fit));
            if (x + w + padding > maxWidth) {
                x = padding;
                y += row + padding;
                row = 0;
            }
            placed.push({ item, x, y, w, h });
            x += w + padding;
            row = Math.max(row, h);
            width = Math.max(width, x);
        });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, y + row + padding);
        const context = canvas.getContext('2d');
        const rects = new Map();
        placed.forEach(({ item, x: left, y: top, w, h }) => {
            context.drawImage(item.source, left, top, w, h);
            rects.set(item.key, [left / canvas.width, top / canvas.height, (left + w) / canvas.width, (top + h) / canvas.height]);
        });
        return { canvas, rects };
    },

    // GPU-Zeichner eines Canvas (oder null), z. B. zum Leeren.
    barLayerOf(canvas) {
        return this._barLayers.get(canvas) || null;
    },

    // Leert ein Visualizer-Canvas, egal ob 2D oder GPU.
    clearCanvas(canvas) {
        const layer = this._barLayers.get(canvas);
        if (layer) layer.clear();
        else canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    },

    _swapCanvas(canvas) {
        const fresh = canvas.cloneNode(false);
        canvas.replaceWith(fresh);
        const alt = this._barLayers.get(canvas);
        if (alt) this._freigeben(alt);
        this._barLayers.delete(canvas);
        return fresh;
    },

    // CSS-Farbe (Hex, rgb(), Name …) → [r, g, b, a] in 0–1; der Browser übernimmt das Parsen.
    parseColor(text) {
        let color = this._colors.get(text);
        if (color) return color;
        if (!this._colorContext) this._colorContext = document.createElement('canvas').getContext('2d');
        const context = this._colorContext;
        context.fillStyle = '#000';
        context.fillStyle = text;
        const value = context.fillStyle;
        if (value.startsWith('#')) {
            const number = parseInt(value.slice(1), 16);
            color = [(number >> 16 & 255) / 255, (number >> 8 & 255) / 255, (number & 255) / 255, 1];
        } else {
            const parts = value.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 1];
            color = [parts[0] / 255, parts[1] / 255, parts[2] / 255, parts[3] ?? 1];
        }
        if (this._colors.size > 64) this._colors.clear();
        this._colors.set(text, color);
        return color;
    },

    // Zeichenebene für Sprites (Sterne, Schweife) + Bildschirm-Leuchten. null, wenn WebGL2 fehlt.
    // Der Aufrufer legt nach einem Verlust (layer.lost) selbst ein neues Canvas an (Osu._ensureLayer).
    createSpriteLayer(canvas) {
        const { layer, grund } = this._ebeneAnlegen(AstrieSpriteLayer, canvas);
        if (!layer) this._ohneGpu(grund);
        return layer;
    }
};

function astrieProgram(gl, vertexSource, fragmentSource) {
    const compile = (type, source) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return program;
}

// Wohin eine Ebene zeichnet. Beide Ziele: gl, verloren, vorbereiten(w, h), abgeben(), leeren(), freigeben(ebene).

// Standard: der gemeinsame Kontext. Gezeichnet wird ins OffscreenCanvas, das fertige Bild geht als ImageBitmap
// an das sichtbare Canvas (Kontext „bitmaprenderer“ – reicht nur den Puffer weiter, keine Pixel-Kopie auf der CPU).
class AstrieZielGemeinsam {
    constructor(canvas, gpu) {
        this.canvas = canvas;
        this.gpu = gpu;
        this.gl = null;
        let ausgabe = null;
        try { ausgabe = canvas.getContext('bitmaprenderer'); } catch { /* Canvas hat schon einen anderen Kontext */ }
        if (!ausgabe) return;
        this.ausgabe = ausgabe;
        this.gl = gpu.gl;
    }

    get verloren() {
        return this.gpu.verloren || this.gl.isContextLost();
    }

    vorbereiten(width, height) {
        const leinwand = this.gpu.canvas;
        width = Math.max(1, Math.round(width));
        height = Math.max(1, Math.round(height));
        // Nur bei anderer Größe neu anlegen – gleich große Ebenen (z. B. Visualizer) teilen sich den Puffer.
        if (leinwand.width !== width) leinwand.width = width;
        if (leinwand.height !== height) leinwand.height = height;
        this.gl.viewport(0, 0, width, height);
    }

    abgeben() {
        const start = performance.now();
        this.ausgabe.transferFromImageBitmap(this.gpu.canvas.transferToImageBitmap());
        AstrieRender._uebergabeGemessen(performance.now() - start);
    }

    leeren() {
        try {
            this.ausgabe.transferFromImageBitmap(null); // null = durchsichtig
        } catch {
            const gl = this.gl;
            this.vorbereiten(1, 1);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            this.abgeben();
        }
    }

    freigeben(ebene) {
        if (!this.verloren) ebene.zerstoeren?.();
    }
}

// Rückfall ohne OffscreenCanvas: ein eigener Kontext auf dem sichtbaren Canvas (wie früher).
class AstrieZielEigen {
    constructor(canvas, attribute) {
        this.canvas = canvas;
        let gl = null;
        try { gl = canvas.getContext('webgl2', attribute); } catch { /* egal */ }
        this.gl = gl && !gl.isContextLost() ? gl : null;
    }

    get verloren() {
        return !this.gl || this.gl.isContextLost();
    }

    vorbereiten(width, height) {
        this.gl.viewport(0, 0, width, height);
    }

    abgeben() { /* zeichnet direkt aufs Canvas */ }

    leeren() {
        if (this.verloren) return;
        const gl = this.gl;
        gl.clearColor(0, 0, 0, 0);
        gl.clearDepth(1);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    }

    freigeben() {
        try { if (!this.verloren) this.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* egal */ }
    }
}

// Gemeinsames aller Ebenen: Ziel, verloren?, GPU-Objekte zum Aufräumen.
class AstrieEbene {
    constructor(ziel) {
        this.ziel = ziel;
        this.canvas = ziel.canvas;
        this.gl = ziel.gl;
        this._lost = false;
        this._objekte = [];
    }

    get lost() {
        return this._lost || this.ziel.verloren;
    }

    set lost(wert) {
        this._lost = Boolean(wert);
    }

    /** Merkt sich Puffer, VAOs und Texturen, damit zerstoeren() sie im gemeinsamen Kontext wieder freigibt. */
    _merken(art, objekt) {
        this._objekte.push([art, objekt]);
        return objekt;
    }

    zerstoeren() {
        const gl = this.gl;
        this._objekte.forEach(([art, objekt]) => {
            if (art === 'puffer') gl.deleteBuffer(objekt);
            else if (art === 'vao') gl.deleteVertexArray(objekt);
            else if (art === 'textur') gl.deleteTexture(objekt);
        });
        this._objekte = [];
    }

    // Die Kontext-Einstellungen sind geteilt: Jede Ebene setzt vor dem Zeichnen, was sie braucht.
    _zustand({ tiefe = false } = {}) {
        const gl = this.gl;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        if (tiefe) {
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LESS);
            gl.depthMask(true);
            gl.clearDepth(1);
        } else {
            gl.disable(gl.DEPTH_TEST);
        }
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | (tiefe ? gl.DEPTH_BUFFER_BIT : 0));
    }
}

class AstrieSpriteLayer extends AstrieEbene {
    // Pro Sprite: x, y, Breite, Höhe (Pixel), Drehung, Deckkraft, Art (0 Textur, 1 Schweif, 2 Ersatz-Quadrat).
    static FLOATS = 7;
    static KONTEXT = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false };

    constructor(ziel) {
        super(ziel);
        const gl = this.gl;

        this.spriteProgram = AstrieRender._programm(gl, 'sprite', `#version 300 es
            layout(location = 0) in vec2 a_corner;
            layout(location = 1) in vec4 a_rect;
            layout(location = 2) in vec3 a_extra;
            uniform vec2 u_size;
            out vec2 v_uv;
            out float v_alpha;
            flat out int v_kind;
            void main() {
                float c = cos(a_extra.x);
                float s = sin(a_extra.x);
                vec2 p = a_corner * a_rect.zw;
                p = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + a_rect.xy;
                vec2 clip = p / u_size * 2.0 - 1.0;
                gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
                v_uv = a_corner + 0.5;
                v_alpha = a_extra.y;
                v_kind = int(a_extra.z + 0.5);
            }`, `#version 300 es
            precision mediump float;
            in vec2 v_uv;
            in float v_alpha;
            flat in int v_kind;
            uniform sampler2D u_texture;
            uniform vec3 u_trail;
            out vec4 color;
            void main() {
                // Immer lesen: Mipmap-Zugriffe in Verzweigungen sind in GLSL undefiniert (Pixel-Flackern an Kanten).
                vec4 tex = texture(u_texture, v_uv);
                vec4 base = v_kind == 0 ? tex
                    : v_kind == 1 ? vec4(u_trail, 1.0)
                    : vec4(1.0, 0.949, 0.659, 1.0);
                color = base * v_alpha;
            }`);
        this.glowProgram = AstrieRender._programm(gl, 'leuchten', `#version 300 es
            void main() {
                vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
                gl_Position = vec4(p, 0.0, 1.0);
            }`, `#version 300 es
            precision mediump float;
            uniform vec2 u_size;
            uniform vec3 u_color;
            uniform vec3 u_glow; // Blitz, linker Rand, rechter Rand
            out vec4 color;
            void main() {
                vec2 p = vec2(gl_FragCoord.x, u_size.y - gl_FragCoord.y);
                float radius = max(u_size.x, u_size.y) * 0.9;
                float flash = u_glow.x * (1.0 - clamp(distance(p, vec2(u_size.x * 0.5, u_size.y)) / radius, 0.0, 1.0));
                float reach = u_size.x * 0.18;
                float left = u_glow.y * clamp(1.0 - p.x / reach, 0.0, 1.0);
                float right = u_glow.z * clamp(1.0 - (u_size.x - p.x) / reach, 0.0, 1.0);
                float a = 1.0 - (1.0 - flash) * (1.0 - left) * (1.0 - right);
                color = vec4(u_color * a, a);
            }`);
        this.uniforms = {
            spriteSize: gl.getUniformLocation(this.spriteProgram, 'u_size'),
            texture: gl.getUniformLocation(this.spriteProgram, 'u_texture'),
            trail: gl.getUniformLocation(this.spriteProgram, 'u_trail'),
            glowSize: gl.getUniformLocation(this.glowProgram, 'u_size'),
            glowColor: gl.getUniformLocation(this.glowProgram, 'u_color'),
            glow: gl.getUniformLocation(this.glowProgram, 'u_glow')
        };

        this.capacity = 1024;
        this.data = new Float32Array(this.capacity * AstrieSpriteLayer.FLOATS);
        this.count = 0;

        this.spriteVao = this._merken('vao', gl.createVertexArray());
        gl.bindVertexArray(this.spriteVao);
        const corners = this._merken('puffer', gl.createBuffer());
        gl.bindBuffer(gl.ARRAY_BUFFER, corners);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        this.instances = this._merken('puffer', gl.createBuffer());
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
        gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
        const stride = AstrieSpriteLayer.FLOATS * 4;
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
        gl.vertexAttribDivisor(1, 1);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 16);
        gl.vertexAttribDivisor(2, 1);
        this.glowVao = this._merken('vao', gl.createVertexArray());
        gl.bindVertexArray(null);

        // Bis der Stern geladen ist: 1×1 durchsichtig, damit der Sampler nie ins Leere greift.
        this.texture = this._merken('textur', gl.createTexture());
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        this.textureSource = null;
        this._leuchten = null;
    }

    // Bild einmal auf die GPU laden (vormultipliertes Alpha, damit additives Mischen sauber ist).
    setTexture(image) {
        if (this.textureSource === image) return;
        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.textureSource = image;
    }

    // begin() → glow()/sprite()/trail() sammeln nur → end() zeichnet alles am Stück (der Kontext ist geteilt).
    begin(width, height) {
        this.width = width;
        this.height = height;
        this.count = 0;
        this._leuchten = null;
    }

    clear() {
        if (!this.lost) this.ziel.leeren();
    }

    // Blitzlicht (radial von unten Mitte) und Randglühen in einem Durchgang. color = [r, g, b] in 0–1.
    glow(flash, left, right, color) {
        if (flash <= 0 && left <= 0 && right <= 0) return;
        this._leuchten = [flash, left, right, color[0], color[1], color[2]];
    }

    _leuchtenZeichnen([flash, left, right, r, g, b]) {
        const gl = this.gl;
        gl.useProgram(this.glowProgram);
        gl.bindVertexArray(this.glowVao);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform2f(this.uniforms.glowSize, this.width, this.height);
        gl.uniform3f(this.uniforms.glowColor, r, g, b);
        gl.uniform3f(this.uniforms.glow, flash, left, right);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    _push(x, y, w, h, rotation, alpha, kind) {
        if (this.count >= this.capacity) {
            this.capacity *= 2;
            const grown = new Float32Array(this.capacity * AstrieSpriteLayer.FLOATS);
            grown.set(this.data);
            this.data = grown; // der GPU-Puffer wächst in end() mit
        }
        const o = this.count * AstrieSpriteLayer.FLOATS;
        const d = this.data;
        d[o] = x; d[o + 1] = y; d[o + 2] = w; d[o + 3] = h;
        d[o + 4] = rotation; d[o + 5] = alpha; d[o + 6] = kind;
        this.count += 1;
    }

    // Stern mit Textur; ohne geladene Textur ein kleines gelbes Quadrat (wie der 2D-Ersatz).
    sprite(x, y, size, rotation, alpha) {
        if (this.textureSource) this._push(x, y, size, size, rotation, alpha, 0);
        else this._push(x, y, size / 2, size / 2, rotation, alpha, 2);
    }

    // Leuchtschweif als gedrehtes, schmales Rechteck von (x1, y1) nach (x2, y2).
    trail(x1, y1, x2, y2, width, alpha) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        this._push((x1 + x2) / 2, (y1 + y2) / 2, Math.hypot(dx, dy) + width, width, Math.atan2(dy, dx), alpha, 1);
    }

    // Alle gesammelten Sprites in einem Draw-Call, additiv gemischt (wie „lighter“ im 2D-Canvas).
    end(trailColor) {
        if (this.lost) return;
        const gl = this.gl;
        this.ziel.vorbereiten(this.width, this.height);
        this._zustand();
        if (this._leuchten) this._leuchtenZeichnen(this._leuchten);
        if (this.count) this._sterneZeichnen(trailColor);
        this.ziel.abgeben();
    }

    _sterneZeichnen(trailColor) {
        const gl = this.gl;
        gl.useProgram(this.spriteProgram);
        gl.bindVertexArray(this.spriteVao);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.uniform2f(this.uniforms.spriteSize, this.width, this.height);
        gl.uniform3f(this.uniforms.trail, trailColor[0], trailColor[1], trailColor[2]);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.uniform1i(this.uniforms.texture, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
        // Neuer Speicher statt Überschreiben: Die GPU darf noch am letzten Frame lesen, ohne dass wir warten.
        gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * AstrieSpriteLayer.FLOATS);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
        gl.bindVertexArray(null);
    }
}

// Visualizer-Balken: eine Instanz pro Balken, nur die Höhe kommt pro Frame aus dem Puffer.
// Gezeichnet wird in „logischen“ Koordinaten (Länge = Frequenzachse, Dicke = Balkenhöhe, Basis unten),
// die Matrix dreht/spiegelt das wie context.setTransform für oben/links/rechts.
class AstrieBarLayer extends AstrieEbene {
    static MODE = { hsl: 0, length: 1, thickness: 2 };
    static KONTEXT = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false };

    constructor(ziel) {
        super(ziel);
        const gl = this.gl;
        this.program = AstrieRender._programm(gl, 'balken', `#version 300 es
            layout(location = 0) in vec2 a_corner;
            layout(location = 1) in float a_height;
            uniform vec2 u_canvas;
            uniform vec4 u_bar;      // Balkenbreite, Abstand, Dicke, Länge
            uniform mat3 u_transform;
            uniform float u_count;
            uniform float u_minHeight;
            out float v_along;
            out float v_up;
            out float v_index;
            void main() {
                float index = float(gl_InstanceID);
                float h = a_height * u_bar.z;
                if (h < u_minHeight) h = 0.0;
                float x = index * (u_bar.x + u_bar.y) + a_corner.x * u_bar.x;
                float y = u_bar.z - h + a_corner.y * h;
                vec2 p = (u_transform * vec3(x, y, 1.0)).xy;
                vec2 clip = p / u_canvas * 2.0 - 1.0;
                gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
                v_along = x / u_bar.w;
                v_up = 1.0 - y / u_bar.z;
                v_index = index / u_count;
            }`, `#version 300 es
            precision mediump float;
            in float v_along;
            in float v_up;
            in float v_index;
            uniform int u_mode;
            uniform vec4 u_stops[4];
            uniform int u_stopCount;
            out vec4 color;
            vec3 hsl(float h, float s, float l) {
                vec3 rgb = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
                return l + s * (rgb - 0.5) * (1.0 - abs(2.0 * l - 1.0));
            }
            vec4 ramp(float t) {
                float segment = clamp(t, 0.0, 1.0) * float(u_stopCount - 1);
                int k = int(min(floor(segment), float(u_stopCount - 2)));
                return mix(u_stops[k], u_stops[k + 1], segment - float(k));
            }
            void main() {
                vec4 c = u_mode == 0 ? vec4(hsl(fract((260.0 + v_index * 80.0) / 360.0), 0.85, 0.78), 1.0)
                    : ramp(u_mode == 1 ? v_along : v_up);
                color = vec4(c.rgb * c.a, c.a);
            }`);
        const uniform = name => gl.getUniformLocation(this.program, name);
        this.uniforms = {
            canvas: uniform('u_canvas'), bar: uniform('u_bar'), transform: uniform('u_transform'),
            count: uniform('u_count'), minHeight: uniform('u_minHeight'),
            mode: uniform('u_mode'), stops: uniform('u_stops'), stopCount: uniform('u_stopCount')
        };
        this.vao = this._merken('vao', gl.createVertexArray());
        gl.bindVertexArray(this.vao);
        const corners = this._merken('puffer', gl.createBuffer());
        gl.bindBuffer(gl.ARRAY_BUFFER, corners);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        this.heights = this._merken('puffer', gl.createBuffer());
        this.capacity = 0;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.heights);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(1, 1);
        gl.bindVertexArray(null);
        this.stops = new Float32Array(16);
        this.matrix = new Float32Array(9);
    }

    clear() {
        if (!this.lost) this.ziel.leeren();
    }

    /**
     * @param {{width: number, height: number, transform?: number[], count: number, barWidth: number, gap: number,
     *          thickness: number, length: number, heights: Float32Array, minHeight?: number,
     *          colors?: string[]|null, axis?: 'length'|'thickness'}} frame
     *  colors = null → Regenbogen (hsl 260–340°) pro Balken, sonst Verlauf entlang `axis`.
     */
    draw(frame) {
        if (this.lost) return;
        this.ziel.vorbereiten(frame.width, frame.height);
        this._zustand();
        if (frame.count) this._balkenZeichnen(frame);
        this.ziel.abgeben();
    }

    _balkenZeichnen(frame) {
        const gl = this.gl;
        gl.useProgram(this.program);
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.heights);
        const heights = frame.heights instanceof Float32Array ? frame.heights : Float32Array.from(frame.heights);
        this.capacity = Math.max(this.capacity, 64, frame.count);
        gl.bufferData(gl.ARRAY_BUFFER, this.capacity * 4, gl.DYNAMIC_DRAW); // verwaisen, siehe Sprite-Ebene
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, heights, 0, frame.count);
        const [a, b, c, d, e, f] = frame.transform || [1, 0, 0, 1, 0, 0];
        const m = this.matrix;
        m[0] = a; m[1] = b; m[2] = 0; m[3] = c; m[4] = d; m[5] = 0; m[6] = e; m[7] = f; m[8] = 1;
        gl.uniformMatrix3fv(this.uniforms.transform, false, m);
        gl.uniform2f(this.uniforms.canvas, frame.width, frame.height);
        gl.uniform4f(this.uniforms.bar, frame.barWidth, frame.gap, frame.thickness, frame.length);
        gl.uniform1f(this.uniforms.count, frame.count);
        gl.uniform1f(this.uniforms.minHeight, frame.minHeight ?? 0.5);
        const colors = frame.colors?.length ? frame.colors : null;
        if (colors) {
            const list = colors.length === 1 ? [colors[0], colors[0]] : colors.slice(0, 4);
            list.forEach((color, index) => this.stops.set(AstrieRender.parseColor(color), index * 4));
            gl.uniform4fv(this.uniforms.stops, this.stops);
            gl.uniform1i(this.uniforms.stopCount, list.length);
            gl.uniform1i(this.uniforms.mode, frame.axis === 'thickness' ? AstrieBarLayer.MODE.thickness : AstrieBarLayer.MODE.length);
        } else {
            gl.uniform1i(this.uniforms.mode, AstrieBarLayer.MODE.hsl);
        }
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, frame.count);
        gl.bindVertexArray(null);
    }
}

// Wachsender Instanz-Puffer (eine Zeile Floats pro Instanz).
class AstrieInstances {
    constructor(floats, capacity = 256) {
        this.floats = floats;
        this.capacity = capacity;
        this.data = new Float32Array(capacity * floats);
        this.count = 0;
    }

    next() {
        if (this.count >= this.capacity) {
            this.capacity *= 2;
            const grown = new Float32Array(this.capacity * this.floats);
            grown.set(this.data);
            this.data = grown;
        }
        return this.count++ * this.floats;
    }
}

// osu!-Gameplay. Jede Instanz ist ein Quadrat mit einer Art:
//   0 Bild aus dem Atlas, 1 Kreis mit weißem Rand, 2 Ring (Approach-Circle), 3 harter Kreis-Stempel (Slider-Bahn).
// Slider-Bahnen sind viele Stempel entlang des Pfads. Damit sich die halbtransparenten Stempel nicht
// aufaddieren, schreiben sie Tiefe: derselbe Slider hat überall dieselbe Tiefe, Überlappungen fallen weg.
// Frühere Objekte liegen näher (oben), wie in osu!.
class AstrieGameplayLayer extends AstrieEbene {
    // x, y, Breite, Höhe, r, g, b, a, u0, v0, u1, v1, Art, Parameter, Tiefe
    static FLOATS = 15;
    static KIND = { image: 0, disc: 1, ring: 2, stamp: 3, gapRing: 4 };
    static ATTRIBUTE = [[1, 4, 0], [2, 4, 16], [3, 4, 32], [4, 3, 48]]; // Ort, Floats, Byte-Versatz

    static KONTEXT = { alpha: true, premultipliedAlpha: true, antialias: false, depth: true, stencil: false };

    constructor(ziel) {
        super(ziel);
        this.atlasKey = null;
        const gl = this.gl;
        this.program = AstrieRender._programm(gl, 'gameplay', `#version 300 es
            layout(location = 0) in vec2 a_corner;
            layout(location = 1) in vec4 a_rect;
            layout(location = 2) in vec4 a_color;
            layout(location = 3) in vec4 a_uv;
            layout(location = 4) in vec3 a_params;
            uniform vec2 u_size;
            out vec2 v_local;
            out vec2 v_uv;
            out vec4 v_color;
            flat out int v_kind;
            out float v_param;
            void main() {
                vec2 p = a_rect.xy + a_corner * a_rect.zw;
                vec2 clip = p / u_size * 2.0 - 1.0;
                gl_Position = vec4(clip.x, -clip.y, a_params.z * 2.0 - 1.0, 1.0);
                v_local = a_corner * 2.0;
                v_uv = mix(a_uv.xy, a_uv.zw, a_corner + 0.5);
                v_color = a_color;
                v_kind = int(a_params.x + 0.5);
                v_param = a_params.y;
            }`, `#version 300 es
            precision mediump float;
            in vec2 v_local;
            in vec2 v_uv;
            in vec4 v_color;
            flat in int v_kind;
            in float v_param;
            uniform sampler2D u_atlas;
            out vec4 color;
            void main() {
                float d = length(v_local);
                float aa = max(fwidth(d), 0.001);
                vec4 tex = texture(u_atlas, v_uv); // außerhalb der Verzweigung, siehe Sprite-Shader
                if (v_kind == 0) {
                    // Bild, mit v_color.rgb eingefärbt (Weiß = unverändert)
                    color = vec4(tex.rgb * v_color.rgb, tex.a) * v_color.a;
                } else if (v_kind == 3) {
                    if (d > 1.0) discard;
                    color = vec4(v_color.rgb * v_color.a, v_color.a);
                } else {
                    float inside = 1.0 - smoothstep(1.0 - aa, 1.0, d);
                    float edge = smoothstep(1.0 - v_param - aa, 1.0 - v_param, d);
                    if (v_kind == 1) {
                        float a = inside * v_color.a;
                        color = vec4(mix(v_color.rgb, vec3(1.0), edge) * a, a);
                    } else {
                        float a = inside * edge * v_color.a;
                        if (v_kind == 4) {
                            // vier kleine Lücken auf den Diagonalen (Material-You-Kreis)
                            float seg = fract(atan(v_local.y, v_local.x) / 1.5707963);
                            float abstand = abs(seg - 0.5);
                            float w = max(fwidth(seg), 0.002);
                            a *= smoothstep(0.04 - w, 0.04 + w, abstand);
                        }
                        color = vec4(v_color.rgb * a, a);
                    }
                }
            }`);
        this.uniforms = { size: gl.getUniformLocation(this.program, 'u_size'), atlas: gl.getUniformLocation(this.program, 'u_atlas') };
        this.stamps = new AstrieInstances(AstrieGameplayLayer.FLOATS, 1024);
        this.sprites = new AstrieInstances(AstrieGameplayLayer.FLOATS, 256);
        this.buffer = this._merken('puffer', gl.createBuffer());
        this.bufferBytes = 0;
        this.vao = this._merken('vao', gl.createVertexArray());
        gl.bindVertexArray(this.vao);
        const corners = this._merken('puffer', gl.createBuffer());
        gl.bindBuffer(gl.ARRAY_BUFFER, corners);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        const stride = AstrieGameplayLayer.FLOATS * 4;
        AstrieGameplayLayer.ATTRIBUTE.forEach(([location, size, offset]) => {
            gl.enableVertexAttribArray(location);
            gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
            gl.vertexAttribDivisor(location, 1);
        });
        gl.bindVertexArray(null);
        this.atlas = this._merken('textur', gl.createTexture());
        gl.bindTexture(gl.TEXTURE_2D, this.atlas);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }

    setAtlas(key, source) {
        if (this.atlasKey === key) return;
        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, this.atlas);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.atlasKey = key;
    }

    begin(width, height) {
        this.width = width;
        this.height = height;
        this.stamps.count = 0;
        this.sprites.count = 0;
    }

    _write(target, x, y, w, h, color, uv, kind, param, depth) {
        const o = target.next();
        const d = target.data;
        d[o] = x; d[o + 1] = y; d[o + 2] = w; d[o + 3] = h;
        d[o + 4] = color[0]; d[o + 5] = color[1]; d[o + 6] = color[2]; d[o + 7] = color[3];
        if (uv) { d[o + 8] = uv[0]; d[o + 9] = uv[1]; d[o + 10] = uv[2]; d[o + 11] = uv[3]; }
        d[o + 12] = kind; d[o + 13] = param; d[o + 14] = depth;
    }

    // Slider-Bahn: harter Kreis-Stempel (Tiefe schreibend).
    stamp(x, y, radius, color, depth) {
        this._write(this.stamps, x, y, radius * 2, radius * 2, color, null, 3, 0, depth);
    }

    // Kreis in `color` mit weißem Rand (Anteil `border` am Radius).
    disc(x, y, radius, color, border, depth) {
        this._write(this.sprites, x, y, radius * 2, radius * 2, color, null, 1, border, depth);
    }

    // Ring (Approach-Circle), `thickness` als Anteil am Radius.
    ring(x, y, radius, color, thickness, depth) {
        this._write(this.sprites, x, y, radius * 2, radius * 2, color, null, 2, thickness, depth);
    }

    // Ring mit vier kleinen Lücken auf den Diagonalen (Standard-Skin „Material You“).
    gapRing(x, y, radius, color, thickness, depth) {
        this._write(this.sprites, x, y, radius * 2, radius * 2, color, null, 4, thickness, depth);
    }

    // Bild aus dem Atlas; `tint` färbt weiße Bilder ein (r, g, b in 0–1).
    image(x, y, w, h, uv, alpha, depth, tint) {
        this._write(this.sprites, x, y, w, h, tint ? [tint[0], tint[1], tint[2], alpha] : [1, 1, 1, alpha], uv, 0, 0, depth);
    }

    clear() {
        if (!this.lost) this.ziel.leeren();
    }

    end() {
        if (this.lost) return;
        this.ziel.vorbereiten(this.width, this.height);
        this._zustand({ tiefe: true });
        if (this.stamps.count || this.sprites.count) this._objekteZeichnen();
        this.ziel.abgeben();
    }

    _objekteZeichnen() {
        const gl = this.gl;
        gl.useProgram(this.program);
        gl.bindVertexArray(this.vao);
        gl.uniform2f(this.uniforms.size, this.width, this.height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.atlas);
        gl.uniform1i(this.uniforms.atlas, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        const floats = AstrieGameplayLayer.FLOATS;
        const stride = floats * 4;
        const bahnen = this.stamps.count;
        const oben = this.sprites.count;
        const total = (bahnen + oben) * stride;
        if (this.bufferBytes < total) this.bufferBytes = total * 2;
        // Ein frischer Puffer pro Frame mit beiden Listen hintereinander. Vorher wurde zweimal an dieselbe Stelle
        // geschrieben – der zweite Upload musste warten, bis die GPU den ersten Draw gelesen hatte.
        gl.bufferData(gl.ARRAY_BUFFER, this.bufferBytes, gl.DYNAMIC_DRAW);
        if (bahnen) gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.stamps.data, 0, bahnen * floats);
        if (oben) gl.bufferSubData(gl.ARRAY_BUFFER, bahnen * stride, this.sprites.data, 0, oben * floats);
        const draw = (anzahl, basis, writeDepth) => {
            if (!anzahl) return;
            AstrieGameplayLayer.ATTRIBUTE.forEach(([location, size, offset]) => {
                gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, basis + offset);
            });
            gl.depthMask(writeDepth);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, anzahl);
        };
        // Erst die Slider-Bahnen (schreiben Tiefe), dann Kreise/Bilder darüber (lesen sie nur).
        draw(bahnen, 0, true);
        draw(oben, bahnen * stride, false);
        gl.depthMask(true);
        gl.bindVertexArray(null);
    }
}

window.AstrieRender = AstrieRender;
window.AstrieSpriteLayer = AstrieSpriteLayer;
window.AstrieBarLayer = AstrieBarLayer;
window.AstrieZielGemeinsam = AstrieZielGemeinsam;
window.AstrieZielEigen = AstrieZielEigen;
window.AstrieGameplayLayer = AstrieGameplayLayer;
AstrieRender.init();
