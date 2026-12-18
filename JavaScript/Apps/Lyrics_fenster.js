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
                fremd(t('kuenstler')).textContent = lied?.kuenstler || '';
                const mitZeit = s.art === 'zeilen', da = ['zeilen', 'text', 'instrumental', 'keine', 'fehler'].includes(s.art);
                t('fuss').hidden = !L.an;
                t('zeit').hidden = !mitZeit;
                t('andere').disabled = t('datei').disabled = !da;
                t('null').textContent = s.versatz ? `${s.versatz > 0 ? '+' : '−'}${komma(Math.abs(s.versatz))} s` : T('Passt');
                t('null').disabled = !s.versatz;
                t('hinweis').textContent = { laenge: T('Dieser Text gehört zu einer anderen Fassung des Lieds. Darum ohne Zeiten.'), ungefaehr: T('Die Länge passt nicht ganz. Verschiebe die Zeit, falls der Text daneben liegt.') }[s.hinweis]
                    || (mitZeit || s.art === 'text' ? { lrclib: T('Text von LRCLIB'), datei: T('Text aus der Musikdatei'), lrc: T('Text aus deiner Datei') }[s.von] || '' : '');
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
                    else leer(T('Gerade läuft nichts'), T('Spiel ein Lied im Mediaplayer oder aus „Dateien“ ab.'));
                }
                if (blatt === 'fassung') fassungen();
            }

            // ---------------------------------------------- Blätter unten
            const auf = (name, ...inhalt) => { blatt = name; t('blatt').replaceChildren(...inhalt); t('blatt').hidden = false; t('aussehen').setAttribute('aria-expanded', String(name === 'aussehen')); };
            const zu = () => { blatt = ''; t('blatt').hidden = true; t('aussehen').setAttribute('aria-expanded', 'false'); };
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
                    b.setAttribute('aria-pressed', String(k.id === s.id));
                    teile.push(b);
                }
                auf('fassung', ...teile);
            }
            function aussehen() {
                const stil = L.stil, zeileMit = (text, wert, fn) => {
                    const d = el('div', 'Ly-wahl'), k = knopf('Ly-schalter', '', () => { fn(k.getAttribute('aria-checked') !== 'true'); aussehen(); });
                    k.append(el('span')); k.setAttribute('role', 'switch'); k.setAttribute('aria-checked', String(wert)); k.setAttribute('aria-label', text);
                    d.append(el('span', '', text), k);
                    return d;
                };
                const groesse = el('div', 'Ly-wahl'), reihe = el('div', 'Ly-reihe');
                reihe.append(...[['k', 'Klein'], ['m', 'Mittel'], ['g', 'Groß']].map(([id, name]) => { const k = knopf(stil.groesse === id ? 'haupt' : '', T(name), () => { L.stilSetzen({ groesse: id }); aussehen(); }); k.setAttribute('aria-pressed', String(stil.groesse === id)); return k; }));
                groesse.append(el('span', '', T('Größe')), reihe);
                auf('aussehen', el('b', '', T('Lyrics als Untertitel')), zeileMit(T('Unten auf dem Bildschirm zeigen'), stil.untertitel, x => L.stilSetzen({ untertitel: x })), zeileMit(T('Nächste Zeile zeigen'), stil.naechste, x => L.stilSetzen({ naechste: x })), groesse);
            }

            an(t('an'), 'click', () => L.setzen(!L.an));
            an(t('frueher'), 'click', () => L.verschieben(0.5));
            an(t('spaeter'), 'click', () => L.verschieben(-0.5));
            an(t('null'), 'click', () => L.verschieben(0));
            an(t('andere'), 'click', () => { if (blatt === 'fassung') zu(); else { if (hakt) gesucht = null; fassungen(); } });
            an(t('aussehen'), 'click', () => { if (blatt === 'aussehen') zu(); else aussehen(); });
            an(t('datei'), 'change', async e => {
                const datei = e.target.files[0];
                e.target.value = '';
                if (!datei) return;
                if (datei.size > 1e6 || !L.eigene(await datei.text())) t('hinweis').textContent = T('In dieser Datei steht kein Liedtext.');
            });
            for (const art of ['wheel', 'touchmove', 'keydown']) an(t('text'), art, e => { if (art !== 'keydown' || /^(Arrow|Page|Home|End)/.test(e.key)) selbstGescrollt = performance.now(); });
            an(w, 'keydown', e => { if (e.key === 'Escape' && blatt) { e.stopPropagation(); zu(); } });
            an(w, 'pointerdown', e => { if (blatt && !e.target.closest('.Ly-blatt, [data-ly="andere"], [data-ly="aussehen"]')) zu(); });
            an(window, 'astrie-lyrics', e => { if (e.detail?.zeile) zeile(); else alles(); });
            alles();
        }
    };
})();
