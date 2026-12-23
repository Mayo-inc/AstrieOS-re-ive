/* Taskleiste des Re-ive!-Desktops in sechs Stilen – Einstellungen → Display → Desktop → „Taskleisten-Stil“:
 *  - insel       schwebende Glas-Leiste, der Player klappt nach oben aus (Standard)
 *  - expressive  Formen und große Uhr wie das Touch-Design „Expressive“
 *  - sticker     bunte Aufkleber am unteren Rand; je wichtiger die App gerade ist, desto weiter schaut sie heraus
 *  - schiene     senkrecht links; minimierte Fenster liegen daneben als Karten
 *  - leiste      volle Breite mit Fenstertiteln, Systemabschnitt und „Desktop zeigen“
 *  - klassisch   die alte Taskleiste aus index.html, dazu Topbar-Knöpfe und Fensterleiste oben wie früher
 * Die neuen Stile zeigen angeheftete Apps und offene Fenster zusammen, dazu Musik, Benachrichtigungen und Uhr.
 * Die Vorschau beim Drüberfahren und die Klicks auf Fenster kommen aus Fensterleiste.js.
 * Menüs, Kalender, Anheften, Animationen und Ausblenden: Taskleiste_extras.js. Arbeitsflächen: Taskleiste_flaechen.js.
 * Gebaut wird in .Taskbar-ui, damit Orbit, Touch, Studio und Saison weiter dieselbe Leiste finden.
 * Aussehen: ui/Ui_css/Taskleiste.css (html[data-taskleiste]). Titel landen nur über textContent im DOM. */
const Taskleiste = {
    EINSTELLUNG: 'taskleistenStil',
    STILE: ['insel', 'expressive', 'sticker', 'schiene', 'leiste', 'klassisch'],
    NAMEN: { insel: 'Insel', expressive: 'Expressive', sticker: 'Sticker', schiene: 'Schiene', leiste: 'Leiste', klassisch: 'Klassisch' },
    // Platz unten, den maximierte Fenster frei lassen
    UNTEN: { insel: 88, expressive: 104, sticker: 104, leiste: 76 },
    LINKS: 112,         // dasselbe links für die Schiene
    BILD: '/Res/Bild/Icon/Window/file_generic.svg',

    ui: null,
    alt: null,          // Inhalt der klassischen Taskleiste
    glockeAlt: null,
    teile: {},
    items: new Map(),   // Fenster-ID (oder „einstellungen“) → Knopf
    karten: null,
    gross: false,       // Insel: Player ausgeklappt · Leiste: Systemabschnitt offen
    _aktuell: '',
    _ruhend: null,      // von „Desktop zeigen“ minimierte Fenster
    _vorStumm: 0,
    _audio: null,
    _coverKey: '',
    _coverUrl: '',
    _coverVar: '',
    _waechter: null,
    _gezeichnet: false,

    // ------------------------------------------------------------------ Stil (Einstellung)

    stil() {
        const wert = window.Nutzerspeicher?.getSetting?.(this.EINSTELLUNG, 'insel');
        return this.STILE.includes(wert) ? wert : 'insel';
    },

    setzen(stil) {
        if (!this.STILE.includes(stil)) return;
        window.Nutzerspeicher?.setSetting?.(this.EINSTELLUNG, stil);
        this.anwenden();
    },

    weiter() {
        this.setzen(this.STILE[(this.STILE.indexOf(this.stil()) + 1) % this.STILE.length]);
    },

    _einstellungZeigen() {
        const span = document.getElementById('Taskleisten-stil');
        const name = this.NAMEN[this.stil()];
        if (span && span.textContent !== name) span.textContent = name;
    },

    _einstellungBinden() {
        const knopf = document.getElementById('Taskleisten-stil')?.closest('.Placeholder-btn');
        if (knopf && !knopf.dataset.taskleisteBinden) {
            knopf.dataset.taskleisteBinden = '1';
            knopf.setAttribute('role', 'button');
            knopf.tabIndex = 0;
            const weiter = () => { this.weiter(); this._ton('default-select'); };
            knopf.addEventListener('click', weiter);
            knopf.addEventListener('keydown', event => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                weiter();
            });
        }
        this._einstellungZeigen();
    },

    /** Einstellung übernehmen: baut nur neu, wenn der Stil wechselt. */
    anwenden() {
        this._einstellungZeigen();
        const stil = this.stil();
        if (!this.ui) return;
        if (stil === this._aktuell) {           // anderes Konto, gleicher Stil: Apps und Extras können anders sein
            this._extrasAnwenden();
            this.zeichnen();
            return;
        }
        this.popZu();
        window.Menue?.schliessen?.(true);
        window.Fensterleiste?.hidePreview?.(true);
        this._aktuell = stil;
        this.gross = false;
        this.items.clear();
        this.teile = {};
        this._gezeichnet = false;
        document.documentElement.dataset.taskleiste = stil;
        const klassisch = stil === 'klassisch';
        this.glockeAlt?.toggleAttribute('data-bn-glocke', klassisch);
        this.ui.classList.toggle('Tl', !klassisch);
        this.ui.classList.remove('ist-gross');
        if (klassisch) this.ui.replaceChildren(...this.alt);
        else this.ui.replaceChildren(...this[`_${stil}`]());
        this.karten.replaceChildren();
        window.Benachrichtigungen?._glockeAktualisieren?.();
        this.zeichnen();
        this._takt();
        this._lautZeigen();
        this._extrasAnwenden();
        this._flaechenAnwenden();
        if (!klassisch) this._kurz(this.ui, 'tritt-auf', 1200);
        window.Fensterleiste?.place?.();
        window.StudioSystem?.anwenden?.();
    },

    /** Gerade wirklich zu sehen? (Orbit, Expressive, Touch und Big Screen haben eigene Leisten.) */
    sichtbar() {
        const html = document.documentElement.classList;
        const body = document.body.classList;
        return this._aktuell !== 'klassisch' && !html.contains('touch') && !html.contains('tv-modus') && !body.contains('is-orbit') && !body.contains('is-expressive');
    },

    /** So viel Platz brauchen maximierte Fenster unten (fragt auch Touch.js). */
    platzUnten() { return this.sichtbar() && this.wahl('ablauf') === 'aus' ? this.UNTEN[this._aktuell] || 0 : 0; },

    // Maximierte Fenster lassen die Leiste frei. Orbit und Touch setzen reservedBottom selbst.
    _platz() {
        const wm = window.WindowManager;
        if (!wm) return;
        const fremd = document.body.classList.contains('is-orbit') || document.body.classList.contains('is-expressive') || document.documentElement.classList.contains('touch');
        const links = this.sichtbar() && this._aktuell === 'schiene' && this.wahl('ablauf') === 'aus' ? this.LINKS : 0;
        const unten = fremd ? wm.reservedBottom : this.platzUnten();
        if (wm.reservedLeft === links && wm.reservedBottom === unten) return;
        wm.reservedLeft = links;
        wm.reservedBottom = unten;
        // Fenster, die jetzt unter der Schiene lägen, rücken daneben
        if (links) Object.values(wm.windows).forEach(win => {
            if (win.state === 'normal' && win.pos.x < links) wm._setGeometry(win, { x: links + Math.max(0, win.pos.x) / 2, y: win.pos.y }, win.size);
        });
        wm._fitAllWindows?.();
    },

    // ------------------------------------------------------------------ Symbole

    _t: name => `/Res/Bild/Icon/Topbar/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`,
    _m: name => `/Res/Bild/Icon/Mediaplayer/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`,
    _e: name => `/Res/Bild/Icon/EInstellungen/${name}_24dp_FFFFFF_FILL1_wght${name === 'keyboard_arrow_down' ? 500 : 400}_GRAD0_opsz24.svg`,

    // ------------------------------------------------------------------ Bausteine

    _el(tag, klasse = '', text = null) {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    },

    _eigen(node) { node.setAttribute('translate', 'no'); return node; },

    /** Einfarbige Symbole als Maske (nehmen die Schriftfarbe an), bunte als Bild. */
    _icon(src) {
        const node = this._el('span', 'Tl-ic');
        node.setAttribute('aria-hidden', 'true');
        this._iconSetzen(node, src);
        return node;
    },

    _iconSetzen(node, src) {
        if (node.dataset.src === src) return;
        node.dataset.src = src;
        const maske = /^\/Res\/.*_FFFFFF_/.test(src);
        node.classList.toggle('maske', maske);
        if (maske) {
            node.replaceChildren();
            node.style.setProperty('--ic', `url("${encodeURI(src)}")`);
            return;
        }
        const img = this._el('img');
        img.alt = '';
        img.draggable = false;
        img.addEventListener('error', () => { img.src = this.BILD; }, { once: true });
        img.src = src;
        node.replaceChildren(img);
    },

    _knopf(klasse, label, icon, klick) {
        const b = this._el('button', `Tl-k ${klasse}`);
        b.type = 'button';
        this._label(b, label);
        if (icon) b.append(this._icon(icon));
        if (klick) b.addEventListener('click', klick);
        return b;
    },

    _label(knopf, label) {
        if (knopf.getAttribute('aria-label') === label) return;
        knopf.setAttribute('aria-label', label);          // daraus wird auch der Tooltip
    },

    _menue() {
        const b = this._knopf('Tl-menue', 'Menü', this._t('menu'), () => window.Menue?.umschalten());
        b.dataset.menueKnopf = '';
        b.setAttribute('aria-haspopup', 'dialog');
        b.setAttribute('aria-expanded', 'false');
        return b;
    },

    _apps(klasse = '') {
        const nav = this._el('div', `Tl-apps ${klasse}`);
        nav.setAttribute('role', 'toolbar');
        nav.setAttribute('aria-label', 'Apps und offene Fenster');
        // Viele Fenster: mit dem Mausrad seitlich blättern
        nav.addEventListener('wheel', event => {
            if (nav.scrollWidth <= nav.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
            event.preventDefault();
            nav.scrollLeft += event.deltaY;
        }, { passive: false });
        this.teile.apps = nav;
        // Fenstergröße, Uhr oder Liedtitel ändern den Platz
        this._waechter?.disconnect();
        this._waechter = new ResizeObserver(() => this._aktivZeigen());
        this._waechter.observe(nav);
        nav.addEventListener('transitionend', event => { if (event.propertyName === 'max-width') this._aktivZeigen(); });      // Name der aktiven App ist ausgeklappt
        this._ziehenBinden(nav);
        return nav;
    },

    _glocke(klasse = '') {
        const b = this._knopf(`Tl-glocke ${klasse}`, 'Benachrichtigungen', this._t('notifications'), () => window.placeholder_notifield?.());
        b.dataset.bnGlocke = '';
        b.dataset.bnTasten = '1';       // ein echter Knopf kann Enter und Leertaste schon
        return b;
    },

    _uhr(mitDatum = false) {
        const uhr = this._knopf('Tl-uhr', 'Kalender', '', () => (this.pop && this._popAnker === uhr ? this.popZu() : this._kalender(uhr)));
        uhr.setAttribute('aria-haspopup', 'dialog');
        uhr.setAttribute('aria-expanded', 'false');
        this.teile.zeit = this._eigen(this._el('b'));
        uhr.append(this.teile.zeit);
        if (mitDatum) uhr.append(this.teile.datum = this._eigen(this._el('small')));
        this.teile.datumArt = mitDatum;
        return uhr;
    },

    _trenn() { return this._el('i', 'Tl-trenn'); },

    _balken() {
        const eq = this._el('span', 'Tl-eq');
        eq.setAttribute('aria-hidden', 'true');
        eq.append(this._el('i'), this._el('i'), this._el('i'), this._el('i'));
        return eq;
    },

    _play(klasse = '') {
        const b = this._knopf(`Tl-play ${klasse}`, 'Abspielen', this._m('play_arrow'), () => this._abspielen());
        (this.teile.play ||= []).push(b);
        return b;
    },

    _weiter(richtung) {
        return this._knopf('', richtung > 0 ? 'Nächstes Lied' : 'Voriges Lied', this._m(richtung > 0 ? 'skip_next' : 'skip_previous'), () => {
            const lied = this._lied();
            if (!lied) return this._musikOeffnen();
            if (lied.fern) window.MusikHelfer.steuern(richtung > 0 ? 'next' : 'previous'); else window.Mediaplayer.step(richtung);
        });
    },

    _titel(klasse = 'Tl-lied') {
        const t = this._el('span', klasse);
        const name = this._eigen(this._el('b')), wer = this._eigen(this._el('small'));
        t.append(name, wer);
        (this.teile.titel ||= []).push({ name, wer });
        return t;
    },

    _cover() {
        const c = this._icon(this._t('music_note_2'));
        c.classList.add('Tl-cover');
        (this.teile.cover ||= []).push(c);
        return c;
    },

    _ton_knopf() {
        const b = this._knopf('Tl-ton', 'Stumm schalten', this._e('volume_up'), () => this._stumm());
        (this.teile.ton ||= []).push(b);
        return b;
    },

    // ------------------------------------------------------------------ Die Stile

    _insel() {
        const panel = this._el('div', 'Tl-panel Taskbar-content');
        const player = this._el('div', 'Tl-player');
        const spur = this._el('span', 'Tl-spur');
        spur.append(this._el('i'));
        this.teile.ab = this._eigen(this._el('small'));
        this.teile.bis = this._eigen(this._el('small'));
        player.append(this._cover(), this._titel(), this.teile.ab, spur, this.teile.bis, this._weiter(-1), this._play('voll'), this._weiter(1));
        const chip = this._knopf('Tl-chip', 'Player ein- oder ausklappen', '', () => (this._lied() ? this._grossSetzen(!this.gross) : this._musikOeffnen()));
        chip.setAttribute('aria-expanded', 'false');
        this.teile.schalter = chip;
        chip.append(this._cover(), this._balken(), this._titel('Tl-chip-titel'));
        const reihe = this._el('div', 'Tl-reihe');
        reihe.append(this._menue(), this._flaechenKnopf(), this._trenn(), this._apps(), this._trenn(), chip, this._glocke(), this._uhr());
        panel.append(player, reihe);
        return [panel];
    },

    _expressive() {
        const links = this._el('div', 'Tl-seite'), rechts = this._el('div', 'Tl-seite rechts');
        links.append(this._menue(), this._flaechenKnopf(), this._uhr('lang'));
        const musik = this._el('div', 'Tl-musik');
        const text = this._titel();
        const welle = this._el('span', 'Tl-welle');
        welle.append(this._el('i'));
        text.lastChild.replaceWith(welle);
        musik.append(this._play('voll'), text);
        rechts.append(musik, this._glocke());
        return [links, this._apps('Taskbar-content'), rechts];
    },

    _sticker() {
        const rechts = this._el('div', 'Tl-seite');
        const musik = this._play('Tl-band');
        musik.append(this._cover(), this._titel('Tl-chip-titel'), this._balken());
        const zettel = this._uhr('kurz');
        zettel.classList.add('Tl-zettel');
        rechts.append(musik, zettel, this._glocke());
        const menue = this._menue();
        menue.append(this._el('span', '', 'Menü'));
        return [menue, this._flaechenKnopf(), this._apps(), rechts];
    },

    _schiene() {
        const panel = this._el('div', 'Tl-panel Taskbar-content');
        const konto = this._knopf('Tl-konto', 'Nutzercenter', '', () => window.placeholder_user?.());
        const bild = this._el('img');
        bild.alt = '';
        konto.append(bild);
        this.teile.bild = bild;
        this._kontoBild();
        const musik = this._play('Tl-ring');
        musik.append(this._el('i'));
        panel.append(konto, this._menue(), this._flaechenKnopf(), this._trenn(), this._apps(), this._trenn(), musik, this._glocke(), this._uhr());
        return [panel];
    },

    _leiste() {
        const panel = this._el('div', 'Tl-panel Taskbar-content');
        const pfeil = this._knopf('Tl-pfeil', 'Systemabschnitt öffnen oder schließen', this._e('keyboard_arrow_down'), () => this._grossSetzen(!this.gross));
        pfeil.setAttribute('aria-expanded', 'false');
        this.teile.schalter = pfeil;
        const desktop = this._knopf('Tl-desktop', 'Desktop zeigen', '', () => this.desktopZeigen());
        panel.append(this._menue(), this._flaechenKnopf(), this._apps(), this._play(), this._ton_knopf(), this._glocke(), pfeil, this._uhr('zahl'), desktop);

        const fach = this._el('section', 'Tl-fach');
        fach.setAttribute('aria-label', 'Status und Dienste');
        const musik = this._el('div', 'Tl-fach-zeile');
        musik.append(this._cover(), this._titel(), this._play(), this._weiter(1));
        const ton = this._el('div', 'Tl-fach-ton');
        const regler = this._el('input');
        regler.type = 'range';
        regler.min = '0';
        regler.max = '100';
        regler.setAttribute('aria-label', 'Gesamtlautstärke');
        regler.addEventListener('input', () => this._lautSetzen(Number(regler.value)));
        this.teile.regler = regler;
        this.teile.lautWert = this._eigen(this._el('output'));
        ton.append(this._ton_knopf(), regler, this.teile.lautWert);
        this.teile.neues = this._el('div', 'Tl-neues');
        fach.append(this._el('h2', '', 'Status und Dienste'), musik, ton, this.teile.neues);
        return [fach, panel];
    },

    _grossSetzen(an) {
        if (this.gross === an) return;
        this.gross = an;
        this.ui.classList.toggle('ist-gross', an);
        this.teile.schalter?.setAttribute('aria-expanded', String(an));
        if (an) this._neuesZeigen();
        this._musikZeigen();
        this._ton(an ? 'menu-open' : 'menu-close');
    },

    // Die zwei neuesten Benachrichtigungen im Systemabschnitt
    _neuesZeigen() {
        if (!this.teile.neues) return;
        const liste = (window.Benachrichtigungen?.verlauf || []).slice(0, 2);
        this.teile.neues.replaceChildren(...liste.map(eintrag => {
            const b = this._knopf('Tl-fach-zeile', eintrag.titel, this._t('notifications'), () => {
                this._grossSetzen(false);
                window.Benachrichtigungen.panelUmschalten(true);
            });
            b.append(this._el('span', '', eintrag.titel));
            return b;
        }));
        if (!liste.length) this.teile.neues.append(this._el('p', '', 'Keine Benachrichtigungen'));
    },

    // ------------------------------------------------------------------ Apps und Fenster

    /** Knopf eines Fensters – daran hängt Fensterleiste.js die Vorschau auf. */
    knopfFuer(id) {
        return this.sichtbar() ? this.items.get(id) || null : null;
    },

    /** Wohin die Vorschau aufgeht: über der Leiste, bei der Schiene rechts daneben. */
    vorschauOrt() {
        return this.sichtbar() ? (this._aktuell === 'schiene' ? 'rechts' : 'oben') : 'unten';
    },

    zeichnen() {
        const nav = this.teile.apps;
        if (!nav) return;
        const wm = window.WindowManager;
        const fenster = wm?.windows || {};
        const fest = this.fest();
        const liste = [...fest, ...Object.values(fenster).filter(win => !fest.some(app => app.id === win.id)).map(win => ({ id: win.id, name: win.title, icon: win.icon || this.BILD, lose: true }))];
        this.items.forEach((knopf, id) => {
            if (liste.some(app => app.id === id)) return;
            this.items.delete(id);
            knopf.remove();
        });
        let neu = false;
        liste.forEach((app, i) => {
            const win = fenster[app.id];
            let knopf = this.items.get(app.id);
            if (!knopf) {
                knopf = this._appKnopf(app, i);
                this.items.set(app.id, knopf);
                if (this.bewegt() && nav.childElementCount && this._gezeichnet) knopf.classList.add('kommt');
                nav.append(knopf);
            }
            if (!this._zug && nav.children[i] !== knopf) nav.insertBefore(knopf, nav.children[i] || null);
            if (win) knopf.classList.remove('startet');
            const aktiv = app.id === 'einstellungen' ? Boolean(document.querySelector('.Einstellungen-placeholder.Open')) : Boolean(win) && wm._activeId === app.id && !win.minimized;
            const offen = Boolean(win) || aktiv;
            const fern = Boolean(win) && !this.istHier(app.id);
            const name = app.lose ? win.title : app.name;
            const text = knopf.querySelector('.Tl-name');
            if (text.textContent !== name) text.textContent = name;
            if (app.lose) this._iconSetzen(knopf.querySelector('.Tl-ic'), app.icon);
            this._label(knopf, `${name}${fern ? ` (${this.flaechenName(this.flaecheVon(app.id))})` : win?.minimized ? ' (minimiert)' : aktiv ? ' (aktiv)' : offen ? ' (offen)' : ''}`);
            const vorher = knopf.classList.contains('ist-aktiv');
            knopf.classList.toggle('ist-offen', offen);
            knopf.classList.toggle('ist-aktiv', aktiv);
            knopf.classList.toggle('ist-mini', Boolean(win?.minimized) && !fern);
            knopf.classList.toggle('ist-fern', fern);
            knopf.setAttribute('aria-pressed', String(aktiv));
            neu ||= aktiv && !vorher;
        });
        this._gezeichnet = true;
        this._aktivZeigen(neu);
        this._kartenZeichnen(fenster);
    },

    // Passen nicht alle Knöpfe hin, bleibt der aktive im Bild
    _aktivZeigen(rollen = true) {
        const nav = this.teile.apps;
        if (!nav || this._zug) return;
        const voll = nav.scrollWidth > nav.clientWidth + 1 || nav.scrollHeight > nav.clientHeight + 8;
        nav.classList.toggle('voll', voll);          // sonst darf die Lupe über den Rand schauen
        const k = voll && rollen && nav.querySelector('.ist-aktiv');
        if (!k) return;
        // offset* statt scrollIntoView: Das misst mitten in der Animation noch den verkleinerten Knopf
        const rand = 10;
        nav.scrollLeft = Math.max(k.offsetLeft + k.offsetWidth + rand - nav.clientWidth, Math.min(nav.scrollLeft, k.offsetLeft - rand));
        nav.scrollTop = Math.max(k.offsetTop + k.offsetHeight + rand - nav.clientHeight, Math.min(nav.scrollTop, k.offsetTop - rand));
    },

    _appKnopf(app, i) {
        const knopf = this._knopf('Tl-app', app.name, app.icon, () => {
            this._ruhend = null;
            if (window.WindowManager?.windows[app.id]) window.Fensterleiste?.activate(app.id);
            else this.starten(app, knopf);
        });
        knopf.dataset.windowId = app.id;
        knopf.style.setProperty('--nr', i % 6);
        knopf.append(this._el('span', 'Tl-name', app.name));
        window.Fensterleiste?.verdrahten?.(knopf, app.id);
        return knopf;
    },

    // Schiene: minimierte Fenster als Karten daneben (unter den Fenstern, damit sie nichts verdecken)
    _kartenZeichnen(fenster) {
        const liste = this._aktuell === 'schiene' ? Object.values(fenster).filter(win => win.minimized && this.istHier(win.id)) : [];
        if (!liste.length && !this.karten.childElementCount) return;
        this.karten.replaceChildren(...liste.slice(0, 5).map(win => {
            const karte = this._knopf('Tl-karte', `${win.title} wiederherstellen`, win.icon || this.BILD, () => window.WindowManager.restoreWindow(win.id));
            karte.append(this._el('span', '', win.title));
            return karte;
        }));
    },

    /** Alle Fenster dieser Fläche weg, beim zweiten Mal kommen sie zurück. */
    desktopZeigen() {
        const wm = window.WindowManager;
        if (!wm) return;
        const offen = Object.values(wm.windows).filter(win => !win.minimized && this.istHier(win.id)).sort((a, b) => Number(a.outline.style.zIndex) - Number(b.outline.style.zIndex)).map(win => win.id);
        if (offen.length) {
            offen.slice().reverse().forEach(id => wm.minimizeWindow(id));
            this._ruhend = [...(this._ruhend || []).filter(id => !this.istHier(id)), ...offen];
        } else {
            const hier = (this._ruhend || []).filter(id => wm.windows[id] && this.istHier(id));
            hier.forEach(id => wm.restoreWindow(id));
            this._ruhend = (this._ruhend || []).filter(id => !hier.includes(id));
        }
    },

    // ------------------------------------------------------------------ Musik

    /** Spielt ein anderes Programm (Musik_helfer.js), gehören Anzeige und Tasten ihm. */
    _lied() { return window.MusikHelfer?.alsLied() || window.Menue?._lied?.() || null; },
    _musikOeffnen() { return window.openMusikplayerPanel?.(); },

    _abspielen() {
        const lied = this._lied();
        if (!lied) return this._musikOeffnen();
        if (lied.fern) window.MusikHelfer.umschalten(); else window.Mediaplayer.togglePlayback();
        window.setTimeout(() => this._musikZeigen(), 60);
    },

    _musikZeigen() {
        if (!this.ui || this._aktuell === 'klassisch') return;
        const audio = window.Mediaplayer?.audio;
        if (audio && audio !== this._audio) {
            this._audio = audio;
            ['play', 'pause', 'ended'].forEach(art => audio.addEventListener(art, () => this._musikZeigen()));
        }
        const lied = this._lied();
        const laeuft = Boolean(lied && !lied.pause);
        const setzen = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
        this.ui.classList.toggle('mit-lied', Boolean(lied));
        this.ui.classList.toggle('spielt', laeuft);
        if (!lied && this.gross && this._aktuell === 'insel') this._grossSetzen(false);
        this.teile.titel?.forEach(({ name, wer }) => {
            this._liedWechsel(name, lied?.titel);
            setzen(name, lied ? lied.titel : window.Sprache?.t?.('Musik') || 'Musik');
            setzen(wer, lied ? lied.kuenstler : '');
        });
        this.teile.play?.forEach(b => {
            this._label(b, laeuft ? 'Pause' : 'Abspielen');
            const ic = b.querySelector('.Tl-ic'), src = this._m(laeuft ? 'pause' : 'play_arrow');
            if (ic.dataset.src !== src) this._kurz(b, 'wechselt', 450);
            this._iconSetzen(ic, src);
        });
        this._coverLaden(lied);
        this._coverZeigen();
        const p = String(Math.round((lied?.anteil || 0) * 1000) / 10);
        if (p !== this._p) this.ui.style.setProperty('--tl-p', this._p = p);
        if (this.teile.ab && this.gross) {
            const zeit = s => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');
            setzen(this.teile.ab, zeit(lied?.fern ? lied.zeit : audio?.currentTime));
            setzen(this.teile.bis, zeit(lied?.fern ? lied.dauer : audio?.duration));
        }
    },

    /** Adresse eines Covers, das sich wirklich anzeigen lässt: erst die kleine Fassung, sonst das Original. Auch für Expressive. */
    async coverHolen(track, gross) {
        for (const holen of [() => window.MusikExtras?.bild?.(track), () => gross]) {
            try {
                const adresse = await holen();
                if (!adresse) continue;
                const probe = new Image();
                probe.src = adresse;
                await probe.decode();
                return adresse;
            } catch { /* nächste Quelle */ }
        }
        return '';
    },

    /** Kleines Cover des Lieds holen (Musik_extras.js rechnet es einmal aus). Kaputte Bilder zählen wie keins. */
    async _coverLaden(lied) {
        const mp = window.Mediaplayer;
        const track = lied && mp?.tracks?.[mp.currentIndex];
        const gross = lied?.cover || '';
        const key = lied?.fern ? `fern|${gross}` : track ? `${track.id}|${gross}` : '';
        if (key === this._coverKey) return;
        this._coverKey = key;
        const url = lied?.fern ? (await window.MusikHelfer.cover(lied.fern))?.url || '' : track && gross ? await this.coverHolen(track, gross) : '';
        if (key !== this._coverKey) return;         // inzwischen läuft ein anderes Lied
        this._coverUrl = url;
        this._coverZeigen();
    },

    _coverZeigen() {
        const url = this._coverUrl;
        this.ui.classList.toggle('mit-cover', Boolean(url));
        if (this._coverVar !== url) {
            this._coverVar = url;
            if (url) this.ui.style.setProperty('--tl-cover', `url("${url}")`);
            else this.ui.style.removeProperty('--tl-cover');
        }
        this.teile.cover?.forEach(c => {
            const src = url || this._t('music_note_2');
            if (c.dataset.src === src) return;
            this._iconSetzen(c, src);
            if (this.bewegt() && c.offsetWidth) c.animate([{ opacity: 0, scale: .7 }, { opacity: 1, scale: 1 }], { duration: 320, easing: 'cubic-bezier(.3, 1.3, .4, 1)' });
        });
    },

    // ------------------------------------------------------------------ Lautstärke (dieselbe wie Einstellungen → Audio)

    _laut() { return Math.round(window.Nutzerspeicher?.audioSetting?.('musicVolume') ?? 60); },

    _lautSetzen(wert) {
        const v = Math.max(0, Math.min(100, Math.round(wert)));
        window.Nutzerspeicher?.setSetting?.('musicVolume', v);
        window.Mediaplayer?.updateVolume?.();
        window.dispatchEvent(new CustomEvent('astrie-volume-change', { detail: { key: 'musicVolume', value: v } }));
        // Regler in den Einstellungen mitziehen
        const regler = document.getElementById('Musik-volume-id');
        if (regler) {
            regler.value = String(v);
            const ausgabe = regler.parentElement?.querySelector('p span');
            if (ausgabe) ausgabe.textContent = `${v}%`;
        }
        this._lautZeigen();
    },

    _stumm() {
        const jetzt = this._laut();
        if (jetzt > 0) this._vorStumm = jetzt;
        this._lautSetzen(jetzt > 0 ? 0 : this._vorStumm || 60);
    },

    _lautZeigen() {
        if (!this.teile.ton) return;
        const v = this._laut();
        this.teile.ton.forEach(b => {
            b.classList.toggle('ist-stumm', v === 0);
            this._label(b, v === 0 ? 'Ton wieder an' : 'Stumm schalten');
        });
        if (this.teile.regler) this.teile.regler.value = String(v);
        if (this.teile.lautWert) this.teile.lautWert.textContent = `${v}%`;
    },

    // ------------------------------------------------------------------ Uhr, Konto

    _takt() {
        if (!this.teile.zeit) return;
        const jetzt = new Date();
        const locale = window.Sprache?.locale || 'de-DE';
        const setzen = (node, text) => { if (node.textContent !== text) node.textContent = text; };
        this._zeitSetzen(this.teile.zeit, jetzt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }));
        if (this.teile.datum) {
            const art = { lang: { weekday: 'short', day: 'numeric', month: 'long' }, kurz: { weekday: 'short', day: 'numeric', month: 'short' }, zahl: { day: '2-digit', month: '2-digit', year: 'numeric' } }[this.teile.datumArt];
            setzen(this.teile.datum, jetzt.toLocaleDateString(locale, art));
        }
        this._musikZeigen();
    },

    _kontoBild() {
        const quelle = document.getElementById('userpfp');
        if (quelle && this.teile.bild && this.teile.bild.src !== quelle.src) this.teile.bild.src = quelle.src;
    },

    _ton(name) {
        try { window.Sound?.play?.(name); } catch { /* nur Beiwerk */ }
    },

    // ------------------------------------------------------------------ Start

    init() {
        this.ui = document.querySelector('.Taskbar-ui');
        if (!this.ui) return;
        this.alt = [...this.ui.children];
        this.glockeAlt = document.querySelector('.Topbar-ui [data-bn-glocke]');
        this.karten = this._el('div', 'Tl-karten');
        this.ui.after(this.karten);
        this._flaechenInit();
        this._extrasInit();
        this.anwenden();
        this._einstellungBinden();

        ['opened', 'closed', 'minimized', 'restored', 'focused'].forEach(name => window.addEventListener(`astrie-window-${name}`, () => this.zeichnen()));
        ['astrie-desktop-manager', 'astrie-touch', 'astrie-tv-modus'].forEach(name => window.addEventListener(name, () => window.setTimeout(() => this._platz(), 0)));
        ['astrie-account-changed', 'astrie-session-started'].forEach(name => window.addEventListener(name, () => { this.anwenden(); this._lautZeigen(); }));
        ['astrie-titel', 'astrie-cover-art', 'astrie-musik', 'astrie-musikhelfer'].forEach(name => window.addEventListener(name, () => this._musikZeigen()));
        window.addEventListener('astrie-volume-change', () => this._lautZeigen());
        document.addEventListener('astrie-benachrichtigung', () => { if (this.gross) this._neuesZeigen(); });
        document.addEventListener('settings-template-ready', () => {
            this._einstellungBinden();
            // Die Einstellungen öffnen sich nur über eine Klasse
            const einstellungen = document.querySelector('.Einstellungen-placeholder');
            let offen = false;
            if (einstellungen) new MutationObserver(() => {
                const jetzt = einstellungen.classList.contains('Open');
                if (jetzt !== offen) { offen = jetzt; this.zeichnen(); }
            }).observe(einstellungen, { attributes: true, attributeFilter: ['class'] });
        });
        const bild = document.getElementById('userpfp');
        if (bild) new MutationObserver(() => this._kontoBild()).observe(bild, { attributes: true, attributeFilter: ['src'] });
        // Systemabschnitt der Leiste: Klick daneben oder Escape schließt
        document.addEventListener('pointerdown', event => {
            if (this.gross && this._aktuell === 'leiste' && !event.target.closest?.('.Tl-fach, .Tl-pfeil')) this._grossSetzen(false);
        }, true);
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && this.gross && this.sichtbar()) this._grossSetzen(false);
        });
        window.setInterval(() => { if (!document.hidden && this.sichtbar()) this._takt(); }, 1000);
    }
};

window.Taskleiste = Taskleiste;
// Nach Menue.init: Das verdrahtet zuerst den Menü-Knopf der klassischen Leiste.
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Taskleiste.init(), { once: true });
else Taskleiste.init();
