/* AstrieOS – Musik-Helfer: Was läuft in anderen Programmen am PC (YouTube Music, Spotify, VLC …)? Für Lyrics.js und Wallpaper.
 *
 *   MusikHelfer.an / setzen(true)        anfangs aus. Fragt nur, solange auch Lyrics an sind.
 *   MusikHelfer.stand                    aus | sucht | fehlt (kein Helfer gestartet) | gesperrt (im Browser abgelehnt) | da
 *   MusikHelfer.programme()              [{ name, anzeige, browser, an, spielt }]
 *   MusikHelfer.versatz(name) / versetzen(name, s)   Sekunden, um die der Text bei diesem Programm früher (+) oder später (−) kommt
 *   MusikHelfer.alt                      true: Der Helfer auf dem PC ist eine ältere Fassung (Zeit ungenau)
 *   MusikHelfer.lied()                   { id, media, titel, kuenstler, programm, browser } oder null
 *   Ereignis „astrie-musikhelfer“        Stand oder Programme haben sich geändert
 *
 * Eine Webseite darf nicht sehen, was andere Programme spielen. Darum läuft auf dem PC ein kleines Programm
 * (Werkzeuge/Musik/astrie_musik.py), das nur AstrieOS auf demselben Gerät antwortet.
 * Browser sind anfangs aus: Dort hieße „Lied“ auch jedes Video, und dessen Titel ginge an LRCLIB. */
(() => {
    const ns = () => window.Nutzerspeicher;
    const ADRESSE = 'http://127.0.0.1:47810';
    const BROWSER = /^(chrom|google-chrome|firefox|brave|vivaldi|opera|microsoft-edge|msedge|edge|helium|librewolf|floorp|zen|waterfox|epiphany|falkon|plasma-browser)/i;
    const NAMEN = { vlc: 'VLC', mpv: 'mpv', limusic: 'LiMusic', 'plasma-browser-integration': 'Browser (Plasma)' };
    const schoen = n => NAMEN[n.toLowerCase()] || n.charAt(0).toUpperCase() + n.slice(1);

    /** Sieht für Lyrics.js aus wie ein Audio-Element. Zwischen zwei Antworten läuft die Uhr selbst weiter. */
    class Fern {
        constructor(x) { this.id = x.id; this.duration = x.dauer; this.readyState = 4; this.playbackRate = 1; this.paused = !x.spielt; this.zeit = x.zeit; this.ab = performance.now(); this.src = 'helfer'; }
        get currentTime() { const t = this.zeit + (this.paused ? 0 : (performance.now() - this.ab) / 1000); return this.duration ? Math.min(t, this.duration) : t; }
        set currentTime(t) {
            this.zeit = t; this.ab = performance.now(); this.gesprungen = this.ab;
            fetch(`${ADRESSE}/springen`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: this.id, zeit: t }), credentials: 'omit' }).catch(() => {});
        }
        /** → true, wenn sich etwas Hörbares geändert hat (Pause, gesprungen) */
        abgleichen(x, gefragt) {
            if (this.gesprungen > gefragt) return false;           // die Antwort ist älter als unser Sprung
            const weg = x.zeit - this.currentTime, anders = this.paused === x.spielt || Math.abs(weg) > 0.2;
            // Die genaue Uhr führt der Helfer. Nur kleine Schwankungen der Anfrage selbst sanft angleichen.
            this.zeit = anders || !x.spielt ? x.zeit : this.currentTime + weg * 0.5;
            this.ab = performance.now();
            this.paused = !x.spielt;
            return anders;
        }
    }

    /** Chrome und Firefox fragen, bevor eine Webseite Programme auf diesem Gerät erreicht. Hat der Nutzer abgelehnt? */
    async function gesperrt() {
        for (const name of ['loopback-network', 'local-network-access']) {
            try { return (await navigator.permissions.query({ name })).state === 'denied'; } catch { /* den Namen kennt dieser Browser nicht */ }
        }
        return false;
    }

    let uhr = 0, laeuft = false, gemeldet = '', liste = [], aktuell = null, neuling = '', wechsel = {}, fehlt = 0;

    const MusikHelfer = {
        stand: 'aus', alt: false, ADRESSE,
        get an() { return this._wahl().an === true; },
        _wahl() { return ns()?.getSetting?.('musikHelfer', null) || {}; },
        setzen(an) { ns()?.setSetting?.('musikHelfer', { ...this._wahl(), an: Boolean(an) }); fehlt = 0; this.stand = an ? 'sucht' : 'aus'; this._melden(); this.takt(); },
        erlaubt(name) { return this._wahl().programme?.[name] ?? !BROWSER.test(name); },
        erlauben(name, an) { const w = this._wahl(); ns()?.setSetting?.('musikHelfer', { ...w, programme: { ...w.programme, [name]: Boolean(an) } }); gemeldet = ''; this._melden(); this.takt(); },
        versatz(name) { const v = Number(this._wahl().versatz?.[name]); return Number.isFinite(v) ? Math.max(-5, Math.min(5, v)) : 0; },
        versetzen(name, s) {
            const w = this._wahl(), v = s === 0 ? 0 : Math.max(-5, Math.min(5, Math.round((this.versatz(name) + s) * 10) / 10));
            ns()?.setSetting?.('musikHelfer', { ...w, versatz: { ...w.versatz, [name]: v } });
            if (aktuell?.name === name) aktuell.versatz = v;
            gemeldet = '';
            this._melden();
            window.Lyrics?.takt();
        },
        programme() {
            const aus = new Map();
            for (const x of liste) aus.set(x.name, { name: x.name, anzeige: schoen(x.name), browser: BROWSER.test(x.name), an: this.erlaubt(x.name), versatz: this.versatz(x.name), spielt: x.spielt || Boolean(aus.get(x.name)?.spielt) });
            return [...aus.values()];
        },
        lied() { return this.stand === 'da' ? aktuell : null; },
        jetztFragen() { fehlt = 0; return this.takt(); },

        _melden() {
            const neu = JSON.stringify([this.stand, this.alt, this.programme()]);
            if (neu === gemeldet) return;
            gemeldet = neu;
            window.dispatchEvent(new CustomEvent('astrie-musikhelfer'));
        },

        async takt() {
            window.clearTimeout(uhr);
            if (!this.an || !window.Lyrics?.an) { this.stand = 'aus'; liste = []; this._nehmen([], 0); this._melden(); return; }
            if (laeuft) return;
            laeuft = true;
            const gefragt = performance.now();
            try {
                const a = await fetch(`${ADRESSE}/musik`, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout?.(this.stand === 'da' ? 5000 : 60000) });      // lang, weil der Browser beim ersten Mal nachfragt
                const d = await a.json();
                if (d?.astrie !== 'musik' || !Array.isArray(d.spieler)) throw new Error('kein Musik-Helfer');
                // Unser eigener Ton taucht als Browser-Tab ebenfalls auf: „AstrieOS“ oder mit dem Titel, den wir den Medientasten nennen.
                const eigenes = navigator.mediaSession?.metadata?.title;
                liste = d.spieler.filter(x => typeof x?.id === 'string' && typeof x.name === 'string' && typeof x.titel === 'string' && !(BROWSER.test(x.name) && (/^AstrieOS\b/.test(x.titel) || x.titel === eigenes)))
                    .map(x => ({ id: x.id, name: x.name.slice(0, 60), titel: x.titel, kuenstler: String(x.kuenstler || ''), spielt: x.spielt === true, zeit: Number(x.zeit) || 0, dauer: Number(x.dauer) || 0 }));
                this.alt = !(d.v >= 3);
                this.stand = 'da';
                fehlt = 0;
            } catch { this.stand = await gesperrt() ? 'gesperrt' : 'fehlt'; liste = []; fehlt++; }
            laeuft = false;
            if (!this.an || !window.Lyrics?.an) { this.takt(); return; }
            const bald = this._nehmen(liste, gefragt);
            this._melden();
            window.clearTimeout(uhr);
            uhr = window.setTimeout(() => this.takt(), this.stand !== 'da' ? fehlt < 5 ? 5000 : 30000 : bald ? 350 : aktuell && !aktuell.media.paused ? 1000 : 2000);
        },

        /** Was zählt gerade? Was spielt, geht vor. Sonst bleibt das letzte Programm. → true: gleich nochmal fragen */
        _nehmen(alle, gefragt) {
            const da = alle.filter(x => this.erlaubt(x.name)), x = da.find(y => y.spielt && y.id === aktuell?.media.id) || da.find(y => y.spielt) || da.find(y => y.id === aktuell?.media.id) || da[0];
            const id = x ? `h:${x.id}:${x.titel}:${x.kuenstler}:${Math.round(x.dauer)}` : '';
            if (!x) { const war = aktuell; aktuell = null; neuling = ''; if (war) this._weiter(); return false; }
            if (aktuell?.id === id) { neuling = ''; if (aktuell.media.abgleichen(x, gefragt)) this._weiter(); return false; }
            // Beim Liedwechsel kommt oft erst der Titel und dann die Länge: erst nehmen, wenn es zweimal gleich war.
            if (neuling !== id) { neuling = id; return true; }
            // Wer mit Crossfade weiterschaltet, sieht schon den neuen Titel, aber noch die Länge vom alten Lied. Damit fände die Suche das Falsche.
            const titel = `${x.titel}:${x.kuenstler}`;
            if (wechsel.titel !== titel) wechsel = { titel, ab: performance.now() };
            const alteLaenge = aktuell?.media.id === x.id && (aktuell.titel !== x.titel || aktuell.kuenstler !== x.kuenstler) && Math.abs(aktuell.media.duration - x.dauer) < 0.01;
            if ((alteLaenge || !x.dauer) && performance.now() - wechsel.ab < 4000) return true;
            neuling = '';
            aktuell = { id, media: new Fern(x), titel: x.titel, kuenstler: x.kuenstler, programm: schoen(x.name), name: x.name, versatz: this.versatz(x.name), browser: BROWSER.test(x.name) };
            this._weiter();
            return false;
        },
        _weiter() { window.Lyrics?.takt(); window.WebWallpaper?.medienAuffrischen?.(); }
    };

    window.MusikHelfer = MusikHelfer;
    for (const art of ['astrie-session-started', 'astrie-account-changed']) window.addEventListener(art, () => MusikHelfer.jetztFragen());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) MusikHelfer.takt(); });
    MusikHelfer.takt();
})();
