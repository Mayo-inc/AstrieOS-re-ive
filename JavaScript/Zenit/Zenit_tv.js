/* Zenit am TV (Mockup „Zenit am TV“, Dezember 2026): Kacheln auf dem Big Screen, gesteuert mit Controller oder
 * Fernbedienung. Ein Knopf öffnet das Zenit-Rad; mit dem Stick zeigt man auf eine Aktion, A startet sie.
 *
 *   Y (bzw. △ / X)        Zenit-Rad öffnen – oder Fernbedienung: OK lange drücken (Einstellungen → Tastenkürzel)
 *   Stick / Steuerkreuz   im Rad zeigen          A  ausführen          B  zurück
 *   LB / RB               Arbeitsfläche ← →      X  Kachel-Übersicht   ≡  Quake-Konsole
 *   rechter Stick drücken Bildschirmtastatur für die Kachel
 * Mit Tastatur geht am TV alles wie am Desktop (zweimal Strg). Läuft, wenn der TV-Modus an und Zenit gewählt ist;
 * das Kachel-Layout selbst kommt aus Zenit.js. Aussehen: ui/Ui_css/Zenit.css (Zr-…). */
(() => {
    'use strict';

    const T = (text, ...werte) => window.Sprache?.t?.(text, ...werte) ?? werte.reduce((t, w, i) => t.replaceAll(`{${i + 1}}`, w), text);
    const K = () => window.Kuerzel;
    const Z = () => window.Zenit;
    const WM = () => window.WindowManager;
    const C = () => window.Controller;
    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const ton = name => { if (typeof Sound !== 'undefined') Sound.play(name); };
    const icon = name => window.ZenitIcon?.(name) || el('i');

    // Im Uhrzeigersinn ab oben (wie im Mockup)
    const RAD = [
        { id: 'konsole', name: 'Konsole' },
        { id: 'quake', name: 'Quake' },
        { id: 'vollbild', name: 'Vollbild' },
        { id: 'schliessen', name: 'Schließen', frage: 'Kachel schließen?' },
        { id: 'run', name: 'Ausführen', frage: 'Run Anything' },
        { id: 'tastatur', name: 'Tastatur', icon: 'kuerzel', frage: 'In die Kachel tippen' },
        { id: 'uebersicht', name: 'Übersicht', frage: 'Alle Kacheln' },
        { id: 'handy', name: 'Handy koppeln', frage: 'Handy als Tastatur verbinden' }
    ];
    const OK_HALTEN_MS = 550;

    const ZenitTV = {
        offen: false,
        wahl: 0,

        aktiv() {
            return Boolean(window.TVModus?.aktiv && Z()?.aktiv);
        },

        init() {
            window.addEventListener('astrie-tv-modus', () => this._anwenden());
            window.addEventListener('astrie-desktop-manager', () => window.setTimeout(() => this._anwenden(), 0));
            window.addEventListener('keydown', event => this._taste(event), true);
            window.addEventListener('keyup', event => this._tasteLos(event), true);
            window.addEventListener('astrie-controller', () => this._chips());
            window.addEventListener('resize', () => { if (this.aktiv()) this._anwenden(); });
            window.setInterval(() => { if (this.aktiv()) this._chips(); }, 2000);
            // Leiste nur über den Kacheln – liegt die TV-Startseite oben, gehört der Bildschirm ihr
            window.setInterval(() => this._leisteSichtbar(), 400);
            this._anwenden();
        },

        _anwenden() {
            const an = this.aktiv();
            const root = document.documentElement;
            root.classList.toggle('zenit-tv', an);
            const s = Z()?.skala?.() || 1;
            root.style.setProperty('--zn-tv-s', String(s));
            if (!an) this.zu();
            const wm = WM();
            if (Z()?.aktiv && wm) wm.reservedTop = Math.round(48 * s);
            Z()?._planen?.();
            this._chips();
        },

        _leisteSichtbar() {
            const leiste = Z()?.leiste;
            if (!leiste) return;
            const start = this.aktiv() && C()?.ebene?.()?.art === 'tv';
            leiste.classList.toggle('zn-tv-start', start);
        },

        /** Leiste am TV: „Handy verbunden“ und der Controller rechts, links „Big Screen“ ohne Fenster */
        _chips() {
            const leiste = Z()?.leiste;
            if (!leiste) return;
            let box = leiste.querySelector('.Zn-tv-chips');
            if (!this.aktiv()) { box?.remove(); return; }
            if (!box) {
                box = el('div', 'Zn-tv-chips');
                leiste.querySelector('.Zn-seite.rechts')?.prepend(box);
            }
            const chips = [];
            const leute = window.Zusammen?.aktiv?.() ? (window.Zusammen.leute?.length || window.Zusammen.raum?.leute?.length || 0) : 0;
            if (window.Zusammen?.aktiv?.()) {
                const c = el('span', 'Zn-pill');
                c.append(icon('handy'), el('span', '', leute > 1 ? T('Handy verbunden') : T('Raum offen')));
                chips.push(c);
            }
            const pads = [...(C()?.pads?.values?.() || [])];
            if (pads.length) {
                const c = el('span', 'Zn-pill');
                c.append(el('span', '', `🎮 ${pads.length > 1 ? T('{1} Controller', pads.length) : T('Controller {1}', 1)}`));
                c.title = pads.map(p => p.name).join(', ');
                chips.push(c);
            }
            box.replaceChildren(...chips);
        },

        // ------------------------------------------------------------------ Controller (von Controller._taste)

        /** → true, wenn Zenit die Taste genommen hat */
        controllerTaste(name) {
            if (!this.aktiv() || this.offen) return false;
            const art = C()?.ebene?.()?.art;
            if (art !== 'fenster' && art !== 'desktop') return false;
            const k = K()?.laden();
            if (name === 'Y' && k?.tvTaste !== 'ok') { this.auf(); return true; }
            if (name === 'LB' || name === 'RB') { this._flaeche(name === 'RB' ? 1 : -1); return true; }
            if (name === 'X') { this.uebersicht(); return true; }
            if (name === 'START') { Z().quake(); return true; }
            if (name === 'RS') { this.tastatur(); return true; }
            return false;
        },

        _flaeche(schritt) {
            const z = Z();
            const n = ((z.ws - 1 + schritt + 9) % 9) + 1;
            z.arbeitsflaeche(n);
            z._hinweis?.(T('Arbeitsfläche {1}', n));
        },

        // ------------------------------------------------------------------ Fernbedienung: OK lange drücken

        _taste(event) {
            if (this.offen) return this._radTaste(event);
            if (!this.aktiv() || event.key !== 'Enter' || K()?.laden().tvTaste !== 'ok') return;
            if (event.target?.matches?.('input, textarea, [contenteditable="true"]')) return;
            const art = C()?.ebene?.()?.art;
            if (art !== 'fenster' && art !== 'desktop') return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.repeat || this._okTimer) return;
            this._okTimer = window.setTimeout(() => { this._okTimer = 0; this._okLang = true; this.auf(); }, OK_HALTEN_MS);
        },

        _tasteLos(event) {
            if (event.key !== 'Enter' || (!this._okTimer && !this._okLang)) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (this._okLang) { this._okLang = false; return; }
            window.clearTimeout(this._okTimer);
            this._okTimer = 0;
            C()?._taste?.('A'); // kurz gedrückt: wie immer „auswählen“
        },

        // ------------------------------------------------------------------ Rad

        auf() {
            if (!this.aktiv()) return;
            if (!this.root) this._bauen();
            this._fuellen();
            this.offen = true;
            this.root.hidden = false;
            requestAnimationFrame(() => this.root.classList.add('offen'));
            this._waehlen(0);
            this._analogVorher = C()?.analog || null;
            if (C()) C().analog = (pad, dt) => this._analog(pad, dt);
            ton('menu-open');
        },

        zu() {
            if (!this.offen) return;
            this.offen = false;
            if (C()) C().analog = this._analogVorher;
            this.root.classList.remove('offen');
            window.setTimeout(() => { if (!this.offen) this.root.hidden = true; }, 200);
        },

        _bauen() {
            const root = el('div', 'Zr');
            root.hidden = true;
            root.addEventListener('pointerdown', event => { if (event.target === root) this.zu(); });

            // links: womit das Rad aufgeht
            this._links = el('section', 'Zr-karte Zr-links');
            // Mitte: das Rad
            const rad = el('div', 'Zr-rad');
            this._zeiger = el('i', 'Zr-zeiger');
            rad.append(this._zeiger);
            this._knoepfe = RAD.map((r, i) => {
                const b = el('button', 'Zr-eintrag');
                b.type = 'button';
                b.style.setProperty('--w', `${i * 45}deg`);
                const kreis = el('span', 'Zr-kreis');
                kreis.append(icon(r.icon || r.id));
                b.append(kreis, el('span', 'Zr-name', T(r.name)));
                b.addEventListener('pointerenter', () => this._waehlen(i));
                b.addEventListener('click', () => { this._waehlen(i); this.los(); });
                rad.append(b);
                return b;
            });
            const mitte = el('div', 'Zr-mitte');
            const marke = el('b', 'Zr-marke');
            marke.append(icon('zenit'), el('span', '', 'Zenit'));
            this._frage = el('span', 'Zr-frage');
            this._bestaetigen = el('small', 'Zr-bestaetigen');
            mitte.append(marke, this._frage, this._bestaetigen);
            rad.append(mitte);
            // rechts: Belegung
            this._rechts = el('section', 'Zr-karte Zr-rechts');
            // unten: Tastenhilfe
            this._hilfe = el('div', 'Zr-hilfe');
            root.append(this._links, rad, this._rechts, this._hilfe);
            document.body.append(root);
            this.root = root;
            C()?.ebeneAnmelden?.({
                art: 'zenit-rad', z: 9500000, el: () => (this.offen ? this.root : null),
                taste: name => this._radController(name),
                zurueck: () => { this.zu(); return true; }
            });
        },

        _knopfZeichen(taste, farbe = '') {
            return el('span', `Zr-taste${farbe ? ` ${farbe}` : ''}`, C()?.symbol?.(taste) || taste);
        },

        _fuellen() {
            const k = K()?.laden() || {};
            // Karte links
            const optionen = [
                ['y', this._knopfZeichen('Y', 'gelb'), T('Controller'), T('{1} antippen', C()?.symbol?.('Y') || 'Y')],
                ['ok', el('span', 'Zr-taste', 'OK'), T('Fernbedienung'), T('OK lange drücken')],
                ['tastatur', (() => { const s = el('span', 'Zr-taste'); s.append(icon('kuerzel')); return s; })(), T('Handy / Tastatur'), T('{1} · {1} wie am Desktop', K()?.name?.(k.taste) || 'Strg')]
            ];
            const kopf = el('h3', 'Zr-karte-titel');
            kopf.append(icon('zenit'), el('span', '', T('Zenit-Taste am TV')));
            this._links.replaceChildren(kopf, el('p', 'Zr-karte-text', T('Ein Knopf öffnet das Zenit-Rad. Mit dem Stick zeigst du auf eine Aktion, mit A startest du sie.')),
                ...optionen.map(([id, zeichen, titel, unter]) => {
                    const z = el('div', `Zr-option${k.tvTaste === id ? ' an' : ''}`);
                    const text = el('span', 'Zr-option-text');
                    text.append(el('b', '', titel), el('small', '', `${unter}${k.tvTaste === id ? ` · ${T('gewählt')}` : ''}`));
                    z.append(zeichen, text);
                    return z;
                }));
            // Karte rechts
            const zeile = (tasten, text) => {
                const z = el('div', 'Zr-zeile');
                const t = el('span', 'Zr-zeile-tasten');
                t.append(...tasten);
                z.append(t, el('span', '', text));
                return z;
            };
            const stick = s => el('span', 'Zr-taste', `${s} ◉`);
            const rkopf = el('h3', 'Zr-karte-titel', `🎮 ${T('Controller in Zenit')}`);
            this._rechts.replaceChildren(rkopf,
                zeile([this._knopfZeichen('Y', 'gelb')], T('Zenit-Rad öffnen')),
                zeile([stick('L')], T('Fokus · im Rad: zeigen')),
                zeile([stick('R')], T('Rad-Tastatur zum Tippen')),
                zeile([this._knopfZeichen('LB'), this._knopfZeichen('RB')], T('Arbeitsfläche ← →')),
                zeile([this._knopfZeichen('A', 'gruen')], T('Öffnen / Taste')),
                zeile([this._knopfZeichen('B', 'rot')], T('Esc / zurück')),
                zeile([this._knopfZeichen('X', 'blau')], T('Kachel-Übersicht')),
                zeile([this._knopfZeichen('START')], T('Quake-Konsole')));
            // Hilfe unten
            const hilfe = (tasten, text) => {
                const h = el('span', 'Zr-hilfe-eintrag');
                h.append(...tasten, el('span', '', text));
                return h;
            };
            const links = el('div', 'Zr-hilfe-links');
            links.append(hilfe([stick('L')], T('Zeigen')), hilfe([this._knopfZeichen('A', 'gruen')], T('Ausführen')),
                hilfe([this._knopfZeichen('B', 'rot')], T('Schließen')), hilfe([this._knopfZeichen('LB'), this._knopfZeichen('RB')], T('Arbeitsfläche')));
            this._hilfe.replaceChildren(links, el('span', 'Zr-hilfe-rechts', T('Einstellungen → Tastenkürzel → TV: Belegung ändern')));
        },

        _waehlen(i) {
            this.wahl = ((i % RAD.length) + RAD.length) % RAD.length;
            this._knoepfe.forEach((b, j) => b.classList.toggle('an', j === this.wahl));
            this._zeiger.style.setProperty('--w', `${this.wahl * 45}deg`);
            const r = RAD[this.wahl];
            this._frage.textContent = T(r.frage || r.name);
            this._bestaetigen.textContent = T('{1} bestätigen', C()?.symbol?.('A') || 'A');
        },

        los() {
            const id = RAD[this.wahl]?.id;
            this.zu();
            ton('default-select');
            const z = Z();
            ({
                konsole: () => z.konsole(),
                quake: () => z.quake(),
                vollbild: () => z.vollbild(),
                schliessen: () => z.schliessen(),
                run: () => z.run(),
                tastatur: () => this.tastatur(),
                uebersicht: () => this.uebersicht(),
                handy: () => window.ZusammenUI?.oeffnen?.()
            })[id]?.();
        },

        _radController(name) {
            if (name === 'A') this.los();
            else if (name === 'B' || name === 'Y') this.zu();
            else if (name === 'LB' || name === 'RB') this._flaeche(name === 'RB' ? 1 : -1);
            else if (name === 'X') { this.zu(); this.uebersicht(); }
            else if (name === 'START') { this.zu(); Z().quake(); }
            return true;
        },

        /** Stick oder Steuerkreuz zeigen auf eine Aktion (Winkel → eine von acht) */
        _analog(pad) {
            if (!this.offen) return false;
            const b = pad.buttons;
            let [x = 0, y = 0] = pad.axes;
            if (b[12]?.pressed) y = -1;
            if (b[13]?.pressed) y = 1;
            if (b[14]?.pressed) x = -1;
            if (b[15]?.pressed) x = 1;
            if (Math.hypot(x, y) > 0.5) {
                const winkel = (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360;
                const i = Math.round(winkel / 45) % RAD.length;
                if (i !== this.wahl) { this._waehlen(i); ton('hover'); }
            }
            return true;
        },

        /** Tastatur, solange das Rad offen ist: Pfeile drehen, Enter startet, Esc schließt */
        _radTaste(event) {
            const weiter = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Tab: event.shiftKey ? -1 : 1 }[event.key];
            if (weiter) this._waehlen(this.wahl + weiter);
            else if (event.key === 'Enter' || event.key === ' ') { if (!event.repeat && !this._okLang) this.los(); }
            else if (event.key === 'Escape' || event.key === 'Backspace' || event.key.toLowerCase() === 'y') this.zu();
            else return;
            event.preventDefault();
            event.stopImmediatePropagation();
        },

        // ------------------------------------------------------------------ Übersicht & Tastatur

        uebersicht() {
            const z = Z();
            const wm = WM();
            if (!z || !window.ZenitKacheln) return;
            const reihe = ws => z._reihe(ws).filter(id => wm.windows[id]);
            window.ZenitKacheln.oeffnen({
                ws: () => z.ws,
                flaechen: () => {
                    const hoechste = Math.max(3, z.ws, ...[...z.kacheln.values()].map(k => k.ws));
                    return Array.from({ length: Math.min(9, hoechste) }, (_, i) => i + 1);
                },
                reihe,
                titel: id => wm.windows[id]?.title || id,
                vorschau: id => window.ZenitVorschau?.(wm.windows[id]) || '',
                aktiv: () => wm._activeId,
                oeffnen: id => { if (wm.windows[id]?.minimized) wm.restoreWindow(id); wm.focusWindow(id); },
                schliessen: id => wm.closeWindow(id),
                verschieben: (id, n) => { wm.focusWindow(id); z.verschieben(n); },
                sortieren: (ws, ids) => { z.reihen[ws] = ids; z._legen(); },
                neu: () => z.konsole(),
                wechseln: n => z.arbeitsflaeche(n)
            });
        },

        tastatur() {
            const win = WM()?.windows[WM()._activeId];
            const feld = win?.content.querySelector('.Ks-bereich.aktiv .Ks-ein, .Ks-ein, input:not([type="hidden"]), textarea');
            if (!feld) { Z()?._hinweis?.(T('Hier gibt es nichts zum Tippen')); return; }
            window.TVTastatur?.oeffnen?.(feld, { titel: win.title });
        }
    };

    window.ZenitTV = ZenitTV;
    const los = () => ZenitTV.init();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', los, { once: true });
    else window.setTimeout(los, 0);
})();
