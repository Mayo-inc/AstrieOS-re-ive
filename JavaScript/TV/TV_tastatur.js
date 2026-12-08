/* Bildschirmtastatur – Texteingabe mit dem Controller.
 *
 * Öffnet sich, wenn man mit dem Controller (A) ein Textfeld wählt: Suche, Browser-Adresse, Popups, Konto …
 * Schreibt live in das Feld (input-Ereignisse), damit Suchen sofort filtern.
 *   A / ✕          Taste drücken          X / □   löschen          Y / △   Leertaste
 *   LB / L1        Großbuchstaben         RB / R1 Sonderzeichen    LT / RT Cursor ◀ ▶
 *   Start/Options  Los (wie Enter)        B / ○   schließen (Text bleibt)
 * Vorschläge: zuletzt hier abgeschickte Eingaben, <datalist> des Feldes oder eigene (oeffnen(feld, { vorschlaege })).
 * Passwortfelder zeigen Punkte und werden nie gemerkt. */
const TVTastatur = {
    VERLAUF: 'tvTastaturVerlauf',
    REIHEN: {
        klein: [
            ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'ß'],
            ['q', 'w', 'e', 'r', 't', 'z', 'u', 'i', 'o', 'p', 'ü'],
            ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ö', 'ä'],
            ['⇧', 'y', 'x', 'c', 'v', 'b', 'n', 'm', '.', '-', '⌫']
        ],
        zeichen: [
            ['!', '"', '§', '$', '%', '&', '/', '(', ')', '=', '?'],
            ['@', '#', '€', '+', '*', '~', "'", '<', '>', '|', '_'],
            [':', ';', ',', '.', '-', '^', '°', '[', ']', '{', '}'],
            ['⇧', '\\', '´', '`', '²', '³', 'µ', '…', '·', '¿', '⌫']
        ]
    },

    root: null,
    ziel: null,
    text: '',
    cursor: 0,
    gross: false,
    zeichen: false,
    _eigeneVorschlaege: null,
    _letzteTaste: 'q',

    offen() { return Boolean(this.root?.classList.contains('ist-offen')); },

    /** Tastatur für ein Eingabefeld öffnen. optionen.vorschlaege(text) → string[] */
    oeffnen(ziel, optionen = {}) {
        if (!ziel) return;
        // Mit echter Tastatur: direkt ins Feld tippen (Esc holt den Fokus zurück in die Navigation)
        if (window.Controller?._tastatur) {
            ziel.focus();
            ziel.select?.();
            return;
        }
        this.ziel = ziel;
        this.text = String(ziel.value ?? '');
        this.cursor = this.text.length;
        this.gross = false;
        this.zeichen = false;
        this._eigeneVorschlaege = optionen.vorschlaege || null;
        this._bauen();
        this._titelSetzen(optionen.titel);
        this._tastenZeigen();
        this._feldZeigen();
        this.root.hidden = false;
        requestAnimationFrame(() => this.root.classList.add('ist-offen'));
        this._ton('menu-open');
        const start = this.root.querySelector(`[data-taste="${CSS.escape(this._letzteTaste)}"]`) || this.root.querySelector('[data-taste]');
        requestAnimationFrame(() => window.Controller?.fokussieren?.(start));
    },

    schliessen() {
        if (!this.offen()) return;
        this.root.classList.remove('ist-offen');
        this.root.hidden = true;
        const ziel = this.ziel;
        this.ziel = null;
        this._ton('menu-close');
        // Fokus zurück aufs Feld, damit die Ebene darunter weiß, wo man war
        if (ziel?.isConnected) requestAnimationFrame(() => window.Controller?.fokussieren?.(ziel));
    },

    /** Los = wie Enter im Feld. */
    los() {
        const ziel = this.ziel;
        if (!ziel) return this.schliessen();
        this._merken(this.text);
        this.schliessen();
        if (!ziel.isConnected) return;
        ziel.dispatchEvent(new Event('change', { bubbles: true }));
        const enter = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true });
        const weiter = ziel.dispatchEvent(enter);
        ziel.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        if (weiter && ziel.form && ziel.tagName !== 'TEXTAREA') {
            try { ziel.form.requestSubmit(); } catch { ziel.form.submit?.(); }
        }
    },

    // ------------------------------------------------------------------ Eingabe

    tippen(zeichen) {
        if (this._max() && this.text.length >= this._max()) return;
        this.text = this.text.slice(0, this.cursor) + zeichen + this.text.slice(this.cursor);
        this.cursor += zeichen.length;
        if (this.gross && !this.zeichen && zeichen.length === 1) { this.gross = false; this._tastenZeigen(); }
        this._uebernehmen();
    },

    loeschen() {
        if (!this.cursor) return;
        this.text = this.text.slice(0, this.cursor - 1) + this.text.slice(this.cursor);
        this.cursor -= 1;
        this._uebernehmen();
    },

    cursorBewegen(schritt) {
        this.cursor = Math.max(0, Math.min(this.text.length, this.cursor + schritt));
        this._feldZeigen();
    },

    _max() {
        const max = Number(this.ziel?.maxLength);
        return max > 0 ? max : 0;
    },

    _uebernehmen() {
        const ziel = this.ziel;
        if (ziel?.isConnected) {
            ziel.value = this.text;
            ziel.dispatchEvent(new Event('input', { bubbles: true }));
        }
        this._feldZeigen();
    },

    // ------------------------------------------------------------------ Aufbau

    _el(tag, klasse, text) {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    },

    _bauen() {
        if (this.root) return;
        const root = this._el('div', 'Tv-tastatur');
        root.hidden = true;
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-label', 'Bildschirmtastatur');
        const feldBox = this._el('div', 'Tv-ts-oben');
        this.titelEl = this._el('div', 'Tv-ts-titel');
        this.feldEl = this._el('div', 'Tv-ts-feld');
        this.feldEl.setAttribute('aria-live', 'polite');
        this.vorschlagEl = this._el('div', 'Tv-ts-vorschlaege');
        feldBox.append(this.titelEl, this.feldEl, this.vorschlagEl);

        this.tastenEl = this._el('div', 'Tv-ts-tasten');
        this.tastenEl.addEventListener('click', event => {
            const knopf = event.target.closest('[data-taste]');
            if (knopf) this._taste(knopf.dataset.taste);
        });
        this.vorschlagEl.addEventListener('click', event => {
            const knopf = event.target.closest('[data-vorschlag]');
            if (!knopf) return;
            this.text = knopf.dataset.vorschlag;
            this.cursor = this.text.length;
            this._uebernehmen();
            this._ton('default-select');
        });
        const hilfe = this._el('div', 'Tv-ts-hilfe');
        this.hilfeEl = hilfe;
        root.append(feldBox, this.tastenEl, hilfe);
        document.body.append(root);
        this.root = root;
    },

    _titelSetzen(titel) {
        const ziel = this.ziel;
        const text = titel
            || ziel?.getAttribute('aria-label')
            || (ziel?.id && document.querySelector(`label[for="${CSS.escape(ziel.id)}"]`)?.textContent)
            || ziel?.placeholder
            || 'Eingabe';
        this.titelEl.textContent = String(text).replace(/\s+/g, ' ').trim().slice(0, 80);
    },

    _tastenZeigen() {
        const reihen = this.REIHEN[this.zeichen ? 'zeichen' : 'klein'];
        const fokusTaste = document.activeElement?.closest?.('.Tv-tastatur [data-taste]')?.dataset.taste;
        const knopf = (taste, beschriftung = taste, klasse = '') => {
            const b = this._el('button', `Tv-ts-taste ${klasse}`.trim(), beschriftung);
            b.type = 'button';
            b.dataset.taste = taste;
            if (taste === '⇧') { b.setAttribute('aria-label', 'Großbuchstaben'); b.classList.toggle('ist-an', this.gross); b.replaceChildren(this._svg('M12 3 3 13h5v8h8v-8h5zm0 3.2L16.6 11H14v8h-4v-8H7.4z')); }
            if (taste === '⌫') { b.setAttribute('aria-label', 'Löschen'); b.replaceChildren(this._svg('M22 5H8l-6 7 6 7h14zm-2 12H9l-4.4-5L9 7h11zm-9.6-2.4L12 13l1.6 1.6 1.4-1.4-1.6-1.6L15 10l-1.4-1.4-1.6 1.6-1.6-1.6L9 10l1.6 1.6L9 13.2z')); }
            return b;
        };
        const zeilen = reihen.map(reihe => {
            const zeile = this._el('div', 'Tv-ts-reihe');
            reihe.forEach(taste => {
                const zeigen = this.gross && taste.length === 1 && taste !== 'ß' ? taste.toLocaleUpperCase((window.Sprache?.locale || 'de-DE')) : taste;
                zeile.append(knopf(taste, zeigen, taste === '⇧' || taste === '⌫' ? 'ist-funktion' : ''));
            });
            return zeile;
        });
        const unten = this._el('div', 'Tv-ts-reihe');
        unten.append(
            knopf('?123', this.zeichen ? 'abc' : '?123', 'ist-funktion ist-breit'),
            knopf('@', '@', 'ist-funktion'),
            knopf('.de', '.de', 'ist-funktion'),
            knopf(' ', 'Leertaste', 'ist-leer'),
            knopf('◀', '◀', 'ist-funktion'),
            knopf('▶', '▶', 'ist-funktion'),
            knopf('los', 'Los', 'ist-los')
        );
        this.tastenEl.replaceChildren(...zeilen, unten);
        this._hilfeZeigen();
        if (fokusTaste) {
            const neu = this.tastenEl.querySelector(`[data-taste="${CSS.escape(fokusTaste)}"]`);
            if (neu) window.Controller?.fokussieren?.(neu);
        }
    },

    _svg(pfad) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('class', 'Tv-ts-svg');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', pfad);
        svg.append(path);
        return svg;
    },

    _hilfeZeigen() {
        const tv = window.TVModus;
        if (!tv?._hinweise) return;
        const leiste = tv._hinweise([['A', 'Tippen'], ['X', 'Löschen'], ['Y', 'Leertaste'], ['START', 'Los'], ['B', 'Schließen']],
            `${window.Controller?.symbol?.('LB') || 'LB'} Groß · ${window.Controller?.symbol?.('RB') || 'RB'} Zeichen`);
        this.hilfeEl.replaceChildren(leiste);
    },

    _feldZeigen() {
        const passwort = this.ziel?.type === 'password';
        const sicht = passwort ? '•'.repeat(this.text.length) : this.text;
        const vor = this._el('span', null, sicht.slice(0, this.cursor));
        const nach = this._el('span', null, sicht.slice(this.cursor));
        const strich = this._el('i', 'Tv-ts-cursor');
        this.feldEl.replaceChildren(vor, strich, nach);
        if (!this.text) this.feldEl.append(this._el('span', 'Tv-ts-platzhalter', this.ziel?.placeholder || ''));
        this.feldEl.classList.toggle('ist-leer', !this.text);
        this._vorschlaegeZeigen(passwort);
    },

    _vorschlaegeZeigen(passwort) {
        let liste = [];
        if (!passwort) {
            const text = this.text.trim().toLocaleLowerCase((window.Sprache?.locale || 'de-DE'));
            const passt = wert => wert && wert.toLocaleLowerCase((window.Sprache?.locale || 'de-DE')) !== text && (!text || wert.toLocaleLowerCase((window.Sprache?.locale || 'de-DE')).includes(text));
            try { liste = (this._eigeneVorschlaege?.(this.text) || []).map(String); } catch { liste = []; }
            const datalist = this.ziel?.list;
            if (datalist) liste.push(...[...datalist.options].map(o => o.value));
            liste.push(...this._verlauf());
            liste = [...new Set(liste.filter(passt))].slice(0, 5);
        }
        this.vorschlagEl.replaceChildren(...liste.map(wert => {
            const b = this._el('button', 'Tv-ts-vorschlag', wert.length > 48 ? `${wert.slice(0, 46)}…` : wert);
            b.type = 'button';
            b.dataset.vorschlag = wert;
            return b;
        }));
        this.vorschlagEl.hidden = !liste.length;
    },

    _taste(taste) {
        this._letzteTaste = taste;
        switch (taste) {
            case '⇧': this.gross = !this.gross; this._tastenZeigen(); break;
            case '⌫': this.loeschen(); break;
            case '?123': this.zeichen = !this.zeichen; this._tastenZeigen(); break;
            case '◀': this.cursorBewegen(-1); break;
            case '▶': this.cursorBewegen(1); break;
            case 'los': this.los(); return;
            default: {
                const zeichen = this.gross && taste.length === 1 && taste !== 'ß' ? taste.toLocaleUpperCase((window.Sprache?.locale || 'de-DE')) : taste;
                this.tippen(zeichen);
            }
        }
        this._ton('default-select');
    },

    /** Controller-Tasten, solange die Tastatur offen ist. */
    controllerTaste(name) {
        switch (name) {
            case 'X': this.loeschen(); return true;
            case 'Y': this.tippen(' '); return true;
            case 'START': this.los(); return true;
            case 'LB': this._taste('⇧'); return true;
            case 'RB': this._taste('?123'); return true;
            case 'LT': this.cursorBewegen(-1); return true;
            case 'RT': this.cursorBewegen(1); return true;
            default: return false;
        }
    },

    // ------------------------------------------------------------------ Verlauf

    _verlauf() {
        const liste = window.Nutzerspeicher?.getSetting?.(this.VERLAUF, []);
        return Array.isArray(liste) ? liste.filter(x => typeof x === 'string') : [];
    },

    _merken(text) {
        const wert = String(text || '').trim();
        if (!wert || wert.length > 200 || this.ziel?.type === 'password' || this.ziel?.autocomplete === 'off') return;
        const liste = [wert, ...this._verlauf().filter(x => x !== wert)].slice(0, 30);
        window.Nutzerspeicher?.setSetting?.(this.VERLAUF, liste);
    },

    _ton(name) {
        try { window.Sound?.play?.(name); } catch { /* egal */ }
    },

    init() {
        window.Controller?.ebeneAnmelden?.({
            art: 'tastatur',
            el: () => (this.offen() ? this.root : null),
            z: 11500000,
            taste: name => this.controllerTaste(name),
            zurueck: () => this.schliessen()
        });
        // Feld verschwunden (Fenster zu, Popup zu) → Tastatur auch
        window.setInterval(() => { if (this.offen() && !this.ziel?.isConnected) this.schliessen(); }, 1000);
    }
};

window.TVTastatur = TVTastatur;
TVTastatur.init();
