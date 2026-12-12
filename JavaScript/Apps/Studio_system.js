/* Astrie Studio – Phase 3: System-Teile, eigene Schriften und Animationen (Laufzeit).
 *
 *  - System-Teile: die echten Teile von AstrieOS (Topbar, Taskleiste, Mediaplayer, Dock, TV-Kopfzeile …).
 *    Einstellung je Bildschirm in astrieStudio.system[schirm][teil] (geprüft in Studio.js: teilSaeubern).
 *    Angewandt wird nur über ein eigenes <style> (translate/scale + Aussehen) – das DOM der Teile bleibt unberührt.
 *    Sicherheit: Teile bleiben immer ganz im Bild, Pflicht-Teile lassen sich nicht ausblenden,
 *    Strg + Alt + R setzt alle System-Teile zurück, „#studio-sicher“ in der Adresse schaltet alles ab.
 *  - Schriften: Google Fonts (erst nach Zustimmung, dann lokal gespeichert), eigene Dateien (.ttf/.otf/.woff/.woff2)
 *    und die Schriften, die in AstrieOS dabei sind. Gespeichert in IndexedDB „astrieos_studio“ → „schriften“.
 *  - Animationen: Keyframe-Spuren (Größe, Drehung, X, Y, Deckkraft, Leuchten) mit Auslösern
 *    (Start, Hover, Klick, Kiai, jeder Beat, neue Mitteilung, immer). Bei „Animationen: Ruhig“ nur Blenden.
 * Der Editor dazu steht in Studio_editor_system.js. */
(() => {
    'use strict';

    const S = () => window.Studio;
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const zahl = (wert, min, max, standard) => {
        const n = Number(wert);
        return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : standard;
    };

    // ================================================================== System-Teile
    // sel: das Teil selbst (wird verschoben) · flaeche: wo Glas/Ecken/Farbe hingehören · ref: Platz auf dem Referenz-Bildschirm,
    // wenn das Teil gerade nicht zu sehen ist · deckkraft: darf die Deckkraft geändert werden (nicht bei Teilen, die sich selbst ein-/ausblenden)
    const TEILE = {
        desktop: [
            { id: 'topbar', name: 'Topbar', icon: 'topbar', sel: '.Topbar-ui', flaeche: '.Topbar-content', messen: '.Topbar-content', schieben: true, deckkraft: true, modus: 'reive', ref: [14, 14, 560, 64], pflicht: true },
            { id: 'taskleiste', name: 'Taskleiste', icon: 'taskleiste', sel: '.Taskbar-ui', flaeche: '.Taskbar-content', messen: '.Taskbar-content', schieben: true, deckkraft: true, modus: 'reive', ref: [560, 1120, 800, 66], pflicht: true },
            { id: 'orbitleiste', name: 'Orbit-Leiste', icon: 'orbit', sel: '.Orbit-leiste', flaeche: '.Orbit-leiste', schieben: true, deckkraft: true, modus: 'orbit', ref: [700, 1120, 520, 66], pflicht: true },
            { id: 'mediaplayer', name: 'Mediaplayer', icon: 'music', sel: '.Mediaplayer-placeholder', flaeche: '.Mediaplayer-placeholder', schieben: true, ref: [18, 110, 544, 420], startplatz: true },
            { id: 'mitteilungen', name: 'Mitteilungen', icon: 'bell', sel: '.Bn-stapel', flaeche: '.Bn-karte', schieben: true, ref: [1522, 18, 380, 120], startplatz: true },
            { id: 'startmenue', name: 'Startmenü', icon: 'app', sel: '.Mn', flaeche: '.Mn-glas' },
            { id: 'fenster', name: 'Fenster', icon: 'fenster', sel: '.Window-outline, .Window-content', flaeche: '.Window-content', ecken: '.Window-outline, .Window-content' },
            { id: 'visualizer', name: 'Visualizer', icon: 'chart', sel: '.Desktop-visualizer', deckkraft: true, ausblenden: true, keinGlas: true }
        ],
        handy: [
            { id: 'statusleiste', name: 'Statusleiste', icon: 'topbar', sel: '.Tm-status, .To-status, .Ts-status', deckkraft: true, keinGlas: true },
            { id: 'dock', name: 'Dock', icon: 'taskleiste', sel: '.To-leiste, .Tm-suche, .Ts-tabs', flaeche: '.To-leiste, .Tm-suche, .Ts-tabs', schieben: true, nurY: true, deckkraft: true, pflicht: true },
            { id: 'mediaplayer', name: 'Mediaplayer', icon: 'music', sel: '.Tm-pille, .Ts-weiter, .To-musik', flaeche: '.Tm-pille, .Ts-weiter, .To-musik', deckkraft: true }
        ],
        tv: [
            { id: 'kopfzeile', name: 'Kopfzeile', icon: 'topbar', sel: '.Tv-kopf', schieben: true, deckkraft: true, ref: [85, 32, 1750, 64], keinGlas: true },
            { id: 'kacheln', name: 'Kacheln', icon: 'app', sel: '.Tv-kachel, .Tv-karte', flaeche: '.Tv-kachel, .Tv-karte' }
        ]
    };

    // ================================================================== Schriften
    const DABEI = [
        { id: 'd:Google-sans', name: 'Google Sans', familie: 'Google-sans', gewichte: '400,500,600,700' },
        { id: 'd:Fredoka', name: 'Fredoka', familie: 'Fredoka', gewichte: '400,600' },
        { id: 'd:Jetbrains-mono', name: 'JetBrains Mono', familie: 'Jetbrains-mono', gewichte: '400,700' },
        { id: 'd:Monocraft', name: 'Monocraft', familie: 'Monocraft', gewichte: '400' }
    ];
    const KATEGORIEN = { s: 'Ohne Serifen', r: 'Mit Serifen', d: 'Display', h: 'Handschrift', m: 'Monospace' };
    const GOOGLE_OK = 'studioGoogleFonts';
    const MAX_DATEI = 8e6;
    const keyFuer = id => `${S().kontoId()}|${id}`;
    const css = wert => `"${String(wert).replace(/["\\]/g, '')}"`;

    const Schriften = {
        DABEI, KATEGORIEN,
        _bereit: new Map(),     // id → Promise (FontFaces geladen)
        _namen: new Map(),      // id → Anzeigename (eigene Dateien)
        _vorschau: new Map(),   // Google-Familie → Promise
        _liste: null,

        familieName(id) {
            if (!id) return '';
            if (id.startsWith('d:')) return DABEI.find(f => f.id === id)?.familie || '';
            return id.startsWith('g:') ? `AsG ${id.slice(2)}` : `AsF ${id.slice(2)}`;
        },

        /** CSS-Wert für font-family – lädt die Schrift dabei im Hintergrund. */
        familie(id) {
            const name = this.familieName(id);
            if (!name) return '';
            if (!id.startsWith('d:')) this.laden(id);
            return css(name);
        },

        name(id) {
            if (!id) return T('Standard');
            if (id.startsWith('d:')) return DABEI.find(f => f.id === id)?.name || id.slice(2);
            if (id.startsWith('g:')) return id.slice(2);
            return this._namen.get(id) || S().daten().schriften.find(f => f.id === id)?.name || T('Eigene Schrift');
        },

        googleErlaubt() { return window.Nutzerspeicher?.getSetting?.(GOOGLE_OK, false) === true; },
        googleErlauben(an = true) { window.Nutzerspeicher?.setSetting?.(GOOGLE_OK, Boolean(an)); },

        /** Liste aller Google-Schriften (liegt in AstrieOS – dafür wird Google nicht gefragt). [name, kategorie, gewichte, kursiv] */
        async googleListe() {
            if (!this._liste) {
                this._liste = fetch('/Res/Font/Google/liste.json').then(r => (r.ok ? r.json() : [])).catch(() => []);
            }
            return this._liste;
        },

        async _store(modus) { return S().store(modus, 'schriften'); },

        async holen(id) {
            try { return await S().req((await this._store('readonly')).get(keyFuer(id))); } catch { return null; }
        },

        async alle() {
            try {
                const liste = await S().req((await this._store('readonly')).index('konto').getAll(S().kontoId()));
                liste.forEach(f => this._namen.set(f.schrift, f.name));
                return liste.sort((a, b) => b.zeit - a.zeit);
            } catch { return []; }
        },

        async _speichern(eintrag) {
            await S().req((await this._store('readwrite')).put({ ...eintrag, id: keyFuer(eintrag.schrift), konto: S().kontoId(), zeit: Date.now() }));
            this._namen.set(eintrag.schrift, eintrag.name);
            window.dispatchEvent(new CustomEvent('astrie-studio-schriften'));
        },

        async entfernen(id) {
            try { await S().req((await this._store('readwrite')).delete(keyFuer(id))); } catch { /* still */ }
            this._bereit.delete(id);
            window.dispatchEvent(new CustomEvent('astrie-studio-schriften'));
        },

        /** Lädt eine gespeicherte Schrift in document.fonts. Google-Schriften, die fehlen, nur mit Zustimmung nachladen. */
        laden(id) {
            if (!id || id.startsWith('d:')) return Promise.resolve(true);
            if (this._bereit.has(id)) return this._bereit.get(id);
            const p = (async () => {
                let eintrag = await this.holen(id);
                if (!eintrag && id.startsWith('g:') && this.googleErlaubt()) {
                    const info = (await this.googleListe()).find(f => f[0] === id.slice(2));
                    if (info) eintrag = await this.googleHolen(info[0], info[2]).catch(() => null);
                }
                if (!eintrag?.dateien?.length) { this._bereit.delete(id); return false; }
                const familie = this.familieName(id);
                for (const d of eintrag.dateien) {
                    try {
                        const ff = new FontFace(familie, await d.blob.arrayBuffer(), { weight: d.gewicht || '400', style: d.stil || 'normal', ...(d.bereich ? { unicodeRange: d.bereich } : {}) });
                        document.fonts.add(ff);
                        ff.load().catch(() => {});
                    } catch (fehler) { console.warn('[Studio] Schrift lässt sich nicht laden:', id, fehler); }
                }
                return true;
            })();
            this._bereit.set(id, p);
            return p;
        },

        /** Google-Schrift herunterladen (latin + latin-ext) und lokal speichern. */
        async googleHolen(name, gewichte = '400') {
            if (!this.googleErlaubt()) throw new Error(T('Google Fonts ist noch nicht erlaubt.'));
            let achse = '';
            if (/^\d+\.\.\d+$/.test(gewichte)) achse = `:wght@${gewichte}`;
            else {
                const w = String(gewichte).split(',').map(Number).filter(Boolean);
                const wahl = [...new Set([400, 600, 700].filter(x => w.includes(x)).concat(w.slice(0, 1)))].sort((a, b) => a - b).slice(0, 4);
                if (wahl.length > 1 || (wahl[0] && wahl[0] !== 400)) achse = `:wght@${wahl.join(';')}`;
            }
            const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(name).replace(/%20/g, '+')}${achse}&display=swap`;
            const antwort = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
            if (!antwort.ok) throw new Error(T('Google Fonts antwortet nicht ({1}).', antwort.status));
            const text = await antwort.text();
            const bloecke = [...text.matchAll(/\/\*\s*([a-z-]+)\s*\*\/\s*@font-face\s*{([^}]*)}/g)];
            const nehmen = bloecke.filter(b => b[1] === 'latin' || b[1] === 'latin-ext');
            const dateien = [];
            for (const [, , inhalt] of (nehmen.length ? nehmen : bloecke).slice(0, 12)) {
                const quelle = inhalt.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/)?.[1];
                if (!quelle) continue;
                const r = await fetch(quelle, { credentials: 'omit', referrerPolicy: 'no-referrer' });
                if (!r.ok) continue;
                const blob = await r.blob();
                if (blob.size > 3e6 || !(await this._istSchrift(blob))) continue;
                dateien.push({
                    blob,
                    gewicht: inhalt.match(/font-weight:\s*([\d ]+);/)?.[1]?.trim() || '400',
                    stil: inhalt.match(/font-style:\s*(\w+);/)?.[1] || 'normal',
                    bereich: inhalt.match(/unicode-range:\s*([^;]+);/)?.[1]?.trim() || ''
                });
            }
            if (!dateien.length) throw new Error(T('„{1}“ ließ sich nicht laden.', name));
            const eintrag = { schrift: `g:${name}`, name, quelle: 'google', gewichte, dateien };
            await this._speichern(eintrag);
            return eintrag;
        },

        /** Kleine Vorschau einer Google-Schrift (nur die Zeichen des Beispieltexts). */
        googleVorschau(name, beispiel) {
            if (!this.googleErlaubt()) return Promise.resolve(false);
            if (this._vorschau.has(name)) return this._vorschau.get(name);
            const p = (async () => {
                const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(name).replace(/%20/g, '+')}&text=${encodeURIComponent(beispiel)}`;
                const text = await (await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' })).text();
                const quelle = text.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/)?.[1];
                if (!quelle) return false;
                const ff = new FontFace(`AsV ${name}`, `url(${quelle})`);
                document.fonts.add(ff);
                await ff.load();
                return true;
            })().catch(() => false);
            this._vorschau.set(name, p);
            return p;
        },

        async _istSchrift(blob) {
            const kopf = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
            const s = String.fromCharCode(...kopf);
            return s === 'wOF2' || s === 'wOFF' || s === 'OTTO' || s === 'true' || (kopf[0] === 0 && kopf[1] === 1 && kopf[2] === 0 && kopf[3] === 0);
        },

        /** Eigene Schriftdatei prüfen und speichern. Gibt die neue ID zurück. */
        async dateiHinzufuegen(datei) {
            if (!datei) throw new Error(T('Keine Datei.'));
            if (!/\.(ttf|otf|woff2?)$/i.test(datei.name || '')) throw new Error(T('„{1}“ ist keine Schriftdatei (.ttf, .otf, .woff, .woff2).', datei.name || '?'));
            if (datei.size > MAX_DATEI) throw new Error(T('„{1}“ ist zu groß (höchstens 8 MB).', datei.name));
            if (!(await this._istSchrift(datei))) throw new Error(T('„{1}“ ist keine gültige Schrift.', datei.name));
            const id = `f:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
            // Probe: lässt sich die Schrift wirklich laden?
            try {
                const probe = new FontFace(`AsProbe ${id}`, await datei.arrayBuffer());
                await probe.load();
            } catch {
                throw new Error(T('„{1}“ ist keine gültige Schrift.', datei.name));
            }
            const name = String(datei.name).replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').slice(0, 60) || T('Eigene Schrift');
            await this._speichern({ schrift: id, name, quelle: 'datei', groesse: datei.size, dateiname: String(datei.name).slice(0, 80), dateien: [{ blob: datei.slice(0, datei.size, datei.type || 'font/ttf'), gewicht: '100 900', stil: 'normal' }] });
            this.laden(id);
            return id;
        }
    };

    // ================================================================== Animationen
    const KURVEN = { sanft: 'cubic-bezier(.3, 0, .2, 1)', federnd: 'cubic-bezier(.3, 1.6, .5, 1)', linear: 'linear', snap: 'cubic-bezier(.1, .9, .1, 1)' };
    const VORLAGEN = {
        einschweben: { name: 'Einschweben', icon: 'pfeil', anim: { ausloeser: 'start', dauer: 600, kurve: 'sanft', spuren: { y: [[0, 40], [1, 0]], deckkraft: [[0, 0], [1, 100]] } } },
        pulsieren: { name: 'Pulsieren', icon: 'circ', anim: { ausloeser: 'immer', dauer: 1600, kurve: 'sanft', spuren: { skal: [[0, 100], [0.5, 105], [1, 100]] } } },
        kiaiblitz: { name: 'Kiai-Blitz', icon: 'blitz', anim: { ausloeser: 'kiai', dauer: 600, kurve: 'federnd', spuren: { skal: [[0, 100], [0.2, 106], [1, 100]], leuchten: [[0, 0], [0.15, 24], [0.6, 0]], y: [[0, 0], [0.3, -18], [1, 0]] } } },
        huepfen: { name: 'Hüpfen im Takt', icon: 'music', anim: { ausloeser: 'beat', dauer: 320, kurve: 'snap', takt: false, spuren: { y: [[0, 0], [0.3, -10], [1, 0]] } } },
        wackeln: { name: 'Wackeln', icon: 'redo', anim: { ausloeser: 'hover', dauer: 500, kurve: 'sanft', spuren: { drehung: [[0, 0], [0.25, -4], [0.5, 4], [0.75, -2], [1, 0]] } } },
        aufblenden: { name: 'Aufblenden', icon: 'eye', anim: { ausloeser: 'start', dauer: 800, kurve: 'linear', spuren: { deckkraft: [[0, 0], [1, 100]] } } },
        funkeln: { name: 'Funkeln', icon: 'star', anim: { ausloeser: 'mitteilung', dauer: 900, kurve: 'sanft', spuren: { leuchten: [[0, 0], [0.3, 30], [1, 0]], skal: [[0, 100], [0.3, 104], [1, 100]] } } },
        hoverheben: { name: 'Hover-Heben', icon: 'hand', anim: { ausloeser: 'hover', dauer: 250, kurve: 'sanft', spuren: { y: [[0, 0], [1, -6]], skal: [[0, 100], [1, 103]] } } }
    };
    const SPUR_NAMEN = { skal: 'Skalierung', drehung: 'Drehung', x: 'X-Versatz', y: 'Y-Versatz', deckkraft: 'Deckkraft', leuchten: 'Leuchten' };
    const SPUR_EINHEIT = { skal: ' %', drehung: '°', x: ' px', y: ' px', deckkraft: ' %', leuchten: '' };
    const AUSLOESER_NAMEN = { start: 'Beim Start', hover: 'Hover', klick: 'Klick', kiai: 'Kiai', beat: 'Jeder Beat', mitteilung: 'Neue Mitteilung', immer: 'Immer' };

    /** Wert einer Spur zur Zeit t (stückweise linear; vor/nach den Punkten gilt der erste/letzte). */
    const wertBei = (punkte, t) => {
        if (!punkte?.length) return null;
        if (t <= punkte[0][0]) return punkte[0][1];
        for (let i = 1; i < punkte.length; i++) {
            const [t1, v1] = punkte[i];
            if (t <= t1) {
                const [t0, v0] = punkte[i - 1];
                return t1 === t0 ? v1 : v0 + (v1 - v0) * (t - t0) / (t1 - t0);
            }
        }
        return punkte[punkte.length - 1][1];
    };

    const Anim = {
        KURVEN, VORLAGEN, SPUR_NAMEN, SPUR_EINHEIT, AUSLOESER_NAMEN, wertBei,
        _gespielt: new Set(),
        _ziele: new Set(),
        _beat: { n: null, schnitt: 0, zuletzt: 0, laeuft: false },

        ruhig() { return Boolean(window.Animationen?.ruhig?.()) || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; },

        /** Keyframes aus den Spuren. basis(x, y, drehung, skal) → Teil-Keyframe für die Bewegung. */
        keyframes(anim, basis, { deckkraft = 1, farbe = '#d7b6ff', mitDeckkraft = true } = {}) {
            const sp = anim.spuren;
            const zeiten = [...new Set([0, 1, ...Object.values(sp).flat().map(p => p[0])])].sort((a, b) => a - b);
            const bewegt = ['skal', 'drehung', 'x', 'y'].some(k => sp[k]);
            const ruhig = this.ruhig();
            const kurve = KURVEN[anim.kurve] || KURVEN.sanft;
            return zeiten.map(t => {
                const k = { offset: t, easing: kurve };
                if (bewegt && !ruhig) Object.assign(k, basis(wertBei(sp.x, t) ?? 0, wertBei(sp.y, t) ?? 0, wertBei(sp.drehung, t) ?? 0, (wertBei(sp.skal, t) ?? 100) / 100));
                if (sp.deckkraft && mitDeckkraft) k.opacity = String(Math.max(0, Math.min(1, deckkraft * wertBei(sp.deckkraft, t) / 100)));
                if (sp.leuchten && !ruhig) {
                    const l = wertBei(sp.leuchten, t);
                    k.filter = `drop-shadow(0 0 ${l.toFixed(1)}px ${farbe})`;
                }
                return k;
            });
        },

        dauer(anim) {
            if (!anim.takt) return anim.dauer;
            const b = this._beatInfo();
            if (!b) return anim.dauer;
            return Math.max(1, Math.round(anim.dauer / b.laenge)) * b.laenge;
        },

        /** Abspielen auf einem Knoten. ziel.basis liefert die Bewegungs-Teile (Element- oder System-Art). */
        spielen(node, anim, ziel, { endlos = false, halten = false } = {}) {
            if (!node?.isConnected || !anim) return null;
            if (this.ruhig() && anim.ruhigBlenden === false) return null;
            node._asLauf?.cancel?.();
            try {
                const lauf = node.animate(this.keyframes(anim, ziel.basis, ziel), {
                    duration: this.dauer(anim),
                    iterations: endlos || anim.ausloeser === 'immer' ? Infinity : 1,
                    fill: halten ? 'forwards' : 'none'
                });
                node._asLauf = lauf;
                return lauf;
            } catch (fehler) {
                console.warn('[Studio] Animation:', fehler);
                return null;
            }
        },

        /** Ziel-Beschreibung für ein Studio-Element in der Anzeige (Transform wie in Studio.css nachgebaut). */
        zielElement(node, e) {
            const s = Number(node.style.getPropertyValue('--as-s')) || 1;
            const editor = Boolean(node.closest('.As-buehne, .Ast-buehne'));
            const farbe = e.stil.farbe === 'auto' ? getComputedStyle(document.documentElement).getPropertyValue('--material-you-primary').trim() || '#d7b6ff' : e.stil.farbe;
            return {
                deckkraft: e.stil.deckkraft, farbe,
                basis: editor
                    ? (x, y, r, k) => ({ transform: `translate(${x}px, ${y}px) rotate(${e.drehung + r}deg) scale(${k})` })
                    : (x, y, r, k) => ({ transform: `scale(${s}) translate(${e.b / 2 + x}px, ${e.h / 2 + y}px) rotate(${e.drehung + r}deg) scale(${k}) translate(${-e.b / 2}px, ${-e.h / 2}px)` })
            };
        },

        /** Auslöser an einen Knoten binden. Mehrfach-Aufrufe mit gleicher Animation tun nichts. */
        binden(node, anim, key, ziel = null) {
            if (!node || !anim) return;
            const json = JSON.stringify(anim);
            if (node._asAnim?.json === json) return;
            this.loesen(node);
            const z = ziel || (() => {
                const e = S()._finde(key.replace(/^e:/, ''));
                return e ? this.zielElement(node, e) : null;
            })();
            if (!z) return;
            const eintrag = { json, anim, key, ziel: z, weg: [] };
            node._asAnim = eintrag;
            const an = (typ, fn) => { node.addEventListener(typ, fn); eintrag.weg.push(() => node.removeEventListener(typ, fn)); };
            const los = opts => this.spielen(node, anim, z, opts);
            switch (anim.ausloeser) {
                case 'start':
                    if (!this._gespielt.has(key)) { this._gespielt.add(key); window.requestAnimationFrame(() => los()); }
                    break;
                case 'immer':
                    window.requestAnimationFrame(() => los({ endlos: true }));
                    break;
                case 'hover':
                    if (node.classList.contains('As-el')) node.style.pointerEvents = 'auto';
                    an('pointerenter', () => los({ halten: true }));
                    an('pointerleave', () => {
                        const l = node._asLauf;
                        if (!l) return;
                        if (l.playState === 'running') l.reverse(); else { l.reverse(); l.play(); }
                        l.onfinish = () => { if (l.playbackRate < 0) l.cancel(); };
                    });
                    break;
                case 'klick':
                    if (node.classList.contains('As-el')) node.style.pointerEvents = 'auto';
                    an('pointerdown', () => los());
                    break;
                default:
                    this._ziele.add(node);
                    if (anim.ausloeser === 'beat') this._beatPruefen();
            }
        },

        loesen(node) {
            const a = node?._asAnim;
            if (!a) return;
            a.weg.forEach(fn => fn());
            node._asLauf?.cancel?.();
            this._ziele.delete(node);
            node._asAnim = null;
        },

        _ausloesen(art) {
            this._ziele.forEach(node => {
                if (!node.isConnected) { this._ziele.delete(node); return; }
                const a = node._asAnim;
                if (a?.anim.ausloeser === art) this.spielen(node, a.anim, a.ziel);
            });
        },

        // ---------------- Beat: aus der Beatmap (osu!) oder Bass-Schläge des Mediaplayers
        _beatInfo() {
            const mp = window.Mediaplayer;
            if (!mp?.audio || mp.audio.paused) return null;
            const track = mp.tracks?.[mp.currentIndex];
            const ms = mp.audio.currentTime * 1000;
            const tl = track?.beatmap && window.Osu?.timelineFor ? Osu.timelineFor(track.beatmap) : null;
            if (!tl?.length) return null;
            const p = Osu._stateAt(tl, ms);
            if (!(p?.beatLength > 0)) return null;
            return { laenge: p.beatLength, offset: p.beatOffset || 0, n: Math.floor((ms - (p.beatOffset || 0)) / p.beatLength), ms, kiai: Boolean(p.kiai) };
        },

        _bass() {
            const a = window.Mediaplayer?.analyser;
            if (!a) return false;
            const daten = this._bassDaten && this._bassDaten.length === a.frequencyBinCount ? this._bassDaten : (this._bassDaten = new Uint8Array(a.frequencyBinCount));
            try { a.getByteFrequencyData(daten); } catch { return false; }
            let summe = 0;
            for (let i = 2; i < 24; i++) summe += daten[i];
            const energie = summe / 22 / 255;
            const b = this._beat;
            b.schnitt += (energie - b.schnitt) * 0.06;
            const jetzt = performance.now();
            if (energie > b.schnitt * 1.18 + 0.03 && jetzt - b.zuletzt > 240) { b.zuletzt = jetzt; return true; }
            return false;
        },

        _beatPruefen() {
            const b = this._beat;
            if (b.laeuft) return;
            const brauchen = () => [...this._ziele].some(n => n.isConnected && n._asAnim?.anim.ausloeser === 'beat');
            if (!brauchen()) return;
            b.laeuft = true;
            const schritt = () => {
                if (!brauchen()) { b.laeuft = false; return; }
                const mp = window.Mediaplayer;
                if (mp?.audio && !mp.audio.paused && !document.hidden) {
                    const info = this._beatInfo();
                    if (info) {
                        if (info.n !== b.n) { b.n = info.n; this._ausloesen('beat'); }
                    } else if (this._bass()) this._ausloesen('beat');
                }
                window.requestAnimationFrame(schritt);
            };
            window.requestAnimationFrame(schritt);
        }
    };

    // ================================================================== Anwenden
    const StudioSystem = {
        TEILE, Schriften, Anim,
        _stil: null,
        _alt: {},          // teil → angewandter Versatz {px, py, skal}
        _gebunden: new Set(),

        sicher() { return document.documentElement.classList.contains('as-sicher'); },

        teile(schirm) {
            const orbit = document.body?.classList.contains('is-orbit');
            return (TEILE[schirm] || []).filter(t => !t.modus || (t.modus === 'orbit') === Boolean(orbit));
        },

        teil(schirm, id) { return (TEILE[schirm] || []).find(t => t.id === id) || null; },

        /** Maßstab Referenz-Bildschirm → Fenster (wie Studio._ebeneZeichnen). */
        massstab(schirm) {
            const bs = S().BILDSCHIRME[schirm];
            return schirm === 'handy' ? window.innerWidth / bs.breite : Math.min(window.innerWidth / bs.breite, window.innerHeight / bs.hoehe);
        },

        /** Sichtbare Fläche eines Teils im Fenster (Vereinigung aller Treffer von „messen“ bzw. „sel“). */
        rechteck(t) {
            const knoten = [...document.querySelectorAll(t.messen || t.sel)].filter(n => {
                const r = n.getBoundingClientRect();
                return r.width > 2 && r.height > 2 && getComputedStyle(n).visibility !== 'hidden';
            });
            if (!knoten.length) return null;
            const rs = knoten.map(n => n.getBoundingClientRect());
            const l = Math.min(...rs.map(r => r.left));
            const o = Math.min(...rs.map(r => r.top));
            return { left: l, top: o, width: Math.max(...rs.map(r => r.right)) - l, height: Math.max(...rs.map(r => r.bottom)) - o };
        },

        anwenden() {
            if (!S()) return;
            if (!this._stil) {
                this._stil = document.createElement('style');
                this._stil.id = 'As-system-stil';
                document.head.append(this._stil);
            }
            const d = S().daten();
            const schirm = S()._sichtbarAuf();
            const regeln = [];
            const vor = 'html:not(.as-sicher)';
            const alle = (sel, extra = '') => sel.split(',').map(x => `${vor} ${x.trim()}${extra}`).join(', ');
            const s = this.massstab(schirm);
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const neuAlt = {};
            this.teile(schirm).forEach(t => {
                const c = d.system[schirm]?.[t.id];
                if (!c || this.sicher()) return;
                if (c.aus && t.ausblenden && !t.pflicht) { regeln.push(`${alle(t.sel)} { display: none !important; }`); return; }
                // Platz: Versatz in Referenz-px → Fenster-px, dann so begrenzen, dass das Teil ganz im Bild bleibt
                if (t.schieben && (c.x || c.y || c.skal !== 1)) {
                    let px = (t.nurY ? 0 : c.x) * s;
                    let py = c.y * s;
                    const r = this.rechteck(t);
                    const alt = this._alt[`${schirm}:${t.id}`] || { px: 0, py: 0, skal: 1 };
                    if (r) {
                        const mx = r.left + r.width / 2 - alt.px;
                        const my = r.top + r.height / 2 - alt.py;
                        const b = r.width / alt.skal * c.skal;
                        const h = r.height / alt.skal * c.skal;
                        // Begrenzen darf den Versatz nur verkleinern – nie über den Wunsch hinaus oder in die Gegenrichtung schieben
                        const klemmen = (m, v, g, max) => {
                            const k = g >= max ? max / 2 - m : Math.min(max - 4 - g / 2 - m, Math.max(4 + g / 2 - m, v));
                            return v >= 0 ? Math.max(0, Math.min(v, k)) : Math.min(0, Math.max(v, k));
                        };
                        // Nur wenn das Teil gerade wirklich im Bild steht (sonst ist es verdeckt oder fährt gerade ein)
                        if (mx >= 0 && mx <= vw && my >= 0 && my <= vh) {
                            px = klemmen(mx, px, b, vw);
                            py = klemmen(my, py, h, vh);
                        }
                    }
                    neuAlt[`${schirm}:${t.id}`] = { px, py, skal: c.skal };
                    regeln.push(`${alle(t.sel)} { translate: ${px.toFixed(1)}px ${py.toFixed(1)}px !important; scale: ${c.skal} !important; }`);
                }
                const fl = t.flaeche || t.sel;
                const stil = [];
                if (!t.keinGlas && c.glas != null) stil.push(`backdrop-filter: blur(${c.glas}px) saturate(1.2) !important; -webkit-backdrop-filter: blur(${c.glas}px) saturate(1.2) !important;`);
                if (!t.keinGlas && c.farbe) stil.push(`background-color: color-mix(in srgb, ${c.farbe} 26%, rgb(18 12 24 / 0.6)) !important;`);
                if (c.ecken != null && !t.ecken) stil.push(`border-radius: ${c.ecken}px !important;`);
                if (stil.length) regeln.push(`${alle(fl)} { ${stil.join(' ')} }`);
                if (c.ecken != null && t.ecken) {
                    // Fenster: oben die Kopfzeile, unten der Inhalt – Ecken passend aufteilen
                    regeln.push(`${vor} .Window-outline { border-radius: ${c.ecken}px ${c.ecken}px 0 0 !important; } ${vor} .Window-content { border-radius: 0 0 ${c.ecken}px ${c.ecken}px !important; }`);
                }
                if (t.deckkraft && c.deckkraft !== 1) regeln.push(`${alle(t.sel)} { opacity: ${c.deckkraft} !important; }`);
                if (c.schrift) {
                    const f = Schriften.familie(c.schrift);
                    if (f) regeln.push(`${alle(t.sel)}, ${alle(t.sel, ' *:not(svg, svg *, code, pre, kbd, textarea)')} { font-family: ${f}, Google-sans, system-ui, sans-serif !important; }`);
                }
            });
            this._alt = neuAlt;
            // Ganzes AstrieOS: eine Schrift für alles – außer Code, Editor des Studios und Symbolen
            const allesId = d.schrift.alles;
            if (allesId && !this.sicher()) {
                const f = Schriften.familie(allesId);
                if (f) regeln.push(`${vor} body :not(svg, svg *, code, pre, kbd, samp, textarea, .As, .As *, [class*="mono"], [class*="Mono"], [class*="code"], [class*="Code"]) { font-family: ${f}, Google-sans, system-ui, sans-serif !important; }`);
            }
            const neu = regeln.join('\n');
            if (this._stil.textContent !== neu) this._stil.textContent = neu;
            this._animBinden(schirm, d);
        },

        /** Animationen an die System-Teile hängen (auch an Teile, die erst später erscheinen). */
        _animBinden(schirm, d) {
            const mit = this.teile(schirm).filter(t => d.system[schirm]?.[t.id]?.anim && !this.sicher());
            // Nicht mehr animierte Knoten lösen
            this._gebunden.forEach(node => {
                const key = node._asAnim?.key || '';
                const teilId = key.split(':')[2];
                if (!node.isConnected || !mit.some(t => t.id === teilId) || !key.startsWith(`s:${schirm}:`)) { Anim.loesen(node); this._gebunden.delete(node); }
            });
            mit.forEach(t => {
                const c = d.system[schirm][t.id];
                const alt = () => this._alt[`${schirm}:${t.id}`] || { px: 0, py: 0, skal: 1 };
                const s = this.massstab(schirm);
                const ziel = {
                    deckkraft: t.deckkraft ? c.deckkraft : 1,
                    mitDeckkraft: Boolean(t.deckkraft),
                    farbe: c.farbe || '#d7b6ff',
                    basis: (x, y, r, k) => {
                        const a = alt();
                        return { translate: `${a.px + x * s}px ${a.py + y * s}px`, rotate: `${r}deg`, scale: String(a.skal * k) };
                    }
                };
                document.querySelectorAll(t.sel).forEach(node => {
                    Anim.binden(node, c.anim, `s:${schirm}:${t.id}`, ziel);
                    this._gebunden.add(node);
                });
            });
            // Teile, die später erscheinen (Mitteilungen, Startmenü …): einmal beobachten
            if (mit.length && !this._beobachter) {
                let warten = 0;
                this._beobachter = new MutationObserver(() => {
                    window.cancelAnimationFrame(warten);
                    warten = window.requestAnimationFrame(() => this._animBinden(S()._sichtbarAuf(), S().daten()));
                });
                this._beobachter.observe(document.body, { childList: true });
            } else if (!mit.length && this._beobachter) {
                this._beobachter.disconnect();
                this._beobachter = null;
            }
        },

        /** Notbremse: alle System-Teile auf Standard (Schriften und Animationen der Widgets bleiben). */
        zuruecksetzen() {
            const d = structuredClone(S().daten());
            d.system = { desktop: {}, handy: {}, tv: {} };
            d.schrift.alles = '';
            S().speichern(d);
            window.Benachrichtigungen?.zeigen?.({ titel: 'Astrie Studio', text: T('Alle System-Teile sind wieder auf Standard.'), typ: 'info' });
        },

        init() {
            if (/(^|[#&])studio-sicher\b/.test(location.hash)) document.documentElement.classList.add('as-sicher');
            window.addEventListener('astrie-kiai', () => Anim._ausloesen('kiai'));
            document.addEventListener('astrie-benachrichtigung', () => Anim._ausloesen('mitteilung'));
            document.addEventListener('keydown', event => {
                if (event.ctrlKey && event.altKey && !event.shiftKey && (event.key === 'r' || event.key === 'R')) {
                    event.preventDefault();
                    this.zuruecksetzen();
                }
            });
            // Orbit an/aus, Touch-Design, Fenster öffnen: neu messen
            ['astrie-orbit', 'astrie-touch', 'astrie-tv-modus', 'astrie-window-opened'].forEach(typ => window.addEventListener(typ, () => window.setTimeout(() => this.anwenden(), 120)));
            window.addEventListener('astrie-studio-schriften', () => this.anwenden());
            this.anwenden();
        }
    };

    window.StudioSystem = StudioSystem;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => StudioSystem.init());
    else StudioSystem.init();
})();
