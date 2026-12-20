/* Einstellungen → Tastenkürzel: alle Kürzel von AstrieOS mit Konflikt-Prüfung, Vorlagen pro System, Tasten-Rekorder.
 * Am Handy stattdessen die Tastenleiste der Konsole. Daten und Prüfung: System/Kuerzel.js. Aussehen: ui/Ui_css/Kuerzel.css. */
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
    const TABS = [['desktop', 'Desktop'], ['konsole', 'Konsole'], ['code', 'Astrie Code']];
    const ICON = {
        menue: 'M3 18v-2h18v2zm0-5v-2h18v2zm0-5V6h18v2z',
        leiste: 'M4 19q-.825 0-1.412-.587T2 17V7q0-.825.588-1.412T4 5h16q.825 0 1.413.588T22 7v10q0 .825-.587 1.413T20 19zm4-3h8v-2H8zm-3-3h2v-2H5zm3 0h2v-2H8zm3 0h2v-2h-2zm3 0h2v-2h-2zm3 0h2v-2h-2zM5 10h2V8H5zm3 0h2V8H8zm3 0h2V8h-2zm3 0h2V8h-2zm3 0h2V8h-2z',
        vibration: 'M0 15V9h2v6zm3 2V7h2v10zm19-2V9h2v6zm-3 2V7h2v10zM8 21q-.825 0-1.412-.587T6 19V5q0-.825.588-1.412T8 3h8q.825 0 1.413.588T18 5v14q0 .825-.587 1.413T16 21z'
    };

    const Seite = {
        tab: 'desktop',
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
            haupt.append(this._vorlagen(k), this._liste(k));
            seite.append(this._rekorder(k));
            box.append(haupt, seite);
            wurzel.replaceChildren(box);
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

        // ------------------------------------------------------------------ Alle Kürzel

        _zeilen(k) {
            return (K().APP_KUERZEL[this.tab] || []).map(([name, kombi]) => {
                const kf = K().konflikt(kombi, k);
                const test = k.getestet[kombi];
                let status = kf ? [kf.art === 'altgr' ? 'warn' : 'fehler', kf.text] : ['ok', T('frei')];
                if (test) status = test.ok ? ['ok', T('kommt an')] : ['fehler', T('kam nicht an')];
                return { name: T(name), kombi, status };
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
                const zeilen = this._zeilen(k).filter(z => !q || `${z.name} ${z.kombi}`.toLowerCase().includes(q));
                if (!zeilen.length) {
                    liste.replaceChildren(el('div', 'Kz-leer', T('Keine Kürzel gefunden')));
                    return;
                }
                liste.replaceChildren(...zeilen.map(z => {
                    const zeile = el('div', 'Kz-zeile');
                    const name = el('div', 'Kz-zeile-name');
                    name.append(el('span', '', z.name));
                    const tasten = el('div', 'Kz-zeile-tasten');
                    tasten.append(kombiTasten(z.kombi));
                    const status = el('div', 'Kz-zeile-status');
                    status.append(chip(z.status[0], z.status[1]));
                    const aktion = el('div', 'Kz-zeile-aktion');
                    const b = knopf('Kz-stift', '▶');
                    b.title = T('Testen: kommt das Kürzel an?');
                    b.setAttribute('aria-label', `${b.title} ${z.kombi}`);
                    b.disabled = z.kombi.includes('·');           // Doppel-Tippen kann der Rekorder nicht prüfen
                    b.addEventListener('click', () => this.testen(z.kombi));
                    aktion.append(b);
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
            karte.append(el('h3', '', T('Tasten-Rekorder')), el('p', 'Kz-unter', T('Kommt ein Kürzel nicht an, benutzt es dein System selbst.')));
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
            }
            eintraege.forEach(e => {
                const z = el('div', `Kz-protokoll-zeile${e.gut || e.art === 'ok' ? ' gut' : ''}${e.beispiel ? ' beispiel' : ''}`);
                z.append(kombiTasten(e.kombi), chip(e.art, e.text));
                z.append(el('span', 'Kz-protokoll-rechts', e.rechts || ''));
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

        // ------------------------------------------------------------------ Handy: Tastenleiste der Konsole

        _handySeite(k) {
            const box = el('div', 'Kz Kz-handy'), block = el('section', 'Kz-block'), liste = el('div', 'Kz-hliste');
            const zeile = (icon, text, unter, rechts, los) => {
                const z = knopf('Kz-hzeile'), ic = el('span', 'Kz-hicon'), t = el('span', 'Kz-htext');
                ic.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[icon]}"/></svg>`;
                t.append(el('span', '', text));
                if (unter) t.append(el('small', '', unter));
                z.append(ic, t, rechts);
                z.addEventListener('click', los);
                return z;
            };
            const schalter = (icon, text, unter, an, setzen) => {
                const s = el('span', `Kz-schalter${an ? ' an' : ''}`);
                s.append(el('i'));
                const z = zeile(icon, text, unter, s, () => { setzen(!an); this.zeichnen(); });
                z.setAttribute('role', 'switch');
                z.setAttribute('aria-checked', String(an));
                return z;
            };
            const vibration = window.Nutzerspeicher?.getSetting?.('vibration', true) !== false;
            liste.append(
                schalter('menue', T('Menü-Knopf zeigen'), T('ganz links in der Leiste'), k.menueKnopf, an => K().speichern({ menueKnopf: an })),
                zeile('leiste', T('Leiste anpassen'), k.konsoleLeiste, el('span', 'Kz-pfeil', '›'), () => this.leisteAnpassen(k)),
                schalter('vibration', T('Vibrieren beim Tippen'), '', vibration, an => window.Nutzerspeicher?.setSetting?.('vibration', an))
            );
            block.append(el('h3', 'Kz-titel', T('Tastenleiste der Konsole')), liste);
            box.append(block);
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
    window.KuerzelSeite = Seite;
})();
