/* AstrieOS – Wallhaven: suchen, ansehen, in die eigene Sammlung holen (ui/Wallhaven.html).
 *
 * Wallhaven schickt keine CORS-Freigabe. Darum gehen Suche und Bilder über die eigene Domain: /__wallhaven/suche, /info/<Nummer>
 * und /bild/<Ordner>/<Datei> (netlify.toml und astrie_server.py). Nur die kleinen Vorschaubilder kommen direkt von Wallhaven.
 * Das gewählte Bild wird im Browser gespeichert und gilt als fremd (nurLokal). Beim Teilen geht nur seine Adresse mit.
 * Wallhaven erlaubt 45 Anfragen in der Minute, auf Netlify teilen sich das womöglich alle. Darum merken wir Antworten.
 * Alles von Wallhaven ist fremde Eingabe: nur textContent, Adressen werden geprüft. */
(() => {
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const el = (tag, klasse, text) => { const n = document.createElement(tag); if (klasse) n.className = klasse; if (text != null) n.textContent = text; return n; };
    const knopf = (klasse, text, fn) => { const k = el('button', klasse, text); k.type = 'button'; k.addEventListener('click', fn); return k; };
    const ns = () => window.Nutzerspeicher;
    const SCHLUESSEL = 'astrieos_wallhaven_schluessel';      // eigener Eintrag: So kommt er in keine Sicherung
    const MAX = 80e6;
    const KATEGORIEN = ['Allgemein', 'Anime', 'Menschen'];
    const FARBEN = [['Lila', '663399'], ['Pink', 'ea4c88'], ['Rot', 'cc0000'], ['Orange', 'ff9900'], ['Gelb', 'ffcc33'], ['Grün', '669900'], ['Blau', '0066cc'], ['Schwarz', '000000'], ['Weiß', 'ffffff']];
    const FORMATE = { '16x9': 16 / 9, '16x10': 1.6, '21x9': 21 / 9, '32x9': 32 / 9, '4x3': 4 / 3, '3x2': 1.5, '5x4': 1.25 };
    const mb = b => b >= 1e5 ? `${(b / 1e6).toLocaleString(document.documentElement.lang || 'de', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1000))} KB`;

    /** Nur Adressen von Wallhaven, nur Bilder → { id, klein, pfad, … } oder null */
    function pruefen(w) {
        const id = String(w?.id || ''), bild = String(w?.path || '').match(/^https:\/\/w\.wallhaven\.cc\/full\/([a-z0-9]{2})\/(wallhaven-[a-z0-9]{4,10}\.(?:jpg|png))$/);
        const klein = [w?.thumbs?.large, w?.thumbs?.original, w?.thumbs?.small].find(u => /^https:\/\/th\.wallhaven\.cc\/[\w/.-]+$/.test(u || ''));
        if (!/^[a-z0-9]{4,10}$/.test(id) || !bild || !klein) return null;
        return { id, klein, bild: bild[0], pfad: `/__wallhaven/bild/${bild[1]}/${bild[2]}`, b: Number(w.dimension_x) || 0, h: Number(w.dimension_y) || 0, groesse: Number(w.file_size) || 0,
            format: bild[2].endsWith('png') ? 'PNG' : 'JPG', kategorie: { general: 'Allgemein', anime: 'Anime', people: 'Menschen' }[w.category] || '', favoriten: Number(w.favorites) || 0 };
    }

    const antworten = new Map();
    async function fragen(pfad) {
        const schluessel = lesen();
        const da = antworten.get(pfad);
        if (da && Date.now() - da.zeit < 300000) return da.daten;
        let a;
        try { a = await fetch(pfad, { credentials: 'omit', headers: schluessel ? { 'X-API-Key': schluessel } : {} }); } catch { throw new Error(T('Keine Verbindung. Bist du online?')); }
        if (a.status === 429) throw new Error(T('Wallhaven macht kurz Pause, weil gerade viel gesucht wird. Probier es in einer Minute nochmal.'));
        if (a.status === 401) throw new Error(T('Wallhaven kennt deinen Schlüssel nicht. Schau unten noch einmal nach.'));
        const daten = a.ok && /json/.test(a.headers.get('content-type') || '') ? await a.json().catch(() => null) : null;
        if (!daten) throw new Error(T('Wallhaven ist gerade nicht erreichbar.'));
        if (antworten.size > 60) antworten.clear();
        antworten.set(pfad, { zeit: Date.now(), daten });
        return daten;
    }
    const lesen = () => { try { return localStorage.getItem(SCHLUESSEL) || ''; } catch { return ''; } };

    function formatHier() {
        const v = screen.width / screen.height || 16 / 9;
        if (v < 1) return 'portrait';           // Handys sind verschieden lang, genaue Formate gäben kaum Treffer
        return Object.entries(FORMATE).sort((a, b) => Math.abs(Math.log(a[1] / v)) - Math.abs(Math.log(b[1] / v)))[0][0];
    }
    const merkenLesen = () => ns()?.getSetting?.('hintergrundWallhaven', null) || {};
    const STANDARD = { format: 'hier', mindestens: '', ordnung: 'relevance', zeitraum: '3M' };
    const inSammlung = id => ns().ladeWallpaperListe().find(w => w.quelle?.id === id || String(w.url).includes(`wallhaven-${id}.`));

    const Wallhaven = {
        mount(root, signal) {
            const w = root.querySelector('.Wh') || root, t = name => w.querySelector(`[data-wh="${name}"]`), an = (e, art, fn) => e.addEventListener(art, fn, { signal });
            const s = this.s = { w, t, signal, seite: 1, letzte: 1, saat: '', treffer: [], wahl: null, lauf: 0, laedt: null, kat: [true, true, false], farbe: '' }, merk = merkenLesen();
            if (Array.isArray(merk.kat) && merk.kat.length === 3 && merk.kat.some(Boolean)) s.kat = merk.kat.map(Boolean);
            if (FARBEN.some(f => f[1] === merk.farbe)) s.farbe = merk.farbe;
            signal?.addEventListener('abort', () => { s.lauf++; s.laedt?.abbruch.abort(); if (this.s === s) this.s = null; }, { once: true });

            t('kategorien').append(...KATEGORIEN.map((name, i) => {
                const k = knopf('Hg-pille', T(name), () => { const neu = s.kat.map((x, j) => j === i ? !x : x); if (!neu.some(Boolean)) return; s.kat = neu; k.setAttribute('aria-pressed', String(neu[i])); this.suchen(); });
                k.setAttribute('aria-pressed', String(s.kat[i]));
                return k;
            }));
            t('farben').append(...FARBEN.map(([name, hex]) => {
                const k = knopf('Wh-farbe', '', () => { s.farbe = s.farbe === hex ? '' : hex; t('farben').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === k && s.farbe === hex))); this.suchen(); });
                k.setAttribute('aria-label', T(name));
                k.title = T(name);
                k.setAttribute('aria-pressed', String(s.farbe === hex));
                const punkt = el('span'); punkt.style.background = `#${hex}`; k.append(punkt);
                return k;
            }));
            an(t('form'), 'submit', e => { e.preventDefault(); this.suchen(); });
            for (const n of Object.keys(STANDARD)) if ([...t(n).options].some(o => o.value === merk[n])) t(n).value = merk[n]; else t(n).value = STANDARD[n];
            [...Object.keys(STANDARD), 'stufe'].forEach(n => an(t(n), 'change', () => { if (!s.still) this.suchen(); }));
            an(t('zuruecksetzen'), 'click', () => this._filterWeg());
            an(t('frage'), 'focus', () => this._letzte());
            an(t('frage'), 'input', () => this._letzte());
            an(t('mehr'), 'click', () => this.suchen(s.seite + 1));
            // Beim Scrollen von selbst nachladen. Eine Seite nach der anderen, sonst wären die 45 Anfragen schnell verbraucht.
            const waechter = new IntersectionObserver(([x]) => { if (x.isIntersecting && !t('mehr').disabled && !t('mehr').hidden && !t('stand').classList.contains('fehler') && w.scrollTop > 0) this.suchen(s.seite + 1); }, { root: w, rootMargin: '0px 0px 300px' });
            waechter.observe(t('mehr'));
            signal?.addEventListener('abort', () => waechter.disconnect(), { once: true });
            // Mit den Pfeiltasten durch die Treffer
            an(t('raster'), 'keydown', e => {
                const alle = [...t('raster').children], i = alle.indexOf(document.activeElement), spalten = getComputedStyle(t('raster')).gridTemplateColumns.split(' ').length;
                const ziel = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + spalten, ArrowUp: i - spalten }[e.key];
                if (ziel === undefined || i < 0 || !alle[ziel]) return;
                e.preventDefault();
                alle[ziel].focus();
                if (t('wahl').offsetParent) this.waehlen(s.treffer.find(x => x.id === alle[ziel].dataset.id), false);
            });
            t('schluessel').value = lesen();
            t('stufe').hidden = !lesen();
            an(t('schluessel-form'), 'submit', e => {
                e.preventDefault();
                const neu = t('schluessel').value.trim();
                if (neu && !/^[A-Za-z0-9]{10,64}$/.test(neu)) { t('stand').textContent = T('Das sieht nicht nach einem Wallhaven-Schlüssel aus.'); return; }
                try { if (neu) localStorage.setItem(SCHLUESSEL, neu); else localStorage.removeItem(SCHLUESSEL); } catch { /* voll oder gesperrt */ }
                antworten.clear();
                t('stufe').hidden = !neu;
                if (!neu) t('stufe').value = '100';
                this.suchen();
            });
            this.suchen();
        },

        /** Filter für das nächste Mal merken. Die Inhaltsstufe fängt immer wieder bei „jugendfrei“ an. */
        _merken() {
            const { t, kat, farbe } = this.s, w = { kat, farbe };
            for (const n of Object.keys(STANDARD)) w[n] = t(n).value;
            ns()?.setSetting?.('hintergrundWallhaven', w);
            t('zuruecksetzen').hidden = kat.join() === 'true,true,false' && !farbe && Object.entries(STANDARD).every(([n, x]) => w[n] === x) && t('stufe').value === '100';
        },
        _filterWeg() {
            const s = this.s;
            s.kat = [true, true, false];
            s.farbe = '';
            [...s.t('kategorien').children].forEach((k, i) => k.setAttribute('aria-pressed', String(s.kat[i])));
            [...s.t('farben').children].forEach(k => k.setAttribute('aria-pressed', 'false'));
            s.still = true;         // alle zusammen sind nur eine Suche
            for (const [n, x] of [...Object.entries(STANDARD), ['stufe', '100']]) { s.t(n).value = x; s.t(n).dispatchEvent(new Event('change', { bubbles: true })); }
            s.still = false;
            this.suchen();
        },

        /** Letzte Suchen unter dem Suchfeld, solange es leer ist */
        _letzte(neu) {
            const s = this.s;
            let liste = ns()?.getSetting?.('hintergrundWallhavenSuchen', []) || [];
            if (!Array.isArray(liste)) liste = [];
            if (neu) { liste = [neu, ...liste.filter(x => String(x).toLowerCase() !== neu.toLowerCase())].slice(0, 8); ns()?.setSetting?.('hintergrundWallhavenSuchen', liste); }
            const feld = s.t('letzte');
            feld.hidden = !liste.length || Boolean(s.t('frage').value.trim());
            if (feld.hidden) return;
            feld.replaceChildren(el('span', '', T('Zuletzt gesucht')), ...liste.map(x => knopf('Hg-pille', String(x), () => { s.t('frage').value = String(x); this.suchen(); })), knopf('Hg-knopf klein', T('Vergessen'), () => { ns()?.setSetting?.('hintergrundWallhavenSuchen', []); feld.hidden = true; }));
        },

        async suchen(seite = 1) {
            const s = this.s;
            if (!s) return;
            const { t } = s, nr = ++s.lauf, frage = t('frage').value.trim().slice(0, 120), ordnung = t('ordnung').value;
            const p = new URLSearchParams({ categories: s.kat.map(Number).join(''), purity: lesen() ? t('stufe').value : '100', page: seite });
            // „Ähnliche zeigen“ sucht genau diese Stichwörter. Im Feld stehen sie lesbar, und sobald jemand tippt, ist es eine normale Suche.
            const genau = frage && s.aehnlich?.text === frage ? s.aehnlich.q : '';
            if (frage) p.set('q', genau || frage);
            // Ohne Suchwort gibt es keine „besten Treffer“: dann das Beliebteste der letzten Monate.
            const art = !frage && ordnung === 'relevance' ? 'toplist' : ordnung;
            p.set('sorting', art);
            if (art === 'toplist') p.set('topRange', t('zeitraum').value);
            t('zeitraum').hidden = art !== 'toplist';
            this._merken();
            if (art === 'random' && seite > 1 && s.saat) p.set('seed', s.saat);
            const format = t('format').value;
            if (format) p.set('ratios', format === 'hier' ? formatHier() : format);
            if (t('mindestens').value) p.set('atleast', t('mindestens').value);
            if (s.farbe) p.set('colors', s.farbe);
            t('mehr').disabled = true;
            t('stand').textContent = T('Suche auf Wallhaven …');
            t('stand').classList.remove('fehler');
            s.w.setAttribute('aria-busy', 'true');
            try {
                const d = await fragen(`/__wallhaven/suche?${p}`);
                if (nr !== s.lauf || this.s !== s) return;
                const neu = (Array.isArray(d.data) ? d.data : []).map(pruefen).filter(Boolean);
                s.seite = Number(d.meta?.current_page) || seite;
                s.letzte = Number(d.meta?.last_page) || 1;
                s.saat = /^[A-Za-z0-9]{1,20}$/.test(d.meta?.seed || '') ? d.meta.seed : '';
                const anzahl = Number(d.meta?.total) || neu.length;
                if (seite === 1) this._letzte(frage && neu.length && !genau ? frage : '');
                if (seite === 1) { s.treffer = []; t('raster').replaceChildren(); s.w.scrollTop = 0; }
                s.treffer.push(...neu);
                t('raster').append(...neu.map(x => this._kachel(x)));
                t('stand').textContent = !s.treffer.length ? T('Nichts gefunden. Probier ein anderes Wort oder schalte einen Filter aus.') : frage ? T('{1} Treffer für „{2}“', anzahl.toLocaleString(document.documentElement.lang || 'de'), frage) : T('{1} Wallpaper', anzahl.toLocaleString(document.documentElement.lang || 'de'));
                if (seite === 1 && s.w.clientWidth > 820) this.waehlen(s.treffer[0] || null, false);
                else if (seite === 1) this.waehlen(null);
            } catch (fehler) {
                if (nr !== s.lauf || this.s !== s) return;
                if (seite === 1) { s.treffer = []; t('raster').replaceChildren(); this.waehlen(null); }
                t('stand').textContent = fehler.message;
                t('stand').classList.add('fehler');
            } finally {
                if (nr === s.lauf && this.s === s) { s.w.removeAttribute('aria-busy'); t('mehr').disabled = false; t('mehr').hidden = !s.treffer.length || s.seite >= s.letzte; }
            }
        },

        _kachel(x) {
            const k = knopf('Wh-kachel', '', () => this.waehlen(x)), bild = el('img'), unten = el('span', 'Wh-unten');
            k.dataset.id = x.id;
            k.setAttribute('aria-label', T('Wallpaper {1}, {2}', x.id, `${x.b} × ${x.h}`));
            Object.assign(bild, { alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', src: x.klein });
            unten.append(el('b', '', `${x.b} × ${x.h}`), el('small', '', `${mb(x.groesse)} · ${x.format}`));
            k.append(bild, unten);
            if (inSammlung(x.id)) k.append(el('span', 'Wh-da', T('In deiner Sammlung')));
            return k;
        },

        /** Auswahl zeigen: breit daneben, eng als Dialog */
        waehlen(x, zeigen = true) {
            const s = this.s;
            if (!s) return;
            s.wahl = x;
            const feld = s.t('wahl');
            s.w.querySelectorAll('.Wh-kachel').forEach(k => k.classList.toggle('gewaehlt', k.dataset.id === x?.id));
            feld.hidden = !x;
            if (!x) { feld.replaceChildren(); return; }
            if (feld.offsetParent) { feld.replaceChildren(...this._angaben(x)); return; }
            if (!zeigen) return;
            const S = window.Sicherung;
            if (!S || S._laeuft) return;
            const d = S._dialog(`Wallhaven ${x.id}`, T('Aus wallhaven.cc'));
            d.huelle.classList.add('Hg-dialog');
            s.dialog = d;
            d.inhalt.append(...this._angaben(x));
        },

        _angaben(x) {
            const s = this.s, rahmen = el('div', 'Wh-vorschau'), bild = el('img'), innen = el('div', 'Hg-info-innen'), kopf = el('div', 'Hg-info-kopf');
            Object.assign(bild, { alt: '', referrerPolicy: 'no-referrer', src: x.klein });
            rahmen.append(bild, el('i', 'oben'), el('i', 'unten'));
            kopf.append(el('b', '', `Wallhaven ${x.id}`), el('span', '', T('So sieht es hinter deinen Leisten aus')));
            const tafel = el('dl');
            for (const [n, w] of [['Art', `${T('Bild')} (${x.format})`], ['Größe', mb(x.groesse)], ['Auflösung', `${x.b} × ${x.h}`], ['Läuft mit', T('Direkt im Browser')], ['Kategorie', T(x.kategorie)], ['Favoriten', x.favoriten.toLocaleString(document.documentElement.lang || 'de')]]) if (w) tafel.append(el('dt', '', T(n)), el('dd', '', w));
            const tags = el('div', 'Hg-reihe Wh-tags'), stand = el('div', 'Wh-laden'), knoepfe = el('div', 'Hg-info-knoepfe');
            stand.setAttribute('role', 'status');
            const seite = el('a', 'Sg-knopf', T('Seite öffnen'));
            Object.assign(seite, { href: `https://wallhaven.cc/w/${x.id}`, target: '_blank', rel: 'noopener noreferrer' });
            const da = inSammlung(x.id);
            knoepfe.append(knopf('Sg-knopf haupt', da?.isCurrent ? T('Ist aktiv') : T('Als Hintergrund'), () => this.holen(x, true, stand)), ...(da ? [] : [knopf('Sg-knopf', T('Nur in die Sammlung'), () => this.holen(x, false, stand))]), seite);
            knoepfe.firstChild.disabled = Boolean(da?.isCurrent);
            innen.append(kopf, tafel, tags, stand, knoepfe, el('small', 'Wh-hinweis', T('Das Bild wird in deinem Browser gespeichert. Es bleibt auch da, wenn Wallhaven nicht erreichbar ist.')));
            // Stichwörter kennt nur die Einzelabfrage. Erst kurz warten: Wer schnell durchklickt, soll nicht alle Anfragen verbrauchen.
            window.setTimeout(() => {
                if (this.s !== s || s.wahl !== x) return;
                fragen(`/__wallhaven/info/${x.id}`).then(({ data }) => {
                    if (s.wahl !== x) return;
                    const namen = (Array.isArray(data?.tags) ? data.tags : []).map(g => String(g?.name || '').replace(/["+]/g, '').slice(0, 40)).filter(Boolean).slice(0, 8);
                    const nach = frage => { s.t('frage').value = frage; if (s.dialog && window.Sicherung?._d === s.dialog) Sicherung._schliessen(); this.suchen(); };
                    tags.append(...namen.map(name => knopf('Hg-pille', name, () => nach(name))));
                    // Die eigene „like:“-Suche von Wallhaven geht nur dort im Browser. Zwei gemeinsame Stichwörter treffen es auch.
                    if (namen.length > 1) knoepfe.append(knopf('Sg-knopf', T('Ähnliche zeigen'), () => { const zwei = namen.slice(0, 2); s.aehnlich = { text: zwei.join(', '), q: zwei.map(n => `+"${n}"`).join(' ') }; nach(s.aehnlich.text); }));
                }, () => {});
            }, 450);
            return [rahmen, innen];
        },

        /** Bild holen, prüfen, speichern und auf Wunsch einstellen */
        async holen(x, einstellen, stand) {
            const s = this.s;
            if (!s || s.laedt) return;
            const fertig = async id => {
                if (einstellen) { window.WebWallpaper?.freigeben?.(id); if (!await ns().setzeWallpaperAlsAktiv(id)) throw new Error(T('Hintergrund konnte nicht geladen oder gespeichert werden.')); }
                window.EinstellungenHintergrund?._renderWallpaperListe?.();
                if (this.s !== s) return;
                const k = s.w.querySelector(`.Wh-kachel[data-id="${x.id}"]`);
                if (k && !k.querySelector('.Wh-da')) k.append(el('span', 'Wh-da', T('In deiner Sammlung')));
                if (s.dialog && window.Sicherung?._d === s.dialog) Sicherung._schliessen(); else if (s.wahl === x) s.t('wahl').replaceChildren(...this._angaben(x));
                window.EinstellungenHintergrund?._showSuccess(einstellen ? T('Hintergrund geändert!') : T('Liegt jetzt in deiner Sammlung.'));
            };
            const abbruch = new AbortController(), text = el('span', '', T('Wird geladen …')), balken = el('progress');
            s.laedt = { abbruch };
            balken.max = 100;
            stand.classList.remove('fehler');
            stand.replaceChildren(text, balken);
            try {
                const da = inSammlung(x.id);
                if (da) { await fertig(da.id); return; }
                const a = await fetch(x.pfad, { credentials: 'omit', signal: abbruch.signal });
                if (!a.ok || !a.body) throw new Error(a.status === 429 ? T('Wallhaven macht kurz Pause, weil gerade viel gesucht wird. Probier es in einer Minute nochmal.') : T('Das Bild konnte nicht geladen werden.'));
                const voll = Number(a.headers.get('content-length')) || x.groesse, teile = [], leser = a.body.getReader();
                let n = 0;
                for (;;) {
                    const { done, value } = await leser.read();
                    if (done) break;
                    teile.push(value);
                    n += value.length;
                    if (n > MAX) { abbruch.abort(); throw new Error(T('Das Bild ist zu groß.')); }
                    if (voll) { const p = Math.min(99, Math.floor(n / voll * 100)); balken.value = p; text.textContent = T('Wird gespeichert … {1} %', p); }
                }
                const blob = new Blob(teile, { type: x.format === 'PNG' ? 'image/png' : 'image/jpeg' }), H = window.Hintergruende;
                const mass = await H.bildMass(blob).catch(() => null);
                if (!mass) throw new Error(T('Das war kein Bild. Probier ein anderes.'));
                const eintrag = await ns().importiereWallpaper({ name: `Wallhaven ${x.id}`, blob, type: 'static', vorschau: await H.vorschaubild(blob).catch(() => null), quelle: { art: 'wallhaven', id: x.id, bild: x.bild, seite: `https://wallhaven.cc/w/${x.id}` }, info: { v: 2, b: mass[0], h: mass[1] } });
                await fertig(eintrag.id);
            } catch (fehler) {
                if (fehler?.name === 'AbortError') return;
                console.warn('[Wallhaven]', fehler);
                stand.classList.add('fehler');
                stand.replaceChildren(el('span', '', fehler?.name === 'QuotaExceededError' ? T('Im Browser ist nicht genug Speicherplatz frei.') : fehler?.message || T('Das Bild konnte nicht geladen werden.')));
            } finally { s.laedt = null; }
        }
    };
    window.Wallhaven = Wallhaven;
})();
