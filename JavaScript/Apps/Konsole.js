/* Konsole – Terminal im Stil von kitty, mit Arch-Gefühl. Shell und Befehle: Konsole_befehle.js (ash).
 * Vorlage: Mockup „Design 3 + 2 · Zenit“ (Dezember 2026): rahmenlose Bereiche, Tabs unten, Powerline-Prompt.
 *
 * Desktop: Tabs mit mehreren Bereichen (Layouts wie kitty: tall, grid, stack, nebeneinander).
 *          Strg zweimal tippen öffnet das Konsolen-Menü (Vorstufe der Zenit-Taste): Enter teilen, T Tab, W/Q schließen,
 *          ←/→ bzw. H/L Fokus, Tab nächster Tab, 1–9 Tab, Y Layout, +/− Schrift. Strg+Umschalt+Enter teilt direkt (wie kitty).
 *          Bewusst keine Alt-, Super- oder F-Tasten: die belegt oft der echte Fenster-Manager (Hyprland, mangowm …).
 * Handy:   Tabs als Chips oben, Zusatztasten über der Tastatur (⁂ Esc Tab Strg ↑ ↓ ← → | ~ /), ⁂ öffnet das Menü
 *          als Blatt. Wischen wechselt den Tab, zwei Finger ändern die Schriftgröße.
 * Speicher: Verlauf und Schriftgröße in der Einstellung „konsole“ (pro Konto). */
(() => {
    const Shell = () => window.KonsoleShell;
    const T = text => window.Sprache?.t?.(text) ?? text;
    const EINSTELLUNG = 'konsole';
    const MAX_ZEILEN = 4000;
    const MAX_VERLAUF = 500;
    const LAYOUTS = ['tall', 'grid', 'nebeneinander', 'stack'];
    const LAYOUT_NAME = { tall: 'tall', grid: 'grid', nebeneinander: 'nebeneinander', stack: 'stack' };
    const DOPPEL_STRG_MS = 380;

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
    const klemmen = (x, a, b) => Math.min(b, Math.max(a, x));

    /** Segmente [[text, klasse], …] oder Text → Zeilen-Element */
    const zeileBauen = (segmente, klasse = '') => {
        const z = el('div', `Ks-z${klasse ? ` ${klasse}` : ''}`);
        if (!Array.isArray(segmente)) segmente = [[String(segmente ?? ''), '']];
        if (!segmente.length) segmente = [['', '']];
        segmente.forEach(([text, k]) => {
            if (text === '' && segmente.length > 1) return;
            z.append(k ? el('span', k, text) : document.createTextNode(text));
        });
        if (!z.textContent) z.append('​'); // leere Zeile behält ihre Höhe
        return z;
    };

    let naechsteId = 1;

    const Konsole = {
        /** eingebettet (z. B. in Astrie Code): { cwd: [segs], leer: () => … } – kein eigenes Fenster, kein Fenstertitel */
        async mount(root, signal, eingebettet = null) {
            const app = root.querySelector('.Ks');
            if (!app) return undefined;
            if (!window.KonsoleShell) await window.AstrieRuntime?.loadScript?.('/JavaScript/Apps/Konsole_befehle.js');
            const q = name => app.querySelector(`[data-ks="${name}"]`);
            const gespeichert = window.Nutzerspeicher?.getSetting?.(EINSTELLUNG, null) || {};
            const s = {
                app, q, signal,
                tabs: [], aktiv: null,
                verlauf: Array.isArray(gespeichert.verlauf) ? gespeichert.verlauf.slice(-MAX_VERLAUF).map(String) : [],
                schrift: klemmen(Number(gespeichert.schrift) || 14, 9, 30),
                layout: LAYOUTS.includes(gespeichert.layout) ? gespeichert.layout : 'tall',
                handy: false, strgFest: false, altFest: false,
                eingebettet,
                strg: { runter: 0, letztesHoch: 0, andere: false }
            };
            app._konsole = s; // zum Nachsehen in den DevTools
            app.classList.toggle('eingebettet', Boolean(eingebettet));
            app.style.setProperty('--ks-schrift', `${s.schrift}px`);
            this._leisteBinden(s);
            this._tastenBauen(s);
            window.addEventListener('astrie-kuerzel', () => this._tastenBauen(s), { signal: s.signal });
            this._menueBinden(s);
            this._gestenBinden(s);

            const groesse = new ResizeObserver(() => this._groesse(s));
            groesse.observe(app);
            signal.addEventListener('abort', () => {
                groesse.disconnect();
                s.tabs.forEach(tab => tab.bereiche.forEach(b => this._bereichBeenden(b)));
                this._speichern(s);
            });

            this.neuerTab(s);
            this._groesse(s);
            return undefined;
        },

        // ------------------------------------------------------------------ Speichern

        _speichern(s) {
            window.Nutzerspeicher?.setSetting?.(EINSTELLUNG, { verlauf: s.verlauf.slice(-MAX_VERLAUF), schrift: s.schrift, layout: s.layout });
        },
        _speichernSpaeter(s) {
            clearTimeout(s.speichernTimer);
            s.speichernTimer = setTimeout(() => this._speichern(s), 600);
        },

        // ------------------------------------------------------------------ Tabs & Bereiche

        neuerTab(s) {
            if (s.tabs.length >= 9) return this._hinweis(s, T('Höchstens 9 Tabs'));
            const tab = { id: naechsteId++, bereiche: [], aktiv: null, layout: s.layout, el: el('div', 'Ks-tab') };
            tab.el.dataset.layout = tab.layout;
            s.q('flaeche').append(tab.el);
            s.tabs.push(tab);
            this.neuerBereich(s, tab);
            this.tabWaehlen(s, tab);
            return tab;
        },

        tabWaehlen(s, tab) {
            if (!tab) return;
            s.aktiv = tab;
            s.tabs.forEach(t => { t.el.hidden = t !== tab; });
            this._leisteRendern(s);
            this.fokus(s, tab.aktiv);
        },

        tabSchliessen(s, tab = s.aktiv) {
            [...tab.bereiche].forEach(b => this._bereichBeenden(b));
            tab.el.remove();
            const i = s.tabs.indexOf(tab);
            s.tabs.splice(i, 1);
            if (!s.tabs.length) {
                if (!s.eingebettet) return this._fensterZu();
                this.neuerTab(s); // eingebettet: nie leer, die IDE klappt das Terminal nur weg
                return s.eingebettet.leer?.();
            }
            this.tabWaehlen(s, s.tabs[Math.max(0, i - 1)]);
        },

        neuerBereich(s, tab = s.aktiv, von = null) {
            if (tab.bereiche.length >= 6) return this._hinweis(s, T('Höchstens 6 Bereiche pro Tab'));
            const b = {
                id: naechsteId++, tab,
                el: el('section', 'Ks-bereich'),
                aus: el('div', 'Ks-aus'),
                zeileEl: el('div', 'Ks-z Ks-eingabe'),
                ein: el('textarea', 'Ks-ein'),
                sitzung: Shell().sitzung(s.verlauf),
                text: '', modus: 'shell', laeuft: false, abbruch: null,
                verlaufPos: -1, entwurf: '', frage: null, taste: null, lua: null, titel: ''
            };
            if (von) { b.sitzung.cwd = [...von.sitzung.cwd]; }
            else if (s.eingebettet?.cwd?.length) { b.sitzung.cwd = [...s.eingebettet.cwd]; }
            b.sitzung.verlaufGeaendert = () => this._speichernSpaeter(s);
            b.el.setAttribute('translate', 'no');
            b.aus.setAttribute('role', 'log');
            b.aus.setAttribute('aria-live', 'polite');
            b.ein.setAttribute('autocapitalize', 'off');
            b.ein.setAttribute('autocomplete', 'off');
            b.ein.setAttribute('autocorrect', 'off');
            b.ein.setAttribute('spellcheck', 'false');
            b.ein.setAttribute('aria-label', T('Befehl eingeben'));
            b.ein.rows = 1;
            b.aus.append(b.zeileEl);
            b.el.append(b.aus, b.ein);
            const index = von ? tab.bereiche.indexOf(von) + 1 : tab.bereiche.length;
            tab.bereiche.splice(index, 0, b);
            tab.el.insertBefore(b.el, tab.bereiche[index + 1]?.el || null);
            this._bereichBinden(s, b);
            this._layout(s, tab);
            if (tab.bereiche.length === 1 && s.tabs.length <= 1) this._begruessung(b);
            this._prompt(s, b);
            this.fokus(s, b);
            return b;
        },

        bereichSchliessen(s, b) {
            const tab = b.tab;
            this._bereichBeenden(b);
            const i = tab.bereiche.indexOf(b);
            tab.bereiche.splice(i, 1);
            b.el.remove();
            if (!tab.bereiche.length) return this.tabSchliessen(s, tab);
            this._layout(s, tab);
            this.fokus(s, tab.bereiche[Math.max(0, i - 1)]);
        },

        _bereichBeenden(b) {
            b.abbruch?.abort();
            b.lua?.worker?.terminate();
            b.lua = null;
        },

        _fensterZu() {
            const win = window.WindowManager?.windows?.konsole;
            if (win) window.WindowManager.closeWindow(win.id);
        },

        fokus(s, b) {
            if (!b) return;
            const tab = b.tab;
            tab.aktiv = b;
            tab.bereiche.forEach(x => x.el.classList.toggle('aktiv', x === b));
            if (tab.layout === 'stack' || s.handy) this._layout(s, tab);
            if (s.aktiv === tab && !s.q('menue').hidden) return;
            // Am Handy nur fokussieren, wenn die Tastatur ohnehin schon offen ist (sonst springt sie bei jedem Tab-Wechsel auf)
            if (!s.handy || document.activeElement?.classList?.contains('Ks-ein')) b.ein.focus({ preventScroll: true });
            this._leisteRendern(s);
        },

        fokusWechseln(s, richtung) {
            const tab = s.aktiv;
            const i = tab.bereiche.indexOf(tab.aktiv);
            this.fokus(s, tab.bereiche[(i + richtung + tab.bereiche.length) % tab.bereiche.length]);
        },

        layoutWechseln(s) {
            const tab = s.aktiv;
            tab.layout = LAYOUTS[(LAYOUTS.indexOf(tab.layout) + 1) % LAYOUTS.length];
            s.layout = tab.layout;
            this._speichernSpaeter(s);
            this._layout(s, tab);
            this._leisteRendern(s);
            this._hinweis(s, `${T('Layout')}: ${LAYOUT_NAME[tab.layout]}`);
        },

        /** Bereiche anordnen wie die kitty-Layouts */
        _layout(s, tab) {
            const n = tab.bereiche.length;
            const layout = s.handy ? 'stack' : tab.layout;
            tab.el.dataset.layout = layout;
            const st = tab.el.style;
            st.gridTemplateColumns = st.gridTemplateRows = '';
            tab.bereiche.forEach(b => { b.el.style.gridArea = ''; b.el.hidden = false; });
            if (layout === 'stack' || n === 1) {
                tab.bereiche.forEach(b => { b.el.hidden = b !== tab.aktiv && n > 1; b.el.style.gridArea = '1 / 1'; });
                if (!tab.aktiv) tab.bereiche[0].el.hidden = false;
                return;
            }
            if (layout === 'nebeneinander') {
                st.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
                st.gridTemplateRows = '1fr';
                tab.bereiche.forEach((b, i) => { b.el.style.gridArea = `1 / ${i + 1}`; });
            } else if (layout === 'grid') {
                const spalten = Math.ceil(Math.sqrt(n));
                const reihen = Math.ceil(n / spalten);
                st.gridTemplateColumns = `repeat(${spalten}, minmax(0, 1fr))`;
                st.gridTemplateRows = `repeat(${reihen}, minmax(0, 1fr))`;
                tab.bereiche.forEach((b, i) => {
                    const letzte = i === n - 1;
                    const reihe = Math.floor(i / spalten) + 1;
                    const spalte = (i % spalten) + 1;
                    // letzter Bereich füllt eine angefangene Reihe auf
                    b.el.style.gridArea = letzte && spalte < spalten ? `${reihe} / ${spalte} / ${reihe + 1} / ${spalten + 1}` : `${reihe} / ${spalte}`;
                });
            } else { // tall: der erste groß links, die anderen rechts untereinander
                st.gridTemplateColumns = 'minmax(0, 3fr) minmax(0, 2fr)';
                st.gridTemplateRows = `repeat(${n - 1}, minmax(0, 1fr))`;
                tab.bereiche.forEach((b, i) => { b.el.style.gridArea = i === 0 ? `1 / 1 / ${n} / 2` : `${i} / 2`; });
            }
        },

        // ------------------------------------------------------------------ Ausgabe

        _zeile(b, segmente, klasse) {
            const z = zeileBauen(segmente, klasse);
            b.aus.insertBefore(z, b.zeileEl);
            this._kuerzen(b);
            this._runter(b);
            return z;
        },

        _kuerzen(b) {
            let zuviel = b.aus.childElementCount - MAX_ZEILEN;
            while (zuviel-- > 0 && b.aus.firstElementChild !== b.zeileEl) b.aus.firstElementChild.remove();
        },

        _runter(b, immer = false) {
            const a = b.aus;
            if (immer || b.ganzUnten !== false) a.scrollTop = a.scrollHeight;
        },

        _begruessung(b) {
            this._zeile(b, [['AstrieOS ', 'k-akzent fett'], [`re:ive ${window.ASTRIEOS_VERSION || ''} · ash`, 'k-leise']]);
            this._zeile(b, [[T('help zeigt alle Befehle · astriefetch für Infos · Strg zweimal = Menü'), 'k-leise']]);
            this._zeile(b, '');
        },

        /** io-Objekt für die Shell (Ausgabe in diesen Bereich) */
        _io(s, b, signal) {
            const self = this;
            return {
                signal,
                stdin: null,
                zeile: (seg, k) => self._zeile(b, seg, k),
                fehler: text => self._zeile(b, [[String(text), 'k-rot']]),
                raster: eintraege => {
                    const z = el('div', 'Ks-z Ks-raster');
                    const breite = Math.max(...eintraege.map(e => [...e[0]].length)) + 2;
                    z.style.setProperty('--spalte', `${breite}ch`);
                    eintraege.forEach(([text, k]) => z.append(el('span', k, text)));
                    b.aus.insertBefore(z, b.zeileEl);
                    self._runter(b);
                },
                block: () => {
                    const box = el('div', 'Ks-block');
                    b.aus.insertBefore(box, b.zeileEl);
                    return {
                        setzen: zeilen => {
                            box.replaceChildren(...zeilen.map(z => zeileBauen(z)));
                            self._runter(b);
                        }
                    };
                },
                frage: text => self._frage(s, b, [[text, 'fett']], signal),
                taste: ms => self._taste(b, ms, signal),
                ui: {
                    leeren: () => self.leeren(b),
                    schliessen: () => setTimeout(() => self.bereichSchliessen(s, b), 0),
                    lua: opt => self._lua(s, b, opt, signal),
                    oeffneDatein: ordnerId => self._dateinOeffnen(ordnerId)
                }
            };
        },

        leeren(b) {
            while (b.aus.firstElementChild && b.aus.firstElementChild !== b.zeileEl) b.aus.firstElementChild.remove();
            b.aus.scrollTop = 0;
        },

        async _dateinOeffnen(ordnerId) {
            await window.openDateinWindow?.();
            const dm = window.Dateinmanager;
            if (dm && ordnerId) {
                dm.folderId = ordnerId;
                dm.inTrash = false;
                try { await dm.refresh(); } catch { /* Fenster noch nicht bereit */ }
            }
        },

        // ------------------------------------------------------------------ Eingabezeile

        _promptSegmente(b) {
            if (b.frage) return b.frage.prompt;
            const sz = b.sitzung;
            const ort = Shell().FS.text(sz.cwd);
            return [
                [`${sz.vars.USER || 'gast'}@astrie`, 'Ks-pl'],
                [ort, 'Ks-pl2'], [' ', ''],
                [sz.code === 0 || sz.code === 130 ? '› ' : `${sz.code} › `, sz.code === 0 || sz.code === 130 ? 'k-rosa fett' : 'k-rot fett']
            ];
        },

        _prompt(s, b) {
            b.text = '';
            b.ein.value = '';
            b.verlaufPos = -1;
            b.zeileEl.hidden = false;
            this._eingabeZeichnen(b);
            this._runter(b, true);
            this._titel(s);
        },

        _eingabeZeichnen(b) {
            const z = b.zeileEl;
            const wert = b.ein.value;
            const pos = b.ein.selectionStart ?? wert.length;
            const prompt = this._promptSegmente(b);
            z.replaceChildren();
            prompt.forEach(([text, k]) => z.append(el('span', k, text)));
            const geheim = b.frage?.geheim;
            const zeig = t => (geheim ? '•'.repeat(t.length) : t);
            z.append(document.createTextNode(zeig(wert.slice(0, pos))));
            z.append(el('span', 'Ks-cursor', zeig(wert[pos] || ' ')));
            z.append(document.createTextNode(zeig(wert.slice(pos + 1))));
        },

        _abschicken(s, b) {
            const zeile = b.ein.value.replace(/\r?\n/g, ' ');
            // Eingabezeile als feste Ausgabe stehen lassen
            const fest = zeileBauen([...this._promptSegmente(b), [b.frage?.geheim ? '' : zeile, '']]);
            b.aus.insertBefore(fest, b.zeileEl);
            b.ein.value = '';
            if (b.frage) {
                const f = b.frage;
                b.frage = null;
                if (f.verlauf && zeile.trim()) f.verlauf.push(zeile);
                b.zeileEl.hidden = true;
                f.ok(zeile);
                return;
            }
            if (!zeile.trim()) { this._prompt(s, b); return; }
            if (s.verlauf[s.verlauf.length - 1] !== zeile && !/^\s/.test(zeile)) {
                s.verlauf.push(zeile);
                if (s.verlauf.length > MAX_VERLAUF) s.verlauf.splice(0, s.verlauf.length - MAX_VERLAUF);
                this._speichernSpaeter(s);
            }
            this._ausfuehren(s, b, zeile);
        },

        async _ausfuehren(s, b, zeile) {
            b.laeuft = true;
            b.titel = zeile.trim().split(/\s+/)[0];
            b.zeileEl.hidden = true;
            b.abbruch = new AbortController();
            this._leisteRendern(s);
            this._titel(s);
            try {
                await Shell().ausfuehren(b.sitzung, zeile, this._io(s, b, b.abbruch.signal));
            } catch (fehler) {
                this._zeile(b, [[`ash: ${fehler.message || fehler}`, 'k-rot']]);
            }
            b.laeuft = false;
            b.abbruch = null;
            b.frage = null;
            b.taste = null;
            if (!b.el.isConnected) return;
            this._prompt(s, b);
            this._leisteRendern(s);
        },

        /** Eine Zeile in der Konsole abfragen (apk: „Fortfahren? [J/n]“, Lua-Eingabe) */
        _frage(s, b, prompt, signal, extra = {}) {
            return new Promise((ok, nein) => {
                if (signal?.aborted) return nein(new (Shell().Abbruch)());
                b.frage = { prompt, ok, nein, ...extra };
                b.ein.value = '';
                b.zeileEl.hidden = false;
                this._eingabeZeichnen(b);
                this._runter(b, true);
                signal?.addEventListener('abort', () => {
                    if (b.frage?.ok === ok) { b.frage = null; b.zeileEl.hidden = true; nein(new (Shell().Abbruch)()); }
                }, { once: true });
            });
        },

        /** Auf eine Taste warten (top: q beendet). Nach ms ohne Taste: null. */
        _taste(b, ms, signal) {
            return new Promise((ok, nein) => {
                if (signal?.aborted) return nein(new (Shell().Abbruch)());
                const fertig = wert => { clearTimeout(t); if (b.taste === fertig) b.taste = null; ok(wert); };
                const t = setTimeout(() => fertig(null), ms);
                b.taste = fertig;
                signal?.addEventListener('abort', () => { clearTimeout(t); if (b.taste === fertig) b.taste = null; nein(new (Shell().Abbruch)()); }, { once: true });
            });
        },

        _abbrechen(s, b) {
            if (b.laeuft) {
                this._zeile(b, [['^C', 'k-leise']]);
                b.lua?.worker && b.lua.laeuft && this._luaNeu(b);
                b.abbruch?.abort();
                return;
            }
            const fest = zeileBauen([...this._promptSegmente(b), [b.ein.value, ''], ['^C', 'k-leise']]);
            b.aus.insertBefore(fest, b.zeileEl);
            b.sitzung.code = 130;
            this._prompt(s, b);
        },

        async _vervollstaendigen(s, b) {
            const wert = b.ein.value;
            const pos = b.ein.selectionStart ?? wert.length;
            const vor = wert.slice(0, pos);
            let antwort;
            try { antwort = await Shell().vervollstaendigen(b.sitzung, vor); } catch { return; }
            const { start, kandidaten } = antwort;
            if (!kandidaten.length) return;
            const gemeinsam = kandidaten.reduce((a, c) => { let i = 0; while (i < a.length && i < c.length && a[i].toLowerCase() === c[i].toLowerCase()) i++; return a.slice(0, i); });
            const einsetzen = text => {
                b.ein.value = wert.slice(0, start) + text + wert.slice(pos);
                const neu = start + text.length;
                b.ein.setSelectionRange(neu, neu);
                this._eingabeZeichnen(b);
            };
            if (kandidaten.length === 1) {
                einsetzen(kandidaten[0] + (kandidaten[0].endsWith('/') ? '' : ' '));
                return;
            }
            if (gemeinsam.length > pos - start) { einsetzen(gemeinsam); return; }
            // mehrere: wie bash beim zweiten Tab alle zeigen
            const fest = zeileBauen([...this._promptSegmente(b), [wert, '']]);
            b.aus.insertBefore(fest, b.zeileEl);
            this._io(s, b).raster(kandidaten.slice(0, 120).map(k => [k.replace(/\\(.)/g, '$1').replace(/^.*\/(?=.)/, ''), k.endsWith('/') ? 'k-akzent fett' : '']));
            this._eingabeZeichnen(b);
            this._runter(b, true);
        },

        _verlauf(s, b, richtung) {
            const liste = b.frage?.verlauf || s.verlauf;
            if (!liste.length) return;
            if (b.verlaufPos === -1) { b.entwurf = b.ein.value; b.verlaufPos = liste.length; }
            b.verlaufPos = klemmen(b.verlaufPos + richtung, 0, liste.length);
            b.ein.value = b.verlaufPos === liste.length ? b.entwurf : liste[b.verlaufPos];
            const ende = b.ein.value.length;
            b.ein.setSelectionRange(ende, ende);
            if (b.verlaufPos === liste.length) b.verlaufPos = -1;
            this._eingabeZeichnen(b);
        },

        _bereichBinden(s, b) {
            const { signal } = s;
            const ein = b.ein;
            ein.addEventListener('input', () => {
                b.verlaufPos = -1;
                this._eingabeZeichnen(b);
                this._runter(b, true);
            }, { signal });
            ein.addEventListener('keyup', () => this._eingabeZeichnen(b), { signal }); // Cursor mit ←/→/Pos1/Ende
            ein.addEventListener('select', () => this._eingabeZeichnen(b), { signal });
            ein.addEventListener('focus', () => { b.el.classList.add('fokus'); if (b.tab.aktiv !== b) this.fokus(s, b); }, { signal });
            ein.addEventListener('blur', () => b.el.classList.remove('fokus'), { signal });
            ein.addEventListener('beforeinput', event => {
                // Strg-Taste aus der Zusatzleiste (Handy) + Buchstabe von der Bildschirmtastatur
                if (!s.strgFest || !event.data || event.data.length !== 1) return;
                event.preventDefault();
                this._festLoesen(s);
                this._strgBuchstabe(s, b, event.data.toLowerCase());
            }, { signal });
            ein.addEventListener('keydown', event => this._taste_(s, b, event), { signal });
            ein.addEventListener('paste', () => setTimeout(() => this._eingabeZeichnen(b), 0), { signal });
            b.aus.addEventListener('scroll', () => {
                b.ganzUnten = b.aus.scrollHeight - b.aus.scrollTop - b.aus.clientHeight < 24;
            }, { signal, passive: true });
            // Klick in den Bereich: Eingabe fokussieren – außer man markiert gerade Text zum Kopieren
            const antippen = event => {
                if (event.button !== 0) return;
                const auswahl = window.getSelection();
                if (auswahl && !auswahl.isCollapsed && b.el.contains(auswahl.anchorNode)) return;
                this.fokus(s, b);
                ein.focus({ preventScroll: true });
            };
            b.el.addEventListener('pointerup', antippen, { signal });
            // Touch: Nach pointerup schickt der Browser noch ein nachgemachtes mousedown. Das würde den Fokus auf .Ks
            // (tabindex) legen und die Bildschirmtastatur sofort wieder schließen. Markieren per langem Druck bleibt.
            b.el.addEventListener('mousedown', event => {
                if (event.sourceCapabilities?.firesTouchEvents || (s.handy && matchMedia('(pointer: coarse)').matches)) event.preventDefault();
            }, { signal });
        },

        _strgBuchstabe(s, b, z) {
            if (z === 'c') this._abbrechen(s, b);
            else if (z === 'l') this.leeren(b);
            else if (z === 'd') {
                if (b.ein.value) return;
                if (b.frage?.verlauf) { b.ein.value = 'exit'; this._abschicken(s, b); } // Lua beenden
                else if (!b.laeuft) this.bereichSchliessen(s, b);
            }
            else if (z === 'u') { b.ein.value = b.ein.value.slice(b.ein.selectionStart || 0); b.ein.setSelectionRange(0, 0); this._eingabeZeichnen(b); }
            else if (z === 'a') { b.ein.setSelectionRange(0, 0); this._eingabeZeichnen(b); }
            else if (z === 'e') { const n = b.ein.value.length; b.ein.setSelectionRange(n, n); this._eingabeZeichnen(b); }
        },

        _taste_(s, b, event) {
            const strg = event.ctrlKey || event.metaKey;

            if (b.taste && !strg && event.key.length === 1) { event.preventDefault(); b.taste(event.key); return; }
            if (strg && event.shiftKey && event.key === 'Enter') { event.preventDefault(); this.neuerBereich(s, b.tab, b); return; }
            if (strg && !event.shiftKey && !event.altKey) {
                const z = event.key.toLowerCase();
                if (z === 'c') {
                    const auswahl = window.getSelection();
                    if (auswahl && !auswahl.isCollapsed && String(auswahl).trim() && b.el.contains(auswahl.anchorNode)) return; // kopieren
                    if (b.ein.selectionStart !== b.ein.selectionEnd) return;
                    event.preventDefault();
                    this._abbrechen(s, b);
                    return;
                }
                if (['l', 'd', 'u', 'a', 'e'].includes(z)) { event.preventDefault(); this._strgBuchstabe(s, b, z); return; }
            }
            if (b.laeuft && !b.frage) {
                if (!strg && event.key.length === 1) event.preventDefault(); // während ein Befehl läuft nichts tippen
                return;
            }
            switch (event.key) {
                case 'Enter':
                    if (event.shiftKey) return;
                    event.preventDefault();
                    this._abschicken(s, b);
                    break;
                case 'Tab':
                    if (event.shiftKey || strg) return;
                    event.preventDefault();
                    if (!b.frage) this._vervollstaendigen(s, b);
                    break;
                case 'ArrowUp':
                    event.preventDefault();
                    this._verlauf(s, b, -1);
                    break;
                case 'ArrowDown':
                    event.preventDefault();
                    this._verlauf(s, b, 1);
                    break;
                case 'PageUp':
                case 'PageDown':
                    event.preventDefault();
                    b.aus.scrollBy({ top: (event.key === 'PageUp' ? -1 : 1) * b.aus.clientHeight * 0.85 });
                    break;
                case 'Escape':
                    if (b.ein.value) { event.preventDefault(); b.ein.value = ''; this._eingabeZeichnen(b); }
                    break;
                default:
            }
        },

        // ------------------------------------------------------------------ Lua

        _luaNeu(b) {
            b.lua?.worker?.terminate();
            b.lua = null;
        },

        _luaWorker(b) {
            if (b.lua?.worker) return b.lua;
            const worker = new Worker('/JavaScript/Apps/Konsole_lua.js');
            const lua = { worker, laeuft: false, warten: new Map(), id: 0 };
            lua.bereit = new Promise((ok, nein) => {
                worker.onerror = event => { nein(new Error(event.message || T('Lua konnte nicht starten'))); };
                worker.onmessage = event => {
                    const d = event.data || {};
                    if (d.art === 'bereit') { ok(); return; }
                    const w = lua.warten.get(d.id);
                    if (!w) return;
                    if (d.art === 'aus') w.aus(d.text);
                    else if (d.art === 'fertig') { lua.warten.delete(d.id); w.fertig(d); }
                };
            });
            b.lua = lua;
            return lua;
        },

        async _luaLauf(b, code, name, signal) {
            const lua = this._luaWorker(b);
            await lua.bereit;
            const id = ++lua.id;
            lua.laeuft = true;
            try {
                return await new Promise((ok, nein) => {
                    lua.warten.set(id, {
                        aus: text => String(text).split('\n').forEach(z => this._zeile(b, z)),
                        fertig: d => ok(d)
                    });
                    signal?.addEventListener('abort', () => nein(new (Shell().Abbruch)()), { once: true });
                    lua.worker.postMessage({ id, code, name });
                });
            } finally {
                lua.laeuft = false;
            }
        },

        async _lua(s, b, opt, signal) {
            const Abbruch = Shell().Abbruch;
            const zeigen = d => {
                if (d.fehler) { this._zeile(b, [[d.fehler, 'k-rot']]); return 1; }
                if (d.wert !== undefined && (!opt || opt.name === '-e')) this._zeile(b, [[d.wert, 'k-gruen']]);
                return 0;
            };
            try {
                if (opt) return zeigen(await this._luaLauf(b, opt.code, opt.name, signal));
                this._zeile(b, [['Lua 5.4', 'k-akzent fett'], [` · ${T('exit oder Strg+D beendet · Strg+C bricht ab')}`, 'k-leise']]);
                b.luaVerlauf ||= [];
                for (;;) {
                    const zeile = await this._frage(s, b, [['lua', 'k-akzent fett'], ['› ', 'k-leise']], signal, { verlauf: b.luaVerlauf });
                    if (/^\s*(exit|quit|os\.exit\(\))\s*$/.test(zeile)) break;
                    if (!zeile.trim()) continue;
                    zeigen(await this._luaLauf(b, zeile, 'eingabe', signal));
                }
                return 0;
            } catch (fehler) {
                if (fehler instanceof Abbruch) throw fehler;
                this._zeile(b, [[`lua: ${fehler.message || fehler}`, 'k-rot']]);
                this._luaNeu(b);
                return 1;
            }
        },

        // ------------------------------------------------------------------ Leiste unten (Tabs)

        _leisteBinden(s) {
            const { q, signal } = s;
            q('neu-tab').addEventListener('click', () => this.neuerTab(s), { signal });
            q('teilen').addEventListener('click', () => this.neuerBereich(s, s.aktiv, s.aktiv.aktiv), { signal });
            q('menue-knopf').addEventListener('click', () => this.menueAuf(s), { signal });
            // Doppel-Strg überall in der App (auch wenn gerade ein Befehl läuft)
            s.app.addEventListener('keydown', event => {
                if (event.key === 'Control') {
                    if (!event.repeat) { s.strg.runter = performance.now(); s.strg.andere = false; }
                    return;
                }
                s.strg.andere = true; // Strg + andere Taste ist kein „Strg allein“
                s.strg.letztesHoch = 0;
                if (!s.q('menue').hidden) { event.preventDefault(); event.stopPropagation(); this._menueTaste(s, event); }
            }, { signal, capture: true });
            s.app.addEventListener('keyup', event => {
                if (event.key !== 'Control') return;
                const jetzt = performance.now();
                if (s.strg.andere || jetzt - s.strg.runter > 300) { s.strg.letztesHoch = 0; return; }
                if (window.Zenit?.aktiv) { s.strg.letztesHoch = 0; return; } // Zenit-Taste – das Menü kommt über Zenit → M
                if (jetzt - s.strg.letztesHoch < DOPPEL_STRG_MS) {
                    s.strg.letztesHoch = 0;
                    if (s.q('menue').hidden) this.menueAuf(s); else this.menueZu(s);
                } else {
                    s.strg.letztesHoch = jetzt;
                }
            }, { signal, capture: true });
        },

        _leisteRendern(s) {
            const { q } = s;
            const tabs = q('tabs');
            tabs.replaceChildren();
            const chips = q('chips');
            chips.replaceChildren();
            s.tabs.forEach((tab, i) => {
                const b = tab.aktiv || tab.bereiche[0];
                const name = b?.laeuft ? b.titel : Shell().FS.text(b?.sitzung.cwd || []).split('/').pop() || '~';
                const t = knopf(`Ks-tabknopf${tab === s.aktiv ? ' an' : ''}`, `${i + 1} · ${name}`);
                t.setAttribute('role', 'tab');
                t.setAttribute('aria-selected', String(tab === s.aktiv));
                t.setAttribute('translate', 'no');
                t.addEventListener('click', () => this.tabWaehlen(s, tab));
                t.addEventListener('auxclick', event => { if (event.button === 1) this.tabSchliessen(s, tab); });
                tabs.append(t);
                const c = knopf(`Ks-chip${tab === s.aktiv ? ' an' : ''}`, name);
                c.setAttribute('translate', 'no');
                c.addEventListener('click', () => this.tabWaehlen(s, tab));
                chips.append(c);
            });
            const plus = knopf('Ks-chip Ks-chip-plus', '+');
            plus.setAttribute('aria-label', T('Neuer Tab'));
            plus.addEventListener('click', () => this.neuerTab(s));
            chips.append(plus);
            const tab = s.aktiv;
            if (tab) {
                const n = tab.bereiche.length;
                q('info').textContent = n > 1 ? `${LAYOUT_NAME[s.handy ? 'stack' : tab.layout]} · ${tab.bereiche.indexOf(tab.aktiv) + 1}/${n}` : LAYOUT_NAME[tab.layout];
                const punkte = el('span', 'Ks-punkte');
                if (n > 1) tab.bereiche.forEach(b => punkte.append(el('i', b === tab.aktiv ? 'an' : '')));
                chips.append(punkte);
            }
            this._titel(s);
        },

        _titel(s) {
            if (s.eingebettet) return s.eingebettet.titel?.(s.aktiv?.aktiv);
            const header = window.WindowManager?.windows?.konsole?.header;
            const span = [...(header?.querySelectorAll('span') || [])].find(x => /^Konsole/.test(window.Sprache ? Sprache.roh(x) : x.textContent));
            const b = s.aktiv?.aktiv;
            if (!span || !b) return;
            span.setAttribute('translate', 'no');
            span.textContent = window.Touch?.aktiv ? 'Konsole' : `Konsole · ${b.laeuft ? b.titel : Shell().FS.text(b.sitzung.cwd)}`;
        },

        _hinweis(s, text) {
            let h = s.app.querySelector('.Ks-hinweis');
            if (!h) { h = el('div', 'Ks-hinweis'); s.app.append(h); }
            h.textContent = text;
            h.classList.remove('weg');
            clearTimeout(s.hinweisTimer);
            s.hinweisTimer = setTimeout(() => h.classList.add('weg'), 1400);
        },

        // ------------------------------------------------------------------ Menü (Strg zweimal / ⁂)

        _menuePunkte(s) {
            return [
                { taste: 'Enter', zeigen: 'Enter', text: 'Bereich teilen', icon: '⊞', los: () => this.neuerBereich(s, s.aktiv, s.aktiv.aktiv) },
                { taste: 't', zeigen: 'T', text: 'Neuer Tab', icon: '+', los: () => this.neuerTab(s) },
                { taste: 'w', zeigen: 'W', text: 'Bereich schließen', icon: '✕', los: () => this.bereichSchliessen(s, s.aktiv.aktiv) },
                { taste: 'q', zeigen: 'Q', text: 'Tab schließen', icon: '⨯', los: () => this.tabSchliessen(s) },
                { taste: ['ArrowLeft', 'h', 'k', 'ArrowUp'], zeigen: '← H', text: 'Bereich davor', icon: '←', los: () => this.fokusWechseln(s, -1) },
                { taste: ['ArrowRight', 'l', 'j', 'ArrowDown'], zeigen: '→ L', text: 'Bereich danach', icon: '→', los: () => this.fokusWechseln(s, 1) },
                { taste: 'Tab', zeigen: 'Tab', text: 'Nächster Tab', icon: '⇥', los: () => this.tabWaehlen(s, s.tabs[(s.tabs.indexOf(s.aktiv) + 1) % s.tabs.length]) },
                { taste: 'y', zeigen: 'Y', text: 'Layout wechseln', icon: '▦', los: () => this.layoutWechseln(s) },
                { taste: ['+', '='], zeigen: '+', text: 'Schrift größer', icon: 'A+', los: () => this.schrift(s, 1), bleibt: true },
                { taste: '-', zeigen: '−', text: 'Schrift kleiner', icon: 'A−', los: () => this.schrift(s, -1), bleibt: true },
                { taste: 'c', zeigen: 'C', text: 'Leeren', icon: '⌫', los: () => this.leeren(s.aktiv.aktiv) },
                { taste: '1-9', zeigen: '1–9', text: 'Tab wählen', icon: '#', los: null }
            ];
        },

        _menueBinden(s) {
            const { q, signal } = s;
            q('menue').addEventListener('click', event => { if (event.target === q('menue')) this.menueZu(s); }, { signal });
        },

        menueAuf(s) {
            const { q } = s;
            const liste = q('menue-liste');
            liste.replaceChildren();
            this._menuePunkte(s).forEach(p => {
                if (!p.los && s.handy) return;
                const k = knopf('Ks-menue-punkt');
                k.append(el('span', 'Ks-taste', s.handy ? p.icon : p.zeigen), el('span', '', T(p.text)));
                if (p.los) k.addEventListener('click', () => { if (!p.bleibt) this.menueZu(s); p.los(); });
                else k.disabled = true;
                liste.append(k);
            });
            q('menue-hinweis').textContent = s.handy ? T('Tippe eine Aktion') : T('Strg · Strg erkannt – jetzt eine Taste');
            q('menue').hidden = false;
            s.app.classList.add('menue-offen');
            clearTimeout(s.menueTimer);
            if (!s.handy) {
                // läuft ab wie bei der Zenit-Taste (Balken), aber Maus darüber hält es offen
                const karte = s.app.querySelector('.Ks-menue-karte');
                karte.classList.remove('laeuft');
                void karte.offsetWidth;
                karte.classList.add('laeuft');
                s.menueTimer = setTimeout(() => { if (!karte.matches(':hover')) this.menueZu(s); }, 2600);
            }
            if (!s.handy) s.app.focus({ preventScroll: true });
        },

        menueZu(s) {
            clearTimeout(s.menueTimer);
            s.q('menue').hidden = true;
            s.app.classList.remove('menue-offen');
            const b = s.aktiv?.aktiv;
            if (b && !s.handy) b.ein.focus({ preventScroll: true });
        },

        _menueTaste(s, event) {
            if (event.key === 'Escape' || event.key === 'Control') { if (event.key === 'Escape') this.menueZu(s); return; }
            if (/^[1-9]$/.test(event.key)) {
                const tab = s.tabs[Number(event.key) - 1];
                this.menueZu(s);
                if (tab) this.tabWaehlen(s, tab);
                return;
            }
            const taste = event.key.length === 1 ? event.key.toLowerCase() : event.key;
            const p = this._menuePunkte(s).find(x => x.los && [].concat(x.taste).includes(taste));
            if (!p) return;
            if (!p.bleibt) this.menueZu(s);
            p.los();
        },

        schrift(s, schritt) {
            s.schrift = klemmen(s.schrift + schritt, 9, 30);
            s.app.style.setProperty('--ks-schrift', `${s.schrift}px`);
            this._speichernSpaeter(s);
            this._hinweis(s, `${T('Schrift')}: ${s.schrift} px`);
            s.tabs.forEach(t => t.bereiche.forEach(b => this._runter(b, true)));
        },

        // ------------------------------------------------------------------ Handy

        _groesse(s) {
            const breite = s.app.getBoundingClientRect().width;
            const handy = Boolean(window.Touch?.aktiv) || (breite > 0 && breite < 560);
            if (handy === s.handy) return;
            s.handy = handy;
            s.app.classList.toggle('handy', handy);
            s.q('chips').hidden = !handy;
            s.q('tasten').hidden = !(handy && (window.Touch?.aktiv || matchMedia('(pointer: coarse)').matches));
            s.tabs.forEach(tab => this._layout(s, tab));
            this._leisteRendern(s);
        },

        _tastenBauen(s) {
            const leiste = s.q('tasten');
            // Belegung aus Einstellungen → Tastenkürzel („Leiste anpassen“, „Zenit-Knopf zeigen“)
            const k = window.Kuerzel?.laden?.();
            const NAMEN = { Esc: 'Escape', Tab: 'Tab', Strg: 'strg', Ctrl: 'strg', '↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight' };
            const tasten = String(k?.konsoleLeiste || 'Esc Tab Strg ↑ ↓ ← → | ~ / -').split(/\s+/).filter(Boolean).slice(0, 24)
                .map(t => [t, NAMEN[t] || (t.length === 1 ? t : null)]).filter(([, was]) => was);
            if (k?.handy?.knopf !== false) tasten.unshift(['⁂', 'zenit']);
            leiste.replaceChildren();
            tasten.forEach(([text, was]) => {
                const k = knopf(`Ks-zt${was === 'zenit' ? ' zenit' : ''}`, text);
                k.dataset.was = was;
                k.setAttribute('translate', 'no');
                // pointerdown + preventDefault: Fokus (und damit die Bildschirmtastatur) bleibt in der Eingabe
                k.addEventListener('pointerdown', event => event.preventDefault(), { signal: s.signal });
                k.addEventListener('click', () => this._zusatzTaste(s, was, k), { signal: s.signal });
                leiste.append(k);
            });
        },

        _festLoesen(s) {
            s.strgFest = false;
            s.q('tasten').querySelector('[data-was="strg"]')?.classList.remove('an');
        },

        _zusatzTaste(s, was, k) {
            const b = s.aktiv?.aktiv;
            if (!b) return;
            if (was === 'zenit') {
                // Zenit am Handy: der Knopf öffnet das Zenit-Blatt, sonst wie bisher das Konsolen-Menü
                if (window.ZenitHandy?.aktiv && !s.eingebettet) { window.ZenitHandy.blattAuf(); return; }
                this.menueAuf(s);
                return;
            }
            if (was === 'strg') { s.strgFest = !s.strgFest; k.classList.toggle('an', s.strgFest); b.ein.focus({ preventScroll: true }); return; }
            if (window.navigator.vibrate && window.Nutzerspeicher?.getSetting?.('vibration', true) !== false) navigator.vibrate(8);
            if (was.length === 1) {
                if (s.strgFest) { this._festLoesen(s); this._strgBuchstabe(s, b, was); return; }
                const { selectionStart: a, selectionEnd: e, value } = b.ein;
                b.ein.value = value.slice(0, a) + was + value.slice(e);
                b.ein.setSelectionRange(a + 1, a + 1);
                this._eingabeZeichnen(b);
                return;
            }
            if (was === 'ArrowLeft' || was === 'ArrowRight') {
                const p = klemmen((b.ein.selectionStart || 0) + (was === 'ArrowLeft' ? -1 : 1), 0, b.ein.value.length);
                b.ein.setSelectionRange(p, p);
                this._eingabeZeichnen(b);
                return;
            }
            // Esc, Tab, ↑, ↓ wie echte Tasten behandeln
            this._taste_(s, b, { key: was, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, preventDefault() {} });
        },

        _gestenBinden(s) {
            const flaeche = s.q('flaeche');
            const zeiger = new Map();
            let start = null, pinch = null;
            flaeche.addEventListener('pointerdown', event => {
                if (event.pointerType !== 'touch') return;
                zeiger.set(event.pointerId, { x: event.clientX, y: event.clientY });
                if (zeiger.size === 1) start = { x: event.clientX, y: event.clientY, t: performance.now() };
                if (zeiger.size === 2) {
                    const [a, b] = [...zeiger.values()];
                    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), schrift: s.schrift };
                    start = null;
                }
            }, { signal: s.signal });
            flaeche.addEventListener('pointermove', event => {
                if (!zeiger.has(event.pointerId)) return;
                zeiger.set(event.pointerId, { x: event.clientX, y: event.clientY });
                if (pinch && zeiger.size === 2) {
                    const [a, b] = [...zeiger.values()];
                    const ziel = klemmen(Math.round(pinch.schrift * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.d)), 9, 30);
                    if (ziel !== s.schrift) this.schrift(s, ziel - s.schrift);
                }
            }, { signal: s.signal });
            const ende = event => {
                if (!zeiger.has(event.pointerId)) return;
                zeiger.delete(event.pointerId);
                if (zeiger.size < 2) pinch = null;
                if (!start || event.type === 'pointercancel') { start = null; return; }
                const dx = event.clientX - start.x, dy = event.clientY - start.y;
                const schnell = performance.now() - start.t < 450;
                start = null;
                if (!s.handy || !schnell || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
                // waagerecht wischen: Bereich bzw. Tab wechseln
                const tab = s.aktiv;
                if (tab.bereiche.length > 1) this.fokusWechseln(s, dx < 0 ? 1 : -1);
                else if (s.tabs.length > 1) this.tabWaehlen(s, s.tabs[(s.tabs.indexOf(tab) + (dx < 0 ? 1 : -1) + s.tabs.length) % s.tabs.length]);
            };
            flaeche.addEventListener('pointerup', ende, { signal: s.signal });
            flaeche.addEventListener('pointercancel', ende, { signal: s.signal });
        }
    };

    window.Konsole = Konsole;
})();
