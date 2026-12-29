/* AstrieOS – Sicherung: Export & Import als .astrie-Datei.
 *
 *   Sicherung.exportieren()            Dialog: „Zum Teilen“ oder „Komplettes Backup“, Teile wählen, Größe live
 *   Sicherung.importieren(datei?)      Dialog: liest ZUERST nur das Manifest, zeigt Inhalt, Größe und freien Platz
 *
 * Format: ZIP ohne Kompression (MP3/Bilder sind schon gepackt), ZIP64 ab 4 GB.
 *   manifest.json              { format: 'astrie-sicherung', version, erstellt, art, von, teile: { id: { groesse, anzahl } } }
 *   teile/<id>.json            Daten des Teils; Blobs stehen als { $blob: n } darin …
 *   blobs/<n>                  … und liegen hier als eigene Einträge.
 *
 * Regeln (siehe Export-Plan):
 *   Nie exportiert:            Passwort (auch nicht als Hash), andere Konten, was Mods für sich speichern, Caches.
 *   Nur im eigenen Backup:     Profilbild/Banner, Hintergründe, Dateien, Browser-Verlauf, Benachrichtigungen, Statistik.
 *   🔐 Privat markiert:        Dateien mit Schloss (Dateimanager) kommen in keinen Export.
 *   Zum Teilen:                Bilder ohne EXIF/GPS.
 *   Import:                    schreibt nichts vor der Zustimmung; große Teile erst abgewählt; ohne Platz gesperrt;
 *                              ab 1 GB halten zum Bestätigen; Mods starten aus; fremde Konten kommen nur dazu.
 *                              Abbrechen räumt neu Angelegtes wieder weg. */
(() => {
    const FORMAT = 'astrie-sicherung';
    const VERSION = 1;
    const GROSS = 500 * 1e6;        // ab hier sind große Teile beim Import erst abgewählt
    const HALTEN_AB = 1e9;          // ab hier: halten zum Bestätigen
    const HALTEN_MS = 1500;
    // Übersetzung für Sätze mit HTML darin (innerHTML zerlegt sie sonst in Teile)
    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));

    const DBS = {
        astrieos_mediaplayer: { version: 2, stores: { tracks: {}, 'osu-skins': {} } },
        astrieos_wallpaper_files: { version: 1, stores: { wallpapers: {} } },
        astrieos_dateien: { version: 1, stores: { eintraege: { indexe: [['accountId', 'accountId']] } } },
        astrieos_mods: { version: 1, stores: { pakete: {}, daten: { keyPath: 'key' } } }
    };
    const LS = { einstellungen: 'astrieos_user_settings', konten: 'astrieos_user_accounts', hintergruende: 'astrieos_wallpapers', benachrichtigungen: 'astrieos.benachrichtigungen.v1', status: 'astrieos-user-status-account-v1:' };
    // Einstellungen, die privat sind oder zu einem anderen Teil gehören
    const SCHLUESSEL_TEIL = key => {
        if (/^browser/i.test(key)) return 'browser';
        if (/^(hintergrund|background|liveWallpaper|wallpaper)/i.test(key)) return 'hintergruende';
        if (/^(username|profilbildUrl|bannerUrl)$/.test(key)) return null; // Altlast aus der Einzelkonto-Zeit
        return 'einstellungen';
    };

    const TEILE = [
        { id: 'einstellungen', name: 'Einstellungen & Sternbilder', info: 'Material You, Lautstärken, osu!-Optionen, Orbit', teilen: true },
        { id: 'konto', name: 'Dein Konto', info: 'Name, Kontofarbe, „Startet mit“ – ohne Passwort', teilen: true },
        { id: 'erfolge', name: 'Erfolge', info: 'Im Backup mit Statistik, zum Teilen nur die Erfolge', teilen: true },
        { id: 'musik', name: 'Musik & Maps', info: 'Mediaplayer-Bibliothek mit Covern und Storyboards', teilen: true, db: ['astrieos_mediaplayer', 'tracks'], gross: true },
        { id: 'skins', name: 'osu!-Skins', info: 'Deine importierten Skins', teilen: true, db: ['astrieos_mediaplayer', 'osu-skins'] },
        { id: 'mods', name: 'Mods', info: 'Nur die Mods – nie, was sie gespeichert haben', teilen: true, db: ['astrieos_mods', 'pakete'], code: true },
        { id: 'profilbild', name: 'Profilbild & Banner', info: 'Können echte Fotos sein', privat: true },
        { id: 'hintergruende', name: 'Hintergründe', info: 'Eigene Bilder und Videos', privat: true, db: ['astrieos_wallpaper_files', 'wallpapers'], gross: true },
        { id: 'dateien', name: 'Dateien', info: 'Dein Dateimanager (ohne Papierkorb und 🔐 Privates)', privat: true, db: ['astrieos_dateien', 'eintraege'], gross: true },
        { id: 'browser', name: 'Browser', info: 'Verlauf, Lesezeichen, offene Tabs', privat: true },
        { id: 'benachrichtigungen', name: 'Benachrichtigungen', info: 'Der Verlauf unter der Glocke', privat: true }
    ];
    const teil = id => TEILE.find(t => t.id === id);

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const mb = b => b >= 1e9 ? `${(b / 1e9).toFixed(2).replace('.', ',')} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(b >= 1e8 ? 0 : 1).replace('.', ',')} MB` : b >= 1e3 ? `${Math.round(b / 1e3)} KB` : `${b} B`;
    const ton = name => { if (typeof Sound !== 'undefined') Sound.play(name); };
    const melden = (titel, text, typ = 'info', extra = {}) => window.Benachrichtigungen?.zeigen?.({ titel, text, typ, quelle: 'Sicherung', ton: false, ...extra });
    const ns = () => window.Nutzerspeicher;
    const lsLesen = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
    const lsSchreiben = (key, wert) => localStorage.setItem(key, JSON.stringify(wert));

    // ------------------------------------------------------------------ CRC32 + ZIP schreiben / lesen

    const CRC_TABELLE = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
        return t;
    })();
    const crcUpdate = (crc, bytes) => {
        let c = crc;
        for (let i = 0; i < bytes.length; i++) c = CRC_TABELLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
        return c;
    };

    class Abbruch extends Error { constructor() { super('abgebrochen'); this.abbruch = true; } }

    class ZipSchreiber {
        // Ab hier ZIP64 (4 GB). Tests setzen sie klein, um den ZIP64-Weg ohne riesige Dateien zu prüfen.
        static grenze = 0xFFFFFFFF;
        constructor(signal) { this.teile = []; this.verzeichnis = []; this.offset = 0; this.signal = signal; }
        async hinzufuegen(name, daten, fortschritt) {
            const blob = daten instanceof Blob ? daten : new Blob([daten]);
            const nameBytes = new TextEncoder().encode(name);
            let crc = 0xFFFFFFFF;
            for (let pos = 0; pos < blob.size; pos += 4 * 1024 * 1024) {
                if (this.signal?.abgebrochen) throw new Abbruch();
                const stueck = new Uint8Array(await blob.slice(pos, pos + 4 * 1024 * 1024).arrayBuffer());
                crc = crcUpdate(crc, stueck);
                fortschritt?.(stueck.length);
            }
            crc = (crc ^ 0xFFFFFFFF) >>> 0;
            const groesse = blob.size;
            const z64 = groesse >= ZipSchreiber.grenze || this.offset >= ZipSchreiber.grenze;
            const extra = z64 ? 20 : 0;
            const kopf = new DataView(new ArrayBuffer(30 + nameBytes.length + extra));
            kopf.setUint32(0, 0x04034b50, true);
            kopf.setUint16(4, z64 ? 45 : 20, true);
            kopf.setUint16(6, 0x0800, true);                 // UTF-8-Namen
            kopf.setUint16(8, 0, true);                      // ohne Kompression
            kopf.setUint16(10, 0, true); kopf.setUint16(12, 0x21, true);
            kopf.setUint32(14, crc, true);
            kopf.setUint32(18, z64 ? 0xFFFFFFFF : groesse, true);
            kopf.setUint32(22, z64 ? 0xFFFFFFFF : groesse, true);
            kopf.setUint16(26, nameBytes.length, true);
            kopf.setUint16(28, extra, true);
            new Uint8Array(kopf.buffer).set(nameBytes, 30);
            if (z64) {
                const e = 30 + nameBytes.length;
                kopf.setUint16(e, 0x0001, true); kopf.setUint16(e + 2, 16, true);
                kopf.setBigUint64(e + 4, BigInt(groesse), true); kopf.setBigUint64(e + 12, BigInt(groesse), true);
            }
            this.verzeichnis.push({ nameBytes, crc, groesse, offset: this.offset });
            this.teile.push(kopf.buffer, blob);
            this.offset += kopf.byteLength + groesse;
        }
        abschliessen() {
            const start = this.offset;
            let laenge = 0;
            for (const e of this.verzeichnis) {
                const z64 = e.groesse >= ZipSchreiber.grenze || e.offset >= ZipSchreiber.grenze;
                const extra = z64 ? 28 : 0;
                const v = new DataView(new ArrayBuffer(46 + e.nameBytes.length + extra));
                v.setUint32(0, 0x02014b50, true);
                v.setUint16(4, 45, true); v.setUint16(6, z64 ? 45 : 20, true);
                v.setUint16(8, 0x0800, true); v.setUint16(10, 0, true);
                v.setUint16(12, 0, true); v.setUint16(14, 0x21, true);
                v.setUint32(16, e.crc, true);
                v.setUint32(20, z64 ? 0xFFFFFFFF : e.groesse, true);
                v.setUint32(24, z64 ? 0xFFFFFFFF : e.groesse, true);
                v.setUint16(28, e.nameBytes.length, true);
                v.setUint16(30, extra, true);
                v.setUint32(42, z64 ? 0xFFFFFFFF : e.offset, true);
                new Uint8Array(v.buffer).set(e.nameBytes, 46);
                if (z64) {
                    const x = 46 + e.nameBytes.length;
                    v.setUint16(x, 0x0001, true); v.setUint16(x + 2, 24, true);
                    v.setBigUint64(x + 4, BigInt(e.groesse), true); v.setBigUint64(x + 12, BigInt(e.groesse), true); v.setBigUint64(x + 20, BigInt(e.offset), true);
                }
                this.teile.push(v.buffer);
                laenge += v.byteLength;
            }
            const anzahl = this.verzeichnis.length;
            const z64 = start + laenge >= ZipSchreiber.grenze || anzahl >= 0xFFFF;
            if (z64) {
                const r = new DataView(new ArrayBuffer(56 + 20));
                r.setUint32(0, 0x06064b50, true); r.setBigUint64(4, 44n, true);
                r.setUint16(12, 45, true); r.setUint16(14, 45, true);
                r.setBigUint64(24, BigInt(anzahl), true); r.setBigUint64(32, BigInt(anzahl), true);
                r.setBigUint64(40, BigInt(laenge), true); r.setBigUint64(48, BigInt(start), true);
                r.setUint32(56, 0x07064b50, true); r.setBigUint64(64, BigInt(start + laenge), true); r.setUint32(72, 1, true);
                this.teile.push(r.buffer);
            }
            const ende = new DataView(new ArrayBuffer(22));
            ende.setUint32(0, 0x06054b50, true);
            ende.setUint16(8, z64 ? 0xFFFF : anzahl, true); ende.setUint16(10, z64 ? 0xFFFF : anzahl, true);
            ende.setUint32(12, z64 ? 0xFFFFFFFF : laenge, true); ende.setUint32(16, z64 ? 0xFFFFFFFF : start, true);
            this.teile.push(ende.buffer);
            return new Blob(this.teile, { type: 'application/zip' });
        }
    }

    class ZipLeser {
        constructor(datei) { this.datei = datei; this.eintraege = new Map(); }
        /** Ein Stück als Blob. Statt einer Datei geht auch { size, holen(von, bis) } (die Hülle liest dann nur, was gebraucht wird). */
        async _stueck(von, bis, typ = '') {
            if (!this.datei.holen) return this.datei.slice(von, bis, typ);
            const b = await this.datei.holen(von, bis);
            return typ ? b.slice(0, b.size, typ) : b;
        }
        async _bytes(von, bis) { return new DataView(await (await this._stueck(von, bis)).arrayBuffer()); }
        async oeffnen() {
            const groesse = this.datei.size;
            const suchVon = Math.max(0, groesse - 65558);
            const ende = await this._bytes(suchVon, groesse);
            let pos = -1;
            for (let i = ende.byteLength - 22; i >= 0; i--) if (ende.getUint32(i, true) === 0x06054b50) { pos = i; break; }
            if (pos < 0) throw new Error('Das ist keine .astrie-Datei (kein ZIP-Verzeichnis gefunden).');
            let anzahl = ende.getUint16(pos + 10, true);
            let laenge = ende.getUint32(pos + 12, true);
            let start = ende.getUint32(pos + 16, true);
            if (start === 0xFFFFFFFF || anzahl === 0xFFFF) {
                const loc = await this._bytes(suchVon + pos - 20, suchVon + pos);
                if (loc.getUint32(0, true) !== 0x07064b50) throw new Error('ZIP64-Verzeichnis fehlt.');
                const z = await this._bytes(Number(loc.getBigUint64(8, true)), Number(loc.getBigUint64(8, true)) + 56);
                anzahl = Number(z.getBigUint64(32, true));
                laenge = Number(z.getBigUint64(40, true));
                start = Number(z.getBigUint64(48, true));
            }
            const v = await this._bytes(start, start + laenge);
            const dec = new TextDecoder();
            let p = 0;
            for (let n = 0; n < anzahl && p < v.byteLength; n++) {
                if (v.getUint32(p, true) !== 0x02014b50) break;
                const methode = v.getUint16(p + 10, true);
                let groesseK = v.getUint32(p + 20, true);
                let groesseU = v.getUint32(p + 24, true);
                const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), kl = v.getUint16(p + 32, true);
                let offset = v.getUint32(p + 42, true);
                const name = dec.decode(new Uint8Array(v.buffer, v.byteOffset + p + 46, nl));
                let x = p + 46 + nl;
                const xEnde = x + xl;
                while (x + 4 <= xEnde) {
                    const id = v.getUint16(x, true), l = v.getUint16(x + 2, true);
                    if (id === 0x0001) {
                        let q = x + 4;
                        if (groesseU === 0xFFFFFFFF) { groesseU = Number(v.getBigUint64(q, true)); q += 8; }
                        if (groesseK === 0xFFFFFFFF) { groesseK = Number(v.getBigUint64(q, true)); q += 8; }
                        if (offset === 0xFFFFFFFF) { offset = Number(v.getBigUint64(q, true)); }
                    }
                    x += 4 + l;
                }
                this.eintraege.set(name, { name, methode, groesseK, groesseU, offset });
                p = xEnde + kl;
            }
            return this;
        }
        async blob(name, typ = '') {
            const e = this.eintraege.get(name);
            if (!e) return null;
            if (e.methode !== 0) throw new Error(`„${name}“ ist komprimiert – das kann AstrieOS hier nicht lesen.`);
            const kopf = await this._bytes(e.offset, e.offset + 30);
            const start = e.offset + 30 + kopf.getUint16(26, true) + kopf.getUint16(28, true);
            return this._stueck(start, start + e.groesseK, typ);
        }
        async json(name) {
            const b = await this.blob(name);
            return b ? JSON.parse(await b.text()) : null;
        }
    }

    // ------------------------------------------------------------------ IndexedDB

    const dbOeffnen = name => new Promise((resolve, reject) => {
        const schema = DBS[name];
        const anfrage = indexedDB.open(name, schema.version);
        anfrage.onupgradeneeded = () => {
            const db = anfrage.result;
            Object.entries(schema.stores).forEach(([store, s]) => {
                if (db.objectStoreNames.contains(store)) return;
                const os = db.createObjectStore(store, { keyPath: s.keyPath || 'id' });
                (s.indexe || []).forEach(([n, k]) => os.createIndex(n, k, { unique: false }));
            });
        };
        anfrage.onsuccess = () => resolve(anfrage.result);
        anfrage.onerror = () => {
            // Neuere Version auf diesem Gerät → ohne Version öffnen
            const ohne = indexedDB.open(name);
            ohne.onsuccess = () => resolve(ohne.result);
            ohne.onerror = () => reject(ohne.error);
        };
        anfrage.onblocked = () => reject(new Error(`Die Datenbank „${name}“ ist gerade blockiert (anderer Tab?).`));
    });
    const dbVorhanden = async name => {
        try {
            const liste = await indexedDB.databases?.();
            return liste ? liste.some(d => d.name === name) : true;
        } catch { return true; }
    };
    const alleLesen = async (dbName, store) => {
        if (!(await dbVorhanden(dbName))) return [];
        const db = await dbOeffnen(dbName);
        try {
            if (!db.objectStoreNames.contains(store)) return [];
            return await new Promise((resolve, reject) => {
                const a = db.transaction(store).objectStore(store).getAll();
                a.onsuccess = () => resolve(a.result || []);
                a.onerror = () => reject(a.error);
            });
        } finally { db.close(); }
    };
    const vorgang = (db, store, art, fn) => new Promise((resolve, reject) => {
        const tx = db.transaction(store, art);
        let ergebnis;
        tx.oncomplete = () => resolve(ergebnis);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('Abgebrochen'));
        ergebnis = fn(tx.objectStore(store));
    });

    // ------------------------------------------------------------------ Werte mit Blobs serialisieren

    const groesse = (wert, tiefe = 0) => {
        if (wert == null || tiefe > 6) return 0;
        if (wert instanceof Blob) return wert.size;
        if (wert instanceof ArrayBuffer || ArrayBuffer.isView(wert)) return wert.byteLength;
        if (typeof wert === 'string') return wert.length;
        if (typeof wert !== 'object') return 8;
        let s = 0;
        for (const k of Array.isArray(wert) ? wert : Object.values(wert)) s += groesse(k, tiefe + 1);
        return s;
    };

    /** JPEG ohne EXIF/XMP (Ort, Kamera, Datum) – fürs Teilen. */
    const ohneExif = async blob => {
        if (!(blob instanceof Blob) || !/jpe?g/i.test(blob.type || blob.name || '') || blob.size > 40e6) return blob;
        try {
            const b = new Uint8Array(await blob.arrayBuffer());
            if (b[0] !== 0xFF || b[1] !== 0xD8) return blob;
            const teile = [b.subarray(0, 2)];
            let p = 2;
            while (p + 4 <= b.length && b[p] === 0xFF) {
                const marker = b[p + 1];
                if (marker === 0xDA) break;                       // Bilddaten beginnen
                const len = (b[p + 2] << 8) | b[p + 3];
                const kennung = String.fromCharCode(...b.subarray(p + 4, p + 4 + 28));
                const weg = marker === 0xE1 && (kennung.startsWith('Exif') || kennung.startsWith('http://ns.adobe.com/xap'));
                if (!weg) teile.push(b.subarray(p, p + 2 + len));
                p += 2 + len;
            }
            teile.push(b.subarray(p));
            return blob instanceof File ? new File(teile, blob.name, { type: blob.type, lastModified: blob.lastModified }) : new Blob(teile, { type: blob.type });
        } catch { return blob; }
    };

    async function serialisieren(wert, blobs, optionen, gesehen = new WeakSet(), tiefe = 0) {
        if (wert == null || typeof wert !== 'object') return wert;
        if (wert instanceof Blob) {
            const b = optionen.teilen ? await ohneExif(wert) : wert;
            blobs.push(b);
            return { $blob: blobs.length - 1, typ: wert.type || '', name: wert instanceof File ? wert.name : undefined, lm: wert instanceof File ? wert.lastModified : undefined };
        }
        if (wert instanceof Date) return { $datum: wert.toISOString() };
        if (wert instanceof ArrayBuffer || ArrayBuffer.isView(wert)) {
            blobs.push(new Blob([wert]));
            return { $puffer: blobs.length - 1, art: wert instanceof ArrayBuffer ? 'ArrayBuffer' : wert.constructor.name };
        }
        if (gesehen.has(wert) || tiefe > 40) return null;
        gesehen.add(wert);
        if (Array.isArray(wert)) {
            const aus = [];
            for (const k of wert) aus.push(await serialisieren(k, blobs, optionen, gesehen, tiefe + 1));
            return aus;
        }
        const aus = {};
        for (const [k, v] of Object.entries(wert)) aus[k] = await serialisieren(v, blobs, optionen, gesehen, tiefe + 1);
        return aus;
    }

    async function deserialisieren(wert, leser, prefix) {
        if (wert == null || typeof wert !== 'object') return wert;
        if (Array.isArray(wert)) return Promise.all(wert.map(k => deserialisieren(k, leser, prefix)));
        if (typeof wert.$blob === 'number') {
            const b = await leser.blob(`${prefix}${wert.$blob}`, wert.typ || '');
            if (!b) return null;
            return wert.name ? new File([b], wert.name, { type: wert.typ || '', lastModified: wert.lm || Date.now() }) : new Blob([b], { type: wert.typ || '' });
        }
        if (typeof wert.$puffer === 'number') {
            const b = await leser.blob(`${prefix}${wert.$puffer}`);
            const buf = b ? await b.arrayBuffer() : new ArrayBuffer(0);
            // Der Name kommt aus der Datei: nur Zahlenfelder, nie irgendeine Klasse
            const Art = /^((Big)?(Int|Uint)(8|16|32|64)|Uint8Clamped|Float(32|64))Array$/.test(wert.art) && globalThis[wert.art];
            return typeof Art === 'function' ? new Art(buf) : buf;
        }
        if (typeof wert.$datum === 'string') return new Date(wert.$datum);
        const aus = {};
        for (const [k, v] of Object.entries(wert)) aus[k] = await deserialisieren(v, leser, prefix);
        return aus;
    }

    // ------------------------------------------------------------------ Was gehört in welchen Teil?

    const aktivesKonto = () => ns()?.getAktivesKonto?.() || null;

    /** Datensätze eines DB-Teils (schon gefiltert: eigenes Konto, ohne Papierkorb, ohne 🔐 Privates). */
    async function datensaetze(t) {
        const [dbName, store] = t.db;
        let liste = await alleLesen(dbName, store);
        if (t.id === 'dateien') {
            const konto = aktivesKonto()?.id || 'gast';
            const eigene = liste.filter(e => e.accountId === konto);
            const nachId = new Map(eigene.map(e => [e.id, e]));
            const privat = e => { for (let x = e, n = 0; x && n < 64; x = nachId.get(x.parentId), n++) if (x.privat) return true; return false; };
            const imMuell = e => { for (let x = e, n = 0; x && n < 64; x = nachId.get(x.parentId), n++) if (x.trashedAt) return true; return false; };
            liste = eigene.filter(e => !privat(e) && !imMuell(e));
        }
        if (t.id === 'mods') {
            // An/Aus und Reihenfolge stehen getrennt vom Paket (Mod_kern.js, _zustandSpeichern)
            const zustand = new Map((await alleLesen(dbName, 'daten')).filter(d => String(d.key).startsWith('\nzustand\n')).map(d => [d.id, d]));
            liste = liste.map(p => {
                const z = zustand.get(p.id);
                return z && z.stand === (p.aktualisiertAm || 0) ? { ...p, aktiv: z.aktiv, reihenfolge: z.reihenfolge } : p;
            });
        }
        return liste;
    }

    async function privatGezaehlt() {
        try {
            const konto = aktivesKonto()?.id || 'gast';
            return (await alleLesen('astrieos_dateien', 'eintraege')).filter(e => e.accountId === konto && e.privat).length;
        } catch { return 0; }
    }

    /** Inhalt eines Teils für den Export (noch ohne Blobs auszulagern). */
    async function teilInhalt(t, teilen) {
        const einstellungen = lsLesen(LS.einstellungen) || {};
        const nachTeil = id => Object.fromEntries(Object.entries(einstellungen).filter(([k]) => SCHLUESSEL_TEIL(k) === id));
        const konto = aktivesKonto();
        switch (t.id) {
            case 'einstellungen': return { einstellungen: nachTeil('einstellungen') };
            case 'browser': return { einstellungen: nachTeil('browser') };
            case 'hintergruende': if (teilen) {
                // Importierte Wallpaper gehören anderen: in die eigene Sicherung ja, zum Weitergeben nein.
                const alle = lsLesen(LS.hintergruende) || [];
                const weg = new Set(alle.filter(w => w?.nurLokal).flatMap(w => [w.id, w.url, w.thumbnail, `${w.id}_web`, `${w.id}_web_klein`, `${w.id}_web_nutzer`]).map(x => String(x).replace(/^indexeddb:/, '')));
                const werte = nachTeil('hintergruende');
                if (weg.has(String(werte.hintergrundWallpaperId))) ['hintergrundWallpaperId', 'hintergrundDatum', 'backgroundType'].forEach(k => delete werte[k]);
                return { einstellungen: werte, liste: alle.filter(w => !w?.nurLokal), datensaetze: (await datensaetze(t)).filter(x => !weg.has(String(x.id)) && !String(x.id).endsWith('_web_nutzer')) };
            }
            return { einstellungen: nachTeil('hintergruende'), liste: lsLesen(LS.hintergruende) || [], datensaetze: await datensaetze(t) };
            case 'konto': {
                if (!konto) return null;
                const { passwordHash, passwordSalt, passwortHinweis, profilbildUrl, bannerUrl, ...rest } = konto; // Passwort (und Hinweis): nie
                // Freunde nur ins eigene Backup, nie in eine Datei zum Teilen. Die eigenen Schlüssel lassen sich nicht auslesen.
                return teilen ? { konto: rest } : { konto: rest, freunde: window.Freunde?.liste?.() || [] };
            }
            case 'profilbild': return konto ? { profilbildUrl: konto.profilbildUrl, bannerUrl: konto.bannerUrl } : null;
            case 'erfolge': {
                const daten = window.UserStatus?.data || lsLesen(LS.status + (konto?.id || 'guest'));
                if (!daten) return null;
                return teilen ? { achievements: daten.achievements || {} } : { status: daten };
            }
            case 'benachrichtigungen': return { verlauf: lsLesen(LS.benachrichtigungen) || [] };
            default: return t.db ? { datensaetze: await datensaetze(t) } : null;
        }
    }

    // ------------------------------------------------------------------ Dialog (gemeinsam)

    const Sicherung = {
        TEILE,

        _dialog(titel, untertitel) {
            this._schliessen();
            const huelle = el('div', 'Sg');
            huelle.setAttribute('role', 'dialog');
            huelle.setAttribute('aria-modal', 'true');
            huelle.setAttribute('aria-label', titel);
            const box = el('div', 'Sg-box');
            const kopf = el('div', 'Sg-kopf');
            const t = el('div', 'Sg-titel');
            t.append(el('b', '', titel), el('span', '', untertitel));
            const zu = el('button', 'Sg-zu', '×');
            zu.type = 'button';
            zu.setAttribute('aria-label', 'Schließen');
            zu.addEventListener('click', () => this._abbrechenOderSchliessen());
            kopf.append(t, zu);
            const inhalt = el('div', 'Sg-inhalt');
            const fuss = el('div', 'Sg-fuss');
            box.append(kopf, inhalt, fuss);
            huelle.append(box);
            huelle.addEventListener('click', event => { if (event.target === huelle && !this._laeuft) this._schliessen(); });
            huelle.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); this._abbrechenOderSchliessen(); } });
            document.body.append(huelle);
            requestAnimationFrame(() => huelle.classList.add('Open'));
            ton('menu-open');
            this._d = { huelle, box, inhalt, fuss, titel: t };
            return this._d;
        },

        _schliessen() {
            const d = this._d;
            if (!d) return;
            this._d = null;
            d.beimSchliessen?.();
            d.huelle.classList.remove('Open');
            window.setTimeout(() => d.huelle.remove(), 220);
        },

        _abbrechenOderSchliessen() {
            if (this._laeuft) { this._signal.abgebrochen = true; return; }
            this._schliessen();
            ton('menu-close');
        },

        _knopf(text, art, fn) {
            const k = el('button', `Sg-knopf ${art || ''}`, text);
            k.type = 'button';
            k.addEventListener('click', fn);
            return k;
        },

        /** Haupt-Knopf, der ab einer Größe gehalten werden muss. */
        _haltenKnopf(text, fn) {
            const k = el('button', 'Sg-knopf haupt halten');
            k.type = 'button';
            k.append(el('span', '', text));
            let raf = 0;
            const stopp = () => { cancelAnimationFrame(raf); raf = 0; k.style.setProperty('--halten', '0'); k.classList.remove('haelt'); };
            const start = () => {
                if (raf || k.disabled) return;
                if (!k.classList.contains('muss-halten')) return fn();
                const beginn = performance.now();
                k.classList.add('haelt');
                const schritt = () => {
                    const q = Math.min(1, (performance.now() - beginn) / HALTEN_MS);
                    k.style.setProperty('--halten', q.toFixed(3));
                    if (q >= 1) { stopp(); fn(); return; }
                    raf = requestAnimationFrame(schritt);
                };
                raf = requestAnimationFrame(schritt);
            };
            k.addEventListener('pointerdown', event => { event.preventDefault(); start(); });
            ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => k.addEventListener(t, stopp));
            k.addEventListener('keydown', event => { if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) { event.preventDefault(); start(); } });
            k.addEventListener('keyup', event => { if (event.key === 'Enter' || event.key === ' ') stopp(); });
            return k;
        },

        _fortschritt(text) {
            const d = this._d;
            d.inhalt.replaceChildren();
            const box = el('div', 'Sg-fortschritt');
            const zeile = el('div', 'Sg-fz', text);
            const balken = el('div', 'Sg-balken');
            const fuell = el('i');
            balken.append(fuell);
            const detail = el('small', 'Sg-fd', '');
            box.append(zeile, balken, detail);
            d.inhalt.append(box);
            d.fuss.replaceChildren(this._knopf('Abbrechen', 'leise', () => { this._signal.abgebrochen = true; }));
            return {
                setzen: (q, info, kopf) => {
                    fuell.style.transform = `scaleX(${Math.max(0, Math.min(1, q))})`;
                    if (info != null) detail.textContent = info;
                    if (kopf) zeile.textContent = kopf;
                }
            };
        },

        // ------------------------------------------------------------------ Export

        async exportieren() {
            const d = this._dialog('Sicherung exportieren', 'Eine .astrie-Datei mit deinen Daten – als Backup oder zum Weitergeben');
            const zustand = { art: 'teilen', gewaehlt: new Set(['einstellungen', 'konto']), groessen: {} };
            const konten = ns()?.getAlleKonten?.() || [];
            const privatZahl = await privatGezaehlt();

            const presets = el('div', 'Sg-presets');
            [['teilen', 'Zum Teilen', 'Klein, ohne Privates – für andere'], ['backup', 'Komplettes Backup', 'Alles von dir – nur für dich selbst']].forEach(([id, name, info]) => {
                const k = el('button', 'Sg-preset');
                k.type = 'button';
                k.dataset.art = id;
                k.append(el('b', '', name), el('span', '', info));
                k.addEventListener('click', () => {
                    zustand.art = id;
                    zustand.gewaehlt = new Set(id === 'teilen' ? ['einstellungen', 'konto'] : TEILE.map(t => t.id));
                    zeichnen();
                });
                presets.append(k);
            });
            const liste = el('div', 'Sg-liste');
            const nicht = el('details', 'Sg-nicht');
            const hinweis = el('div', 'Sg-hinweis');
            d.inhalt.append(presets, liste, hinweis, nicht);
            const summe = el('span', 'Sg-summe');
            const los = this._knopf('Exportieren', 'haupt', () => this._exportLos(zustand));
            d.fuss.append(summe, this._knopf('Abbrechen', 'leise', () => this._abbrechenOderSchliessen()), los);

            const zeichnen = () => {
                presets.querySelectorAll('.Sg-preset').forEach(k => k.classList.toggle('an', k.dataset.art === zustand.art));
                liste.replaceChildren(...TEILE.map(t => {
                    const gesperrt = zustand.art === 'teilen' && t.privat;
                    const zeile = el('label', `Sg-teil${gesperrt ? ' gesperrt' : ''}`);
                    const box = el('input');
                    box.type = 'checkbox';
                    box.checked = zustand.gewaehlt.has(t.id) && !gesperrt;
                    box.disabled = gesperrt;
                    box.addEventListener('change', () => { box.checked ? zustand.gewaehlt.add(t.id) : zustand.gewaehlt.delete(t.id); zeichnen(); });
                    const text = el('span', 'Sg-teil-text');
                    text.append(el('b', '', `${gesperrt ? '🏠 ' : ''}${t.name}`), el('small', '', gesperrt ? 'Privat – nur im eigenen Backup' : t.info));
                    const g = zustand.groessen[t.id];
                    zeile.append(box, text, el('em', '', g == null ? '…' : mb(g)));
                    return zeile;
                }));
                const aktiv = TEILE.filter(t => zustand.gewaehlt.has(t.id) && !(zustand.art === 'teilen' && t.privat));
                const gesamt = aktiv.reduce((s, t) => s + (zustand.groessen[t.id] || 0), 0);
                summe.innerHTML = T('Ausgewählt: <b>{1}</b>', mb(gesamt));
                los.disabled = !aktiv.length;
                const hinweise = [];
                if (zustand.art === 'teilen' && gesamt >= HALTEN_AB) hinweise.push(T('⚠ Diese Datei wird <b>{1}</b> groß. Zum Weitergeben lieber nur Einstellungen und Konto – Musik ist oft der größte Teil.', mb(gesamt)));
                else if (gesamt >= HALTEN_AB) hinweise.push(T('Die Sicherung wird <b>{1}</b> groß. Das dauert einen Moment.', mb(gesamt)));
                if (zustand.art === 'teilen' && zustand.gewaehlt.has('musik')) hinweise.push('🎵 Eigene Lieder weiterzugeben kann das Urheberrecht betreffen.');
                if (zustand.art === 'teilen') hinweise.push('📷 Bilder werden beim Teilen von Ort und Kameradaten (EXIF) befreit.');
                hinweis.innerHTML = hinweise.map(h => `<p>${h}</p>`).join('');
                const privat = TEILE.filter(t => t.privat && (zustand.art === 'teilen' || !zustand.gewaehlt.has(t.id))).map(t => t.name);
                nicht.innerHTML = `<summary>${T('Wird <b>nicht</b> exportiert')}</summary>
                    <p>${T('🔒 Passwort (auch nicht verschlüsselt) · {1} · was Mods für sich speichern · Caches', konten.length === 2 ? T('1 anderes Konto') : konten.length > 2 ? T('{1} andere Konten', konten.length - 1) : T('andere Konten'))}</p>
                    ${privat.length ? `<p>🏠 ${privat.map(esc).join(' · ')}</p>` : ''}
                    ${privatZahl ? `<p>${privatZahl === 1 ? T('🔐 1 Datei, die du als privat markiert hast') : T('🔐 {1} Dateien, die du als privat markiert hast', privatZahl)}</p>` : ''}`;
            };
            zeichnen();
            // Größen messen (im Hintergrund)
            for (const t of TEILE) {
                try {
                    const inhalt = await teilInhalt(t, false);
                    zustand.groessen[t.id] = inhalt ? groesse(inhalt) : 0;
                } catch { zustand.groessen[t.id] = 0; }
                if (this._d !== d) return;
                zeichnen();
            }
        },

        async _exportLos(zustand) {
            const teilen = zustand.art === 'teilen';
            const ids = TEILE.filter(t => zustand.gewaehlt.has(t.id) && !(teilen && t.privat)).map(t => t.id);
            if (!ids.length) return;
            this._signal = { abgebrochen: false };
            this._laeuft = true;
            const f = this._fortschritt('Sammle deine Daten …');
            try {
                const { datei, name } = await this._bauen(zustand.art, ids, f);
                const url = URL.createObjectURL(datei);
                const a = el('a');
                a.href = url;
                a.download = name;
                document.body.append(a);
                a.click();
                a.remove();
                window.setTimeout(() => URL.revokeObjectURL(url), 60000);
                this._laeuft = false;
                ton('notification-done');
                window.dispatchEvent(new CustomEvent('astrie-sicherung', { detail: { art: 'export', groesse: datei.size, teile: ids } }));
                this._fertig('Sicherung erstellt ✓', `„${name}“ · ${mb(datei.size)} – liegt in deinen Downloads.${teilen ? ' Ohne Passwort, ohne Privates.' : ' Bewahre sie gut auf – sie enthält auch Privates.'}`);
            } catch (fehler) {
                this._laeuft = false;
                if (fehler.abbruch) { this._fertig('Abgebrochen', 'Es wurde keine Datei erstellt.'); return; }
                console.error('[Sicherung] Export fehlgeschlagen:', fehler);
                this._fertig('Export fehlgeschlagen', fehler.message || String(fehler), true);
            }
        },

        /**
         * Die Datei bauen, ohne Oberfläche: { datei, name }. f.setzen(anteil, info, titel) bekommt den Fortschritt, this._signal bricht ab.
         * dazu: { manifest: {…}, dateien: [{ pfad, blob }] } – was die Hülle selbst hat (osu!-Runden). Das Web liest darüber hinweg.
         */
        async _bauen(art, ids, f, dazu = null) {
            const teilen = art === 'teilen';
            const zip = new ZipSchreiber(this._signal);
            const blobs = [];
            const manifest = { format: FORMAT, version: VERSION, erstellt: new Date().toISOString(), art, app: document.querySelector('meta[name="version"]')?.content || '', von: aktivesKonto()?.username || 'Gast!', kontoId: aktivesKonto()?.id || null, teile: {} };
            const jsonTeile = [];
            for (const id of ids) {
                if (this._signal.abgebrochen) throw new Abbruch();
                const t = teil(id);
                f.setzen(0, `${t.name} …`);
                const inhalt = await teilInhalt(t, teilen);
                if (!inhalt) continue;
                const start = blobs.length;
                const daten = await serialisieren(inhalt, blobs, { teilen });
                const groesseTeil = groesse(inhalt);
                manifest.teile[id] = { groesse: groesseTeil, anzahl: inhalt.datensaetze?.length ?? inhalt.verlauf?.length ?? null, blobs: [start, blobs.length] };
                jsonTeile.push([`teile/${id}.json`, JSON.stringify(daten)]);
            }
            const gesamt = blobs.reduce((s, b) => s + b.size, 0) + jsonTeile.reduce((s, [, j]) => s + j.length, 0);
            let fertig = 0;
            const weiter = n => { fertig += n; f.setzen(fertig / Math.max(1, gesamt), `${mb(fertig)} von ${mb(gesamt)}`); };
            f.setzen(0, '', 'Packe die .astrie-Datei …');
            if (dazu?.manifest) Object.assign(manifest, dazu.manifest);
            await zip.hinzufuegen('manifest.json', JSON.stringify(manifest, null, 1));
            for (const [name, json] of jsonTeile) await zip.hinzufuegen(name, json, weiter);
            for (let i = 0; i < blobs.length; i++) await zip.hinzufuegen(`blobs/${i}`, blobs[i], weiter);
            for (const { pfad, blob } of dazu?.dateien || []) await zip.hinzufuegen(pfad, blob);
            const datei = zip.abschliessen();
            const name = `astrie-${(manifest.von || 'sicherung').replace(/[^\w\-äöüÄÖÜß]+/g, '_').slice(0, 30)}-${new Date().toISOString().slice(0, 10)}${teilen ? '-teilen' : ''}.astrie`;
            return { datei, name };
        },

        _fertig(titel, text, fehler = false, knoepfe = []) {
            const d = this._d;
            if (!d) return;
            d.inhalt.replaceChildren();
            const box = el('div', `Sg-ergebnis${fehler ? ' fehler' : ''}`);
            box.append(el('b', '', titel), el('p', '', text));
            d.inhalt.append(box);
            d.fuss.replaceChildren(...knoepfe, this._knopf(knoepfe.length ? 'Später' : 'Schließen', knoepfe.length ? 'leise' : 'haupt', () => this._abbrechenOderSchliessen()));
        },

        // ------------------------------------------------------------------ Import

        async importieren(datei) {
            if (!datei) {
                const input = el('input');
                input.type = 'file';
                input.accept = '.astrie,application/zip';
                input.addEventListener('change', () => { if (input.files?.[0]) this.importieren(input.files[0]); });
                input.click();
                return;
            }
            const d = this._dialog('Sicherung importieren', datei.name || 'Sicherung');
            d.inhalt.append(el('p', 'Sg-leise', 'Lese das Inhaltsverzeichnis … (es wird noch nichts gespeichert)'));
            let leser, manifest;
            try {
                leser = await new ZipLeser(datei).oeffnen();
                manifest = await leser.json('manifest.json');
                // Ein geteiltes Setup (Setup_teilen.js) hat sein eigenes Sicherheits-Popup
                if (manifest?.format === 'astrie-setup' && window.SetupTeilen) return window.SetupTeilen.ausDatei(leser, manifest, datei);
                if (manifest?.format === 'astrie-setup-geschuetzt' && window.SetupTeilen) return window.SetupTeilen.ausGeschuetzt(leser, manifest, datei);
                if (manifest?.format !== FORMAT) throw new Error('In dieser Datei fehlt das AstrieOS-Manifest.');
                if (manifest.version > VERSION) throw new Error('Diese Sicherung stammt von einer neueren AstrieOS-Version.');
            } catch (fehler) {
                return this._fertig('Das hat nicht geklappt', fehler.message || 'Die Datei konnte nicht gelesen werden.', true);
            }
            const teile = TEILE.filter(t => manifest.teile?.[t.id]);
            const gesamt = teile.reduce((s, t) => s + (manifest.teile[t.id].groesse || 0), 0);
            const zustand = {
                modus: 'zusammen',
                gewaehlt: new Set(teile.filter(t => !t.code && !(gesamt > GROSS && manifest.teile[t.id].groesse > GROSS / 2)).map(t => t.id))
            };
            let frei = null;
            try {
                const s = await navigator.storage?.estimate?.();
                if (s?.quota) frei = Math.max(0, s.quota - (s.usage || 0));
            } catch { frei = null; }

            const eigenes = manifest.kontoId && manifest.kontoId === aktivesKonto()?.id;
            d.titel.querySelector('span').textContent = `${manifest.art === 'backup' ? 'Komplettes Backup' : 'Zum Teilen'} von „${manifest.von || '?'}“ · ${new Date(manifest.erstellt).toLocaleDateString((window.Sprache?.locale || 'de-DE'), { day: 'numeric', month: 'long', year: 'numeric' })} · ${mb(gesamt)}`;
            d.inhalt.replaceChildren();
            if (gesamt > GROSS) d.inhalt.append(Object.assign(el('div', 'Sg-warnung'), { innerHTML: T('⚠ Diese Sicherung ist groß: <b>{1}</b>. Große Teile sind erst abgewählt – nimm nur, was du brauchst.', mb(gesamt)) }));
            const liste = el('div', 'Sg-liste');
            const modus = el('div', 'Sg-modus');
            [['zusammen', 'Zusammenführen', 'Neues kommt dazu, Vorhandenes bleibt'], ['ersetzen', 'Ersetzen', 'Gewählte Teile werden durch die Sicherung ersetzt']].forEach(([id, name, info]) => {
                const k = el('button', 'Sg-preset');
                k.type = 'button';
                k.dataset.modus = id;
                k.append(el('b', '', name), el('span', '', info));
                k.addEventListener('click', () => { zustand.modus = id; zeichnen(); });
                modus.append(k);
            });
            const platz = el('div', 'Sg-platz');
            d.inhalt.append(liste, modus, platz);
            const summe = el('span', 'Sg-summe');
            const los = this._haltenKnopf('Importieren', () => this._importLos(leser, manifest, zustand));
            d.fuss.append(summe, this._knopf('Abbrechen', 'leise', () => this._abbrechenOderSchliessen()), los);

            const zeichnen = () => {
                modus.querySelectorAll('.Sg-preset').forEach(k => k.classList.toggle('an', k.dataset.modus === zustand.modus));
                liste.replaceChildren(...teile.map(t => {
                    const info = manifest.teile[t.id];
                    const zeile = el('label', `Sg-teil${t.code ? ' code' : ''}`);
                    const box = el('input');
                    box.type = 'checkbox';
                    box.checked = zustand.gewaehlt.has(t.id);
                    box.addEventListener('change', () => { box.checked ? zustand.gewaehlt.add(t.id) : zustand.gewaehlt.delete(t.id); zeichnen(); });
                    const text = el('span', 'Sg-teil-text');
                    const unter = t.code ? '⚠ Fremder Code – Mods kommen ausgeschaltet an, du entscheidest im Mod Loader.'
                        : t.id === 'konto' ? (eigenes ? 'Profil wird aktualisiert, dein Passwort bleibt.' : `Kommt als neues Konto „${manifest.von}“ dazu (ohne Passwort) – deins bleibt unberührt.`)
                            : `${t.info}${info.anzahl != null ? ` · ${info.anzahl === 1 ? T('1 Eintrag') : T('{1} Einträge', info.anzahl)}` : ''}`;
                    text.append(el('b', '', t.name), el('small', '', unter));
                    zeile.append(box, text, el('em', '', mb(info.groesse || 0)));
                    return zeile;
                }));
                const auswahl = teile.filter(t => zustand.gewaehlt.has(t.id)).reduce((s, t) => s + (manifest.teile[t.id].groesse || 0), 0);
                const zuViel = frei != null && auswahl > frei;
                summe.innerHTML = frei != null ? T('Ausgewählt: <b>{1}</b> · Frei: {2}', mb(auswahl), mb(frei)) : T('Ausgewählt: <b>{1}</b>', mb(auswahl));
                platz.innerHTML = frei != null ? `<div class="Sg-platz-balken"><i style="transform:scaleX(${Math.min(1, auswahl / Math.max(1, frei)).toFixed(3)})" class="${zuViel ? 'voll' : ''}"></i></div>
                    ${zuViel ? `<p class="Sg-fehler">${T('Dafür fehlen {1}. Wähl etwas ab oder mach Platz.', mb(auswahl - frei))}</p>` : ''}` : '';
                los.disabled = !zustand.gewaehlt.size || zuViel;
                los.classList.toggle('muss-halten', auswahl >= HALTEN_AB);
                los.querySelector('span').textContent = auswahl >= HALTEN_AB ? `Halten: ${mb(auswahl)} importieren` : 'Importieren';
            };
            zeichnen();
        },

        async _importLos(leser, manifest, zustand) {
            this._signal = { abgebrochen: false };
            this._laeuft = true;
            const f = this._fortschritt('Importiere …');
            try {
                const { ids, zusammenfassung } = await this._einspielen(leser, manifest, zustand, f);
                this._laeuft = false;
                ton('notification-done');
                window.dispatchEvent(new CustomEvent('astrie-sicherung', { detail: { art: 'import', teile: ids } }));
                const neuLaden = this._knopf('Jetzt neu laden', 'haupt', () => location.reload());
                this._fertig('Import fertig ✓', `${zusammenfassung.join(' · ')}. Lade AstrieOS neu, damit alles greift.${ids.includes('mods') ? ' Importierte Mods sind aus – schalte sie im Mod Loader an, wenn du ihnen vertraust.' : ''}`, false, [neuLaden]);
            } catch (fehler) {
                this._laeuft = false;
                if (fehler.abbruch) return this._fertig('Abgebrochen', `Neu Angelegtes wurde wieder entfernt (${fehler.entfernt || 0} Einträge).`);
                console.error('[Sicherung] Import fehlgeschlagen:', fehler);
                this._fertig('Import fehlgeschlagen', this._voll(fehler) ? 'Der Speicher ist voll. Neu Angelegtes wurde wieder entfernt.' : (fehler.message || String(fehler)), true);
            }
        },

        _voll: fehler => /quota/i.test(fehler?.name || '') || /quota/i.test(fehler?.message || ''),

        /**
         * Einspielen, ohne Oberfläche: { ids, zusammenfassung }. zustand: { gewaehlt: Set, modus: 'zusammen' | 'ersetzen' }.
         * Geht etwas schief, ist neu Angelegtes wieder weg, bevor der Fehler weitergeht.
         */
        async _einspielen(leser, manifest, zustand, f) {
            const angelegt = [];        // [dbName, store, id] – zum Aufräumen bei Abbruch
            const zusammenfassung = [];
            const ersetzen = zustand.modus === 'ersetzen';
            const ids = TEILE.filter(t => zustand.gewaehlt.has(t.id) && manifest.teile?.[t.id]).map(t => t.id);
            const gesamt = ids.reduce((s, id) => s + (manifest.teile[id].groesse || 0), 0);
            let fertig = 0;
            const konto = aktivesKonto();
            let zielKontoId = konto?.id || 'gast';
            try {
                for (const id of ids) {
                    if (this._signal.abgebrochen) throw new Abbruch();
                    const t = teil(id);
                    f.setzen(fertig / Math.max(1, gesamt), `${t.name} …`);
                    const roh = await leser.json(`teile/${id}.json`);
                    if (!roh) continue;
                    // Datensätze erst beim Schreiben auspacken, einen nach dem anderen: Eine große Bibliothek läge sonst ganz im Speicher
                    const { datensaetze: rohSaetze, ...ohneSaetze } = roh;
                    const inhalt = await deserialisieren(ohneSaetze, leser, 'blobs/');
                    if (t.db) {
                        const [dbName, store] = t.db;
                        const saetze = Array.isArray(rohSaetze) ? rohSaetze : [];
                        // gehört dem Konto aus der Sicherung (oder neu angelegt) – sonst dem aktiven
                        const besitzer = manifest.kontoId && (ns()?.getAlleKonten?.() || []).some(k => k.id === manifest.kontoId) ? manifest.kontoId : zielKontoId;
                        const auspacken = async rohSatz => {
                            const satz = await deserialisieren(rohSatz, leser, 'blobs/');
                            if (id === 'mods') return { ...satz, aktiv: false, aktualisiertAm: Date.now() }; // neuer Stand: ein alter An/Aus-Eintrag im Mod-Kern gilt nicht mehr
                            // Die Ereignisse einer Beatmap teilen sich ihre Noten; in der Sicherung steht jede nur beim ersten Mal, danach
                            // null. Als alte Fassung markiert liest Osu.upgradeTrack sie beim Abspielen neu aus der .osu-Datei
                            if (satz.beatmap) satz.beatmap.version = 1;
                            return id === 'dateien' ? { ...satz, accountId: besitzer } : satz;
                        };
                        // Neu Angelegtes wird sofort vermerkt – so kann ein Abbruch mitten im Teil aufräumen
                        const neu = await this._schreiben(dbName, store, saetze, auspacken, ersetzen, n => {
                            fertig += n;
                            f.setzen(fertig / Math.max(1, gesamt), T('{1}: {2} von {3}', T(t.name), mb(fertig), mb(gesamt)));
                        }, id === 'dateien' ? e => e.accountId === besitzer : null, k => angelegt.push([dbName, store, k]), rohSatz => this._rohGroesse(rohSatz, leser));
                        // Vorschaubilder gehören zu ihrem Hintergrund und zählen nicht extra
                        const anzahl = id === 'hintergruende' ? neu.filter(k => !/_(vorschau|web|web_klein|web_nutzer)$/.test(k)).length : neu.length;
                        zusammenfassung.push(ersetzen ? T('{1}: {2} neu, Rest ersetzt', T(t.name), anzahl) : T('{1}: {2} neu', T(t.name), anzahl));
                        if (id === 'hintergruende') this._hintergruendeListe(inhalt, ersetzen);
                    }
                    if (inhalt.einstellungen) {
                        // Werte aus der Sicherung gelten; „Ersetzen“ entfernt zusätzlich, was dort fehlt (nur in diesem Teil)
                        const alt = lsLesen(LS.einstellungen) || {};
                        const basis = ersetzen ? Object.fromEntries(Object.entries(alt).filter(([k]) => SCHLUESSEL_TEIL(k) !== id)) : alt;
                        const erlaubt = Object.fromEntries(Object.entries(inhalt.einstellungen).filter(([k]) => SCHLUESSEL_TEIL(k) === id));
                        lsSchreiben(LS.einstellungen, { ...basis, ...erlaubt });
                        if (id === 'einstellungen' || id === 'browser') zusammenfassung.push(T('{1}: übernommen', T(t.name)));
                    }
                    if (id === 'konto' && inhalt.konto) zielKontoId = this._kontoImport(inhalt.konto, manifest, ersetzen, zusammenfassung) || zielKontoId;
                    if (id === 'konto' && manifest.art === 'backup' && inhalt.freunde?.length && inhalt.konto?.id && window.Freunde?.ausSicherung) {
                        const n = await Freunde.ausSicherung(inhalt.konto.id, inhalt.freunde);
                        if (n) zusammenfassung.push(n === 1 ? T('1 Freund ist zurück') : T('{1} Freunde sind zurück', n));
                    }
                    if (id === 'profilbild') this._profilbildImport(inhalt, manifest, zusammenfassung);
                    if (id === 'erfolge') this._erfolgeImport(inhalt, manifest, ersetzen, zusammenfassung);
                    if (id === 'benachrichtigungen') this._benachrichtigungenImport(inhalt.verlauf || [], ersetzen, zusammenfassung);
                    if (!t.db) { fertig += manifest.teile[id].groesse || 0; f.setzen(fertig / Math.max(1, gesamt)); }
                }
                return { ids, zusammenfassung };
            } catch (fehler) {
                // Aufräumen: was in diesem Import neu angelegt wurde, wieder entfernen
                f.setzen(1, 'Räume auf …');
                await this._aufraeumen(angelegt);
                fehler.entfernt = angelegt.length;
                throw fehler;
            }
        },

        /** Datensätze schreiben. Gibt die IDs zurück, die vorher NICHT da waren (für Abbruch). */
        async _schreiben(dbName, store, saetze, auspacken, ersetzen, fortschritt, nurDiese, beiNeu = () => {}, rohGroesse = groesse) {
            const db = await dbOeffnen(dbName);
            const neu = [];
            try {
                const key = DBS[dbName].stores[store].keyPath || 'id';
                const vorhanden = new Set(await vorgang(db, store, 'readonly', os => {
                    const a = os.getAllKeys();
                    return new Promise(r => { a.onsuccess = () => r(a.result || []); a.onerror = () => r([]); });
                }).then(p => p));
                for (const rohSatz of saetze) {
                    if (this._signal.abgebrochen) throw new Abbruch();
                    const id = rohSatz?.[key];
                    if (id == null) continue;
                    const da = vorhanden.has(id);
                    if (da && !ersetzen) { fortschritt(rohGroesse(rohSatz)); continue; }
                    const satz = await auspacken(rohSatz);
                    await vorgang(db, store, 'readwrite', os => os.put(satz));
                    if (!da) { neu.push(id); beiNeu(id); }
                    fortschritt(groesse(satz));
                }
                if (ersetzen) {
                    // Was nicht in der Sicherung ist, fliegt raus (bei Dateien nur die des Ziel-Kontos)
                    const behalten = new Set(saetze.map(s => s[key]));
                    const alle = await vorgang(db, store, 'readonly', os => {
                        const a = os.getAll();
                        return new Promise(r => { a.onsuccess = () => r(a.result || []); a.onerror = () => r([]); });
                    });
                    const weg = alle.filter(s => !behalten.has(s[key]) && (!nurDiese || nurDiese(s))).map(s => s[key]);
                    if (weg.length) await vorgang(db, store, 'readwrite', os => weg.forEach(k => os.delete(k)));
                }
            } finally { db.close(); }
            return neu;
        },

        /** Größe eines noch nicht ausgepackten Satzes, aus dem Verzeichnis der Datei. */
        _rohGroesse(wert, leser) {
            if (wert == null) return 0;
            if (typeof wert !== 'object') return groesse(wert);
            const nr = wert.$blob ?? wert.$puffer;
            if (typeof nr === 'number') return leser.eintraege.get(`blobs/${nr}`)?.groesseU || 0;
            return Object.values(wert).reduce((s, v) => s + this._rohGroesse(v, leser), 0);
        },

        async _aufraeumen(angelegt) {
            const nachDb = new Map();
            angelegt.forEach(([db, store, id]) => {
                const k = `${db}|${store}`;
                if (!nachDb.has(k)) nachDb.set(k, []);
                nachDb.get(k).push(id);
            });
            for (const [k, ids] of nachDb) {
                const [dbName, store] = k.split('|');
                try {
                    const db = await dbOeffnen(dbName);
                    await vorgang(db, store, 'readwrite', os => ids.forEach(id => os.delete(id)));
                    db.close();
                } catch (fehler) { console.warn('[Sicherung] Aufräumen unvollständig:', fehler); }
            }
        },

        _hintergruendeListe(inhalt, ersetzen) {
            const alt = lsLesen(LS.hintergruende) || [];
            const neu = Array.isArray(inhalt.liste) ? inhalt.liste : [];
            const ids = new Set(neu.map(w => w?.id));
            lsSchreiben(LS.hintergruende, ersetzen ? neu : [...alt.filter(w => !ids.has(w?.id)), ...neu]);
        },

        _kontoImport(konto, manifest, ersetzen, zusammenfassung) {
            const S = ns();
            if (!S || !konto?.id) return null;
            const konten = S.getAlleKonten();
            const vorhanden = konten.find(k => k.id === konto.id);
            const felder = { farbe: konto.farbe || '', desktop: konto.desktop || '', passwortHinweis: '' };
            if (vorhanden) {
                // Eigenes Konto: Profil aktualisieren, Passwort und Hinweis bleiben
                const name = konten.some(k => k.id !== konto.id && k.username === konto.username) ? vorhanden.username : konto.username;
                S.aktualisiereKonto(vorhanden.id, { username: name, farbe: felder.farbe, desktop: felder.desktop });
                zusammenfassung.push(`Konto „${name}“ aktualisiert`);
                return vorhanden.id;
            }
            // Fremdes Konto: kommt dazu – mit freiem Namen, ohne Passwort, überschreibt nichts
            let name = String(konto.username || 'Gast!').slice(0, 24);
            for (let n = 2; konten.some(k => k.username === name); n++) name = `${String(konto.username).slice(0, 20)} (${n})`;
            const neu = { id: konto.id, username: name, profilbildUrl: '/Res/Bild/Logo/AddText_07-03-07.27.32.png', bannerUrl: '/Res/Bild/Hintergrund/Default-Banner.png', createdAt: konto.createdAt || new Date().toISOString() };
            if (felder.farbe) neu.farbe = felder.farbe;
            if (felder.desktop) neu.desktop = felder.desktop;
            lsSchreiben(LS.konten, [...konten, neu]);
            window.dispatchEvent(new CustomEvent('astrie-account-changed', { detail: { kontoId: S.getAktiveKontoId() } }));
            zusammenfassung.push(`Neues Konto „${name}“ (ohne Passwort)`);
            return neu.id;
        },

        /** Konto, zu dem die Sicherung gehört – nur wenn es hier existiert (eigenes oder gerade importiertes). */
        _kontoDerSicherung(manifest) {
            const konten = ns()?.getAlleKonten?.() || [];
            return manifest.kontoId && konten.some(k => k.id === manifest.kontoId) ? manifest.kontoId : null;
        },

        _profilbildImport(inhalt, manifest, zusammenfassung) {
            const S = ns();
            // Fremde Sicherung ohne „Konto“: nie das eigene Profilbild überschreiben
            const id = this._kontoDerSicherung(manifest);
            if (!id) { zusammenfassung.push('Profilbild übersprungen (gehört zu einem anderen Konto – nimm „Konto“ mit dazu)'); return; }
            const upd = {};
            if (typeof inhalt.profilbildUrl === 'string') upd.profilbildUrl = inhalt.profilbildUrl;
            if (typeof inhalt.bannerUrl === 'string') upd.bannerUrl = inhalt.bannerUrl;
            if (S.aktualisiereKonto(id, upd)) zusammenfassung.push('Profilbild & Banner übernommen');
        },

        _erfolgeImport(inhalt, manifest, ersetzen, zusammenfassung) {
            const S = ns();
            // Erfolge gehören zu ihrem Konto – fremde nie ins eigene mischen
            const id = this._kontoDerSicherung(manifest);
            if (!id) { zusammenfassung.push('Erfolge übersprungen (gehören zu einem anderen Konto – nimm „Konto“ mit dazu)'); return; }
            const aktiv = id === S.getAktiveKontoId() && window.UserStatus?.data;
            const alt = aktiv ? window.UserStatus.data : (lsLesen(LS.status + id) || {});
            const neu = inhalt.status || { achievements: inhalt.achievements || {} };
            let ergebnis;
            if (ersetzen) ergebnis = { ...alt, ...neu, achievements: { ...(neu.achievements || {}) } };
            else {
                // Zusammenführen: Zahlen → Maximum, Erfolge → beide, Tage/Titel → Maximum je Eintrag
                ergebnis = { ...alt };
                Object.entries(neu).forEach(([k, v]) => {
                    if (typeof v === 'number') ergebnis[k] = Math.max(Number(alt[k]) || 0, v);
                    else if (k === 'achievements') ergebnis.achievements = { ...(alt.achievements || {}), ...v, ...(alt.achievements || {}) };
                    else if ((k === 'aktivProTag' || k === 'musikTitel') && v && typeof v === 'object') {
                        ergebnis[k] = { ...(alt[k] || {}) };
                        Object.entries(v).forEach(([x, n]) => { ergebnis[k][x] = Math.max(ergebnis[k][x] || 0, n); });
                    } else if (Array.isArray(v)) ergebnis[k] = [...new Set([...(alt[k] || []), ...v])];
                    else if (!(k in alt)) ergebnis[k] = v;
                });
            }
            ergebnis.sessionStartActiveMilliseconds = Number(ergebnis.activeMilliseconds) || 0;
            if (aktiv) {
                Object.assign(window.UserStatus.data, ergebnis);
                window.UserStatus._save?.();
            } else lsSchreiben(LS.status + id, ergebnis);
            zusammenfassung.push(`Erfolge: ${Object.keys(ergebnis.achievements || {}).length} freigeschaltet`);
        },

        _benachrichtigungenImport(verlauf, ersetzen, zusammenfassung) {
            const B = window.Benachrichtigungen;
            const alt = B?.verlauf || lsLesen(LS.benachrichtigungen) || [];
            const ids = new Set(alt.map(e => e?.id));
            const neu = ersetzen ? verlauf : [...alt, ...verlauf.filter(e => !ids.has(e?.id))];
            neu.sort((a, b) => String(b?.zeit || '').localeCompare(String(a?.zeit || '')));
            const liste = neu.slice(0, B?.MAX_VERLAUF || 60);
            if (B) { B.verlauf = liste; B._speichern?.(); B.render?.(); } else lsSchreiben(LS.benachrichtigungen, liste);
            zusammenfassung.push(`Benachrichtigungen: ${liste.length}`);
        },

        /** Teile mit Größe in Byte, einer nach dem anderen (die Hülle zeigt sie, während noch gemessen wird). */
        async *_messen() {
            for (const t of TEILE) {
                let bytes = 0;
                try { const inhalt = await teilInhalt(t, false); bytes = inhalt ? groesse(inhalt) : 0; } catch { /* zählt als leer */ }
                yield { id: t.id, bytes };
            }
        },
        _privatGezaehlt: privatGezaehlt,

        // Für Tests und andere Module
        _ZipSchreiber: ZipSchreiber,
        _ohneExif: ohneExif,
        _ZipLeser: ZipLeser
    };

    window.Sicherung = Sicherung;

    // Einstellungen → Allgemein → Daten
    const knoepfeBinden = () => {
        document.querySelector('[data-sicherung-export]')?.addEventListener('click', () => Sicherung.exportieren());
        document.querySelector('[data-sicherung-import]')?.addEventListener('click', () => Sicherung.importieren());
    };
    if (document.querySelector('[data-sicherung-export]')) knoepfeBinden();
    document.addEventListener('settings-template-ready', knoepfeBinden, { once: true });

    // .astrie auf ein offenes Nutzercenter oder den Dialog ziehen
    document.addEventListener('dragover', event => {
        if (!event.target.closest?.('.On, .Sg') || ![...(event.dataTransfer?.types || [])].includes('Files')) return;
        event.preventDefault();
    });
    document.addEventListener('drop', event => {
        if (!event.target.closest?.('.On, .Sg')) return;
        const datei = [...(event.dataTransfer?.files || [])].find(f => /\.astrie$/i.test(f.name));
        if (!datei) return;
        event.preventDefault();
        event.stopPropagation();
        Sicherung.importieren(datei);
    }, true);
})();
