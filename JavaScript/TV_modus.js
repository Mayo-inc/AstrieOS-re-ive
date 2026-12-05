/* TV-Modus – AstrieOS auf dem Fernseher, gesteuert mit dem Controller (Eingabe: JavaScript/Controller.js).
 *
 *  - „Controller verbunden“: Sobald ein Controller da ist (USB oder Bluetooth), zeigt eine Karte seinen Namen.
 *    Bei „TV-Modus: Automatisch“ startet danach der TV-Modus (A: sofort, B: abbrechen).
 *  - Startseite: große App-Kacheln, „Weiterspielen“ (laufende Musik, zuletzt geöffnete Dateien) und unten
 *    immer die Tastenhilfe mit den Symbolen des eigenen Controllers (A/B, ✕/○ …). Fenster öffnen sich darüber;
 *    B minimiert sie wieder und man ist zurück auf der Startseite.
 *  - Schnellmenü (≡ / Options / +): Jetzt läuft, Lautstärke, Schnellschalter, Leistung, TV-Modus beenden.
 *  - Lesbarkeit: Größe (125–200 %) und hoher Kontrast; im TV-Modus werden Einstellungen und Popups größer.
 * Einstellungen: Controller & TV (ui/Einstellungen.html). Aussehen: ui/Ui_css/TV_modus.css. */
const TVModus = {
    MODI: ['auto', 'an', 'aus'],
    NAMEN: { auto: 'Automatisch', an: 'An', aus: 'Aus' },
    VERBUNDEN_MS: 2600,

    aktiv: false,
    start: null,
    schnell: null,
    verbunden: null,

    // ------------------------------------------------------------------ Einstellungen

    _ns() { return window.Nutzerspeicher; },
    modus() {
        const wert = this._ns()?.getSetting?.('tvModus', 'auto');
        return this.MODI.includes(wert) ? wert : 'auto';
    },
    groesse() {
        const wert = Number(this._ns()?.getSetting?.('tvGroesse', 150));
        return Number.isFinite(wert) ? Math.max(125, Math.min(200, wert)) : 150;
    },
    kontrast() { return Boolean(this._ns()?.getSetting?.('tvKontrast', false)); },

    anwenden() {
        const root = document.documentElement;
        root.classList.toggle('tv-modus', this.aktiv);
        root.classList.toggle('tv-kontrast', this.kontrast());
        // 150 % = Grundgröße der TV-Oberfläche
        root.style.setProperty('--tv-faktor', String(this.groesse() / 150));
        this._einstellungZeigen();
        this._einstellungenLeiste();
    },

    /** Einstellungen im TV-Modus wie im Entwurf: unscharfer Hintergrund, Kopf mit Konto/Controller/Uhr,
     *  unten die Tastenhilfe mit dem Namen des Bereichs. Das große Layout selbst ist CSS (TV_modus.css). */
    _einstellungenLeiste() {
        const inhalt = document.querySelector('.Einstellungen-placeholder > .PLaceholder-content');
        if (!inhalt) return;
        inhalt.querySelectorAll(':scope > :is(.Os-tv-leiste, .Os-tv-kopf, .Os-tv-hg)').forEach(el => el.remove());
        window.clearInterval(this._einstUhrTimer);
        if (!this.aktiv) return;

        const hg = this._el('div', 'Tv-hg Os-tv-hg');
        hg.setAttribute('aria-hidden', 'true');

        const konto = window.Menue?._konto?.() || { name: 'Gast!', bild: '/Res/Bild/Logo/AddText_07-03-07.27.32.png' };
        const kopf = this._el('div', 'Tv-kopf Os-tv-kopf');
        const name = this._el('div', 'Tv-name');
        name.append(this._el('b', null, 'Einstellungen'), this._el('small', null, `${konto.name} · TV-Modus`));
        const rechts = this._el('div', 'Tv-kopf-rechts');
        const glocke = this._el('span', 'Tv-glocke');
        glocke.append(this._img('/Res/Bild/Icon/Topbar/notifications_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'));
        const ungelesen = window.Benachrichtigungen?.ungelesen?.() || 0;
        if (ungelesen) glocke.append(this._el('em', null, String(ungelesen)));
        const uhr = this._el('span', 'Tv-uhr', this._uhr());
        rechts.append(this._controllerChip(), glocke, uhr);
        kopf.append(this._img(konto.bild, 'Tv-pfp'), name, rechts);
        this._einstUhrTimer = window.setInterval(() => {
            if (!uhr.isConnected) return window.clearInterval(this._einstUhrTimer);
            uhr.textContent = this._uhr();
        }, 15000);

        // LB / RB als ein gemeinsames Symbol
        const leiste = this._hinweise([['A', 'Ändern'], ['B', 'Zurück']], this._einstellungenBereich());
        leiste.classList.add('Os-tv-leiste');
        const bereich = this._el('span', 'Tv-hinweis');
        const lbrb = this._taste('LB');
        lbrb.textContent = `${window.Controller?.symbol?.('LB') || 'LB'} / ${window.Controller?.symbol?.('RB') || 'RB'}`;
        bereich.append(lbrb, this._el('span', null, 'Bereich'));
        leiste.querySelector('.Tv-hinweis')?.before(bereich);

        inhalt.prepend(hg);
        inhalt.append(kopf, leiste);
    },

    /** Name des offenen Bereichs (links in der Tastenhilfe). */
    _einstellungenBereich() {
        const id = window.Orbit?.osSeiteAktiv;
        return window.Orbit?.osNavKnoepfe?.[id]?.querySelector('span')?.textContent || 'Einstellungen';
    },

    _einstellungZeigen() {
        const setzen = (id, text) => {
            const el = document.getElementById(id);
            if (el && el.textContent !== text) el.textContent = text;
        };
        setzen('Tv-modus', this.NAMEN[this.modus()]);
        setzen('Tv-kontrast', this.kontrast() ? 'an' : 'aus');
        setzen('Tv-groesse-wert', `${this.groesse()} %`);
        const regler = document.getElementById('Tv-groesse');
        if (regler && document.activeElement !== regler) regler.value = String(this.groesse());
        const namen = window.Controller?.namen?.() || [];
        setzen('Tv-controller', namen.length ? namen.join(', ') : 'keiner');
        // Beschriftung im alten <p> und im neuen Einstellungs-Layout (os-text) nachziehen
        const text = this.aktiv ? 'TV-Modus beenden' : 'TV-Modus jetzt starten';
        document.querySelectorAll('[data-tv-starten] > p, [data-tv-starten] os-text > b').forEach(el => { if (el.textContent !== text) el.textContent = text; });
        const knopf = document.querySelector('[data-tv-starten]');
        if (knopf?.dataset.osLabel && knopf.dataset.osLabel !== text) knopf.dataset.osLabel = text;
    },

    modusSetzen(modus) {
        if (!this.MODI.includes(modus)) return;
        this._ns()?.setSetting?.('tvModus', modus);
        if (modus === 'an' && !this.aktiv) this.starten();
        this.anwenden();
    },

    _einstellungBinden() {
        const zeile = id => document.getElementById(id)?.closest('.Placeholder-btn');
        const klick = (el, fn) => {
            if (!el || el.dataset.tvBinden) return;
            el.dataset.tvBinden = '1';
            if (el.tagName !== 'BUTTON') { el.setAttribute('role', 'button'); el.tabIndex = 0; }
            el.addEventListener('click', fn);
            el.addEventListener('keydown', event => {
                if (el.tagName !== 'BUTTON' && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); fn(); }
            });
        };
        klick(zeile('Tv-modus'), () => {
            const i = this.MODI.indexOf(this.modus());
            this.modusSetzen(this.MODI[(i + 1) % this.MODI.length]);
            this._ton('default-select');
        });
        klick(zeile('Tv-kontrast'), () => {
            this._ns()?.setSetting?.('tvKontrast', !this.kontrast());
            this.anwenden();
            this._ton('default-select');
        });
        klick(document.querySelector('[data-tv-starten]'), () => (this.aktiv ? this.beenden() : this.starten()));
        const regler = document.getElementById('Tv-groesse');
        if (regler && !regler.dataset.tvBinden) {
            regler.dataset.tvBinden = '1';
            regler.addEventListener('input', () => {
                this._ns()?.setSetting?.('tvGroesse', Number(regler.value));
                this.anwenden();
            });
        }
        this._einstellungZeigen();
    },

    // ------------------------------------------------------------------ An / aus

    starten({ leise = false } = {}) {
        if (this.aktiv) return this.startseiteZeigen();
        this.aktiv = true;
        this._letzterFokus = null;
        // Einstellungen als Orbit-Fenster? Im TV-Modus gibt es die große Ansicht stattdessen
        if (window.Orbit?.alsFenster?.('einstellungen')) window.Orbit.fensterSchliessen('einstellungen');
        this.anwenden();
        window.Menue?.schliessen?.(true);
        this.startseiteZeigen();
        if (!leise) this._ton('menu-open');
        window.dispatchEvent(new CustomEvent('astrie-tv-modus', { detail: { aktiv: true } }));
    },

    beenden() {
        if (!this.aktiv) return;
        this.aktiv = false;
        this.schnellmenueZu(true);
        this.start?.remove();
        this.start = null;
        this.anwenden();
        this._ton('menu-close');
        window.dispatchEvent(new CustomEvent('astrie-tv-modus', { detail: { aktiv: false } }));
    },

    // ------------------------------------------------------------------ Bausteine

    _el(tag, klasse, text) {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    },

    _img(src, klasse = '') {
        const img = this._el('img', klasse);
        img.src = src;
        img.alt = '';
        img.draggable = false;
        return img;
    },

    _ton(name) {
        try { window.Sound?.play?.(name); } catch { /* nur Beiwerk */ }
    },

    /** Tastensymbol im Stil des Controllers (A grün, ✕ blau …). */
    _taste(taste) {
        const art = window.Controller?.art?.() || 'xbox';
        const span = this._el('span', `Tv-taste Tv-taste-${art} Tv-t-${taste.toLowerCase()}`, window.Controller?.symbol?.(taste) || taste);
        span.setAttribute('aria-hidden', 'true');
        return span;
    },

    _hinweise(liste, links = '') {
        const leiste = this._el('div', 'Tv-hinweise');
        if (links) leiste.append(this._el('span', 'Tv-hinweise-links', links));
        liste.forEach(([taste, text]) => {
            const eintrag = this._el('span', 'Tv-hinweis');
            eintrag.append(this._taste(taste), this._el('span', null, text));
            leiste.append(eintrag);
        });
        return leiste;
    },

    _controllerChip() {
        const namen = window.Controller?.namen?.() || [];
        const chip = this._el('span', 'Tv-chip');
        chip.append(this._img('/Res/Bild/Icon/EInstellungen/sports_esports_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'), this._el('span', null, namen[0] || 'Kein Controller'));
        if (namen.length > 1) chip.append(this._el('small', null, `+${namen.length - 1}`));
        return chip;
    },

    _uhr() {
        return new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    },

    // ------------------------------------------------------------------ Startseite

    startseiteZeigen() {
        if (!this.aktiv) return this.starten();
        this.schnellmenueZu(true);
        window.Menue?.schliessen?.(true);
        // Offene Fenster gehen auf die Seite (Reihe „Geöffnet“) – die Startseite ist der „Desktop“ des TV-Modus
        const wm = window.WindowManager;
        Object.entries(wm?.windows || {}).forEach(([id, win]) => { if (!win.minimized) wm.minimizeWindow(id); });
        this._startBauen();
        requestAnimationFrame(() => window.Controller?.fokussieren?.(this.start?.querySelector('.Ct-start')));
    },

    _startBauen() {
        const alt = this.start;
        const root = this._el('div', 'Tv-start');
        root.setAttribute('role', 'region');
        root.setAttribute('aria-label', 'TV-Startseite');
        root.append(this._el('div', 'Tv-hg'));

        // Kopf: Konto, Tageswerte, Controller, Glocke, Uhr
        const konto = window.Menue?._konto?.() || { name: 'Gast!', bild: '/Res/Bild/Logo/AddText_07-03-07.27.32.png' };
        const s = window.Menue?._statistik?.();
        const kopf = this._el('div', 'Tv-kopf');
        const name = this._el('div', 'Tv-name');
        name.append(this._el('b', null, konto.name), this._el('small', null, s ? `${window.Menue._dauer(s.heute)} heute · ${s.erfolge} / ${s.erfolgeGesamt} Erfolge` : 'TV-Modus'));
        const rechts = this._el('div', 'Tv-kopf-rechts');
        const glocke = this._el('span', 'Tv-glocke');
        glocke.append(this._img('/Res/Bild/Icon/Topbar/notifications_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'));
        const ungelesen = window.Benachrichtigungen?.ungelesen?.() || 0;
        if (ungelesen) glocke.append(this._el('em', null, String(ungelesen)));
        this.startUhr = this._el('span', 'Tv-uhr', this._uhr());
        rechts.append(this._controllerChip(), glocke, this.startUhr);
        kopf.append(this._img(konto.bild, 'Tv-pfp'), name, rechts);

        // Apps
        const apps = (window.Menue?.apps?.() || []).filter(app => app.id !== 'debug');
        const appReihe = this._el('div', 'Tv-reihe Tv-apps');
        apps.forEach((app, i) => {
            const k = this._el('button', `Tv-kachel ${app.farbe}${i === 0 ? ' Ct-start' : ''}`);
            k.type = 'button';
            k.append(this._img(app.icon), this._el('span', null, app.name));
            k.title = app.info;
            k.addEventListener('click', () => this._appStarten(app));
            appReihe.append(k);
        });
        const desktop = this._el('button', 'Tv-kachel Tv-kachel-desktop');
        desktop.type = 'button';
        desktop.append(this._img('/Res/Bild/Icon/EInstellungen/desktop_windows_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'), this._el('span', null, 'Zum Desktop'));
        desktop.title = 'TV-Modus beenden';
        desktop.addEventListener('click', () => this.beenden());
        appReihe.append(desktop);

        // Weiterspielen: laufende Musik + zuletzt geöffnete Dateien
        const weiter = this._el('div', 'Tv-reihe Tv-weiter');
        const lied = window.Menue?._lied?.();
        if (lied) {
            const karte = this._karte(lied.titel, lied.kuenstler, lied.cover, 'Tv-karte-musik');
            karte.addEventListener('click', () => this._appStarten(apps.find(app => app.id === 'mediaplayer')));
            weiter.append(karte);
        }
        (window.Menue?.zuletzt?.() || []).slice(0, 6).forEach(item => {
            const karte = this._karte(item.name, `${window.Menue._typName(item.typ)} · ${window.Menue._wann(item.zeit)}`, '', `Tv-karte-${item.typ || 'datei'}`, window.Menue._dateiIcon(item.typ));
            karte.addEventListener('click', () => window.Menue._dateiOeffnen(item));
            weiter.append(karte);
        });

        const inhalt = this._el('div', 'Tv-inhalt');
        // „Geöffnet“: minimierte/offene Fenster – B legt sie hier ab, A holt sie zurück
        this.offenTitel = this._el('h2', 'Tv-titel', 'Geöffnet');
        this.offenReihe = this._el('div', 'Tv-reihe Tv-offen');
        inhalt.append(this._el('h2', 'Tv-titel', 'Apps'), appReihe, this.offenTitel, this.offenReihe);
        if (weiter.childElementCount) inhalt.append(this._el('h2', 'Tv-titel', 'Weiterspielen'), weiter);
        this._offenZeigen();
        root.append(kopf, inhalt, this._hinweise([['A', 'Öffnen'], ['START', 'Schnellmenü'], ['B', 'Zurück']], `TV-Modus · ${this.groesse()} %`));
        document.body.append(root);
        this.start = root;
        alt?.remove();
        requestAnimationFrame(() => root.classList.add('ist-offen'));
        window.clearInterval(this._uhrTimer);
        this._uhrTimer = window.setInterval(() => {
            if (!this.start) return window.clearInterval(this._uhrTimer);
            this.startUhr.textContent = this._uhr();
        }, 15000);
    },

    _offenZeigen() {
        if (!this.offenReihe) return;
        const wm = window.WindowManager;
        const fenster = Object.values(wm?.windows || {});
        this.offenTitel.hidden = !fenster.length;
        this.offenReihe.hidden = !fenster.length;
        const vorher = this.offenReihe.contains(this._letzterFokus) ? this._letzterFokus.dataset.fenster : null;
        this.offenReihe.replaceChildren(...fenster.map(win => {
            const karte = this._karte(win.title || win.id, win.minimized ? 'minimiert' : 'offen', '', 'Tv-karte-fenster', win.icon || '/Res/Bild/Icon/Window/file_generic.svg');
            karte.dataset.fenster = win.id;
            karte.addEventListener('click', () => {
                if (!wm.windows[win.id]) return this._offenZeigen();
                wm.windows[win.id].minimized ? wm.restoreWindow(win.id) : wm.focusWindow(win.id);
                window.setTimeout(() => window.Controller?.bewegen?.('runter'), 350);
            });
            return karte;
        }));
        // Fokus lag auf einer Fenster-Karte, die neu gebaut wurde → auf die neue Karte desselben Fensters
        if (vorher) this._letzterFokus = this.offenReihe.querySelector(`[data-fenster="${CSS.escape(vorher)}"]`) || this._letzterFokus;
    },

    _karte(titel, unter, bild, klasse, icon = '') {
        const karte = this._el('button', `Tv-karte ${klasse}`);
        karte.type = 'button';
        if (bild) karte.style.backgroundImage = `url("${String(bild).replace(/["\\\n\r]/g, '')}")`;
        if (icon) karte.append(this._img(icon, 'Tv-karte-icon'));
        const text = this._el('span', 'Tv-karte-text');
        text.append(this._el('b', null, titel), this._el('small', null, unter));
        karte.append(text);
        return karte;
    },

    _appStarten(app) {
        if (!app) return;
        try { app.los(); } catch (error) { console.error(`[TV-Modus] ${app.name} konnte nicht geöffnet werden:`, error); }
        // Fokus in das neue Fenster/Panel, sobald es da ist
        window.setTimeout(() => {
            const { el } = window.Controller?.ebene?.() || {};
            if (el && el !== this.start) window.Controller?.bewegen?.('runter');
        }, 600);
    },

    // ------------------------------------------------------------------ Schnellmenü

    schnellmenueUmschalten() {
        this.schnell ? this.schnellmenueZu() : this.schnellmenueAuf();
    },

    schnellmenueAuf() {
        if (this.schnell) return;
        const panel = this._el('div', 'Tv-schnell');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'Schnellmenü');
        const kopf = this._el('div', 'Tv-schnell-kopf');
        kopf.append(this._img('/Res/Bild/Icon/EInstellungen/sports_esports_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'), this._el('h2', null, 'Schnellmenü'), this._controllerChip());

        // Jetzt läuft
        const lied = window.Menue?._lied?.();
        const player = this._el('div', 'Tv-player');
        if (lied) {
            const cover = this._el('span', 'Tv-cover');
            if (lied.cover) cover.style.backgroundImage = `url("${String(lied.cover).replace(/["\\\n\r]/g, '')}")`;
            const text = this._el('div', 'Tv-player-text');
            const balken = this._el('div', 'Tv-fortschritt');
            const fuellung = this._el('i');
            fuellung.style.width = `${Math.round(lied.anteil * 100)}%`;
            balken.append(fuellung);
            text.append(this._el('b', null, lied.titel), this._el('small', null, lied.kuenstler), balken);
            const knopf = this._el('button', 'Tv-rund Ct-start', lied.pause ? '▶' : '❚❚');
            knopf.type = 'button';
            knopf.setAttribute('aria-label', lied.pause ? 'Abspielen' : 'Pause');
            knopf.addEventListener('click', () => {
                window.Mediaplayer?.togglePlayback?.();
                const jetzt = window.Menue?._lied?.();
                knopf.textContent = jetzt?.pause ? '▶' : '❚❚';
            });
            player.append(cover, text, knopf);
        } else {
            player.classList.add('ist-leer');
            player.append(this._el('span', null, 'Gerade läuft keine Musik'));
        }

        // Lautstärke
        const laut = this._el('label', 'Tv-laut');
        const lautWert = this._el('span', 'Tv-laut-wert');
        const regler = this._el('input');
        regler.type = 'range';
        regler.min = '0';
        regler.max = '100';
        regler.step = '1';
        regler.setAttribute('aria-label', 'Lautstärke');
        const jetzt = window.Nutzerspeicher?.audioSetting?.('musicVolume') ?? 60;
        regler.value = String(jetzt);
        lautWert.textContent = `${jetzt} %`;
        regler.addEventListener('input', () => {
            this._lautSetzen(Number(regler.value));
            lautWert.textContent = `${regler.value} %`;
        });
        laut.append(this._img('/Res/Bild/Icon/EInstellungen/volume_up_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'), regler, lautWert);
        if (!lied) regler.classList.add('Ct-start');

        // Schnellschalter
        const kacheln = this._el('div', 'Tv-schnell-kacheln');
        const schalter = (icon, text, an, umschalten) => {
            const b = this._el('button', 'Tv-schalter');
            b.type = 'button';
            b.append(this._img(icon), this._el('span', null, text));
            b.setAttribute('aria-pressed', String(an()));
            b.addEventListener('click', () => {
                umschalten();
                b.setAttribute('aria-pressed', String(an()));
                this._ton('default-select');
            });
            return b;
        };
        const bn = window.Benachrichtigungen;
        const ns = window.Nutzerspeicher;
        if (bn?.einstellungen) kacheln.append(schalter('/Res/Bild/Icon/Topbar/notifications_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', 'Nicht stören', () => bn.einstellungen().nichtStoeren, () => bn.setEinstellung('nichtStoeren', !bn.einstellungen().nichtStoeren)));
        if (ns?.setMaterialYouEnabled) kacheln.append(schalter('/Res/Bild/Icon/EInstellungen/palette_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', 'Material You', () => Boolean(ns.laden().materialYouEnabled), () => ns.setMaterialYouEnabled(!ns.laden().materialYouEnabled)));
        kacheln.append(schalter('/Res/Bild/Icon/EInstellungen/monitor_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', 'Hoher Kontrast', () => this.kontrast(), () => { ns?.setSetting?.('tvKontrast', !this.kontrast()); this.anwenden(); }));
        const visualizer = document.querySelector('[data-visualizer-toggle]');
        if (visualizer) kacheln.append(schalter('/Res/Bild/Icon/Topbar/music_note_2_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', 'Visualizer', () => visualizer.getAttribute('aria-pressed') === 'true' || /an/i.test(visualizer.textContent.split(':').pop()), () => visualizer.click()));

        // Leistung
        const leistung = this._el('div', 'Tv-leistung');
        const intervalle = window.RenderKern?.stats?.intervals || [];
        const mittel = intervalle.length ? intervalle.reduce((a, b) => a + b, 0) / intervalle.length : 0;
        const fps = mittel ? Math.round(1000 / mittel) : null;
        const stufe = window.RenderQualitaet ? (RenderQualitaet.LABELS[RenderQualitaet.level] || '') : '';
        [['FPS', fps ? String(fps) : '—'], ['Grafik', stufe || '—'], ['Meldungen', String(bn?.ungelesen?.() || 0)]].forEach(([k, v]) => {
            const span = this._el('span');
            span.append(this._el('small', null, k), this._el('b', null, v));
            leistung.append(span);
        });

        // Unten: Startseite / TV-Modus an/aus / Einstellungen
        const aktionen = this._el('div', 'Tv-schnell-aktionen');
        const aktion = (text, fn) => {
            const b = this._el('button', 'Tv-aktion', text);
            b.type = 'button';
            b.addEventListener('click', fn);
            return b;
        };
        if (this.aktiv) {
            aktionen.append(aktion('Startseite', () => this.startseiteZeigen()), aktion('TV-Modus beenden', () => this.beenden()));
        } else {
            aktionen.append(aktion('TV-Modus starten', () => { this.schnellmenueZu(true); this.starten(); }));
        }
        aktionen.append(aktion('Einstellungen', () => {
            this.schnellmenueZu(true);
            window.Orbit?._osSeite?.('tv', { leise: true });
            if (!document.querySelector('.Einstellungen-placeholder.Open')) window.placeholder_setting?.();
        }));

        panel.append(kopf, player, laut, kacheln, leistung, aktionen, this._hinweise([['A', 'Wählen'], ['B', 'Schließen']]));
        const hg = this._el('div', 'Tv-schnell-hg');
        hg.addEventListener('pointerdown', () => this.schnellmenueZu());
        const huelle = this._el('div', 'Tv-schnell-huelle');
        huelle.append(hg, panel);
        document.body.append(huelle);
        this.schnell = huelle;
        requestAnimationFrame(() => {
            huelle.classList.add('ist-offen');
            panel.classList.add('ist-offen');
            window.Controller?.fokussieren?.(panel.querySelector('.Ct-start') || panel.querySelector('button'));
        });
        this._ton('menu-open');
    },

    schnellmenueZu(still = false) {
        const huelle = this.schnell;
        if (!huelle) return;
        this.schnell = null;
        huelle.classList.remove('ist-offen');
        huelle.querySelector('.Tv-schnell')?.classList.remove('ist-offen');
        if (!still) this._ton('menu-close');
        window.setTimeout(() => huelle.remove(), 220);
    },

    _lautSetzen(wert) {
        const v = Math.max(0, Math.min(100, Math.round(wert)));
        this._ns()?.setSetting?.('musicVolume', v);
        window.Mediaplayer?.updateVolume?.();
        window.dispatchEvent(new CustomEvent('astrie-volume-change', { detail: { key: 'musicVolume', value: v } }));
        const regler = document.getElementById('Musik-volume-id');
        if (regler) {
            regler.value = String(v);
            const ausgabe = regler.parentElement?.querySelector('p span');
            if (ausgabe) ausgabe.textContent = `${v}%`;
        }
    },

    // ------------------------------------------------------------------ Controller verbunden

    _controllerEreignis(detail) {
        this._einstellungZeigen();
        if (detail.ereignis === 'getrennt') {
            window.Benachrichtigungen?.zeigen?.({ titel: 'Controller getrennt', text: detail.name, typ: 'info', quelle: 'Controller', ton: false, dauer: 3500 });
            return;
        }
        // Zuerst der Name – danach (Automatisch) der TV-Modus
        const startet = !this.aktiv && this.modus() === 'auto';
        this._verbundenZeigen(detail, startet);
    },

    _verbundenZeigen(info, startet) {
        this.verbundenZu(false, true);
        const karte = this._el('div', 'Tv-verbunden');
        karte.setAttribute('role', 'status');
        const box = this._el('div', 'Tv-verbunden-box');
        const icon = this._el('span', `Tv-verbunden-icon Tv-art-${info.art}`);
        icon.append(this._img('/Res/Bild/Icon/EInstellungen/sports_esports_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'));
        const unter = [info.hersteller, info.modell && info.modell !== info.name ? info.modell : ''].filter(Boolean).join(' · ');
        box.append(icon, this._el('small', 'Tv-verbunden-titel', 'Controller verbunden'), this._el('b', 'Tv-verbunden-name', info.name));
        if (unter) box.append(this._el('span', 'Tv-verbunden-unter', unter));
        if (startet) {
            const balken = this._el('div', 'Tv-verbunden-balken');
            balken.append(this._el('i'));
            balken.style.setProperty('--dauer', `${this.VERBUNDEN_MS}ms`);
            box.append(this._el('span', 'Tv-verbunden-unter', 'TV-Modus startet …'), balken, this._hinweise([['A', 'Jetzt starten'], ['B', 'Abbrechen']]));
        }
        karte.append(box);
        document.body.append(karte);
        this.verbunden = { karte, startet };
        requestAnimationFrame(() => karte.classList.add('ist-offen'));
        this._ton('notification-default');
        this._verbundenTimer = window.setTimeout(() => this.verbundenZu(false), startet ? this.VERBUNDEN_MS : 2200);
    },

    /** Karte schließen. abbrechen = TV-Modus nicht starten; still = ohne Start und ohne Ton (neue Karte kommt). */
    verbundenZu(abbrechen = false, still = false) {
        const v = this.verbunden;
        if (!v) return;
        this.verbunden = null;
        window.clearTimeout(this._verbundenTimer);
        v.karte.classList.remove('ist-offen');
        window.setTimeout(() => v.karte.remove(), 250);
        if (!still && v.startet && !abbrechen) this.starten();
    },

    // ------------------------------------------------------------------ Tasten (vor der normalen Steuerung)

    taste(name) {
        if (this.verbunden) {
            if (name === 'A') { this.verbundenZu(false); return true; }
            if (name === 'B') { this.verbundenZu(true); return true; }
            return true;
        }
        if (this.schnell && (name === 'START' || name === 'HOME')) { this.schnellmenueZu(); return true; }
        return false;
    },

    // ------------------------------------------------------------------ Start

    init() {
        this.anwenden();
        window.addEventListener('astrie-controller', event => {
            this._controllerEreignis(event.detail || {});
            this._einstellungenLeiste(); // Tastensymbole passend zum neuen Controller
        });
        document.addEventListener('astrie-einstellungen-seite', () => {
            const links = document.querySelector('.Os-tv-leiste > .Tv-hinweise-links');
            if (links) links.textContent = this._einstellungenBereich();
        });
        document.addEventListener('settings-template-ready', () => {
            this._einstellungBinden();
            window.setTimeout(() => this._einstellungenLeiste(), 0);
        });
        this._einstellungBinden();
        window.addEventListener('astrie-account-changed', () => this.anwenden());
        // „TV-Modus: An“ → gleich nach der Anmeldung
        window.addEventListener('astrie-session-started', () => { if (this.modus() === 'an') this.starten({ leise: true }); });
        // Alle Fenster zu/minimiert → zurück auf die Startseite fokussieren
        window.addEventListener('astrie-window-minimized', () => this._fokusZurueck());
        window.addEventListener('astrie-window-closed', () => window.setTimeout(() => this._fokusZurueck(), 200));
        window.addEventListener('astrie-window-opened', () => this._offenZeigen());
    },

    /** Merkt sich die zuletzt gewählte Kachel der Startseite (für die Rückkehr mit B). */
    fokusGeaendert(el) {
        if (this.start?.contains(el)) this._letzterFokus = el;
    },

    _fokusZurueck() {
        if (!this.aktiv || !this.start) return;
        this._offenZeigen();
        window.setTimeout(() => {
            const { el } = window.Controller?.ebene?.() || {};
            if (el === this.start && !this.start.contains(document.activeElement)) {
                const ziel = this._letzterFokus?.isConnected && this.start.contains(this._letzterFokus) ? this._letzterFokus : this.start.querySelector('.Ct-start');
                window.Controller?.fokussieren?.(ziel);
            }
        }, 250);
    }
};

window.TVModus = TVModus;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => TVModus.init(), { once: true });
else TVModus.init();
