/* AstrieOS – Astrie Wallpaper: Bibliotheken aus dem Internet beim Import mitnehmen.
 *
 *   WallpaperNetz.suchen(dateien)            → { adressen: [url], hosts: [name] }, lädt noch nichts
 *   WallpaperNetz.holen(dateien, adressen)   → { dateien: [{ pfad, blob }], netz: { adresse: pfad }, fehlt: [host] }
 *
 * Web-Wallpaper laufen ohne Internet. Viele laden aber jQuery, Three.js oder eine Schrift von einem bekannten Verteiler (CDN).
 * Diese Dateien holt AstrieOS EINMAL beim Import und legt sie zum Wallpaper. Danach kommen sie aus dem eigenen Speicher:
 * Das Wallpaper selbst bleibt ohne Netz, läuft auch offline, und der Verteiler erfährt nicht, wann es benutzt wird.
 * Nur die Verteiler aus HOSTS, nur https, ohne Cookies und ohne Referrer. */
(() => {
    const HOSTS = new Set(['cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'unpkg.com', 'ajax.googleapis.com', 'code.jquery.com', 'fonts.googleapis.com', 'fonts.gstatic.com',
        'esm.sh', 'cdn.skypack.dev', 'threejs.org', 'pixijs.download', 'code.createjs.com', 'maxcdn.bootstrapcdn.com', 'stackpath.bootstrapcdn.com', 'netdna.bootstrapcdn.com', 'use.fontawesome.com', 'cdn.bootcdn.net', 'lib.baomitu.com', 'cubism.live2d.com']);
    const MAX_DATEIEN = 80, MAX_DATEI = 20 * 1024 ** 2, MAX_GESAMT = 80 * 1024 ** 2, MAX_TEXT = 5 * 1024 ** 2, WARTEN_MS = 15000, GLEICHZEITIG = 6;
    const TYPEN = [[/javascript|ecmascript/, 'js'], [/text\/css/, 'css'], [/json/, 'json'], [/wasm/, 'wasm'], [/woff2/, 'woff2'], [/woff/, 'woff'], [/font\/ttf|truetype/, 'ttf'], [/image\/png/, 'png'], [/image\/jpeg/, 'jpg'], [/image\/svg/, 'svg'], [/image\/webp/, 'webp']];
    const endung = pfad => (/\.([a-z0-9]{1,5})$/i.exec(pfad) || [])[1]?.toLowerCase() || '';

    /** Adresse prüfen und vereinheitlichen. null = fremder Host oder keine Datei */
    function pruefen(roh, basis) {
        let u;
        try { u = new URL(roh, basis || 'https://wallpaper.invalid/'); } catch { return null; }
        if (u.protocol === 'http:') u.protocol = 'https:';
        if (u.protocol !== 'https:' || u.port || u.username || !HOSTS.has(u.hostname) || u.pathname === '/') return null;
        u.hash = '';
        return u.href;
    }

    /** Alle Verweise in einem Text. Relative zählen nur in Dateien, die selbst von einem Verteiler kommen. */
    function verweise(text, art, basis) {
        const aus = new Set(), dazu = (roh, b) => { const a = pruefen(roh, b); if (a) aus.add(a); };
        for (const [, u] of text.matchAll(/((?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}\/[^\s"'`)<>\\,;]*)/gi)) {
            // In Kommentaren und Texten stehen auch Links auf Webseiten. Skripte, Stile und Schriften haben eine Endung oder einen bekannten Aufbau.
            const a = pruefen(u);
            if (a && (endung(new URL(a).pathname) || /^https:\/\/(fonts\.googleapis\.com\/css|esm\.sh\/|cdn\.skypack\.dev\/|cdn\.jsdelivr\.net\/(npm|gh|combine)\/|unpkg\.com\/)/.test(a))) aus.add(a);
        }
        if (basis && art === 'css') for (const [, a, b, c] of text.matchAll(/(?:url\(|@import\s+)\s*(?:"([^"]+)"|'([^']+)'|([^)"'\s;]+))/gi)) if (!/^(data|blob):/i.test(a ?? b ?? c)) dazu(a ?? b ?? c, basis);
        if (basis && art === 'js') for (const [, r] of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{0,2}\/[^"'\n]+)["']/g)) dazu(r, basis);
        return [...aus];
    }

    async function texte(dateien) {
        const aus = [];
        for (const d of dateien) if (/\.(html?|css|m?js)$/i.test(d.pfad) && d.blob.size < MAX_TEXT) aus.push({ art: /\.css$/i.test(d.pfad) ? 'css' : /js$/i.test(d.pfad) ? 'js' : 'html', text: await d.blob.text() });
        return aus;
    }

    async function suchen(dateien) {
        const t = await texte(dateien), adressen = new Set(t.flatMap(x => verweise(x.text, x.art)));
        // Import-Maps mit ganzen Ordnern („three/addons/“): nur die Dateien, die wirklich jemand importiert
        for (const { text } of t.filter(x => x.art === 'html')) for (const [, json] of text.matchAll(/<script[^>]*importmap[^>]*>([\s\S]*?)<\/script>/gi)) {
            let imports;
            try { imports = JSON.parse(json).imports || {}; } catch { continue; }
            for (const [name, ziel] of Object.entries(imports)) {
                if (!name.endsWith('/') || !pruefen(ziel)) continue;
                adressen.delete(pruefen(ziel));
                const suche = new RegExp(`["']${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^"'\\n]+)["']`, 'g');
                for (const x of t) for (const [, rest] of x.text.matchAll(suche)) { const a = pruefen(ziel + rest); if (a) adressen.add(a); }
            }
        }
        const liste = [...adressen].slice(0, MAX_DATEIEN);
        return { adressen: liste, hosts: [...new Set(liste.map(a => new URL(a).hostname))] };
    }

    async function laden(adresse) {
        const ende = new AbortController(), uhr = setTimeout(() => ende.abort(), WARTEN_MS);
        try {
            const antwort = await fetch(adresse, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ende.signal });
            if (!antwort.ok || Number(antwort.headers.get('content-length')) > MAX_DATEI) throw new Error(String(antwort.status));
            const blob = await antwort.blob();
            if (blob.size > MAX_DATEI) throw new Error('zu groß');
            return { blob, url: pruefen(antwort.url) || adresse, typ: antwort.headers.get('content-type') || blob.type };
        } finally { clearTimeout(uhr); }
    }

    async function holen(dateien, adressen, { abgebrochen = () => false } = {}) {
        const aus = [], netz = {}, fehlt = new Set(), offen = [...adressen], gesehen = new Set(offen);
        let gesamt = 0;
        const einzeln = async adresse => {
            let d;
            try { d = await laden(adresse); } catch (fehler) { console.warn('[Wallpaper_netz]', adresse, fehler?.message); fehlt.add(new URL(adresse).hostname); return; }
            if ((gesamt += d.blob.size) > MAX_GESAMT) { fehlt.add(new URL(adresse).hostname); return; }
            const u = new URL(d.url), vonTyp = TYPEN.find(([re]) => re.test(d.typ))?.[1];
            const eigene = endung(u.pathname), art = /^(m?js|css|json|wasm|woff2?|ttf|otf|eot|png|jpe?g|svg|webp|gif|mp3|ogg|mp4|webm|glb|gltf|hdr|bin|moc3?)$/.test(eigene) ? eigene : vonTyp || 'bin';
            const pfad = `_netz/${u.hostname}/${String(aus.length)}-${(u.pathname.split('/').pop() || 'datei').replace(/[^\w.-]/g, '_').slice(0, 60).replace(/\.[a-z0-9]{1,5}$/i, '')}.${art}`;
            aus.push({ pfad, blob: new Blob([d.blob]) });
            netz[d.url] = netz[adresse] = pfad;
            if (!/^(m?js|css)$/.test(art) || d.blob.size > MAX_TEXT) return;
            let weitere = verweise(await d.blob.text(), art === 'css' ? 'css' : 'js', d.url);
            // Eine fertige Bibliothek nennt in Texten oft andere Seiten. Aus Skripten darum nur echte Importe (relativ) und Adressen desselben Verteilers.
            if (art !== 'css') weitere = weitere.filter(a => new URL(a).hostname === u.hostname && /\.(m?js|wasm)$|\/(npm|v\d+)\//.test(new URL(a).pathname));
            // Google Fonts teilt jede Schrift in viele Teile auf, die lateinischen stehen am Ende
            if (u.hostname === 'fonts.googleapis.com') weitere.reverse();
            for (const a of weitere) if (!gesehen.has(a) && gesehen.size < MAX_DATEIEN) { gesehen.add(a); offen.push(a); }
        };
        while (offen.length && !abgebrochen()) await Promise.all(offen.splice(0, GLEICHZEITIG).map(einzeln));
        return { dateien: aus, netz, fehlt: [...fehlt] };
    }

    window.WallpaperNetz = { suchen, holen, HOSTS };
})();
