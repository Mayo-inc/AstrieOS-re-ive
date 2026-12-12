/* Astrie Studio – der Editor (Daten und Widgets: Studio.js).
 *
 * Desktop (Mockup d1): Kopfleiste mit Bildschirm-Wahl, Rückgängig/Wiederholen, Raster, Vorschau.
 *   Links Bibliothek (Widgets, Elemente, Bilder) mit Ziehen & Ablegen und lokalen Bildern,
 *   Mitte die Leinwand (Einrasten am Raster, an Kanten und Mitten anderer Elemente, Abstände in px),
 *   rechts Eigenschaften und Ebenen, unten die drei Bildschirme als Minis.
 * Handy (Mockup t1): Wackel-Modus – halten und ziehen, oben „Hierher ziehen zum Entfernen“, ✕ an jedem Element,
 *   „+“ öffnet die Bibliothek als Blatt (gedrückt halten und aufs Display ziehen), Bilder mit Mehrfachauswahl,
 *   Privat-Schalter und Collage.
 * Jede Änderung wird sofort gespeichert (Studio.speichern) und ist rückgängig zu machen. */
(() => {
    'use strict';

    const S = () => window.Studio;
    const T = (...a) => S().T(...a);
    const el = (...a) => S().el(...a);
    const svg = (...a) => S().svg(...a);
    const ton = name => { try { window.Sound?.play?.(name); } catch { /* still */ } };
    const knopf = (klasse, icon, label, fn) => {
        const b = el('button', klasse);
        b.type = 'button';
        if (icon) b.append(svg(icon));
        if (label) {
            if (klasse.includes('As-ib')) { b.setAttribute('aria-label', label); b.title = label; } else b.append(el('span', '', label));
        }
        if (fn) b.addEventListener('click', fn);
        return b;
    };
    const schalter = (an, fn, label) => {
        const b = el('button', `As-sw${an ? ' an' : ''}`);
        b.type = 'button';
        b.setAttribute('role', 'switch');
        b.setAttribute('aria-checked', String(Boolean(an)));
        if (label) b.setAttribute('aria-label', label);
        b.addEventListener('click', () => fn(!b.classList.contains('an')));
        return b;
    };
    const klon = d => structuredClone(d);

    /** Drei-Wege-Abgleich: was ich seit „basis“ geändert habe, auf den neuen Stand der anderen („ihr“) legen. */
    const umbasieren = (basis, mein, ihr) => {
        const aus = klon(ihr);
        Object.keys(aus.bildschirme).forEach(schirm => {
            const vorher = basis.bildschirme[schirm]?.elemente || [];
            const b = new Map(vorher.map(e => [e.id, JSON.stringify(e)]));
            const m = mein.bildschirme[schirm]?.elemente || [];
            const meine = new Set(m.map(e => e.id));
            const liste = aus.bildschirme[schirm].elemente.filter(e => !(b.has(e.id) && !meine.has(e.id)));
            m.forEach(e => {
                if (b.get(e.id) === JSON.stringify(e)) return;
                const i = liste.findIndex(x => x.id === e.id);
                if (i >= 0) liste[i] = e; else liste.push(e);
            });
            // Habe ich umsortiert? Dann gilt meine Reihenfolge (Neues von den anderen bleibt hinten)
            const altOrd = vorher.map(e => e.id).filter(id => meine.has(id)).join();
            const neuOrd = m.map(e => e.id).filter(id => b.has(id)).join();
            if (altOrd !== neuOrd) {
                const pos = id => { const i = m.findIndex(e => e.id === id); return i < 0 ? 1e6 : i; };
                liste.sort((x, y) => pos(x.id) - pos(y.id));
            }
            aus.bildschirme[schirm].elemente = liste;
        });
        aus.einrasten = mein.einrasten;
        // System-Teile und Schriften: was ich geändert habe, gilt
        const gleich = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
        Object.keys(aus.system || {}).forEach(schirm => {
            const teile = new Set([...Object.keys(basis.system?.[schirm] || {}), ...Object.keys(mein.system?.[schirm] || {})]);
            teile.forEach(teil => {
                const m = mein.system?.[schirm]?.[teil];
                if (gleich(m, basis.system?.[schirm]?.[teil])) return;
                if (m) aus.system[schirm][teil] = m; else delete aus.system[schirm][teil];
            });
            const w = mein.schrift?.widgets?.[schirm];
            if (!gleich(w, basis.schrift?.widgets?.[schirm])) { if (w) aus.schrift.widgets[schirm] = w; else delete aus.schrift.widgets[schirm]; }
        });
        if (!gleich(mein.schrift?.alles, basis.schrift?.alles)) aus.schrift.alles = mein.schrift.alles;
        (mein.schriften || []).forEach(f => { if (!aus.schriften.some(x => x.id === f.id)) aus.schriften.push(f); });
        return aus;
    };
    const BIBLIOTHEK = {
        widgets: ['uhr', 'musik', 'wetter', 'kalender', 'osu', 'sternbild', 'systemlast', 'lua', 'erfolge'],
        elemente: ['text', 'notiz', 'form', 'app']
    };

    const E = {
        offen: false,
        root: null,
        d: null,
        schirm: 'desktop',
        auswahl: null,
        verlauf: [],
        zukunft: [],
        tab: 'widgets',
        suche: '',
        zoom: 1,
        rasterSicht: true,
        touch: false,
        _zieht: false,
        _bilder: [],

        // ------------------------------------------------------------------ Öffnen / Schließen

        oeffnen({ schirm } = {}) {
            if (this.offen) { if (schirm) this.schirmWaehlen(schirm); return; }
            if (!this.root) this._bauen();
            const r = document.documentElement.classList;
            this.touch = r.contains('touch') || window.innerWidth < 760;
            this.schirm = S().BILDSCHIRME[schirm] ? schirm : (r.contains('touch') ? 'handy' : r.contains('tv-modus') ? 'tv' : 'desktop');
            this.d = klon(S().daten());
            this._basis = klon(this.d);
            this.auswahl = null;
            this.verlauf = [];
            this.zukunft = [];
            this.offen = true;
            this.root.classList.toggle('touch', this.touch);
            this.root.classList.remove('vorschau');
            this.root.classList.add('Open');
            this.root.hidden = false;
            document.documentElement.classList.add('studio-offen');
            ton('menu-open');
            this._bilderLaden();
            this._zusammenBinden();
            this._alles();
            this._leuteZeigen();
            window.Menue?.zuletztMerken?.({ id: 'studio', name: 'Astrie Studio' }, 'app');
        },

        schliessen() {
            if (!this.offen) return;
            this.offen = false;
            this._blattZu();
            this._menueZu();
            this.root.classList.remove('Open');
            this.root.hidden = true;
            document.documentElement.classList.remove('studio-offen');
            ton('menu-close');
            S().zeichnen();
        },

        /** Daten wurden von außen geändert (Konto gewechselt, geteiltes Setup übernommen …). */
        _vonAussen() {
            if (!this.offen || this._eigen) return;
            if (this._zieht) { this._aussenWartet = true; return; }
            this._aussenWartet = false;
            this.d = klon(S().daten());
            this._basis = klon(this.d);
            if (this.auswahl && !this._gibt(this.auswahl)) this.auswahl = null;
            this._alles();
        },

        // ------------------------------------------------------------------ Daten ändern

        _liste(schirm = this.schirm) { return this.d.bildschirme[schirm].elemente; },
        _e(id) { return this._liste().find(e => e.id === id) || null; },
        /** Gibt es die Auswahl noch? (Element oder System-Teil „sys:…“) */
        _gibt(id) { return String(id).startsWith('sys:') ? Boolean(window.StudioSystem?.teil(this.schirm, id.slice(4))) : Boolean(this._e(id)); },

        _merken() {
            this.verlauf.push(JSON.stringify(this.d));
            if (this.verlauf.length > 80) this.verlauf.shift();
            this.zukunft = [];
        },

        _speichern() {
            // Haben andere (Zusammen gestalten) inzwischen etwas geändert? Dann nur meine Änderungen darüberlegen
            const ihr = S().daten();
            const neu = this._basis && JSON.stringify(ihr) !== JSON.stringify(this._basis) ? umbasieren(this._basis, this.d, ihr) : this.d;
            this._eigen = true;
            try { S().speichern(neu); } finally { this._eigen = false; }
            this.d = klon(S().daten());
            this._basis = klon(this.d);
            this._aussenWartet = false;
            if (this.auswahl && !this._gibt(this.auswahl)) this.auswahl = null;
        },

        /** Eine Änderung: merken (für Rückgängig), ausführen, speichern, neu zeichnen. */
        aendern(fn, { toast = null, nurPanel = false } = {}) {
            this._merken();
            fn(this.d);
            this._speichern();
            if (nurPanel) { this._buehne(); this._minis(); } else this._alles();
            if (toast) this._toast(toast, true);
        },

        rueckgaengig() {
            const alt = this.verlauf.pop();
            if (!alt) return;
            this.zukunft.push(JSON.stringify(this.d));
            this.d = JSON.parse(alt);
            this._speichern();
            this._alles();
            ton('default-select');
        },

        wiederholen() {
            const neu = this.zukunft.pop();
            if (!neu) return;
            this.verlauf.push(JSON.stringify(this.d));
            this.d = JSON.parse(neu);
            this._speichern();
            this._alles();
            ton('default-select');
        },

        hinzufuegen(typ, mitte = null, daten = {}) {
            if (this._liste().length >= S().MAX_ELEMENTE) {
                this._toast(T('Höchstens {1} Elemente pro Bildschirm.', S().MAX_ELEMENTE));
                return null;
            }
            const e = S().neuesElement(typ, this.schirm, mitte, daten);
            if (!e) return null;
            if (!mitte) {
                // nicht genau übereinander stapeln
                const gleich = this._liste().filter(x => Math.abs(x.x - e.x) < 4 && Math.abs(x.y - e.y) < 4).length;
                e.x += gleich * 24;
                e.y += gleich * 24;
            }
            // neue Elemente ganz ins Bild
            const bs = S().BILDSCHIRME[this.schirm];
            e.x = Math.round(Math.min(Math.max(0, e.x), Math.max(0, bs.breite - e.b)));
            e.y = Math.round(Math.max(0, e.y));
            this._klemmen(e);
            this.auswahl = e.id;
            this.aendern(d => d.bildschirme[this.schirm].elemente.push(e), { toast: T('„{1}“ hinzugefügt', S().name(e)) });
            ton('default-select');
            return e;
        },

        entfernen(id = this.auswahl) {
            const e = this._e(id);
            if (!e) return;
            if (this.auswahl === id) this.auswahl = null;
            this.aendern(d => { d.bildschirme[this.schirm].elemente = d.bildschirme[this.schirm].elemente.filter(x => x.id !== id); }, { toast: T('„{1}“ entfernt', S().name(e)) });
            ton('menu-close');
        },

        duplizieren(id = this.auswahl) {
            const e = this._e(id);
            if (!e) return;
            const neu = { ...klon(e), id: `e${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 6)}`, x: e.x + 24, y: e.y + 24, gesperrt: false };
            this.auswahl = neu.id;
            this.aendern(d => d.bildschirme[this.schirm].elemente.push(neu), { toast: T('„{1}“ dupliziert', S().name(e)) });
        },

        ebene(id, richtung) {
            this.aendern(d => {
                const liste = d.bildschirme[this.schirm].elemente;
                const i = liste.findIndex(x => x.id === id);
                if (i < 0) return;
                const [e] = liste.splice(i, 1);
                const ziel = richtung === 'vorn' ? liste.length : richtung === 'hinten' ? 0 : Math.max(0, Math.min(liste.length, i + richtung));
                liste.splice(ziel, 0, e);
            });
        },

        setzen(id, fn) {
            this.aendern(d => {
                const e = d.bildschirme[this.schirm].elemente.find(x => x.id === id);
                if (e) fn(e);
            });
        },

        _klemmen(e) {
            const bs = S().BILDSCHIRME[this.schirm];
            e.x = Math.round(Math.min(bs.breite - 24, Math.max(-e.b + 24, e.x)));
            e.y = Math.round(Math.min((this.schirm === 'handy' ? bs.hoehe * 2 : bs.hoehe) - 24, Math.max(-e.h + 24, e.y)));
        },

        waehlen(id) {
            if (this.auswahl === id) return;
            this.auswahl = id;
            this._rahmen();
            this._panel();
            this._ebenenListe();
            this.root.classList.toggle('mit-auswahl', Boolean(id));
        },

        // ------------------------------------------------------------------ Aufbau

        _bauen() {
            const root = el('div', 'As');
            root.hidden = true;
            root.setAttribute('role', 'dialog');
            root.setAttribute('aria-label', 'Astrie Studio');

            // Kopfleiste
            const kopf = el('div', 'As-kopf');
            const logo = el('div', 'As-logo');
            logo.append(svg('logo'));
            const titel = el('div', 'As-titel');
            this.untertitel = el('small');
            titel.append(el('b', '', 'Astrie Studio'), this.untertitel);
            this.seg = el('div', 'As-seg');
            this.seg.setAttribute('role', 'tablist');
            Object.entries(S().BILDSCHIRME).forEach(([id, bs]) => {
                const b = knopf('', bs.icon, bs.name, () => this.schirmWaehlen(id));
                b.dataset.schirm = id;
                b.setAttribute('role', 'tab');
                this.seg.append(b);
            });
            this.kUndo = knopf('As-ib', 'undo', T('Rückgängig (Strg+Z)'), () => this.rueckgaengig());
            this.kRedo = knopf('As-ib', 'redo', T('Wiederholen (Strg+Y)'), () => this.wiederholen());
            this.kRaster = knopf('As-ib As-raster-k', 'grid', T('Raster zeigen'), () => { this.rasterSicht = !this.rasterSicht; this._buehne(); this._kopf(); });
            this.zoomText = el('span', 'As-zoom');
            const vorschau = knopf('As-btn o', 'eye', T('Vorschau'), () => this.vorschau(true));
            const fertig = knopf('As-btn f As-fertig', 'check', T('Fertig'), () => this.schliessen());
            this.leuteRoot = el('button', 'As-leute');
            this.leuteRoot.type = 'button';
            this.leuteRoot.hidden = true;
            this.leuteRoot.addEventListener('click', () => window.ZusammenUI?.raumDialog?.());
            const teilen = knopf('As-btn f As-teilen-k', 'share', T('Teilen'), () => {
                const r = teilen.getBoundingClientRect();
                const imRaum = Boolean(window.Zusammen?.raum);
                this._menue(r.right, r.bottom + 6, [
                    { icon: 'share', text: T('Als Datei, Link oder QR-Code …'), los: () => window.SetupTeilen?.teilen?.() },
                    { icon: 'users', text: imRaum ? T('Raum {1} · Leute ansehen', Zusammen.raum.code) : T('Zusammen gestalten (live) …'), los: () => window.ZusammenUI?.raumDialog?.() }
                ], true);
            });
            const zu = knopf('As-ib As-zu', 'x', T('Schließen'), () => this.schliessen());
            kopf.append(zu, logo, titel, this.seg, this.kUndo, this.kRedo, this.kRaster, el('span', 'As-sp'), this.leuteRoot, this.zoomText, vorschau, teilen, fertig);

            // Links: Bibliothek
            const links = el('div', 'As-links');
            const suche = el('label', 'As-suche');
            this.sucheFeld = el('input');
            this.sucheFeld.type = 'search';
            this.sucheFeld.placeholder = T('Widgets, Elemente, Bilder …');
            this.sucheFeld.addEventListener('input', () => { this.suche = this.sucheFeld.value.trim().toLowerCase(); this._bibliothek(); });
            suche.append(svg('search'), this.sucheFeld);
            this.tabs = el('div', 'As-tabs');
            [['widgets', 'Widgets'], ['elemente', 'Elemente'], ['bilder', 'Bilder']].forEach(([id, name]) => {
                const b = knopf('As-chip', id === 'bilder' ? 'img' : '', name, () => { this.tab = id; this._bibliothek(); });
                b.dataset.tab = id;
                this.tabs.append(b);
            });
            this.bib = el('div', 'As-bib');
            links.append(suche, this.tabs, this.bib);

            // Mitte: Leinwand
            const mitte = el('div', 'As-mitte');
            this.lineal = el('div', 'As-lineal');
            this.geraet = el('div', 'As-geraet');
            this.sicht = el('div', 'As-sicht');
            this.buehne = el('div', 'As-buehne');
            this.sicht.append(this.buehne);
            this.minisRoot = el('div', 'As-minis');
            this.toastRoot = el('div', 'As-toast');
            this.toastRoot.hidden = true;
            this.toastRoot.setAttribute('role', 'status');
            this.muell = el('div', 'As-muell');
            this.muell.append(svg('x'), el('span', '', T('Hierher ziehen zum Entfernen')));
            this.fab = knopf('As-fab', 'plus', '', () => this._blattBibliothek());
            this.fab.setAttribute('aria-label', T('Hinzufügen'));
            this.aktionen = el('div', 'As-aktionen');
            this.aktionen.append(
                knopf('As-chip', 'sliders', T('Bearbeiten'), () => this._blattEigenschaften()),
                knopf('As-chip', 'copy', T('Duplizieren'), () => this.duplizieren()),
                knopf('As-chip', 'trash', T('Entfernen'), () => this.entfernen())
            );
            mitte.append(this.lineal, this.geraet, this.sicht, this.minisRoot, this.muell, this.aktionen, this.fab, this.toastRoot);

            // Rechts: Eigenschaften + Ebenen
            const rechts = el('div', 'As-rechts');
            this.panelRoot = el('div', 'As-panel');
            this.ebenenRoot = el('div', 'As-karte As-ebenen');
            rechts.append(this.panelRoot, this.ebenenRoot);

            const wrap = el('div', 'As-wrap');
            wrap.append(links, mitte, rechts);
            this.vorschauHinweis = el('div', 'As-vorschau-hinweis', T('Vorschau · Esc oder Tippen beendet sie'));
            this.blattRoot = el('div', 'As-blatt-ebene');
            this.blattRoot.hidden = true;
            root.append(kopf, wrap, this.vorschauHinweis, this.blattRoot);

            this.dateiFeld = el('input');
            this.dateiFeld.type = 'file';
            this.dateiFeld.accept = 'image/*';
            this.dateiFeld.multiple = true;
            this.dateiFeld.hidden = true;
            this.dateiFeld.addEventListener('change', () => {
                const dateien = [...this.dateiFeld.files];
                this.dateiFeld.value = '';
                this._bilderImport(dateien, this._nachImport);
                this._nachImport = null;
            });
            root.append(this.dateiFeld);

            document.body.append(root);
            this.root = root;

            // Leinwand: Zeiger
            this.buehne.addEventListener('pointerdown', event => this._buehneDown(event));
            this.sicht.addEventListener('pointerdown', event => { if (event.target === this.sicht) this.waehlen(null); });
            this.vorschauHinweis.addEventListener('click', () => this.vorschau(false));
            root.addEventListener('click', event => { if (this.root.classList.contains('vorschau') && !event.target.closest('.As-kopf')) this.vorschau(false); });

            // Dateien aus dem System reinziehen
            root.addEventListener('dragover', event => {
                if (![...(event.dataTransfer?.types || [])].includes('Files')) return;
                event.preventDefault();
                root.classList.add('ablegen');
            });
            root.addEventListener('dragleave', event => { if (event.target === root || !root.contains(event.relatedTarget)) root.classList.remove('ablegen'); });
            root.addEventListener('drop', event => {
                const dateien = [...(event.dataTransfer?.files || [])].filter(f => f.type.startsWith('image/'));
                root.classList.remove('ablegen');
                if (!dateien.length) return;
                event.preventDefault();
                const punkt = this._ueberBuehne(event.clientX, event.clientY) ? this._ref(event.clientX, event.clientY) : null;
                this._bilderImport(dateien, punkt ? bilder => bilder.forEach((b, i) => this._bildElement(b, { x: punkt.x + i * 24, y: punkt.y + i * 24 })) : null);
            });

            document.addEventListener('keydown', event => this._taste(event), true);
            let groesse = 0;
            window.addEventListener('resize', () => {
                if (!this.offen) return;
                window.cancelAnimationFrame(groesse);
                groesse = window.requestAnimationFrame(() => { this.touch = document.documentElement.classList.contains('touch') || window.innerWidth < 760; this.root.classList.toggle('touch', this.touch); this._alles(); });
            });
            window.addEventListener('astrie-studio-bilder', () => this.offen && this._bilderLaden());
        },

        _alles() {
            if (!this.offen) return;
            this.root.classList.toggle('mit-auswahl', Boolean(this.auswahl));
            this.root.dataset.schirm = this.schirm;
            this._kopf();
            this._bibliothek();
            this._buehne();
            this._panel();
            this._ebenenListe();
            this._minis();
        },

        schirmWaehlen(id) {
            if (!S().BILDSCHIRME[id] || id === this.schirm) return;
            this.schirm = id;
            this.auswahl = null;
            ton('default-select');
            this._alles();
        },

        _kopf() {
            const bs = S().BILDSCHIRME[this.schirm];
            this.untertitel.textContent = T({ desktop: 'Mein Desktop · automatisch gespeichert', handy: 'Mein Handy · automatisch gespeichert', tv: 'Mein Big Screen · automatisch gespeichert' }[this.schirm]);
            this.seg.querySelectorAll('button').forEach(b => {
                const an = b.dataset.schirm === this.schirm;
                b.classList.toggle('an', an);
                b.setAttribute('aria-selected', String(an));
            });
            this.kUndo.disabled = !this.verlauf.length;
            this.kRedo.disabled = !this.zukunft.length;
            this.kRaster.classList.toggle('an', this.rasterSicht);
            this.geraet.replaceChildren(svg(bs.icon), el('span', '', `${T(bs.name)} · ${bs.breite} × ${bs.hoehe} · ${T('Raster {1} px', bs.raster)} · ${this.d.einrasten ? T('Einrasten an') : T('Einrasten aus')}`));
        },

        // ------------------------------------------------------------------ Bibliothek

        _kachel(typ) {
            const t = S().TYPEN[typ];
            const k = el('button', 'As-kachel');
            k.type = 'button';
            const pv = el('span', 'As-pv');
            pv.append(svg(t.icon));
            k.append(pv, el('span', 'As-kachel-name', T(t.name)));
            k.title = this.touch ? T('Antippen oder gedrückt halten und aufs Display ziehen') : T('Klicken oder auf die Leinwand ziehen');
            this._ziehbar(k, () => ({ typ }), () => this.hinzufuegen(typ));
            return k;
        },

        _passt(name) { return !this.suche || T(name).toLowerCase().includes(this.suche) || name.toLowerCase().includes(this.suche); },

        _bibliothek() {
            if (!this.bib) return;
            this.tabs.querySelectorAll('button').forEach(b => b.classList.toggle('an', b.dataset.tab === this.tab));
            const teile = [];
            const kacheln = ids => {
                const g = el('div', 'As-bib-raster');
                ids.filter(id => this._passt(S().TYPEN[id].name)).forEach(id => g.append(this._kachel(id)));
                return g.childElementCount ? g : null;
            };
            if (this.tab === 'widgets' || this.suche) teile.push(kacheln(BIBLIOTHEK.widgets));
            if (this.tab === 'elemente' || this.suche) teile.push(kacheln(BIBLIOTHEK.elemente));
            // Lokale Bilder
            const bilder = this._bilder.filter(b => this._passt(b.name));
            const sek = el('div', 'As-sek');
            sek.append(el('span', 'As-lbl', T('Lokale Bilder')));
            const alle = this.tab === 'bilder';
            if (!alle && this._bilder.length > 5) {
                const mehr = knopf('As-link', '', T('Alle'), () => { this.tab = 'bilder'; this._bibliothek(); });
                sek.append(mehr);
            }
            const raster = el('div', 'As-bilder');
            (alle ? bilder : bilder.slice(0, 5)).forEach(b => raster.append(this._bildKachel(b)));
            const neu = knopf('As-bild-neu', 'plus', '', () => this.dateiFeld.click());
            neu.setAttribute('aria-label', T('Bild hinzufügen'));
            raster.append(neu);
            const ablage = el('button', 'As-ablage');
            ablage.type = 'button';
            ablage.append(svg('up'), el('span', '', T('Bilder hierher ziehen oder')), el('b', '', T('vom Rechner hochladen')), el('small', '', T('bleibt lokal · EXIF wird entfernt')));
            ablage.addEventListener('click', () => this.dateiFeld.click());
            teile.push(sek, raster, ablage);
            this.bib.replaceChildren(...teile.filter(Boolean));
        },

        async _bilderLaden() {
            this._bilder = await S().Bilder.liste();
            if (!this.offen) return;
            this._bibliothek();
            if (this._blattArt === 'bilder') this._bilderNeuZeichnen?.();
        },

        _bildKachel(b) {
            const k = el('button', `As-bild-k${b.privat ? ' privat' : ''}`);
            k.type = 'button';
            k.title = `${b.name}${b.privat ? ` · ${T('privat')}` : ''}`;
            k.setAttribute('aria-label', k.title);
            S().Bilder.url(b.id).then(url => { if (url) k.style.backgroundImage = `url("${url}")`; });
            if (b.privat) { const s = el('i', 'As-schloss'); s.append(svg('lock')); k.append(s); }
            this._ziehbar(k, () => ({ bild: b }), () => this._bildElement(b));
            k.addEventListener('contextmenu', event => {
                event.preventDefault();
                this._menue(event.clientX, event.clientY, [
                    { text: b.privat ? T('Nicht mehr privat') : T('Als privat markieren'), icon: 'lock', los: () => S().Bilder.setzen(b.id, { privat: !b.privat }) },
                    { text: T('Bild löschen'), icon: 'trash', gefahr: true, los: () => this._bildLoeschen(b) }
                ]);
            });
            return k;
        },

        async _bildLoeschen(b) {
            const benutzt = Object.values(this.d.bildschirme).some(s => s.elemente.some(e => e.daten.bild === b.id || (e.daten.bilder || []).includes(b.id)));
            const frage = benutzt ? T('„{1}“ wird noch benutzt. Trotzdem löschen?', b.name) : T('„{1}“ löschen?', b.name);
            const ok = window.Popup?.confirm ? await window.Popup.confirm(frage, { title: 'Astrie Studio' }) : window.confirm(frage);
            if (ok) await S().Bilder.entfernen(b.id);
        },

        _bildElement(b, mitte = null) {
            const bs = S().BILDSCHIRME[this.schirm];
            const max = this.schirm === 'handy' ? 220 : 360;
            const f = Math.min(1, max / Math.max(b.b, b.h));
            const e = this.hinzufuegen('bild', mitte, { bild: b.id });
            if (!e) return;
            this.setzen(e.id, x => {
                x.name = b.name;
                x.b = Math.max(60, Math.round(b.b * f));
                x.h = Math.max(60, Math.round(b.h * f));
                if (!mitte) { x.x = Math.round(bs.breite / 2 - x.b / 2); }
                this._klemmen(x);
            });
            this.verlauf.pop(); // Größe anpassen gehört zum Hinzufügen
            this._kopf();
        },

        async _bilderImport(dateien, danach = null, { privat = false } = {}) {
            if (!dateien.length) return;
            this._toast(T('{1} Bilder werden vorbereitet …', dateien.length));
            const fertig = [];
            for (const datei of dateien.slice(0, 24)) {
                try { fertig.push(await S().Bilder.hinzufuegen(datei, { privat })); } catch (fehler) { this._toast(fehler.message || String(fehler)); }
            }
            if (fertig.length) this._toast(T('{1} Bilder hinzugefügt · ohne Ort und Kameradaten', fertig.length));
            await this._bilderLaden();
            danach?.(fertig);
        },

        // ------------------------------------------------------------------ Ziehen aus der Bibliothek

        /** Kachel: Klick fügt hinzu, Ziehen legt genau dort ab. Am Handy erst nach kurzem Halten (sonst scrollt die Reihe). */
        _ziehbar(k, wasFn, klickFn) {
            k.addEventListener('pointerdown', event => {
                if (event.button > 0) return;
                const start = { x: event.clientX, y: event.clientY };
                const halten = event.pointerType !== 'mouse';
                let aktiv = false;
                let geist = null;
                let timer = 0;
                const los = () => {
                    aktiv = true;
                    this._zieht = true;
                    const was = wasFn();
                    geist = this._geist(was);
                    document.body.append(geist);
                    k.classList.add('zieht');
                    navigator.vibrate?.(12);
                    if (this.touch) this._blattZu();
                };
                if (halten) timer = window.setTimeout(los, 320);
                const move = ev => {
                    if (!aktiv) {
                        const weit = Math.hypot(ev.clientX - start.x, ev.clientY - start.y);
                        if (halten) { if (weit > 10) { window.clearTimeout(timer); ende(null); } return; }
                        if (weit < 5) return;
                        los();
                    }
                    ev.preventDefault();
                    geist.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px) translate(-50%, -50%) rotate(3deg)`;
                    this._ablageZeigen(this._ueberBuehne(ev.clientX, ev.clientY) ? { ...this._ref(ev.clientX, ev.clientY), was: wasFn() } : null);
                };
                const ende = ev => {
                    window.clearTimeout(timer);
                    window.removeEventListener('pointermove', move);
                    window.removeEventListener('pointerup', ende);
                    window.removeEventListener('pointercancel', ende);
                    if (!aktiv) return;
                    geist?.remove();
                    k.classList.remove('zieht');
                    this._ablageZeigen(null);
                    this._zieht = false;
                    if (this._aussenWartet) window.setTimeout(() => this._vonAussen(), 0);
                    if (ev && ev.type === 'pointerup' && this._ueberBuehne(ev.clientX, ev.clientY)) {
                        this._ablegen(wasFn(), ev.clientX, ev.clientY);
                    }
                    k._asGezogen = true;
                    window.setTimeout(() => { k._asGezogen = false; }, 50);
                };
                window.addEventListener('pointermove', move, { passive: false });
                window.addEventListener('pointerup', ende);
                window.addEventListener('pointercancel', ende);
            });
            k.addEventListener('click', () => { if (!k._asGezogen) klickFn(); });
            k.addEventListener('contextmenu', event => { if (this.touch) event.preventDefault(); });
        },

        /** Aus der Bibliothek auf die Leinwand gezogen (Studio_editor_system.js erweitert das um Animations-Vorlagen). */
        _ablegen(was, x, y) {
            const p = this._ref(x, y);
            if (was.bild) this._bildElement(was.bild, p); else if (was.typ) this.hinzufuegen(was.typ, p);
        },

        _geist(was) {
            const g = el('div', 'As-geist');
            if (was.vorlage) {
                g.classList.add('As-geist-chip');
                g.append(svg('anim'), el('span', '', T(window.StudioSystem?.Anim.VORLAGEN[was.vorlage]?.name || '')));
            } else if (was.bild) {
                const i = el('div', 'As-geist-bild');
                S().Bilder.url(was.bild.id).then(url => { i.style.backgroundImage = `url("${url}")`; });
                g.append(i);
            } else {
                const e = S().neuesElement(was.typ, this.schirm);
                const node = S().elementBauen(e, { editor: true });
                node.style.transform = `scale(${Math.min(1, this.zoom * 1.05)})`;
                node.style.position = 'relative';
                g.append(node);
                g.style.width = `${e.b * Math.min(1, this.zoom * 1.05)}px`;
                g.style.height = `${e.h * Math.min(1, this.zoom * 1.05)}px`;
            }
            return g;
        },

        _ablageZeigen(p) {
            this.buehne.querySelector('.As-ablage-ziel')?.remove();
            if (!p || p.was.vorlage) return;
            const [b, h] = p.was.bild ? [180, 130] : S().TYPEN[p.was.typ].groesse[this.schirm === 'handy' ? 1 : 0];
            const z = el('div', 'As-ablage-ziel');
            Object.assign(z.style, { left: `${p.x - b / 2 - 12}px`, top: `${p.y - h / 2 - 12}px`, width: `${b + 24}px`, height: `${h + 24}px` });
            this.buehne.append(z);
        },

        // ------------------------------------------------------------------ Leinwand

        _ueberBuehne(x, y) {
            const r = this.sicht.getBoundingClientRect();
            return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
        },

        _ref(x, y) {
            const r = this.buehne.getBoundingClientRect();
            return { x: Math.round((x - r.left) / this.zoom), y: Math.round((y - r.top) / this.zoom) };
        },

        _hoehe() {
            const bs = S().BILDSCHIRME[this.schirm];
            if (this.schirm !== 'handy') return bs.hoehe;
            const unten = Math.max(0, ...this._liste().map(e => e.y + e.h));
            return Math.max(bs.hoehe, Math.ceil((unten + 160) / 40) * 40);
        },

        _hintergrund() {
            const r = document.documentElement.classList;
            if (this.schirm === 'handy' && r.contains('touch') && !r.contains('touch-hg')) return {};
            const video = document.querySelector('.Desktop-video-wallpaper');
            const img = document.querySelector('.Desktop-wallpaper');
            if (video && video.style.display !== 'none' && video.currentSrc) return { video: video.currentSrc };
            return { bild: img?.currentSrc || img?.src || '' };
        },

        _buehne() {
            if (!this.buehne) return;
            const bs = S().BILDSCHIRME[this.schirm];
            const hoehe = this._hoehe();
            const vorschau = this.root.classList.contains('vorschau');
            const platz = this.sicht.getBoundingClientRect();
            const rand = vorschau ? 0 : (this.touch ? 16 : 40);
            if (this.touch && this.schirm === 'handy' && !vorschau) {
                this.zoom = (platz.width - rand * 2) / bs.breite;
            } else {
                this.zoom = Math.max(0.05, Math.min((platz.width - rand * 2) / bs.breite, (platz.height - rand * 2) / (this.schirm === 'handy' ? Math.min(hoehe, 900) : hoehe)));
            }
            const breitePx = bs.breite * this.zoom;
            const links = Math.max(rand, (platz.width - breitePx) / 2);
            const oben = this.touch && this.schirm === 'handy' ? rand : Math.max(rand, (platz.height - hoehe * this.zoom) / 2);
            Object.assign(this.buehne.style, {
                width: `${bs.breite}px`, height: `${hoehe}px`, left: `${links}px`, top: `${oben}px`,
                transform: `scale(${this.zoom})`
            });
            this.buehne.style.setProperty('--z', this.zoom);
            this.buehne.style.setProperty('--raster', `${bs.raster * 4}px`);
            this.buehne.classList.toggle('mit-raster', this.rasterSicht && !vorschau);
            this.buehne.dataset.schirm = this.schirm;
            const hg = this._hintergrund();
            this.buehne.style.backgroundImage = hg.bild ? `url("${hg.bild.replace(/"/g, '%22')}")` : '';
            this.buehne.classList.toggle('ohne-hg', !hg.bild && !hg.video);
            this.sicht.style.setProperty('--buehne-unten', `${oben + hoehe * this.zoom + rand}px`);
            this.zoomText.textContent = `${Math.round(this.zoom * 100)} %`;

            const kinder = [];
            if (hg.video && this.schirm !== 'handy') {
                const v = el('video', 'As-hg-video');
                Object.assign(v, { src: hg.video, muted: true, loop: true, autoplay: true, playsInline: true });
                kinder.push(v);
            }
            this._liste().forEach(e => {
                const node = S().elementBauen(e, { editor: true });
                node.style.left = `${e.x}px`;
                node.style.top = `${e.y}px`;
                node.classList.toggle('versteckt', !e.sichtbar);
                node.classList.toggle('gesperrt', e.gesperrt);
                if (this.touch && !vorschau) {
                    const weg = el('button', 'As-weg');
                    weg.type = 'button';
                    weg.setAttribute('aria-label', T('„{1}“ entfernen', S().name(e)));
                    weg.append(svg('x'));
                    node.append(weg);
                }
                kinder.push(node);
            });
            this._system = this._systemFlaechen();
            if (!vorschau) {
                this._system.forEach(f => {
                    const n = el('div', 'As-system');
                    n.title = T('Leiste des Systems – liegt über den Widgets');
                    Object.assign(n.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.b}px`, height: `${f.h}px` });
                    kinder.push(n);
                });
            }
            if (this.schirm === 'handy' && S()._handyPlatz && !vorschau) {
                const l = el('div', 'As-platz-linie');
                l.style.top = `${S()._handyPlatz}px`;
                l.append(el('span', '', T('Bis hier passt es auf die Startseite, darunter wird verkleinert')));
                kinder.push(l);
            }
            if (!this._liste().length && !vorschau) {
                const leer = el('div', 'As-leer');
                leer.append(svg('hand', 40), el('b', '', T('Noch leer')), el('span', '', this.touch ? T('Tippe auf +, um Widgets hinzuzufügen.') : T('Zieh Widgets, Elemente oder Bilder von links hierher.')));
                kinder.push(leer);
            }
            this.buehne.replaceChildren(...kinder);
            this._zeigerWieder();
            this._rahmen();
            this._lineal();
            this.root.classList.toggle('touch-handy', this.touch && this.schirm === 'handy');
        },

        /** Leisten des Systems (Topbar, Taskleiste, Orbit-Leiste) in Referenz-Pixeln – zum Zeigen und Einrasten. */
        _systemFlaechen() {
            if (this.schirm !== 'desktop' || document.documentElement.classList.contains('touch')) return [];
            const bs = S().BILDSCHIRME.desktop;
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const s = Math.min(vw / bs.breite, vh / bs.hoehe);
            const achse = (pos, groesse, viewport, ref) => {
                const g = groesse / s;
                const mitte = pos + groesse / 2;
                if (mitte < viewport / 3) return pos / s;
                if (mitte > viewport * 2 / 3) return ref - (viewport - pos - groesse) / s - g;
                return mitte / viewport * ref - g / 2;
            };
            const orbit = document.body.classList.contains('is-orbit');
            const wahl = orbit ? '.Orbit-leiste' : '.Topbar-content, .Taskbar-content';
            return [...document.querySelectorAll(wahl)].map(n => {
                const r = n.getBoundingClientRect();
                if (!r.width || !r.height || getComputedStyle(n).visibility === 'hidden') return null;
                return { x: Math.round(achse(r.left, r.width, vw, bs.breite)), y: Math.round(achse(r.top, r.height, vh, bs.hoehe)), b: Math.round(r.width / s), h: Math.round(r.height / s) };
            }).filter(Boolean);
        },

        _lineal() {
            if (this.touch) { this.lineal.replaceChildren(); return; }
            const bs = S().BILDSCHIRME[this.schirm];
            const schritt = bs.breite >= 1000 ? 160 : 40;
            const links = parseFloat(this.buehne.style.left) || 0;
            const teile = [];
            for (let x = 0; x <= bs.breite; x += schritt) {
                const s = el('span', '', String(x));
                s.style.left = `${links + x * this.zoom}px`;
                teile.push(s);
            }
            this.lineal.replaceChildren(...teile);
        },

        _rahmen() {
            this.buehne.querySelector('.As-rahmen')?.remove();
            this.buehne.querySelectorAll('.As-el.gewaehlt').forEach(n => n.classList.remove('gewaehlt'));
            const e = this.auswahl && this._e(this.auswahl);
            this.aktionen.hidden = !e;
            if (!e || this.root.classList.contains('vorschau')) return;
            this.buehne.querySelector(`.As-el[data-id="${CSS.escape(e.id)}"]`)?.classList.add('gewaehlt');
            const r = el('div', `As-rahmen${e.gesperrt ? ' gesperrt' : ''}`);
            this._rahmenSetzen(r, e);
            const tag = el('div', 'As-tag', `${S().name(e)} · ${e.b} × ${e.h}`);
            r.append(tag);
            if (!e.gesperrt) {
                (this.touch ? ['se'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']).forEach(richtung => {
                    const g = el('i', `As-griff ${richtung}`);
                    g.dataset.r = richtung;
                    r.append(g);
                });
            }
            this.buehne.append(r);
        },

        _rahmenSetzen(r, e) {
            Object.assign(r.style, { left: `${e.x}px`, top: `${e.y}px`, width: `${e.b}px`, height: `${e.h}px` });
            if (e.drehung) r.style.transform = `rotate(${e.drehung}deg)`; else r.style.transform = '';
            const tag = r.querySelector('.As-tag');
            if (tag) tag.textContent = `${S().name(e)} · ${e.b} × ${e.h}`;
        },

        // Hilfslinien und Abstände
        _ziele(ohne) {
            const bs = S().BILDSCHIRME[this.schirm];
            const xs = [0, bs.breite / 2, bs.breite];
            const ys = this.schirm === 'handy' ? [0] : [0, bs.hoehe / 2, bs.hoehe];
            const andere = this._liste().filter(e => e.id !== ohne && e.sichtbar);
            (this._system || []).forEach(f => {
                xs.push(f.x, f.x + f.b);
                ys.push(f.y - 16, f.y + f.h + 16);   // mit etwas Luft zur Leiste
            });
            andere.forEach(e => {
                xs.push(e.x, e.x + e.b / 2, e.x + e.b);
                ys.push(e.y, e.y + e.h / 2, e.y + e.h);
            });
            return { xs, ys, andere };
        },

        _einrasten(r, art, ziele) {
            const bs = S().BILDSCHIRME[this.schirm];
            const schwelle = 7 / this.zoom;
            const raster = bs.raster;
            const linien = [];
            const fang = (kanten, liste) => {
                let best = null;
                kanten.forEach(([wert, k]) => liste.forEach(z => {
                    const diff = z - wert;
                    if (Math.abs(diff) <= schwelle && (!best || Math.abs(diff) < Math.abs(best.diff))) best = { diff, z, k };
                }));
                return best;
            };
            const rund = v => (this.d.einrasten ? Math.round(v / raster) * raster : Math.round(v));
            if (art === 'bewegen') {
                const fx = fang([[r.x, 0], [r.x + r.b / 2, 1], [r.x + r.b, 2]], ziele.xs);
                if (fx) { r.x = Math.round(r.x + fx.diff); linien.push({ x: fx.z }); } else r.x = rund(r.x);
                const fy = fang([[r.y, 0], [r.y + r.h / 2, 1], [r.y + r.h, 2]], ziele.ys);
                if (fy) { r.y = Math.round(r.y + fy.diff); linien.push({ y: fy.z }); } else r.y = rund(r.y);
            } else {
                if (art.includes('e')) {
                    const f = fang([[r.x + r.b, 0]], ziele.xs);
                    const rechts = f ? f.z : rund(r.x + r.b);
                    if (f) linien.push({ x: f.z });
                    r.b = Math.max(24, Math.round(rechts - r.x));
                }
                if (art.includes('w')) {
                    const f = fang([[r.x, 0]], ziele.xs);
                    const rechts = r.x + r.b;
                    const neu = f ? f.z : rund(r.x);
                    if (f) linien.push({ x: f.z });
                    r.x = Math.round(Math.min(neu, rechts - 24));
                    r.b = Math.round(rechts - r.x);
                }
                if (art.includes('s')) {
                    const f = fang([[r.y + r.h, 0]], ziele.ys);
                    const unten = f ? f.z : rund(r.y + r.h);
                    if (f) linien.push({ y: f.z });
                    r.h = Math.max(24, Math.round(unten - r.y));
                }
                if (art.includes('n')) {
                    const f = fang([[r.y, 0]], ziele.ys);
                    const unten = r.y + r.h;
                    const neu = f ? f.z : rund(r.y);
                    if (f) linien.push({ y: f.z });
                    r.y = Math.round(Math.min(neu, unten - 24));
                    r.h = Math.round(unten - r.y);
                }
            }
            return linien;
        },

        _hilfen(r, linien, ziele) {
            this.buehne.querySelectorAll('.As-linie, .As-abstand').forEach(n => n.remove());
            const teile = [];
            linien.forEach(l => {
                const n = el('div', `As-linie ${l.x != null ? 'senk' : 'waag'}`);
                if (l.x != null) n.style.left = `${l.x}px`; else n.style.top = `${l.y}px`;
                teile.push(n);
            });
            // nächster Nachbar: Abstand in px
            let best = null;
            ziele.andere.forEach(o => {
                const senkrechtUeber = r.y < o.y + o.h && o.y < r.y + r.h;
                const waagUeber = r.x < o.x + o.b && o.x < r.x + r.b;
                const kandidaten = [];
                if (senkrechtUeber) {
                    if (o.x >= r.x + r.b) kandidaten.push({ gap: o.x - (r.x + r.b), x1: r.x + r.b, x2: o.x, y: (Math.max(r.y, o.y) + Math.min(r.y + r.h, o.y + o.h)) / 2 });
                    if (o.x + o.b <= r.x) kandidaten.push({ gap: r.x - (o.x + o.b), x1: o.x + o.b, x2: r.x, y: (Math.max(r.y, o.y) + Math.min(r.y + r.h, o.y + o.h)) / 2 });
                }
                if (waagUeber) {
                    if (o.y >= r.y + r.h) kandidaten.push({ gap: o.y - (r.y + r.h), y1: r.y + r.h, y2: o.y, x: (Math.max(r.x, o.x) + Math.min(r.x + r.b, o.x + o.b)) / 2 });
                    if (o.y + o.h <= r.y) kandidaten.push({ gap: r.y - (o.y + o.h), y1: o.y + o.h, y2: r.y, x: (Math.max(r.x, o.x) + Math.min(r.x + r.b, o.x + o.b)) / 2 });
                }
                kandidaten.forEach(k => { if (k.gap > 0 && k.gap < 320 && (!best || k.gap < best.gap)) best = k; });
            });
            if (best) {
                const strich = el('div', `As-abstand-strich ${best.x1 != null ? 'waag' : 'senk'}`);
                const pille = el('div', 'As-abstand', `${Math.round(best.gap)} px`);
                if (best.x1 != null) {
                    Object.assign(strich.style, { left: `${best.x1}px`, top: `${best.y}px`, width: `${best.x2 - best.x1}px` });
                    Object.assign(pille.style, { left: `${(best.x1 + best.x2) / 2}px`, top: `${best.y}px` });
                } else {
                    Object.assign(strich.style, { left: `${best.x}px`, top: `${best.y1}px`, height: `${best.y2 - best.y1}px` });
                    Object.assign(pille.style, { left: `${best.x}px`, top: `${(best.y1 + best.y2) / 2}px` });
                }
                strich.classList.add('As-abstand');
                teile.push(strich, pille);
            }
            this.buehne.append(...teile);
        },

        _buehneDown(event) {
            if (event.button > 0 || this.root.classList.contains('vorschau')) return;
            const weg = event.target.closest('.As-weg');
            if (weg) {
                event.stopPropagation();
                this.entfernen(weg.closest('.As-el')?.dataset.id);
                return;
            }
            const griff = event.target.closest('.As-griff');
            const node = event.target.closest('.As-el');
            const id = griff ? this.auswahl : node?.dataset.id;
            if (!id) { this.waehlen(null); return; }
            if (!griff) this.waehlen(id);
            const e = this._e(id);
            if (!e || e.gesperrt) return;
            event.preventDefault();
            const art = griff ? griff.dataset.r : 'bewegen';
            const start = { x: event.clientX, y: event.clientY, e: { x: e.x, y: e.y, b: e.b, h: e.h } };
            const ziele = this._ziele(id);
            const vorher = JSON.stringify(this.d);
            let bewegt = false;
            const knoten = this.buehne.querySelector(`.As-el[data-id="${CSS.escape(id)}"]`);
            const rahmen = this.buehne.querySelector('.As-rahmen');
            const move = ev => {
                const dx = (ev.clientX - start.x) / this.zoom;
                const dy = (ev.clientY - start.y) / this.zoom;
                if (!bewegt && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
                if (!bewegt) {
                    bewegt = true;
                    this._zieht = true;
                    this.root.classList.add('zieht');
                    knoten?.classList.add('zieht');
                }
                const r = { ...start.e };
                if (art === 'bewegen') { r.x += dx; r.y += dy; } else {
                    if (art.includes('e')) r.b = start.e.b + dx;
                    if (art.includes('s')) r.h = start.e.h + dy;
                    if (art.includes('w')) { r.x = start.e.x + dx; r.b = start.e.b - dx; }
                    if (art.includes('n')) { r.y = start.e.y + dy; r.h = start.e.h - dy; }
                    if (ev.shiftKey && art.length === 2) {
                        const f = Math.max(r.b / start.e.b, r.h / start.e.h);
                        r.b = start.e.b * f; r.h = start.e.h * f;
                        if (art.includes('w')) r.x = start.e.x + start.e.b - r.b;
                        if (art.includes('n')) r.y = start.e.y + start.e.h - r.h;
                    }
                }
                const linien = ev.altKey ? [] : this._einrasten(r, art, ziele);
                if (ev.altKey) Object.keys(r).forEach(k => { r[k] = Math.round(r[k]); });
                Object.assign(e, r);
                this._klemmen(e);
                if (knoten) Object.assign(knoten.style, { left: `${e.x}px`, top: `${e.y}px`, width: `${e.b}px`, height: `${e.h}px` });
                if (rahmen) this._rahmenSetzen(rahmen, e);
                this._hilfen(e, linien, ziele);
                if (this.touch) this.muell.classList.toggle('drueber', this._ueberMuell(ev.clientX, ev.clientY));
                this._zahlenFeld(e);
            };
            const ende = ev => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', ende);
                window.removeEventListener('pointercancel', ende);
                this._zieht = false;
                if (this._aussenWartet) window.setTimeout(() => this._vonAussen(), 0);
                this.root.classList.remove('zieht');
                this.muell.classList.remove('drueber');
                this.buehne.querySelectorAll('.As-linie, .As-abstand').forEach(n => n.remove());
                if (!bewegt) {
                    // am Handy: zweites Antippen öffnet die Eigenschaften
                    if (this.touch && this._letzterTipp === id && Date.now() - this._tippZeit < 600) this._blattEigenschaften();
                    this._letzterTipp = id;
                    this._tippZeit = Date.now();
                    return;
                }
                if (this.touch && ev?.type === 'pointerup' && this._ueberMuell(ev.clientX, ev.clientY)) {
                    this.d = JSON.parse(vorher);
                    this.entfernen(id);
                    navigator.vibrate?.(20);
                    return;
                }
                if (JSON.stringify(this.d) !== vorher) {
                    this.verlauf.push(vorher);
                    if (this.verlauf.length > 80) this.verlauf.shift();
                    this.zukunft = [];
                    this._speichern();
                }
                this._alles();
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', ende);
            window.addEventListener('pointercancel', ende);
        },

        _ueberMuell(x, y) {
            const r = this.muell.getBoundingClientRect();
            return r.width > 0 && x >= r.left - 20 && x <= r.right + 20 && y >= r.top - 20 && y <= r.bottom + 30;
        },

        // ------------------------------------------------------------------ Eigenschaften

        _zahlenFeld(e) {
            (this._panelImBlatt || this.panelRoot).querySelectorAll('[data-feld]').forEach(f => {
                if (document.activeElement !== f) f.value = String(Math.round(e[f.dataset.feld]));
            });
        },

        _karte(titel, ...kinder) {
            const k = el('div', 'As-karte');
            if (titel) k.append(el('span', 'As-lbl', titel));
            k.append(...kinder.filter(Boolean));
            return k;
        },

        _zeile(name, ...rechts) {
            const z = el('div', 'As-zeile');
            z.append(el('span', '', name), ...rechts);
            return z;
        },

        _regler(name, wert, min, max, einheit, fn) {
            const wrap = el('div', 'As-regler-wrap');
            const anzeige = el('span', 'As-wert', `${wert}${einheit}`);
            const r = el('input', 'As-regler');
            Object.assign(r, { type: 'range', min, max, step: 1, value: wert });
            r.setAttribute('aria-label', name);
            const fuellen = () => r.style.setProperty('--anteil', `${(r.value - min) / (max - min) * 100}%`);
            fuellen();
            let vorher = null;
            r.addEventListener('pointerdown', () => { vorher = JSON.stringify(this.d); });
            r.addEventListener('input', () => {
                anzeige.textContent = `${r.value}${einheit}`;
                fuellen();
                fn(Number(r.value), false);
            });
            r.addEventListener('change', () => {
                if (vorher && vorher !== JSON.stringify(this.d)) { this.verlauf.push(vorher); this.zukunft = []; }
                vorher = null;
                fn(Number(r.value), true);
            });
            wrap.append(this._zeile(name, anzeige), r);
            return wrap;
        },

        /** Live-Änderung (Regler): nur dieses Element neu zeichnen, beim Loslassen speichern. */
        _live(id, fn, fertig) {
            const e = this._e(id);
            if (!e) return;
            fn(e);
            if (fertig) { this._speichern(); this._buehne(); this._minis(); this._kopf(); return; }
            const node = this.buehne.querySelector(`.As-el[data-id="${CSS.escape(id)}"]`);
            if (node) {
                const neu = S().elementBauen(e, { editor: true });
                neu.style.left = `${e.x}px`;
                neu.style.top = `${e.y}px`;
                neu.className = node.className;
                [...node.querySelectorAll(':scope > .As-weg')].forEach(w => neu.append(w));
                node.replaceWith(neu);
            }
        },

        _panel() {
            if (!this.panelRoot) return;
            const e = this.auswahl && this._e(this.auswahl);
            if (this._blattArt === 'eigenschaften' && !e) this._blattZu();
            const ziel = this._blattArt === 'eigenschaften' && this._panelImBlatt ? this._panelImBlatt : this.panelRoot;
            const teile = [];
            if (!e) {
                const bs = S().BILDSCHIRME[this.schirm];
                teile.push(this._zeileTitel(T(bs.name)));
                teile.push(this._karte(T('Bildschirm'),
                    el('p', 'As-info', T({ desktop: 'Erscheint auf dem Desktop – über dem Hintergrund, unter den Fenstern. Auf anderen Bildschirmgrößen bleiben Widgets an ihrer Kante.', handy: 'Erscheint als Fläche auf der Startseite deines Handys. Lange drauf drücken öffnet den Editor.', tv: 'Erscheint im TV-Modus über dem Hintergrund.' }[this.schirm])),
                    this._zeile(T('Am Raster ausrichten'), schalter(this.d.einrasten, an => this.aendern(d => { d.einrasten = an; }), T('Am Raster ausrichten'))),
                    this._liste().length ? knopf('As-btn o gefahr', 'trash', T('Alles entfernen'), async () => {
                        const ok = window.Popup?.confirm ? await window.Popup.confirm(T('Alle Elemente von „{1}“ entfernen?', T(bs.name)), { title: 'Astrie Studio' }) : window.confirm(T('Alle Elemente entfernen?'));
                        if (ok) this.aendern(d => { d.bildschirme[this.schirm].elemente = []; }, { toast: T('Alles entfernt') });
                    }) : null
                ));
                ziel.replaceChildren(...teile);
                return;
            }
            const t = S().TYPEN[e.typ];
            const mehr = knopf('As-ib', 'dots', T('Mehr'), event => {
                const r = event.currentTarget.getBoundingClientRect();
                this._menue(r.right, r.bottom + 4, this._elementMenue(e), true);
            });
            teile.push(this._zeileTitel(S().name(e), mehr));

            // Position & Größe
            const zahlen = el('div', 'As-zahlen');
            [['x', 'X'], ['y', 'Y'], ['b', 'B'], ['h', 'H']].forEach(([key, name]) => {
                const l = el('label', 'As-zahl');
                const f = el('input');
                Object.assign(f, { type: 'number', value: String(Math.round(e[key])), step: 1 });
                f.dataset.feld = key;
                f.setAttribute('aria-label', name);
                f.disabled = e.gesperrt;
                f.addEventListener('change', () => {
                    const v = Number(f.value);
                    if (!Number.isFinite(v)) return;
                    this.setzen(e.id, x => { x[key] = key === 'b' || key === 'h' ? Math.max(24, Math.round(v)) : Math.round(v); this._klemmen(x); });
                });
                l.append(el('span', '', name), f);
                zahlen.append(l);
            });
            teile.push(this._karte(T('Position & Größe'), zahlen,
                this._regler(T('Drehung'), Math.round(e.drehung), -45, 45, '°', (v, fertig) => this._live(e.id, x => { x.drehung = v; }, fertig)),
                this._zeile(T('Am Raster ausrichten'), schalter(this.d.einrasten, an => this.aendern(d => { d.einrasten = an; }), T('Am Raster ausrichten')))));

            // Inhalt (je Art)
            const inhalt = this._optionen(e, t);
            if (inhalt.length) teile.push(this._karte(T('Inhalt'), ...inhalt));

            // Aussehen
            const farben = el('div', 'As-farben');
            S().FARBEN.forEach(f => {
                const b = el('button', `As-farbe${e.stil.farbe === f ? ' an' : ''}`);
                b.type = 'button';
                b.style.background = f;
                b.setAttribute('aria-label', f);
                b.addEventListener('click', () => this.setzen(e.id, x => { x.stil.farbe = f; }));
                farben.append(b);
            });
            const eigene = el('input', 'As-farbe-eigen');
            eigene.type = 'color';
            eigene.value = /^#/.test(e.stil.farbe) ? e.stil.farbe : '#d7b6ff';
            eigene.setAttribute('aria-label', T('Eigene Farbe'));
            eigene.addEventListener('change', () => this.setzen(e.id, x => { x.stil.farbe = eigene.value; }));
            farben.append(eigene);
            teile.push(this._karte(T('Aussehen'),
                this._zeile(T('Glas-Karte'), schalter(e.stil.flaeche, an => this.setzen(e.id, x => { x.stil.flaeche = an; }), T('Glas-Karte'))),
                e.stil.flaeche ? this._regler(T('Glas-Unschärfe'), e.stil.glas, 0, 30, '', (v, fertig) => this._live(e.id, x => { x.stil.glas = v; }, fertig)) : null,
                this._regler(T('Ecken'), e.stil.ecken, 0, 60, ' px', (v, fertig) => this._live(e.id, x => { x.stil.ecken = v; }, fertig)),
                this._regler(T('Deckkraft'), Math.round(e.stil.deckkraft * 100), 15, 100, ' %', (v, fertig) => this._live(e.id, x => { x.stil.deckkraft = v / 100; }, fertig)),
                this._zeile(T('Farbe aus Hintergrund'), schalter(e.stil.farbe === 'auto', an => this.setzen(e.id, x => { x.stil.farbe = an ? 'auto' : S().FARBEN[0]; }), T('Farbe aus Hintergrund'))),
                farben,
                this._zeile(T('Im Kiai pulsieren'), schalter(e.stil.kiai, an => this.setzen(e.id, x => { x.stil.kiai = an; }), T('Im Kiai pulsieren')))));
            ziel.replaceChildren(...teile);
        },

        _zeileTitel(text, ...rechts) {
            const z = el('div', 'As-panel-titel');
            z.append(Object.assign(el('b', '', text), { translate: false }), ...rechts);
            return z;
        },

        _optionen(e, t) {
            const teile = [];
            if (e.typ === 'bild' || e.typ === 'collage') {
                const reihe = el('div', 'As-opt-bilder');
                const ids = e.typ === 'bild' ? [e.daten.bild] : (e.daten.bilder || []);
                ids.filter(Boolean).forEach(id => {
                    const i = el('i');
                    S().Bilder.url(id).then(url => { if (url) i.style.backgroundImage = `url("${url}")`; });
                    reihe.append(i);
                });
                teile.push(reihe, knopf('As-btn o', 'img', e.typ === 'bild' ? T('Anderes Bild') : T('Bilder wählen'), () => this._blattBilder({ fuer: e.id })));
            }
            (t.optionen || []).forEach(o => {
                const wert = e.daten[o.key] ?? o.standard;
                if (o.art === 'schalter') {
                    teile.push(this._zeile(T(o.name), schalter(wert !== false && wert !== undefined ? Boolean(wert) : false, an => this.setzen(e.id, x => { x.daten[o.key] = an; }), T(o.name))));
                } else if (o.art === 'text' || o.art === 'textfeld') {
                    const l = el('label', 'As-feld');
                    const f = el(o.art === 'text' ? 'input' : 'textarea');
                    f.value = wert ?? '';
                    f.maxLength = o.art === 'text' ? 60 : 600;
                    if (o.platzhalter) f.placeholder = T(o.platzhalter);
                    f.setAttribute('translate', 'no');
                    f.addEventListener('input', () => this._live(e.id, x => { x.daten[o.key] = f.value; }, false));
                    let vorher = null;
                    f.addEventListener('focus', () => { vorher = JSON.stringify(this.d); });
                    f.addEventListener('change', () => {
                        if (vorher && vorher !== JSON.stringify(this.d)) { this.verlauf.push(vorher); this.zukunft = []; }
                        this._live(e.id, x => { x.daten[o.key] = f.value; }, true);
                    });
                    l.append(el('span', '', T(o.name)), f);
                    if (o.hinweis) l.append(el('small', 'As-info', T(o.hinweis)));
                    teile.push(l);
                } else if (o.art === 'wahl') {
                    const l = el('label', 'As-feld');
                    const s = el('select');
                    const werte = typeof o.werte === 'function' ? o.werte() : o.werte;
                    werte.forEach(([v, n]) => { const opt = el('option', '', T(n)); opt.value = v; s.append(opt); });
                    s.value = wert ?? werte[0]?.[0] ?? '';
                    s.addEventListener('change', () => this.setzen(e.id, x => { x.daten[o.key] = s.value; }));
                    l.append(el('span', '', T(o.name)), s);
                    teile.push(l);
                } else if (o.art === 'regler') {
                    teile.push(this._regler(T(o.name), Number(wert) || o.standard, o.min, o.max, o.einheit ? ` ${o.einheit}` : '', (v, fertig) => this._live(e.id, x => { x.daten[o.key] = v; }, fertig)));
                }
            });
            return teile;
        },

        _elementMenue(e) {
            return [
                { text: T('Duplizieren'), icon: 'copy', los: () => this.duplizieren(e.id) },
                { text: T('Ganz nach vorn'), icon: 'front', los: () => this.ebene(e.id, 'vorn') },
                { text: T('Ganz nach hinten'), icon: 'back', los: () => this.ebene(e.id, 'hinten') },
                { text: e.gesperrt ? T('Entsperren') : T('Sperren'), icon: e.gesperrt ? 'unlock' : 'lock', los: () => this.setzen(e.id, x => { x.gesperrt = !x.gesperrt; }) },
                { text: e.sichtbar ? T('Ausblenden') : T('Einblenden'), icon: e.sichtbar ? 'eyeoff' : 'eye', los: () => this.setzen(e.id, x => { x.sichtbar = !x.sichtbar; }) },
                { text: T('Entfernen'), icon: 'trash', gefahr: true, los: () => this.entfernen(e.id) }
            ];
        },

        _ebenenListe() {
            if (!this.ebenenRoot) return;
            const liste = [...this._liste()].reverse();
            const kinder = [el('span', 'As-lbl', T('Ebenen'))];
            if (!liste.length) kinder.push(el('p', 'As-info', T('Noch keine Elemente.')));
            liste.forEach(e => {
                const z = el('div', `As-ebene-z${e.id === this.auswahl ? ' an' : ''}${e.sichtbar ? '' : ' aus'}`);
                z.tabIndex = 0;
                z.draggable = !this.touch;
                z.dataset.id = e.id;
                z.append(svg(S().TYPEN[e.typ].icon), Object.assign(el('span', 'As-ebene-name', S().name(e)), { translate: false }));
                const auge = knopf('As-ib klein', e.sichtbar ? 'eye' : 'eyeoff', e.sichtbar ? T('Ausblenden') : T('Einblenden'), event => { event.stopPropagation(); this.setzen(e.id, x => { x.sichtbar = !x.sichtbar; }); });
                const schloss = knopf(`As-ib klein${e.gesperrt ? ' an' : ''}`, e.gesperrt ? 'lock' : 'unlock', e.gesperrt ? T('Entsperren') : T('Sperren'), event => { event.stopPropagation(); this.setzen(e.id, x => { x.gesperrt = !x.gesperrt; }); });
                z.append(auge, schloss);
                z.addEventListener('click', () => this.waehlen(e.id));
                z.addEventListener('keydown', event => { if (event.key === 'Enter') this.waehlen(e.id); });
                z.addEventListener('dragstart', event => { event.dataTransfer.setData('text/x-astrie-ebene', e.id); event.dataTransfer.effectAllowed = 'move'; });
                z.addEventListener('dragover', event => { if ([...event.dataTransfer.types].includes('text/x-astrie-ebene')) { event.preventDefault(); z.classList.add('ziel'); } });
                z.addEventListener('dragleave', () => z.classList.remove('ziel'));
                z.addEventListener('drop', event => {
                    z.classList.remove('ziel');
                    const von = event.dataTransfer.getData('text/x-astrie-ebene');
                    if (!von || von === e.id) return;
                    event.preventDefault();
                    this.aendern(d => {
                        const l = d.bildschirme[this.schirm].elemente;
                        const i = l.findIndex(x => x.id === von);
                        const [x] = l.splice(i, 1);
                        const ziel = l.findIndex(y => y.id === e.id);
                        l.splice(ziel + 1, 0, x);   // Liste oben = vorn → hinter das Ziel im Array = davor in der Anzeige
                    });
                });
                kinder.push(z);
            });
            this.ebenenRoot.replaceChildren(...kinder);
        },

        // ------------------------------------------------------------------ Minis, Toast, Menü, Vorschau

        _minis() {
            if (!this.minisRoot || this.touch) return;
            const hg = this._hintergrund();
            this.minisRoot.replaceChildren(...Object.entries(S().BILDSCHIRME).map(([id, bs]) => {
                const k = el('button', `As-mini${id === this.schirm ? ' an' : ''}`);
                k.type = 'button';
                const hoehe = id === 'handy' ? 94 : Math.round(94 * bs.hoehe / bs.breite * (id === 'handy' ? 1 : 1.6));
                const breite = id === 'handy' ? 52 : 150;
                const s = el('div', 'As-mini-s');
                s.style.cssText = `width:${breite}px;height:${id === 'handy' ? 94 : Math.min(94, hoehe)}px;${hg.bild ? `background-image:url("${hg.bild.replace(/"/g, '%22')}")` : ''}`;
                const f = breite / bs.breite;
                this.d.bildschirme[id].elemente.filter(e => e.sichtbar).forEach(e => {
                    const i = el('i');
                    i.style.cssText = `left:${e.x * f}px;top:${e.y * f}px;width:${Math.max(3, e.b * f)}px;height:${Math.max(3, e.h * f)}px`;
                    s.append(i);
                });
                k.append(s, el('span', '', T(bs.name)));
                k.addEventListener('click', () => this.schirmWaehlen(id));
                return k;
            }));
        },

        // ------------------------------------------------------------------ Zusammen gestalten: Leute und Zeiger

        _zusammenBinden() {
            if (this._zusammenGebunden) return;
            this._zusammenGebunden = true;
            this._zeiger = new Map();
            let zuletzt = 0;
            let raus = false;
            this.sicht.addEventListener('pointermove', ev => {
                if (!window.Zusammen?.raum || Date.now() - zuletzt < 70) return;
                zuletzt = Date.now();
                raus = false;
                const p = this._ref(ev.clientX, ev.clientY);
                Zusammen.studioZeiger?.({ s: this.schirm, x: p.x, y: p.y, w: this.auswahl });
            });
            this.sicht.addEventListener('pointerleave', () => {
                if (!window.Zusammen?.raum || raus) return;
                raus = true;
                Zusammen.studioZeiger?.({ s: this.schirm, x: null, y: null, w: this.auswahl });
            });
            window.addEventListener('astrie-zusammen', ev => {
                const d = ev.detail || {};
                if (d.typ === 'zeiger') this._fremdZeiger(d);
                else if (['leute', 'raum', 'rein', 'verlassen'].includes(d.typ)) this._leuteZeigen();
            });
        },

        _leuteZeigen() {
            if (!this.leuteRoot) return;
            const Z = window.Zusammen;
            const leute = Z?.raum ? Z.anwesend() : [];
            this.leuteRoot.hidden = !leute.length;
            if (!leute.length) { this._zeiger?.forEach(z => z.node.remove()); this._zeiger?.clear(); this._fremdWahl(); return; }
            const alle = [Z.ich(), ...leute];
            const ava = p => {
                const a = el('i', 'As-ava');
                a.style.setProperty('--c', p.farbe || '#888');
                if (p.bild) { const img = el('img'); img.src = p.bild; img.alt = ''; a.append(img); } else a.textContent = String(p.name || '?').slice(0, 1).toUpperCase();
                return a;
            };
            this.leuteRoot.replaceChildren(...alle.slice(0, 3).map(ava), ...(alle.length > 3 ? [el('i', 'As-ava mehr', `+${alle.length - 3}`)] : []));
            this.leuteRoot.title = T('Zusammen gestalten · Raum {1}', Z.raum.code);
            this.leuteRoot.setAttribute('translate', 'no');
        },

        _fremdZeiger(d) {
            if (!this.offen || !this._zeiger) return;
            let z = this._zeiger.get(d.id);
            const weg = () => { z?.node.remove(); this._zeiger.delete(d.id); this._fremdWahl(); };
            if (!d.s || d.x == null) { if (z) { z.x = null; z.w = d.w; z.node.remove(); } }
            if (!z) {
                const node = el('div', 'As-cursor');
                node.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 3l7 18 2.5-7.5L21 11z"/></svg>';
                const name = el('span', '', d.name);
                name.setAttribute('translate', 'no');
                node.append(name);
                z = { node };
                this._zeiger.set(d.id, z);
            }
            Object.assign(z, { s: d.s, x: d.x, y: d.y, w: d.w, farbe: d.farbe, name: d.name });
            z.node.style.setProperty('--c', d.farbe);
            z.node.lastChild.textContent = d.name;
            window.clearTimeout(z.timer);
            z.timer = window.setTimeout(weg, 8000);
            this._zeigerWieder();
        },

        _zeigerWieder() {
            if (!this._zeiger) return;
            this._zeiger.forEach(z => {
                const hier = z.s === this.schirm && z.x != null && !this.root.classList.contains('vorschau');
                if (!hier) { z.node.remove(); return; }
                z.node.style.left = `${z.x}px`;
                z.node.style.top = `${z.y}px`;
                if (z.node.parentNode !== this.buehne) this.buehne.append(z.node);
            });
            this._fremdWahl();
        },

        /** Was die anderen gerade gewählt haben: Rahmen in ihrer Farbe. */
        _fremdWahl() {
            if (!this.buehne) return;
            this.buehne.querySelectorAll('.As-el.fremd').forEach(n => { n.classList.remove('fremd'); n.style.removeProperty('--fremd'); });
            this._zeiger?.forEach(z => {
                if (z.s !== this.schirm || !z.w) return;
                const n = this.buehne.querySelector(`.As-el[data-id="${CSS.escape(z.w)}"]`);
                if (!n) return;
                n.classList.add('fremd');
                n.style.setProperty('--fremd', z.farbe);
            });
        },

        _toast(text, mitRueck = false) {
            const t = this.toastRoot;
            t.replaceChildren(svg('check'), el('span', '', text));
            if (mitRueck) t.append(knopf('As-link', '', T('Rückgängig'), () => { this.rueckgaengig(); t.hidden = true; }));
            t.hidden = false;
            t.classList.remove('rein');
            void t.offsetWidth;
            t.classList.add('rein');
            window.clearTimeout(this._toastTimer);
            this._toastTimer = window.setTimeout(() => { t.hidden = true; }, 4200);
        },

        _menue(x, y, punkte, rechtsbuendig = false) {
            this._menueZu();
            const m = el('div', 'As-menue');
            m.setAttribute('role', 'menu');
            punkte.forEach(p => {
                const b = knopf(`As-menue-p${p.gefahr ? ' gefahr' : ''}`, p.icon, p.text, () => { this._menueZu(); p.los(); });
                b.setAttribute('role', 'menuitem');
                m.append(b);
            });
            this.root.append(m);
            const r = m.getBoundingClientRect();
            m.style.left = `${Math.max(8, Math.min(window.innerWidth - r.width - 8, rechtsbuendig ? x - r.width : x))}px`;
            m.style.top = `${Math.max(8, Math.min(window.innerHeight - r.height - 8, y))}px`;
            m.querySelector('button')?.focus();
            this._menueOffen = m;
            const weg = event => { if (!m.contains(event.target)) this._menueZu(); };
            window.setTimeout(() => document.addEventListener('pointerdown', weg, { capture: true }), 0);
            this._menueWeg = weg;
        },

        _menueZu() {
            this._menueOffen?.remove();
            this._menueOffen = null;
            if (this._menueWeg) document.removeEventListener('pointerdown', this._menueWeg, { capture: true });
            this._menueWeg = null;
        },

        vorschau(an) {
            this.root.classList.toggle('vorschau', an);
            if (an) this.waehlen(null);
            this._buehne();
            ton(an ? 'menu-open' : 'menu-close');
        },

        _taste(event) {
            if (!this.offen) return;
            const feld = event.target.closest?.('input, textarea, select, [contenteditable="true"]');
            if (event.key === 'Escape') {
                if (this._menueOffen) { this._menueZu(); event.stopImmediatePropagation(); return; }
                if (this._blattArt) { this._blattZu(); event.stopImmediatePropagation(); return; }
                if (this.root.classList.contains('vorschau')) { this.vorschau(false); event.stopImmediatePropagation(); return; }
                if (this.auswahl && !feld) { this.waehlen(null); event.stopImmediatePropagation(); return; }
                if (!feld) { this.schliessen(); event.stopImmediatePropagation(); }
                return;
            }
            if (feld) return;
            const strg = event.ctrlKey || event.metaKey;
            if (strg && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) this.wiederholen(); else this.rueckgaengig(); return; }
            if (strg && event.key.toLowerCase() === 'y') { event.preventDefault(); this.wiederholen(); return; }
            const e = this.auswahl && this._e(this.auswahl);
            if (!e) return;
            if (strg && event.key.toLowerCase() === 'd') { event.preventDefault(); this.duplizieren(); return; }
            if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); this.entfernen(); return; }
            const schritt = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
            if (schritt && !e.gesperrt) {
                event.preventDefault();
                const n = event.shiftKey ? 10 : 1;
                this.setzen(e.id, x => { x.x += schritt[0] * n; x.y += schritt[1] * n; this._klemmen(x); });
            }
        },

        // ------------------------------------------------------------------ Blätter (Handy)

        _blatt(art, titel, ...kinder) {
            this._blattArt = art;
            const ebene = this.blattRoot;
            const schleier = el('div', 'As-schleier');
            schleier.addEventListener('click', () => this._blattZu());
            const b = el('div', `As-blatt As-blatt-${art}`);
            const griff = el('div', 'As-griff-blatt');
            b.append(griff);
            if (titel) b.append(titel);
            b.append(...kinder.filter(Boolean));
            ebene.replaceChildren(schleier, b);
            ebene.hidden = false;
            // nach unten wischen schließt
            let start = null;
            griff.addEventListener('pointerdown', event => { start = event.clientY; griff.setPointerCapture(event.pointerId); });
            griff.addEventListener('pointermove', event => { if (start != null) b.style.transform = `translateY(${Math.max(0, event.clientY - start)}px)`; });
            griff.addEventListener('pointerup', event => { if (start != null && event.clientY - start > 80) this._blattZu(); else b.style.transform = ''; start = null; });
        },

        _blattZu() {
            if (!this.blattRoot) return;
            this._blattArt = null;
            this._panelImBlatt = null;
            this.blattRoot.hidden = true;
            this.blattRoot.replaceChildren();
        },

        _blattBibliothek(tab = this._blattTab || 'widgets') {
            this._blattTab = tab;
            const tabs = el('div', 'As-tabs');
            [['widgets', 'Widgets', ''], ['elemente', 'Elemente', ''], ['bilder', 'Bilder', 'img']].forEach(([id, name, icon]) => {
                const b = knopf(`As-chip${id === tab ? ' an' : ''}`, icon, name, () => (id === 'bilder' ? this._blattBilder() : this._blattBibliothek(id)));
                tabs.append(b);
            });
            const reihe = el('div', 'As-reihe');
            BIBLIOTHEK[tab].forEach(typ => reihe.append(this._kachel(typ)));
            this._blatt('bibliothek', null, tabs, reihe, el('p', 'As-blatt-hinweis', T('Gedrückt halten & aufs Display ziehen')));
        },

        _blattEigenschaften() {
            const e = this.auswahl && this._e(this.auswahl);
            if (!e) return;
            const inhalt = el('div', 'As-blatt-scroll');
            this._blatt('eigenschaften', null, inhalt);
            this._panelImBlatt = inhalt;
            this._panel();
        },

        /** Bilder vom Handy: Mehrfachauswahl mit Nummern, Privat-Schalter, Collage oder einzeln hinzufügen. */
        _blattBilder({ fuer = null } = {}) {
            const gewaehlt = this._bilderWahl || (this._bilderWahl = []);
            if (fuer !== null) { this._bilderFuer = fuer; gewaehlt.length = 0; }
            const ziel = this._bilderFuer && this._e(this._bilderFuer);
            if (ziel && !gewaehlt.length) {
                (ziel.typ === 'bild' ? [ziel.daten.bild] : (ziel.daten.bilder || [])).filter(Boolean).forEach(id => gewaehlt.push(id));
            }
            let privat = false;
            const kopf = el('div', 'As-blatt-kopf');
            const zahl = el('span', 'As-chip an As-gewaehlt');
            kopf.append(el('b', '', T('Bilder vom Gerät')), zahl);
            const filter = el('div', 'As-tabs');
            const zurueck = knopf('As-chip', '', T('Widgets'), () => this._blattBibliothek('widgets'));
            const alle = knopf('As-chip an', 'img', T('Alle'), null);
            const holen = knopf('As-chip', 'plus', T('Vom Gerät holen'), () => {
                this._nachImport = neue => { neue.forEach(b => { if (gewaehlt.length < 4 && !gewaehlt.includes(b.id)) gewaehlt.push(b.id); }); };
                this.dateiFeld.click();
            });
            if (!ziel) filter.append(zurueck);
            filter.append(alle, holen);
            const raster = el('div', 'As-wahl-raster');
            const knoepfe = el('div', 'As-blatt-knoepfe');
            const collage = knopf('As-btn o', '', T('Collage'), () => fertig(true));
            const los = knopf('As-btn f', 'plus', '', () => fertig(false));
            knoepfe.append(collage, los);
            const zeichnen = () => {
                zahl.textContent = T('{1} gewählt', gewaehlt.length);
                zahl.hidden = !gewaehlt.length;
                raster.replaceChildren(...this._bilder.map(b => {
                    const k = el('button', 'As-wahl-k');
                    k.type = 'button';
                    k.setAttribute('aria-label', b.name);
                    S().Bilder.url(b.id).then(url => { if (url) k.style.backgroundImage = `url("${url}")`; });
                    const n = gewaehlt.indexOf(b.id);
                    if (n >= 0) { k.classList.add('an'); k.append(el('i', 'As-nr', String(n + 1))); }
                    if (b.privat) { const s = el('i', 'As-schloss'); s.append(svg('lock')); k.append(s); }
                    k.addEventListener('click', () => {
                        const i = gewaehlt.indexOf(b.id);
                        if (i >= 0) gewaehlt.splice(i, 1);
                        else if (ziel?.typ === 'bild') { gewaehlt.length = 0; gewaehlt.push(b.id); } else if (gewaehlt.length < 4) gewaehlt.push(b.id);
                        else this._toast(T('Höchstens 4 Bilder auf einmal.'));
                        zeichnen();
                    });
                    return k;
                }));
                if (!this._bilder.length) raster.append(el('p', 'As-info', T('Noch keine Bilder. Hol welche vom Gerät – sie bleiben lokal.')));
                collage.hidden = Boolean(ziel && ziel.typ === 'bild');
                collage.disabled = gewaehlt.length < 2;
                los.disabled = !gewaehlt.length;
                los.replaceChildren(svg(ziel ? 'check' : 'plus'), el('span', '', ziel ? T('Übernehmen') : T('{1} hinzufügen', gewaehlt.length)));
            };
            const fertig = async alsCollage => {
                const ids = [...gewaehlt];
                if (privat) await Promise.all(ids.map(id => S().Bilder.setzen(id, { privat: true })));
                gewaehlt.length = 0;
                this._bilderFuer = null;
                this._blattZu();
                if (ziel) {
                    this.setzen(ziel.id, x => { if (x.typ === 'bild') x.daten.bild = ids[0]; else x.daten.bilder = ids.slice(0, 4); });
                    return;
                }
                if (alsCollage) this.hinzufuegen('collage', null, { bilder: ids.slice(0, 4) });
                else ids.forEach((id, i) => { const b = this._bilder.find(x => x.id === id); if (b) this._bildElement(b, this.schirm === 'handy' ? { x: 200, y: 140 + i * 40 } : null); });
            };
            const exif = el('div', 'As-opt-zeile');
            const exifIc = el('span', 'As-opt-ic ok');
            exifIc.append(svg('shield'));
            const exifT = el('div', '');
            exifT.append(el('b', '', T('Ort & Kameradaten entfernen')), el('small', '', T('immer an')));
            const exifSw = schalter(true, () => {}, T('Ort & Kameradaten entfernen'));
            exifSw.disabled = true;
            exif.append(exifIc, exifT, exifSw);
            const priv = el('div', 'As-opt-zeile');
            const privIc = el('span', 'As-opt-ic');
            privIc.append(svg('lock'));
            const privT = el('div', '');
            privT.append(el('b', '', T('Als privat markieren')), el('small', '', T('wird nie mitgeteilt')));
            const privSw = schalter(false, an => { privat = an; privSw.classList.toggle('an', an); privSw.setAttribute('aria-checked', String(an)); }, T('Als privat markieren'));
            priv.append(privIc, privT, privSw);
            const optionen = el('div', 'As-opt-karte');
            optionen.append(exif, priv);
            this._blatt('bilder', kopf, filter, raster, optionen, knoepfe);
            zeichnen();
            this._bilderNeuZeichnen = zeichnen;
        }
    };

    E.hilfen = { knopf, schalter, klon, ton, BIBLIOTHEK };
    window.StudioEditor = E;
})();
