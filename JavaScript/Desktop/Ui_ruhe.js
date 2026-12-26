/* Oberfläche ausblenden – wer eine Weile nichts macht, sieht nur noch das Wallpaper.
 *
 * Leisten, Widgets, Symbole und Mauszeiger verschwinden langsam. Es bleiben: Hintergrund, Visualizer, Kiai-Effekte, Advent, Halloween und Sommer (Saison.js),
 * Untertitel, Avatar, FPS-Zähler und das Wasserzeichen. Jede Eingabe (Maus, Taste, Tippen, Controller) holt alles sofort zurück.
 * Einstellungen → Display: wie lange gewartet wird, wie lange das Ausblenden dauert (Standard: ganz langsam, wie im
 * Hauptmenü von osu!stable) und ob es auch mit offenen Fenstern passiert.
 * In der ersten Hälfte sieht man noch alles: Da wirkt ein Tipp oder Tastendruck ganz normal. Danach (`ui-weg`) holt er nur zurück.
 * Touch: Auf der Startseite bleibt deren Hintergrund stehen, scharf und ohne Schleier. Ist er ausgeschaltet, passiert nichts.
 * Big Screen: Die ganze Startseite verschwindet, darunter liegt das scharfe Wallpaper des Desktops.
 * Nie: bei großen Ansichten (Anmeldung, Bühne, Einstellungen, Apps …) und solange ein Video läuft.
 * Vorschau: `UiRuhe.vorschau()` blendet sofort alles aus, nur Hintergrund, Kiai-Effekte, FPS-Zähler und Wasserzeichen bleiben
 * (`ui-vorschau`). Die Maus bewegt dann nur noch das Wallpaper, auch Ziehen geht. Klick, Tipp, Taste oder Controller-Knopf holt alles zurück.
 * Wer ausblendet oder zurückholt, meldet das als `astrie-ui-ruhe` (Web_wallpaper.js rechnet dann scharf).
 * Aussehen: `ui-ruht` / `ui-weg` / `ui-weckt` und --ui-ruhe-dauer auf <html>, Regeln in index.css. */
const UiRuhe = {
    ZEIT: 'uiRuheZeit',
    DAUER: 'uiRuheDauer',
    FENSTER: 'uiRuheFenster',
    ZEITEN: ['aus', '30', '60', '120', '300', '600'],
    NAMEN: { aus: 'Aus', 30: 'Nach 30 Sekunden', 60: 'Nach 1 Minute', 120: 'Nach 2 Minuten', 300: 'Nach 5 Minuten', 600: 'Nach 10 Minuten' },
    // So lange dauert das Ausblenden selbst (Sekunden)
    DAUERN: ['3', '10', '20', '30', '60'],
    // Gehört zum Bild, nicht zur Oberfläche (dieselbe Liste wie in index.css)
    BILD: '.Desktop-hintergrund, .Ww-buehne, .Desktop-visualizer, .Orbit-desktop, .Saison, .Early-access, .Fps-anzeige, .Untertitel-ui, .Osu-kiai-layer, .Osu-kiai-licht, .Astrie-avatar, .Astrie-mod-blitz, .Astrie-mod-jumpscare, #kernel-crash-overlay',
    // Startseiten: füllen den Bildschirm, sind aber der Desktop von Touch und Big Screen
    START: '.Tm, .To, .Ts, .Tv-start',
    NOCHMAL_MS: 5000,
    ZUG_PX: 8,          // Vorschau: ab so viel Bewegung ist es Ziehen und kein Klick

    ruht: false,
    _zuletzt: 0,
    _uhr: 0,
    _weckUhr: 0,
    _wegUhr: 0,
    _weg: false,
    _maus: '',
    _tippSchlucken: false,
    _pads: new Set(),

    // ------------------------------------------------------------------ Einstellungen

    zeit() {
        const wert = String(window.Nutzerspeicher?.getSetting?.(this.ZEIT, '30'));
        return this.ZEITEN.includes(wert) ? wert : '30';
    },

    zeitSetzen(wert) {
        if (!this.ZEITEN.includes(wert)) return;
        window.Nutzerspeicher?.setSetting?.(this.ZEIT, wert);
        this._zeigen();
        this.aktiv();
        this._stellen();
    },

    dauer() {
        const wert = String(window.Nutzerspeicher?.getSetting?.(this.DAUER, '20'));
        return this.DAUERN.includes(wert) ? wert : '20';
    },

    dauerSetzen(wert) {
        if (!this.DAUERN.includes(wert)) return;
        window.Nutzerspeicher?.setSetting?.(this.DAUER, wert);
        this._zeigen();
        this.aktiv();
    },

    dauerName() { return `${this.dauer()} Sekunden`; },

    mitFenstern() {
        return window.Nutzerspeicher?.getSetting?.(this.FENSTER, false) === true;
    },

    mitFensternSetzen(an) {
        window.Nutzerspeicher?.setSetting?.(this.FENSTER, Boolean(an));
        this._zeigen();
    },

    // ------------------------------------------------------------------ Warten, ausblenden, zurückholen

    /** Jemand ist da. */
    aktiv() {
        this._zuletzt = performance.now();
        if (this._vorschau) return;
        if (this.ruht) this._wecken();
    },

    _stellen(ms) {
        window.clearTimeout(this._uhr);
        this._uhr = 0;
        const zeit = this.zeit();
        if (zeit === 'aus' || this.ruht) return;
        const rest = Number(zeit) * 1000 - (performance.now() - this._zuletzt);
        this._uhr = window.setTimeout(() => this._pruefen(), Math.max(50, ms ?? rest));
    },

    _pruefen() {
        const zeit = this.zeit();
        if (zeit === 'aus') return;
        if (performance.now() - this._zuletzt < Number(zeit) * 1000) return this._stellen();
        if (this._gestoert()) return this._stellen(this.NOCHMAL_MS);
        this.ruht = true;
        window.clearTimeout(this._weckUhr);
        const html = document.documentElement;
        html.style.setProperty('--ui-ruhe-dauer', `${this.dauer()}s`);
        html.classList.remove('ui-weckt');
        html.classList.add('ui-ruht');
        // Ab der Hälfte ist kaum noch etwas zu erkennen
        this._wegUhr = window.setTimeout(() => { this._weg = true; html.classList.add('ui-weg'); }, Number(this.dauer()) * 500);
        this._melden();
    },

    _melden() {
        window.dispatchEvent(new CustomEvent('astrie-ui-ruhe', { detail: { ruht: this.ruht } }));
    },

    /** Nur Hintergrund und Wasserzeichen zeigen, bis jemand klickt, tippt oder eine Taste drückt. */
    vorschau() {
        if (this._vorschau) return;
        const html = document.documentElement;
        window.clearTimeout(this._uhr);
        window.clearTimeout(this._wegUhr);
        window.clearTimeout(this._weckUhr);
        this._uhr = 0;
        this._vorschau = this.ruht = this._weg = true;
        this._padLos = false;
        html.style.setProperty('--ui-ruhe-dauer', '.35s');
        html.classList.remove('ui-weckt');
        html.classList.add('ui-ruht', 'ui-weg', 'ui-vorschau');
        const hinweis = this._hinweis = document.createElement('p');
        hinweis.className = 'Ui-vorschau-hinweis';
        hinweis.setAttribute('role', 'status');
        hinweis.textContent = 'Tippen oder Taste drücken holt alles zurück';
        document.body.append(hinweis);
        window.setTimeout(() => hinweis.remove(), 2800);
        this._melden();
    },

    /** true = die Vorschau lief */
    vorschauAus() {
        if (!this._vorschau) return false;
        this._vorschau = false;
        if (this._zug) { window.WebWallpaper?.zeiger('weg', this._zug); this._zug = null; }
        this._hinweis?.remove();
        document.documentElement.classList.remove('ui-vorschau');
        this._zuletzt = performance.now();
        this._wecken();
        return true;
    },

    /** Controller.js fragt pro Bild: Holt dieser Druck nur die Oberfläche zurück? Gilt, bis alles losgelassen ist. */
    controller(gamepad) {
        if (this._vorschau) {
            // Der Knopf, der die Vorschau gestartet hat, muss erst losgelassen werden. Sticks zählen nicht.
            if (!gamepad.buttons.some(k => k.pressed)) this._padLos = true;
            else if (this._padLos) { this.vorschauAus(); this._pads.add(gamepad.index); }
            return true;
        }
        const sticks = gamepad.axes.slice(0, gamepad.mapping === 'standard' ? 4 : 2);
        if (!gamepad.buttons.some(k => k.pressed || k.value > 0.3) && !sticks.some(a => Math.abs(a) > 0.3)) {
            this._pads.delete(gamepad.index);
            return false;
        }
        if (this._weg) this._pads.add(gamepad.index);
        this.aktiv();
        return this._pads.has(gamepad.index);
    },

    _wecken() {
        this.ruht = false;
        const klassen = document.documentElement.classList;
        klassen.remove('ui-ruht', 'ui-weg');
        window.clearTimeout(this._wegUhr);
        this._weg = false;
        klassen.add('ui-weckt');
        window.clearTimeout(this._weckUhr);
        this._weckUhr = window.setTimeout(() => klassen.remove('ui-weckt'), 350);
        this._stellen();
        this._melden();
    },

    /** Gibt es gerade etwas zu sehen, das man nicht wegnehmen darf? */
    _gestoert() {
        const html = document.documentElement.classList;
        if (document.hidden || document.fullscreenElement ) return true;
        if (html.contains('nativ-schau')) return true;      // Vorschau der Android-App: Da gehört jeder Tipp dem Wallpaper
        // Touch ohne Hintergrundbild: Es bliebe nur eine leere Fläche
        if (html.contains('touch') && !html.contains('touch-hg')) return true;
        // In einem fremden Rahmen (Browser-App, Mod-Fenster) bekommen wir die Maus nicht mit
        const fokus = document.activeElement;
        if (fokus?.tagName === 'IFRAME' && !fokus.closest(this.BILD)) return true;
        const laeuft = [...document.querySelectorAll('video')].some(v => !v.paused && !v.ended && !v.closest(`${this.BILD}, .Tm-hg`) && this._flaeche(v) > 0);
        if (laeuft) return true;
        const fensterEgal = this.mitFenstern();
        return [...document.body.children].some(node => {
            if (node.matches(this.BILD) || node.matches(this.START)) return false;
            if (node.matches('.Window-content, .Window-outline')) return !fensterEgal && this._flaeche(node) > 0;
            return this._flaeche(node) > 0.15;
        });
    },

    /** Sichtbarer Anteil am Bildschirm (0 bis 1). */
    _flaeche(node) {
        const r = node.getBoundingClientRect();
        const b = Math.min(r.right, window.innerWidth) - Math.max(r.left, 0);
        const h = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
        if (b <= 0 || h <= 0) return 0;
        const stil = getComputedStyle(node);
        if (stil.visibility === 'hidden' || Number(stil.opacity) < 0.05) return 0;
        // Durchsichtige Ebenen, die nur etwas tragen (Meldungen, Effekte), zählen nicht
        if (stil.pointerEvents === 'none' && node.tagName !== 'VIDEO') return 0;
        return (b * h) / (window.innerWidth * window.innerHeight);
    },

    // ------------------------------------------------------------------ Einstellungen-Zeilen

    /** Schieberegler: jede Raste ist ein Eintrag aus ZEITEN bzw. DAUERN. */
    reglerZeigen(regler) { this._raste(regler, this.ZEITEN, this.zeit(), this.NAMEN[this.zeit()]); },
    dauerZeigen(regler) { this._raste(regler, this.DAUERN, this.dauer(), this.dauerName()); },

    _raste(regler, liste, wert, name) {
        if (!regler) return;
        regler.max = String(liste.length - 1);
        const stelle = String(liste.indexOf(wert));
        if (regler.value !== stelle) regler.value = stelle;
        regler.setAttribute('aria-valuetext', window.Sprache?.t ? Sprache.t(name) : name);
    },

    _zeigen() {
        const setzen = (id, text) => {
            const span = document.getElementById(id);
            if (span && span.textContent !== text) span.textContent = text;
        };
        setzen('Ui-ruhe-zeit', this.NAMEN[this.zeit()]);
        this.reglerZeigen(document.getElementById('Ui-ruhe-regler'));
        setzen('Ui-ruhe-dauer', this.dauerName());
        this.dauerZeigen(document.getElementById('Ui-ruhe-dauer-regler'));
        setzen('Ui-ruhe-fenster', this.mitFenstern() ? 'an' : 'aus');
    },

    _binden() {
        const knopf = (id, los) => {
            const k = document.getElementById(id)?.closest('.Placeholder-btn');
            if (!k || k.dataset.ruheBinden) return;
            k.dataset.ruheBinden = '1';
            k.addEventListener('click', () => {
                los();
                try { window.Sound?.play?.('default-select'); } catch { /* nur Beiwerk */ }
            });
        };
        const schieben = (id, los) => {
            const regler = document.getElementById(id);
            if (!regler || regler.dataset.ruheBinden) return;
            regler.dataset.ruheBinden = '1';
            regler.addEventListener('input', () => los(Number(regler.value)));
        };
        schieben('Ui-ruhe-regler', i => this.zeitSetzen(this.ZEITEN[i]));
        schieben('Ui-ruhe-dauer-regler', i => this.dauerSetzen(this.DAUERN[i]));
        knopf('Ui-ruhe-fenster', () => this.mitFensternSetzen(!this.mitFenstern()));
        this._zeigen();
    },

    init() {
        const opt = { capture: true, passive: true };
        // Browser melden auch ohne echte Bewegung „pointermove“, wenn sich unter dem Zeiger etwas ändert
        window.addEventListener('pointermove', event => {
            const ort = `${event.screenX},${event.screenY}`;
            if (ort === this._maus) return;
            this._maus = ort;
            this.aktiv();
        }, opt);
        // Der Tipp, der alles zurückholt, soll nicht gleich den Knopf drücken, der unter dem Finger auftaucht
        window.addEventListener('pointerdown', event => {
            if (this._vorschau) {
                this._tippSchlucken = true;
                event.stopImmediatePropagation();
                // Läuft ein lebendiges Wallpaper, könnte das der Anfang vom Ziehen sein. Erst beim Loslassen entscheiden.
                if (event.button !== 0 || !window.WebWallpaper?.aktiv()) this.vorschauAus();
                else if (!this._zug) {
                    this._zug = { id: event.pointerId, x: event.clientX, y: event.clientY, clientX: event.clientX, clientY: event.clientY, weit: false };
                    WebWallpaper.zeiger('down', event);
                }
                return;
            }
            this._tippSchlucken = this._weg && event.pointerType !== 'mouse';
        }, opt);
        window.addEventListener('pointermove', event => {
            const z = this._zug;
            if (z?.id !== event.pointerId) return;
            z.clientX = event.clientX; z.clientY = event.clientY;
            if (Math.hypot(z.clientX - z.x, z.clientY - z.y) > this.ZUG_PX) z.weit = true;
        }, opt);
        ['pointerup', 'pointercancel'].forEach(typ => window.addEventListener(typ, event => {
            const z = this._zug;
            if (z?.id !== event.pointerId) return;
            event.stopImmediatePropagation();
            if (z.weit || typ === 'pointercancel') { this._zug = null; window.WebWallpaper?.zeiger(typ === 'pointerup' ? 'up' : 'weg', z); }
            else this.vorschauAus();
        }, opt));
        window.addEventListener('click', event => {
            if (!this._tippSchlucken || !event.isTrusted) return;
            this._tippSchlucken = false;
            event.preventDefault();
            event.stopImmediatePropagation();
        }, true);
        ['pointerdown', 'wheel', 'touchstart', 'touchmove', 'input', 'dragover'].forEach(typ => window.addEventListener(typ, () => this.aktiv(), opt));
        window.addEventListener('keydown', event => {
            if (this._vorschau) {
                event.preventDefault();
                event.stopImmediatePropagation();
                if (!event.repeat) this.vorschauAus();
                return;
            }
            const schlief = this._weg;
            this._tippSchlucken = false;
            this.aktiv();
            // Enter und Leertaste holen nur zurück, statt blind den unsichtbaren Knopf mit dem Fokus zu drücken.
            // Am Big Screen steuert die ganze Tastatur, dort gilt das für jede Taste.
            if (schlief && (['Enter', ' '].includes(event.key) || window.TVModus?.aktiv)) { event.preventDefault(); event.stopImmediatePropagation(); }
        }, true);
        ['astrie-controller-taste', 'astrie-eingabe', 'astrie-controller', 'astrie-window-opened', 'astrie-window-restored', 'astrie-tv-modus', 'astrie-touch', 'astrie-orbit']
            .forEach(typ => window.addEventListener(typ, () => this.aktiv()));
        document.addEventListener('visibilitychange', () => this.aktiv());
        window.addEventListener('astrie-account-changed', () => { this._zeigen(); this.aktiv(); this._stellen(); });
        document.addEventListener('settings-template-ready', () => this._binden());
        this._binden();
        this.aktiv();
        this._stellen();
    }
};

window.UiRuhe = UiRuhe;
// Sofort, nicht erst bei DOMContentLoaded: Die Tasten müssen vor Controller.js hier ankommen
UiRuhe.init();
