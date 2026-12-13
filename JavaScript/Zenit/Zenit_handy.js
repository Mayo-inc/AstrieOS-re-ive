/* Zenit am Handy (Mockup „Zenit am Handy“, Dezember 2026) – und die Kachel-Übersicht, die auch der TV benutzt.
 *
 * Am Handy gibt es keine Kacheln nebeneinander: jede App füllt den Bildschirm (Touch.js). Zenit macht daraus
 * Kacheln, die man durchblättert, und Arbeitsflächen:
 *   - Leiste oben: Zenit-Knopf, Arbeitsflächen, „App · 2/3“ und Punkte für die Kacheln dieser Fläche
 *   - Zenit-Knopf (Leiste oder ⁂ in der Tastenleiste der Konsole) → Blatt mit großen Knöpfen und Arbeitsflächen
 *   - Gesten (einzeln abschaltbar unter Einstellungen → Tastenkürzel):
 *       3 Finger wischen ← →      nächste / vorige Kachel
 *       3 Finger nach unten        Quake-Konsole
 *       2 Finger zusammenziehen    Kachel-Übersicht (ziehen zum Umsortieren, nach unten auf eine Arbeitsfläche)
 *       Leiste lang drücken        Zenit-Blatt
 *   - Bluetooth-Tastatur: dieselbe Zenit-Taste wie am Desktop (zweimal Strg), danach eine Taste
 * Aktiv, wenn die Touch-Oberfläche läuft und als Desktop „Zenit“ gewählt ist. Aussehen: ui/Ui_css/Zenit.css (Zh-…). */
(() => {
    'use strict';

    const T = (text, ...werte) => window.Sprache?.t?.(text, ...werte) ?? werte.reduce((t, w, i) => t.replaceAll(`{${i + 1}}`, w), text);
    const K = () => window.Kuerzel;
    const WM = () => window.WindowManager;
    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const knopf = (klasse, text) => {
        const b = el('button', klasse, text);
        b.type = 'button';
        return b;
    };
    const ton = name => { if (typeof Sound !== 'undefined') Sound.play(name); };
    const brummen = () => {
        if (navigator.vibrate && window.Nutzerspeicher?.getSetting?.('vibration', true) !== false) navigator.vibrate(8);
    };

    // Material Symbols (24 px, gefüllt) für Blatt, Rad und Übersicht
    const PFADE = {
        konsole: 'M4 20q-.825 0-1.412-.587T2 18V6q0-.825.588-1.412T4 4h16q.825 0 1.413.588T22 6v12q0 .825-.587 1.413T20 20zm0-2h16V8H4zm3.5-1l-1.4-1.4L8.675 13l-2.6-2.6L7.5 9l4 4zm4.5 0v-2h6v2z',
        quake: 'M11 16.175V4h2v12.175l5.6-5.6L20 12l-8 8l-8-8l1.4-1.425z',
        schliessen: 'M6.4 19L5 17.6l5.6-5.6L5 6.4L6.4 5l5.6 5.6L17.6 5L19 6.4L13.4 12l5.6 5.6l-1.4 1.4l-5.6-5.6z',
        kachel: 'm7 20l-5-5l5-5l1.4 1.425L5.825 14H21v2H5.825L8.4 18.575zm10-6l-1.4-1.425L18.175 10H3V8h15.175L15.6 5.425L17 4l5 5z',
        vollbild: 'M3 21v-5h2v3h3v2zm13 0v-2h3v-3h2v5zM3 8V3h5v2H5v3zm16 0V5h-3V3h5v5z',
        run: 'M8 19V5l11 7z',
        uebersicht: 'M3 11V3h8v8zm0 10v-8h8v8zm10-10V3h8v8zm0 10v-8h8v8zM5 9h4V5H5zm10 0h4V5h-4zm0 10h4v-4h-4zM5 19h4v-4H5z',
        apps: 'M6 20q-.825 0-1.412-.587T4 18t.588-1.412T6 16t1.413.588T8 18t-.587 1.413T6 20m6 0q-.825 0-1.412-.587T10 18t.588-1.412T12 16t1.413.588T14 18t-.587 1.413T12 20m6 0q-.825 0-1.412-.587T16 18t.588-1.412T18 16t1.413.588T20 18t-.587 1.413T18 20M6 14q-.825 0-1.412-.587T4 12t.588-1.412T6 10t1.413.588T8 12t-.587 1.413T6 14m6 0q-.825 0-1.412-.587T10 12t.588-1.412T12 10t1.413.588T14 12t-.587 1.413T12 14m6 0q-.825 0-1.412-.587T16 12t.588-1.412T18 10t1.413.588T20 12t-.587 1.413T18 14M6 8q-.825 0-1.412-.587T4 6t.588-1.412T6 4t1.413.588T8 6t-.587 1.413T6 8m6 0q-.825 0-1.412-.587T10 6t.588-1.412T12 4t1.413.588T14 6t-.587 1.413T12 8m6 0q-.825 0-1.412-.587T16 6t.588-1.412T18 4t1.413.588T20 6t-.587 1.413T18 8',
        kuerzel: 'M4 19q-.825 0-1.412-.587T2 17V7q0-.825.588-1.412T4 5h16q.825 0 1.413.588T22 7v10q0 .825-.587 1.413T20 19zm4-3h8v-2H8zm-3-3h2v-2H5zm3 0h2v-2H8zm3 0h2v-2h-2zm3 0h2v-2h-2zm3 0h2v-2h-2zM5 10h2V8H5zm3 0h2V8H8zm3 0h2V8h-2zm3 0h2V8h-2zm3 0h2V8h-2z',
        handy: 'M7 23q-.825 0-1.412-.587T5 21V3q0-.825.588-1.412T7 1h10q.825 0 1.413.588T19 3v18q0 .825-.587 1.413T17 23zm5-3.5q.425 0 .713-.288T13 18.5t-.288-.712T12 17.5t-.712.288T11 18.5t.288.713t.712.287',
        neu: 'M11 13H5v-2h6V5h2v6h6v2h-6v6h-2z',
        wischen: 'm7 20l-5-5l5-5l1.4 1.425L5.825 14H21v2H5.825L8.4 18.575zm10-6l-1.4-1.425L18.175 10H3V8h15.175L15.6 5.425L17 4l5 5z',
        runter: 'M11 16.175V4h2v12.175l5.6-5.6L20 12l-8 8l-8-8l1.4-1.425z',
        zusammen: 'M5 21q-.825 0-1.412-.587T3 19v-4h2v4h4v2zm10 0v-2h4v-4h2v4q0 .825-.587 1.413T19 21zm-6-6v-2H7v-2h4v4zm4 0v-4h4v2h-2v2zM3 9V5q0-.825.588-1.412T5 3h4v2H5v4zm16 0V5h-4V3h4q.825 0 1.413.588T21 5v4z',
        halten: 'M12 22q-2.075 0-3.9-.788t-3.175-2.137T2.788 15.9T2 12t.788-3.9t2.137-3.175T8.1 2.788T12 2t3.9.788t3.175 2.137T21.213 8.1T22 12t-.788 3.9t-2.137 3.175t-3.175 2.138T12 22m0-6q1.65 0 2.825-1.175T16 12t-1.175-2.825T12 8T9.175 9.175T8 12t1.175 2.825T12 16',
        zenit: 'M12 2l1.8 4.6L18 4.8l-1.8 4.4L21 11l-4.8 1.8L18 17.6l-4.2-1.8L12 21l-1.8-5.2L6 17.6l1.8-4.8L3 11l4.8-1.8L6 4.8l4.2 1.8z',
        vibration: 'M0 15V9h2v6zm3 2V7h2v10zm19-2V9h2v6zm-3 2V7h2v10zM8 21q-.825 0-1.412-.587T6 19V5q0-.825.588-1.412T8 3h8q.825 0 1.413.588T18 5v14q0 .825-.587 1.413T16 21z'
    };
    const icon = name => {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        const p = document.createElementNS(ns, 'path');
        p.setAttribute('d', PFADE[name] || PFADE.zenit);
        svg.append(p);
        return svg;
    };

    // ====================================================================== Kachel-Übersicht (Handy und TV)

    /** Alle Kacheln einer Arbeitsfläche als Karten. quelle = { ws(), flaechen(), reihe(ws), titel(id), vorschau(id),
     *  oeffnen(id), schliessen(id), verschieben(id, ws), sortieren(ws, ids), neu(), wechseln(ws) } */
    const Kacheln = {
        root: null,
        quelle: null,

        get offen() { return Boolean(this.root && !this.root.hidden); },

        oeffnen(quelle) {
            this.quelle = quelle;
            if (!this.root) this._bauen();
            this.root.hidden = false;
            requestAnimationFrame(() => this.root.classList.add('offen'));
            this.zeichnen();
            ton('menu-open');
            window.setTimeout(() => this.root.querySelector('.Zk-karte, .Zk-neu')?.focus({ preventScroll: true }), 60);
        },

        zu() {
            if (!this.offen) return;
            this.root.classList.remove('offen');
            window.setTimeout(() => { if (!this.root.classList.contains('offen')) this.root.hidden = true; }, 180);
        },

        _bauen() {
            const root = el('div', 'Zk');
            root.hidden = true;
            root.setAttribute('role', 'dialog');
            const kopf = el('div', 'Zk-kopf');
            this.titel = el('h2', 'Zk-titel');
            const fertig = knopf('Zk-fertig', T('Fertig'));
            fertig.addEventListener('click', () => this.zu());
            kopf.append(this.titel, fertig);
            this.raster = el('div', 'Zk-raster');
            this.hilfe = el('p', 'Zk-hilfe', T('Kachel ziehen zum Umsortieren · nach unten: andere Arbeitsfläche'));
            this.flaechen = el('div', 'Zk-flaechen');
            root.append(kopf, this.raster, this.hilfe, this.flaechen);
            root.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); this.zu(); } });
            document.body.append(root);
            this.root = root;
            window.Controller?.ebeneAnmelden?.({ art: 'zenit-kacheln', el: () => this.root, z: 9450000, zurueck: () => { this.zu(); return true; } });
        },

        zeichnen() {
            const q = this.quelle;
            if (!q || !this.root) return;
            const ws = q.ws();
            const ids = q.reihe(ws);
            this.titel.textContent = T('Kacheln · Arbeitsfläche {1}', ws);
            const karten = ids.map(id => this._karte(id, q));
            const neu = knopf('Zk-neu');
            neu.append(icon('neu'), el('span', '', T('Kachel')));
            neu.addEventListener('click', () => { this.zu(); q.neu(); });
            this.raster.replaceChildren(...karten, neu);
            this.flaechen.replaceChildren(...q.flaechen().map(n => {
                const anzahl = q.reihe(n).length;
                const b = knopf(`Zk-flaeche${n === ws ? ' an' : ''}`);
                b.dataset.ws = String(n);
                b.textContent = !anzahl ? String(n)
                    : anzahl === 1 ? `${n} · ${q.titel(q.reihe(n)[0])}`
                        : `${n} · ${T('{1} Kacheln', anzahl)}`;
                b.addEventListener('click', () => { q.wechseln(n); this.zeichnen(); });
                return b;
            }));
        },

        _karte(id, q) {
            const karte = el('div', `Zk-karte${q.aktiv?.() === id ? ' an' : ''}`);
            karte.tabIndex = 0;
            karte.setAttribute('role', 'button');
            karte.dataset.id = id;
            const vorschau = el('pre', 'Zk-vorschau', q.vorschau(id));
            const fuss = el('div', 'Zk-fuss');
            const zu = knopf('Zk-zu');
            zu.append(icon('schliessen'));
            zu.setAttribute('aria-label', T('Kachel schließen'));
            zu.addEventListener('click', event => { event.stopPropagation(); q.schliessen(id); window.setTimeout(() => this.zeichnen(), 80); });
            fuss.append(el('span', '', q.titel(id)), zu);
            karte.append(vorschau, fuss);
            karte.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.zu(); q.oeffnen(id); } });
            this._ziehen(karte, id, q);
            return karte;
        },

        /** Antippen = öffnen; ziehen = umsortieren oder (auf eine Arbeitsfläche unten) verschieben */
        _ziehen(karte, id, q) {
            karte.addEventListener('pointerdown', event => {
                if (event.button > 0 || event.target.closest('.Zk-zu')) return;
                const start = { x: event.clientX, y: event.clientY };
                let zieht = false;
                const ziel = e => {
                    karte.style.visibility = 'hidden';
                    const unter = document.elementFromPoint(e.clientX, e.clientY);
                    karte.style.visibility = '';
                    return unter?.closest?.('.Zk-karte, .Zk-flaeche');
                };
                const bewegen = e => {
                    const dx = e.clientX - start.x, dy = e.clientY - start.y;
                    if (!zieht && Math.hypot(dx, dy) < 9) return;
                    if (!zieht) { zieht = true; karte.classList.add('zieht'); karte.setPointerCapture?.(e.pointerId); brummen(); }
                    karte.style.transform = `translate(${dx}px, ${dy}px) rotate(${Math.max(-6, Math.min(6, dx / 30))}deg)`;
                    this.root.querySelectorAll('.drueber').forEach(n => n.classList.remove('drueber'));
                    const z = ziel(e);
                    if (z && z !== karte) z.classList.add('drueber');
                };
                const los = e => {
                    karte.removeEventListener('pointermove', bewegen);
                    karte.removeEventListener('pointerup', los);
                    karte.removeEventListener('pointercancel', los);
                    this.root.querySelectorAll('.drueber').forEach(n => n.classList.remove('drueber'));
                    if (!zieht) { if (e.type === 'pointerup') { this.zu(); q.oeffnen(id); } return; }
                    const z = ziel(e);
                    karte.classList.remove('zieht');
                    karte.style.transform = '';
                    if (z?.classList.contains('Zk-flaeche')) {
                        const n = Number(z.dataset.ws);
                        if (n !== q.ws()) { q.verschieben(id, n); ton('default-select'); }
                    } else if (z?.classList.contains('Zk-karte') && z !== karte) {
                        const ids = q.reihe(q.ws()).filter(x => x !== id);
                        ids.splice(ids.indexOf(z.dataset.id) + (e.clientX > z.getBoundingClientRect().left + z.offsetWidth / 2 ? 1 : 0), 0, id);
                        q.sortieren(q.ws(), ids);
                    }
                    this.zeichnen();
                };
                karte.addEventListener('pointermove', bewegen);
                karte.addEventListener('pointerup', los);
                karte.addEventListener('pointercancel', los);
            });
        }
    };

    /** Was in einer Kachel steht, als kleine Text-Vorschau (wie im Mockup) */
    const vorschauText = win => {
        if (!win) return '';
        const inhalt = win.content.querySelector('.Ks-bereich.aktiv .Ks-aus, .Ks-aus, .Ac-editoren .cm-content, .Ac-willkommen, pre');
        let text = inhalt?.innerText || '';
        if (!text.trim()) {
            // sonst: sichtbarer Text ohne Knöpfe, Eingaben und Symbole
            const kopie = win.content.cloneNode(true);
            kopie.querySelectorAll('button, input, textarea, select, svg, nav, [hidden], [aria-hidden="true"]').forEach(n => n.remove());
            text = kopie.textContent.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n');
        }
        return text.split('\n').map(z => z.trimEnd()).filter(z => z.trim().length > 1).slice(-9).join('\n').slice(0, 420);
    };

    // ====================================================================== Zenit am Handy

    const ZenitHandy = {
        aktiv: false,
        ws: 1,
        flaechen: new Map(),   // Fenster-ID → Arbeitsfläche
        reihen: {},            // Arbeitsfläche → [Fenster-IDs]
        letzte: {},            // Arbeitsfläche → zuletzt gezeigte Kachel
        strg: { runter: 0, hoch: 0, andere: false },

        init() {
            const pruefen = () => this.anwenden();
            window.addEventListener('astrie-touch', pruefen);
            window.addEventListener('astrie-desktop-manager', () => window.setTimeout(pruefen, 0));
            window.addEventListener('astrie-account-changed', pruefen);
            window.addEventListener('astrie-session-started', pruefen);
            ['opened', 'closed', 'minimized', 'restored', 'focused'].forEach(name => {
                window.addEventListener(`astrie-window-${name}`, event => this._fenster(name, event.detail?.id));
            });
            document.addEventListener('keydown', event => this._runter(event), true);
            document.addEventListener('keyup', event => this._hoch(event), true);
            this._gestenBinden();
            pruefen();
        },

        anwenden() {
            const an = Boolean(window.Touch?.aktiv) && window.Nutzerspeicher?.getSetting?.('desktopManager', 're-ive') === 'zenit';
            if (an === this.aktiv) return;
            this.aktiv = an;
            document.documentElement.classList.toggle('zenit-handy', an);
            const wm = WM();
            if (an) {
                if (!this.leiste) this._leisteBauen();
                Object.keys(wm?.windows || {}).forEach(id => this._zuordnen(id));
                this._pruefTimer = window.setInterval(() => this._zeichnen(), 500);
            } else {
                window.clearInterval(this._pruefTimer);
                this.blattZu();
                Kacheln.zu();
                this.flaechen.clear();
                this.reihen = {};
                this.ws = 1;
            }
            if (wm) {
                wm.reservedTop = an ? 52 : (window.Zenit?.aktiv ? wm.reservedTop : 0);
                wm._fitAllWindows?.();
            }
            this._zeichnen();
        },

        // ------------------------------------------------------------------ Kacheln & Arbeitsflächen

        _reihe(ws) { return (this.reihen[ws] ||= []); },

        _zuordnen(id) {
            if (!id || this.flaechen.has(id) || !WM()?.windows[id]) return;
            this.flaechen.set(id, this.ws);
            this._reihe(this.ws).push(id);
        },

        _fenster(art, id) {
            if (!this.aktiv || !id) return;
            if (art === 'opened') {
                this._zuordnen(id);
                this.letzte[this.ws] = id;
            } else if (art === 'closed') {
                const ws = this.flaechen.get(id);
                this.flaechen.delete(id);
                if (ws) this.reihen[ws] = this._reihe(ws).filter(x => x !== id);
            } else if ((art === 'restored' || art === 'focused') && !this._wechselt) {
                // (während eines Wechsels holt der Fenster-Manager beim Minimieren selbst Fenster nach vorn – nicht zurückspringen)
                const ws = this.flaechen.get(id);
                const win = WM()?.windows[id];
                if (ws && win && !win.minimized) {
                    if (ws !== this.ws) this._flaecheZeigen(ws, id);
                    this.letzte[ws] = id;
                }
            }
            this._zeichnen();
        },

        /** Kachel, die gerade zu sehen ist */
        aktuell() {
            const wm = WM();
            const id = wm?._activeId;
            const win = id && wm.windows[id];
            return win && !win.minimized && this.flaechen.get(id) === this.ws ? id : null;
        },

        zeigen(id) {
            const wm = WM();
            const win = wm?.windows[id];
            if (!win) return;
            const ws = this.flaechen.get(id);
            if (ws && ws !== this.ws) return this._flaecheZeigen(ws, id);
            if (win.minimized) wm.restoreWindow(id);
            wm.focusWindow(id);
            window.Touch?._maximieren?.(id);
            this.letzte[this.ws] = id;
            this._zeichnen();
        },

        /** nächste (+1) oder vorige (−1) Kachel dieser Arbeitsfläche */
        blaettern(schritt) {
            const reihe = this._reihe(this.ws).filter(id => WM()?.windows[id]);
            if (reihe.length < 2) { this._hinweis(T('Nur eine Kachel auf dieser Arbeitsfläche')); return; }
            const jetzt = reihe.indexOf(this.aktuell() || this.letzte[this.ws]);
            const id = reihe[(Math.max(0, jetzt) + schritt + reihe.length) % reihe.length];
            this.zeigen(id);
            this._wischAnimation(schritt);
            brummen();
        },

        arbeitsflaeche(n) {
            if (n < 1 || n > 9) return;
            this._flaecheZeigen(n, this.letzte[n]);
        },

        _flaecheZeigen(n, id = null) {
            const wm = WM();
            if (!wm) return;
            const vorher = this.ws;
            this.ws = n;
            this._wechselt = true;
            try {
                // Kacheln der anderen Flächen weglegen (laufen weiter, wie am Handy üblich)
                Object.values(wm.windows).forEach(win => {
                    const ws = this.flaechen.get(win.id);
                    if (ws !== n && !win.minimized) wm.minimizeWindow(win.id);
                });
                const reihe = this._reihe(n).filter(x => wm.windows[x]);
                const ziel = id && reihe.includes(id) ? id : reihe[reihe.length - 1];
                if (ziel) this.zeigen(ziel);
                else window.Touch?.heim?.();
            } finally {
                this._wechselt = false;
            }
            if (vorher !== n) ton('default-select');
            this._zeichnen();
        },

        verschieben(id, n) {
            const vorher = this.flaechen.get(id);
            if (!vorher || vorher === n) return;
            this.reihen[vorher] = this._reihe(vorher).filter(x => x !== id);
            this.flaechen.set(id, n);
            this._reihe(n).push(id);
            if (vorher === this.ws) {
                WM()?.minimizeWindow(id);
                const rest = this._reihe(this.ws).filter(x => WM()?.windows[x]);
                if (rest.length) this.zeigen(rest[rest.length - 1]); else window.Touch?.heim?.();
            }
            this._hinweis(T('{1} → Arbeitsfläche {2}', WM()?.windows[id]?.title || id, n));
            this._zeichnen();
        },

        _quelle() {
            const self = this;
            const wm = WM();
            const belegt = () => [...new Set([...this.flaechen.values(), this.ws])];
            return {
                ws: () => self.ws,
                flaechen: () => {
                    const hoechste = Math.max(3, ...belegt());
                    return Array.from({ length: Math.min(9, hoechste) }, (_, i) => i + 1);
                },
                reihe: ws => self._reihe(ws).filter(id => wm?.windows[id]),
                titel: id => wm?.windows[id]?.title || id,
                vorschau: id => vorschauText(wm?.windows[id]),
                aktiv: () => self.aktuell() || self.letzte[self.ws],
                oeffnen: id => self.zeigen(id),
                schliessen: id => wm?.closeWindow(id),
                verschieben: (id, n) => self.verschieben(id, n),
                sortieren: (ws, ids) => { self.reihen[ws] = ids; self._zeichnen(); },
                neu: () => window.Zenit?.konsole?.(),
                wechseln: n => self.arbeitsflaeche(n)
            };
        },

        uebersicht() {
            this.blattZu();
            Kacheln.oeffnen(this._quelle());
        },

        // ------------------------------------------------------------------ Aktionen (Blatt, Tastatur)

        ausfuehren(id) {
            const Z = window.Zenit;
            const los = {
                konsole: () => Z?.konsole(),
                quake: () => Z?.quake(),
                schliessen: () => { const a = this.aktuell(); if (a) WM().closeWindow(a); else window.Touch?.appSchliessen?.(); },
                kachel: () => this.blaettern(1),
                vollbild: () => this.vollbild(),
                run: () => this.run(),
                uebersicht: () => this.uebersicht(),
                apps: () => window.Touch?.heim?.(),
                kuerzel: () => Z?.einstellungen('kuerzel'),
                alle: () => Z?.einstellungen('kuerzel'),
                einstellungen: () => Z?.einstellungen(),
                appmenue: () => { const ks = WM()?.windows[this.aktuell()]?.content.querySelector('.Ks')?._konsole; if (ks) window.Konsole?.menueAuf(ks); },
                schwebend: () => this.blaettern(1)
            }[id];
            this.blattZu();
            if (los) return los();
            const extra = Z?.eintraege?.find(e => e.id === id);
            try { extra?.los?.(); } catch (fehler) { console.warn('[Zenit]', fehler); }
        },

        /** Vollbild am Handy: Browser-Vollbild (Statusleiste weg), Zenit-Leiste klappt ein */
        vollbild() {
            const an = !document.fullscreenElement;
            if (an) document.documentElement.requestFullscreen?.().catch(() => {});
            else document.exitFullscreen?.().catch(() => {});
            document.documentElement.classList.toggle('zenit-handy-voll', an);
            const wm = WM();
            if (wm) { wm.reservedTop = an ? 0 : 52; wm._fitAllWindows?.(); }
        },

        run() {
            // Kern (Run Anything) gibt es am Handy nicht – die Suche der Startseite übernimmt
            const touch = window.Touch;
            const design = touch?._designs?.[touch.design];
            touch?.heim?.();
            if (design?.schubladeAuf) return design.schubladeAuf({ suchen: true });   // Material (Sticker: Startseite)
            if (design?._kernTippen) return design._kernTippen();                     // Orbit Touch
        },

        // ------------------------------------------------------------------ Blatt

        blattAuf({ tastatur = false } = {}) {
            if (!this.aktiv) return;
            if (!this.blatt) this._blattBauen();
            this._blattFuellen(tastatur);
            this.blatt.hidden = false;
            this.blattOffen = true;
            requestAnimationFrame(() => this.blatt.classList.add('offen'));
            ton('menu-open');
            brummen();
        },

        blattZu() {
            if (!this.blattOffen) return;
            this.blattOffen = false;
            this.blatt.classList.remove('offen');
            window.setTimeout(() => { if (!this.blattOffen) this.blatt.hidden = true; }, 200);
        },

        _blattBauen() {
            const huelle = el('div', 'Zh-blatt-huelle');
            huelle.hidden = true;
            huelle.addEventListener('pointerdown', event => { if (event.target === huelle) this.blattZu(); });
            const blatt = el('div', 'Zh-blatt');
            blatt.setAttribute('role', 'dialog');
            blatt.setAttribute('aria-label', 'Zenit');
            const griff = el('div', 'Zh-griff');
            const kopf = el('div', 'Zh-kopf');
            const marke = el('b', 'Zh-marke');
            marke.append(icon('zenit'), el('span', '', 'Zenit'));
            this._blattUnter = el('span', 'Zh-unter');
            kopf.append(marke, this._blattUnter);
            this._blattRaster = el('div', 'Zh-raster');
            this._blattFlaechen = el('div', 'Zh-flaechen');
            blatt.append(griff, kopf, this._blattRaster, this._blattFlaechen);
            huelle.append(blatt);
            document.body.append(huelle);
            // Blatt nach unten wischen = zu
            window.Touch?.wischen?.(griff, { richtung: 'runter', schwelle: 50, beiEnde: () => this.blattZu() });
            this.blatt = huelle;
            window.Controller?.ebeneAnmelden?.({ art: 'zenit-blatt', el: () => (this.blattOffen ? blatt : null), z: 9460000, zurueck: () => { this.blattZu(); return true; } });
        },

        _blattFuellen(tastatur) {
            const k = K()?.laden();
            const taste = id => (k ? K().name(K().tasteVon(id, k)) : '');
            this._blattUnter.textContent = tastatur ? T('jetzt eine Taste · Esc bricht ab') : T('oder Taste auf der Tastatur');
            const eintraege = [
                ['konsole', 'Konsole', taste('konsole')], ['quake', 'Quake', taste('quake')], ['schliessen', 'Schließen', taste('schliessen')],
                ['kachel', 'Kachel', 'L'], ['vollbild', 'Vollbild', taste('vollbild')], ['run', 'Run', taste('run')],
                ['uebersicht', 'Übersicht', ''], ['apps', 'Apps', taste('apps')], ['kuerzel', 'Kürzel', taste('alle')]
            ];
            this._blattRaster.replaceChildren(...eintraege.map(([id, name, kurz], i) => {
                const b = knopf(`Zh-knopf${i === 0 ? ' an' : ''}`);
                b.append(icon(id), el('span', '', T(name)));
                if (tastatur && kurz) b.append(el('kbd', 'Zh-kbd', kurz));
                b.addEventListener('click', () => this.ausfuehren(id));
                return b;
            }));
            const hoechste = Math.max(3, this.ws, ...this.flaechen.values());
            const flaechen = Array.from({ length: Math.min(9, hoechste) }, (_, i) => i + 1).map(n => {
                const b = knopf(`Zh-flaeche${n === this.ws ? ' an' : ''}`, String(n));
                b.addEventListener('click', () => { this.blattZu(); this.arbeitsflaeche(n); });
                return b;
            });
            if (hoechste < 9) {
                const plus = knopf('Zh-flaeche plus', '+');
                plus.setAttribute('aria-label', T('Neue Arbeitsfläche'));
                plus.addEventListener('click', () => { this.blattZu(); this.arbeitsflaeche(hoechste + 1); });
                flaechen.push(plus);
            }
            this._blattFlaechen.replaceChildren(...flaechen);
        },

        // ------------------------------------------------------------------ Leiste oben

        _leisteBauen() {
            const leiste = el('div', 'Zh-leiste');
            const marke = knopf('Zh-pill Zh-marke-knopf');
            marke.append(icon('zenit'), el('span', '', 'Zenit'));
            marke.addEventListener('click', () => this.blattAuf());
            this._wsBox = el('div', 'Zh-pill Zh-ws');
            this._titel = el('span', 'Zh-titel');
            this._punkte = el('div', 'Zh-punkte');
            leiste.append(marke, this._wsBox, this._titel, this._punkte);
            // lange drücken = Zenit-Blatt (Geste „Leiste lang drücken“)
            let timer = 0;
            leiste.addEventListener('pointerdown', event => {
                if (event.target.closest('button') || !K()?.laden().handy.lang) return;
                timer = window.setTimeout(() => this.blattAuf(), 480);
            });
            ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => leiste.addEventListener(n, () => window.clearTimeout(timer)));
            // waagerecht über die Leiste wischen = Kachel wechseln (auch mit einem Finger)
            window.Touch?.wischen?.(leiste, { richtung: 'links', schwelle: 60, beiEnde: () => this.blaettern(1) });
            window.Touch?.wischen?.(leiste, { richtung: 'rechts', schwelle: 60, beiEnde: () => this.blaettern(-1) });
            document.body.append(leiste);
            this.leiste = leiste;
        },

        _zeichnen() {
            if (!this.leiste) return;
            const touch = window.Touch;
            const oben = touch?._oben?.();
            // nur über Fenster-Apps (Overlays wie Einstellungen haben ihre eigene Leiste)
            const sichtbar = this.aktiv && Boolean(oben?.win) && !document.documentElement.classList.contains('zenit-handy-voll');
            this.leiste.hidden = !sichtbar;
            if (!sichtbar) return;
            const wm = WM();
            const reihe = this._reihe(this.ws).filter(id => wm.windows[id]);
            const id = this.aktuell() || oben.win.id;
            const hoechste = Math.max(3, this.ws, ...this.flaechen.values());
            this._wsBox.replaceChildren(...Array.from({ length: Math.min(9, hoechste) }, (_, i) => i + 1).map(n => {
                const b = knopf(`Zh-ws-knopf${n === this.ws ? ' an' : ''}${this._reihe(n).some(x => wm.windows[x]) ? ' voll' : ''}`, String(n));
                b.addEventListener('click', () => this.arbeitsflaeche(n));
                return b;
            }));
            const i = reihe.indexOf(id);
            this._titel.textContent = `${wm.windows[id]?.title || ''}${reihe.length > 1 ? ` · ${i + 1}/${reihe.length}` : ''}`;
            this._punkte.replaceChildren(...(reihe.length > 1 ? reihe.map(x => el('i', x === id ? 'an' : '')) : []));
        },

        _wischAnimation(schritt) {
            const win = WM()?.windows[this.aktuell()];
            if (!win || document.documentElement.classList.contains('anim-ruhig')) return;
            win.content.animate([{ transform: `translateX(${schritt * 36}px)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
        },

        _hinweis(text) {
            if (window.Zenit?._hinweis) window.Zenit._hinweis(text);
        },

        // ------------------------------------------------------------------ Gesten

        _gestenBinden() {
            let start = null;   // { n, x, y, d, zeit, fertig }
            const mitte = touches => {
                let x = 0, y = 0;
                [...touches].forEach(t => { x += t.clientX; y += t.clientY; });
                return { x: x / touches.length, y: y / touches.length };
            };
            const abstand = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
            // Eigene Gesten in Apps nicht stören: Konsole (Schrift mit 2 Fingern), Spiele/Visualizer (Canvas), Karten
            const eigen = ziel => Boolean(ziel?.closest?.('.Ks-flaeche, canvas, iframe, .Zk, .Zh-blatt-huelle, input, textarea'));
            document.addEventListener('touchstart', event => {
                if (!this.aktiv) return;
                const n = event.touches.length;
                if (n === 3 || (n === 2 && !eigen(event.target))) {
                    const m = mitte(event.touches);
                    start = { n, x: m.x, y: m.y, d: n === 2 ? abstand(event.touches) : 0, zeit: performance.now(), fertig: false };
                } else if (n !== 2 && n !== 3) {
                    start = null;
                }
            }, { capture: true, passive: true });
            document.addEventListener('touchmove', event => {
                if (!start || start.fertig || !this.aktiv) return;
                const g = K()?.laden().handy;
                const n = event.touches.length;
                if (start.n === 3 && n === 3) {
                    const m = mitte(event.touches);
                    const dx = m.x - start.x, dy = m.y - start.y;
                    if (g?.wischen && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                        start.fertig = true;
                        this.blaettern(dx < 0 ? 1 : -1);
                    } else if (g?.quake && dy > 80 && dy > Math.abs(dx) * 1.4) {
                        start.fertig = true;
                        window.Zenit?.quake?.();
                        brummen();
                    }
                } else if (start.n === 2 && n === 2 && g?.zusammen) {
                    if (abstand(event.touches) < start.d * 0.55 && performance.now() - start.zeit < 900) {
                        start.fertig = true;
                        this.uebersicht();
                        brummen();
                    }
                }
            }, { capture: true, passive: true });
            document.addEventListener('touchend', event => { if (!event.touches.length) start = null; }, { capture: true, passive: true });
        },

        // ------------------------------------------------------------------ Bluetooth-Tastatur

        _runter(event) {
            if (!this.aktiv || K()?.nimmt) return;
            const k = K()?.laden();
            if (!k) return;
            if (event.key === 'Control' && Date.now() - (k.handyTastatur || 0) > 60000) K().speichern({ handyTastatur: Date.now() });
            if (this.blattOffen && this._mitTastatur) return this._folgeTaste(event, k);
            if (event.key === k.taste) {
                if (!event.repeat) { this.strg.runter = performance.now(); this.strg.andere = false; }
                return;
            }
            this.strg.andere = true;
            this.strg.hoch = 0;
        },

        _hoch(event) {
            if (!this.aktiv || K()?.nimmt || this.blattOffen) return;
            const k = K()?.laden();
            if (!k || event.key !== k.taste) return;
            const jetzt = performance.now();
            if (this.strg.andere || jetzt - this.strg.runter > 300) { this.strg.hoch = 0; return; }
            if (jetzt - this.strg.hoch < k.fenster) {
                this.strg.hoch = 0;
                this._mitTastatur = true;
                this.blattAuf({ tastatur: true });
            } else {
                this.strg.hoch = jetzt;
            }
        },

        _folgeTaste(event, k) {
            if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            this._mitTastatur = false;
            if (event.key === 'Escape') return this.blattZu();
            const ziffer = /^Digit([1-9])$/.exec(event.code)?.[1];
            if (ziffer) {
                this.blattZu();
                const id = this.aktuell();
                return event.shiftKey && id ? this.verschieben(id, Number(ziffer)) : this.arbeitsflaeche(Number(ziffer));
            }
            const taste = event.key.length === 1 ? event.key.toLowerCase() : event.key;
            if (taste === 'l' || taste === 'ArrowRight' || taste === 'j') { this.blattZu(); return this.blaettern(1); }
            if (taste === 'h' || taste === 'ArrowLeft' || taste === 'k') { this.blattZu(); return this.blaettern(-1); }
            const a = K().aktionFuer(taste, k);
            if (a) return this.ausfuehren(a.id);
            const extra = window.Zenit?.eintraege?.find(e => e.taste === taste);
            if (extra) return this.ausfuehren(extra.id);
            this.blattZu();
            this._hinweis(T('{1} ist nach der Zenit-Taste nicht belegt', K().name(event.key)));
        }
    };

    window.ZenitKacheln = Kacheln;
    window.ZenitHandy = ZenitHandy;
    window.ZenitIcon = icon;
    window.ZenitVorschau = vorschauText;
    const los = () => ZenitHandy.init();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', los, { once: true });
    else window.setTimeout(los, 0);
})();
