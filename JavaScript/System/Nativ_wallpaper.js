/* Das Wallpaper-Fenster der Android-App (nativ-wallpaper.html): statt ganz AstrieOS nur Web_wallpaper.js mit einem Speicher,
 * der liest, aber nichts schreibt (außer verkleinerten Texturen). Einträge und Regler gehören dem AstrieOS im anderen Fenster; schrieben beide, ginge etwas verloren.
 *
 *   WallpaperFenster.zeigen(eintrag, bilder)   Eintrag aus der Galerie (AstrieNativ.wallpaperEintrag), null = nichts; Bilder pro Sekunde
 *   WallpaperFenster.werte(neu)        Regler geändert
 *   WallpaperFenster.ton(werte), .lied(lied), .cover(url), .finger(art, x, y)   Musik und Finger aus der App
 *   WallpaperFenster.stand()           'laedt' | 'da' | 'kaputt' und so oft kam es in der Sekunde zum Zeichnen */
(() => {
    let eintrag = null, datenbank = null;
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
    window.WallpaperFenster = {
        zeigen(neu, bilder = 30) {
            const W = window.WebWallpaper;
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
