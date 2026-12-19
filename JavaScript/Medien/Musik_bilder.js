/* AstrieOS – Arbeiter für kleine und weichgezeichnete Cover (Musik_extras.js). Läuft neben der Oberfläche, damit das Scrollen nicht stockt.
 * Dieselbe Datei wird auch normal geladen: Browser ohne OffscreenCanvas rechnen dann im Hauptprogramm. */
(() => {
    const flaeche = (b, h) => { if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(b, h); const c = document.createElement('canvas'); c.width = b; c.height = h; return c; };
    const alsBlob = c => (c.convertToBlob ? c.convertToBlob({ type: 'image/webp', quality: 0.85 }) : new Promise(ok => c.toBlob(ok, 'image/webp', 0.85)));
    const malen = (quelle, b, h) => { const c = flaeche(b, h), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(quelle, 0, 0, b, h); return c; };

    async function rechnen(datei, art) {
        const bitmap = await createImageBitmap(datei);
        try {
            const f = Math.min(1, 520 / bitmap.width), b = Math.max(1, Math.round(bitmap.width * f)), h = Math.max(1, Math.round(bitmap.height * f));
            if (art !== 'weich') return await alsBlob(malen(bitmap, b, h));
            // Auf wenige Punkte verkleinern und wieder aufziehen: sieht aus wie ein starker Weichzeichner, kostet beim Anzeigen aber nichts.
            let bild = bitmap;
            for (const n of [64, 14, 40, 120]) bild = malen(bild, n, Math.max(4, Math.round(n * h / b)));
            return await alsBlob(malen(bild, 360, Math.max(4, Math.round(360 * h / b))));
        } finally { bitmap.close(); }
    }

    if (typeof window === 'undefined') self.onmessage = async e => {
        const { nr, datei, art } = e.data;
        let blob = null;
        try { blob = await rechnen(datei, art); } catch { /* kaputtes Bild: dann keins */ }
        self.postMessage({ nr, blob });
    };
    else window.MusikBilder = { rechnen };
})();
