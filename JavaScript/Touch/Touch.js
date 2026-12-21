/* Touch-Oberfläche – AstrieOS auf Handys (und anderen Touchscreens).
 *
 * Auf einem 6-Zoll-Bildschirm kann man keine kleinen Fenster ziehen. Darum gibt es dort eine eigene
 * Oberfläche: eine Startseite statt Desktop, Apps immer im Vollbild, Gesten statt Tastenkürzel.
 * Wie die Oberfläche aussieht, bestimmt das gewählte Design:
 *   material    Re-ive! Material – weich & vertraut (fertig, JavaScript/Touch/Touch_material.js)
 *   orbit       Orbit Touch – Glas & Licht (JavaScript/Touch/Touch_orbit.js)
 *   sticker     Sticker – laut & verspielt (JavaScript/Touch/Touch_sticker.js)
 *   expressive  Expressive – groß & lebendig, nach Material 3 Expressive (JavaScript/Touch/Touch_expressive.js)
 *
 * Gemeinsam für alle Designs (diese Datei):
 *   - Einschalten: „Touch-Oberfläche“ Automatisch (Touchscreen + Handy-Größe) | An | Aus,
 *     Test im Desktop-Browser mit ?touch=an
 *   - Apps füllen den Bildschirm (Fenster maximiert, Titelleiste nicht ziehbar)
 *   - Heimbalken unten: hochwischen oder tippen = zurück zur Startseite; Zurück-Taste des Handys auch
 *   - Touch.wischen(): kleine Gesten-Hilfe für die Designs
 * Seitlich wischen in den Apps (Bereiche, Reiter, Lieder): Touch_gesten.js
 * Einstellungen → Touch & Handy (ui/Einstellungen.html). Aussehen: ui/Ui_css/Touch.css. */
const Touch = {
    MODI: ['auto', 'an', 'aus'],
    MODUS_NAMEN: { auto: 'Automatisch', an: 'An', aus: 'Aus' },
    // Farbschema für alle Designs: System folgt dem Handy (prefers-color-scheme), sonst fest hell oder dunkel
    SCHEMATA: ['system', 'hell', 'dunkel'],
    SCHEMA_NAMEN: { system: 'Wie das System', hell: 'Hell', dunkel: 'Dunkel' },
    DESIGNS: {
        material: { name: 'Re-ive! Material', info: 'Weich & vertraut', fertig: true },
        orbit: { name: 'Orbit Touch', info: 'Glas & Licht', fertig: true },
        sticker: { name: 'Sticker', info: 'Laut & verspielt', fertig: true },
        expressive: { name: 'Expressive', info: 'Groß & lebendig', fertig: true }
    },
    // Overlays, die wie Apps zählen (Fenster kennt der WindowManager selbst).
    // leiste: wohin das ← kommt; mit titel wird eine eigene Leiste (← + Titel) davorgesetzt.
    OVERLAYS: [
        { sel: '.Einstellungen-placeholder', offen: el => el.classList.contains('Open') && !el.classList.contains('Of-im-fenster'),
          leiste: el => el.querySelector('.Os-kopf') },
        { sel: '.PLaceholder-nutzercenter', offen: el => el.classList.contains('Open') },
        { sel: '.Mediaplayer-placeholder', offen: el => el.classList.contains('Open'), leiste: el => el, titel: 'Musik' },
        { sel: '.On', offen: el => el.classList.contains('Open') && !el.closest('.Window-content'),
          leiste: el => el.querySelector('.On-fenster'), zu: () => window.Orbit?.nutzercenterSchliessen?.() },
        { sel: '.Changelogmd_overlay', offen: el => !el.hidden, leiste: el => el.querySelector('.Changelogmd_content'), titel: 'Neuigkeiten',
          zu: () => window.Changelog?.close?.() },
        { sel: '[data-debug-root]', offen: el => el.isConnected, zu: () => window.DebugMenu?.close?.() },
        { sel: '.As', offen: el => el.classList.contains('Open'), zu: () => window.StudioEditor?.schliessen?.() }
    ],
    HEIMBALKEN: 22,

    aktiv: false,
    design: null,
    _designs: {},
    _appOffen: false,

    // ------------------------------------------------------------------ Einstellungen

    _ns() { return window.Nutzerspeicher; },

    modus() {
        const wert = this._ns()?.getSetting?.('touchModus', 'auto');
        return this.MODI.includes(wert) ? wert : 'auto';
    },

    /** Gewähltes Design – noch nicht fertige fallen auf Material zurück. */
    designWahl() {
        const wert = this._ns()?.getSetting?.('touchDesign', 'material');
        return this.DESIGNS[wert]?.fertig && this._designs[wert] ? wert : 'material';
    },

    schema() {
        const wert = this._ns()?.getSetting?.('touchSchema', 'system');
        return this.SCHEMATA.includes(wert) ? wert : 'system';
    },

    /** Läuft gerade das dunkle Schema? (bei „System“: was das Handy gerade will) */
    istDunkel() {
        const schema = this.schema();
        if (schema !== 'system') return schema === 'dunkel';
        return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
    },

    schemaSetzen(schema) {
        if (!this.SCHEMATA.includes(schema)) return;
        this._ns()?.setSetting?.('touchSchema', schema);
        const tun = () => { this._schemaAnwenden(); this._einstellungZeigen(); };
        // Designs dürfen den Wechsel animieren (Expressive) – nur wenn sich wirklich etwas ändert
        const anders = this.aktiv && this.istDunkel() !== document.documentElement.classList.contains('tm-dunkel');
        if (!anders || !this._designs[this.design]?.schemaWechseln?.(tun)) tun();
    },

    /** Klasse tm-dunkel am <html>: jedes Design hat dafür einen eigenen Farbsatz (--tm-*, --to-*, --ts-*). */
    _schemaAnwenden() {
        const root = document.documentElement;
        const dunkel = this.aktiv && this.istDunkel();
        const vorher = root.classList.contains('tm-dunkel');
        root.classList.toggle('tm-dunkel', dunkel);
        // Statusleiste des Browsers (Android) in der Farbe der Oberfläche
        if (this.aktiv) {
            let meta = document.querySelector('meta[name="theme-color"]');
            if (!meta) {
                meta = document.createElement('meta');
                meta.name = 'theme-color';
                document.head.append(meta);
            }
            const farbe = getComputedStyle(root).getPropertyValue('--tm-s').trim();
            if (farbe) meta.content = farbe;
        }
        if (vorher !== dunkel) {
            window.dispatchEvent(new CustomEvent('astrie-touch-schema', { detail: { dunkel, schema: this.schema() } }));
            this._designs[this.design]?.aktualisieren?.();
        }
    },

    /** Hintergrund hinter der Startseite (an/aus) und wie stark er abgedunkelt wird (0–80 %). */
    hintergrundAn() { return this._ns()?.getSetting?.('touchHintergrund', 'an') !== 'aus'; },
    schleier() {
        const wert = Number(this._ns()?.getSetting?.('touchSchleier', 30));
        return Number.isFinite(wert) ? Math.min(80, Math.max(0, wert)) : 30;
    },
    _hintergrundAnwenden() {
        const root = document.documentElement;
        // Läuft eine Beatmap mit Video/Storyboard (Touch_beatmap.js), ist sie der Hintergrund – auch wenn er sonst aus ist
        const beatmap = this.aktiv && Boolean(window.TouchBeatmap?.track);
        root.classList.toggle('touch-hg', this.aktiv && (this.hintergrundAn() || beatmap));
        root.classList.toggle('touch-beatmap', beatmap);
        root.style.setProperty('--touch-schleier', String(this.schleier() / 100));
        window.dispatchEvent(new CustomEvent('astrie-touch-hintergrund'));
    },

    /** Touchscreen in Handy-Größe? (Tablets behalten den Desktop mit Fenstern.) */
    erkannt() {
        const grob = window.matchMedia?.('(pointer: coarse)')?.matches;
        return Boolean(grob) && Math.min(window.innerWidth, window.innerHeight) <= 600;
    },

    sollAn() {
        const test = new URLSearchParams(location.search).get('touch');
        if (test === 'an') return true;
        if (test === 'aus') return false;
        const modus = this.modus();
        return modus === 'an' || (modus === 'auto' && this.erkannt());
    },

    modusSetzen(modus) {
        if (!this.MODI.includes(modus)) return;
        this._ns()?.setSetting?.('touchModus', modus);
        this.anwenden();
    },

    designSetzen(id) {
        if (!this.DESIGNS[id]?.fertig || !this._designs[id]) return false;
        this._ns()?.setSetting?.('touchDesign', id);
        this.anwenden();
        return true;
    },

    /** Designs melden sich hier an: { an(), aus(), heim?(), aktualisieren?() } */
    registrieren(id, design) {
        this._designs[id] = design;
        if (this._bereit) this.anwenden();
    },

    // ------------------------------------------------------------------ An / Aus

    anwenden() {
        const an = this.sollAn();
        const design = an ? this.designWahl() : null;
        const root = document.documentElement;
        const designVorher = this.design;
        if (this.design && this.design !== design) this._designs[this.design]?.aus?.();
        root.classList.toggle('touch', an);
        Object.keys(this.DESIGNS).forEach(id => root.classList.toggle(`touch-${id}`, id === design));
        const war = this.aktiv;
        this.aktiv = an;
        if (design && this.design !== design) this._designs[design]?.an?.();
        this.design = design;

        this._fensterPlatz();
        this._hintergrundAnwenden();
        this._schemaAnwenden();
        this._visualizerUmziehen();
        if (an) {
            this._heimbalkenBauen();
            Object.keys(window.WindowManager?.windows || {}).forEach(id => this._maximieren(id));
            this._pruefen();
            window.clearInterval(this._pruefTimer);
            this._pruefTimer = window.setInterval(() => this._pruefen(), 400);
        } else {
            this.teilenEnde();
            window.clearInterval(this._pruefTimer);
            this._heimbalken?.remove();
            this._heimbalken = null;
            root.classList.remove('touch-app-offen');
        }
        this._einstellungZeigen();
        // Auch beim Design-Wechsel melden (Mods: astrie.on('touch', …))
        if (war !== an || designVorher !== design) window.dispatchEvent(new CustomEvent('astrie-touch', { detail: { aktiv: an, design } }));
    },

    /** Visualizer „Auf dem Desktop“: im Touch-Modus auf die Startseite, hinter den Inhalt (sonst läge die
     *  Startseite darüber). Beim Verlassen zurück an seinen alten Platz. */
    _visualizerUmziehen() {
        const v = document.querySelector('[data-visualizer-desktop]');
        if (!v) return;
        this._vizHeimat ||= { eltern: v.parentNode, danach: v.nextSibling };
        const ziel = this.aktiv ? this._designs[this.design]?.root : null;
        if (ziel) {
            if (v.parentNode !== ziel) ziel.append(v);
        } else if (v.parentNode !== this._vizHeimat.eltern) {
            const { eltern, danach } = this._vizHeimat;
            eltern.insertBefore(v, danach?.parentNode === eltern ? danach : null);
        }
    },

    beatmapAn() { return this._ns()?.getSetting?.('touchBeatmap', 'an') !== 'aus'; },

    /** Maximierte Fenster lassen unten Platz für den Heimbalken (sonst für die Leiste von Orbit, 84 px, oder die Taskleiste). */
    _fensterPlatz() {
        const wm = window.WindowManager;
        if (!wm) return;
        const unten = this.aktiv ? this.HEIMBALKEN : (window.Orbit?.aktiv ? 84 : window.Expressive?.aktiv ? window.Expressive.platzUnten() : window.Taskleiste?.platzUnten?.() || 0);
        if (wm.reservedBottom !== unten) {
            wm.reservedBottom = unten;
            wm._fitAllWindows?.();
        }
    },

    _maximieren(id) {
        const wm = window.WindowManager;
        const win = wm?.windows?.[id];
        if (this.geteilt && (id === this.geteilt.oben || id === this.geteilt.unten)) { this._teilenAnwenden(); return; }
        if (this.aktiv && win && !win.minimized && win.state !== 'maximized') wm.maximizeWindow(id);
    },

    // ------------------------------------------------------------------ Geteilter Bildschirm (zwei Apps oben/unten)

    geteilt: null, // { oben, unten, anteil }

    /** Zwei Fenster übereinander zeigen. Der Balken dazwischen verschiebt die Grenze; an den Rand ziehen = beenden. */
    teilen(obenId, untenId) {
        const wm = window.WindowManager;
        const oben = wm?.windows?.[obenId];
        const unten = wm?.windows?.[untenId];
        if (!this.aktiv || !oben || !unten || obenId === untenId) return false;
        this.offeneOverlays().forEach(el => this._overlayZu(el));
        this.offeneFenster().forEach(win => { if (win.id !== obenId && win.id !== untenId) wm.minimizeWindow(win.id); });
        this.geteilt = { oben: obenId, unten: untenId, anteil: this.geteilt?.anteil || 0.5 };
        [oben, unten].forEach(win => {
            if (win.minimized) wm.restoreWindow(win.id);
            if (win.state === 'maximized') wm.maximizeWindow(win.id); // zurück auf „normal“, damit die Größe frei ist
        });
        this._teilenAnwenden();
        wm.focusWindow(untenId);
        this._pruefen();
        window.dispatchEvent(new CustomEvent('astrie-touch-geteilt', { detail: { ...this.geteilt } }));
        return true;
    },

    teilenEnde() {
        const g = this.geteilt;
        if (!g) return;
        this.geteilt = null;
        this._teiler?.remove();
        this._teiler = null;
        [g.oben, g.unten].forEach(id => this._maximieren(id));
        window.dispatchEvent(new CustomEvent('astrie-touch-geteilt', { detail: null }));
    },

    _teilenAnwenden() {
        const g = this.geteilt;
        const wm = window.WindowManager;
        const oben = wm?.windows?.[g?.oben];
        const unten = wm?.windows?.[g?.unten];
        if (!g || !oben || !unten || oben.minimized || unten.minimized) { if (g) this.teilenEnde(); return; }
        const b = wm._availableBounds();
        const LUECKE = 14;
        const grenze = Math.round(b.height * g.anteil);
        const hOben = Math.max(0, grenze - LUECKE / 2 - oben.headerHeight);
        const yUnten = grenze + LUECKE / 2;
        const hUnten = Math.max(0, b.height - yUnten - unten.headerHeight);
        wm._setGeometry(oben, { x: 0, y: 0 }, { w: b.width, h: hOben });
        wm._setGeometry(unten, { x: 0, y: yUnten }, { w: b.width, h: hUnten });
        this._teilerZeigen(grenze, LUECKE);
    },

    _teilerZeigen(grenze, luecke) {
        if (!this._teiler) {
            const t = document.createElement('div');
            t.className = 'Touch-teiler';
            t.setAttribute('role', 'separator');
            t.setAttribute('aria-label', 'Grenze zwischen den Apps (an den Rand ziehen = nur noch eine App)');
            t.append(document.createElement('i'));
            let start = null;
            t.addEventListener('pointerdown', event => {
                start = { id: event.pointerId };
                try { t.setPointerCapture(event.pointerId); } catch {}
                t.classList.add('zieht');
            });
            t.addEventListener('pointermove', event => {
                if (!start || event.pointerId !== start.id || !this.geteilt) return;
                const hoehe = window.WindowManager._availableBounds().height;
                this.geteilt.anteil = Math.min(0.92, Math.max(0.08, event.clientY / hoehe));
                this._teilenAnwenden();
            });
            const ende = event => {
                if (!start || event.pointerId !== start.id) return;
                start = null;
                t.classList.remove('zieht');
                const g = this.geteilt;
                if (!g) return;
                // Ganz an den Rand gezogen: die andere App bekommt den ganzen Bildschirm
                if (g.anteil < 0.18) { window.WindowManager.minimizeWindow(g.oben); this.teilenEnde(); }
                else if (g.anteil > 0.82) { window.WindowManager.minimizeWindow(g.unten); this.teilenEnde(); }
                else { g.anteil = Math.min(0.7, Math.max(0.3, g.anteil)); this._teilenAnwenden(); }
                this._pruefen();
            };
            t.addEventListener('pointerup', ende);
            t.addEventListener('pointercancel', ende);
            document.body.append(t);
            this._teiler = t;
        }
        this._teiler.style.top = `${grenze - luecke / 2}px`;
        this._teiler.style.height = `${luecke}px`;
    },

    // ------------------------------------------------------------------ Apps & Startseite

    offeneFenster() {
        return Object.values(window.WindowManager?.windows || {}).filter(win => !win.minimized);
    },

    /** Offene Overlays (Apps, die keine Fenster sind) – jedes kennt seine Art zu schließen. */
    offeneOverlays() {
        return this.OVERLAYS.map(o => {
            const el = document.querySelector(o.sel);
            return el && o.offen(el) ? el : null;
        }).filter(Boolean);
    },

    appOffen() {
        return this.offeneFenster().length > 0 || this.offeneOverlays().length > 0;
    },

    /** Der Finger liegt auf ← oder dem Heimbalken: Die Startseite schon hinter der App malen lassen. Sonst passiert das mitten in der Bewegung (am Handy bis 90 ms). */
    vorwaermen() {
        if (!this.appOffen() || this.geteilt) return;
        const oben = this._oben(), orbit = window.Orbit;
        // Hier führt ← nur in der App zurück
        if (oben.el?.matches('.Einstellungen-placeholder') && orbit?.osSeiteAktiv && orbit.osSeiteAktiv !== 'uebersicht') return;
        if (oben.el?.matches('.On') && orbit?.ncAnsicht && orbit.ncAnsicht !== 'uebersicht') return;
        const root = document.documentElement, ende = new AbortController();
        root.classList.remove('touch-app-offen');
        // Doch nicht geschlossen: wieder ausblenden. Schließt gerade eine, macht das Design es am Ende selbst.
        const los = () => { ende.abort(); window.setTimeout(() => { if (!this._designs[this.design]?._laeuft) root.classList.toggle('touch-app-offen', this.appOffen()); }, 120); };
        for (const art of ['pointerup', 'pointercancel']) window.addEventListener(art, los, { signal: ende.signal, capture: true });
    },

    /** Die Startseite war schon zu sehen: Sie muss nicht noch einmal auftreten. */
    ohneAuftritt(tun) {
        this.heimWarDa = true;
        try { tun(); } finally { this.heimWarDa = false; }
    },

    /** Wie heim(), aber das Design darf zeigen, wie die App verschwindet (Heimbalken). */
    heimMitAnimation() {
        const tun = () => this.heim();
        if (this.geteilt || !this.appOffen() || !this._designs[this.design]?.appSchliessen?.(tun)) tun();
    },

    /** Zurück zur Startseite: Overlays schließen, Fenster minimieren (laufen weiter, wie am Handy). */
    heim() {
        if (this.geteilt) { this.geteilt = null; this._teiler?.remove(); this._teiler = null; }
        this.offeneOverlays().forEach(el => this._overlayZu(el));
        this.offeneFenster().forEach(win => window.WindowManager.minimizeWindow(win.id));
        this._designs[this.design]?.heim?.();
        this._pruefen();
    },

    /** Was sich beim Öffnen und Schließen bewegt: Bei Fenstern liegen Rahmen und Inhalt nebeneinander. */
    appTeile(oben) {
        return oben?.win ? [oben.win.outline, oben.win.content] : oben?.el ? [oben.el] : [];
    },

    /** Was liegt ganz oben? Fenster und Overlays nach z-index. */
    _oben() {
        const kandidaten = [...this.offeneFenster().map(win => ({ win })), ...this.offeneOverlays().map(el => ({ el }))];
        // Nur vergleichen, wenn es etwas zu vergleichen gibt: getComputedStyle rechnet mitten im Öffnen alles aus.
        if (kandidaten.length > 1) kandidaten.forEach(k => { k.z = Number(k.win?.outline.style.zIndex) || Number(getComputedStyle(k.win?.outline || k.el).zIndex) || 0; });
        return kandidaten.sort((a, b) => b.z - a.z)[0] || null;
    },

    /** App schließen: das oberste Fenster oder Overlay. */
    appSchliessen(animiert = false) {
        const tun = () => {
            const oben = this._oben();
            if (oben?.el) this._overlayZu(oben.el);
            else if (oben?.win) window.WindowManager.closeWindow(oben.win.id);
            this._pruefen();
        };
        // Nur wenn danach die Startseite zu sehen ist (nicht bei geteiltem Bildschirm oder mehreren Apps)
        const letzte = this.offeneFenster().length + this.offeneOverlays().length === 1;
        if (!animiert || !letzte || !this._designs[this.design]?.appSchliessen?.(tun)) tun();
    },

    /** ← in der App-Leiste und die Zurück-Taste: erst eine Ebene in der App zurück, dann die App zu. */
    zurueckInApp(animiert = false) {
        const oben = this._oben();
        if (!oben) return false;
        const orbit = window.Orbit;
        if (oben.el?.matches('.Einstellungen-placeholder') && orbit?.osSeiteAktiv && orbit.osSeiteAktiv !== 'uebersicht') {
            orbit._osSeite?.('uebersicht');
            return true;
        }
        if (oben.el?.matches('.On') && orbit?.ncAnsicht && orbit.ncAnsicht !== 'uebersicht') {
            orbit._ncAnsicht?.('uebersicht');
            return true;
        }
        // Musik: erst Menü, Blatt oder Album zu, dann der große Player, dann die App
        if (oben.el?.matches('.Mediaplayer-placeholder') && window.TouchMusik?.zurueck()) return true;
        if (oben.win?.id === 'musik' && window.Musik?.offen?.zurueck()) return true;
        // Dateien: erst einen Ordner hoch
        if (oben.win && window.Dateinmanager?.zurueck?.(oben.win)) return true;
        // Spiel: erst Pause, sonst beendet ein Wischen vom Rand mitten im Spiel alles
        if (oben.win && window.AstrieSpiel?.zurueck(oben.win.id)) return true;
        if (this._designs[this.design]?.appZurueck?.(oben)) return true;
        this.appSchliessen(animiert);
        return true;
    },

    _overlayZu(el) {
        const o = this.OVERLAYS.find(o => el.matches(o.sel));
        if (o?.zu) return o.zu(el);
        const zu = el.querySelector(':scope > .Placeholder-close');
        if (zu) zu.click();
        else el.classList.remove('Open');
    },

    /** Ist eine App offen? → Klasse für das CSS, Zurück-Taste vorbereiten, Design informieren. */
    _pruefen() {
        if (!this.aktiv) return;
        const offen = this.appOffen();
        if (offen) this._appLeisten();
        if (offen === this._appOffen) return;
        this._appOffen = offen;
        document.documentElement.classList.toggle('touch-app-offen', offen);
        if (offen) this.zurueckVormerken();
        this._designs[this.design]?.appOffen?.(offen);
    },

    // ------------------------------------------------------------------ App-Leiste (← + Titel)

    _zurueckKnopf() {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'Touch-zurueck';
        b.setAttribute('aria-label', 'Zurück');
        b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z"/></svg>';
        b.addEventListener('click', event => {
            event.stopPropagation();
            // Geteilter Bildschirm: ← gilt für das Fenster, in dem der Knopf sitzt
            const wm = window.WindowManager;
            const outline = b.closest('.Window-outline');
            const win = outline && Object.values(wm?.windows || {}).find(w => w.outline === outline);
            if (win) wm.focusWindow(win.id);
            this.zurueckInApp(true);
        });
        b.addEventListener('pointerdown', event => { event.stopPropagation(); this.vorwaermen(); });
        return b;
    },

    /** Leiste mit ← und Titel für Apps ohne eigene Titelleiste. */
    _appLeiste(titel) {
        const leiste = document.createElement('div');
        leiste.className = 'Touch-appleiste';
        const t = document.createElement('b');
        t.textContent = titel;
        leiste.append(this._zurueckKnopf(), t);
        return leiste;
    },

    /** Jede offene App bekommt oben links ein ← (Fenster in die Titelleiste, Overlays je nach Aufbau). */
    _appLeisten() {
        this.offeneFenster().forEach(win => {
            if (!win.header.querySelector('.Touch-zurueck')) win.header.prepend(this._zurueckKnopf());
        });
        this.offeneOverlays().forEach(el => {
            const o = this.OVERLAYS.find(o => el.matches(o.sel));
            if (!o?.leiste) return;
            const ziel = o.leiste(el);
            if (!ziel || ziel.querySelector(':scope > .Touch-zurueck, :scope > .Touch-appleiste')) return;
            if (o.titel) ziel.prepend(this._appLeiste(o.titel));
            else ziel.prepend(this._zurueckKnopf());
        });
    },

    /** Zurück-Taste (Android) / Wischen vom Rand soll erst die App oder das Blatt schließen,
     *  nicht AstrieOS verlassen: dafür ein Eintrag im Verlauf. */
    zurueckVormerken() {
        if (history.state?.astrieTouch) return;
        try { history.pushState({ astrieTouch: true }, ''); } catch {}
    },

    // ------------------------------------------------------------------ Heimbalken

    _heimbalkenBauen() {
        if (this._heimbalken) return;
        const balken = document.createElement('div');
        balken.className = 'Touch-heimbalken';
        balken.setAttribute('role', 'button');
        balken.setAttribute('aria-label', 'Zur Startseite');
        balken.tabIndex = 0;
        balken.append(document.createElement('i'));
        this.wischen(balken, {
            richtung: 'hoch',
            beiZug: weg => { balken.style.setProperty('--zug', `${Math.min(weg, 120)}px`); },
            beiEnde: (geschafft, weg) => {
                balken.style.removeProperty('--zug');
                if (!geschafft) return;
                // Weit hochziehen: Designs mit Fenster-Übersicht (Orbit Touch) zeigen alle offenen Apps
                const design = this._designs[this.design];
                if (weg > 220 && design?.uebersicht) { this.heim(); design.uebersicht(); }
                else this.heimMitAnimation();
            },
            beiTipp: () => this.heimMitAnimation()
        });
        balken.addEventListener('pointerdown', () => this.vorwaermen());
        balken.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.heim(); }
        });
        document.body.append(balken);
        this._heimbalken = balken;
    },

    // ------------------------------------------------------------------ Gesten

    /**
     * Wischgeste auf einem Element. richtung: 'hoch' | 'runter' | 'links' | 'rechts' | 'seite'.
     * beiZug(weg, dx, dy) während des Ziehens, beiEnde(geschafft, weg, tempo) beim Loslassen, beiTipp() ohne Bewegung.
     * Geschafft = weiter als `schwelle` px oder schnell genug geschnippt.
     */
    wischen(el, { richtung = 'hoch', schwelle = 70, beiStart, beiZug, beiEnde, beiTipp, abbrechen } = {}) {
        let start = null;
        const weg = (dx, dy) => {
            if (richtung === 'hoch') return -dy;
            if (richtung === 'runter') return dy;
            if (richtung === 'links') return -dx;
            if (richtung === 'rechts') return dx;
            return Math.abs(dx);
        };
        const vertikal = richtung === 'hoch' || richtung === 'runter';
        el.addEventListener('pointerdown', event => {
            if (event.button > 0 || abbrechen?.(event)) return;
            start = { x: event.clientX, y: event.clientY, t: performance.now(), id: event.pointerId, los: false, letzte: [] };
        });
        el.addEventListener('pointermove', event => {
            if (!start || event.pointerId !== start.id) return;
            const dx = event.clientX - start.x;
            const dy = event.clientY - start.y;
            if (!start.los) {
                if (Math.hypot(dx, dy) < 8) return;
                // Falsche Richtung → das ist Scrollen, keine Geste
                if (vertikal ? Math.abs(dx) > Math.abs(dy) : Math.abs(dy) > Math.abs(dx)) { start = null; return; }
                if (weg(dx, dy) <= 0 && richtung !== 'seite') { start = null; return; }
                start.los = true;
                try { el.setPointerCapture(event.pointerId); } catch {}
                beiStart?.(event);
            }
            start.letzte.push({ t: performance.now(), w: weg(dx, dy) });
            if (start.letzte.length > 5) start.letzte.shift();
            beiZug?.(Math.max(0, weg(dx, dy)), dx, dy);
        });
        const ende = event => {
            if (!start || event.pointerId !== start.id) return;
            const s = start;
            start = null;
            if (!s.los) {
                if (event.type === 'pointerup' && performance.now() - s.t < 500) beiTipp?.(event);
                return;
            }
            const dx = event.clientX - s.x;
            const dy = event.clientY - s.y;
            const w = weg(dx, dy);
            const a = s.letzte[0];
            const b = s.letzte[s.letzte.length - 1];
            const tempo = a && b && b.t > a.t ? (b.w - a.w) / (b.t - a.t) : 0; // px pro ms
            beiEnde?.(event.type === 'pointerup' && (w > schwelle || tempo > 0.5), Math.max(0, w), tempo, dx, dy);
        };
        el.addEventListener('pointerup', ende);
        el.addEventListener('pointercancel', ende);
    },

    // ------------------------------------------------------------------ Einstellungen (Touch & Handy)

    _einstellungZeigen() {
        const setzen = (id, text) => {
            const el = document.getElementById(id);
            if (el && el.textContent !== text) el.textContent = text;
        };
        setzen('Touch-modus', this.MODUS_NAMEN[this.modus()]);
        setzen('Touch-design', this.DESIGNS[this.designWahl()].name);
        setzen('Touch-schema', this.SCHEMA_NAMEN[this.schema()]);
        setzen('Touch-erkannt', this.erkannt() ? 'ja' : 'nein');
        setzen('Touch-hintergrund', this.hintergrundAn() ? 'An' : 'Aus');
        setzen('Touch-beatmap', this.beatmapAn() ? 'An' : 'Aus');
        setzen('Touch-schleier-wert', `${this.schleier()} %`);
        const regler = document.getElementById('Touch-schleier');
        if (regler && document.activeElement !== regler && Number(regler.value) !== this.schleier()) regler.value = String(this.schleier());
        const text = this.aktiv ? 'Touch-Oberfläche beenden' : 'Touch-Oberfläche jetzt starten';
        document.querySelectorAll('[data-touch-starten] > p, [data-touch-starten] os-text > b').forEach(el => { if (el.textContent !== text) el.textContent = text; });
        const knopf = document.querySelector('[data-touch-starten]');
        if (knopf?.dataset.osLabel && knopf.dataset.osLabel !== text) knopf.dataset.osLabel = text;
    },

    _einstellungBinden() {
        const zeile = id => document.getElementById(id)?.closest('.Placeholder-btn');
        const klick = (el, fn) => {
            if (!el || el.dataset.touchBinden) return;
            el.dataset.touchBinden = '1';
            if (el.tagName !== 'BUTTON') { el.setAttribute('role', 'button'); el.tabIndex = 0; }
            el.addEventListener('click', event => { if (!event.target.closest('input')) fn(); });
            el.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); fn(); }
            });
        };
        klick(zeile('Touch-modus'), () => {
            const i = this.MODI.indexOf(this.modus());
            this.modusSetzen(this.MODI[(i + 1) % this.MODI.length]);
            this._ton('default-select');
        });
        klick(zeile('Touch-design'), () => {
            // Nur fertige Designs durchschalten; im Touch-Modus selbst gibt es die große Auswahl mit Vorschau
            const fertig = Object.keys(this.DESIGNS).filter(id => this.DESIGNS[id].fertig && this._designs[id]);
            const i = fertig.indexOf(this.designWahl());
            if (fertig.length > 1) this.designSetzen(fertig[(i + 1) % fertig.length]);
            else window.Benachrichtigungen?.zeigen?.({ titel: 'Weitere Designs kommen bald', text: 'Orbit Touch und Sticker sind schon in Arbeit.', typ: 'info', quelle: 'Touch & Handy', ton: false, dauer: 3500 });
            this._ton('default-select');
        });
        klick(zeile('Touch-schema'), () => {
            const i = this.SCHEMATA.indexOf(this.schema());
            this.schemaSetzen(this.SCHEMATA[(i + 1) % this.SCHEMATA.length]);
            this._ton('default-select');
        });
        klick(zeile('Touch-beatmap'), () => {
            this._ns()?.setSetting?.('touchBeatmap', this.beatmapAn() ? 'aus' : 'an');
            window.dispatchEvent(new CustomEvent('astrie-touch-beatmap'));
            this._einstellungZeigen();
            this._ton('default-select');
        });
        klick(zeile('Touch-hintergrund'), () => {
            this._ns()?.setSetting?.('touchHintergrund', this.hintergrundAn() ? 'aus' : 'an');
            this._hintergrundAnwenden();
            this._einstellungZeigen();
            this._ton('default-select');
        });
        const regler = document.getElementById('Touch-schleier');
        if (regler && !regler.dataset.touchBinden) {
            regler.dataset.touchBinden = '1';
            regler.addEventListener('input', () => {
                this._ns()?.setSetting?.('touchSchleier', Number(regler.value));
                this._hintergrundAnwenden();
                this._einstellungZeigen();
            });
        }
        klick(document.querySelector('[data-touch-starten]'), () => {
            this.modusSetzen(this.aktiv ? 'aus' : 'an');
            this._ton('default-select');
        });
        this._einstellungZeigen();
    },

    _ton(name) {
        if (typeof Sound !== 'undefined' && Sound?.play) Sound.play(name);
    },

    // ------------------------------------------------------------------ Start

    init() {
        this._bereit = true;
        this.anwenden();
        document.addEventListener('settings-template-ready', () => this._einstellungBinden());
        this._einstellungBinden();
        window.addEventListener('astrie-account-changed', () => this.anwenden());
        window.addEventListener('astrie-session-started', () => this.anwenden());
        window.addEventListener('astrie-desktop-manager', () => window.setTimeout(() => this._fensterPlatz(), 0));
        let timer = 0;
        window.addEventListener('resize', () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => { if (this.modus() === 'auto') this.anwenden(); }, 200);
        });
        window.matchMedia?.('(pointer: coarse)')?.addEventListener?.('change', () => this.anwenden());
        // Handy schaltet hell/dunkel um (z. B. abends automatisch) → bei „Wie das System“ sofort mitgehen
        window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', () => this._schemaAnwenden());

        window.addEventListener('astrie-window-opened', event => {
            const id = event.detail?.id;
            // Sofort, nicht erst danach: Sonst wird die App einmal klein und gleich noch einmal groß ausgerechnet.
            if (this.aktiv && id) this._maximieren(id);
            window.setTimeout(() => this._pruefen(), 30);
        });
        window.addEventListener('astrie-window-restored', event => {
            if (this.aktiv) window.setTimeout(() => this._maximieren(event.detail?.id), 0);
            this._pruefen();
        });
        ['astrie-window-closed', 'astrie-window-minimized'].forEach(name => window.addEventListener(name, event => {
            const g = this.geteilt;
            if (g && (event.detail?.id === g.oben || event.detail?.id === g.unten)) this.teilenEnde();
            window.setTimeout(() => this._pruefen(), 30);
        }));
        window.addEventListener('resize', () => {
            window.clearTimeout(this._teilenTimer);
            if (this.geteilt) this._teilenTimer = window.setTimeout(() => this._teilenAnwenden(), 80);
        });

        // Im Vollbild sind Fenster fest: Titelleiste nicht ziehen, kein Doppelklick-Wiederherstellen
        const festhalten = event => {
            if (!this.aktiv) return;
            const kopf = event.target.closest?.('.Window-header');
            if (kopf && !event.target.closest('.Window-controls, button, input, a')) event.stopPropagation();
        };
        document.addEventListener('pointerdown', festhalten, true);
        document.addEventListener('dblclick', festhalten, true);

        // Zurück-Taste: erst die offene App zur Startseite, dann wie gewohnt
        window.addEventListener('popstate', () => {
            if (!this.aktiv) return;
            if (window.UiRuhe?.vorschauAus?.()) { history.pushState({ astrieTouch: true }, ''); return; }
            if (window.WallpaperRegler?.zurueck()) { if (this.appOffen()) history.pushState({ astrieTouch: true }, ''); return; }
            if (this._designs[this.design]?.zurueck?.()) return;
            if (this.appOffen()) {
                this.zurueckInApp();
                if (this.appOffen()) { this._appOffen = true; history.pushState({ astrieTouch: true }, ''); }
            }
        });
    }
};

window.Touch = Touch;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Touch.init(), { once: true });
else Touch.init();
