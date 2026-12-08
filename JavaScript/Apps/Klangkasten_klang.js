/* Klangkasten – Klang-Engine: Instrumente (Synthesizer, osu!-Skin-Hitsounds, eigene Aufnahme, Mod-Instrumente),
 * Abspielen über Web Audio, Rendern als Loop/Ton (OfflineAudioContext) und WAV-Ausgabe.
 * Die App selbst (Raster, Handy-Pads, Speichern) steht in JavaScript/Apps/Klangkasten.js. */
(() => {
    const RATE = 44100;

    // Feste Spuren. „datei“ = Name des osu!-Hitsounds, den ein Skin dafür liefern kann.
    const INSTRUMENTE = [
        { id: 'bass', name: 'Bass', datei: 'drum-hitnormal', farbe: '#e0a0ff', pad: '#c9a7ff' },
        { id: 'clap', name: 'Clap', datei: 'normal-hitclap', farbe: '#7ad7e8', pad: '#68c8ff' },
        { id: 'hihat', name: 'Hi-Hat', datei: 'soft-hitwhistle', farbe: '#6fe0b0', pad: '#7ee0a8' },
        { id: 'finish', name: 'Finish', datei: 'drum-hitfinish', farbe: '#ff8fc0', pad: '#ff6fae' },
        { id: 'tick', name: 'Slider-Tick', datei: 'soft-slidertick', farbe: '#9fb4ff', pad: '#9fb4ff' },
        { id: 'aufnahme', name: 'Eigene Aufnahme', datei: null, farbe: '#ffb86b', pad: '#ffffff' }
    ];

    // ------------------------------------------------------------------ Synthesizer (einmal gerendert, dann Puffer)

    function rauschen(c, dauer) {
        const puffer = c.createBuffer(1, Math.ceil(dauer * c.sampleRate), c.sampleRate);
        const daten = puffer.getChannelData(0);
        for (let i = 0; i < daten.length; i++) daten[i] = Math.random() * 2 - 1;
        const quelle = c.createBufferSource();
        quelle.buffer = puffer;
        return quelle;
    }

    function filter(c, typ, frequenz, q = 0.7) {
        const f = c.createBiquadFilter();
        f.type = typ;
        f.frequency.value = frequenz;
        f.Q.value = q;
        return f;
    }

    function huelle(c, spitze, dauer, start = 0) {
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(spitze, start + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, start + dauer);
        return g;
    }

    const SYNTH = {
        bass(c) {
            const o = c.createOscillator();
            o.type = 'sine';
            o.frequency.setValueAtTime(155, 0);
            o.frequency.exponentialRampToValueAtTime(44, 0.14);
            o.connect(huelle(c, 1, 0.42)).connect(c.destination);
            o.start(0);
            o.stop(0.45);
            const klick = rauschen(c, 0.01);
            klick.connect(filter(c, 'highpass', 1800)).connect(huelle(c, 0.35, 0.008)).connect(c.destination);
            klick.start(0);
            return 0.46;
        },
        clap(c) {
            const n = rauschen(c, 0.4);
            const g = c.createGain();
            g.gain.setValueAtTime(0.0001, 0);
            [0, 0.011, 0.022].forEach(t => {
                g.gain.setValueAtTime(0.9, t);
                g.gain.exponentialRampToValueAtTime(0.06, t + 0.009);
            });
            g.gain.setValueAtTime(0.75, 0.033);
            g.gain.exponentialRampToValueAtTime(0.0001, 0.28);
            n.connect(filter(c, 'bandpass', 1250, 0.9)).connect(filter(c, 'highpass', 500)).connect(g).connect(c.destination);
            n.start(0);
            return 0.3;
        },
        hihat(c) {
            const n = rauschen(c, 0.1);
            n.connect(filter(c, 'highpass', 7000)).connect(filter(c, 'bandpass', 10000, 0.5)).connect(huelle(c, 0.9, 0.075)).connect(c.destination);
            n.start(0);
            return 0.09;
        },
        finish(c) {
            const hp = filter(c, 'highpass', 6500);
            const g = huelle(c, 0.32, 1.15);
            hp.connect(g).connect(c.destination);
            [205.3, 304.4, 369.6, 522.7, 540, 800].forEach(f => {
                const o = c.createOscillator();
                o.type = 'square';
                o.frequency.value = f * 1.7;
                o.connect(hp);
                o.start(0);
                o.stop(1.2);
            });
            const n = rauschen(c, 1.2);
            n.connect(filter(c, 'highpass', 5000)).connect(huelle(c, 0.28, 0.9)).connect(c.destination);
            n.start(0);
            return 1.2;
        },
        tick(c) {
            [[2600, 0.5], [5200, 0.15]].forEach(([f, laut]) => {
                const o = c.createOscillator();
                o.frequency.value = f;
                o.connect(huelle(c, laut, 0.04)).connect(c.destination);
                o.start(0);
                o.stop(0.05);
            });
            return 0.05;
        },
        // Platzhalter, solange nichts aufgenommen ist: ein kurzes „Blip“
        aufnahme(c) {
            const o = c.createOscillator();
            o.type = 'triangle';
            o.frequency.setValueAtTime(880, 0);
            o.frequency.exponentialRampToValueAtTime(520, 0.12);
            o.connect(huelle(c, 0.6, 0.22)).connect(c.destination);
            o.start(0);
            o.stop(0.24);
            return 0.24;
        }
    };

    /** Mod-Synthesizer: { form, frequenz, bis, dauer, rauschen } (geprüft in Mod_kern.js) */
    function welle(c, w) {
        const typ = { sinus: 'sine', rechteck: 'square', saege: 'sawtooth', dreieck: 'triangle' }[w.form] || 'sine';
        const o = c.createOscillator();
        o.type = typ;
        o.frequency.setValueAtTime(w.frequenz, 0);
        if (w.bis) o.frequency.exponentialRampToValueAtTime(w.bis, w.dauer);
        o.connect(huelle(c, typ === 'sine' || typ === 'triangle' ? 0.7 : 0.35, w.dauer)).connect(c.destination);
        o.start(0);
        o.stop(w.dauer + 0.01);
        if (w.rauschen > 0) {
            const n = rauschen(c, w.dauer);
            n.connect(huelle(c, 0.6 * w.rauschen, w.dauer)).connect(c.destination);
            n.start(0);
        }
        return w.dauer + 0.02;
    }

    async function offline(dauer, bauen) {
        const c = new OfflineAudioContext(1, Math.ceil(dauer * RATE), RATE);
        bauen(c);
        return c.startRendering();
    }

    // ------------------------------------------------------------------ Engine

    const Klang = {
        RATE,
        INSTRUMENTE,
        ctx: null,
        _cache: new Map(),

        kontext() {
            if (!this.ctx) {
                const Kontext = window.AudioContext || window.webkitAudioContext;
                if (!Kontext) return null;
                this.ctx = new Kontext({ latencyHint: 'interactive' });
                this.ausgang = this.ctx.createGain();
                this.ausgang.gain.value = 0.9;
                this.ausgang.connect(window.AudioMuffle?.attach(this.ctx) || this.ctx.destination);
            }
            if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
            return this.ctx;
        },

        /** Lautstärke der Effekte aus den Einstellungen (wie die osu!-Hitsounds) */
        grundLautstaerke() {
            const osu = window.Osu?.hitsoundVolume?.();
            return Number.isFinite(osu) && osu > 0 ? Math.min(1, osu * 2.6) : 0.6;
        },

        async synth(id) {
            const schluessel = `synth:${id}`;
            if (!this._cache.has(schluessel)) {
                const dauer = { finish: 1.25, bass: 0.48, clap: 0.32, aufnahme: 0.26 }[id] || 0.12;
                this._cache.set(schluessel, offline(dauer, c => SYNTH[id](c)));
            }
            return this._cache.get(schluessel);
        },

        async modSynth(instrument) {
            const schluessel = `mod:${instrument.modId}:${instrument.id}:${instrument.zeit}`;
            if (!this._cache.has(schluessel)) {
                this._cache.set(schluessel, instrument.welle
                    ? offline(instrument.welle.dauer + 0.05, c => welle(c, instrument.welle))
                    : fetch(instrument.url).then(a => a.arrayBuffer()).then(daten => this.dekodieren(daten)));
            }
            return this._cache.get(schluessel);
        },

        async dekodieren(daten) {
            const c = this.kontext() || new OfflineAudioContext(1, 1, RATE);
            return c.decodeAudioData(daten);
        },

        /** Hitsound aus einem osu!-Skin: genauer Name, sonst dieselbe Art aus einem anderen Sample-Set */
        async skinTon(skin, datei) {
            const toene = skin?.assets?.hitSounds || {};
            const namen = Object.keys(toene);
            const basis = name => name.toLowerCase().replace(/\.(wav|ogg|mp3)$/, '');
            const art = datei.split('-')[1];
            const treffer = namen.find(n => basis(n) === datei) || namen.find(n => basis(n).split('-')[1] === art);
            if (!treffer) return null;
            const schluessel = `skin:${skin.id}:${treffer}`;
            if (!this._cache.has(schluessel)) {
                this._cache.set(schluessel, toene[treffer].arrayBuffer().then(d => this.dekodieren(d)).catch(() => null));
            }
            return this._cache.get(schluessel);
        },

        /** Name des Standard-Sets (ArgonPro/Argon aus Einstellungen → osu!) oder null = Synthesizer */
        standardName() {
            const osu = window.Osu;
            const set = osu?.standardSet?.();
            return set && set !== 'klick' ? osu.HITSOUND_SETS[set].name : null;
        },

        /** Hitsound aus dem Standard-Set (wie im Mediaplayer, wenn weder Beatmap noch Skin einen liefern) */
        async standardTon(datei) {
            const url = window.Osu?.standardUrl?.(datei);
            if (!url) return null;
            const schluessel = `standard:${url}`;
            if (!this._cache.has(schluessel)) {
                this._cache.set(schluessel, fetch(url).then(a => {
                    if (!a.ok) throw new Error(`${url}: ${a.status}`);
                    return a.arrayBuffer();
                }).then(d => this.dekodieren(d)).catch(() => null));
            }
            return this._cache.get(schluessel);
        },

        /** Alle Puffer für eine Spurenliste: Map(id → AudioBuffer) */
        async puffer(spuren, { skin = null, aufnahme = null } = {}) {
            const paare = await Promise.all(spuren.map(async spur => {
                try {
                    if (spur.mod) return [spur.id, await this.modSynth(spur.mod)];
                    if (spur.id === 'aufnahme' && aufnahme) return [spur.id, aufnahme];
                    if (skin && spur.datei) {
                        const ton = await this.skinTon(skin, spur.datei);
                        if (ton) return [spur.id, ton];
                    }
                    if (spur.datei) {
                        const ton = await this.standardTon(spur.datei);
                        if (ton) return [spur.id, ton];
                    }
                    return [spur.id, await this.synth(spur.id)];
                } catch (fehler) {
                    console.warn('[Klangkasten] Ton fehlt:', spur.id, fehler);
                    return [spur.id, null];
                }
            }));
            return new Map(paare);
        },

        /** Sofort (oder zur Zeit `wann` im AudioContext) einen Puffer spielen */
        spielen(puffer, laut = 1, wann = 0) {
            const c = this.kontext();
            if (!c || !puffer || laut <= 0) return;
            const quelle = c.createBufferSource();
            const g = c.createGain();
            quelle.buffer = puffer;
            g.gain.value = Math.min(1.5, laut * this.grundLautstaerke());
            quelle.connect(g).connect(this.ausgang);
            quelle.start(Math.max(c.currentTime, wann));
        },

        // ------------------------------------------------------------------ Mikrofon

        /** Nimmt auf, bis stopp() gerufen wird (höchstens `maxSek`). Ergibt { stopp: () => Promise<AudioBuffer|null> } */
        async aufnehmen(maxSek = 2) {
            const strom = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
            const typ = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
            const rekorder = new MediaRecorder(strom, typ ? { mimeType: typ } : undefined);
            const stuecke = [];
            rekorder.ondataavailable = e => { if (e.data.size) stuecke.push(e.data); };
            const fertig = new Promise(resolve => { rekorder.onstop = resolve; });
            rekorder.start();
            const zeit = setTimeout(() => { if (rekorder.state === 'recording') rekorder.stop(); }, maxSek * 1000);
            return {
                stopp: async () => {
                    clearTimeout(zeit);
                    if (rekorder.state === 'recording') rekorder.stop();
                    await fertig;
                    strom.getTracks().forEach(t => t.stop());
                    if (!stuecke.length) return null;
                    const roh = await this.dekodieren(await new Blob(stuecke, { type: rekorder.mimeType }).arrayBuffer());
                    return this.zuschneiden(roh);
                }
            };
        },

        /** Stille am Anfang/Ende abschneiden, auf Mono 44,1 kHz, kurz ein- und ausblenden */
        zuschneiden(puffer) {
            const n = puffer.length;
            const mono = new Float32Array(n);
            for (let k = 0; k < puffer.numberOfChannels; k++) {
                const d = puffer.getChannelData(k);
                for (let i = 0; i < n; i++) mono[i] += d[i] / puffer.numberOfChannels;
            }
            let spitze = 0;
            for (let i = 0; i < n; i++) spitze = Math.max(spitze, Math.abs(mono[i]));
            if (spitze < 0.01) return null;
            const schwelle = spitze * 0.08;
            let a = 0, b = n - 1;
            while (a < n && Math.abs(mono[a]) < schwelle) a++;
            while (b > a && Math.abs(mono[b]) < schwelle * 0.5) b--;
            a = Math.max(0, a - Math.round(puffer.sampleRate * 0.008));
            b = Math.min(n - 1, b + Math.round(puffer.sampleRate * 0.05));
            const laenge = b - a + 1;
            const c = this.kontext();
            const aus = c.createBuffer(1, laenge, puffer.sampleRate);
            const d = aus.getChannelData(0);
            const verstaerkung = Math.min(4, 0.9 / spitze);
            const rampe = Math.round(puffer.sampleRate * 0.004);
            for (let i = 0; i < laenge; i++) {
                const kante = Math.min(1, i / rampe, (laenge - 1 - i) / rampe);
                d[i] = mono[a + i] * verstaerkung * kante;
            }
            return aus;
        },

        // ------------------------------------------------------------------ Rendern & WAV

        /**
         * Rendert eine Folge von Takten. takte: [{ schritte: { spurId: [0|1|2 …] }, n }], spuren: [{ id, laut }]
         * schleife: Nachklang an den Anfang falten (nahtloser Loop im Mediaplayer).
         */
        async rendern({ takte, spuren, puffer, bpm, swing, schleife = false }) {
            const schritt = 60 / bpm / 4;
            const laenge = takte.reduce((summe, takt) => summe + takt.n * schritt, 0);
            const nachklang = 1.3;
            const c = new OfflineAudioContext(2, Math.ceil((laenge + nachklang) * RATE), RATE);
            const ausgang = c.createGain();
            ausgang.gain.value = 0.85;
            const begrenzer = c.createDynamicsCompressor();
            begrenzer.threshold.value = -6;
            begrenzer.ratio.value = 8;
            ausgang.connect(begrenzer).connect(c.destination);
            let beginn = 0;
            takte.forEach(takt => {
                for (let i = 0; i < takt.n; i++) {
                    const zeit = beginn + i * schritt + (i % 2 ? schritt * swing / 100 * 0.66 : 0);
                    spuren.forEach(spur => {
                        const wert = takt.schritte[spur.id]?.[i];
                        const ton = puffer.get(spur.id);
                        if (!wert || !ton) return;
                        const q = c.createBufferSource();
                        const g = c.createGain();
                        q.buffer = ton;
                        g.gain.value = spur.laut * (wert === 2 ? 1 : 0.72);
                        q.connect(g).connect(ausgang);
                        q.start(zeit);
                    });
                }
                beginn += takt.n * schritt;
            });
            const ergebnis = await c.startRendering();
            if (!schleife) return this.kuerzen(ergebnis, laenge + this._ausklang(ergebnis, laenge));
            const n = Math.round(laenge * RATE);
            const aus = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: RATE });
            for (let k = 0; k < 2; k++) {
                const von = ergebnis.getChannelData(k);
                const nach = aus.getChannelData(k);
                nach.set(von.subarray(0, n));
                for (let i = n; i < von.length; i++) nach[i - n] += von[i];
            }
            return aus;
        },

        /** Wie lange klingt es nach dem letzten Schritt noch hörbar nach? */
        _ausklang(puffer, ab) {
            const d = puffer.getChannelData(0);
            let ende = d.length - 1;
            while (ende > ab * RATE && Math.abs(d[ende]) < 0.002) ende--;
            return Math.max(0, ende / RATE - ab) + 0.02;
        },

        kuerzen(puffer, sek) {
            const n = Math.min(puffer.length, Math.ceil(sek * RATE));
            const aus = new AudioBuffer({ numberOfChannels: puffer.numberOfChannels, length: n, sampleRate: puffer.sampleRate });
            for (let k = 0; k < puffer.numberOfChannels; k++) aus.getChannelData(k).set(puffer.getChannelData(k).subarray(0, n));
            return aus;
        },

        /** AudioBuffer → WAV (16 Bit PCM) */
        wav(puffer) {
            const kanaele = puffer.numberOfChannels, n = puffer.length;
            const daten = new DataView(new ArrayBuffer(44 + n * kanaele * 2));
            const text = (o, s) => [...s].forEach((z, i) => daten.setUint8(o + i, z.charCodeAt(0)));
            text(0, 'RIFF');
            daten.setUint32(4, 36 + n * kanaele * 2, true);
            text(8, 'WAVE');
            text(12, 'fmt ');
            daten.setUint32(16, 16, true);
            daten.setUint16(20, 1, true);
            daten.setUint16(22, kanaele, true);
            daten.setUint32(24, puffer.sampleRate, true);
            daten.setUint32(28, puffer.sampleRate * kanaele * 2, true);
            daten.setUint16(32, kanaele * 2, true);
            daten.setUint16(34, 16, true);
            text(36, 'data');
            daten.setUint32(40, n * kanaele * 2, true);
            const k = [...Array(kanaele)].map((_, i) => puffer.getChannelData(i));
            let o = 44;
            for (let i = 0; i < n; i++) {
                for (let j = 0; j < kanaele; j++) {
                    const s = Math.max(-1, Math.min(1, k[j][i]));
                    daten.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
                    o += 2;
                }
            }
            return new Blob([daten], { type: 'audio/wav' });
        }
    };

    window.KlangkastenKlang = Klang;
})();
