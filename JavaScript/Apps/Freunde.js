/* Freunde per Schlüssel – ohne Konto, ohne Server.
 *
 * Jedes AstrieOS-Konto bekommt zwei Schlüsselpaare (WebCrypto, P-256): eins zum Signieren (ECDSA), eins zum
 * Verschlüsseln (ECDH). Die privaten Schlüssel liegen in IndexedDB und lassen sich nicht auslesen – auch nicht von Mods.
 * Der „Freundes-Code“ enthält nur die beiden öffentlichen Schlüssel und den Namen (als QR-Code oder Link #freund=…).
 *
 * Wozu:
 *   - Setup teilen → „Bestimmte Leute“: das Setup wird nur für die gewählten Freunde verschlüsselt und signiert.
 *   - Zusammen gestalten: Freunde weisen sich über die direkte Verbindung aus und kommen ohne Klopfen rein.
 *
 * Gegen Fremde dazwischen: 4 Symbole aus dem Schlüssel – auf beiden Bildschirmen vergleichen.
 */
(function () {
    'use strict';

    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const S = () => window.Sicherung;
    const ns = () => window.Nutzerspeicher;

    const DB = 'astrieos_freunde';
    const STORE = 'schluessel';
    const LISTE = 'astrieos_freunde_';
    const AUTO = 'astrieos_freunde_auto';
    const KARTE = 'astrie-freund';
    const LINK = '#freund=';
    const GESCHUETZT = 'astrie-setup-geschuetzt';
    const MAX_FREUNDE = 200;
    // In der App ist location.origin eine Adresse, die es nur dort gibt: Links brauchen die öffentliche (Nativ.js)
    const adresse = () => window.AstrieNativ?.ADRESSE || location.origin;

    const enc = new TextEncoder();
    const b64 = bytes => {
        const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        let s = '';
        for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    };
    const unb64 = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
    const sha = async d => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof d === 'string' ? enc.encode(d) : d));
    const kontoId = () => ns()?.getAktiveKontoId?.() || 'gast';
    const kontoName = () => String(ns()?.getAktivesKonto?.()?.username || T('Gast')).replace(/!$/, '').slice(0, 32) || T('Gast');
    const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };
    const ECDH = { name: 'ECDH', namedCurve: 'P-256' };

    // ------------------------------------------------------------------ IndexedDB (private Schlüssel)

    let dbVersprechen = null;
    const db = () => {
        if (!dbVersprechen) {
            dbVersprechen = new Promise((ok, nein) => {
                const r = indexedDB.open(DB, 1);
                r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'konto' }); };
                r.onsuccess = () => ok(r.result);
                r.onerror = () => nein(r.error);
            });
        }
        return dbVersprechen;
    };
    const idb = async (art, wert) => {
        const d = await db();
        return new Promise((ok, nein) => {
            const tx = d.transaction(STORE, art === 'get' ? 'readonly' : 'readwrite');
            const r = art === 'get' ? tx.objectStore(STORE).get(wert) : tx.objectStore(STORE).put(wert);
            r.onsuccess = () => ok(r.result);
            r.onerror = () => nein(r.error);
        });
    };

    // ------------------------------------------------------------------ Karten (öffentlicher Teil)

    const rohOk = r => r instanceof Uint8Array && r.length === 65 && r[0] === 4;

    async function kartenId(s, d) {
        const a = unb64(s), b = unb64(d);
        const alles = new Uint8Array(a.length + b.length);
        alles.set(a);
        alles.set(b, a.length);
        return hex(await sha(alles)).slice(0, 32);
    }

    /** Prüft eine fremde Karte und gibt sie sauber zurück (mit id) – oder null. */
    async function kartePruefen(k) {
        try {
            if (!k || typeof k !== 'object' || (k.f && k.f !== KARTE)) return null;
            if (!rohOk(unb64(k.s)) || !rohOk(unb64(k.d))) return null;
            const n = String(k.n || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 32) || '?';
            return { f: KARTE, v: 1, n, s: String(k.s), d: String(k.d), id: await kartenId(k.s, k.d) };
        } catch { return null; }
    }

    const symbole = id => [0, 1, 2, 3].map(i => parseInt(String(id || '0000')[i], 16) || 0);

    // ------------------------------------------------------------------ Kern

    const Freunde = {
        GESCHUETZT,
        symbole,
        _s: null,
        _fuer: null,

        /** Eigene Schlüssel (pro Konto, beim ersten Mal erzeugt). */
        async schluessel() {
            const k = kontoId();
            if (this._s && this._fuer === k) return this._s;
            let s = await idb('get', k).catch(() => null);
            if (!s?.sign?.privateKey || !s?.dh?.privateKey) {
                const sign = await crypto.subtle.generateKey(ECDSA, false, ['sign', 'verify']);
                const dh = await crypto.subtle.generateKey(ECDH, false, ['deriveBits']);
                s = { konto: k, sign, dh, seit: Date.now() };
                await idb('put', s).catch(fehler => console.warn('[Freunde] Schlüssel nicht gespeichert:', fehler));
            }
            const sRoh = b64(await crypto.subtle.exportKey('raw', s.sign.publicKey));
            const dRoh = b64(await crypto.subtle.exportKey('raw', s.dh.publicKey));
            this._s = { ...s, karte: { f: KARTE, v: 1, s: sRoh, d: dRoh }, id: await kartenId(sRoh, dRoh) };
            this._fuer = k;
            return this._s;
        },

        async meineKarte() {
            const s = await this.schluessel();
            return { ...s.karte, n: kontoName(), id: s.id };
        },

        async meinLink() {
            const k = await this.meineKarte();
            // Kompakt für den QR-Code: [Version 1][65 Byte Signier-Schlüssel][65 Byte Verschlüssel-Schlüssel][Name UTF-8]
            const name = enc.encode(k.n).slice(0, 64);
            const bytes = new Uint8Array(131 + name.length);
            bytes[0] = 1;
            bytes.set(unb64(k.s), 1);
            bytes.set(unb64(k.d), 66);
            bytes.set(name, 131);
            return `${adresse()}/${LINK}${b64(bytes)}`;
        },

        async linkLesen(text) {
            const m = String(text || '').trim().match(/#freund=([A-Za-z0-9_-]+)/);
            if (!m) throw new Error(T('Das ist kein Freundes-Code.'));
            let roh;
            try {
                const b = unb64(m[1]);
                if (b[0] > 1) throw Object.assign(new Error(T('Dieser Freundes-Code stammt von einer neueren AstrieOS-Version.')), { neuer: true });
                if (b[0] !== 1 || b.length < 131) throw new Error('kaputt');
                roh = { f: KARTE, v: 1, s: b64(b.subarray(1, 66)), d: b64(b.subarray(66, 131)), n: new TextDecoder().decode(b.subarray(131)) };
            } catch (f) { throw f.neuer ? f : new Error(T('Der Freundes-Code ist kaputt.')); }
            const k = await kartePruefen(roh);
            if (!k) throw new Error(T('Der Freundes-Code ist kaputt.'));
            return k;
        },

        kartePruefen,

        async signieren(text) {
            const s = await this.schluessel();
            return b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, s.sign.privateKey, enc.encode(text)));
        },

        async pruefen(karte, text, sig) {
            try {
                const key = await crypto.subtle.importKey('raw', unb64(karte.s), ECDSA, false, ['verify']);
                return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(sig), enc.encode(text));
            } catch { return false; }
        },

        /** Ausweis im Raum: unterschreibt, wer am anderen Ende genau dieser Leitung sitzt. */
        async ausweis(text) {
            const k = await this.meineKarte();
            return { karte: { f: k.f, v: 1, n: k.n, s: k.s, d: k.d }, sig: await this.signieren(text) };
        },

        async ausweisPruefen(karte, text, sig) {
            const k = await kartePruefen(karte);
            if (!k || typeof sig !== 'string') return null;
            if (k.id === (await this.schluessel()).id) return null; // jemand gibt sich als ich aus
            return (await this.pruefen(k, text, sig)) ? k : null;
        },

        // -------------------------------------------------- Liste

        liste() {
            try {
                const l = JSON.parse(localStorage.getItem(LISTE + kontoId()) || '[]');
                return Array.isArray(l) ? l.filter(f => f && /^[0-9a-f]{32}$/.test(f.id)) : [];
            } catch { return []; }
        },

        _speichern(l) {
            try { localStorage.setItem(LISTE + kontoId(), JSON.stringify(l.slice(0, MAX_FREUNDE))); }
            catch {
                // Speicher voll: zuerst die Bildchen opfern
                localStorage.setItem(LISTE + kontoId(), JSON.stringify(l.slice(0, MAX_FREUNDE).map(f => ({ ...f, bild: null }))));
            }
            window.dispatchEvent(new CustomEvent('astrie-freunde'));
        },

        finden(id) { return this.liste().find(f => f.id === id) || null; },

        async hinzufuegen(karte, { bild = null } = {}) {
            const k = await kartePruefen(karte);
            if (!k) throw new Error(T('Der Freundes-Code ist kaputt.'));
            if (k.id === (await this.schluessel()).id) throw new Error(T('Das ist dein eigener Code.'));
            const l = this.liste().filter(f => f.id !== k.id);
            const alt = this.finden(k.id);
            l.unshift({ id: k.id, n: k.n, s: k.s, d: k.d, seit: alt?.seit || Date.now(), gesehen: Date.now(), bild: (await bildKlein(bild)) || alt?.bild || null });
            this._speichern(l);
            return l[0];
        },

        /** Freund wiedergesehen (z. B. im Raum): Name und Bildchen auffrischen. */
        async gesehen(id, { n, bild } = {}) {
            const l = this.liste();
            const f = l.find(x => x.id === id);
            if (!f) return;
            if (n) f.n = String(n).slice(0, 32);
            const klein = await bildKlein(bild);
            if (klein) f.bild = klein;
            f.gesehen = Date.now();
            this._speichern(l);
        },

        /** Freunde aus einer Sicherung zum Konto dazulegen. Jede Karte wird geprüft, wer schon da ist, bleibt. Gibt die Anzahl der neuen zurück. */
        async ausSicherung(konto, liste) {
            const key = LISTE + konto;
            let da;
            try { da = JSON.parse(localStorage.getItem(key) || '[]'); } catch { da = []; }
            if (!Array.isArray(da)) da = [];
            const zeit = z => (Number.isFinite(z) && z > 0 && z <= Date.now() ? z : Date.now());
            let neu = 0;
            for (const f of (Array.isArray(liste) ? liste : []).slice(0, MAX_FREUNDE)) {
                const k = await kartePruefen(f && { n: f.n, s: f.s, d: f.d });
                if (!k || da.length >= MAX_FREUNDE || da.some(x => x?.id === k.id)) continue;
                const bild = typeof f.bild === 'string' && f.bild.length < 40000 && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(f.bild) ? f.bild : null;
                da.push({ id: k.id, n: k.n, s: k.s, d: k.d, seit: zeit(f.seit), gesehen: zeit(f.gesehen), bild });
                neu++;
            }
            if (neu) {
                localStorage.setItem(key, JSON.stringify(da));
                window.dispatchEvent(new CustomEvent('astrie-freunde'));
            }
            return neu;
        },

        entfernen(id) { this._speichern(this.liste().filter(f => f.id !== id)); },

        autoRein() { return localStorage.getItem(AUTO) !== 'aus'; },
        autoReinSetzen(an) { localStorage.setItem(AUTO, an ? 'an' : 'aus'); },

        // -------------------------------------------------- Verschlüsseln für bestimmte Leute

        async _kek(meinPrivat, fremdD, von, an, salt) {
            const pub = await crypto.subtle.importKey('raw', unb64(fremdD), ECDH, false, []);
            const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, meinPrivat, 256);
            const hk = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
            return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(`astrie-freund-v1|${von}|${an}`) },
                hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        },

        _signText(kopf, hash) {
            return JSON.stringify([GESCHUETZT, kopf.version, kopf.name, kopf.erstellt, kopf.karte.n, kopf.karte.s, kopf.karte.d, kopf.iv, kopf.empfaenger, hash]);
        },

        /** Verschlüsselt einen Blob für die Freunde mit diesen IDs (und mich selbst). Gibt { kopf, inhalt } zurück. */
        async einpacken(blob, ids, name) {
            const s = await this.schluessel();
            const ich = await this.meineKarte();
            const ziele = [{ id: s.id, d: s.karte.d }];
            for (const id of ids) {
                const f = this.finden(id);
                if (f && !ziele.some(z => z.id === f.id)) ziele.push({ id: f.id, d: f.d });
            }
            const roh = crypto.getRandomValues(new Uint8Array(32));
            const key = await crypto.subtle.importKey('raw', roh, 'AES-GCM', false, ['encrypt']);
            const iv = crypto.getRandomValues(new Uint8Array(12));
            const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await blob.arrayBuffer());
            const empfaenger = [];
            for (const z of ziele) {
                const salt = crypto.getRandomValues(new Uint8Array(16));
                const wiv = crypto.getRandomValues(new Uint8Array(12));
                const kek = await this._kek(s.dh.privateKey, z.d, s.id, z.id, salt);
                empfaenger.push({ id: z.id, s: b64(salt), i: b64(wiv), k: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: wiv }, kek, roh)) });
            }
            const kopf = {
                format: GESCHUETZT, version: 1, name: String(name || '').slice(0, 40), erstellt: new Date().toISOString(),
                karte: { f: KARTE, v: 1, n: ich.n, s: ich.s, d: ich.d }, iv: b64(iv), empfaenger, groesse: ct.byteLength
            };
            kopf.sig = await this.signieren(this._signText(kopf, hex(await sha(ct))));
            return { kopf, inhalt: new Blob([ct]), fuer: ziele.length - 1 };
        },

        /** Gegenstück: prüft die Signatur, sucht den eigenen Schlüssel und entschlüsselt. */
        async auspacken(kopf, inhalt) {
            if (kopf?.format !== GESCHUETZT) throw new Error(T('Das ist kein geschütztes Setup.'));
            if (Number(kopf.version) > 1) throw new Error(T('Dieses Setup stammt von einer neueren AstrieOS-Version.'));
            const absender = await kartePruefen(kopf.karte);
            if (!absender || !Array.isArray(kopf.empfaenger) || kopf.empfaenger.length > MAX_FREUNDE + 1) throw new Error(T('Die Datei ist kaputt.'));
            const ct = await inhalt.arrayBuffer();
            if (!(await this.pruefen(absender, this._signText(kopf, hex(await sha(ct))), kopf.sig))) {
                throw new Error(T('Die Unterschrift passt nicht – die Datei wurde unterwegs verändert.'));
            }
            const s = await this.schluessel();
            const e = kopf.empfaenger.find(x => x?.id === s.id);
            if (!e) {
                const err = new Error(T('Dieses Setup ist nur für bestimmte Leute verschlüsselt – du bist nicht dabei.'));
                err.nichtFuerMich = true;
                err.absender = absender;
                throw err;
            }
            let plain;
            try {
                const kek = await this._kek(s.dh.privateKey, absender.d, absender.id, s.id, unb64(e.s));
                const roh = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(e.i) }, kek, unb64(e.k));
                const key = await crypto.subtle.importKey('raw', roh, 'AES-GCM', false, ['decrypt']);
                plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(kopf.iv) }, key, ct);
            } catch {
                throw new Error(T('Entschlüsseln ging nicht. Wurden deine Schlüssel neu erzeugt (anderes Gerät, Browserdaten gelöscht)?'));
            }
            return {
                blob: new Blob([plain]),
                absender: { ...absender, freund: this.finden(absender.id), ich: absender.id === s.id, fuer: kopf.empfaenger.length }
            };
        }
    };

    /** Bildchen für die Liste: 96 px WebP als data:-URL (aus einer beliebigen Bild-URL). */
    async function bildKlein(url) {
        if (!url || typeof url !== 'string') return null;
        try {
            const img = new Image();
            img.decoding = 'async';
            img.src = url;
            await img.decode();
            const c = document.createElement('canvas');
            c.width = c.height = 96;
            const x = c.getContext('2d');
            const m = Math.min(img.naturalWidth, img.naturalHeight);
            x.drawImage(img, (img.naturalWidth - m) / 2, (img.naturalHeight - m) / 2, m, m, 0, 0, 96, 96);
            const d = c.toDataURL('image/webp', 0.8);
            return d.length < 40000 ? d : null;
        } catch { return null; }
    }

    // ------------------------------------------------------------------ Oberfläche

    const el = (tag, klasse, text) => {
        const e = document.createElement(tag);
        if (klasse) e.className = klasse;
        if (text !== undefined && text !== null) e.textContent = text;
        return e;
    };
    const knopf = (text, klasse, fn) => {
        const k = el('button', klasse, text);
        k.type = 'button';
        if (fn) k.addEventListener('click', fn);
        return k;
    };
    const svg = pfad => `<svg viewBox="0 0 24 24" aria-hidden="true">${pfad}</svg>`;
    const ICON = {
        freund: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.4 3-5.2 6-5.2s5.4 1.8 6 5.2"/><path d="M19 8v6M16 11h6"/>'),
        schluessel: svg('<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>'),
        schild: svg('<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.3 7.5 9.5 4.3-1.2 7.5-4.9 7.5-9.5V6z"/><path d="m8.8 12.2 2.3 2.3 4.3-4.6"/>'),
        weg: svg('<path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>')
    };
    const symbolHtml = i => {
        const [name, pfad] = window.Zusammen?.SYMBOLE?.[i] || ['?', ''];
        return `<span class="Zm-sym" title="${T(name)}" aria-label="${T(name)}">${svg(pfad)}</span>`;
    };
    const symboleBox = (id, klein = false) => {
        const b = el('div', `Zm-symbole${klein ? ' Fr-klein' : ''}`);
        b.innerHTML = symbole(id).map(symbolHtml).join('');
        return b;
    };
    const farbeAus = id => `hsl(${parseInt(String(id).slice(0, 4), 16) % 360} 70% 68%)`;
    const avatar = f => {
        const a = el('span', `Zm-av${f.bild ? ' bild' : ''}`, f.bild ? '' : (f.n || '?').trim().charAt(0).toUpperCase());
        a.style.setProperty('--zm-av', farbeAus(f.id));
        if (f.bild) { const i = el('img'); i.src = f.bild; i.alt = ''; a.append(i); }
        return a;
    };
    const datum = z => { try { return new Date(z).toLocaleDateString(window.Sprache?.locale || 'de-DE', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };

    const FreundeUI = {
        async oeffnen() {
            if (!S() || !window.crypto?.subtle) return;
            const d = S()._dialog(T('Freunde'), T('Mit Schlüssel statt Konto – nur wer deinen Code hat, ist dein Freund'));
            d.huelle.classList.add('Zm', 'Fr');
            const ich = await Freunde.meineKarte();
            const link = await Freunde.meinLink();

            const mein = el('div', 'Fr-mein');
            const qr = el('canvas', 'Zm-qr');
            try { QR.zeichnen(qr, link, { stufe: 'L', px: 220 }); } catch { qr.hidden = true; }
            const rechts = el('div', 'Fr-mein-t');
            rechts.append(el('small', 'Zm-label', T('Dein Freundes-Code')), el('b', 'Fr-name', ich.n), symboleBox(ich.id),
                el('p', 'Zm-leise', T('Wer diesen Code scannt, kann dir verschlüsselte Setups schicken und kommt ohne Klopfen in deine Räume. Vergleicht dabei die 4 Symbole.')));
            const reihe = el('div', 'Zm-reihe');
            const kopieren = knopf(T('Link kopieren'), 'Sg-knopf', async () => {
                try { await navigator.clipboard.writeText(link); kopieren.textContent = T('Kopiert ✓'); } catch { /* egal */ }
            });
            reihe.append(kopieren);
            if (navigator.share) reihe.append(knopf(T('Teilen …'), 'Sg-knopf', () => navigator.share({ url: link, title: T('Freundes-Code von {1}', ich.n) }).catch(() => {})));
            rechts.append(reihe);
            mein.append(qr, rechts);

            const dazu = el('div', 'Zm-reihe Fr-dazu');
            dazu.append(
                knopf(T('Code scannen'), 'Sg-knopf haupt', () => window.ZusammenUI?.scannen?.()),
                knopf(T('Code einfügen'), 'Sg-knopf', () => this.einfuegen())
            );

            const liste = el('div', 'Zm-leute Fr-liste');
            const auto = el('label', 'Fr-auto');
            const box = el('input');
            box.type = 'checkbox';
            box.checked = Freunde.autoRein();
            box.addEventListener('change', () => Freunde.autoReinSetzen(box.checked));
            const at = el('span');
            at.append(el('b', '', T('Freunde ohne Klopfen reinlassen')), el('small', '', T('In „Zusammen gestalten“ – nur bei direkter Verbindung, die Unterschrift wird geprüft')));
            auto.append(box, at);

            d.inhalt.append(mein, dazu, el('small', 'Zm-label', T('Deine Freunde')), liste, auto);
            d.fuss.append(el('span', 'Sg-summe'), knopf(T('Fertig'), 'Sg-knopf haupt', () => S()._schliessen()));

            const malen = () => {
                const l = Freunde.liste();
                if (!l.length) {
                    liste.replaceChildren(el('p', 'Zm-leise Fr-leer', T('Noch keine Freunde. Scannt gegenseitig eure Codes – oder tippt im Raum bei jemandem auf „Freund werden“.')));
                    return;
                }
                liste.replaceChildren(...l.map(f => {
                    const r = el('div', 'Zm-person');
                    const t = el('div', 'Zm-person-t');
                    t.append(el('b', '', f.n), el('small', '', T('Freund seit {1}', datum(f.seit))));
                    const weg = knopf('', 'Sg-knopf klein Fr-weg', () => {
                        if (!weg.classList.contains('sicher')) { weg.classList.add('sicher'); weg.textContent = T('Wirklich entfernen?'); return; }
                        Freunde.entfernen(f.id);
                    });
                    weg.innerHTML = ICON.weg;
                    weg.title = T('Entfernen');
                    r.append(avatar(f), t, symboleBox(f.id, true), weg);
                    return r;
                }));
            };
            malen();
            const h = () => { if (S()._d !== d) { window.removeEventListener('astrie-freunde', h); return; } malen(); };
            window.addEventListener('astrie-freunde', h);
        },

        einfuegen() {
            const d = S()._dialog(T('Freundes-Code einfügen'), T('Den Link, den dein Freund dir geschickt hat'));
            d.huelle.classList.add('Zm', 'Fr');
            const feld = el('textarea', 'Zm-feld');
            feld.rows = 4;
            feld.placeholder = `${adresse()}/#freund=…`;
            const fehler = el('small', 'Zm-fehler');
            d.inhalt.append(feld, fehler);
            d.fuss.append(el('span', 'Sg-summe'), knopf(T('Abbrechen'), 'Sg-knopf', () => S()._schliessen()), knopf(T('Weiter'), 'Sg-knopf haupt', async () => {
                try { this.annehmenFragen(await Freunde.linkLesen(feld.value)); } catch (f) { fehler.textContent = f.message; }
            }));
            window.setTimeout(() => feld.focus(), 50);
        },

        async linkOeffnen(text) {
            try { this.annehmenFragen(await Freunde.linkLesen(text)); }
            catch (f) { S()?._fertig?.(T('Das hat nicht geklappt'), f.message, true); }
        },

        /** „{1} als Freund hinzufügen?“ – mit den 4 Symbolen zum Vergleichen. */
        async annehmenFragen(karte, { bild = null, fertig = null } = {}) {
            const k = await kartePruefen(karte);
            const ich = await Freunde.meineKarte();
            if (!k) return;
            if (k.id === ich.id) return S()._fertig(T('Das bist du'), T('Das ist dein eigener Freundes-Code.'), true);
            const schon = Freunde.finden(k.id);
            const d = S()._dialog(schon ? T('{1} ist schon dein Freund', k.n) : T('{1} als Freund hinzufügen?', k.n), '');
            d.huelle.classList.add('Zm', 'Fr');
            const kopf = el('div', 'Fr-frage');
            kopf.append(avatar({ ...k, bild }), el('b', 'Fr-name', k.n));
            const vergleich = el('div', 'Fr-vergleich');
            vergleich.append(symboleBox(k.id), el('p', 'Zm-leise', T('Vergleicht diese 4 Symbole mit dem Bildschirm von {1} (Freunde → Dein Freundes-Code). Sind sie gleich, ist es wirklich {1}.', k.n)));
            const was = el('ul', 'Fr-was');
            [T('{1} kann dir Setups schicken, die nur du öffnen kannst', k.n), T('{1} kommt ohne Klopfen in deine Räume (abschaltbar)', k.n), T('Ihr seht nichts voneinander, solange ihr nichts schickt')]
                .forEach(x => was.append(el('li', '', x)));
            d.inhalt.append(kopf, vergleich, was);
            d.fuss.append(el('span', 'Sg-summe'), knopf(T('Abbrechen'), 'Sg-knopf', () => { S()._schliessen(); fertig?.(false); }),
                knopf(schon ? T('Aktualisieren') : T('Hinzufügen'), 'Sg-knopf haupt', async () => {
                    try {
                        await Freunde.hinzufuegen(k, { bild });
                        // Im Raum fügt die andere Seite mich gleich mit hinzu – sonst nachfragen, ob sie meinen Code auch scannt
                        if (fertig) { fertig(true); S()._schliessen(); } else this._fertig(k);
                    } catch (f) { S()._fertig(T('Das hat nicht geklappt'), f.message, true); }
                }));
        },

        async _fertig(k) {
            const d = S()._dialog(T('{1} ist jetzt dein Freund ✓', k.n), T('Und jetzt umgekehrt?'));
            d.huelle.classList.add('Zm', 'Fr');
            d.inhalt.append(el('p', 'Zm-leise', T('Damit {1} dir auch etwas schicken kann, muss {1} deinen Code scannen.', k.n)));
            d.fuss.append(el('span', 'Sg-summe'), knopf(T('Später'), 'Sg-knopf', () => S()._schliessen()), knopf(T('Meinen Code zeigen'), 'Sg-knopf haupt', () => this.oeffnen()));
        },

        // -------------------------------------------------- Setup teilen: Auswahl „Bestimmte Leute“

        /** Chips wie im Mockup: gewählte Freunde + Suchfeld. Gibt das Element zurück. */
        auswahl(gewaehlt, aenderung) {
            const box = el('div', 'Fr-wahl');
            const malen = () => {
                const l = Freunde.liste();
                box.replaceChildren();
                if (!l.length) {
                    const leer = el('div', 'Fr-wahl-leer');
                    leer.append(el('span', '', T('Noch keine Freunde – füge zuerst jemanden per Freundes-Code hinzu.')), knopf(T('Freunde öffnen'), 'Sg-knopf klein', () => this.oeffnen()));
                    box.append(leer);
                    return;
                }
                const chips = el('div', 'Fr-chips');
                l.forEach(f => {
                    const c = knopf('', `Fr-chip${gewaehlt.has(f.id) ? ' an' : ''}`, () => {
                        gewaehlt.has(f.id) ? gewaehlt.delete(f.id) : gewaehlt.add(f.id);
                        malen();
                        aenderung();
                    });
                    c.setAttribute('aria-pressed', gewaehlt.has(f.id) ? 'true' : 'false');
                    c.append(avatar(f), el('span', '', f.n));
                    chips.append(c);
                });
                box.append(chips);
            };
            malen();
            return box;
        }
    };

    window.Freunde = Freunde;
    window.FreundeUI = FreundeUI;

    // Einstellungen-Knopf [data-freunde]
    const binden = () => {
        document.querySelectorAll('[data-freunde]').forEach(k => {
            if (k.dataset.gebunden) return;
            k.dataset.gebunden = '1';
            k.addEventListener('click', () => FreundeUI.oeffnen());
        });
    };
    binden();
    document.addEventListener('settings-template-ready', binden);

    // Orbit-Befehl
    const befehl = () => {
        if (!window.Orbit?._befehle || Orbit._freundeBefehl) return;
        Orbit._freundeBefehl = true;
        const alt = Orbit._befehle;
        Orbit._befehle = function () {
            return [...alt.call(this), {
                titel: 'Freunde', unter: 'Freundes-Code zeigen, Freunde hinzufügen',
                icon: '/Res/Bild/Icon/EInstellungen/description_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
                worte: 'freunde freund schlüssel code friends key bestimmte leute', los: () => FreundeUI.oeffnen()
            }];
        };
    };

    // #freund=… nach der Anmeldung öffnen
    const gesperrt = () => {
        const g = document.querySelector('.Gretter-ui');
        return Boolean(g && (g.checkVisibility ? g.checkVisibility() : g.offsetWidth));
    };
    const start = () => {
        befehl();
        if (!location.hash.startsWith(LINK)) return;
        const hash = location.hash;
        history.replaceState(null, '', location.pathname + location.search);
        const los = () => FreundeUI.linkOeffnen(hash);
        if (!gesperrt()) los();
        else window.addEventListener('astrie-session-started', () => window.setTimeout(los, 400), { once: true });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => window.setTimeout(start, 0), { once: true });
    else window.setTimeout(start, 0);
})();
