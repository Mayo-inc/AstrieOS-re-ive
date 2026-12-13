/* Einstellungen → Tastenkürzel (Mockup „Einstellungen · Tastenkürzel“, Dezember 2026).
 * Zenit-Taste mit „Neu aufnehmen“ und Zeitfenster, Vorlagen pro System, wie Kürzel funktionieren sollen,
 * alle Kürzel mit Konflikt-Prüfung (Zenit, Konsole, Astrie Code, osu! & Musik, Mods), Tasten-Rekorder,
 * Vorschau „Nach der Zenit-Taste“, Handy & TV. Daten und Prüfung: Kuerzel.js. */
(() => {
    'use strict';

    const T = (text, ...werte) => window.Sprache?.t?.(text, ...werte) ?? werte.reduce((t, w, i) => t.replaceAll(`{${i + 1}}`, w), text);
    const K = () => window.Kuerzel;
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
    const kbd = (text, klasse = '') => el('kbd', `Kz-kbd${klasse ? ` ${klasse}` : ''}`, text);
    const kombiTasten = kombi => {
        const box = el('span', 'Kz-kombi');
        const doppel = kombi.includes('·');
        kombi.split(doppel ? '·' : '+').forEach((teil, i) => {
            if (i) box.append(el('em', '', doppel ? '·' : '+'));
            box.append(kbd(teil === 'Leertaste' ? T('Leer') : T(teil)));
        });
        return box;
    };
    const chip = (art, text) => el('span', `Kz-chip ${art}`, `${art === 'ok' ? '✓' : art === 'fehler' ? '✕' : '⚠'} ${text}`);
    const ZEITFENSTER = [200, 300, 400, 500];
    const TABS = [['zenit', 'Zenit'], ['konsole', 'Konsole'], ['code', 'Astrie Code'], ['musik', 'osu! & Musik'], ['mods', 'Mods']];

    const Seite = {
        tab: 'zenit',
        suche: '',
        protokoll: [],   // Rekorder-Ergebnisse dieser Sitzung: { kombi, art, text, rechts, nehmen }
        laeuft: null,    // AbortController einer laufenden Aufnahme

        wurzel() {
            return document.querySelector('.Kz-wurzel');
        },

        zeichnen() {
            const wurzel = this.wurzel();
            if (!wurzel || !K()) return;
            const k = K().laden();
            if (window.Touch?.aktiv) { wurzel.replaceChildren(this._handySeite(k)); return; }
            const box = el('div', 'Kz');
            const haupt = el('div', 'Kz-haupt');
            const seite = el('div', 'Kz-seite');
            haupt.append(this._held(k), this._vorlagen(k), this._modus(k), this._liste(k));
            seite.append(this._rekorder(k), this._vorschau(k), this._handyTv(k));
            box.append(haupt, seite);
            wurzel.replaceChildren(box);
        },

        // ------------------------------------------------------------------ Zenit-Taste

        _held(k) {
            const name = K().name(k.taste);
            const held = el('section', 'Kz-held');
            const tasten = el('div', 'Kz-held-tasten');
            tasten.append(kbd(name, 'gross'), el('span', '', '·'), kbd(name, 'gross'));
            const text = el('div', 'Kz-held-text');
            text.append(el('b', '', T('Zenit-Taste: zweimal {1} tippen', name)));
            const p = el('p');
            p.append(T('Danach reicht eine einzelne Taste, z. B. '), kbd('Enter'), T(' für die Konsole. Kein Konflikt mit deinem System, weil nichts gedrückt gehalten wird.'));
            text.append(p);
            const chips = el('div', 'Kz-chips');
            if (k.zenitGetestet) {
                const zeit = new Date(k.zenitGetestet).toLocaleTimeString(window.Sprache?.locale || 'de-DE', { hour: '2-digit', minute: '2-digit' });
                chips.append(chip('ok', T('kommt an · getestet {1}', zeit)));
            } else {
                chips.append(chip('warn', T('noch nicht getestet')));
            }
            chips.append(chip('ok', T('kein AltGr-Konflikt')));
            text.append(chips);
            const rechts = el('div', 'Kz-held-knoepfe');
            const neu = knopf('Kz-knopf voll', `● ${T('Neu aufnehmen')}`);
            neu.addEventListener('click', () => this.zenitAufnehmen());
            const fenster = knopf('Kz-knopf rand', T('Zeitfenster: {1} ms', k.fenster));
            fenster.title = T('So schnell müssen die zwei Tipper aufeinander folgen');
            fenster.addEventListener('click', () => {
                const i = ZEITFENSTER.indexOf(k.fenster);
                K().speichern({ fenster: ZEITFENSTER[(i + 1) % ZEITFENSTER.length] });
                this.zeichnen();
            });
            rechts.append(neu, fenster);
            held.append(tasten, text, rechts);
            return held;
        },

        // ------------------------------------------------------------------ Vorlagen

        _vorlagen(k) {
            const box = el('section', 'Kz-block');
            box.append(el('h3', 'Kz-titel', T('Mein System · Vorlagen (mehrere möglich)')));
            const reihe = el('div', 'Kz-vorlagen');
            K().VORLAGEN.forEach(v => {
                const an = k.vorlagen.includes(v.id);
                const b = knopf(`Kz-vorlage${an ? ' an' : ''}`);
                b.setAttribute('aria-pressed', String(an));
                b.append(el('span', '', `${an ? '✓ ' : ''}${v.name}`));
                if (an) b.append(el('small', '', T('{1} belegt', K().anzahlBelegt(v))));
                b.addEventListener('click', () => {
                    const neu = an ? k.vorlagen.filter(x => x !== v.id) : [...k.vorlagen, v.id];
                    K().speichern({ vorlagen: neu });
                    this.zeichnen();
                });
                reihe.append(b);
            });
            const eigen = knopf('Kz-vorlage rand', k.eigene?.length ? `✓ ${T('Eigene Liste')} · ${k.eigene.length}` : `+ ${T('eigene Liste importieren')}`);
            eigen.addEventListener('click', () => this.eigeneListe(k));
            box.append(reihe, eigen);
            return box;
        },

        async eigeneListe(k) {
            const vorher = (k.eigene || []).join(', ');
            const hinweis = T('Kürzel, die dein System nimmt, mit Komma getrennt – z. B. Super+Enter, Alt+Q, F12');
            const text = window.Popup?.prompt
                ? await window.Popup.prompt(hinweis, { title: T('Eigene Liste'), value: vorher })
                : window.prompt(hinweis, vorher);
            if (text == null) return;
            const liste = String(text).split(/[,\n;]/).map(x => x.trim()).filter(Boolean)
                .map(x => x.replace(/\b(ctrl|control)\b/gi, 'Strg').replace(/\b(shift)\b/gi, 'Umschalt').replace(/\b(meta|win|cmd|mod4)\b/gi, 'Super').replace(/\s*\+\s*/g, '+'))
                .map(x => x.split('+').map(t => (t.length === 1 ? t.toUpperCase() : t)).join('+'));
            K().speichern({ eigene: liste.slice(0, 200) });
            this.zeichnen();
        },

        // ------------------------------------------------------------------ Modus

        _modus(k) {
            const box = el('section', 'Kz-block');
            box.append(el('h3', 'Kz-titel', T('Wie sollen Kürzel funktionieren?')));
            const reihe = el('div', 'Kz-modi');
            const superWeg = k.vorlagen.map(id => K().VORLAGEN.find(v => v.id === id)).find(v => v?.muster.some(m => m.startsWith('Super+')));
            const name = K().name(k.taste);
            const karten = [
                ['zenit', T('Zenit-Taste (empfohlen)'), () => {
                    const p = el('p');
                    p.append(T('Erst '), kbd(name), kbd(name), T(', dann eine Taste. Klappt auf jedem System.'));
                    return p;
                }],
                ['super', T('Direkt mit Super'), () => {
                    const p = el('p');
                    p.append(T('Wie Hyprland: '), kbd('Super'), T('+Taste. Nur im Vollbild mit Tastatur-Sperre (Chromium).'));
                    return p;
                }, superWeg ? T('bei dir: {1} fängt ab', superWeg.name) : null],
                ['beides', T('Beides'), () => el('p', '', T('Zenit-Taste immer, Super zusätzlich, sobald es ankommt (z. B. ohne Fenster-Manager im Kiosk).'))]
            ];
            karten.forEach(([id, titel, text, warnung]) => {
                const b = knopf(`Kz-modus${k.modus === id ? ' an' : ''}`);
                b.setAttribute('role', 'radio');
                b.setAttribute('aria-checked', String(k.modus === id));
                const kopf = el('span', 'Kz-modus-kopf');
                kopf.append(el('b', '', titel), el('i', 'Kz-radio'));
                b.append(kopf, text());
                if (warnung) b.append(chip('warn', warnung));
                b.addEventListener('click', () => { K().speichern({ modus: id }); this.zeichnen(); });
                reihe.append(b);
            });
            box.append(reihe);
            return box;
        },

        // ------------------------------------------------------------------ Alle Kürzel

        _zeilen(k) {
            if (this.tab === 'zenit') {
                const doppelt = {};
                K().AKTIONEN.forEach(a => {
                    const t = K().tasteVon(a.id, k);
                    if (t) (doppelt[t] ||= []).push(a);
                });
                return K().AKTIONEN.map(a => {
                    const t = K().tasteVon(a.id, k);
                    const tasten = a.fest ? a.tasten : [K().name(t)];
                    const andere = t && doppelt[t].length > 1 ? doppelt[t].find(x => x !== a) : null;
                    let status = andere ? ['warn', T('auch bei „{1}“', T(andere.name))] : ['ok', T('frei')];
                    if (!andere && t && k.modus !== 'zenit') {
                        const kf = K().konflikt(`Super+${K().name(t).replace('Leer', 'Leertaste')}`, k);
                        if (kf) status = ['warn', T('mit Super: {1}', kf.text)];
                    }
                    return { name: T(a.lang || a.name), info: a.info ? T(a.info) : '', zenit: true, tasten, status, aendern: a.fest ? null : a.id };
                });
            }
            if (this.tab === 'mods') {
                return (window.Zenit?.eintraege || []).map(e => ({ name: e.name, info: e.id, zenit: true, tasten: [K().name(e.taste)], status: ['ok', T('frei')] }));
            }
            return (K().APP_KUERZEL[this.tab] || []).map(([name, kombi]) => {
                const kf = K().konflikt(kombi, k);
                const test = k.getestet[kombi];
                let status = kf ? [kf.art === 'altgr' ? 'warn' : 'fehler', kf.text] : ['ok', T('frei')];
                if (test) status = test.ok ? ['ok', T('kommt an')] : ['fehler', T('kam nicht an')];
                return { name: T(name), kombi, status, testen: kombi };
            });
        },

        _liste(k) {
            const box = el('section', 'Kz-block');
            box.append(el('h3', 'Kz-titel', T('Alle Kürzel')));
            const kopf = el('div', 'Kz-liste-kopf');
            const tabs = el('div', 'Kz-tabs');
            tabs.setAttribute('role', 'tablist');
            TABS.forEach(([id, name]) => {
                const b = knopf(`Kz-tab${this.tab === id ? ' an' : ''}`, T(name));
                b.setAttribute('role', 'tab');
                b.setAttribute('aria-selected', String(this.tab === id));
                b.addEventListener('click', () => { this.tab = id; this.zeichnen(); });
                tabs.append(b);
            });
            const suche = el('input', 'Kz-suche');
            suche.type = 'search';
            suche.placeholder = `⌕ ${T('Kürzel suchen …')}`;
            suche.value = this.suche;
            kopf.append(tabs, suche);
            const liste = el('div', 'Kz-liste');
            const fuellen = () => {
                const q = this.suche.trim().toLowerCase();
                const zeilen = this._zeilen(k).filter(z => !q || `${z.name} ${z.info || ''} ${z.kombi || ''} ${(z.tasten || []).join(' ')}`.toLowerCase().includes(q));
                if (!zeilen.length) {
                    liste.replaceChildren(el('div', 'Kz-leer', this.tab === 'mods' && !q
                        ? T('Noch keine Mod hat eigene Einträge nach der Zenit-Taste.')
                        : T('Keine Kürzel gefunden')));
                    return;
                }
                liste.replaceChildren(...zeilen.map(z => {
                    const zeile = el('div', 'Kz-zeile');
                    const name = el('div', 'Kz-zeile-name');
                    name.append(el('span', '', z.name));
                    if (z.info) name.append(el('small', '', z.info));
                    const tasten = el('div', 'Kz-zeile-tasten');
                    if (z.zenit) {
                        tasten.append(el('span', 'Kz-zenit-chip', '⁂ Zenit'));
                        z.tasten.forEach(t => tasten.append(t === '…' ? el('em', '', '…') : kbd(t)));
                    } else {
                        tasten.append(kombiTasten(z.kombi));
                    }
                    const status = el('div', 'Kz-zeile-status');
                    status.append(chip(z.status[0], z.status[1]));
                    const aktion = el('div', 'Kz-zeile-aktion');
                    if (z.aendern) {
                        const b = knopf('Kz-stift', '✎');
                        b.title = T('Andere Taste wählen');
                        b.addEventListener('click', () => this.folgetasteAufnehmen(z.aendern));
                        aktion.append(b);
                    } else if (z.testen) {
                        const b = knopf('Kz-stift', '▶');
                        b.title = T('Testen: kommt das Kürzel an?');
                        b.addEventListener('click', () => this.testen(z.testen));
                        aktion.append(b);
                    }
                    zeile.append(name, tasten, status, aktion);
                    return zeile;
                }));
            };
            suche.addEventListener('input', () => { this.suche = suche.value; fuellen(); });
            fuellen();
            box.append(kopf, liste);
            return box;
        },

        // ------------------------------------------------------------------ Tasten-Rekorder

        _rekorder(k) {
            const karte = el('section', 'Kz-karte');
            karte.append(el('h3', '', T('Tasten-Rekorder')), el('p', 'Kz-unter', T('Kommt beim ersten Start von Zenit und bei „Neu aufnehmen“')));
            const zone = el('div', `Kz-zone${this.laeuft ? ' nimmt' : ''}`);
            this.zone = zone;
            zone.append(el('i', 'Kz-punkt'));
            this.zoneTitel = el('b', '', this.laeuft ? this._zoneText?.titel || '' : T('Bereit'));
            this.zoneText = el('span', '', this.laeuft ? this._zoneText?.text || '' : T('Teste, ob ein Kürzel bei AstrieOS ankommt oder vorher von deinem System genommen wird.'));
            zone.append(this.zoneTitel, this.zoneText);
            if (!this.laeuft) {
                const frei = knopf('Kz-knopf rand klein', T('Freies Kürzel testen'));
                frei.addEventListener('click', () => this.testen(null));
                zone.append(frei);
            }
            karte.append(zone);
            const liste = el('div', 'Kz-protokoll');
            const eintraege = [...this.protokoll];
            if (!eintraege.length) {
                // Beispiele aus den Vorlagen: was sehr wahrscheinlich nicht ankommt
                if (k.vorlagen.length) eintraege.push({ kombi: 'Super+Enter', art: 'fehler', text: T('kam nicht an'), rechts: T('vom System belegt'), beispiel: true });
                if (K().deutsch()) eintraege.push({ kombi: 'Strg+Alt+Q', art: 'warn', text: T('ergibt „{1}“', '@'), rechts: T('AltGr, Deutsch'), beispiel: true });
                eintraege.push({ kombi: `${K().name(k.taste)}·${K().name(k.taste)}`, art: k.zenitGetestet ? 'ok' : 'warn', text: k.zenitGetestet ? T('kommt an') : T('noch nicht getestet'), rechts: T('Zenit-Taste'), gut: true });
            }
            eintraege.forEach(e => {
                const z = el('div', `Kz-protokoll-zeile${e.gut || e.art === 'ok' ? ' gut' : ''}${e.beispiel ? ' beispiel' : ''}`);
                z.append(kombiTasten(e.kombi), chip(e.art, e.text));
                if (e.nehmen) {
                    const b = knopf('Kz-protokoll-rechts link', T('als Zenit-Taste nehmen'));
                    b.addEventListener('click', () => { K().speichern({ taste: e.nehmen, zenitGetestet: Date.now() }); this.zeichnen(); });
                    z.append(b);
                } else {
                    z.append(el('span', 'Kz-protokoll-rechts', e.rechts || ''));
                }
                liste.append(z);
            });
            karte.append(liste);
            return karte;
        },

        /** Rekorder zeigt „nimmt auf“ (this.laeuft ist schon gesetzt) */
        _zoneSetzen(titel, text) {
            this._zoneText = { titel, text };
            this.zeichnen();
        },

        _protokoll(eintrag) {
            this.protokoll = [eintrag, ...this.protokoll.filter(e => e.kombi !== eintrag.kombi)].slice(0, 5);
        },

        _abbrechen() {
            this.laeuft?.abort();
            this.laeuft = new AbortController();
            return this.laeuft.signal;
        },

        async zenitAufnehmen() {
            const signal = this._abbrechen();
            this._zoneSetzen(T('Tippe deine Zenit-Taste zweimal …'), T('Strg, Umschalt oder Alt – kurz zweimal hintereinander. Esc bricht ab.'));
            const k = K().laden();
            const r = await K().doppelAufnehmen({ fenster: Math.max(k.fenster, 400), signal });
            if (this.laeuft?.signal !== signal) return; // inzwischen eine neue Aufnahme
            this.laeuft = null;
            if (r.ok) {
                const name = K().name(r.taste);
                K().speichern({ taste: r.taste, zenitGetestet: Date.now() });
                this._protokoll({ kombi: `${name}·${name}`, art: 'ok', text: T('kommt an'), rechts: T('ist jetzt die Zenit-Taste'), gut: true });
            } else if (r.nichts) {
                this._protokoll({ kombi: `${K().name(k.taste)}·${K().name(k.taste)}`, art: 'warn', text: T('nichts erkannt'), rechts: T('nochmal versuchen') });
            }
            this.zeichnen();
        },

        async folgetasteAufnehmen(id) {
            const signal = this._abbrechen();
            const a = K().AKTIONEN.find(x => x.id === id);
            this._zoneSetzen(T('Neue Taste für „{1}“ …', T(a.name)), T('Eine einzelne Taste ohne Strg/Alt. Esc bricht ab.'));
            const r = await new Promise(fertig => {
                const taste = event => {
                    if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
                    event.preventDefault();
                    event.stopPropagation();
                    zu(event.key === 'Escape' ? null : (event.key.length === 1 ? event.key.toLowerCase() : event.key));
                };
                const zu = wert => { document.removeEventListener('keydown', taste, true); K().nimmt = false; fertig(wert); };
                K().nimmt = true;
                document.addEventListener('keydown', taste, true);
                signal.addEventListener('abort', () => zu(null), { once: true });
            });
            if (this.laeuft?.signal !== signal) return; // inzwischen eine neue Aufnahme
            this.laeuft = null;
            if (r && !/^\d$/.test(r) && !['h', 'j', 'k', 'l'].includes(r)) {
                const k = K().laden();
                K().speichern({ belegung: { ...k.belegung, [id]: r } });
            } else if (r) {
                window.Benachrichtigungen?.zeigen?.({ titel: T('Taste ist schon fest vergeben'), text: T('H, J, K, L und die Ziffern gehören Fokus und Arbeitsflächen.'), typ: 'warnung', quelle: 'Zenit' });
            }
            this.zeichnen();
        },

        /** kombi = erwartetes Kürzel, null = frei aufnehmen */
        async testen(kombi) {
            const signal = this._abbrechen();
            this._zoneSetzen(kombi ? T('Drück jetzt {1} …', kombi) : T('Drück jetzt dein Kürzel …'),
                T('Kommt in 3 Sekunden nichts an, benutzt dein System die Taste selbst.'));
            const r = await K().aufnehmen({ erwartet: kombi, signal });
            if (this.laeuft?.signal !== signal) return; // inzwischen eine neue Aufnahme
            this.laeuft = null;
            if (r.abbruch) return this.zeichnen();
            const k = K().laden();
            const ziel = r.kombi || kombi;
            if (r.nichts && !kombi) {
                this._protokoll({ kombi: '?', art: 'fehler', text: T('kam nicht an'), rechts: T('vom System belegt') });
            } else if (r.ok) {
                const kf = K().konflikt(ziel, k);
                if (kf?.art === 'altgr') this._protokoll({ kombi: ziel, art: 'warn', text: kf.text, rechts: T('AltGr, Deutsch') });
                else this._protokoll({ kombi: ziel, art: 'ok', text: T('kommt an'), rechts: '' });
                if (kombi) K().speichern({ getestet: { ...k.getestet, [kombi]: { ok: true, zeit: Date.now() } } });
            } else {
                this._protokoll({ kombi: kombi || ziel, art: 'fehler', text: T('kam nicht an'), rechts: r.kombi && kombi && !r.nichts ? T('angekommen: {1}', r.kombi) : T('vom System belegt') });
                if (kombi) K().speichern({ getestet: { ...k.getestet, [kombi]: { ok: false, zeit: Date.now() } } });
            }
            this.zeichnen();
        },

        // ------------------------------------------------------------------ Vorschau & Handy/TV

        _vorschau(k) {
            const karte = el('section', 'Kz-karte');
            karte.append(el('h3', '', T('Nach der Zenit-Taste')), el('p', 'Kz-unter', T('Die Leiste oben zeigt, was jetzt geht · Esc bricht ab')));
            const leiste = el('div', 'Kz-mini-leiste');
            const uhr = new Date().toLocaleTimeString(window.Sprache?.locale || 'de-DE', { hour: '2-digit', minute: '2-digit' });
            leiste.append(el('span', 'Kz-mini-pill an', `⟁ Zenit · ${T('wartet …')}`), el('span', 'Kz-mini-pill', '1 2 3'), el('span', 'Kz-mini-fueller'), el('span', 'Kz-mini-pill', uhr));
            const box = el('div', 'Kz-mini-box');
            const kopf = el('div', 'Kz-mini-kopf');
            kopf.append(el('span', '', 'Zenit ⁂'), el('span', '', T('noch {1} s', '2,6')));
            const raster = el('div', 'Kz-mini-raster');
            const zeile = (tasten, text) => {
                const z = el('div', 'Kz-mini-zeile');
                const t = el('span', 'Kz-mini-tasten');
                tasten.forEach(x => t.append(kbd(x, 'klein')));
                z.append(t, el('span', '', T(text)));
                return z;
            };
            const n = id => K().name(K().tasteVon(id, k));
            raster.append(
                zeile([n('konsole')], 'Konsole'), zeile([n('quake')], 'Quake-Konsole'),
                zeile(['H', 'L'], 'Fokus ← →'), zeile(['1–9'], 'Arbeitsfläche'),
                zeile([n('schliessen')], 'Kachel schließen'), zeile([n('vollbild')], 'Vollbild'),
                zeile([n('run')], 'Run Anything'), zeile([n('alle')], 'alle Kürzel')
            );
            box.append(kopf, raster);
            karte.append(leiste, box);
            return karte;
        },

        _handyTv(k) {
            const karte = el('section', 'Kz-karte');
            karte.append(el('h3', '', T('Handy & TV')), el('p', 'Kz-unter', T('Keine Kürzel nötig, aber auch hier einstellbar')));
            const reihe = el('div', 'Kz-geraete');
            const handy = el('div', 'Kz-geraet');
            handy.append(el('b', '', T('Handy')), el('p', '', T('Zenit-Knopf in der Leiste und in der Konsole, Gesten mit 2 und 3 Fingern · Bluetooth-Tastatur: wie am Desktop')));
            const tv = el('div', 'Kz-geraet');
            tv.append(el('b', '', T('TV: Zenit-Rad öffnen mit')));
            const wahl = el('div', 'Kz-tv-wahl');
            wahl.setAttribute('role', 'radiogroup');
            [['y', T('{1} am Controller', window.Controller?.symbol?.('Y') || 'Y')], ['ok', T('OK lange drücken')], ['tastatur', T('nur Tastatur')]].forEach(([id, text]) => {
                const b = knopf(`Kz-tv-knopf${k.tvTaste === id ? ' an' : ''}`, text);
                b.setAttribute('role', 'radio');
                b.setAttribute('aria-checked', String(k.tvTaste === id));
                b.addEventListener('click', () => { K().speichern({ tvTaste: id }); this.zeichnen(); });
                wahl.append(b);
            });
            tv.append(wahl);
            reihe.append(handy, tv);
            karte.append(reihe);
            return karte;
        },

        // ------------------------------------------------------------------ Handy (Mockup „Zenit am Handy“, links)

        _handySeite(k) {
            const box = el('div', 'Kz Kz-handy');
            const icon = name => window.ZenitIcon?.(name) || el('i');
            // Zenit-Taste
            const held = el('section', 'Kz-held Kz-held-handy');
            const titel = el('b', 'Kz-held-titel');
            titel.append(icon('zenit'), el('span', '', T('Zenit-Taste')));
            const p = el('p');
            const name = K().name(k.taste);
            p.append(T('Am Handy ein Knopf in der Tastenleiste der Konsole. Mit Bluetooth-Tastatur: '), kbd(name), el('span', '', ' · '), kbd(name));
            const chips = el('div', 'Kz-chips');
            const tastatur = Date.now() - (k.handyTastatur || 0) < 7 * 86400000;
            chips.append(tastatur ? chip('ok', T('Tastatur erkannt')) : chip('warn', T('keine Tastatur erkannt')),
                k.zenitGetestet ? chip('ok', T('kommt an')) : chip('warn', T('noch nicht getestet')));
            held.append(titel, p, chips);
            if (window.Nutzerspeicher?.getSetting?.('desktopManager', 're-ive') !== 'zenit') {
                const an = knopf('Kz-knopf voll klein', T('Zenit als Desktop wählen'));
                an.addEventListener('click', () => {
                    window.Nutzerspeicher?.setSetting?.('desktopManager', 'zenit');
                    window.dispatchEvent(new CustomEvent('astrie-desktop-manager', { detail: { modus: 'zenit' } }));
                    this.zeichnen();
                });
                held.append(an);
            }
            const schalter = (wert, setzen) => {
                const s = el('span', `Kz-schalter${wert ? ' an' : ''}`);
                s.append(el('i'));
                return s;
            };
            const liste = (titelText, zeilen) => {
                const block = el('section', 'Kz-block');
                block.append(el('h3', 'Kz-titel', titelText));
                const l = el('div', 'Kz-hliste');
                zeilen.forEach(z => l.append(z));
                block.append(l);
                return block;
            };
            const zeile = (iconName, text, unter, rechts, los) => {
                const z = knopf('Kz-hzeile');
                const ic = el('span', 'Kz-hicon');
                ic.append(icon(iconName));
                const t = el('span', 'Kz-htext');
                t.append(el('span', '', text));
                if (unter) t.append(el('small', '', unter));
                z.append(ic, t, rechts);
                z.addEventListener('click', los);
                return z;
            };
            const geste = (id, iconName, text, unter) => {
                const an = k.handy[id] !== false;
                const z = zeile(iconName, T(text), T(unter), schalter(an), () => { K().speichern({ handy: { ...k.handy, [id]: !an } }); this.zeichnen(); });
                z.setAttribute('role', 'switch');
                z.setAttribute('aria-checked', String(an));
                return z;
            };
            const vibration = window.Nutzerspeicher?.getSetting?.('vibration', true) !== false;
            const vib = zeile('vibration', T('Vibrieren beim Tippen'), '', schalter(vibration), () => {
                window.Nutzerspeicher?.setSetting?.('vibration', !vibration);
                this.zeichnen();
            });
            vib.setAttribute('role', 'switch');
            vib.setAttribute('aria-checked', String(vibration));
            const anpassen = zeile('kuerzel', T('Leiste anpassen'), k.konsoleLeiste, el('span', 'Kz-pfeil', '›'), () => this.leisteAnpassen(k));
            box.append(held,
                liste(T('Gesten'), [
                    geste('wischen', 'wischen', '3 Finger wischen', 'nächste / vorige Kachel'),
                    geste('quake', 'runter', '3 Finger nach unten', 'Quake-Konsole'),
                    geste('zusammen', 'zusammen', '2 Finger zusammenziehen', 'Kachel-Übersicht'),
                    geste('lang', 'halten', 'Leiste lang drücken', 'Zenit-Menü')
                ]),
                liste(T('Tastenleiste'), [geste('knopf', 'zenit', 'Zenit-Knopf zeigen', 'ganz links in der Leiste'), anpassen, vib]));
            return box;
        },

        async leisteAnpassen(k) {
            const hinweis = T('Tasten mit Leerzeichen getrennt – z. B. Esc Tab Strg ↑ ↓ | ~');
            const text = window.Popup?.prompt
                ? await window.Popup.prompt(hinweis, { title: T('Leiste anpassen'), value: k.konsoleLeiste })
                : window.prompt(hinweis, k.konsoleLeiste);
            if (text == null) return;
            K().speichern({ konsoleLeiste: String(text).trim() || K().KONSOLE_LEISTE });
            this.zeichnen();
        }
    };

    const zeigen = () => { if (Seite.wurzel()) Seite.zeichnen(); };
    document.addEventListener('settings-template-ready', () => window.setTimeout(zeigen, 30));
    document.addEventListener('astrie-einstellungen-seite', event => { if (event.detail?.id === 'kuerzel') zeigen(); else Seite.laeuft?.abort(); });
    window.addEventListener('astrie-account-changed', zeigen);
    if (document.readyState !== 'loading') window.setTimeout(zeigen, 0);
    window.ZenitSeite = Seite;
})();
