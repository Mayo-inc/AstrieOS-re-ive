/* Astrie Studio – eigene Widgets und Elemente frei platziert, für Desktop, Handy und Big Screen.
 *
 * Diese Datei: Datenmodell, lokale Bilder, alle Widget-Arten und die Anzeige.
 *   - Einstellung „astrieStudio“ (pro Konto): { v, bildschirme: { desktop|handy|tv: { elemente: [...] } } }
 *     Ein Element: { id, typ, x, y, b, h, drehung, sichtbar, gesperrt, stil: { flaeche, glas, ecken, farbe, kiai, deckkraft }, daten: {...} }
 *     Koordinaten in Pixeln des Referenz-Bildschirms (BILDSCHIRME). Reihenfolge im Array = Ebenen (hinten → vorn).
 *   - Bilder liegen nur auf diesem Gerät (IndexedDB „astrieos_studio“). Beim Hinzufügen wird jedes Bild neu gezeichnet:
 *     Damit fallen EXIF, Ort und Kameradaten weg. „privat“ heißt: geht nie mit, wenn geteilt wird.
 *   - Anzeige: Desktop = eigene Ebene über dem Hintergrund und unter den Fenstern (Re-ive! und Orbit).
 *     Handy = eine Fläche auf der Startseite (alle drei Touch-Designs setzen dafür einen Platzhalter .As-handy-platz).
 *     Big Screen = Ebene im TV-Modus.
 * Der Editor steht in Studio_editor.js, das Aussehen in ui/Ui_css/Studio.css. */
(() => {
    'use strict';

    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const ns = () => window.Nutzerspeicher;
    const kontoId = () => ns()?.getAktiveKontoId?.() || 'gast';
    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const ton = name => { try { window.Sound?.play?.(name); } catch { /* still */ } };
    const zahl = (wert, min, max, standard) => {
        const n = Number(wert);
        return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : standard;
    };
    const text = (wert, max = 400) => String(wert ?? '').slice(0, max);
    const FARBE = /^#[0-9a-f]{6}$/i;

    // ------------------------------------------------------------------ Symbole (Linien-Icons wie im Mockup)
    const PFADE = {
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
        cloud: '<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.6 1.5A3.3 3.3 0 0 0 7 18z"/>',
        sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
        rain: '<path d="M7 15h10a4 4 0 0 0 0-8 6 6 0 0 0-11.6 1.5A3.3 3.3 0 0 0 7 15z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
        snow: '<path d="M7 15h10a4 4 0 0 0 0-8 6 6 0 0 0-11.6 1.5A3.3 3.3 0 0 0 7 15z"/><path d="M8 19h.01M12 20h.01M16 19h.01M10 22h.01M14 22h.01"/>',
        storm: '<path d="M7 15h10a4 4 0 0 0 0-8 6 6 0 0 0-11.6 1.5A3.3 3.3 0 0 0 7 15z"/><path d="m13 15-2 4h3l-2 4"/>',
        fog: '<path d="M4 10h16M6 14h12M8 18h8"/>',
        img: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
        collage: '<rect x="3" y="3" width="8" height="10" rx="2"/><rect x="13" y="3" width="8" height="6" rx="2"/><rect x="13" y="11" width="8" height="10" rx="2"/><rect x="3" y="15" width="8" height="6" rx="2"/>',
        text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
        star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
        circ: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
        cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
        chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
        note: '<path d="M5 3h10l4 4v14H5z"/><path d="M9 12h6M9 16h4"/>',
        code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
        shape: '<rect x="3" y="3" width="10" height="10" rx="2"/><circle cx="15" cy="15" r="6"/>',
        trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M10 17h4v4h-4z"/>',
        app: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
        play: '<path d="M7 4v16l13-8z"/>',
        pause: '<path d="M7 4h3v16H7zM14 4h3v16h-3z"/>',
        undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
        redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
        move: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
        resize: '<path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6"/>',
        pfeil: '<path d="M12 19V5M6 11l6-6 6 6"/>',
        share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
        eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
        eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
        lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
        unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
        shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
        up: '<path d="M12 16V4M6 10l6-6 6 6"/><path d="M4 20h16"/>',
        grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
        search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        x: '<path d="M6 6l12 12M18 6 6 18"/>',
        check: '<path d="m5 12 5 5 9-10"/>',
        users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c.8-3.5 3.5-5 7-5s6.2 1.5 7 5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.4 2.2 4 5"/>',
        tv: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8"/>',
        phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
        mon: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
        dots: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
        copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
        trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
        front: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/>',
        back: '<rect x="4" y="4" width="12" height="12" rx="2"/><path d="M20 8v10a2 2 0 0 1-2 2H8"/>',
        sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
        hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6 7-2.5 0-4-1.5-5.5-4L4 13.5a1.6 1.6 0 0 1 2.6-1.8L8 13"/>',
        mag: '<path d="M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3"/>',
        sys: '<rect x="3" y="3" width="18" height="4" rx="1.5"/><rect x="3" y="17" width="18" height="4" rx="1.5"/><rect x="7" y="9.5" width="10" height="5" rx="1.5"/>',
        topbar: '<rect x="3" y="4" width="18" height="5" rx="2"/><path d="M3 14h18M3 19h12" opacity=".45"/>',
        taskleiste: '<rect x="3" y="15" width="18" height="5" rx="2"/><path d="M3 5h18M3 10h12" opacity=".45"/>',
        orbit: '<ellipse cx="12" cy="12" rx="10" ry="4.5"/><circle cx="12" cy="12" r="3"/>',
        bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
        fenster: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M6.5 6.5h.01M9 6.5h.01"/>',
        blitz: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
        font: '<path d="M4 20 10 4h1l6 16M6.5 14h8"/><path d="M17 8h4M19 6v4"/>',
        anim: '<path d="M4 18c3 0 4-12 8-12s5 12 8 12"/><circle cx="4" cy="18" r="1.5"/><circle cx="20" cy="18" r="1.5"/>',
        reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
        globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
        diamond: '<path d="m12 3 9 9-9 9-9-9z"/>',
        down: '<path d="M12 4v12M6 10l6 6 6-6"/><path d="M4 20h16"/>',
        logo: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'
    };
    const svg = (name, groesse) => {
        const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        s.setAttribute('viewBox', '0 0 24 24');
        s.setAttribute('class', 'As-ic');
        s.setAttribute('aria-hidden', 'true');
        if (groesse) s.style.cssText = `width:${groesse}px;height:${groesse}px`;
        s.innerHTML = PFADE[name] || '';
        return s;
    };

    // ------------------------------------------------------------------ Bildschirme
    const BILDSCHIRME = {
        desktop: { name: 'Desktop', icon: 'mon', breite: 1920, hoehe: 1200, raster: 8 },
        handy: { name: 'Handy', icon: 'phone', breite: 400, hoehe: 640, raster: 4 },
        tv: { name: 'Big Screen', icon: 'tv', breite: 1920, hoehe: 1080, raster: 8 }
    };
    const FARBEN = ['#d7b6ff', '#ffb0cb', '#8fd8a8', '#66ccff', '#ffcf7a'];
    const MAX_ELEMENTE = 60;

    // ------------------------------------------------------------------ Lokale Bilder (IndexedDB)
    const DB = 'astrieos_studio';
    const STORE = 'bilder';
    let dbVersprechen = null;
    const req = r => new Promise((ok, nein) => { r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
    const db = () => (dbVersprechen ||= new Promise((ok, nein) => {
        const r = indexedDB.open(DB, 2);
        r.onupgradeneeded = () => {
            // v1: Bilder · v2: Schriften (Google Fonts lokal gespeichert und eigene Dateien)
            [STORE, 'schriften'].forEach(name => {
                if (r.result.objectStoreNames.contains(name)) return;
                r.result.createObjectStore(name, { keyPath: 'id' }).createIndex('konto', 'konto');
            });
        };
        r.onsuccess = () => ok(r.result);
        r.onerror = () => { dbVersprechen = null; nein(r.error); };
    }));
    const store = async (modus, name = STORE) => (await db()).transaction(name, modus).objectStore(name);

    const Bilder = {
        _urls: new Map(),
        MAX_SEITE: 2560,

        async liste() {
            try {
                const alle = await req((await store('readonly')).index('konto').getAll(kontoId()));
                return alle.sort((a, b) => b.zeit - a.zeit);
            } catch (fehler) {
                console.warn('[Studio] Bilder nicht lesbar:', fehler);
                return [];
            }
        },

        async holen(id) {
            try { return await req((await store('readonly')).get(String(id))); } catch { return null; }
        },

        /** Objekt-URL für ein Bild (zwischengespeichert). Leer, wenn es das Bild nicht (mehr) gibt. */
        async url(id) {
            if (!id) return '';
            if (this._urls.has(id)) return this._urls.get(id);
            const b = await this.holen(id);
            if (!b?.blob || b.konto !== kontoId()) return '';
            const url = URL.createObjectURL(b.blob);
            this._urls.set(id, url);
            return url;
        },

        /** Neu zeichnen: EXIF, GPS und Kameradaten fallen weg, große Bilder werden verkleinert. */
        async saeubern(datei) {
            if (!/^image\//.test(datei?.type || '')) throw new Error(T('„{1}“ ist kein Bild.', datei?.name || '?'));
            if (datei.size > 40e6) throw new Error(T('„{1}“ ist zu groß (höchstens 40 MB).', datei.name));
            const bmp = await createImageBitmap(datei, { imageOrientation: 'from-image' });
            const f = Math.min(1, this.MAX_SEITE / Math.max(bmp.width, bmp.height));
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(bmp.width * f));
            c.height = Math.max(1, Math.round(bmp.height * f));
            c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
            bmp.close?.();
            const blob = await new Promise(ok => c.toBlob(ok, 'image/webp', 0.9))
                || await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9));
            if (!blob) throw new Error(T('„{1}“ ließ sich nicht lesen.', datei.name));
            return { blob, b: c.width, h: c.height };
        },

        async hinzufuegen(datei, { privat = false } = {}) {
            const sauber = await this.saeubern(datei);
            const eintrag = {
                id: `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
                konto: kontoId(),
                name: text((datei.name || 'Bild').replace(/\.[a-z0-9]+$/i, ''), 80),
                blob: sauber.blob, b: sauber.b, h: sauber.h, privat: Boolean(privat), zeit: Date.now()
            };
            await req((await store('readwrite')).put(eintrag));
            window.dispatchEvent(new CustomEvent('astrie-studio-bilder'));
            return eintrag;
        },

        async setzen(id, aenderung) {
            const b = await this.holen(id);
            if (!b || b.konto !== kontoId()) return;
            await req((await store('readwrite')).put({ ...b, ...aenderung, id: b.id, konto: b.konto, blob: b.blob }));
            window.dispatchEvent(new CustomEvent('astrie-studio-bilder'));
        },

        async entfernen(id) {
            const b = await this.holen(id);
            if (!b || b.konto !== kontoId()) return;
            await req((await store('readwrite')).delete(id));
            const url = this._urls.get(id);
            if (url) URL.revokeObjectURL(url);
            this._urls.delete(id);
            window.dispatchEvent(new CustomEvent('astrie-studio-bilder'));
        },

        _leeren() {
            this._urls.forEach(url => URL.revokeObjectURL(url));
            this._urls.clear();
        }
    };

    // ------------------------------------------------------------------ Hilfen für Widgets
    const zeitText = (datum, sekunden) => datum.toLocaleTimeString(window.Sprache?.locale || 'de-DE', { hour: '2-digit', minute: '2-digit', ...(sekunden ? { second: '2-digit' } : {}) });
    const datumText = datum => datum.toLocaleDateString(window.Sprache?.locale || 'de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
    const lied = () => window.Menue?._lied?.() || null;
    const mp = () => window.Mediaplayer;
    const osuTrack = () => {
        const p = mp();
        const jetzt = p?.tracks?.[p.currentIndex];
        if (jetzt?.beatmap) return { track: jetzt, jetzt: true };
        const letzte = [...(p?.tracks || [])].reverse().find(t => t.beatmap);
        return letzte ? { track: letzte, jetzt: false } : null;
    };
    const keinUebersetzen = node => { node.setAttribute('translate', 'no'); return node; };

    // Wetter: Open-Meteo, nur der eingegebene Ort wird gesendet. 30 Minuten zwischengespeichert.
    const Wetter = {
        _cache: new Map(),
        _laeuft: new Map(),
        CODES: [
            [[0], 'sun', 'Klar'], [[1, 2], 'sun', 'Heiter'], [[3], 'cloud', 'Bewölkt'], [[45, 48], 'fog', 'Nebel'],
            [[51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82], 'rain', 'Regen'], [[71, 73, 75, 77, 85, 86], 'snow', 'Schnee'], [[95, 96, 99], 'storm', 'Gewitter']
        ],
        art(code) { return this.CODES.find(([liste]) => liste.includes(code)) || [[], 'cloud', '']; },
        holen(ort) {
            const schluessel = ort.trim().toLowerCase();
            if (!schluessel) return null;
            const c = this._cache.get(schluessel);
            if (c && Date.now() - c.zeit < 30 * 60e3) return c;
            if (!this._laeuft.has(schluessel) && navigator.onLine !== false) {
                this._laeuft.set(schluessel, (async () => {
                    try {
                        const geo = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=${encodeURIComponent((window.Sprache?.locale || 'de').slice(0, 2))}&name=${encodeURIComponent(ort.trim())}`)).json();
                        const ziel = geo?.results?.[0];
                        if (!ziel) { this._cache.set(schluessel, { zeit: Date.now(), fehler: 'Ort nicht gefunden' }); return; }
                        const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${ziel.latitude}&longitude=${ziel.longitude}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto`)).json();
                        this._cache.set(schluessel, {
                            zeit: Date.now(), name: ziel.name, temp: Math.round(w?.current?.temperature_2m),
                            code: w?.current?.weather_code, max: Math.round(w?.daily?.temperature_2m_max?.[0]), min: Math.round(w?.daily?.temperature_2m_min?.[0])
                        });
                    } catch {
                        this._cache.set(schluessel, { zeit: Date.now() - 25 * 60e3, fehler: 'Gerade kein Wetter' });
                    } finally {
                        this._laeuft.delete(schluessel);
                        Studio._liveAuffrischen('wetter');
                    }
                })());
            }
            return c || null;
        }
    };

    // Systemlast: kurze FPS-Messung alle paar Sekunden (kein Dauer-Loop), Speicher wenn der Browser ihn verrät.
    const Last = {
        fps: 0, verlauf: [], _zeit: 0,
        messen() {
            if (Date.now() - this._zeit < 2500 || document.hidden) return;
            this._zeit = Date.now();
            let n = 0;
            const start = performance.now();
            const schritt = jetzt => {
                n++;
                if (jetzt - start < 500) requestAnimationFrame(schritt);
                else {
                    this.fps = Math.round(n * 1000 / (jetzt - start));
                    this.verlauf = [...this.verlauf, this.fps].slice(-12);
                }
            };
            requestAnimationFrame(schritt);
        }
    };

    // Sternbilder (vereinfachte Formen, Koordinaten 0..100)
    const STERNBILDER = {
        orion: { name: 'Orion', sterne: [[30, 12], [68, 16], [42, 46], [50, 48], [58, 50], [26, 86], [74, 82]], linien: [[0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]] },
        wagen: { name: 'Großer Wagen', sterne: [[8, 30], [26, 34], [42, 40], [56, 50], [60, 76], [86, 78], [88, 52]], linien: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]] },
        kassiopeia: { name: 'Kassiopeia', sterne: [[8, 40], [28, 70], [48, 44], [70, 72], [92, 30]], linien: [[0, 1], [1, 2], [2, 3], [3, 4]] },
        leier: { name: 'Leier', sterne: [[50, 10], [42, 36], [60, 40], [38, 78], [64, 82]], linien: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 4], [3, 4]] },
        schwan: { name: 'Schwan', sterne: [[50, 8], [50, 36], [50, 62], [50, 92], [16, 30], [84, 44]], linien: [[0, 1], [1, 2], [2, 3], [4, 1], [1, 5]] }
    };

    // ------------------------------------------------------------------ Widget- und Element-Arten
    // art: 'widget' | 'element'. groesse: Standardmaß je Bildschirm-Art (Desktop/TV, Handy).
    // zeichnen(inhalt, e, ctx) baut den Inhalt; live: in welchem Takt neu gezeichnet wird (ms).
    const TYPEN = {
        uhr: {
            name: 'Uhr', art: 'widget', icon: 'clock', groesse: [[250, 120], [360, 120]], live: 1000,
            optionen: [{ key: 'sekunden', name: 'Sekunden zeigen', art: 'schalter' }, { key: 'datum', name: 'Datum zeigen', art: 'schalter', standard: true }],
            zeichnen(i, e) {
                const jetzt = new Date();
                i.append(el('b', 'As-uhr-zeit', zeitText(jetzt, e.daten.sekunden)));
                if (e.daten.datum !== false) i.append(el('span', 'As-uhr-datum', datumText(jetzt)));
            }
        },
        musik: {
            name: 'Musikplayer', art: 'widget', icon: 'music', groesse: [[250, 82], [360, 88]], live: 1000, klickbar: true,
            zeichnen(i, e, ctx) {
                const l = lied();
                const cover = el('div', 'As-cover');
                if (l?.cover) cover.style.backgroundImage = `url("${l.cover.replace(/"/g, '%22')}")`;
                else cover.append(svg('music'));
                const t = el('div', 'As-musik-t');
                t.append(keinUebersetzen(el('b', '', l ? l.titel : T('Nichts läuft'))), keinUebersetzen(el('small', '', l ? l.kuenstler : T('Tippen für den Mediaplayer'))));
                const balken = el('div', 'As-balken');
                const fuell = el('i');
                fuell.style.width = `${Math.round((l?.anteil || 0) * 100)}%`;
                balken.append(fuell);
                t.append(balken);
                const pp = el('button', 'As-pp');
                pp.type = 'button';
                pp.setAttribute('aria-label', l && !l.pause ? T('Pause') : T('Abspielen'));
                pp.append(svg(l && !l.pause ? 'pause' : 'play'));
                if (!ctx.editor) {
                    pp.addEventListener('click', event => {
                        event.stopPropagation();
                        const audio = mp()?.audio;
                        if (!audio || !l) { window.openMusikplayerPanel?.(); return; }
                        if (audio.paused) audio.play().catch(() => {}); else audio.pause();
                        window.setTimeout(() => Studio._liveAuffrischen('musik'), 60);
                    });
                    i.addEventListener('click', () => window.openMusikplayerPanel?.());
                }
                i.append(cover, t, pp);
            }
        },
        wetter: {
            name: 'Wetter', art: 'widget', icon: 'cloud', groesse: [[200, 112], [360, 100]], live: 60000,
            optionen: [{ key: 'ort', name: 'Ort', art: 'text', platzhalter: 'z. B. Berlin', hinweis: 'Nur der Ort geht an open-meteo.com.' }],
            zeichnen(i, e) {
                const ort = text(e.daten.ort, 60);
                if (!ort) {
                    i.append(el('small', 'As-klein', T('Wetter')), el('b', 'As-wetter-leer', T('Ort eintragen')));
                    return;
                }
                const w = Wetter.holen(ort);
                const kopf = keinUebersetzen(el('small', 'As-klein', w?.name || ort));
                const zeile = el('div', 'As-wetter-zeile');
                if (!w || w.fehler) {
                    zeile.append(svg('cloud'), el('b', '', '–'));
                    i.append(kopf, zeile, el('small', 'As-klein', T(w?.fehler || 'Lädt …')));
                    return;
                }
                const [, icon, name] = Wetter.art(w.code);
                zeile.append(svg(icon), el('b', '', `${w.temp}°`));
                i.append(kopf, zeile, el('small', 'As-klein', `${T(name)} · ${w.min}° / ${w.max}°`));
            }
        },
        kalender: {
            name: 'Kalender', art: 'widget', icon: 'cal', groesse: [[240, 200], [360, 110]], live: 60000,
            zeichnen(i) {
                const heute = new Date();
                const locale = window.Sprache?.locale || 'de-DE';
                i.append(el('b', 'As-kal-monat', heute.toLocaleDateString(locale, { month: 'long', year: 'numeric' })));
                const woche = el('div', 'As-kal-woche');
                const montag = new Date(heute);
                montag.setDate(heute.getDate() - ((heute.getDay() + 6) % 7));
                for (let n = 0; n < 7; n++) {
                    const tag = new Date(montag);
                    tag.setDate(montag.getDate() + n);
                    const zelle = el('i', tag.toDateString() === heute.toDateString() ? 'heute' : '');
                    zelle.append(el('small', '', tag.toLocaleDateString(locale, { weekday: 'narrow' })), el('span', '', String(tag.getDate())));
                    woche.append(zelle);
                }
                const monat = el('div', 'As-kal-raster');
                const erster = new Date(heute.getFullYear(), heute.getMonth(), 1);
                const tage = new Date(heute.getFullYear(), heute.getMonth() + 1, 0).getDate();
                for (let n = 0; n < (erster.getDay() + 6) % 7; n++) monat.append(el('i', 'leer'));
                for (let d = 1; d <= tage; d++) monat.append(el('i', d === heute.getDate() ? 'heute' : '', String(d)));
                i.append(woche, monat);
            }
        },
        osu: {
            name: 'osu!-Beatmap', art: 'widget', icon: 'circ', groesse: [[260, 130], [360, 120]], live: 3000, klickbar: true,
            zeichnen(i, e, ctx) {
                const o = osuTrack();
                const bg = el('div', 'As-osu-bg');
                if (o && mp()?.coverArtUrl && o.jetzt) bg.style.backgroundImage = `url("${mp().coverArtUrl.replace(/"/g, '%22')}")`;
                const inhalt = el('div', 'As-osu-t');
                inhalt.append(el('small', 'As-klein', o ? (o.jetzt ? T('Jetzt läuft') : T('Zuletzt gespielt')) : 'osu!'));
                if (o) {
                    const bm = o.track.beatmap || {};
                    inhalt.append(
                        keinUebersetzen(el('b', '', `${bm.title || o.track.title || ''}${bm.difficultyName ? ` [${bm.difficultyName}]` : ''}`)),
                        keinUebersetzen(el('small', 'As-klein', bm.creator ? T('gemappt von {1}', bm.creator) : (bm.artist || o.track.artist || '')))
                    );
                    const chips = el('div', 'As-chips');
                    if (bm.bpm) chips.append(el('i', '', `${Math.round(bm.bpm)} BPM`));
                    chips.append(el('i', 'b', 'osu!'));
                    inhalt.append(chips);
                } else {
                    inhalt.append(el('b', '', T('Noch keine Beatmap')), el('small', 'As-klein', T('Öffne eine .osz im Mediaplayer')));
                }
                if (!ctx.editor) i.addEventListener('click', () => window.openMusikplayerPanel?.());
                i.append(bg, inhalt);
            }
        },
        sternbild: {
            name: 'Sternbild', art: 'widget', icon: 'star', groesse: [[220, 160], [360, 150]],
            optionen: [{ key: 'bild', name: 'Sternbild', art: 'wahl', werte: Object.entries(STERNBILDER).map(([k, s]) => [k, s.name]), standard: 'orion' }],
            zeichnen(i, e) {
                const s = STERNBILDER[e.daten.bild] || STERNBILDER.orion;
                const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                n.setAttribute('viewBox', '0 0 100 100');
                n.setAttribute('preserveAspectRatio', 'xMidYMid meet');
                n.setAttribute('class', 'As-stern-svg');
                n.innerHTML = s.linien.map(([a, b]) => `<line x1="${s.sterne[a][0]}" y1="${s.sterne[a][1]}" x2="${s.sterne[b][0]}" y2="${s.sterne[b][1]}"/>`).join('')
                    + s.sterne.map(([x, y], k) => `<circle cx="${x}" cy="${y}" r="${k % 3 ? 1.8 : 2.6}" style="animation-delay:${k * 0.4}s"/>`).join('');
                i.append(n, el('small', 'As-klein As-stern-name', T(s.name)));
            }
        },
        systemlast: {
            name: 'Systemlast', art: 'widget', icon: 'chart', groesse: [[220, 120], [360, 110]], live: 3000,
            zeichnen(i) {
                Last.messen();
                const kopf = el('div', 'As-last-kopf');
                kopf.append(el('b', '', Last.fps ? `${Last.fps}` : '–'), el('small', 'As-klein', 'FPS'));
                const mem = performance.memory;
                const zeile = el('small', 'As-klein', mem ? T('{1} MB Speicher', Math.round(mem.usedJSHeapSize / 1048576)) : T('{1} Kerne', navigator.hardwareConcurrency || '?'));
                const graf = el('div', 'As-last-graf');
                const max = Math.max(60, ...Last.verlauf);
                Last.verlauf.forEach(f => { const b = el('i'); b.style.height = `${Math.max(6, f / max * 100)}%`; graf.append(b); });
                i.append(kopf, zeile, graf);
            }
        },
        erfolge: {
            name: 'Erfolge', art: 'widget', icon: 'trophy', groesse: [[220, 100], [360, 96]], live: 5000, klickbar: true,
            zeichnen(i, e, ctx) {
                const snap = window.UserStatus?.snapshot?.();
                const frei = snap?.unlockedCount || 0;
                const gesamt = snap?.totalCount || 0;
                const ring = el('div', 'As-ring');
                ring.style.setProperty('--anteil', `${gesamt ? Math.round(frei / gesamt * 100) : 0}%`);
                ring.append(el('span', '', gesamt ? `${Math.round(frei / gesamt * 100)}%` : '0%'));
                const t = el('div', 'As-musik-t');
                t.append(el('b', '', T('{1} von {2}', frei, gesamt)), el('small', 'As-klein', T('Erfolge freigeschaltet')));
                if (!ctx.editor) i.addEventListener('click', () => window.openwindow_trophy?.());
                i.append(ring, t);
            }
        },
        lua: {
            name: 'Lua-Widget', art: 'widget', icon: 'code', groesse: [[240, 130], [360, 120]], live: 2000, klickbar: true,
            optionen: [{ key: 'widget', name: 'Widget einer Mod', art: 'wahl', werte: () => [['', T('Erstes verfügbare')], ...(window.AstrieMods?.alleWidgets?.() || []).map(w => [`${w.modId}|${w.schluessel}`, `${w.mod || w.modId}: ${w.titel}`])] }],
            zeichnen(i, e, ctx) {
                const alle = window.AstrieMods?.alleWidgets?.() || [];
                const w = alle.find(x => `${x.modId}|${x.schluessel}` === e.daten.widget) || (!e.daten.widget ? alle[0] : null);
                if (!w) {
                    i.append(el('small', 'As-klein', T('Lua-Widget')), el('b', '', T('Keine Mod zeigt gerade ein Widget')), el('small', 'As-klein', T('Mods mit astrie.widget.zeigen erscheinen hier.')));
                    return;
                }
                const kopf = el('small', 'As-klein As-mod-kopf');
                kopf.append(keinUebersetzen(el('span', '', w.titel || '')), el('em', '', 'Mod'));
                i.append(kopf);
                if (w.zahl) i.append(keinUebersetzen(el('b', 'As-mod-zahl', `${w.zahl}${w.einheit ? ` ${w.einheit}` : ''}`)));
                if (w.untertitel) i.append(keinUebersetzen(el('small', 'As-klein', w.untertitel)));
                (w.zeilen || []).slice(0, 4).forEach(z => {
                    const zeile = el('div', 'As-mod-zeile');
                    zeile.append(keinUebersetzen(el('span', '', z.text)), keinUebersetzen(el('b', '', z.wert)));
                    i.append(zeile);
                });
                if ((w.knoepfe || []).length && !ctx.editor) {
                    const reihe = el('div', 'As-mod-knoepfe');
                    w.knoepfe.slice(0, 3).forEach(k => {
                        const knopf = keinUebersetzen(el('button', '', k.text));
                        knopf.type = 'button';
                        knopf.addEventListener('click', event => {
                            event.stopPropagation();
                            ton(window.AstrieMods?.widgetKnopf?.(w.modId, w.schluessel, k.id) ? 'default-select' : 'noclick-select');
                        });
                        reihe.append(knopf);
                    });
                    i.append(reihe);
                }
            }
        },

        // ---------------- Elemente
        text: {
            name: 'Text', art: 'element', icon: 'text', groesse: [[360, 90], [300, 70]], flaeche: false,
            optionen: [
                { key: 'text', name: 'Text', art: 'textfeld', standard: 'Hallo!' },
                { key: 'groesse', name: 'Schriftgröße', art: 'regler', min: 10, max: 140, standard: 48, einheit: 'px' },
                { key: 'ausrichtung', name: 'Ausrichtung', art: 'wahl', werte: [['links', 'Links'], ['mitte', 'Mitte'], ['rechts', 'Rechts']], standard: 'links' },
                { key: 'fett', name: 'Fett', art: 'schalter', standard: true }
            ],
            zeichnen(i, e) {
                const t = keinUebersetzen(el('div', 'As-text', text(e.daten.text ?? 'Hallo!', 400)));
                t.style.fontSize = `${zahl(e.daten.groesse, 10, 140, 48)}px`;
                t.style.textAlign = { links: 'left', mitte: 'center', rechts: 'right' }[e.daten.ausrichtung] || 'left';
                t.style.fontWeight = e.daten.fett === false ? '400' : '700';
                i.append(t);
            }
        },
        notiz: {
            name: 'Notiz', art: 'element', icon: 'note', groesse: [[220, 180], [200, 160]],
            optionen: [{ key: 'text', name: 'Notiz', art: 'textfeld', standard: 'Nicht vergessen …' }],
            zeichnen(i, e) {
                i.append(keinUebersetzen(el('div', 'As-notiz-t', text(e.daten.text ?? 'Nicht vergessen …', 600))));
            }
        },
        form: {
            name: 'Form', art: 'element', icon: 'shape', groesse: [[200, 200], [120, 120]], flaeche: false,
            optionen: [{ key: 'form', name: 'Form', art: 'wahl', werte: [['eck', 'Rechteck'], ['kreis', 'Kreis'], ['pille', 'Pille']], standard: 'eck' }],
            zeichnen(i, e) {
                const f = el('div', `As-form ${['kreis', 'pille'].includes(e.daten.form) ? e.daten.form : 'eck'}`);
                i.append(f);
            }
        },
        bild: {
            name: 'Bild', art: 'element', icon: 'img', groesse: [[320, 220], [200, 150]], flaeche: false,
            optionen: [{ key: 'rahmen', name: 'Fotorahmen', art: 'schalter', standard: true }, { key: 'fuellen', name: 'Ausfüllen (statt ganz zeigen)', art: 'schalter', standard: true }],
            zeichnen(i, e) {
                const img = el('img', `As-bild${e.daten.rahmen === false ? '' : ' rahmen'}`);
                img.alt = '';
                img.draggable = false;
                img.style.objectFit = e.daten.fuellen === false ? 'contain' : 'cover';
                Bilder.url(e.daten.bild).then(url => { if (url) img.src = url; else img.classList.add('fehlt'); });
                i.append(img);
            }
        },
        collage: {
            name: 'Collage', art: 'element', icon: 'collage', groesse: [[360, 240], [240, 200]], flaeche: false,
            zeichnen(i, e) {
                const ids = (e.daten.bilder || []).slice(0, 4);
                const g = el('div', `As-collage n${ids.length || 1}`);
                ids.forEach(id => {
                    const img = el('img');
                    img.alt = '';
                    img.draggable = false;
                    Bilder.url(id).then(url => { if (url) img.src = url; });
                    g.append(img);
                });
                i.append(g);
            }
        },
        app: {
            name: 'App-Knopf', art: 'element', icon: 'app', groesse: [[120, 120], [88, 96]], klickbar: true,
            optionen: [{ key: 'app', name: 'App', art: 'wahl', werte: () => (window.Menue?.apps?.() || []).filter(a => a.id !== 'debug').map(a => [a.id, a.name]), standard: 'mediaplayer' }],
            zeichnen(i, e, ctx) {
                const app = (window.Menue?.apps?.() || []).find(a => a.id === e.daten.app) || { name: T('App'), icon: '' };
                const bild = el('span', 'As-app-ic');
                if (app.icon) { const img = el('img'); img.src = app.icon; img.alt = ''; bild.append(img); }
                i.append(bild, el('span', 'As-app-name', app.name));
                if (!ctx.editor) i.addEventListener('click', () => { ton('default-select'); try { app.los?.(); } catch (f) { console.warn('[Studio] App startet nicht:', f); } });
            }
        }
    };

    // ------------------------------------------------------------------ Daten
    const leer = () => ({ v: 1, bildschirme: { desktop: { elemente: [] }, handy: { elemente: [] }, tv: { elemente: [] } }, einrasten: true, system: { desktop: {}, handy: {}, tv: {} }, schrift: { alles: '', widgets: {} }, schriften: [] });

    // Schriften: „g:Familie“ (Google Fonts, lokal gespeichert), „d:Name“ (in AstrieOS dabei), „f:id“ (eigene Datei)
    const SCHRIFT_ID = /^(g:[A-Za-z0-9 ]{1,60}|d:[A-Za-z0-9-]{1,30}|f:[a-z0-9]{4,24})$/;
    const schriftId = wert => (typeof wert === 'string' && SCHRIFT_ID.test(wert) ? wert : '');

    // Animationen: Spuren mit Keyframes [Zeit 0…1, Wert]
    const AUSLOESER = ['start', 'hover', 'klick', 'kiai', 'beat', 'mitteilung', 'immer'];
    const KURVEN = ['sanft', 'federnd', 'linear', 'snap'];
    const SPUREN = { skal: [20, 300, 100], drehung: [-360, 360, 0], x: [-400, 400, 0], y: [-400, 400, 0], deckkraft: [0, 100, 100], leuchten: [0, 60, 0] };
    const animSaeubern = roh => {
        if (!roh || typeof roh !== 'object') return null;
        const spuren = {};
        Object.entries(SPUREN).forEach(([k, [min, max]]) => {
            const liste = Array.isArray(roh.spuren?.[k]) ? roh.spuren[k] : [];
            const punkte = liste.slice(0, 16)
                .filter(p => Array.isArray(p) && p.length >= 2)
                .map(([t, v]) => [Math.round(zahl(t, 0, 1, 0) * 1000) / 1000, Math.round(zahl(v, min, max, 0) * 10) / 10])
                .sort((a, b) => a[0] - b[0]);
            if (punkte.length) spuren[k] = punkte;
        });
        if (!Object.keys(spuren).length) return null;
        return {
            ausloeser: AUSLOESER.includes(roh.ausloeser) ? roh.ausloeser : 'start',
            dauer: Math.round(zahl(roh.dauer, 100, 5000, 600)),
            kurve: KURVEN.includes(roh.kurve) ? roh.kurve : 'sanft',
            takt: roh.takt === true,
            ruhigBlenden: roh.ruhigBlenden !== false,
            vorlage: text(roh.vorlage, 20),
            spuren
        };
    };

    /** Einstellungen eines System-Teils (Topbar, Taskleiste …). null-Werte = Aussehen des Systems. */
    const teilSaeubern = roh => {
        if (!roh || typeof roh !== 'object') return null;
        const t = {
            x: Math.round(zahl(roh.x, -3000, 3000, 0)),
            y: Math.round(zahl(roh.y, -3000, 3000, 0)),
            skal: Math.round(zahl(roh.skal, 0.6, 1.6, 1) * 100) / 100,
            glas: roh.glas == null ? null : zahl(roh.glas, 0, 40, 14),
            ecken: roh.ecken == null ? null : zahl(roh.ecken, 0, 60, 18),
            farbe: FARBE.test(roh.farbe || '') ? roh.farbe : '',
            deckkraft: zahl(roh.deckkraft, 0.35, 1, 1),
            schrift: schriftId(roh.schrift),
            anim: animSaeubern(roh.anim),
            aus: roh.aus === true
        };
        const leerWie = !t.x && !t.y && t.skal === 1 && t.glas == null && t.ecken == null && !t.farbe && t.deckkraft === 1 && !t.schrift && !t.anim && !t.aus;
        return leerWie ? null : t;
    };

    /** Prüft und begrenzt alles (auch Daten aus geteilten Dateien): unbekannte Arten fallen weg. */
    const elementSaeubern = (roh, schirm) => {
        if (!roh || typeof roh !== 'object' || !TYPEN[roh.typ]) return null;
        const bs = BILDSCHIRME[schirm];
        const stil = roh.stil && typeof roh.stil === 'object' ? roh.stil : {};
        const daten = {};
        Object.entries(roh.daten && typeof roh.daten === 'object' ? roh.daten : {}).slice(0, 12).forEach(([k, v]) => {
            if (!/^[a-z]{1,20}$/.test(k)) return;
            if (typeof v === 'string') daten[k] = text(v, 600);
            else if (typeof v === 'number' && Number.isFinite(v)) daten[k] = v;
            else if (typeof v === 'boolean') daten[k] = v;
            else if (Array.isArray(v)) daten[k] = v.filter(x => typeof x === 'string').slice(0, 4).map(x => text(x, 40));
        });
        const b = zahl(roh.b, 24, bs.breite, 200);
        const h = zahl(roh.h, 24, bs.hoehe * 2, 120);
        return {
            id: /^[a-z0-9]{4,24}$/i.test(roh.id || '') ? roh.id : `e${Math.random().toString(36).slice(2, 10)}`,
            typ: roh.typ,
            x: Math.round(zahl(roh.x, -b + 24, bs.breite - 24, 0)),
            y: Math.round(zahl(roh.y, -h + 24, bs.hoehe * 2, 0)),
            b: Math.round(b), h: Math.round(h),
            drehung: zahl(roh.drehung, -45, 45, 0),
            sichtbar: roh.sichtbar !== false,
            gesperrt: roh.gesperrt === true,
            name: text(roh.name, 40),
            stil: {
                flaeche: typeof stil.flaeche === 'boolean' ? stil.flaeche : TYPEN[roh.typ].flaeche !== false,
                glas: zahl(stil.glas, 0, 30, 14),
                ecken: zahl(stil.ecken, 0, 60, 18),
                farbe: FARBE.test(stil.farbe || '') ? stil.farbe : 'auto',
                kiai: stil.kiai !== false,
                deckkraft: zahl(stil.deckkraft, 0.15, 1, 1),
                schrift: schriftId(stil.schrift),
                gewicht: Number(stil.gewicht) > 0 ? Math.round(zahl(stil.gewicht, 100, 900, 400) / 100) * 100 : 0,
                schriftGroesse: Math.round(zahl(stil.schriftGroesse, 60, 180, 100))
            },
            anim: animSaeubern(roh.anim),
            daten
        };
    };

    const saeubern = roh => {
        const d = leer();
        if (!roh || typeof roh !== 'object') return d;
        d.einrasten = roh.einrasten !== false;
        Object.keys(BILDSCHIRME).forEach(schirm => {
            const liste = Array.isArray(roh.bildschirme?.[schirm]?.elemente) ? roh.bildschirme[schirm].elemente : [];
            const ids = new Set();
            d.bildschirme[schirm].elemente = liste.slice(0, MAX_ELEMENTE).map(e => elementSaeubern(e, schirm)).filter(e => {
                if (!e || ids.has(e.id)) return false;
                ids.add(e.id);
                return true;
            });
            const sys = roh.system?.[schirm];
            if (sys && typeof sys === 'object') {
                Object.entries(sys).slice(0, 24).forEach(([teil, wert]) => {
                    if (!/^[a-z]{2,20}$/.test(teil)) return;
                    const t = teilSaeubern(wert);
                    if (t) d.system[schirm][teil] = t;
                });
            }
            const w = schriftId(roh.schrift?.widgets?.[schirm]);
            if (w) d.schrift.widgets[schirm] = w;
        });
        d.schrift.alles = schriftId(roh.schrift?.alles);
        const ids = new Set();
        d.schriften = (Array.isArray(roh.schriften) ? roh.schriften : []).slice(0, 40).map(f => {
            const id = schriftId(f?.id);
            if (!id || ids.has(id)) return null;
            ids.add(id);
            return { id, name: text(f.name, 60), gewichte: text(f.gewichte, 40) };
        }).filter(Boolean);
        return d;
    };

    // ------------------------------------------------------------------ Studio
    const Studio = {
        BILDSCHIRME, TYPEN, FARBEN, Bilder, PFADE, svg, el, T, MAX_ELEMENTE, saeubern, elementSaeubern, animSaeubern, teilSaeubern, schriftId, AUSLOESER, KURVEN, SPUREN, db, store, req, kontoId,
        _daten: null,

        daten() {
            if (!this._daten) this._daten = saeubern(ns()?.getSetting?.('astrieStudio', null));
            return this._daten;
        },

        /** Speichert eine neue Fassung (wird geprüft) und zeichnet alle Anzeigen neu. */
        speichern(neu, { still = false } = {}) {
            this._daten = saeubern(neu);
            try { ns()?.setSetting?.('astrieStudio', this._daten); } catch (fehler) { console.warn('[Studio] Speichern fehlgeschlagen:', fehler); }
            this.zeichnen();
            if (!still) window.dispatchEvent(new CustomEvent('astrie-studio', { detail: { daten: this._daten } }));
        },

        neuesElement(typ, schirm, mitte = null, daten = {}) {
            const t = TYPEN[typ];
            const bs = BILDSCHIRME[schirm];
            if (!t || !bs) return null;
            const [b, h] = t.groesse[schirm === 'handy' ? 1 : 0];
            const skal = schirm === 'tv' ? 1.4 : 1;
            const breite = Math.round(b * skal);
            const hoehe = Math.round(h * skal);
            const standard = {};
            (t.optionen || []).forEach(o => { if (o.standard !== undefined) standard[o.key] = o.standard; });
            const mx = mitte ? mitte.x : bs.breite / 2;
            const my = mitte ? mitte.y : (schirm === 'handy' ? 120 : bs.hoehe / 2);
            return elementSaeubern({
                id: `e${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 6)}`,
                typ, x: mx - breite / 2, y: my - hoehe / 2, b: breite, h: hoehe, daten: { ...standard, ...daten }
            }, schirm);
        },

        name(e) {
            return e.name || T(TYPEN[e.typ]?.name || e.typ);
        },

        // ---------------- Ein Element zeichnen (Anzeige und Editor)

        elementBauen(e, ctx = {}) {
            const t = TYPEN[e.typ];
            const node = el('div', `As-el As-t-${e.typ}${e.stil.flaeche ? ' As-flaeche' : ''}${t.klickbar && !ctx.editor ? ' klickbar' : ''}`);
            node.dataset.id = e.id;
            if (e.stil.kiai && e.anim?.ausloeser !== 'kiai') node.dataset.kiai = '';
            const farbe = e.stil.farbe === 'auto' ? 'var(--material-you-primary, #d7b6ff)' : e.stil.farbe;
            node.style.cssText = `--as-glas:${e.stil.glas}px;--as-ecken:${e.stil.ecken}px;--as-farbe:${farbe};--as-b:${e.b}px;--as-h:${e.h}px;width:${e.b}px;height:${e.h}px;opacity:${e.stil.deckkraft};`;
            if (e.drehung) node.style.setProperty('--as-drehung', `${e.drehung}deg`);
            // Schrift: eigene des Elements, sonst die für alle Widgets dieses Bildschirms (Studio_system.js lädt sie)
            const schirm = ctx.schirm || window.StudioEditor?.schirm || this._sichtbarAuf();
            const schrift = e.stil.schrift || this.daten().schrift.widgets[schirm] || '';
            const familie = schrift && window.StudioSystem?.Schriften?.familie(schrift);
            if (familie) { node.dataset.schrift = schrift; node.style.setProperty('--as-schrift', familie); }
            if (e.stil.gewicht) { node.dataset.gewicht = ''; node.style.setProperty('--as-gewicht', e.stil.gewicht); }
            if (e.stil.schriftGroesse !== 100) { node.dataset.sg = ''; node.style.setProperty('--as-sg', e.stil.schriftGroesse / 100); }
            const inhalt = el('div', 'As-inhalt');
            node.append(inhalt);
            this._inhalt(node, e, ctx);
            if (e.anim && !ctx.editor) window.StudioSystem?.Anim?.binden(node, e.anim, `e:${e.id}`);
            return node;
        },

        _inhalt(node, e, ctx) {
            const inhalt = node.querySelector(':scope > .As-inhalt');
            const neu = el('div', 'As-inhalt');
            try {
                TYPEN[e.typ].zeichnen(neu, e, ctx);
            } catch (fehler) {
                console.warn('[Studio] Widget zeichnet nicht:', e.typ, fehler);
                neu.append(el('small', 'As-klein', T('Fehler im Widget')));
            }
            inhalt.replaceWith(neu);
        },

        // ---------------- Anzeigen

        _ebenen: new Map(),   // schirm → { root, s }

        /** Desktop- oder TV-Ebene (unter <body>). */
        _ebene(schirm) {
            let e = this._ebenen.get(schirm);
            if (!e) {
                const root = el('div', `As-ebene As-ebene-${schirm}`);
                root.setAttribute('aria-label', schirm === 'tv' ? T('Big-Screen-Widgets') : T('Desktop-Widgets'));
                document.body.append(root);
                e = { root };
                this._ebenen.set(schirm, e);
            }
            return e;
        },

        _sichtbarAuf() {
            const r = document.documentElement.classList;
            if (r.contains('touch')) return 'handy';
            if (r.contains('tv-modus')) return 'tv';
            return 'desktop';
        },

        /** Wo hängt ein Element auf einem anders geformten Bildschirm? Linkes/rechtes Drittel → Kante, sonst Mitte. */
        _platz(e, bs, vw, vh, s) {
            const w = e.b * s;
            const h = e.h * s;
            const achse = (pos, groesse, ref, viewport, g) => {
                const mitte = pos + groesse / 2;
                if (mitte < ref / 3) return pos * s;
                if (mitte > ref * 2 / 3) return viewport - (ref - pos - groesse) * s - g;
                return mitte / ref * viewport - g / 2;
            };
            return { links: achse(e.x, e.b, bs.breite, vw, w), oben: achse(e.y, e.h, bs.hoehe, vh, h) };
        },

        _ebeneZeichnen(schirm) {
            const aktiv = this._sichtbarAuf() === schirm;
            const liste = this.daten().bildschirme[schirm].elemente.filter(e => e.sichtbar);
            if (!liste.length && !this._ebenen.has(schirm)) return;
            const { root } = this._ebene(schirm);
            root.hidden = !aktiv || !liste.length;
            if (root.hidden) { root.replaceChildren(); return; }
            const bs = BILDSCHIRME[schirm];
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const s = Math.min(vw / bs.breite, vh / bs.hoehe);
            root.replaceChildren(...liste.map(e => {
                const node = this.elementBauen(e, { schirm });
                const { links, oben } = this._platz(e, bs, vw, vh, s);
                node.style.left = `${Math.round(links)}px`;
                node.style.top = `${Math.round(oben)}px`;
                node.style.setProperty('--as-s', s);
                return node;
            }));
        },

        /** Handy-Fläche: in jeden Platzhalter .As-handy-platz (Touch-Startseiten). Höhe = bis zum untersten Element. */
        _handyZeichnen() {
            const plaetze = document.querySelectorAll('.As-handy-platz');
            if (!plaetze.length) return;
            const liste = this.daten().bildschirme.handy.elemente.filter(e => e.sichtbar);
            const bs = BILDSCHIRME.handy;
            plaetze.forEach(platz => {
                platz.hidden = !liste.length;
                if (!liste.length) { platz.replaceChildren(); return; }
                const breite = platz.clientWidth || platz.parentElement?.clientWidth || 360;
                const unten = Math.max(...liste.map(e => e.y + e.h));
                const oben = Math.min(0, ...liste.map(e => e.y));
                const setzen = s => {
                    const versatz = Math.max(0, (breite - bs.breite * s) / 2);
                    platz.replaceChildren(...liste.map(e => {
                        const node = this.elementBauen(e, { schirm: 'handy' });
                        node.style.left = `${Math.round(versatz + e.x * s)}px`;
                        node.style.top = `${Math.round((e.y - oben) * s)}px`;
                        node.style.setProperty('--as-s', s);
                        return node;
                    }));
                };
                const s = breite / bs.breite;
                const hoehe = Math.round((unten - oben) * s);
                platz.style.height = `${hoehe}px`;
                setzen(s);
                // Startseiten ohne Scrollen (Material, Orbit): nur den freien Platz nehmen und das Layout verkleinern
                window.requestAnimationFrame(() => {
                    const frei = platz.clientHeight;
                    if (!platz.offsetParent) return;
                    // Für den Editor merken, wie viel Höhe (Referenz-px) die Startseite hergibt
                    this._handyPlatz = frei < hoehe - 2 ? Math.round(frei / s + oben) : null;
                    if (frei > 0 && frei < hoehe - 2) setzen(s * frei / hoehe);
                });
                this._langDruecken(platz);
            });
        },

        /** Lange auf die Handy-Fläche drücken → Editor (wie der Wackel-Modus am Handy). */
        _langDruecken(platz) {
            if (platz._asLang) return;
            platz._asLang = true;
            let timer = 0;
            let start = null;
            const ab = () => { window.clearTimeout(timer); timer = 0; };
            platz.addEventListener('pointerdown', event => {
                start = { x: event.clientX, y: event.clientY };
                timer = window.setTimeout(() => {
                    timer = 0;
                    navigator.vibrate?.(18);
                    this.oeffnen({ schirm: 'handy' });
                }, 550);
            });
            platz.addEventListener('pointermove', event => {
                if (timer && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) ab();
            });
            ['pointerup', 'pointercancel', 'pointerleave'].forEach(typ => platz.addEventListener(typ, ab));
            platz.addEventListener('contextmenu', event => event.preventDefault());
        },

        zeichnen() {
            ['desktop', 'tv'].forEach(schirm => this._ebeneZeichnen(schirm));
            this._handyZeichnen();
            window.StudioSystem?.anwenden?.();
            window.StudioEditor?._vonAussen?.();
            window.StudioTV?._vonAussen?.();
        },

        /** Live-Widgets im Takt neu zeichnen (nur sichtbare). */
        _liveAuffrischen(nurTyp = null) {
            if (document.hidden) return;
            const jetzt = Date.now();
            document.querySelectorAll('.As-ebene:not([hidden]) .As-el, .As-handy-platz:not([hidden]) .As-el, .As-buehne .As-el').forEach(node => {
                const e = this._finde(node.dataset.id);
                if (!e) return;
                const t = TYPEN[e.typ];
                if (nurTyp ? e.typ !== nurTyp : !t.live) return;
                if (!nurTyp && node._asZeit && jetzt - node._asZeit < t.live - 50) return;
                node._asZeit = jetzt;
                this._inhalt(node, e, { editor: Boolean(node.closest('.As-buehne')) });
            });
        },

        _finde(id) {
            const d = window.StudioEditor?.offen ? window.StudioEditor.d : this.daten();
            for (const schirm of Object.keys(BILDSCHIRME)) {
                const e = d.bildschirme[schirm].elemente.find(x => x.id === id);
                if (e) return e;
            }
            return null;
        },

        // -------------------------------------------------- Teilen (Setup_teilen.js) und Zusammen (Zusammen.js)

        /** Bild-IDs, auf die ein Element zeigt. */
        bildRefs(e) {
            if (e.typ === 'bild') return e.daten.bild ? [e.daten.bild] : [];
            if (e.typ === 'collage') return Array.isArray(e.daten.bilder) ? e.daten.bilder : [];
            return [];
        },

        /** Verweise umschreiben: abb(id) → neue ID oder null (fällt weg). */
        bildRefsSetzen(e, abb) {
            if (e.typ === 'bild') { const n = e.daten.bild ? abb(e.daten.bild) : null; if (n) e.daten.bild = n; else delete e.daten.bild; }
            if (e.typ === 'collage') e.daten.bilder = (e.daten.bilder || []).map(abb).filter(Boolean);
            return e;
        },

        zaehlen(d) {
            const z = { elemente: 0, lua: 0, schirme: [] };
            Object.entries(d?.bildschirme || {}).forEach(([schirm, s]) => {
                const n = s.elemente?.length || 0;
                z.elemente += n;
                z.lua += (s.elemente || []).filter(e => e.typ === 'lua').length;
                if (n) z.schirme.push(schirm);
            });
            return z;
        },

        /** Layout + Bilder zum Teilen. Private Bilder bleiben immer zu Hause. */
        async teilenPaket() {
            const d = structuredClone(this.daten());
            const alle = new Map((await Bilder.liste().catch(() => [])).map(b => [b.id, b]));
            const bilder = new Map();
            let privat = 0;
            Object.values(d.bildschirme).forEach(s => s.elemente.forEach(e => this.bildRefsSetzen(e, id => {
                const b = alle.get(id);
                if (!b) return null;
                if (b.privat) { privat++; return null; }
                bilder.set(id, b);
                return id;
            })));
            return { daten: d, bilder: [...bilder.values()].map(b => ({ id: b.id, name: b.name, blob: b.blob })), privat, ...this.zaehlen(d) };
        },

        ohneBilder(d) {
            const kopie = structuredClone(d);
            Object.values(kopie.bildschirme).forEach(s => s.elemente.forEach(e => this.bildRefsSetzen(e, () => null)));
            return kopie;
        },

        /** Geteiltes Layout übernehmen: Bilder neu speichern (wieder ohne EXIF), Verweise auf die neuen IDs. */
        async uebernehmen(daten, bilder = []) {
            const neu = new Map();
            for (const b of bilder.slice(0, 60)) {
                try {
                    const e = await Bilder.hinzufuegen(new File([b.blob], `${b.name || 'Bild'}.img`, { type: b.blob.type || 'image/webp' }));
                    neu.set(b.id, e.id);
                } catch (fehler) { console.warn('[Studio] Bild aus Setup:', fehler); }
            }
            const d = saeubern(daten);
            Object.values(d.bildschirme).forEach(s => s.elemente.forEach(e => this.bildRefsSetzen(e, id => neu.get(id) || null)));
            this.speichern(d);
            return [...neu.values()];
        },

        oeffnen(optionen = {}) {
            // Im TV-Modus: Editor für Fernbedienung und Controller (Studio_tv.js)
            if (document.documentElement.classList.contains('tv-modus') && window.StudioTV && !optionen.maus) { window.StudioTV.oeffnen(); return; }
            if (!window.StudioEditor) { console.warn('[Studio] Editor fehlt'); return; }
            window.StudioEditor.oeffnen(optionen);
        },

        init() {
            let groesse = 0;
            window.addEventListener('resize', () => {
                window.cancelAnimationFrame(groesse);
                groesse = window.requestAnimationFrame(() => this.zeichnen());
            });
            window.addEventListener('astrie-account-changed', () => { this._daten = null; Bilder._leeren(); this.zeichnen(); });
            ['astrie-touch', 'astrie-tv-modus', 'astrie-mod-widgets', 'astrie-material-you'].forEach(typ => window.addEventListener(typ, () => window.setTimeout(() => this.zeichnen(), 80)));
            ['play', 'pause', 'ended', 'loadedmetadata'].forEach(typ => document.addEventListener(typ, event => {
                if (event.target?.matches?.('[data-music-player]')) { this._liveAuffrischen('musik'); this._liveAuffrischen('osu'); }
            }, true));
            window.addEventListener('astrie-kiai', () => {
                document.querySelectorAll('.As-ebene, .As-handy-platz').forEach(root => {
                    root.classList.remove('kiai');
                    void root.offsetWidth;
                    root.classList.add('kiai');
                    window.setTimeout(() => root.classList.remove('kiai'), 650);
                });
            });
            // Anmeldebildschirm/Konto: neu zeichnen, wenn sich die Klassen am <html> ändern (touch, tv-modus)
            new MutationObserver(() => {
                const jetzt = this._sichtbarAuf();
                if (jetzt !== this._zuletzt) { this._zuletzt = jetzt; this.zeichnen(); }
            }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
            window.setInterval(() => this._liveAuffrischen(), 1000);
            document.addEventListener('visibilitychange', () => { if (!document.hidden) this._liveAuffrischen(); });
            this._zuletzt = this._sichtbarAuf();
            this.zeichnen();
        }
    };

    window.Studio = Studio;
    window.openStudio = (optionen) => Studio.oeffnen(optionen);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Studio.init());
    else Studio.init();
})();
