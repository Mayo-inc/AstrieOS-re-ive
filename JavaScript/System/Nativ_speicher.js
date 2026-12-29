/* AstrieOS – Speicher-Umzug für die Android-App (lädt erst, wenn sie ihn braucht: AstrieNativ.speicher in Nativ.js).
 *
 * Die App holt sich hier alles, was das Web gespeichert hat, Eintrag für Eintrag, und kann es auch zurückschreiben. Gegenstück:
 * Huelle/Nativ/Speicher/WebSpeicher.cs. Gelöscht oder geändert wird nur, wenn die App es ausdrücklich verlangt.
 *
 * Bereiche:  „ls“ (localStorage) und „db/<Datenbank>/<Ablage>“ für jede, die es gibt. Es gibt keine Liste zum Vergessen.
 * Eintrag:   ein JSON-Text und dazu Dateien (Blobs, Puffer). Was JSON nicht kann, steht als { $: … } darin (packen).
 * Summe:     SHA-256 über den Text und die Summen der Dateien. Die App rechnet sie aus dem, was auf ihrer Platte liegt.
 *
 * Was sich nicht verpacken lässt (private Schlüssel der Freunde), gibt einen Fehler statt einer Lücke. */
(() => {
    const STUECK = 4 * 1024 * 1024;     // wie NativerSpeicher.Stueck
    const enc = new TextEncoder();

    // ------------------------------------------------------------------ Summen

    const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
    const sha = d => crypto.subtle.digest('SHA-256', d);
    /** Gelesenes gleich freigeben: Bis der Browser selbst aufräumt, waren es bei der Musik hunderte MB, und die Seite stürzte ab */
    const weg = puffer => { try { puffer.transfer?.(0); } catch { /* dann eben später */ } };
    /** SHA-256 der aneinandergehängten SHA-256 aller Stücke: So liegt nie mehr als ein Stück im Speicher */
    const ausTeilen = async teile => {
        const alle = new Uint8Array(teile.length * 32);
        teile.forEach((t, i) => alle.set(new Uint8Array(t), i * 32));
        return hex(await sha(alle));
    };
    const stuecksumme = async blob => {
        const teile = [];
        for (let ab = 0; ab < blob.size; ab += STUECK) {
            const p = await blob.slice(ab, ab + STUECK).arrayBuffer();
            teile.push(await sha(p));
            weg(p);
        }
        return ausTeilen(teile);
    };
    const summeVon = async ({ json, dateien }) => {
        const summen = [];
        // Kleine Dateien zusammen lesen: Eine Beatmap kann über tausend haben
        for (let i = 0; i < dateien.length;) {
            let bis = i, groesse = 0;
            while (bis < dateien.length && groesse + dateien[bis].size <= STUECK) groesse += dateien[bis++].size;
            if (bis === i) { summen.push(await stuecksumme(dateien[i++])); continue; }
            const p = await new Blob(dateien.slice(i, bis)).arrayBuffer();
            for (let ab = 0; i < bis; ab += dateien[i++].size) summen.push(await ausTeilen(dateien[i].size ? [await sha(new Uint8Array(p, ab, dateien[i].size))] : []));
            weg(p);
        }
        return hex(await sha(enc.encode([json, ...summen].join('\n'))));
    };

    // ------------------------------------------------------------------ Werte verpacken, ohne etwas zu verlieren

    const FELDER = /^((Big)?(Int|Uint)(8|16|32|64)|Uint8Clamped|Float(16|32|64))Array$/;
    const TIEF = 40;        // so tief verschachtelt JSON höchstens, darunter geht es in der Tafel weiter
    const artVon = w => w instanceof Blob ? 'Blob' : ArrayBuffer.isView(w) ? 'Feld' : Object.prototype.toString.call(w).slice(8, -1);
    const kinder = (w, art) => art === 'Array' || art === 'Object' ? Object.values(w) : art === 'Map' ? [...w].flat() : art === 'Set' ? [...w] : [];

    /**
     * Was JSON kann, bleibt, wie es ist. Anderes steht als { $: … } darin. Objekte, auf die mehrere zeigen, stehen einmal in einer
     * Tafel und sonst nur als Verweis: Die Ereignisse einer Beatmap teilen sich ihre Noten, ausgeschrieben wären es Millionen.
     * So bleiben auch Kreise und sehr tiefe Ketten heil.
     */
    const packen = (wert, dateien) => {
        // 1. Alles einmal ansehen: Wer kommt mehrmals vor, wer liegt zu tief?
        const tiefe = new Map(), inTafel = new Set();
        for (let schicht = wert !== null && typeof wert === 'object' ? [wert] : [], t = 0; schicht.length; t++) {
            const naechste = [];
            for (const w of schicht) {
                if (tiefe.has(w)) { inTafel.add(w); continue; }
                tiefe.set(w, t);
                if (t && t % TIEF === 0) inTafel.add(w);
                for (const k of kinder(w, artVon(w))) if (k !== null && typeof k === 'object') naechste.push(k);
            }
            schicht = naechste;
        }
        // 2. Aufschreiben
        const nummern = new Map(), tafel = [], reihe = [];
        const verweis = w => {
            if (!nummern.has(w)) { nummern.set(w, nummern.size); reihe.push(w); }
            return { $: 'ist', n: nummern.get(w) };
        };
        const gib = w => w !== null && typeof w === 'object' ? inTafel.has(w) ? verweis(w) : ganz(w) : einfach(w);
        const einfach = w => {
            if (w === undefined) return { $: 'leer' };
            if (typeof w === 'number' && (!Number.isFinite(w) || Object.is(w, -0))) return { $: 'zahl', w: Object.is(w, -0) ? '-0' : String(w) };
            if (typeof w === 'bigint') return { $: 'gross', w: String(w) };
            if (w === null || ['string', 'number', 'boolean'].includes(typeof w)) return w;
            throw new Error(`nicht übertragbar: ${typeof w}`);
        };
        const ganz = w => {
            const art = artVon(w);
            switch (art) {
                case 'Blob':
                    dateien.push(w);
                    return { $: 'datei', n: dateien.length - 1, typ: w.type, ...(w instanceof File ? { name: w.name, lm: w.lastModified } : {}) };
                case 'Date': return { $: 'datum', w: Number.isNaN(w.getTime()) ? null : w.getTime() };
                case 'ArrayBuffer': case 'Feld':
                    dateien.push(new Blob([w]));
                    return { $: 'puffer', n: dateien.length - 1, art: Object.prototype.toString.call(w).slice(8, -1) };
                case 'Map': return { $: 'map', w: Array.from(w, ([k, v]) => [gib(k), gib(v)]) };
                case 'Set': return { $: 'set', w: Array.from(w, gib) };
                case 'Array': {
                    const felder = Object.keys(w);
                    // Lücken oder eigene Felder: nur aufschreiben, was da ist
                    return felder.length === w.length && (!w.length || felder[w.length - 1] === String(w.length - 1)) ? w.map(gib) : { $: 'reihe', l: w.length, w: felder.map(k => [k, gib(w[k])]) };
                }
                case 'Object': {
                    const paare = Object.entries(w).map(([k, v]) => [k, gib(v)]);
                    // Ein eigenes Feld „$“ oder „__proto__“ darf niemand mit unseren Zeichen verwechseln
                    return '$' in w || Object.hasOwn(w, '__proto__') ? { $: 'objekt', w: paare } : Object.fromEntries(paare);
                }
                default: throw new Error(`nicht übertragbar: ${art}`);
            }
        };
        const kopf = gib(wert);
        for (let i = 0; i < reihe.length; i++) tafel.push(ganz(reihe[i])); // reihe wächst dabei weiter
        return tafel.length ? { $: 'tafel', kopf, w: tafel } : kopf;
    };

    const setzen = (o, k, v) => Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
    const auspacken = (text, dateien) => {
        let tafel = [];
        // Erst die leere Hülle, dann der Inhalt: So kann ein Eintrag der Tafel auf einen zeigen, der noch nicht fertig ist
        const huelle = w => {
            if (Array.isArray(w)) return [];
            switch (w.$) {
                case undefined: case 'objekt': return {};
                case 'reihe': return Object.assign([], { length: w.l });
                case 'map': return new Map();
                case 'set': return new Set();
                case 'datum': return new Date(w.w ?? NaN);
                case 'datei': {
                    const b = dateien[w.n].blob;
                    return 'name' in w ? new File([b], w.name, { type: w.typ, lastModified: w.lm }) : new Blob([b], { type: w.typ });
                }
                case 'puffer': {
                    const p = dateien[w.n].puffer;
                    if (w.art === 'ArrayBuffer') return p;
                    if (w.art === 'DataView') return new DataView(p);
                    if (!FELDER.test(w.art)) throw new Error(`unbekannt: ${w.art}`); // der Name kommt aus Daten: nie irgendeine Klasse
                    return new globalThis[w.art](p);
                }
                default: throw new Error(`unbekannt: ${w.$}`);
            }
        };
        const fuellen = (o, w) => {
            if (Array.isArray(w)) { for (const k of w) o.push(gib(k)); return o; }
            switch (w.$) {
                case undefined: for (const [k, v] of Object.entries(w)) setzen(o, k, gib(v)); break;
                case 'objekt': case 'reihe': for (const [k, v] of w.w) setzen(o, k, gib(v)); break;
                case 'map': for (const [k, v] of w.w) o.set(gib(k), gib(v)); break;
                case 'set': for (const k of w.w) o.add(gib(k)); break;
            }
            return o;
        };
        const gib = w => {
            if (w === null || typeof w !== 'object') return w;
            switch (w.$) {
                case 'leer': return undefined;
                case 'zahl': return Number(w.w);
                case 'gross': return BigInt(w.w);
                case 'ist': return tafel[w.n];
                default: return fuellen(huelle(w), w);
            }
        };
        if (text?.$ !== 'tafel') return gib(text);
        tafel = text.w.map(huelle);
        text.w.forEach((w, i) => fuellen(tafel[i], w));
        return gib(text.kopf);
    };

    // ------------------------------------------------------------------ Die Speicher

    const fertig = r => new Promise((ok, nein) => { r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
    const offen = async (name, arbeit) => {
        // Ohne Fassung: so, wie sie ist. Gibt es sie nicht, entstünde eine leere, darum abbrechen
        const r = indexedDB.open(name);
        r.onupgradeneeded = () => r.transaction.abort();
        const db = await fertig(r).catch(() => { throw new Error(`Datenbank ${name} fehlt`); });
        try { return await arbeit(db); } finally { db.close(); }
    };
    const ablage = (bereich, art, arbeit) => {
        const [, name, store] = bereich.match(/^db\/([^/]+)\/(.+)$/) || [];
        if (!name) throw new Error(`Bereich ${bereich} gibt es nicht`);
        return offen(name, db => new Promise((ok, nein) => {
            const tx = db.transaction(store, art);
            let aus;
            tx.oncomplete = () => ok(aus);
            tx.onabort = tx.onerror = () => nein(tx.error || new Error('abgebrochen'));
            arbeit(tx.objectStore(store), w => { aus = w; });
        }));
    };
    const idVon = schluessel => {
        const text = JSON.stringify(schluessel);
        if (indexedDB.cmp(JSON.parse(text), schluessel) !== 0) throw new Error('nicht übertragbar: Schlüssel');
        return text;
    };

    // localStorage ändert sich von selbst (Uhr der Erfolge, Mitteilungen). Solange die App liest, gilt der Stand vom Anfang.
    let ls = null;
    const lsJetzt = () => new Map(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).map(k => [k, localStorage.getItem(k)]));
    const lsAlles = () => ls || lsJetzt();
    const konten = () => { try { return JSON.parse(lsAlles().get('astrieos_user_accounts') || '[]').map(k => String(k.id)); } catch { return []; } };

    const eintrag = async (bereich, id) => {
        const dateien = [];
        if (bereich === 'ls') return lsAlles().has(id) ? { json: JSON.stringify(lsAlles().get(id)), dateien } : null;
        const wert = await ablage(bereich, 'readonly', (o, aus) => { o.openCursor(IDBKeyRange.only(JSON.parse(id))).onsuccess = e => { const c = e.target.result; if (c) aus([c.value]); }; });
        return wert ? { json: JSON.stringify(packen(wert[0], dateien)), dateien } : null;
    };

    const AstrieSpeicher = {
        packen, auspacken, summeVon, stuecksumme,

        anfang() { ls = lsJetzt(); return {}; },
        ende() { ls = null; return {}; },

        /** [{ bereich, anzahl, fehler }]; fehler: warum er nicht mitkann (dann ganz, nicht nur ein Eintrag) */
        async bereiche() {
            const aus = [{ bereich: 'ls', anzahl: lsAlles().size, fehler: '' }];
            for (const { name } of await indexedDB.databases()) {
                for (const store of await offen(name, db => [...db.objectStoreNames])) {
                    const bereich = `db/${name}/${store}`;
                    const anzahl = await ablage(bereich, 'readonly', (o, fn) => { o.count().onsuccess = e => fn(e.target.result); });
                    // Der erste Eintrag zeigt, ob es überhaupt geht. Jeder andere wird beim Holen noch einmal geprüft
                    let fehler = '';
                    try { const [erster] = (await this.verzeichnis({ bereich, hoechstens: 1 })).liste; if (erster) await eintrag(bereich, erster[1]); }
                    catch (f) { fehler = f.message; }
                    aus.push({ bereich, anzahl, fehler });
                }
            }
            return { liste: aus };
        },

        /** Konto und Id von allem darin. Nacheinander gelesen: Alles auf einmal wären bei Skins und Mods hunderte MB */
        async verzeichnis({ bereich, hoechstens = Infinity }) {
            if (bereich === 'ls') {
                const alle = konten();
                return { liste: [...lsAlles().keys()].map(k => [alle.find(a => k.endsWith(a) || k.endsWith(encodeURIComponent(a))) || '', k]) };
            }
            const liste = await ablage(bereich, 'readonly', (o, fn) => {
                const l = [];
                fn(l);
                o.openCursor().onsuccess = e => {
                    const c = e.target.result;
                    if (!c || l.length >= hoechstens) return;
                    const k = c.value?.accountId ?? c.value?.konto;
                    l.push([typeof k === 'string' ? k : '', c.primaryKey]);
                    c.continue();
                };
            });
            return { liste: liste.map(([k, s]) => [k, idVon(s)]) };
        },

        async summe({ bereich, id }) {
            const e = await eintrag(bereich, id);
            return { summe: e ? await summeVon(e) : '' };
        },

        /** Erst der Text, dann alle Dateien hintereinander als ein Strom. Das nächste Stück erst, wenn das vorige auf der Platte liegt */
        async holen({ bereich, id }, senden, stueck) {
            const e = await eintrag(bereich, id);
            if (!e) return { fehlt: true };
            senden({ json: e.json, dateien: e.dateien.map(d => ({ groesse: d.size, typ: d.type })) });
            const alles = new Blob(e.dateien);
            for (let ab = 0; ab < alles.size; ab += STUECK) {
                const p = await alles.slice(ab, ab + STUECK).arrayBuffer();
                await stueck(p);
                weg(p);
            }
            return {};
        },

        /** dateien: Nummern, unter denen die App sie über /_datei/ bereithält */
        async schreiben({ bereich, id, json, dateien = [] }) {
            const da = [];
            for (const nr of dateien) {
                const r = await fetch(`/_datei/${nr}`);
                if (!r.ok) throw new Error('Datei nicht da');
                const blob = await r.blob();
                da.push({ blob, puffer: /"\$":"puffer"/.test(json) ? await blob.arrayBuffer() : null });
            }
            const wert = auspacken(JSON.parse(json), da);
            if (bereich === 'ls') { localStorage.setItem(id, wert); ls?.set(id, wert); return {}; }
            await ablage(bereich, 'readwrite', o => { if (o.keyPath == null) o.put(wert, JSON.parse(id)); else o.put(wert); });
            return {};
        },

        async loeschen({ bereich, id }) {
            if (bereich === 'ls') { localStorage.removeItem(id); ls?.delete(id); return {}; }
            await ablage(bereich, 'readwrite', o => { o.delete(JSON.parse(id)); });
            return {};
        },

        /** Zum Prüfen: eine eigene Datenbank mit allem, was schwierig ist. { an: false } löscht sie wieder */
        async probe({ an }) {
            const NAME = 'astrie-umzugsprobe';
            await fertig(indexedDB.deleteDatabase(NAME));
            if (!an) return {};
            const r = indexedDB.open(NAME, 1);
            r.onupgradeneeded = () => { r.result.createObjectStore('mit', { keyPath: 'id' }); r.result.createObjectStore('ohne'); };
            (await fertig(r)).close();
            const zufall = n => { const b = new Uint8Array(n); for (let i = 0; i < n; i += 65536) crypto.getRandomValues(b.subarray(i, Math.min(n, i + 65536))); return b; };
            await ablage(`db/${NAME}/mit`, 'readwrite', o => {
                o.put({ id: 'werte', accountId: 'k1', leer: undefined, nichts: null, nan: NaN, minus: -0, unendlich: -Infinity, gross: 2n ** 70n, datum: new Date(1767000000000), kaputt: new Date(NaN), $: 'eigenes Feld', tief: { $: { $: 'datei', n: 99 } }, text: 'ä😀\u0000\ud800"\\\u2028' });
                o.put({ id: 'sammlung', konto: 'k2', map: new Map([['a', 1], [{ b: 2 }, new Set([1, 'x', null])]]), liste: [1, undefined, [new Date(0)]] });
                o.put({ id: 'dateien', bild: new Blob([zufall(1000)], { type: 'image/png' }), datei: new File([zufall(STUECK * 2 + 17)], 'Lied ä.mp3', { type: 'audio/mpeg', lastModified: 1234567890123 }), leer: new Blob([]), genau: new Blob([zufall(STUECK)]) });
                o.put({ id: 'puffer', roh: zufall(300).buffer, bytes: zufall(77), zahlen: new Float32Array([1.5, -2, NaN]), teil: zufall(100).subarray(10, 20), sicht: new DataView(zufall(8).buffer) });
                o.put({ id: 42, zahl: true });
                // Wie in einer Beatmap: viele zeigen auf wenige. Dazu ein Kreis, eine sehr tiefe Kette und Listen mit Lücken
                const noten = Array.from({ length: 50 }, (_, i) => ({ zeit: i, punkte: Array.from({ length: 2000 }, (_, k) => k) }));
                const kreis = { name: 'a' }; kreis.selbst = kreis; kreis.liste = [kreis, new Map([[kreis, kreis]])];
                let kette = null, doppelt = {};
                for (let i = 0; i < 1000; i++) kette = { i, davor: kette };
                for (let i = 0; i < 60; i++) doppelt = { links: doppelt, rechts: doppelt };
                const luecken = [1]; luecken[1000000] = 'weit weg'; luecken.eigen = true;
                const bild = new Blob([zufall(500)]);
                o.put({ id: 'verweise', ereignisse: Array.from({ length: 3000 }, (_, i) => ({ i, note: noten[i % 50] })), kreis, kette, doppelt, luecken, bild, nochmal: [bild, bild] });
                o.put({ id: ['a', 1, ['b']], reihe: true });
            });
            await ablage(`db/${NAME}/ohne`, 'readwrite', o => { o.put(new Blob([zufall(5000)]), 'aufnahme/1'); o.put('nur Text', 7); });
            return {};
        }
    };

    // ------------------------------------------------------------------ Kanal zur App: rohe Bytes (speicherPost)

    let weiter = null;
    AstrieSpeicher.tun = async (nr, art, daten) => {
        const post = window.speicherPost, senden = d => post.postMessage(JSON.stringify({ nr, ...d }));
        post.onmessage = () => { const w = weiter; weiter = null; w?.(); };
        const stueck = b => { const da = new Promise(ok => { weiter = ok; }); post.postMessage(b); return da; };
        try { senden({ art: 'fertig', daten: await AstrieSpeicher[art](daten, d => senden({ art: 'eintrag', daten: d }), stueck) }); }
        catch (fehler) { senden({ art: 'fehler', daten: { text: String(fehler?.message || fehler) } }); }
    };
    window.AstrieSpeicher = AstrieSpeicher;
})();
