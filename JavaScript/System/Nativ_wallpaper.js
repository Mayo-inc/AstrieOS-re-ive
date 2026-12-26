/* Das Wallpaper-Fenster der Android-App (nativ-wallpaper.html): statt ganz AstrieOS nur Web_wallpaper.js mit einem Speicher,
 * der liest, aber nichts schreibt (außer verkleinerten Texturen). Einträge und Regler gehören dem AstrieOS im anderen Fenster; schrieben beide, ginge etwas verloren.
 *
 *   WallpaperFenster.zeigen(eintrag, bilder)   Eintrag aus der Galerie (AstrieNativ.wallpaperEintrag), null = nichts; Bilder pro Sekunde
 *   WallpaperFenster.werte(neu)        Regler geändert
 *   WallpaperFenster.ton(werte), .lied(lied), .cover(url), .finger(art, x, y)   Musik und Finger aus der App
 *   WallpaperFenster.live(neu), .text(neu)   Wetter erlaubt? Ort, Liedtext
 *   WallpaperFenster.stand()           'laedt' | 'da' | 'kaputt' und so oft kam es in der Sekunde zum Zeichnen */
(() => {
    let eintrag = null, datenbank = null, live = {}, rezept = null, stueck = null;
    const holen = id => new Promise((ja, nein) => {
        datenbank ||= new Promise((ok, fehler) => {
            const a = indexedDB.open('astrieos_wallpaper_files', 1);
            // Noch nie etwas gespeichert: hier nichts anlegen, das macht Nutzerspeicher.js
            a.onupgradeneeded = () => a.transaction.abort();
            a.onsuccess = () => ok(a.result);
            a.onerror = () => fehler(a.error);
        });
        datenbank.then(db => {
            const a = db.transaction('wallpapers', 'readonly').objectStore('wallpapers').get(id);
            a.onsuccess = () => ja(a.result || null);
            a.onerror = () => nein(a.error);
        }, nein);
    });
    window.Nutzerspeicher = {
        ladeWallpaperListe: () => eintrag ? [eintrag] : [],
        speichereWallpaperListe: () => true,
        hintergrundLaden: () => ({}),
        laden: () => ({}),
        // Für Live_daten.js: Schalter und Ort kommen aus der App (live unten)
        getSetting: (name, sonst) => name === 'hintergrundLiveDaten' ? Boolean(live.an) : name === 'hintergrundOrt' ? live.ort : sonst,
        _wallpaperObjectUrls: new Map(),
        ladeWebPaket: async (id, teil = '') => (await holen(`${id}_web${teil}`))?.web || null,
        _loadWallpaperBlob: async id => (await holen(id))?.blob || null,
        // Einzige Ausnahme: verkleinerte Texturen. Die sind nur ein Zwischenspeicher, und jedes Mal neu rechnen dauert Sekunden.
        _storeWallpaperRecord: async satz => String(satz?.id).endsWith('_web_klein') && datenbank ? new Promise((ja, nein) => datenbank.then(db => {
            const t = db.transaction('wallpapers', 'readwrite');
            t.objectStore('wallpapers').put(satz);
            t.oncomplete = () => ja(true);
            t.onerror = t.onabort = () => nein(t.error);
        }, nein)) : true,
        _storeWallpaperBlob: async () => true
    };
    // So viel vom Mediaplayer, wie Web_wallpaper.js davon liest. Gespielt wird in der App.
    let lied = null, cover = '';
    window.WallpaperTon = new Float32Array(128);
    window.Mediaplayer = {
        audio: {
            src: 'app', addEventListener() { /* Änderungen kommen über lied() */ },
            get paused() { return !lied?.spielt; },
            get duration() { return lied?.dauer || NaN; },
            get currentTime() { return lied ? Math.min(lied.dauer || Infinity, lied.stelle + (lied.spielt ? (performance.now() - lied.um) / 1000 : 0)) : 0; }
        },
        get tracks() { return lied ? [{ title: lied.titel, artist: lied.kuenstler, album: lied.album }] : []; },
        currentIndex: 0,
        get coverArtUrl() { return cover; }
    };
    // Liedtexte: Die App hat sie schon. Fragt ein Wallpaper LRCLIB, bekommt es die des laufenden Lieds (wie Lyrics.js im Web).
    let text = { art: '' }, warten = [], zeileJetzt = -2;
    const uhrzeit = t => `[${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}]`;
    const stelle = () => { const t = window.Mediaplayer.audio.currentTime + (text.versatz || 0); let i = -1; while (i + 1 < (text.zeilen || []).length && text.zeilen[i + 1][0] <= t + 0.02) i++; return i; };
    window.Lyrics = {
        get an() { return Boolean(live.lyrics); },
        async antwort(adresse) {
            let pfad = '';
            try { const u = new URL(String(adresse)); if (u.origin === 'https://lrclib.net') pfad = u.pathname; } catch { /* keine Adresse */ }
            if (!this.an || !/^\/api\/(get|get-cached|search)$/.test(pfad)) return { status: 403, text: '{}' };
            if (text.art === 'sucht') await Promise.race([new Promise(ok => warten.push(ok)), new Promise(ok => setTimeout(ok, 12000))]);
            const z = text.zeilen || [], satz = ['zeilen', 'text', 'instrumental'].includes(text.art) ? {
                id: 1, name: text.titel, trackName: text.titel, artistName: text.kuenstler, albumName: '', duration: Math.round(text.dauer || 0), instrumental: text.art === 'instrumental',
                plainLyrics: text.art === 'zeilen' ? z.map(x => x[1]).join('\n') : text.text || null, syncedLyrics: text.art === 'zeilen' ? z.map(x => `${uhrzeit(Math.max(0, x[0] - (text.versatz || 0)))} ${x[1]}`).join('\n') : null
            } : null;
            if (pfad === '/api/search') return { status: 200, text: JSON.stringify(satz ? [satz] : []) };
            return satz ? { status: 200, text: JSON.stringify(satz) } : { status: 404, text: '{"code":404,"name":"TrackNotFound","message":"Failed to find specified track"}' };
        },
        fuerWallpaper() { const i = stelle(), z = this.an && text.art === 'zeilen' ? text.zeilen : [], a = z[i], n = z[i + 1]; return { zeile: a?.[1] || '', danach: n?.[1] || '', beginn: a?.[0] ?? null, ende: n?.[0] ?? null }; }
    };
    setInterval(() => {
        if (text.art !== 'zeilen' || !window.WebWallpaper?.lauf?.wille.has('lyrics')) return;
        const i = stelle();
        if (i !== zeileJetzt) { zeileJetzt = i; window.WebWallpaper.lyricsZeile(); }
    }, 100);

    window.WallpaperFenster = {
        /** Schalter und Ort { an, lyrics, ort: { name, breite, laenge } | null } */
        live(neu) { live = neu || {}; window.WebWallpaper.liveAuffrischen(); },
        /** Text des laufenden Lieds { art: 'zeilen' | 'text' | 'instrumental' | 'sucht' | '', zeilen: [[Sekunde, Text]], … } */
        text(neu) {
            text = neu;
            zeileJetzt = -2;
            if (text.art !== 'sucht') { warten.forEach(ok => ok()); warten = []; }
            window.WebWallpaper.lyricsZeile();
        },
        /** fein: Texturen und Texte so viel feiner als dieses Fenster, weil die App das Rezept auch größer zeigt */
        zeigen(neu, bilder = 30, fein = 1) {
            const W = window.WebWallpaper;
            W.szenenFein = fein;
            window.RenderKern = { fpsLimit: bilder };
            W.texturHoechstens = 4096;
            if (eintrag && W.schau) W.schauen('');
            eintrag = neu?.web ? neu : null;
            if (eintrag) W.schauen(eintrag.id);
        },
        /** Regler geändert: { Name: { value } } */
        werte(neu) {
            if (!eintrag) return;
            eintrag.web = { ...eintrag.web, werte: { ...eintrag.web.werte, ...Object.fromEntries(Object.entries(neu).map(([k, v]) => [k, v.value])) } };
            window.WebWallpaper.lauf?.port?.postMessage({ t: 'werte', werte: neu });
        },
        /** Rezept der laufenden Szene holen, danach rezeptStand() fragen: '' = noch nicht, sonst { grund } oder { bytes } */
        rezept() {
            rezept = null;
            window.WebWallpaper.rezeptDa = n => {
                if (n.grund || !n.rezept) { rezept = { grund: String(n.grund || 'leer') }; return; }
                // So steht jeder Regler, wenn ihn niemand verstellt hat
                const W = window.WebWallpaper;
                n.rezept.standard = JSON.stringify(Object.fromEntries(Object.entries(W.hilfen.alleWerte(W.lauf?.paket?.eigenschaften || [], {})).map(([k, v]) => [k, v.value])));
                // Länge des Kopfs (4 Byte), Kopf als JSON, dann die Pixel aller Texturen
                const kopf = new TextEncoder().encode(JSON.stringify(n.rezept)), lang = new DataView(new ArrayBuffer(4));
                lang.setInt32(0, kopf.length, true);
                rezept = { daten: new Blob([lang, kopf, ...n.pixel]) };
            };
            window.WebWallpaper.lauf?.port?.postMessage({ t: 'rezept' });
        },
        rezeptStand() { return JSON.stringify(!rezept ? {} : rezept.grund ? { grund: rezept.grund } : { bytes: rezept.daten.size }); },
        /** Ein Stück davon als Base64; vorbereiten() macht das nächste fertig, weil die App nur sofortige Antworten abholen kann */
        vorbereiten(ab, bis) { stueck = null; const r = new FileReader(); r.onload = () => { stueck = r.result.slice(r.result.indexOf(',') + 1); }; r.readAsDataURL(rezept.daten.slice(ab, bis)); },
        stueck() { return stueck; },
        /** Alles auf einmal als rohe Bytes, wo die Web-Ansicht das kann (rezeptPost): das nächste Stück, wenn das vorige gespeichert ist */
        async schicken() {
            const S = 4 * 1024 * 1024, d = rezept.daten;
            let weiter = null, ab = 0;
            window.rezeptPost.onmessage = () => weiter?.();
            // Zwei Stücke voraus lesen, damit niemand wartet
            let naechstes = d.slice(0, S).arrayBuffer();
            while (ab < d.size) {
                const b = await naechstes;
                ab += b.byteLength;
                naechstes = d.slice(ab, ab + S).arrayBuffer();
                const da = new Promise(ok => { weiter = ok; });
                window.rezeptPost.postMessage(b);
                if (ab < d.size) await da;
            }
        },
        /** 128 Werte in Hundertsteln, wie sie Wallpaper Engine liefert */
        ton(werte) { window.WallpaperTon = Float32Array.from(werte, w => w / 100); },
        /** Das laufende Lied { titel, kuenstler, album, spielt, stelle, dauer } oder null */
        lied(neu) {
            const vorher = lied;
            lied = neu && { ...neu, um: performance.now() };
            if (!neu) cover = '';
            if (vorher?.titel !== neu?.titel || vorher?.spielt !== neu?.spielt) window.dispatchEvent(new CustomEvent('astrie-titel'));
        },
        cover(url) { cover = url; window.dispatchEvent(new CustomEvent('astrie-cover-art')); },
        /** Finger auf der Startseite: 'down' | 'move' | 'up' | 'weg' */
        finger(art, x, y) {
            if (art === 'move') window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y }));
            else window.WebWallpaper.zeiger(art, { clientX: x, clientY: y });
        },
        stand() {
            const W = window.WebWallpaper, l = W?.lauf, will = [...l?.wille || []];
            return JSON.stringify({ ton: will.includes('audio'), angaben: will.some(w => ['status', 'titel', 'cover', 'wiedergabe', 'zeit', 'bild'].includes(w)), id: eintrag?.id || '', stand: l?.fertig ? 'da' : l ? 'laedt' : 'kaputt', bilder: Math.round(l?.geschafft || 0), stufe: l?.stufe ?? -1 });
        }
    };
})();
