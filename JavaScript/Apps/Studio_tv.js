/* Astrie Studio auf dem Big Screen (TV-Modus): bearbeiten mit Controller oder Fernbedienung (Mockup b1).
 *
 *  ◀ ▶ ▲ ▼   ein Widget wählen – gegriffen: verschieben (oder Größe ändern)
 *  OK / A    greifen und wieder ablegen
 *  Zurück/B  Griff abbrechen (alles wie vorher) – sonst Editor schließen
 *  ≡ / Start Widget-Menü: Aussehen, Ebene, Duplizieren, Entfernen
 *
 *  „Mit dem Handy bearbeiten“: QR-Code mit Raum-Code + Einlass-Schlüssel (Zusammen_studio.js). Das Handy kommt
 *  ohne Nachfrage in den Raum und öffnet das Studio für den Big Screen – Änderungen erscheinen hier sofort.
 *  Dafür braucht es den Heimnetz-Server (Werkzeuge/Server/astrie_server.py).
 */
(function () {
    'use strict';

    const S = () => window.Studio;
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const el = (tag, klasse, text) => {
        const n = document.createElement(tag);
        if (klasse) n.className = klasse;
        if (text != null) n.textContent = text;
        return n;
    };
    const klon = x => structuredClone(x);
    const ton = name => { try { window.Sound?.play?.(name); } catch { /* still */ } };
    const SCHRITT = 40;
    const NEU = ['uhr', 'wetter', 'musik', 'osu', 'sternbild', 'kalender', 'notiz'];

    const StudioTV = {
        offen: false,
        modus: 'schieben',   // schieben | groesse
        griff: null,         // { id, vorher }

        oeffnen() {
            if (this.offen) return;
            if (!this.root) this._bauen();
            this.offen = true;
            this.griff = null;
            this.modus = 'schieben';
            this.root.hidden = false;
            this.root.classList.remove('vorschau');
            document.documentElement.classList.add('studio-offen');
            window.Controller?.ebeneAnmelden?.({
                art: 'studio-tv', z: 9460001,
                el: () => (this.offen ? this.root : null),
                taste: name => this._taste(name),
                bewegen: richtung => this._bewegen(richtung)
            });
            ton('menu-open');
            window.StudioSystem?.Schriften.alle().then(liste => { this._schriften = liste; });
            this._zeichnen();
            this._handy();
            window.setTimeout(() => window.Controller?.fokussieren?.(this.root.querySelector('.Ast-buehne .As-el') || this.root.querySelector('.Ast-neu button')), 60);
        },

        schliessen() {
            if (!this.offen) return;
            if (this.griff) this._loslassen(true);
            this.offen = false;
            this.root.hidden = true;
            document.documentElement.classList.remove('studio-offen');
            ton('menu-close');
            const Z = window.Zusammen;
            // Den Raum nur für das Handy geöffnet und niemand kam? Dann wieder zu
            if (this._eigenerRaum && Z?.raum && !Z.anwesend().length) Z.verlassen({ behalten: true, still: true });
            this._eigenerRaum = false;
            S().zeichnen();
        },

        /** Daten von außen (Handy, Zusammen gestalten). Während eines Griffs nichts umwerfen. */
        _vonAussen() {
            if (!this.offen || this._eigen) return;
            if (this.griff) { this._aussenWartet = true; return; }
            this._zeichnen();
        },

        _liste() { return S().daten().bildschirme.tv.elemente; },
        _e(id) { return this._liste().find(e => e.id === id) || null; },

        _aendern(fn) {
            const d = klon(S().daten());
            fn(d, d.bildschirme.tv.elemente);
            this._eigen = true;
            try { S().speichern(d); } finally { this._eigen = false; }
            this._zeichnen();
        },

        /** Einen System-Teil des Big Screens ändern (Studio_system.js). */
        _sysAendern(teil, fn) {
            this._aendern(d => {
                const c = { x: 0, y: 0, skal: 1, glas: null, ecken: null, farbe: '', deckkraft: 1, schrift: '', anim: null, aus: false, ...(d.system.tv[teil] || {}) };
                fn(c);
                d.system.tv[teil] = c;
            });
        },

        // ------------------------------------------------------------------ Aufbau

        _bauen() {
            const r = el('div', 'Ast');
            r.hidden = true;
            r.setAttribute('role', 'dialog');
            r.setAttribute('aria-label', T('Big Screen bearbeiten'));

            const kopf = el('div', 'Ast-kopf');
            const logo = el('span', 'Ast-logo');
            logo.append(S().svg('star'));
            kopf.append(logo, el('b', '', T('Big Screen bearbeiten')), el('span', 'Ast-sp'));
            this.chips = {};
            [['schieben', 'move', 'Verschieben'], ['groesse', 'resize', 'Größe'], ['aussehen', 'sliders', 'Aussehen'], ['vorschau', 'eye', 'Vorschau'], ['fertig', 'check', 'Fertig']].forEach(([id, icon, name]) => {
                const b = el('button', 'Ast-chip');
                b.type = 'button';
                b.append(S().svg(icon), el('span', '', T(name)));
                b.addEventListener('click', () => this._chip(id));
                this.chips[id] = b;
                kopf.append(b);
            });

            this.buehne = el('div', 'Ast-buehne');
            const seite = el('div', 'Ast-seite');
            this.qrKarte = el('div', 'Ast-karte Ast-qr');
            this.leuteKarte = el('div', 'Ast-karte Ast-leute');
            this.panel = el('div', 'Ast-karte Ast-panel');
            this.panel.hidden = true;
            seite.append(this.qrKarte, this.leuteKarte, this.panel);

            const unten = el('div', 'Ast-unten');
            this.neuRow = el('div', 'Ast-neu');
            unten.append(el('small', 'Ast-titel', T('Widgets hinzufügen')), this.neuRow);
            NEU.forEach(typ => {
                const t = S().TYPEN[typ];
                const b = el('button', 'Ast-kachel');
                b.type = 'button';
                b.append(S().svg(t.icon), el('span', '', T(t.name)));
                b.addEventListener('click', () => this._neu(typ));
                this.neuRow.append(b);
            });
            const fotos = el('button', 'Ast-kachel');
            fotos.type = 'button';
            fotos.append(S().svg('img'), el('span', '', T('Fotos vom Handy')));
            fotos.addEventListener('click', () => this._fotos());
            this.neuRow.append(fotos);

            this.hilfe = el('div', 'Ast-hilfe');
            this.toastRoot = el('div', 'Ast-toast');
            this.toastRoot.hidden = true;
            r.append(this.buehne, kopf, seite, unten, this.hilfe, this.toastRoot);
            document.body.append(r);
            this.root = r;

            window.addEventListener('resize', () => { if (this.offen) this._zeichnen(); });
            window.addEventListener('astrie-zusammen', ev => {
                if (!this.offen) return;
                const d = ev.detail || {};
                if (d.typ === 'zeiger') this._zeiger(d);
                else if (['leute', 'raum', 'rein', 'verlassen'].includes(d.typ)) this._leute();
            });
        },

        // ------------------------------------------------------------------ Zeichnen

        _zeichnen() {
            if (!this.root) return;
            const bs = S().BILDSCHIRME.tv;
            const k = Math.min(window.innerWidth / bs.breite, window.innerHeight / bs.hoehe);
            this.k = k;
            this.root.style.setProperty('--s', window.TVModus?.skala?.() || 1);
            Object.assign(this.buehne.style, {
                width: `${bs.breite}px`, height: `${bs.hoehe}px`,
                left: `${(window.innerWidth - bs.breite * k) / 2}px`, top: `${(window.innerHeight - bs.hoehe * k) / 2}px`,
                transform: `scale(${k})`
            });
            this.buehne.style.setProperty('--k', k);
            const fokusId = document.activeElement?.closest?.('.Ast-buehne .As-el')?.dataset.id;
            const fokusSys = document.activeElement?.closest?.('.Ast-buehne .Ast-sys')?.dataset.sys;
            const kinder = this._liste().filter(e => e.sichtbar).map(e => {
                const n = S().elementBauen(e, { schirm: 'tv', editor: true });
                n.style.left = `${e.x}px`;
                n.style.top = `${e.y}px`;
                n.tabIndex = 0;
                n.setAttribute('role', 'button');
                n.setAttribute('aria-label', S().name(e));
                n.addEventListener('click', () => this._greifen(e.id));
                if (this.griff?.id === e.id) {
                    n.classList.add('gegriffen');
                    n.append(el('span', 'Ast-pille', T(this.modus === 'groesse' ? 'Größe' : 'Gegriffen')));
                    ['hoch', 'runter', 'links', 'rechts'].forEach(r => {
                        const p = el('i', `Ast-pfeil ${r}`);
                        p.append(S().svg('pfeil'));
                        n.append(p);
                    });
                }
                return n;
            });
            // System-Teile (Mockup e4): die Kopfzeile des TV-Modus – greifen und verschieben wie ein Widget
            const sys = window.StudioSystem;
            (sys?.teile('tv') || []).filter(t => t.ref).forEach(t => {
                const c = S().daten().system.tv[t.id] || {};
                const [x, y, b, h] = t.ref;
                const skal = c.skal || 1;
                const n = el('button', `Ast-sys${this.griff?.sys === t.id ? ' gegriffen' : ''}`);
                n.type = 'button';
                n.dataset.sys = t.id;
                Object.assign(n.style, { left: `${x + (c.x || 0) - b * (skal - 1) / 2}px`, top: `${y + (c.y || 0) - h * (skal - 1) / 2}px`, width: `${b * skal}px`, height: `${h * skal}px` });
                if (c.schrift) n.style.fontFamily = `${sys.Schriften.familie(c.schrift)}, Google-sans, sans-serif`;
                const name = window.Nutzerspeicher?.getAktivesKonto?.()?.name || '';
                n.append(S().svg('star'), el('span', 'Ast-sys-gruss', name ? T('Guten Abend, {1}', name) : T('Guten Abend')), el('span', 'Ast-sp'), el('span', '', new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })));
                n.append(el('span', 'Ast-sys-tag', `${T('System')} · ${T(t.name)}${c.schrift ? ` · ${sys.Schriften.name(c.schrift)}` : ''}`));
                n.setAttribute('aria-label', `${T('System')}: ${T(t.name)}`);
                n.addEventListener('click', () => this._greifen(`sys:${t.id}`));
                if (this.griff?.sys === t.id) {
                    n.append(el('span', 'Ast-pille', T(this.modus === 'groesse' ? 'Größe' : 'Gegriffen')));
                }
                kinder.push(n);
            });
            if (!kinder.length) {
                const leer = el('div', 'Ast-leer');
                leer.append(el('b', '', T('Noch leer')), el('span', '', T('Wähle unten ein Widget oder bearbeite mit dem Handy.')));
                kinder.push(leer);
            }
            this.buehne.replaceChildren(...kinder);
            this._zeigerWieder();
            const ziel = this.griff?.id || fokusId;
            if (ziel && this.offen) {
                const n = this.buehne.querySelector(`.As-el[data-id="${CSS.escape(ziel)}"]`);
                if (n) window.Controller?.fokussieren?.(n);
            }
            const sysFokus = this.griff?.sys || fokusSys;
            if (sysFokus && this.offen) {
                const n = this.buehne.querySelector(`.Ast-sys[data-sys="${CSS.escape(sysFokus)}"]`);
                if (n) window.Controller?.fokussieren?.(n);
            }
            this.chips.schieben.classList.toggle('an', this.modus === 'schieben');
            this.chips.groesse.classList.toggle('an', this.modus === 'groesse');
            this._hilfeZeigen();
        },

        _hilfeZeigen() {
            const z = (taste, text) => { const s = el('span', 'Ast-h'); s.append(el('kbd', '', taste), el('span', '', text)); return s; };
            const g = this.griff;
            this.hilfe.replaceChildren(
                z('◀ ▶ ▲ ▼', T(g ? (this.modus === 'groesse' ? 'Größe ändern' : 'Verschieben') : 'Auswählen')),
                z('OK', T(g ? 'Ablegen' : 'Greifen')),
                z('⏎', T(g ? 'Abbrechen' : 'Zurück')),
                z('≡', T('Widget-Menü')),
                el('span', 'Ast-sp'),
                el('small', '', T('Raster {1} px · rastet automatisch ein', SCHRITT))
            );
        },

        // ------------------------------------------------------------------ Steuerung

        _fokusId() {
            const a = document.activeElement;
            const sys = a?.closest?.('.Ast-buehne .Ast-sys')?.dataset.sys;
            return sys ? `sys:${sys}` : a?.closest?.('.Ast-buehne .As-el')?.dataset.id || null;
        },

        _taste(name) {
            if (this.root.classList.contains('vorschau')) { this.root.classList.remove('vorschau'); return true; }
            if (name === 'B') {
                if (this.griff) { this._loslassen(true); return true; }
                if (!this.panel.hidden) { this._panelZu(); return true; }
                this.schliessen();
                return true;
            }
            if (name === 'A' && this.griff) { this._loslassen(false); return true; }
            if (name === 'START' || name === 'Y') {
                const id = (this.griff?.sys ? `sys:${this.griff.sys}` : this.griff?.id) || this._fokusId();
                if (id) { if (this.griff) this._loslassen(false); this._panelAuf(id); return true; }
            }
            if (name === 'X') {
                const id = this._fokusId();
                if (id && !id.startsWith('sys:') && !this.griff) { this._entfernen(id); return true; }
            }
            return false; // A auf Knöpfen/Widgets: Controller klickt
        },

        _bewegen(richtung) {
            if (!this.griff) return false;
            const [dx, dy] = { hoch: [0, -1], runter: [0, 1], links: [-1, 0], rechts: [1, 0] }[richtung];
            const bs = S().BILDSCHIRME.tv;
            if (this.griff.sys) {
                const teil = this.griff.sys;
                this._sysAendern(teil, c => {
                    if (this.modus === 'groesse') c.skal = Math.max(0.6, Math.min(1.6, Math.round((c.skal + (dx || -dy) * 0.05) * 100) / 100));
                    else { c.x = Math.max(-bs.breite, Math.min(bs.breite, c.x + dx * SCHRITT)); c.y = Math.max(-80, Math.min(bs.hoehe - 120, c.y + dy * SCHRITT)); }
                });
                ton('default-hover');
                return true;
            }
            const id = this.griff.id;
            this._aendern((d, liste) => {
                const e = liste.find(x => x.id === id);
                if (!e) return;
                const rund = v => Math.round(v / SCHRITT) * SCHRITT;
                if (this.modus === 'groesse') {
                    e.b = Math.max(120, Math.min(bs.breite, rund(e.b + dx * SCHRITT)));
                    e.h = Math.max(80, Math.min(bs.hoehe, rund(e.h + dy * SCHRITT)));
                } else {
                    e.x = Math.max(0, Math.min(bs.breite - e.b, rund(e.x + dx * SCHRITT)));
                    e.y = Math.max(0, Math.min(bs.hoehe - e.h, rund(e.y + dy * SCHRITT)));
                }
            });
            ton('default-hover');
            return true;
        },

        _greifen(id) {
            if (String(id).startsWith('sys:')) {
                const teil = id.slice(4);
                if (this.griff?.sys === teil) { this._loslassen(false); return; }
                if (this.griff) this._loslassen(false);
                this.griff = { sys: teil, vorher: klon(S().daten().system.tv[teil] || null) };
                ton('default-select');
                this._zeichnen();
                return;
            }
            if (this.griff?.id === id) { this._loslassen(false); return; }
            if (this.griff) this._loslassen(false);
            const e = this._e(id);
            if (!e) return;
            if (e.gesperrt) { this._toast(T('„{1}“ ist gesperrt', S().name(e))); return; }
            this.griff = { id, vorher: klon(e) };
            ton('default-select');
            this._zeichnen();
        },

        _loslassen(abbrechen) {
            const g = this.griff;
            this.griff = null;
            if (abbrechen && g?.sys) this._aendern(d => { if (g.vorher) d.system.tv[g.sys] = g.vorher; else delete d.system.tv[g.sys]; });
            else if (abbrechen && g) this._aendern((d, liste) => { const i = liste.findIndex(x => x.id === g.id); if (i >= 0) liste[i] = g.vorher; });
            else this._zeichnen();
            ton(abbrechen ? 'menu-close' : 'default-select');
            if (this._aussenWartet) { this._aussenWartet = false; this._zeichnen(); }
        },

        _chip(id) {
            if (id === 'fertig') return this.schliessen();
            if (id === 'vorschau') { if (this.griff) this._loslassen(false); this.root.classList.add('vorschau'); this._toast(T('Vorschau · Zurück beendet sie')); return; }
            if (id === 'aussehen') {
                const ziel = this.griff?.id || this._letzteId || this._liste()[0]?.id;
                if (ziel) this._panelAuf(ziel); else this._toast(T('Noch keine Elemente.'));
                return;
            }
            this.modus = id;
            this._zeichnen();
            const ziel = this._letzteId && this._e(this._letzteId);
            if (ziel && !this.griff) window.Controller?.fokussieren?.(this.buehne.querySelector(`.As-el[data-id="${CSS.escape(ziel.id)}"]`));
        },

        _neu(typ) {
            if (this._liste().length >= S().MAX_ELEMENTE) { this._toast(T('Höchstens {1} Elemente pro Bildschirm.', S().MAX_ELEMENTE)); return; }
            const e = S().neuesElement(typ, 'tv');
            if (!e) return;
            this._aendern((d, liste) => liste.push(e));
            this._toast(T('„{1}“ hinzugefügt', S().name(e)));
            this._greifen(e.id);
        },

        _entfernen(id) {
            const e = this._e(id);
            if (!e) return;
            this._aendern((d, liste) => { const i = liste.findIndex(x => x.id === id); if (i >= 0) liste.splice(i, 1); });
            this._toast(T('„{1}“ entfernt', S().name(e)));
            window.Controller?.fokussieren?.(this.buehne.querySelector('.As-el') || this.neuRow.querySelector('button'));
        },

        _fotos() {
            const Z = window.Zusammen;
            if (Z?.raum && Z.anwesend().length) this._toast(T('Wähle die Bilder am Handy unter „Bilder“ – sie erscheinen sofort hier.'));
            else this._toast(T('Scanne zuerst den QR-Code mit dem Handy.'));
        },

        // ------------------------------------------------------------------ Widget-Menü (Aussehen)

        _panelAuf(id) {
            this._letzteId = id;
            this._panelId = id;
            this.panel.hidden = false;
            this.root.classList.add('mit-panel');
            this._panel();
            window.Controller?.fokussieren?.(this.panel.querySelector('button'));
        },

        _panelZu() {
            this.panel.hidden = true;
            this.root.classList.remove('mit-panel');
            const pid = this._panelId || '';
            const n = pid.startsWith('sys:') ? this.buehne.querySelector(`.Ast-sys[data-sys="${CSS.escape(pid.slice(4))}"]`) : this.buehne.querySelector(`.As-el[data-id="${CSS.escape(pid)}"]`);
            window.Controller?.fokussieren?.(n || this.buehne.querySelector('.As-el'));
        },

        _panel() {
            const fokusIndex = [...this.panel.querySelectorAll('button')].indexOf(document.activeElement);
            const zeile = (titel, wert, { los, schritt, gefahr, unter, icon } = {}) => {
                const b = el('button', `Ast-zeile${gefahr ? ' gefahr' : ''}${unter ? ' mit-unter' : ''}`);
                b.type = 'button';
                if (icon) b.append(S().svg(icon));
                const t = el('span', 'Ast-zeile-t', titel);
                if (unter) t.append(el('small', '', unter));
                b.append(t);
                if (wert != null) b.append(el('b', '', schritt ? `◀ ${wert} ▶` : wert));
                if (los) b.addEventListener('click', los);
                if (schritt) b.tvSchritt = r => schritt(r);
                return b;
            };
            const fokusWieder = () => {
                const ziel = this.panel.querySelectorAll('button')[Math.max(0, fokusIndex)];
                if (ziel && fokusIndex >= 0) window.Controller?.fokussieren?.(ziel);
            };
            // Schrift und Animation mit ◀ ▶ durchblättern (Feinarbeit am Handy)
            const SY = window.StudioSystem;
            const schriften = ['', ...(SY?.Schriften.DABEI.map(f => f.id) || []), ...(this._schriften || []).map(f => f.schrift)];
            const vorlagen = ['', ...Object.keys(SY?.Anim.VORLAGEN || {})];
            const blaettern = (liste, jetzt, r) => liste[(Math.max(0, liste.indexOf(jetzt)) + r + liste.length) % liste.length];
            const animName = a => (!a ? T('Keine') : a.vorlage && SY.Anim.VORLAGEN[a.vorlage] ? T(SY.Anim.VORLAGEN[a.vorlage].name) : T('Eigene'));
            const feiner = zeile(T('Am Handy feiner einstellen'), null, { icon: 'phone', unter: T('Zeitleiste und eigene Schriften'), los: () => { this._panelZu(); window.Controller?.fokussieren?.(this.qrKarte); this._toast(T('Scanne den QR-Code – am Handy gibt es die Zeitleiste und eigene Schriften.')); } });

            if (String(this._panelId).startsWith('sys:')) {
                const teil = this._panelId.slice(4);
                const t = SY?.teil('tv', teil);
                if (!t) { this._panelZu(); return; }
                const c = S().daten().system.tv[teil] || {};
                const zeilen = [
                    zeile(T('Platz'), c.x || c.y ? `${c.x >= 0 ? '+' : ''}${c.x || 0} / ${c.y >= 0 ? '+' : ''}${c.y || 0}` : T('Standard'), { icon: 'move', unter: T('OK greift – dann mit ◀ ▶ ▲ ▼ verschieben'), los: () => { this._panelZu(); this._greifen(`sys:${teil}`); } }),
                    zeile(T('Schrift'), c.schrift ? SY.Schriften.name(c.schrift) : T('Standard'), { icon: 'font', schritt: r => { this._sysAendern(teil, x => { x.schrift = blaettern(schriften, x.schrift || '', r); }); this._panel(); } }),
                    zeile(T('Animation'), animName(c.anim), { icon: 'anim', schritt: r => { this._sysAendern(teil, x => { const v = blaettern(vorlagen, x.anim?.vorlage || '', r); x.anim = v ? { ...klon(SY.Anim.VORLAGEN[v].anim), vorlage: v } : null; }); this._panel(); } }),
                    feiner,
                    zeile(T('Auf Standard'), null, { icon: 'reset', los: () => { this._aendern(d => { delete d.system.tv[teil]; }); this._panel(); this._toast(T('„{1}“ ist wieder auf Standard', T(t.name))); } })
                ];
                const kopf = el('div', 'Ast-panel-kopf');
                const titel = el('b', '', T(t.name));
                titel.append(el('small', 'Ast-sys-marke', T('SYSTEM')));
                kopf.append(titel, el('small', '', T('◀ ▶ ändern · Zurück schließt')));
                this.panel.replaceChildren(kopf, ...zeilen);
                fokusWieder();
                return;
            }
            const e = this._e(this._panelId);
            if (!e) { this._panelZu(); return; }
            const stil = (fn) => this._aendern((d, liste) => { const x = liste.find(y => y.id === e.id); if (x) fn(x); });
            const neu = () => { this._panel(); };
            const farben = ['auto', ...S().FARBEN];
            const farbName = f => (f === 'auto' ? T('Aus dem Hintergrund') : f);
            const zeilen = [
                zeile(T('Glas-Karte'), T(e.stil.flaeche ? 'An' : 'Aus'), { los: () => { stil(x => { x.stil.flaeche = !x.stil.flaeche; }); neu(); } }),
                zeile(T('Ecken'), `${e.stil.ecken} px`, { schritt: r => { stil(x => { x.stil.ecken = Math.max(0, Math.min(60, x.stil.ecken + r * 4)); }); neu(); } }),
                zeile(T('Deckkraft'), `${Math.round(e.stil.deckkraft * 100)} %`, { schritt: r => { stil(x => { x.stil.deckkraft = Math.max(0.15, Math.min(1, Math.round((x.stil.deckkraft + r * 0.05) * 100) / 100)); }); neu(); } }),
                zeile(T('Farbe'), farbName(e.stil.farbe), { schritt: r => { stil(x => { const i = farben.indexOf(x.stil.farbe); x.stil.farbe = farben[(Math.max(0, i) + r + farben.length) % farben.length]; }); neu(); } }),
                zeile(T('Im Kiai pulsieren'), T(e.stil.kiai ? 'An' : 'Aus'), { los: () => { stil(x => { x.stil.kiai = !x.stil.kiai; }); neu(); } }),
                zeile(T('Schrift'), e.stil.schrift ? SY.Schriften.name(e.stil.schrift) : T('Standard'), { schritt: r => { stil(x => { x.stil.schrift = blaettern(schriften, x.stil.schrift || '', r); }); neu(); } }),
                zeile(T('Animation'), animName(e.anim), { schritt: r => { stil(x => { const v = blaettern(vorlagen, x.anim?.vorlage || '', r); x.anim = v ? { ...klon(SY.Anim.VORLAGEN[v].anim), vorlage: v } : null; }); neu(); } }),
                feiner,
                zeile(T('Ganz nach vorn'), null, { los: () => { this._aendern((d, liste) => { const i = liste.findIndex(x => x.id === e.id); if (i >= 0) liste.push(...liste.splice(i, 1)); }); neu(); } }),
                zeile(T('Duplizieren'), null, {
                    los: () => {
                        const kopie = S().elementSaeubern({ ...klon(e), id: `e${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 6)}`, x: e.x + SCHRITT, y: e.y + SCHRITT }, 'tv');
                        this._aendern((d, liste) => liste.push(kopie));
                        this._toast(T('„{1}“ dupliziert', S().name(e)));
                        this._panelId = kopie.id;
                        neu();
                    }
                }),
                zeile(T('Entfernen'), null, { gefahr: true, los: () => { this._panelZu(); this._entfernen(e.id); } })
            ];
            const kopf = el('div', 'Ast-panel-kopf');
            kopf.append(el('b', '', S().name(e)), el('small', '', T('◀ ▶ ändern · Zurück schließt')));
            this.panel.replaceChildren(kopf, ...zeilen);
            fokusWieder();
        },

        // ------------------------------------------------------------------ Mit dem Handy bearbeiten

        async _handy() {
            const karte = this.qrKarte;
            const Z = window.Zusammen;
            const text = el('div', 'Ast-qr-text');
            text.append(el('b', '', T('Mit dem Handy bearbeiten')));
            karte.replaceChildren(text);
            const leise = t => text.append(el('span', '', t));
            if (!Z || !window.QR) { leise(T('Hier nicht verfügbar.')); return; }
            if (!(await Z.serverDa().catch(() => false))) {
                leise(T('Dafür braucht es den Heimnetz-Server – starte ihn unter Einstellungen → Hosting.'));
                return;
            }
            try {
                if (!Z.raum) { await Z.raumOeffnen(); this._eigenerRaum = true; }
                if (Z.raum.art !== 'server') { leise(T('Der Raum läuft ohne Server – verbinde das Handy über „Zusammen gestalten“.')); return; }
                if (!Z.raum.studioEinlass) { Z.raum.studioEinlass = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); Z._sichern(); }
                const link = `${location.origin}/#studio-tv=${Z.raum.code}.${Z.raum.studioEinlass}`;
                const c = el('canvas', 'Ast-qr-bild');
                QR.zeichnen(c, link, { stufe: 'M', px: 300 });
                leise(T('Scannen – dein Handy wird zum Touchpad. Bilder vom Handy direkt auf den Fernseher ziehen.'));
                const code = el('code', '', Z.raum.code);
                code.setAttribute('translate', 'no');
                text.append(code);
                karte.prepend(c);
            } catch (fehler) {
                leise(T('Das hat nicht geklappt ({1}).', fehler.message || fehler));
            }
            this._leute();
        },

        _leute() {
            const Z = window.Zusammen;
            const leute = Z?.raum ? Z.anwesend() : [];
            this.leuteKarte.hidden = !leute.length;
            if (!leute.length) { this._zeigerMap?.forEach(z => z.node.remove()); this._zeigerMap?.clear(); return; }
            const zeilen = leute.map(p => {
                const z = el('div', 'Ast-person');
                const a = el('i', 'As-ava');
                a.style.setProperty('--c', p.farbe || '#888');
                if (p.bild) { const img = el('img'); img.src = p.bild; img.alt = ''; a.append(img); } else a.textContent = String(p.name || '?').slice(0, 1).toUpperCase();
                const n = el('b', '', p.name);
                n.setAttribute('translate', 'no');
                z.append(a, n, el('small', '', T(p.weg ? 'Verbindung weg' : 'bearbeitet mit')));
                return z;
            });
            this.leuteKarte.replaceChildren(el('small', 'Ast-titel', T('Verbunden')), ...zeilen);
        },

        _zeiger(d) {
            this._zeigerMap = this._zeigerMap || new Map();
            let z = this._zeigerMap.get(d.id);
            if (!z) {
                const node = el('div', 'As-cursor');
                node.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 3l7 18 2.5-7.5L21 11z"/></svg>';
                const name = el('span', '', d.name);
                name.setAttribute('translate', 'no');
                node.append(name);
                z = { node };
                this._zeigerMap.set(d.id, z);
            }
            Object.assign(z, { s: d.s, x: d.x, y: d.y });
            z.node.style.setProperty('--c', d.farbe);
            window.clearTimeout(z.timer);
            z.timer = window.setTimeout(() => { z.node.remove(); this._zeigerMap.delete(d.id); }, 8000);
            this._zeigerWieder();
        },

        _zeigerWieder() {
            this._zeigerMap?.forEach(z => {
                if (z.s !== 'tv' || z.x == null) { z.node.remove(); return; }
                z.node.style.left = `${z.x}px`;
                z.node.style.top = `${z.y}px`;
                if (z.node.parentNode !== this.buehne) this.buehne.append(z.node);
            });
        },

        _toast(text) {
            this.toastRoot.textContent = text;
            this.toastRoot.hidden = false;
            window.clearTimeout(this._toastTimer);
            this._toastTimer = window.setTimeout(() => { this.toastRoot.hidden = true; }, 3200);
        }
    };

    window.StudioTV = StudioTV;
})();
