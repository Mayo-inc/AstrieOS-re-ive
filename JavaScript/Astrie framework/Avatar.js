// Astrie framework – Avatar: ein Live2D-Modell, das über dem Desktop schwebt (wie VTube Studio).
//
// Gesteuert von genau einer Mod (Erlaubnis „avatar“, API astrie.avatar.* in Mod_kern.js).
// Die Mod sieht dabei nie die Seite und nie die Kamera – sie schickt nur Befehle (Bewegung, Ausdruck,
// Parameter) und bekommt Ereignisse (avatar.klick, avatar.tracking, …).
//
//   Live2D:   pixi.js 6 + pixi-live2d-display (Cubism 4) + Live2D Cubism Core   → Res/Lib/live2d/
//   Tracking: MediaPipe Face Landmarker über die Webcam (Erlaubnis „kamera“)   → Res/Lib/mediapipe/
//   Bauen:    Werkzeuge/Live2D/bauen.sh
//
// Alles lädt erst, wenn eine Mod den Avatar benutzt; die ~19 MB fürs Tracking erst, wenn die Kamera angeht.
// Kamera-Bilder bleiben in diesem Fenster: Es werden nur Kopfwinkel, Augen und Mund ans Modell gegeben.
const AstrieAvatar = {
    LIVE2D: '/Res/Lib/live2d/',
    MEDIAPIPE: '/Res/Lib/mediapipe/',
    EINSTELLUNG: 'avatar',          // Nutzerspeicher: { x, y, groesse }
    DB_NAME: 'astrieos_avatar',     // eigenes Modell (ZIP), gewählt in der Avatar-Leiste
    MIN_GROESSE: 0.15,              // Höhe als Anteil der Fensterhöhe
    MAX_GROESSE: 1.2,
    TRACKING_FPS: 30,
    TRACKING_PARAMETER: ['ParamAngleX', 'ParamAngleY', 'ParamAngleZ', 'ParamBodyAngleX', 'ParamBodyAngleY', 'ParamBodyAngleZ',
        'ParamEyeLOpen', 'ParamEyeROpen', 'ParamEyeBallX', 'ParamEyeBallY', 'ParamBrowLY', 'ParamBrowRY', 'ParamMouthOpenY', 'ParamMouthForm'],

    besitzer: null,     // { id, name, kamera } – die Mod, der der Avatar gehört
    modell: null,       // PIXI.live2d.Live2DModel
    quelle: 'keins',    // keins | mod | eigenes
    sichtbar: true,
    ebene: null,
    _app: null,
    _libs: null,
    _ladeNr: 0,
    _ueber: new Map(),  // Parameter-ID → { wert, bis } (astrie.avatar.parameter)
    _mundBis: 0,        // astrie.avatar.sprechen
    _schauen: null,     // { x, y, bis } (astrie.avatar.schauen)
    _tracking: null,    // siehe _trackingStarten

    // ------------------------------------------------------------------ Bibliotheken

    _skript(url) {
        return new Promise((ok, fehler) => {
            const s = document.createElement('script');
            s.src = url;
            s.onload = ok;
            s.onerror = () => fehler(new Error(`${url} konnte nicht geladen werden.`));
            document.head.append(s);
        });
    },

    _bibliotheken() {
        if (!this._libs) {
            this._libs = (async () => {
                if (!window.Live2DCubismCore) await this._skript(`${this.LIVE2D}live2dcubismcore.min.js`);
                if (!window.PIXI) await this._skript(`${this.LIVE2D}pixi.min.js`);
                if (!window.PIXI.live2d) await this._skript(`${this.LIVE2D}pixi-live2d-display.min.js`);
                window.PIXI.live2d.Live2DModel.registerTicker(window.PIXI.Ticker);
                return window.PIXI;
            })().catch(error => {
                this._libs = null;
                throw new Error(`Live2D konnte nicht geladen werden: ${error.message}`);
            });
        }
        return this._libs;
    },

    // ------------------------------------------------------------------ Ebene (über den Fenstern)

    _ebeneBauen(PIXI) {
        if (this.ebene) return;
        const ebene = document.createElement('div');
        ebene.className = 'Astrie-avatar';
        ebene.setAttribute('role', 'img');
        ebene.setAttribute('aria-label', 'Avatar');

        const canvas = document.createElement('canvas');
        canvas.className = 'Astrie-avatar-canvas';
        ebene.append(canvas);

        // Leiste: erscheint, wenn die Maus über dem Modell ist
        const leiste = document.createElement('div');
        leiste.className = 'Astrie-avatar-leiste';
        const knopf = (name, titel, fn) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = `Astrie-avatar-knopf ${name}`;
            b.title = titel;
            b.setAttribute('aria-label', titel);
            b.innerHTML = this.ICONS[name] || '';
            b.addEventListener('click', event => { event.stopPropagation(); fn(); });
            leiste.append(b);
            return b;
        };
        this._kameraKnopf = knopf('kamera', 'Face-Tracking (Webcam) an', () => this.trackingUmschalten(!this._tracking, 'leiste'));
        this._kalibrierKnopf = knopf('kalibrieren', 'Gerade nach vorn schauen und klicken: Kopfhaltung neu kalibrieren', () => this._kalibrieren());
        knopf('modell', 'Eigenes Live2D-Modell wählen (.zip)', () => this._modellWaehlen());
        this._zuruckKnopf = knopf('zurueck', 'Eigenes Modell entfernen (Modell der Mod nutzen)', () => this._eigenesEntfernen());
        knopf('verstecken', 'Avatar ausblenden', () => this.zeigen(false, 'leiste'));
        this._kameraPunkt = document.createElement('span');
        this._kameraPunkt.className = 'Astrie-avatar-kamera-an';
        this._kameraPunkt.textContent = 'Kamera an';
        this._kameraPunkt.hidden = true;
        leiste.prepend(this._kameraPunkt);
        ebene.append(leiste);

        // Kein Modell: Hinweis mit Knopf
        const leer = document.createElement('div');
        leer.className = 'Astrie-avatar-leer';
        leer.innerHTML = '<b>Kein Live2D-Modell</b><span>Ordner mit <code>.model3.json</code> als ZIP wählen</span>';
        const waehlen = document.createElement('button');
        waehlen.type = 'button';
        waehlen.textContent = 'Modell wählen…';
        waehlen.addEventListener('click', () => this._modellWaehlen());
        leer.append(waehlen);
        ebene.append(leer);

        this._eingabe = document.createElement('input');
        this._eingabe.type = 'file';
        this._eingabe.accept = '.zip,application/zip';
        this._eingabe.hidden = true;
        this._eingabe.addEventListener('change', () => {
            const datei = this._eingabe.files?.[0];
            this._eingabe.value = '';
            if (datei) this._eigenesSpeichern(datei);
        });
        ebene.append(this._eingabe);

        document.body.append(ebene);
        this.ebene = ebene;
        this._canvas = canvas;
        this._leiste = leiste;
        this._app = new PIXI.Application({
            view: canvas,
            backgroundAlpha: 0,
            antialias: true,
            autoDensity: true,
            resolution: Math.min(2, window.devicePixelRatio || 1),
            // Für die Prüfung „ist die Maus über dem Modell oder über Durchsichtigem?“ (readPixels)
            preserveDrawingBuffer: true,
            width: 10,
            height: 10
        });
        this._interaktion();
        window.addEventListener('resize', () => this._layout());
        document.addEventListener('visibilitychange', () => this._ticker(!document.hidden && this.sichtbar && Boolean(this.besitzer)));
    },

    ICONS: {
        kamera: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z"/></svg>',
        kalibrieren: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm-7 7H3v4c0 1.1.9 2 2 2h4v-2H5v-4zM5 5h4V3H5c-1.1 0-2 .9-2 2v4h2V5zm14-2h-4v2h4v4h2V5c0-1.1-.9-2-2-2zm0 16h-4v2h4c1.1 0 2-.9 2-2v-4h-2v4z"/></svg>',
        modell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm0 12H4V8h16v10z"/></svg>',
        zurueck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z"/></svg>',
        verstecken: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>'
    },

    /** Position und Größe aus den Einstellungen (Anteile des Bildschirms). */
    _platz() {
        const p = window.Nutzerspeicher?.getSetting?.(this.EINSTELLUNG, null) || {};
        return {
            x: Number.isFinite(p.x) ? p.x : null,   // linke Kante
            y: Number.isFinite(p.y) ? p.y : null,   // obere Kante
            groesse: Number.isFinite(p.groesse) ? Math.max(this.MIN_GROESSE, Math.min(this.MAX_GROESSE, p.groesse)) : 0.55
        };
    },

    _platzSpeichern(p) {
        window.Nutzerspeicher?.setSetting?.(this.EINSTELLUNG, { x: p.x, y: p.y, groesse: p.groesse });
    },

    /** Ebene auf Position/Größe bringen und das Modell einpassen. */
    _layout() {
        if (!this.ebene) return;
        const p = this._platz();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let w, h;
        if (this.modell) {
            const iw = this.modell.internalModel.originalWidth;
            const ih = this.modell.internalModel.originalHeight;
            h = Math.round(p.groesse * vh);
            w = Math.round(Math.min(vw, h * iw / ih));
            h = Math.round(w * ih / iw);
        } else {
            w = 280;
            h = 170;
        }
        // Standard: unten rechts. Immer so, dass mindestens ein Stück sichtbar bleibt.
        let links = p.x == null ? vw - w - 24 : p.x * vw;
        let oben = p.y == null ? vh - h - (this.modell ? 0 : 96) : p.y * vh; // Hinweiskarte nicht unter die Leiste
        links = Math.max(-w * 0.7, Math.min(vw - w * 0.3, links));
        oben = Math.max(-h * 0.7, Math.min(vh - h * 0.3, oben));
        Object.assign(this.ebene.style, { left: `${Math.round(links)}px`, top: `${Math.round(oben)}px`, width: `${w}px`, height: `${h}px` });
        this.ebene.classList.toggle('ohne-modell', !this.modell);
        if (this._app && this.modell) {
            this._app.renderer.resize(w, h);
            const skala = w / this.modell.internalModel.originalWidth;
            this.modell.scale.set(skala);
            this.modell.position.set(w / 2, h / 2);
        }
    },

    // ------------------------------------------------------------------ Laden

    /**
     * Modell laden. `dateien` = [{ pfad, blob }], `einstieg` = Pfad der .model3.json.
     * Gibt Infos fürs Modell zurück: Bewegungsgruppen, Ausdrücke, Bereiche zum Anklicken.
     */
    async laden(besitzer, dateien, einstieg, quelle) {
        const nr = ++this._ladeNr;
        const PIXI = await this._bibliotheken();
        this._ebeneBauen(PIXI);
        this.besitzer = besitzer;
        this._kameraKnopf.hidden = !besitzer.kamera;
        this._kalibrierKnopf.hidden = true;
        this._modellWeg();
        this.quelle = quelle;
        this._zuruckKnopf.hidden = quelle !== 'eigenes';

        if (!einstieg) {
            this._layout();
            this.zeigen(true);
            return this.info();
        }

        // pixi-live2d-display lädt aus File-Objekten (wie bei Drag & Drop eines Ordners): nur der Ordner der
        // .model3.json, und genau eine .model3.json, sonst nimmt die Bibliothek die erste.
        const ordner = einstieg.includes('/') ? einstieg.slice(0, einstieg.lastIndexOf('/') + 1) : '';
        const dateienImOrdner = dateien.filter(d => d.pfad.startsWith(ordner) && (d.pfad === einstieg || !/\.model3?\.json$/i.test(d.pfad)));
        dateienImOrdner.sort((a, b) => (a.pfad === einstieg ? -1 : b.pfad === einstieg ? 1 : 0));
        const files = dateienImOrdner.map(d => {
            const f = new File([d.blob], d.pfad.split('/').pop(), { type: d.blob.type });
            Object.defineProperty(f, 'webkitRelativePath', { value: d.pfad });
            return f;
        });

        let modell;
        try {
            modell = await PIXI.live2d.Live2DModel.from(files, { autoInteract: false, autoUpdate: true });
        } catch (error) {
            throw new Error(`Das Live2D-Modell konnte nicht geladen werden (${error?.message || error}). Unterstützt wird Cubism 3/4 (.model3.json).`);
        }
        if (nr !== this._ladeNr) { modell.destroy(); return this.info(); } // inzwischen ein anderes geladen

        modell.anchor.set(0.5, 0.5);
        this.modell = modell;
        this._app.stage.addChild(modell);
        modell.internalModel.on('afterMotionUpdate', () => this._parameterAnwenden());
        this._grundwerte = this._standardWerte();
        this._layout();
        this.zeigen(true);
        // Leerlauf-Bewegung (Gruppe „Idle“, falls vorhanden) läuft von selbst über den Motion-Manager.
        return this.info();
    },

    _modellWeg() {
        if (!this.modell) return;
        this._app?.stage.removeChild(this.modell);
        this.modell.destroy({ children: true });
        this.modell = null;
        this._ueber.clear();
        this._schauen = null;
        this._mundBis = 0;
    },

    /** Avatar ganz entfernen (Mod gestoppt oder astrie.avatar.entfernen). */
    entfernen(modId) {
        if (this.besitzer && modId && this.besitzer.id !== modId) return;
        this._ladeNr++;
        this.trackingUmschalten(false);
        this._modellWeg();
        this.besitzer = null;
        this.quelle = 'keins';
        if (this.ebene) {
            this.ebene.classList.remove('sichtbar', 'tracking', 'greifbar', 'leiste-an');
            this._ticker(false);
        }
    },

    zeigen(an, von = 'mod') {
        if (!this.ebene) return false;
        this.sichtbar = Boolean(an);
        this.ebene.classList.toggle('sichtbar', this.sichtbar);
        this._ticker(this.sichtbar && !document.hidden);
        if (!this.sichtbar && this._tracking) this.trackingUmschalten(false, von);
        if (von !== 'mod') this._melden('avatar.sichtbar', { sichtbar: this.sichtbar });
        return this.sichtbar;
    },

    /** Zeichnen (app.ticker) und Modell-Update (PIXI.Ticker.shared) zusammen an/aus. */
    _ticker(an) {
        if (!this._app) return;
        if (an) { this._app.ticker.start(); window.PIXI.Ticker.shared.start(); }
        else { this._app.ticker.stop(); window.PIXI.Ticker.shared.stop(); }
    },

    info() {
        const m = this.modell;
        const def = m?.internalModel?.settings;
        const bewegungen = {};
        Object.entries(def?.motions || {}).forEach(([gruppe, liste]) => { bewegungen[gruppe] = liste.length; });
        const core = m?.internalModel?.coreModel;
        const parameter = [];
        if (core) {
            const p = core.getModel().parameters;
            for (let i = 0; i < Math.min(p.count, 200); i++) parameter.push(p.ids[i]);
        }
        return {
            geladen: Boolean(m),
            quelle: this.quelle,
            name: def?.name || null,
            sichtbar: this.sichtbar,
            tracking: Boolean(this._tracking?.laeuft),
            bewegungen,
            ausdruecke: (def?.expressions || []).map(e => e.Name),
            bereiche: Object.keys(m?.internalModel?.hitAreas || {}),
            parameter
        };
    },

    // ------------------------------------------------------------------ Befehle der Mod

    bewegung(gruppe, index) {
        if (!this.modell) throw new Error('Es ist kein Modell geladen.');
        const liste = this.modell.internalModel.settings.motions?.[gruppe];
        if (!liste?.length) throw new Error(`Das Modell hat keine Bewegungsgruppe „${gruppe}“.`);
        // Priorität 3 = FORCE: unterbricht die Leerlauf-Bewegung
        return this.modell.motion(gruppe, index == null ? undefined : Math.max(0, Math.min(liste.length - 1, index | 0)), 3);
    },

    ausdruck(name) {
        if (!this.modell) throw new Error('Es ist kein Modell geladen.');
        const em = this.modell.internalModel.motionManager.expressionManager;
        if (!em) throw new Error('Das Modell hat keine Ausdrücke.');
        if (name == null || name === '') { em.resetExpression(); return true; }
        const namen = (this.modell.internalModel.settings.expressions || []).map(e => e.Name);
        if (!namen.includes(name)) throw new Error(`Das Modell hat keinen Ausdruck „${name}“ (${namen.join(', ') || 'keine'}).`);
        return this.modell.expression(name);
    },

    /** Parameter für `ms` Millisekunden festhalten (0 = bis zum Zurücksetzen mit null). */
    parameter(werte, ms) {
        const bis = ms > 0 ? performance.now() + ms : Infinity;
        Object.entries(werte).forEach(([id, wert]) => {
            if (wert == null) this._ueber.delete(id);
            else this._ueber.set(id, { wert, bis });
        });
        while (this._ueber.size > 64) this._ueber.delete(this._ueber.keys().next().value);
    },

    sprechen(ms) {
        this._mundBis = performance.now() + ms;
    },

    schauen(x, y, ms) {
        this._schauen = x == null ? null : { x, y, bis: performance.now() + ms };
    },

    position({ x, y, groesse }) {
        const p = this._platz();
        if (Number.isFinite(x)) p.x = Math.max(0, Math.min(1, x));
        if (Number.isFinite(y)) p.y = Math.max(0, Math.min(1, y));
        if (Number.isFinite(groesse)) p.groesse = Math.max(this.MIN_GROESSE, Math.min(this.MAX_GROESSE, groesse));
        this._platzSpeichern(p);
        this._layout();
    },

    // ------------------------------------------------------------------ Parameter pro Bild

    /** Standardwerte der Parameter, die das Tracking setzt (nur die, die das Modell hat). */
    _standardWerte() {
        const core = this.modell.internalModel.coreModel;
        const p = core.getModel().parameters;
        const werte = {};
        for (let i = 0; i < p.count; i++) werte[p.ids[i]] = { std: p.defaultValues[i], min: p.minimumValues[i], max: p.maximumValues[i] };
        return werte;
    },

    _setzen(id, wert, gewicht = 1) {
        const g = this._grundwerte[id];
        if (!g) return;
        this.modell.internalModel.coreModel.setParameterValueById(id, Math.max(g.min, Math.min(g.max, wert)), gewicht);
    },

    // Läuft nach der Bewegung und vor Physik/Ausdrücken: so wackeln Haare usw. beim Tracking mit.
    _parameterAnwenden() {
        if (!this.modell) return;
        const jetzt = performance.now();
        const fokus = this.modell.internalModel.focusController;

        const t = this._tracking;
        if (this._zuruecksetzen) {
            // Tracking ist aus: getrackte Werte nicht stehen lassen (Bewegungen setzen nicht jeden Parameter)
            this._zuruecksetzen = false;
            this.TRACKING_PARAMETER.forEach(id => { if (this._grundwerte[id]) this._setzen(id, this._grundwerte[id].std); });
        }
        if (t?.laeuft && t.werte) {
            const w = t.werte;
            fokus.focus(0, 0, true);
            this._setzen('ParamAngleX', w.winkelX);
            this._setzen('ParamAngleY', w.winkelY);
            this._setzen('ParamAngleZ', w.winkelZ);
            this._setzen('ParamBodyAngleX', w.winkelX * 0.3);
            this._setzen('ParamBodyAngleY', w.winkelY * 0.3);
            this._setzen('ParamBodyAngleZ', w.winkelZ * 0.3);
            this._setzen('ParamEyeLOpen', w.augeL);
            this._setzen('ParamEyeROpen', w.augeR);
            this._setzen('ParamEyeBallX', w.blickX);
            this._setzen('ParamEyeBallY', w.blickY);
            this._setzen('ParamBrowLY', w.braueL);
            this._setzen('ParamBrowRY', w.braueR);
            this._setzen('ParamMouthOpenY', w.mund);
            this._setzen('ParamMouthForm', w.mundForm);
        } else if (this._schauen && this._schauen.bis > jetzt) {
            fokus.focus(this._schauen.x, this._schauen.y);
        } else {
            if (this._schauen) this._schauen = null;
            if (this._maus) this.modell.focus(this._maus.x, this._maus.y);
        }

        if (this._mundBis > jetzt) {
            // Sprechen ohne Ton: zwei überlagerte Wellen, damit es nicht wie ein Metronom aussieht
            const s = jetzt / 1000;
            const offen = 0.5 + 0.5 * Math.sin(s * 17) * Math.abs(Math.sin(s * 5.3));
            this._setzen('ParamMouthOpenY', Math.max(offen, 0.1));
        }

        this._ueber.forEach((eintrag, id) => {
            if (eintrag.bis < jetzt) { this._ueber.delete(id); return; }
            this._setzen(id, eintrag.wert);
        });
    },

    // ------------------------------------------------------------------ Maus: Ziehen, Größe, Klick

    _interaktion() {
        const ebene = this.ebene;
        let zug = null;     // { startX, startY, links, oben, bewegt }
        let leisteTimer = 0;
        const leisteZeigen = an => {
            window.clearTimeout(leisteTimer);
            if (an) {
                this._kameraKnopf.hidden = !this.besitzer?.kamera && !this._tracking; // Schalter kann sich ändern
                ebene.classList.add('leiste-an');
            }
            else leisteTimer = window.setTimeout(() => ebene.classList.remove('leiste-an'), 1200);
        };

        // Die Ebene ist für die Maus durchsichtig; nur über sichtbaren Pixeln des Modells wird sie greifbar.
        let geplant = false;
        let letzte = null;
        window.addEventListener('pointermove', event => {
            letzte = event;
            if (this.modell && this.sichtbar) this._maus = this._lokal(event);
            if (geplant || zug) return;
            geplant = true;
            requestAnimationFrame(() => {
                geplant = false;
                if (!letzte || zug) return;
                const greifbar = this._ueberModell(letzte.clientX, letzte.clientY);
                ebene.classList.toggle('greifbar', greifbar);
                if (greifbar || ebene.matches(':hover')) leisteZeigen(true);
                else leisteZeigen(false);
            });
        }, { passive: true });
        this._leiste.addEventListener('pointerenter', () => leisteZeigen(true));

        this._canvas.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            const r = ebene.getBoundingClientRect();
            zug = { startX: event.clientX, startY: event.clientY, links: r.left, oben: r.top, bewegt: false };
            this._canvas.setPointerCapture(event.pointerId);
            ebene.classList.add('zieht');
        });
        this._canvas.addEventListener('pointermove', event => {
            if (!zug) return;
            const dx = event.clientX - zug.startX;
            const dy = event.clientY - zug.startY;
            if (!zug.bewegt && Math.hypot(dx, dy) < 5) return;
            zug.bewegt = true;
            ebene.style.left = `${zug.links + dx}px`;
            ebene.style.top = `${zug.oben + dy}px`;
        });
        const ende = event => {
            if (!zug) return;
            const war = zug;
            zug = null;
            ebene.classList.remove('zieht');
            if (war.bewegt) {
                const r = ebene.getBoundingClientRect();
                const p = this._platz();
                p.x = r.left / window.innerWidth;
                p.y = r.top / window.innerHeight;
                this._platzSpeichern(p);
                this._layout();
            } else if (event.type === 'pointerup' && this.modell) {
                const lokal = this._lokal(event);
                const bereiche = this.modell.hitTest(lokal.x, lokal.y);
                this._melden('avatar.klick', { bereich: bereiche[0] || 'koerper' });
            }
        };
        this._canvas.addEventListener('pointerup', ende);
        this._canvas.addEventListener('pointercancel', ende);

        // Mausrad über dem Modell: Größe ändern (unten mittig bleibt stehen)
        ebene.addEventListener('wheel', event => {
            if (!this.modell || !ebene.classList.contains('greifbar')) return;
            event.preventDefault();
            const r = ebene.getBoundingClientRect();
            const p = this._platz();
            const neu = Math.max(this.MIN_GROESSE, Math.min(this.MAX_GROESSE, p.groesse * (event.deltaY < 0 ? 1.08 : 1 / 1.08)));
            const faktor = neu / p.groesse;
            p.groesse = neu;
            p.x = (r.left + r.width / 2 - r.width * faktor / 2) / window.innerWidth;
            p.y = (r.bottom - r.height * faktor) / window.innerHeight;
            this._platzSpeichern(p);
            this._layout();
        }, { passive: false });
    },

    /** Bildschirmpunkt → Punkt in der Ebene (das ist auch der Weltraum von pixi). */
    _lokal(event) {
        const r = this.ebene.getBoundingClientRect();
        return { x: event.clientX - r.left, y: event.clientY - r.top };
    },

    /** Ist an dieser Stelle ein sichtbarer Pixel des Modells? */
    _ueberModell(x, y) {
        if (!this.modell || !this.sichtbar) return false;
        const r = this.ebene.getBoundingClientRect();
        if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) return false;
        const gl = this._app.renderer.gl;
        const aufloesung = this._app.renderer.resolution;
        const px = Math.floor((x - r.left) * aufloesung);
        const py = Math.floor((r.bottom - y) * aufloesung);
        const pixel = new Uint8Array(4);
        const vorher = gl.getParameter(gl.FRAMEBUFFER_BINDING);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        gl.bindFramebuffer(gl.FRAMEBUFFER, vorher); // pixi seinen Zustand zurückgeben
        return pixel[3] > 24;
    },

    // ------------------------------------------------------------------ Eigenes Modell (ZIP)

    _modellWaehlen() {
        this._eingabe?.click();
    },

    async _db() {
        if (!this._dbP) {
            this._dbP = new Promise((ok, fehler) => {
                const anfrage = indexedDB.open(this.DB_NAME, 1);
                anfrage.onupgradeneeded = () => anfrage.result.createObjectStore('modelle');
                anfrage.onsuccess = () => ok(anfrage.result);
                anfrage.onerror = () => fehler(anfrage.error);
            });
        }
        return this._dbP;
    },

    async _dbTx(modus, arbeit) {
        const db = await this._db();
        return new Promise((ok, fehler) => {
            const tx = db.transaction('modelle', modus);
            const anfrage = arbeit(tx.objectStore('modelle'));
            tx.oncomplete = () => ok(anfrage?.result);
            tx.onerror = () => fehler(tx.error);
        });
    },

    /** { name, einstieg, dateien: [{ pfad, blob }] } oder null */
    async eigenesModell() {
        try { return (await this._dbTx('readonly', s => s.get('eigenes'))) || null; } catch { return null; }
    },

    async _eigenesSpeichern(zip) {
        try {
            if (zip.size > 512 * 1024 * 1024) throw new Error('Die ZIP-Datei ist größer als 512 MB.');
            const eintraege = await window.AstrieMods._zipLesen(zip, 512 * 1024 * 1024);
            const dateien = eintraege.map(e => ({ pfad: e.name.replace(/^\.?\//, ''), blob: e.blob }))
                .filter(d => !d.pfad.startsWith('__MACOSX/') && !d.pfad.split('/').includes('..'));
            const einstiege = dateien.filter(d => /\.model3\.json$/i.test(d.pfad)).sort((a, b) => a.pfad.length - b.pfad.length);
            if (!einstiege.length) throw new Error('In der ZIP-Datei ist keine .model3.json (Live2D Cubism 3/4).');
            const eigenes = { name: zip.name.replace(/\.zip$/i, ''), einstieg: einstiege[0].pfad, dateien };
            const besitzer = this.besitzer;
            if (!besitzer) return;
            await this.laden(besitzer, dateien, eigenes.einstieg, 'eigenes'); // erst prüfen, dann speichern
            await this._dbTx('readwrite', s => s.put(eigenes, 'eigenes'));
            this._melden('avatar.modell', { quelle: 'eigenes', name: eigenes.name });
            window.Popup?.toast?.(`„${eigenes.name}“ ist jetzt dein Avatar.`, { title: 'Avatar', type: 'success' });
        } catch (error) {
            window.Popup?.alert?.(error.message, { title: 'Modell konnte nicht geladen werden', type: 'error' });
        }
    },

    async _eigenesEntfernen() {
        await this._dbTx('readwrite', s => s.delete('eigenes')).catch(() => {});
        this._melden('avatar.modell', { quelle: 'mod', name: null });
        // Die Mod lädt ihr eigenes Modell neu (Ereignis „avatar.modell“); bis dahin der Hinweis.
        if (this.besitzer) this.laden(this.besitzer, [], null, 'keins').catch(() => {});
    },

    // ------------------------------------------------------------------ Face-Tracking (Webcam)

    async trackingUmschalten(an, von = 'mod') {
        if (!an) {
            const t = this._tracking;
            if (!t) return false;
            this._tracking = null;
            t.laeuft = false;
            cancelAnimationFrame(t.rahmen);
            t.stream?.getTracks().forEach(track => track.stop());
            t.landmarker?.close?.();
            this._zuruecksetzen = true;
            this._trackingAnzeige(false);
            this._melden('avatar.tracking', { aktiv: false, von });
            return false;
        }
        if (this._tracking) return true;
        if (!this.besitzer?.kamera) throw new Error('Die Mod hat keine Kamera-Erlaubnis (oder sie ist in den Einstellungen aus).');
        const t = { laeuft: false, werte: null, neutral: null, proben: [], letzte: 0 };
        this._tracking = t;
        this._trackingAnzeige(true, 'startet');
        try {
            t.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
            if (this._tracking !== t) { t.stream.getTracks().forEach(track => track.stop()); return false; }
            t.video = document.createElement('video');
            t.video.muted = true;
            t.video.playsInline = true;
            t.video.srcObject = t.stream;
            await t.video.play();
            const vision = await import(`${this.MEDIAPIPE}vision_bundle.mjs`);
            const fileset = await vision.FilesetResolver.forVisionTasks(`${this.MEDIAPIPE}wasm`);
            const optionen = delegate => ({
                baseOptions: { modelAssetPath: `${this.MEDIAPIPE}face_landmarker.task`, delegate },
                runningMode: 'VIDEO',
                numFaces: 1,
                outputFaceBlendshapes: true
            });
            try { t.landmarker = await vision.FaceLandmarker.createFromOptions(fileset, optionen('GPU')); } catch { t.landmarker = await vision.FaceLandmarker.createFromOptions(fileset, optionen('CPU')); }
            if (this._tracking !== t) { t.landmarker.close(); t.stream.getTracks().forEach(track => track.stop()); return false; }
        } catch (error) {
            if (this._tracking === t) this._tracking = null;
            t.stream?.getTracks().forEach(track => track.stop());
            this._trackingAnzeige(false);
            const grund = error?.name === 'NotAllowedError' ? 'Der Kamerazugriff wurde nicht erlaubt.'
                : error?.name === 'NotFoundError' ? 'Es wurde keine Kamera gefunden.'
                : (error?.message || String(error));
            throw new Error(`Face-Tracking konnte nicht starten: ${grund}`);
        }
        t.laeuft = true;
        this._trackingAnzeige(true);
        this._melden('avatar.tracking', { aktiv: true, von });
        const schritt = () => {
            if (!t.laeuft) return;
            t.rahmen = requestAnimationFrame(schritt);
            const jetzt = performance.now();
            if (jetzt - t.letzte < 1000 / this.TRACKING_FPS || t.video.readyState < 2 || document.hidden) return;
            const dt = (jetzt - (t.letzte || jetzt)) / 1000;
            t.letzte = jetzt;
            let ergebnis;
            try { ergebnis = t.landmarker.detectForVideo(t.video, jetzt); } catch { return; }
            const roh = this._trackingWerte(ergebnis, t.video.videoWidth / Math.max(1, t.video.videoHeight));
            if (roh) this._trackingGlaetten(t, roh, dt);
        };
        t.rahmen = requestAnimationFrame(schritt);
        return true;
    },

    _trackingAnzeige(an, art) {
        if (!this.ebene) return;
        this.ebene.classList.toggle('tracking', Boolean(an));
        this._kameraPunkt.hidden = !an;
        this._kameraPunkt.textContent = art === 'startet' ? 'Kamera startet…' : 'Kamera an';
        this._kameraKnopf.classList.toggle('an', Boolean(an));
        this._kameraKnopf.title = an ? 'Face-Tracking aus (Kamera aus)' : 'Face-Tracking (Webcam) an';
        this._kameraKnopf.setAttribute('aria-label', this._kameraKnopf.title);
        this._kalibrierKnopf.hidden = !an;
    },

    /**
     * Landmarken + Blendshapes → Rohwerte. Gespiegelt wie ein Spiegel (wie VTube Studio):
     * drehst du den Kopf nach rechts, dreht sich der Avatar zur selben Bildschirmseite.
     */
    _trackingWerte(ergebnis, seitenverhaeltnis) {
        const punkte = ergebnis?.faceLandmarks?.[0];
        if (!punkte) return null;
        const bs = {};
        (ergebnis.faceBlendshapes?.[0]?.categories || []).forEach(k => { bs[k.categoryName] = k.score; });
        // x und z sind in Bildbreiten, y in Bildhöhen → y auf Bildbreiten umrechnen
        const p = i => ({ x: punkte[i].x, y: punkte[i].y / seitenverhaeltnis, z: punkte[i].z });
        const augeRechtsAussen = p(33);   // rechtes Auge der Person (im Kamerabild links)
        const augeLinksAussen = p(263);
        const stirn = p(10);
        const kinn = p(152);
        const quer = { x: augeLinksAussen.x - augeRechtsAussen.x, y: augeLinksAussen.y - augeRechtsAussen.y, z: augeLinksAussen.z - augeRechtsAussen.z };
        const hoch = { x: stirn.x - kinn.x, y: stirn.y - kinn.y, z: stirn.z - kinn.z };
        const grad = r => r * 180 / Math.PI;
        // Person dreht sich nach links → ihr linkes Auge geht nach hinten (z größer) → im Spiegel nach links schauen
        const drehung = grad(Math.atan2(quer.z, quer.x));
        // Person schaut hoch → Stirn geht nach hinten
        const nicken = grad(Math.atan2(hoch.z, -hoch.y));
        // Kopf zur Seite neigen (im Bild: Augenlinie kippt)
        const neigung = grad(Math.atan2(quer.y, quer.x));

        const v = name => bs[name] || 0;
        const auge = (blinzeln, weit) => Math.max(0, Math.min(1.2, 1.1 - Math.max(0, blinzeln - 0.1) * 1.6 + weit * 0.4));
        return {
            drehung, nicken, neigung,
            // Spiegel: das rechte Auge der Person ist auf dem Bildschirm rechts = das linke Auge des Avatars
            augeL: auge(v('eyeBlinkRight'), v('eyeWideRight')),
            augeR: auge(v('eyeBlinkLeft'), v('eyeWideLeft')),
            blickX: Math.max(-1, Math.min(1, (v('eyeLookOutRight') + v('eyeLookInLeft') - v('eyeLookInRight') - v('eyeLookOutLeft')) * 1.2)),
            blickY: Math.max(-1, Math.min(1, (v('eyeLookUpLeft') + v('eyeLookUpRight') - v('eyeLookDownLeft') - v('eyeLookDownRight')) * 1.2)),
            braueL: Math.max(-1, Math.min(1, (v('browOuterUpRight') + v('browInnerUp') * 0.5) * 1.6 - v('browDownRight') * 1.4)),
            braueR: Math.max(-1, Math.min(1, (v('browOuterUpLeft') + v('browInnerUp') * 0.5) * 1.6 - v('browDownLeft') * 1.4)),
            mund: Math.max(0, Math.min(1, (v('jawOpen') - 0.04) * 2.2)),
            mundForm: Math.max(-1, Math.min(1, (v('mouthSmileLeft') + v('mouthSmileRight')) * 1.1 - (v('mouthFrownLeft') + v('mouthFrownRight')) * 0.9 - 0.15))
        };
    },

    _trackingGlaetten(t, roh, dt) {
        // Die erste knappe Sekunde = Ruhehaltung (danach jederzeit über „Kalibrieren“ neu)
        if (!t.neutral) {
            t.proben.push(roh);
            if (t.proben.length < 20) return;
            const mittel = k => t.proben.reduce((s, x) => s + x[k], 0) / t.proben.length;
            t.neutral = { drehung: mittel('drehung'), nicken: mittel('nicken'), neigung: mittel('neigung') };
            t.proben = [];
        }
        if (t.kalibrieren) {
            t.neutral = { drehung: roh.drehung, nicken: roh.nicken, neigung: roh.neigung };
            t.kalibrieren = false;
        }
        const ziel = {
            ...roh,
            winkelX: -(roh.drehung - t.neutral.drehung) * 1.2,
            winkelY: (roh.nicken - t.neutral.nicken) * 1.2,
            // ParamAngleZ > 0 neigt den Kopf zur linken Bildschirmseite (gemessen an Hiyori, Cubism 4)
            winkelZ: roh.neigung - t.neutral.neigung
        };
        if (!t.werte) { t.werte = ziel; return; }
        // Exponentiell glätten; Augen und Mund schneller als der Kopf
        const a = tau => 1 - Math.exp(-dt / tau);
        const kopf = a(0.09);
        const schnell = a(0.04);
        Object.keys(ziel).forEach(k => {
            const f = /^(augeL|augeR|mund)$/.test(k) ? schnell : kopf;
            t.werte[k] += (ziel[k] - t.werte[k]) * f;
        });
    },

    _kalibrieren() {
        if (this._tracking) this._tracking.kalibrieren = true;
    },

    // ------------------------------------------------------------------ Ereignisse an die Mod

    _melden(name, daten) {
        if (this.besitzer) window.AstrieMods?._anEine?.(this.besitzer.id, name, daten);
    }
};

window.AstrieAvatar = AstrieAvatar;
