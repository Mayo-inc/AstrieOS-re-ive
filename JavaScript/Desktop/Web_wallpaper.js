/* AstrieOS – Astrie Wallpaper, Stufe 2: Web-Wallpaper als lebendiger Hintergrund (Plan: WALLPAPER-ENGINE.md).
 *
 *   WebWallpaper.pruefen()        richtigen Zustand herstellen (läuft von selbst bei jedem Hintergrund-Wechsel)
 *   WebWallpaper.regler(id)       Dialog mit den Einstellungen des Wallpapers
 *   WebWallpaper.modSetzen(w)     Wallpaper aus einem Mod-Paket (Mod_kern.js, astrie.wallpaper.*), nur solange die Mod läuft
 *   WebWallpaper.eigenschaften(general)   Regler aus project.json prüfen (für den Import)
 *
 * Für den Rest von AstrieOS ist ein Web-Wallpaper ein normales Bild (sein Vorschaubild): Farben, Login, Handy und Mods
 * merken nichts. Hier kommt nur eine Schicht darüber – und fällt sie weg, sieht man das Bild.
 *
 * Touch und Big Screen: Die Bühne (.Ww-buehne) bleibt immer an derselben Stelle im Dokument – ein umgehängtes iframe würde neu
 * laden. Nur ihr z-index ändert sich: Sie liegt direkt unter der Startseite des Modus, und deren Hintergrund wird durchsichtig.
 *
 * Abschottung: zwei iframes ineinander, beide sandbox="allow-scripts" und NIE allow-same-origin.
 *   außen  nur HTML, kein Skript. Seine CSP (frame-src 'none') verhindert, dass innen zu einer fremden Seite navigiert.
 *   innen  Brücke (Web_wallpaper_bruecke.js) + Wallpaper. Keine Daten von AstrieOS, kein Netz.
 *
 * Leistung: STUFEN senken Auflösung (kleineres iframe, per CSS vergrößert) und Bildrate, wenn der Rechner nicht mitkommt.
 *
 * Hängt ein Wallpaper beim Start, hängt je nach Browser alles. Darum der Merker START: Steht er nach einem Neuladen noch
 * da, bleibt dieses Wallpaper beim Vorschaubild, bis man es selbst wieder auswählt. */
(() => {
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const START = 'astrieos_webwallpaper_start';
    const MOD_WERTE = 'astrieos_mod_wallpaper';     // localStorage: was der Nutzer an Wallpapern aus Mods eingestellt hat
    const STABIL_MS = 5000;
    const STUMM_MS = 12000;         // so lange keine Antwort = hängt
    // Auflösung, Bildrate, größte Live2D-Textur (Pixel je Seite)
    const STUFEN = [
        { skala: 1, fps: 60, textur: Infinity },
        { skala: 0.75, fps: 30, textur: 4096 },
        { skala: 0.6, fps: 30, textur: 4096 },
        { skala: 0.5, fps: 24, textur: 2048 },
        { skala: 0.4, fps: 20, textur: 2048 }
    ];
    const LEISTUNG = { auto: 'Automatisch', scharf: 'Scharf', ausgewogen: 'Ausgewogen', sparsam: 'Sparsam' };
    const FEST = { scharf: 0, ausgewogen: 1, sparsam: 3 };
    const MESSEN_MS = 4000;
    const schwach = () => (navigator.hardwareConcurrency || 4) <= 2 || (navigator.deviceMemory || 8) <= 2;
    /** Manche Browser schalten den JIT zur Sicherheit ab. Dann ist reines Rechnen 10- bis 30-mal langsamer. */
    function ohneJit() {
        const f = new Float32Array(1e4);
        const runde = () => { const t = performance.now(); for (let k = 0; k < 100; k++) for (let i = 0; i < 1e4; i++) f[i] = f[i] * 0.5 + i; return performance.now() - t; };
        return Math.min(runde(), runde(), runde()) > 25;         // 1 Million Schritte: mit JIT etwa 1 bis 9 ms
    }
    const CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data:; style-src 'unsafe-inline' blob: data:; img-src blob: data:; media-src blob: data:; font-src blob: data:; connect-src blob: data:; worker-src blob:; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri https://wallpaper.invalid";
    const ns = () => window.Nutzerspeicher;
    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };

    // ------------------------------------------------------------------ Regler aus project.json (fremde Eingabe)

    /** Regler „file“: was der Nutzer wählen darf, nach „fileType“. [Endungen, höchstens MB] */
    const DATEIARTEN = { bild: [['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp', 'svg'], 40], video: [['webm', 'mp4', 'm4v', 'ogv'], 200], font: [['ttf', 'otf', 'woff', 'woff2'], 15] };

    const NAMEN = { schemecolor: 'Farbschema' };
    const kurz = (wert, max) => String(wert ?? '').replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
    const zahl = (wert, sonst) => wert !== null && wert !== '' && Number.isFinite(Number(wert)) ? Number(wert) : sonst;
    const farbeOk = wert => typeof wert === 'string' && /^\s*[\d.]+\s+[\d.]+\s+[\d.]+\s*$/.test(wert);

    /** general aus project.json → [{ name, art, text, wert, min, max, schritt, optionen }] */
    function eigenschaften(general) {
        const roh = general?.properties;
        if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return [];
        const sprache = (window.Sprache?.locale || navigator.language || 'de').slice(0, 2).toLowerCase();
        const loc = general.localization && typeof general.localization === 'object' ? general.localization : {};
        const texte = loc[Object.keys(loc).find(k => k.toLowerCase().startsWith(sprache))] || loc['en-us'] || {};
        const lesbar = (wert, name) => {
            const t = typeof wert === 'string' && typeof texte[wert] === 'string' ? texte[wert] : wert;
            const s = kurz(t, 120);
            return !s || /^ui_/i.test(s) ? NAMEN[name] || name : s;
        };
        const aus = [];
        for (const [name, p] of Object.entries(roh).slice(0, 2000)) {
            if (!p || typeof p !== 'object' || name.length > 100 || name === '__proto__') continue;
            const art = String(p.type || '').toLowerCase();
            const e = { name, art, text: lesbar(p.text, name), wert: null, ordnung: zahl(p.order, zahl(p.index, 0)) };
            if (art === 'slider') {
                e.min = zahl(p.min, 0);
                e.max = Math.max(e.min, zahl(p.max, 100));
                e.schritt = zahl(p.step, 0) > 0 ? Number(p.step) : p.fraction ? 10 ** -Math.min(4, Math.max(1, zahl(p.precision, 2))) : 1;
                e.wert = zahl(p.value, e.min);
            } else if (art === 'bool') e.wert = p.value === true || p.value === 'true' || p.value === 1;
            else if (art === 'color') e.wert = farbeOk(p.value) ? p.value : '1 1 1';
            else if (art === 'combo') {
                e.optionen = (Array.isArray(p.options) ? p.options : []).slice(0, 200).filter(o => o && ['string', 'number', 'boolean'].includes(typeof o.value))
                    .map(o => ({ text: lesbar(o.label, String(o.value)), wert: typeof o.value === 'string' ? o.value.slice(0, 500) : o.value }));
                e.wert = ['string', 'number', 'boolean'].includes(typeof p.value) ? p.value : e.optionen[0]?.wert ?? '';
            } else if (['textinput', 'file', 'directory', 'scenetexture'].includes(art)) {
                e.wert = typeof p.value === 'string' ? p.value.slice(0, 2000) : '';
                if (art === 'directory') { e.modus = String(p.mode).toLowerCase() === 'fetchall' ? 'fetchall' : 'ondemand'; e.wert = ''; }
                if (art === 'file') e.dateiart = Object.hasOwn(DATEIARTEN, p.fileType) ? p.fileType : 'bild';
            } else if (!['text', 'group'].includes(art)) continue;
            if (typeof p.condition === 'string' && p.condition.trim()) e.wenn = p.condition.slice(0, 500);
            aus.push(e);
        }
        return aus.sort((a, b) => a.ordnung - b.ordnung);
    }

    /** Gespeicherter Wert, falls er (noch) zum Regler passt. */
    function wertVon(e, werte) {
        const w = werte && Object.hasOwn(werte, e.name) ? werte[e.name] : undefined;
        if (w === undefined || typeof w !== typeof e.wert) return e.wert;
        if (e.art === 'slider') return Math.min(e.max, Math.max(e.min, w));
        if (e.art === 'color') return farbeOk(w) ? w : e.wert;
        if (e.art === 'combo') return e.optionen.some(o => o.wert === w) ? w : e.wert;
        return w;
    }
    /** „condition“ aus project.json, z. B. "art.value == 'name' && an.value == true". Eigener kleiner Leser, nie eval.
     *  Was er nicht versteht, zählt als wahr: lieber ein Regler zu viel als einer zu wenig. */
    function bedingung(text, werte) {
        const teile = text.match(/&&|\|\||[=!]==?|[<>]=?|[!()]|'[^']*'|"[^"]*"|-?\d+(?:\.\d+)?|[A-Za-z_$][\w$]*(?:\.value)?|\S/g) || [];
        let i = 0;
        const einzeln = () => {
            const t = teile[i++];
            if (t === '!') return !einzeln();
            if (t === '(') { const w = oder(); if (teile[i++] !== ')') throw new Error(); return w; }
            if (/^['"]/.test(t)) return t.slice(1, -1);
            if (/^-?\d/.test(t)) return Number(t);
            if (t === 'true' || t === 'false') return t === 'true';
            if (!/^[A-Za-z_$]/.test(t || '')) throw new Error();
            const name = t.replace(/\.value$/, '');
            if (!Object.hasOwn(werte, name)) throw new Error();
            return werte[name];
        };
        const vergleich = () => {
            const a = einzeln();
            if (!/^([=!]==?|[<>]=?)$/.test(teile[i] || '')) return a;
            const op = teile[i++], b = einzeln(), gleich = String(a) === String(b);
            return op[0] === '=' ? gleich : op[0] === '!' ? !gleich : op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b : a >= b;
        };
        const und = () => { let w = vergleich(); while (teile[i] === '&&') { i++; const b = vergleich(); w = w && b; } return w; };
        const oder = () => { let w = und(); while (teile[i] === '||') { i++; const b = und(); w = w || b; } return w; };
        try { const w = oder(); return i === teile.length ? Boolean(w) : true; } catch { return true; }
    }
    const einstellbar = e => ['slider', 'bool', 'color', 'combo', 'textinput', 'file', 'directory'].includes(e.art);
    const alleWerte = (liste, werte) => Object.fromEntries(liste.filter(e => e.wert !== null).map(e => [e.name, { value: wertVon(e, werte) }]));
    const zuHex = w => `#${w.trim().split(/\s+/).map(x => Math.round(Math.min(1, Math.max(0, Number(x) || 0)) * 255).toString(16).padStart(2, '0')).join('')}`;
    const vonHex = h => [1, 3, 5].map(i => Number((parseInt(h.slice(i, i + 2), 16) / 255).toFixed(5))).join(' ');

    // ------------------------------------------------------------------ Musik: 2 × 64 Werte von Bass bis Höhen

    /** Läuft Musik in einem Fenster (Fenster_player.js)? Der Mediaplayer geht vor, sonst zählt das zuletzt geöffnete Fenster. */
    const fensterLied = () => {
        const mp = window.Mediaplayer?.audio;
        if (mp && !mp.paused) return null;
        return [...(window.FensterPlayer?.players || [])].reverse().find(p => p.media && !p.closed && !p.media.paused && p.nodes?.analyser) || null;
    };

    const Musik = {
        knoten: null,
        verbinden() {
            const mp = window.Mediaplayer, fenster = fensterLied();
            const quelle = fenster ? fenster.nodes.analyser : mp?.analyser;
            if (!quelle) {
                if (mp?.audio && !mp.audio.paused && !this.wartet) {
                    this.wartet = true;
                    mp.ensureAudioGraph?.().catch(() => {}).finally(() => { this.wartet = false; });
                }
                return null;
            }
            if (this.knoten?.quelle === quelle) return this.knoten;
            this.trennen();
            const ctx = quelle.context;
            const stereo = ctx.createGain();         // Mono-Lieder sollen auf beiden Seiten ausschlagen
            stereo.channelCount = 2;
            stereo.channelCountMode = 'explicit';
            const teiler = ctx.createChannelSplitter(2);
            const still = ctx.createGain();
            still.gain.value = 0;
            quelle.connect(stereo);
            stereo.connect(teiler);
            still.connect(ctx.destination);
            const seiten = [0, 1].map(i => {
                const a = ctx.createAnalyser();
                a.fftSize = 4096;
                a.smoothingTimeConstant = 0.5;
                teiler.connect(a, i);
                a.connect(still);
                return a;
            });
            const hz = ctx.sampleRate / 4096;
            const grenzen = Array.from({ length: 65 }, (_, i) => 30 * (16000 / 30) ** (i / 64) / hz);
            return this.knoten = { quelle, stereo, seiten, grenzen, db: new Float32Array(2048) };
        },
        trennen() {
            const k = this.knoten;
            this.knoten = null;
            if (k) try { k.quelle.disconnect(k.stereo); } catch { /* schon weg */ }
        },
        lesen() {
            if (window.WallpaperTon) return window.WallpaperTon;     // Nativ_wallpaper.js: Die Android-App rechnet selbst
            const aus = new Float32Array(128);
            const mp = window.Mediaplayer;
            const k = this.verbinden();
            if (!k || !fensterLied() && (!mp?.audio || mp.audio.paused)) return aus;
            k.seiten.forEach((a, seite) => {
                a.getFloatFrequencyData(k.db);
                for (let i = 0; i < 64; i++) {
                    const von = Math.floor(k.grenzen[i]);
                    const bis = Math.max(von + 1, Math.ceil(k.grenzen[i + 1]));
                    let max = -Infinity;
                    for (let j = von; j < bis && j < k.db.length; j++) if (k.db[j] > max) max = k.db[j];
                    aus[seite * 64 + i] = max > -100 ? Math.min(2, 10 ** (max / 20) * 4) : 0;
                }
            });
            return aus;
        }
    };

    // ------------------------------------------------------------------ Titel, Cover, Wiedergabe

    async function coverLesen(url) {
        const leer = { thumbnail: 'data:image/png;base64,', primaryColor: '#000000', secondaryColor: '#000000', tertiaryColor: '#000000', textColor: '#FFFFFF', highContrastColor: '#FFFFFF' };
        if (!url) return leer;
        try {
            const bild = new Image();
            bild.src = url;
            await bild.decode();
            const c = el('canvas');
            const f = Math.min(1, 300 / Math.max(bild.naturalWidth, bild.naturalHeight));
            c.width = Math.max(1, Math.round(bild.naturalWidth * f));
            c.height = Math.max(1, Math.round(bild.naturalHeight * f));
            const g = c.getContext('2d', { willReadFrequently: true });
            g.drawImage(bild, 0, 0, c.width, c.height);
            const px = g.getImageData(0, 0, c.width, c.height).data;
            const eimer = new Map();
            for (let i = 0; i < px.length; i += 16) {
                const k = (px[i] >> 5) << 6 | (px[i + 1] >> 5) << 3 | px[i + 2] >> 5;
                const e = eimer.get(k) || [0, 0, 0, 0];
                e[0]++; e[1] += px[i]; e[2] += px[i + 1]; e[3] += px[i + 2];
                eimer.set(k, e);
            }
            const farben = [...eimer.values()].sort((a, b) => b[0] - a[0]).slice(0, 3).map(e => [e[1] / e[0], e[2] / e[0], e[3] / e[0]]);
            const hex = r => `#${r.map(x => Math.round(x).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
            const [p, s = p, t = s] = farben;
            const kontrast = (p[0] * 0.299 + p[1] * 0.587 + p[2] * 0.114) > 140 ? '#000000' : '#FFFFFF';
            return { thumbnail: c.toDataURL('image/png'), primaryColor: hex(p), secondaryColor: hex(s), tertiaryColor: hex(t), textColor: kontrast, highContrastColor: kontrast };
        } catch { return leer; }
    }

    // ------------------------------------------------------------------ Live2D-Texturen verkleinern

    /** Breite und Höhe aus dem PNG-Kopf, ohne das Bild zu entpacken. */
    async function pngGroesse(blob) {
        const v = new DataView(await blob.slice(0, 24).arrayBuffer());
        return v.byteLength === 24 && v.getUint32(0) === 0x89504e47 ? [v.getUint32(16), v.getUint32(20)] : null;
    }
    /** Nur Texturen, die in einer Live2D-Modelldatei stehen: Dort sind Koordinaten relativ, die Größe ist also egal. */
    async function texturen(paket, limit) {
        const nach = new Map(paket.dateien.map(d => [d.pfad.toLowerCase(), d]));
        const aus = {};
        for (const d of paket.dateien) {
            if (!/(\.model3|model|\.model)\.json$/i.test(d.pfad) || d.blob.size > 2e6) continue;
            let liste;
            try { const j = JSON.parse(await d.blob.text()); liste = j.FileReferences?.Textures || j.textures; } catch { continue; }
            if (!Array.isArray(liste)) continue;
            const ordner = d.pfad.includes('/') ? d.pfad.slice(0, d.pfad.lastIndexOf('/') + 1) : '';
            for (const t of liste.slice(0, 64)) {
                const bild = typeof t === 'string' && nach.get((ordner + t).toLowerCase());
                const masse = bild && await pngGroesse(bild.blob);
                if (!masse || Math.max(...masse) <= limit) continue;
                const f = limit / Math.max(...masse);
                const [b, h] = masse.map(x => Math.max(1, Math.round(x * f)));
                const klein = await createImageBitmap(bild.blob, { resizeWidth: b, resizeHeight: h, resizeQuality: 'medium' });
                const c = el('canvas');
                c.width = b;
                c.height = h;
                c.getContext('2d').drawImage(klein, 0, 0);
                klein.close();
                const blob = await new Promise(ok => c.toBlob(ok, 'image/webp', 0.92));
                c.width = c.height = 0;
                if (blob) aus[bild.pfad] = blob;
            }
        }
        return aus;
    }

    // ------------------------------------------------------------------ Steuerung

    const WebWallpaper = {
        eigenschaften,
        lauf: null,              // { id, rahmen, port, wille:Set, gesperrt:Set, … }
        gezeigt: '',             // Adresse des zuletzt gesetzten Hintergrunds
        schau: '',               // Kennung, die die Android-App gerade im Vollbild ansieht
        texturHoechstens: Infinity,     // Nativ_wallpaper.js: Am Handy blieben Live2D-Figuren mit 8192er Texturen schwarz
        sperre: '',              // dieses Wallpaper hat gehangen
        mods: new Map(),         // Adresse des Bildes → Wallpaper aus einer Mod

        init() {
            window.addEventListener('astrie-background-changed', e => { this.gezeigt = e.detail?.url || ''; this.pruefen(); });
            window.addEventListener('astrie-quality-change', () => { this.pruefen(); this._allgemein(); });
            window.addEventListener('astrie-animationen', () => this.pruefen());
            window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => this.pruefen());
            document.addEventListener('visibilitychange', () => this._pausePruefen());
            window.addEventListener('pagehide', () => this._merker(null));
            window.addEventListener('message', e => {
                const l = this.lauf;
                if (l && !l.port && e.data?.astrieWallpaper === 'bereit' && e.source === l.rahmen.contentWindow?.[0]) this._verbinden(l, e.source);
            });
            this._mausAnmelden();
            window.addEventListener('astrie-kiai', e => {
                const art = e.detail?.type;
                if (art === 'start' || art === 'end') this.kiai = art === 'start';
                const l = this.lauf;
                if (l?.port && l.wille.has('kiai') && ['start', 'end', 'fountain'].includes(art)) l.port.postMessage({ t: 'medien', art: 'kiai', wert: { art: { start: 'start', end: 'ende', fountain: 'fontaene' }[art], an: Boolean(this.kiai) } });
            });
            ['astrie-material-you', 'astrie-material-you-palette', 'astrie-background-changed', 'astrie-account-changed'].forEach(t => window.addEventListener(t, () => [100, 900].forEach(ms => window.setTimeout(() => this._farben(), ms))));
            ['astrie-tv-modus', 'astrie-touch', 'astrie-touch-hintergrund', 'astrie-ui-ruhe'].forEach(t => window.addEventListener(t, () => this._modusPruefen()));
            ['astrie-titel', 'astrie-cover-art'].forEach(t => window.addEventListener(t, () => window.setTimeout(() => { this._medien(); this._liedbild(); }, 50)));
            navigator.getBattery?.().then(b => {
                this._akku = b;
                ['levelchange', 'chargingchange'].forEach(t => b.addEventListener(t, () => this._pausePruefen()));
            }).catch(() => {});

            let alt = null;
            try { alt = localStorage.getItem(START); } catch { /* egal */ }
            this._merker(null);
            if (alt) {
                this.sperre = alt;
                const name = ns()?.ladeWallpaperListe?.().find(w => w.id === alt)?.name;
                if (name) window.setTimeout(() => this._melden(T('„{1}“ hat beim letzten Mal nicht mehr reagiert. Darum siehst du nur das Vorschaubild. Wähle es neu aus, um es nochmal zu versuchen.', name)), 3000);
            }
            this.pruefen();
        },

        /** Der Nutzer hat das Wallpaper selbst ausgewählt: nochmal versuchen. */
        freigeben(id) { if (this.sperre === id) this.sperre = ''; },

        aktiv() { return Boolean(this.lauf); },

        _soll() {
            const N = ns();
            if (N && this.schau) return this.sperre !== this.schau && N.ladeWallpaperListe().find(x => x.id === this.schau && x.web) || null;
            // In der Android-App läuft es im eigenen Fenster hinter ihrer Startseite (nativ-wallpaper.html), hier nur für die Regler.
            if (window.AstrieNativ && !this.ansicht) return null;
            // Nur die selbst gewählte „Leistung“ schaltet ab. Senkt die Automatik die Qualität, wird das Wallpaper sparsamer.
            if (!N || window.RenderQualitaet?.mode === 'leistung' || window.Animationen?.ruhig?.()) return null;
            const vonMod = this.mods.get(this.gezeigt);
            if (vonMod) return vonMod.paket && this.sperre !== vonMod.id ? vonMod : null;
            const id = N.hintergrundLaden().wallpaperId;
            const w = id && N.ladeWallpaperListe().find(x => x.id === id);
            if (!w?.web || this.sperre === id) return null;
            // Zeigt gerade jemand anderes sein Bild (Mod, Beatmap-Hintergrund)? Dann nicht darüberlegen.
            return this.gezeigt && this.gezeigt === N._wallpaperObjectUrls.get(String(w.url).replace('indexeddb:', '')) ? w : null;
        },

        pruefen() {
            const w = this._soll();
            if (this.lauf?.id === w?.id) return;
            this.beenden();
            if (w) this._starten(w);
        },

        beenden() {
            const l = this.lauf;
            if (!l) return;
            this.lauf = null;
            this._merker(null);
            [l.takt, l.musik, l.schlagUhr].forEach(t => window.clearInterval(t));
            window.clearTimeout(l.stabil);
            Musik.trennen();
            l.port?.close();
            l.buehne?.remove();
            document.documentElement.classList.remove('ww-touch', 'ww-tv');
            window.dispatchEvent(new CustomEvent('astrie-web-wallpaper', { detail: { aktiv: false } }));
        },

        _merker(id) {
            try { if (id) localStorage.setItem(START, id); else localStorage.removeItem(START); } catch { /* voll oder gesperrt */ }
        },

        async _starten(w) {
            const l = this.lauf = { id: w.id, name: w.name, rahmen: null, port: null, wille: new Set(), gesperrt: new Set(), pausiert: false, antwort: performance.now(), stufe: this._startStufe(w), diashow: 0, langsam: 0, auto: !(w.web.leistung in FEST), takte: 0, zeit: 0 };
            let paket = w.paket || null;
            if (!paket) try { paket = await ns().ladeWebPaket(w.id); } catch (fehler) { console.error('[WebWallpaper]', fehler); }
            if (this.lauf !== l) return;
            if (!paket) { this.sperre = w.id; this.beenden(); return; }
            if (paket.szene) {
                l.vorschau = w.paket ? w.vorschau : await ns()._loadWallpaperBlob(String(w.url).replace('indexeddb:', '')).catch(() => null);
                if (this.lauf !== l) return;
            }
            const limit = Math.min(STUFEN[l.stufe].textur, this.texturHoechstens);
            if (limit < Infinity) {
                const klein = await this._kleineTexturen(w.id, paket, limit).catch(fehler => { console.warn('[WebWallpaper] Texturen:', fehler); return {}; });
                if (this.lauf !== l) return;
                paket = { ...paket, dateien: paket.dateien.map(d => Object.hasOwn(klein, d.pfad) ? { pfad: d.pfad, blob: klein[d.pfad] } : d) };
            }
            // Dateien, die der Nutzer für Regler gewählt hat, liegen scheinbar im Ordner _nutzer/
            const nutzer = await ns().ladeWebPaket(w.id, '_nutzer').catch(() => null);
            if (this.lauf !== l) return;
            if (nutzer) paket = { ...paket, dateien: [...paket.dateien, ...Object.values(nutzer.dateien).flatMap(x => x.liste || [x]).map(({ pfad, blob }) => ({ pfad, blob }))] };
            l.ordner = Object.fromEntries(Object.entries(nutzer?.dateien || {}).filter(([, x]) => x.liste).map(([name, x]) => [name, { modus: x.modus, pfade: x.liste.map(d => d.pfad) }]));
            if (paket.live2d) {
                const dazu = await window.Live2DWallpaper?.laufzeit(l.stufe < 2).catch(fehler => { console.warn('[WebWallpaper] Live2D:', fehler); return null; });
                if (this.lauf !== l) return;
                if (!dazu) { this.sperre = w.id; this.beenden(); this._melden(T('„{1}“ konnte nicht gestartet werden. Du siehst das Vorschaubild.', l.name)); return; }
                paket = { ...paket, dateien: [...paket.dateien, ...dazu] };
            }
            l.paket = paket;
            const attribut = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
            const kopf = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}">`;
            const innen = `${kopf}<script>(${String(window.WebWallpaperBruecke).replace(/<\/script/gi, '<\\/script')})()</script></head><body></body></html>`;
            const rahmen = l.rahmen = el('iframe', 'Desktop-web-wallpaper');
            rahmen.setAttribute('sandbox', 'allow-scripts');
            rahmen.setAttribute('allow', 'autoplay');
            rahmen.setAttribute('aria-hidden', 'true');
            rahmen.tabIndex = -1;
            this._skalieren(l);
            rahmen.srcdoc = `${kopf}<style>html,body{margin:0;height:100%;overflow:hidden}iframe{display:block;width:100%;height:100%;border:0}</style></head><body><iframe sandbox="allow-scripts" allow="autoplay" tabindex="-1" srcdoc="${attribut(innen)}"></iframe></body></html>`;
            this._merker(w.id);
            l.buehne = el('div', 'Ww-buehne');
            l.buehne.setAttribute('aria-hidden', 'true');
            l.buehne.append(rahmen);
            document.querySelector('.Desktop-hintergrund')?.after(l.buehne);
            l.antwort = performance.now();
            l.takt = window.setInterval(() => this._takt(l), 500);
        },

        // -------------------------------------------------- Desktop, Touch oder Big Screen

        /** 'desktop' | 'touch' | 'tv' – oder 'zu', wenn der Modus gerade einen anderen Hintergrund zeigt. */
        _modus() {
            if (this.schau) return 'touch';
            const tv = window.TVModus;
            // Ist die Oberfläche ausgeblendet (Ui_ruhe.js), sieht man am Big Screen den Desktop: scharf und nicht abgedunkelt
            if (tv?.aktiv && (window.UiRuhe?.ruht || this.ansicht)) return 'desktop';
            if (tv?.aktiv) return tv.einstellung('tvHintergrund', 'desktop') === 'desktop' ? 'tv' : 'zu';
            if (window.Touch?.aktiv && this.ansicht) return 'touch';
            if (window.Touch?.aktiv) return document.documentElement.classList.contains('touch-hg') && !window.TouchBeatmap?.track ? 'touch' : 'zu';
            return 'desktop';
        },
        _modusPruefen() {
            const l = this.lauf;
            if (!l?.fertig) return;
            const modus = this._modus();
            const unscharf = modus === 'tv' && (TVModus.UNSCHAERFE[TVModus.einstellung('tvUnschaerfe', 'stark')]?.[1] ?? 28) > 0;
            if (l.modus !== modus || l.unscharf !== unscharf) {
                l.modus = modus;
                l.unscharf = unscharf;
                l.takte = l.zeit = 0;
                l.schonzeit = performance.now() + 2500;
                this._skalieren(l);
                this._allgemein();
            }
            const root = document.documentElement;
            root.classList.toggle('ww-touch', modus === 'touch');
            root.classList.toggle('ww-tv', modus === 'tv');
            this._pausePruefen();
        },
        /** Hinter starker Unschärfe sieht niemand die Auflösung: am Big Screen dann immer sparsam rechnen. */
        _stufe(l) { return l.unscharf ? Math.max(l.stufe, 3) : l.stufe; },

        // -------------------------------------------------- Leistungsstufe

        _startStufe(w) {
            if (w.web.leistung in FEST) return FEST[w.web.leistung];
            const gemerkt = Number.isInteger(w.web.stufe) ? w.web.stufe : w.web.szene || w.paket ? (schwach() ? 1 : 0) : schwach() ? 2 : window.devicePixelRatio >= 2 ? 1 : 0;       // Handys haben sehr viele Pixel. Unsere Szenen sind sparsam.
            return Math.max(0, Math.min(STUFEN.length - 1, gemerkt));
        },
        _skalieren(l) {
            const s = STUFEN[this._stufe(l)].skala;
            l.rahmen.style.setProperty('--ww-skala', String(s));
            Object.assign(l.rahmen.style, { width: `${s * 100}%`, height: `${s * 100}%`, transform: s === 1 ? '' : `scale(${1 / s})` });
        },
        async _kleineTexturen(id, paket, limit) {
            const N = ns();
            if (id.startsWith('mod:')) return texturen(paket, limit);       // gehört nicht in die Galerie des Nutzers
            const alt = await N.ladeWebPaket(id, '_klein');
            if (alt?.limit === limit) return alt.dateien;
            const dateien = await texturen(paket, limit);
            // Nur ein Zwischenspeicher: Ist kein Platz, wird beim nächsten Start neu gerechnet.
            await N._storeWallpaperRecord({ id: `${id}_web_klein`, type: 'web', web: { limit, dateien } }).catch(() => {});
            return dateien;
        },
        /** Kommt der Browser nicht auf die gewünschte Bildrate, eine Stufe runter. Hoch geht es nur über den Dialog – sonst pendelt es. */
        _messen(l, n) {
            const takte = Number(n.takte), zeit = Number(n.zeit);
            if (!l.auto || !l.fertig || l.pausiert || document.hidden || !(takte >= 0) || !(zeit >= 0)) { l.takte = l.zeit = 0; return; }
            if (performance.now() < (l.schonzeit || 0)) return;
            l.takte += takte;
            l.zeit += zeit;
            if (l.zeit < MESSEN_MS || l.takte < 3) return;
            const geschafft = l.takte / l.zeit * 1000;
            l.takte = l.zeit = 0;
            l.geschafft = geschafft;
            // Auf der kleinsten Stufe immer noch eine Diashow: Das wird nichts, kostet aber Akku.
            if (this._stufe(l) >= STUFEN.length - 1 && geschafft < 7) {
                if (++l.diashow < 3) return;
                this.sperre = l.id;
                this.beenden();
                this._melden(`${T('„{1}“ ist zu schwer für dieses Gerät. Du siehst das Vorschaubild.', l.name)}${ohneJit() ? ` ${T('In deinem Browser scheint die JavaScript-Beschleunigung (JIT) aus zu sein. Mit ihr oder in einem anderen Browser könnte es laufen.')}` : ''}`);
                return;
            }
            l.diashow = 0;
            if (geschafft >= this._allgemeinWerte().fps * 0.85 || this._stufe(l) >= STUFEN.length - 1) { l.langsam = 0; return; }
            // Ein einzelner Hänger (App geöffnet, Datei importiert) zählt nicht: erst nach zwei schlechten Messungen hintereinander.
            if (++l.langsam < 2) return;
            l.langsam = 0;
            l.stufe = this._stufe(l) + 1;
            l.schonzeit = performance.now() + 2500;
            this._skalieren(l);
            this._allgemein();
            if (l.modus !== 'tv') this._webMerken(l.id, { stufe: l.stufe });
        },

        _verbinden(l, fenster) {
            const kanal = new MessageChannel();
            l.port = kanal.port1;
            l.port.onmessage = ({ data }) => this._nachricht(l, data);
            l.pausiert = this._pauseNoetig();
            l.antwort = performance.now();
            // Szenen: Die Seite mit unserem Renderer entsteht erst jetzt, so gilt immer seine neueste Fassung.
            const szene = l.paket.szene;
            const suchen = szene && l.vorschau && !Object.hasOwn(this._werte(l.id), '_astrie_lage') ? 'astrie-vorschau' : '';
            const dateien = szene ? [...l.paket.dateien, { pfad: 'astrie-szene.html', blob: new Blob([SzenenRenderer.quelltext(szene, suchen, this.szenenFein || 1)]) }, ...(suchen ? [{ pfad: suchen, blob: l.vorschau }] : [])] : l.paket.dateien;
            fenster.postMessage({
                dateien, netz: l.paket.netz || null, ordner: l.ordner, einstieg: szene ? 'astrie-szene.html' : l.paket.einstieg, szene: Boolean(szene || l.paket.live2d), live2d: Boolean(l.paket.live2d), ohneBild: Boolean(l.paket.live2d && !this._finden(l.id)?.web?.vorschau), sparsam: l.stufe >= 2,
                werte: alleWerte(l.paket.eigenschaften, this._werte(l.id)), ablage: szene ? this._finden(l.id)?.web?.ablage || '' : '',
                allgemein: this._allgemeinWerte(), ton: this._tonWerte(), pausiert: l.pausiert, live: this._live(l)
            }, '*', [kanal.port2]);
            l.paket = { ...l.paket, dateien: null };
        },

        // Alles, was von innen kommt, ist fremd: nur bekannte Nachrichten, nur in kurz.
        _nachricht(l, n) {
            if (this.lauf !== l || !n || typeof n !== 'object') return;
            l.antwort = performance.now();
            if (n.t === 'pong') this._messen(l, n);
            else if (n.t === 'fertig' && !l.fertig) {
                l.fertig = true;
                l.schonzeit = performance.now() + 6000;     // Laden und Aufwärmen nicht mitmessen
                l.rahmen.classList.add('da');
                l.stabil = window.setTimeout(() => this._merker(null), STABIL_MS);
                window.dispatchEvent(new CustomEvent('astrie-web-wallpaper', { detail: { aktiv: true } }));
                this._modusPruefen();
                this._medien();
            } else if (n.t === 'will') {
                const art = String(n.art);
                if (!['audio', 'status', 'titel', 'cover', 'wiedergabe', 'zeit', 'farben', 'takt', 'kiai', 'bild', 'wetter', 'lyrics'].includes(art) || l.wille.has(art)) return;
                l.wille.add(art);
                if (art === 'audio') l.musik = window.setInterval(() => this._musik(l), 33);
                else if (art === 'takt') l.schlagUhr = window.setInterval(() => this._schlag(l), 16);
                else if (art === 'farben') this._farben();
                else if (art === 'wetter') this._wetter();
                else if (art === 'lyrics') this.lyricsZeile();
                else if (art === 'bild') { this._liedbild(); window.Mediaplayer?.syncBeatmapWallpaper?.(); }
                else this._medien();
            } else if (n.t === 'ausschnitt') {
                // Gefundenen Ausschnitt merken: Der Regler zeigt ihn an, und beim nächsten Start muss niemand suchen.
                const wert = Number(n.wert);
                if (wert >= 0 && wert <= 100 && !Object.hasOwn(this._werte(l.id), '_astrie_lage')) this._werteSpeichern(l.id, { ...this._werte(l.id), _astrie_lage: Math.round(wert) });
            } else if (n.t === 'merken' && l.paket.live2d) {
                // Figur verschoben: Die neue Stelle steht danach auch in den Reglern. _gueltig lässt nur passende Werte durch.
                const ok = this._gueltig(l.paket, n.werte);
                if (Object.keys(ok).length) this._werteSpeichern(l.id, { ...this._werte(l.id), ...ok });
            } else if (n.t === 'live') {
                // Das Wallpaper will das Wetter oder einen Liedtext. Wir antworten an seiner Stelle, höchstens 20-mal in der Minute.
                const nr = Number(n.nr), jetzt = performance.now(), antworten = a => { if (this.lauf === l) l.port.postMessage({ t: 'liveAntwort', nr, status: a?.status || 0, text: a?.text || '' }); };
                l.fragen = (l.fragen || []).filter(z => jetzt - z < 60000);
                const darf = this._live(l), lied = /^https:\/\/lrclib\.net\//i.test(String(n.url));
                if (!(lied ? darf.lyrics : darf.an) || l.fragen.length >= 20) { antworten(null); return; }
                l.fragen.push(jetzt);
                (lied ? window.Lyrics : window.LiveDaten).antwort(n.url).then(antworten, () => antworten(null));
            } else if (n.t === 'ablage' && l.paket.szene) {
                // Was sich die Skripte einer Szene merken, z. B. wohin jemand die Uhr gezogen hat. Nur kurzer JSON-Text, und nicht ständig.
                const jetzt = performance.now();
                if (typeof n.text !== 'string' || n.text.length > 20000 || jetzt - (l.abgelegt || -Infinity) < 500) return;
                try { JSON.parse(n.text); } catch { return; }
                l.abgelegt = jetzt;
                this._webMerken(l.id, { ablage: n.text });
            } else if (n.t === 'vorschaubild' && l.paket.live2d) {
                this._vorschaubild(l, n.bild);
            } else if (n.t === 'rezept') {
                this.rezeptDa?.(n);         // Nativ_wallpaper.js: Die Android-App zeichnet die Szene danach selbst
            } else if (n.t === 'neustart') {
                // Verliert es immer wieder die Grafikkarte, ist es selbst schuld. Endlos neu starten würde den ganzen Browser bremsen.
                const jetzt = performance.now();
                this._neustarts = [...(this._neustarts || []).filter(n => n.id === l.id && jetzt - n.zeit < 300000), { id: l.id, zeit: jetzt }];
                this.beenden();
                if (this._neustarts.length < 3) { window.setTimeout(() => this.pruefen(), 1500); return; }
                this._neustarts = [];
                this.sperre = l.id;
                this._melden(T('„{1}“ ist zu schwer für dieses Gerät. Du siehst das Vorschaubild.', l.name));
            } else if (n.t === 'gesperrt') {
                if (l.gesperrt.size < 10) l.gesperrt.add(kurz(n.host, 80));
            } else if (n.t === 'fehler') {
                console.warn('[WebWallpaper] Start fehlgeschlagen:', kurz(n.text, 300));
                this.sperre = l.id;
                this.beenden();
                this._melden(T('„{1}“ konnte nicht gestartet werden. Du siehst das Vorschaubild.', l.name));
            }
        },

        /** Modellordner haben kein Vorschaubild: Das Wallpaper macht einmal selbst eins. Zu sehen ist es ab dem nächsten Start. */
        async _vorschaubild(l, bild) {
            const w = ns()?.ladeWallpaperListe?.().find(x => x.id === l.id);
            if (!(bild instanceof Blob) || bild.type !== 'image/jpeg' || bild.size > 5e6 || !w?.web || w.web.vorschau) return;
            try {
                (await createImageBitmap(bild)).close();
                await ns()._storeWallpaperBlob(String(w.url).replace('indexeddb:', ''), bild, w.type);
                this._webMerken(l.id, { vorschau: true });
            } catch (fehler) { console.warn('[WebWallpaper] Vorschaubild:', fehler); }
        },

        /** Der Mediaplayer wird erst bei Bedarf geladen – darum im Takt nachsehen, bis es ihn gibt. */
        _playerAnmelden() {
            const a = window.Mediaplayer?.audio;
            if (!a || this._player === a) return;
            this._player = a;
            ['play', 'pause', 'ended', 'loadedmetadata', 'seeked', 'emptied'].forEach(t => a.addEventListener(t, () => this._medien()));
            this._medien();
            this._liedbild();
        },

        _takt(l) {
            this._playerAnmelden();
            if (window.FensterPlayer?.players?.size || l.fenster || l.fern || window.MusikHelfer?.lied()) this._medien();      // gleiche Werte werden nicht doppelt geschickt
            this._modusPruefen();
            const jetzt = performance.now();
            // Nach Ruhezustand oder verstecktem Tab neu zählen, sonst sähe jede Pause wie ein Hänger aus.
            if (document.hidden || jetzt - (l.letzterTakt || jetzt) > 3000) l.antwort = jetzt;
            l.letzterTakt = jetzt;
            l.port?.postMessage({ t: 'ping' });
            // Ton ist im Browser erst nach dem ersten Klick oder Tastendruck erlaubt: dann nochmal Bescheid sagen.
            if (l.fertig && !l.angefasst && navigator.userActivation?.hasBeenActive) { l.angefasst = true; this.tonAuffrischen(); }
            if (jetzt - l.antwort < STUMM_MS) return;
            this.sperre = l.id;
            this.beenden();
            this._melden(T('„{1}“ reagiert nicht mehr und wurde beendet. Du siehst das Vorschaubild.', l.name));
        },

        /** Darf dieses Wallpaper Live-Daten sehen? Der Ort ist auf etwa einen Kilometer gerundet. */
        _live(l) {
            const D = window.LiveDaten, o = D?.ort, erlaubt = this._finden(l.id)?.web?.live !== false, an = Boolean(D?.an && o && erlaubt);
            return { an, ort: an ? [o.breite, o.laenge] : null, lyrics: Boolean(window.Lyrics?.an && erlaubt) };
        },
        /** Schalter oder Ort haben sich geändert */
        liveAuffrischen() {
            const l = this.lauf;
            if (!l?.port || !l.fertig) return;
            l.port.postMessage({ t: 'live', ...this._live(l) });
            this._wetter();
        },
        /** Laufende Zeile für eigene Wallpaper: astrieWallpaper.on('lyrics', …) */
        lyricsZeile() {
            const l = this.lauf;
            if (l?.fertig && l.wille.has('lyrics') && this._live(l).lyrics) l.port.postMessage({ t: 'medien', art: 'lyrics', wert: window.Lyrics.fuerWallpaper() });
        },
        async _wetter() {
            const l = this.lauf;
            if (!l?.wille.has('wetter') || !this._live(l).an) return;
            const w = await window.LiveDaten.wetter().catch(() => null);
            if (w && this.lauf === l) l.port.postMessage({ t: 'medien', art: 'wetter', wert: w });
        },
        /** Live-Daten für ein einzelnes Wallpaper erlauben oder sperren */
        liveErlauben(id, an) { const ok = this._webMerken(id, { live: Boolean(an) }); this.liveAuffrischen(); return ok; },

        _melden(text) {
            if (typeof Benachrichtigung !== 'undefined') new Benachrichtigung(T('Hintergrund'), text, '/Res/Bild/Icon/Topbar/settings_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg');
            else console.warn('[WebWallpaper]', text);
        },

        // -------------------------------------------------- Pause, FPS, Ton

        _pauseNoetig() {
            if (document.hidden) return true;
            if (this.schau) return false;
            if (this._akku && !this._akku.charging && this._akku.level <= 0.2) return true;
            const modus = this._modus();
            if (modus === 'zu') return true;
            if (window.UiRuhe?.ruht || this.ansicht) return false; // Startseite und Fenster sind durchsichtig
            if (modus !== 'desktop') {
                const start = modus === 'tv' ? window.TVModus.start : window.Touch._designs?.[window.Touch.design]?.root;
                return !start || (modus === 'touch' && window.Touch.appOffen()) || Boolean(window.AstrieVideoWaechter && !AstrieVideoWaechter._sichtbar(start));
            }
            if (document.body.classList.contains('xd-formen')) return true;      // Expressive zeichnet seinen eigenen Hintergrund
            const wm = window.WindowManager;        // focusFilter: Fenster anderer Arbeitsflächen verdecken nichts
            if (Object.values(wm?.windows || {}).some(w => w && w.state === 'maximized' && !w.minimized && (!wm.focusFilter || wm.focusFilter(w)))) return true;
            const flaeche = document.querySelector('.Desktop-hintergrund');
            return Boolean(flaeche && window.AstrieVideoWaechter && !AstrieVideoWaechter._sichtbar(flaeche));
        },
        _pausePruefen() {
            const l = this.lauf;
            if (!l?.fertig) return;
            const an = this._pauseNoetig();
            if (an === l.pausiert) return;
            l.pausiert = an;
            l.port.postMessage({ t: 'pause', an });
        },
        _allgemeinWerte() {
            const limit = window.RenderKern?.fpsLimit || 0;
            const stufe = this.lauf ? STUFEN[this._stufe(this.lauf)].fps : 60;
            return { fps: Math.min(stufe, limit ? Math.min(60, limit) : 30), language: { de: 'de-de', en: 'en-us' }[(window.Sprache?.locale || 'de').slice(0, 2)] || 'en-us' };
        },
        _allgemein() { if (this.lauf?.port) this.lauf.port.postMessage({ t: 'allgemein', allgemein: this._allgemeinWerte() }); },
        _tonWerte() {
            const s = ns()?.laden?.() || {};
            return { an: Boolean(s.liveWallpaperAudioEnabled), laut: Math.max(0, Math.min(100, Number(s.liveWallpaperVolume ?? 12))) / 100 };
        },
        /** Live-Hintergrund-Audio oder Lautstärke wurde geändert (Einstellungen.js). */
        tonAuffrischen() { this.lauf?.port?.postMessage({ t: 'ton', ton: this._tonWerte() }); },

        _musik(l) {
            if (l.pausiert || !l.fertig) return;
            const spielt = Boolean(window.Mediaplayer?.audio && !Mediaplayer.audio.paused || fensterLied());
            // Ohne Musik Nullen, aber seltener. Ganz aufhören darf es nicht: Manche Wallpaper melden sonst „kein Ton“.
            if (!spielt && performance.now() - (l.stille || 0) < 200) return;
            l.stille = performance.now();
            l.port.postMessage({ t: 'audio', werte: Musik.lesen() });
        },

        medienAuffrischen() { this._medien(); },
        async _medien() {
            const l = this.lauf;
            const mp = window.Mediaplayer;
            const fenster = fensterLied() || (l?.fenster && !l.fenster.closed && !(mp?.audio && !mp.audio.paused) ? l.fenster : null);      // auch, wenn es gerade pausiert
            // Spielt hier nichts, zählt ein anderes Programm am PC (Musik_helfer.js). Sein Ton ist nicht hörbar für uns, nur Titel und Zeit.
            const fern = !fenster && !(mp?.audio && !mp.audio.paused) ? window.MusikHelfer?.lied() : null;
            if (!l?.port || !mp && !fenster && !fern && !l.fern || ![...l.wille].some(a => a !== 'audio')) return;
            l.fenster = fenster;
            l.fern = Boolean(fern);
            const senden = (art, wert) => {
                if (this.lauf !== l || !l.wille.has(art)) return;
                const neu = JSON.stringify(wert);
                l.medien ||= {};
                if (l.medien[art] === neu) return;
                l.medien[art] = neu;
                l.port.postMessage({ t: 'medien', art, wert });
            };
            const a = fern ? fern.media : fenster ? fenster.media : mp?.audio;
            const osu = fenster?.osu?.maps?.[fenster.osu.index], map = osu?.beatmap;
            const track = fern ? { title: fern.titel, artist: fern.kuenstler } : fenster ? { title: map?.title || String(fenster.entry?.name || '').replace(/\.[^.]+$/, ''), artist: map?.artist || '' } : mp?.tracks?.[mp.currentIndex];
            senden('status', { enabled: true });
            senden('titel', { title: track?.title || '', artist: track?.artist || '', subTitle: '', albumTitle: track?.album || '', albumArtist: '', genres: '', contentType: track ? 'music' : '' });
            senden('wiedergabe', { state: !track || !a?.src ? 0 : a.paused ? 2 : 1 });
            if (Number.isFinite(a?.duration)) senden('zeit', { position: Math.round(a.currentTime * 100) / 100, duration: Math.round(a.duration * 100) / 100 });        // genau, sonst kommen Liedtexte bis zu eine Sekunde zu spät
            const bild = fern ? '' : fenster ? fenster.coverUrl || osu?.coverUrl || '' : mp?.coverArtUrl || '';
            if (l.wille.has('cover') && l.coverUrl !== bild) {
                const url = l.coverUrl = bild;
                const cover = await coverLesen(url);
                if (l.coverUrl === url) senden('cover', cover);
            }
        },

        // Das iframe bekommt selbst keine Maus (sonst gingen Desktop-Klicks verloren), nur Kopien.
        _mausAnmelden() {
            let naechste = null;
            let gedrueckt = false;
            // Am Handy zählt jede freie Stelle der Startseite, aber kein Symbol und kein Widget.
            const aufStartseite = ziel => Boolean(ziel.closest?.('.Tm, .To, .Ts')) && !ziel.closest('button, a, input, [role="button"], [tabindex]');
            const senden = (e, art) => {
                const l = this.lauf;
                if (!l?.fertig || l.pausiert) return;
                const r = l.rahmen.getBoundingClientRect();
                const s = STUFEN[this._stufe(l)].skala;
                l.port.postMessage({ t: 'maus', art, x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * s });
            };
            // Bewegungen nur einmal je Bild. Vor Drücken und Loslassen muss die letzte noch raus, sonst kommt sie danach an.
            const nachholen = () => { const m = naechste; naechste = null; if (m) senden(m, 'move'); };
            window.addEventListener('pointermove', e => {
                if (!this.lauf) return;
                if (!naechste) requestAnimationFrame(nachholen);
                naechste = { clientX: e.clientX, clientY: e.clientY };
            }, { passive: true });
            /** 'down' | 'up' | 'weg' (losgelassen, aber kein Klick). Ui_ruhe.js ruft das in der Vorschau selbst auf. */
            this.zeiger = (art, e) => {
                if (art !== 'down' && !gedrueckt) return;
                nachholen();
                if (art === 'down') senden(e, 'move');
                senden(e, art);
                gedrueckt = art === 'down';
            };
            const aufDesktop = e => e.button === 0 && (this.lauf?.modus === 'touch' ? aufStartseite(e.target) : e.target === document.body || e.target === document.documentElement || e.target.closest?.('.Desktop-hintergrund'));
            window.addEventListener('pointerdown', e => { if (this.lauf && aufDesktop(e)) this.zeiger('down', e); }, { passive: true });
            window.addEventListener('pointerup', e => this.zeiger(aufDesktop(e) ? 'up' : 'weg', e), { passive: true });
            window.addEventListener('pointercancel', e => this.zeiger('weg', e), { passive: true });
            // Darunter liegt das Vorschaubild. Würde der Browser anfangen, es zu verschieben, bräche das Ziehen im Wallpaper ab.
            window.addEventListener('dragstart', e => { if (e.target.closest?.('.Desktop-hintergrund, .Tm-hg')) e.preventDefault(); }, true);
            window.addEventListener('selectstart', e => { if (gedrueckt) e.preventDefault(); }, true);
        },

        // -------------------------------------------------- Wallpaper aus Mods

        _modWerte() { try { const w = JSON.parse(localStorage.getItem(MOD_WERTE)); return w && typeof w === 'object' ? w : {}; } catch { return {}; } },

        /** { id: 'mod:<mod>:<pfad>', name, url (Vorschaubild), vorschau, paket oder null (Video/Bild), start: Anfangswerte der Mod }
         *  Muss vor ladeHintergrund(url) laufen. Was der Nutzer selbst eingestellt hat, gewinnt gegen `start`. */
        modSetzen(w) {
            const mod = w.id.split(':')[1];
            this.modEntfernen(mod);
            const { werte = {}, leistung, stufe } = this._modWerte()[w.id] || {};
            this.mods.set(w.url, { ...w, start: this._gueltig(w.paket, w.start), web: { werte, leistung, stufe } });
            if (this.sperre === w.id) this.sperre = '';
        },
        modEntfernen(mod) {
            for (const [url, w] of this.mods) if (w.id.startsWith(`mod:${mod}:`)) {
                this.mods.delete(url);
                if (this.lauf?.id === w.id) this.beenden();
            }
        },
        /** Mod gelöscht: auch die gemerkten Einstellungen weg */
        modVergessen(mod) {
            const alle = Object.fromEntries(Object.entries(this._modWerte()).filter(([id]) => !id.startsWith(`mod:${mod}:`)));
            try { localStorage.setItem(MOD_WERTE, JSON.stringify(alle)); } catch { /* egal */ }
        },
        /** Nur Werte, die es als Regler gibt und die passen. Farben dürfen auch „#rrggbb“ sein. */
        _gueltig(paket, werte) {
            const aus = {};
            for (const e of paket?.eigenschaften || []) {
                if (!einstellbar(e) || !werte || !Object.hasOwn(werte, e.name)) continue;
                let w = werte[e.name];
                if (e.art === 'color' && /^#[0-9a-f]{6}$/i.test(w)) w = vonHex(w);
                if (e.art === 'slider' && typeof w === 'number' && Number.isFinite(w)) w = Math.min(e.max, Math.max(e.min, w));
                if (wertVon(e, { [e.name]: w }) === w) aus[e.name] = w;
            }
            return aus;
        },
        /** Die Mod dreht an ihren Reglern – gilt bis zum nächsten Start und wird nicht gespeichert. → wie viele passten */
        modRegler(mod, werte) {
            const l = this.lauf, w = l && this._finden(l.id);
            if (!w?.paket || !w.id.startsWith(`mod:${mod}:`)) return 0;
            const ok = this._gueltig(w.paket, werte);
            const namen = Object.keys(ok);
            if (namen.length) l.port?.postMessage({ t: 'werte', werte: Object.fromEntries(namen.map(n => [n, { value: ok[n] }])) });
            return namen.length;
        },
        /** Was läuft gerade? (für Mods) */
        info() {
            const l = this.lauf;
            if (!l?.fertig) return null;
            return { id: l.id, name: l.name, art: l.paket?.szene ? 'szene' : 'web', pausiert: Boolean(l.pausiert), fps: this._allgemeinWerte().fps };
        },

        // -------------------------------------------------- Farben, Takt und Kiai (window.astrieWallpaper im Wallpaper)

        _farben() {
            const l = this.lauf;
            if (!l?.port || !l.wille.has('farben')) return;
            const s = ns()?.laden?.() || {}, p = s.materialYouPalette || {};
            const hex = (w, sonst) => /^#[0-9a-f]{6}$/i.test(w || '') ? w : sonst;
            const css = getComputedStyle(document.documentElement).getPropertyValue('--orbit-akzent').trim();
            const akzent = hex(p.accent, hex(css, '#bd82eb'));
            const wert = { an: Boolean(s.materialYouEnabled), farbe: hex(s.materialYouColor, akzent), akzent, hell: hex(p.light, '#e3ccff'), dunkel: hex(p.dark, '#4a3a5e') };
            const neu = JSON.stringify(wert);
            if (l.farben === neu) return;
            l.farben = neu;
            l.port.postMessage({ t: 'medien', art: 'farben', wert });
        },

        /** Zeigt das laufende Wallpaper das Beatmap-Bild selbst? Dann muss der Mediaplayer es nicht darüberlegen. */
        zeigtLiedbild() { return Boolean(this.lauf?.wille.has('bild')); },

        /** Bild zum laufenden Lied: Hintergrund der osu!-Beatmap, sonst das Cover. Verkleinert, damit große Bilder nicht bremsen. */
        async _liedbild() {
            const l = this.lauf, mp = window.Mediaplayer;
            if (!l?.port || !l.wille.has('bild')) return;
            const track = mp?.tracks?.[mp.currentIndex], datei = name => String(name || '').toLowerCase().split('/').pop();
            const gesucht = track?.type === 'osu' && datei(track.beatmap?.backgroundFilename);
            const map = gesucht && track.files?.find(f => datei(f.name) === gesucht);
            const cover = !map && mp?.coverArtUrl || '';
            const kennung = map ? `map:${track.id}:${map.name}` : cover ? `cover:${cover}` : '';
            if (l.liedbild === kennung) return;
            l.liedbild = kennung;
            let blob = null;
            try {
                const quelle = map ? map.blob || map : cover ? await (await fetch(cover)).blob() : null;
                if (quelle) {
                    const bild = await createImageBitmap(quelle), f = Math.min(1, 1600 / Math.max(bild.width, bild.height)), c = el('canvas');
                    c.width = Math.max(1, Math.round(bild.width * f));
                    c.height = Math.max(1, Math.round(bild.height * f));
                    c.getContext('2d').drawImage(bild, 0, 0, c.width, c.height);
                    bild.close();
                    blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.88));
                }
            } catch { /* kaputtes Bild: dann eben keins */ }
            if (this.lauf === l && l.liedbild === kennung) l.port.postMessage({ t: 'medien', art: 'bild', wert: { art: blob ? (map ? 'beatmap' : 'cover') : '', bild: blob } });
        },

        /** Meldet jeden Schlag einmal. Mit osu!-Beatmap genau nach den Timing-Points, sonst aus dem Bass geschätzt. */
        _schlag(l) {
            if (l.pausiert || !l.fertig) return;
            const fenster = fensterLied(), mp = window.Mediaplayer, audio = fenster ? fenster.media : mp?.audio, s = l.schlag ||= { nr: null, schnitt: 0, zuletzt: 0, abstaende: [], zahl: 0, spielt: false, bass: 0 };
            const senden = wert => l.port.postMessage({ t: 'medien', art: 'takt', wert });
            if (!audio || audio.paused) {
                if (s.spielt) { s.spielt = false; s.nr = null; s.abstaende = []; senden({ spielt: false, bpm: 0, beat: 0, laenge: 0, seit: 0, erster: false, kiai: false, genau: false }); }
                return;
            }
            s.spielt = true;
            const track = fenster ? null : mp.tracks?.[mp.currentIndex];
            const linie = track?.beatmap && window.Osu?.timelineFor ? Osu.timelineFor(track.beatmap) : null;
            if (linie?.length) {
                const latenz = (mp.audioContext?.outputLatency || 0) + (mp.audioContext?.baseLatency || 0);
                const ms = (audio.currentTime - latenz) * 1000, p = Osu._stateAt(linie, ms);
                if (p?.beatLength > 0) {
                    const beat = (ms - (p.beatOffset || 0)) / p.beatLength, nr = Math.floor(beat), je = p.meter || 4;
                    if (nr === s.nr) return;
                    s.nr = nr;
                    senden({ spielt: true, bpm: Math.round(60000 / p.beatLength * 10) / 10, beat: nr, laenge: p.beatLength, seit: (beat - nr) * p.beatLength, erster: ((nr % je) + je) % je === 0, kiai: Boolean(p.kiai), genau: true });
                    return;
                }
            }
            const jetzt = performance.now();
            if (jetzt - s.bass < 30) return;
            s.bass = jetzt;
            const w = Musik.lesen();
            let laut = 0;
            for (let i = 0; i < 12; i++) laut += w[i] + w[64 + i];
            laut /= 24;
            const schlag = laut > s.schnitt * 1.22 + 0.012 && jetzt - s.zuletzt > 250;
            s.schnitt += (laut - s.schnitt) * 0.12;
            if (!schlag) return;
            const abstand = jetzt - s.zuletzt;
            s.zuletzt = jetzt;
            if (abstand < 1500) { s.abstaende.push(abstand); if (s.abstaende.length > 12) s.abstaende.shift(); }
            let laenge = [...s.abstaende].sort((a, b) => a - b)[s.abstaende.length >> 1] || 500;
            while (laenge > 860) laenge /= 2;               // 70 bis 180 BPM
            while (laenge < 333) laenge *= 2;
            const nr = s.zahl++;
            senden({ spielt: true, bpm: Math.round(60000 / laenge), beat: nr, laenge, seit: 0, erster: nr % 4 === 0, kiai: Boolean(this.kiai), genau: false });
        },

        // -------------------------------------------------- Regler

        /** Eintrag der Galerie oder Wallpaper einer Mod */
        _finden(id) { return [...this.mods.values()].find(w => w.id === id) || ns()?.ladeWallpaperListe?.().find(w => w.id === id) || null; },
        _werte(id) { const w = this._finden(id); return { ...w?.start, ...w?.web?.werte }; },
        _werteSpeichern(id, werte) { return this._webMerken(id, { werte }); },
        _webMerken(id, neu) {
            const N = ns();
            const vonMod = [...this.mods.values()].find(w => w.id === id);
            if (vonMod) {
                vonMod.web = { ...vonMod.web, ...neu };
                const alle = this._modWerte();
                alle[id] = { werte: vonMod.web.werte, leistung: vonMod.web.leistung, stufe: vonMod.web.stufe };
                try { localStorage.setItem(MOD_WERTE, JSON.stringify(alle)); return true; } catch { return false; }
            }
            const liste = N.ladeWallpaperListe();
            const w = liste.find(x => x.id === id);
            if (!w?.web) return false;
            w.web = { ...w.web, ...neu };
            return N.speichereWallpaperListe(liste);
        },

        /** Datei für einen Regler merken (datei = null: wieder weg). Gibt ihren scheinbaren Pfad zurück. */
        async _nutzerdatei(id, e, datei) {
            const N = ns();
            const dateien = { ...(await N.ladeWebPaket(id, '_nutzer'))?.dateien };
            delete dateien[e.name];
            let pfad = '';
            if (datei) {
                // Jedes Mal ein neuer Name: So merkt das Wallpaper, dass es eine andere Datei ist.
                pfad = `_nutzer/${e.name.replace(/[^\w-]/g, '_')}-${Date.now().toString(36)}.${datei.name.split('.').pop().toLowerCase()}`;
                dateien[e.name] = { pfad, name: datei.name.slice(0, 200), blob: new Blob([await datei.arrayBuffer()]) };
            }
            if (Object.keys(dateien).length) await N._storeWallpaperRecord({ id: `${id}_web_nutzer`, type: 'web', web: { dateien } });
            else await N._deleteWallpaperBlob(`${id}_web_nutzer`);
            if (datei && this.lauf?.id === id) this.lauf.port?.postMessage({ t: 'datei', pfad, blob: dateien[e.name].blob });
            return pfad;
        },

        /** Regler „directory“: Dateien aus einem gewählten Ordner ([] = wieder weg). Gibt den scheinbaren Ordner zurück. */
        async _nutzerordner(id, e, gewaehlt) {
            const N = ns();
            const dateien = { ...(await N.ladeWebPaket(id, '_nutzer'))?.dateien };
            delete dateien[e.name];
            const ordner = gewaehlt.length ? `_nutzer/${e.name.replace(/[^\w-]/g, '_')}-${Date.now().toString(36)}` : '', liste = [];
            for (const [i, f] of gewaehlt.entries()) liste.push({ pfad: `${ordner}/${String(i + 1).padStart(4, '0')}-${f.name.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(-80)}`, blob: new Blob([await f.arrayBuffer()]) });
            if (liste.length) dateien[e.name] = { name: T('{1} Dateien', liste.length), modus: e.modus, liste };
            if (Object.keys(dateien).length) await N._storeWallpaperRecord({ id: `${id}_web_nutzer`, type: 'web', web: { dateien } });
            else await N._deleteWallpaperBlob(`${id}_web_nutzer`);
            this._ordnerSenden(id, e, liste);
            return ordner;
        },
        _ordnerSenden(id, e, liste) { if (this.lauf?.id === id) this.lauf.port?.postMessage({ t: 'ordner', name: e.name, modus: e.modus, dateien: liste }); },

        /** Zahnrad-Fenster (Wallpaper_regler.js) */
        regler(id) { return window.WallpaperRegler?.oeffnen(id); },
        hilfen: { T, el, NAMEN, LEISTUNG, DATEIARTEN, wertVon, bedingung, einstellbar, alleWerte, zuHex, vonHex },
        /** Vorschau der Android-App (Nativ.js): dieses Wallpaper zeigen, egal was eingestellt ist. '' = wieder das eingestellte. */
        schauen(id) {
            this.schau = id;
            if (id) this.freigeben(id);
            this.pruefen();
            this._modusPruefen();
        },
        /** Solange die Regler offen sind, zeigen Touch und Big Screen das Wallpaper scharf und ohne Schleier. */
        ansichtSetzen(an) {
            this.ansicht = an;
            if (window.AstrieNativ) this.pruefen();
            this._modusPruefen();
        }
    };

    window.WebWallpaper = WebWallpaper;
    WebWallpaper.init();
})();
