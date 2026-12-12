/* Zusammen gestalten × Astrie Studio: das Studio-Layout live mit den anderen im Raum.
 *
 *  - Jedes Element ist ein eigener Eintrag im Raum-Stand: „studio:<bildschirm>:<id>“ (null = entfernt),
 *    die Reihenfolge steht in „studio:<bildschirm>:_reihe“. Es gewinnt wie überall der neuere Eintrag –
 *    zwei Leute können also gleichzeitig verschiedene Widgets verschieben.
 *  - Bilder gehen nicht als ID mit (die ist nur auf diesem Gerät gültig), sondern als Inhalts-Hash „h<32 hex>“.
 *    Wer das Bild noch nicht hat, holt es über dieselben Leitungen wie den Hintergrund und speichert es neu
 *    (ohne EXIF). Private Bilder gehen nie mit – bei den anderen bleibt die Stelle leer.
 *  - Zeiger: „zeiger“-Nachrichten (nicht gespeichert) – wo jemand gerade auf der Leinwand ist und was er gewählt hat.
 */
(function () {
    'use strict';

    const SCHIRME = ['desktop', 'handy', 'tv'];
    const SCHLUESSEL = /^studio:(desktop|handy|tv):([a-z0-9]{4,24}|_reihe)$/i;
    const ELEMENT_ID = /^[a-z0-9]{4,24}$/i;
    const HASH_REF = /^h[0-9a-f]{32}$/;

    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const klon = x => structuredClone(x);
    const hex = bytes => [...bytes].map(x => x.toString(16).padStart(2, '0')).join('');
    const hashVon = async blob => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())).slice(0, 16));

    function einhaengen() {
        const Z = window.Zusammen;
        const S = window.Studio;
        if (!Z || !S || Z._studioDrin) return;
        Z._studioDrin = true;

        const orig = {
            eintragOk: Z._eintragOk, anwenden: Z._anwenden, docAnlegen: Z._docAnlegen, verarbeiten: Z._verarbeiten,
            bildTeil: Z._bildTeil, bildSchicken: Z._bildSchicken, start: Z._start, verlassen: Z.verlassen, name: Z.name
        };

        Object.assign(Z, {
            _studioHashes: new Map(),   // Bild-ID → Hash
            _studioWartet: new Set(),   // Hashes, auf die wir noch warten
            _studioKette: Promise.resolve(),
            _studioFremd: 0,

            istStudio(k) { return SCHLUESSEL.test(k); },

            /** Ist der Raum soweit, dass eigene Änderungen raus dürfen? */
            _studioAktiv() { return Boolean(this.raum && this.erlaubt?.has(this.id) && (this.raum.drin || this.raum.erstellt)); },

            // ---------------------------------------------- Bilder: ID ↔ Hash

            async _studioHash(id) {
                if (HASH_REF.test(id)) return id;
                const b = await S.Bilder.holen(id);
                if (!b?.blob || b.privat) return null;
                let h = this._studioHashes.get(id);
                if (!h) { h = b.herkunft && /^[0-9a-f]{32}$/.test(b.herkunft) ? b.herkunft : await hashVon(b.blob); this._studioHashes.set(id, h); }
                if (!this._bilder.has(h)) this._bilder.set(h, b.blob);
                return `h${h}`;
            },

            async _studioLokaleId(ref, bei) {
                if (!HASH_REF.test(ref)) return ref;
                const h = ref.slice(1);
                for (const [id, x] of this._studioHashes) if (x === h && await S.Bilder.holen(id)) return id;
                for (const b of await S.Bilder.liste()) {
                    const x = b.herkunft || this._studioHashes.get(b.id) || await hashVon(b.blob);
                    this._studioHashes.set(b.id, x);
                    if (x === h) return b.id;
                }
                const blob = this._bilder.get(h);
                if (blob) {
                    try {
                        const neu = await S.Bilder.hinzufuegen(new File([blob], 'Bild.img', { type: blob.type || 'image/webp' }));
                        await S.Bilder.setzen(neu.id, { herkunft: h });
                        this._studioHashes.set(neu.id, h);
                        this._studioWartet.delete(h);
                        return neu.id;
                    } catch (fehler) { console.warn('[Zusammen] Studio-Bild:', fehler); return ref; }
                }
                if (!this._studioWartet.has(h)) { this._studioWartet.add(h); this._bildHolen(h, bei); }
                return ref;
            },

            // ---------------------------------------------- Eigene Änderungen → Raum

            _studioLokal() {
                this._studioKette = this._studioKette.then(() => this._studioLokalJetzt()).catch(f => console.warn('[Zusammen] Studio:', f));
            },

            async _studioLokalJetzt() {
                if (!this.raum || this._studioFremd > 0) return;
                const d = S.daten();
                for (const schirm of SCHIRME) {
                    const liste = d.bildschirme[schirm].elemente;
                    const ids = new Set(liste.map(e => e.id));
                    for (const e of liste) {
                        const w = klon(e);
                        const refs = S.bildRefs(w);
                        const neu = new Map();
                        for (const r of refs) neu.set(r, await this._studioHash(r));
                        S.bildRefsSetzen(w, r => neu.get(r) || null);
                        const k = `studio:${schirm}:${e.id}`;
                        if (!this.raum || this._studioFremd > 0) return;
                        if (!gleich(this.doc[k]?.w ?? null, w)) this._lokalSetzen(k, w);
                    }
                    Object.keys(this.doc).forEach(k => {
                        const m = SCHLUESSEL.exec(k);
                        if (!m || m[1] !== schirm || m[2] === '_reihe') return;
                        if (!ids.has(m[2]) && this.doc[k].w !== null) this._lokalSetzen(k, null);
                    });
                    const rk = `studio:${schirm}:_reihe`;
                    const reihe = liste.map(e => e.id);
                    if (!gleich(this.doc[rk]?.w ?? null, reihe)) this._lokalSetzen(rk, reihe);
                }
            },

            // ---------------------------------------------- Raum → Studio

            _studioProjizieren() {
                window.clearTimeout(this._studioTimer);
                this._studioTimer = window.setTimeout(() => {
                    this._studioKette = this._studioKette.then(() => this._studioProjizierenJetzt()).catch(f => console.warn('[Zusammen] Studio:', f));
                }, 40);
            },

            async _studioProjizierenJetzt() {
                if (!this.raum) return;
                const d = klon(S.daten());
                let anders = false;
                for (const schirm of SCHIRME) {
                    const reihe = this.doc[`studio:${schirm}:_reihe`];
                    if (!reihe) continue;
                    const pos = id => { const i = reihe.w.indexOf(id); return i < 0 ? 1e6 : i; };
                    const els = Object.entries(this.doc)
                        .filter(([k, e]) => { const m = SCHLUESSEL.exec(k); return m && m[1] === schirm && m[2] !== '_reihe' && e.w; })
                        .map(([, e]) => ({ w: klon(e.w), g: e.g }))
                        .sort((a, b) => pos(a.w.id) - pos(b.w.id) || (a.w.id < b.w.id ? -1 : 1));
                    const liste = [];
                    for (const { w, g } of els) {
                        const refs = S.bildRefs(w);
                        const neu = new Map();
                        for (const r of refs) neu.set(r, await this._studioLokaleId(r, g));
                        S.bildRefsSetzen(w, r => neu.get(r) || null);
                        liste.push(w);
                    }
                    if (!gleich(d.bildschirme[schirm].elemente, liste)) { d.bildschirme[schirm].elemente = liste; anders = true; }
                }
                if (!anders) return;
                this._studioFremd++;
                try { S.speichern(d, { still: true }); } finally { this._studioFremd--; }
            },

            async _studioEintraege() {
                await this._studioLokalJetzt();
            },

            // ---------------------------------------------- Zeiger

            studioZeiger(z) {
                if (!this._studioAktiv()) return;
                const zahl = v => (Number.isFinite(v) ? Math.round(v) : null);
                this._senden('zeiger', { s: SCHIRME.includes(z.s) ? z.s : null, x: zahl(z.x), y: zahl(z.y), w: ELEMENT_ID.test(z.w || '') ? z.w : null });
            },

            // ---------------------------------------------- Haken in Zusammen.js

            _eintragOk(k, e) {
                const m = SCHLUESSEL.exec(k);
                if (!m) return orig.eintragOk.call(this, k, e);
                if (!e || typeof e !== 'object' || !Number.isInteger(e.t) || e.t < 0 || e.t > 1e12 || !/^[A-Za-z0-9_-]{6,40}$/.test(e.g || '')) return null;
                let w;
                if (m[2] === '_reihe') w = Array.isArray(e.w) ? e.w.filter(id => ELEMENT_ID.test(id)).slice(0, S.MAX_ELEMENTE) : undefined;
                else if (e.w === null) w = null;
                else {
                    const x = S.elementSaeubern(e.w, m[1]);
                    w = x && x.id === m[2] ? S.bildRefsSetzen(x, r => (HASH_REF.test(r) ? r : null)) : undefined;
                }
                if (w === undefined) return null;
                return { w, t: e.t, g: e.g, n: String(e.n || '').slice(0, 32), z: Number(e.z) || Date.now() };
            },

            _anwenden(k, w) {
                if (SCHLUESSEL.test(k)) { this._studioProjizieren(); return; }
                return orig.anwenden.call(this, k, w);
            },

            async _docAnlegen() {
                await orig.docAnlegen.call(this);
                await this._studioEintraege();
                this._sichern();
            },

            _verarbeiten(n, ueber) {
                if (n?.typ !== 'zeiger') return orig.verarbeiten.call(this, n, ueber);
                if (!this.erlaubt.has(n.o)) return;
                const p = this._person(n.o);
                p.zuletzt = Date.now();
                this._melde('zeiger', { id: n.o, name: p.name || '?', farbe: p.farbe || '#888', bild: p.bild || null, s: n.s, x: n.x, y: n.y, w: n.w });
            },

            async _bildTeil(m) {
                await orig.bildTeil.call(this, m);
                if (this._studioWartet.has(m.h) && this._bilder.has(m.h)) this._studioProjizieren();
            },

            async _bildSchicken(hash, an) {
                if (!this._bilder.has(hash)) {
                    for (const [id, h] of this._studioHashes) {
                        if (h !== hash) continue;
                        const b = await S.Bilder.holen(id);
                        if (b?.blob && !b.privat) { this._bilder.set(hash, b.blob); break; }
                    }
                }
                return orig.bildSchicken.call(this, hash, an);
            },

            _start(o) {
                const r = orig.start.call(this, o);
                if (!o.wiederherstellen && this.raum) { this.raum.vorherStudio = klon(S.daten()); this._sichern(); }
                return r;
            },

            async verlassen(o = {}) {
                const raum = this.raum;
                if (raum && o.behalten === false && raum.vorherStudio) {
                    this._studioFremd++;
                    try { S.speichern(raum.vorherStudio, { still: true }); } finally { this._studioFremd--; }
                }
                return orig.verlassen.call(this, o);
            },

            name(k) {
                const m = SCHLUESSEL.exec(k);
                if (!m) return orig.name.call(this, k);
                if (m[2] === '_reihe') return T('Studio: Reihenfolge');
                const w = this.doc?.[k]?.w;
                return T('Studio: {1}', w ? S.name(w) : T('Element'));
            }
        });

        window.addEventListener('astrie-studio', () => { if (Z.raum) Z._studioLokal(); });
        window.addEventListener('astrie-zusammen', ev => {
            const typ = ev.detail?.typ;
            // Gerade rein: was im Raum steht, gilt auch hier
            if (typ === 'rein' || typ === 'stand') Z._studioProjizieren();
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', einhaengen, { once: true });
    else einhaengen();
})();
