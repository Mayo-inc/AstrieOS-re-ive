/* Arbeitsflächen der neuen Taskleisten-Stile und von Expressive (nicht bei „Klassisch“, Orbit hat Sternbilder, Zenit eigene Flächen).
 *  - Ein Knopf mit der Nummer der Fläche; ein Klick klappt kleine Bildschirme auf, das Mausrad wechselt direkt.
 *  - „Alle groß zeigen“: Übersicht zum Verschieben (Fenster ziehen), Umbenennen, Anlegen und Entfernen.
 *  - Strg + Alt + ←/→ wechselt, der Rechtsklick auf eine offene App verschiebt sie.
 * Jedes Fenster gehört zu genau einer Fläche (nur im Speicher, wie die Fenster selbst). Gespeichert werden Namen und
 * die aktive Fläche: „taskleisteFlaechen“ = { liste: [{ id, name }], aktiv }.
 * Fenster anderer Flächen tragen .tl-weg; WindowManager.focusFilter hält sie vom Fokus fern. */
Object.assign(Taskleiste, {
    MAX_FLAECHEN: 4,
    flaechen: null,             // { liste, aktiv }
    _wo: new Map(),             // Fenster-ID → Flächen-ID
    ueber: null,                // offene Übersicht
    _wsStill: false,            // eigene Fokus-Wechsel lösen keinen Flächen-Wechsel aus
    _radZeit: 0,

    _tr(text, ...werte) {
        return window.Sprache?.t?.(text, ...werte) ?? werte.reduce((t, w, i) => t.replaceAll(`{${i + 1}}`, w), text);
    },

    /** Gibt es gerade Arbeitsflächen? Expressive hat seinen eigenen Knopf, die Logik ist dieselbe. */
    flaechenDa() { return this.sichtbar() || Boolean(window.Expressive?.aktiv); },

    // ------------------------------------------------------------------ Daten

    _flaechenLaden() {
        const g = window.Nutzerspeicher?.getSetting?.('taskleisteFlaechen', null);
        const ids = new Set();
        let liste = (Array.isArray(g?.liste) ? g.liste : [])
            .filter(x => x && typeof x.id === 'string' && !ids.has(x.id) && ids.add(x.id))
            .slice(0, this.MAX_FLAECHEN).map(x => ({ id: x.id, name: String(x.name || '').slice(0, 24) }));
        if (!liste.length) liste = [{ id: 'f1', name: '' }, { id: 'f2', name: '' }];
        this.flaechen = { liste, aktiv: liste.some(x => x.id === g?.aktiv) ? g.aktiv : liste[0].id };
    },

    _flaechenSpeichern() {
        window.Nutzerspeicher?.setSetting?.('taskleisteFlaechen', { liste: this.flaechen.liste, aktiv: this.flaechen.aktiv });
    },

    _nr(id = this.flaechen.aktiv) { return this.flaechen.liste.findIndex(x => x.id === id) + 1; },

    flaechenName(id = this.flaechen.aktiv) {
        return this.flaechen.liste.find(x => x.id === id)?.name || this._tr('Fläche {1}', this._nr(id));
    },

    /** Fläche eines Fensters. Neue Fenster landen auf der aktiven. */
    flaecheVon(fensterId) {
        if (!this._wo.has(fensterId)) this._wo.set(fensterId, this.flaechen.aktiv);
        return this._wo.get(fensterId);
    },

    /** Liegt das Fenster gerade vor einem? Ohne Arbeitsflächen immer. */
    istHier(fensterId) { return !this.flaechenDa() || this.flaecheVon(fensterId) === this.flaechen.aktiv; },

    // ------------------------------------------------------------------ An und aus

    _flaechenAnwenden() {
        const wm = window.WindowManager;
        if (!wm || !this.flaechen) return;
        const da = this.flaechenDa();
        this._filter ||= win => this.flaecheVon(win.id) === this.flaechen.aktiv;
        // Orbit und Zenit setzen ihren eigenen Filter: nur den eigenen wieder wegnehmen
        if (da) wm.focusFilter = this._filter;
        else if (wm.focusFilter === this._filter) wm.focusFilter = null;
        if (!da) this.uebersichtZu();
        Object.values(wm.windows).forEach(win => this._beide(win, n => n.classList.toggle('tl-weg', da && !this._filter(win))));
        this._flaechenZeigen();
    },

    _beide(win, fn) { fn(win.outline); fn(win.content); },

    _flaechenZeigen() {
        if (this.ueber) this._ueberZeichnen();
        window.Expressive?.flaechenZeigen?.();
        const knopf = this.teile.flaechen;
        if (!knopf) return;
        const nr = String(this._nr());
        if (knopf.firstChild.textContent !== nr) knopf.firstChild.textContent = nr;
        this._label(knopf, this._tr('Arbeitsflächen, gerade {1}', this.flaechenName()));
        if (this.pop?.classList.contains('Tl-schirme')) {
            this.pop.replaceChildren(...this._schirme());
            this._neben(this.pop, knopf.getBoundingClientRect(), 14);
        }
    },

    // ------------------------------------------------------------------ Wechseln und verschieben

    flaecheWechseln(id, { fokus = true } = {}) {
        const f = this.flaechen, wm = window.WindowManager;
        if (!wm || !this.flaechenDa() || id === f.aktiv || !f.liste.some(x => x.id === id)) return;
        const weg = (this._nr(id) > this._nr() ? 1 : -1) * window.innerWidth;
        const vorher = f.aktiv;
        f.aktiv = id;
        this._flaechenSpeichern();
        window.Fensterleiste?.hidePreview?.(true);
        Object.values(wm.windows).forEach(win => {
            const ws = this.flaecheVon(win.id);
            this._beide(win, n => n.classList.toggle('tl-weg', ws !== id));
            if (win.minimized || (ws !== id && ws !== vorher)) return;
            this._gleiten(win, ws === id ? [weg, 0] : [0, -weg]);
        });
        if (fokus) this._still(() => wm._focusTopWindow());
        this.zeichnen();
        this._flaechenZeigen();
        this._ablaufPruefen();
        window.dispatchEvent(new CustomEvent('astrie-arbeitsflaeche', { detail: { id, nr: this._nr() } }));
    },

    // Der Desktop gleitet: Kopf und Inhalt bewegen sich zusammen, das Wallpaper bleibt stehen
    _gleiten(win, [von, nach]) {
        this._beide(win, n => {
            n._tlGleiten?.cancel();
            n._tlGleiten = null;
            if (!this.bewegt() || document.hidden) return;
            n._tlGleiten = n.animate([{ translate: `${von}px 0`, opacity: 1, visibility: 'visible' }, { translate: `${nach}px 0`, opacity: 1, visibility: 'visible' }],
                { duration: 420, easing: 'cubic-bezier(.3, .9, .25, 1)' });
        });
    },

    _still(fn) {
        this._wsStill = true;
        try { fn(); } finally { this._wsStill = false; }
    },

    flaecheSchritt(schritt) {
        const liste = this.flaechen.liste;
        const ziel = liste[this._nr() - 1 + schritt];
        if (!ziel) return false;
        this.flaecheWechseln(ziel.id);
        this._ton('menu-open');
        const knopf = this.teile.flaechen;
        if (knopf && this.sichtbar() && !this.pop && !this.ueber) {
            this._tippZeigen(knopf, this.flaechenName());
            this._tippUhr = window.setTimeout(() => this._tippAus(), 900);
        }
        return true;
    },

    fensterVerschieben(fensterId, id) {
        const wm = window.WindowManager, win = wm?.windows?.[fensterId];
        if (!win || !this.flaechen.liste.some(x => x.id === id) || this.flaecheVon(fensterId) === id) return false;
        this._wo.set(fensterId, id);
        const hier = id === this.flaechen.aktiv;
        this._beide(win, n => { n._tlGleiten?.cancel(); n.classList.toggle('tl-weg', !hier); });
        this._still(() => {
            if (hier) wm.focusWindow(fensterId);
            else if (wm._activeId === fensterId) wm._focusTopWindow();
        });
        this._ton('default-select');
        this.zeichnen();
        this._flaechenZeigen();
        return true;
    },

    flaecheNeu() {
        const liste = this.flaechen.liste;
        if (liste.length >= this.MAX_FLAECHEN) return null;
        let n = 1;
        while (liste.some(x => x.id === `f${n}`)) n += 1;
        const neu = { id: `f${n}`, name: '' };
        liste.push(neu);
        this._flaechenSpeichern();
        this._flaechenZeigen();
        this._ton('default-select');
        return neu.id;
    },

    /** Ihre Fenster rutschen auf die Nachbarfläche, es geht nichts verloren. */
    flaecheEntfernen(id) {
        const liste = this.flaechen.liste, i = liste.findIndex(x => x.id === id);
        if (i < 0 || liste.length < 2) return;
        const ziel = liste[i === 0 ? 1 : i - 1].id;
        this._wo.forEach((ws, fensterId) => { if (ws === id) this._wo.set(fensterId, ziel); });
        if (this.flaechen.aktiv === id) this.flaechen.aktiv = ziel;
        liste.splice(i, 1);
        this._flaechenSpeichern();
        this._flaechenAnwenden();
        this._still(() => window.WindowManager?._focusTopWindow());
        this.zeichnen();
        this._ton('menu-close');
    },

    // ------------------------------------------------------------------ Knopf und kleine Bildschirme

    _flaechenKnopf() {
        const b = this._knopf('Tl-flaechen', 'Arbeitsflächen', '', () => {
            if (this.ueber) return this.uebersichtZu();
            if (this.pop && this._popAnker === b) return this.popZu();
            const pop = this._popAuf('Tl-schirme', 'Arbeitsflächen', this._schirme(), b);
            pop.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
        });
        b.setAttribute('aria-haspopup', 'dialog');
        b.setAttribute('aria-expanded', 'false');
        b.append(this._eigen(this._el('span', 'Tl-schirm')));
        b.addEventListener('wheel', event => {
            event.preventDefault();
            event.stopPropagation();
            // Touchpads schicken viele kleine Schritte: höchstens ein Wechsel je 250 ms
            if (!event.deltaY || event.timeStamp - this._radZeit < 250) return;
            this._radZeit = event.timeStamp;
            this.flaecheSchritt(event.deltaY > 0 ? 1 : -1);
        }, { passive: false });
        this.teile.flaechen = b;
        return b;
    },

    /** Verkleinerter Desktop mit den Fenstern an ihrem echten Platz. */
    _bild(id, fensterBauen) {
        const bild = this._el('span', 'Tl-bild');
        const wall = document.querySelector('.Desktop-wallpaper');
        const formen = window.Expressive?.hgKlein?.(480);        // Expressive: sein gezeichneter Hintergrund
        if (formen) bild.append(formen);
        else if (wall?.src) {
            const img = this._el('img');
            img.alt = '';
            img.draggable = false;
            img.src = wall.currentSrc || wall.src;
            bild.append(img);
        }
        const w = window.innerWidth, h = window.innerHeight;
        bild.style.aspectRatio = `${w} / ${h}`;
        Object.values(window.WindowManager?.windows || {})
            .filter(win => !win.minimized && this.flaecheVon(win.id) === id)
            .sort((a, b) => Number(a.outline.style.zIndex) - Number(b.outline.style.zIndex))
            .forEach(win => {
                const node = fensterBauen(win);
                const voll = win.state === 'maximized';
                Object.assign(node.style, voll ? { left: 0, top: 0, width: '100%', height: '100%' } : {
                    left: `${win.pos.x / w * 100}%`, top: `${win.pos.y / h * 100}%`,
                    width: `${win.size.w / w * 100}%`, height: `${(win.size.h + win.headerHeight) / h * 100}%`
                });
                node.append(this._icon(win.icon || this.BILD));
                bild.append(node);
            });
        return bild;
    },

    _schirme() {
        const reihe = this._el('div', 'Tl-schirm-reihe');
        this.flaechen.liste.forEach(f => {
            const b = this._el('button', 'Tl-schirm-karte');
            b.type = 'button';
            const aktiv = f.id === this.flaechen.aktiv;
            b.setAttribute('aria-pressed', String(aktiv));
            b.append(this._bild(f.id, () => this._el('span', 'Tl-mini')), this._eigen(this._el('span', '', this.flaechenName(f.id))));
            b.addEventListener('click', () => { this.popZu(); this.flaecheWechseln(f.id); });
            reihe.append(b);
        });
        if (this.flaechen.liste.length < this.MAX_FLAECHEN) {
            const neu = this._el('button', 'Tl-schirm-neu', '+');
            neu.type = 'button';
            neu.setAttribute('aria-label', 'Neue Arbeitsfläche');
            neu.addEventListener('click', () => this.flaecheNeu());
            reihe.append(neu);
        }
        const gross = this._el('button', 'Tl-eintrag', 'Alle groß zeigen');
        gross.type = 'button';
        gross.addEventListener('click', () => { this.popZu(); this.uebersichtAuf(); });
        return [reihe, gross];
    },

    // ------------------------------------------------------------------ Übersicht

    uebersichtAuf() {
        if (this.ueber || !this.flaechenDa()) return;
        this.popZu();
        window.Fensterleiste?.hidePreview?.(true);
        const ebene = this._el('section', 'Tl-ueber');
        ebene.setAttribute('role', 'dialog');
        ebene.setAttribute('aria-label', 'Arbeitsflächen');
        ebene.append(this._el('h2', '', 'Deine Arbeitsflächen'), this._el('div', 'Tl-ue-karten'), this._el('p', '', 'Zieh ein Fenster auf eine andere Fläche, um es zu verschieben.'));
        ebene.addEventListener('click', event => { if (event.target === ebene || event.target.matches('.Tl-ue-karten')) this.uebersichtZu(); });
        this.ueber = ebene;
        document.body.append(ebene);
        this._ueberZeichnen();
        this.teile.flaechen?.setAttribute('aria-expanded', 'true');
        this._ablaufPruefen();
        ebene.querySelector('.Tl-ue-karte.ist-aktiv .Tl-ue-schirm')?.focus({ preventScroll: true });
        this._ton('menu-open');
    },

    uebersichtZu(fokus = false) {
        if (!this.ueber) return;
        this.ueber.remove();
        this.ueber = null;
        this._ueGeist?.remove();
        this._ueGeist = null;
        this.teile.flaechen?.setAttribute('aria-expanded', 'false');
        if (fokus) this.teile.flaechen?.focus({ preventScroll: true });
        this._ablaufPruefen();
    },

    _ueberZeichnen() {
        const karten = this.ueber.querySelector('.Tl-ue-karten');
        karten.style.setProperty('--n', this.flaechen.liste.length);
        karten.replaceChildren(...this.flaechen.liste.map(f => {
            const karte = this._el('div', `Tl-ue-karte ${f.id === this.flaechen.aktiv ? 'ist-aktiv' : ''}`);
            karte.dataset.flaeche = f.id;
            const bild = this._bild(f.id, win => this._ueFenster(win));
            // Der Desktop dahinter ist ein eigener Knopf, die Fenster liegen darauf
            const hin = this._el('button', 'Tl-ue-schirm');
            hin.type = 'button';
            this._eigen(hin).setAttribute('aria-label', this.flaechenName(f.id));
            hin.addEventListener('click', () => { this.uebersichtZu(); this.flaecheWechseln(f.id); });
            (bild.querySelector(':scope > img, :scope > canvas') || { after: n => bild.prepend(n) }).after(hin);
            const fuss = this._el('div', 'Tl-ue-fuss');
            const name = this._eigen(this._el('input'));
            name.type = 'text';
            name.maxLength = 24;
            name.value = this.flaechenName(f.id);
            name.setAttribute('aria-label', 'Name der Fläche');
            name.addEventListener('keydown', event => {
                if (event.key === 'Enter') name.blur();
                if (event.key === 'Escape') { event.stopPropagation(); name.value = this.flaechenName(f.id); name.blur(); }
            });
            name.addEventListener('focus', () => name.select());
            name.addEventListener('change', () => {
                const neu = name.value.trim();
                f.name = neu === this._tr('Fläche {1}', this._nr(f.id)) ? '' : neu;
                name.value = this.flaechenName(f.id);
                this._flaechenSpeichern();
                if (this.teile.flaechen) this._label(this.teile.flaechen, this._tr('Arbeitsflächen, gerade {1}', this.flaechenName()));
                window.Expressive?.flaechenZeigen?.();
            });
            fuss.append(name);
            if (this.flaechen.liste.length > 1) {
                const weg = this._el('button', 'Tl-ue-weg', '×');
                weg.type = 'button';
                weg.setAttribute('aria-label', this._tr('{1} entfernen', this.flaechenName(f.id)));
                weg.addEventListener('click', () => this.flaecheEntfernen(f.id));
                fuss.append(weg);
            }
            karte.append(bild, fuss);
            return karte;
        }));
        if (this.flaechen.liste.length < this.MAX_FLAECHEN) {
            const neu = this._el('button', 'Tl-ue-neu');
            neu.type = 'button';
            neu.dataset.flaeche = 'neu';
            neu.append(this._el('b', '', '+'), this._el('span', '', 'Neue Fläche'));
            neu.addEventListener('click', () => this.flaecheNeu());
            karten.append(neu);
        }
    },

    _ueFenster(win) {
        const b = this._eigen(this._el('button', 'Tl-mini'));
        b.type = 'button';
        b.setAttribute('aria-label', win.title);
        b.title = win.title;
        b.addEventListener('dragstart', event => event.preventDefault());
        let zug = null;
        const ziel = event => document.elementsFromPoint(event.clientX, event.clientY).map(n => n.closest?.('.Tl-ueber [data-flaeche]')).find(Boolean);
        const markieren = node => this.ueber?.querySelectorAll('[data-flaeche]').forEach(n => n.classList.toggle('ist-ziel', n === node));
        b.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            b.setPointerCapture(event.pointerId);
            zug = { x: event.clientX, y: event.clientY, los: false };
        });
        b.addEventListener('pointermove', event => {
            if (!zug) return;
            const dx = event.clientX - zug.x, dy = event.clientY - zug.y;
            if (!zug.los) {
                if (Math.hypot(dx, dy) < 8) return;
                zug.los = true;
                const r = b.getBoundingClientRect();
                this._ueGeist = b.cloneNode(true);
                this._ueGeist.className = 'Tl-mini Tl-ue-geist';
                Object.assign(this._ueGeist.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
                document.body.append(this._ueGeist);
                b.classList.add('wird-gezogen');
            }
            this._ueGeist.style.transform = `translate(${dx}px, ${dy}px)`;
            markieren(ziel(event));
        });
        const ende = event => {
            const vorher = zug;
            zug = null;
            this._ueGeist?.remove();
            this._ueGeist = null;
            b.classList.remove('wird-gezogen');
            if (!vorher?.los) return;
            b._gezogen = true;                  // das Loslassen ist kein Klick
            window.setTimeout(() => { b._gezogen = false; }, 0);
            const node = event.type === 'pointerup' ? ziel(event) : null;
            markieren(null);
            if (!node) return;
            const id = node.dataset.flaeche === 'neu' ? this.flaecheNeu() : node.dataset.flaeche;
            if (id) this.fensterVerschieben(win.id, id);
        };
        b.addEventListener('pointerup', ende);
        b.addEventListener('pointercancel', ende);
        b.addEventListener('click', () => {
            if (b._gezogen) return;
            this.uebersichtZu();
            window.WindowManager.focusWindow(win.id);       // wechselt dabei die Fläche
        });
        return b;
    },

    // ------------------------------------------------------------------ Start

    _flaechenInit() {
        this._flaechenLaden();
        window.addEventListener('astrie-window-closed', event => { this._wo.delete(event.detail?.id); this._flaechenZeigen(); });
        ['opened', 'minimized', 'restored', 'state-changed'].forEach(name => window.addEventListener(`astrie-window-${name}`, event => {
            if (!this.flaechenDa()) return;
            if (name === 'opened') { this.flaecheVon(event.detail?.id); this.uebersichtZu(); }
            this._flaechenZeigen();
        }));
        // Ein Fenster von einer anderen Fläche wird nach vorn geholt (Leiste, Datei geöffnet …): mitgehen
        window.addEventListener('astrie-window-focused', event => {
            const id = event.detail?.id;
            if (this._wsStill || !this.flaechenDa() || !id) return;
            if (this.flaecheVon(id) !== this.flaechen.aktiv) {
                this.uebersichtZu();
                this.flaecheWechseln(this.flaecheVon(id), { fokus: false });
            }
        });
        ['astrie-desktop-manager', 'astrie-touch', 'astrie-tv-modus'].forEach(name => window.addEventListener(name, () => window.setTimeout(() => { this._flaechenAnwenden(); this.zeichnen(); }, 0)));
        window.addEventListener('astrie-account-changed', () => {
            this._flaechenLaden();
            this._wo.clear();                   // offene Fenster landen auf der aktiven Fläche
            this._flaechenAnwenden();
        });
        window.addEventListener('resize', () => { if (this.ueber) this._ueberZeichnen(); });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && this.ueber) { event.stopPropagation(); this.uebersichtZu(true); return; }
            const schritt = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
            if (!schritt || !event.ctrlKey || !event.altKey || event.metaKey || event.shiftKey || !this.flaechenDa()) return;
            if (document.querySelector('.Gretter-ui:not(.fertig)')) return;
            event.preventDefault();
            this.flaecheSchritt(schritt);
        });
    }
});
