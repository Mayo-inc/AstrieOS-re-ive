/* Das Wallpaper-Fenster der Android-App (nativ-wallpaper.html): statt ganz AstrieOS nur Web_wallpaper.js mit einem Speicher,
 * der liest, aber nichts schreibt (außer verkleinerten Texturen). Einträge und Regler gehören dem AstrieOS im anderen Fenster; schrieben beide, ginge etwas verloren.
 *
 *   WallpaperFenster.zeigen(eintrag, bilder)   Eintrag aus der Galerie (AstrieNativ.wallpaperEintrag), null = nichts; Bilder pro Sekunde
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
    window.WallpaperFenster = {
        zeigen(neu, bilder = 30) {
            const W = window.WebWallpaper;
            window.RenderKern = { fpsLimit: bilder };
            W.texturHoechstens = 4096;
            if (eintrag && W.schau) W.schauen('');
            eintrag = neu?.web ? neu : null;
            if (eintrag) W.schauen(eintrag.id);
        },
        stand() {
            const W = window.WebWallpaper, l = W?.lauf;
            return JSON.stringify({ id: eintrag?.id || '', stand: l?.fertig ? 'da' : l ? 'laedt' : 'kaputt', bilder: Math.round(l?.geschafft || 0), stufe: l?.stufe ?? -1 });
        }
    };
})();
