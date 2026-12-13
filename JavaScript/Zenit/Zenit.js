/* Zenit – Kachel-Desktop-Manager (wie Hyprland mit Waybar), dritter Desktop neben Re-ive! und Orbit.
 * Vorlage: Mockup „Design 3 + 2 · Zenit mit Astrie Code“ und „Zenit · Zenit-Taste“ (Dezember 2026).
 *
 * Oben die Leiste (Zenit-Knopf, Arbeitsflächen, Fenstertitel · Musik mit BPM, Mods, Glocke, Lautstärke, Uhr).
 * Fenster werden zu Kacheln: links die Hauptkachel, rechts der Stapel. Arbeitsflächen 1–9.
 * Zenit-Taste: zweimal Strg tippen, dann eine Taste (Enter Konsole, Leer Quake, HJKL Fokus, 1–9, Q, F, T, R, A, S, /).
 * Belegung und Prüfung: Kuerzel.js und Einstellungen → Tastenkürzel (Zenit_seite.js).
 *
 * Gespeichert als Einstellung „desktopManager“ = 'zenit' (Auswahl im Gretter oder unter Display → Desktop-Manager).
 * Fenster, Kern (Run Anything), Glocke und Einstellungen kommen von Orbit bzw. Re-ive! – nur das Layout ist neu. */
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
    const knopf = (klasse, text, titel) => {
        const b = el('button', klasse, text);
        b.type = 'button';
        if (titel) { b.title = T(titel); b.setAttribute('aria-label', T(titel)); }
        return b;
    };
    const ton = name => { if (typeof Sound !== 'undefined') Sound.play(name); };

    const LEISTE = 48;           // Höhe der Leiste oben
    const RAND = 10;             // Abstand zum Bildschirmrand
    const LUECKE = 8;            // Abstand zwischen Kacheln
    const HAUPT = 0.58;          // Anteil der Hauptkachel
    const WARTEN_MS = 2600;      // so lange wartet Zenit nach der Zenit-Taste auf eine Taste
    const RICHTUNG = { h: [-1, 0], j: [0, 1], k: [0, -1], l: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowRight: [1, 0] };

    const Zenit = {
        aktiv: false,
        ws: 1,
        kacheln: new Map(),      // Fenster-ID → { ws, schwebend, vorher: { pos, size } }
        reihen: {},              // Arbeitsfläche → [Fenster-IDs] (erste = Hauptkachel)
        voll: {},                // Arbeitsfläche → Fenster-ID im Vollbild
        eintraege: [],           // zusätzliche Einträge (Mods): { id, taste, name, los }
        offen: false,            // wartet gerade auf die Taste nach der Zenit-Taste
        strg: { runter: 0, letztesHoch: 0, andere: false },

        // ------------------------------------------------------------------ An / Aus

        init() {
            window.addEventListener('astrie-desktop-manager', event => this.anwenden(event.detail?.modus === 'zenit'));
            ['opened', 'closed', 'minimized', 'restored', 'focused', 'state-changed'].forEach(name => {
                window.addEventListener(`astrie-window-${name}`, event => this._fensterEreignis(name, event.detail?.id));
            });
            window.addEventListener('resize', () => { if (this.aktiv) this._planen(); });
            document.addEventListener('keydown', event => this._runter(event), true);
            document.addEventListener('keyup', event => this._hoch(event), true);
            window.addEventListener('blur', () => { this.strg.letztesHoch = 0; });
            window.addEventListener('astrie-touch', () => this.anwenden(this.aktiv || this._gewaehlt()));
            this.anwenden(this._gewaehlt());
        },

        _gewaehlt() {
            return window.Nutzerspeicher?.getSetting?.('desktopManager', 're-ive') === 'zenit';
        },

        /** Touch-Oberfläche oder TV-Modus haben eigene Startseiten – dort ruht Zenit. */
        _blockiert() {
            return Boolean(window.Touch?.aktiv);
        },

        anwenden(an) {
            an = Boolean(an) && !this._blockiert();
            if (an === this.aktiv && (!an || this.leiste)) return;
            this.aktiv = an;
            document.body.classList.toggle('is-zenit', an);
            const wm = WM();
            if (an) {
                if (!this.leiste) this._leisteBauen();
                this.leiste.hidden = false;
                if (wm) {
                    wm.reservedTop = Math.round(LEISTE * this.skala());
                    wm.focusFilter = item => !this.kacheln.has(item.id) || this.kacheln.get(item.id).ws === this.ws;
                }
                Object.values(wm?.windows || {}).forEach(win => this._zuordnen(win));
                this._legen({ sofort: true });
                this._uhr = window.setInterval(() => this._tick(), 1000);
                this._tick();
                this._leisteZeichnen();
                this._ersterStart();
            } else {
                if (this.leiste) this.leiste.hidden = true;
                window.clearInterval(this._uhr);
                this._uebersichtZu();
                this._quakeZu();
                this._startKarte?.remove();
                if (wm) {
                    wm.reservedTop = 0;
                    wm.focusFilter = null;
                    Object.values(wm.windows).forEach(win => this._loesen(win));
                }
                this.kacheln.clear();
                this.reihen = {};
                this.voll = {};
                this.ws = 1;
            }
            this._wasserzeichen(an);
        },

        _wasserzeichen(an) {
            const box = document.querySelector('.Early-access');
            if (!box) return;
            let zeile = box.querySelector('.Zn-wasserzeichen');
            if (an && !zeile) {
                zeile = el('div', 'Early-access-text Zn-wasserzeichen');
                // am Handy kurz – der lange Text reicht sonst am Rand bis an die Zenit-Leiste
                zeile.append(el('p', 'Zn-wz-lang', T('Desktop: Zenit [neu] – Zenit-Taste: zweimal Strg')),
                    el('p', 'Zn-wz-kurz', T('Zenit [neu]')));
                box.append(zeile);
            }
            if (zeile) zeile.hidden = !an;
        },

        // ------------------------------------------------------------------ Kacheln

        _reihe(ws) {
            return (this.reihen[ws] ||= []);
        },

        _zuordnen(win) {
            if (!win || this.kacheln.has(win.id)) return;
            this.kacheln.set(win.id, { ws: this.ws, schwebend: false, vorher: { pos: { ...win.pos }, size: { ...win.size } } });
            this._reihe(this.ws).push(win.id);
            win.outline.classList.add('zenit-neu');
            win.content.classList.add('zenit-neu');
        },

        _loesen(win) {
            const k = this.kacheln.get(win.id);
            ['zenit-kachel', 'zenit-weg', 'zenit-neu', 'zenit-voll', 'zenit-schwebend'].forEach(c => { win.outline.classList.remove(c); win.content.classList.remove(c); });
            if (k?.vorher && win.state !== 'maximized') WM()._setGeometry(win, k.vorher.pos, k.vorher.size);
        },

        _fensterEreignis(art, id) {
            if (!this.aktiv) return;
            const wm = WM();
            if (art === 'opened') {
                const win = wm.windows[id];
                if (win) {
                    this._zuordnen(win);
                    this.voll[this.ws] = null;
                }
            } else if (art === 'closed') {
                const k = this.kacheln.get(id);
                if (k) {
                    this.reihen[k.ws] = this._reihe(k.ws).filter(x => x !== id);
                    if (this.voll[k.ws] === id) this.voll[k.ws] = null;
                    this.kacheln.delete(id);
                }
            } else if (art === 'restored' || art === 'focused') {
                // Fenster auf einer anderen Arbeitsfläche geholt (z. B. App nochmal geöffnet) → dorthin wechseln
                const k = this.kacheln.get(id);
                if (k && k.ws !== this.ws && wm.windows[id] && !wm.windows[id].minimized) {
                    this.ws = k.ws;
                }
            } else if (art === 'state-changed') {
                const win = wm.windows[id];
                // Maximieren per Doppelklick ist in Zenit „Vollbild“
                if (win?.state === 'maximized' && !this.kacheln.get(id)?.schwebend && !this._eigen) {
                    this._eigen = true;
                    wm.maximizeWindow(id);
                    this._eigen = false;
                    this.voll[this.ws] = this.voll[this.ws] === id ? null : id;
                }
            }
            this._planen();
        },

        _planen() {
            if (this._geplant) return;
            this._geplant = true;
            requestAnimationFrame(() => {
                this._geplant = false;
                if (this.aktiv) this._legen();
            });
        },

        /** Bereich für Kacheln (unter der Leiste) */
        _flaeche() {
            const s = this.skala();
            const oben = Math.round(LEISTE * s), rand = Math.round(RAND * s);
            return { x: rand, y: oben + 4, w: window.innerWidth - rand * 2, h: window.innerHeight - oben - 4 - rand };
        },

        /** Am TV ist alles größer (wie der TV-Modus selbst, Zenit_tv.js) */
        skala() {
            return window.TVModus?.aktiv ? (window.TVModus.skala?.() || 1) : 1;
        },

        /** Hauptkachel links, Stapel rechts – wie das „master“-Layout in Hyprland */
        _rechtecke(anzahl) {
            const f = this._flaeche();
            if (anzahl <= 0) return [];
            if (anzahl === 1) return [f];
            const links = Math.round((f.w - LUECKE) * HAUPT);
            const rechts = f.w - LUECKE - links;
            const stapel = anzahl - 1;
            const hoehe = (f.h - LUECKE * (stapel - 1)) / stapel;
            return [
                { x: f.x, y: f.y, w: links, h: f.h },
                ...Array.from({ length: stapel }, (_, i) => ({ x: f.x + links + LUECKE, y: Math.round(f.y + i * (hoehe + LUECKE)), w: rechts, h: Math.round(hoehe) }))
            ];
        },

        _legen({ sofort = false } = {}) {
            const wm = WM();
            if (!wm) return;
            const alle = Object.values(wm.windows);
            alle.forEach(win => this._zuordnen(win));
            const ws = this.ws;
            const sichtbar = id => {
                const win = wm.windows[id];
                const k = this.kacheln.get(id);
                return win && k && k.ws === ws && !win.minimized && !k.schwebend;
            };
            const reihe = this._reihe(ws).filter(id => wm.windows[id]);
            this.reihen[ws] = reihe;
            const kacheln = reihe.filter(sichtbar);
            const voll = this.voll[ws] && kacheln.includes(this.voll[ws]) ? this.voll[ws] : null;
            const plaetze = voll ? [] : this._rechtecke(kacheln.length);

            alle.forEach(win => {
                const k = this.kacheln.get(win.id);
                const weg = k.ws !== ws;
                [win.outline, win.content].forEach(n => {
                    n.classList.toggle('zenit-weg', weg);
                    n.classList.toggle('zenit-schwebend', !weg && k.schwebend);
                    n.classList.toggle('zenit-voll', win.id === voll);
                    if (sofort) n.classList.add('zenit-neu');
                });
                if (weg || k.schwebend || win.minimized) {
                    win.outline.classList.remove('zenit-kachel');
                    win.content.classList.remove('zenit-kachel');
                    return;
                }
                if (win.state === 'maximized') {
                    this._eigen = true;
                    wm.maximizeWindow(win.id); // zurück auf „normal“ – die Kachel bestimmt die Größe
                    this._eigen = false;
                }
                const r = win.id === voll ? this._flaeche() : plaetze[kacheln.indexOf(win.id)];
                if (!r) return;
                win.outline.classList.add('zenit-kachel');
                win.content.classList.add('zenit-kachel');
                win.pos = { x: r.x, y: r.y - win.headerHeight };
                win.size = { w: r.w, h: r.h };
                wm._setStyle(win.outline, { left: `${r.x}px`, top: `${r.y - win.headerHeight}px`, width: `${r.w}px`, height: `${win.headerHeight}px` });
                wm._setStyle(win.content, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
            });
            if (voll) wm.focusWindow(voll);
            // Aktives Fenster auf einer anderen Fläche? Dann das oberste dieser Fläche nehmen.
            const aktiv = wm._activeId && this.kacheln.get(wm._activeId);
            if (!aktiv || aktiv.ws !== ws || wm.windows[wm._activeId]?.minimized) wm._focusTopWindow();
            requestAnimationFrame(() => requestAnimationFrame(() => {
                alle.forEach(win => { win.outline.classList.remove('zenit-neu'); win.content.classList.remove('zenit-neu'); });
            }));
            this._leisteZeichnen();
        },

        // ------------------------------------------------------------------ Aktionen

        _aktivesFenster() {
            const wm = WM();
            const win = wm?.windows[wm._activeId];
            const k = win && this.kacheln.get(win.id);
            return win && k && k.ws === this.ws && !win.minimized ? win : null;
        },

        arbeitsflaeche(n) {
            if (!this.aktiv || n < 1 || n > 9) return;
            if (n === this.ws) return this._leisteZeichnen();
            this.ws = n;
            ton('default-select');
            this._legen();
            WM()._focusTopWindow();
        },

        verschieben(n) {
            const win = this._aktivesFenster();
            if (!win || n === this.ws) return;
            const k = this.kacheln.get(win.id);
            this.reihen[k.ws] = this._reihe(k.ws).filter(x => x !== win.id);
            if (this.voll[k.ws] === win.id) this.voll[k.ws] = null;
            k.ws = n;
            this._reihe(n).push(win.id);
            this._legen();
            this._hinweis(T('{1} → Arbeitsfläche {2}', win.title, n));
        },

        fokus(richtung) {
            const wm = WM();
            const [dx, dy] = RICHTUNG[richtung] || [0, 0];
            const sichtbar = Object.values(wm.windows).filter(w => !w.minimized && this.kacheln.get(w.id)?.ws === this.ws);
            if (!sichtbar.length) return;
            const jetzt = this._aktivesFenster();
            if (!jetzt) return wm.focusWindow(sichtbar[0].id);
            const mitte = w => ({ x: w.pos.x + w.size.w / 2, y: w.pos.y + w.headerHeight + w.size.h / 2 });
            const a = mitte(jetzt);
            let bester = null, wert = Infinity;
            sichtbar.forEach(w => {
                if (w === jetzt) return;
                const b = mitte(w);
                const vx = b.x - a.x, vy = b.y - a.y;
                const vor = vx * dx + vy * dy;          // in Richtung?
                if (vor <= 4) return;
                const seit = Math.abs(vx * dy) + Math.abs(vy * dx);
                const d = vor + seit * 2;
                if (d < wert) { wert = d; bester = w; }
            });
            if (bester) wm.focusWindow(bester.id);
        },

        /** Fokussierte Kachel mit der Hauptkachel tauschen */
        tauschen() {
            const win = this._aktivesFenster();
            if (!win) return;
            const reihe = this._reihe(this.ws);
            const i = reihe.indexOf(win.id);
            if (i <= 0) return;
            [reihe[0], reihe[i]] = [reihe[i], reihe[0]];
            this._legen();
        },

        schliessen() {
            const win = this._aktivesFenster();
            if (win) WM().closeWindow(win.id);
        },

        vollbild() {
            const win = this._aktivesFenster();
            if (!win) return;
            this.voll[this.ws] = this.voll[this.ws] === win.id ? null : win.id;
            this._legen();
        },

        schwebend() {
            const win = this._aktivesFenster();
            if (!win) return;
            const k = this.kacheln.get(win.id);
            k.schwebend = !k.schwebend;
            if (k.schwebend) {
                [win.outline, win.content].forEach(n => n.classList.remove('zenit-kachel'));
                const f = this._flaeche();
                const w = Math.min(k.vorher.size.w, f.w * 0.7), h = Math.min(k.vorher.size.h, f.h * 0.7);
                WM()._setGeometry(win, { x: Math.round(f.x + (f.w - w) / 2), y: Math.round(f.y + (f.h - h) / 2 - win.headerHeight / 2) }, { w, h });
            }
            this._legen();
            WM().focusWindow(win.id);
        },

        async konsole() {
            const wm = WM();
            const win = wm.windows.konsole;
            if (win && !win.minimized) {
                // Konsole schon offen: neuer Bereich darin (kitty-Split)
                const ks = win.content.querySelector('.Ks')?._konsole;
                if (ks && window.Konsole) {
                    if (this.kacheln.get('konsole')?.ws !== this.ws) this.verschiebeHer('konsole');
                    wm.focusWindow('konsole');
                    window.Konsole.neuerBereich(ks, ks.aktiv, ks.aktiv?.aktiv);
                    return;
                }
            }
            if (win?.minimized) wm.restoreWindow('konsole');
            await window.openKonsole?.();
        },

        verschiebeHer(id) {
            const k = this.kacheln.get(id);
            if (!k || k.ws === this.ws) return;
            this.reihen[k.ws] = this._reihe(k.ws).filter(x => x !== id);
            k.ws = this.ws;
            this._reihe(this.ws).push(id);
            this._legen();
        },

        run(filter = null) {
            const O = window.Orbit;
            if (!O?.kernOeffnen) return;
            O.kernOeffnen();
            if (filter) O._filterSetzen?.(filter);
        },

        einstellungen(seite = null) {
            const root = document.querySelector('.Einstellungen-placeholder');
            if (!root?.classList.contains('Open')) window.placeholder_setting?.();
            if (seite) window.setTimeout(() => window.Orbit?._osSeite?.(seite), 60);
        },

        appMenue() {
            const win = this._aktivesFenster();
            const ks = win?.content.querySelector('.Ks')?._konsole;
            if (ks && window.Konsole) return window.Konsole.menueAuf(ks);
            if (win?.id === 'code' && window.AstrieCode?.instanz) return window.AstrieCode.palette(window.AstrieCode.instanz, 'aktionen');
            this._hinweis(T('Diese App hat kein eigenes Menü'));
        },

        ausfuehren(id) {
            const los = {
                konsole: () => this.konsole(),
                quake: () => this.quake(),
                schliessen: () => this.schliessen(),
                vollbild: () => this.vollbild(),
                schwebend: () => this.schwebend(),
                run: () => this.run(),
                apps: () => this.run('apps'),
                einstellungen: () => this.einstellungen(),
                alle: () => this.einstellungen('kuerzel'),
                appmenue: () => this.appMenue()
            }[id];
            if (los) return los();
            const extra = this.eintraege.find(e => e.id === id);
            try { extra?.los?.(); } catch (fehler) { console.warn('[Zenit]', fehler); }
        },

        /** Eigener Eintrag nach der Zenit-Taste (für Mods) → Funktion zum Entfernen */
        eintragen({ id, taste, name, los }) {
            if (!id || !taste || typeof los !== 'function') return () => {};
            this.eintraege = this.eintraege.filter(e => e.id !== id);
            this.eintraege.push({ id, taste: String(taste).toLowerCase(), name: String(name || id), los });
            return () => { this.eintraege = this.eintraege.filter(e => e.id !== id); };
        },

        // ------------------------------------------------------------------ Zenit-Taste (zweimal Strg)

        _gesperrt() {
            const gretter = document.querySelector('.Gretter-ui');
            return Boolean(gretter && !gretter.classList.contains('fertig') && gretter.offsetParent !== null);
        },

        _runter(event) {
            if (!this.aktiv) return;
            if (this.offen) return this._folgeTaste(event);
            const k = K()?.laden();
            if (!k) return;
            if (event.key === k.taste) {
                if (!event.repeat) { this.strg.runter = performance.now(); this.strg.andere = false; }
                return;
            }
            this.strg.andere = true;
            this.strg.letztesHoch = 0;
            // Direkt mit Super (wie Hyprland), wenn gewählt
            if ((k.modus === 'super' || k.modus === 'beides') && event.metaKey && !event.ctrlKey && !event.altKey && !K().nimmt) {
                if (this._taste(event, k)) { event.preventDefault(); event.stopPropagation(); }
            }
        },

        _hoch(event) {
            if (!this.aktiv || this.offen || K()?.nimmt) return;
            const k = K()?.laden();
            if (!k || event.key !== k.taste || k.modus === 'super') return;
            const jetzt = performance.now();
            if (this.strg.andere || jetzt - this.strg.runter > 300) { this.strg.letztesHoch = 0; return; }
            if (jetzt - this.strg.letztesHoch < k.fenster) {
                this.strg.letztesHoch = 0;
                if (!this._gesperrt()) this.uebersicht();
            } else {
                this.strg.letztesHoch = jetzt;
            }
        },

        /** Eine Taste nach der Zenit-Taste (oder mit Super) → true, wenn etwas passiert ist */
        _taste(event, k = K().laden()) {
            const taste = event.key.length === 1 ? event.key.toLowerCase() : event.key;
            const ziffer = /^Digit([1-9])$/.exec(event.code)?.[1];
            if (ziffer) {
                event.shiftKey ? this.verschieben(Number(ziffer)) : this.arbeitsflaeche(Number(ziffer));
                return true;
            }
            if (RICHTUNG[taste] && !event.shiftKey) { this.fokus(taste); return 'nochmal'; }
            if (taste === 'Enter' && event.shiftKey) { this.tauschen(); return true; }
            const a = K().aktionFuer(taste === ' ' ? ' ' : taste, k);
            if (a) { this.ausfuehren(a.id); return true; }
            const extra = this.eintraege.find(e => e.taste === taste);
            if (extra) { this.ausfuehren(extra.id); return true; }
            return false;
        },

        _folgeTaste(event) {
            if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            if (event.key === 'Escape') return this._uebersichtZu();
            const ergebnis = this._taste(event);
            if (ergebnis === 'nochmal') { this._zeitStarten(); return; } // HJKL: Übersicht bleibt, mehrmals drücken
            this._uebersichtZu();
            if (!ergebnis) this._hinweis(T('{1} ist nach der Zenit-Taste nicht belegt', K().name(event.key)));
        },

        uebersicht() {
            if (!this.aktiv) return;
            if (!this.ebene) this._uebersichtBauen();
            this._uebersichtFuellen();
            this.offen = true;
            this.ebene.hidden = false;
            requestAnimationFrame(() => this.ebene.classList.add('offen'));
            this.leiste?.classList.add('wartet');
            this._zeitStarten();
            ton('menu-open');
            const k = K().laden();
            if (!k.zenitGetestet) {
                K().speichern({ zenitGetestet: Date.now() });
                this._startKarte?.remove();
                this._toast(T('Zenit-Taste getestet: kommt an'));
            }
        },

        _uebersichtZu() {
            if (!this.offen) return;
            this.offen = false;
            window.clearTimeout(this._zeit);
            window.cancelAnimationFrame(this._zeitRaf);
            this.leiste?.classList.remove('wartet');
            this.ebene.classList.remove('offen');
            window.setTimeout(() => { if (!this.offen) this.ebene.hidden = true; }, 160);
        },

        _zeitStarten() {
            window.clearTimeout(this._zeit);
            window.cancelAnimationFrame(this._zeitRaf);
            const start = performance.now();
            this._zeit = window.setTimeout(() => this._uebersichtZu(), WARTEN_MS);
            const balken = this.ebene.querySelector('.Zn-zeit i');
            const text = this.ebene.querySelector('.Zn-zeit-text');
            const schritt = () => {
                const rest = Math.max(0, WARTEN_MS - (performance.now() - start));
                balken.style.width = `${(rest / WARTEN_MS) * 100}%`;
                text.textContent = `${(rest / 1000).toLocaleString(window.Sprache?.locale || 'de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
                if (rest > 0 && this.offen) this._zeitRaf = requestAnimationFrame(schritt);
            };
            schritt();
        },

        _uebersichtBauen() {
            const ebene = el('div', 'Zn-ebene');
            ebene.hidden = true;
            ebene.addEventListener('pointerdown', event => { if (event.target === ebene) this._uebersichtZu(); });
            const karte = el('div', 'Zn-karte');
            karte.setAttribute('role', 'dialog');
            karte.setAttribute('aria-label', 'Zenit');
            const kopf = el('div', 'Zn-kopf');
            this._kopfText = el('span', 'Zn-kopf-text');
            const zeit = el('span', 'Zn-zeit');
            zeit.append(el('i'));
            kopf.append(el('b', 'Zn-marke-text', '⁂ Zenit'), this._kopfText, zeit, el('span', 'Zn-zeit-text'));
            this._raster = el('div', 'Zn-raster');
            const fuss = el('div', 'Zn-fuss');
            this._fussLinks = el('span');
            this._fussRechts = el('span');
            fuss.append(this._fussLinks, this._fussRechts);
            karte.append(kopf, this._raster, fuss);
            ebene.append(karte);
            document.body.append(ebene);
            this.ebene = ebene;
        },

        _uebersichtFuellen() {
            const k = K().laden();
            const name = K().name(k.taste);
            this._kopfText.textContent = T('{1} · {2} erkannt – jetzt eine Taste', name, name);
            const tasten = (...t) => {
                const box = el('span', 'Zn-tasten');
                t.forEach(x => box.append(x === '+' ? el('em', '', '+') : el('kbd', '', x)));
                return box;
            };
            const fest = id => K().name(K().tasteVon(id, k));
            const zeilen = [
                ['konsole', tasten(fest('konsole')), 'Konsole (neue Kachel)', true],
                ['quake', tasten(fest('quake')), 'Quake-Konsole'],
                ['schliessen', tasten(fest('schliessen')), 'Kachel schließen'],
                ['fokus', tasten('H', 'J', 'K', 'L'), 'Fokus'],
                ['arbeitsflaeche', tasten('1–9'), 'Arbeitsfläche'],
                ['verschieben', tasten('⇧', '+', '1–9'), 'Kachel verschieben'],
                ['vollbild', tasten(fest('vollbild')), 'Vollbild'],
                ['schwebend', tasten(fest('schwebend')), 'Schwebend'],
                ['run', tasten(fest('run')), 'Run Anything'],
                ['apps', tasten(fest('apps')), 'Apps / Starter'],
                ['einstellungen', tasten(fest('einstellungen')), 'Einstellungen'],
                ['alle', tasten(fest('alle')), 'Alle Kürzel'],
                ...this.eintraege.map(e => [e.id, tasten(K().name(e.taste)), e.name, false, true])
            ];
            this._raster.replaceChildren(...zeilen.map(([id, t, text, hervor, roh]) => {
                const z = knopf(`Zn-eintrag${hervor ? ' an' : ''}`);
                z.append(t, el('span', '', roh ? text : T(text)));
                z.addEventListener('click', () => {
                    this._uebersichtZu();
                    if (id === 'fokus') return this.fokus('l');
                    if (id === 'arbeitsflaeche') return this.arbeitsflaeche(this.ws % 9 + 1);
                    if (id === 'verschieben') return this.verschieben(this.ws % 9 + 1);
                    this.ausfuehren(id);
                });
                return z;
            }));
            this._fussLinks.textContent = T('Esc bricht ab · H J K L mehrmals drücken = weiter springen');
            const win = this._aktivesFenster();
            const hatMenue = win && (win.content.querySelector('.Ks') || win.id === 'code');
            this._fussRechts.textContent = hatMenue ? T('{1}: Menü von {2}', fest('appmenue'), win.title) : T('Mods können eigene Einträge hinzufügen');
        },

        // ------------------------------------------------------------------ Quake-Konsole

        async quake() {
            if (!this.quakeEl) {
                const box = el('div', 'Zn-quake');
                box.hidden = true;
                const halter = el('div', 'Zn-quake-halter');
                box.append(halter, el('div', 'Zn-quake-griff'));
                document.body.append(box);
                this.quakeEl = box;
                this.quakeEnde = new AbortController();
                const rt = window.AstrieRuntime;
                const [vorlage] = await Promise.all([
                    rt.loadTemplate('/ui/Konsole.html', 'Konsole-ui'),
                    rt.loadStyle('/ui/Ui_css/Konsole.css'),
                    window.Konsole ? null : rt.loadScript('/JavaScript/Apps/Konsole.js')
                ]);
                halter.replaceChildren(vorlage);
                await window.Konsole.mount(halter, this.quakeEnde.signal, { cwd: null, leer: () => this._quakeZu(), titel: () => {} });
                box.addEventListener('keydown', event => { if (event.key === 'Escape' && !event.defaultPrevented && event.shiftKey) this._quakeZu(); });
            }
            const offen = !this.quakeEl.hidden && this.quakeEl.classList.contains('offen');
            if (offen) return this._quakeZu();
            this._quakeVorher = document.activeElement;
            this.quakeEl.hidden = false;
            requestAnimationFrame(() => this.quakeEl.classList.add('offen'));
            ton('menu-open');
            window.setTimeout(() => this.quakeEl.querySelector('.Ks-bereich.aktiv .Ks-ein, .Ks-ein')?.focus({ preventScroll: true }), 60);
        },

        _quakeZu() {
            if (!this.quakeEl || this.quakeEl.hidden) return;
            this.quakeEl.classList.remove('offen');
            window.setTimeout(() => { if (!this.quakeEl.classList.contains('offen')) this.quakeEl.hidden = true; }, 220);
            this._quakeVorher?.focus?.({ preventScroll: true });
        },

        // ------------------------------------------------------------------ Leiste (Waybar)

        _leisteBauen() {
            const leiste = el('nav', 'Zn-leiste');
            leiste.setAttribute('aria-label', 'Zenit');
            this.marke = knopf('Zn-pill Zn-marke', '', 'Zenit-Taste: zweimal Strg');
            this.marke.innerHTML = '<span>⟁ Zenit</span><i>⁂</i><em></em>';
            this.marke.addEventListener('click', () => this.offen ? this._uebersichtZu() : this.uebersicht());
            this.wsBox = el('div', 'Zn-pill Zn-ws');
            this.wsBox.setAttribute('role', 'tablist');
            this.titel = el('span', 'Zn-pill Zn-titel');
            const links = el('div', 'Zn-seite');
            links.append(this.marke, this.wsBox, this.titel);

            this.musik = knopf('Zn-pill Zn-musik', '', 'Mediaplayer');
            this.musik.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="7" width="2.4" height="7" rx="1"/><rect x="5" y="3" width="2.4" height="11" rx="1"/><rect x="9" y="5" width="2.4" height="9" rx="1"/><rect x="13" y="2" width="2.4" height="12" rx="1"/></svg><span></span>';
            this.musik.addEventListener('click', () => window.mediaplayer_user?.());
            this.mods = knopf('Zn-pill Zn-mods', '', 'Mod Loader');
            this.mods.addEventListener('click', () => window.openModLoader?.());
            this.glocke = knopf('Zn-pill Zn-glocke', '', 'Benachrichtigungen');
            this.glocke.addEventListener('click', () => window.Benachrichtigungen?.panelUmschalten?.());
            this.laut = knopf('Zn-pill Zn-laut', '', 'Lautstärke (Mausrad)');
            this.laut.addEventListener('wheel', event => {
                const mp = window.Mediaplayer;
                const regler = document.querySelector('#Volume-slider, [data-volume-slider], .Volume-slider');
                if (!mp) return;
                event.preventDefault();
                const neu = Math.max(0, Math.min(1, (mp.targetVolume?.() ?? 0.5) + (event.deltaY < 0 ? 0.05 : -0.05)));
                if (typeof mp.setVolume === 'function') mp.setVolume(neu);
                else if (regler) { regler.value = String(Math.round(neu * 100)); regler.dispatchEvent(new Event('input', { bubbles: true })); }
                this._tick();
            }, { passive: false });
            this.uhrEl = knopf('Zn-pill Zn-uhr', '', 'Datum');
            this.uhrEl.addEventListener('click', () => { this._datum = !this._datum; this._tick(); });
            const rechts = el('div', 'Zn-seite rechts');
            rechts.append(this.musik, this.mods, this.glocke, this.laut, this.uhrEl);
            leiste.append(links, rechts);
            document.body.append(leiste);
            this.leiste = leiste;
        },

        _leisteZeichnen() {
            if (!this.leiste || !this.aktiv) return;
            const wm = WM();
            const benutzt = new Set([...this.kacheln.values()].map(k => k.ws));
            const bis = Math.max(4, this.ws, ...benutzt);
            const knoepfe = [];
            for (let n = 1; n <= bis; n++) {
                const b = knopf(`Zn-ws-knopf${n === this.ws ? ' an' : ''}${benutzt.has(n) ? ' voll' : ''}`, String(n), T('Arbeitsfläche {1}', n));
                b.setAttribute('role', 'tab');
                b.setAttribute('aria-selected', String(n === this.ws));
                if (n === this.ws && benutzt.has(n)) b.append(el('i', '', '◆'));
                b.addEventListener('click', () => this.arbeitsflaeche(n));
                knoepfe.push(b);
            }
            this.wsBox.replaceChildren(...knoepfe);
            const win = this._aktivesFenster();
            const name = T(K()?.name(K()?.laden().taste) || 'Strg');
            // Titel aus der Kopfzeile (Apps wie die Konsole schreiben dort den Ordner hinein)
            const kopf = win?.header?.querySelector('.Window-title, h1, h2, span')?.textContent?.trim();
            const leer = window.TVModus?.aktiv ? 'Big Screen' : T('Leer · {1} dann Enter öffnet die Konsole', `${name} · ${name}`);
            this.titel.textContent = win ? (kopf || win.title) : leer;
            this.titel.classList.toggle('leer', !win);
            this.marke.querySelector('em').textContent = T('wartet …');
            void wm;
        },

        _tick() {
            if (!this.aktiv || !this.leiste || document.hidden) return;
            const jetzt = new Date();
            const loc = window.Sprache?.locale || 'de-DE';
            this.uhrEl.textContent = this._datum
                ? jetzt.toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' })
                : jetzt.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });

            const mp = window.Mediaplayer;
            const track = mp?.tracks?.[mp.currentIndex];
            const spielt = Boolean(track && mp.audio && !mp.audio.paused);
            this.musik.hidden = !track;
            if (track) {
                let bpm = '';
                const tl = track.beatmap && window.Osu?.timelineFor ? Osu.timelineFor(track.beatmap) : null;
                if (tl?.length && Osu._stateAt) {
                    const p = Osu._stateAt(tl, (mp.audio?.currentTime || 0) * 1000);
                    if (p?.beatLength > 0) bpm = ` · ${Math.round(60000 / p.beatLength)} BPM`;
                }
                this.musik.querySelector('span').textContent = `${String(track.title || '').slice(0, 28)}${bpm}`;
                this.musik.classList.toggle('spielt', spielt);
            }
            const mods = [...(window.AstrieMods?.mods?.values?.() || [])].filter(m => m.status === 'laeuft' || m.zustand === 'laeuft' || m.aktiv);
            this.mods.textContent = `mods ${mods.length}`;
            this.mods.hidden = !window.AstrieMods;
            const zahl = window.Benachrichtigungen?.ungelesen?.() || 0;
            this.glocke.textContent = zahl ? `🔔 ${zahl > 9 ? '9+' : zahl}` : '🔔';
            this.glocke.classList.toggle('neu', zahl > 0);
            const vol = mp?.targetVolume?.();
            this.laut.hidden = typeof vol !== 'number';
            if (typeof vol === 'number') this.laut.textContent = `◐ ${Math.round(vol * 100)}%`;
        },

        // ------------------------------------------------------------------ Hinweise & erster Start

        _hinweis(text) {
            let h = document.querySelector('.Zn-hinweis');
            if (!h) { h = el('div', 'Zn-hinweis'); document.body.append(h); }
            h.textContent = text;
            h.classList.remove('weg');
            void h.offsetWidth;
            h.classList.add('da');
            window.clearTimeout(this._hinweisZeit);
            this._hinweisZeit = window.setTimeout(() => h.classList.remove('da'), 1800);
        },

        _toast(text) {
            const t = el('div', 'Zn-toast');
            t.append(el('i', '', '✓'), el('span', '', text));
            document.body.append(t);
            requestAnimationFrame(() => t.classList.add('da'));
            window.setTimeout(() => { t.classList.remove('da'); window.setTimeout(() => t.remove(), 300); }, 3600);
        },

        /** Beim ersten Start: Zenit-Taste ausprobieren lassen (sie wird dabei gleich getestet) */
        _ersterStart() {
            const k = K()?.laden();
            if (!k || k.zenitGetestet || this._startKarte?.isConnected) return;
            if (!k.vorlagen.length) K().speichern({ vorlagen: K().vermuten() });
            const karte = el('div', 'Zn-start');
            const name = K().name(k.taste);
            karte.append(
                el('b', '', T('Willkommen in Zenit')),
                el('p', '', T('Tippe zweimal {1} – dann eine Taste. Enter öffnet die Konsole, / zeigt alle Kürzel.', name))
            );
            const tasten = el('div', 'Zn-start-tasten');
            tasten.append(el('kbd', '', name), el('span', '', '·'), el('kbd', '', name));
            const reihe = el('div', 'Zn-start-reihe');
            const einrichten = knopf('Zn-start-knopf', T('Kürzel einrichten'));
            einrichten.addEventListener('click', () => { karte.remove(); this.einstellungen('kuerzel'); });
            const zu = knopf('Zn-start-knopf leise', T('Später'));
            zu.addEventListener('click', () => karte.remove());
            reihe.append(einrichten, zu);
            karte.prepend(tasten);
            karte.append(reihe);
            document.body.append(karte);
            this._startKarte = karte;
            // Wer die Kürzel-Seite anders öffnet, braucht die Karte nicht mehr
            document.addEventListener('astrie-einstellungen-seite', event => {
                if (event.detail?.id === 'kuerzel') karte.remove();
            });
        }
    };

    window.Zenit = Zenit;
    const los = () => Zenit.init();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', los, { once: true });
    else los();
})();
