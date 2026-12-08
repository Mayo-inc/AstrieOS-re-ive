/* Orbit – Sternbilder (Arbeitsflächen) und Tiling (Fenster ordnen sich selbst an).
 *
 * Jedes Fenster gehört zu genau einem Sternbild. Nur die Fenster des aktiven Sternbilds sind zu sehen;
 * Mediaplayer und Meldungen gehören überall dazu (Einstellungen und Nutzercenter sind in Orbit normale Fenster).
 * Wechseln: Klick in der Leiste, Strg + Alt + ←/→ oder 1–9, Kern („web“ …).
 * Verschieben: Fenster an der Titelleiste auf ein Sternbild in der Leiste ziehen, oder in der Übersicht
 * (Klick auf das aktive Sternbild / Strg + Alt + ↑) von Karte zu Karte ziehen.
 * Tiling pro Sternbild (Knopf neben „+“): das erste Fenster groß links, die anderen rechts gestapelt.
 * Ein Fenster auf ein anderes ziehen tauscht die Plätze; das große links breiter/schmaler ziehen ändert das Verhältnis.
 * Erweitert window.Orbit (Orbit.js muss vorher geladen sein). */
(() => {
    const Orbit = window.Orbit;
    if (!Orbit) return;

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const svg = inhalt => {
        const span = el('span', 'Orbit-svg');
        span.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${inhalt}</svg>`;
        return span;
    };
    const SVG_KACHELN = '<rect x="3" y="3" width="10" height="18" rx="2"/><rect x="15" y="3" width="6" height="8" rx="1.5"/><rect x="15" y="13" width="6" height="8" rx="1.5"/>';
    const SVG_PLUS = '<path d="M12 5v14M5 12h14"/>';
    const ton = name => { if (typeof Sound !== 'undefined') Sound.play(name); };
    const klemmen = (wert, min, max) => Math.min(max, Math.max(min, wert));
    const STANDARD = [{ id: 's1', name: 'Musik' }, { id: 's2', name: 'Web' }, { id: 's3', name: 'Mods' }];
    const MAX = 9;
    const LUECKE = 12;

    const wm = () => window.WindowManager;
    const fenster = id => wm()?.windows?.[id] || null;
    const beide = (win, fn) => { if (win) { fn(win.outline); fn(win.content); } };

    Object.assign(Orbit, {
        SB_EINSTELLUNG: 'orbitSternbilder',
        sb: null,
        zuordnung: new Map(), // Fenster-ID → Sternbild-ID
        reihen: new Map(),    // Sternbild-ID → Fenster-IDs in Tiling-Reihenfolge

        // ------------------------------------------------------------------ Daten

        _sbLaden() {
            const gespeichert = window.Nutzerspeicher?.getSetting?.(this.SB_EINSTELLUNG, null);
            let liste = Array.isArray(gespeichert?.liste) ? gespeichert.liste
                .filter(x => x && typeof x.id === 'string')
                .slice(0, MAX)
                .map(x => ({
                    id: x.id, name: String(x.name || 'Sternbild').slice(0, 24), kacheln: Boolean(x.kacheln), verhaeltnis: klemmen(Number(x.verhaeltnis) || 0.6, 0.3, 0.8),
                    // aus der Sternwarte: Form des echten Sternbilds als SVG-Pfad (24 × 24)
                    ...(typeof x.form === 'string' && /^[ML0-9. -]+$/.test(x.form) ? { form: x.form.slice(0, 900), himmel: String(x.himmel || '').slice(0, 8) } : {})
                })) : [];
            if (!liste.length) liste = STANDARD.map(x => ({ ...x, kacheln: false, verhaeltnis: 0.6 }));
            const aktiv = liste.some(x => x.id === gespeichert?.aktiv) ? gespeichert.aktiv : liste[0].id;
            this.sb = { liste, aktiv };
        },

        _sbSpeichern() {
            window.Nutzerspeicher?.setSetting?.(this.SB_EINSTELLUNG, { liste: this.sb.liste, aktiv: this.sb.aktiv });
        },

        sternbild(id = this.sb?.aktiv) {
            return this.sb?.liste.find(x => x.id === id) || null;
        },

        _reihe(id) {
            if (!this.reihen.has(id)) this.reihen.set(id, []);
            return this.reihen.get(id);
        },

        _sbVon(fensterId) {
            if (!this.zuordnung.has(fensterId)) this._zuordnen(fensterId, this.sb.aktiv);
            return this.zuordnung.get(fensterId);
        },

        _zuordnen(fensterId, sbId) {
            const alt = this.zuordnung.get(fensterId);
            if (alt) {
                const reihe = this._reihe(alt);
                const i = reihe.indexOf(fensterId);
                if (i >= 0) reihe.splice(i, 1);
            }
            this.zuordnung.set(fensterId, sbId);
            this._reihe(sbId).push(fensterId);
        },

        _anzahl(sbId) {
            return this._reihe(sbId).filter(id => fenster(id)).length;
        },

        // ------------------------------------------------------------------ Start / an / aus

        _sbInit() {
            if (this.sb) return;
            this._sbLaden();
            const nurOrbit = fn => event => { if (this.aktiv) fn(event.detail || {}); };
            window.addEventListener('astrie-window-opened', nurOrbit(d => this._fensterNeu(d.id)));
            window.addEventListener('astrie-window-closed', nurOrbit(d => this._fensterWeg(d.id)));
            window.addEventListener('astrie-window-minimized', nurOrbit(d => this._kacheln(this.zuordnung.get(d.id))));
            window.addEventListener('astrie-window-restored', nurOrbit(d => this._kacheln(this.zuordnung.get(d.id))));
            window.addEventListener('astrie-window-state-changed', nurOrbit(d => this._kacheln(this.zuordnung.get(d.id))));
            window.addEventListener('astrie-window-focused', nurOrbit(d => {
                const sbId = this.zuordnung.get(d.id);
                if (sbId && sbId !== this.sb.aktiv && !this._sbWechselt) this.sternbildWechseln(sbId, { fokus: false });
            }));
            window.addEventListener('astrie-window-dragging', nurOrbit(d => this._ziehen(d)));
            window.addEventListener('astrie-window-dropped', nurOrbit(d => this._abgelegt(d)));
            window.addEventListener('resize', () => {
                if (!this.aktiv) return;
                window.clearTimeout(this._resizeTimer);
                this._resizeTimer = window.setTimeout(() => this._kacheln(this.sb.aktiv, { animiert: false }), 60);
            });
            document.addEventListener('keydown', event => this._sbTaste(event), true);
            // Anderes Konto: dessen Sternbilder laden, offene Fenster landen im aktiven.
            window.addEventListener('astrie-account-changed', () => {
                this._sbLaden();
                this.reihen.clear();
                const ids = [...this.zuordnung.keys()];
                this.zuordnung.clear();
                ids.forEach(id => this._zuordnen(id, this.sb.aktiv));
                if (this.aktiv) {
                    this._sichtbarkeit();
                    this._sbLeisteRendern();
                }
            });
            document.addEventListener('pointerdown', event => {
                if (this.sbMenue && !this.sbMenue.contains(event.target)) this._menueZu();
            }, true);
        },

        _sbAnwenden(an) {
            this._sbInit();
            const manager = wm();
            if (an) {
                if (manager) manager.focusFilter = win => this._sbVon(win.id) === this.sb.aktiv;
                Object.keys(manager?.windows || {}).forEach(id => this._sbVon(id));
                this._sichtbarkeit();
                this._sbLeisteRendern();
                this._kacheln(this.sb.aktiv, { animiert: false });
            } else {
                if (manager) manager.focusFilter = null;
                Object.values(manager?.windows || {}).forEach(win => beide(win, node => node.classList.remove('orbit-weg', 'orbit-weg-sofort')));
                this.uebersichtSchliessen?.();
                this._menueZu();
            }
        },

        // ------------------------------------------------------------------ Fenster-Ereignisse

        _fensterNeu(id) {
            this._zuordnen(id, this.sb.aktiv);
            this._sichtbarkeit();
            this._sbLeisteRendern();
            this._kacheln(this.sb.aktiv);
        },

        _fensterWeg(id) {
            const sbId = this.zuordnung.get(id);
            if (!sbId) return;
            const reihe = this._reihe(sbId);
            const i = reihe.indexOf(id);
            if (i >= 0) reihe.splice(i, 1);
            this.zuordnung.delete(id);
            this._sbLeisteRendern();
            // erst kacheln, wenn das Fenster weg animiert ist
            window.setTimeout(() => this._kacheln(sbId), 30);
        },

        _sichtbarkeit() {
            Object.values(wm()?.windows || {}).forEach(win => {
                const weg = this._sbVon(win.id) !== this.sb.aktiv;
                beide(win, node => node.classList.toggle('orbit-weg', weg));
            });
        },

        // ------------------------------------------------------------------ Wechseln & Verschieben

        sternbildWechseln(id, { fokus = true } = {}) {
            if (!this.aktiv || !this.sternbild(id) || id === this.sb.aktiv) return;
            const liste = this.sb.liste;
            const richtung = liste.findIndex(x => x.id === id) > liste.findIndex(x => x.id === this.sb.aktiv) ? 1 : -1;
            this.sb.aktiv = id;
            this._sbSpeichern();
            const reduziert = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            Object.values(wm()?.windows || {}).forEach(win => {
                const hier = this._sbVon(win.id) === id;
                if (!hier) {
                    beide(win, node => {
                        node.style.setProperty('--orbit-weg-x', `${-70 * richtung}px`);
                        node.classList.add('orbit-weg');
                    });
                } else if (win.outline.classList.contains('orbit-weg')) {
                    // von der anderen Seite hereingleiten
                    beide(win, node => {
                        node.classList.add('orbit-weg-sofort');
                        node.style.setProperty('--orbit-weg-x', `${70 * richtung}px`);
                    });
                    void win.outline.offsetWidth;
                    beide(win, node => {
                        node.classList.remove('orbit-weg-sofort', 'orbit-weg');
                        node.classList.add('orbit-rein');
                    });
                    window.setTimeout(() => beide(win, node => node.classList.remove('orbit-rein')), 340);
                }
                if (reduziert) beide(win, node => node.style.removeProperty('--orbit-weg-x'));
            });
            this._kacheln(id, { animiert: false });
            if (fokus) {
                this._sbWechselt = true;
                wm()?._focusTopWindow?.();
                this._sbWechselt = false;
            }
            this._sbLeisteRendern();
            this._aktualisieren();
            this._nameZeigen(this.sternbild(id).name);
            ton('menu-open');
            window.dispatchEvent(new CustomEvent('astrie-orbit', { detail: { art: 'sternbild', id } }));
        },

        _nachbar(schritt) {
            const liste = this.sb.liste;
            const i = liste.findIndex(x => x.id === this.sb.aktiv);
            return liste[(i + schritt + liste.length) % liste.length]?.id;
        },

        fensterVerschieben(fensterId, sbId) {
            const alt = this.zuordnung.get(fensterId);
            if (!fenster(fensterId) || !this.sternbild(sbId) || alt === sbId) return false;
            this._zuordnen(fensterId, sbId);
            const win = fenster(fensterId);
            if (sbId !== this.sb.aktiv) {
                beide(win, node => {
                    node.style.setProperty('--orbit-weg-x', '0px');
                    node.classList.add('orbit-weg');
                });
                if (wm()._activeId === fensterId) wm()._focusTopWindow();
            } else {
                beide(win, node => node.classList.remove('orbit-weg'));
            }
            this._kacheln(alt);
            this._kacheln(sbId, { animiert: sbId === this.sb.aktiv });
            this._sbLeisteRendern();
            this._aktualisieren();
            this._pulsieren(sbId);
            ton('default-select');
            window.dispatchEvent(new CustomEvent('astrie-orbit', { detail: { art: 'sternbild-wurf' } }));
            return true;
        },

        neuesSternbild({ umbenennen = true } = {}) {
            if (this.sb.liste.length >= MAX) return null;
            let n = this.sb.liste.length + 1;
            while (this.sb.liste.some(x => x.name === `Sternbild ${n}`)) n++;
            const neu = { id: `s${Date.now().toString(36)}`, name: `Sternbild ${n}`, kacheln: false, verhaeltnis: 0.6 };
            this.sb.liste.push(neu);
            this._sbSpeichern();
            this.sternbildWechseln(neu.id);
            if (umbenennen) requestAnimationFrame(() => this._umbenennen(neu.id));
            return neu;
        },

        /** Sternwarte: ein echtes Sternbild als Arbeitsfläche (mit seiner Form in der Leiste).
         *  Klappt auch, wenn Orbit gerade nicht läuft – dann ist es beim nächsten Start da. */
        sternbildAusHimmel({ name, form, himmel }) {
            if (!this.sb) this._sbLaden();
            const da = this.sb.liste.find(x => x.himmel && x.himmel === himmel);
            const aktiv = Boolean(this.sbLeiste) && this.modus?.() === 'orbit';
            if (da) {
                if (aktiv) this.sternbildWechseln(da.id);
                return { sternbild: da, aktiv, schonDa: true };
            }
            if (this.sb.liste.length >= MAX) return null;
            const neu = { id: `s${Date.now().toString(36)}`, name: String(name || 'Sternbild').slice(0, 24), kacheln: false, verhaeltnis: 0.6 };
            if (typeof form === 'string' && /^[ML0-9. -]+$/.test(form)) Object.assign(neu, { form: form.slice(0, 900), himmel: String(himmel || '').slice(0, 8) });
            this.sb.liste.push(neu);
            this._sbSpeichern();
            if (aktiv) {
                this.sternbildWechseln(neu.id);
                this._sbLeisteRendern();
                this._pulsieren?.(neu.id);
            }
            return { sternbild: neu, aktiv, schonDa: false };
        },

        sternbildLoeschen(id) {
            const liste = this.sb.liste;
            if (liste.length <= 1) return;
            const i = liste.findIndex(x => x.id === id);
            if (i < 0) return;
            const ziel = liste[i === 0 ? 1 : i - 1].id;
            if (this.sb.aktiv === id) this.sternbildWechseln(ziel);
            [...this._reihe(id)].forEach(fid => this._zuordnen(fid, ziel));
            this.reihen.delete(id);
            liste.splice(i, 1);
            this._sbSpeichern();
            this._sichtbarkeit();
            this._kacheln(ziel);
            this._sbLeisteRendern();
            ton('menu-close');
        },

        kachelnUmschalten(id = this.sb.aktiv) {
            const sb = this.sternbild(id);
            if (!sb) return;
            sb.kacheln = !sb.kacheln;
            this._sbSpeichern();
            this._kacheln(id);
            this._sbLeisteRendern();
            ton('default-select');
        },

        // ------------------------------------------------------------------ Tiling

        _kachelFlaeche() {
            const grenzen = wm()?._availableBounds?.() || { width: window.innerWidth, height: window.innerHeight };
            return { x: LUECKE, y: LUECKE, w: grenzen.width - LUECKE * 2, h: grenzen.height - LUECKE * 2 };
        },

        _kachelPlaetze(anzahl, verhaeltnis) {
            const f = this._kachelFlaeche();
            if (!anzahl) return [];
            if (anzahl === 1) return [{ ...f }];
            if (f.w < 720) {
                // schmal: alle untereinander
                const h = (f.h - LUECKE * (anzahl - 1)) / anzahl;
                return Array.from({ length: anzahl }, (_, i) => ({ x: f.x, y: f.y + i * (h + LUECKE), w: f.w, h }));
            }
            const links = Math.round((f.w - LUECKE) * verhaeltnis);
            const rechtsX = f.x + links + LUECKE;
            const rechtsW = f.w - links - LUECKE;
            const stapel = anzahl - 1;
            const h = (f.h - LUECKE * (stapel - 1)) / stapel;
            return [{ x: f.x, y: f.y, w: links, h: f.h },
                ...Array.from({ length: stapel }, (_, i) => ({ x: rechtsX, y: f.y + i * (h + LUECKE), w: rechtsW, h }))];
        },

        _gekachelt(sbId) {
            return this._reihe(sbId).filter(id => {
                const win = fenster(id);
                return win && !win.minimized && win.state !== 'maximized';
            });
        },

        _kacheln(sbId, { animiert = true } = {}) {
            const sb = this.sternbild(sbId);
            const manager = wm();
            if (!this.aktiv || !sb?.kacheln || !manager || manager._interaction) return;
            const ids = this._gekachelt(sbId);
            const plaetze = this._kachelPlaetze(ids.length, sb.verhaeltnis);
            const gleiten = animiert && sbId === this.sb.aktiv && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            ids.forEach((id, i) => {
                const win = fenster(id);
                const platz = plaetze[i];
                if (gleiten) beide(win, node => node.classList.add('orbit-gleiten'));
                manager._setGeometry(win, { x: Math.round(platz.x), y: Math.round(platz.y) }, {
                    w: Math.round(platz.w), h: Math.max(80, Math.round(platz.h - win.headerHeight))
                });
            });
            if (gleiten) {
                window.clearTimeout(this._gleitenTimer);
                this._gleitenTimer = window.setTimeout(() => {
                    document.querySelectorAll('.orbit-gleiten').forEach(node => node.classList.remove('orbit-gleiten'));
                }, 320);
            }
        },

        // ------------------------------------------------------------------ Ziehen auf die Leiste / im Tiling

        _sbUnter(x, y) {
            if (!this.sbLeiste) return null;
            for (const knopf of this.sbLeiste.querySelectorAll('.Orbit-sb[data-id]')) {
                const r = knopf.getBoundingClientRect();
                if (x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 10 && y <= r.bottom + 10) return knopf;
            }
            return null;
        },

        _ziehen({ id, x, y }) {
            const knopf = this._sbUnter(x, y);
            const ziel = knopf && knopf.dataset.id !== this.zuordnung.get(id) ? knopf : null;
            this.sbLeiste?.querySelectorAll('.Orbit-sb.ziel').forEach(k => { if (k !== ziel) k.classList.remove('ziel'); });
            ziel?.classList.add('ziel');
            this.leiste?.classList.toggle('is-ziehziel', Boolean(ziel));
        },

        _abgelegt({ id, type, x, y, moved, startPos }) {
            this.sbLeiste?.querySelectorAll('.Orbit-sb.ziel').forEach(k => k.classList.remove('ziel'));
            this.leiste?.classList.remove('is-ziehziel');
            const sbId = this.zuordnung.get(id);
            const knopf = type === 'move' ? this._sbUnter(x, y) : null;
            if (knopf && knopf.dataset.id !== sbId) {
                // Das Fenster kehrt im neuen Sternbild an seinen alten Platz zurück (nicht unten an die Leiste).
                const win = fenster(id);
                if (win && startPos) wm()._setGeometry(win, startPos, win.size);
                this.fensterVerschieben(id, knopf.dataset.id);
                return;
            }
            const sb = this.sternbild(sbId);
            if (!sb?.kacheln) return;
            const ids = this._gekachelt(sbId);
            if (type === 'resize' && ids[0] === id && ids.length > 1) {
                // Breite des großen Fensters → neues Verhältnis
                const f = this._kachelFlaeche();
                sb.verhaeltnis = klemmen((fenster(id).size.w) / (f.w - LUECKE), 0.3, 0.8);
                this._sbSpeichern();
            } else if (type === 'move' && moved) {
                // Plätze tauschen: auf welchem Platz wurde losgelassen?
                const plaetze = this._kachelPlaetze(ids.length, sb.verhaeltnis);
                const ziel = plaetze.findIndex(p => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h);
                const von = ids.indexOf(id);
                if (ziel >= 0 && von >= 0 && ziel !== von) {
                    const reihe = this._reihe(sbId);
                    const a = reihe.indexOf(ids[von]);
                    const b = reihe.indexOf(ids[ziel]);
                    [reihe[a], reihe[b]] = [reihe[b], reihe[a]];
                }
            }
            this._kacheln(sbId);
        },

        // ------------------------------------------------------------------ Leiste

        _sbLeisteBauen() {
            const box = el('div', 'Orbit-sternbilder');
            box.setAttribute('role', 'tablist');
            box.setAttribute('aria-label', 'Sternbilder');
            this.sbLeiste = box;
            this._sbInit();
            this._sbLeisteRendern();
            return box;
        },

        _sbLeisteRendern() {
            const box = this.sbLeiste;
            if (!box || !this.sb || this._umbenennenLaeuft) return;
            box.replaceChildren();
            this.sb.liste.forEach((sb, i) => {
                const aktiv = sb.id === this.sb.aktiv;
                const anzahl = this._anzahl(sb.id);
                const knopf = el('button', `Orbit-sb${aktiv ? ' aktiv' : ''}`);
                knopf.type = 'button';
                knopf.dataset.id = sb.id;
                knopf.setAttribute('role', 'tab');
                knopf.setAttribute('aria-selected', String(aktiv));
                knopf.setAttribute('aria-label', aktiv ? `${sb.name}, ${anzahl} Fenster – Übersicht öffnen` : `${sb.name}, ${anzahl} Fenster`);
                knopf.dataset.tipp = aktiv ? `${sb.name} · Klick: Übersicht · Strg + Alt + ${i + 1}` : `${sb.name} · Strg + Alt + ${i + 1}`;
                const punkte = el('span', 'Orbit-sb-punkte');
                for (let k = 0; k < Math.min(4, anzahl); k++) punkte.append(el('i'));
                const stern = el('span', `Orbit-sb-stern${sb.form ? ' form' : ''}`);
                if (sb.form) stern.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${sb.form}"/></svg>`;
                knopf.append(stern, el('span', 'Orbit-sb-name', sb.name), punkte);
                if (sb.kacheln) knopf.append(svg(SVG_KACHELN));
                knopf.addEventListener('click', () => (sb.id === this.sb.aktiv ? this.uebersichtOeffnen() : this.sternbildWechseln(sb.id)));
                knopf.addEventListener('dblclick', event => { event.preventDefault(); this._umbenennen(sb.id); });
                knopf.addEventListener('contextmenu', event => { event.preventDefault(); this._menueAuf(sb.id, knopf); });
                box.append(knopf);
            });
            if (this.sb.liste.length < MAX) {
                const neu = el('button', 'Orbit-sb-knopf');
                neu.type = 'button';
                neu.dataset.tipp = 'Neues Sternbild';
                neu.setAttribute('aria-label', 'Neues Sternbild');
                neu.append(svg(SVG_PLUS));
                neu.addEventListener('click', () => this.neuesSternbild());
                box.append(neu);
            }
            const kacheln = el('button', 'Orbit-sb-knopf Orbit-kachel-knopf');
            kacheln.type = 'button';
            const an = Boolean(this.sternbild()?.kacheln);
            kacheln.setAttribute('aria-pressed', String(an));
            kacheln.setAttribute('aria-label', `Fenster automatisch anordnen: ${an ? 'an' : 'aus'}`);
            kacheln.dataset.tipp = `Fenster anordnen: ${an ? 'an' : 'aus'}`;
            kacheln.append(svg(SVG_KACHELN));
            kacheln.addEventListener('click', () => this.kachelnUmschalten());
            box.append(kacheln);
        },

        _pulsieren(sbId) {
            const knopf = this.sbLeiste?.querySelector(`.Orbit-sb[data-id="${CSS.escape(sbId)}"]`);
            if (!knopf) return;
            knopf.classList.remove('puls');
            void knopf.offsetWidth;
            knopf.classList.add('puls');
        },

        _nameZeigen(name) {
            let hinweis = document.querySelector('.Orbit-sb-hinweis');
            if (!hinweis) {
                hinweis = el('div', 'Orbit-sb-hinweis');
                hinweis.setAttribute('aria-live', 'polite');
                document.body.append(hinweis);
            }
            hinweis.textContent = name;
            hinweis.classList.remove('zeigen');
            void hinweis.offsetWidth;
            hinweis.classList.add('zeigen');
        },

        _umbenennen(id) {
            const knopf = this.sbLeiste?.querySelector(`.Orbit-sb[data-id="${CSS.escape(id)}"]`);
            const sb = this.sternbild(id);
            if (!knopf || !sb) return;
            this._menueZu();
            const name = knopf.querySelector('.Orbit-sb-name');
            const feld = el('input', 'Orbit-sb-feld');
            feld.value = sb.name;
            feld.maxLength = 24;
            feld.setAttribute('aria-label', 'Name des Sternbilds');
            feld.size = Math.max(4, sb.name.length);
            name.replaceWith(feld);
            this._umbenennenLaeuft = true;
            let fertig = false;
            const ende = speichern => {
                if (fertig) return;
                fertig = true;
                this._umbenennenLaeuft = false;
                const text = feld.value.trim();
                if (speichern && text) {
                    sb.name = text.slice(0, 24);
                    this._sbSpeichern();
                }
                this._sbLeisteRendern();
            };
            feld.addEventListener('input', () => { feld.size = Math.max(4, feld.value.length); });
            feld.addEventListener('keydown', event => {
                event.stopPropagation();
                if (event.key === 'Enter') ende(true);
                if (event.key === 'Escape') ende(false);
            });
            feld.addEventListener('blur', () => ende(true));
            feld.addEventListener('click', event => event.stopPropagation());
            feld.focus();
            feld.select();
        },

        _menueAuf(id, knopf) {
            this._menueZu();
            const sb = this.sternbild(id);
            const menue = el('div', 'Orbit-menue');
            menue.setAttribute('role', 'menu');
            const eintrag = (text, fn, aus = false) => {
                const b = el('button', 'Orbit-menue-eintrag', text);
                b.type = 'button';
                b.setAttribute('role', 'menuitem');
                b.disabled = aus;
                b.addEventListener('click', () => { this._menueZu(); fn(); });
                menue.append(b);
            };
            eintrag('Umbenennen', () => this._umbenennen(id));
            eintrag(sb.kacheln ? 'Fenster anordnen: ausschalten' : 'Fenster anordnen: anschalten', () => this.kachelnUmschalten(id));
            eintrag('Übersicht', () => this.uebersichtOeffnen());
            eintrag('Löschen', () => this.sternbildLoeschen(id), this.sb.liste.length <= 1);
            document.body.append(menue);
            const r = knopf.getBoundingClientRect();
            const m = menue.getBoundingClientRect();
            menue.style.left = `${Math.round(klemmen(r.left + r.width / 2 - m.width / 2, 8, window.innerWidth - m.width - 8))}px`;
            menue.style.top = `${Math.round(r.top - m.height - 12)}px`;
            this.sbMenue = menue;
            menue.querySelector('button')?.focus({ preventScroll: true });
        },

        _menueZu() {
            this.sbMenue?.remove();
            this.sbMenue = null;
        },

        _sbTaste(event) {
            if (!this.aktiv || this.offen || this._gesperrt?.()) return;
            if (event.key === 'Escape' && this.sbMenue) { this._menueZu(); return; }
            if (!event.ctrlKey || !event.altKey || event.metaKey) return;
            const ziffer = /^Digit([1-9])$/.exec(event.code)?.[1];
            let ziel = null;
            if (ziffer) ziel = this.sb.liste[Number(ziffer) - 1]?.id;
            else if (event.key === 'ArrowRight') ziel = this._nachbar(1);
            else if (event.key === 'ArrowLeft') ziel = this._nachbar(-1);
            else if (event.key === 'ArrowUp') {
                event.preventDefault();
                this.uebersichtUmschalten();
                return;
            } else return;
            event.preventDefault();
            if (ziel) this.sternbildWechseln(ziel);
        },

        // ------------------------------------------------------------------ Übersicht

        uebersichtUmschalten() {
            this.ueOffen ? this.uebersichtSchliessen() : this.uebersichtOeffnen();
        },

        uebersichtOeffnen() {
            if (!this.aktiv || this.ueOffen) return;
            if (this.offen) this.kernSchliessen();
            this._menueZu();
            this.ueOffen = true;
            const ebene = el('div', 'Orbit-uebersicht');
            ebene.setAttribute('role', 'dialog');
            ebene.setAttribute('aria-label', 'Sternbilder-Übersicht');
            const sterne = el('div', 'Orbit-ue-sterne');
            for (let i = 0; i < 90; i++) {
                const stern = el('i');
                stern.style.left = `${(i * 997) % 100}%`;
                stern.style.top = `${(i * 613) % 100}%`;
                stern.style.opacity = String(0.15 + (i % 7) / 12);
                stern.style.animationDelay = `${(i % 11) * 0.37}s`;
                sterne.append(stern);
            }
            const kopf = el('div', 'Orbit-ue-kopf');
            kopf.append(el('b', '', 'Sternbilder'), el('span', '', 'Klick: wechseln · Fenster ziehen: in ein anderes Sternbild · Esc: zurück'));
            this.ueLinien = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            this.ueLinien.classList.add('Orbit-ue-linien');
            this.ueKarten = el('div', 'Orbit-ue-karten');
            ebene.append(sterne, this.ueLinien, kopf, this.ueKarten);
            ebene.addEventListener('pointerdown', event => {
                if (event.target === ebene || event.target === this.ueKarten || event.target.closest('.Orbit-ue-sterne')) this.uebersichtSchliessen();
            });
            this._ueTaste = event => {
                if (event.key === 'Escape' && !event.defaultPrevented) {
                    event.preventDefault();
                    this.uebersichtSchliessen();
                }
            };
            document.addEventListener('keydown', this._ueTaste);
            document.body.append(ebene);
            this.ue = ebene;
            this._ueRendern();
            requestAnimationFrame(() => ebene.classList.add('Open'));
            ton('menu-open');
        },

        uebersichtSchliessen() {
            if (!this.ueOffen) return;
            this.ueOffen = false;
            document.removeEventListener('keydown', this._ueTaste);
            const ebene = this.ue;
            this.ue = null;
            ebene.classList.remove('Open');
            window.setTimeout(() => ebene.remove(), 220);
            ton('menu-close');
        },

        _ueRendern() {
            const karten = this.ueKarten;
            if (!karten) return;
            karten.replaceChildren();
            const B = window.innerWidth;
            const H = window.innerHeight;
            const breite = klemmen(Math.floor((Math.min(B, 1500) - 120) / Math.min(4, this.sb.liste.length + 1)) - 24, 200, 380);
            const s = breite / B;
            this.sb.liste.forEach(sb => {
                const karte = el('div', `Orbit-ue-karte${sb.id === this.sb.aktiv ? ' aktiv' : ''}`);
                karte.dataset.id = sb.id;
                const flaeche = el('div', 'Orbit-ue-flaeche');
                flaeche.style.width = `${breite}px`;
                flaeche.style.height = `${Math.round(H * s)}px`;
                const wallpaper = document.querySelector('.Desktop-wallpaper')?.src;
                if (wallpaper) flaeche.style.backgroundImage = `linear-gradient(rgb(10 6 18 / .35), rgb(10 6 18 / .35)), url("${wallpaper}")`;
                const ids = this._reihe(sb.id).filter(id => fenster(id));
                ids.sort((a, b) => Number(fenster(a).outline.style.zIndex) - Number(fenster(b).outline.style.zIndex));
                ids.forEach(id => {
                    const win = fenster(id);
                    const mini = el('div', `Orbit-ue-fenster${win.minimized ? ' klein' : ''}${id === wm()._activeId && sb.id === this.sb.aktiv ? ' fokus' : ''}`);
                    mini.dataset.fenster = id;
                    const pos = win.state === 'maximized' ? { x: 0, y: 0 } : win.pos;
                    const size = win.state === 'maximized' ? { w: B, h: (wm()._availableBounds().height - win.headerHeight) } : win.size;
                    Object.assign(mini.style, {
                        left: `${Math.round(pos.x * s)}px`, top: `${Math.round(pos.y * s)}px`,
                        width: `${Math.max(34, Math.round(size.w * s))}px`, height: `${Math.max(24, Math.round((size.h + win.headerHeight) * s))}px`
                    });
                    const leiste = el('span', 'Orbit-ue-fenster-kopf');
                    if (win.icon) {
                        const img = el('img');
                        img.src = win.icon;
                        img.alt = '';
                        leiste.append(img);
                    }
                    leiste.append(el('span', '', win.title || 'Fenster'));
                    mini.append(leiste);
                    mini.addEventListener('pointerdown', event => this._ueZiehen(event, mini, id));
                    flaeche.append(mini);
                });
                if (!ids.length) flaeche.append(el('span', 'Orbit-ue-leer', 'leer'));
                const name = el('div', 'Orbit-ue-name');
                name.append(el('span', 'Orbit-ue-stern'), el('b', '', sb.name),
                    el('span', '', sb.kacheln ? `${ids.length} Fenster · angeordnet` : `${ids.length} Fenster`));
                karte.append(flaeche, name);
                karte.addEventListener('click', event => {
                    if (event.target.closest('.Orbit-ue-fenster')) return;
                    this.sternbildWechseln(sb.id);
                    this.uebersichtSchliessen();
                });
                karten.append(karte);
            });
            if (this.sb.liste.length < MAX) {
                const neu = el('button', 'Orbit-ue-neu');
                neu.type = 'button';
                neu.style.width = `${breite}px`;
                neu.style.height = `${Math.round(H * s)}px`;
                neu.append(svg(SVG_PLUS), el('span', '', 'Neues Sternbild'));
                neu.addEventListener('click', () => { this.uebersichtSchliessen(); this.neuesSternbild(); });
                karten.append(neu);
            }
            requestAnimationFrame(() => this._ueLinienZeichnen());
        },

        _ueLinienZeichnen() {
            const svgEl = this.ueLinien;
            if (!svgEl || !this.ue) return;
            const sterne = [...this.ue.querySelectorAll('.Orbit-ue-stern')].map(s => {
                const r = s.getBoundingClientRect();
                return [r.left + r.width / 2, r.top + r.height / 2];
            });
            svgEl.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
            const pfad = sterne.map((p, i) => `${i ? 'L' : 'M'}${Math.round(p[0])} ${Math.round(p[1])}`).join(' ');
            svgEl.innerHTML = sterne.length > 1 ? `<path d="${pfad}"/>` : '';
        },

        _ueZiehen(event, mini, id) {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            const start = { x: event.clientX, y: event.clientY };
            const r = mini.getBoundingClientRect();
            let geist = null;
            let ziel = null;
            const bewegen = e => {
                const dx = e.clientX - start.x;
                const dy = e.clientY - start.y;
                if (!geist && Math.hypot(dx, dy) < 6) return;
                if (!geist) {
                    geist = mini.cloneNode(true);
                    geist.classList.add('Orbit-ue-geist');
                    Object.assign(geist.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
                    document.body.append(geist);
                    mini.classList.add('wird-gezogen');
                }
                geist.style.translate = `${dx}px ${dy}px`;
                const unter = document.elementsFromPoint(e.clientX, e.clientY).find(n => n.classList?.contains('Orbit-ue-karte'));
                if (unter !== ziel) {
                    ziel?.classList.remove('ziel');
                    ziel = unter && unter.dataset.id !== this.zuordnung.get(id) ? unter : null;
                    ziel?.classList.add('ziel');
                }
            };
            const los = () => {
                window.removeEventListener('pointermove', bewegen);
                window.removeEventListener('pointerup', los);
                window.removeEventListener('pointercancel', los);
                geist?.remove();
                mini.classList.remove('wird-gezogen');
                if (!geist) {
                    // einfacher Klick: dorthin wechseln und das Fenster nach vorne holen
                    const sbId = this.zuordnung.get(id);
                    this.uebersichtSchliessen();
                    if (sbId !== this.sb.aktiv) this.sternbildWechseln(sbId, { fokus: false });
                    const win = fenster(id);
                    if (win?.minimized) wm().restoreWindow(id);
                    else wm()?.focusWindow(id);
                    return;
                }
                if (ziel) {
                    this.fensterVerschieben(id, ziel.dataset.id);
                    this._ueRendern();
                }
            };
            window.addEventListener('pointermove', bewegen);
            window.addEventListener('pointerup', los);
            window.addEventListener('pointercancel', los);
        },

        // ------------------------------------------------------------------ Kern-Befehle

        _sbBefehle() {
            const ICON = name => `/Res/Bild/Icon/Topbar/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
            const aktiv = this.sternbild();
            const liste = this.sb.liste
                .filter(sb => sb.id !== this.sb.aktiv)
                .map(sb => ({
                    titel: `Zu „${sb.name}“ wechseln`, unter: `Sternbild · ${this._anzahl(sb.id)} Fenster`, icon: ICON('menu'),
                    worte: `sternbild arbeitsfläche workspace wechseln ${sb.name}`, los: () => this.sternbildWechseln(sb.id)
                }));
            liste.push(
                { titel: 'Sternbilder-Übersicht', unter: 'Alle Arbeitsflächen · Strg + Alt + ↑', icon: ICON('menu'), worte: 'sternbilder übersicht arbeitsflächen workspaces overview', los: () => this.uebersichtOeffnen() },
                { titel: `Fenster anordnen ${aktiv?.kacheln ? 'ausschalten' : 'einschalten'}`, unter: `Tiling in „${aktiv?.name}“`, icon: ICON('folder'), worte: 'tiling kacheln anordnen fenster sortieren layout',
                  wert: aktiv?.kacheln ? 'an' : 'aus', los: () => this.kachelnUmschalten() }
            );
            if (this.sb.liste.length < MAX) liste.push({ titel: 'Neues Sternbild', unter: 'Eine neue Arbeitsfläche', icon: ICON('menu'), worte: 'neues sternbild arbeitsfläche workspace erstellen hinzufügen', los: () => this.neuesSternbild() });
            return liste;
        }
    });

    // Kern-Befehle und App-Zustand der Leiste um Sternbilder erweitern
    const befehle = Orbit._befehle;
    Orbit._befehle = function () {
        return [...befehle.call(this), ...(this.sb ? this._sbBefehle() : [])];
    };
    const appOffen = Orbit._appOffen;
    Orbit._appOffen = function (app) {
        const zustand = appOffen.call(this, app);
        const sbId = app.fenster && this.sb ? this.zuordnung.get(app.fenster) : null;
        return zustand && sbId && sbId !== this.sb.aktiv ? 'fern' : zustand;
    };
    const appKlick = Orbit._appKlick;
    Orbit._appKlick = function (app) {
        const sbId = app.fenster && this.sb ? this.zuordnung.get(app.fenster) : null;
        if (sbId && sbId !== this.sb.aktiv && fenster(app.fenster)) {
            this.sternbildWechseln(sbId, { fokus: false });
            if (fenster(app.fenster).minimized) wm().restoreWindow(app.fenster);
            else wm().focusWindow(app.fenster);
            this._aktualisieren();
            return;
        }
        appKlick.call(this, app);
    };
})();
