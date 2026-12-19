/* AstrieOS – was der Mediaplayer (Mediaplayer.js) über reines Abspielen hinaus kann. Die Oberfläche dazu ist Apps/Musik.js.
 *
 *   MusikExtras.naechster(richtung, vonSelbst)   Nummer des nächsten Lieds, false = hier ist Schluss, null = Mediaplayer entscheidet
 *   MusikExtras.folge                            „Als Nächstes“: Lied-Nummern (id), werden einmal gespielt
 *   MusikExtras.reihe                            Aus welcher Liste gerade gespielt wird (ids) oder null = ganze Bibliothek
 *   MusikExtras.wieder                           0 aus · 1 alles · 2 dieses Lied
 *   MusikExtras.herz(id) · listen · zuletzt      Favoriten, eigene Listen, wann zuletzt gehört (Einstellung „musikApp“, pro Konto)
 *   MusikExtras.schlaf(minuten | 'ende' | 0)     Einschlaf-Timer
 *   MusikExtras.bild(lied, 'klein' | 'weich')    kleines oder weichgezeichnetes Cover als Adresse, einmal pro Lied berechnet
 *   Ereignis „astrie-musik“                      detail.art: bibliothek | folge | daten | spiel | verlauf (nur zuletzt gehört oder Textart)
 *
 * Dazu Medientasten (Media Session) und das Nachlesen von Album, Länge und Cover bei älteren Liedern. */
(() => {
    const ns = () => window.Nutzerspeicher, mp = () => window.Mediaplayer;
    const melden = art => window.dispatchEvent(new CustomEvent('astrie-musik', { detail: { art } }));
    const ruhe = () => new Promise(ok => (window.requestIdleCallback ? requestIdleCallback(ok, { timeout: 2000 }) : setTimeout(ok, 200)));
    const BILD = /\.(png|jpe?g|webp|gif|apng)$/i;

    let verlauf = [], zurueck = false, wecker = 0, schlafBis = 0, schlafArt = 0, bilder = new Map(), warten = Promise.resolve(), liest = false;
    const versucht = new WeakSet();

    // Cover rechnet ein Arbeiter (Musik_bilder.js). Geht das nicht, dieselbe Rechnung hier.
    let arbeiter = null, auftrag = 0;
    const auftraege = new Map();
    async function rechnen(datei, art) {
        if (arbeiter === null) try {
            if (typeof OffscreenCanvas === 'undefined') throw new Error('kein OffscreenCanvas');
            arbeiter = new Worker('/JavaScript/Medien/Musik_bilder.js');
            arbeiter.onmessage = e => { auftraege.get(e.data.nr)?.ok(e.data.blob); auftraege.delete(e.data.nr); };
            arbeiter.onerror = () => { arbeiter = false; for (const a of auftraege.values()) a.nein(new Error('Arbeiter')); auftraege.clear(); };
        } catch { arbeiter = false; }
        if (arbeiter) try { return await new Promise((ok, nein) => { const nr = ++auftrag; auftraege.set(nr, { ok, nein }); arbeiter.postMessage({ nr, datei, art }); }); } catch { /* dann eben hier */ }
        try {
            if (!window.MusikBilder) await window.AstrieRuntime.loadScript('/JavaScript/Medien/Musik_bilder.js');
            return await window.MusikBilder.rechnen(datei, art);
        } catch { return null; }
    }

    const MusikExtras = {
        folge: [],
        reihe: null,

        // ------------------------------------------------------------------ Reihenfolge

        get wieder() { const w = ns()?.getSetting?.('mediaplayerWiederholen', 1); return [0, 1, 2].includes(w) ? w : 1; },
        set wieder(w) { ns()?.setSetting?.('mediaplayerWiederholen', w); melden('spiel'); },
        get zufall() { return Boolean(ns()?.getSetting?.('mediaplayerShuffle', false)); },
        set zufall(an) {
            ns()?.setSetting?.('mediaplayerShuffle', Boolean(an));
            document.querySelector('[data-player-shuffle]')?.setAttribute('aria-pressed', String(Boolean(an)));
            melden('spiel');
        },

        _nummer(id) { return mp().tracks.findIndex(t => t.id === id); },
        /** Die Lieder, zwischen denen gerade gewechselt wird. Aus der Liste gefallene Lieder zählen nicht mehr. */
        _umfeld() {
            const p = mp(), jetzt = p.tracks[p.currentIndex]?.id;
            const reihe = this.reihe?.filter(id => this._nummer(id) >= 0);
            return reihe?.length && (!jetzt || reihe.includes(jetzt) || this._ausFolge) ? reihe : p.tracks.map(t => t.id);
        },

        naechster(richtung, vonSelbst = false) {
            const p = mp(), jetzt = p.tracks[p.currentIndex]?.id;
            if (vonSelbst && schlafArt === 'ende') { this._ausschalten(); return false; }
            if (vonSelbst && this.wieder === 2) return p.currentIndex;
            if (richtung < 0) {
                while (verlauf.length) {
                    const nummer = this._nummer(verlauf.pop());
                    if (nummer >= 0 && nummer !== p.currentIndex) { zurueck = true; return nummer; }
                }
            } else {
                this.folge = this.folge.filter(id => this._nummer(id) >= 0);
                if (this.folge.length) {
                    this._merkeStelle(jetzt);
                    const nummer = this._nummer(this.folge.shift());
                    this._ausFolge = true;
                    melden('folge');
                    return nummer;
                }
            }
            const umfeld = this._umfeld();
            if (this.zufall && umfeld.length > 1) {
                const andere = umfeld.filter(id => id !== jetzt);
                return this._nummer(andere[Math.floor(Math.random() * andere.length)]);
            }
            // Nach einem eingeschobenen Lied geht es dort weiter, wo die Liste war.
            const ab = umfeld.indexOf(this._ausFolge && this._stelle ? this._stelle : jetzt);
            this._ausFolge = false;
            if (vonSelbst && this.wieder === 0 && ab === umfeld.length - 1) return false;
            return this._nummer(umfeld[(ab + richtung + umfeld.length) % umfeld.length]);
        },
        _merkeStelle(jetzt) { if (!this._ausFolge) this._stelle = jetzt; },

        /** Kein Crossfade, wenn danach nichts oder dasselbe Lied kommt */
        ohneUebergang() {
            if (this.wieder === 2 || schlafArt === 'ende') return true;
            if (this.wieder === 1 || this.folge.length || this.zufall) return false;
            const umfeld = this._umfeld();
            return umfeld.at(-1) === mp().tracks[mp().currentIndex]?.id;
        },

        /** Was als Nächstes kommt, für die Anzeige: [{ id, selbst }] */
        vorschau(anzahl = 20) {
            const p = mp(), jetzt = p.tracks[p.currentIndex]?.id, umfeld = this._umfeld();
            const selbst = this.folge.filter(id => this._nummer(id) >= 0).map(id => ({ id, selbst: true }));
            if (this.zufall || this.wieder === 2) return selbst;
            const ab = umfeld.indexOf(this._ausFolge && this._stelle ? this._stelle : jetzt), rest = [];
            for (let i = 1; i < umfeld.length && rest.length < anzahl; i++) {
                if (this.wieder === 0 && ab + i >= umfeld.length) break;
                rest.push({ id: umfeld[(ab + i) % umfeld.length], selbst: false });
            }
            return [...selbst, ...rest].slice(0, anzahl);
        },
        einreihen(id, hinten = false) { const rest = this.folge.filter(x => x !== id); this.folge = hinten ? [...rest, id] : [id, ...rest]; melden('folge'); },
        ausreihen(id) { this.folge = this.folge.filter(x => x !== id); melden('folge'); },

        /** Lied aus einer Liste starten: Danach geht es in dieser Liste weiter. */
        spielen(id, reihe = null) {
            const nummer = this._nummer(id);
            if (nummer < 0) return;
            this.reihe = reihe?.length ? [...reihe] : null;
            this._ausFolge = false;
            mp().select(nummer, true);
        },
        /** Erst an den Anfang, beim zweiten Druck zum vorigen Lied */
        zurueck() { const a = mp().audio; if (a.currentTime > 3) a.currentTime = 0; else mp().step(-1); },

        // ------------------------------------------------------------------ Favoriten, Listen, Verlauf

        get daten() {
            const d = ns()?.getSetting?.('musikApp', null) || {};
            return { fav: Array.isArray(d.fav) ? d.fav : [], listen: Array.isArray(d.listen) ? d.listen : [], zuletzt: d.zuletzt && typeof d.zuletzt === 'object' ? d.zuletzt : {}, lyrics: d.lyrics && typeof d.lyrics === 'object' ? d.lyrics : {}, sorte: d.sorte || 'neu' };
        },
        merken(neu, art = 'daten') { ns()?.setSetting?.('musikApp', { ...this.daten, ...neu }); melden(art); },
        istFav(id) { return this.daten.fav.includes(id); },
        herz(id) { const { fav } = this.daten, an = !fav.includes(id); this.merken({ fav: an ? [id, ...fav] : fav.filter(x => x !== id) }); return an; },
        listeNeu(name) { const liste = { id: crypto.randomUUID(), name: String(name).trim().slice(0, 60), lieder: [] }; this.merken({ listen: [...this.daten.listen, liste] }); return liste; },
        listeAendern(id, fn) { this.merken({ listen: this.daten.listen.map(l => (l.id === id ? { ...l, ...fn(l) } : l)) }); },
        listeWeg(id) { this.merken({ listen: this.daten.listen.filter(l => l.id !== id) }); },
        /** Gelöschte Lieder aus allem streichen */
        _aufraeumen() {
            const da = new Set(mp().tracks.map(t => t.id)), d = this.daten, nur = o => Object.fromEntries(Object.entries(o).filter(([id]) => da.has(id)));
            const neu = { fav: d.fav.filter(id => da.has(id)), listen: d.listen.map(l => ({ ...l, lieder: l.lieder.filter(id => da.has(id)) })), zuletzt: nur(d.zuletzt), lyrics: nur(d.lyrics) };
            if (JSON.stringify(neu) !== JSON.stringify({ fav: d.fav, listen: d.listen, zuletzt: d.zuletzt, lyrics: d.lyrics })) this.merken(neu);
            for (const [schluessel, url] of bilder) if (!schluessel.startsWith('a/') && !da.has(schluessel.split(':')[0])) { bilder.delete(schluessel); Promise.resolve(url).then(u => u && URL.revokeObjectURL(u)); }
        },

        // ------------------------------------------------------------------ Einschlafen

        schlaf(wert) {
            window.clearTimeout(wecker);
            schlafArt = wert;
            schlafBis = typeof wert === 'number' && wert > 0 ? Date.now() + wert * 60000 : 0;
            if (schlafBis) {
                const warte = () => { const rest = schlafBis - Date.now(); if (rest > 0) wecker = window.setTimeout(warte, Math.min(rest, 30000)); else this._ausschalten(true); melden('spiel'); };
                wecker = window.setTimeout(warte, Math.min(wert * 60000, 30000));
            }
            melden('spiel');
        },
        get schlafArt() { return schlafArt; },
        schlafRest() { return schlafBis ? Math.max(1, Math.ceil((schlafBis - Date.now()) / 60000)) : 0; },
        async _ausschalten(sanft = false) {
            schlafArt = 0;
            schlafBis = 0;
            const p = mp(), a = p.audio;
            if (sanft && !a.paused) {
                const src = a.src;
                p.fadeAudio(a, 0, 8);
                await new Promise(ok => setTimeout(ok, 8100));
                if (a.paused || a.src !== src) { p.updateVolume(); melden('spiel'); return; }       // selbst angehalten oder weitergeschaltet
            }
            a.pause();
            p.stopFadeOutPlayers();
            p.updateVolume();
            melden('spiel');
        },

        get tempo() { return mp()?.audio.playbackRate || 1; },
        set tempo(t) { const a = mp().audio; a.defaultPlaybackRate = t; a.playbackRate = t; melden('spiel'); },

        // ------------------------------------------------------------------ Cover

        /** Das Bild eines Lieds (Blob) oder null: bei osu! der Hintergrund der Map */
        _bildDatei(lied) {
            const dateien = lied.files || [], map = (lied.beatmap?.backgroundFilename || '').split('/').pop().toLowerCase();
            const f = map && dateien.find(x => x.name.toLowerCase().split('/').pop() === map) || dateien.find(x => BILD.test(x.name));
            return f ? f.blob || f : null;
        },
        /** Beatmap-Hintergründe haben oft 4K: In der Liste reicht ein kleines Bild. noch(): Braucht es überhaupt noch jemand? Beim schnellen
         *  Scrollen ist die Zeile oft schon wieder weg, dann null. Lieder eines Albums teilen sich ihr Bild. */
        bild(lied, art = 'klein', noch = null) {
            const datei = this._bildDatei(lied);
            if (!datei) return Promise.resolve('');
            const schluessel = `${lied.album ? `a/${lied.album}/${datei.size}` : lied.id}:${art}`;
            if (bilder.has(schluessel)) return bilder.get(schluessel);
            const fertig = warten.then(async () => {
                if (noch && !noch()) { bilder.delete(schluessel); return null; }
                const blob = await rechnen(datei, art);
                return blob ? URL.createObjectURL(blob) : '';
            });
            warten = fertig.catch(() => {});
            bilder.set(schluessel, fertig);
            return fertig;
        },

        // ------------------------------------------------------------------ Ältere Lieder nachlesen

        /** Album, Länge und Cover fehlen bei allem, was vor der Musik-App dazukam. Einmal pro Lied, im Leerlauf. */
        async nachlesen() {
            const p = mp();
            await p.libraryReady;
            if (liest) return;                  // der laufende Durchgang nimmt neue Lieder mit
            liest = true;
            const datenbank = p.dbPromise;
            let geaendert = 0, lied;
            while (p.dbPromise === datenbank && (lied = p.tracks.find(x => !(x.gelesen >= 1) && !versucht.has(x)))) {
                versucht.add(lied);
                await ruhe();
                if (p.dbPromise !== datenbank || !p.tracks.includes(lied)) continue;
                try {
                    const a = lied.type === 'audio' ? await window.Lyrics?.dateiAngaben(lied.blob, { mitBild: !this._bildDatei(lied) }) || {} : {};
                    const ohneEndung = String(lied.blob?.name || '').replace(/\.[^.]+$/, '');
                    if (a.titel && lied.title === ohneEndung) { lied.title = a.titel.slice(0, 300); if (a.kuenstler) lied.artist = a.kuenstler.slice(0, 300); }
                    if (!lied.album) lied.album = (a.album || '').slice(0, 300);
                    if (a.bild) lied.files = [...(lied.files || []), { name: `embedded-cover.${a.bild.type.split('/')[1]}`, type: a.bild.type, blob: a.bild }];
                    if (!lied.dauer) lied.dauer = await this._dauer(lied.blob);
                    lied.gelesen = 1;
                    await p.storeTrack(lied);
                    if (a.bild) for (const art of ['klein', 'weich']) bilder.delete(`${lied.id}:${art}`);
                    if (++geaendert % 25 === 0) melden('daten');
                } catch (fehler) { console.warn('[Musik] Nachlesen:', lied.title, fehler); }
            }
            liest = false;
            if (geaendert) p.renderPlaylist();          // meldet auch „bibliothek“
        },
        _dauer(blob) {
            return new Promise(ok => {
                const a = document.createElement('video'), url = URL.createObjectURL(blob);
                const fertig = () => { const d = a.duration; a.removeAttribute('src'); a.load(); URL.revokeObjectURL(url); ok(Number.isFinite(d) ? Math.round(d * 10) / 10 : 0); };
                a.preload = 'metadata';
                a.onloadedmetadata = a.onerror = fertig;
                setTimeout(fertig, 5000);
                a.src = url;
            });
        }
    };
    window.MusikExtras = MusikExtras;

    // ---------------------------------------------------------------------- Mithören

    let vorher = null;
    window.addEventListener('astrie-titel', () => {
        const p = mp(), lied = p?.tracks[p.currentIndex];
        if (!lied) return;
        if (vorher && vorher !== lied.id && !zurueck) verlauf = [...verlauf.filter(x => x !== vorher), vorher].slice(-100);
        zurueck = false;
        vorher = lied.id;
        melden('spiel');
        tasten(lied);
    });
    window.addEventListener('astrie-musik', e => { if (e.detail?.art === 'bibliothek' && mp()?.tracks.length) { MusikExtras._aufraeumen(); MusikExtras.nachlesen(); } });
    // Welche eigenen Lieder haben Text im Takt? Das weiß man erst, wenn er einmal gesucht wurde.
    window.addEventListener('astrie-lyrics', e => {
        if (e.detail?.zeile) return;
        const p = mp(), lied = p?.tracks[p.currentIndex], art = window.Lyrics?.stand.art, kurz = { zeilen: 'takt', text: 'text', instrumental: 'ohne' }[art];
        if (!kurz || !lied || p.audio.paused || window.Lyrics.programm) return;
        const { lyrics } = MusikExtras.daten;
        if (lyrics[lied.id] !== kurz) MusikExtras.merken({ lyrics: { ...lyrics, [lied.id]: kurz } }, 'verlauf');
    });
    document.addEventListener('play', e => {
        if (!e.target?.matches?.('[data-music-player]')) return;
        const p = mp(), lied = p.tracks[p.currentIndex], { zuletzt } = MusikExtras.daten;
        if (lied && Date.now() - (zuletzt[lied.id] || 0) > 30000) MusikExtras.merken({ zuletzt: { ...zuletzt, [lied.id]: Date.now() } }, 'verlauf');
        tastenStand();
    }, true);
    document.addEventListener('pause', e => { if (e.target?.matches?.('[data-music-player]')) tastenStand(); }, true);
    window.addEventListener('astrie-account-changed', () => { MusikExtras.folge = []; MusikExtras.reihe = null; verlauf = []; vorher = null; MusikExtras.schlaf(0); });

    // ---------------------------------------------------------------------- Medientasten und Sperrbildschirm

    const M = navigator.mediaSession;
    function tastenStand() {
        const a = mp()?.audio;
        if (!M || !a) return;
        M.playbackState = a.paused ? 'paused' : 'playing';
        try { if (Number.isFinite(a.duration)) M.setPositionState({ duration: a.duration, position: Math.min(a.currentTime, a.duration), playbackRate: a.playbackRate || 1 }); } catch { /* Werte passen gerade nicht zusammen */ }
    }
    async function tasten(lied) {
        if (!M || typeof MediaMetadata === 'undefined') return;
        const satz = { title: lied.title || '', artist: lied.artist || '', album: lied.album || '' };
        M.metadata = new MediaMetadata(satz);
        const bild = await MusikExtras.bild(lied);
        if (bild && vorher === lied.id) M.metadata = new MediaMetadata({ ...satz, artwork: [{ src: bild, type: 'image/webp' }] });
    }
    if (M) for (const [was, fn] of Object.entries({
        play: () => { if (mp().audio.paused) mp().togglePlayback(); },
        pause: () => { if (!mp().audio.paused) mp().togglePlayback(); },
        previoustrack: () => MusikExtras.zurueck(),
        nexttrack: () => mp().step(1),
        seekto: d => { mp().audio.currentTime = d.seekTime; tastenStand(); }
    })) try { M.setActionHandler(was, fn); } catch { /* kennt dieser Browser nicht */ }
})();
