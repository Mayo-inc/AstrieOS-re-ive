/* AstrieOS – Musik-App am PC (ui/Musik.html): Bibliothek, Alben, eigene Listen, Warteschlange, Lyrics und Vollbild.
 * Abgespielt wird weiter im Mediaplayer (Medien/Mediaplayer.js), Reihenfolge und Favoriten liegen in Medien/Musik_extras.js.
 * Cover mit osu!-Gameplay, Storyboard und Visualizer gibt es nur einmal: Das Fenster leiht sie sich vom Panel, das am Handy weiter benutzt wird.
 * Titel, Künstler und Texte sind fremd: nur textContent, und sie werden nie übersetzt. */
(() => {
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const el = (tag, klasse, text) => { const n = document.createElement(tag); if (klasse) n.className = klasse; if (text != null) n.textContent = text; return n; };
    const fremd = n => { n.translate = false; return n; };
    const dauer = s => (s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');
    const gleich = (a, b) => a.localeCompare(b, document.documentElement.lang || 'de', { numeric: true, sensitivity: 'base' });
    const ruhig = () => Boolean(window.Animationen?.ruhig?.()) || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ZEICHEN = {
        spiel: 'M8 5v14l11-7z', pause: 'M7 5h4v14H7zM13 5h4v14h-4z', vor: 'M6 6l8 6-8 6zM16 6h2.5v12H16z', zurueck: 'M18 6l-8 6 8 6zM5.500 6H8v12H5.500z',
        herz: 'M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 7.500 2.800C19.500 15.400 12 20 12 20z', rein: 'M4 6h11M4 11h11M4 16h6M17 12v8M13 16h8', mehr: 'M5 12h.01M12 12h.01M19 12h.01',
        weg: 'M6 6l12 12M18 6L6 18', regler: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5', ab: 'M6 9l6 6 6-6', liste: 'M4 6h16M4 12h16M4 18h10', plus: 'M12 5v14M5 12h14', hin: 'M15 6l-6 6 6 6'
    };
    const FEST = new Set(['spiel', 'pause', 'vor', 'zurueck']);
    function zeichen(name, gr = 22) {
        const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', gr); s.setAttribute('height', gr); s.setAttribute('aria-hidden', 'true');
        if (FEST.has(name)) s.classList.add('fest');
        p.setAttribute('d', ZEICHEN[name]);
        s.append(p);
        return s;
    }
    const knopf = (klasse, name, hilfe, fn) => { const k = el('button', klasse); k.type = 'button'; if (name) k.append(zeichen(name)); if (hilfe) { k.setAttribute('aria-label', hilfe); k.title = hilfe; } k.addEventListener('click', fn); return k; };
    /** Farbe für Lieder ohne Cover, immer dieselbe pro Titel */
    const ton = text => [...String(text)].reduce((h, z) => (h * 31 + z.codePointAt(0)) % 360, 7);
    const TEXTART = { takt: 'Im Takt', text: 'Nur Text', ohne: 'Ohne Gesang' };

    /** Bild eines Lieds in ein Element setzen, sobald man es sieht */
    const sichtbar = new IntersectionObserver(liste => { for (const e of liste) { e.target._sicht = e.isIntersecting; if (e.isIntersecting) e.target._laden?.(); } }, { rootMargin: '200px' });
    function cover(lied, klasse, ...ziele) {
        const n = el('span', klasse);
        n.setAttribute('aria-hidden', 'true');
        n.style.setProperty('--ton', ton(lied.album || lied.title));
        n._laden = async () => {
            const url = await window.MusikExtras.bild(lied, 'klein', () => n._sicht && n.isConnected);
            if (url === null) { if (n._sicht && n.isConnected) n._laden(); return; }            // war kurz aus dem Bild
            sichtbar.unobserve(n);
            n._laden = null;
            if (url) for (const z of [n, ...ziele]) { z.style.backgroundImage = `url("${url}")`; z.classList.add('da'); }
        };
        sichtbar.observe(n);
        return n;
    }

    // ================================================================== Liedtext, im Fenster und im Vollbild

    function textfeld(feld, signal, ohne) {
        const L = window.Lyrics;
        let zeilen = [], gezeichnet = null, selbst = 0;
        const mitte = sanft => {
            const z = zeilen[L.stand.i];
            feld.scrollTo({ top: z ? z.offsetTop - feld.offsetTop - feld.clientHeight * 0.38 + z.offsetHeight / 2 : 0, behavior: sanft && !ruhig() ? 'smooth' : 'auto' });
        };
        const zeile = () => {
            zeilen.forEach((z, i) => (i === L.stand.i ? z.setAttribute('aria-current', 'true') : z.removeAttribute('aria-current')));
            if (performance.now() - selbst > 4000) mitte(true);
        };
        const alles = () => {
            const s = L.stand, neu = L.an && s.zeilen.length ? s.zeilen : `${L.an}${s.art}${s.text}`;
            if (gezeichnet === neu) return;
            gezeichnet = neu;
            zeilen = [];
            if (L.an && s.art === 'zeilen') {
                zeilen = s.zeilen.map((z, i) => { const k = fremd(el('button', 'Mu-textzeile', z.text || '♪')); k.type = 'button'; k.addEventListener('click', () => { selbst = 0; L.springen(i); }); return k; });
                feld.replaceChildren(...zeilen);
                selbst = 0;
                zeile();
                mitte(false);
                return;
            }
            if (L.an && s.art === 'text') { feld.replaceChildren(el('p', 'Mu-hinweis', T('Zu diesem Lied gibt es nur Text ohne Zeiten')), fremd(el('p', 'Mu-nurtext', s.text))); feld.scrollTop = 0; return; }
            const d = el('div', 'Mu-leer');
            if (!L.an) {
                const k = el('button', 'Mu-haupt', T('Lyrics einschalten'));
                k.type = 'button';
                k.addEventListener('click', () => L.setzen(true));
                d.append(el('b', '', T('Lyrics zu deiner Musik')), el('span', '', T('Dafür gehen Titel, Künstler und Länge an LRCLIB, einen freien Dienst.')), k);
            } else d.append(el('b', '', { sucht: T('Suche den Text …'), instrumental: T('Ohne Gesang'), keine: T('Kein Text zu diesem Lied gefunden'), fehler: T('LRCLIB antwortet nicht') }[s.art] || ohne()));
            feld.replaceChildren(d);
        };
        for (const art of ['wheel', 'touchmove', 'keydown']) feld.addEventListener(art, e => { if (art !== 'keydown' || /^(Arrow|Page|Home|End)/.test(e.key)) selbst = performance.now(); }, { signal, passive: true });
        window.addEventListener('astrie-lyrics', e => { if (e.detail?.zeile) zeile(); else alles(); }, { signal });
        alles();
        return { mitte };
    }

    // ================================================================== Einschlafen, Überblenden, Tempo

    /** t('schlafwahl' | 'tempowahl' | 'blende' | 'blendetext') liefert die Elemente → Funktion zum Auffrischen */
    function reglerBlatt(t, signal) {
        const X = window.MusikExtras, p = window.Mediaplayer;
        const pille = (feld, name, ist, fn) => { const k = el('button', 'Mu-wahl', name); k.type = 'button'; k.setAttribute('aria-pressed', String(ist)); k.addEventListener('click', () => { const nr = [...feld.children].indexOf(k); fn(); zeigen(); feld.children[nr]?.focus(); }); return k; };
        function zeigen() {
            const N = window.Nutzerspeicher, rest = X.schlafRest(), ist = X.schlafArt, tempo = X.tempo, s = t('schlafwahl'), m = t('tempowahl');
            s.replaceChildren(...[[0, T('Aus')], [15, T('{1} Min.', '15')], [30, T('{1} Min.', '30')], [60, T('{1} Min.', '60')], ['ende', T('Liedende')]].map(([wert, name]) => pille(s, name, ist === wert && (wert !== 0 || !rest), () => X.schlaf(wert))));
            m.replaceChildren(...[0.75, 1, 1.25, 1.5].map(v => pille(m, `${v.toLocaleString(document.documentElement.lang || 'de')}×`, Math.abs(tempo - v) < 0.01, () => { X.tempo = v; })));
            const sek = N.getSetting('crossfadeEnabled', false) ? Math.max(1, Math.min(12, Number(N.getSetting('crossfadeSeconds', 8)) || 8)) : 0;
            t('blende').value = String(sek);
            t('blende').style.setProperty('--p', `${sek / 12 * 100}%`);
            t('blendetext').textContent = sek ? T('{1} Sek.', String(sek)) : T('Aus');
        }
        t('blende').addEventListener('input', () => {
            const v = Number(t('blende').value), N = window.Nutzerspeicher;
            N.setSetting('crossfadeEnabled', v > 0);
            if (v) N.setSetting('crossfadeSeconds', v); else { p.cancelCrossfade(); p.stopFadeOutPlayers(); p.updateVolume(); }
            zeigen();
        }, { signal });
        return zeigen;
    }

    // ================================================================== Fenster

    const Musik = {
        offen: null,
        // Bausteine für den großen Player am Handy (Touch/Touch_musik.js)
        teile: { T, el, fremd, knopf, zeichen, dauer, ton, cover, textfeld, reglerBlatt },

        mount(root, signal) {
            const touch = document.documentElement.classList.contains('touch');
            const p = window.Mediaplayer, X = window.MusikExtras, w = root.querySelector('.Mu'), teile = Object.fromEntries([...w.querySelectorAll('[data-mu]')].map(n => [n.dataset.mu, n])), t = n => teile[n];
            const an = (ziel, art, fn, o = {}) => ziel.addEventListener(art, fn, { signal, ...o });
            const lied = id => p.tracks.find(x => x.id === id), jetzt = () => p.tracks[p.currentIndex];
            let ansicht = { art: 'alle' }, meldungUhr = 0, zurueckNehmen = null, menue = null, ziehtRegler = false, voll = null, sichtbareIds = [], gezeigt = [];
            const gebaut = new Map(), ZEILE = touch ? 80 : 71;          // Höhe einer Zeile samt Abstand, siehe .Mu-zeile
            w.classList.toggle('touch', touch);
            this.offen = { w, vollbild: () => vollbild(), zurueck: () => zurueckInApp() };

            // -------------------------------------------------- Cover und Visualizer ausleihen
            const panel = document.querySelector('.Mediaplayer-placeholder');
            const geliehen = (touch ? [] : [['.Mediaplayer-cover', 'cover'], ['.Mediaplayer-visualizer', 'visualizer']]).map(([wahl, ziel]) => {
                const n = document.querySelector(wahl);
                if (!n) return () => {};
                const platz = document.createComment(wahl);
                n.replaceWith(platz);
                t(ziel).append(n);
                return () => platz.replaceWith(n);
            });
            panel?.classList.add('ruht');            // seine Liste muss niemand mitrechnen, solange man sie nicht sieht
            // Das Zurückgeben muss sicher klappen: Ohne Cover wäre der Player am Handy kaputt.
            signal.addEventListener('abort', () => { for (const gib of geliehen) gib(); voll?.zu(); menue?.remove(); window.clearTimeout(meldungUhr); this.offen = null; panel?.classList.remove('ruht'); if (panel) p.applyVisualizerSettings(); }, { once: true });

            // -------------------------------------------------- Kleine Helfer
            function melden(text, rueckgaengig) {
                window.clearTimeout(meldungUhr);
                zurueckNehmen = rueckgaengig || null;
                t('meldungstext').textContent = text;
                t('rueckgaengig').hidden = !rueckgaengig;
                t('meldung').hidden = false;
                meldungUhr = window.setTimeout(() => { t('meldung').hidden = true; }, 6000);
            }
            const herz = x => { const vorher = X.daten.fav; melden(X.herz(x.id) ? T('In Favoriten gespeichert') : T('Nicht mehr in Favoriten'), () => X.merken({ fav: vorher })); };
            const rein = (x, hinten) => { const vorher = X.folge; X.einreihen(x.id, hinten); melden(hinten ? T('„{1}“ kommt ans Ende der Warteschlange', x.title) : T('„{1}“ spielt als Nächstes', x.title), () => { X.folge = vorher; window.dispatchEvent(new CustomEvent('astrie-musik', { detail: { art: 'folge' } })); }); };
            const herzKnopf = x => { const ist = X.istFav(x.id), k = knopf('Mu-rund Mu-herz', 'herz', ist ? T('Aus Favoriten nehmen') : T('Zu Favoriten'), () => herz(x)); k.setAttribute('aria-pressed', String(ist)); return k; };

            // -------------------------------------------------- Menü an einer Zeile
            function menueZu() { if (!menue) return; const von = menue._von; menue.remove(); menue = null; von?.setAttribute('aria-expanded', 'false'); }
            function menueAuf(x, von) {
                const warAuf = menue?._von === von;
                menueZu();
                if (warAuf) return;
                menue = el('div', 'Mu-menue');
                menue.setAttribute('role', 'menu');
                menue._von = von;
                von.setAttribute('aria-expanded', 'true');
                const dazu = (text, fn, klasse = '') => { const k = el('button', klasse, text); k.type = 'button'; k.setAttribute('role', 'menuitem'); k.addEventListener('click', () => { menueZu(); fn(); }); menue.append(k); return k; };
                dazu(T('Als Nächstes spielen'), () => rein(x));
                dazu(T('Ans Ende der Warteschlange'), () => rein(x, true));
                if (x.album) dazu(T('Album zeigen'), () => zeigen({ art: 'album', name: x.album }));
                const liste = ansicht.art === 'liste' && X.daten.listen.find(l => l.id === ansicht.id);
                if (liste) dazu(T('Aus dieser Liste nehmen'), () => { const vorher = X.daten.listen; X.listeAendern(liste.id, l => ({ lieder: l.lieder.filter(id => id !== x.id) })); melden(T('Aus „{1}“ genommen', liste.name), () => X.merken({ listen: vorher })); });
                menue.append(el('p', '', T('Zu einer Liste hinzufügen')));
                for (const l of X.daten.listen) fremd(dazu(l.name, () => inListe(l, x), 'liste'));
                dazu(T('Neue Liste …'), async () => { const l = await neueListe(); if (l) inListe(l, x); }, 'liste');
                dazu(T('Aus der Bibliothek löschen'), () => p.removeTrack(x.id), 'gefahr');
                w.append(menue);
                const r = von.getBoundingClientRect(), f = w.getBoundingClientRect();
                menue.style.right = `${Math.max(8, f.right - r.right)}px`;
                const unten = r.bottom - f.top + 6;
                menue.style.top = `${Math.max(8, Math.min(unten, f.height - menue.offsetHeight - 8))}px`;
                menue.querySelector('button').focus({ preventScroll: true });
            }
            function inListe(l, x) {
                const vorher = X.daten.listen;
                if (vorher.find(y => y.id === l.id)?.lieder.includes(x.id)) { melden(T('Steht schon in „{1}“', l.name)); return; }
                X.listeAendern(l.id, y => ({ lieder: [...y.lieder, x.id] }));
                melden(T('Zu „{1}“ hinzugefügt', l.name), () => X.merken({ listen: vorher }));
            }
            async function neueListe(alt = null) {
                const name = await window.Popup?.prompt?.(T('Wie soll die Liste heißen?'), { title: alt ? T('Liste umbenennen') : T('Neue Liste'), value: alt?.name || '', confirmLabel: alt ? T('Umbenennen') : T('Anlegen') });
                if (!String(name || '').trim()) return null;
                if (!alt) return X.listeNeu(name);
                X.listeAendern(alt.id, () => ({ name: String(name).trim().slice(0, 60) }));
                return alt;
            }

            // -------------------------------------------------- Bibliothek
            const ORTE = () => {
                const d = X.daten, alben = new Set(p.tracks.filter(x => x.album).map(x => x.album));
                return [
                    { art: 'alle', name: T('Alle Titel'), zahl: p.tracks.length },
                    { art: 'fav', name: T('Favoriten'), zahl: p.tracks.filter(x => d.fav.includes(x.id)).length },
                    { art: 'alben', name: T('Alben'), zahl: alben.size },
                    { art: 'lyrics', name: T('Mit Lyrics'), zahl: p.tracks.filter(x => d.lyrics[x.id] === 'takt').length },
                    { art: 'osu', name: T('osu!-Maps'), zahl: p.tracks.filter(x => x.type === 'osu').length }
                ];
            };
            function zeigen(neu) { menueZu(); ansicht = neu; t('suche').value = ''; t('mitte').scrollTop = 0; alles(); }
            const selbeAnsicht = o => ansicht.art === o.art && ansicht.id === o.id || o.art === 'alben' && ansicht.art === 'album';

            function seite() {
                const eintrag = (o, eigene) => {
                    const k = el('button', 'Mu-ort'), ist = selbeAnsicht(o);
                    k.type = 'button';
                    k.setAttribute('aria-current', ist ? 'page' : 'false');
                    const name = el('span', '', o.name);
                    if (eigene) fremd(name);
                    k.append(name, el('small', '', String(o.zahl)));
                    k.addEventListener('click', () => zeigen(eigene ? { art: 'liste', id: o.id } : { art: o.art }));
                    return k;
                };
                const listen = X.daten.listen.map(l => eintrag({ art: 'liste', id: l.id, name: l.name, zahl: l.lieder.length }, true));
                const neu = el('button', 'Mu-ort neu');
                neu.type = 'button';
                neu.append(zeichen('plus', 18), el('span', '', T('Neue Liste')));
                neu.addEventListener('click', async () => { const l = await neueListe(); if (l) zeigen({ art: 'liste', id: l.id }); });
                const fokus = t('orte').contains(document.activeElement) ? [...t('orte').children].indexOf(document.activeElement) : -1;
                t('orte').replaceChildren(...ORTE().map(o => eintrag(o)), el('h3', '', T('Deine Listen')), ...listen, neu);
                if (fokus >= 0) t('orte').children[fokus]?.focus();
            }

            function auswahl() {
                const d = X.daten, q = t('suche').value.trim().toLowerCase();
                let l = p.tracks;
                if (q) return l.filter(x => `${x.title} ${x.artist} ${x.album || ''}`.toLowerCase().includes(q));
                if (ansicht.art === 'fav') l = d.fav.map(lied).filter(Boolean);
                else if (ansicht.art === 'lyrics') l = l.filter(x => d.lyrics[x.id] === 'takt');
                else if (ansicht.art === 'osu') l = l.filter(x => x.type === 'osu');
                else if (ansicht.art === 'album') return l.filter(x => x.album === ansicht.name).sort((a, b) => gleich(a.blob?.name || a.title, b.blob?.name || b.title));
                else if (ansicht.art === 'liste') return (d.listen.find(x => x.id === ansicht.id)?.lieder || []).map(lied).filter(Boolean);
                return l;
            }
            function sortiert(l) {
                const { sorte, zuletzt } = X.daten;
                if (ansicht.art === 'album' || ansicht.art === 'liste') return l;
                if (sorte === 'titel') return [...l].sort((a, b) => gleich(a.title, b.title));
                if (sorte === 'kuenstler') return [...l].sort((a, b) => gleich(a.artist || '', b.artist || '') || gleich(a.title, b.title));
                if (sorte === 'laenge') return [...l].sort((a, b) => (a.dauer || 0) - (b.dauer || 0));
                if (sorte === 'zuletzt') return [...l].sort((a, b) => (zuletzt[b.id] || 0) - (zuletzt[a.id] || 0) || b.addedAt - a.addedAt);
                return ansicht.art === 'fav' ? l : [...l].sort((a, b) => b.addedAt - a.addedAt);
            }

            function zeile(x, reihe, klein = false) {
                const z = el('div', `Mu-zeile${klein ? ' klein' : ''}`), los = el('button', 'Mu-los'), namen = el('span', 'Mu-namen'), hinter = el('span', 'Mu-verlauf');
                z.dataset.trackId = x.id;
                z.dataset.form = ['keks', 'klee', 'sonne', 'blume'][ton(x.id) % 4];          // nur „Expressive“ schneidet die Cover in Formen
                hinter.setAttribute('aria-hidden', 'true');
                los.type = 'button';
                const unter = [x.artist || T('Unbekannt'), touch ? dauer(x.dauer) : x.album, x.type === 'osu' ? 'osu!' : ''].filter(Boolean).join(' · ');
                namen.append(fremd(el('b', '', x.title)), fremd(el('span', '', unter)));
                los.append(cover(x, 'Mu-bild', hinter), namen);
                los.setAttribute('aria-label', T('{1} von {2} abspielen', x.title, x.artist || T('Unbekannt')));
                los.addEventListener('click', () => {
                    if (jetzt()?.id === x.id && !klein) { p.togglePlayback(); return; }
                    if (klein) { X.folge = X.folge.filter(id => id !== x.id); const nummer = p.tracks.indexOf(x); if (nummer >= 0) p.select(nummer, true); } else X.spielen(x.id, reihe);
                });
                z.append(hinter, los);
                return z;
            }
            function grosseZeile(x, reihe) {
                const z = zeile(x, reihe), art = X.daten.lyrics[x.id];
                if (art) z.append(el('span', 'Mu-pille Mu-textart breit', T(TEXTART[art])));
                const mehr = knopf('Mu-rund', 'mehr', T('Mehr zu diesem Lied'), () => menueAuf(x, mehr));
                mehr.setAttribute('aria-haspopup', 'menu');
                mehr.setAttribute('aria-expanded', 'false');
                z.append(knopf('Mu-rund breit', 'rein', T('Als Nächstes spielen'), () => rein(x)), herzKnopf(x), mehr);
                if (x.dauer) z.append(el('span', 'Mu-pille breit', dauer(x.dauer)));
                return z;
            }

            function albenListe() {
                const alben = new Map(), { zuletzt } = X.daten;
                for (const x of p.tracks) if (x.album) { const a = alben.get(x.album) || { name: x.album, lieder: [], wann: 0 }; a.lieder.push(x); a.wann = Math.max(a.wann, zuletzt[x.id] || 0); alben.set(x.album, a); }
                return [...alben.values()];
            }
            function kachel(titel, unter, x, fn, hilfe) {
                const k = el('button', 'Mu-kachel'), text = el('span', 'Mu-kacheltext');
                k.type = 'button';
                text.append(fremd(el('b', '', titel)), fremd(el('span', '', unter)));
                k.append(cover(x, 'Mu-kachelbild'), text);
                if (hilfe) k.setAttribute('aria-label', hilfe);
                k.addEventListener('click', fn);
                return k;
            }
            /** Ein Album zeigt das erste Lied, das ein Bild hat */
            const mitBild = lieder => lieder.find(x => X._bildDatei(x)) || lieder[0];
            const albumWer = a => { const wer = new Set(a.lieder.map(x => x.artist)); return wer.size > 1 ? T('Verschiedene') : a.lieder[0].artist || ''; };

            /** Was zuletzt lief, Alben zusammengefasst */
            function weiterhoeren() {
                const q = t('suche').value.trim(), d = X.daten;
                const gesehen = new Set(), weiter = [];
                if (ansicht.art === 'alle' && !q) for (const x of [...p.tracks].filter(y => d.zuletzt[y.id]).sort((a, b) => d.zuletzt[b.id] - d.zuletzt[a.id])) {
                    const was = x.album ? `a:${x.album}` : x.id;
                    if (gesehen.has(was) || weiter.length >= 4) continue;
                    gesehen.add(was);
                    weiter.push(x);
                }
                t('weiter').hidden = weiter.length < 2;
                window.requestAnimationFrame(() => { if (!signal.aborted) zeilenBauen(); });          // rutscht die Liste dabei nach unten, fehlen sonst Zeilen
                t('weiterliste').replaceChildren(...(weiter.length < 2 ? [] : weiter.map(x => kachel(x.album || x.title, x.artist || '', x.album ? mitBild(p.tracks.filter(y => y.album === x.album)) : x, () => X.spielen(x.id, x.album ? p.tracks.filter(y => y.album === x.album).map(y => y.id) : null), T('{1} von {2} abspielen', x.title, x.artist || T('Unbekannt'))))));
            }

            function bibliothek() {
                const q = t('suche').value.trim(), d = X.daten, liste = ansicht.art === 'liste' && d.listen.find(l => l.id === ansicht.id);
                if (ansicht.art === 'liste' && !liste) { zeigen({ art: 'alle' }); return; }
                weiterhoeren();
                const alben = ansicht.art === 'alben' && !q;
                const lieder = alben ? [] : sortiert(auswahl()), ids = lieder.map(x => x.id);
                sichtbareIds = ids;
                const ort = ORTE().find(o => o.art === ansicht.art);
                t('ueberschrift').textContent = q ? T('Gefunden: {1}', String(lieder.length)) : liste ? liste.name : ansicht.art === 'album' ? ansicht.name : ort.name;
                t('ueberschrift').translate = !(liste || ansicht.art === 'album') || Boolean(q);
                t('zurueck').hidden = ansicht.art !== 'album' || Boolean(q);
                t('alleabspielen').hidden = alben || lieder.length < 2;
                t('umbenennen').hidden = t('listeweg').hidden = !liste || Boolean(q);
                t('sortieren').hidden = alben || Boolean(liste) || ansicht.art === 'album' || p.tracks.length < 2;
                t('sorte').value = d.sorte;
                const feld = t('liste');
                feld.classList.toggle('alben', alben);
                if (alben) feld.replaceChildren(...albenListe().sort((a, b) => gleich(a.name, b.name)).map(a => kachel(a.name, albumWer(a), mitBild(a.lieder), () => zeigen({ art: 'album', name: a.name }))));
                feld.style.height = '';
                feld.style.paddingTop = '';
                gebaut.clear();
                gezeigt = alben ? [] : lieder;
                if (!alben) { feld.replaceChildren(); zeilenBauen(); }
                const leer = alben ? !feld.childElementCount : !lieder.length;
                t('leer').hidden = !leer;
                if (leer) {
                    const [titel, text] = !p.tracks.length ? [T('Noch keine Musik'), T('Zieh Dateien hierher oder klick auf „Musik hinzufügen“. MP3, Opus, Ogg, FLAC, M4A, WAV, Videos und osu!-Maps gehen.')]
                        : q ? [T('Nichts gefunden'), T('Versuch es mit einem anderen Wort.')]
                        : { fav: [T('Noch keine Favoriten'), T('Klick bei einem Lied auf das Herz, dann steht es hier.')], alben: [T('Noch keine Alben'), T('Alben erscheinen, wenn sie in deinen Dateien stehen.')], lyrics: [T('Noch keine Lyrics'), T('Hier sammeln sich die Lieder, zu denen schon einmal Text im Takt lief.')], osu: [T('Noch keine osu!-Maps'), T('Füge eine .osz-Datei hinzu.')], liste: [T('Diese Liste ist leer'), T('Füge Lieder über das Menü an ihrer Zeile hinzu.')] }[ansicht.art] || [T('Hier ist nichts'), ''];
                    t('leer').replaceChildren(el('b', '', titel), el('span', '', text));
                }
                markieren();
            }
            /** Nur die Zeilen bauen, die man sieht, dazu ein paar davor und danach. So bleibt auch eine Bibliothek mit tausenden Liedern flüssig. */
            let gemessen = false;
            function zeilenBauen() {
                const feld = t('liste'), m = t('mitte'), n = gezeigt.length;
                if (!n) return;
                // Beim ersten Mal nicht messen: Das Fenster ist gerade erst da, und ganz oben steht es sowieso.
                const erst = !gemessen, oben = erst ? 0 : feld.getBoundingClientRect().top - m.getBoundingClientRect().top;
                gemessen = true;
                const von = Math.max(0, Math.min(n - 1, Math.floor(-oben / ZEILE) - 6)), bis = Math.min(n, Math.ceil(((erst ? window.innerHeight : m.clientHeight) - oben) / ZEILE) + 6);
                // Die Zeile mit dem Fokus bleibt stehen, sonst verliert die Tastatur ihren Platz.
                const fokus = feld.contains(document.activeElement) ? document.activeElement.closest('.Mu-zeile') : null;
                for (const [i, z] of gebaut) if ((i < von || i >= bis) && z !== fokus) { z.remove(); gebaut.delete(i); }
                const neu = [];
                for (let i = von; i < bis; i++) if (!gebaut.has(i)) { const z = grosseZeile(gezeigt[i], sichtbareIds); z.style.top = `${i * ZEILE}px`; gebaut.set(i, z); neu.push([i, z]); }
                feld.style.height = `${n * ZEILE - (touch ? 8 : 7)}px`;
                // In der richtigen Reihenfolge einhängen, damit Tab von oben nach unten geht.
                for (const [i, z] of neu) { let danach = i + 1; while (danach < bis && !gebaut.get(danach)?.isConnected) danach++; feld.insertBefore(z, gebaut.get(danach)?.isConnected ? gebaut.get(danach) : null); }
                if (neu.length) markieren();
            }
            function markieren() { const id = jetzt()?.id; for (const z of w.querySelectorAll('.Mu-zeile[aria-current="true"]')) if (z.dataset.trackId !== id) z.setAttribute('aria-current', 'false'); if (id) for (const z of w.querySelectorAll(`.Mu-zeile[data-track-id="${CSS.escape(id)}"]:not([aria-current="true"])`)) z.setAttribute('aria-current', 'true'); }

            // -------------------------------------------------- Läuft gerade
            /** Läuft nur in einem anderen Programm Musik (Musik_helfer.js), gehört der Text zu ihr. Dann steht auch ihr Titel da. */
            const anderes = () => window.MusikHelfer?.vorn() || null;
            /** Dasselbe, wenn die Tasten es auch bedienen können (Helfer ab v5) */
            const ferne = () => (window.MusikHelfer?.kannSteuern ? anderes() : null);
            const spielen = () => { if (ferne()) window.MusikHelfer.umschalten(); else p.togglePlayback(); };
            const schritt = wohin => { if (ferne()) window.MusikHelfer.steuern(wohin > 0 ? 'next' : 'previous'); else if (wohin > 0) p.step(1); else X.zurueck(); };
            const fernZeile = f => [f.kuenstler, f.album && f.album !== f.titel ? f.album : '', f.programm].filter(Boolean).join(' · ');
            let spielerLauf = 0;
            /** Cover aus dem anderen Programm über das eigene legen, das dem Mediaplayer gehört */
            function fernBild(url, f) {
                let n = t('cover').querySelector('.Mu-fernbild');
                if (!f) { n?.remove(); return; }
                if (!n) { n = el('div', 'Mu-fernbild'); n.setAttribute('aria-hidden', 'true'); t('cover').append(n); }
                n.style.setProperty('--ton', ton(f.titel));
                n.style.backgroundImage = url ? `url("${url}")` : '';
            }
            async function spieler() {
                const x = jetzt(), f = anderes(), s = ferne(), a = s?.media || p.audio, nr = ++spielerLauf;
                fremd(t('titel')).textContent = f?.titel || x?.title || T('Such dir ein Lied aus');
                fremd(t('kuenstler')).textContent = f ? fernZeile(f) : x?.artist || '';
                t('herz').hidden = !x || Boolean(f);
                if (x) { const ist = X.istFav(x.id); t('herz').setAttribute('aria-pressed', String(ist)); t('herz').setAttribute('aria-label', ist ? T('Aus Favoriten nehmen') : T('Zu Favoriten')); }
                fremd(t('fussTitel')).textContent = s?.titel || x?.title || '';
                fremd(t('fussKuenstler')).textContent = s ? [s.kuenstler, s.programm].filter(Boolean).join(' · ') : x?.artist || '';
                for (const n of ['zufall', 'wieder', 'laut']) t(n).disabled = Boolean(s);         // gelten nur für die eigene Musik
                for (const k of [t('spiel'), voll?.spiel]) if (k) { k.replaceChildren(zeichen(a.paused ? 'spiel' : 'pause', 30)); k.setAttribute('aria-label', a.paused ? T('Abspielen') : T('Pause')); k.disabled = !s && !p.tracks.length; }
                t('zufall').setAttribute('aria-pressed', String(X.zufall));
                const wie = X.wieder;
                t('wieder').setAttribute('aria-pressed', String(wie > 0));
                t('wieder').setAttribute('aria-label', [T('Wiederholen: aus'), T('Wiederholen: alle'), T('Wiederholen: dieses Lied')][wie]);
                t('wieder').title = t('wieder').getAttribute('aria-label');
                t('eins').hidden = wie !== 2;
                const rest = X.schlafRest(), aktiv = rest || X.schlafArt === 'ende';
                t('regler').classList.toggle('aktiv', Boolean(aktiv));
                t('schlafrest').textContent = rest ? T('Noch {1} Min.', String(rest)) : X.schlafArt === 'ende' ? T('Nach diesem Lied') : '';
                voll?.zeigen(x, f);
                miniZeigen(x, f);
                markieren();
                zeit();
                if (!f) fernBild('', null);
                const fern = f ? await window.MusikHelfer.cover(f) : null, weich = f ? fern?.weich || '' : x ? await X.bild(x, 'weich') : '';
                if (nr !== spielerLauf || signal.aborted) return;           // inzwischen neu gezeichnet
                if (f) fernBild(fern?.url || '', f);
                for (const n of touch ? [t('mini')] : [t('wolke'), t('wolke2'), voll?.wolke]) if (n) { n.style.backgroundImage = weich ? `url("${weich}")` : ''; n.style.setProperty('--ton', ton(f?.titel || x?.album || x?.title || '')); n.classList.toggle('da', Boolean(weich)); }
            }
            // -------------------------------------------------- Kleiner Player am Handy
            let miniBild = null;
            function miniZeile() {
                const L = window.Lyrics, f = anderes(), x = jetzt(), zeile = L?.an && L.stand.art === 'zeilen' ? L.stand.zeilen[L.stand.i]?.text : '';
                const text = zeile || (f ? [f.kuenstler, f.programm].filter(Boolean).join(' · ') : x?.artist || '');
                if (t('miniZeile').textContent !== text) t('miniZeile').textContent = text;
            }
            function miniZeigen(x, f) {
                if (!touch) return;
                t('mini').hidden = !x && !f;
                t('miniTitel').textContent = f?.titel || x?.title || '';
                const was = f ? 'fern' : x?.id || '';
                if (miniBild !== was) { miniBild = was; const c = x && !f ? cover(x, 'Mu-bild') : el('span', 'Mu-bild'); c.dataset.form = ['keks', 'klee', 'sonne', 'blume'][ton(was) % 4]; t('miniBild').replaceChildren(c); }
                const k = t('miniSpiel'), pause = (ferne()?.media || p.audio).paused;
                k.replaceChildren(zeichen(pause ? 'spiel' : 'pause', 28));
                k.setAttribute('aria-label', pause ? T('Abspielen') : T('Pause'));
                t('mini').classList.toggle('spielt', !pause);
                miniZeile();
            }
            function zurueckInApp() {
                if (menue) { menueZu(); return true; }
                if (t('suche').value) { t('suche').value = ''; bibliothek(); return true; }
                if (ansicht.art !== 'alle') { zeigen({ art: ansicht.art === 'album' ? 'alben' : 'alle' }); return true; }
                return false;
            }

            function zeit() {
                const a = ferne()?.media || p.audio, d = Number.isFinite(a.duration) ? a.duration : 0;
                if (touch) { t('mini').style.setProperty('--p', `${d ? a.currentTime / d * 100 : 0}%`); return; }
                for (const [regler, jetztN, ganz] of [[t('stelle'), t('bei'), t('laenge')], voll ? [voll.stelle, voll.bei, voll.laenge] : []]) {
                    if (!regler) continue;
                    if (!ziehtRegler) { regler.max = String(d || 1); regler.value = String(a.currentTime); }
                    regler.disabled = !d;
                    regler.style.setProperty('--p', `${d ? Number(regler.value) / d * 100 : 0}%`);
                    regler.setAttribute('aria-valuetext', `${dauer(a.currentTime) || '0:00'} / ${dauer(d) || '0:00'}`);
                    jetztN.textContent = dauer(a.currentTime) || '0:00';
                    ganz.textContent = dauer(d) || '0:00';
                }
            }
            /** Im anderen Programm erst beim Loslassen springen, sonst ginge bei jedem Ruck ein Befehl hinaus. */
            const spulen = regler => {
                an(regler, 'input', () => { ziehtRegler = true; if (!ferne()) p.audio.currentTime = Number(regler.value); zeit(); });
                an(regler, 'change', () => { const f = ferne(); if (f && ziehtRegler) f.media.currentTime = Number(regler.value); ziehtRegler = false; zeit(); });
            };
            const fernUhr = window.setInterval(() => { if (!document.hidden && ferne()) zeit(); }, 500);
            signal.addEventListener('abort', () => window.clearInterval(fernUhr), { once: true });
            function naechste() {
                const l = X.vorschau(20);
                t('folge').replaceChildren(...l.map(({ id, selbst }) => {
                    const x = lied(id), z = zeile(x, null, true);
                    if (selbst) z.append(knopf('Mu-rund', 'weg', T('Aus der Warteschlange nehmen'), () => { const vorher = X.folge; X.ausreihen(id); melden(T('„{1}“ entfernt', x.title), () => { X.folge = vorher; window.dispatchEvent(new CustomEvent('astrie-musik', { detail: { art: 'folge' } })); }); }));
                    return z;
                }));
                if (X.zufall && p.tracks.length > 1) t('folge').append(el('p', 'Mu-hinweis', T('Danach geht es zufällig weiter.')));
                else if (X.wieder === 2) t('folge').append(el('p', 'Mu-hinweis', T('Dieses Lied wird wiederholt.')));
                else if (!l.length) t('folge').append(el('p', 'Mu-hinweis', T('Danach kommt nichts mehr.')));
            }
            function reiter(text) {
                t('reiterText').setAttribute('aria-pressed', String(text));
                t('reiterFolge').setAttribute('aria-pressed', String(!text));
                t('text').hidden = !text;
                t('folge').hidden = text;
                if (text) textAnsicht.mitte(false); else naechste();
            }
            function helferKarte() {
                const H = window.MusikHelfer, f = H?.an && window.Lyrics?.an && H.stand === 'da' ? H.lied() : null, k = t('helfer');
                k.replaceChildren(el('b', '', f ? f.programm : T('Andere Programme')), f ? fremd(el('span', '', `${f.titel}${f.kuenstler ? ` · ${f.kuenstler}` : ''}`)) : el('span', '', T('Lyrics auch zu Musik von dort')));
            }
            const alles = () => { seite(); bibliothek(); spieler(); if (!t('folge').hidden) naechste(); helferKarte(); };

            // -------------------------------------------------- Vollbild
            function vollbild() {
                if (voll) { voll.zu(); return; }
                const ende = new AbortController(), v = el('section', 'Mu-voll'), von = document.activeElement;
                v.setAttribute('role', 'dialog');
                v.setAttribute('aria-modal', 'true');
                v.setAttribute('aria-label', T('Musik im Vollbild'));
                const wolke = el('div', 'Mu-wolke'), links = el('div', 'Mu-vl'), bild = el('div', 'Mu-vbild'), titel = fremd(el('h2')), wer = fremd(el('p')), reihe = el('div', 'Mu-zeit'), bei = el('span'), laenge = el('span'), stelle = el('input', 'Mu-regler'), tasten = el('div', 'Mu-tasten'), feld = el('div', 'Mu-text gross');
                stelle.type = 'range'; stelle.min = '0'; stelle.step = '0.1';
                stelle.setAttribute('aria-label', T('Stelle im Lied'));
                reihe.append(bei, stelle, laenge);
                const spiel = knopf('Mu-spiel', 'spiel', T('Abspielen'), spielen);
                tasten.append(knopf('Mu-rund leer', 'zurueck', T('Vorheriges Lied'), () => schritt(-1)), spiel, knopf('Mu-rund leer', 'vor', T('Nächstes Lied'), () => schritt(1)));
                links.append(bild, titel, wer, reihe, tasten);
                const raus = el('button', 'Mu-haupt', T('Zurück zur Musik'));
                raus.type = 'button';
                raus.addEventListener('click', () => voll.zu());
                const rechts = el('div', 'Mu-vr');
                rechts.append(feld, raus);
                v.append(wolke, links, rechts);
                document.body.append(v);
                let eigenesVollbild = false;
                voll = {
                    wolke, spiel, stelle, bei, laenge,
                    async zeigen(x, f) {
                        titel.textContent = f?.titel || x?.title || '';
                        wer.textContent = f ? fernZeile(f) : x?.artist || '';
                        bild.style.setProperty('--ton', ton(f?.titel || x?.album || x?.title || ''));
                        // Im Vollbild das Original, nicht das kleine Bild aus der Liste
                        const url = f ? (await window.MusikHelfer.cover(f))?.url || '' : x && X._bildDatei(x) ? p.coverArtUrl || await X.bild(x) : '';
                        if ((anderes()?.id || '') !== (f?.id || '')) return;
                        bild.style.backgroundImage = url ? `url("${url}")` : '';
                        bild.classList.toggle('da', Boolean(url));
                    },
                    zu() { if (!voll) return; voll = null; ende.abort(); v.remove(); if (eigenesVollbild && document.fullscreenElement) document.exitFullscreen().catch(() => {}); window.Lyrics?.takt(); if (von?.isConnected) von.focus?.(); }
                };
                spulen(stelle);
                textfeld(feld, ende.signal, () => T('Gerade läuft nichts'));
                v.addEventListener('keydown', e => {
                    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); voll.zu(); return; }
                    if (e.key === 'Tab') {                  // Fokus bleibt im Vollbild
                        const alle = [...v.querySelectorAll('button, input')].filter(n => !n.disabled), erst = alle[0], letzt = alle.at(-1);
                        if (e.shiftKey && document.activeElement === erst) { e.preventDefault(); letzt.focus(); } else if (!e.shiftKey && document.activeElement === letzt) { e.preventDefault(); erst.focus(); }
                        return;
                    }
                    tastatur(e);
                });
                document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && eigenesVollbild) { eigenesVollbild = false; voll?.zu(); } }, { signal: ende.signal });
                if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().then(() => { if (voll) eigenesVollbild = true; else document.exitFullscreen().catch(() => {}); }).catch(() => {});
                spieler();
                window.Lyrics?.takt();
                spiel.focus();
            }

            // -------------------------------------------------- Tastatur
            function tastatur(e) {
                if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input:not([type="range"]), select, textarea')) return;
                const a = ferne()?.media || p.audio, inRegler = e.target.matches('input[type="range"]');
                const tun = {
                    ' ': () => { if (e.target.closest('button')) return false; spielen(); },
                    k: () => spielen(), j: () => { a.currentTime = Math.max(0, a.currentTime - 10); }, l: () => { a.currentTime = Math.min(a.duration || 0, a.currentTime + 10); },
                    n: () => schritt(1), p: () => schritt(-1), s: () => { X.zufall = !X.zufall; }, r: () => { X.wieder = (X.wieder + 1) % 3; }, f: () => vollbild(),
                    h: () => { const x = jetzt(); if (x) herz(x); }, '/': () => { if (voll) return false; t('suche').focus(); },
                    ArrowLeft: () => { if (inRegler) return false; a.currentTime = Math.max(0, a.currentTime - 5); }, ArrowRight: () => { if (inRegler) return false; a.currentTime = Math.min(a.duration || 0, a.currentTime + 5); }
                }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
                if (!tun || tun() === false) return;
                e.preventDefault();
                e.stopPropagation();
            }

            // -------------------------------------------------- Verbinden
            const textAnsicht = touch ? { mitte() {} } : textfeld(t('text'), signal, () => T('Gerade läuft nichts'));
            an(t('suche'), 'input', bibliothek);
            an(t('suche'), 'keydown', e => { if (e.key === 'Escape' && t('suche').value) { e.stopPropagation(); t('suche').value = ''; bibliothek(); } });
            an(t('datei'), 'change', e => { const dateien = [...e.target.files]; e.target.value = ''; p.importFiles(dateien); });
            an(t('zurueck'), 'click', () => zeigen({ art: 'alben' }));
            an(t('alleabspielen'), 'click', () => { if (sichtbareIds.length) X.spielen(X.zufall ? sichtbareIds[Math.floor(Math.random() * sichtbareIds.length)] : sichtbareIds[0], sichtbareIds); });
            an(t('umbenennen'), 'click', () => { const l = X.daten.listen.find(y => y.id === ansicht.id); if (l) neueListe(l); });
            an(t('listeweg'), 'click', () => { const vorher = X.daten.listen, l = vorher.find(y => y.id === ansicht.id); if (!l) return; X.listeWeg(l.id); zeigen({ art: 'alle' }); melden(T('Liste „{1}“ gelöscht', l.name), () => X.merken({ listen: vorher })); });
            an(t('sorte'), 'change', () => X.merken({ sorte: t('sorte').value }));
            an(t('spiel'), 'click', spielen);
            an(t('vorher'), 'click', () => schritt(-1));
            an(t('nachher'), 'click', () => schritt(1));
            an(t('zufall'), 'click', () => { X.zufall = !X.zufall; });
            an(t('wieder'), 'click', () => { X.wieder = (X.wieder + 1) % 3; });
            an(t('herz'), 'click', () => { const x = jetzt(); if (x) herz(x); });
            an(t('reiterText'), 'click', () => reiter(true));
            an(t('reiterFolge'), 'click', () => reiter(false));
            an(t('vollbild'), 'click', vollbild);
            an(t('helfer'), 'click', () => window.openLyrics?.());
            an(t('spielerAuf'), 'click', () => { const auf = w.classList.toggle('spieler-auf'); t('spielerAuf').setAttribute('aria-expanded', String(auf)); if (auf && !t('text').hidden) textAnsicht.mitte(false); });
            an(t('rueckgaengig'), 'click', () => { zurueckNehmen?.(); zurueckNehmen = null; t('meldung').hidden = true; });
            spulen(t('stelle'));

            // Lautstärke wie der Regler unter Einstellungen › Audio
            const lautZeigen = () => { const v = window.Nutzerspeicher.audioSetting('playerVolume'); t('laut').value = String(v); t('laut').style.setProperty('--p', `${v}%`); };
            an(t('laut'), 'input', () => { window.Nutzerspeicher.setSetting('playerVolume', Number(t('laut').value)); p.updateVolume(); lautZeigen(); });

            // Blatt: Einschlafen, Überblenden, Tempo
            const blattZeigen = reglerBlatt(t, signal);
            const blattAuf = auf => { t('blatt').hidden = !auf; t('regler').setAttribute('aria-expanded', String(auf)); if (auf) blattZeigen(); };
            an(t('regler'), 'click', () => blattAuf(t('blatt').hidden));

            an(w, 'pointerdown', e => {
                if (menue && !menue.contains(e.target) && !menue._von.contains(e.target)) menueZu();
                if (!t('blatt').hidden && !e.target.closest('[data-mu="blatt"], [data-mu="regler"]')) blattAuf(false);
            });
            an(t('mitte'), 'scroll', () => { menueZu(); zeilenBauen(); }, { passive: true });
            const groesse = new ResizeObserver(() => zeilenBauen());
            groesse.observe(t('mitte'));
            signal.addEventListener('abort', () => groesse.disconnect(), { once: true });
            an(w, 'keydown', e => {
                if (e.key === 'Escape' && (menue || !t('blatt').hidden)) { e.stopPropagation(); const von = menue ? menue._von : t('regler'); menueZu(); blattAuf(false); von.focus(); return; }
                if (menue?.contains(e.target) && /^Arrow(Up|Down)$/.test(e.key)) { const k = [...menue.querySelectorAll('button')], i = k.indexOf(e.target); k[(i + (e.key === 'ArrowDown' ? 1 : -1) + k.length) % k.length].focus(); e.preventDefault(); return; }
                tastatur(e);
            });

            // Dateien hineinziehen
            let tiefe = 0;
            const hatDateien = e => [...(e.dataTransfer?.types || [])].includes('Files');
            an(w, 'dragenter', e => { if (hatDateien(e)) { e.preventDefault(); tiefe++; w.classList.add('zieht'); } });
            an(w, 'dragover', e => { if (hatDateien(e)) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; } });
            an(w, 'dragleave', () => { if (tiefe && !--tiefe) w.classList.remove('zieht'); });
            an(w, 'drop', e => { tiefe = 0; w.classList.remove('zieht'); if (!hatDateien(e)) return; e.preventDefault(); e.stopPropagation(); const dateien = [...e.dataTransfer.files]; if (dateien.length) p.importFiles(dateien); });

            // Zusammenfassen: Ein Import oder Liedwechsel meldet sich mehrmals.
            const geplant = new Map();
            const planen = (fn, was) => { if (geplant.has(was)) return; geplant.set(was, true); requestAnimationFrame(() => { geplant.delete(was); if (!signal.aborted) fn(); }); };
            const platzMerken = fn => { const y = t('mitte').scrollTop, id = w.contains(document.activeElement) ? document.activeElement.closest('.Mu-zeile')?.dataset.trackId : null, nr = id ? [...document.activeElement.parentElement.children].indexOf(document.activeElement) : 0; fn(); t('mitte').scrollTop = y; if (id) [...w.querySelectorAll('[data-mu="liste"] .Mu-zeile')].find(z => z.dataset.trackId === id)?.children[nr]?.focus({ preventScroll: true }); };
            an(window, 'astrie-musik', e => {
                const art = e.detail?.art;
                if (art === 'verlauf') {
                    // Nur das Nötige: Wer gerade in der Liste liest oder ein Menü offen hat, soll nichts davon merken.
                    planen(() => {
                        seite();
                        weiterhoeren();
                        const x = jetzt(), was = x && X.daten.lyrics[x.id], z = x && [...t('liste').querySelectorAll('.Mu-zeile')].find(n => n.dataset.trackId === x.id);
                        if (!z || !was) return;
                        z.querySelector('.Mu-textart')?.remove();
                        z.querySelector('.Mu-los').after(el('span', 'Mu-pille Mu-textart breit', T(TEXTART[was])));
                    }, 'verlauf');
                } else if (art === 'spiel' || art === 'folge') { spieler(); if (!t('folge').hidden) naechste(); } else planen(() => platzMerken(alles), 'alles');
            });
            for (const art of ['play', 'pause', 'loadedmetadata', 'durationchange', 'ratechange']) an(p.audio, art, spieler);
            for (const art of ['timeupdate', 'seeked']) an(p.audio, art, zeit);
            an(window, 'astrie-musikhelfer', () => { helferKarte(); spieler(); });
            an(window, 'astrie-lyrics', e => { if (!e.detail?.zeile) spieler(); else if (touch) miniZeile(); });
            an(t('miniAuf'), 'click', () => window.openMusikSpieler?.());
            // Nach oben wischen öffnet den großen Player
            if (touch) window.Touch?.wischen(t('mini'), { richtung: 'hoch', schwelle: 45, beiZug: weg => { t('mini').style.translate = `0 ${-Math.min(40, weg * 0.4)}px`; }, beiEnde: geschafft => { t('mini').style.removeProperty('translate'); if (geschafft) window.openMusikSpieler?.(); } });
            an(t('miniSpiel'), 'click', spielen);
            // Von PC auf Touch gewechselt oder zurück: Der Aufbau ist ein anderer, also neu öffnen.
            an(window, 'astrie-touch', e => { if (Boolean(e.detail?.aktiv) !== touch) window.WindowManager?.closeWindow('musik'); });
            an(window, 'astrie-account-changed', () => zeigen({ art: 'alle' }));
            signal.addEventListener('abort', window.Lyrics.zuschauen(), { once: true });

            lautZeigen();
            alles();
            const lieder = () => p.tracks.map(x => x.id).join(), gebautMit = lieder();
            p.applyVisualizerSettings();
            // War die Bibliothek schon geladen, steht alles da. Dann nicht noch einmal bauen.
            p.libraryReady?.then(() => { if (!signal.aborted) { if (lieder() !== gebautMit) alles(); X.nachlesen(); } });
        }
    };
    window.Musik = Musik;
})();
