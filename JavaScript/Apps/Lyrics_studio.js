/* AstrieOS – Effekt-Studio im Lyrics-Fenster: Looks, Würfeln, Schriftart, alle Regler und Codes zum Teilen.
 * Die Effekte selbst: Medien/Lyrics_effekte.js. Die Schriften gehören dem Studio (Studio_system.js). */
window.LyricsStudio = (() => {
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const el = (tag, klasse, text) => { const n = document.createElement(tag); if (klasse) n.className = klasse; if (text != null) n.textContent = text; return n; };
    const knopf = (klasse, text, fn) => { const k = el('button', klasse, text); k.type = 'button'; k.addEventListener('click', fn); return k; };

    const LOOKS = [
        ['Karaoke', { singen: 'karaoke', rein: 'welle', raus: 'sanft', teile: 'woerter', singfarbe: '#ffd166', umriss: 3 }],
        ['Neon', { rein: 'zoom', dauer: 'neon', raus: 'sanft', leuchten: 80, verlauf: '#ff5cf0', singen: 'leuchten' }],
        ['Kino', { rein: 'unschaerfe', raus: 'sanft', teile: 'woerter', abstand: 14, tempo: 60, staerke: 60, schriftart: 'd:Google-sans' }],
        ['Anime-Opening', { rein: 'fallen', singen: 'huepfen', raus: 'wegwehen', umriss: 5, verlauf: '#ff8ac6', singfarbe: '#ffe66d', schriftart: 'd:Fredoka', neigung: -3 }],
        ['Glitch', { rein: 'glitch', raus: 'zerfallen', richtung: 'zufall', singen: 'leuchten', singfarbe: '#5cffe1', schriftart: 'd:Jetbrains-mono' }],
        ['Traum', { rein: 'unschaerfe', dauer: 'schweben', raus: 'schmelzen', leuchten: 45, verlauf: '#b7a4ff', tempo: 65 }],
        ['Bass', { rein: 'zoom', dauer: 'puls', raus: 'zoom', teile: 'zeile', bass: 170, umriss: 3 }],
        ['Pixel', { rein: 'tippen', singen: 'huepfen', raus: 'zerfallen', schriftart: 'd:Monocraft', umriss: 4, versatz: 45 }],
        ['Chaos', { rein: 'fliegen', dauer: 'regenbogen', singen: 'huepfen', raus: 'zerfallen', richtung: 'zufall', staerke: 160, leuchten: 30 }]
    ];
    const WAHL = {
        rein: ['Rein', { aus: 'Aus', tippen: 'Tippen', welle: 'Welle', fallen: 'Reinfallen', zoom: 'Zoom', drehen: '3D-Drehen', glitch: 'Glitch', unschaerfe: 'Aus Unschärfe', fliegen: 'Zusammenfliegen' }],
        singen: ['Beim Singen', { aus: 'Aus', karaoke: 'Karaoke', huepfen: 'Wort hüpft', leuchten: 'Wort leuchtet', verblassen: 'Gesungenes verblasst' }],
        dauer: ['Dauerhaft', { aus: 'Aus', schweben: 'Schweben', wackeln: 'Wackeln', puls: 'Puls im Bass', regenbogen: 'Regenbogen', neon: 'Neon-Flackern' }],
        raus: ['Raus', { aus: 'Aus', sanft: 'Sanft', zerfallen: 'Zerfallen', wegwehen: 'Wegwehen', schmelzen: 'Schmelzen', zoom: 'Zoom' }],
        teile: ['Aufteilen in', { buchstaben: 'Buchstaben', woerter: 'Wörter', zeile: 'Ganze Zeile' }],
        richtung: ['Reihenfolge', { links: 'Von links', rechts: 'Von rechts', mitte: 'Aus der Mitte', zufall: 'Zufällig' }]
    };
    const prozent = n => `${n} %`;
    const REGLER = {
        tempo: ['Tempo', 10, prozent], staerke: ['Stärke', 10, prozent], versatz: ['Verzögerung', 5, n => `${n} ms`], bass: ['Reaktion auf Bass', 10, prozent],
        leuchten: ['Leuchten', 5, prozent], umriss: ['Umriss', 1, n => String(n)], neigung: ['Neigung', 1, n => `${n}°`], abstand: ['Buchstabenabstand', 1, prozent]
    };
    const FARBE = { verlauf: ['Farbverlauf', '#ff8ac6'], singfarbe: ['Farbe beim Singen', '#ffd166'] };
    /** Was zusammen gewürfelt und festgehalten wird */
    const GRUPPEN = {
        rein: ['rein'], singen: ['singen', 'singfarbe'], dauer: ['dauer', 'bass'], raus: ['raus'],
        bewegung: ['teile', 'richtung', 'tempo', 'staerke', 'versatz'], aussehen: ['leuchten', 'umriss', 'neigung', 'abstand', 'verlauf'], schriftart: ['schriftart']
    };
    const LOOKS_MAX = 24;
    const fest = new Set();

    const eigeneLooks = () => { const l = window.Nutzerspeicher?.getSetting?.('lyricsLooks', null); return (Array.isArray(l) ? l : []).filter(x => x && typeof x.name === 'string').slice(0, LOOKS_MAX).map(x => ({ name: x.name.slice(0, 30), effekt: window.LyricsEffekte.saeubern(x.effekt) })); };
    const looksSichern = l => window.Nutzerspeicher?.setSetting?.('lyricsLooks', l.slice(0, LOOKS_MAX));

    const eins = l => l[Math.floor(Math.random() * l.length)];
    const farbe = () => { const h = Math.random() * 360, f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (0.75 - 0.25 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return `#${f(0)}${f(8)}${f(4)}`; };
    /** Zufällig, aber lesbar: Umriss, Neigung und weiter Abstand kommen nur manchmal vor. */
    function wuerfeln(alt, schriften) {
        const E = window.LyricsEffekte, manchmal = (p, fn, sonst) => (Math.random() < p ? fn() : sonst), schritt = (a, b, s) => a + s * Math.floor(Math.random() * ((b - a) / s + 1));
        const neu = {
            rein: eins(E.LISTEN.rein.slice(1)), singen: eins(E.LISTEN.singen), dauer: eins(E.LISTEN.dauer), raus: eins(E.LISTEN.raus.slice(1)), teile: eins(['buchstaben', 'buchstaben', 'woerter', 'zeile']), richtung: eins(E.LISTEN.richtung),
            tempo: schritt(60, 170, 10), staerke: schritt(50, 170, 10), versatz: schritt(15, 70, 5), bass: schritt(60, 200, 10),
            leuchten: manchmal(0.5, () => schritt(20, 90, 5), 0), umriss: manchmal(0.45, () => schritt(2, 6, 1), 0), neigung: manchmal(0.3, () => schritt(-6, 6, 1), 0), abstand: manchmal(0.3, () => schritt(2, 18, 1), 0),
            verlauf: manchmal(0.6, farbe, ''), singfarbe: manchmal(0.6, farbe, ''), schriftart: eins(schriften)
        };
        for (const g of fest) for (const k of GRUPPEN[g]) neu[k] = alt[k];
        return E.saeubern(neu);
    }

    function bauen({ L, blatt, signal, auf, offen }) {
        const E = window.LyricsEffekte, SF = () => window.StudioSystem?.Schriften;
        const an = (e, art, fn) => e.addEventListener(art, fn, { signal });
        const effekt = () => L.stil.effekt;
        let feld = null, takt = 0, nochmal = 0, nr = 0, meldung = '', schriftSuche = '', zeigen = 24, sammlung = [], laedt = '';

        // ---------------------------------------------- Vorschau: läuft auch ohne Musik
        function naechsteZeile() {
            window.clearTimeout(takt);
            if (!feld?.isConnected || !offen()) return;
            const texte = [T('So klingt dein Lied'), T('Jeder Buchstabe tanzt mit'), T('und dann alle zusammen')], ab = performance.now(), von = ++nr;
            window.Untertitel.lyricsMalen(feld, { text: texte[nr % 3], danach: '', stil: L.stil, von, dauer: 2.8, zeit: () => von + (performance.now() - ab) / 1000 });
            takt = window.setTimeout(naechsteZeile, 3000);
        }
        const nochmalZeigen = () => { window.clearTimeout(nochmal); nochmal = window.setTimeout(naechsteZeile, 250); };
        /** Regler ziehen: sofort zeigen, aber die Zeile erst neu hereinlassen, wenn die Hand ruht */
        const setzen = teil => { L.stilSetzen({ effekt: { ...effekt(), ...teil } }); nochmalZeigen(); };
        const ganz = e => { L.stilSetzen({ effekt: E.saeubern(e) }); zeichnen(); naechsteZeile(); };

        // ---------------------------------------------- Bausteine
        const schloss = gruppe => {
            const k = knopf('Ls-fest', '', () => { if (fest.has(gruppe)) fest.delete(gruppe); else fest.add(gruppe); k.setAttribute('aria-pressed', String(fest.has(gruppe))); });
            k.setAttribute('aria-pressed', String(fest.has(gruppe)));
            k.setAttribute('aria-label', T('Beim Würfeln behalten'));
            k.title = T('Beim Würfeln behalten');
            return k;
        };
        const chip = (text, gewaehlt, fn, id) => { const k = knopf(gewaehlt ? 'haupt' : '', text, fn); k.setAttribute('aria-pressed', String(gewaehlt)); if (id) k.dataset.wahl = id; return k; };
        const kopf = (text, gruppe) => { const d = el('div', 'Ls-kopf'); d.append(el('b', '', text)); if (gruppe) d.append(schloss(gruppe)); return d; };
        const auswahl = (k, gruppe) => {
            const [name, werte] = WAHL[k], d = el('div', 'Ls-teil'), reihe = el('div', 'Ly-reihe');
            reihe.setAttribute('role', 'group');
            reihe.setAttribute('aria-label', T(name));
            reihe.append(...Object.entries(werte).map(([id, text]) => chip(T(text), effekt()[k] === id, () => { setzen({ [k]: id }); zeichnen(`${k}:${id}`); }, `${k}:${id}`)));
            d.append(kopf(T(name), gruppe), reihe);
            return d;
        };
        const regler = k => {
            const [name, schritt, zeige] = REGLER[k], [, min, max] = E.ZAHLEN[k], d = el('label', 'Ls-regler'), r = el('input'), wert = el('output', '', zeige(effekt()[k]));
            Object.assign(r, { type: 'range', min, max, step: schritt, value: effekt()[k] });
            r.addEventListener('input', () => { wert.textContent = zeige(Number(r.value)); setzen({ [k]: Number(r.value) }); });
            d.append(el('span', '', T(name)), r, wert);
            return d;
        };
        const farbwahl = k => {
            const [name, start] = FARBE[k], jetzt = effekt()[k], d = el('div', 'Ly-wahl'), reihe = el('div', 'Ly-reihe'), eigene = el('label', `Ly-farbe${jetzt ? ' an' : ''}`, T('Eigene')), w = el('input'), aus = chip(T('Aus'), !jetzt, () => { setzen({ [k]: '' }); zeichnen(`${k}:aus`); }, `${k}:aus`);
            Object.assign(w, { type: 'color', value: jetzt || start });
            w.setAttribute('aria-label', T(name));
            w.addEventListener('input', () => { setzen({ [k]: w.value }); eigene.classList.add('an'); aus.classList.remove('haupt'); aus.setAttribute('aria-pressed', 'false'); });
            eigene.append(w);
            reihe.append(aus, eigene);
            d.append(el('span', '', T(name)), reihe);
            return d;
        };

        // ---------------------------------------------- Schriftart
        const schriftSetzen = id => { setzen({ schriftart: id }); schriftTeil(); };
        let schriftFeld = null;
        async function schriftTeil(fokus = false) {
            const S = SF(), ziel = schriftFeld;
            if (!S || !ziel) return;
            sammlung = await S.alle();
            if (ziel !== schriftFeld) return;
            const jetzt = effekt().schriftart, reihe = el('div', 'Ly-reihe');
            const mit = (id, name) => { const k = chip(name, jetzt === id, () => schriftSetzen(id)); k.translate = false; const f = S.familie(id); k.style.fontFamily = f ? `${f}, Google-sans, sans-serif` : ''; return k; };
            reihe.append(chip(T('Standard'), !jetzt, () => schriftSetzen('')), ...S.DABEI.map(f => mit(f.id, f.name)), ...sammlung.map(f => mit(f.schrift, f.name)));
            const datei = el('label', 'Ly-datei', T('Schriftdatei laden')), wahl = el('input');
            Object.assign(wahl, { type: 'file', accept: '.ttf,.otf,.woff,.woff2' });
            wahl.addEventListener('change', async () => { try { const id = await S.dateiHinzufuegen(wahl.files[0]); meldung = ''; schriftSetzen(id); } catch (fehler) { meldung = fehler.message; schriftTeil(); } });
            datei.append(wahl);
            reihe.append(datei);
            const teile = [reihe];
            if (!S.googleErlaubt()) teile.push(el('p', '', T('Über 1.000 weitere Schriften gibt es bei Google Fonts. Google sieht dabei deine IP-Adresse. Gewählte Schriften liegen danach lokal.')), knopf('', T('Google Fonts erlauben'), () => { S.googleErlauben(true); schriftTeil(true); }));
            else {
                const suche = el('input', 'Ls-suche'), liste = el('div', 'Ls-schriften');
                Object.assign(suche, { type: 'search', placeholder: T('Google Fonts durchsuchen …'), value: schriftSuche });
                suche.setAttribute('aria-label', T('Google Fonts durchsuchen …'));
                suche.addEventListener('input', () => { schriftSuche = suche.value; zeigen = 24; fuellen(); });
                teile.push(suche, liste);
                const sicht = new IntersectionObserver(l => l.forEach(x => { if (!x.isIntersecting) return; sicht.unobserve(x.target); const n = x.target.dataset.name; S.googleVorschau(n, n).then(ok => { if (ok) x.target.style.fontFamily = `"AsV ${n}", Google-sans, sans-serif`; }); }), { root: liste });
                const fuellen = async () => {
                    const s = schriftSuche.trim().toLowerCase(), da = new Set(sammlung.map(f => f.schrift)), treffer = (await S.googleListe()).filter(f => !da.has(`g:${f[0]}`) && (!s || f[0].toLowerCase().includes(s)));
                    sicht.disconnect();
                    liste.replaceChildren(...treffer.slice(0, zeigen).map(([name, , gewichte]) => {
                        const k = knopf('Ls-schrift', laedt === name ? T('Lädt …') : name, async () => {
                            if (laedt) return;
                            laedt = name; k.textContent = T('Lädt …');
                            try { await S.googleHolen(name, gewichte); meldung = ''; laedt = ''; schriftSetzen(`g:${name}`); } catch (fehler) { laedt = ''; meldung = fehler instanceof TypeError ? T('Google Fonts ist nicht erreichbar. Bist du online?') : fehler.message; schriftTeil(); }
                        });
                        k.dataset.name = name; k.translate = false;
                        sicht.observe(k);
                        return k;
                    }), ...(treffer.length > zeigen ? [knopf('', T('Mehr zeigen'), () => { zeigen += 48; fuellen(); })] : []), ...(treffer.length ? [] : [el('p', '', T('Keine Schrift gefunden.'))]));
                };
                fuellen();
                if (fokus) window.setTimeout(() => suche.focus({ preventScroll: true }));
            }
            if (meldung) { const p = el('p', 'Ls-meldung', meldung); p.setAttribute('role', 'status'); teile.push(p); }
            ziel.replaceChildren(...teile);
        }

        // ---------------------------------------------- Looks und Codes
        function looks() {
            const jetzt = JSON.stringify(effekt()), reihe = el('div', 'Ly-reihe'), eigene = eigeneLooks();
            const gleich = e => JSON.stringify(E.saeubern(e)) === jetzt;
            reihe.append(chip(T('Ohne Effekte'), gleich({}), () => ganz({}), 'look:'), ...LOOKS.map(([name, e]) => chip(T(name), gleich(e), () => ganz(e), `look:${name}`)));
            eigene.forEach((x, i) => {
                const d = el('span', 'Ls-eigen'), k = chip(x.name, gleich(x.effekt), () => ganz(x.effekt)), weg = knopf('', '×', () => { const l = eigeneLooks(); l.splice(i, 1); looksSichern(l); zeichnen(); });
                k.translate = false;
                weg.setAttribute('aria-label', T('„{1}“ löschen', x.name));
                d.append(k, weg);
                reihe.append(d);
            });
            return reihe;
        }
        function teilen() {
            const d = el('div', 'Ls-teil'), name = el('input', 'Ls-suche'), code = el('input', 'Ls-suche'), r1 = el('div', 'Ls-zeile'), r2 = el('div', 'Ls-zeile'), sag = el('p', 'Ls-meldung');
            sag.setAttribute('role', 'status');
            Object.assign(name, { type: 'text', maxLength: 30, placeholder: T('Name für deinen Look') });
            name.setAttribute('aria-label', T('Name für deinen Look'));
            const sichern = () => {
                const l = eigeneLooks(), n = name.value.trim();
                if (!n) { name.focus(); return; }
                const alt = l.findIndex(x => x.name === n);
                if (alt < 0 && l.length >= LOOKS_MAX) { sag.textContent = T('Mehr als {1} eigene Looks gehen nicht. Lösche erst einen.', LOOKS_MAX); return; }
                if (alt < 0) l.push({ name: n, effekt: effekt() }); else l[alt].effekt = effekt();
                looksSichern(l);
                zeichnen();
            };
            name.addEventListener('keydown', e => { if (e.key === 'Enter') sichern(); });
            r1.append(name, knopf('', T('Look speichern'), sichern));
            Object.assign(code, { type: 'text', placeholder: T('Code einfügen'), spellcheck: false });
            code.setAttribute('aria-label', T('Code einfügen'));
            code.addEventListener('input', () => { const e = E.ausCode(code.value); if (e) ganz(e); else sag.textContent = code.value.trim() ? T('Das ist kein gültiger Look-Code.') : ''; });
            r2.append(code, knopf('', T('Code kopieren'), async () => {
                const c = E.code(effekt());
                try { await navigator.clipboard.writeText(c); sag.textContent = effekt().schriftart.startsWith('f:') ? T('Kopiert. Deine eigene Schriftdatei ist nicht dabei.') : T('Kopiert.'); } catch { code.value = c; code.select(); sag.textContent = T('Kopieren ging nicht. Der Code steht jetzt im Feld.'); }
            }));
            d.append(kopf(T('Speichern und teilen')), r1, r2, sag);
            return d;
        }

        function zeichnen(fokus = '') {
            const rollen = blatt.scrollTop, oben = el('div', 'Ls-oben');
            if (!feld) {
                feld = el('div', 'Untertitel-lyrics');
                feld.append(el('p'), el('p'));
                feld.setAttribute('aria-hidden', 'true');
            }
            const probe = el('div', 'Ly-probe'), knoepfe = el('div', 'Ls-zeile');
            probe.append(feld);
            const wurf = knopf('haupt', `🎲 ${T('Würfeln')}`, () => { const S = SF(); ganz(wuerfeln(effekt(), ['', '', ...(S?.DABEI || []).map(f => f.id), ...sammlung.map(f => f.schrift)])); blatt.querySelector('.Ls-oben .haupt')?.focus({ preventScroll: true }); });
            knoepfe.append(wurf, knopf('', T('Nochmal zeigen'), naechsteZeile));
            oben.append(probe, knoepfe);
            schriftFeld = el('div', 'Ls-teil');
            const schrift = el('div'), bewegung = el('div', 'Ls-teil'), aussehen = el('div', 'Ls-teil');
            schrift.append(kopf(T('Schriftart'), 'schriftart'), schriftFeld);
            bewegung.append(kopf(T('Bewegung'), 'bewegung'), regler('tempo'), regler('staerke'), regler('versatz'));
            aussehen.append(kopf(T('Aussehen'), 'aussehen'), regler('leuchten'), regler('umriss'), regler('neigung'), regler('abstand'), farbwahl('verlauf'));
            const dauer = auswahl('dauer', 'dauer'), singen = auswahl('singen', 'singen');
            if (effekt().dauer === 'puls') dauer.append(regler('bass'), el('p', '', T('Den Bass hört AstrieOS nur bei Musik, die hier läuft. Bei anderen Programmen pulsiert der Text mit den Wörtern.')));
            if (effekt().singen !== 'aus') singen.append(farbwahl('singfarbe'), el('p', '', T('Die meisten Texte haben nur Zeiten pro Zeile. Wann ein Wort dran ist, wird dann geschätzt.')));
            const L1 = L.stil, hinweise = [];
            if (E.ruhig()) hinweise.push(el('p', 'Ls-meldung', T('Animationen sind auf „Ruhig“ gestellt. Darum bewegt sich hier nichts.')));
            if (!L1.untertitel || !L.an) hinweise.push(el('p', 'Ls-meldung', T('Die Lyrics sind auf dem Bildschirm gerade ausgeschaltet. Hier siehst du nur die Vorschau.')));
            auf(oben, ...hinweise, kopf(T('Looks')), looks(), schrift, auswahl('rein', 'rein'), singen, dauer, auswahl('raus', 'raus'), bewegung, auswahl('teile'), auswahl('richtung'), aussehen, teilen());
            schriftTeil();
            blatt.scrollTop = rollen;
            if (fokus) blatt.querySelector(`[data-wahl="${fokus}"]`)?.focus({ preventScroll: true });
        }

        an(window, 'astrie-animationen', () => { if (offen()) zeichnen(); });
        an(window, 'astrie-studio-schriften', () => { if (offen()) schriftTeil(); });
        signal?.addEventListener('abort', () => { window.clearTimeout(takt); window.clearTimeout(nochmal); }, { once: true });
        return { zeigen() { meldung = ''; zeichnen(); blatt.scrollTop = 0; naechsteZeile(); } };
    }
    return { bauen, wuerfeln, LOOKS };
})();
