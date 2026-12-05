// Astrie framework – Avatar: ein Live2D-Modell, das über dem Desktop schwebt (wie VTube Studio).
//
// Gesteuert von genau einer Mod (Erlaubnis „avatar“, API astrie.avatar.* in Mod_kern.js).
// Die Mod sieht dabei nie die Seite, nie die Kamera und nie das Mikrofon – sie schickt nur Befehle
// (Bewegung, Ausdruck, Parameter) und bekommt Ereignisse (avatar.klick, avatar.tracking, …).
//
//   Live2D:    PixiJS 8 + untitled-pixi-live2d-engine + Live2D Cubism Core 6     → Res/Lib/live2d/
//              Cubism 2 nur mit der Laufzeit live2d.min.js. AstrieOS liefert sie nicht mit (proprietär, seit 2019
//              nicht mehr verteilt): Die Person wählt ihre eigene Datei (Modell-Menü → „Cubism-2-Laufzeit…“),
//              sie bleibt nur in diesem Browser (IndexedDB). Für eigene Server: Res/Lib/live2d/live2d.min.js.
//   Tracking:  MediaPipe Face Landmarker über die Webcam (Erlaubnis „kamera“)   → Res/Lib/mediapipe/
//   Lip-Sync:  Pegel vom Mikrofon → Mund (Erlaubnis „mikrofon“), nur Web Audio
//   Bauen:     Werkzeuge/Live2D/bauen.sh
//
// Formate: Cubism 3/4/5 (.model3.json + .moc3, auch Cubism 5.3 / moc3 v6), Cubism 2 (.model.json + .moc),
// nur .moc3/.moc ohne Einstellungsdatei (wird erzeugt), Ordner von VTube Studio (.vtube.json) – als ZIP,
// Ordner, einzelne Dateien oder per Drag & Drop. Pfade werden tolerant aufgelöst (Groß/Klein, \, %20, Umlaute).
//
// Alles lädt erst, wenn eine Mod den Avatar benutzt; die ~19 MB fürs Tracking erst, wenn die Kamera angeht.
// Kamera und Mikrofon bleiben in diesem Fenster: Es werden nur Kopfwinkel, Augen und Mund ans Modell gegeben.
const AstrieAvatar = {
    LIVE2D: '/Res/Lib/live2d/',
    MEDIAPIPE: '/Res/Lib/mediapipe/',
    EINSTELLUNG: 'avatar',          // Nutzerspeicher: { x, y, groesse }
    DB_NAME: 'astrieos_avatar',     // eigenes Modell, gewählt in der Avatar-Leiste
    MAX_MODELL_BYTES: 512 * 1024 * 1024,
    // SHA-256 bekannter, unveränderter live2d.min.js (Cubism 2 SDK) – andere Dateien nur nach Warnung
    CUBISM2_BEKANNT: {
        e4ea1f18bdd44b65394ffd5a1bab16982e88757d45134d1bd0737c8a6b3ddd08: '2.1.00_1'
    },
    MIN_GROESSE: 0.15,              // Höhe als Anteil der Fensterhöhe
    MAX_GROESSE: 1.2,
    TRACKING_FPS: 30,
    TRACKING_PARAMETER: ['ParamAngleX', 'ParamAngleY', 'ParamAngleZ', 'ParamBodyAngleX', 'ParamBodyAngleY', 'ParamBodyAngleZ',
        'ParamEyeLOpen', 'ParamEyeROpen', 'ParamEyeBallX', 'ParamEyeBallY', 'ParamBrowLY', 'ParamBrowRY', 'ParamMouthOpenY', 'ParamMouthForm'],
    // Cubism 2 heißt anders und kennt keine Grenzen pro Parameter
    CUBISM2: {
        ParamAngleX: ['PARAM_ANGLE_X', -30, 30], ParamAngleY: ['PARAM_ANGLE_Y', -30, 30], ParamAngleZ: ['PARAM_ANGLE_Z', -30, 30],
        ParamBodyAngleX: ['PARAM_BODY_ANGLE_X', -10, 10], ParamBodyAngleY: ['PARAM_BODY_ANGLE_Y', -10, 10], ParamBodyAngleZ: ['PARAM_BODY_ANGLE_Z', -10, 10],
        ParamEyeLOpen: ['PARAM_EYE_L_OPEN', 0, 1.2], ParamEyeROpen: ['PARAM_EYE_R_OPEN', 0, 1.2],
        ParamEyeBallX: ['PARAM_EYE_BALL_X', -1, 1], ParamEyeBallY: ['PARAM_EYE_BALL_Y', -1, 1],
        ParamBrowLY: ['PARAM_BROW_L_Y', -1, 1], ParamBrowRY: ['PARAM_BROW_R_Y', -1, 1],
        ParamMouthOpenY: ['PARAM_MOUTH_OPEN_Y', 0, 1], ParamMouthForm: ['PARAM_MOUTH_FORM', -1, 1],
        ParamCheek: ['PARAM_CHEEK', 0, 1]
    },
    MOC3_VERSIONEN: { 1: '3.0', 2: '3.3', 3: '4.0', 4: '4.2', 5: '5.0', 6: '5.3' },

    besitzer: null,     // { id, name, kamera, mikrofon } – die Mod, der der Avatar gehört
    modell: null,       // PIXI.live2d.Live2DModel
    quelle: 'keins',    // keins | mod | eigenes
    format: null,       // { cubism: '2' | '3.0' … '5.3', erzeugt: bool, warnungen: [] }
    sichtbar: true,
    ebene: null,
    _app: null,
    cubism2: false,     // Cubism-2-Laufzeit da?
    cubism2Quelle: null, // seite | server | eigene (von der Person gewählt) | geloescht
    _libs: null,
    _ladeNr: 0,
    _ueber: new Map(),  // Parameter-ID → { wert, bis } (astrie.avatar.parameter)
    _mundBis: 0,        // astrie.avatar.sprechen
    _schauen: null,     // { x, y, bis } (astrie.avatar.schauen)
    _tracking: null,    // siehe trackingUmschalten
    _mikro: null,       // siehe mikrofonUmschalten
    _letztesBild: 0,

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
                this._core6Anpassen();
                await this._cubism2Laden();
                if (!window.PIXI?.Application) await this._skript(`${this.LIVE2D}pixi.min.js`);
                if (!window.PIXI.live2d?.Live2DModel) await this._skript(`${this.LIVE2D}${this.cubism2 ? 'live2d-engine.min.js' : 'live2d-engine-cubism.min.js'}`);
                window.PIXI.extensions.add(window.PIXI.live2d.Live2DPlugin);
                return window.PIXI;
            })().catch(error => {
                this._libs = null;
                throw new Error(`Live2D konnte nicht geladen werden: ${error.message}`);
            });
        }
        return this._libs;
    },

    /**
     * Cubism 2 braucht live2d.min.js. Woher: schon geladen, auf dem eigenen Server (Res/Lib/live2d/, nicht im Repo)
     * oder die Datei, die die Person selbst gewählt hat (IndexedDB). Ohne: nur Cubism 3–5.
     */
    async _cubism2Laden() {
        this.cubism2 = false;
        this.cubism2Quelle = null;
        if (window.Live2D) {
            this.cubism2Quelle = 'seite';
        } else if (await fetch(`${this.LIVE2D}live2d.min.js`, { method: 'HEAD' }).then(r => r.ok && !/html/i.test(r.headers.get('content-type') || '')).catch(() => false)) {
            await this._skript(`${this.LIVE2D}live2d.min.js`).then(() => { this.cubism2Quelle = 'server'; }).catch(() => {});
        } else {
            const eigene = await this._dbTx('readonly', s => s.get('cubism2')).catch(() => null);
            if (eigene?.blob) {
                const url = URL.createObjectURL(eigene.blob);
                await this._skript(url).then(() => { this.cubism2Quelle = 'eigene'; }).catch(() => {}).finally(() => URL.revokeObjectURL(url));
            }
        }
        this.cubism2 = Boolean(window.Live2D?.getVersionStr);
        if (!this.cubism2) this.cubism2Quelle = null;
    },

    /** Prüft eine gewählte live2d.min.js. → { blob, name, version, sha256, bekannt } */
    async _cubism2Pruefen(datei) {
        if (!/\.js$/i.test(datei.name) || datei.size < 20000 || datei.size > 2 * 1024 * 1024) {
            throw new Error('Bitte die Datei live2d.min.js aus dem Cubism 2 SDK wählen (eine .js-Datei, etwa 130 KB).');
        }
        const text = await datei.text();
        if (!/window\.Live2D\s*=/.test(text) || !text.includes('getVersionStr')) {
            throw new Error(`„${datei.name}“ ist keine Cubism-2-Laufzeit (live2d.min.js).`);
        }
        const bytes = new TextEncoder().encode(text);
        const hash = crypto.subtle
            ? [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('')
            : null;
        const version = this.CUBISM2_BEKANNT[hash] || text.match(/"(2\.\d+\.\d+(?:_\d+)?)"/)?.[1] || '2.x';
        return { blob: new Blob([bytes], { type: 'text/javascript' }), name: datei.name, version, sha256: hash, bekannt: Boolean(this.CUBISM2_BEKANNT[hash]) };
    },

    /**
     * Die Person wählt ihre eigene live2d.min.js. Sie wird nur hier im Browser gespeichert; AstrieOS lädt danach
     * einmal neu, weil der Renderer dann eine andere Engine braucht. `wartend` = Cubism-2-Modell, das danach laden soll.
     */
    async cubism2Hinzufuegen(datei, wartend = null) {
        const laufzeit = await this._cubism2Pruefen(datei);
        if (!laufzeit.bekannt) {
            const weiter = await window.Popup?.confirm?.(
                `„${laufzeit.name}“ ist nicht die bekannte live2d.min.js ${Object.values(this.CUBISM2_BEKANNT).join(', ')}.\n\n` +
                'Die Datei läuft mit allen Rechten in AstrieOS (wie AstrieOS selbst). Nur weitermachen, wenn sie aus einer Quelle stammt, der du vertraust – am besten aus dem originalen Cubism 2 SDK.',
                { title: 'Cubism-2-Laufzeit', type: 'warning', confirmLabel: 'Trotzdem nutzen' });
            if (!weiter) return false;
        }
        const { blob, name, version, sha256 } = laufzeit;
        await this._dbTx('readwrite', s => s.put({ blob, name, version, sha256, datum: Date.now() }, 'cubism2'));
        if (wartend) await this._dbTx('readwrite', s => s.put(wartend, 'eigenes'));
        const neu = await window.Popup?.confirm?.(
            `Cubism-2-Laufzeit ${version} gespeichert (nur in diesem Browser).\n\nDamit sie aktiv wird, lädt AstrieOS einmal neu.` +
            (wartend ? ` Danach erscheint „${wartend.name}“.` : ''),
            { title: 'Cubism-2-Laufzeit', type: 'success', confirmLabel: 'Jetzt neu laden', cancelLabel: 'Später' });
        if (neu) location.reload();
        return true;
    },

    async cubism2Entfernen() {
        const ok = await window.Popup?.confirm?.('Die gespeicherte Cubism-2-Laufzeit löschen? Cubism-2-Modelle gehen danach nicht mehr (nach dem nächsten Neuladen).',
            { title: 'Cubism-2-Laufzeit', type: 'warning', confirmLabel: 'Löschen', danger: true });
        if (!ok) return false;
        await this._dbTx('readwrite', s => s.delete('cubism2'));
        this.cubism2Quelle = 'geloescht';  // bleibt bis zum Neuladen aktiv
        window.Popup?.toast?.('Cubism-2-Laufzeit gelöscht.', { title: 'Avatar', type: 'success' });
        return true;
    },

    /** Cubism-2-Modell ohne Laufzeit: erklären und anbieten, die eigene live2d.min.js zu wählen. */
    async _cubism2Anbieten(wartend) {
        const waehlen = await window.Popup?.confirm?.(
            'Das ist ein Cubism-2-Modell (.moc). Dafür braucht AstrieOS die Laufzeit live2d.min.js aus dem alten Cubism 2 SDK von Live2D.\n\n' +
            'AstrieOS darf sie nicht mitliefern. Wenn du sie hast, wähle sie aus – sie bleibt nur in diesem Browser. ' +
            'Alternativ: das Modell im aktuellen Cubism Editor als Cubism 3+ exportieren.',
            { title: 'Cubism 2', confirmLabel: 'live2d.min.js wählen…' });
        if (!waehlen) return;
        this._cubism2Wartend = wartend;
        this._laufzeitEingabe.click();
    },

    /**
     * Cubism Core 6 (Editor 5.3, moc3 v6) gegen die Web-Renderer, die noch für Cubism 5.0–5.2 gebaut sind:
     *  - drawables.renderOrders gibt es nicht mehr (jetzt model.getRenderOrders(), Drawables + Offscreens
     *    zusammen) → für die Drawables nachbauen, in derselben Reihenfolge.
     *  - Neue Blend-Modi (Screen, Overlay, Add Glow …) und „Offscreens“ (Gruppen mit eigener Deckkraft und
     *    eigenem Blend) kennen die Renderer nicht. Annäherung: Modi auf additiv/multiplikativ abbilden,
     *    Gruppendeckkraft auf die Drawables übertragen, Nicht-Darstellbares ausblenden (sonst erscheinen
     *    farbige Rechtecke). Ältere Modelle bleiben unverändert.
     */
    _core6Anpassen() {
        const C = window.Live2DCubismCore;
        if (!C?.Model?.fromMoc || C.Model.fromMoc.astrie) return;
        // Farb-Blend (Cubism 5.3) → alte Flags: 1 = additiv, 2 = multiplikativ, 0 = normal, -1 = nicht darstellbar
        const ABBILD = { 0: 0, 1: 1, 2: 2, 3: 1, 4: 1, 9: 1, 10: 1, 11: 1, 15: 1, 5: 2, 6: 2, 7: 2, 8: 2, 12: -1, 13: -1, 14: -1, 16: -1, 17: -1 };
        const original = C.Model.fromMoc;
        C.Model.fromMoc = function (moc) {
            const model = original.call(this, moc);
            if (!model || typeof model.getRenderOrders !== 'function') return model;
            const d = model.drawables;
            const n = d.count;
            if (!('renderOrders' in d)) {
                const raenge = new Int32Array(n);
                const index = Array.from({ length: n }, (_, i) => i);
                Object.defineProperty(d, 'renderOrders', {
                    configurable: true,
                    get() {
                        const alle = model.getRenderOrders();
                        if (alle.length === n) return alle;
                        index.sort((a, b) => alle[a] - alle[b]);
                        for (let r = 0; r < n; r++) raenge[index[r]] = r;
                        return raenge;
                    }
                });
            }
            const o = model.offscreens;
            const p = model.parts;
            if (!d.blendModes) return model;
            // Offscreens über jedem Drawable (innen → außen)
            const ueber = [];
            for (let i = 0; i < n; i++) {
                const liste = [];
                for (let teil = d.parentPartIndices[i], schutz = 0; teil >= 0 && schutz < 256; teil = p.parentIndices[teil], schutz++) {
                    const k = p.offscreenIndices?.[teil];
                    if (k != null && k >= 0) liste.push(k);
                }
                ueber.push(liste);
            }
            const verstecken = new Uint8Array(n);
            // Ebenen mit Alpha „Atop/Out“ (selbst oder in ihrer Gruppe), die in der Grundpose unsichtbar sind,
            // sind Effekte (Hologramm, Schatten …): als normale Ebene gemalt ergäben sie Flächen und Schleier.
            const effekt = new Uint8Array(n);
            for (let i = 0; i < n; i++) {
                let farbe = d.blendModes[i] & 0xff;
                if (farbe === 0) for (const k of ueber[i]) { const f = o.blendModes[k] & 0xff; if (f !== 0) { farbe = f; break; } }
                const ziel = ABBILD[farbe] ?? 0;
                // Ausschneide-Gruppen (Alpha „Conjoint/Disjoint Over“) ergeben ohne Offscreen nur Rechtecke
                const ausschneiden = ueber[i].some(k => ((o.blendModes[k] >> 8) & 0xff) >= 3);
                // Additiv mit Alpha „Atop“ soll nur auf schon Gemaltem leuchten – ohne Offscreen leuchtet es ins Leere
                const alpha = (d.blendModes[i] >> 8) & 0xff;
                const insLeere = ziel === 1 && alpha === 1;
                const gruppenAlpha = ueber[i].some(k => { const a = (o.blendModes[k] >> 8) & 0xff; return a === 1 || a === 2; });
                if (alpha === 1 || alpha === 2 || gruppenAlpha) effekt[i] = 1;
                if (ziel === -1 || ausschneiden || insLeere) verstecken[i] = 1;
                else if (ziel) d.constantFlags[i] = (d.constantFlags[i] & ~3) | ziel;
            }
            const gruppen = ueber.some(l => l.length);
            if (!gruppen && !verstecken.some(Boolean) && !effekt.some(Boolean)) return model;
            const update = model.update.bind(model);
            let erstes = true;
            model.update = function () {
                update();
                const deckkraft = d.opacities;
                if (erstes) { // Grundpose (ein eigenes update() vorher würde die Masken des Renderers stören)
                    erstes = false;
                    for (let i = 0; i < n; i++) if (effekt[i] && deckkraft[i] < 0.01) verstecken[i] = 1;
                }
                for (let i = 0; i < n; i++) {
                    if (verstecken[i]) { deckkraft[i] = 0; continue; }
                    for (const k of ueber[i]) deckkraft[i] *= o.opacities[k];
                }
            };
            return model;
        };
        C.Model.fromMoc.astrie = true;
    },

    // ------------------------------------------------------------------ Ebene (über den Fenstern)

    async _ebeneBauen(PIXI) {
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
            b.addEventListener('click', event => { event.stopPropagation(); fn(event); });
            leiste.append(b);
            return b;
        };
        this._kameraPunkt = document.createElement('span');
        this._kameraPunkt.className = 'Astrie-avatar-an kamera';
        this._kameraPunkt.hidden = true;
        this._mikroPunkt = document.createElement('span');
        this._mikroPunkt.className = 'Astrie-avatar-an mikro';
        this._mikroPunkt.hidden = true;
        leiste.append(this._kameraPunkt, this._mikroPunkt);
        this._kameraKnopf = knopf('kamera', 'Face-Tracking (Webcam) an', () => this._ausLeiste(() => this.trackingUmschalten(!this._tracking, 'leiste')));
        this._mikroKnopf = knopf('mikro', 'Lip-Sync (Mikrofon) an', () => this._ausLeiste(() => this.mikrofonUmschalten(!this._mikro, 'leiste')));
        this._kalibrierKnopf = knopf('kalibrieren', 'Gerade nach vorn schauen und klicken: Kopfhaltung neu kalibrieren', () => this._kalibrieren());
        this._modellKnopf = knopf('modell', 'Eigenes Live2D-Modell wählen', () => this._menue(this._modellKnopf));
        this._zuruckKnopf = knopf('zurueck', 'Eigenes Modell entfernen (Modell der Mod nutzen)', () => this._eigenesEntfernen());
        knopf('verstecken', 'Avatar ausblenden', () => this.zeigen(false, 'leiste'));
        ebene.append(leiste);

        // Menü „Modell wählen“: Dateien/ZIP oder Ordner
        const menue = document.createElement('div');
        menue.className = 'Astrie-avatar-menue';
        menue.hidden = true;
        const eintrag = (text, fn) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = text;
            b.addEventListener('click', event => { event.stopPropagation(); menue.hidden = true; fn(); });
            menue.append(b);
            return b;
        };
        eintrag('ZIP oder Dateien…', () => this._eingabe.click());
        eintrag('Ordner…', () => this._ordnerEingabe.click());
        this._laufzeitEintrag = eintrag('Cubism-2-Laufzeit…', () => {
            if (this.cubism2Quelle === 'eigene') this.cubism2Entfernen().catch(() => {});
            else { this._cubism2Wartend = null; this._laufzeitEingabe.click(); }
        });
        ebene.append(menue);
        this._menueEl = menue;
        document.addEventListener('pointerdown', event => { if (!menue.contains(event.target)) menue.hidden = true; });

        // Kein Modell: Hinweis mit Knöpfen
        const leer = document.createElement('div');
        leer.className = 'Astrie-avatar-leer';
        leer.innerHTML = '<b>Kein Live2D-Modell</b><span>ZIP, Ordner oder Dateien hierher ziehen – <code>.model3.json</code>, <code>.moc3</code> und VTube-Studio-Ordner gehen.</span>';
        const zeile = document.createElement('div');
        zeile.className = 'Astrie-avatar-leer-knoepfe';
        const leerKnopf = (text, fn) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = text;
            b.addEventListener('click', fn);
            zeile.append(b);
        };
        leerKnopf('ZIP / Dateien…', () => this._eingabe.click());
        leerKnopf('Ordner…', () => this._ordnerEingabe.click());
        leer.append(zeile);
        ebene.append(leer);

        const ablage = document.createElement('div');
        ablage.className = 'Astrie-avatar-ablage';
        ablage.textContent = 'Modell hier ablegen';
        ebene.append(ablage);

        const eingabe = (ordner) => {
            const e = document.createElement('input');
            e.type = 'file';
            e.hidden = true;
            if (ordner) e.webkitdirectory = true;
            else {
                e.multiple = true;
                e.accept = '.zip,.json,.moc3,.moc,.png,.jpg,.jpeg,.webp,.mtn,application/zip';
            }
            e.addEventListener('change', () => {
                const liste = [...(e.files || [])];
                e.value = '';
                if (liste.length) this._eigenesAusDateien(liste);
            });
            ebene.append(e);
            return e;
        };
        this._eingabe = eingabe(false);
        this._ordnerEingabe = eingabe(true);
        // Eigene live2d.min.js (Cubism 2)
        const laufzeit = document.createElement('input');
        laufzeit.type = 'file';
        laufzeit.hidden = true;
        laufzeit.accept = '.js,text/javascript';
        laufzeit.addEventListener('change', () => {
            const datei = laufzeit.files?.[0];
            laufzeit.value = '';
            if (datei) this._ausLeiste(() => this.cubism2Hinzufuegen(datei, this._cubism2Wartend));
        });
        ebene.append(laufzeit);
        this._laufzeitEingabe = laufzeit;

        document.body.append(ebene);
        this.ebene = ebene;
        this._canvas = canvas;
        this._leiste = leiste;
        const app = new PIXI.Application();
        await app.init({
            canvas,
            preference: 'webgl',
            backgroundAlpha: 0,
            antialias: true,
            autoDensity: true,
            resolution: Math.min(2, window.devicePixelRatio || 1),
            // Für die Prüfung „ist die Maus über dem Modell oder über Durchsichtigem?“ (readPixels)
            preserveDrawingBuffer: true,
            width: 10,
            height: 10
        });
        this._app = app;
        this._interaktion();
        this._ablageBinden();
        window.addEventListener('resize', () => this._layout());
        document.addEventListener('visibilitychange', () => this._ticker(!document.hidden && this.sichtbar && Boolean(this.besitzer)));
    },

    ICONS: {
        kamera: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z"/></svg>',
        mikro: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/></svg>',
        kalibrieren: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm-7 7H3v4c0 1.1.9 2 2 2h4v-2H5v-4zM5 5h4V3H5c-1.1 0-2 .9-2 2v4h2V5zm14-2h-4v2h4v4h2V5c0-1.1-.9-2-2-2zm0 16h-4v2h4c1.1 0 2-.9 2-2v-4h-2v4z"/></svg>',
        modell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm0 12H4V8h16v10z"/></svg>',
        zurueck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z"/></svg>',
        verstecken: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>'
    },

    _menue(anker) {
        const m = this._menueEl;
        m.hidden = !m.hidden;
        if (m.hidden) return;
        // Cubism 2: hinzufügen (fehlt), entfernen (selbst gewählt), nichts (vom Server)
        this._laufzeitEintrag.hidden = this.cubism2 && this.cubism2Quelle !== 'eigene';
        this._laufzeitEintrag.textContent = this.cubism2Quelle === 'eigene' ? 'Cubism-2-Laufzeit entfernen' : 'Cubism-2-Laufzeit hinzufügen…';
        const r = anker.getBoundingClientRect();
        const e = this.ebene.getBoundingClientRect();
        m.style.top = `${r.bottom - e.top + 6}px`;
        m.style.right = `${e.right - r.right}px`;
    },

    /** Knöpfe der Leiste: Fehler (z. B. Kamera verweigert) als Meldung statt im Nichts. */
    async _ausLeiste(fn) {
        try { await fn(); } catch (error) {
            window.Popup?.toast?.(error.message, { title: 'Avatar', type: 'error' });
        }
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
            w = 300;
            h = 190;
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

    // ------------------------------------------------------------------ Formate: Dateien → ladbares Modell

    /** Pfad säubern: \ → /, ./ weg, .. auflösen. */
    _pfad(roh) {
        const teile = [];
        String(roh).replace(/\\/g, '/').split('/').forEach(t => {
            if (!t || t === '.') return;
            if (t === '..') teile.pop();
            else teile.push(t);
        });
        return teile.join('/');
    },

    _ordner(pfad) {
        return pfad.includes('/') ? pfad.slice(0, pfad.lastIndexOf('/') + 1) : '';
    },

    async _json(blob) {
        const text = (await blob.text()).replace(/^﻿/, '');
        try { return JSON.parse(text); } catch (error) { throw new Error(`Ungültiges JSON (${error.message}).`); }
    },

    /** Datei zu einem Verweis finden: genau → ohne Groß/Klein → URL-dekodiert → eindeutiger Dateiname. */
    _finder(dateien, basis) {
        const genau = new Map(dateien.map(d => [d.pfad, d]));
        const klein = new Map();
        const nachName = new Map();
        dateien.forEach(d => {
            const k = d.pfad.toLowerCase();
            if (!klein.has(k)) klein.set(k, d);
            const n = k.split('/').pop();
            nachName.set(n, nachName.has(n) ? null : d); // null = mehrdeutig
        });
        return ref => {
            if (typeof ref !== 'string' || !ref.trim()) return null;
            const kandidaten = [ref];
            try { const dek = decodeURIComponent(ref); if (dek !== ref) kandidaten.push(dek); } catch { /* bleibt wie es ist */ }
            for (const k of kandidaten) {
                const voll = this._pfad(basis + k.replace(/\\/g, '/'));
                const d = genau.get(voll) || klein.get(voll.toLowerCase());
                if (d) return d;
            }
            for (const k of kandidaten) {
                const d = nachName.get(this._pfad(k).toLowerCase().split('/').pop());
                if (d) return d;
            }
            return null;
        };
    },

    /** Welche Datei ist das Modell? `wunsch` = Pfad von der Mod (optional). */
    async _einstiegFinden(dateien, wunsch) {
        const sichtbar = dateien.filter(d => !/(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db)(\/|$)/i.test(d.pfad));
        if (wunsch) {
            const w = this._pfad(wunsch);
            const d = sichtbar.find(x => x.pfad === w) || sichtbar.find(x => x.pfad.toLowerCase() === w.toLowerCase());
            if (!d) throw new Error(`„${wunsch}“ ist nicht im Paket.`);
            if (/\.model3\.json$/i.test(d.pfad)) return { art: 'cubism3', datei: d };
            if (/\.moc3$/i.test(d.pfad)) return { art: 'moc3', datei: d };
            if (/\.moc$/i.test(d.pfad)) return { art: 'moc', datei: d };
            if (/\.json$/i.test(d.pfad)) return { art: 'cubism2', datei: d };
            throw new Error(`„${wunsch}“ ist keine Live2D-Datei (.model3.json, .model.json, .moc3 oder .moc).`);
        }
        const kuerzer = (a, b) => a.pfad.split('/').length - b.pfad.split('/').length || a.pfad.length - b.pfad.length;
        // VTube-Studio-Ordner: .vtube.json zeigt auf das richtige Modell
        for (const vtube of sichtbar.filter(d => /\.vtube\.json$/i.test(d.pfad)).sort(kuerzer)) {
            try {
                const ref = (await this._json(vtube.blob))?.FileReferences?.Model;
                const d = this._finder(sichtbar, this._ordner(vtube.pfad))(ref);
                if (d && /\.model3\.json$/i.test(d.pfad)) return { art: 'cubism3', datei: d };
            } catch { /* nächste */ }
        }
        const model3 = sichtbar.filter(d => /\.model3\.json$/i.test(d.pfad)).sort(kuerzer);
        if (model3.length) return { art: 'cubism3', datei: model3[0] };
        // Cubism 2: .model.json, oder irgendein JSON mit "model": "….moc"
        const jsons = sichtbar.filter(d => /\.json$/i.test(d.pfad) && d.blob.size < 2 * 1024 * 1024)
            .sort((a, b) => Number(/\.model\.json$/i.test(b.pfad)) - Number(/\.model\.json$/i.test(a.pfad)) || kuerzer(a, b));
        for (const d of jsons.slice(0, 40)) {
            try { if (/\.moc$/i.test((await this._json(d.blob))?.model || '')) return { art: 'cubism2', datei: d }; } catch { /* kein JSON */ }
        }
        const moc3 = sichtbar.filter(d => /\.moc3$/i.test(d.pfad)).sort(kuerzer);
        if (moc3.length) return { art: 'moc3', datei: moc3[0] };
        const moc = sichtbar.filter(d => /\.moc$/i.test(d.pfad)).sort(kuerzer);
        if (moc.length) return { art: 'moc', datei: moc[0] };
        throw new Error('Keine Live2D-Dateien gefunden. Gesucht: .model3.json, .model.json, .moc3 oder .moc (am besten den ganzen Modell-Ordner wählen).');
    },

    /**
     * Dateien → { files, einstellungen, cubism, erzeugt, warnungen }. Alle Dateien bekommen kurze ASCII-Namen
     * (m/0.moc3, m/1.png …), und die Einstellungen zeigen genau darauf – so stören weder Umlaute,
     * japanische Namen, Leerzeichen noch Groß/Klein-Fehler aus Windows-ZIPs.
     */
    async _vorbereiten(dateien, wunsch) {
        const { art, datei } = await this._einstiegFinden(dateien, wunsch);
        const basis = this._ordner(datei.pfad);
        const finde = this._finder(dateien, basis);
        const files = [];
        const schon = new Map();      // Quellpfad → neuer Name
        const warnungen = [];
        const fehlt = [];
        const nimm = (ref, pflicht) => {
            const d = finde(ref);
            if (!d) {
                (pflicht ? fehlt : warnungen).push(String(ref));
                return null;
            }
            if (schon.has(d.pfad)) return schon.get(d.pfad);
            const endung = (d.pfad.match(/\.[a-z0-9]+(\.json)?$/i)?.[0] || '').toLowerCase();
            const name = `m/${files.length}${endung}`;
            files.push({ pfad: name, blob: d.blob });
            schon.set(d.pfad, name);
            return name;
        };
        const imOrdner = re => dateien.filter(d => d.pfad.startsWith(basis) && re.test(d.pfad))
            .sort((a, b) => a.pfad.localeCompare(b.pfad, undefined, { numeric: true }));
        const bilder = () => imOrdner(/\.(png|jpe?g|webp)$/i).map(d => d.pfad.slice(basis.length));
        const stamm = p => p.split('/').pop().replace(/\.[^.]+(\.json)?$/i, '').replace(/\.(exp3|motion3|exp|mtn)$/i, '');
        let einstellungen;
        let cubism;
        let erzeugt = false;

        if (art === 'cubism3' || art === 'moc3') {
            let roh;
            if (art === 'cubism3') roh = await this._json(datei.blob);
            else {
                // Nur eine .moc3: Einstellungen aus dem, was im Ordner liegt
                erzeugt = true;
                roh = {
                    Version: 3,
                    FileReferences: {
                        Moc: datei.pfad.slice(basis.length),
                        Textures: bilder(),
                        Physics: imOrdner(/\.physics3\.json$/i)[0]?.pfad.slice(basis.length),
                        Pose: imOrdner(/\.pose3\.json$/i)[0]?.pfad.slice(basis.length),
                        Expressions: imOrdner(/\.exp3\.json$/i).map(d => ({ Name: stamm(d.pfad), File: d.pfad.slice(basis.length) })),
                        Motions: {}
                    },
                    Groups: [
                        { Target: 'Parameter', Name: 'EyeBlink', Ids: ['ParamEyeLOpen', 'ParamEyeROpen'] },
                        { Target: 'Parameter', Name: 'LipSync', Ids: ['ParamMouthOpenY'] }
                    ]
                };
                imOrdner(/\.motion3\.json$/i).forEach(d => {
                    const gruppe = /idle/i.test(d.pfad) ? 'Idle' : 'Tap';
                    (roh.FileReferences.Motions[gruppe] ||= []).push({ File: d.pfad.slice(basis.length) });
                });
                if (!roh.FileReferences.Textures.length) throw new Error('Neben der .moc3 liegen keine Texturen (.png). Bitte den ganzen Modell-Ordner wählen.');
            }
            const fr = roh.FileReferences;
            if (!fr || typeof fr !== 'object') throw new Error('Die .model3.json hat keine „FileReferences“.');
            const mocDatei = finde(fr.Moc);
            const neu = { ...fr, Moc: nimm(fr.Moc, true), Textures: (fr.Textures || []).map(t => nimm(t, true)) };
            if (!neu.Textures.length) fehlt.push('Textures (leer)');
            ['Physics', 'Pose', 'DisplayInfo', 'UserData'].forEach(k => { if (fr[k]) neu[k] = nimm(fr[k], false) || undefined; });
            if (Array.isArray(fr.Expressions)) neu.Expressions = fr.Expressions.map(e => ({ ...e, File: nimm(e?.File, false) })).filter(e => e.File);
            if (fr.Motions && typeof fr.Motions === 'object') {
                neu.Motions = {};
                Object.entries(fr.Motions).forEach(([gruppe, liste]) => {
                    // Töne zu Bewegungen spielen wir nicht ab (dafür bräuchte die Mod „audio“)
                    const gut = (Array.isArray(liste) ? liste : []).map(m => { const { Sound, ...rest } = m || {}; return { ...rest, File: nimm(m?.File, false) }; }).filter(m => m.File);
                    if (gut.length) neu.Motions[gruppe] = gut;
                });
            }
            if (fehlt.length) throw new Error(`Diese Dateien fehlen: ${fehlt.slice(0, 6).join(', ')}${fehlt.length > 6 ? ' …' : ''}`);
            const kopf = new Uint8Array(await mocDatei.blob.slice(0, 5).arrayBuffer());
            if (String.fromCharCode(...kopf.slice(0, 4)) !== 'MOC3') throw new Error(`„${mocDatei.pfad}“ ist keine gültige .moc3-Datei.`);
            cubism = this.MOC3_VERSIONEN[kopf[4]] || `moc3 v${kopf[4]}`;
            const latest = window.Live2DCubismCore?.Version?.csmGetLatestMocVersion?.();
            if (latest && kopf[4] > latest) throw new Error(`Das Modell braucht eine neuere Live2D Cubism Core (moc3 v${kopf[4]}, unterstützt bis v${latest}).`);
            einstellungen = { ...roh, FileReferences: neu };
            delete einstellungen.url;
        } else {
            if (!this.cubism2) {
                throw Object.assign(new Error('Das ist ein Cubism-2-Modell (.moc). Dafür fehlt die Cubism-2-Laufzeit: Avatar-Leiste → Modell → „Cubism-2-Laufzeit hinzufügen…“ (eigene live2d.min.js).'), { cubism2Fehlt: true });
            }
            let roh;
            if (art === 'cubism2') roh = await this._json(datei.blob);
            else {
                erzeugt = true;
                roh = {
                    model: datei.pfad.slice(basis.length),
                    textures: bilder(),
                    physics: imOrdner(/\.physics\.json$/i)[0]?.pfad.slice(basis.length),
                    pose: imOrdner(/\.pose\.json$/i)[0]?.pfad.slice(basis.length),
                    expressions: imOrdner(/\.exp\.json$/i).map(d => ({ name: stamm(d.pfad), file: d.pfad.slice(basis.length) })),
                    motions: {}
                };
                imOrdner(/\.mtn$/i).forEach(d => { (roh.motions[/idle/i.test(d.pfad) ? 'idle' : 'tap_body'] ||= []).push({ file: d.pfad.slice(basis.length) }); });
                if (!roh.textures.length) throw new Error('Neben der .moc liegen keine Texturen (.png). Bitte den ganzen Modell-Ordner wählen.');
            }
            const neu = { ...roh, model: nimm(roh.model, true), textures: (roh.textures || []).map(t => nimm(t, true)) };
            ['physics', 'pose'].forEach(k => { if (roh[k]) neu[k] = nimm(roh[k], false) || undefined; });
            if (Array.isArray(roh.expressions)) neu.expressions = roh.expressions.map(e => ({ ...e, file: nimm(e?.file, false) })).filter(e => e.file);
            if (roh.motions && typeof roh.motions === 'object') {
                neu.motions = {};
                Object.entries(roh.motions).forEach(([gruppe, liste]) => {
                    const gut = (Array.isArray(liste) ? liste : []).map(m => { const { sound, ...rest } = m || {}; return { ...rest, file: nimm(m?.file, false) }; }).filter(m => m.file);
                    if (gut.length) neu.motions[gruppe] = gut;
                });
            }
            if (fehlt.length) throw new Error(`Diese Dateien fehlen: ${fehlt.slice(0, 6).join(', ')}${fehlt.length > 6 ? ' …' : ''}`);
            cubism = '2';
            einstellungen = neu;
            delete einstellungen.url;
        }
        const name = stamm(datei.pfad) || 'Modell';
        return { einstellungen, files, cubism, erzeugt, warnungen, name, legacy: cubism === '2' };
    },

    // ------------------------------------------------------------------ Laden

    /**
     * Modell laden. `dateien` = [{ pfad, blob }], `wunsch` = Pfad des Modells (optional, sonst gesucht),
     * `quelle` = mod | eigenes | keins (keins = Hinweiskarte „Modell wählen“).
     */
    async laden(besitzer, dateien, wunsch, quelle) {
        const nr = ++this._ladeNr;
        const PIXI = await this._bibliotheken();
        await this._ebeneBauen(PIXI);
        this.besitzer = besitzer;
        this._kalibrierKnopf.hidden = !this._tracking;
        this._modellWeg();
        this.quelle = quelle;
        this.format = null;
        this._zuruckKnopf.hidden = quelle !== 'eigenes';

        if (quelle === 'keins') {
            this._layout();
            this.zeigen(true);
            return this.info();
        }

        const v = await this._vorbereiten(dateien.map(d => ({ pfad: this._pfad(d.pfad), blob: d.blob })), wunsch);
        const settingsName = v.legacy ? 'avatar.model.json' : 'avatar.model3.json';
        const datei = (inhalt, pfad, typ) => {
            const f = new File([inhalt], pfad.split('/').pop(), { type: typ });
            Object.defineProperty(f, 'webkitRelativePath', { value: pfad });
            return f;
        };
        const files = [
            datei(JSON.stringify(v.einstellungen), settingsName, 'application/json'),
            ...v.files.map(f => datei(f.blob, f.pfad, f.blob.type))
        ];

        let modell;
        try {
            modell = await PIXI.live2d.Live2DModel.from(files, { autoHitTest: false, autoFocus: false, autoUpdate: true });
        } catch (error) {
            throw new Error(`Das Live2D-Modell konnte nicht geladen werden (Cubism ${v.cubism}): ${error?.message || error}`);
        }
        if (nr !== this._ladeNr) { modell.destroy(); return this.info(); } // inzwischen ein anderes geladen

        modell.anchor.set(0.5, 0.5);
        this.modell = modell;
        this.format = { cubism: v.cubism, erzeugt: v.erzeugt, warnungen: v.warnungen, name: v.name };
        this._legacy = v.legacy;
        this._app.stage.addChild(modell);
        modell.internalModel.on('afterMotionUpdate', () => this._parameterAnwenden());
        this._grundwerte = this._standardWerte();
        this._layout();
        this.zeigen(true);
        if (v.warnungen.length) console.info('[Avatar] Nicht gefunden, ohne sie geladen:', v.warnungen);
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
        this.mikrofonUmschalten(false);
        this._modellWeg();
        this.besitzer = null;
        this.quelle = 'keins';
        if (this.ebene) {
            this.ebene.classList.remove('sichtbar', 'tracking', 'mikro', 'greifbar', 'leiste-an');
            this._ticker(false);
        }
    },

    zeigen(an, von = 'mod') {
        if (!this.ebene) return false;
        this.sichtbar = Boolean(an);
        this.ebene.classList.toggle('sichtbar', this.sichtbar);
        this._ticker(this.sichtbar && !document.hidden);
        if (!this.sichtbar) {
            if (this._tracking) this.trackingUmschalten(false, von);
            if (this._mikro) this.mikrofonUmschalten(false, von);
        }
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
        const parameter = this._grundwerte && !this._legacy ? Object.keys(this._grundwerte).slice(0, 200) : [];
        return {
            geladen: Boolean(m),
            quelle: this.quelle,
            name: this.format?.name || def?.name || null,
            cubism: this.format?.cubism || null,      // '2', '3.0' … '5.3'
            erzeugt: Boolean(this.format?.erzeugt),   // Einstellungen selbst erzeugt (nur .moc3/.moc)
            sichtbar: this.sichtbar,
            tracking: Boolean(this._tracking?.laeuft),
            mikrofon: Boolean(this._mikro?.laeuft),
            bewegungen,
            ausdruecke: (def?.expressions || []).map(e => e.Name ?? e.name).filter(Boolean),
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
        const namen = this.info().ausdruecke;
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

    /** Grenzen der Parameter (Cubism 3+: aus dem Modell; Cubism 2: feste Tabelle). */
    _standardWerte() {
        const werte = {};
        if (this._legacy) {
            Object.entries(this.CUBISM2).forEach(([name, [id, min, max]]) => {
                werte[name] = { id, std: name.includes('Open') ? 1 : 0, min, max };
            });
            return werte;
        }
        const p = this.modell.internalModel.coreModel.getModel().parameters;
        for (let i = 0; i < p.count; i++) werte[p.ids[i]] = { id: p.ids[i], std: p.defaultValues[i], min: p.minimumValues[i], max: p.maximumValues[i] };
        return werte;
    },

    _setzen(id, wert, gewicht = 1) {
        const core = this.modell.internalModel.coreModel;
        const g = this._grundwerte[id];
        if (this._legacy) {
            // Cubism 2: Standardnamen übersetzen; unbekannte Namen (z. B. PARAM_…) direkt
            const ziel = g?.id || id;
            const v = g ? Math.max(g.min, Math.min(g.max, wert)) : wert;
            core.setParamFloat(ziel, gewicht === 1 ? v : core.getParamFloat(ziel) * (1 - gewicht) + v * gewicht);
            return;
        }
        if (!g) return;
        core.setParameterValueById(id, Math.max(g.min, Math.min(g.max, wert)), gewicht);
    },

    /** Mund-Parameter des Modells (Gruppe „LipSync“ in der .model3.json, sonst der Standard). */
    _mundIds() {
        const ids = this.modell?.internalModel?.motionManager?.lipSyncIds;
        if (this._legacy) return ['ParamMouthOpenY'];
        return ids?.length ? ids : ['ParamMouthOpenY'];
    },

    // Läuft nach der Bewegung und vor Physik/Ausdrücken: so wackeln Haare usw. beim Tracking mit.
    _parameterAnwenden() {
        if (!this.modell) return;
        const jetzt = performance.now();
        const dt = Math.min(0.1, Math.max(0.001, (jetzt - (this._letztesBild || jetzt)) / 1000));
        this._letztesBild = jetzt;
        const fokus = this.modell.internalModel.focusController;

        const t = this._tracking;
        if (this._zuruecksetzen) {
            // Tracking ist aus: getrackte Werte nicht stehen lassen (Bewegungen setzen nicht jeden Parameter)
            this._zuruecksetzen = false;
            this.TRACKING_PARAMETER.forEach(id => { if (this._grundwerte[id]) this._setzen(id, this._grundwerte[id].std); });
        }
        let mund = 0;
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
            this._setzen('ParamMouthForm', w.mundForm);
            mund = w.mund;
        } else if (this._schauen && this._schauen.bis > jetzt) {
            fokus.focus(this._schauen.x, this._schauen.y);
        } else {
            if (this._schauen) this._schauen = null;
            if (this._maus) this.modell.focus(this._maus.x, this._maus.y);
        }

        // Mund: das Lauteste aus Kamera, Mikrofon und „sprechen“ gewinnt
        const mikro = this._mikroWert(dt);
        if (this._mundBis > jetzt) {
            // Sprechen ohne Ton: zwei überlagerte Wellen, damit es nicht wie ein Metronom aussieht
            const s = jetzt / 1000;
            mund = Math.max(mund, 0.1, 0.5 + 0.5 * Math.sin(s * 17) * Math.abs(Math.sin(s * 5.3)));
        }
        if (t?.laeuft || this._mikro?.laeuft || this._mundBis > jetzt) {
            const wert = Math.max(mund, mikro);
            this._mundIds().forEach(id => this._setzen(id, wert));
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
                // Schalter in den Einstellungen können sich ändern
                this._kameraKnopf.hidden = !this.besitzer?.kamera && !this._tracking;
                this._mikroKnopf.hidden = !this.besitzer?.mikrofon && !this._mikro;
                ebene.classList.add('leiste-an');
            } else leisteTimer = window.setTimeout(() => ebene.classList.remove('leiste-an'), 1200);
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
            this._mikro?.ctx?.resume?.().catch(() => {}); // Chrome: Audio erst nach einer Geste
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
        if (!gl) return true; // ohne WebGL (sollte nicht vorkommen): ganze Fläche greifbar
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

    // ------------------------------------------------------------------ Eigenes Modell: Dateien, Ordner, ZIP, Drag & Drop

    /** Dateien ablegen: ZIP, Ordner (auch verschachtelt) oder lose Dateien. */
    _ablageBinden() {
        const ebene = this.ebene;
        let tiefe = 0;
        const hatDateien = e => [...(e.dataTransfer?.types || [])].includes('Files');
        window.addEventListener('dragenter', e => {
            if (!hatDateien(e) || !this.besitzer || !this.sichtbar) return;
            tiefe++;
            ebene.classList.add('ablage-moeglich');
        });
        window.addEventListener('dragleave', () => {
            tiefe = Math.max(0, tiefe - 1);
            if (!tiefe) ebene.classList.remove('ablage-moeglich', 'ablage-ueber');
        });
        window.addEventListener('drop', () => { tiefe = 0; ebene.classList.remove('ablage-moeglich', 'ablage-ueber'); });
        ebene.addEventListener('dragover', e => {
            if (!hatDateien(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            ebene.classList.add('ablage-ueber');
        });
        ebene.addEventListener('drop', async e => {
            e.preventDefault();
            tiefe = 0;
            ebene.classList.remove('ablage-moeglich', 'ablage-ueber');
            const eintraege = [...(e.dataTransfer?.items || [])].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
            const dateien = eintraege.length ? await this._eintraegeLesen(eintraege) : [...(e.dataTransfer?.files || [])];
            if (dateien.length) this._eigenesAusDateien(dateien);
        });
    },

    /** FileSystemEntry (Drag & Drop eines Ordners) → File mit Pfad. */
    async _eintraegeLesen(eintraege) {
        const ergebnis = [];
        const lesen = async (eintrag, praefix) => {
            if (ergebnis.length > 2000) return;
            if (eintrag.isFile) {
                const datei = await new Promise((ok, fehler) => eintrag.file(ok, fehler));
                ergebnis.push({ datei, pfad: praefix + datei.name });
            } else if (eintrag.isDirectory) {
                const leser = eintrag.createReader();
                for (;;) {
                    const teil = await new Promise((ok, fehler) => leser.readEntries(ok, fehler));
                    if (!teil.length) break;
                    for (const kind of teil) await lesen(kind, `${praefix}${eintrag.name}/`);
                }
            }
        };
        for (const e of eintraege) await lesen(e, '');
        return ergebnis.map(({ datei, pfad }) => { Object.defineProperty(datei, 'astriePfad', { value: pfad }); return datei; });
    },

    /** Gewählte Dateien → [{ pfad, blob }] (ZIPs werden ausgepackt). */
    async _dateienSammeln(liste) {
        const dateien = [];
        let bytes = 0;
        for (const f of liste) {
            bytes += f.size;
            if (bytes > this.MAX_MODELL_BYTES) throw new Error('Das Modell ist größer als 512 MB.');
            const pfad = this._pfad(f.astriePfad || f.webkitRelativePath || f.name);
            if (/\.zip$/i.test(f.name)) {
                const innen = await window.AstrieMods._zipLesen(f, this.MAX_MODELL_BYTES);
                const praefix = liste.length > 1 ? `${pfad.replace(/\.zip$/i, '')}/` : '';
                innen.forEach(e => { if (!e.name.split(/[\\/]/).includes('..')) dateien.push({ pfad: this._pfad(praefix + e.name), blob: e.blob }); });
            } else {
                dateien.push({ pfad, blob: f });
            }
        }
        if (dateien.length > 5000) throw new Error('Das sind zu viele Dateien (höchstens 5000).');
        return dateien;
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

    async _eigenesAusDateien(liste) {
        const besitzer = this.besitzer;
        if (!besitzer) return;
        this.ebene?.classList.add('laedt');
        let eigenes = null;
        try {
            const alle = await this._dateienSammeln(liste);
            const { datei } = await this._einstiegFinden(alle);
            // Nur der Ordner des Modells wird gespeichert (nicht z. B. ein ganzer Download-Ordner)
            const basis = this._ordner(datei.pfad);
            const dateien = alle.filter(d => d.pfad.startsWith(basis));
            const ersteDatei = liste[0];
            const name = (liste.length === 1 && /\.zip$/i.test(ersteDatei.name) ? ersteDatei.name.replace(/\.zip$/i, '') : '') ||
                basis.split('/').filter(Boolean).pop() || datei.pfad.split('/').pop().replace(/\.(model3?\.json|moc3?)$/i, '');
            eigenes = { name, einstieg: datei.pfad, dateien };
            const info = await this.laden(besitzer, dateien, datei.pfad, 'eigenes'); // erst prüfen, dann speichern
            await this._dbTx('readwrite', s => s.put(eigenes, 'eigenes'));
            this._melden('avatar.modell', { quelle: 'eigenes', name });
            const extra = info.erzeugt ? ' (ohne Einstellungsdatei – aus dem Ordner zusammengestellt)' : '';
            window.Popup?.toast?.(`„${name}“ (Cubism ${info.cubism}) ist jetzt dein Avatar${extra}.`, { title: 'Avatar', type: 'success' });
        } catch (error) {
            if (!this.modell && this.besitzer) this.laden(this.besitzer, [], null, 'keins').catch(() => {});
            if (error.cubism2Fehlt && eigenes) this._cubism2Anbieten(eigenes);
            else window.Popup?.alert?.(error.message, { title: 'Modell konnte nicht geladen werden', type: 'error' });
        } finally {
            this.ebene?.classList.remove('laedt');
        }
    },

    async _eigenesEntfernen() {
        await this._dbTx('readwrite', s => s.delete('eigenes')).catch(() => {});
        this._melden('avatar.modell', { quelle: 'mod', name: null });
        // Die Mod lädt ihr eigenes Modell neu (Ereignis „avatar.modell“); bis dahin der Hinweis.
        if (this.besitzer) this.laden(this.besitzer, [], null, 'keins').catch(() => {});
    },

    // ------------------------------------------------------------------ Lip-Sync (Mikrofon)

    async mikrofonUmschalten(an, von = 'mod') {
        if (!an) {
            const m = this._mikro;
            if (!m) return false;
            this._mikro = null;
            m.laeuft = false;
            m.stream?.getTracks().forEach(track => track.stop());
            m.ctx?.close?.().catch(() => {});
            this._anzeige();
            this._melden('avatar.mikrofon', { aktiv: false, von });
            return false;
        }
        if (this._mikro) return true;
        if (!this.besitzer?.mikrofon) throw new Error('Die Mod hat keine Mikrofon-Erlaubnis (oder sie ist in den Einstellungen aus).');
        const m = { laeuft: false, mund: 0, boden: -55, pegelZeit: 0 };
        this._mikro = m;
        this._anzeige();
        try {
            m.stream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
                video: false
            });
            if (this._mikro !== m) { m.stream.getTracks().forEach(track => track.stop()); return false; }
            m.ctx = new AudioContext();
            m.analyser = m.ctx.createAnalyser();
            m.analyser.fftSize = 1024;
            m.analyser.smoothingTimeConstant = 0;
            m.ctx.createMediaStreamSource(m.stream).connect(m.analyser);
            m.daten = new Float32Array(m.analyser.fftSize);
            if (m.ctx.state === 'suspended') m.ctx.resume().catch(() => {});
        } catch (error) {
            if (this._mikro === m) this._mikro = null;
            m.stream?.getTracks().forEach(track => track.stop());
            this._anzeige();
            const grund = error?.name === 'NotAllowedError' ? 'Der Mikrofonzugriff wurde nicht erlaubt.'
                : error?.name === 'NotFoundError' ? 'Es wurde kein Mikrofon gefunden.'
                : (error?.message || String(error));
            throw new Error(`Lip-Sync konnte nicht starten: ${grund}`);
        }
        m.laeuft = true;
        this._anzeige();
        this._melden('avatar.mikrofon', { aktiv: true, von });
        return true;
    },

    /**
     * Lautstärke → Mund (0–1). Der Rauschboden passt sich an (fällt sofort, steigt langsam), damit
     * Lüfter und Raumhall den Mund nicht offen halten. Öffnen schnell, Schließen etwas langsamer.
     */
    _mikroWert(dt) {
        const m = this._mikro;
        if (!m?.laeuft || !m.analyser) return 0;
        m.analyser.getFloatTimeDomainData(m.daten);
        let summe = 0;
        for (let i = 0; i < m.daten.length; i++) summe += m.daten[i] * m.daten[i];
        const db = 20 * Math.log10(Math.max(1e-5, Math.sqrt(summe / m.daten.length)));
        m.boden = db < m.boden ? db : Math.min(-25, m.boden + 3 * dt);
        m.boden = Math.max(-80, m.boden);
        const ziel = Math.pow(Math.max(0, Math.min(1, (db - m.boden - 6) / 26)), 0.8);
        const tau = ziel > m.mund ? 0.03 : 0.1;
        m.mund += (ziel - m.mund) * (1 - Math.exp(-dt / tau));
        // Pegel in der Leiste (nicht jedes Bild – Stil-Änderungen kosten)
        if (performance.now() - m.pegelZeit > 80) {
            m.pegelZeit = performance.now();
            this._mikroPunkt?.style.setProperty('--pegel', m.mund.toFixed(2));
        }
        return m.mund;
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
            this._anzeige();
            this._melden('avatar.tracking', { aktiv: false, von });
            return false;
        }
        if (this._tracking) return true;
        if (!this.besitzer?.kamera) throw new Error('Die Mod hat keine Kamera-Erlaubnis (oder sie ist in den Einstellungen aus).');
        const t = { laeuft: false, werte: null, neutral: null, proben: [], letzte: 0 };
        this._tracking = t;
        this._anzeige();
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
            this._anzeige();
            const grund = error?.name === 'NotAllowedError' ? 'Der Kamerazugriff wurde nicht erlaubt.'
                : error?.name === 'NotFoundError' ? 'Es wurde keine Kamera gefunden.'
                : (error?.message || String(error));
            throw new Error(`Face-Tracking konnte nicht starten: ${grund}`);
        }
        t.laeuft = true;
        this._anzeige();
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

    /** Leiste: rote Punkte „Kamera an“ / „Mikro an“, Knöpfe hervorheben. */
    _anzeige() {
        if (!this.ebene) return;
        const t = this._tracking;
        const m = this._mikro;
        this.ebene.classList.toggle('tracking', Boolean(t));
        this.ebene.classList.toggle('mikro', Boolean(m));
        this._kameraPunkt.hidden = !t;
        this._kameraPunkt.textContent = t && !t.laeuft ? 'Kamera startet…' : 'Kamera an';
        this._mikroPunkt.hidden = !m;
        this._mikroPunkt.textContent = m && !m.laeuft ? 'Mikro startet…' : 'Mikro an';
        const knopf = (k, an, titelAn, titelAus) => {
            k.classList.toggle('an', an);
            k.title = an ? titelAn : titelAus;
            k.setAttribute('aria-label', k.title);
        };
        knopf(this._kameraKnopf, Boolean(t), 'Face-Tracking aus (Kamera aus)', 'Face-Tracking (Webcam) an');
        knopf(this._mikroKnopf, Boolean(m), 'Lip-Sync aus (Mikrofon aus)', 'Lip-Sync (Mikrofon) an');
        this._kalibrierKnopf.hidden = !t;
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
