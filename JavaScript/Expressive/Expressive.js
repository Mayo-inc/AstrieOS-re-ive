/* Expressive – Desktop-Manager nach Material 3 Expressive, dritter Desktop neben Re-ive! und Orbit.
 * Vorlage: Mockup „Re-ive! Expressive-Desktop“ (20.12.2026).
 *
 *  - Startbildschirm: große Uhr, Musik, Woche, Erfolge, zuletzt geöffnete Datei. Er ist zu sehen, solange kein Fenster offen ist.
 *  - Fenster ordnen sich selbst: eins in der Mitte, zwei nebeneinander, drei als großes links und zwei rechts.
 *    Der Griff dazwischen ändert die Breite, an der Titelleiste auf ein anderes gezogen tauschen sie den Platz.
 *    Wird es mehr, wird das älteste minimiert. „Ordnen“ aus: Fenster bleiben frei wie in Re-ive!.
 *  - Unten: Alle Apps, Leiste (dieselben angehefteten Apps wie Taskleiste.js), Schnelleinstellungen.
 *  - Arbeitsflächen: dieselben wie in Re-ive! (Taskleiste_flaechen.js), hier mit eigenem Knopf neben „Alle Apps“.
 *  - Statt der eigenen Karten kann der Startbildschirm die Widgets aus Astrie Studio zeigen.
 *  - Tasten: Strg + Leertaste Alle Apps · Strg + Alt + 1–9 App der Leiste · Strg + Alt + ←/→ Arbeitsfläche · Strg + Alt + ↑/↓ Fenster.
 *
 * Gespeichert: „desktopManager“ = 'expressive' und „expressiveDesktop“ = { farbe, dunkel, ordnen, anteil, studio, bildform, modsAus }.
 * Anmeldung, Sperrbildschirm, Lautstärke und Konto-Center in diesem Stil: Expressive_system.js.
 * Hintergrund aus Formen und sein Editor: Expressive_hintergrund.js. Aussehen: ui/Ui_css/Expressive.css.
 * Am Handy und am Big Screen ruht der Desktop, dort gelten deren eigene Startseiten. */
(() => {
    'use strict';

    const T = (text, ...werte) => window.Sprache?.t?.(text, ...werte) ?? werte.reduce((t, w, i) => t.replaceAll(`{${i + 1}}`, w), text);
    const WM = () => window.WindowManager;
    const NS = () => window.Nutzerspeicher;
    const TL = () => window.Taskleiste;
    const el = (tag, klasse = '', text = null) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const eigen = node => { node.setAttribute('translate', 'no'); return node; };     // Namen und Titel nie übersetzen
    const ton = name => { try { window.Sound?.play?.(name); } catch { /* nur Beiwerk */ } };
    const klemmen = (wert, min, max) => Math.min(max, Math.max(min, wert));

    const RAND = 16, LUECKE = 20, UNTEN = 116;
    const FORMEN = ['keks', 'klee', 'blume', 'sonne', 'kreis'];
    const FUELLUNG = ['p', 'te2', 'pc', 'te'];

    const Expressive = {
        EINSTELLUNG: 'expressiveDesktop',
        FARBEN: { auto: 'Automatisch', lila: 'Lila', koralle: 'Koralle', blau: 'Blau', minze: 'Minze' },
        TON: { lila: '#7a4fa3', koralle: '#b5452f', blau: '#3565b5', minze: '#1c7a63' },
        UNTEN,
        aktiv: false,
        gebaut: false,
        teile: {},
        items: new Map(),       // Fenster-ID → Knopf in der Leiste
        reihe: [],              // Fenster-IDs, das erste ist das große
        vorher: new Map(),      // Fenster-ID → Platz vor dem Ordnen
        voll: null,             // dieses Fenster füllt gerade alles
        blatt: null,            // { art, node, anker }
        _t: T, _el: el, _eigen: eigen, _ton: ton,

        // ------------------------------------------------------------------ Einstellungen

        werte() {
            const g = NS()?.getSetting?.(this.EINSTELLUNG, null) || {};
            return {
                farbe: Object.hasOwn(this.FARBEN, g.farbe) ? g.farbe : 'auto',
                dunkel: g.dunkel === true,
                ordnen: g.ordnen !== false,
                studio: g.studio === true,
                anteil: klemmen(Number(g.anteil) || 0.56, 0.28, 0.72),
                bildform: FORMEN.includes(g.bildform) ? g.bildform : 'keks',          // Form des Profilbilds
                modsAus: Array.isArray(g.modsAus) ? g.modsAus.map(String).slice(0, 100) : []          // Mod-Verknüpfungen, die nicht in der Leiste stehen
            };
        },

        setzen(neu) {
            NS()?.setSetting?.(this.EINSTELLUNG, { ...this.werte(), ...neu });
            this._aussehen();
            if ('ordnen' in neu) this._ordnenWechseln();
            if ('ordnen' in neu || 'anteil' in neu) this.legen();
            this._blattNeu();
        },

        _aussehen() {
            const w = this.werte();
            document.body.classList.toggle('xd-dunkel', this.aktiv && w.dunkel);
            document.body.classList.toggle('xd-studio', this.aktiv && w.studio);
            const myAn = document.documentElement.classList.contains('material-you-enabled');
            if (this.aktiv) document.body.style.setProperty('--xd-quelle', w.farbe === 'auto' ? (myAn ? 'var(--material-you-primary)' : this.TON.lila) : this.TON[w.farbe]);
            else document.body.style.removeProperty('--xd-quelle');
            document.body.style.setProperty('--xd-bild', `var(--xd-${w.bildform})`);
            this.hgFarben?.();
        },

        // ------------------------------------------------------------------ An und aus

        _gewaehlt() { return window.Orbit?.modus?.() === 'expressive'; },

        _blockiert() {
            const html = document.documentElement.classList;
            return html.contains('touch') || html.contains('tv-modus');
        },

        anwenden(an = this._gewaehlt()) {
            an = Boolean(an) && !this._blockiert();
            if (an === this.aktiv) return;
            this.aktiv = an;
            document.body.classList.toggle('is-expressive', an);
            if (an && !this.gebaut) this._bauen();
            this._aussehen();
            const wm = WM();
            if (an) {
                this._uhr = window.setInterval(() => { if (!document.hidden) this._takt(); }, 1000);
                this.reihe = Object.values(wm.windows).sort((a, b) => Number(b.outline.style.zIndex) - Number(a.outline.style.zIndex)).map(win => win.id);
                this.legen({ sofort: true });
                this._heimZeichnen();
                this._takt();
            } else {
                window.clearInterval(this._uhr);
                this.blattZu();
                this.menueZu();
                Object.values(wm.windows).forEach(win => this._loesen(win));
                this.voll = null;
                this.reihe = [];
                document.body.classList.remove('xd-leer');
            }
            [this.teile.heim, this.teile.dock, this.teile.griff].forEach(n => { if (n) n.hidden = !an; });
            if (an) this._griffZeigen();
            this._platz();
            window.Fensterleiste?.hidePreview?.(true);
            this.hgPruefen?.();
            // Nach allen, die auf den Wechsel hören: Arbeitsflächen gelten hier auch
            window.setTimeout(() => TL()._flaechenAnwenden(), 0);
        },

        platzUnten() { return UNTEN; },

        _platz() {
            const wm = WM();
            if (!wm || !this.aktiv || wm.reservedBottom === UNTEN) return;
            wm.reservedBottom = UNTEN;
            wm._fitAllWindows?.();
            this._planen();
        },

        // ------------------------------------------------------------------ Fenster ordnen

        _beide(win, fn) { fn(win.outline); fn(win.content); },

        _offen() {
            const fenster = WM()?.windows || {};
            return this.reihe.filter(id => fenster[id] && !fenster[id].minimized && TL().istHier(id));
        },

        /** Von Taskleiste_flaechen.js: Fläche gewechselt, Fenster verschoben, Fläche neu oder weg. */
        flaechenZeigen() {
            if (!this.aktiv || !this.gebaut) return;
            const k = this.teile.flaechen, nr = String(TL()._nr());
            if (k.firstChild.textContent !== nr) k.firstChild.textContent = nr;
            k.setAttribute('aria-label', T('Arbeitsflächen, gerade {1}', TL().flaechenName()));
            k.title = TL().flaechenName();
            if (this.blatt?.art === 'flaechen') this._blattInhalt();
            this._planen();
        },

        hoechstens() { return window.innerWidth < 820 ? 1 : window.innerWidth < 1180 ? 2 : 3; },

        /** Plätze für n Fenster, samt Titelleiste. */
        plaetze(n) {
            const w = window.innerWidth - RAND * 2, h = window.innerHeight - RAND - UNTEN;
            if (n <= 1) {
                const b = window.innerWidth < 1100 ? w : Math.round(Math.max(1060, w * 0.8));
                return [{ x: Math.round((window.innerWidth - b) / 2), y: RAND, w: b, h }];
            }
            const links = Math.round((w - LUECKE) * this.werte().anteil), x = RAND + links + LUECKE, rechts = w - LUECKE - links;
            if (n === 2) return [{ x: RAND, y: RAND, w: links, h }, { x, y: RAND, w: rechts, h }];
            const halb = Math.floor((h - RAND) / 2);
            return [{ x: RAND, y: RAND, w: links, h }, { x, y: RAND, w: rechts, h: halb }, { x, y: RAND + halb + RAND, w: rechts, h: h - halb - RAND }];
        },

        _planen() {
            if (this._geplant) return;
            this._geplant = true;
            requestAnimationFrame(() => { this._geplant = false; if (this.aktiv) this.legen(); });
        },

        _ordnenWechseln() {
            if (!this.aktiv || this.werte().ordnen) return;
            this.voll = null;
            Object.values(WM().windows).forEach(win => this._loesen(win));
        },

        _loesen(win) {
            this._beide(win, n => n.classList.remove('xd-kachel', 'xd-neu'));
            const v = this.vorher.get(win.id);
            this.vorher.delete(win.id);
            if (v && win.state !== 'maximized') WM()._setGeometry(win, v.pos, v.size);
        },

        legen({ sofort = false } = {}) {
            const wm = WM();
            if (!this.aktiv || !wm) return;
            Object.keys(wm.windows).forEach(id => { if (!this.reihe.includes(id)) this.reihe.unshift(id); });
            this.reihe = this.reihe.filter(id => wm.windows[id]);
            const ordnen = this.werte().ordnen;
            let offen = this._offen();
            if (ordnen) {
                // Zu viele: das hinterste, das nicht gerade benutzt wird, macht Platz
                while (offen.length > this.hoechstens()) {
                    const weg = [...offen].reverse().find(id => id !== wm._activeId && id !== offen[0]) || offen.at(-1);
                    offen = offen.filter(id => id !== weg);
                    wm.minimizeWindow(weg);
                }
                if (!offen.includes(this.voll)) this.voll = null;
                const plaetze = this.plaetze(offen.length);
                offen.forEach((id, i) => {
                    const win = wm.windows[id];
                    if (win.state === 'maximized') { this._still = true; wm.maximizeWindow(id); this._still = false; }
                    if (!this.vorher.has(id)) {
                        this.vorher.set(id, { pos: { ...win.pos }, size: { ...win.size } });
                        sofort = true;
                        this._beide(win, n => n.classList.add('xd-neu'));
                    }
                    const p = this.voll === id ? { x: RAND, y: RAND, w: window.innerWidth - RAND * 2, h: window.innerHeight - RAND - UNTEN } : plaetze[i];
                    this._beide(win, n => n.classList.add('xd-kachel'));
                    wm._setGeometry(win, { x: p.x, y: p.y }, { w: p.w, h: Math.max(80, p.h - win.headerHeight) });
                });
                if (sofort) requestAnimationFrame(() => requestAnimationFrame(() => Object.values(wm.windows).forEach(win => this._beide(win, n => n.classList.remove('xd-neu')))));
                if (this.voll && wm._activeId !== this.voll) wm.focusWindow(this.voll);
            }
            document.body.classList.toggle('xd-leer', !offen.length);
            if (!offen.length) this._heimZeichnen();
            this._griffZeigen();
            this.zeichnen();
            this.hgPruefen?.();
        },

        _fensterEreignis(art, id) {
            if (!this.aktiv) return;
            const win = WM().windows[id];
            if (art === 'opened' || art === 'restored') {
                this.reihe = [id, ...this.reihe.filter(x => x !== id)];
                this.voll = null;
                this.blattZu();
            } else if (art === 'closed') {
                this.reihe = this.reihe.filter(x => x !== id);
                this.vorher.delete(id);
            } else if (art === 'state-changed' && win?.state === 'maximized' && !this._still && this.werte().ordnen) {
                // Maximieren heißt hier: füllt alles, ein zweites Mal zurück an seinen Platz
                this.voll = this.voll === id ? null : id;
            } else if (art === 'focused' && this.voll && this.voll !== id && win && !win.minimized) this.voll = null;
            this._planen();
        },

        // Titelleiste losgelassen: auf einem anderen Fenster tauschen die beiden den Platz
        _abgelegt({ id, type, x, y, moved }) {
            if (!this.aktiv || !this.werte().ordnen) return;
            if (type === 'move' && moved) {
                const offen = this._offen(), plaetze = this.plaetze(offen.length);
                const ziel = offen[plaetze.findIndex(p => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h)];
                if (ziel && ziel !== id) {
                    const a = this.reihe.indexOf(id), b = this.reihe.indexOf(ziel);
                    [this.reihe[a], this.reihe[b]] = [this.reihe[b], this.reihe[a]];
                    ton('default-select');
                }
            }
            this._planen();
        },

        fokusSchritt(schritt) {
            const offen = this._offen();
            if (!offen.length) return;
            const i = offen.indexOf(WM()._activeId);
            WM().focusWindow(offen[(i + schritt + offen.length) % offen.length]);
        },

        _griffZeigen() {
            const g = this.teile.griff;
            if (!g) return;
            const n = this._offen().length, da = this.aktiv && this.werte().ordnen && n > 1 && !this.voll;
            g.hidden = !da;
            if (!da) return;
            const p = this.plaetze(2)[0];
            Object.assign(g.style, { left: `${p.x + p.w}px`, top: `${p.y}px`, width: `${LUECKE}px`, height: `${p.h}px` });
            g.setAttribute('aria-valuenow', String(Math.round(this.werte().anteil * 100)));
        },

        _griffBauen() {
            const g = el('div', 'Xd Xd-griff');
            g.setAttribute('role', 'separator');
            g.setAttribute('aria-orientation', 'vertical');
            g.setAttribute('aria-label', T('Aufteilung der Fenster'));
            g.setAttribute('aria-valuemin', '28');
            g.setAttribute('aria-valuemax', '72');
            g.tabIndex = 0;
            g.append(el('i'));
            let zug = null;
            const setzen = anteil => { NS()?.setSetting?.(this.EINSTELLUNG, { ...this.werte(), anteil: klemmen(anteil, 0.28, 0.72) }); this.legen(); };
            g.addEventListener('pointerdown', event => {
                if (event.button !== 0) return;
                g.setPointerCapture(event.pointerId);
                zug = { x: event.clientX, los: false, anteil: this.werte().anteil };
                document.body.classList.add('xd-zieht');
            });
            g.addEventListener('pointermove', event => {
                if (!zug) return;
                if (Math.abs(event.clientX - zug.x) > 4) zug.los = true;
                if (!zug.los) return;
                zug.ziel = zug.anteil + (event.clientX - zug.x) / (window.innerWidth - RAND * 2 - LUECKE);
                // höchstens einmal pro Bild: Jeder Schritt rechnet die Fensterinhalte neu
                window.RenderKern ? RenderKern.once('expressive-griff', () => setzen(zug?.ziel ?? this.werte().anteil)) : setzen(zug.ziel);
            });
            const ende = () => {
                if (!zug) return;
                const { los, ziel, anteil } = zug;
                zug = null;
                document.body.classList.remove('xd-zieht');
                // Nur ein Klick: zur nächsten üblichen Aufteilung
                setzen(los ? ziel : anteil < 0.45 ? 0.5 : anteil < 0.58 ? 0.64 : 0.36);
                if (!los) ton('default-select');
            };
            g.addEventListener('pointerup', ende);
            g.addEventListener('pointercancel', ende);
            g.addEventListener('keydown', event => {
                const schritt = { ArrowLeft: -0.04, ArrowRight: 0.04 }[event.key];
                if (!schritt) return;
                event.preventDefault();
                setzen(this.werte().anteil + schritt);
            });
            return g;
        },

        // ------------------------------------------------------------------ Bausteine

        _knopf(klasse, label, icon, klick) {
            const b = el('button', `Xd-k ${klasse}`);
            b.type = 'button';
            if (label) { b.setAttribute('aria-label', label); b.title = label; }
            if (icon) b.append(TL()._icon(icon));
            if (klick) b.addEventListener('click', klick);
            return b;
        },

        _form(klasse, form, fuellung, icon) {
            const n = el('span', `Xd-form ${klasse}`);
            n.dataset.form = form;
            n.dataset.fl = fuellung;
            if (icon) n.append(TL()._icon(icon));
            return n;
        },

        _bauen() {
            this.gebaut = true;
            const heim = this.teile.heim = el('main', 'Xd Xd-heim');
            heim.setAttribute('aria-label', T('Startbildschirm'));
            heim.addEventListener('contextmenu', event => this._heimMenue(event));
            const dock = this.teile.dock = el('nav', 'Xd Xd-unten');
            dock.setAttribute('aria-label', T('Leiste'));
            this.teile.menue = this._knopf('Xd-form Xd-menue', T('Alle Apps'), TL()._t('menu'), () => this.blattUm('apps'));
            this.teile.menue.dataset.form = 'keks';
            this.teile.menue.dataset.fl = 'p';
            this.teile.apps = el('div', 'Xd-dock');
            this.teile.apps.setAttribute('role', 'toolbar');
            this.teile.apps.setAttribute('aria-label', T('Apps und offene Fenster'));
            const status = this.teile.status = this._knopf('Xd-status', T('Schnelleinstellungen'), '', () => this.blattUm('schnell'));
            this.teile.statusTon = TL()._icon(TL()._e('volume_up'));
            this.teile.glocke = eigen(el('b'));
            this.teile.zeit = eigen(el('strong'));
            status.append(this.teile.statusTon, TL()._icon(TL()._t('notifications')), this.teile.glocke, this.teile.zeit);
            [this.teile.menue, status].forEach(b => { b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-expanded', 'false'); });
            // Arbeitsflächen: ein Knopf mit der Nummer, das Mausrad wechselt direkt
            const fl = this.teile.flaechen = this._knopf('Xd-form Xd-flaeche', T('Arbeitsflächen'), '', () => (TL().ueber ? TL().uebersichtZu() : this.blattUm('flaechen')));
            fl.dataset.form = 'klee';
            fl.dataset.fl = 'pc';
            fl.append(eigen(el('b', '', '1')));
            let rad = 0;
            fl.addEventListener('wheel', event => {
                event.preventDefault();
                if (!event.deltaY || event.timeStamp - rad < 250) return;
                rad = event.timeStamp;
                TL().flaecheSchritt(event.deltaY > 0 ? 1 : -1);
            }, { passive: false });
            fl.setAttribute('aria-haspopup', 'dialog');
            fl.setAttribute('aria-expanded', 'false');
            const links = el('div', 'Xd-seite');
            links.append(this.teile.menue, fl);
            dock.append(links, this.teile.apps, status);
            dock.addEventListener('contextmenu', event => this._dockMenue(event));
            this.teile.griff = this._griffBauen();
            document.body.append(heim, this.teile.griff, dock);
            this._heimBauen();
            this.hgBauen?.();
        },

        // ------------------------------------------------------------------ Startbildschirm

        _heimBauen() {
            const t = this.teile;
            const links = el('section', 'Xd-uhr');
            t.gruss = eigen(el('p', 'Xd-gruss'));
            t.gross = eigen(el('h1'));
            t.datum = eigen(el('p', 'Xd-datum'));
            const knoepfe = el('div', 'Xd-knoepfe');
            t.weiter = this._knopf('Xd-pille voll', '', '', () => this._abspielen());
            t.weiter.append(el('span', '', T('Weiterhören')));
            const alle = this._knopf('Xd-pille eckig', '', '', () => this.blattAuf('apps', t.menue));
            alle.append(el('span', '', T('Alle Apps')));
            knoepfe.append(t.weiter, alle);
            links.append(t.gruss, t.gross, t.datum, knoepfe);

            const rechts = el('div', 'Xd-karten');
            const musik = el('section', 'Xd-karte Xd-musik');
            musik.setAttribute('aria-label', T('Musik'));
            t.cover = this._knopf('Xd-form Xd-cover', T('Musik öffnen'), TL()._t('music_note_2'), () => window.openMusikplayerPanel?.());
            t.cover.dataset.form = 'kreis';
            t.cover.dataset.fl = 'te2';
            const text = el('div', 'Xd-lied');
            t.lied = eigen(el('h2'));
            t.wer = eigen(el('p'));
            const steuern = el('div', 'Xd-steuern');
            t.play = this._knopf('Xd-play', T('Abspielen'), TL()._m('play_arrow'), () => this._abspielen());
            steuern.append(this._knopf('Xd-neben', T('Voriges Lied'), TL()._m('skip_previous'), () => this._schritt(-1)), t.play,
                this._knopf('Xd-neben', T('Nächstes Lied'), TL()._m('skip_next'), () => this._schritt(1)));
            text.append(t.lied, t.wer, steuern);
            musik.append(t.cover, text);

            t.woche = eigen(el('section', 'Xd-karte Xd-woche'));
            t.erfolge = this._knopf('Xd-karte Xd-klein', '', '', () => window.openwindow_trophy?.());
            t.datei = this._knopf('Xd-karte Xd-klein', '', '', () => { const d = window.Menue?.zuletzt?.()[0]; d ? Menue._dateiOeffnen(d) : window.openDateinWindow?.(); });
            rechts.append(musik, t.woche, t.erfolge, t.datei);
            t.heim.append(links, rechts);
        },

        _heimZeichnen() {
            if (!this.gebaut || !this.aktiv) return;
            const t = this.teile, jetzt = new Date(), locale = window.Sprache?.locale || 'de-DE';
            const konto = window.Menue?._konto?.() || { name: 'Gast!' };
            t.gruss.textContent = T('Hallo, {1}', konto.name);
            t.datum.textContent = jetzt.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
            // Woche: Montag bis Sonntag, heute als Keks
            const montag = new Date(jetzt);
            montag.setDate(jetzt.getDate() - (jetzt.getDay() + 6) % 7);
            t.woche.replaceChildren(...Array.from({ length: 7 }, (_, i) => {
                const tag = new Date(montag);
                tag.setDate(montag.getDate() + i);
                const s = el('span', tag.toDateString() === jetzt.toDateString() ? 'heute' : '');
                s.append(el('small', '', tag.toLocaleDateString(locale, { weekday: 'short' })), el('b', '', String(tag.getDate())));
                return s;
            }));
            const s = window.Menue?._statistik?.();
            const karte = (node, icon, form, fl, gross, klein) => {
                const b = el('b', '', gross);
                node.replaceChildren(this._form('', form, fl, icon), b, el('small', '', klein));
                return b;
            };
            karte(t.erfolge, TL()._t('trophy'), 'sonne', 'p', s ? T('{1} von {2}', s.erfolge, s.erfolgeGesamt) : T('Erfolge'), s ? T('Erfolge') : T('Deine Erfolge'));
            const datei = window.Menue?.zuletzt?.()[0];
            const name = karte(t.datei, TL()._e('description'), 'klee', 'te', datei?.name || T('Dateien'), datei ? T('Zuletzt geöffnet') : T('Deine Dateien'));
            if (datei) eigen(name);
            this._tag = jetzt.toDateString();
        },

        _takt() {
            if (!this.gebaut) return;
            const t = this.teile, jetzt = new Date(), locale = window.Sprache?.locale || 'de-DE';
            const setzen = (node, text) => { if (node.textContent !== text) node.textContent = text; };
            setzen(t.zeit, jetzt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }));
            // Große Uhr: Stunde und Minute untereinander, „AM/PM“ gehört nicht ins Riesige
            const teile = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).formatToParts(jetzt);
            const finde = art => teile.find(p => p.type === art)?.value.padStart(2, '0') || '';
            const gross = `${finde('hour')}\n${finde('minute')}`;
            if (t.gross.dataset.zeit !== gross) {
                const vorher = t.gross.dataset.zeit || '';
                t.gross.dataset.zeit = gross;
                t.gross.setAttribute('aria-label', t.zeit.textContent);
                t.gross.replaceChildren(...gross.split('\n').map((zeile, i) => {
                    const s = el('span');
                    [...zeile].forEach((z, j) => s.append(el('i', vorher && vorher.split('\n')[i]?.[j] !== z ? 'neu' : '', z)));
                    return s;
                }));
            }
            if (this._tag !== jetzt.toDateString()) this._heimZeichnen();
            const neu = window.Benachrichtigungen?.ungelesen?.() || 0;
            setzen(t.glocke, neu ? (neu > 9 ? '9+' : String(neu)) : '');
            t.status.classList.toggle('ist-stumm', TL()._laut() === 0);
            this._musikZeigen();
            this.hgTakt?.();
        },

        // ------------------------------------------------------------------ Musik

        _lied() { return window.MusikHelfer?.alsLied() || window.Menue?._lied?.() || null; },

        _abspielen() {
            const lied = this._lied();
            if (!lied) return window.openMusikplayerPanel?.();
            if (lied.fern) window.MusikHelfer.umschalten(); else window.Mediaplayer.togglePlayback();
            window.setTimeout(() => this._musikZeigen(), 60);
        },

        _schritt(richtung) {
            const lied = this._lied();
            if (!lied) return window.openMusikplayerPanel?.();
            if (lied.fern) window.MusikHelfer.steuern(richtung > 0 ? 'next' : 'previous'); else window.Mediaplayer.step(richtung);
        },

        _musikZeigen() {
            if (!this.gebaut || !this.aktiv) return;
            const t = this.teile, lied = this._lied(), laeuft = Boolean(lied && !lied.pause);
            const setzen = (node, text) => { if (node.textContent !== text) node.textContent = text; };
            t.heim.classList.toggle('spielt', laeuft);
            setzen(t.lied, lied ? lied.titel : T('Nichts läuft'));
            setzen(t.wer, lied ? lied.kuenstler : T('Such dir ein Lied aus'));
            const form = laeuft ? 'keks' : 'kreis';
            if (t.cover.dataset.form !== form) t.cover.dataset.form = form;
            const label = laeuft ? T('Pause') : T('Abspielen');
            if (t.play.title !== label) { t.play.title = label; t.play.setAttribute('aria-label', label); }
            TL()._iconSetzen(t.play.firstChild, TL()._m(laeuft ? 'pause' : 'play_arrow'));
            this._coverLaden(lied);
        },

        async _coverLaden(lied) {
            const mp = window.Mediaplayer, track = lied && mp?.tracks?.[mp.currentIndex];
            const key = lied?.fern ? `fern|${lied.cover}` : track ? `${track.id}|${lied.cover}` : '';
            if (key === this._coverKey) return;
            this._coverKey = key;
            const url = lied?.fern ? (await window.MusikHelfer.cover(lied.fern))?.url || '' : track && lied.cover ? await TL().coverHolen(track, lied.cover) : '';
            if (key !== this._coverKey) return;
            this.teile.cover.classList.toggle('mit-bild', Boolean(url));
            if (url) this.teile.cover.style.setProperty('--bild', `url("${url}")`);
            else this.teile.cover.style.removeProperty('--bild');
        },

        // ------------------------------------------------------------------ Verknüpfungen von Mods (Mod_desktop.js): Leiste und „Alle Apps“ statt auf dem Desktop

        _modApps() {
            return (window.AstrieMods?.alleVerknuepfungen?.() || []).map(v => ({
                id: `mod:${v.modId}:${v.id}`, name: v.name, icon: v.bild || '', farbe: v.farbe, art: 'mods', mod: true, worte: `${v.mod || ''} mod`,
                info: v.beschreibung || T('Mod „{1}“', v.mod || v.modId),
                los: () => {
                    ton('default-select');
                    if (!window.AstrieMods.verknuepfungOeffnen(v.modId, v.id)) window.Popup?.toast?.(`„${v.mod}“ reagiert gerade nicht auf die Verknüpfung.`, { title: v.name, type: 'warning' });
                }
            }));
        },

        modInLeiste(id, an) {
            const aus = this.werte().modsAus.filter(x => x !== id);
            this.setzen({ modsAus: an ? aus : [...aus, id] });
            this.zeichnen();
        },

        /** Bild der Mod füllt die ganze Form; ohne Bild der erste Buchstabe. */
        _modBild(node, app) {
            node.classList.add('ist-mod');
            if (app.farbe) node.style.setProperty('--fl', app.farbe);
            if (!app.icon) node.replaceChildren(el('b', '', (app.name.trim()[0] || '?').toUpperCase()));
            return node;
        },

        // ------------------------------------------------------------------ Leiste

        knopfFuer(id) { return this.aktiv ? this.items.get(id) || null : null; },

        zeichnen() {
            const nav = this.teile.apps;
            if (!nav || !this.aktiv) return;
            const wm = WM(), fenster = wm.windows, fest = TL().fest();
            const liste = [...fest, ...Object.values(fenster).filter(win => !fest.some(app => app.id === win.id)).map(win => ({ id: win.id, name: win.title, icon: win.icon || TL().BILD, lose: true })),
                ...this._modApps().filter(app => !this.werte().modsAus.includes(app.id))];
            this.items.forEach((knopf, id) => { if (!liste.some(app => app.id === id)) { knopf.remove(); this.items.delete(id); } });
            liste.forEach((app, i) => {
                let k = this.items.get(app.id);
                if (!k) {
                    k = this._knopf('Xd-form Xd-app', '', app.icon, () => {
                        if (app.mod) return this._modApps().find(x => x.id === app.id)?.los();
                        if (WM().windows[app.id]) return window.Fensterleiste.activate(app.id);
                        // aus der Liste holen: Ein gerade gelöster Knopf hat keinen Startbefehl mehr
                        TL()._alleApps().find(x => x.id === app.id)?.los?.();
                        if (app.id === 'einstellungen') return;
                        k.classList.add('startet');
                        window.setTimeout(() => k.classList.remove('startet'), 4000);
                    });
                    k.dataset.windowId = app.id;
                    if (app.mod) this._modBild(k, app); else window.Fensterleiste?.verdrahten?.(k, app.id);
                    this.items.set(app.id, k);
                }
                if (nav.children[i] !== k) nav.insertBefore(k, nav.children[i] || null);
                const win = fenster[app.id], name = win && app.lose ? win.title : app.name;
                const vorn = Boolean(win) && wm._activeId === app.id && !win.minimized, fern = Boolean(win) && !TL().istHier(app.id);
                k.classList.toggle('ist-fern', fern);
                if (win) k.classList.remove('startet');
                if (app.lose) TL()._iconSetzen(k.firstChild, app.icon);
                k.dataset.form = vorn ? 'keks' : win ? 'klee' : 'kreis';
                k.dataset.fl = vorn ? 'p' : win ? 'pc' : 's3';
                k.classList.toggle('ist-mini', Boolean(win?.minimized) && !fern);
                k.setAttribute('aria-label', `${name}${fern ? ` (${TL().flaechenName(TL().flaecheVon(app.id))})` : win?.minimized ? ' (minimiert)' : vorn ? ' (aktiv)' : win ? ' (offen)' : ''}`);
                k.setAttribute('aria-pressed', String(vorn));
                if (win) k.removeAttribute('title'); else k.title = name;          // offene Fenster haben ihre Vorschau
                if (vorn && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = klemmen(nav.scrollLeft, k.offsetLeft + k.offsetWidth + 12 - nav.clientWidth, k.offsetLeft - 12);
            });
        },

        // ------------------------------------------------------------------ Kleines Menü (Rechtsklick)

        /** eintraege: [Text, Aktion, Klasse, Symbol]; kopf: Element darüber (z. B. Name der Datei) */
        menueAuf(event, eintraege, kopf = null) {
            event.preventDefault();
            this.menueZu();
            const m = this._menue = el('div', 'Xd Xd-kontext');
            m.setAttribute('role', 'menu');
            if (kopf) m.append(kopf);
            eintraege.filter(Boolean).forEach(([text, los, klasse = '', icon = '']) => {
                const b = el('button', klasse);
                if (icon) b.append(TL()._icon(icon));
                b.append(el('span', '', text));
                b.type = 'button';
                b.setAttribute('role', 'menuitem');
                b.addEventListener('click', () => { this.menueZu(); los(); });
                m.append(b);
            });
            document.body.append(m);
            const r = event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : event.target.getBoundingClientRect();
            m.style.left = `${klemmen(r.x - 20, 8, window.innerWidth - m.offsetWidth - 8)}px`;
            m.style.top = `${klemmen(r.y - m.offsetHeight - 14, 8, window.innerHeight - m.offsetHeight - 8)}px`;
            m.addEventListener('keydown', ev => {
                const schritt = { ArrowDown: 1, ArrowUp: -1 }[ev.key], alle = [...m.querySelectorAll('button')];
                if (!schritt) return;
                ev.preventDefault();
                alle[(alle.indexOf(document.activeElement) + schritt + alle.length) % alle.length].focus();
            });
            m.querySelector('button')?.focus({ preventScroll: true });
        },

        menueZu() { this._menue?.remove(); this._menue = null; },

        _dockMenue(event) {
            const knopf = event.target.closest('.Xd-app');
            if (!knopf) return this._heimMenue(event);
            if (knopf.classList.contains('ist-mod')) return this.menueAuf(event, [['Öffnen', () => knopf.click()], ['Aus der Leiste nehmen', () => this.modInLeiste(knopf.dataset.windowId, false)], ['Mod Loader', () => window.openModLoader?.()]]);
            const id = knopf.dataset.windowId, wm = WM(), win = wm.windows[id], fest = TL().angeheftet().includes(id);
            this.menueAuf(event, [
                win ? [wm._activeId === id && !win.minimized ? 'Minimieren' : 'Nach vorn holen', () => window.Fensterleiste.activate(id)] : ['Öffnen', () => knopf.click()],
                win && [this.voll === id ? 'Wiederherstellen' : 'Maximieren', () => { if (win.minimized) wm.restoreWindow(id); wm.maximizeWindow(id); }],
                ...(win ? TL().flaechen.liste.filter(f => f.id !== TL().flaecheVon(id)).map(f => [T('Auf {1} schieben', TL().flaechenName(f.id)), () => TL().fensterVerschieben(id, f.id)]) : []),
                (fest || TL().anheftbar(id)) && [fest ? 'Von Leiste lösen' : 'An Leiste anheften', () => { TL().anheften(id, !fest); this.items.get(id)?.remove(); this.items.delete(id); this.zeichnen(); }],
                win && ['Schließen', () => wm.closeWindow(id), 'weg']
            ]);
        },

        _heimMenue(event) {
            this.menueAuf(event, [
                ['Hintergrund anpassen', () => this.blattAuf('hintergrund', this.teile.status), '', TL()._e('palette')],
                [this.werte().studio ? 'Startbildschirm zeigen' : 'Widgets aus Astrie Studio zeigen', () => this.setzen({ studio: !this.werte().studio }), '', TL()._t('studio')],
                this.werte().studio && ['Widgets bearbeiten', () => window.openStudio?.()],
                [this.werte().ordnen ? 'Fenster frei verschieben' : 'Fenster ordnen lassen', () => this.setzen({ ordnen: !this.werte().ordnen }), '', TL()._e('dashboard')],
                [this.werte().dunkel ? 'Hell' : 'Dunkel', () => this.setzen({ dunkel: !this.werte().dunkel }), '', TL()._e('monitor')],
                ['Einstellungen', () => window.placeholder_setting?.(), '', TL()._t('settings')],
                ['Sperren', () => window.Menue?._sperren?.(), '', TL()._t('person')]
            ]);
        },

        // ------------------------------------------------------------------ Blätter: Alle Apps, Schnelleinstellungen, Hintergrund

        blattUm(art) {
            if (this.blatt?.art === art) return this.blattZu();
            this.blattAuf(art, { apps: this.teile.menue, flaechen: this.teile.flaechen }[art] || this.teile.status);
        },

        blattAuf(art, anker) {
            this.blattZu(true);
            this.menueZu();
            TL().uebersichtZu();
            window.Fensterleiste?.hidePreview?.(true);
            const namen = { apps: 'Alle Apps', schnell: 'Schnelleinstellungen', hintergrund: 'Hintergrund anpassen', flaechen: 'Arbeitsflächen' };
            const node = el('section', `Xd Xd-blatt Xd-${art}`);
            node.setAttribute('role', 'dialog');
            node.setAttribute('aria-label', T(namen[art]));
            this.blatt = { art, node, anker };
            this._blattInhalt();
            document.body.append(node);
            anker?.setAttribute('aria-expanded', 'true');
            if (art === 'apps') { this.teile.menue.dataset.form = 'sonne'; node.querySelector('input')?.focus({ preventScroll: true }); }
            ton('menu-open');
        },

        blattZu(still = false, fokus = false) {
            if (!this.blatt) return;
            const { node, anker } = this.blatt;
            this.blatt = null;
            node.remove();
            anker?.setAttribute('aria-expanded', 'false');
            if (this.teile.menue) this.teile.menue.dataset.form = 'keks';
            if (fokus) anker?.focus({ preventScroll: true });
            if (!still) ton('menu-close');
        },

        _blattInhalt() {
            const { art, node } = this.blatt;
            node.replaceChildren(...({ apps: () => this._appsBlatt(), schnell: () => this._schnellBlatt(), hintergrund: () => this.hgBlatt?.() || [], flaechen: () => this._flaechenBlatt() })[art]());
        },

        /** Nach einer Änderung neu zeichnen und den Fokus behalten. Alle Apps bleibt, dort wird getippt. */
        _blattNeu() {
            if (!this.blatt || this.blatt.art === 'apps') return;
            const { node } = this.blatt, rolle = node.scrollTop, key = node.contains(document.activeElement) ? document.activeElement.dataset.key : null;
            this._blattInhalt();
            node.scrollTop = rolle;
            if (key) node.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
        },

        // Kleine Bildschirme und „Alle groß zeigen“ aus Taskleiste_flaechen.js; nach der Wahl geht das Blatt zu
        _flaechenBlatt() {
            const teile = TL()._schirme();
            teile.forEach(t => t.addEventListener('click', event => {
                if (event.target.closest('.Tl-schirm-karte, .Tl-eintrag')) this.blattZu(true);
            }));
            return teile;
        },

        /** Lieder und zuletzt geöffnete Dateien zur Suche, zusammen höchstens sechs. */
        _funde(text) {
            const q = text.trim().toLocaleLowerCase('de'), mp = window.Mediaplayer;
            if (q.length < 2) return [];
            const lieder = (mp?.tracks || []).map((t, i) => ({ t, i })).filter(({ t }) => `${t.title} ${t.artist}`.toLocaleLowerCase('de').includes(q)).slice(0, 4)
                .map(({ t, i }) => ({ icon: TL()._t('music_note_2'), name: t.title, unter: t.artist, los: () => mp.select(i, true) }));
            const dateien = (window.Menue.zuletzt?.() || []).filter(d => d.name.toLocaleLowerCase('de').includes(q)).slice(0, 6 - lieder.length)
                .map(d => ({ icon: TL()._e('description'), name: d.name, unter: T('Zuletzt geöffnet'), los: () => window.Menue._dateiOeffnen(d) }));
            return [...lieder, ...dateien];
        },

        _appsBlatt() {
            const alle = [...window.Menue.apps(), ...this._modApps()];
            let bereich = 'alle';
            const suche = el('label', 'Xd-suche');
            const feld = el('input');
            feld.type = 'search';
            feld.placeholder = T('Apps suchen');
            feld.setAttribute('aria-label', T('Apps suchen'));
            feld.autocomplete = 'off';
            feld.spellcheck = false;
            suche.append(TL()._icon(TL()._t('search')), feld);
            const filter = el('div', 'Xd-gruppe');
            filter.setAttribute('role', 'group');
            filter.setAttribute('aria-label', T('Bereich'));
            const raster = el('div', 'Xd-raster');
            const starten = app => { this.blattZu(true); Promise.resolve(app.los()).catch(error => console.error(`[Expressive] ${app.name} konnte nicht geöffnet werden:`, error)); };
            const zeigen = () => {
                const treffer = window.Menue._suchen(alle, feld.value).filter(app => bereich === 'alle' || app.art === bereich);
                raster.replaceChildren(...treffer.map(app => {
                    const i = alle.indexOf(app), k = this._knopf('Xd-kachel', '', '', () => starten(app));
                    k.title = app.info;
                    const form = this._form('', FORMEN[i % FORMEN.length], FUELLUNG[(i + Math.floor(i / 4)) % FUELLUNG.length], app.icon);
                    k.append(app.mod ? this._modBild(form, app) : form, el('span', '', app.name));
                    k.addEventListener('contextmenu', event => {
                        if (app.mod) { const aus = this.werte().modsAus.includes(app.id); return this.menueAuf(event, [['Öffnen', () => starten(app)], [aus ? 'In die Leiste legen' : 'Aus der Leiste nehmen', () => this.modInLeiste(app.id, aus)]]); }
                        const id = TL().FENSTER_ID[app.id] || app.id, fest = TL().angeheftet().includes(id);
                        this.menueAuf(event, [['Öffnen', () => starten(app)], [fest ? 'Von Leiste lösen' : 'An Leiste anheften', () => { TL().anheften(id, !fest); this.items.get(id)?.remove(); this.items.delete(id); this.zeichnen(); }]]);
                    });
                    return k;
                }));
                const funde = this._funde(feld.value);
                if (!treffer.length && !funde.length) raster.append(el('p', '', T('Nichts gefunden')));
                funde.forEach(f => {
                    const k = this._knopf('Xd-fund', '', f.icon, () => { this.blattZu(true); f.los(); });
                    const t = eigen(el('span'));
                    t.append(el('b', '', f.name), el('small', '', f.unter));
                    k.append(t);
                    raster.append(k);
                });
            };
            [['alle', 'Alle'], ['medien', 'Medien'], ['system', 'System'], ['mods', 'Mods']].forEach(([id, name]) => {
                const b = this._knopf('', '', '', () => {
                    bereich = id;
                    [...filter.children].forEach(x => x.setAttribute('aria-pressed', String(x === b)));
                    zeigen();
                });
                b.textContent = T(name);
                b.setAttribute('aria-pressed', String(id === bereich));
                filter.append(b);
            });
            feld.addEventListener('input', zeigen);
            feld.addEventListener('keydown', event => {
                if (event.key === 'Enter') { event.preventDefault(); raster.querySelector('button')?.click(); }
                if (event.key === 'ArrowDown') { event.preventDefault(); raster.querySelector('button')?.focus(); }
            });
            raster.addEventListener('keydown', event => {
                const alleK = [...raster.querySelectorAll('button')], i = alleK.indexOf(document.activeElement);
                const spalten = Math.max(1, alleK.filter(k => k.offsetTop === alleK[0].offsetTop).length);
                const schritt = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: spalten, ArrowUp: -spalten }[event.key];
                if (!schritt || i < 0) return;
                event.preventDefault();
                if (i + schritt < 0) feld.focus(); else alleK[Math.min(alleK.length - 1, i + schritt)].focus();
            });
            zeigen();
            return [suche, filter, raster];
        },

        _schalter(key, name, icon, an, unter, los) {
            const b = this._knopf('Xd-schalter', '', icon, los);
            b.dataset.key = key;
            b.setAttribute('aria-pressed', String(Boolean(an)));
            const t = el('span');
            t.append(el('b', '', T(name)), el('small', '', T(unter)));
            b.append(t);
            return b;
        },

        /** Dicker Regler; --v füllt ihn. */
        _regler(key, name, wert, min, max, setzen) {
            const r = el('input', 'Xd-regler');
            r.type = 'range';
            r.min = String(min);
            r.max = String(max);
            r.value = String(wert);
            r.dataset.key = key;
            r.setAttribute('aria-label', T(name));
            const fuellen = () => r.style.setProperty('--v', String((Number(r.value) - min) / (max - min)));
            r.addEventListener('input', () => { fuellen(); setzen(Number(r.value)); });
            fuellen();
            return r;
        },

        _farbwahl() {
            const w = this.werte(), g = el('div', 'Xd-farben');
            g.setAttribute('role', 'group');
            g.setAttribute('aria-label', T('Farbe'));
            Object.entries(this.FARBEN).forEach(([id, name]) => {
                const b = this._knopf('Xd-form', T(name), '', () => this.setzen({ farbe: id }));
                b.dataset.form = id === w.farbe ? 'keks' : 'kreis';
                b.dataset.key = `farbe-${id}`;
                b.dataset.farbe = id;
                if (this.TON[id]) b.style.setProperty('--probe', this.TON[id]);
                b.setAttribute('aria-pressed', String(id === w.farbe));
                g.append(b);
            });
            return g;
        },

        _schnellBlatt() {
            const w = this.werte(), bn = window.Benachrichtigungen, konto = window.Menue?._konto?.() || {};
            const kopf = el('header');
            const bild = el('img');
            bild.alt = '';
            bild.src = konto.bild || '';
            const name = eigen(el('h2', '', konto.name || 'Gast!'));
            kopf.append(bild, name);
            [['Nutzercenter', TL()._t('person'), () => window.placeholder_user?.()], ['Einstellungen', TL()._t('settings'), () => window.placeholder_setting?.()]].forEach(([label, icon, los]) => {
                const b = this._knopf('Xd-form', T(label), icon, () => { this.blattZu(true); los(); });
                b.dataset.form = 'klee';
                b.dataset.fl = 's3';
                kopf.append(b);
            });
            const still = Boolean(bn?.einstellungen?.().nichtStoeren), lyrics = Boolean(window.Lyrics?.an);
            const gitter = el('div', 'Xd-gitter');
            gitter.append(
                this._schalter('dunkel', 'Dunkel', TL()._e('monitor'), w.dunkel, w.dunkel ? 'An' : 'Aus', () => this.setzen({ dunkel: !w.dunkel })),
                this._schalter('ordnen', 'Ordnen', TL()._e('dashboard'), w.ordnen, w.ordnen ? 'Von selbst' : 'Frei', () => this.setzen({ ordnen: !w.ordnen })),
                this._schalter('still', 'Nicht stören', TL()._t('notifications'), still, still ? 'An' : 'Aus', () => { bn?.setEinstellung?.('nichtStoeren', !still); this._blattNeu(); }),
                this._schalter('lyrics', 'Lyrics', TL()._t('lyrics'), lyrics, lyrics ? 'Laufen mit' : 'Aus', () => { window.Lyrics?.setzen?.(!lyrics); this._blattNeu(); })
            );
            const laut = this._regler('laut', 'Gesamtlautstärke', TL()._laut(), 0, 100, v => { TL()._lautSetzen(v); this.teile.status.classList.toggle('ist-stumm', v === 0); });
            const hg = this._knopf('Xd-pille', '', TL()._e('palette'), () => this.blattAuf('hintergrund', this.teile.status));
            hg.append(el('span', '', T('Hintergrund anpassen')));
            const neues = el('div', 'Xd-neues');
            const liste = (bn?.verlauf || []).slice(0, 3);
            liste.forEach(eintrag => {
                const b = this._knopf('', '', '', () => { this.blattZu(true); bn.panelUmschalten(true); });
                b.append(el('b', '', eintrag.titel), el('small', '', bn._relativ?.(eintrag.zeit) || ''));
                neues.append(b);
            });
            if (!liste.length) neues.append(el('p', '', T('Keine Benachrichtigungen')));
            return [kopf, gitter, laut, this._farbwahl(), hg, neues];
        },

        // ------------------------------------------------------------------ Start

        _taste(event) {
            if (!this.aktiv) return;
            if (event.key === 'Escape') {
                if (this._menue) { event.stopPropagation(); return this.menueZu(); }
                if (this.blatt) { event.stopPropagation(); this.blattZu(false, true); }
                return;
            }
            if (!event.ctrlKey || event.metaKey || event.shiftKey || document.querySelector('.Gretter-ui:not(.fertig)')) return;
            if (!event.altKey) {
                if (event.code === 'Space') { event.preventDefault(); this.blattUm('apps'); }
                return;
            }
            const schritt = { ArrowDown: 1, ArrowUp: -1 }[event.key], ziffer = /^Digit([1-9])$/.exec(event.code)?.[1];
            if (schritt) { event.preventDefault(); this.fokusSchritt(schritt); }          // ←/→ wechselt die Arbeitsfläche (Taskleiste_flaechen.js)
            else if (ziffer && !event.repeat && !event.getModifierState?.('AltGraph') && !event.target.closest?.('input, textarea, [contenteditable="true"]')) {
                const knopf = this.teile.apps.children[ziffer - 1];
                if (knopf) { event.preventDefault(); knopf.click(); }
            }
        },

        init() {
            window.addEventListener('astrie-desktop-manager', event => this.anwenden(event.detail?.modus === 'expressive'));
            ['astrie-touch', 'astrie-tv-modus'].forEach(name => window.addEventListener(name, () => window.setTimeout(() => this.anwenden(), 0)));
            ['opened', 'closed', 'minimized', 'restored', 'focused', 'state-changed'].forEach(name => window.addEventListener(`astrie-window-${name}`, event => this._fensterEreignis(name, event.detail?.id)));
            window.addEventListener('astrie-arbeitsflaeche', () => { if (this.aktiv) { this.voll = null; this.blattZu(true); this._planen(); } });
            window.addEventListener('astrie-window-dropped', event => this._abgelegt(event.detail || {}));
            window.addEventListener('resize', () => { if (!this.aktiv) return; this.menueZu(); this._planen(); this.hgGroesse?.(); });
            window.addEventListener('astrie-account-changed', () => { if (!this.aktiv) return; this.blattZu(true); this._aussehen(); this.hgLaden?.(); this._heimZeichnen(); this._planen(); });
            ['astrie-mod-verknuepfungen', 'astrie-mods-changed'].forEach(name => window.addEventListener(name, () => { this.items.forEach((k, id) => { if (k.classList.contains('ist-mod')) { k.remove(); this.items.delete(id); } }); this.zeichnen(); }));
            ['astrie-titel', 'astrie-cover-art', 'astrie-musik', 'astrie-musikhelfer'].forEach(name => window.addEventListener(name, () => this._musikZeigen()));
            ['astrie-material-you', 'astrie-material-you-palette', 'astrie-background-changed'].forEach(name => window.addEventListener(name, () => { if (this.aktiv) window.setTimeout(() => this._aussehen(), 60); }));
            window.addEventListener('astrie-volume-change', () => { if (this.aktiv && this.blatt?.art === 'schnell' && document.activeElement?.dataset.key !== 'laut') this._blattNeu(); });
            document.addEventListener('astrie-benachrichtigung', () => { if (this.aktiv) { this._takt(); if (this.blatt?.art === 'schnell') this._blattNeu(); } });
            document.addEventListener('keydown', event => this._taste(event), true);
            document.addEventListener('pointerdown', event => {
                if (this._menue && !this._menue.contains(event.target)) this.menueZu();
                else if (this.blatt && !this._menue && !this.blatt.node.contains(event.target) && !event.target.closest?.('.Xd-unten, .Xd-kontext')) this.blattZu();          // die Leiste schaltet selbst um
            }, true);
            this.anwenden();
        }
    };

    window.Expressive = Expressive;
    // Nach allen anderen Skripten: braucht Taskleiste, Menü und Orbit
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Expressive.init(), { once: true });
    else window.setTimeout(() => Expressive.init(), 0);
})();
