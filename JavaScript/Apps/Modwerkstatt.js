/**
 * Mod-Werkstatt – Mods bauen ohne Code. „Wenn … dann …“-Blöcke auf einer Fläche zusammenstecken,
 * live ausprobieren (als echte Test-Mod), als Lua-Mod installieren oder als .astriemod teilen.
 * Am Handy eine Liste statt der Fläche. Vorlage: App-Mockup „Idee 5“ (Dezember 2026).
 *
 * Bausteine + Lua-Erzeugung: Modwerkstatt_bloecke.js. Projekte liegen in der Einstellung „modwerkstatt“.
 */
(() => {
    'use strict';

    const B = window.ModwerkstattBloecke;
    const EINSTELLUNG = 'modwerkstatt';
    const BREITE = 232;
    const MAX_KNOTEN = 40;
    const BEISPIEL_TITEL = 'Night Sky';

    const el = (tag, klasse, text) => {
        const e = document.createElement(tag);
        if (klasse) e.className = klasse;
        if (text != null) e.textContent = text;
        return e;
    };
    const knopf = (klasse, text) => {
        const k = el('button', klasse, text);
        k.type = 'button';
        return k;
    };
    const neueId = () => Math.random().toString(36).slice(2, 9);
    const melden = (titel, text, typ = 'info') => window.Benachrichtigungen?.zeigen?.({ titel, text, typ, quelle: 'Mod-Werkstatt', dauer: 5000 });
    const zitat = name => (/[„“"]/.test(name) ? name : `„${name}“`);
    const KLASSE = { wenn: 'w', und: 'u', dann: 'd' };

    // ------------------------------------------------------------------ Projekte

    function knoten(typ, art, x, y, w = {}) {
        return { id: neueId(), typ, art, x, y, w: B.werteSaeubern(typ, art, w) };
    }

    /** Das Beispiel aus dem Mockup: Kiai-Party */
    function beispiel() {
        const kiai = knoten('wenn', 'kiai', 24, 40);
        const blitz = knoten('dann', 'blitz', 306, 24, { farbe: '#ffd479', staerke: 40 });
        const widget = knoten('dann', 'widget', 306, 250, { titel: 'Kiai-Zähler', text: '{kiai.anzahl} heute' });
        const titel = knoten('wenn', 'titel', 24, 250, { art: 'beatmap' });
        const ut = knoten('dann', 'untertitel', 306, 450, { text: '♪ {titel}' });
        return {
            id: neueId(), name: 'Kiai-Party', modId: null, version: '1.0.0',
            knoten: [kiai, blitz, widget, titel, ut],
            kanten: [[kiai.id, blitz.id], [kiai.id, widget.id], [titel.id, ut.id]]
        };
    }

    function leer(name) {
        return { id: neueId(), name, modId: null, version: '1.0.0', knoten: [knoten('wenn', 'kiai', 24, 40)], kanten: [] };
    }

    function projektPruefen(roh) {
        if (!roh || typeof roh !== 'object') return null;
        const name = String(roh.name || '').trim().slice(0, 40) || 'Meine Mod';
        const liste = (Array.isArray(roh.knoten) ? roh.knoten : []).slice(0, MAX_KNOTEN)
            .filter(k => k && B.BLOECKE[k.typ]?.[k.art])
            .map(k => ({
                id: /^[a-z0-9]{1,12}$/i.test(k.id) ? String(k.id) : neueId(),
                typ: k.typ, art: k.art,
                x: Math.max(0, Math.min(4000, Math.round(Number(k.x) || 0))),
                y: Math.max(0, Math.min(4000, Math.round(Number(k.y) || 0))),
                w: B.werteSaeubern(k.typ, k.art, k.w)
            }));
        const ids = new Map(liste.map(k => [k.id, k]));
        const kanten = [];
        (Array.isArray(roh.kanten) ? roh.kanten : []).forEach(kante => {
            const [von, nach] = Array.isArray(kante) ? kante.map(String) : [];
            if (!ids.has(von) || !ids.has(nach) || von === nach || ids.get(nach).typ === 'wenn') return;
            if (kanten.some(([a, b]) => a === von && b === nach)) return;
            kanten.push([von, nach]);
        });
        return {
            id: /^[a-z0-9]{1,12}$/i.test(roh.id) ? String(roh.id) : neueId(),
            name, knoten: liste, kanten,
            modId: /^werkstatt\.[a-z0-9._-]{1,50}$/.test(roh.modId) ? roh.modId : null,
            version: /^\d+\.\d+\.\d+$/.test(roh.version) ? roh.version : '1.0.0'
        };
    }

    function ablagePruefen(roh) {
        const projekte = (Array.isArray(roh?.projekte) ? roh.projekte : []).map(projektPruefen).filter(Boolean).slice(0, 30);
        if (!projekte.length) projekte.push(beispiel());
        const aktiv = projekte.some(p => p.id === roh?.aktiv) ? roh.aktiv : projekte[0].id;
        return { projekte, aktiv };
    }

    const slug = name => String(name).toLowerCase()
        .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'mod';

    const Modwerkstatt = {
        async mount(root, signal) {
            const app = root.querySelector('.Mw');
            if (!app) return undefined;
            const q = name => app.querySelector(`[data-mw="${name}"]`);
            const d = ablagePruefen(window.Nutzerspeicher?.getSetting?.(EINSTELLUNG, null));
            const s = {
                app, q, signal, d,
                get p() { return this.d.projekte.find(p => p.id === this.d.aktiv); },
                auswahl: null, verlauf: [], handy: false, test: null, demo: { kiai: 6 }
            };
            app._werkstatt = s; // zum Nachsehen in den DevTools
            this._paletteRendern(s);
            this._flaecheBinden(s);
            this._seiteBinden(s);
            this._handyBinden(s);
            this._menueBinden(s);
            this._liveBinden(s);

            const groesse = new ResizeObserver(() => this._groesse(s));
            groesse.observe(app);
            const design = new MutationObserver(() => this._groesse(s));
            design.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
            app.addEventListener('keydown', event => this._taste(s, event), { signal });
            signal.addEventListener('abort', () => {
                groesse.disconnect();
                design.disconnect();
                clearTimeout(s.speichernTimer);
                this._speichern(s, true);
                this._testAus(s, true);
            });

            this._groesse(s);
            this.zeichnen(s);
            this._altlastenWeg();
            return undefined;
        },

        // ------------------------------------------------------------------ Speichern / Verlauf

        _speichern(s, sofort = false) {
            clearTimeout(s.speichernTimer);
            const los = () => window.Nutzerspeicher?.setSetting?.(EINSTELLUNG, s.d);
            if (sofort) los(); else s.speichernTimer = setTimeout(los, 400);
        },

        /** Vor jeder Änderung: Zustand merken (Rückgängig) */
        merken(s) {
            s.verlauf.push(JSON.stringify({ id: s.p.id, knoten: s.p.knoten, kanten: s.p.kanten }));
            if (s.verlauf.length > 60) s.verlauf.shift();
            s.q('zurueck').disabled = false;
        },

        rueckgaengig(s) {
            while (s.verlauf.length) {
                const alt = JSON.parse(s.verlauf.pop());
                const p = s.d.projekte.find(x => x.id === alt.id);
                if (!p) continue;
                s.d.aktiv = p.id;
                p.knoten = alt.knoten;
                p.kanten = alt.kanten;
                s.auswahl = null;
                this.geaendert(s);
                break;
            }
            s.q('zurueck').disabled = !s.verlauf.length;
        },

        /** Nach jeder Änderung: neu zeichnen, speichern, Test-Mod nachziehen */
        geaendert(s) {
            this.zeichnen(s);
            this._speichern(s);
            if (s.test) {
                clearTimeout(s.testTimer);
                s.testTimer = setTimeout(() => this._testInstallieren(s), 700);
            }
        },

        // ------------------------------------------------------------------ Zeichnen

        zeichnen(s) {
            this._titel(s);
            this._flaecheRendern(s);
            this._vorschauRendern(s);
            this._rechteRendern(s);
            this._handyRendern(s);
            const wenn = this._aktuellerAusloeser(s);
            s.q('ausloesen').textContent = wenn ? this._ausloeserName(wenn) : 'Auslösen';
            s.q('ausloesen').disabled = !wenn;
        },

        _titel(s) {
            const header = window.WindowManager?.windows?.modwerkstatt?.header;
            const span = [...(header?.querySelectorAll('span') || [])].find(x => /^Mod-Werkstatt/.test(window.Sprache ? Sprache.roh(x) : x.textContent));
            // Am Handy steht der Name schon groß in der App – die Titelleiste zeigt nur die App (wie überall am Handy)
            if (span) span.textContent = window.Touch?.aktiv ? 'Mod-Werkstatt' : `Mod-Werkstatt · ${s.p.name}`;
        },

        _paletteRendern(s) {
            const palette = s.q('palette');
            const gruppen = [['wenn', 'WENN'], ['und', 'UND NUR WENN'], ['dann', 'DANN']];
            palette.replaceChildren(...gruppen.flatMap(([typ, kopf]) => [
                el('h3', null, kopf),
                ...Object.entries(B.BLOECKE[typ]).map(([art, b]) => {
                    const k = knopf(`Mw-block ${typ}`);
                    k.dataset.typ = typ;
                    k.dataset.art = art;
                    k.title = typ === 'wenn' ? 'Klicken oder auf die Fläche ziehen' : 'Klicken = an den gewählten Block hängen, oder auf die Fläche ziehen';
                    k.append(el('i'), document.createTextNode(b.name));
                    return k;
                })
            ]));
        },

        _flaecheRendern(s) {
            const blatt = s.q('blatt');
            const p = s.p;
            blatt.querySelectorAll('.Mw-knoten, .Mw-kante-weg').forEach(x => x.remove());
            let breite = 0, hoehe = 0;
            p.knoten.forEach(k => {
                const b = B.block(k);
                const div = el('div', `Mw-knoten ${KLASSE[k.typ]}`);
                div.dataset.id = k.id;
                div.style.left = `${k.x}px`;
                div.style.top = `${k.y}px`;
                div.tabIndex = 0;
                if (s.auswahl?.art === 'knoten' && s.auswahl.id === k.id) div.classList.add('gewaehlt');
                const kopf = k.typ === 'wenn' && k.art === 'titel' ? 'WENN · NEUER TITEL' : B.TYP_NAME[k.typ];
                div.append(el('small', null, kopf), el('b', null, B.titel(k)));
                Object.entries(b.felder).forEach(([key, feld]) => {
                    const f = knopf('Mw-feld');
                    f.dataset.feld = key;
                    f.append(el('span', null, feld.name), el('span', null, B.feldText(k, key)));
                    div.append(f);
                });
                if (!Object.keys(b.felder).length) div.append(el('p', 'Mw-knoten-kurz', b.kurz(k.w)));
                const weg = knopf('Mw-weg', '✕');
                weg.title = 'Block entfernen (Entf)';
                weg.setAttribute('aria-label', 'Block entfernen');
                div.append(weg);
                if (k.typ !== 'wenn') div.append(el('i', 'Mw-port ein'));
                div.append(el('i', 'Mw-port aus'));
                blatt.append(div);
                breite = Math.max(breite, k.x + BREITE + 60);
                hoehe = Math.max(hoehe, k.y + 200);
            });
            blatt.style.minWidth = `${breite}px`;
            blatt.style.minHeight = `${hoehe}px`;
            const leer = s.q('leer');
            leer.hidden = p.knoten.length > 0;
            // Der Satz hat ein fettes „WENN“ in der Mitte – als Ganzes übersetzen, sonst zerfällt er in Stücke
            if (window.Sprache && !leer.dataset.ganz) { leer.innerHTML = Sprache.t('Zieh einen <b>WENN</b>-Block hierher – oder klick links auf einen.'); leer.dataset.ganz = '1'; }
            this._kantenZeichnen(s);
        },

        _ports(s) {
            const karte = new Map();
            s.q('blatt').querySelectorAll('.Mw-knoten').forEach(div => {
                const x = div.offsetLeft, y = div.offsetTop, w = div.offsetWidth, h = div.offsetHeight;
                const mitte = y + Math.min(h / 2, 62);
                karte.set(div.dataset.id, { aus: [x + w, mitte], ein: [x, mitte] });
            });
            return karte;
        },

        _pfad([x1, y1], [x2, y2]) {
            const dx = Math.max(40, Math.abs(x2 - x1) / 2);
            return `M${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
        },

        _kantenZeichnen(s) {
            const svg = s.q('linien');
            const ports = this._ports(s);
            const typ = new Map(s.p.knoten.map(k => [k.id, k.typ]));
            const ns = 'http://www.w3.org/2000/svg';
            svg.replaceChildren();
            s.q('blatt').querySelectorAll('.Mw-kante-weg').forEach(x => x.remove());
            s.p.kanten.forEach(([von, nach]) => {
                const a = ports.get(von)?.aus, b = ports.get(nach)?.ein;
                if (!a || !b) return;
                const d = this._pfad(a, b);
                const gewaehlt = s.auswahl?.art === 'kante' && s.auswahl.id === `${von}>${nach}`;
                const bedingung = typ.get(von) === 'und' || typ.get(nach) === 'und';
                const linie = document.createElementNS(ns, 'path');
                linie.setAttribute('d', d);
                linie.setAttribute('class', `Mw-linie${bedingung ? ' u' : ''}${gewaehlt ? ' gewaehlt' : ''}`);
                const griff = document.createElementNS(ns, 'path');
                griff.setAttribute('d', d);
                griff.setAttribute('class', 'Mw-linie-griff');
                griff.dataset.kante = `${von}>${nach}`;
                svg.append(linie, griff);
                if (gewaehlt) {
                    const weg = knopf('Mw-kante-weg', '✕');
                    weg.title = 'Verbindung lösen';
                    weg.dataset.kante = `${von}>${nach}`;
                    weg.style.left = `${(a[0] + b[0]) / 2}px`;
                    weg.style.top = `${(a[1] + b[1]) / 2}px`;
                    s.q('blatt').append(weg);
                }
            });
            if (s.ziehLinie) svg.append(s.ziehLinie);
        },

        _vorschauRendern(s) {
            const p = s.p;
            const da = B.erreichbar(p);
            const mini = s.q('mini');
            const widget = da.find(k => k.art === 'widget');
            const w = mini.querySelector('.Mw-mini-w');
            w.hidden = !widget;
            if (widget) {
                const t = this._fuellen(s, widget.w.text);
                const m = /^(-?[\d.,]+)\s*(.*)$/.exec(t);
                w.querySelector('span').textContent = this._fuellen(s, widget.w.titel);
                w.querySelector('b').textContent = m ? `${m[1]} ${m[2]}`.trim() : t;
            }
            const ut = da.find(k => k.art === 'untertitel');
            const u = mini.querySelector('.Mw-mini-ut');
            if (!s.utTimer) {
                u.hidden = !ut;
                if (ut) u.textContent = this._fuellen(s, ut.w.text);
            }
            mini.querySelector('.Mw-mini-avatar').hidden = !da.some(k => k.art === 'avatar');
        },

        _fuellen(s, text) {
            const titel = this._beispielTitel();
            const werte = {
                'kiai.anzahl': String(s.demo.kiai),
                titel: titel.titel, kuenstler: titel.kuenstler || 'Astrie',
                erfolg: s.demo.erfolg || 'Kiai-Time!',
                uhrzeit: new Date().toTimeString().slice(0, 5)
            };
            return String(text || '').replace(/\{([\w.]+)\}/g, (ganz, k) => werte[k] ?? ganz);
        },

        _beispielTitel() {
            const mp = window.Mediaplayer;
            const t = mp?.tracks?.[mp.currentIndex];
            return t ? { titel: t.title || BEISPIEL_TITEL, kuenstler: t.artist || '', beatmap: t.type === 'osu' } : { titel: BEISPIEL_TITEL, kuenstler: '', beatmap: true };
        },

        _rechteRendern(s) {
            const liste = B.erlaubnisse(s.p);
            const schalter = window.AstrieMods?.schalter?.() || {};
            const box = s.q('rechte');
            const zeilen = liste.map(e => {
                const div = el('div');
                const an = schalter[e] !== false;
                div.append(el('span', null, window.AstrieMods?.ERLAUBNISSE?.[e]?.name?.replace(/ \(.*\)$/, '') || e), el('span', an ? 'ok' : 'aus', an ? 'ok' : 'ausgeschaltet'));
                if (!an) div.title = 'In den Einstellungen unter Modding für alle Mods ausgeschaltet – die Mod fragt trotzdem danach.';
                return div;
            });
            if (s.p.knoten.some(k => k.art === 'taste' || k.art === 'vibrieren' || k.art === 'schuetteln') || !zeilen.length) {
                const div = el('div');
                div.append(el('span', null, zeilen.length ? 'Tasten, Vibrieren, Schütteln' : 'Keine besonderen'), el('span', 'ok', 'ok'));
                zeilen.push(div);
            }
            box.replaceChildren(...zeilen);
        },

        // ------------------------------------------------------------------ Fläche: Bedienung

        _flaecheBinden(s) {
            const { q, signal } = s;
            const flaeche = q('flaeche');
            const blatt = q('blatt');

            // Palette: klicken = hinzufügen, ziehen = an die Stelle legen
            q('palette').addEventListener('pointerdown', event => {
                const block = event.target.closest('.Mw-block');
                if (!block || event.button !== 0) return;
                const start = [event.clientX, event.clientY];
                let geist = null;
                const bewegen = e => {
                    if (!geist && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 5) return;
                    if (!geist) {
                        geist = block.cloneNode(true);
                        geist.classList.add('Mw-geist');
                        s.app.append(geist);
                    }
                    const r = s.app.getBoundingClientRect();
                    geist.style.left = `${e.clientX - r.left - 20}px`;
                    geist.style.top = `${e.clientY - r.top - 16}px`;
                };
                const los = e => {
                    window.removeEventListener('pointermove', bewegen);
                    window.removeEventListener('pointerup', los);
                    if (!geist) { this.hinzufuegen(s, block.dataset.typ, block.dataset.art); return; }
                    geist.remove();
                    const r = blatt.getBoundingClientRect();
                    const fr = flaeche.getBoundingClientRect();
                    if (e.clientX < fr.left || e.clientX > fr.right || e.clientY < fr.top || e.clientY > fr.bottom) return;
                    this.hinzufuegen(s, block.dataset.typ, block.dataset.art, { x: e.clientX - r.left - 20, y: e.clientY - r.top - 16, verbinden: false });
                };
                window.addEventListener('pointermove', bewegen, { signal });
                window.addEventListener('pointerup', los, { signal });
            }, { signal });

            blatt.addEventListener('pointerdown', event => {
                if (event.button !== 0) return;
                const div = event.target.closest('.Mw-knoten');
                const kanteWeg = event.target.closest('.Mw-kante-weg');
                if (kanteWeg) return;
                const griff = event.target.closest('.Mw-linie-griff');
                if (griff) {
                    s.auswahl = { art: 'kante', id: griff.dataset.kante };
                    this._popZu(s);
                    this._flaecheRendern(s);
                    return;
                }
                if (!div) {
                    if (s.auswahl) { s.auswahl = null; this._flaecheRendern(s); this.zeichnen(s); }
                    this._popZu(s);
                    return;
                }
                if (event.target.closest('.Mw-port.aus')) { this._verbindenZiehen(s, div, event); return; }
                if (event.target.closest('.Mw-feld, .Mw-weg')) return;
                this._knotenZiehen(s, div, event);
            }, { signal });

            blatt.addEventListener('click', event => {
                const kanteWeg = event.target.closest('.Mw-kante-weg');
                if (kanteWeg) { this.kanteWeg(s, kanteWeg.dataset.kante); return; }
                const div = event.target.closest('.Mw-knoten');
                if (!div) return;
                const k = s.p.knoten.find(x => x.id === div.dataset.id);
                if (!k) return;
                if (event.target.closest('.Mw-weg')) { this.knotenWeg(s, k.id); return; }
                const feld = event.target.closest('.Mw-feld');
                if (feld) this._popAuf(s, k, feld.dataset.feld, feld);
            }, { signal });

            q('testen').addEventListener('click', () => this.testUmschalten(s), { signal });
            q('ausloesen').addEventListener('click', () => {
                const wenn = this._aktuellerAusloeser(s);
                if (wenn) this.ausloesen(s, wenn.id);
            }, { signal });
            q('zurueck').addEventListener('click', () => this.rueckgaengig(s), { signal });
            q('projekt').addEventListener('click', () => this.projektMenue(s), { signal });
            q('zurueck').disabled = true;
            document.addEventListener('pointerdown', event => {
                if (!q('pop').hidden && !event.target.closest('.Mw-pop, .Mw-feld')) this._popZu(s);
            }, { signal, capture: true });
        },

        _knotenZiehen(s, div, event) {
            const k = s.p.knoten.find(x => x.id === div.dataset.id);
            if (!k) return;
            const start = [event.clientX, event.clientY, k.x, k.y];
            let bewegt = false;
            try { div.setPointerCapture(event.pointerId); } catch { /* z. B. Stift schon weg */ }
            const bewegen = e => {
                const dx = e.clientX - start[0], dy = e.clientY - start[1];
                if (!bewegt && Math.hypot(dx, dy) < 4) return;
                if (!bewegt) { bewegt = true; this.merken(s); div.classList.add('zieht'); this._popZu(s); }
                k.x = Math.max(0, Math.round((start[2] + dx) / 2) * 2);
                k.y = Math.max(0, Math.round((start[3] + dy) / 2) * 2);
                div.style.left = `${k.x}px`;
                div.style.top = `${k.y}px`;
                this._kantenZeichnen(s);
            };
            const los = () => {
                div.removeEventListener('pointermove', bewegen);
                div.removeEventListener('pointerup', los);
                div.removeEventListener('pointercancel', los);
                div.classList.remove('zieht');
                if (bewegt) { this.geaendert(s); return; }
                s.auswahl = { art: 'knoten', id: k.id };
                this.zeichnen(s);
                s.q('blatt').querySelector(`.Mw-knoten[data-id="${k.id}"]`)?.focus({ preventScroll: true });
            };
            div.addEventListener('pointermove', bewegen);
            div.addEventListener('pointerup', los);
            div.addEventListener('pointercancel', los);
        },

        _verbindenZiehen(s, div, event) {
            event.preventDefault();
            const von = div.dataset.id;
            const blatt = s.q('blatt');
            const start = this._ports(s).get(von)?.aus;
            if (!start) return;
            const linie = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            linie.setAttribute('class', 'Mw-linie zieht');
            s.ziehLinie = linie;
            s.q('linien').append(linie);
            const bewegen = e => {
                const r = blatt.getBoundingClientRect();
                linie.setAttribute('d', this._pfad(start, [e.clientX - r.left, e.clientY - r.top]));
                blatt.querySelectorAll('.Mw-knoten.ziel').forEach(x => x.classList.remove('ziel'));
                const ziel = document.elementFromPoint(e.clientX, e.clientY)?.closest('.Mw-knoten');
                if (ziel && this._darfVerbinden(s, von, ziel.dataset.id)) ziel.classList.add('ziel');
            };
            const los = e => {
                window.removeEventListener('pointermove', bewegen);
                window.removeEventListener('pointerup', los);
                s.ziehLinie = null;
                linie.remove();
                blatt.querySelectorAll('.Mw-knoten.ziel').forEach(x => x.classList.remove('ziel'));
                const ziel = document.elementFromPoint(e.clientX, e.clientY)?.closest('.Mw-knoten');
                if (ziel) this.verbinden(s, von, ziel.dataset.id, true);
            };
            window.addEventListener('pointermove', bewegen, { signal: s.signal });
            window.addEventListener('pointerup', los, { signal: s.signal });
        },

        _darfVerbinden(s, von, nach) {
            const p = s.p;
            const ziel = p.knoten.find(k => k.id === nach);
            if (!ziel || von === nach || ziel.typ === 'wenn') return false;
            if (p.kanten.some(([a, b]) => a === von && b === nach)) return false;
            // Kein Kreis: führt von „nach“ ein Weg zurück zu „von“?
            const karte = B.nachfolgerKarte(p);
            const gesehen = new Set();
            const stapel = [nach];
            while (stapel.length) {
                const id = stapel.pop();
                if (id === von) return false;
                if (gesehen.has(id)) continue;
                gesehen.add(id);
                stapel.push(...(karte.get(id) || []));
            }
            return true;
        },

        verbinden(s, von, nach, melde = false) {
            if (!this._darfVerbinden(s, von, nach)) {
                const ziel = s.p.knoten.find(k => k.id === nach);
                if (melde && ziel?.typ === 'wenn') melden('Geht so nicht', 'Ein WENN-Block startet eine Regel – es führt keine Verbindung in ihn hinein.');
                return false;
            }
            this.merken(s);
            s.p.kanten.push([von, nach]);
            this.geaendert(s);
            return true;
        },

        kanteWeg(s, schluessel) {
            const [von, nach] = String(schluessel).split('>');
            this.merken(s);
            s.p.kanten = s.p.kanten.filter(([a, b]) => !(a === von && b === nach));
            s.auswahl = null;
            this.geaendert(s);
        },

        knotenWeg(s, id) {
            this.merken(s);
            s.p.knoten = s.p.knoten.filter(k => k.id !== id);
            s.p.kanten = s.p.kanten.filter(([a, b]) => a !== id && b !== id);
            if (s.auswahl?.id === id) s.auswahl = null;
            this._popZu(s);
            this.geaendert(s);
        },

        /** Block hinzufügen. Ohne Position: in die passende Spalte, an den gewählten Block gehängt. */
        hinzufuegen(s, typ, art, { x = null, y = null, verbinden = true, an = null } = {}) {
            const p = s.p;
            if (p.knoten.length >= MAX_KNOTEN) { melden('Fläche ist voll', `Höchstens ${MAX_KNOTEN} Blöcke pro Mod.`); return null; }
            const gewaehlt = an || (s.auswahl?.art === 'knoten' ? p.knoten.find(k => k.id === s.auswahl.id) : null);
            if (x == null) {
                if (typ === 'wenn') x = 24;
                else if (gewaehlt) x = gewaehlt.x + BREITE + 50;
                else x = 306;
                const blatt = s.q('blatt');
                const unten = liste => liste.reduce((m, k) => {
                    const h = blatt.querySelector(`.Mw-knoten[data-id="${k.id}"]`)?.offsetHeight || 140;
                    return Math.max(m, k.y + h + 26);
                }, 24);
                // Neue Regel unter allem anderen; Aktionen neben ihren Block (oder darunter, wenn dort schon etwas liegt)
                if (typ === 'wenn') y = unten(p.knoten);
                else y = Math.max(gewaehlt ? gewaehlt.y : 24, unten(p.knoten.filter(k => Math.abs(k.x - x) < BREITE)));
            }
            this.merken(s);
            const neu = knoten(typ, art, Math.max(0, Math.round(x)), Math.max(0, Math.round(y)));
            p.knoten.push(neu);
            if (verbinden && typ !== 'wenn' && gewaehlt && gewaehlt.id !== neu.id) p.kanten.push([gewaehlt.id, neu.id]);
            s.auswahl = { art: 'knoten', id: neu.id };
            this.geaendert(s);
            const div = s.q('blatt').querySelector(`.Mw-knoten[data-id="${neu.id}"]`);
            div?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
            return neu;
        },

        _taste(s, event) {
            if (event.target.closest('input, textarea, [data-mw="menue"]')) {
                if (event.key === 'Escape' && !s.q('menue').hidden) this.menueZu(s);
                return;
            }
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
                event.preventDefault();
                this.rueckgaengig(s);
                return;
            }
            if (event.key === 'Escape') {
                if (!s.q('menue').hidden) this.menueZu(s);
                else if (!s.q('pop').hidden) this._popZu(s);
                else if (s.auswahl) { s.auswahl = null; this.zeichnen(s); }
                return;
            }
            if ((event.key === 'Delete' || event.key === 'Backspace') && s.auswahl) {
                event.preventDefault();
                if (s.auswahl.art === 'kante') this.kanteWeg(s, s.auswahl.id);
                else this.knotenWeg(s, s.auswahl.id);
            }
        },

        // ------------------------------------------------------------------ Felder bearbeiten

        _popAuf(s, k, key, feld) {
            const pop = s.q('pop');
            if (!pop.hidden && pop.dataset.ziel === `${k.id}:${key}`) { this._popZu(s); return; }
            pop.replaceChildren(this.feldEditor(s, k, key, () => this._popZu(s)));
            pop.dataset.ziel = `${k.id}:${key}`;
            pop.hidden = false;
            const fr = s.q('flaeche').getBoundingClientRect();
            const r = feld.getBoundingClientRect();
            const breite = pop.offsetWidth;
            pop.style.left = `${Math.max(8, Math.min(fr.width - breite - 8, r.left - fr.left))}px`;
            const unten = r.bottom - fr.top + 6;
            pop.style.top = `${unten + pop.offsetHeight > fr.height - 8 ? Math.max(8, r.top - fr.top - pop.offsetHeight - 6) : unten}px`;
            setTimeout(() => pop.querySelector('input, .an, button')?.focus(), 20);
        },

        _popZu(s) {
            const pop = s.q('pop');
            pop.hidden = true;
            pop.dataset.ziel = '';
            pop.replaceChildren();
        },

        /** Editor für ein Feld (Fläche: im Popover, Handy: im Blatt). `fertig` schließt. */
        feldEditor(s, k, key, fertig = () => {}) {
            const feld = B.block(k).felder[key];
            const box = el('div', 'Mw-editor');
            box.append(el('label', 'Mw-editor-name', feld.name));
            const setzen = wert => {
                if (String(k.w[key]) === String(wert)) return;
                k.w[key] = wert;
                this.geaendert(s);
            };
            if (feld.art === 'wahl') {
                const liste = el('div', 'Mw-wahl');
                feld.werte.forEach(([wert, name]) => {
                    const b = knopf(String(k.w[key]) === String(wert) ? 'an' : '', name);
                    if (key === 'farbe') b.style.setProperty('--f', wert);
                    b.addEventListener('click', () => {
                        this.merken(s);
                        setzen(wert);
                        liste.querySelectorAll('button').forEach(x => x.classList.toggle('an', x === b));
                        fertig();
                    });
                    liste.append(b);
                });
                box.append(liste);
                return box;
            }
            const input = el('input', 'Mw-eingabe');
            input.value = k.w[key];
            let gemerkt = false;
            const einmalMerken = () => { if (!gemerkt) { gemerkt = true; this.merken(s); } };
            if (feld.art === 'zeit') {
                input.type = 'time';
                input.addEventListener('change', () => {
                    if (/^\d\d:\d\d$/.test(input.value)) { einmalMerken(); setzen(input.value); }
                });
            } else if (feld.art === 'taste') {
                input.readOnly = true;
                input.placeholder = 'Alt + Taste drücken …';
                const hinweis = el('p', 'Mw-editor-hinweis', 'Drück die Kombination – immer mit Alt, z. B. Alt+K oder Strg+Alt+1.');
                input.addEventListener('keydown', event => {
                    if (['Alt', 'Control', 'Shift', 'Meta', 'Tab'].includes(event.key)) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (event.key === 'Escape') { fertig(); return; }
                    if (event.key === 'Enter') { fertig(); return; }
                    const taste = /^(Key|Digit)([A-Z0-9])$/.exec(event.code || '')?.[2];
                    const kombi = taste && B.tasteNorm([event.ctrlKey && 'strg', event.altKey && 'alt', event.shiftKey && 'umschalt', taste].filter(Boolean).join('+'));
                    if (!kombi) { hinweis.textContent = 'Das geht nicht – es muss Alt dabei sein und eine Taste A–Z oder 0–9.'; hinweis.classList.add('fehler'); return; }
                    hinweis.classList.remove('fehler');
                    hinweis.textContent = `${kombi} – Enter zum Übernehmen.`;
                    input.value = kombi;
                    einmalMerken();
                    setzen(kombi);
                });
                box.append(input, hinweis);
                return box;
            } else {
                input.type = 'text';
                input.maxLength = feld.max;
                input.addEventListener('input', () => { einmalMerken(); setzen(input.value); });
                input.addEventListener('keydown', event => { if (event.key === 'Enter') fertig(); });
            }
            box.append(input);
            if (feld.art === 'text') {
                const chips = el('div', 'Mw-chips');
                B.PLATZHALTER.forEach(([platz, name]) => {
                    const c = knopf('Mw-chip', platz);
                    c.title = name;
                    c.addEventListener('click', () => {
                        const a = input.selectionStart ?? input.value.length, e = input.selectionEnd ?? a;
                        input.value = (input.value.slice(0, a) + platz + input.value.slice(e)).slice(0, feld.max);
                        input.focus();
                        input.setSelectionRange(a + platz.length, a + platz.length);
                        einmalMerken();
                        setzen(input.value);
                    });
                    chips.append(c);
                });
                box.append(chips);
            }
            return box;
        },

        // ------------------------------------------------------------------ Ausprobieren

        _aktuellerAusloeser(s) {
            const p = s.p;
            const gewaehlt = s.auswahl?.art === 'knoten' ? p.knoten.find(k => k.id === s.auswahl.id) : null;
            if (gewaehlt?.typ === 'wenn') return gewaehlt;
            if (gewaehlt) {
                // Vorgänger suchen
                const vor = new Map(p.kanten.map(([a, b]) => [b, a]));
                let id = gewaehlt.id;
                for (let i = 0; i < MAX_KNOTEN && vor.has(id); i++) id = vor.get(id);
                const w = p.knoten.find(k => k.id === id && k.typ === 'wenn');
                if (w) return w;
            }
            return p.knoten.find(k => k.typ === 'wenn') || null;
        },

        _ausloeserName(k) {
            return {
                kiai: 'Kiai auslösen', titel: 'Titelwechsel auslösen', erfolg: 'Erfolg auslösen',
                uhrzeit: 'Uhrzeit auslösen', taste: `${k.w.taste} auslösen`, schuetteln: 'Schütteln auslösen'
            }[k.art] || 'Auslösen';
        },

        /** Einen Auslöser ausprobieren: Vorschau + (beim Testen) die echte Test-Mod */
        ausloesen(s, wennId) {
            const w = s.p.knoten.find(k => k.id === wennId);
            if (!w) return;
            const titel = this._beispielTitel();
            if (w.art === 'kiai') s.demo.kiai++;
            if (w.art === 'erfolg') s.demo.erfolg = 'Kiai-Time!';
            this.vorschauAusloesen(s, w);
            if (!s.test?.bereit) return;
            const mods = window.AstrieMods;
            const daten = {
                kiai: ['kiai', { type: 'start', style: w.w.stil === 'beliebig' ? 'wellen' : w.w.stil, fountains: true }],
                titel: ['titel', { titel: titel.titel, kuenstler: titel.kuenstler, beatmap: w.w.art === 'musik' ? false : true }],
                erfolg: ['erfolg', { name: 'Kiai-Time!', beschreibung: 'Erlebe deine erste Kiai-Time in einer osu!-Beatmap.' }]
            }[w.art] || ['werkstatt', { knoten: w.id }];
            mods?._anEine?.(s.test.id, ...daten);
        },

        /** Den Graphen in JavaScript nachspielen und die Live-Vorschau zeigen lassen */
        vorschauAusloesen(s, w, ereignis = null) {
            const p = s.p;
            if (w.art === 'kiai' && w.w.stil !== 'beliebig' && ereignis && ereignis.style !== w.w.stil) return;
            if (w.art === 'titel' && ereignis && ((w.w.art === 'beatmap' && !ereignis.beatmap) || (w.w.art === 'musik' && ereignis.beatmap))) return;
            const karte = B.nachfolgerKarte(p);
            const knotenNach = new Map(p.knoten.map(k => [k.id, k]));
            const getroffen = [w.id];
            const info = {
                laut: window.Nutzerspeicher?.audioSetting?.('musicVolume') ?? 60,
                touch: Boolean(window.Touch?.aktiv),
                desktop: window.Orbit?.modus?.() === 'orbit' ? 'orbit' : 're-ive'
            };
            const gehen = (id, pfad) => (karte.get(id) || []).forEach(zielId => {
                if (pfad.has(zielId)) return;
                const k = knotenNach.get(zielId);
                if (!k || k.typ === 'wenn') return;
                if (k.typ === 'und') {
                    const ok = k.art === 'laut' ? info.laut > Number(k.w.prozent)
                        : k.w.design === 'handy' ? info.touch : !info.touch && info.desktop === k.w.design;
                    getroffen.push(`${k.id}${ok ? '' : ':nein'}`);
                    if (ok) gehen(zielId, new Set(pfad).add(zielId));
                    return;
                }
                getroffen.push(k.id);
                this._vorschauAktion(s, k);
                gehen(zielId, new Set(pfad).add(zielId));
            });
            gehen(w.id, new Set([w.id]));
            this._vorschauRendern(s);
            this._leuchten(s, getroffen);
        },

        _leuchten(s, ids) {
            const blatt = s.q('blatt');
            const liste = s.q('h-liste');
            ids.forEach(roh => {
                const [id, nein] = roh.split(':');
                [blatt.querySelector(`.Mw-knoten[data-id="${id}"]`), liste.querySelector(`[data-id="${id}"]`)].forEach(e => {
                    if (!e) return;
                    e.classList.remove('feuert', 'nein');
                    void e.offsetWidth;
                    e.classList.add(nein ? 'nein' : 'feuert');
                    setTimeout(() => e.classList.remove('feuert', 'nein'), 1100);
                });
            });
        },

        _vorschauAktion(s, k) {
            const mini = s.q('mini');
            const ruhig = window.Animationen?.ruhig?.() || matchMedia('(prefers-reduced-motion: reduce)').matches;
            if (k.art === 'blitz') {
                const blitz = mini.querySelector('.Mw-mini-blitz');
                blitz.style.setProperty('--f', k.w.farbe);
                if (!ruhig) blitz.animate([{ opacity: Math.min(1, k.w.staerke / 60) }, { opacity: 0 }], { duration: 200 + k.w.staerke * 3, easing: 'ease-out' });
            } else if (k.art === 'widget') {
                const w = mini.querySelector('.Mw-mini-w');
                if (!ruhig) w.animate([{ transform: 'scale(1.08)' }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
            } else if (k.art === 'untertitel') {
                const u = mini.querySelector('.Mw-mini-ut');
                u.hidden = false;
                u.textContent = this._fuellen(s, k.w.text);
                u.classList.remove('neu');
                void u.offsetWidth;
                u.classList.add('neu');
                clearTimeout(s.utTimer);
                s.utTimer = setTimeout(() => { s.utTimer = null; this._vorschauRendern(s); }, k.w.dauer * 1000);
            } else if (k.art === 'ton') {
                if (!s.test?.bereit) window.Sound?.play?.(k.w.ton);
            } else if (k.art === 'vibrieren') {
                if (!ruhig) mini.animate([{ translate: '0' }, { translate: '-3px' }, { translate: '3px' }, { translate: '-2px' }, { translate: '0' }], { duration: 280 });
                if (!s.test?.bereit && navigator.vibrate && window.Touch?.aktiv) navigator.vibrate({ kurz: 80, takt: [60, 90, 60, 90, 60], lang: 400 }[k.w.muster]);
            } else if (k.art === 'avatar') {
                const a = mini.querySelector('.Mw-mini-avatar');
                a.hidden = false;
                a.classList.remove('winkt');
                void a.offsetWidth;
                a.classList.add('winkt');
            }
        },

        /** Echte Ereignisse, während die Werkstatt offen ist, spielen auch die Vorschau */
        _liveBinden(s) {
            const { signal } = s;
            const bei = (art, ereignis) => s.p.knoten.filter(k => k.typ === 'wenn' && k.art === art).forEach(w => this.vorschauAusloesen(s, w, ereignis));
            window.addEventListener('astrie-kiai', e => {
                if (e.detail?.type !== 'start') return;
                s.demo.kiai++;
                bei('kiai', e.detail);
            }, { signal });
            window.addEventListener('astrie-titel', e => bei('titel', e.detail || {}), { signal });
            window.addEventListener('astrie-erfolg', e => { s.demo.erfolg = e.detail?.name; bei('erfolg', e.detail); }, { signal });
            window.addEventListener('astrie-geschuettelt', e => bei('schuetteln', e.detail), { signal });
        },

        // ------------------------------------------------------------------ Test-Mod

        _manifest(s, test = false) {
            const p = s.p;
            const id = p.modId || `werkstatt.${slug(p.name)}`;
            const konto = window.Nutzerspeicher?.getAktivesKonto?.();
            return {
                id: test ? `${id}-test` : id,
                name: test ? `${p.name} (Test)` : p.name,
                version: test ? '0.0.0' : p.version,
                autor: konto?.username && konto.username !== 'Gast!' ? konto.username : 'Mod-Werkstatt',
                beschreibung: B.beschreibung(p),
                sprache: 'lua',
                einstieg: 'main.lua',
                erlaubnisse: B.erlaubnisse(p),
                api: 4
            };
        },

        _dateien(s, test = false) {
            const p = s.p;
            return {
                'mod.json': JSON.stringify(this._manifest(s, test), null, 4) + '\n',
                'main.lua': B.luaCode(p, { test }),
                // Damit die Werkstatt die Mod wieder öffnen kann (auch eine geteilte)
                'werkstatt.json': JSON.stringify({ werkstatt: 1, name: p.name, knoten: p.knoten, kanten: p.kanten }) + '\n'
            };
        },

        async testUmschalten(s) {
            if (s.test) { await this._testAus(s); return; }
            const mods = window.AstrieMods;
            if (!mods?._paketSpeichern) { melden('Testen geht gerade nicht', 'Das Mod-Framework ist nicht geladen.', 'fehler'); return; }
            s.test = { id: this._manifest(s, true).id, bereit: false };
            this._testKnoepfe(s);
            await this._testInstallieren(s);
        },

        async _testInstallieren(s) {
            if (!s.test) return;
            const mods = window.AstrieMods;
            try {
                await mods.init();
                const neueId = this._manifest(s, true).id;
                if (neueId !== s.test.id) { await mods.entfernen(s.test.id); s.test.id = neueId; } // umbenannt
                const dateien = Object.fromEntries(Object.entries(this._dateien(s, true)).map(([pfad, inhalt]) => [pfad, new Blob([inhalt], { type: pfad.endsWith('.json') ? 'application/json' : 'text/plain' })]));
                const manifest = mods._pruefeManifest(JSON.parse(await dateien['mod.json'].text()), dateien);
                await mods._paketSpeichern(manifest, dateien);
                mods._renderAlle?.();
                s.test.bereit = true;
            } catch (fehler) {
                console.error('[Mod-Werkstatt]', fehler);
                melden('Test-Mod startet nicht', fehler.message || String(fehler), 'fehler');
                s.test = null;
            }
            this._testKnoepfe(s);
            setTimeout(() => this._testStatus(s), 1500);
        },

        async _testAus(s, still = false) {
            const test = s.test;
            s.test = null;
            clearTimeout(s.testTimer);
            if (!still) this._testKnoepfe(s);
            if (test) await window.AstrieMods?.entfernen?.(test.id).catch?.(() => {});
        },

        _testKnoepfe(s) {
            const an = Boolean(s.test);
            s.q('testen').classList.toggle('an', an);
            s.q('testen').lastChild.textContent = an ? 'Test läuft' : 'Testen';
            s.q('testen').title = an ? 'Die Mod läuft gerade als Test-Mod in AstrieOS – klicken zum Beenden' : 'Als echte Test-Mod starten (läuft, solange die Werkstatt offen ist)';
            s.q('h-testen').classList.toggle('an', an);
            s.q('h-testen').textContent = an ? 'Test läuft' : 'Testen';
        },

        _testStatus(s) {
            if (!s.test) return;
            const eintrag = window.AstrieMods?.mods?.get(s.test.id);
            if (eintrag && eintrag.zustand !== 'laeuft' && eintrag.zustand !== 'startet') {
                s.q('testen').title = `Test-Mod: ${eintrag.status || eintrag.zustand}`;
            }
        },

        /** Test-Mods, die von einem Absturz übrig geblieben sind, aufräumen */
        async _altlastenWeg() {
            const mods = window.AstrieMods;
            if (!mods?.init) return;
            await mods.init();
            const offen = new Set();
            document.querySelectorAll('.Mw').forEach(app => { if (app._werkstatt?.test) offen.add(app._werkstatt.test.id); });
            [...mods.mods.keys()].filter(id => /^werkstatt\..*-test$/.test(id) && !offen.has(id)).forEach(id => mods.entfernen(id));
        },

        // ------------------------------------------------------------------ Speichern als Mod

        _seiteBinden(s) {
            const { q, signal } = s;
            q('speichern').addEventListener('click', () => this.speichernMenue(s), { signal });
            q('code').addEventListener('click', () => this.codeZeigen(s), { signal });
        },

        _paket(s) {
            return B.zip(this._dateien(s));
        },

        speichernMenue(s) {
            const p = s.p;
            if (!p.knoten.some(k => k.typ === 'wenn')) { melden('Noch keine Regel', 'Leg zuerst einen WENN-Block an und hänge Aktionen daran.'); return; }
            const m = this._manifest(s);
            const da = window.AstrieMods?.mods?.get(m.id);
            this.menue(s, 'Als Mod speichern', [
                { titel: da ? 'In AstrieOS aktualisieren' : 'In AstrieOS installieren', text: da ? `${m.name} ${da.paket.manifest.version} → ${this._naechsteVersion(p, da)} – im Mod Loader` : `${m.name} ${p.version} – erscheint im Mod Loader und läuft sofort`, los: () => this.installieren(s) },
                { titel: 'Als .astriemod teilen', text: 'Datei zum Weitergeben – lässt sich installieren und in der Werkstatt wieder öffnen', los: () => this.teilen(s) },
                { titel: 'Als Code öffnen', text: 'Das Lua dahinter ansehen und kopieren', los: () => this.codeZeigen(s) }
            ], `Mod-ID ${m.id} · Lua · Mod-API 4`);
        },

        _naechsteVersion(p, da) {
            if (!da) return p.version;
            const [a, b, c] = String(da.paket.manifest.version).split('.').map(n => Number(n) || 0);
            return `${a}.${b}.${c + 1}`;
        },

        async installieren(s) {
            const p = s.p;
            const mods = window.AstrieMods;
            if (!mods?.installieren) throw new Error('Das Mod-Framework ist nicht geladen.');
            p.modId = p.modId || `werkstatt.${slug(p.name)}`;
            const da = mods.mods?.get(p.modId);
            p.version = this._naechsteVersion(p, da);
            if (s.test) await this._testAus(s);
            const datei = new File([this._paket(s)], `${slug(p.name)}.astriemod`, { type: 'application/zip' });
            const id = await mods.installieren(datei, { quelle: null });
            this._speichern(s, true);
            if (id) melden(da ? 'Mod aktualisiert' : 'Mod installiert', `${zitat(p.name)} läuft jetzt – an- und ausschalten im Mod Loader.`, 'erfolg');
        },

        teilen(s) {
            const p = s.p;
            p.modId = p.modId || `werkstatt.${slug(p.name)}`;
            this._speichern(s);
            const url = URL.createObjectURL(this._paket(s));
            const a = el('a');
            a.href = url;
            a.download = `${slug(p.name)}.astriemod`;
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 4000);
        },

        codeZeigen(s) {
            const code = B.luaCode(s.p);
            const pre = el('pre', 'Mw-code', code);
            pre.tabIndex = 0;
            this.menue(s, 'main.lua', [
                { titel: 'Kopieren', text: `${code.split('\n').length - 1} Zeilen Lua in die Zwischenablage`, los: async () => { await navigator.clipboard.writeText(code); melden('Kopiert', 'Der Lua-Code ist in der Zwischenablage.'); } },
                { titel: 'Als .astriemod teilen', text: 'mod.json + main.lua als Paket', los: () => this.teilen(s) }
            ], 'Mehr über die Lua-API: MODDING.md im Ordner „Astrie framework“.', pre, true);
        },

        // ------------------------------------------------------------------ Projekte

        projektMenue(s) {
            const andere = s.d.projekte.filter(p => p.id !== s.d.aktiv);
            this.menue(s, 'Projekte', [
                ...andere.map(p => ({ titel: p.name, text: `${p.knoten.length} Blöcke${p.modId ? ' · gespeichert als Mod' : ''}`, los: () => this.projektWaehlen(s, p.id) })),
                { titel: 'Neues Projekt', text: 'Mit einem leeren WENN-Block anfangen', los: () => this.projektNeu(s) },
                { titel: 'Umbenennen', text: `${zitat(s.p.name)} umbenennen`, los: () => this.umbenennen(s) },
                { titel: 'Aus .astriemod öffnen', text: 'Eine mit der Werkstatt gebaute Mod weiterbauen', los: () => this.oeffnen(s) },
                { titel: 'Projekt löschen', text: s.p.modId ? 'Die installierte Mod bleibt erhalten' : 'Kann nicht rückgängig gemacht werden', gefahr: true, los: () => this.projektLoeschen(s) }
            ]);
        },

        projektWaehlen(s, id) {
            if (s.test) this._testAus(s);
            s.d.aktiv = id;
            s.auswahl = null;
            this._popZu(s);
            this.zeichnen(s);
            this._speichern(s);
        },

        projektNeu(s) {
            let name = 'Meine Mod', i = 2;
            while (s.d.projekte.some(p => p.name === name)) name = `Meine Mod ${i++}`;
            const p = leer(name);
            s.d.projekte.push(p);
            this.projektWaehlen(s, p.id);
            this.umbenennen(s);
        },

        umbenennen(s) {
            const input = el('input', 'Mw-eingabe');
            input.value = s.p.name;
            input.maxLength = 40;
            const fertig = () => {
                const name = input.value.trim();
                if (name && name !== s.p.name) {
                    s.p.name = name;
                    this.geaendert(s);
                }
                this.menueZu(s);
            };
            input.addEventListener('keydown', event => { if (event.key === 'Enter') fertig(); });
            this.menue(s, 'Name der Mod', [{ titel: 'Übernehmen', text: 'So heißt die Mod im Mod Loader', los: fertig }], s.p.modId ? `Die Mod-ID bleibt ${s.p.modId}, damit Updates klappen.` : '', input);
            setTimeout(() => { input.focus(); input.select(); }, 30);
        },

        oeffnen(s) {
            const input = el('input');
            input.type = 'file';
            input.accept = '.astriemod,.zip';
            input.addEventListener('change', async () => {
                const datei = input.files?.[0];
                if (!datei) return;
                try {
                    const eintraege = await window.AstrieMods._zipLesen(datei, 8 * 1024 * 1024);
                    const w = eintraege.find(e => /(^|\/)werkstatt\.json$/.test(e.name));
                    if (!w) throw new Error('Diese Mod wurde nicht mit der Mod-Werkstatt gebaut (werkstatt.json fehlt).');
                    const roh = JSON.parse(await w.blob.text());
                    const manifest = eintraege.find(e => /(^|\/)mod\.json$/.test(e.name));
                    const m = manifest ? JSON.parse(await manifest.blob.text()) : {};
                    const p = projektPruefen({ ...roh, id: null, modId: m.id, version: m.version });
                    if (!p) throw new Error('werkstatt.json ist kaputt.');
                    s.d.projekte.push(p);
                    this.projektWaehlen(s, p.id);
                    melden('Geöffnet', `${zitat(p.name)} mit ${p.knoten.length} Blöcken.`);
                } catch (fehler) {
                    melden('Öffnen hat nicht geklappt', fehler.message || String(fehler), 'fehler');
                }
            });
            input.click();
        },

        projektLoeschen(s) {
            const weg = s.p;
            if (s.test) this._testAus(s);
            s.d.projekte = s.d.projekte.filter(p => p.id !== weg.id);
            if (!s.d.projekte.length) s.d.projekte.push(beispiel());
            s.verlauf = s.verlauf.filter(v => !v.includes(`"id":"${weg.id}"`));
            this.projektWaehlen(s, s.d.projekte[0].id);
            this._speichern(s, true);
        },

        // ------------------------------------------------------------------ Menü / Blatt

        _menueBinden(s) {
            s.q('menue-zu').addEventListener('click', () => this.menueZu(s), { signal: s.signal });
            s.q('menue').addEventListener('click', event => { if (event.target === s.q('menue')) this.menueZu(s); }, { signal: s.signal });
        },

        /** Dialog: Liste von Einträgen { titel, text, los, gefahr, aus }, optional mit eigenem Inhalt oben */
        menue(s, titel, eintraege, hinweis = '', inhalt = null, breit = false) {
            s.q('menue-titel').textContent = titel;
            s.q('menue').querySelector('.Mw-menue-karte').classList.toggle('breit', breit);
            const liste = s.q('menue-liste');
            liste.replaceChildren(...(inhalt ? [inhalt] : []), ...eintraege.map(e => {
                const k = knopf(`Mw-menue-eintrag${e.gefahr ? ' gefahr' : ''}`);
                k.append(el('b', null, e.titel), el('span', null, e.text || ''));
                k.disabled = Boolean(e.aus);
                k.addEventListener('click', async () => {
                    if (!e.offenLassen) this.menueZu(s);
                    try { await e.los(); } catch (fehler) {
                        console.error('[Mod-Werkstatt]', fehler);
                        melden('Hat nicht geklappt', fehler.message || String(fehler), 'fehler');
                    }
                });
                return k;
            }), ...(hinweis ? [el('p', 'Mw-menue-hinweis', hinweis)] : []));
            s.q('menue').hidden = false;
            if (!inhalt && !window.Touch?.aktiv) setTimeout(() => liste.querySelector('button')?.focus(), 20); // am Handy kein Fokusrahmen
        },

        menueZu(s) {
            s.q('menue').hidden = true;
            if (s.handy) this._handyRendern(s);
        },

        // ------------------------------------------------------------------ Handy: Liste statt Fläche

        _groesse(s) {
            const breite = s.app.getBoundingClientRect().width;
            const handy = Boolean(window.Touch?.aktiv) || breite < 700;
            s.app.classList.toggle('schmal', !handy && breite < 980);
            if (handy !== s.handy) {
                s.handy = handy;
                s.app.classList.toggle('handy', handy);
                s.q('handy').hidden = !handy;
                this._handyRendern(s);
            }
            if (!handy) this._kantenZeichnen(s);
        },

        /** Gruppen: pro WENN die Kette dahinter (Tiefensuche, wie die Lua-Reihenfolge) */
        _gruppen(s) {
            const p = s.p;
            const karte = B.nachfolgerKarte(p);
            const nachId = new Map(p.knoten.map(k => [k.id, k]));
            const gesehen = new Set();
            const gruppen = p.knoten.filter(k => k.typ === 'wenn').sort((a, b) => a.y - b.y || a.x - b.x).map(w => {
                const kette = [];
                gesehen.add(w.id);
                const gehen = (id, pfad) => (karte.get(id) || []).forEach(z => {
                    if (pfad.has(z)) return;
                    const k = nachId.get(z);
                    if (!k || k.typ === 'wenn') return;
                    gesehen.add(z);
                    if (!kette.includes(k)) kette.push(k);
                    gehen(z, new Set(pfad).add(z));
                });
                gehen(w.id, new Set([w.id]));
                return { wenn: w, kette };
            });
            const lose = p.knoten.filter(k => !gesehen.has(k.id));
            return { gruppen, lose };
        },

        _handyRendern(s) {
            if (!s.handy) return;
            const { q } = s;
            q('h-name').textContent = s.p.name;
            const { gruppen, lose } = this._gruppen(s);
            const karte = (k, klein) => {
                const b = B.block(k);
                const div = knopf(`Mw-h-k ${KLASSE[k.typ]}`);
                div.dataset.id = k.id;
                div.append(el('small', null, klein), el('b', null, B.titel(k)), el('span', null, b.kurz(k.w)));
                return div;
            };
            const teile = [];
            gruppen.forEach(({ wenn, kette }, i) => {
                if (i) teile.push(el('div', 'Mw-h-trenner'));
                teile.push(karte(wenn, 'WENN'));
                if (kette.length) teile.push(el('span', 'Mw-h-pfeil', '↓'));
                let dann = 0;
                kette.forEach(k => teile.push(karte(k, k.typ === 'und' ? 'UND NUR WENN' : (dann++ ? 'UND DANN' : 'DANN'))));
            });
            if (lose.length) {
                teile.push(el('p', 'Mw-h-lose', 'Nicht verbunden'));
                lose.forEach(k => teile.push(karte(k, B.TYP_NAME[k.typ])));
            }
            const plus = knopf('Mw-h-plus', '+ Block hinzufügen');
            plus.dataset.mw = 'h-plus';
            teile.push(plus);
            q('h-liste').replaceChildren(...teile);
        },

        _handyBinden(s) {
            const { q, signal } = s;
            q('h-liste').addEventListener('click', event => {
                if (event.target.closest('[data-mw="h-plus"]')) { this.blockWahl(s); return; }
                const k = event.target.closest('.Mw-h-k');
                if (k) this.bearbeiten(s, k.dataset.id);
            }, { signal });
            q('h-name').addEventListener('click', () => this.projektMenue(s), { signal });
            q('h-testen').addEventListener('click', () => this.testUmschalten(s), { signal });
            q('h-speichern').addEventListener('click', () => this.speichernMenue(s), { signal });
        },

        /** Handy: „+ Block hinzufügen“ – WENN beginnt eine neue Regel, alles andere hängt an die letzte */
        blockWahl(s) {
            const { gruppen } = this._gruppen(s);
            const letzte = gruppen[gruppen.length - 1];
            const an = letzte ? ([...letzte.kette].reverse().find(k => k.typ === 'und') || letzte.wenn) : null;
            const eintraege = [];
            [['dann', 'DANN'], ['und', 'UND NUR WENN'], ['wenn', 'WENN']].forEach(([typ, kopf]) => {
                Object.entries(B.BLOECKE[typ]).forEach(([art, b]) => {
                    if (typ !== 'wenn' && !an) return;
                    eintraege.push({
                        titel: b.name,
                        text: typ === 'wenn' ? 'WENN – startet eine neue Regel' : `${kopf} – an ${zitat(B.titel(an))}`,
                        los: () => {
                            const neu = this.hinzufuegen(s, typ, art, { an: typ === 'wenn' ? null : an, verbinden: typ !== 'wenn' });
                            if (neu && Object.keys(b.felder).length) this.bearbeiten(s, neu.id);
                        }
                    });
                });
            });
            this.menue(s, 'Block hinzufügen', eintraege);
        },

        /** Handy (und Doppelklick am Desktop): alle Felder eines Blocks in einem Blatt */
        bearbeiten(s, id) {
            const k = s.p.knoten.find(x => x.id === id);
            if (!k) return;
            const b = B.block(k);
            const inhalt = el('div', 'Mw-blatt-felder');
            inhalt.append(el('p', `Mw-blatt-art ${KLASSE[k.typ]}`, B.TYP_NAME[k.typ]));
            Object.keys(b.felder).forEach(key => inhalt.append(this.feldEditor(s, k, key)));
            if (!Object.keys(b.felder).length) inhalt.append(el('p', 'Mw-menue-hinweis', `${b.name} – hier gibt es nichts einzustellen.`));
            const eintraege = [];
            if (k.typ === 'wenn') eintraege.push({ titel: this._ausloeserName(k), text: s.test ? 'Schickt das Ereignis an die laufende Test-Mod' : 'Zeigt, was passiert (mit „Testen“ läuft die echte Mod)', offenLassen: true, los: () => this.ausloesen(s, k.id) });
            eintraege.push({ titel: 'Block entfernen', text: 'Verbindungen zu diesem Block werden gelöst', gefahr: true, los: () => this.knotenWeg(s, k.id) });
            this.menue(s, B.titel(k), eintraege, '', inhalt);
        }
    };

    window.Modwerkstatt = Modwerkstatt;
})();
