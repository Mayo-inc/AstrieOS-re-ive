/* AstrieOS – Lyrics-Fenster: ganzer Text zum Mitlesen, Zeit verschieben, andere Fassung wählen, eigene .lrc laden (ui/Lyrics.html).
 * Gesucht und gespeichert wird in Lyrics.js. Titel und Texte sind fremd: nur textContent, und sie werden nie übersetzt. */
(() => {
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const el = (tag, klasse, text) => { const n = document.createElement(tag); if (klasse) n.className = klasse; if (text != null) n.textContent = text; return n; };
    const knopf = (klasse, text, fn) => { const k = el('button', klasse, text); k.type = 'button'; k.addEventListener('click', fn); return k; };
    const fremd = n => { n.translate = false; return n; };
    const dauer = s => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
    const komma = n => n.toLocaleString(document.documentElement.lang || 'de', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

    window.LyricsFenster = {
        mount(root, signal) {
            const L = window.Lyrics, w = root.querySelector('.Ly') || root, t = n => w.querySelector(`[data-ly="${n}"]`), an = (e, art, fn) => e.addEventListener(art, fn, { signal });
            let gezeichnet = null, zeilen = [], selbstGescrollt = 0, blatt = '';
            const ruhig = () => Boolean(window.Animationen?.ruhig?.()) || matchMedia('(prefers-reduced-motion: reduce)').matches;
            // Den Musik-Helfer gibt es nur für den PC. Am Handy kann ihn niemand starten.
            const amPc = !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
            const ab = L.zuschauen();
            signal?.addEventListener('abort', ab, { once: true });

            const leer = (titel, text, ...knoepfe) => { const d = el('div', 'Ly-leer'); d.append(el('b', '', titel), el('span', '', text), ...knoepfe); t('text').classList.remove('zeilen'); t('text').replaceChildren(d); zeilen = []; };
            const einschalten = () => { L.setzen(true); };

            function mitte(sanft) {
                const z = zeilen[L.stand.i], feld = t('text');
                if (!z) { if (L.stand.i < 0) feld.scrollTo({ top: 0, behavior: sanft && !ruhig() ? 'smooth' : 'auto' }); return; }
                feld.scrollTo({ top: z.offsetTop - feld.offsetTop - feld.clientHeight * 0.4 + z.offsetHeight / 2, behavior: sanft && !ruhig() ? 'smooth' : 'auto' });
            }
            function zeile() {
                const i = L.stand.i;
                zeilen.forEach((z, k) => { if (k === i) z.setAttribute('aria-current', 'true'); else z.removeAttribute('aria-current'); });
                // Wer gerade selbst scrollt, soll nicht weggezogen werden.
                if (performance.now() - selbstGescrollt > 4000) mitte(true);
            }
            function alles() {
                const s = L.stand, lied = s.lied;
                t('an').setAttribute('aria-checked', String(L.an));
                t('titel').textContent = lied?.titel || T('Lyrics');
                t('titel').translate = !lied;
                fremd(t('kuenstler')).textContent = [lied?.kuenstler, lied && L.programm].filter(Boolean).join(' · ');
                const mitZeit = s.art === 'zeilen', da = ['zeilen', 'text', 'instrumental', 'keine', 'fehler'].includes(s.art);
                t('fuss').hidden = !L.an;
                t('zeit').hidden = !mitZeit;
                t('andere').disabled = t('datei').disabled = !da;
                t('null').textContent = s.versatz ? `${s.versatz > 0 ? '+' : '−'}${komma(Math.abs(s.versatz))} s` : T('Passt');
                t('null').disabled = !s.versatz;
                t('hinweis').textContent = { laenge: T('Dieser Text gehört zu einer anderen Fassung des Lieds. Darum ohne Zeiten.'), ungefaehr: T('Die Länge passt nicht ganz. Verschiebe die Zeit, falls der Text daneben liegt.') }[s.hinweis]
                    || (mitZeit || s.art === 'text' ? { lrclib: T('Text von LRCLIB'), datei: T('Text aus der Musikdatei'), lrc: T('Text aus deiner Datei'), limusic: s.quelle ? T('Text aus LiMusic ({1})', s.quelle) : T('Text aus LiMusic') }[s.von] || '' : '');
                const neu = s.zeilen.length ? s.zeilen : s.art + s.text + (lied?.titel || '');
                if (gezeichnet !== neu) {
                    gezeichnet = neu;
                    const feld = t('text');
                    if (s.art === 'zeilen') {
                        zeilen = s.zeilen.map((z, i) => { const k = fremd(knopf(`Ly-zeile${z.text ? '' : ' leer'}`, z.text || '♪', () => { selbstGescrollt = 0; L.springen(i); })); return k; });
                        feld.classList.add('zeilen');
                        feld.replaceChildren(...zeilen);
                        selbstGescrollt = 0;
                        zeile();
                        mitte(false);
                    } else if (s.art === 'text') { feld.classList.remove('zeilen'); zeilen = []; feld.replaceChildren(fremd(el('p', 'Ly-nurtext', s.text))); feld.scrollTop = 0; }
                    else if (!L.an) leer(T('Lyrics zu deiner Musik'), T('AstrieOS sucht den Text zum laufenden Lied bei LRCLIB, einem freien Dienst. Dafür werden Titel, Künstler und Länge dorthin geschickt. Gefundene Texte bleiben in deinem Browser.'), knopf('haupt', T('Lyrics einschalten'), einschalten));
                    else if (s.art === 'sucht') leer(T('Suche den Text …'), lied?.titel || '');
                    else if (s.art === 'instrumental') leer(T('Ohne Gesang'), T('Dieses Lied ist instrumental.'));
                    else if (s.art === 'keine') leer(T('Kein Text gefunden'), T('Schau bei „Andere Fassung“ nach oder lade eine eigene .lrc-Datei.'));
                    else if (s.art === 'fehler') leer(T('LRCLIB antwortet nicht'), T('Bist du online?'), knopf('haupt', T('Nochmal versuchen'), () => L.neuSuchen()));
                    else leer(T('Gerade läuft nichts'), T('Spiel ein Lied im Mediaplayer oder aus „Dateien“ ab.'), ...(amPc ? [knopf('', T('Musik aus anderen Programmen'), programme)] : []));
                }
                if (blatt === 'fassung') fassungen();
            }

            // ---------------------------------------------- Blätter unten
            const offen = () => { for (const n of ['aussehen', 'effekte', 'programme']) t(n).setAttribute('aria-expanded', String(n === blatt)); };
            const auf = (name, ...inhalt) => { blatt = name; t('blatt').replaceChildren(...inhalt); t('blatt').hidden = false; offen(); };
            const zu = () => { blatt = ''; t('blatt').hidden = true; offen(); };
            const schalter = (text, wert, fn, dazu) => {
                const d = el('div', 'Ly-wahl'), k = knopf('Ly-schalter', '', () => fn(k.getAttribute('aria-checked') !== 'true')), name = el('span', '', text);
                k.append(el('span')); k.setAttribute('role', 'switch'); k.setAttribute('aria-checked', String(wert)); k.setAttribute('aria-label', text);
                if (dazu) name.append(el('small', '', dazu));
                d.append(name, k);
                return d;
            };
            let gesucht = null, sucht = false, hakt = false;
            function fassungen() {
                const s = L.stand, teile = [el('b', '', T('Andere Fassung'))];
                if (gesucht !== s.lied && s.art !== 'sucht') {
                    const lied = gesucht = s.lied;
                    sucht = true; hakt = false;
                    L.fassungen().catch(() => { if (gesucht === lied) hakt = true; }).finally(() => { if (gesucht === lied) { sucht = false; if (blatt === 'fassung') fassungen(); } });
                }
                if (sucht || s.art === 'sucht') teile.push(el('p', '', T('Suche den Text …')));
                else if (hakt) teile.push(el('p', '', T('LRCLIB antwortet nicht')));
                else if (!s.auswahl.length) teile.push(el('p', '', T('LRCLIB hat nichts zu diesem Lied.')));
                for (const k of sucht ? [] : s.auswahl) {
                    const b = knopf('Ly-fassung', '', () => { L.waehlen(k); zu(); }), dazu = [k.album, k.dauer ? dauer(k.dauer) : '', k.lrc ? T('mit Zeiten') : k.instrumental ? T('instrumental') : T('nur Text')].filter(Boolean).join(' · ');
                    b.append(fremd(el('span', '', `${k.titel} – ${k.kuenstler}`)), el('small', '', dazu));
                    b.setAttribute('aria-pressed', String(k.limusic ? s.von === 'limusic' : s.von === 'lrclib' && k.id === s.id));
                    teile.push(b);
                }
                auf('fassung', ...teile);
            }
            function aussehen(fokus = '') {
                const stil = L.stil, zeileMit = (text, wert, fn) => schalter(text, wert, x => { fn(x); aussehen(); });
                const auswahl = (text, feld, liste) => {
                    const d = el('div', 'Ly-wahl'), reihe = el('div', 'Ly-reihe'), gewaehlt = id => stil[feld] === id && !(feld === 'schrift' && stil.effekt?.schriftart);
                    reihe.setAttribute('role', 'group');
                    reihe.setAttribute('aria-label', text);
                    reihe.append(...liste.map(([id, name]) => { const k = knopf(gewaehlt(id) ? 'haupt' : '', name, () => { L.stilSetzen({ [feld]: id, ...(feld === 'schrift' ? { effekt: { ...stil.effekt, schriftart: '' } } : {}) }); aussehen(`${feld}:${id}`); }); k.dataset.wahl = `${feld}:${id}`; k.setAttribute('aria-pressed', String(gewaehlt(id))); return k; }));
                    d.append(el('span', '', text), reihe);
                    return d;
                };
                const eigene = /^#/.test(stil.farbe), farbe = auswahl(T('Farbe'), 'farbe', [['', T('Weiß')], ['akzent', T('Akzent')]]), feld = el('label', `Ly-farbe${eigene ? ' an' : ''}`, T('Eigene')), waehler = el('input');
                waehler.type = 'color';
                waehler.value = eigene ? stil.farbe : '#ffd166';
                waehler.addEventListener('input', () => { L.stilSetzen({ farbe: waehler.value }); vorschau(); feld.classList.add('an'); for (const k of farbe.querySelectorAll('button')) { k.classList.remove('haupt'); k.setAttribute('aria-pressed', 'false'); } });
                feld.append(waehler);
                farbe.lastChild.append(feld);
                const probe = el('div', 'Ly-probe'), text = el('div', 'Untertitel-lyrics'), vorschau = () => window.Untertitel.lyricsStil(text, L.stil);
                text.append(el('p', '', T('So sehen deine Lyrics aus')), el('p', '', stil.naechste ? T('und so die nächste Zeile') : ''));
                probe.setAttribute('aria-hidden', 'true');
                probe.append(text);
                vorschau();
                const rollen = t('blatt').scrollTop;
                auf('aussehen', el('b', '', T('Lyrics als Untertitel')), probe, zeileMit(T('Auf dem Bildschirm zeigen'), stil.untertitel, x => L.stilSetzen({ untertitel: x })), zeileMit(T('Nächste Zeile zeigen'), stil.naechste, x => L.stilSetzen({ naechste: x })),
                    auswahl(T('Größe'), 'groesse', [['k', T('Klein')], ['m', T('Mittel')], ['g', T('Groß')]]), auswahl(T('Platz'), 'ort', [['unten', T('Unten')], ['mitte', T('Mitte')], ['oben', T('Oben')]]), farbe,
                    auswahl(T('Hintergrund'), 'kasten', [['ohne', T('Ohne')], ['dunkel', T('Kasten')], ['glas', T('Glas')]]), auswahl(T('Schrift'), 'schrift', [['normal', T('Normal')], ['rund', T('Rund')], ['serifen', T('Serifen')], ['maschine', T('Schreibmaschine')]]),
                    auswahl(T('Zeile erscheint'), 'bewegung', [['hoch', T('Von unten')], ['blende', T('Sanft')], ['ohne', T('Sofort')]]));
                t('blatt').scrollTop = rollen;
                if (fokus) t('blatt').querySelector(`[data-wahl="${fokus}"]`)?.focus({ preventScroll: true });
            }

            const studio = window.LyricsStudio.bauen({ L, blatt: t('blatt'), signal, auf: (...inhalt) => auf('effekte', ...inhalt), offen: () => blatt === 'effekte' && w.isConnected });

            /** Musik aus YouTube Music, Spotify … über den Helfer am PC (Musik_helfer.js) */
            function programme() {
                const H = window.MusikHelfer, teile = [el('b', '', T('Musik aus anderen Programmen')), schalter(T('YouTube Music, Spotify und andere'), H.an, x => H.setzen(x), T('Läuft nichts in AstrieOS, zählt das Lied von dort.'))];
                if (H.stand === 'sucht') teile.push(el('p', '', T('Suche den Musik-Helfer … Fragt dein Browser nach Zugriff auf dieses Gerät, erlaube es.')));
                if (H.stand === 'gesperrt') teile.push(el('p', '', T('Dein Browser blockiert den Zugriff auf dieses Gerät. Erlaube ihn in den Einstellungen der Website, links neben der Adresse.')), knopf('', T('Nochmal versuchen'), () => H.jetztFragen()));
                if (H.stand === 'fehlt') {
                    const laden = el('a', 'knopf', T('Musik-Helfer laden')), reihe = el('div', 'Ly-reihe');
                    laden.href = '/Werkzeuge/Musik/astrie_musik.py'; laden.download = 'astrie_musik.py';
                    reihe.append(laden, knopf('', T('Nochmal versuchen'), () => H.jetztFragen()));
                    teile.push(el('p', '', T('Der Musik-Helfer läuft noch nicht. Das ist ein kleines Programm für Linux, denn eine Webseite darf nicht sehen, was andere Programme spielen. Lade es und starte es im Terminal:')),
                        fremd(el('code', 'Ly-befehl', 'python3 ~/Downloads/astrie_musik.py --autostart')), el('p', '', T('Liegt dein Download woanders, passe den Pfad an. Mit „--autostart“ startet er künftig von selbst.')), reihe);
                }
                if (H.stand === 'da') {
                    const p = H.programme();
                    if (!p.length) teile.push(el('p', '', T('Der Musik-Helfer ist da. Spiel jetzt in einem anderen Programm ein Lied ab.')));
                    if (H.alt) {
                        const laden = el('a', 'knopf', T('Musik-Helfer laden'));
                        laden.href = '/Werkzeuge/Musik/astrie_musik.py'; laden.download = 'astrie_musik.py';
                        teile.push(el('p', '', T('Dein Musik-Helfer ist eine ältere Fassung, damit kommt der Text oft zu spät. Beende ihn, lade den neuen und starte ihn wie beim ersten Mal.')), laden);
                    }
                    if (H.neuerNoetig) {
                        const laden = el('a', 'knopf', T('Musik-Helfer laden'));
                        laden.href = '/Werkzeuge/Musik/astrie_musik.py'; laden.download = 'astrie_musik.py';
                        teile.push(el('p', '', T('Neu: Der Musik-Helfer nimmt Texte direkt aus LiMusic, und die Tasten in AstrieOS steuern auch andere Player. Beende ihn, lade den neuen und starte ihn wie beim ersten Mal.')), laden);
                    }
                    for (const x of p) {
                        teile.push(schalter(x.anzeige, x.an, y => H.erlauben(x.name, y), x.browser ? T('Auch Titel von Videos gehen dann an LRCLIB.') : x.spielt ? T('spielt gerade') : ''));
                        if (!x.an) continue;
                        const d = el('div', 'Ly-wahl'), reihe = el('div', 'Ly-reihe'), schieben = (text, hilfe, s) => { const k = knopf('', text, () => H.versetzen(x.name, s)); k.setAttribute('aria-label', `${x.anzeige}: ${hilfe}`); return k; };
                        const null_ = schieben(x.versatz ? `${x.versatz > 0 ? '+' : '−'}${komma(Math.abs(x.versatz))} s` : T('Passt'), T('Verschiebung zurücksetzen'), 0);
                        null_.disabled = !x.versatz;
                        reihe.append(schieben(`−${komma(0.1)} s`, T('Text später zeigen'), -0.1), null_, schieben(`+${komma(0.1)} s`, T('Text früher zeigen'), 0.1));
                        const name = el('span', '', T('Zeit')); name.append(el('small', '', T('gilt für alle Lieder von dort')));
                        d.append(name, reihe);
                        teile.push(d);
                    }
                }
                // Neu gebaut wird auch, während man hier tippt: Der Fokus soll dabei bleiben.
                const vorher = t('blatt').contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
                auf('programme', ...teile);
                if (vorher) [...t('blatt').querySelectorAll('button')].find(b => b.getAttribute('aria-label') === vorher)?.focus();
            }

            an(t('an'), 'click', () => L.setzen(!L.an));
            an(t('frueher'), 'click', () => L.verschieben(0.5));
            an(t('spaeter'), 'click', () => L.verschieben(-0.5));
            an(t('null'), 'click', () => L.verschieben(0));
            an(t('andere'), 'click', () => { if (blatt === 'fassung') zu(); else { if (hakt) gesucht = null; fassungen(); } });
            an(t('aussehen'), 'click', () => { if (blatt === 'aussehen') zu(); else aussehen(); });
            an(t('effekte'), 'click', () => { if (blatt === 'effekte') zu(); else studio.zeigen(); });
            t('programme').hidden = !amPc;
            an(t('programme'), 'click', () => { if (blatt === 'programme') zu(); else programme(); });
            an(window, 'astrie-musikhelfer', () => { if (blatt === 'programme') programme(); });
            an(t('datei'), 'change', async e => {
                const datei = e.target.files[0];
                e.target.value = '';
                if (!datei) return;
                if (datei.size > 1e6 || !L.eigene(await datei.text())) t('hinweis').textContent = T('In dieser Datei steht kein Liedtext.');
            });
            for (const art of ['wheel', 'touchmove', 'keydown']) an(t('text'), art, e => { if (art !== 'keydown' || /^(Arrow|Page|Home|End)/.test(e.key)) selbstGescrollt = performance.now(); });
            an(w, 'keydown', e => { if (e.key === 'Escape' && blatt) { e.stopPropagation(); zu(); } });
            an(w, 'pointerdown', e => { if (blatt && !e.target.closest('.Ly-blatt, [data-ly="andere"], [data-ly="aussehen"], [data-ly="effekte"], [data-ly="programme"]')) zu(); });
            an(window, 'astrie-lyrics', e => { if (e.detail?.zeile) zeile(); else alles(); });
            alles();
        }
    };
})();
