/* Einstellungen eines lebendigen Wallpapers (Galerie → Zahnrad, Mods: astrie.wallpaper.einstellungen).
 *
 *   Desktop      Leiste rechts. Sie dunkelt nichts ab und sperrt nichts: Jede Änderung ist sofort am Wallpaper zu sehen.
 *   Touch        Blatt von unten, halb hoch. Am Griff ziehen: hoch = größer, runter = kleiner oder zu.
 *   Big Screen   Große Leiste rechts. ◀ ▶ ändern, LB/RB wechseln den Tab, X setzt die gewählte Zeile zurück, Y = Vorschau, B schließt.
 *
 * Solange sie offen ist, macht `ww-ansicht` auf <html> den Blick frei (Einstellungen, Fenster, Startseiten).
 * Werte, Dateien und Bedingungen liegen in Web_wallpaper.js (WebWallpaper.hilfen). Aussehen: ui/Ui_css/Wallpaper_regler.css. */
(() => {
    'use strict';
    const FARBEN = ['#ffffff', '#ff6b81', '#ff9a3d', '#ffd95a', '#4fcf8b', '#35c3d6', '#5b8cff', '#a678f0'];
    const W = () => window.WebWallpaper;
    const root = document.documentElement;
    let offen = null;                                    // { d, schliessen, tab }

    const Regler = {
        async oeffnen(id) {
            const S = window.Sicherung, N = window.Nutzerspeicher, { T, el, NAMEN, LEISTUNG, DATEIARTEN, wertVon, bedingung, einstellbar, alleWerte, zuHex, vonHex } = W().hilfen;
            const w = W()._finden(id);
            if (!S || !w?.web || S._laeuft) return;
            let paket = w.paket;
            if (!paket) try { paket = await N.ladeWebPaket(id); } catch { paket = null; }
            const liste = paket?.eigenschaften || [];
            const namen = {};                            // Regler → Name der gewählten Datei
            for (const [k, v] of Object.entries((await N.ladeWebPaket(id, '_nutzer').catch(() => null))?.dateien || {})) namen[k] = v.name;
            if (S._laeuft) return;

            const tv = Boolean(window.TVModus?.aktiv), vorher = document.activeElement;
            const d = S._dialog(w.name, T('Änderungen siehst du sofort am Wallpaper.'));
            d.huelle.classList.add('Wr');
            d.huelle.classList.toggle('Wr-tv', tv);
            d.huelle.setAttribute('aria-modal', 'false');
            d.titel.querySelector('b').translate = false;
            d.inhalt.style.overflowY = 'auto';           // so findet der Controller auch Zeilen außerhalb des Bildschirms
            const griff = el('div', 'Wr-griff');
            griff.setAttribute('aria-hidden', 'true');
            d.box.prepend(griff);
            blattZiehen(d, griff, () => S._schliessen());

            const auge = el('button', 'Sg-zu Wr-auge');
            auge.type = 'button';
            auge.title = T('Vorschau');
            auge.setAttribute('aria-label', T('Vorschau'));
            auge.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
            auge.addEventListener('click', vorschau);
            d.box.querySelector('.Sg-kopf .Sg-zu').before(auge);

            const ich = offen = { d, tab: 0, zeigen: null, gruppen: [], zuruecksetzen: null };
            root.classList.add('ww-ansicht');
            W().ansichtSetzen(true);
            window.Touch?.aktiv && window.Touch.zurueckVormerken();
            d.beimSchliessen = () => {
                if (offen !== ich) return;
                offen = null;
                root.classList.remove('ww-ansicht');
                W().ansichtSetzen(false);
                speichern();
                if (vorher?.isConnected && vorher !== document.body) window.setTimeout(() => (tv ? window.Controller?.fokussieren?.(vorher) : vorher.focus?.({ preventScroll: true })), 240);
            };

            // ---------------------------------------------------------- Werte

            // Beschriftungen aus dem Wallpaper bleiben, wie der Ersteller sie schrieb. Nur unsere eigenen werden übersetzt.
            const eigen = e => Boolean(paket?.live2d) || e.name.startsWith('_astrie_') || e.text === NAMEN[e.name];
            const beschriftung = (tag, e, text, klasse = '') => { const n = el(tag, klasse, eigen(e) ? T(text) : text); n.translate = eigen(e); return n; };
            let werte = { ...W()._werte(id) };           // was gilt (bei Mods samt ihren Startwerten)
            let eigene = { ...w.web.werte };             // was der Nutzer selbst gestellt hat – nur das wird gespeichert
            let uhr = 0;
            const speichern = () => { if (uhr) { window.clearTimeout(uhr); uhr = 0; W()._werteSpeichern(id, eigene); } };
            const spaeter = () => { window.clearTimeout(uhr); uhr = window.setTimeout(speichern, 250); };
            const standard = e => wertVon(e, w.start);
            const senden = neu => { if (W().lauf?.id === id) W().lauf.port?.postMessage({ t: 'werte', werte: neu }); };
            const zeilen = new Map();                    // Name → { zeile, zurueck }
            const bedingt = [];                          // [Name oder Element, Bedingung]
            const sichtbarkeit = () => {
                if (!bedingt.length) return;
                const alle = Object.fromEntries(liste.filter(e => e.wert !== null).map(e => [e.name, wertVon(e, werte)]));
                for (const [x, wenn] of bedingt) (typeof x === 'string' ? zeilen.get(x).zeile : x).hidden = !bedingung(wenn, alle);
            };
            const aendern = (e, wert) => {
                werte[e.name] = eigene[e.name] = wert;
                zeilen.get(e.name).zurueck.hidden = wert === standard(e);
                sichtbarkeit();
                spaeter();
                senden({ [e.name]: { value: wert } });
            };
            const einzelnZurueck = async e => {
                if (e.art === 'file' && namen[e.name]) { await W()._nutzerdatei(id, e, null).catch(() => {}); delete namen[e.name]; }
                if (e.art === 'directory' && namen[e.name]) { await W()._nutzerordner(id, e, []).catch(() => {}); delete namen[e.name]; }
                delete eigene[e.name];
                werte[e.name] = standard(e);
                const alt = zeilen.get(e.name).zeile, hatte = alt.contains(document.activeElement);
                alt.replaceWith(zeileBauen(e));
                sichtbarkeit();
                spaeter();
                senden({ [e.name]: { value: werte[e.name] } });
                const feld = zeilen.get(e.name).zeile.querySelector('.Wr-feld :is(input:not([hidden]), select, button)');
                if (hatte && feld) (tv ? window.Controller?.fokussieren?.(feld) : feld.focus({ preventScroll: true }));
            };

            // ---------------------------------------------------------- Felder

            // Am Fernseher ohne Aufklapp-Menü (Auswahl.js): ◀ ▶ blättern direkt
            const auswahl = () => { const n = el('select'); if (tv) n.dataset.aw = 'aus'; return n; };
            const FELD = {
                bool(e, wert) {
                    const n = el('input', 'Wr-schalter');
                    n.type = 'checkbox';
                    n.setAttribute('role', 'switch');
                    n.checked = wert;
                    n.addEventListener('change', () => aendern(e, n.checked));
                    return [n];
                },
                slider(e, wert) {
                    const n = el('input', 'Wr-schieber'), zahl = el('output', '', String(wert));
                    n.type = 'range';
                    Object.assign(n, { min: e.min, max: e.max, step: e.schritt });
                    n.value = wert;
                    const voll = () => n.style.setProperty('--voll', `${(n.value - e.min) / (e.max - e.min || 1) * 100}%`);
                    voll();
                    n.addEventListener('input', () => { zahl.textContent = n.value; voll(); aendern(e, Number(n.value)); });
                    return [n, zahl];
                },
                combo(e, wert) {
                    // Wenige kurze Möglichkeiten: alle zeigen, ein Tipp genügt. Am Fernseher bleibt es eine Liste, dort ändern ◀ ▶ sie.
                    if (!tv && e.optionen.length <= 4 && e.optionen.reduce((s, o) => s + o.text.length + 3, 0) <= 44) {
                        const box = el('div', 'Wr-wahl');
                        box.setAttribute('role', 'group');
                        for (const o of e.optionen) {
                            const k = beschriftung('button', e, o.text);
                            k.type = 'button';
                            k.setAttribute('aria-pressed', String(o.wert === wert));
                            k.addEventListener('click', () => { for (const x of box.children) x.setAttribute('aria-pressed', String(x === k)); aendern(e, o.wert); });
                            box.append(k);
                        }
                        return [box];
                    }
                    const n = auswahl();
                    e.optionen.forEach((o, i) => { const opt = beschriftung('option', e, o.text); opt.value = String(i); opt.selected = o.wert === wert; n.append(opt); });
                    n.addEventListener('change', () => aendern(e, e.optionen[Number(n.value)].wert));
                    return [n];
                },
                color(e, wert) {
                    const box = el('div', 'Wr-farben'), frei = el('input');
                    const zeigen = () => { for (const k of box.querySelectorAll('button')) k.setAttribute('aria-pressed', String(k.dataset.farbe === frei.value)); };
                    for (const f of FARBEN) {
                        const k = el('button');
                        k.type = 'button';
                        k.dataset.farbe = f;
                        k.style.setProperty('--f', f);
                        k.setAttribute('aria-label', f);
                        k.addEventListener('click', () => { frei.value = f; zeigen(); aendern(e, vonHex(f)); });
                        box.append(k);
                    }
                    frei.type = 'color';
                    frei.value = zuHex(wert);
                    frei.addEventListener('input', () => { zeigen(); aendern(e, vonHex(frei.value)); });
                    box.append(frei);
                    zeigen();
                    return [box];
                },
                textinput(e, wert) {
                    const n = el('input');
                    n.type = 'text';
                    n.maxLength = 2000;
                    n.value = wert;
                    n.autocomplete = 'off';
                    n.addEventListener('input', () => aendern(e, n.value));
                    return [n];
                },
                file(e, wert) {
                    const [endungen, mb] = DATEIARTEN[e.dateiart], name = el('span', 'Wr-dateiname', wert && namen[e.name] || ''), eingabe = el('input');
                    name.translate = false;
                    eingabe.type = 'file';
                    eingabe.accept = endungen.map(x => `.${x}`).join(',');
                    eingabe.hidden = true;
                    eingabe.addEventListener('change', async () => {
                        const datei = eingabe.files[0];
                        eingabe.value = '';
                        if (!datei) return;
                        if (!endungen.includes(datei.name.split('.').pop().toLowerCase())) { W()._melden(T('Diese Datei passt hier nicht. Möglich sind: {1}.', endungen.join(', '))); return; }
                        if (datei.size > mb * 1048576) { W()._melden(T('Diese Datei ist zu groß (höchstens {1} MB).', mb)); return; }
                        try {
                            const pfad = await W()._nutzerdatei(id, e, datei);
                            name.textContent = namen[e.name] = datei.name;
                            aendern(e, pfad);
                        } catch (fehler) {
                            console.error('[Wallpaper_regler]', fehler);
                            W()._melden(T('„{1}“ konnte nicht gespeichert werden.', datei.name));
                        }
                    });
                    return [name, S._knopf(T('Datei wählen'), 'leise', () => eingabe.click()), eingabe];
                },
                directory(e, wert) {
                    const MAX = 300, MAX_MB = 500, arten = [...DATEIARTEN.bild[0], ...DATEIARTEN.video[0]];
                    const name = el('span', 'Wr-dateiname', wert && namen[e.name] || ''), eingabe = el('input');
                    eingabe.type = 'file';
                    eingabe.multiple = true;
                    // Am Handy gibt es keine Ordner-Auswahl: dort mehrere Dateien auf einmal
                    if (window.Touch?.aktiv) eingabe.accept = arten.map(x => `.${x}`).join(','); else eingabe.webkitdirectory = true;
                    eingabe.hidden = true;
                    eingabe.addEventListener('change', async () => {
                        const alle = [...eingabe.files].filter(f => arten.includes(f.name.split('.').pop().toLowerCase())).sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, undefined, { numeric: true }));
                        const gab = eingabe.files.length;
                        eingabe.value = '';
                        if (!gab) return;
                        if (!alle.length) { W()._melden(T('In diesem Ordner sind keine Bilder oder Videos.')); return; }
                        let groesse = 0;
                        const passt = alle.slice(0, MAX).filter(f => (groesse += f.size) <= MAX_MB * 1048576);
                        if (passt.length < alle.length) W()._melden(T('Das sind sehr viele Dateien. Genommen werden die ersten {1}.', passt.length));
                        if (!passt.length) return;
                        try {
                            const pfad = await W()._nutzerordner(id, e, passt);
                            name.textContent = namen[e.name] = T('{1} Dateien', passt.length);
                            aendern(e, pfad);
                        } catch (fehler) {
                            console.error('[Wallpaper_regler]', fehler);
                            W()._melden(T('„{1}“ konnte nicht gespeichert werden.', e.text));
                        }
                    });
                    return [name, S._knopf(T(window.Touch?.aktiv ? 'Dateien wählen' : 'Ordner wählen'), 'leise', () => eingabe.click()), eingabe];
                }
            };
            let nr = 0;
            function zeileBauen(e) {
                const wert = wertVon(e, werte), zeile = el('div', 'Wr-zeile'), text = beschriftung('label', e, e.text), feld = el('div', 'Wr-feld'), zurueck = el('button', 'Wr-zurueck');
                zeile.dataset.art = e.art;
                zeile.dataset.name = e.name;
                feld.append(...FELD[e.art](e, wert));
                const ziel = feld.querySelector('input:not([hidden]), select') || feld.firstElementChild;
                ziel.id = text.htmlFor = `Wr-${++nr}`;
                if (ziel.matches('div')) { text.id = `Wr-t${nr}`; ziel.setAttribute('aria-labelledby', text.id); }
                zurueck.type = 'button';
                zurueck.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5v5h5M4.6 10A8 8 0 1 1 4 13.5"/></svg>';
                zurueck.title = T('Zurücksetzen');
                zurueck.setAttribute('aria-label', `${T('Zurücksetzen')}: ${e.text}`);
                zurueck.hidden = wert === standard(e);
                if (tv) zurueck.tabIndex = -1;           // dort macht es X
                zurueck.addEventListener('click', () => einzelnZurueck(e));
                zeile.append(text, zurueck, feld);
                zeilen.set(e.name, { zeile, zurueck });
                return zeile;
            }
            function leistungBauen() {
                const zeile = el('div', 'Wr-zeile'), text = el('label', '', T('Leistung (Auflösung und Bildrate)')), feld = el('div', 'Wr-feld'), wahl = auswahl();
                const jetzt = W()._finden(id)?.web?.leistung || 'auto';
                for (const [k, name] of Object.entries(LEISTUNG)) { const o = el('option', '', T(name)); o.value = k; o.selected = k === jetzt; wahl.append(o); }
                wahl.addEventListener('change', () => {
                    W()._webMerken(id, { leistung: wahl.value, stufe: undefined });
                    if (W().lauf?.id === id) { W().beenden(); W().pruefen(); }
                });
                zeile.dataset.art = 'combo';
                wahl.id = text.htmlFor = `Wr-${++nr}`;
                feld.append(wahl);
                zeile.append(text, feld);
                return zeile;
            }

            // ---------------------------------------------------------- Aufbau

            const zeichnen = () => {
                d.inhalt.replaceChildren();
                d.box.querySelector('.Wr-tabs')?.remove();
                bedingt.length = 0;
                zeilen.clear();
                const netz = W().lauf?.id === id ? [...W().lauf.gesperrt] : [];
                if (netz.length) d.inhalt.append(el('p', 'Wr-hinweis', T('Dieses Wallpaper wollte etwas aus dem Internet laden ({1}). Das ist gesperrt, darum kann etwas fehlen.', netz.join(', '))));
                if (W().lauf?.id !== id) d.inhalt.append(el('p', 'Wr-hinweis', T('Das Wallpaper läuft gerade nicht. Änderungen siehst du, sobald es läuft.')));
                // Ab drei Überschriften werden aus den Gruppen Tabs, sonst wird die Liste zu lang.
                const mitTabs = liste.filter(e => e.art === 'group' && !e.wenn).length >= 3, gruppen = ich.gruppen = [];
                let karte;
                const neueGruppe = titel => { karte = el('div', 'Wr-karte'); const feld = el('div', 'Wr-gruppe'); feld.append(karte); gruppen.push({ titel, feld }); };
                const neueKarte = () => { karte = el('div', 'Wr-karte'); gruppen.at(-1).feld.append(karte); };
                for (const e of liste) {
                    if (mitTabs && e.art === 'group' && !e.wenn) { neueGruppe(beschriftung('b', e, e.text)); continue; }
                    if (e.art !== 'text' && e.art !== 'group' && !einstellbar(e)) continue;
                    if (!gruppen.length) neueGruppe(el('b', '', T('Allgemein')));
                    if (e.art === 'text' || e.art === 'group') {
                        const n = beschriftung('p', e, e.text, e.art === 'group' ? 'Wr-titel' : 'Wr-text');
                        if (e.wenn) bedingt.push([n, e.wenn]);
                        if (!karte.childElementCount) karte.before(n); else { neueKarte(); karte.before(n); }
                        continue;
                    }
                    karte.append(zeileBauen(e));
                    if (e.wenn) bedingt.push([e.name, e.wenn]);
                }
                const leer = !gruppen.length;
                if (mitTabs || leer) neueGruppe(el('b', '', T('Leistung'))); else neueKarte();
                karte.append(leistungBauen());
                if (leer) d.inhalt.append(el('p', 'Wr-text', T('Dieses Wallpaper hat keine Einstellungen.')));
                d.inhalt.append(...gruppen.map(x => x.feld));
                if (mitTabs) tabsBauen(gruppen);
                sichtbarkeit();
            };
            function tabsBauen(gruppen) {
                const leiste = el('div', 'Wr-tabs');
                leiste.setAttribute('role', 'tablist');
                leiste.style.overflowX = 'auto';
                const knoepfe = gruppen.map(({ titel, feld }, i) => {
                    const k = el('button', 'Wr-tab', titel.textContent);
                    k.type = 'button';
                    k.translate = titel.translate;
                    k.setAttribute('role', 'tab');
                    k.addEventListener('click', () => ich.zeigen(i));
                    feld.setAttribute('role', 'tabpanel');
                    feld.setAttribute('aria-label', titel.textContent);
                    leiste.append(k);
                    return k;
                });
                ich.zeigen = (i, fokus) => {
                    ich.tab = i = (i + gruppen.length) % gruppen.length;
                    knoepfe.forEach((k, n) => { k.setAttribute('aria-selected', String(n === i)); k.classList.toggle('ist-gewaehlt', n === i); k.tabIndex = n === i ? 0 : -1; gruppen[n].feld.hidden = n !== i; });
                    d.inhalt.scrollTop = 0;
                    const k = knoepfe[i];
                    leiste.scrollTo({ left: k.offsetLeft - (leiste.clientWidth - k.offsetWidth) / 2, behavior: window.Animationen?.ruhig?.() ? 'auto' : 'smooth' });
                    if (fokus) k.focus();
                };
                leiste.addEventListener('keydown', event => {
                    const n = { ArrowRight: ich.tab + 1, ArrowLeft: ich.tab - 1, Home: 0, End: gruppen.length - 1 }[event.key];
                    if (n === undefined) return;
                    event.preventDefault();
                    ich.zeigen(n, true);
                });
                d.inhalt.before(leiste);
                ich.zeigen(Math.min(ich.tab, gruppen.length - 1));
            }
            zeichnen();

            ich.zuruecksetzen = () => {
                const name = document.activeElement?.closest?.('.Wr-zeile')?.dataset.name || window.Controller?._fokus?.closest?.('.Wr-zeile')?.dataset.name, e = liste.find(x => x.name === name);
                if (e && !zeilen.get(name).zurueck.hidden) einzelnZurueck(e);
            };
            const alles = S._knopf(T('Alles zurücksetzen'), 'leise', async () => {
                if (window.Popup && !await window.Popup.confirm(T('Alle Einstellungen von diesem Wallpaper zurücksetzen?'), { title: w.name })) return;
                window.clearTimeout(uhr);
                uhr = 0;
                eigene = {};
                werte = { ...w.start };
                for (const e of liste) if (e.art === 'directory' && namen[e.name]) W()._ordnerSenden(id, e, []);
                for (const k of Object.keys(namen)) delete namen[k];
                N._deleteWallpaperBlob(`${id}_web_nutzer`).catch(() => {});
                W()._werteSpeichern(id, eigene);
                senden(alleWerte(liste, werte));
                if (offen === ich) zeichnen();
            });
            alles.disabled = !liste.some(einstellbar);
            d.fuss.append(alles, S._knopf(T('Fertig'), 'haupt', () => S._schliessen()));
            if (tv) {
                const hilfe = window.TVModus._hinweise([['A', T('Auswählen')], ...(ich.zeigen ? [['LB/RB', T('Tab')]] : []), ['Y', T('Vorschau')], ['X', T('Zurücksetzen')], ['B', T('Schließen')]]);
                d.box.append(hilfe);
                window.setTimeout(() => offen === ich && window.Controller?.fokussieren?.(ersteZeile()), 60);
            }
        },

        offen() { return Boolean(offen); },

        /** Zurück-Taste am Handy: true = es war etwas offen */
        zurueck() {
            if (!offen) return false;
            window.Sicherung._schliessen();
            return true;
        }
    };

    /** Alles ausblenden (Ui_ruhe.js). Die Regler bleiben offen und sind danach wieder da, das Wallpaper steht solange normal. */
    const vorschau = () => window.UiRuhe.vorschau();
    window.addEventListener('astrie-ui-ruhe', event => { if (offen) root.classList.toggle('ww-ansicht', !event.detail.ruht); });

    const ersteZeile = () => offen && [...offen.d.inhalt.querySelectorAll('.Wr-feld :is(input:not([hidden]), select, button)')].find(n => n.getClientRects().length);

    /** Griff und Kopf des Blatts ziehen (nur wenn es unten klebt, siehe CSS) */
    function blattZiehen(d, griff, zu) {
        const kopf = d.box.querySelector('.Sg-kopf');
        let start = null;
        const anfang = event => {
            if (event.button || event.target.closest('button') || !griff.getClientRects().length) return;
            event.preventDefault();                       // sonst markiert die Maus Text und zieht den statt des Blatts
            start = { y: event.clientY, um: event.timeStamp, gross: d.huelle.classList.contains('gross'), id: event.pointerId };
            event.currentTarget.setPointerCapture(event.pointerId);
            d.box.style.transition = 'none';
        };
        const ziehen = event => {
            if (start?.id !== event.pointerId) return;
            const weg = event.clientY - start.y;
            d.box.style.transform = `translateY(${weg > 0 ? weg : weg / 5}px)`;
        };
        const ende = event => {
            if (start?.id !== event.pointerId) return;
            const weg = event.clientY - start.y, tempo = weg / Math.max(1, event.timeStamp - start.um), { gross } = start;
            start = null;
            d.box.style.transition = d.box.style.transform = '';
            if (event.type === 'pointercancel') return;
            if (Math.abs(weg) < 6) { if (event.currentTarget === griff) d.huelle.classList.toggle('gross'); return; }
            if (weg < -30) d.huelle.classList.add('gross');
            else if (weg > 90 || tempo > 0.6 && weg > 24) { if (gross && weg < d.box.offsetHeight * 0.5) d.huelle.classList.remove('gross'); else zu(); }
        };
        for (const n of [griff, kopf]) {
            n.addEventListener('pointerdown', anfang);
            n.addEventListener('pointermove', ziehen);
            n.addEventListener('pointerup', ende);
            n.addEventListener('pointercancel', ende);
        }
    }

    const anmelden = () => window.Controller?.ebeneAnmelden?.({
        art: 'wallpaper-regler',
        el: () => offen?.d.huelle,
        zurueck: () => { Regler.zurueck(); return true; },
        taste(name) {
            if (!offen) return false;
            if ((name === 'LB' || name === 'RB') && offen.zeigen) {
                offen.zeigen(offen.tab + (name === 'RB' ? 1 : -1));
                window.Controller.fokussieren(ersteZeile());
                return true;
            }
            if (name === 'Y') { vorschau(); return true; }
            if (name === 'X') { offen.zuruecksetzen(); return true; }
            return false;
        }
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', anmelden, { once: true }); else anmelden();
    window.WallpaperRegler = Regler;
})();
