/* Astrie Studio – Phase 3 im Editor (Mockups e1–e4): System-Teile bearbeiten, Schriften wählen, Animationen gestalten.
 * Erweitert StudioEditor (Studio_editor.js) – die Laufzeit steht in Studio_system.js.
 *   - Reiter „System“: echte Teile von AstrieOS. Auf der Leinwand als Abbild (Klon), ziehen = verschieben, Ecke = Größe.
 *   - Schrift-Dialog (e2): Eigene Dateien / Google Fonts (mit Zustimmung) / Dabei, Vorschau, Stärke, Größe, „Gilt für“.
 *   - Animations-Editor (e3): Vorlagen links, Zeitleiste unten (Auslöser, Spuren, Keyframes, Beats), Keyframe-Panel rechts. */
(() => {
    'use strict';

    const S = () => window.Studio;
    const SS = () => window.StudioSystem;
    const E = window.StudioEditor;
    if (!E || !window.Studio) return;
    const { knopf, schalter, klon, ton } = E.hilfen;
    const T = (...a) => S().T(...a);
    const el = (...a) => S().el(...a);
    const svg = (...a) => S().svg(...a);
    const leerTeil = () => ({ x: 0, y: 0, skal: 1, glas: null, ecken: null, farbe: '', deckkraft: 1, schrift: '', anim: null, aus: false });
    const sek = ms => `${(ms / 1000).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s`;
    const SPUREN = ['skal', 'leuchten', 'y', 'x', 'drehung', 'deckkraft'];
    const BEISPIEL = '21:47 Kiai Hearts';
    const STAERKEN = { 100: 'Hauchdünn', 200: 'Extraleicht', 300: 'Leicht', 400: 'Normal', 500: 'Mittel', 600: 'Halbfett', 700: 'Fett', 800: 'Extrafett', 900: 'Schwarz' };

    // Originale merken (werden unten erweitert)
    const O = {};
    ['_bauen', '_bibliothek', '_buehne', '_rahmen', '_buehneDown', '_panel', '_kopf', '_taste', '_blattBibliothek', '_blattEigenschaften', 'schirmWaehlen', 'schliessen', 'waehlen'].forEach(n => { O[n] = E[n]; });

    Object.assign(E, {
        // ================================================================== Hilfen

        _sysId() { return String(this.auswahl || '').startsWith('sys:') ? this.auswahl.slice(4) : null; },
        _sysTeil(id = this._sysId()) { return id ? SS()?.teil(this.schirm, id) : null; },
        _sysCfg(id, d = this.d) { return d.system?.[this.schirm]?.[id] || null; },

        /** Einen System-Teil ändern: merken, ändern, speichern (Studio_system.js wendet es sofort an). */
        _sysSetzen(id, fn, { merken = true } = {}) {
            if (merken) this._merken();
            const sys = this.d.system[this.schirm] ||= {};
            const c = sys[id] ? { ...leerTeil(), ...sys[id] } : leerTeil();
            fn(c);
            sys[id] = c;
            this._speichern();
            this._alles();
        },

        // ================================================================== Aufbau

        _bauen() {
            O._bauen.call(this);
            [['system', 'System', 'sys'], ['animation', 'Animation', 'anim']].forEach(([id, name, icon]) => {
                const b = knopf('As-chip', icon, T(name), () => { this.tab = id; this._bibliothek(); });
                b.dataset.tab = id;
                this.tabs.append(b);
            });
            this.zeitRoot = el('div', 'As-zeit');
            this.zeitRoot.hidden = true;
            this.root.querySelector('.As-mitte').append(this.zeitRoot);
            this.dlgRoot = el('div', 'As-dlg-ebene');
            this.dlgRoot.hidden = true;
            this.root.append(this.dlgRoot);
            this.schriftFeld = el('input');
            Object.assign(this.schriftFeld, { type: 'file', accept: '.ttf,.otf,.woff,.woff2', hidden: true });
            this.root.append(this.schriftFeld);
            window.addEventListener('astrie-studio-schriften', () => { if (this._dlg?.art === 'schrift') this._dlg.neu?.(); });
        },

        schliessen() {
            this._animZu({ still: true });
            this._dlgZu();
            O.schliessen.call(this);
        },

        schirmWaehlen(id) {
            this._animZu({ still: true });
            O.schirmWaehlen.call(this, id);
        },

        waehlen(id) {
            if (this._anim && id && !String(id).startsWith('sys:') && this._e(id) && this._anim.ziel.id !== id) {
                // Im Animations-Editor: anderes Element gewählt → dessen Animation zeigen
                this._anim.ziel = { art: 'element', id };
                this._anim.kf = null;
            }
            O.waehlen.call(this, id);
            if (this._anim) this._zeitZeichnen();
        },

        _kopf() {
            O._kopf.call(this);
            if (this._anim) this.untertitel.textContent = T('Animation · {1}', this._zielName(this._anim.ziel));
        },

        _taste(event) {
            if (this.offen && event.key === 'Escape') {
                if (this._dlg) { this._dlgZu(); event.stopImmediatePropagation(); return; }
                if (this._anim && !this._menueOffen && !this._blattArt) { this._animZu(); event.stopImmediatePropagation(); return; }
            }
            if (this.offen && this._anim && this._anim.kf && (event.key === 'Delete' || event.key === 'Backspace') && !event.target.closest?.('input, textarea, select')) {
                event.preventDefault();
                this._kfLoeschen();
                return;
            }
            if (this.offen && this._sysId() && !event.target.closest?.('input, textarea, select')) {
                const schritt = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
                const t = this._sysTeil();
                if (schritt && t?.schieben) {
                    event.preventDefault();
                    const n = event.shiftKey ? 10 : 1;
                    this._sysSetzen(t.id, c => { if (!t.nurY) c.x += schritt[0] * n; c.y += schritt[1] * n; });
                    return;
                }
            }
            O._taste.call(this, event);
        },

        // ================================================================== Bibliothek: System + Animation

        _bibliothek() {
            if (!this.bib) return;
            if (this.tab !== 'system' && this.tab !== 'animation') {
                O._bibliothek.call(this);
                if (this.suche) {
                    const sys = this._sysKacheln(true);
                    if (sys) this.bib.prepend(sys);
                }
                return;
            }
            this.tabs.querySelectorAll('button').forEach(b => b.classList.toggle('an', b.dataset.tab === this.tab));
            if (this.tab === 'system') {
                const info = el('p', 'As-bib-info', T('Die echten Teile von AstrieOS – verschieben, Größe, Aussehen, Schrift und Animation.'));
                const hinweis = el('div', 'As-ablage As-sicher-hinweis');
                hinweis.append(el('b', '', T('Sicher bleibt sicher:')), el('span', '', T('System-Teile lassen sich nie ganz unsichtbar oder unbedienbar machen. Strg + Alt + R setzt alles zurück.')));
                this.bib.replaceChildren(info, this._sysKacheln() || el('p', 'As-bib-info', T('Auf diesem Bildschirm gibt es keine System-Teile.')), hinweis);
                return;
            }
            // Animation: Vorlagen
            const raster = el('div', 'As-bib-raster As-vorlagen');
            Object.entries(SS().Anim.VORLAGEN).forEach(([id, v]) => {
                if (!this._passt(v.name)) return;
                const k = el('button', 'As-kachel As-vorlage');
                k.type = 'button';
                const pv = el('span', 'As-pv');
                pv.append(svg(v.icon));
                k.append(pv, el('span', 'As-kachel-name', T(v.name)));
                k.title = T('Auf ein Element ziehen oder für die Auswahl übernehmen');
                this._ziehbar(k, () => ({ vorlage: id }), () => this._vorlageAnwenden(id));
                raster.append(k);
            });
            const sekt = el('div', 'As-sek');
            sekt.append(el('span', 'As-lbl', T('Vorlagen')));
            const hinweis = el('div', 'As-ablage As-sicher-hinweis');
            hinweis.append(el('span', '', T('Vorlage auf ein Element ziehen – danach in der Zeitleiste fein einstellen.')), el('b', '', T('„Animationen: Ruhig“ in den Einstellungen gilt auch hier.')));
            this.bib.replaceChildren(sekt, raster, hinweis);
        },

        _sysKacheln(nurTreffer = false) {
            const sys = SS();
            if (!sys) return null;
            const aktiv = new Set(sys.teile(this.schirm).map(t => t.id));
            const g = el('div', 'As-bib-raster As-sys-raster');
            (sys.TEILE[this.schirm] || []).forEach(t => {
                if (nurTreffer && !this._passt(t.name)) return;
                const c = this._sysCfg(t.id);
                const k = el('button', `As-kachel As-sys-k${this.auswahl === `sys:${t.id}` ? ' an' : ''}`);
                k.type = 'button';
                const an = aktiv.has(t.id) && !c?.aus;
                const marke = el('span', `As-marke${an ? '' : ' aus'}`, an ? T('AN') : T('AUS'));
                if (c) marke.classList.add('geaendert');
                const pv = el('span', 'As-pv');
                pv.append(svg(t.icon));
                k.append(marke, pv, el('span', 'As-kachel-name', T(t.name)));
                k.title = aktiv.has(t.id) ? T('Auswählen') : T('Gerade nicht aktiv (anderer Desktop-Stil) – Einstellungen gelten trotzdem');
                k.addEventListener('click', () => {
                    this.waehlen(`sys:${t.id}`);
                    this._bibliothek();
                    if (this.touch) this._blattEigenschaften();
                });
                g.append(k);
            });
            return g.childElementCount ? g : null;
        },

        _blattBibliothek(tab = this._blattTab || 'widgets') {
            if (tab !== 'system') {
                O._blattBibliothek.call(this, tab);
                const tabs = this.blattRoot.querySelector('.As-tabs');
                if (tabs && SS()?.TEILE[this.schirm]?.length) tabs.append(knopf('As-chip', 'sys', T('System'), () => this._blattBibliothek('system')));
                return;
            }
            this._blattTab = 'system';
            const tabs = el('div', 'As-tabs');
            [['widgets', 'Widgets', ''], ['elemente', 'Elemente', ''], ['bilder', 'Bilder', 'img'], ['system', 'System', 'sys']].forEach(([id, name, icon]) => {
                tabs.append(knopf(`As-chip${id === 'system' ? ' an' : ''}`, icon, T(name), () => (id === 'bilder' ? this._blattBilder() : this._blattBibliothek(id))));
            });
            const reihe = el('div', 'As-reihe');
            const kacheln = this._sysKacheln();
            if (kacheln) reihe.append(...kacheln.children);
            this._blatt('bibliothek', null, tabs, reihe, el('p', 'As-blatt-hinweis', T('Antippen zum Bearbeiten · „Auf Standard“ setzt ein Teil zurück')));
        },

        _blattEigenschaften() {
            if (this._sysId() || this._anim) {
                const inhalt = el('div', 'As-blatt-scroll');
                this._blatt('eigenschaften', null, inhalt);
                this._panelImBlatt = inhalt;
                this._panel();
                return;
            }
            O._blattEigenschaften.call(this);
        },

        // ================================================================== Leinwand: System-Teile als Abbild

        _buehne() {
            O._buehne.call(this);
            if (!this.buehne || this.root.classList.contains('vorschau')) return;
            this.buehne.querySelectorAll('.As-system').forEach(n => n.remove());
            this._sysFlaechen = this._sysAbbilder();
            // Echte Teile liegen über den Widgets (wie auf dem Desktop), Platzhalter für Startplätze dahinter
            const platzhalter = this._sysFlaechen.filter(f => f.node.classList.contains('platzhalter')).map(f => f.node);
            this.buehne.prepend(...platzhalter);
            this.buehne.append(...this._sysFlaechen.filter(f => !f.node.classList.contains('platzhalter')).map(f => f.node));
            this._sysRahmen();
            if (this._anim) this._animVorschau();
        },

        _rahmen() {
            O._rahmen.call(this);
            this._sysRahmen();
        },

        /** Fenster-Rechteck → Referenz-Pixel (wie Studio._platz, rückwärts). */
        _zuRef(r) {
            const bs = S().BILDSCHIRME[this.schirm];
            const s = SS().massstab(this.schirm);
            const achse = (pos, groesse, viewport, ref) => {
                const g = groesse / s;
                const mitte = pos + groesse / 2;
                if (mitte < viewport / 3) return pos / s;
                if (mitte > viewport * 2 / 3) return ref - (viewport - pos - groesse) / s - g;
                return mitte / viewport * ref - g / 2;
            };
            return { x: Math.round(achse(r.left, r.width, window.innerWidth, bs.breite)), y: Math.round(achse(r.top, r.height, window.innerHeight, bs.hoehe)), b: Math.round(r.width / s), h: Math.round(r.height / s), s };
        },

        _sysAbbilder() {
            const sys = SS();
            if (!sys || this.schirm === 'handy') return [];
            const echt = this.schirm === 'desktop' && !document.documentElement.classList.contains('touch') && !document.documentElement.classList.contains('tv-modus');
            return sys.teile(this.schirm).map(t => {
                const c = this._sysCfg(t.id);
                const r = echt ? sys.rechteck(t) : null;
                let box;
                if (r) box = this._zuRef(r);
                else if (t.ref && (t.schieben || t.startplatz)) {
                    const skal = c?.skal || 1;
                    const [x, y, b, h] = t.ref;
                    box = { x: Math.round(x + (c?.x || 0) - b * (skal - 1) / 2), y: Math.round(y + (c?.y || 0) - h * (skal - 1) / 2), b: Math.round(b * skal), h: Math.round(h * skal) };
                } else return null;
                const node = el('div', `As-sys${r ? '' : ' platzhalter'}${c?.aus ? ' aus' : ''}`);
                node.dataset.sys = t.id;
                Object.assign(node.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.b}px`, height: `${box.h}px` });
                if (r) {
                    const quelle = [...document.querySelectorAll(t.sel)].find(n => n.getBoundingClientRect().width > 2);
                    if (quelle) node.append(this._klon(quelle, r, box.s));
                } else {
                    const inhalt = el('div', 'As-sys-leer');
                    inhalt.append(svg(t.icon), el('span', '', t.startplatz ? T('{1} · Startplatz', T(t.name)) : T(t.name)));
                    node.append(inhalt);
                }
                return { t, node, box };
            }).filter(Boolean);
        },

        /** Abbild eines echten Teils: Klon ohne IDs, Medien und eigene Verschiebung – maßstabsgetreu in Referenz-Pixeln. */
        _klon(quelle, r, s) {
            const huelle = el('div', 'As-sys-klon');
            huelle.style.transform = `scale(${1 / s})`;
            const q = quelle.getBoundingClientRect();
            const k = quelle.cloneNode(true);
            k.removeAttribute('id');
            k.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
            k.querySelectorAll('audio, video, iframe, canvas, script').forEach(n => n.remove());
            k.querySelectorAll('[onclick]').forEach(n => n.removeAttribute('onclick'));
            const wichtig = (n, prop, wert) => n.style.setProperty(prop, wert, 'important');
            Object.entries({ position: 'absolute', inset: 'auto', left: `${q.left - r.left}px`, top: `${q.top - r.top}px`, width: `${q.width}px`, height: `${q.height}px`, margin: '0', translate: 'none', scale: 'none', transform: 'none', opacity: '1', 'pointer-events': 'none', animation: 'none', transition: 'none', visibility: 'visible', 'max-height': 'none' })
                .forEach(([p, w]) => wichtig(k, p, w));
            k.setAttribute('aria-hidden', 'true');
            k.inert = true;
            huelle.append(k);
            return huelle;
        },

        _sysRahmen() {
            if (!this.buehne) return;
            this.buehne.querySelector('.As-sys-rahmen')?.remove();
            this.buehne.querySelectorAll('.As-sys.gewaehlt').forEach(n => n.classList.remove('gewaehlt'));
            const id = this._sysId();
            const f = id && (this._sysFlaechen || []).find(x => x.t.id === id);
            if (!f || this.root.classList.contains('vorschau')) return;
            f.node.classList.add('gewaehlt');
            const r = el('div', 'As-sys-rahmen');
            Object.assign(r.style, { left: f.node.style.left, top: f.node.style.top, width: f.node.style.width, height: f.node.style.height });
            r.append(el('div', 'As-tag As-sys-tag', `${T('System')} · ${T(f.t.name)} · ${f.box.b} × ${f.box.h}`));
            if (f.t.schieben) ['nw', 'ne', 'sw', 'se'].forEach(richtung => { const g = el('i', `As-griff ${richtung}`); g.dataset.r = richtung; r.append(g); });
            this.buehne.append(r);
        },

        _buehneDown(event) {
            if (event.button > 0 || this.root.classList.contains('vorschau')) return;
            const griff = event.target.closest('.As-sys-rahmen .As-griff');
            const node = event.target.closest('.As-sys');
            // Vorlage/Element-Klick im Animations-Modus: Element wählen wie gewohnt
            if (!griff && !node) { O._buehneDown.call(this, event); return; }
            const id = griff ? this._sysId() : node.dataset.sys;
            const t = this._sysTeil(id);
            if (!t) return;
            if (!griff) {
                if (this._anim) { this._anim.ziel = { art: 'system', id }; this._anim.kf = null; }
                this.waehlen(`sys:${id}`);
                if (this.tab === 'system') this._bibliothek();
            }
            if (!t.schieben) return;
            event.preventDefault();
            const f = (this._sysFlaechen || []).find(x => x.t.id === id);
            if (!f) return;
            const start = { x: event.clientX, y: event.clientY };
            const c0 = { ...leerTeil(), ...(this._sysCfg(id) || {}) };
            const vorher = JSON.stringify(this.d);
            const bs = S().BILDSCHIRME[this.schirm];
            const rahmen = this.buehne.querySelector('.As-sys-rahmen');
            let bewegt = false;
            let neu = null;
            const move = ev => {
                const dx = (ev.clientX - start.x) / this.zoom;
                const dy = (ev.clientY - start.y) / this.zoom;
                if (!bewegt && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
                bewegt = true;
                this.root.classList.add('zieht');
                const box = { ...f.box };
                if (griff) {
                    const r = griff.dataset.r;
                    const breite = f.box.b + (r.includes('e') ? dx : -dx) * 2;
                    const skal = Math.max(0.6, Math.min(1.6, c0.skal * breite / f.box.b));
                    box.b = f.box.b * skal / c0.skal;
                    box.h = f.box.h * skal / c0.skal;
                    box.x = f.box.x - (box.b - f.box.b) / 2;
                    box.y = f.box.y - (box.h - f.box.h) / 2;
                    neu = { skal: Math.round(skal * 100) / 100 };
                } else {
                    const rx = t.nurY ? 0 : Math.round(dx / bs.raster) * bs.raster;
                    const ry = Math.round(dy / bs.raster) * bs.raster;
                    box.x = f.box.x + rx;
                    box.y = f.box.y + ry;
                    neu = { x: c0.x + rx, y: c0.y + ry };
                }
                [f.node, rahmen].forEach(n => n && Object.assign(n.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.b}px`, height: `${box.h}px` }));
                const tag = rahmen?.querySelector('.As-tag');
                if (tag) tag.textContent = neu.skal ? `${T(t.name)} · ${Math.round(neu.skal * 100)} %` : `${T(t.name)} · ${neu.x >= 0 ? '+' : ''}${neu.x} / ${neu.y >= 0 ? '+' : ''}${neu.y}`;
            };
            const ende = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', ende);
                window.removeEventListener('pointercancel', ende);
                this.root.classList.remove('zieht');
                if (!bewegt || !neu) return;
                this.verlauf.push(vorher);
                this.zukunft = [];
                // Erst anwenden, dann messen: Studio_system.js hält das Teil im Bild
                this._sysSetzen(id, c => Object.assign(c, neu), { merken: false });
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', ende);
            window.addEventListener('pointercancel', ende);
        },

        // ================================================================== Panel rechts

        _panel() {
            if (!this.panelRoot) return;
            if (this._anim) { this._animPanel(); return; }
            const id = this._sysId();
            if (!id) {
                O._panel.call(this);
                const e = this.auswahl && this._e(this.auswahl);
                if (e) {
                    const ziel = this._blattArt === 'eigenschaften' && this._panelImBlatt ? this._panelImBlatt : this.panelRoot;
                    ziel.append(this._karte(null, ...this._verweise({ art: 'element', id: e.id })));
                }
                return;
            }
            const ziel = this._blattArt === 'eigenschaften' && this._panelImBlatt ? this._panelImBlatt : this.panelRoot;
            const t = this._sysTeil(id);
            if (!t) { ziel.replaceChildren(); return; }
            const c = { ...leerTeil(), ...(this._sysCfg(id) || {}) };
            const titel = this._zeileTitel(T(t.name));
            titel.querySelector('b').append(el('small', 'As-sys-marke', T('SYSTEM')));
            const teile = [titel];
            const live = fn => (v, fertig) => { if (fertig) this._sysSetzen(id, x => fn(x, v), { merken: false }); };

            if (t.schieben) {
                const zahlen = el('div', 'As-zahlen');
                [['x', T('X')], ['y', T('Y')]].forEach(([key, name]) => {
                    if (key === 'x' && t.nurY) return;
                    const l = el('label', 'As-zahl');
                    const f = el('input');
                    Object.assign(f, { type: 'number', value: String(c[key]), step: 1 });
                    f.setAttribute('aria-label', name);
                    f.addEventListener('change', () => { const v = Number(f.value); if (Number.isFinite(v)) this._sysSetzen(id, x => { x[key] = Math.round(v); }); });
                    l.append(el('span', '', name), f);
                    zahlen.append(l);
                });
                teile.push(this._karte(t.startplatz ? T('Startplatz & Größe') : T('Platz & Größe'),
                    el('p', 'As-info', t.startplatz ? T('Wo {1} erscheint – Versatz zum Standard-Platz in Pixeln.', T(t.name)) : this.schirm === 'handy' ? T('Versatz zum Standard-Platz in Pixeln.') : T('Versatz zum Standard-Platz in Pixeln. Zieh das Teil auf der Leinwand oder an der Ecke.')),
                    zahlen,
                    this._regler(T('Größe'), Math.round(c.skal * 100), 60, 160, ' %', live((x, v) => { x.skal = v / 100; }))));
            }

            const aussehen = [];
            if (!t.keinGlas) {
                aussehen.push(this._zeile(T('Eigenes Glas'), schalter(c.glas != null, an => this._sysSetzen(id, x => { x.glas = an ? 18 : null; }), T('Eigenes Glas'))));
                if (c.glas != null) aussehen.push(this._regler(T('Glas-Unschärfe'), c.glas, 0, 40, '', live((x, v) => { x.glas = v; })));
            }
            if (!t.keinGlas || t.flaeche) {
                aussehen.push(this._zeile(T('Eigene Ecken'), schalter(c.ecken != null, an => this._sysSetzen(id, x => { x.ecken = an ? 18 : null; }), T('Eigene Ecken'))));
                if (c.ecken != null) aussehen.push(this._regler(T('Ecken'), c.ecken, 0, 60, ' px', live((x, v) => { x.ecken = v; })));
            }
            if (t.deckkraft) aussehen.push(this._regler(T('Deckkraft'), Math.round(c.deckkraft * 100), 35, 100, ' %', live((x, v) => { x.deckkraft = v / 100; })));
            if (!t.keinGlas) {
                const farben = el('div', 'As-farben');
                S().FARBEN.forEach(f => {
                    const b = el('button', `As-farbe${c.farbe === f ? ' an' : ''}`);
                    b.type = 'button';
                    b.style.background = f;
                    b.setAttribute('aria-label', f);
                    b.addEventListener('click', () => this._sysSetzen(id, x => { x.farbe = f; }));
                    farben.append(b);
                });
                const eigene = el('input', 'As-farbe-eigen');
                eigene.type = 'color';
                eigene.value = c.farbe || '#d7b6ff';
                eigene.setAttribute('aria-label', T('Eigene Farbe'));
                eigene.addEventListener('change', () => this._sysSetzen(id, x => { x.farbe = eigene.value; }));
                farben.append(eigene);
                aussehen.push(this._zeile(T('Farbe des Systems'), schalter(!c.farbe, an => this._sysSetzen(id, x => { x.farbe = an ? '' : S().FARBEN[0]; }), T('Farbe des Systems'))), farben);
            }
            if (t.ausblenden && !t.pflicht) aussehen.push(this._zeile(T('Ausblenden'), schalter(c.aus, an => this._sysSetzen(id, x => { x.aus = an; }), T('Ausblenden'))));
            if (aussehen.length) teile.push(this._karte(T('Aussehen'), ...aussehen));
            teile.push(this._karte(null, ...this._verweise({ art: 'system', id })));
            const warn = el('div', 'As-warn');
            warn.append(svg('shield'), el('span', '', t.pflicht ? T('{1} bleibt immer ganz im Bild und bedienbar – auch auf kleinen Bildschirmen.', T(t.name)) : T('Bleibt immer ganz im Bild. Strg + Alt + R setzt alle System-Teile zurück.')));
            teile.push(warn);
            teile.push(knopf('As-btn o As-breit', 'reset', T('{1} auf Standard', T(t.name)), () => {
                this._merken();
                delete this.d.system[this.schirm][id];
                this._speichern();
                this._alles();
                this._toast(T('„{1}“ ist wieder auf Standard', T(t.name)), true);
            }));
            ziel.replaceChildren(...teile);
        },

        /** Zeilen „Schrift ›“ und „Animation ›“ (Mockup e1). */
        _verweise(ziel) {
            const anim = this._animDaten(ziel);
            const schrift = ziel.art === 'element' ? this._e(ziel.id)?.stil.schrift : this._sysCfg(ziel.id)?.schrift;
            const zeile = (icon, titel, unter, fn) => {
                const b = el('button', 'As-verweis');
                b.type = 'button';
                const txt = el('span', 'As-verweis-t');
                txt.append(el('b', '', titel), el('small', '', unter));
                b.append(svg(icon), txt, el('span', 'As-pfeil-r', '›'));
                b.addEventListener('click', fn);
                return b;
            };
            const bereich = ziel.art === 'element' ? (this.d.schrift.widgets[this.schirm] && !schrift ? T('alle Widgets') : T('nur dieses Element')) : T('nur {1}', T(this._sysTeil(ziel.id)?.name || ''));
            return [
                zeile('font', T('Schrift'), schrift ? `${SS().Schriften.name(schrift)} · ${bereich}` : (ziel.art === 'element' && this.d.schrift.widgets[this.schirm] ? `${SS().Schriften.name(this.d.schrift.widgets[this.schirm])} · ${T('alle Widgets')}` : T('Standard')), () => this._schriftDialog(ziel)),
                zeile('anim', T('Animation'), anim ? `${T(SS().Anim.AUSLOESER_NAMEN[anim.ausloeser])} · ${sek(anim.dauer)}${anim.vorlage && SS().Anim.VORLAGEN[anim.vorlage] ? ` · ${T(SS().Anim.VORLAGEN[anim.vorlage].name)}` : ''}` : T('Keine'), () => this._animOeffnen(ziel))
            ];
        },

        _zielName(ziel) {
            if (!ziel) return '';
            if (ziel.art === 'system') return T(this._sysTeil(ziel.id)?.name || '');
            const e = this._e(ziel.id);
            return e ? S().name(e) : '';
        },

        // ================================================================== Dialog-Ebene

        _dlgZu() {
            if (!this.dlgRoot) return;
            this._dlg = null;
            this.dlgRoot.hidden = true;
            this.dlgRoot.replaceChildren();
        },

        // ================================================================== Schrift-Dialog (Mockup e2)

        _schriftDialog(ziel) {
            const SF = SS().Schriften;
            const e = ziel.art === 'element' ? this._e(ziel.id) : null;
            const c = ziel.art === 'system' ? this._sysCfg(ziel.id) : null;
            const aktuell = e ? (e.stil.schrift || this.d.schrift.widgets[this.schirm] || '') : (c?.schrift || this.d.schrift.alles || '');
            const w = {
                tab: aktuell.startsWith('f:') ? 'eigen' : aktuell.startsWith('d:') ? 'dabei' : 'google',
                wahl: aktuell,
                gewicht: e?.stil.gewicht || 0,
                groesse: e?.stil.schriftGroesse || 100,
                bereich: e ? (e.stil.schrift ? 'element' : this.d.schrift.widgets[this.schirm] ? 'widgets' : 'element') : (c?.schrift ? 'element' : this.d.schrift.alles ? 'alles' : 'element'),
                suche: '', kat: '', zeigen: 40, eigene: []
            };
            const huelle = el('div', 'As-dlg As-schrift-dlg');
            huelle.setAttribute('role', 'dialog');
            huelle.setAttribute('aria-label', T('Schriftart'));
            const schleier = el('div', 'As-schleier');
            schleier.addEventListener('click', () => this._dlgZu());

            const kopf = el('div', 'As-dlg-kopf');
            const logo = el('div', 'As-logo');
            logo.append(svg('font'));
            const tt = el('div', 'As-titel');
            tt.append(el('b', '', T('Schriftart')), el('small', '', T('für „{1}“ · gilt sofort, Rückgängig mit Strg + Z', this._zielName(ziel))));
            kopf.append(logo, tt, el('span', 'As-sp'), knopf('As-ib', 'x', T('Schließen'), () => this._dlgZu()));

            const links = el('div', 'As-dlg-links');
            const rechts = el('div', 'As-dlg-rechts');
            const fuss = el('div', 'As-dlg-fuss');
            const koerper = el('div', 'As-dlg-koerper');
            koerper.append(links, rechts);
            huelle.append(kopf, koerper, fuss);

            const familieFuer = id => {
                if (!id) return 'Google-sans';
                if (id.startsWith('g:') && !SF._bereit.has(id)) return `"AsV ${id.slice(2)}", "${SF.familieName(id)}"`;
                return SF.familie(id);
            };

            // --- Vorschau rechts
            const vorschau = el('div', 'As-dlg-vorschau');
            const bild = document.querySelector('.Desktop-wallpaper');
            if (bild?.currentSrc) vorschau.style.backgroundImage = `url("${bild.currentSrc.replace(/"/g, '%22')}")`;
            const vorschauZeichnen = () => {
                const fam = familieFuer(w.wahl);
                if (e) {
                    const probe = klon(e);
                    probe.stil.schrift = '';
                    probe.stil.gewicht = w.gewicht;
                    probe.stil.schriftGroesse = w.groesse;
                    probe.anim = null;
                    const node = S().elementBauen(probe, { editor: true, schirm: this.schirm });
                    node.dataset.schrift = 'v';
                    node.style.setProperty('--as-schrift', fam);
                    const f = Math.min(1, 300 / probe.b, 180 / probe.h);
                    Object.assign(node.style, { left: '50%', top: '50%', transform: `translate(-50%, -50%) scale(${f})` });
                    vorschau.replaceChildren(node);
                } else {
                    const karte = el('div', 'As-dlg-probe');
                    karte.style.fontFamily = `${fam}, Google-sans, sans-serif`;
                    karte.append(svg(this._sysTeil(ziel.id)?.icon || 'sys'), el('b', '', T(this._sysTeil(ziel.id)?.name || '')), el('span', '', '21:47'));
                    vorschau.replaceChildren(karte);
                }
            };

            // --- „Gilt für“
            const bereiche = e
                ? [['element', T('Nur dieses Element'), S().name(e)], ['widgets', T('Alle Widgets auf diesem Bildschirm'), T('{1} Elemente', this._liste().length)], ['alles', T('Ganzes AstrieOS'), T('Topbar, Fenster, Menüs, Einstellungen – Code und der Studio-Editor bleiben, wie sie sind')]]
                : [['element', T('Nur {1}', T(this._sysTeil(ziel.id)?.name || '')), T('System-Teil')], ['alles', T('Ganzes AstrieOS'), T('Topbar, Fenster, Menüs, Einstellungen – Code und der Studio-Editor bleiben, wie sie sind')]];
            const bereichRoot = el('div', 'As-bereiche');
            const bereichZeichnen = () => {
                bereichRoot.replaceChildren(...bereiche.map(([id, name, unter]) => {
                    const b = el('button', `As-bereich${w.bereich === id ? ' an' : ''}`);
                    b.type = 'button';
                    b.setAttribute('role', 'radio');
                    b.setAttribute('aria-checked', String(w.bereich === id));
                    const txt = el('span', 'As-verweis-t');
                    txt.append(el('b', '', name), el('small', '', unter));
                    b.append(el('i', 'As-radio'), txt);
                    b.addEventListener('click', () => { w.bereich = id; bereichZeichnen(); });
                    return b;
                }));
            };
            bereichZeichnen();
            const regler = [];
            if (e) {
                regler.push(this._dlgRegler(T('Stärke'), w.gewicht || 400, 100, 900, 100, v => (w.gewicht ? `${STAERKEN[v] ? T(STAERKEN[v]) : ''} ${v}` : T('Standard')), v => { w.gewicht = v; vorschauZeichnen(); }));
                regler.push(this._dlgRegler(T('Größe'), w.groesse, 60, 180, 5, v => `${v} %`, v => { w.groesse = v; vorschauZeichnen(); }));
            }
            rechts.append(el('span', 'As-lbl', T('Vorschau')), vorschau, ...regler, el('span', 'As-lbl', T('Gilt für')), bereichRoot);

            // --- Liste links
            const seg = el('div', 'As-seg3');
            const liste = el('div', 'As-schrift-liste');
            const listeZeichnen = async () => {
                seg.replaceChildren(...[['eigen', T('Eigene Schriften'), 'up'], ['google', T('Google Fonts'), 'globe'], ['dabei', T('Dabei'), 'font']].map(([id, name, icon]) => {
                    const b = knopf(`As-seg3-k${w.tab === id ? ' an' : ''}`, icon, name, () => { w.tab = id; w.zeigen = 40; listeZeichnen(); });
                    return b;
                }));
                const teile = [];
                const zeile = (id, name, unter, fam, rechtsTeil = null) => {
                    const z = el('button', `As-schrift-z${w.wahl === id ? ' an' : ''}`);
                    z.type = 'button';
                    const pv = el('span', 'As-schrift-pv', BEISPIEL);
                    pv.style.fontFamily = `${fam}, Google-sans, sans-serif`;
                    pv.setAttribute('translate', 'no');
                    const nm = el('span', 'As-schrift-nm');
                    nm.append(el('b', '', name), el('small', '', unter));
                    z.append(pv, nm);
                    if (rechtsTeil) z.append(rechtsTeil);
                    z.addEventListener('click', () => { w.wahl = id; listeZeichnen(); vorschauZeichnen(); });
                    return z;
                };
                teile.push(zeile('', T('Standard'), T('Schrift des Systems'), 'Google-sans'));
                if (w.tab === 'dabei') {
                    SF.DABEI.forEach(f => teile.push(zeile(f.id, f.name, T('in AstrieOS dabei'), `"${f.familie}"`)));
                } else if (w.tab === 'eigen') {
                    const eigene = (await SF.alle()).filter(f => f.quelle === 'datei');
                    eigene.forEach(f => {
                        SF.laden(f.schrift);
                        const weg = knopf('As-ib klein', 'trash', T('Löschen'), async ev => {
                            ev.stopPropagation();
                            await SF.entfernen(f.schrift);
                            if (w.wahl === f.schrift) w.wahl = '';
                            listeZeichnen();
                        });
                        teile.push(zeile(f.schrift, f.name, `${f.dateiname || ''} · ${Math.round((f.groesse || 0) / 1024)} KB · ${T('nur hier')}`, `"${SF.familieName(f.schrift)}"`, weg));
                    });
                    const ablage = el('button', 'As-ablage');
                    ablage.type = 'button';
                    ablage.append(svg('up'), el('span', '', T('.ttf, .otf, .woff2 hierher ziehen oder')), el('b', '', T('vom Rechner holen')), el('small', '', T('wird geprüft · bleibt lokal · pro Konto')));
                    ablage.addEventListener('click', () => this.schriftFeld.click());
                    ablage.addEventListener('dragover', ev => { ev.preventDefault(); ev.stopPropagation(); ablage.classList.add('drueber'); });
                    ablage.addEventListener('dragleave', () => ablage.classList.remove('drueber'));
                    ablage.addEventListener('drop', ev => {
                        ev.preventDefault();
                        ev.stopPropagation();
                        ablage.classList.remove('drueber');
                        hochladen([...(ev.dataTransfer?.files || [])]);
                    });
                    teile.push(ablage);
                } else {
                    // Google Fonts
                    if (!SF.googleErlaubt()) {
                        const k = el('div', 'As-zustimmung');
                        k.append(svg('shield'), el('div', '', ''));
                        k.lastChild.append(el('b', '', T('Google sieht dabei deine IP-Adresse.')), el('span', '', T(' Die Liste liegt in AstrieOS. Vorschauen und gewählte Schriften lädt Astrie von Google – danach liegen sie lokal und brauchen kein Internet mehr.')));
                        teile.push(k, knopf('As-btn f As-breit', 'check', T('Verstanden, Google Fonts nutzen'), () => { SF.googleErlauben(true); listeZeichnen(); }));
                    } else {
                        const hinweis = el('div', 'As-zustimmung klein');
                        hinweis.append(svg('shield'), el('span', '', T('Google sieht dabei deine IP-Adresse. Gewählte Schriften liegen danach lokal.')));
                        const sucheL = el('label', 'As-suche');
                        const feld = el('input');
                        Object.assign(feld, { type: 'search', value: w.suche, placeholder: T('Google Fonts durchsuchen …') });
                        sucheL.append(svg('search'), feld);
                        const zahl = el('small', 'As-anzahl');
                        sucheL.append(zahl);
                        const kats = el('div', 'As-tabs As-kats');
                        [['', T('Alle')], ...Object.entries(SF.KATEGORIEN).map(([k, n]) => [k, T(n)])].forEach(([k, n]) => {
                            kats.append(knopf(`As-chip${w.kat === k ? ' an' : ''}`, '', n, () => { w.kat = k; w.zeigen = 40; listeZeichnen(); }));
                        });
                        const reihe = el('div', 'As-schrift-reihe');
                        teile.push(hinweis, sucheL, kats, reihe);
                        const fuellen = async () => {
                            const alle = await SF.googleListe();
                            const s = w.suche.toLowerCase();
                            const treffer = alle.filter(f => (!w.kat || f[1] === w.kat) && (!s || f[0].toLowerCase().includes(s)));
                            zahl.textContent = T('{1} Schriften', treffer.length.toLocaleString());
                            const lokal = new Set((await SF.alle()).filter(f => f.quelle === 'google').map(f => f.schrift));
                            const beobachter = new IntersectionObserver(eintraege => eintraege.forEach(en => {
                                if (!en.isIntersecting) return;
                                beobachter.unobserve(en.target);
                                const name = en.target.dataset.familie;
                                SF.googleVorschau(name, BEISPIEL).then(ok => { if (ok) en.target.querySelector('.As-schrift-pv').style.fontFamily = `"AsV ${name}", Google-sans, sans-serif`; });
                            }), { root: liste });
                            reihe.replaceChildren(...treffer.slice(0, w.zeigen).map(([name, kat, gew]) => {
                                const id = `g:${name}`;
                                const n = gew.split(',').length;
                                const st = gew.includes('..') ? T('variabel') : n === 1 ? T('1 Stärke') : T('{1} Stärken', n);
                                const marke = lokal.has(id) ? el('span', 'As-lokal', T('lokal ✓')) : svg('down');
                                const z = zeile(id, name, `${T(SF.KATEGORIEN[kat])} · ${st}`, lokal.has(id) ? `"${SF.familieName(id)}"` : 'Google-sans', marke);
                                if (lokal.has(id)) SF.laden(id);
                                z.dataset.familie = name;
                                if (!lokal.has(id)) beobachter.observe(z);
                                return z;
                            }));
                            if (treffer.length > w.zeigen) {
                                const mehr = knopf('As-btn o As-breit', '', T('Mehr zeigen'), () => { w.zeigen += 60; fuellen(); });
                                reihe.append(mehr);
                            }
                        };
                        let tipp = 0;
                        feld.addEventListener('input', () => { w.suche = feld.value.trim(); w.zeigen = 40; window.clearTimeout(tipp); tipp = window.setTimeout(fuellen, 160); });
                        fuellen();
                        window.requestAnimationFrame(() => { if (document.activeElement === document.body) feld.focus(); });
                    }
                }
                liste.replaceChildren(...teile);
            };
            const hochladen = async dateien => {
                for (const datei of dateien.slice(0, 6)) {
                    try {
                        const id = await SF.dateiHinzufuegen(datei);
                        w.wahl = id;
                    } catch (fehler) { this._toast(fehler.message || String(fehler)); }
                }
                w.tab = 'eigen';
                listeZeichnen();
                vorschauZeichnen();
            };
            this.schriftFeld.onchange = () => { const d = [...this.schriftFeld.files]; this.schriftFeld.value = ''; hochladen(d); };
            links.append(seg, liste);

            // --- Fuß
            const status = el('span', 'As-dlg-status', T('Geteilte Setups nehmen Schriften mit – Google-Schriften nur als Name, eigene Dateien bleiben auf diesem Gerät.'));
            const los = knopf('As-btn f', 'check', T('Übernehmen'), async () => {
                los.disabled = true;
                try {
                    if (w.wahl.startsWith('g:')) {
                        const lokal = await SF.holen(w.wahl);
                        if (!lokal) {
                            status.textContent = T('„{1}“ wird geladen …', w.wahl.slice(2));
                            const info = (await SF.googleListe()).find(f => f[0] === w.wahl.slice(2));
                            await SF.googleHolen(w.wahl.slice(2), info?.[2] || '400');
                            SF._bereit.delete(w.wahl);
                        }
                        await SF.laden(w.wahl);
                    }
                    this._schriftSetzen(ziel, w);
                    this._dlgZu();
                    this._toast(T('Schrift „{1}“ übernommen', SF.name(w.wahl)), true);
                } catch (fehler) {
                    status.textContent = fehler.message || String(fehler);
                    los.disabled = false;
                }
            });
            fuss.append(status, knopf('As-btn x', '', T('Abbrechen'), () => this._dlgZu()), los);

            this._dlg = { art: 'schrift', neu: () => listeZeichnen() };
            this.dlgRoot.replaceChildren(schleier, huelle);
            this.dlgRoot.hidden = false;
            listeZeichnen();
            vorschauZeichnen();
            ton('menu-open');
        },

        _dlgRegler(name, wert, min, max, schritt, anzeige, fn) {
            const wrap = el('div', 'As-regler-wrap');
            const a = el('span', 'As-wert', anzeige(wert));
            const r = el('input', 'As-regler');
            Object.assign(r, { type: 'range', min, max, step: schritt, value: wert });
            r.setAttribute('aria-label', name);
            const fuellen = () => r.style.setProperty('--anteil', `${(r.value - min) / (max - min) * 100}%`);
            fuellen();
            r.addEventListener('input', () => { a.textContent = anzeige(Number(r.value)); fuellen(); fn(Number(r.value)); });
            wrap.append(this._zeile(name, a), r);
            return wrap;
        },

        _schriftSetzen(ziel, w) {
            this._merken();
            const d = this.d;
            const merkeSchrift = id => {
                if (!id || id.startsWith('d:')) return;
                d.schriften = (d.schriften || []).filter(f => f.id !== id);
                d.schriften.unshift({ id, name: SS().Schriften.name(id), gewichte: '' });
                d.schriften = d.schriften.slice(0, 40);
            };
            merkeSchrift(w.wahl);
            if (ziel.art === 'element') {
                const e = d.bildschirme[this.schirm].elemente.find(x => x.id === ziel.id);
                if (e) {
                    e.stil.gewicht = w.gewicht;
                    e.stil.schriftGroesse = w.groesse;
                    e.stil.schrift = w.bereich === 'element' ? w.wahl : '';
                }
                if (w.bereich === 'widgets') { if (w.wahl) d.schrift.widgets[this.schirm] = w.wahl; else delete d.schrift.widgets[this.schirm]; }
                if (w.bereich === 'alles') { d.schrift.alles = w.wahl; if (e) e.stil.schrift = ''; }
            } else {
                const sys = d.system[this.schirm] ||= {};
                const c = sys[ziel.id] ? { ...leerTeil(), ...sys[ziel.id] } : leerTeil();
                c.schrift = w.bereich === 'element' ? w.wahl : '';
                sys[ziel.id] = c;
                if (w.bereich === 'alles') d.schrift.alles = w.wahl;
            }
            this._speichern();
            this._alles();
        },

        // ================================================================== Animations-Editor (Mockup e3)

        _animDaten(ziel, d = this.d) {
            if (!ziel) return null;
            if (ziel.art === 'element') return d.bildschirme[this.schirm].elemente.find(x => x.id === ziel.id)?.anim || null;
            return d.system?.[this.schirm]?.[ziel.id]?.anim || null;
        },

        /** Animation des Ziels ändern. fn(anim) bekommt eine Kopie (oder null) und gibt die neue zurück. */
        _animSetzen(fn, { merken = true } = {}) {
            const ziel = this._anim?.ziel;
            if (!ziel) return;
            if (merken) this._merken();
            const alt = this._animDaten(ziel);
            const neu = fn(alt ? klon(alt) : null);
            const geprueft = neu ? S().animSaeubern(neu) : null;
            if (ziel.art === 'element') {
                const e = this.d.bildschirme[this.schirm].elemente.find(x => x.id === ziel.id);
                if (e) e.anim = geprueft;
            } else {
                const sys = this.d.system[this.schirm] ||= {};
                const c = sys[ziel.id] ? { ...leerTeil(), ...sys[ziel.id] } : leerTeil();
                c.anim = geprueft;
                sys[ziel.id] = c;
            }
            this._speichern();
            this._kopf();
            this._buehne();
            this._minis();
            this._zeitZeichnen();
            this._panel();
        },

        _vorlageAnwenden(id, ziel = null) {
            const v = SS().Anim.VORLAGEN[id];
            if (!v) return;
            const z = ziel || this._anim?.ziel || (this._sysId() ? { art: 'system', id: this._sysId() } : (this.auswahl && this._e(this.auswahl) ? { art: 'element', id: this.auswahl } : null));
            if (!z) { this._toast(T('Erst ein Element oder System-Teil wählen – oder die Vorlage darauf ziehen.')); return; }
            if (!this._anim) this._animOeffnen(z, { still: true });
            this._anim.ziel = z;
            this._anim.kf = null;
            this._animSetzen(() => ({ ...klon(v.anim), vorlage: id }));
            this._toast(T('Vorlage „{1}“ für „{2}“', T(v.name), this._zielName(z)), true);
            this._animSpielen(true);
        },

        _animOeffnen(ziel, { still = false } = {}) {
            if (!ziel) return;
            this._blattZu();
            this._anim = { ziel, kf: null, spielt: false };
            this.root.classList.add('anim-modus');
            this.zeitRoot.hidden = false;
            if (!this.touch) { this.tab = 'animation'; }
            this._alles();
            this._zeitZeichnen();
            if (!still) ton('menu-open');
        },

        _animZu({ still = false } = {}) {
            if (!this._anim) return;
            this._animStopp();
            this._anim = null;
            this.root?.classList.remove('anim-modus');
            if (this.zeitRoot) { this.zeitRoot.hidden = true; this.zeitRoot.replaceChildren(); }
            if (this.tab === 'animation') this.tab = 'widgets';
            if (!still) { this._alles(); ton('menu-close'); }
        },

        /** Knoten des Ziels auf der Leinwand. */
        _zielKnoten(ziel = this._anim?.ziel) {
            if (!ziel) return null;
            if (ziel.art === 'element') return this.buehne.querySelector(`.As-el[data-id="${CSS.escape(ziel.id)}"]`);
            return this.buehne.querySelector(`.As-sys[data-sys="${CSS.escape(ziel.id)}"]`);
        },

        _animVorschau() {
            if (this._anim?.spielt) this._animSpielen(true);
        },

        _animSpielen(an = !this._anim?.spielt) {
            if (!this._anim) return;
            this._animStopp();
            this._anim.spielt = an;
            const knopfSpielen = this.zeitRoot.querySelector('.As-spielen');
            if (knopfSpielen) knopfSpielen.replaceChildren(svg(an ? 'pause' : 'play'));
            if (!an) return;
            const anim = this._animDaten(this._anim.ziel);
            const node = this._zielKnoten();
            if (!anim || !node) return;
            const e = this._anim.ziel.art === 'element' ? this._e(this._anim.ziel.id) : null;
            const ziel = e ? SS().Anim.zielElement(node, e) : { deckkraft: 1, farbe: '#d7b6ff', basis: (x, y, r, k) => ({ transform: `translate(${x}px, ${y}px) rotate(${r}deg) scale(${k})` }) };
            const lauf = SS().Anim.spielen(node, { ...anim, ruhigBlenden: true }, ziel, { endlos: true });
            if (!lauf) return;
            this._anim.lauf = lauf;
            // Spielkopf in der Zeitleiste
            const kopf = () => {
                if (!this._anim?.spielt || this._anim.lauf !== lauf) return;
                const d = SS().Anim.dauer(anim);
                const t = ((lauf.currentTime || 0) % d) / d;
                const ph = this.zeitRoot.querySelector('.As-ph');
                if (ph) { ph.style.left = `${t * 100}%`; ph.dataset.zeit = sek(t * d); }
                this._anim.raf = window.requestAnimationFrame(kopf);
            };
            kopf();
        },

        _animStopp() {
            if (!this._anim) return;
            this._anim.lauf?.cancel?.();
            this._anim.lauf = null;
            window.cancelAnimationFrame(this._anim.raf);
        },

        _zeitZeichnen() {
            if (!this._anim || !this.zeitRoot) return;
            const A = SS().Anim;
            const ziel = this._anim.ziel;
            const anim = this._animDaten(ziel);
            const root = this.zeitRoot;

            // Kopf: Spielen, Auslöser, Dauer, Fertig
            const kopf = el('div', 'As-zeit-kopf');
            const spielen = knopf('As-spielen', this._anim.spielt ? 'pause' : 'play', '', () => this._animSpielen());
            spielen.setAttribute('aria-label', T('Abspielen'));
            const ausl = el('div', 'As-ausloeser');
            ausl.append(el('span', 'As-zeit-lbl', T('Auslöser')));
            Object.entries(A.AUSLOESER_NAMEN).forEach(([id, name]) => {
                const icon = { kiai: 'blitz', beat: 'music', mitteilung: 'bell' }[id] || '';
                const b = knopf(`As-chip${anim?.ausloeser === id ? ' an' : ''}`, icon, T(name), () => this._animSetzen(a => ({ ...(a || this._animLeer()), ausloeser: id })));
                b.disabled = !anim;
                ausl.append(b);
            });
            const dauerL = el('label', 'As-zahl As-dauer');
            const dauer = el('input');
            Object.assign(dauer, { type: 'number', min: 0.1, max: 5, step: 0.05, value: String((anim?.dauer || 600) / 1000) });
            dauer.disabled = !anim;
            dauer.addEventListener('change', () => { const v = Number(dauer.value); if (Number.isFinite(v)) this._animSetzen(a => ({ ...a, dauer: Math.round(v * 1000) })); });
            dauerL.append(el('span', '', T('Dauer (s)')), dauer);
            const weg = knopf('As-ib', 'trash', T('Animation entfernen'), () => { this._anim.kf = null; this._animSetzen(() => null); });
            weg.disabled = !anim;
            const fertig = knopf('As-btn t', 'check', T('Fertig'), () => this._animZu());
            kopf.append(spielen, ausl, el('span', 'As-sp'), dauerL, weg, fertig);

            // Körper: Namen + Spuren
            const koerper = el('div', 'As-zeit-koerper');
            const namen = el('div', 'As-zeit-namen');
            const spuren = el('div', 'As-zeit-spuren');
            const skala = el('div', 'As-zeit-skala');
            const d = anim?.dauer || 600;
            for (let i = 0; i <= 10; i++) {
                const s = el('span', '', (d * i / 10 / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 }));
                s.style.left = `${i * 10}%`;
                skala.append(s);
            }
            namen.append(el('div', 'As-zeit-ecke'));
            spuren.append(skala);
            const zeileName = (icon, text, klasse, fn) => {
                const z = el('button', `As-zeit-name ${klasse}`);
                z.type = 'button';
                if (icon) z.append(svg(icon));
                z.append(el('span', '', text));
                if (fn) z.addEventListener('click', fn);
                return z;
            };
            const icon = ziel.art === 'element' ? S().TYPEN[this._e(ziel.id)?.typ]?.icon : this._sysTeil(ziel.id)?.icon;
            namen.append(zeileName(icon, this._zielName(ziel), 'haupt an'));
            const hauptSpur = el('div', 'As-spur haupt');
            spuren.append(hauptSpur);
            if (anim) {
                const zeiten = [...new Set(Object.values(anim.spuren).flat().map(p => p[0]))];
                const alle = Object.values(anim.spuren).flat().map(p => p[0]);
                const min = Math.min(...alle);
                const max = Math.max(...alle);
                const band = el('i', 'As-band');
                Object.assign(band.style, { left: `${min * 100}%`, width: `${(max - min) * 100}%` });
                hauptSpur.append(band);
                zeiten.forEach(t => { const k = el('i', 'As-kf'); k.style.left = `${t * 100}%`; hauptSpur.append(k); });
            }
            SPUREN.forEach(spur => {
                const punkte = anim?.spuren[spur] || [];
                namen.append(zeileName('', `${T(A.SPUR_NAMEN[spur])}`, `unter${punkte.length ? '' : ' leer'}`));
                const s = el('div', `As-spur unter${punkte.length ? '' : ' leer'}`);
                s.dataset.spur = spur;
                if (punkte.length > 1) {
                    const band = el('i', 'As-band');
                    Object.assign(band.style, { left: `${punkte[0][0] * 100}%`, width: `${(punkte[punkte.length - 1][0] - punkte[0][0]) * 100}%` });
                    s.append(band);
                }
                punkte.forEach(([t], i) => {
                    const k = el('i', `As-kf${this._anim.kf?.spur === spur && this._anim.kf.i === i ? ' an' : ''}`);
                    k.style.left = `${t * 100}%`;
                    k.dataset.i = i;
                    k.title = `${sek(t * d)} · ${punkte[i][1]}${A.SPUR_EINHEIT[spur]}`;
                    s.append(k);
                });
                if (!punkte.length) s.append(el('span', 'As-spur-hinweis', T('Klicken setzt einen Keyframe')));
                s.addEventListener('pointerdown', ev => this._spurDown(ev, spur, s));
                spuren.append(s);
            });
            // Andere animierte Teile (zum Umschalten)
            const andere = [];
            this._liste().forEach(e => { if (e.anim && !(ziel.art === 'element' && ziel.id === e.id)) andere.push({ art: 'element', id: e.id, anim: e.anim, icon: S().TYPEN[e.typ].icon, name: S().name(e) }); });
            Object.entries(this.d.system?.[this.schirm] || {}).forEach(([id, c]) => {
                if (c.anim && !(ziel.art === 'system' && ziel.id === id)) andere.push({ art: 'system', id, anim: c.anim, icon: this._sysTeil(id)?.icon, name: T(this._sysTeil(id)?.name || id), system: true });
            });
            andere.forEach(a => {
                const n = zeileName(a.icon, a.name, 'haupt', () => {
                    this._anim.ziel = { art: a.art, id: a.id };
                    this._anim.kf = null;
                    O.waehlen.call(this, a.art === 'system' ? `sys:${a.id}` : a.id);
                    this._kopf();
                    this._zeitZeichnen();
                    this._panel();
                    if (this._anim.spielt) this._animSpielen(true);
                });
                if (a.system) n.append(el('small', 'As-sys-marke', T('SYSTEM')));
                namen.append(n);
                const s = el('div', 'As-spur haupt fremd');
                const zeiten = Object.values(a.anim.spuren).flat().map(p => p[0]);
                const band = el('i', 'As-band');
                Object.assign(band.style, { left: `${Math.min(...zeiten) * 100}%`, width: `${(Math.max(...zeiten) - Math.min(...zeiten)) * 100}%` });
                s.append(band);
                [...new Set(zeiten)].forEach(t => { const k = el('i', 'As-kf'); k.style.left = `${t * 100}%`; s.append(k); });
                spuren.append(s);
            });
            // Beats der laufenden Musik
            const beat = A._beatInfo();
            if (beat && anim) {
                for (let ms = 0; ms <= d; ms += beat.laenge) {
                    const b = el('i', 'As-beat');
                    b.style.left = `${ms / d * 100}%`;
                    spuren.append(b);
                }
            }
            const ph = el('i', 'As-ph');
            ph.dataset.zeit = sek(0);
            spuren.append(ph);
            koerper.append(namen, spuren);
            if (!anim) {
                const leer = el('div', 'As-zeit-leer');
                leer.append(svg('anim', 32), el('b', '', T('Noch keine Animation')), el('span', '', this.touch ? T('Wähle unten eine Vorlage oder tippe in eine Spur.') : T('Wähle links eine Vorlage oder klicke in eine Spur.')));
                koerper.append(leer);
            }
            const teile = [kopf, koerper];
            if (this.touch) {
                const vorl = el('div', 'As-reihe As-vorlagen-reihe');
                Object.entries(A.VORLAGEN).forEach(([id, v]) => vorl.append(knopf(`As-chip${anim?.vorlage === id ? ' an' : ''}`, v.icon, T(v.name), () => this._vorlageAnwenden(id))));
                teile.splice(1, 0, vorl);
            }
            root.replaceChildren(...teile);
        },

        _animLeer() {
            return { ausloeser: 'start', dauer: 600, kurve: 'sanft', takt: false, ruhigBlenden: true, spuren: {} };
        },

        /** In eine Spur klicken: Keyframe wählen/ziehen oder neuen setzen. */
        _spurDown(ev, spur, s) {
            if (ev.button > 0) return;
            ev.preventDefault();
            const A = SS().Anim;
            const r = s.getBoundingClientRect();
            const zeit = x => Math.round(Math.max(0, Math.min(1, (x - r.left) / r.width)) * 100) / 100;
            const kf = ev.target.closest('.As-kf');
            const anim = this._animDaten(this._anim.ziel);
            if (!kf) {
                // neuer Keyframe: Wert an dieser Stelle (oder Standard)
                const t = zeit(ev.clientX);
                const std = S().SPUREN[spur][2];
                this._animSetzen(a => {
                    const n = a || this._animLeer();
                    const punkte = n.spuren[spur] ? [...n.spuren[spur]] : [];
                    const wert = punkte.length ? A.wertBei(punkte, t) : std;
                    punkte.push([t, Math.round(wert * 10) / 10]);
                    punkte.sort((x, y) => x[0] - y[0]);
                    n.spuren = { ...n.spuren, [spur]: punkte };
                    this._anim.kf = { spur, i: punkte.findIndex(p => p[0] === t) };
                    return n;
                });
                return;
            }
            const i = Number(kf.dataset.i);
            this._anim.kf = { spur, i };
            this.zeitRoot.querySelectorAll('.As-kf.an').forEach(k => k.classList.remove('an'));
            kf.classList.add('an');
            this._panel();
            const vorher = JSON.stringify(this.d);
            let bewegt = false;
            let neuT = null;
            const move = e => {
                if (!bewegt && Math.abs(e.clientX - ev.clientX) < 3) return;
                bewegt = true;
                neuT = zeit(e.clientX);
                kf.style.left = `${neuT * 100}%`;
                kf.title = sek(neuT * (anim?.dauer || 600));
            };
            const ende = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', ende);
                if (!bewegt || neuT == null) return;
                this.verlauf.push(vorher);
                this.zukunft = [];
                this._animSetzen(a => {
                    const punkte = a.spuren[spur].map(p => [...p]);
                    const p = punkte[i];
                    p[0] = neuT;
                    punkte.sort((x, y) => x[0] - y[0]);
                    this._anim.kf = { spur, i: punkte.indexOf(p) };
                    a.spuren[spur] = punkte;
                    return a;
                }, { merken: false });
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', ende);
        },

        _kfLoeschen() {
            const kf = this._anim?.kf;
            if (!kf) return;
            this._anim.kf = null;
            this._animSetzen(a => {
                const punkte = (a.spuren[kf.spur] || []).filter((_, i) => i !== kf.i);
                if (punkte.length) a.spuren[kf.spur] = punkte; else delete a.spuren[kf.spur];
                return Object.keys(a.spuren).length ? a : null;
            });
        },

        _animPanel() {
            const A = SS().Anim;
            const ziel = this._blattArt === 'eigenschaften' && this._panelImBlatt ? this._panelImBlatt : this.panelRoot;
            const anim = this._animDaten(this._anim.ziel);
            const kf = this._anim.kf;
            const punkt = kf && anim?.spuren[kf.spur]?.[kf.i];
            const teile = [];
            if (punkt) {
                teile.push(this._zeileTitel(T('Keyframe · {1}', sek(punkt[0] * anim.dauer)), knopf('As-ib', 'trash', T('Keyframe löschen'), () => this._kfLoeschen())));
                const [min, max] = S().SPUREN[kf.spur];
                const zahlen = el('div', 'As-zahlen');
                const feld = (name, wert, setzen, schritt = 1) => {
                    const l = el('label', 'As-zahl');
                    const f = el('input');
                    Object.assign(f, { type: 'number', value: String(wert), step: schritt });
                    f.setAttribute('aria-label', name);
                    f.addEventListener('change', () => { const v = Number(f.value); if (Number.isFinite(v)) setzen(v); });
                    l.append(el('span', '', name), f);
                    zahlen.append(l);
                };
                feld(T(A.SPUR_NAMEN[kf.spur]), punkt[1], v => this._animSetzen(a => { a.spuren[kf.spur][kf.i][1] = Math.max(min, Math.min(max, v)); return a; }));
                feld(T('Zeit (s)'), Math.round(punkt[0] * anim.dauer) / 1000, v => this._animSetzen(a => {
                    const punkte = a.spuren[kf.spur];
                    const p = punkte[kf.i];
                    p[0] = Math.max(0, Math.min(1, v * 1000 / a.dauer));
                    punkte.sort((x, y) => x[0] - y[0]);
                    this._anim.kf = { spur: kf.spur, i: punkte.indexOf(p) };
                    return a;
                }), 0.01);
                teile.push(this._karte(T('Wert'), zahlen,
                    this._regler(T(A.SPUR_NAMEN[kf.spur]), Math.round(punkt[1]), min, max, A.SPUR_EINHEIT[kf.spur], (v, fertig) => { if (fertig) this._animSetzen(a => { a.spuren[kf.spur][kf.i][1] = v; return a; }, { merken: false }); })));
            } else {
                teile.push(this._zeileTitel(T('Animation · {1}', this._zielName(this._anim.ziel))));
                teile.push(this._karte(null, el('p', 'As-info', anim ? T('Klick auf einen Keyframe (◆), um ihn einzustellen. Klick in eine leere Stelle einer Spur setzt einen neuen. Ziehen verschiebt ihn.') : T('Wähle links eine Vorlage – oder klick in eine Spur der Zeitleiste und setz deinen ersten Keyframe.'))));
            }
            if (anim) {
                const kurve = el('div', 'As-kurve');
                const pfade = { sanft: 'M8 92 C 38 92, 28 8, 92 8', federnd: 'M8 92 C 32 -60, 48 8, 92 8', linear: 'M8 92 L 92 8', snap: 'M8 92 C 16 0, 16 8, 92 8' };
                kurve.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M8 92H92M8 8H92" class="raster"/><path d="${pfade[anim.kurve]}" class="linie"/></svg>`;
                const presets = el('div', 'As-presets');
                [['sanft', 'Sanft'], ['federnd', 'Federnd'], ['linear', 'Linear'], ['snap', 'osu!-Snap']].forEach(([id, name]) => {
                    presets.append(knopf(`As-chip${anim.kurve === id ? ' an' : ''}`, '', T(name), () => this._animSetzen(a => ({ ...a, kurve: id }))));
                });
                teile.push(this._karte(T('Kurve'), kurve, presets));
                teile.push(this._karte(null,
                    this._zeile(T('Mit dem Takt mitgehen'), schalter(anim.takt, an => this._animSetzen(a => ({ ...a, takt: an })), T('Mit dem Takt mitgehen'))),
                    this._zeile(T('Bei „Animationen: Ruhig“ nur blenden'), schalter(anim.ruhigBlenden, an => this._animSetzen(a => ({ ...a, ruhigBlenden: an })), T('Bei „Animationen: Ruhig“ nur blenden')))));
            }
            ziel.replaceChildren(...teile);
        }
    });

    // Vorlage per Ziehen auf ein Element: _ziehbar liefert { vorlage } – beim Ablegen auf ein Element anwenden
    const ablegenAlt = E._ablegen;
    if (typeof ablegenAlt === 'function') {
        E._ablegen = function (was, x, y, ...rest) {
            if (was?.vorlage) {
                const treffer = document.elementsFromPoint(x, y).find(n => n.closest?.('.As-buehne .As-el, .As-buehne .As-sys'));
                const node = treffer?.closest('.As-el, .As-sys');
                if (!node) { this._toast(T('Auf ein Element oder System-Teil ziehen.')); return; }
                const ziel = node.classList.contains('As-sys') ? { art: 'system', id: node.dataset.sys } : { art: 'element', id: node.dataset.id };
                O.waehlen.call(this, ziel.art === 'system' ? `sys:${ziel.id}` : ziel.id);
                this._vorlageAnwenden(was.vorlage, ziel);
                return;
            }
            return ablegenAlt.call(this, was, x, y, ...rest);
        };
    }
})();
