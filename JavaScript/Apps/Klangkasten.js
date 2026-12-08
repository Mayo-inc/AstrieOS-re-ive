/* Klangkasten – Beats bauen mit osu!-Hitsounds und Skin-Sounds, mit Kiai-Spur, die Blitz und Sternfontänen auslöst.
 *
 * Desktop: Leiste (Abspielen, BPM, Swing, Skin, Takt, Muster A–D …), Schritt-Raster mit Lautstärke pro Spur
 *          und drei Karten unten: „Speichern als …“, „Aus einer Beatmap“, „Mit Mods“.
 * Handy:   Pads (tippen = spielen, halten = Schritte, wischen = Rolle, zwei Finger = laut, Aufnahme halten = Mikro,
 *          Kiai halten = Sternregen), Schrittstreifen der gewählten Spur, Tap-Tempo.
 * Klang:   JavaScript/Apps/Klangkasten_klang.js. Kiai-Effekte: Osu.kiaiEffekt(). Eigene System-Töne: Sound.eigenerTon().
 * Mods:    astrie.klang.instrument(…) liefert zusätzliche Spuren (AstrieMods.klangInstrumente()).
 * Speicher: Projekt als Einstellung „klangkasten“ (pro Konto), Mikro-Aufnahme in IndexedDB „astrie-klangkasten“. */
(() => {
    const K = window.KlangkastenKlang;
    const EINSTELLUNG = 'klangkasten';
    const BUCHSTABEN = 'ABCDEFGH';
    const MAX_SCHRITTE = 16;
    const KIAI = { id: 'kiai', name: 'Kiai', datei: null, farbe: '#ffd479', pad: '#ffd23f' };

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
    const zahl = (n, stellen = 1) => Number(n).toLocaleString((window.Sprache?.locale || 'de-DE'), { maximumFractionDigits: stellen, minimumFractionDigits: stellen });
    const reihe = (...an) => Array.from({ length: MAX_SCHRITTE }, (_, i) => (an.includes(i) ? 1 : 0));
    const leer = () => ({});

    function beispiel() {
        return {
            bass: reihe(0, 4, 7, 10, 12),
            clap: reihe(4, 12),
            hihat: reihe(0, 2, 4, 6, 7, 8, 10, 12, 14, 15),
            finish: reihe(0),
            tick: reihe(2, 6, 10, 14),
            aufnahme: reihe(14),
            kiai: reihe(8, 9, 10, 11, 12, 13, 14, 15)
        };
    }

    function standardProjekt() {
        return {
            name: 'Mein erster Beat', bpm: 174, swing: 12, takt: 4, skin: '',
            muster: { A: beispiel(), B: leer(), C: leer(), D: leer() },
            aktiv: 'A',
            laut: { bass: 0.8, clap: 0.65, hihat: 0.45, finish: 0.55, tick: 0.35, aufnahme: 0.7, kiai: 1 }
        };
    }

    function pruefen(p) {
        const st = standardProjekt();
        if (!p || typeof p !== 'object') return st;
        const muster = {};
        Object.entries(p.muster || {}).slice(0, BUCHSTABEN.length).forEach(([b, m]) => {
            if (!BUCHSTABEN.includes(b) || !m || typeof m !== 'object') return;
            muster[b] = {};
            Object.entries(m).forEach(([spur, werte]) => {
                if (Array.isArray(werte)) muster[b][spur.slice(0, 80)] = Array.from({ length: MAX_SCHRITTE }, (_, i) => [0, 1, 2].includes(werte[i]) ? werte[i] : 0);
            });
        });
        if (!Object.keys(muster).length) return st;
        return {
            name: String(p.name || st.name).slice(0, 40),
            bpm: klemmen(Math.round(Number(p.bpm) || st.bpm), 60, 300),
            swing: klemmen(Math.round(Number(p.swing) || 0), 0, 60),
            takt: p.takt === 3 ? 3 : 4,
            skin: String(p.skin || ''),
            muster,
            aktiv: muster[p.aktiv] ? p.aktiv : Object.keys(muster)[0],
            laut: { ...st.laut, ...(p.laut && typeof p.laut === 'object' ? Object.fromEntries(Object.entries(p.laut).map(([k, v]) => [k, klemmen(Number(v) || 0, 0, 1)])) : {}) }
        };
    }

    // ------------------------------------------------------------------ Aufnahme speichern (IndexedDB)

    let dbPromise = null;
    function db() {
        dbPromise ||= new Promise((resolve, reject) => {
            const anfrage = indexedDB.open('astrie-klangkasten', 1);
            anfrage.onupgradeneeded = () => anfrage.result.createObjectStore('aufnahmen');
            anfrage.onsuccess = () => resolve(anfrage.result);
            anfrage.onerror = () => reject(anfrage.error);
        });
        return dbPromise;
    }
    const konto = () => window.Nutzerspeicher?.getAktiveKontoId?.() || 'gast';
    async function aufnahmeLesen() {
        try {
            const d = await db();
            const blob = await new Promise(resolve => {
                const a = d.transaction('aufnahmen').objectStore('aufnahmen').get(konto());
                a.onsuccess = () => resolve(a.result || null);
                a.onerror = () => resolve(null);
            });
            return blob ? K.dekodieren(await blob.arrayBuffer()) : null;
        } catch { return null; }
    }
    async function aufnahmeSchreiben(blob) {
        const d = await db();
        await new Promise((resolve, reject) => {
            const a = d.transaction('aufnahmen', 'readwrite').objectStore('aufnahmen').put(blob, konto());
            a.onsuccess = resolve;
            a.onerror = () => reject(a.error);
        });
    }

    const zitat = name => (/[„“"]/.test(name) ? name : `„${name}“`);
    const melden = (titel, text, typ = 'info') => window.Benachrichtigungen?.zeigen?.({ titel, text, typ, quelle: 'Klangkasten', dauer: 5000 });

    // ------------------------------------------------------------------ App

    const Klangkasten = {
        async mount(root, signal) {
            const app = root.querySelector('.Kk');
            if (!app) return undefined;
            const q = name => app.querySelector(`[data-kk="${name}"]`);
            const s = {
                app, q, signal,
                p: pruefen(window.Nutzerspeicher?.getSetting?.(EINSTELLUNG, null)),
                puffer: new Map(), aufnahme: null, skins: [],
                spielt: false, schritt: -1, kiaiAn: false, warteschlange: [],
                handy: false, handySpur: 'bass', taps: []
            };
            app._klangkasten = s; // zum Nachsehen in den DevTools
            this._leisteBinden(s);
            this._rasterBinden(s);
            this._fussBinden(s);
            this._handyBinden(s);
            this._menueBinden(s);

            const groesse = new ResizeObserver(() => this._groesse(s));
            groesse.observe(app);
            // Touch-Design gewechselt (Sticker ↔ Material/Orbit): Aussehen mitnehmen
            const design = new MutationObserver(() => this._groesse(s));
            design.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
            signal.addEventListener('abort', () => design.disconnect());
            const modsNeu = () => { this.zeichnen(s); this._tonLaden(s); };
            window.addEventListener('astrie-klang-instrumente', modsNeu, { signal });
            // Standard-Hitsounds (ArgonPro/Argon/Klick) in den Einstellungen gewechselt
            window.addEventListener('astrie-hitsounds', modsNeu, { signal });
            app.addEventListener('keydown', event => {
                if (event.target.closest('input, textarea, [data-kk="menue"]')) return;
                if (event.key === ' ') { event.preventDefault(); this.umschalten(s); }
                const nr = '12345678'.indexOf(event.key);
                if (nr >= 0 && s.p.muster[BUCHSTABEN[nr]]) this.musterWaehlen(s, BUCHSTABEN[nr]);
            }, { signal });
            signal.addEventListener('abort', () => {
                groesse.disconnect();
                this.stopp(s);
                clearTimeout(s.speichernTimer);
                this._speichern(s, true);
            });

            this._groesse(s);
            this.zeichnen(s);
            this._titel(s);
            s.aufnahme = await aufnahmeLesen();
            await this._skinsLaden(s);
            await this._tonLaden(s);
            this._rasterRendern(s);
            return undefined;
        },

        // ------------------------------------------------------------------ Spuren & Daten

        spuren(s) {
            const mods = (window.AstrieMods?.klangInstrumente?.() || []).map(m => ({
                id: `mod:${m.modId}:${m.id}`, name: m.name, datei: null, farbe: m.farbe || '#c9b8ff', pad: m.farbe || '#c9b8ff',
                unter: `Mod · ${m.mod}`, mod: m
            }));
            return [...K.INSTRUMENTE, ...mods, KIAI];
        },

        n(s) { return s.p.takt * 4; },
        muster(s) { return s.p.muster[s.p.aktiv] || (s.p.muster[s.p.aktiv] = {}); },
        wert(s, spur, i, muster = this.muster(s)) { return muster[spur]?.[i] || 0; },
        setzen(s, spur, i, wert, muster = this.muster(s)) {
            muster[spur] ||= Array(MAX_SCHRITTE).fill(0);
            muster[spur][i] = wert;
            this.speichern(s);
        },
        laut(s, id) { return s.p.laut[id] ?? 0.7; },

        speichern(s) {
            clearTimeout(s.speichernTimer);
            s.speichernTimer = setTimeout(() => this._speichern(s), 400);
        },
        _speichern(s) { window.Nutzerspeicher?.setSetting?.(EINSTELLUNG, s.p); },

        _skin(s) { return s.skins.find(skin => skin.id === s.p.skin) || null; },

        async _skinsLaden(s) {
            try {
                if (!window.Mediaplayer) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
                const mp = window.Mediaplayer;
                const skins = mp?.skinsLoaded ? mp.skins : await mp?.readOsuSkins?.();
                s.skins = (skins || []).filter(skin => Object.keys(skin.assets?.hitSounds || {}).length);
            } catch (fehler) {
                console.warn('[Klangkasten] Skins nicht geladen:', fehler);
                s.skins = [];
            }
            if (s.p.skin && !this._skin(s)) s.p.skin = '';
            this._leisteRendern(s);
        },

        async _tonLaden(s) {
            const spuren = this.spuren(s).filter(spur => spur !== KIAI);
            s.puffer = await K.puffer(spuren, { skin: this._skin(s), aufnahme: s.aufnahme });
        },

        _titel(s) {
            const header = window.WindowManager?.windows?.klangkasten?.header;
            const span = [...(header?.querySelectorAll('span') || [])].find(x => /^Klangkasten/.test(window.Sprache ? Sprache.roh(x) : x.textContent));
            // Am Handy steht der Name schon groß in der App – die Titelleiste zeigt nur die App (wie überall am Handy)
            if (span) span.textContent = window.Touch?.aktiv ? 'Klangkasten' : `Klangkasten · ${s.p.name}`;
        },

        // ------------------------------------------------------------------ Abspielen

        umschalten(s) { s.spielt ? this.stopp(s) : this.start(s); },

        start(s) {
            const ctx = K.kontext();
            if (!ctx || s.spielt) return;
            s.spielt = true;
            s.naechster = 0;
            s.naechsteZeit = ctx.currentTime + 0.08;
            s.warteschlange = [];
            s.kiaiAn = false;
            s.timer = setInterval(() => this._planen(s), 25);
            this._planen(s);
            const kopf = () => { this._kopf(s); return s.spielt; };
            window.RenderKern ? RenderKern.run(`klangkasten-${s.id ||= Math.random().toString(36).slice(2)}`, kopf) : (function los() { if (kopf()) requestAnimationFrame(los); })();
            this._spielKnopf(s);
        },

        stopp(s) {
            if (!s.spielt) return;
            s.spielt = false;
            clearInterval(s.timer);
            s.kiaiTimer?.forEach(clearTimeout);
            s.kiaiTimer = [];
            if (s.kiaiAn) window.Osu?.kiaiEffekt?.('ende');
            s.kiaiAn = false;
            s.schritt = -1;
            this._kopfZeigen(s);
            this._spielKnopf(s);
        },

        schrittDauer(s) { return 60 / s.p.bpm / 4; },

        _planen(s) {
            const ctx = K.ctx;
            const n = this.n(s);
            while (s.naechsteZeit < ctx.currentTime + 0.12) {
                const i = s.naechster % n;
                this._schritt(s, i, s.naechsteZeit);
                s.naechsteZeit += this.schrittDauer(s);
                s.naechster = (i + 1) % n;
            }
        },

        _schritt(s, i, zeit) {
            const m = this.muster(s);
            const versatz = i % 2 ? this.schrittDauer(s) * s.p.swing / 100 * 0.66 : 0;
            this.spuren(s).forEach(spur => {
                if (spur === KIAI) return;
                const w = this.wert(s, spur.id, i, m);
                if (w) K.spielen(s.puffer.get(spur.id), this.laut(s, spur.id) * (w === 2 ? 1 : 0.72), zeit + versatz);
            });
            s.warteschlange.push({ i, zeit });
            // Kiai-Spur: Effekte zum hörbaren Zeitpunkt auslösen
            const kiai = Boolean(this.wert(s, 'kiai', i, m)) && this.laut(s, 'kiai') > 0;
            const verzug = Math.max(0, (zeit - K.ctx.currentTime) * 1000);
            s.kiaiTimer ||= [];
            s.kiaiTimer.push(setTimeout(() => {
                if (!s.spielt) return;
                const osu = window.Osu;
                if (kiai && !s.kiaiAn) { s.kiaiAn = true; osu?.kiaiEffekt?.('start'); }
                else if (kiai && i % 4 === 0) osu?.kiaiEffekt?.(i === 0 ? 'takt' : 'beat');
                else if (!kiai && s.kiaiAn) { s.kiaiAn = false; osu?.kiaiEffekt?.('ende'); }
                s.kiaiTimer.shift();
            }, verzug));
        },

        _kopf(s) {
            const jetzt = K.ctx?.currentTime || 0;
            let neu = s.schritt;
            while (s.warteschlange.length && s.warteschlange[0].zeit <= jetzt) neu = s.warteschlange.shift().i;
            if (neu !== s.schritt) {
                s.schritt = neu;
                this._kopfZeigen(s);
            }
        },

        /** Aktuelle Position (für Live-Aufnahme am Handy): nächster Schritt zur hörbaren Zeit */
        _jetztSchritt(s) {
            if (!s.spielt) return -1;
            const dauer = this.schrittDauer(s);
            const n = this.n(s);
            const bis = (s.naechsteZeit - K.ctx.currentTime) / dauer;
            return ((s.naechster - Math.round(bis)) % n + n) % n;
        },

        // ------------------------------------------------------------------ Desktop: Leiste

        _leisteBinden(s) {
            const { q, signal } = s;
            q('play').addEventListener('click', () => this.umschalten(s), { signal });
            const zahlFeld = (name, min, max, setzen) => {
                const feld = q(name);
                feld.addEventListener('change', () => {
                    const wert = klemmen(Math.round(Number(feld.value) || min), min, max);
                    feld.value = String(wert);
                    setzen(wert);
                    this.speichern(s);
                    this._handyRendern(s);
                }, { signal });
                feld.addEventListener('wheel', event => {
                    if (document.activeElement !== feld) return;
                    event.preventDefault();
                    feld.value = String(klemmen(Number(feld.value) - Math.sign(event.deltaY), min, max));
                    feld.dispatchEvent(new Event('change'));
                }, { signal, passive: false });
            };
            zahlFeld('bpm', 60, 300, wert => { s.p.bpm = wert; });
            zahlFeld('swing', 0, 60, wert => { s.p.swing = wert; });
            q('skin').addEventListener('click', () => this.skinWechseln(s), { signal });
            q('takt').addEventListener('click', () => this.taktWechseln(s), { signal });
        },

        skinWechseln(s) {
            if (!s.skins.length) {
                melden('Keine Skin-Sounds', 'Lade im Mediaplayer einen osu!-Skin mit Hitsounds – dann klingt der Klangkasten wie dein Skin.');
                return;
            }
            const ids = ['', ...s.skins.map(skin => skin.id)];
            s.p.skin = ids[(ids.indexOf(s.p.skin) + 1) % ids.length];
            this.speichern(s);
            this._leisteRendern(s);
            this._tonLaden(s).then(() => K.spielen(s.puffer.get('bass'), this.laut(s, 'bass')));
        },

        taktWechseln(s) {
            s.p.takt = s.p.takt === 4 ? 3 : 4;
            s.naechster %= this.n(s);
            this.speichern(s);
            this.zeichnen(s);
        },

        musterWaehlen(s, b) {
            if (!s.p.muster[b]) return;
            s.p.aktiv = b;
            this.speichern(s);
            this.zeichnen(s);
            window.Sound?.play?.('default-select');
        },

        musterNeu(s) {
            const frei = [...BUCHSTABEN].find(b => !s.p.muster[b]);
            if (!frei) { melden('Kein Platz mehr', `Mehr als ${BUCHSTABEN.length} Muster gehen nicht.`); return; }
            s.p.muster[frei] = structuredClone(this.muster(s));
            this.musterWaehlen(s, frei);
        },

        _leisteRendern(s) {
            const { q } = s;
            if (document.activeElement !== q('bpm')) q('bpm').value = String(s.p.bpm);
            if (document.activeElement !== q('swing')) q('swing').value = String(s.p.swing);
            ['bpm', 'swing'].forEach(name => { q(name).style.width = `${Math.max(1, q(name).value.length) + 0.4}ch`; });
            q('skin').querySelector('b').textContent = this._skin(s)?.name?.slice(0, 18) || K.standardName() || 'Standard';
            q('takt').querySelector('b').textContent = `${s.p.takt}/4`;
            const box = q('muster');
            const knoepfe = Object.keys(s.p.muster).sort().map(b => {
                const k = knopf(`Kk-muster-k${b === s.p.aktiv ? ' an' : ''}`, b);
                k.setAttribute('role', 'tab');
                k.setAttribute('aria-selected', String(b === s.p.aktiv));
                k.title = `Muster ${b} (Taste ${BUCHSTABEN.indexOf(b) + 1}) – Rechtsklick: leeren/löschen`;
                k.addEventListener('click', () => this.musterWaehlen(s, b));
                k.addEventListener('contextmenu', event => { event.preventDefault(); this._musterMenue(s, b); });
                return k;
            });
            const plus = knopf('Kk-muster-k plus', '+');
            plus.title = 'Neues Muster (Kopie des aktuellen)';
            plus.setAttribute('aria-label', 'Neues Muster');
            plus.addEventListener('click', () => this.musterNeu(s));
            box.replaceChildren(...knoepfe, plus);
            this._spielKnopf(s);
        },

        _spielKnopf(s) {
            [s.q('play'), s.q('h-play')].forEach(k => {
                k.classList.toggle('spielt', s.spielt);
                k.setAttribute('aria-label', s.spielt ? 'Anhalten' : 'Abspielen');
            });
        },

        _musterMenue(s, b) {
            const eintraege = [
                { titel: 'Leeren', text: `Alle Schritte in Muster ${b} löschen`, los: () => { s.p.muster[b] = {}; this.speichern(s); this.zeichnen(s); } },
                { titel: 'Kopie als neues Muster', text: 'Gut für Variationen', los: () => { s.p.aktiv = b; this.musterNeu(s); } }
            ];
            if (Object.keys(s.p.muster).length > 1) eintraege.push({ titel: 'Löschen', gefahr: true, text: `Muster ${b} entfernen`, los: () => {
                delete s.p.muster[b];
                if (s.p.aktiv === b) s.p.aktiv = Object.keys(s.p.muster).sort()[0];
                this.speichern(s);
                this.zeichnen(s);
            } });
            this.menue(s, `Muster ${b}`, eintraege);
        },

        // ------------------------------------------------------------------ Desktop: Raster

        zeichnen(s) {
            this._leisteRendern(s);
            this._rasterRendern(s);
            this._fussRendern(s);
            this._handyRendern(s);
            this._titel(s);
        },

        _rasterRendern(s) {
            const raster = s.q('raster');
            const n = this.n(s);
            raster.style.setProperty('--kk-n', String(n));
            const teile = [el('span')];
            for (let i = 0; i < n; i++) teile.push(el('span', `Kk-zahl${i % 4 ? '' : ' beat'}`, i % 4 ? '' : String(i / 4 + 1)));
            teile.push(el('span', 'Kk-zahl', 'Laut'));
            const m = this.muster(s);
            this.spuren(s).forEach(spur => {
                const name = knopf(`Kk-name${spur === KIAI ? ' kiai' : ''}`);
                name.style.setProperty('--f', spur.farbe);
                const punkt = el('i');
                const text = el('span', null, spur.name);
                const unter = spur === KIAI ? 'Blitz + Sternfontäne'
                    : spur.id === 'aufnahme' ? (s.aufnahme ? `Mikrofon · ${zahl(s.aufnahme.duration)} s` : 'Mikrofon · noch leer')
                    : spur.unter || (this._skin(s) && spur.datei ? spur.datei : spur.datei ? `${spur.datei} · ${K.standardName() || 'Synth'}` : '');
                text.append(el('small', null, unter));
                name.append(punkt, text);
                name.title = spur === KIAI ? 'Kiai ausprobieren' : `${spur.name} anhören`;
                name.dataset.spur = spur.id;
                const zeile = [name];
                if (spur.id === 'aufnahme') {
                    const mikro = knopf('Kk-mikro', '●');
                    mikro.title = 'Gedrückt halten zum Aufnehmen (bis 2 s)';
                    mikro.setAttribute('aria-label', 'Aufnehmen: gedrückt halten');
                    this._mikroBinden(s, mikro);
                    name.append(mikro);
                }
                for (let i = 0; i < n; i++) {
                    const w = this.wert(s, spur.id, i, m);
                    const zelle = el('button', `Kk-s${i % 4 ? '' : ' beat'}${w ? ' x' : ''}${w === 2 ? ' akz' : ''}${spur === KIAI ? ' kiai' : ''}`);
                    zelle.type = 'button';
                    zelle.dataset.spur = spur.id;
                    zelle.dataset.i = String(i);
                    zelle.style.setProperty('--f', spur.farbe);
                    zelle.setAttribute('aria-label', `${spur.name}, Schritt ${i + 1}`);
                    zelle.setAttribute('aria-pressed', String(Boolean(w)));
                    zeile.push(zelle);
                }
                const laut = el('input', 'Kk-laut');
                laut.type = 'range';
                laut.min = '0';
                laut.max = '100';
                laut.value = String(Math.round(this.laut(s, spur.id) * 100));
                laut.style.setProperty('--f', spur.farbe);
                laut.style.setProperty('--w', `${laut.value}%`);
                laut.setAttribute('aria-label', `Lautstärke ${spur.name}`);
                laut.dataset.spur = spur.id;
                zeile.push(laut);
                teile.push(...zeile);
            });
            const spalte = el('div', 'Kk-spalte');
            spalte.hidden = true;
            teile.push(spalte);
            raster.replaceChildren(...teile);
            raster.style.gridTemplateRows = `auto repeat(${this.spuren(s).length}, minmax(34px, 40px))`;
            this._kopfZeigen(s);
        },

        _kopfZeigen(s) {
            const raster = s.q('raster');
            const spalte = raster.querySelector('.Kk-spalte');
            if (spalte) {
                spalte.hidden = s.schritt < 0;
                spalte.style.gridColumn = `${s.schritt + 2} / span 1`;
            }
            raster.querySelectorAll('.Kk-zahl.jetzt').forEach(z => z.classList.remove('jetzt'));
            if (s.schritt >= 0) raster.children[1 + s.schritt]?.classList.add('jetzt');
            // Handy-Streifen
            s.q('streifen').querySelectorAll('i').forEach((z, i) => z.classList.toggle('jetzt', i === s.schritt));
            s.q('pads').querySelectorAll('.Kk-pad').forEach(pad => {
                const w = s.schritt >= 0 && this.wert(s, pad.dataset.spur, s.schritt);
                if (w) pad.animate?.([{ filter: 'brightness(1.25)' }, { filter: 'none' }], { duration: 160 });
            });
        },

        _rasterBinden(s) {
            const raster = s.q('raster');
            const { signal } = s;
            let malen = null;
            const zelleBei = event => document.elementFromPoint(event.clientX, event.clientY)?.closest?.('.Kk-s');
            const anwenden = zelle => {
                if (!zelle || !malen || zelle.dataset.spur !== malen.spur) return;
                const i = Number(zelle.dataset.i);
                if (this.wert(s, malen.spur, i) === malen.wert) return;
                this.setzen(s, malen.spur, i, malen.wert);
                zelle.classList.toggle('x', Boolean(malen.wert));
                zelle.classList.toggle('akz', malen.wert === 2);
                zelle.setAttribute('aria-pressed', String(Boolean(malen.wert)));
                if (malen.wert && malen.spur !== 'kiai' && !s.spielt) K.spielen(s.puffer.get(malen.spur), this.laut(s, malen.spur) * (malen.wert === 2 ? 1 : 0.72));
            };
            raster.addEventListener('pointerdown', event => {
                const zelle = event.target.closest('.Kk-s');
                if (!zelle || event.button === 2) return;
                const alt = this.wert(s, zelle.dataset.spur, Number(zelle.dataset.i));
                malen = { spur: zelle.dataset.spur, wert: alt ? 0 : event.shiftKey ? 2 : 1 };
                anwenden(zelle);
                raster.setPointerCapture(event.pointerId);
            }, { signal });
            raster.addEventListener('pointermove', event => { if (malen) anwenden(zelleBei(event)); }, { signal });
            const ende = () => { malen = null; this._handyRendern(s); };
            raster.addEventListener('pointerup', ende, { signal });
            raster.addEventListener('pointercancel', ende, { signal });
            raster.addEventListener('click', event => {
                // Tastatur: Enter/Leertaste auf einer Zelle (Maus läuft über pointerdown)
                const zelle = event.target.closest('.Kk-s');
                if (zelle && event.detail === 0) {
                    malen = { spur: zelle.dataset.spur, wert: this.wert(s, zelle.dataset.spur, Number(zelle.dataset.i)) ? 0 : 1 };
                    anwenden(zelle);
                    malen = null;
                }
                const name = event.target.closest('.Kk-name');
                if (name && !event.target.closest('.Kk-mikro')) this.vorhoeren(s, name.dataset.spur);
            }, { signal });
            raster.addEventListener('contextmenu', event => {
                const zelle = event.target.closest('.Kk-s');
                if (!zelle) return;
                event.preventDefault();
                const i = Number(zelle.dataset.i);
                const w = this.wert(s, zelle.dataset.spur, i);
                malen = { spur: zelle.dataset.spur, wert: w === 2 ? 1 : 2 };
                anwenden(zelle);
                malen = null;
            }, { signal });
            raster.addEventListener('input', event => {
                const laut = event.target.closest('.Kk-laut');
                if (!laut) return;
                s.p.laut[laut.dataset.spur] = Number(laut.value) / 100;
                laut.style.setProperty('--w', `${laut.value}%`);
                this.speichern(s);
            }, { signal });
        },

        vorhoeren(s, id, laut = 1) {
            if (id === 'kiai') {
                window.Osu?.kiaiEffekt?.('start');
                clearTimeout(s.vorhoerKiai);
                s.vorhoerKiai = setTimeout(() => { if (!s.kiaiAn) window.Osu?.kiaiEffekt?.('ende'); }, 1600);
                return;
            }
            K.spielen(s.puffer.get(id), this.laut(s, id) * laut);
        },

        _mikroBinden(s, k) {
            let laeuft = null;
            const los = async event => {
                event.preventDefault();
                event.stopPropagation();
                if (laeuft) return;
                try {
                    k.classList.add('nimmt');
                    laeuft = K.aufnehmen(2);
                    laeuft = await laeuft;
                    if (!k.classList.contains('nimmt')) ende();
                } catch (fehler) {
                    k.classList.remove('nimmt');
                    laeuft = null;
                    melden('Mikrofon geht nicht', fehler.name === 'NotAllowedError' ? 'Erlaube das Mikrofon für AstrieOS, dann klappt die Aufnahme.' : 'Kein Mikrofon gefunden.', 'warnung');
                }
            };
            const ende = async () => {
                k.classList.remove('nimmt');
                if (!laeuft || typeof laeuft.stopp !== 'function') return;
                const aufnahme = laeuft;
                laeuft = null;
                const puffer = await aufnahme.stopp();
                if (!puffer) { melden('Nichts gehört', 'Halte gedrückt und sag etwas Kurzes – „hey!“ zum Beispiel.'); return; }
                await this.aufnahmeSetzen(s, puffer);
            };
            k.addEventListener('pointerdown', los, { signal: s.signal });
            k.addEventListener('pointerup', ende, { signal: s.signal });
            k.addEventListener('pointerleave', () => { if (k.classList.contains('nimmt')) ende(); }, { signal: s.signal });
            k.addEventListener('click', event => event.stopPropagation(), { signal: s.signal });
        },

        async aufnahmeSetzen(s, puffer) {
            s.aufnahme = puffer;
            s.puffer.set('aufnahme', puffer);
            K.spielen(puffer, this.laut(s, 'aufnahme'));
            try { await aufnahmeSchreiben(K.wav(puffer)); } catch (fehler) { console.warn('[Klangkasten] Aufnahme nicht gespeichert:', fehler); }
            this._rasterRendern(s);
            this._handyRendern(s);
        },

        // ------------------------------------------------------------------ Desktop: Karten unten

        _fussBinden(s) {
            const { q, signal } = s;
            q('speichern').addEventListener('click', () => this.speichernMenue(s), { signal });
            q('beatmap').addEventListener('click', () => this.beatmapMenue(s), { signal });
            q('mods').addEventListener('click', () => {
                const mods = window.AstrieMods?.klangInstrumente?.() || [];
                this.menue(s, 'Instrumente aus Mods', [
                    ...mods.map(m => ({ titel: m.name, text: `von ${m.mod}`, los: () => this.vorhoeren(s, `mod:${m.modId}:${m.id}`) })),
                    { titel: 'Modding Bibliothek öffnen', text: 'Mods mit „astrie.klang.instrument“ bringen eigene Instrumente mit', los: () => window.openModBibliothek?.() }
                ]);
            }, { signal });
        },

        _fussRendern(s) {
            const mods = window.AstrieMods?.klangInstrumente?.() || [];
            s.q('mods-text').textContent = mods.length
                ? `${mods.length === 1 ? 'Ein Instrument' : `${mods.length} Instrumente`} von Mods im Raster: ${mods.map(m => m.name).join(', ')}.`
                : 'Mods können eigene Instrumente beisteuern (astrie.klang.*) – z. B. einen Synthesizer.';
        },

        // ------------------------------------------------------------------ Menü (Dialog)

        _menueBinden(s) {
            const { q, signal } = s;
            q('menue-zu').addEventListener('click', () => this.menueZu(s), { signal });
            q('menue').addEventListener('click', event => { if (event.target === q('menue')) this.menueZu(s); }, { signal });
            q('menue').addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); this.menueZu(s); } }, { signal });
        },

        menue(s, titel, eintraege, hinweis = '') {
            s.q('menue-titel').textContent = titel;
            const liste = s.q('menue-liste');
            liste.replaceChildren(...eintraege.map(e => {
                const k = knopf(`Kk-menue-eintrag${e.gefahr ? ' gefahr' : ''}`);
                k.append(el('b', null, e.titel), el('span', null, e.text || ''));
                k.disabled = Boolean(e.aus);
                k.addEventListener('click', async () => {
                    this.menueZu(s);
                    try { await e.los(); } catch (fehler) {
                        console.error('[Klangkasten]', fehler);
                        melden('Hat nicht geklappt', fehler.message || String(fehler), 'fehler');
                    }
                });
                return k;
            }), ...(hinweis ? [el('p', 'Kk-menue-hinweis', hinweis)] : []));
            s.q('menue').hidden = false;
            if (!window.Touch?.aktiv) setTimeout(() => liste.querySelector('button')?.focus(), 20); // am Handy kein Fokusrahmen
        },

        menueZu(s) { s.q('menue').hidden = true; },

        // ------------------------------------------------------------------ Speichern als …

        speichernMenue(s) {
            const eigen = name => Boolean(window.Sound?.eigene?.[name]);
            const eintraege = [
                { titel: 'Loop im Mediaplayer', text: 'Alle Muster mit Noten nacheinander, zweimal – als WAV in deine Mediathek', los: () => this.alsLoop(s) },
                { titel: 'Benachrichtigungston', text: `Muster ${s.p.aktiv} einmal – klingt bei jeder Mitteilung`, los: () => this.alsTon(s, 'notification-default', 'Benachrichtigungston') },
                { titel: 'Erfolg-Sound', text: `Muster ${s.p.aktiv} einmal – statt der osu!-Medaille`, los: () => this.alsTon(s, 'achievement', 'Erfolg-Sound') },
                { titel: 'Hitsound-Set für deinen Skin', text: 'Bass, Clap, Hi-Hat, Finish und Tick werden die Hitsounds deines osu!-Skins', los: () => this.alsHitsounds(s) },
                { titel: 'Als WAV herunterladen', text: 'Der Loop als Datei', los: () => this.alsDatei(s) }
            ];
            if (eigen('notification-default')) eintraege.push({ titel: 'Standard-Benachrichtigungston zurück', text: 'Deinen eigenen Ton entfernen', los: () => this.tonZurueck('notification-default') });
            if (eigen('achievement')) eintraege.push({ titel: 'Standard-Erfolg-Sound zurück', text: 'Wieder die osu!-Medaille', los: () => this.tonZurueck('achievement') });
            this.menue(s, 'Speichern als …', eintraege);
        },

        _musterMitNoten(s) {
            const liste = Object.keys(s.p.muster).sort().filter(b => Object.entries(s.p.muster[b]).some(([id, w]) => id !== 'kiai' && w.slice(0, this.n(s)).some(Boolean)));
            return liste.length ? liste : [s.p.aktiv];
        },

        async _render(s, buchstaben, { wiederholen = 1, schleife = false } = {}) {
            await this._tonLaden(s);
            const n = this.n(s);
            const takte = [];
            for (let r = 0; r < wiederholen; r++) buchstaben.forEach(b => takte.push({ n, schritte: s.p.muster[b] }));
            const spuren = this.spuren(s).filter(spur => spur !== KIAI).map(spur => ({ id: spur.id, laut: this.laut(s, spur.id) }));
            return K.rendern({ takte, spuren, puffer: s.puffer, bpm: s.p.bpm, swing: s.p.swing, schleife });
        },

        _dateiname(s, endung = 'wav') { return `${s.p.name.replace(/[\\/:*?"<>|]+/g, '').trim() || 'Beat'}.${endung}`; },

        async alsLoop(s) {
            const puffer = await this._render(s, this._musterMitNoten(s), { wiederholen: 2, schleife: true });
            const datei = new File([K.wav(puffer)], this._dateiname(s), { type: 'audio/wav' });
            if (!window.Mediaplayer) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
            await window.openMusikplayerPanel?.();
            const mp = window.Mediaplayer;
            if (!mp?.importFiles) throw new Error('Der Mediaplayer ist gerade nicht verfügbar.');
            await mp.libraryReady;
            await mp.importFiles([datei], { leise: true });
            melden('Loop gespeichert', `${zitat(s.p.name)} (${zahl(puffer.duration)} s) ist jetzt in deinem Mediaplayer.`, 'erfolg');
        },

        async alsDatei(s) {
            const puffer = await this._render(s, this._musterMitNoten(s), { wiederholen: 2, schleife: true });
            const url = URL.createObjectURL(K.wav(puffer));
            const a = el('a');
            a.href = url;
            a.download = this._dateiname(s);
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10_000);
        },

        async alsTon(s, name, titel) {
            if (!window.Sound?.eigenerTon) throw new Error('Eigene Töne gehen hier nicht.');
            const puffer = await this._render(s, [s.p.aktiv]);
            await window.Sound.eigenerTon(name, K.wav(puffer));
            window.Sound.play(name);
            melden(`${titel} gesetzt`, `Muster ${s.p.aktiv} aus ${zitat(s.p.name)} (${zahl(puffer.duration)} s). Zurück zum Standard geht über „Speichern als …“.`, 'erfolg');
        },

        async tonZurueck(name) {
            await window.Sound?.eigenerTon?.(name, null);
            window.Sound?.play?.(name);
        },

        async alsHitsounds(s) {
            if (!window.Mediaplayer) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
            const mp = window.Mediaplayer;
            const skins = mp.skinsLoaded ? mp.skins : await mp.readOsuSkins();
            const aktiv = (skins || []).find(skin => skin.id === window.Nutzerspeicher?.getSetting?.('osuSkinId', ''));
            if (!aktiv) {
                melden('Kein osu!-Skin aktiv', 'Lade im Mediaplayer einen osu!-Skin (osu! → Skin) – dann kann der Klangkasten seine Hitsounds hineinlegen.');
                return;
            }
            const ok = await window.Popup?.confirm?.(`Die Hitsounds von „${aktiv.name}“ werden durch deine Klangkasten-Sounds ersetzt (alle Sample-Sets). Die übrigen Teile des Skins bleiben.`, {
                title: 'Hitsound-Set übernehmen', confirmLabel: 'Ersetzen', type: 'warning'
            }) ?? true;
            if (!ok) return;
            await this._tonLaden(s);
            const arten = { bass: 'hitnormal', clap: 'hitclap', hihat: 'hitwhistle', finish: 'hitfinish', tick: 'slidertick' };
            const toene = { ...(aktiv.assets.hitSounds || {}) };
            for (const [id, art] of Object.entries(arten)) {
                const ton = s.puffer.get(id);
                if (!ton) continue;
                const einzeln = await K.rendern({ takte: [{ n: 1, schritte: { [id]: [2] } }], spuren: [{ id, laut: this.laut(s, id) }], puffer: s.puffer, bpm: s.p.bpm, swing: 0 });
                const wav = K.wav(einzeln);
                ['normal', 'soft', 'drum'].forEach(set => {
                    Object.keys(toene).forEach(datei => { if (datei.toLowerCase().replace(/\.(wav|ogg|mp3)$/, '') === `${set}-${art}`) delete toene[datei]; });
                    toene[`${set}-${art}.wav`] = wav;
                });
            }
            aktiv.assets.hitSounds = toene;
            await mp.storeOsuSkin(aktiv);
            const geladen = mp.skins?.find(skin => skin.id === aktiv.id);
            if (geladen) geladen.assets.hitSounds = toene;
            window.Osu?._buffers?.forEach((_, schluessel) => { if (schluessel.startsWith(`skin:${aktiv.id}:`)) window.Osu._buffers.delete(schluessel); });
            melden('Hitsound-Set gespeichert', `„${aktiv.name}“ klingt jetzt nach deinem Klangkasten – spiel eine Beatmap!`, 'erfolg');
        },

        // ------------------------------------------------------------------ Aus einer Beatmap

        async _beatmaps() {
            if (!window.Mediaplayer) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
            const mp = window.Mediaplayer;
            if (mp?.tracks?.length) return mp.tracks.filter(t => t.beatmap?.hitEvents?.length);
            const db = await mp.openDB();
            const alle = await new Promise((resolve, reject) => {
                const anfrage = db.transaction(mp.DB_STORE).objectStore(mp.DB_STORE).getAll();
                anfrage.onsuccess = () => resolve(anfrage.result || []);
                anfrage.onerror = () => reject(anfrage.error);
            });
            return alle.filter(t => t.beatmap?.hitEvents?.length).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
        },

        async beatmapMenue(s) {
            let maps = [];
            try { maps = await this._beatmaps(); } catch (fehler) { console.warn('[Klangkasten]', fehler); }
            if (!maps.length) {
                this.menue(s, 'Aus einer Beatmap', [
                    { titel: 'osu! öffnen', text: 'Beatmaps finden und in den Mediaplayer laden', los: () => window.openBrowser?.('astrie://osu') }
                ], 'Noch keine Beatmaps im Mediaplayer.');
                return;
            }
            const laeuft = window.Mediaplayer?.tracks?.[window.Mediaplayer.currentIndex];
            if (laeuft?.beatmap) maps = [laeuft, ...maps.filter(m => m.id !== laeuft.id)];
            this.menue(s, 'Aus einer Beatmap', maps.slice(0, 12).map(t => ({
                titel: t.beatmap.title || t.title,
                text: [t.beatmap.artist || t.artist, t.beatmap.difficultyName && `[${t.beatmap.difficultyName}]`, t === laeuft && (window.Sprache ? Sprache.t('· läuft gerade') : '· läuft gerade')].filter(Boolean).join(' '),
                los: () => this.ausBeatmap(s, t)
            })), 'Der Rhythmus wird zu Schritten (4 Takte → Muster A–D), Kiai-Abschnitte zur Kiai-Spur.');
        },

        /** Beatmap → Muster: ab dem ersten Kiai (sonst Vorschau/erste Note) vier Takte, Noten auf 16tel gerundet */
        ausBeatmap(s, track) {
            const bm = track.beatmap;
            const osu = window.Osu;
            const timeline = osu.timelineFor(bm) || [];
            const ereignisse = bm.hitEvents;
            const kiaiStart = timeline.find(p => p.kiai)?.time;
            const start = Number.isFinite(kiaiStart) ? kiaiStart : bm.previewTime > 0 ? bm.previewTime : ereignisse[0].time;
            const punkt = osu._stateAt(timeline, start);
            const beatLaenge = punkt.beatLength > 0 ? punkt.beatLength : 60000 / 120;
            const takt = punkt.meter === 3 ? 3 : 4;
            const beat = Math.floor((start - punkt.beatOffset) / beatLaenge + 0.001);
            const taktBeginn = punkt.beatOffset + Math.floor(beat / takt) * takt * beatLaenge;
            const schritt = beatLaenge / 4;
            const n = takt * 4;
            const muster = {};
            [...'ABCD'].forEach((b, k) => {
                const von = taktBeginn + k * n * schritt;
                const m = {};
                const an = (id, i, w = 1) => { m[id] ||= Array(MAX_SCHRITTE).fill(0); m[id][i] = Math.max(m[id][i], w); };
                ereignisse.forEach(e => {
                    const i = Math.round((e.time - von) / schritt);
                    if (i < 0 || i >= n) return;
                    if (e.kind === 'tick') { an('tick', i); return; }
                    const hs = e.hitSound || 0;
                    if (hs & 2) an('hihat', i);
                    if (hs & 4) an('finish', i);
                    if (hs & 8) an('clap', i);
                    if (!(hs & 14) || i % 4 === 0) an('bass', i);
                });
                for (let i = 0; i < n; i++) if (osu._stateAt(timeline, von + i * schritt + 1).kiai) an('kiai', i);
                muster[b] = m;
            });
            this.stopp(s);
            s.p.muster = muster;
            s.p.aktiv = 'A';
            s.p.takt = takt;
            s.p.bpm = klemmen(Math.round(60000 / beatLaenge), 60, 300);
            s.p.swing = 0;
            s.p.name = `Aus „${(bm.title || track.title || 'Beatmap').slice(0, 28)}“`;
            this.speichern(s);
            this.zeichnen(s);
            melden('Rhythmus übernommen', `${s.p.bpm} BPM, vier Takte in Muster A–D${Number.isFinite(kiaiStart) ? ' – ab dem ersten Kiai' : ''}.`, 'erfolg');
        },

        // ------------------------------------------------------------------ Handy

        _groesse(s) {
            const breite = s.app.getBoundingClientRect().width;
            const handy = Boolean(window.Touch?.aktiv) || breite < 640;
            s.app.classList.toggle('schmal', !handy && breite < 900);
            if (handy !== s.handy) {
                s.handy = handy;
                s.app.classList.toggle('handy', handy);
                s.q('handy').hidden = !handy;
                this._handyRendern(s);
            }
        },

        _handyRendern(s) {
            if (!s.handy) return;
            const { q } = s;
            q('h-muster').textContent = `Muster ${s.p.aktiv}`;
            q('h-name').textContent = s.p.name;
            q('h-bpm').querySelector('b').textContent = `${s.p.bpm} BPM`;
            const spur = this.spuren(s).find(x => x.id === s.handySpur) || K.INSTRUMENTE[0];
            const n = this.n(s);
            const streifen = q('streifen');
            streifen.style.setProperty('--f', spur.pad);
            streifen.replaceChildren(...Array.from({ length: n }, (_, i) => {
                const w = this.wert(s, spur.id, i);
                const z = el('i', `${w ? 'x' : ''}${w === 2 ? ' akz' : ''}${i === s.schritt ? ' jetzt' : ''}${i % 4 ? '' : ' beat'}`);
                z.dataset.i = String(i);
                return z;
            }));
            streifen.setAttribute('aria-label', `Schritte von ${spur.name} – antippen zum Setzen`);
            const hinweise = { bass: 'tippen = spielen', clap: 'halten = Schritte', hihat: 'Wischen = Rolle', finish: 'Zwei Finger = laut', kiai: 'halten = Sternregen' };
            const pads = this.spuren(s).filter(x => x.id !== 'tick').map(x => {
                const pad = knopf(`Kk-pad${x.id === s.handySpur ? ' gewaehlt' : ''}`);
                pad.dataset.spur = x.id;
                pad.style.setProperty('--pad', x.pad);
                const unter = x.id === 'aufnahme' ? (s.aufnahme ? `Mikro · ${zahl(s.aufnahme.duration)} s` : 'halten = aufnehmen') : hinweise[x.id] || x.unter || 'tippen = spielen';
                pad.append(el('b', null, x.id === 'kiai' ? 'Kiai!' : x.id === 'aufnahme' ? 'Aufnahme' : x.name), el('small', null, unter));
                return pad;
            });
            q('pads').replaceChildren(...pads);
        },

        _handyBinden(s) {
            const { q, signal } = s;
            q('h-play').addEventListener('click', () => this.umschalten(s), { signal });
            q('h-muster').addEventListener('click', () => {
                const liste = Object.keys(s.p.muster).sort();
                this.musterWaehlen(s, liste[(liste.indexOf(s.p.aktiv) + 1) % liste.length]);
            }, { signal });
            q('h-mehr').addEventListener('click', () => this.menue(s, 'Klangkasten', [
                { titel: 'Speichern als …', text: 'Loop, Benachrichtigungston, Erfolg-Sound, Hitsound-Set', los: () => this.speichernMenue(s) },
                { titel: 'Aus einer Beatmap', text: 'Rhythmus einer Map übernehmen', los: () => this.beatmapMenue(s) },
                { titel: `Skin: ${this._skin(s)?.name || 'Standard'}`, text: 'Zum nächsten Skin mit Hitsounds', los: () => this.skinWechseln(s) },
                { titel: `Takt: ${s.p.takt}/4`, text: `Auf ${s.p.takt === 4 ? '3/4' : '4/4'} umstellen`, los: () => this.taktWechseln(s) },
                { titel: `Swing: ${s.p.swing} %`, text: 'Tippen: 0 → 12 → 25 → 40 %', los: () => { s.p.swing = { 0: 12, 12: 25, 25: 40 }[s.p.swing] ?? 0; this.speichern(s); } },
                { titel: `Muster ${s.p.aktiv} leeren`, text: 'Alle Schritte löschen', gefahr: true, los: () => { s.p.muster[s.p.aktiv] = {}; this.speichern(s); this.zeichnen(s); } }
            ]), { signal });

            // Tap-Tempo: zweimal (oder öfter) im Takt tippen
            q('h-bpm').addEventListener('click', () => {
                const jetzt = performance.now();
                s.taps = s.taps.filter(t => jetzt - t < 2000).concat(jetzt).slice(-5);
                if (s.taps.length < 2) { q('h-bpm').querySelector('small').textContent = 'Weiter im Takt tippen …'; return; }
                const abstaende = s.taps.slice(1).map((t, i) => t - s.taps[i]);
                s.p.bpm = klemmen(Math.round(60000 / (abstaende.reduce((a, b) => a + b, 0) / abstaende.length)), 60, 300);
                q('h-bpm').querySelector('b').textContent = `${s.p.bpm} BPM`;
                q('h-bpm').querySelector('small').textContent = 'Zweimal tippen = im Takt tappen';
                this._leisteRendern(s);
                this.speichern(s);
            }, { signal });

            q('streifen').addEventListener('click', event => {
                const z = event.target.closest('i');
                if (!z) return;
                const i = Number(z.dataset.i);
                this.setzen(s, s.handySpur, i, this.wert(s, s.handySpur, i) ? 0 : 1);
                this._handyRendern(s);
                this._rasterRendern(s);
            }, { signal });

            // Pads: tippen, halten, wischen, zwei Finger
            const aktiv = new Map(); // Pad-Spur → { start, x, y, zeiger:Set, timer, gehalten, rolle, aufnahme }
            const pads = q('pads');
            pads.addEventListener('pointerdown', event => {
                const pad = event.target.closest('.Kk-pad');
                if (!pad) return;
                event.preventDefault();
                const id = pad.dataset.spur;
                let g = aktiv.get(id);
                if (g) {
                    // zweiter Finger auf demselben Pad: laut
                    g.zeiger.add(event.pointerId);
                    if (performance.now() - g.start < 250) {
                        this._padSpielen(s, id, 2);
                        g.laut = true;
                    }
                    return;
                }
                pad.classList.add('druck');
                g = { start: performance.now(), x: event.clientX, y: event.clientY, zeiger: new Set([event.pointerId]), gehalten: false, pad };
                aktiv.set(id, g);
                try { pad.setPointerCapture(event.pointerId); } catch { /* egal */ }
                if (id === 'aufnahme') {
                    g.timer = setTimeout(async () => {
                        g.gehalten = true;
                        pad.classList.add('nimmt');
                        pad.querySelector('small').textContent = '● nimmt auf …';
                        try { g.aufnahme = await K.aufnehmen(2); } catch {
                            pad.classList.remove('nimmt');
                            melden('Mikrofon geht nicht', 'Erlaube das Mikrofon für AstrieOS, dann klappt die Aufnahme.', 'warnung');
                        }
                    }, 280);
                    return;
                }
                if (id === 'kiai') {
                    this._padSpielen(s, id, 1);
                    g.timer = setInterval(() => { g.gehalten = true; window.Osu?.kiaiEffekt?.('regen', (g.seite = g.seite === 'left' ? 'right' : 'left')); if (s.spielt) this._liveSetzen(s, 'kiai', 1); }, 650);
                    return;
                }
                this._padSpielen(s, id, 1);
                g.timer = setTimeout(() => {
                    g.gehalten = true;
                    s.handySpur = id;
                    navigator.vibrate?.(12);
                    this._handyRendern(s);
                    q('streifen').animate?.([{ transform: 'scale(1.04)' }, { transform: 'none' }], { duration: 220 });
                }, 380);
            }, { signal });
            pads.addEventListener('pointermove', event => {
                const pad = event.target.closest('.Kk-pad') || [...aktiv.values()].find(g => g.zeiger.has(event.pointerId))?.pad;
                const g = pad && aktiv.get(pad.dataset.spur);
                if (!g || g.rolle || pad.dataset.spur === 'aufnahme' || pad.dataset.spur === 'kiai') return;
                if (Math.hypot(event.clientX - g.x, event.clientY - g.y) > 26) {
                    // Wischen = Rolle: vier schnelle Schläge
                    g.rolle = true;
                    clearTimeout(g.timer);
                    const ctx = K.kontext();
                    const abstand = Math.min(0.07, this.schrittDauer(s) / 2);
                    for (let k = 1; k < 4; k++) K.spielen(s.puffer.get(pad.dataset.spur), this.laut(s, pad.dataset.spur) * (0.5 + k * 0.12), ctx.currentTime + k * abstand);
                    if (s.spielt) this._liveSetzen(s, pad.dataset.spur, 1, 1);
                }
            }, { signal });
            const loslassen = async event => {
                const eintrag = [...aktiv.entries()].find(([, g]) => g.zeiger.has(event.pointerId));
                if (!eintrag) return;
                const [id, g] = eintrag;
                g.zeiger.delete(event.pointerId);
                if (g.zeiger.size) return;
                aktiv.delete(id);
                clearTimeout(g.timer);
                clearInterval(g.timer);
                g.pad.classList.remove('druck', 'nimmt');
                if (id === 'aufnahme') {
                    if (g.aufnahme) {
                        const puffer = await g.aufnahme.stopp();
                        if (puffer) await this.aufnahmeSetzen(s, puffer);
                        else { melden('Nichts gehört', 'Halte das Pad gedrückt und sag etwas Kurzes.'); this._handyRendern(s); }
                    } else if (!g.gehalten) this._padSpielen(s, id, 1);
                    s.handySpur = id;
                    this._handyRendern(s);
                    return;
                }
                if (id === 'kiai' && !s.spielt) setTimeout(() => window.Osu?.kiaiEffekt?.('ende'), g.gehalten ? 900 : 1600);
                if (!g.gehalten && !g.rolle && id !== s.handySpur && id !== 'kiai') { s.handySpur = id; this._handyRendern(s); }
            };
            pads.addEventListener('pointerup', loslassen, { signal });
            pads.addEventListener('pointercancel', loslassen, { signal });
            pads.addEventListener('contextmenu', event => event.preventDefault(), { signal });
        },

        _padSpielen(s, id, w) {
            this.vorhoeren(s, id, w === 2 ? 1.35 : 1);
            if (s.spielt) this._liveSetzen(s, id, w);
        },

        /** Während es läuft: Pad-Schlag auf den nächstgelegenen Schritt legen */
        _liveSetzen(s, id, w, plus = 0) {
            const n = this.n(s);
            const i = (this._jetztSchritt(s) + plus) % n;
            if (i < 0) return;
            this.setzen(s, id, i, Math.max(this.wert(s, id, i), w));
            this._handyRendern(s);
            this._rasterRendern(s);
        }
    };

    window.Klangkasten = Klangkasten;
})();
