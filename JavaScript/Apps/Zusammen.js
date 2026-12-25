/* Zusammen gestalten (Stufe B): mehrere Geräte bearbeiten dasselbe Aussehen live.
 *
 * Wie es funktioniert
 *  - Jedes Gerät hat eine volle Kopie des Raum-Stands (doc). Jede Einstellung ist ein eigener Eintrag
 *    { w: Wert, t: Lamport-Uhr, g: Gerät, n: Name, z: Zeit }. Gewinnt immer der neuere Eintrag (t, bei Gleichstand g).
 *    Dadurch braucht es keinen festen Gastgeber: fällt einer weg, haben alle anderen trotzdem alles.
 *  - Nachrichten laufen als „Gerücht“ (gossip): jedes Gerät gibt sie einmal an seine anderen Leitungen weiter.
 *    So erreicht man auch Geräte, zu denen man selbst keine direkte Leitung hat („verbunden · über kiwi“).
 *  - Leitungen: WebRTC-Datenkanal direkt von Gerät zu Gerät. Zum Vermitteln dient entweder der Heimnetz-Server
 *    (Werkzeuge/Server/astrie_server.py, /__raum/…) mit Raum-Code oder – ganz ohne Server – zwei QR-Codes
 *    (Einladung hin, Antwort zurück). Klappt WebRTC nicht, reicht der Heimnetz-Server die Nachrichten weiter.
 *  - Geteilt wird nur, was auch „Setup teilen“ teilen darf (SetupTeilen.intern: Aussehen-Liste, gesäubert;
 *    Bilder mit geprüftem Format und ohne EXIF).
 *  - Geht die Verbindung verloren, arbeitet jedes Gerät allein weiter. Beim Wiedersehen werden die Stände
 *    zusammengeführt; wo beide dieselbe Einstellung geändert haben, fragt Astrie nach (Konflikt).
 */
(function () {
    'use strict';

    const SPEICHER = 'astrieos_zusammen';      // sessionStorage: laufender Raum (übersteht Neuladen)
    const GERAET = 'astrieos_zusammen_geraet'; // sessionStorage: Geräte-ID dieses Tabs
    const STUN = 'astrieos_zusammen_stun';     // localStorage: auch übers Internet verbinden (STUN)
    const PULS_MS = 2000;                      // Lebenszeichen
    const WEG_MS = 7000;                       // so lange still = „Verbindung weg“
    const VERGESSEN_MS = 10 * 60000;           // so lange weg = aus der Liste
    const STUECK = 48000;
    const PROFIL_MAX = 12e6;                      // Bytes je Bild-Teil
    const MAX_BILD = 40e6;
    const EINLADUNG_MS = 2 * 60000;
    const ID = /^[A-Za-z0-9_-]{6,40}$/;
    const CODE = /^[A-Z]{3,8}-[0-9]{2}$/;
    const WOERTER = ['STERN', 'MOND', 'KOMET', 'ORBIT', 'NEBEL', 'PLANET', 'SONNE', 'NOVA', 'LUNA', 'VEGA', 'ATLAS', 'POLAR'];

    const T = (text, ...werte) => (window.Sprache ? Sprache.t(text, ...werte) : text.replace(/\{(\d+)\}/g, (_, i) => werte[i - 1]));
    const ns = () => window.Nutzerspeicher;
    const st = () => window.SetupTeilen?.intern;
    const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const unb64 = text => Uint8Array.from(atob(String(text).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const zufall = n => b64(crypto.getRandomValues(new Uint8Array(n)));
    const warte = ms => new Promise(r => window.setTimeout(r, ms));
    const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const hex = bytes => [...bytes].map(x => x.toString(16).padStart(2, '0')).join('');

    async function sha(bytes) {
        return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    }

    /** Große ArrayBuffer ohne Stapel-Überlauf in Base64. */
    function b64gross(bytes) {
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(s);
    }

    // ------------------------------------------------------------------ SDP klein machen (für QR-Codes)

    /** Aus einer vollständigen SDP nur das Nötige: ICE-Name/Passwort, DTLS-Fingerabdruck, Rolle, Kandidaten. */
    function sdpKurz(sdp) {
        const z = sdp.split(/\r?\n/);
        const hol = p => (z.find(l => l.startsWith(p)) || '').slice(p.length).trim();
        const fp = hol('a=fingerprint:sha-256 ').replace(/:/g, '');
        const k = [];
        z.filter(l => l.startsWith('a=candidate:')).forEach(l => {
            const t = l.slice(12).split(' ');
            if (String(t[2]).toLowerCase() !== 'udp') return;
            const art = { host: 'h', srflx: 's', relay: 'r', prflx: 'p' }[t[7]];
            if (art && !k.some(x => x === `${art}${t[4]} ${t[5]}`)) k.push(`${art}${t[4]} ${t[5]}`);
        });
        return { u: hol('a=ice-ufrag:'), p: hol('a=ice-pwd:'), f: b64(Uint8Array.from(fp.match(/../g) || [], h => parseInt(h, 16))), s: hol('a=setup:'), k: k.slice(0, 8) };
    }

    function sdpLang(k, typ) {
        if (!k || typeof k.u !== 'string' || typeof k.p !== 'string' || !Array.isArray(k.k)) throw new Error('Code unvollständig');
        const fp = [...unb64(k.f)].map(x => x.toString(16).padStart(2, '0').toUpperCase()).join(':');
        const sauber = s => String(s).replace(/[^A-Za-z0-9+/=_.:-]/g, '');
        const zeilen = ['v=0', `o=- ${Date.now()} 2 IN IP4 127.0.0.1`, 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=extmap-allow-mixed', 'a=msid-semantic: WMS',
            'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
            `a=ice-ufrag:${sauber(k.u)}`, `a=ice-pwd:${sauber(k.p)}`, 'a=ice-options:trickle', `a=fingerprint:sha-256 ${fp}`,
            `a=setup:${typ === 'offer' ? 'actpass' : (k.s === 'passive' ? 'passive' : 'active')}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144'];
        k.k.slice(0, 8).forEach((c, i) => {
            const art = { h: 'host', s: 'srflx', r: 'relay', p: 'prflx' }[c[0]];
            const [ip, port] = String(c.slice(1)).split(' ');
            if (art && /^[A-Za-z0-9.:-]{3,80}$/.test(ip) && /^\d{1,5}$/.test(port)) zeilen.push(`a=candidate:${i + 1} 1 udp ${2122260223 - i * 1000} ${ip} ${port} typ ${art}`);
        });
        zeilen.push('a=end-of-candidates');
        return { type: typ, sdp: zeilen.join('\r\n') + '\r\n' };
    }

    /** Warten, bis alle ICE-Kandidaten gesammelt sind (für Codes ohne Nachreichen). */
    function iceFertig(pc, ms = 2500) {
        if (pc.iceGatheringState === 'complete') return Promise.resolve();
        return new Promise(r => {
            const fertig = () => { if (pc.iceGatheringState === 'complete') { pc.removeEventListener('icegatheringstatechange', fertig); r(); } };
            pc.addEventListener('icegatheringstatechange', fertig);
            window.setTimeout(r, ms);
        });
    }

    const ohneKandidaten = sdp => !/\na=candidate:/.test(sdp || '');

    const fpAus = sdp => ((sdp || '').match(/a=fingerprint:sha-256 ([0-9A-Fa-f:]+)/) || [])[1]?.toUpperCase() || '';

    // ------------------------------------------------------------------ Symbole (gegen Fremde dazwischen)

    const SYMBOLE = [
        ['Stern', '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>'],
        ['Note', '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'],
        ['Herz', '<path d="M12 20s-7-4.4-9-9.2C1.8 7.6 4 4.5 7.2 4.5c2 0 3.4 1.1 4.8 2.9 1.4-1.8 2.8-2.9 4.8-2.9 3.2 0 5.4 3.1 4.2 6.3C19 15.6 12 20 12 20z"/>'],
        ['Wolke', '<path d="M7 18h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/>'],
        ['Mond', '<path d="M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z"/>'],
        ['Sonne', '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'],
        ['Blitz', '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'],
        ['Blatt', '<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19 13 11"/>'],
        ['Tropfen', '<path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11z"/>'],
        ['Krone', '<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>'],
        ['Anker', '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M5 13a7 7 0 0 0 14 0M8 11h8"/>'],
        ['Glocke', '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>'],
        ['Diamant', '<path d="M6 3h12l3 6-9 12L3 9z"/><path d="M3 9h18M9 3 7.5 9 12 21l4.5-12L15 3"/>'],
        ['Fisch', '<path d="M3 12c3-4 7-6 11-6 3 0 5 2 7 6-2 4-4 6-7 6-4 0-8-2-11-6z"/><path d="m3 12-1-3m1 3-1 3"/><circle cx="16" cy="11" r="1"/>'],
        ['Planet', '<circle cx="12" cy="12" r="5"/><path d="M4.5 16.5C2 18 1.6 19.4 2.3 20s3.4-.4 7-2.4c3-1.6 6.5-4 9.2-6.4 2.8-2.6 4-4.5 3.4-5.3-.5-.7-2-.3-4 1"/>'],
        ['Blume', '<circle cx="12" cy="12" r="2.5"/><path d="M12 9.5C10 6 10 3 12 3s2 3 0 6.5zM12 14.5c2 3.5 2 6.5 0 6.5s-2-3 0-6.5zM9.5 12C6 14 3 14 3 12s3-2 6.5 0zM14.5 12c3.5-2 6.5-2 6.5 0s-3 2-6.5 0z"/>']
    ];

    async function symboleAus(pc) {
        const a = fpAus(pc?.localDescription?.sdp);
        const b = fpAus(pc?.remoteDescription?.sdp);
        if (!a || !b) return null;
        const h = await sha(new TextEncoder().encode([a, b].sort().join('|')));
        return [h[0] >> 4, h[0] & 15, h[1] >> 4, h[1] & 15];
    }

    /** Gemeinsamer Wert beider Seiten einer Leitung (aus den DTLS-Fingerabdrücken) – daran hängt der Freundes-Ausweis. */
    async function leitungsHash(pc) {
        const a = fpAus(pc?.localDescription?.sdp);
        const b = fpAus(pc?.remoteDescription?.sdp);
        if (!a || !b) return null;
        return hex(await sha(new TextEncoder().encode(`astrie-leitung|${[a, b].sort().join('|')}`)));
    }

    // ------------------------------------------------------------------ Kern

    const Zusammen = {
        SYMBOLE,
        /** Die Wege nach draußen. Die native Hülle setzt hier eigene ein (Nativ.js): Das Web hat dort kein Netz. */
        netz: {
            frage: (pfad, optionen) => fetch(pfad, optionen),
            strom: pfad => new EventSource(pfad),
            leitung: einstellungen => new RTCPeerConnection(einstellungen),
            client: 'web',                   // womit man dabei ist: 'web' oder 'app', die anderen sehen es
            adresse: () => location.origin   // so heißt AstrieOS für die anderen (in Einladungen)
        },
        raum: null,          // { code, art: 'server'|'direkt', beitritt, erstellt, vorher, neueWallpaper }
        doc: {},             // Schlüssel → Eintrag
        uhr: 0,
        erlaubt: new Set(),  // Geräte, die mitmachen dürfen
        leute: new Map(),    // id → { id, name, farbe, beitritt, zuletzt, ueber, ging }
        leitungen: new Map(),// id → { id, pc, kanal, offen, art, seit }
        serverLeute: new Set(),
        verlauf: [],
        schnappschuesse: [],
        konflikte: [],
        _gesehen: new Map(),
        _bekannt: {},
        _bilder: new Map(),  // Hash → Blob
        _urls: new Map(),    // Hash → Object-URL (Profilbilder im Raum)
        _profil: {},         // eigenes Profilbild/Banner: { pb: {schluessel, hash}, bn: … }
        _teile: new Map(),
        _wartet: new Map(),  // Einladungen ohne Server: einladungId → Leitung
        _allein: null,       // { seit, basis: Map, eigene: Set }
        _fremd: 0,           // > 0 während Werte von anderen angewendet werden

        get id() {
            let id = sessionStorage.getItem(GERAET);
            if (!id || !ID.test(id)) { id = zufall(9); sessionStorage.setItem(GERAET, id); }
            return id;
        },

        ich() {
            const N = ns();
            const konto = N?.getAktivesKonto?.();
            const name = String(konto?.username || N?.getSetting?.('username', '') || T('Gast')).replace(/!$/, '').slice(0, 32) || T('Gast');
            const farbe = String(N?.getSetting?.('materialYouColor', '') || '#bd82eb').slice(0, 16);
            const pb = this._profil.pb?.hash || null, bn = this._profil.bn?.hash || null;
            return { name, farbe, pb, bn, bild: pb ? this._bildUrl(pb) : null, banner: bn ? this._bildUrl(bn) : null };
        },

        /**
         * Eigenes Profilbild und Banner für die anderen im Raum: nur eigene Bilder (data:), keine Standardbilder.
         * Der Hash geht mit jedem Puls mit; wer ihn noch nicht kennt, holt das Bild einmal ab.
         */
        async _profilPruefen() {
            const konto = ns()?.getAktivesKonto?.();
            for (const [art, url] of [['pb', konto?.profilbildUrl], ['bn', konto?.bannerUrl]]) {
                const eigen = typeof url === 'string' && /^data:(image\/|application\/octet-stream)/.test(url);
                const schluessel = eigen ? `${url.length}:${url.slice(0, 40)}:${url.slice(-120)}` : '';
                if (this._profil[art]?.schluessel === schluessel) continue;
                if (!eigen) { this._profil[art] = { schluessel }; continue; }
                try {
                    const blob = await (await fetch(url)).blob();
                    if (blob.size > PROFIL_MAX) { this._profil[art] = { schluessel }; continue; }
                    const hash = hex((await sha(await blob.arrayBuffer())).slice(0, 16));
                    this._bilder.set(hash, blob);
                    this._profil[art] = { schluessel, hash };
                } catch { this._profil[art] = { schluessel }; }
            }
        },

        /** Profilbild/Banner einer Person aus dem Puls übernehmen (und fehlende Bilder bei ihr abholen). */
        _profilVon(p, art, hash) {
            hash = /^[0-9a-f]{32}$/.test(hash || '') ? hash : null;
            const feld = art === 'pb' ? 'bild' : 'banner';
            if ((p[`${feld}Hash`] || null) === hash) return false;
            p[`${feld}Hash`] = hash;
            p[feld] = hash ? this._bildUrl(hash) : null;
            if (hash && !p[feld]) this._bildHolen(hash, p.id);
            return true;
        },

        _bildUrl(hash) {
            if (this._urls.has(hash)) return this._urls.get(hash);
            const blob = this._bilder.get(hash);
            if (!blob) return null;
            const url = URL.createObjectURL(blob);
            this._urls.set(hash, url);
            return url;
        },

        aktiv() { return Boolean(this.raum); },

        // -------------------------------------------------- Server

        async serverDa() {
            if (this._serverDa !== undefined && Date.now() - this._serverDaZeit < 15000) return this._serverDa;
            let da = false;
            try {
                const r = await this.netz.frage('/__raum/ping', { cache: 'no-store' });
                da = r.ok && (await r.json())?.ok === true;
            } catch { da = false; }
            this._serverDa = da;
            this._serverDaZeit = Date.now();
            return da;
        },

        async raumOeffnen() {
            if (this.raum) return this.raum;
            let code = null;
            let art = 'direkt';
            if (await this.serverDa()) {
                try {
                    const r = await this.netz.frage('/__raum/neu', { method: 'POST' });
                    if (r.ok) { code = (await r.json()).code; art = 'server'; }
                } catch { /* dann ohne Server */ }
            }
            if (!code) code = `${WOERTER[Math.floor(Math.random() * WOERTER.length)]}-${10 + Math.floor(Math.random() * 90)}`;
            this._start({ code, art, erstellt: true });
            await this._docAnlegen();
            this._melde('raum');
            return this.raum;
        },

        async beitreten(code) {
            code = String(code || '').trim().toUpperCase().replace(/\s+/g, '-');
            if (!CODE.test(code)) throw new Error(T('So sieht ein Raum-Code aus: STERN-42'));
            if (this.raum?.code === code) return this.raum;
            if (this.raum) await this.verlassen({ behalten: true, still: true });
            if (!(await this.serverDa())) throw new Error(T('Der Heimnetz-Server ist nicht erreichbar. Verbinde dich ohne Server per QR-Code.'));
            this._start({ code, art: 'server', erstellt: false });
            this._melde('raum');
            return this.raum;
        },

        _start({ code, art, erstellt, wiederherstellen }) {
            const N = ns();
            const alle = N?.laden?.() || {};
            const S = st();
            this.raum = wiederherstellen || {
                code, art, erstellt, beitritt: Date.now(),
                vorher: Object.fromEntries(Object.entries(alle).filter(([k]) => S.istAussehen(k) || S.HINTERGRUND_SCHLUESSEL.includes(k))),
                neueWallpaper: []
            };
            if (!wiederherstellen) {
                this.doc = {}; this.uhr = 0; this.verlauf = []; this.schnappschuesse = []; this.konflikte = [];
                this.erlaubt = new Set(erstellt ? [this.id] : []);
            }
            this.leute.clear();
            this._bekannt = this._aussehen();
            this._hgBekannt = this._hgSchluessel();
            this._haken();
            if (this.raum.art === 'server') this._serverVerbinden();
            window.clearInterval(this._takt);
            this._takt = window.setInterval(() => this._puls(), PULS_MS);
            this._puls();
            this._sichern();
        },

        async _docAnlegen() {
            const jetzt = this._aussehen();
            Object.entries(jetzt).forEach(([k, w]) => { this.doc[k] = this._eintrag(w); });
            this.doc._gastgeber = this._eintrag(this.id);
            const h = await this._hintergrundEintrag();
            if (h !== undefined) this.doc.hintergrund = this._eintrag(h);
            this._schnappschuss(T('Start'));
            this._sichern();
        },

        _eintrag(w) {
            this.uhr += 1;
            return { w, t: this.uhr, g: this.id, n: this.ich().name, z: Date.now() };
        },

        _serverVerbinden() {
            this._serverTrennen();
            const code = this.raum.code;
            const es = this.netz.strom(`/__raum/${encodeURIComponent(code)}/strom?geraet=${encodeURIComponent(this.id)}`);
            this._es = es;
            es.onopen = () => { this._serverOffen = true; this._melde('leute'); };
            es.onerror = () => {
                this._serverOffen = false;
                this.serverLeute.clear();
                this._melde('leute');
                // 404 (Server neu gestartet): EventSource gibt auf – selbst neu versuchen
                if (es.readyState === 2 && this._es === es && this.raum) window.setTimeout(() => this.raum && this._es === es && this._serverVerbinden(), 4000);
            };
            es.onmessage = ev => {
                let n;
                try { n = JSON.parse(ev.data); } catch { return; }
                if (n?.von === '_server') this._serverEreignis(n.daten || {});
                else if (n && ID.test(n.von)) this._empfangen(n.daten, '_server');
            };
        },

        _serverTrennen() {
            if (this._es) { this._es.onerror = null; this._es.close(); }
            this._es = null;
            this._serverOffen = false;
            this.serverLeute.clear();
        },

        _serverEreignis(d) {
            if (d.typ === 'hallo') {
                this.serverLeute = new Set((d.andere || []).filter(x => ID.test(x)));
                this._serverOffen = true;
                this._puls();
                if (this.erlaubt.has(this.id)) this._senden('stand', this._standDaten());
                else this._senden('klopf', {});
            } else if (d.typ === 'da' && ID.test(d.geraet)) {
                this.serverLeute.add(d.geraet);
                this._puls();
            } else if (d.typ === 'weg' && ID.test(d.geraet)) {
                this.serverLeute.delete(d.geraet);
            }
            this._melde('leute');
        },

        _post(daten, an = null) {
            if (!this.raum || this.raum.art !== 'server' || !this._serverOffen) return;
            this.netz.frage(`/__raum/${encodeURIComponent(this.raum.code)}/senden`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ von: this.id, an, daten })
            }).catch(() => { /* Server weg – Lebenszeichen merken es */ });
        },

        // -------------------------------------------------- Nachrichten (gossip)

        _merken(m) {
            this._gesehen.set(m, Date.now());
            if (this._gesehen.size > 6000) {
                const alt = [...this._gesehen.keys()].slice(0, 2000);
                alt.forEach(x => this._gesehen.delete(x));
            }
        },

        _senden(typ, daten, an = null) {
            const n = { m: zufall(9), o: this.id, typ, ...daten };
            if (an) n.an = an;
            this._merken(n.m);
            this._weiter(n, null);
        },

        _weiter(n, ueber) {
            const text = JSON.stringify(n);
            const direkt = n.an ? this.leitungen.get(n.an) : null;
            if (direkt?.offen) { this._schicke(direkt, text); return; }
            let ueberServer = false;
            for (const l of this.leitungen.values()) {
                if (!l.offen || l.id === ueber || l.id === n.o) continue;
                this._schicke(l, text);
            }
            if (ueber !== '_server' && this._serverOffen) {
                if (n.an) { if (this.serverLeute.has(n.an)) { this._post(n, n.an); return; } }
                // Nur über den Server, wenn dort jemand ist, den wir nicht direkt erreichen
                ueberServer = [...this.serverLeute].some(id => !this.leitungen.get(id)?.offen);
                if (ueberServer) this._post(n);
            }
        },

        _schicke(l, text) {
            try { l.kanal.send(text); } catch { /* Leitung zu – merkt _leitungZu */ }
        },

        _empfangen(n, ueber) {
            if (!n || typeof n !== 'object' || typeof n.m !== 'string' || typeof n.typ !== 'string' || !ID.test(n.o || '')) return;
            if (this._gesehen.has(n.m)) return;
            this._merken(n.m);
            if (n.o === this.id) return;
            if (!n.an || n.an !== this.id) this._weiter(n, ueber);
            if (n.an && n.an !== this.id) return;
            try { this._verarbeiten(n, ueber); } catch (fehler) { console.warn('[Zusammen]', n.typ, fehler); }
        },

        _verarbeiten(n, ueber) {
            const p = this._person(n.o);
            p.zuletzt = Date.now();
            if (ueber) p.ueber = ueber;
            p.ging = false;
            const darf = this.erlaubt.has(n.o);
            switch (n.typ) {
                case 'puls': {
                    const neu = !p.name;
                    p.name = String(n.name || '').slice(0, 32) || '?';
                    p.farbe = /^#[0-9a-f]{3,8}$/i.test(n.farbe) ? n.farbe : '#888';
                    p.client = ['web', 'app'].includes(n.client) ? n.client : ''; // ältere Fassungen verraten es nicht
                    p.beitritt = Number(n.beitritt) || Date.now();
                    const bildNeu = this._profilVon(p, 'pb', n.pb) | this._profilVon(p, 'bn', n.bn);
                    if (bildNeu && !neu) this._melde('leute');
                    if (Array.isArray(n.erlaubt) && darf) n.erlaubt.forEach(x => ID.test(x) && this.erlaubt.add(x));
                    if (neu) this._melde('leute', { neu: p });
                    if (ueber === n.o) this._ausweisSenden(n.o);
                    // Direkte Leitung aufbauen (über den Server vermittelt): das Gerät mit der kleineren ID fängt an
                    if (this.raum?.art === 'server' && this.serverLeute.has(n.o) && this.id < n.o) this._vielleichtVerbinden(n.o);
                    break;
                }
                case 'klopf':
                    if (!darf && this._binGastgeber()) this._melde('klopft', { person: p });
                    break;
                case 'rein':
                    // Wer neu ist, kennt noch niemanden – er vertraut dem Raum, den er selbst betreten hat
                    if (!darf && !(!this.erlaubt.has(this.id) && (n.ids || []).includes(this.id))) break;
                    (n.ids || []).forEach(x => ID.test(x) && this.erlaubt.add(x));
                    if (n.doc && this.erlaubt.has(this.id)) this._standMischen(n.doc, n.o);
                    if ((n.ids || []).includes(this.id) && !this.raum.drin) { this.raum.drin = true; this._melde('rein'); this._senden('stand?', {}); }
                    this._melde('leute');
                    break;
                case 'stand?':
                    if (darf && this.erlaubt.has(this.id)) this._senden('stand', this._standDaten(), n.o);
                    break;
                case 'nein':
                    if (darf && n.id === this.id) { this._melde('abgelehnt', { von: p.name }); this.verlassen({ behalten: true, still: true }); }
                    break;
                case 'stand':
                    if (!darf) break;
                    (n.erlaubt || []).forEach(x => ID.test(x) && this.erlaubt.add(x));
                    if (!this.erlaubt.has(this.id)) break;
                    this._standMischen(n.doc || {}, n.o);
                    break;
                case 'setze':
                    if (!darf) break;
                    this._mischen(n.k, n.e, n.o);
                    break;
                case 'bild?':
                    this._bildSchicken(n.h, n.o);
                    break;
                case 'bild':
                    if (!darf && !this._teile.has(n.h)) break;
                    this._bildTeil(n);
                    break;
                case 'sig':
                    this._signal(n.o, n.sdp);
                    break;
                case 'ausweis':
                    this._ausweisPruefen(p, n, ueber);
                    break;
                case 'freund?':
                    if (p.karte && ueber === n.o) this._melde('freundFrage', { person: p });
                    break;
                case 'freund!':
                    if (!this._freundAnfragen.has(n.o)) break;
                    this._freundAnfragen.delete(n.o);
                    if (n.ja && p.karte && window.Freunde) {
                        Freunde.hinzufuegen(p.karte, { bild: p.bild }).then(f => { p.freund = f; this._melde('freundNeu', { person: p }); this._melde('leute'); }).catch(() => {});
                    } else this._melde('freundNein', { person: p });
                    break;
                case 'tschuess':
                    p.ging = true;
                    this.leute.delete(n.o);
                    this._leitungSchliessen(n.o);
                    this._melde('leute', { ging: p });
                    break;
                default:
            }
        },

        // -------------------------------------------------- Freunde (Freunde.js)

        _freundAnfragen: new Set(),

        _ausweisText(von, an, hash) { return `astrie-ausweis|${this.raum?.code}|${von}|${an}|${hash}`; },

        /** Einmal pro Leitung: „ich bin der mit diesem Schlüssel“ – unterschrieben für genau diese Verbindung. */
        async _ausweisSenden(id) {
            const l = this.leitungen.get(id);
            if (!window.Freunde || !l?.offen || l.ausweis) return;
            l.ausweis = true;
            try {
                const h = await leitungsHash(l.pc);
                if (!h) { l.ausweis = false; return; }
                const a = await Freunde.ausweis(this._ausweisText(this.id, id, h));
                if (this.leitungen.get(id) === l && l.offen) this._senden('ausweis', a, id);
            } catch (fehler) { console.warn('[Zusammen] Ausweis:', fehler); }
        },

        async _ausweisPruefen(p, n, ueber) {
            // Nur direkt: über den Server oder über andere weitergereicht zählt nicht
            if (!window.Freunde || ueber !== n.o || !this.raum) return;
            const l = this.leitungen.get(n.o);
            if (!l?.offen) return;
            const h = await leitungsHash(l.pc);
            if (!h) return;
            const karte = await Freunde.ausweisPruefen(n.karte, this._ausweisText(n.o, this.id, h), n.sig);
            if (!karte || this.leitungen.get(n.o) !== l) return;
            p.karte = karte;
            p.freund = Freunde.finden(karte.id);
            if (p.freund) Freunde.gesehen(karte.id, { n: karte.n, bild: p.bild }).catch(() => {});
            if (p.freund && !this.erlaubt.has(p.id) && this._binGastgeber() && Freunde.autoRein()) {
                this.reinlassen(p.id);
                this._melde('freundRein', { person: p });
            }
            this._melde('leute');
        },

        freundWerden(id) {
            const p = this.leute.get(id);
            if (!p?.karte || !this.leitungen.get(id)?.offen) return false;
            this._freundAnfragen.add(id);
            this._senden('freund?', {}, id);
            return true;
        },

        async freundAntworten(id, ja) {
            const p = this.leute.get(id);
            if (ja && p?.karte && window.Freunde) {
                p.freund = await Freunde.hinzufuegen(p.karte, { bild: p.bild });
                this._melde('leute');
            }
            this._senden('freund!', { ja: Boolean(ja) }, id);
        },

        _person(id) {
            let p = this.leute.get(id);
            if (!p) { p = { id, name: '', farbe: '#888', beitritt: Date.now(), zuletzt: Date.now(), ueber: null }; this.leute.set(id, p); }
            return p;
        },

        _puls() {
            if (!this.raum) return;
            this._profilPruefen().catch(() => {});
            const { name, farbe, pb, bn } = this.ich();
            this._senden('puls', { name, farbe, pb, bn, client: this.netz.client, beitritt: this.raum.beitritt, erlaubt: this.erlaubt.has(this.id) ? [...this.erlaubt] : [] });
            const jetzt = Date.now();
            let geaendert = false;
            for (const p of [...this.leute.values()]) {
                if (jetzt - p.zuletzt > VERGESSEN_MS) { this.leute.delete(p.id); geaendert = true; continue; }
                const weg = jetzt - p.zuletzt > WEG_MS;
                if (weg !== Boolean(p.weg)) { p.weg = weg; p.wegSeit = weg ? p.zuletzt : null; geaendert = true; }
            }
            this._alleinPruefen();
            this._gastgeberPruefen();
            if (geaendert) this._melde('leute');
            // Neu verbinden, wo eine direkte Leitung fehlt
            if (this.raum.art === 'server') for (const id of this.serverLeute) if (this.id < id) this._vielleichtVerbinden(id);
        },

        // -------------------------------------------------- Wer ist da, wer leitet

        anwesend() {
            return [...this.leute.values()].filter(p => p.name && !p.weg && this.erlaubt.has(p.id));
        },

        gastgeber() {
            const wunsch = this.doc._gastgeber?.w;
            const da = new Set([this.id, ...this.anwesend().map(p => p.id)]);
            if (wunsch && da.has(wunsch)) return wunsch;
            // Ältester im Raum übernimmt – bei allen gleich berechnet, ohne Abstimmung
            const kandidaten = [{ id: this.id, beitritt: this.raum?.beitritt || 0 }, ...this.anwesend()].filter(x => this.erlaubt.has(x.id));
            kandidaten.sort((a, b) => a.beitritt - b.beitritt || (a.id < b.id ? -1 : 1));
            return kandidaten[0]?.id || this.id;
        },

        _binGastgeber() { return this.gastgeber() === this.id; },

        _gastgeberPruefen() {
            const g = this.gastgeber();
            if (this._letzterGastgeber && g !== this._letzterGastgeber && g === this.id) {
                const alt = this.leute.get(this._letzterGastgeber);
                this._melde('gastgeber', { alt });
            }
            this._letzterGastgeber = g;
        },

        rolleAbgeben() {
            const andere = this.anwesend().sort((a, b) => a.beitritt - b.beitritt);
            if (!andere.length) return false;
            this._lokalSetzen('_gastgeber', andere[0].id);
            this._letzterGastgeber = andere[0].id;
            this._melde('leute');
            return andere[0];
        },

        reinlassen(id) {
            if (!ID.test(id)) return;
            this.erlaubt.add(id);
            // Stand gleich mitschicken: „rein“ und ein eigener Stand könnten in anderer Reihenfolge ankommen
            this._senden('rein', { ids: [...this.erlaubt], doc: this.doc });
            this._melde('leute');
        },

        ablehnen(id) {
            this._senden('nein', { id });
            this.leute.delete(id);
            this._melde('leute');
        },

        // -------------------------------------------------- Allein (Kaboom) und Wiedersehen

        _alleinPruefen() {
            const bekannt = [...this.leute.values()].filter(p => p.name && this.erlaubt.has(p.id));
            const allein = bekannt.length > 0 && bekannt.every(p => p.weg);
            const serverWeg = this.raum.art === 'server' && !this._serverOffen;
            const offline = (allein || (serverWeg && bekannt.length > 0)) && this.erlaubt.has(this.id);
            if (offline && !this._allein) {
                this._allein = { seit: Date.now(), basis: new Map(), eigene: new Set(), netz: navigator.onLine !== false && !serverWeg };
                this._melde('allein');
            } else if (!offline && this._allein && !this._wiedersehen) {
                // Kurz sammeln, was von den anderen kommt, dann zusammenfassen
                const a = this._allein;
                this._wiedersehen = { basis: a.basis, eigene: a.eigene.size, fremde: 0, seit: a.seit };
                this._allein = null;
                window.setTimeout(() => this._wiedersehenFertig(), 2500);
                this._melde('wieder');
            }
        },

        _wiedersehenFertig() {
            const w = this._wiedersehen;
            this._wiedersehen = null;
            if (!w) return;
            this._melde('kaboom', { eigene: w.eigene, fremde: w.fremde, konflikte: this.konflikte.length, seit: w.seit });
        },

        /** Konflikt lösen: 'meins' setzt meinen Wert neu (gewinnt), 'deins' nimmt den anderen. */
        konfliktLoesen(k, wahl) {
            const i = this.konflikte.findIndex(x => x.k === k);
            if (i < 0) return;
            const c = this.konflikte[i];
            this.konflikte.splice(i, 1);
            this._schnappschuss(T('Vor dem Konflikt „{1}“', this.name(k)));
            const ziel = wahl === 'meins' ? c.meins : c.deins;
            if (!gleich(this.doc[k]?.w, ziel.w)) { this._lokalSetzen(k, ziel.w); this._anwenden(k, ziel.w); }
            this._melde('konflikte');
        },

        // -------------------------------------------------- Stand mischen

        _standDaten() {
            return { doc: this.doc, erlaubt: [...this.erlaubt] };
        },

        _standMischen(doc, von) {
            let n = 0;
            Object.entries(doc).forEach(([k, e]) => { if (this._mischen(k, e, von, { leise: true })) n++; });
            if (n) { this._melde('stand', { n }); this._sichern(); }
        },

        _eintragOk(k, e) {
            if (!e || typeof e !== 'object' || !Number.isInteger(e.t) || e.t < 0 || e.t > 1e12 || !ID.test(e.g || '')) return null;
            const S = st();
            let w;
            if (k === '_gastgeber') w = ID.test(e.w || '') ? e.w : undefined;
            else if (k === 'hintergrund') w = this._hintergrundPruefen(e.w);
            else if (S.istAussehen(k) && k !== 'backgroundType') w = e.w === null ? null : S.einstellungenPruefen({ [k]: e.w }).ok[k];
            if (w === undefined) return null;
            return { w, t: e.t, g: e.g, n: String(e.n || '').slice(0, 32), z: Number(e.z) || Date.now() };
        },

        _hintergrundPruefen(w) {
            if (w === null) return null;
            if (!w || typeof w !== 'object') return undefined;
            const typ = ['static', 'video', 'animated'].includes(w.type) ? w.type : 'static';
            if (w.art === 'url') { const u = st().urlPruefen(w.url); return u ? { art: 'url', url: u.url, type: typ } : undefined; }
            if (w.art === 'bild' && /^[0-9a-f]{32}$/.test(w.hash) && Number(w.groesse) > 0 && Number(w.groesse) <= MAX_BILD)
                return { art: 'bild', hash: w.hash, type: typ, groesse: Number(w.groesse) };
            return undefined;
        },

        _neuer(a, b) { return !b || a.t > b.t || (a.t === b.t && a.g > b.g); },

        _mischen(k, roh, von, { leise = false } = {}) {
            const e = this._eintragOk(k, roh);
            if (!e) return false;
            this.uhr = Math.max(this.uhr, e.t);
            const jetzt = this.doc[k];
            if (jetzt && jetzt.t === e.t && jetzt.g === e.g) return false;
            // Konflikt: ich habe das allein geändert, und jemand anders auch
            const basis = this._wiedersehen?.basis;
            if (basis?.has(k) && e.g !== this.id && !gleich(e.w, jetzt?.w)) {
                const vorher = basis.get(k);
                if (!vorher || this._neuer(e, vorher)) {
                    const mein = jetzt?.g === this.id ? jetzt : null;
                    if (mein && !this.konflikte.some(c => c.k === k)) {
                        this.konflikte.push({ k, meins: mein, deins: e });
                        this._melde('konflikte');
                    }
                }
            }
            if (!this._neuer(e, jetzt)) return false;
            this.doc[k] = e;
            if (this._wiedersehen) this._wiedersehen.fremde++;
            if (k !== '_gastgeber') this._protokoll(k, e);
            this._anwenden(k, e.w);
            if (!leise) {
                // Hat der andere den Konflikt schon entschieden? Dann ist er hier erledigt
                if (!this._wiedersehen && this.konflikte.some(c => c.k === k)) {
                    this.konflikte = this.konflikte.filter(c => c.k !== k);
                    this._melde('konflikte', { entschieden: { k, von: e.n } });
                }
                this._melde('setze', { k, e });
                this._sichern();
            }
            return true;
        },

        // -------------------------------------------------- Eigene Änderungen erkennen

        _aussehen() {
            const S = st();
            const alle = ns()?.laden?.() || {};
            return Object.fromEntries(Object.entries(alle).filter(([k]) => S.istAussehen(k) && k !== 'backgroundType'));
        },

        _haken() {
            const N = ns();
            if (!N || N._zusammenHaken) return;
            N._zusammenHaken = true;
            const speichern = N.speichern.bind(N);
            N.speichern = (...args) => {
                const r = speichern(...args);
                if (this.raum && !this._pruefenGeplant) {
                    this._pruefenGeplant = true;
                    queueMicrotask(() => { this._pruefenGeplant = false; this._lokalPruefen(); });
                }
                return r;
            };
            window.addEventListener('astrie-background-changed', () => { if (this.raum) this._hintergrundLokal(); });
            // Neues Profilbild/Banner oder neuer Name: sofort an alle, nicht erst beim nächsten Puls
            window.addEventListener('astrie-account-changed', async () => {
                if (!this.raum) return;
                await this._profilPruefen().catch(() => {});
                this._puls();
                this._melde('leute');
            });
        },

        _hgSchluessel() {
            const alle = ns()?.laden?.() || {};
            return JSON.stringify(st().HINTERGRUND_SCHLUESSEL.filter(k => k !== 'hintergrundDatum').map(k => alle[k] ?? null));
        },

        _lokalPruefen() {
            const jetzt = this._aussehen();
            const alt = this._bekannt;
            this._bekannt = jetzt;
            // Hintergrund nur gespeichert (ohne Ereignis)? Dann trotzdem mitteilen
            const hg = this._hgSchluessel();
            if (hg !== this._hgBekannt) { this._hgBekannt = hg; if (this._fremd <= 0) window.setTimeout(() => this._hintergrundLokal(), 30); }
            if (this._fremd > 0) return;
            const keys = new Set([...Object.keys(jetzt), ...Object.keys(alt)]);
            // Farbe aus dem Album-Cover wechselt mit jedem Lied – das bleibt auf diesem Gerät
            const cover = jetzt.materialYouSource === 'cover';
            keys.forEach(k => {
                if (gleich(jetzt[k], alt[k])) return;
                if (cover && (k === 'materialYouColor' || k === 'materialYouPalette')) return;
                const w = k in jetzt ? jetzt[k] : null;
                if (gleich(this.doc[k]?.w ?? null, w)) return;
                this._lokalSetzen(k, w);
            });
        },

        _lokalSetzen(k, w) {
            if (!this.raum) return;
            if (this._allein && !this._allein.basis.has(k)) this._allein.basis.set(k, this.doc[k] || null);
            if (this._allein) this._allein.eigene.add(k);
            const e = this._eintrag(w);
            this.doc[k] = e;
            if (k !== '_gastgeber') this._protokoll(k, e);
            if (this.erlaubt.has(this.id) && (this.raum.drin || this.raum.erstellt)) this._senden('setze', { k, e });
            this._melde('setze', { k, e, lokal: true });
            this._sichern();
        },

        async _hintergrundEintrag() {
            const N = ns();
            const h = N?.hintergrundLaden?.();
            if (!h?.url) return null;
            if (h.nurLokal) return undefined; // importiertes Wallpaper: bleibt auf diesem Gerät
            if (h.url.startsWith('indexeddb:')) {
                try {
                    const blob = await N._loadWallpaperBlob(h.url.slice('indexeddb:'.length));
                    if (!blob || blob.size > MAX_BILD) return undefined;
                    const hash = hex((await sha(await blob.arrayBuffer())).slice(0, 16));
                    this._bilder.set(hash, blob);
                    return { art: 'bild', hash, type: h.type || 'static', groesse: blob.size };
                } catch { return undefined; }
            }
            const u = st().urlPruefen(h.url);
            return u ? { art: 'url', url: u.url, type: h.type || 'static' } : undefined;
        },

        async _hintergrundLokal() {
            if (this._fremd > 0) return;
            const w = await this._hintergrundEintrag();
            if (w === undefined || this._fremd > 0) return;
            if (gleich(this.doc.hintergrund?.w, w)) return;
            this._lokalSetzen('hintergrund', w);
        },

        // -------------------------------------------------- Werte anderer anwenden (live)

        _anwenden(k, w) {
            if (k === '_gastgeber') { this._melde('leute'); return; }
            if (k === 'hintergrund') { this._hintergrundAnwenden(w); return; }
            const N = ns();
            this._fremd++;
            try {
                const alle = N.laden();
                if (w === null) delete alle[k]; else alle[k] = w;
                N.speichern(alle);
                this._bekannt = this._aussehen();
                this._live(k, w);
            } catch (fehler) {
                console.warn('[Zusammen] Anwenden', k, fehler);
            } finally {
                window.setTimeout(() => { this._fremd = Math.max(0, this._fremd - 1); this._bekannt = this._aussehen(); }, 0);
            }
        },

        /** Was ohne Neuladen sofort sichtbar wird. Der Rest wirkt nach dem nächsten Neuladen. */
        _live(k, w) {
            const versuch = fn => { try { fn(); return true; } catch { return false; } };
            if (/^materialYou/.test(k)) {
                return versuch(() => {
                    ns().syncMaterialYou();
                    window.dispatchEvent(new CustomEvent('astrie-material-you', { detail: {} }));
                    window.dispatchEvent(new CustomEvent('astrie-material-you-palette', { detail: { primary: null } }));
                });
            }
            const T_ = window.Touch;
            if (k === 'touchDesign' && T_?.designSetzen) return versuch(() => T_.designSetzen(w || 'material'));
            if (k === 'touchSchema' && T_?._schemaAnwenden) return versuch(() => { T_._schemaAnwenden(); T_._einstellungZeigen?.(); });
            if ((k === 'touchSchleier' || k === 'touchHintergrund') && T_?._hintergrundAnwenden) return versuch(() => T_._hintergrundAnwenden());
            if (k === 'animationen' && window.Animationen?.anwenden) return versuch(() => Animationen.anwenden());
            if (k === 'menueStil' && window.Menue?._einstellungZeigen) return versuch(() => Menue._einstellungZeigen());
            if (/^expressive/.test(k) && window.Expressive) return versuch(() => { Expressive.hgLaden(); Expressive._aussehen(); Expressive._planen(); });
            if (/^taskleiste/.test(k) && window.Taskleiste?.anwenden) return versuch(() => Taskleiste.anwenden());
            if (k === 'introAnimation' || k === 'osuStandardSkin') return true; // gilt beim nächsten Mal von selbst
            this.neustart = this.neustart || new Set();
            this.neustart.add(k);
            this._melde('neustart');
            return false;
        },

        async _hintergrundAnwenden(w) {
            const N = ns();
            if (!w) return;
            if (w.art === 'url') {
                this._fremd++;
                try { N.hintergrundSpeichern(w.url, w.type); N.ladeHintergrund?.(w.url, w.type); } finally { window.setTimeout(() => { this._fremd--; }, 50); }
                return;
            }
            const blob = this._bilder.get(w.hash);
            if (!blob) { this._bildHolen(w.hash); return; }
            const jetzt = await this._hintergrundEintrag();
            if (jetzt?.hash === w.hash) return;
            const fmt = await st().formatErkennen(blob);
            if (!fmt) return;
            const sauber = fmt.type === 'static' && window.Sicherung?._ohneExif ? await Sicherung._ohneExif(blob) : blob;
            const datei = new File([sauber], `zusammen-${Date.now()}.${fmt.endung}`, { type: fmt.mime });
            this._fremd++;
            try {
                await new Promise((ok, nein) => N.speichereDateiAlsHintergrund(datei, fmt.type, (gut, f) => gut ? ok() : nein(f)));
                const id = N.hintergrundLaden()?.wallpaperId;
                if (id && this.raum && !this.raum.neueWallpaper.includes(id)) this.raum.neueWallpaper.push(id);
                this._sichern();
            } catch (fehler) {
                console.warn('[Zusammen] Hintergrund', fehler);
            } finally {
                window.setTimeout(() => { this._fremd--; }, 50);
            }
        },

        _bildHolen(hash, bei = null) {
            if (this._teile.has(hash) && Date.now() - this._teile.get(hash).seit < 20000) return;
            this._teile.set(hash, { seit: Date.now(), teile: [], n: 0 });
            const von = bei || this.doc.hintergrund?.g;
            this._senden('bild?', { h: hash }, von && von !== this.id && this.leute.get(von) && !this.leute.get(von).weg ? von : null);
        },

        async _bildSchicken(hash, an) {
            const blob = this._bilder.get(hash);
            if (!blob || !ID.test(an)) return;
            const bytes = new Uint8Array(await blob.arrayBuffer());
            const n = Math.ceil(bytes.length / STUECK);
            for (let i = 0; i < n; i++) {
                const l = this.leitungen.get(an);
                // Nicht schneller schicken, als die Leitung abnimmt
                while (l?.offen && l.kanal.bufferedAmount > 1e6) await warte(30);
                this._senden('bild', { h: hash, i, n, d: b64gross(bytes.subarray(i * STUECK, (i + 1) * STUECK)) }, an);
                if (i % 8 === 7) await warte(0);
            }
        },

        async _bildTeil(m) {
            if (!/^[0-9a-f]{32}$/.test(m.h) || !Number.isInteger(m.i) || !Number.isInteger(m.n) || m.n > MAX_BILD / STUECK + 1 || m.i < 0 || m.i >= m.n) return;
            let t = this._teile.get(m.h);
            if (!t) { t = { seit: Date.now(), teile: [], n: m.n }; this._teile.set(m.h, t); }
            t.n = m.n;
            if (t.teile[m.i]) return;
            try { t.teile[m.i] = Uint8Array.from(atob(m.d), c => c.charCodeAt(0)); } catch { return; }
            this._melde('bild', { hash: m.h, fertig: t.teile.filter(Boolean).length, von: t.n });
            if (t.teile.filter(Boolean).length < t.n) return;
            this._teile.delete(m.h);
            const blob = new Blob(t.teile);
            const hash = hex((await sha(await blob.arrayBuffer())).slice(0, 16));
            if (hash !== m.h) return; // unterwegs verändert – wegwerfen
            this._bilder.set(hash, blob);
            if (this.doc.hintergrund?.w?.hash === hash) this._hintergrundAnwenden(this.doc.hintergrund.w);
            let profil = false;
            for (const p of this.leute.values()) {
                if (p.bildHash === hash) { p.bild = this._bildUrl(hash); profil = true; }
                if (p.bannerHash === hash) { p.banner = this._bildUrl(hash); profil = true; }
            }
            if (profil) this._melde('leute');
        },

        // -------------------------------------------------- WebRTC

        _iceServer() {
            return localStorage.getItem(STUN) === 'an' ? [{ urls: 'stun:stun.l.google.com:19302' }] : [];
        },

        /** Manche Datenschutz-Browser (z. B. Helium) sperren WebRTC: dann gibt es keine einzige Adresse. */
        _gesperrtPruefen(pc) {
            const gesperrt = ohneKandidaten(pc.localDescription?.sdp);
            if (gesperrt && !this.webrtcGesperrt) { this.webrtcGesperrt = true; this._melde('gesperrt'); }
            return gesperrt;
        },

        _neueLeitung(id, { anbieter }) {
            this._leitungSchliessen(id);
            const pc = this.netz.leitung({ iceServers: this._iceServer() });
            const l = { id, pc, kanal: null, offen: false, seit: Date.now(), anbieter };
            const einrichten = k => {
                l.kanal = k;
                k.onopen = () => { l.offen = true; this._leitungOffen(l); };
                k.onclose = () => this._leitungZu(l);
                k.onmessage = ev => {
                    let n;
                    try { n = JSON.parse(ev.data); } catch { return; }
                    // Einladung ohne Server: die erste Nachricht verrät, wer am anderen Ende ist
                    if (l.id.startsWith('?') && n && ID.test(n.o || '') && n.typ === 'puls') this._leitungUmbenennen(l, n.o);
                    this._empfangen(n, l.id);
                };
            };
            if (anbieter) einrichten(pc.createDataChannel('astrie', { ordered: true }));
            else pc.ondatachannel = ev => einrichten(ev.channel);
            pc.onconnectionstatechange = () => {
                if (['failed', 'closed'].includes(pc.connectionState)) this._leitungZu(l);
                this._melde('leute');
            };
            this.leitungen.set(id, l);
            return l;
        },

        _leitungUmbenennen(l, id) {
            if (this.leitungen.get(l.id) === l) this.leitungen.delete(l.id);
            const alt = this.leitungen.get(id);
            if (alt && alt !== l) { try { alt.pc.close(); } catch { /* egal */ } }
            l.id = id;
            this.leitungen.set(id, l);
        },

        _leitungOffen(l) {
            this._melde('leitung', { leitung: l });
            // Gleich vorstellen und den Stand schicken
            this._puls();
            if (this.erlaubt.has(this.id)) this._senden('stand', this._standDaten());
            this._melde('leute');
        },

        _leitungZu(l) {
            if (!l.offen && l.zu) return;
            l.offen = false;
            l.zu = true;
            if (this.leitungen.get(l.id) === l) this.leitungen.delete(l.id);
            try { l.pc.close(); } catch { /* schon zu */ }
            this._melde('leute');
        },

        _leitungSchliessen(id) {
            const l = this.leitungen.get(id);
            if (l) { l.zu = true; l.offen = false; this.leitungen.delete(id); try { l.pc.close(); } catch { /* egal */ } }
        },

        async _vielleichtVerbinden(id) {
            const l = this.leitungen.get(id);
            if (l && (l.offen || Date.now() - l.seit < 9000)) return;
            const neu = this._neueLeitung(id, { anbieter: true });
            try {
                await neu.pc.setLocalDescription(await neu.pc.createOffer());
                await iceFertig(neu.pc);
                this._gesperrtPruefen(neu.pc);
                if (this.leitungen.get(id) === neu) this._senden('sig', { sdp: neu.pc.localDescription.toJSON() }, id);
            } catch (fehler) {
                console.warn('[Zusammen] Angebot', fehler);
            }
        },

        async _signal(von, sdp) {
            if (!sdp || !['offer', 'answer'].includes(sdp.type) || typeof sdp.sdp !== 'string' || sdp.sdp.length > 20000) return;
            try {
                if (sdp.type === 'offer') {
                    const l = this._neueLeitung(von, { anbieter: false });
                    await l.pc.setRemoteDescription(sdp);
                    await l.pc.setLocalDescription(await l.pc.createAnswer());
                    await iceFertig(l.pc);
                    this._senden('sig', { sdp: l.pc.localDescription.toJSON() }, von);
                } else {
                    const l = this.leitungen.get(von);
                    if (l && l.pc.signalingState === 'have-local-offer') await l.pc.setRemoteDescription(sdp);
                }
            } catch (fehler) {
                console.warn('[Zusammen] Signal', fehler);
            }
        },

        // -------------------------------------------------- Ohne Server: Einladung per QR, Antwort per QR

        /** Gastgeber: neue Einladung (eine je Gerät, 2 Minuten gültig). */
        async einladen() {
            if (!this.raum) await this.raumOeffnen();
            const einladung = zufall(6);
            const l = this._neueLeitung(`?${einladung}`, { anbieter: true });
            l.einladung = einladung;
            await l.pc.setLocalDescription(await l.pc.createOffer());
            await iceFertig(l.pc);
            if (this._gesperrtPruefen(l.pc)) throw new Error(T('Dein Browser blockiert direkte Verbindungen (WebRTC). Ohne Server geht es so nicht – über den Heimnetz-Server schon.'));
            this._wartet.set(einladung, l);
            window.setTimeout(() => { if (this._wartet.get(einladung) === l && !l.offen) { this._wartet.delete(einladung); this._leitungZu(l); } }, EINLADUNG_MS);
            const daten = {
                f: 'astrie-raum', v: 1, c: this.raum.code, n: this.ich().name, l: 1 + this.anwesend().length,
                i: einladung, s: sdpKurz(l.pc.localDescription.sdp)
            };
            const text = await st().packen(JSON.stringify(daten));
            return { einladung, leitung: l, link: `${this.netz.adresse()}/#zusammen=${text}`, ablauf: Date.now() + EINLADUNG_MS };
        },

        /** Einladung lesen (für die Anzeige vor dem Beitreten). */
        async einladungLesen(teil) {
            const roh = String(teil).replace(/^.*#zusammen=/, '').trim();
            const d = JSON.parse(await st().entpacken(roh));
            if (d?.f !== 'astrie-raum' || !CODE.test(d.c) || !/^[A-Za-z0-9_-]{4,16}$/.test(d.i)) throw new Error(T('Das ist keine AstrieOS-Einladung.'));
            if (d.v > 1) throw new Error(T('Diese Einladung stammt von einer neueren AstrieOS-Version.'));
            return { code: d.c, name: String(d.n || '?').slice(0, 32), leute: Math.min(50, Number(d.l) || 1), einladung: d.i, sdp: d.s };
        },

        /** Gast: Einladung annehmen → Antwort-Code (für die Webcam des Gastgebers). */
        async einladungAnnehmen(e) {
            if (this.raum && this.raum.code !== e.code) await this.verlassen({ behalten: true, still: true });
            if (!this.raum) this._start({ code: e.code, art: 'direkt', erstellt: false });
            const l = this._neueLeitung(`?${e.einladung}`, { anbieter: false });
            await l.pc.setRemoteDescription(sdpLang(e.sdp, 'offer'));
            await l.pc.setLocalDescription(await l.pc.createAnswer());
            await iceFertig(l.pc);
            const antwort = { f: 'astrie-raum-antwort', v: 1, i: e.einladung, n: this.ich().name, s: sdpKurz(l.pc.localDescription.sdp) };
            this._melde('raum');
            return { leitung: l, text: `astrie-antwort:${await st().packen(JSON.stringify(antwort))}` };
        },

        /** Gastgeber: Antwort-Code (von der Webcam, aus Datei oder eingefügt) annehmen. */
        async antwortAnnehmen(text) {
            const roh = String(text).trim().replace(/^astrie-antwort:/, '');
            const d = JSON.parse(await st().entpacken(roh));
            if (d?.f !== 'astrie-raum-antwort') throw new Error(T('Das ist kein Antwort-Code.'));
            const l = this._wartet.get(d.i);
            if (!l) throw new Error(T('Diese Einladung ist abgelaufen. Mach eine neue.'));
            await l.pc.setRemoteDescription(sdpLang(d.s, 'answer'));
            this._wartet.delete(d.i);
            return { leitung: l, name: String(d.n || '?').slice(0, 32) };
        },

        symbole(l) { return symboleAus(l?.pc); },

        /** Nach „Ja, gleich“: das Gerät hinter dieser Leitung darf mitmachen. */
        bestaetigen(l) {
            const id = l?.id;
            if (id && ID.test(id) && this.erlaubt.has(this.id)) this.reinlassen(id);
        },

        trennen(l) { if (l) this._leitungZu(l); },

        // -------------------------------------------------- Verlauf & Schnappschüsse

        name(k) {
            const N = {
                hintergrund: 'Hintergrund', materialYouColor: 'Farbe', materialYouEnabled: 'Material You', materialYouPaletteName: 'Farbpalette',
                materialYouSource: 'Farbquelle', touchDesign: 'Handy-Design', touchSchema: 'Hell/Dunkel (Handy)', touchSchleier: 'Abdunkeln (Handy)',
                touchHintergrund: 'Hintergrund (Handy)', touchHelligkeit: 'Helligkeit (Handy)', touchStickerKacheln: 'Sticker-Kacheln', animationen: 'Animationen',
                menueStil: 'Menü-Stil', taskleistenStil: 'Taskleisten-Stil', expressiveDesktop: 'Expressive-Desktop', expressiveHintergrund: 'Hintergrund (Expressive)', expressiveHintergruende: 'Eigene Hintergründe (Expressive)', taskleistenAnimation: 'Taskleisten-Animation', taskleistenAblauf: 'Taskleiste ausblenden', desktopManager: 'Desktop', introAnimation: 'Intro', orbitBuehne: 'Orbit-Bühne', orbitDesktop: 'Orbit-Desktop',
                orbitSternbilder: 'Sternbilder', orbitTakt: 'Kern im Takt', visualizerEnabled: 'Visualizer', visualizerPlacement: 'Visualizer-Platz',
                visualizerDesktopSide: 'Visualizer-Seite', osuStandardSkin: 'osu!-Skin', tvGroesse: 'Größe (TV)', tvKontrast: 'Kontrast (TV)'
            };
            return T(N[k] || st()?.GRUPPE?.(k) || k);
        },

        _protokoll(k, e) {
            this.verlauf.push({ k, w: e.w, g: e.g, n: e.n, z: e.z });
            if (this.verlauf.length > 200) this.verlauf.splice(0, this.verlauf.length - 200);
            this._seitSchnapp = (this._seitSchnapp || 0) + 1;
            if (this._seitSchnapp >= 15) this._schnappschuss(T('Automatisch'));
        },

        _schnappschuss(grund) {
            this._seitSchnapp = 0;
            const werte = Object.fromEntries(Object.entries(this.doc).filter(([k]) => k !== '_gastgeber').map(([k, e]) => [k, e.w]));
            this.schnappschuesse.push({ z: Date.now(), grund, werte });
            if (this.schnappschuesse.length > 12) this.schnappschuesse.shift();
            this._sichern();
        },

        /** Zu einem Schnappschuss zurück – für alle im Raum (als neue Änderung, also wieder rückgängig zu machen). */
        schnappschussZurueck(i) {
            const s = this.schnappschuesse[i];
            if (!s) return false;
            this._schnappschuss(T('Vor dem Zurückspringen'));
            const keys = new Set([...Object.keys(s.werte), ...Object.keys(this.doc).filter(k => k !== '_gastgeber')]);
            keys.forEach(k => {
                const w = k in s.werte ? s.werte[k] : null;
                if (gleich(this.doc[k]?.w ?? null, w)) return;
                this._lokalSetzen(k, w);
                this._anwenden(k, w);
            });
            return true;
        },

        // -------------------------------------------------- Verlassen

        async verlassen({ behalten = true, still = false } = {}) {
            if (!this.raum) return;
            const raum = this.raum;
            this._senden('tschuess', {});
            window.clearInterval(this._takt);
            this._serverTrennen();
            for (const id of [...this.leitungen.keys()]) this._leitungSchliessen(id);
            this._wartet.clear();
            this.raum = null;
            this.leute.clear();
            this._allein = null;
            this._wiedersehen = null;
            this.konflikte = [];
            this.neustart = null;
            sessionStorage.removeItem(SPEICHER);
            if (!behalten && raum.vorher && window.SetupTeilen?._zurueckdrehen) {
                const N = ns();
                const bleibt = raum.vorher.hintergrundWallpaperId;
                for (const id of raum.neueWallpaper || []) if (id !== bleibt) { try { await N.entferneWallpaper(id); } catch { /* egal */ } }
                await SetupTeilen._zurueckdrehen({ einstellungen: raum.vorher, neueMods: [] }, { neuLaden: true });
                return;
            }
            if (!still) this._melde('verlassen');
            this._melde('raum');
        },

        // -------------------------------------------------- Neuladen überstehen

        _sichern() {
            if (!this.raum) return;
            window.clearTimeout(this._sicherTimer);
            this._sicherTimer = window.setTimeout(() => {
                if (!this.raum) return;
                try {
                    sessionStorage.setItem(SPEICHER, JSON.stringify({
                        raum: this.raum, doc: this.doc, uhr: this.uhr, erlaubt: [...this.erlaubt],
                        verlauf: this.verlauf.slice(-80), schnappschuesse: this.schnappschuesse.slice(-6)
                    }));
                } catch { /* voll – egal */ }
            }, 400);
        },

        _wiederaufnehmen() {
            let s = null;
            try { s = JSON.parse(sessionStorage.getItem(SPEICHER) || 'null'); } catch { s = null; }
            if (!s?.raum || !CODE.test(s.raum.code || '')) return false;
            this.doc = s.doc || {};
            this.uhr = Number(s.uhr) || 0;
            this.erlaubt = new Set(s.erlaubt || []);
            this.verlauf = s.verlauf || [];
            this.schnappschuesse = s.schnappschuesse || [];
            this.konflikte = [];
            this._start({ wiederherstellen: s.raum });
            this._melde('raum');
            return true;
        },

        _melde(typ, detail = {}) {
            window.dispatchEvent(new CustomEvent('astrie-zusammen', { detail: { typ, ...detail } }));
        },

        _sdpKurz: sdpKurz,
        _sdpLang: sdpLang
    };

    window.Zusammen = Zusammen;

    // ------------------------------------------------------------------ Start: nach der Anmeldung weitermachen / Link öffnen

    const gesperrt = () => {
        const g = document.querySelector('.Gretter-ui');
        return Boolean(g && (g.checkVisibility ? g.checkVisibility() : g.offsetWidth));
    };
    const nachAnmeldung = fn => {
        if (!gesperrt()) { fn(); return; }
        window.addEventListener('astrie-session-started', () => window.setTimeout(fn, 400), { once: true });
    };

    const start = () => {
        if (!window.SetupTeilen?.intern) return;
        const hash = location.hash;
        if (hash.startsWith('#zusammen=') || hash.startsWith('#raum=')) {
            history.replaceState(null, '', location.pathname + location.search);
            nachAnmeldung(() => window.ZusammenUI?.linkOeffnen?.(hash));
            return;
        }
        if (sessionStorage.getItem(SPEICHER)) nachAnmeldung(() => Zusammen._wiederaufnehmen());
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => window.setTimeout(start, 0), { once: true });
    else window.setTimeout(start, 0);
})();
