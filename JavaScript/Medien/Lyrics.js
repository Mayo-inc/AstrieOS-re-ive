/* AstrieOS – Lyrics: Liedtexte im Takt, als Untertitel (Untertitel_system.js), im Lyrics-Fenster (Lyrics_fenster.js) und für Wallpaper.
 *
 *   Lyrics.an / Lyrics.setzen(true)     Hauptschalter, anfangs aus: Titel, Künstler und Länge gehen dafür an LRCLIB (lrclib.net)
 *   Lyrics.stand                        { art, lied, zeilen: [{ zeit, text }], text, von, versatz, i, auswahl, hinweis }
 *                                       art: aus | leer (kein Lied) | sucht | zeilen | text (ohne Zeiten) | instrumental | keine | fehler
 *   Lyrics.waehlen(kandidat) · eigene(text) · verschieben(sekunden) · neuSuchen() · springen(i)
 *   Ereignis „astrie-lyrics“            detail.zeile: nur die Zeile ist neu, sonst hat sich mehr geändert
 *
 * Woher kommt der Text? 1. schon gespeichert  2. .lrc neben dem Lied  3. in der Datei selbst (ID3, FLAC, M4A)  4. LRCLIB.
 * Zeiten gelten nur, wenn die Länge zum Lied passt. Sonst wäre jede Zeile falsch, dann gibt es nur den Text zum Lesen.
 * Texte sind fremde Eingabe: nur textContent. Sie liegen in einer eigenen Datenbank und gehen weder in Sicherungen noch in Setups. */
(() => {
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const ns = () => window.Nutzerspeicher;
    const DIENST = 'https://lrclib.net/api/';
    const KEIN_NAME = /^(lokale datei|lokales video|unbekannt|unknown( artist)?|various artists|)$/i;
    const SUCHE = 2;                             // hochzählen, wenn die Suche besser wird: Dann gilt ein altes „nichts gefunden“ nicht mehr
    const NICHTS_GILT = 7 * 86400000;            // „kein Text gefunden“ nach einer Woche nochmal versuchen
    const PASST = 4, UNGEFAEHR = 8;              // Sekunden Unterschied in der Länge

    // ================================================================== Angaben aus der Datei

    const utf8 = new TextDecoder(), latin = new TextDecoder('windows-1252');
    function id3Text(b, art) {
        if (art === 1 || art === 2) {
            const be = art === 2 && !(b[0] === 0xFF && b[1] === 0xFE) || b[0] === 0xFE && b[1] === 0xFF;
            return new TextDecoder(be ? 'utf-16be' : 'utf-16le').decode(b).replace(/^\uFEFF/, '');
        }
        return (art === 3 ? utf8 : latin).decode(b);
    }
    /** Ende eines Textes: ein Nullbyte, bei UTF-16 zwei an gerader Stelle → [Ende, Anfang des Nächsten] */
    function id3Ende(b, ab, art) {
        if (art === 1 || art === 2) { for (let i = ab; i + 1 < b.length; i += 2) if (!b[i] && !b[i + 1]) return [i, i + 2]; return [b.length, b.length]; }
        const i = b.indexOf(0, ab);
        return i < 0 ? [b.length, b.length] : [i, i + 1];
    }
    const bildBlob = (daten, typ) => daten?.length > 100 ? new Blob([daten.slice()], { type: /^image\/(png|jpe?g|webp|gif)$/i.test(typ) ? typ : daten[0] === 0x89 ? 'image/png' : 'image/jpeg' }) : null;
    /** Bildblock aus FLAC. Ogg und Opus tragen denselben Block als Base64. */
    function bildBlock(b) {
        if (b.length < 40) return null;
        const v = new DataView(b.buffer, b.byteOffset, b.length), typ = v.getUint32(4), o = 8 + typ + 4 + v.getUint32(8 + typ) + 16;
        return o + 4 <= b.length ? bildBlob(b.subarray(o + 4, o + 4 + v.getUint32(o)), latin.decode(b.subarray(8, 8 + typ))) : null;
    }
    const vonBase64 = t => Uint8Array.from(atob(t.replace(/\s+/g, '')), z => z.charCodeAt(0));
    async function id3(blob, kopf, mitBild) {
        const version = kopf[3], syncsafe = (b, o) => (b[o] & 127) << 21 | (b[o + 1] & 127) << 14 | (b[o + 2] & 127) << 7 | b[o + 3] & 127;
        // „Unsynchronisiert“: Ältere Programme schieben hinter jedes FF eine 00, die hier wieder weg muss.
        const ohneNullen = x => { const y = new Uint8Array(x.length); let n = 0; for (let i = 0; i < x.length; i++) { y[n++] = x[i]; if (x[i] === 0xFF && x[i + 1] === 0) i++; } return y.slice(0, n); };
        let b = new Uint8Array(await blob.slice(10, 10 + Math.min(syncsafe(kopf, 6), 24e6)).arrayBuffer());
        const aus = {};
        if (version < 3 || b.length < 12) return aus;
        if (version === 3 && kopf[5] & 0x80) b = ohneNullen(b);
        const v = new DataView(b.buffer);
        for (let o = kopf[5] & 0x40 ? version >= 4 ? syncsafe(b, 0) : v.getUint32(0) + 4 : 0; o + 10 < b.length;) {
            const name = latin.decode(b.subarray(o, o + 4));
            if (!/^[A-Z0-9]{4}$/.test(name)) break;
            const n = version >= 4 ? syncsafe(b, o + 4) : v.getUint32(o + 4), marken = version >= 4 ? b[o + 9] : 0;
            let f = b.subarray(o + 10, o + 10 + n);
            if (n < 1 || f.length < n) break;
            if (marken & 1) f = f.subarray(4);
            if (marken & 2) f = ohneNullen(f);
            o += 10 + n;
            const text = () => id3Text(f.subarray(1), f[0]).split('\0')[0].trim();
            if (name === 'TIT2') aus.titel = text();
            else if (name === 'TPE1') aus.kuenstler = text();
            else if (name === 'TALB') aus.album = text();
            else if (name === 'APIC' && mitBild && (!aus.bild || f[1 + f.indexOf(0, 1)] === 3)) { const typ = f.indexOf(0, 1), ab = typ < 1 ? f.length : id3Ende(f, typ + 2, f[0])[1]; aus.bild = bildBlob(f.subarray(ab), latin.decode(f.subarray(1, typ))) || aus.bild; }
            else if (name === 'USLT' && !aus.text) aus.text = id3Text(f.subarray(id3Ende(f, 4, f[0])[1]), f[0]).replace(/\0+$/, '');
            else if (name === 'TXXX' && !aus.text) { const [ende, ab] = id3Ende(f, 1, f[0]); if (/lyrics/i.test(id3Text(f.subarray(1, ende), f[0]))) aus.text = id3Text(f.subarray(ab), f[0]).replace(/\0+$/, ''); }
            else if (name === 'SYLT' && f[4] === 2 && f[5] === 1) {
                const zeilen = [], fv = new DataView(f.buffer, f.byteOffset, f.length);
                for (let p = id3Ende(f, 6, f[0])[1]; p < f.length;) {
                    const [ende, weiter] = id3Ende(f, p, f[0]);
                    if (weiter + 4 > f.length) break;
                    zeilen.push([fv.getUint32(weiter) / 1000, id3Text(f.subarray(p, ende), f[0])]);
                    p = weiter + 4;
                }
                // Manche speichern Wort für Wort: Eine neue Zeile beginnt mit einem Umbruch.
                const wortweise = zeilen.some(z => /^[\r\n]/.test(z[1]));
                const ganz = [];
                for (const [zeit, t] of zeilen) if (!wortweise || !ganz.length || /^[\r\n]/.test(t)) ganz.push({ zeit, text: t.trim() }); else ganz.at(-1).text += t;
                aus.zeilen = ganz.map(z => ({ zeit: z.zeit, text: z.text.replace(/\s+/g, ' ').trim() }));
            }
        }
        return aus;
    }
    /** Kommentare in FLAC und Ogg: NAME=Wert */
    function vorbis(b, o, mitBild) {
        const v = new DataView(b.buffer, b.byteOffset, b.length), aus = {};
        o += 4 + v.getUint32(o, true);
        for (let i = v.getUint32(o, true), k = (o += 4, 0); k < Math.min(i, 400) && o + 4 < b.length; k++) {
            const n = v.getUint32(o, true);
            const anfang = latin.decode(b.subarray(o + 4, o + 30)).toUpperCase();
            if (/^(METADATA_BLOCK_PICTURE|COVERART)=/.test(anfang)) {
                if (mitBild && !aus.bild) try { const roh = vonBase64(latin.decode(b.subarray(o + 4 + anfang.indexOf('=') + 1, o + 4 + n))); aus.bild = anfang[0] === 'M' ? bildBlock(roh) : bildBlob(roh, ''); } catch { /* kaputtes Bild: dann keins */ }
                o += 4 + n;
                continue;
            }
            const [, name, wert] = utf8.decode(b.subarray(o + 4, o + 4 + Math.min(n, 400000))).match(/^([^=]{1,40})=([\s\S]*)$/) || [];
            o += 4 + n;
            const ziel = { TITLE: 'titel', ARTIST: 'kuenstler', ALBUM: 'album', LYRICS: 'text', UNSYNCEDLYRICS: 'text', SYNCEDLYRICS: 'text' }[name?.toUpperCase()];
            if (ziel && !aus[ziel]) aus[ziel] = wert.trim();
        }
        return aus;
    }
    async function flac(blob, mitBild) {
        let aus = {}, bild = null;
        for (let o = 4, i = 0; i < 60 && o + 4 < blob.size; i++) {
            const k = new Uint8Array(await blob.slice(o, o + 4).arrayBuffer()), n = k[1] << 16 | k[2] << 8 | k[3];
            const teil = async () => new Uint8Array(await blob.slice(o + 4, o + 4 + n).arrayBuffer());
            if ((k[0] & 127) === 4) { aus = vorbis(await teil(), 0, mitBild); if (!mitBild) return aus; }
            if ((k[0] & 127) === 6 && mitBild && !bild) bild = bildBlock(await teil());
            if (k[0] & 128) break;
            o += 4 + n;
        }
        return bild ? { ...aus, bild } : aus;
    }
    /** Ogg und Opus: Die Angaben sind das zweite Paket. Mit Cover geht es über viele Seiten, deren Köpfe mitten in den Daten stehen. */
    async function ogg(blob, mitBild) {
        let b = new Uint8Array(await blob.slice(0, 131072).arrayBuffer()), o = 0, paket = 0, laenge = 0;
        const teile = [];
        while (paket < 2 && laenge < 24e6) {
            while (o + 65307 > b.length && b.length < blob.size) b = new Uint8Array(await blob.slice(0, Math.min(blob.size, b.length * 4)).arrayBuffer());       // so groß ist eine Seite höchstens
            if (o + 27 > b.length || latin.decode(b.subarray(o, o + 4)) !== 'OggS') break;
            const n = b[o + 26];
            let p = o + 27 + n;
            for (let i = 0; i < n && paket < 2; i++) {
                const l = b[o + 27 + i];
                if (paket === 1) { teile.push(b.subarray(p, p + l)); laenge += l; }
                p += l;
                if (l < 255) paket++;
            }
            if (paket < 2) o = p;
        }
        const alles = new Uint8Array(laenge);
        let ab = 0;
        for (const x of teile) { alles.set(x, ab); ab += x.length; }
        const kopf = latin.decode(alles.subarray(0, 8));
        return kopf === 'OpusTags' ? vorbis(alles, 8, mitBild) : kopf.startsWith('\x03vorbis') ? vorbis(alles, 7, mitBild) : {};
    }
    async function m4a(blob, mitBild) {
        let moov = null;
        for (let o = 0, i = 0; i < 40 && o + 8 < blob.size; i++) {
            const k = new DataView(await blob.slice(o, o + 16).arrayBuffer()), art = latin.decode(new Uint8Array(k.buffer, 4, 4));
            let n = k.getUint32(0);
            if (n === 1) n = Number(k.getBigUint64(8));
            if (art === 'moov') { moov = new Uint8Array(await blob.slice(o + 8, o + Math.min(n, 3e7)).arrayBuffer()); break; }
            if (n < 8) break;
            o += n;
        }
        if (!moov) return {};
        const kinder = function* (b) { const v = new DataView(b.buffer, b.byteOffset, b.length); for (let o = 0; o + 8 <= b.length;) { const n = v.getUint32(o); if (n < 8) return; yield [latin.decode(b.subarray(o + 4, o + 8)), b.subarray(o + 8, o + n)]; o += n; } };
        const in_ = (b, name) => { for (const [n, x] of kinder(b || new Uint8Array())) if (n === name) return x; return null; };
        const meta = in_(in_(moov, 'udta'), 'meta'), liste = meta && in_(meta.subarray(4), 'ilst'), aus = {};
        for (const [name, x] of kinder(liste || new Uint8Array())) {
            if (name === 'covr') { const d = mitBild && in_(x, 'data'); if (d) aus.bild = bildBlob(d.subarray(8), d[3] === 14 ? 'image/png' : 'image/jpeg'); continue; }
            const ziel = { '©nam': 'titel', '©ART': 'kuenstler', '©alb': 'album', '©lyr': 'text' }[name], d = ziel && in_(x, 'data');
            if (d) aus[ziel] = utf8.decode(d.subarray(8)).trim();
        }
        return aus;
    }
    /** → { titel, kuenstler, album, text, zeilen, bild }. Das Cover nur, wenn es jemand braucht: { mitBild: true } */
    async function dateiAngaben(blob, { mitBild = false } = {}) {
        if (!(blob instanceof Blob) || blob.size < 64) return {};
        try {
            const k = new Uint8Array(await blob.slice(0, 12).arrayBuffer()), t = latin.decode(k);
            if (t.startsWith('ID3')) return await id3(blob, k, mitBild);
            if (t.startsWith('fLaC')) return await flac(blob, mitBild);
            if (t.startsWith('OggS')) return await ogg(blob, mitBild);
            if (t.slice(4, 8) === 'ftyp') return await m4a(blob, mitBild);
        } catch (fehler) { console.warn('[Lyrics] Angaben in der Datei:', fehler); }
        return {};
    }

    // ================================================================== Text lesen

    /** „<00:12.30>Wort <00:12.80>Wort“ → [[zeit, Stelle im Text], …] für die Effekte, oder null */
    function wortZeiten(roh, versatz) {
        const teile = roh.replace(/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g, '').split(/<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/), aus = [];
        if (teile.length < 9) return null;         // weniger als zwei Zeiten
        let text = teile[0].replace(/\s+/g, ' ').trimStart();
        for (let i = 1; i < teile.length; i += 4) {
            const zeit = Math.max(0, Number(teile[i]) * 60 + Number(teile[i + 1]) + (teile[i + 2] ? Number(`0.${teile[i + 2]}`) : 0) - versatz);
            if (aus.length && zeit < aus.at(-1)[0]) return null;
            aus.push([zeit, text.length]);
            text = (text + teile[i + 3]).replace(/\s+/g, ' ').trimStart();
        }
        return aus;
    }

    /** LRC → [{ zeit, text, worte? }], nach Zeit. Leere Zeilen bleiben: Sie sagen, dass gerade niemand singt. */
    function lrcLesen(text) {
        const zeilen = [];
        let versatz = 0;
        for (const roh of String(text || '').slice(0, 400000).split(/\r?\n/)) {
            const o = roh.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/i);
            if (o) { versatz = Number(o[1]) / 1000; continue; }
            const marken = [...roh.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
            if (!marken.length) continue;
            const inhalt = roh.replace(/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g, '').replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);
            const worte = marken.length === 1 && inhalt ? wortZeiten(roh, versatz) : null;
            for (const [, min, sek, rest] of marken) zeilen.push({ zeit: Math.max(0, Number(min) * 60 + Number(sek) + (rest ? Number(`0.${rest}`) : 0) - versatz), text: inhalt, ...(worte ? { worte } : {}) });
        }
        zeilen.sort((a, b) => a.zeit - b.zeit);
        // Gleiche Zeit: zweite Stimme oder Übersetzung, gehört zusammen
        const aus = [];
        for (const z of zeilen.slice(0, 3000)) { const a = aus.at(-1); if (a && z.zeit - a.zeit < 0.05) { if (z.text && z.text !== a.text) { delete a.worte; a.text = a.text ? `${a.text} / ${z.text}` : z.text; } } else aus.push(z); }
        return aus.some(z => z.text) ? aus : [];
    }

    const schlicht = s => String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[([{（【][^)\]}）】]*[)\]}）】]/g, ' ').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    /** „(Official Video)“, „[Lyrics]“, „feat. …“ gehören nicht zum Titel. „(Live)“ und „(Remix)“ schon, das ist ein anderes Lied. */
    const titelSauber = t => String(t || '').replace(/\s*[([][^)\]]*(official|video|audio|lyric|visuali[sz]er|explicit|clean|\bhd\b|\bhq\b|4k|\bm\/?v\b|tv[ -]?size|cut ver|short ver|game ver|remaster)[^)\]]*[)\]]/gi, '')
        .replace(/\s*[([]\s*(?:mit|with|avec|con|com|z|met|ile|при участии|prod\.?(?: by)?)\s[^)\]]*[)\]]/gi, '')          // YouTube Music übersetzt „feat.“: „(mit Hatsune Miku)“
        .replace(/\s*[([]?\s*\b(feat|ft)\.?\s[^)\]]*[)\]]?/gi, '').replace(/\s+-\s+(\d{4}\s+)?remaster(ed)?.*$/i, '').replace(/\s+/g, ' ').trim();
    const ersterKuenstler = k => String(k || '').replace(/ - topic$/i, '').replace(/vevo$/i, '').split(/\s*(?:,|;|\/|&|\bfeat\.?\s|\bft\.?\s|\bx\s(?=[A-Z])|×)\s*/i)[0].trim();

    /** Dateiname → Titel und Künstler: „03 - Künstler - Titel.mp3“ */
    function ausNamen(name) {
        const t = String(name || '').replace(/\.(mp3|ogg|oga|ogx|wav|m4a|m4b|aac|flac|opus|weba|mp4|webm|mkv|mov)$/i, '').replace(/_/g, ' ').replace(/^\s*\d{1,3}\s*[.)-]\s+/, '').trim(), p = t.split(/\s+[-–—]\s+/);
        return p.length > 1 ? { kuenstler: p[0], titel: p.slice(1).join(' - ') } : { titel: t };
    }

    async function angaben(quelle) {
        const aus = { titel: quelle.titel, kuenstler: KEIN_NAME.test(String(quelle.kuenstler || '').trim()) ? '' : quelle.kuenstler, album: '', dauer: quelle.media.duration || 0 };
        const datei = quelle.beatmap ? {} : await dateiAngaben(quelle.blob);
        if (!quelle.beatmap) {
            const name = ausNamen(quelle.titel);
            if (datei.titel) { aus.titel = datei.titel; aus.kuenstler = datei.kuenstler || aus.kuenstler || name.kuenstler || ''; }
            else if (!aus.kuenstler) { aus.titel = name.titel; aus.kuenstler = datei.kuenstler || name.kuenstler || ''; }
            aus.album = datei.album || '';
        }
        // Zweiter und dritter Versuch, falls es so nichts gibt. YouTube Music schreibt „A und B“, je nach Sprache. Nicht gleich trennen: „Simon and Garfunkel“ ist einer.
        const sonst = [], erster = ersterKuenstler(aus.kuenstler), allein = erster.split(/\s+(?:und|and|et|y|e|i|en|ve|и|with|mit)\s+|\s*[、と]\s*/i)[0].trim();
        if (allein && allein !== erster) sonst.push({ ...aus, kuenstler: allein });
        // Videotitel im Browser: „Künstler - Titel“, und als Künstler steht oft nur der Kanal da.
        const geteilt = quelle.browser ? ausNamen(titelSauber(quelle.titel)) : null;
        if (geteilt?.kuenstler) sonst.push({ ...aus, ...geteilt });
        return { ...aus, datei, sonst };
    }

    // ================================================================== LRCLIB

    async function fragen(pfad, werte) {
        const url = `${DIENST}${pfad}?${new URLSearchParams(werte)}`;
        const a = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout?.(15000) });
        if (a.status === 404) return null;
        if (!a.ok) throw new Error(`LRCLIB ${a.status}`);
        return a.json();
    }
    const alsKandidat = x => x && typeof x === 'object' && (x.trackName || x.name) ? {
        id: Number(x.id) || 0, titel: String(x.trackName || x.name).slice(0, 200), kuenstler: String(x.artistName || '').slice(0, 200), album: String(x.albumName || '').slice(0, 200),
        dauer: Number(x.duration) || 0, instrumental: x.instrumental === true, lrc: String(x.syncedLyrics || '').slice(0, 200000), text: String(x.plainLyrics || '').slice(0, 200000)
    } : null;

    function bewerten(k, a) {
        const t = schlicht(a.titel), u = schlicht(k.titel), wer = schlicht(ersterKuenstler(a.kuenstler)), wen = schlicht(k.kuenstler), d = a.dauer && k.dauer ? Math.abs(a.dauer - k.dauer) : null;
        const gleich = t === u, titel = gleich || t.length > 3 && u.length > 3 && (t.includes(u) || u.includes(t)), name = wer && wen && (wen.includes(wer) || wer.includes(wen));
        // Ohne Künstler nur nehmen, wenn Titel und Länge genau stimmen: Titel wie „Home“ gibt es hundertfach.
        const sicher = titel && (name || !wer && gleich && d !== null && d <= 2);
        // Manche Einträge nennen eine falsche Länge: Endet der Text erst lange nach dem Lied, gehört er zu einer anderen Fassung.
        const letzte = Math.max(0, ...lrcLesen(k.lrc).filter(z => z.text).map(z => z.zeit));
        const zeiten = Boolean(k.lrc) && (d === null || d <= UNGEFAEHR) && !(a.dauer && letzte > a.dauer + PASST);
        return { ...k, d, zeiten, sicher, punkte: (zeiten ? d !== null && d <= PASST ? 12 : 7 : k.text ? 3 : k.instrumental ? 2 : 0) + (gleich ? 2 : 0) + (name ? 3 : 0) - Math.min(4, (d ?? 2) / 5) };
    }
    async function suchen(a, alle = false) {
        const titel = titelSauber(a.titel), wer = ersterKuenstler(a.kuenstler), gefunden = new Map();
        const dazu = x => { for (const k of [x].flat()) { const y = alsKandidat(k); if (y && (y.lrc || y.text || y.instrumental)) gefunden.set(y.id, bewerten(y, { ...a, titel })); } };
        const gut = () => [...gefunden.values()].some(k => k.sicher && k.zeiten && k.d !== null && k.d <= PASST);
        if (wer && a.dauer) dazu(await fragen('get', { track_name: titel, artist_name: wer, duration: Math.round(a.dauer) }));
        if (alle || !gut()) dazu(await fragen('search', { track_name: titel, ...(wer ? { artist_name: wer } : {}) }) || []);
        if (!gefunden.size && wer) dazu(await fragen('search', { q: `${titel} ${wer}` }) || []);
        return [...gefunden.values()].sort((x, y) => y.punkte - x.punkte).slice(0, 15);
    }

    // ================================================================== Speicher

    let datenbank = null;
    const db = () => datenbank ||= new Promise((ok, nein) => {
        const r = indexedDB.open('astrieos_lyrics', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('lieder', { keyPath: 'schluessel' });
        r.onsuccess = () => ok(r.result);
        r.onerror = () => { datenbank = null; nein(r.error); };
    });
    const tun = async (art, fn) => { const d = await db(); return new Promise((ok, nein) => { const r = fn(d.transaction('lieder', art).objectStore('lieder')); r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); }); };
    const speicherLesen = s => tun('readonly', o => o.get(s)).catch(() => null);
    const speichern = x => tun('readwrite', o => o.put(x)).catch(fehler => console.warn('[Lyrics] Speichern:', fehler));

    // ================================================================== Was läuft gerade?

    /** Spielt der Mediaplayer, zählt er. Sonst ein Fenster aus „Dateien“, dann andere Programme am PC (Musik_helfer.js), sonst der angehaltene Mediaplayer. */
    function quelleJetzt() {
        const mp = window.Mediaplayer, lied = mp?.tracks?.[mp.currentIndex];
        const haupt = mp?.audio?.src && lied ? { id: `mp:${lied.id}`, media: mp.audio, titel: lied.title, kuenstler: lied.artist, blob: lied.blob, dateien: lied.files || [], beatmap: lied.type === 'osu' } : null;
        if (haupt && !mp.audio.paused) return haupt;
        const f = [...(window.FensterPlayer?.players || [])].reverse().find(p => p.media && !p.closed && !p.media.paused);
        if (!f) {
            const fern = window.MusikHelfer?.lied();
            return fern && (!fern.media.paused || !haupt || quelle?.id === fern.id) ? { ...fern, dateien: [] } : haupt;
        }
        const map = f.osu?.maps?.[f.osu.index], b = map?.beatmap;
        return { id: `f:${f.entry?.name}:${f.entry?.blob?.size}:${f.osu?.index ?? ''}`, media: f.media, titel: b?.title || f.entry?.name || '', kuenstler: b?.artist || '', blob: map?.audio?.blob || f.entry?.blob, dateien: [], beatmap: Boolean(b) };
    }

    // ================================================================== Ablauf

    const leer = art => ({ art, lied: null, zeilen: [], text: '', von: '', versatz: 0, i: -1, auswahl: [], hinweis: '' });
    const ORTE = ['unten', 'mitte', 'oben'], SCHRIFTEN = ['normal', 'rund', 'serifen', 'maschine'], KAESTEN = ['ohne', 'dunkel', 'glas'], BEWEGUNGEN = ['hoch', 'blende', 'ohne'];
    const wahl = (x, liste) => liste.includes(x) ? x : liste[0];
    /** Die Musik-App zeigt den Text selbst, im Vollbild und wenn man gerade in ihrem Fenster ist. Am Handy füllt das Lyrics-Fenster den Bildschirm: Dort steht der Text schon, und die Zeile läge über den Knöpfen. */
    const handyFenster = () => Boolean(document.querySelector('.Mu-voll')) || window.WindowManager?._activeId === 'musik' && Boolean(document.querySelector('.Mu [data-mu="text"]')?.checkVisibility?.()) || document.documentElement.classList.contains('touch') && Boolean(document.querySelector('.Ly')?.checkVisibility?.() || document.querySelector('.Mh.Open, .Mu.touch')?.checkVisibility?.());
    let lauf = 0, uhr = 0, quelle = null, zuschauer = 0, inArbeit = null;

    const Lyrics = {
        stand: leer('aus'),
        lrcLesen, dateiAngaben, ausNamen,

        get an() { return ns()?.getSetting?.('lyrics', false) === true; },
        setzen(an) {
            ns()?.setSetting?.('lyrics', Boolean(an));
            quelle = null;
            lauf++;
            this.stand = leer(an ? 'leer' : 'aus');
            this._melden();
            window.WebWallpaper?.liveAuffrischen?.();
            this.takt();
            window.MusikHelfer?.jetztFragen();
        },
        /** Als Untertitel zeigen? Größe: k, m, g. naechste: kommende Zeile blass darunter. farbe: leer (weiß), akzent oder #rrggbb */
        get stil() { const s = ns()?.getSetting?.('lyricsStil', null) || {}; return { untertitel: s.untertitel !== false, naechste: s.naechste !== false, groesse: ['k', 'm', 'g'].includes(s.groesse) ? s.groesse : 'm',
            ort: wahl(s.ort, ORTE), schrift: wahl(s.schrift, SCHRIFTEN), kasten: wahl(s.kasten, KAESTEN), bewegung: wahl(s.bewegung, BEWEGUNGEN), farbe: s.farbe === 'akzent' || /^#[0-9a-f]{6}$/i.test(s.farbe) ? s.farbe : '',
            effekt: window.LyricsEffekte?.saeubern(s.effekt) || null }; },
        stilSetzen(neu) { ns()?.setSetting?.('lyricsStil', { ...this.stil, ...neu }); this._zeigen(); this._melden(); },

        /** Das Fenster ist offen: Dann läuft die Uhr auch, wenn gerade nichts spielt. → zum Abmelden */
        zuschauen() { zuschauer++; this.takt(); return () => { zuschauer--; }; },
        /** Name des anderen Programms, aus dem das Lied kommt, sonst leer */
        get programm() { return quelle?.programm || ''; },
        /** Verschiebung insgesamt: für dieses Lied und für das Programm, aus dem es kommt (Musik_helfer.js) */
        get _versatz() { return this.stand.versatz + (quelle?.versatz || 0); },
        zeitJetzt() { return quelle ? quelle.media.currentTime + this._versatz : 0; },

        _melden(zeile = false) { window.dispatchEvent(new CustomEvent('astrie-lyrics', { detail: { zeile } })); },

        takt() {
            window.clearTimeout(uhr);
            if (!this.an) { window.Untertitel?.lyrics?.(null); if (zuschauer) uhr = window.setTimeout(() => this.takt(), 1000); return; }
            const neu = quelleJetzt();
            // Ohne Länge noch nicht suchen: Sie entscheidet, welche Fassung passt.
            if (neu?.id !== quelle?.id) {
                if (!neu || neu.media.readyState >= 1 || !Number.isNaN(neu.media.duration)) { quelle = neu; lauf++; this._laden(); }
            } else if (neu) { quelle.media = neu.media; quelle.versatz = neu.versatz; }         // beim Crossfade wechselt das Element
            let bis = 600;
            const s = this.stand, spielt = quelle && !quelle.media.paused;
            if (s.art === 'zeilen' && quelle) {
                const jetzt = this.zeitJetzt();
                let i = s.i;
                if (i >= s.zeilen.length || i >= 0 && s.zeilen[i].zeit > jetzt + 0.35) i = -1;      // Zittert die Uhr nur, bleibt die Zeile stehen
                while (i + 1 < s.zeilen.length && s.zeilen[i + 1].zeit <= jetzt + 0.02) i++;
                if (i !== s.i) { s.i = i; this._melden(true); }
                this._zeigen();
                const danach = s.zeilen[i + 1];
                const frueher = danach ? danach.zeit - this._vorlauf(i + 1) : 0;
                if (spielt && danach) bis = Math.min(bis, Math.max(15, ((frueher > jetzt ? frueher : danach.zeit) - jetzt) / (quelle.media.playbackRate || 1) * 1000));
            } else this._ohneZeilen();
            uhr = window.setTimeout(() => this.takt(), bis);
        },

        /** Kein Text im Takt: einmal kurz sagen, sonst sieht es nach einem Fehler aus. */
        _ohneZeilen() {
            const s = this.stand, text = { text: T('Zu diesem Lied gibt es nur Text ohne Zeiten'), keine: T('Kein Text zu diesem Lied gefunden'), instrumental: T('Ohne Gesang') }[s.art];
            if (!text || !quelle || quelle.media.paused || !this.stil.untertitel || handyFenster()) { window.Untertitel?.lyrics?.(null); return; }
            s.gesagtAb ??= performance.now();
            window.Untertitel?.lyrics?.(performance.now() - s.gesagtAb < 3500 ? { text: '', danach: `♪ ${text}`, stil: this.stil } : null);
        },

        /** Mit Effekten kommt eine Zeile etwas früher, denn das Hereinkommen braucht Zeit (Lyrics_effekte.js). */
        _vorlauf(i) {
            const z = this.stand.zeilen, a = z[i];
            if (!a?.text) return 0;
            const v = window.LyricsEffekte?.vorlauf(this.stil.effekt, z[i + 1] ? z[i + 1].zeit - a.zeit : 5) || 0;
            return i > 0 ? Math.min(v, (a.zeit - z[i - 1].zeit) * 0.3) : v;      // die Zeile davor soll man noch lesen können
        },

        /** Was gerade unten stehen soll. In langen Pausen verschwindet die Zeile nach einer Weile. */
        _zeigen() {
            const s = this.stand, stil = this.stil;
            if (!this.an || handyFenster() || !stil.untertitel || s.art !== 'zeilen' || !quelle || quelle.media.paused) { window.Untertitel?.lyrics?.(null); return; }
            const jetzt = this.zeitJetzt(), bereit = s.zeilen[s.i + 1];
            let i = s.i;
            // Schon angefangen und die Uhr zittert zurück? Dann nicht wieder zur alten Zeile.
            if (bereit && bereit.zeit - jetzt <= this._vorlauf(i + 1) + (s.gezeigt === i + 1 ? 0.35 : 0.02)) i++;
            s.gezeigt = i;
            const zeile = s.zeilen[i], danach = s.zeilen[i + 1];
            let text = zeile?.text || '';
            if (text && danach && danach.zeit - zeile.zeit > 12 && jetzt - zeile.zeit > 5 + text.length * 0.08) text = '';
            if (text && !danach && jetzt - zeile.zeit > 8) text = '';
            const bald = danach && danach.zeit - jetzt < (text ? 12 : 3) ? danach.text : '';
            window.Untertitel?.lyrics?.(text || bald ? { text, danach: stil.naechste ? bald : '', stil, von: zeile?.zeit ?? 0, dauer: danach && zeile ? danach.zeit - zeile.zeit : 5, worte: zeile?.worte, zeit: () => this.zeitJetzt() } : null);
        },

        async _laden({ neu = false } = {}) {
            const nr = lauf, q = quelle;
            if (!q) { this.stand = leer('leer'); this._melden(); return; }
            this.stand = { ...leer('sucht'), lied: { titel: q.titel, kuenstler: KEIN_NAME.test(q.kuenstler || '') ? '' : q.kuenstler } };
            this._melden();
            let fertig;
            inArbeit = new Promise(ok => { fertig = ok; });
            const gilt = () => nr === lauf;
            try {
                const a = await angaben(q);
                if (!gilt()) return;
                const schluessel = `${schlicht(a.kuenstler)}|${schlicht(a.titel)}|${Math.round(a.dauer)}`;
                q.angaben = a;
                q.schluessel = schluessel;
                this.stand.lied = { titel: a.titel, kuenstler: a.kuenstler, dauer: a.dauer };
                this._melden();
                const da = await speicherLesen(schluessel);
                if (!gilt()) return;
                // LiMusic hat meist schon einen Text, genau zu dieser Aufnahme und oft mit Wortzeiten. Dann muss niemand ins Netz.
                if (neu || !da?.selbst) {
                    // Bei einem neuen Lied braucht LiMusic selbst etwa eine Sekunde: kurz warten, statt gleich LRCLIB zu fragen.
                    let gefunden = await this._vonLimusic(q, da);
                    for (let n = 0; n < 3 && !gefunden && !da && gilt() && window.MusikHelfer?.kannText?.(q); n++) { await new Promise(ok => window.setTimeout(ok, 800)); if (gilt()) gefunden = await this._vonLimusic(q, da); }
                    if (!gilt()) return;
                    this._limusicSpaeter(q, nr);
                    if (gefunden) return;
                }
                if (!neu && da && !(da.keine && (da.keine !== SUCHE || Date.now() - da.zeit > NICHTS_GILT))) { this._uebernehmen(da); return; }
                if (!neu) {
                    const lrc = q.dateien.find(f => /\.lrc$/i.test(f.name || '')), text = lrc ? await lrc.blob.text() : a.datei.text || '';
                    if (!gilt()) return;
                    const zeilen = lrc || !a.datei.zeilen?.length ? lrcLesen(text) : a.datei.zeilen;
                    if (zeilen.length || text.trim().length > 40) { this._uebernehmen({ schluessel, zeilen, text: zeilen.length ? '' : text.trim(), von: lrc ? 'lrc' : 'datei', versatz: da?.versatz || 0, zeit: Date.now() }, true); return; }
                }
                if (!a.titel) { this.stand.art = 'keine'; return; }
                let auswahl = await suchen(a), bester = auswahl.find(k => k.sicher);
                for (const b of a.sonst) {
                    if (bester || !gilt()) break;
                    const mehr = await suchen(b);
                    bester = mehr.find(k => k.sicher);
                    if (bester || mehr.length && !auswahl.length) { auswahl = mehr; q.angaben = b; }
                }
                if (!gilt()) return;
                this.stand.auswahl = auswahl;
                if (bester) this._nehmen(bester, da?.versatz || 0);
                else { this.stand.art = 'keine'; speichern({ schluessel, keine: SUCHE, zeit: Date.now() }); }
            } catch (fehler) {
                if (gilt()) { console.warn('[Lyrics]', fehler); this.stand.art = 'fehler'; }
            } finally { if (gilt()) { this._melden(); fertig(); this.takt(); } else fertig(); }
        },
        /** Text aus LiMusic übernehmen (Musik_helfer.js) → true, wenn es einen gab */
        async _vonLimusic(q, da) {
            const nr = lauf, x = await window.MusikHelfer?.liedtext?.(q);
            if (nr !== lauf || !x || !(x.zeilen.length || x.instrumental)) return false;
            this._uebernehmen({ schluessel: q.schluessel, zeilen: x.zeilen, text: '', instrumental: x.instrumental && !x.zeilen.length, von: 'limusic', quelle: x.quelle, versatz: da?.versatz || (this.stand.von === 'limusic' ? this.stand.versatz : 0), zeit: Date.now(), vorlaeufig: !x.sicher }, x.sicher);
            return true;
        },
        /** Später nochmal fragen, solange der Nutzer nichts gewählt hat: LiMusic sucht vielleicht noch, und erst nach 30 s trägt es
         *  den Titel ein. Vorher ist die Zuordnung nur vorläufig (sicher: false) und wird nicht gespeichert. */
        _limusicSpaeter(q, nr) {
            if (!window.MusikHelfer?.kannText?.(q)) return;
            for (const s of [4, 12, 36, 75]) window.setTimeout(async () => {
                if (nr !== lauf || this.stand.von === 'limusic' && !this.stand.vorlaeufig) return;
                // Vom Nutzer gewählt, seit das Lied läuft?
                if (this.stand.selbst) return;
                const da = await speicherLesen(q.schluessel);
                if (nr !== lauf || da?.selbst || !await this._vonLimusic(q, da)) return;
                this._melden();
                this.takt();
            }, s * 1000);
        },
        _nehmen(k, versatz = 0) {
            const zeilen = k.zeiten || k.selbst ? lrcLesen(k.lrc) : [];
            this._uebernehmen({
                schluessel: quelle.schluessel, zeilen, text: zeilen.length ? '' : k.text || k.lrc.replace(/\[[^\]]*\]/g, ''), instrumental: k.instrumental && !zeilen.length, von: 'lrclib', versatz, zeit: Date.now(), id: k.id, selbst: k.selbst !== undefined,
                hinweis: !zeilen.length && k.lrc ? 'laenge' : zeilen.length && k.d > PASST ? 'ungefaehr' : '', k: { titel: k.titel, kuenstler: k.kuenstler, dauer: k.dauer }
            }, true);
        },
        _uebernehmen(x, sichern = false) {
            const s = this.stand;
            Object.assign(s, { art: x.keine ? 'keine' : x.instrumental ? 'instrumental' : x.zeilen?.length ? 'zeilen' : x.text ? 'text' : 'keine', zeilen: x.zeilen || [], text: x.text || '', von: x.von || '', quelle: x.quelle || '', vorlaeufig: x.vorlaeufig === true, selbst: x.selbst === true, versatz: Number(x.versatz) || 0, hinweis: x.hinweis || '', id: x.id || 0, i: -1, gesagtAb: undefined });
            if (sichern) speichern(x);
        },

        // -------------------------------------------------- Vom Nutzer

        neuSuchen() { if (quelle && this.an) { lauf++; this._laden({ neu: true }); } },
        /** Alle Fassungen für die Auswahl holen. Der Text, der gerade läuft, bleibt. */
        async fassungen() {
            const nr = lauf;
            if (!quelle?.angaben || !this.an) return;
            const eigener = await window.MusikHelfer?.liedtext?.(quelle), l = this.stand.lied;
            const vorne = eigener?.zeilen.length ? [{ id: 'limusic', limusic: true, titel: l?.titel || '', kuenstler: l?.kuenstler || '', album: `LiMusic${eigener.quelle ? ` (${eigener.quelle})` : ''}`, dauer: 0, lrc: '-' }] : [];
            // Antwortet LRCLIB nicht, bleibt wenigstens der Text aus LiMusic zur Wahl.
            const gefunden = await suchen(quelle.angaben, true).catch(fehler => { if (vorne.length) return []; throw fehler; });
            if (nr === lauf) this.stand.auswahl = [...vorne, ...gefunden];
        },
        async waehlen(k) {
            if (!quelle?.schluessel) return;
            if (k.limusic) { if (await this._vonLimusic(quelle, null)) { this._melden(); this.takt(); } return; }
            this._nehmen({ ...k, selbst: Boolean(k.lrc) });
            this._melden();
            this.takt();
        },
        /** Eigene Datei → true, wenn etwas Lesbares darin stand */
        eigene(text) {
            if (!quelle?.schluessel) return false;
            const zeilen = lrcLesen(text), schlichterText = zeilen.length ? '' : String(text).trim().slice(0, 100000);
            if (!zeilen.length && schlichterText.length < 10) return false;
            this._uebernehmen({ schluessel: quelle.schluessel, zeilen, text: schlichterText, von: 'lrc', selbst: true, versatz: 0, zeit: Date.now() }, true);
            this._melden();
            this.takt();
            return true;
        },
        /** Alles früher (+) oder später (−). Gilt nur für dieses Lied und bleibt gemerkt. */
        async verschieben(sekunden) {
            const s = this.stand;
            if (s.art !== 'zeilen' || !quelle?.schluessel) return;
            s.versatz = Math.max(-30, Math.min(30, Math.round((sekunden === 0 ? 0 : s.versatz + sekunden) * 10) / 10));
            this._melden();
            this.takt();
            const da = await speicherLesen(quelle.schluessel);
            if (da) speichern({ ...da, versatz: s.versatz });
        },
        springen(i) { const z = this.stand.zeilen[i]; if (z && quelle) { quelle.media.currentTime = Math.max(0, z.zeit - this._versatz + 0.01); this.takt(); } },
        async vergessen() { await tun('readwrite', o => o.clear()).catch(() => {}); if (quelle && this.an) { lauf++; this._laden(); } },
        anzahl: () => tun('readonly', o => o.count()).catch(() => 0),

        // -------------------------------------------------- Für Wallpaper

        /** Ein Wallpaper fragt LRCLIB. Wir antworten mit dem, was wir zum laufenden Lied schon haben. Seine Frage geht nie ins Netz. */
        async antwort(adresse) {
            let pfad = '';
            try { const u = new URL(String(adresse)); if (u.origin === 'https://lrclib.net') pfad = u.pathname; } catch { /* keine Adresse */ }
            if (!this.an || !/^\/api\/(get|get-cached|search)$/.test(pfad)) return { status: 403, text: '{}' };
            this.takt();
            // Beim Liedwechsel kann eine Suche die vorige ablösen: auf die letzte warten, sonst hieße es fälschlich „gibt es nicht“.
            for (const ende = performance.now() + 12000; performance.now() < ende;) {
                const diese = inArbeit;
                await Promise.race([diese, new Promise(ok => setTimeout(ok, Math.max(0, ende - performance.now())))]);
                if (diese === inArbeit) break;
            }
            const s = this.stand, da = ['zeilen', 'text', 'instrumental'].includes(s.art), zeit = t => `[${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}]`;
            const satz = da ? {
                id: 1, name: s.lied.titel, trackName: s.lied.titel, artistName: s.lied.kuenstler || '', albumName: '', duration: Math.round(s.lied.dauer || 0), instrumental: s.art === 'instrumental',
                plainLyrics: s.art === 'zeilen' ? s.zeilen.map(z => z.text).join('\n') : s.text || null, syncedLyrics: s.art === 'zeilen' ? s.zeilen.map(z => `${zeit(Math.max(0, z.zeit - this._versatz))} ${z.text}`).join('\n') : null
            } : null;
            if (pfad === '/api/search') return { status: 200, text: JSON.stringify(satz ? [satz] : []) };
            return satz ? { status: 200, text: JSON.stringify(satz) } : { status: 404, text: '{"code":404,"name":"TrackNotFound","message":"Failed to find specified track"}' };
        },
        /** Kurzform für eigene Wallpaper: astrieWallpaper.on('lyrics', …) */
        fuerWallpaper() { const s = this.stand, z = s.zeilen[s.i], n = s.zeilen[s.i + 1]; return { zeile: this.an && s.art === 'zeilen' ? z?.text || '' : '', danach: this.an && s.art === 'zeilen' ? n?.text || '' : '', beginn: z?.zeit ?? null, ende: n?.zeit ?? null }; }
    };

    /** Zeile in den Einstellungen › Audio */
    const schalterBinden = () => {
        const k = document.querySelector('[data-lyrics-schalter]');
        if (k && !k.dataset.bound) { k.dataset.bound = 'true'; k.addEventListener('click', () => Lyrics.setzen(!Lyrics.an)); }
        k?.setAttribute('aria-pressed', String(Lyrics.an));
        const status = document.getElementById('Lyrics-status');
        if (status) status.textContent = T(Lyrics.an ? 'An' : 'Aus');
    };
    document.addEventListener('settings-template-ready', schalterBinden);
    window.addEventListener('astrie-lyrics', e => { if (!e.detail?.zeile) schalterBinden(); else window.WebWallpaper?.lyricsZeile?.(); });
    for (const art of ['astrie-account-changed', 'astrie-session-started']) window.addEventListener(art, schalterBinden);
    schalterBinden();

    window.Lyrics = Lyrics;
    for (const art of ['astrie-titel', 'astrie-session-started', 'focus', 'astrie-window-focused', 'astrie-window-minimized', 'astrie-window-closed']) window.addEventListener(art, () => Lyrics.takt());
    // Springen und Anhalten sofort zeigen. Das Audio-Element hängt nicht im Dokument, darum beim Player selbst anmelden, sobald es ihn gibt.
    let gehoert = null;
    window.setInterval(() => {
        const a = window.Mediaplayer?.audio;
        if (!a || a === gehoert) return;
        gehoert = a;
        for (const art of ['play', 'pause', 'seeked', 'loadedmetadata', 'ratechange']) a.addEventListener(art, () => Lyrics.takt());
    }, 1500);
    Lyrics.takt();
})();
