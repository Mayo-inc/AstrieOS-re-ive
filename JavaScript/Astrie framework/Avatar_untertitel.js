// Astrie framework – Avatar: Live-Untertitel. Was die Person ins Mikrofon sagt, erscheint sofort als Text –
// unten als AstrieOS-Untertitel oder als Sprechblase am Avatar (Einstellungen → Reiter „Untertitel“).
//
// Spracherkennung: Vosk (vosk-browser, Apache 2.0) läuft als WebAssembly nur auf diesem Gerät. Das Sprachmodell
// (~45 MB, Res/Lib/vosk/, gebaut mit Werkzeuge/Live2D/bauen.sh) lädt beim ersten Mal und bleibt danach im Browser.
// Kein Ton und kein Text gehen an die Mod oder ins Netz; die Mod erfährt nur „Untertitel an/aus“.
Object.assign(window.AstrieAvatar, {
    VOSK_MODELLE: {
        de: 'vosk-model-small-de-0.15.tar.gz',
        en: 'vosk-model-small-en-us-0.15.tar.gz'
    },

    async _untertitelStarten(von = 'mod') {
        if (this._untertitel) return true;
        if (!this.besitzer?.mikrofon) throw new Error('Die Mod hat keine Mikrofon-Erlaubnis (oder sie ist in den Einstellungen aus).');
        const k = this.untertitelKonfig();
        const u = { laeuft: false, sprache: k.sprache, zeile: null, zuletzt: '' };
        this._untertitel = u;
        this._anzeige();
        const aufraeumen = () => {
            u.proc?.disconnect();
            u.rec?.remove?.();
            u.ctx?.close?.().catch(() => {});
            u.stream?.getTracks().forEach(track => track.stop());
        };
        try {
            const url = new URL(`${this.VOSK}${this.VOSK_MODELLE[k.sprache]}`, location.href).href;
            const da = await fetch(url, { method: 'HEAD' }).then(r => r.ok && !/html/i.test(r.headers.get('content-type') || '')).catch(() => false);
            if (!da) throw new Error(`Das Sprachmodell „${k.sprache}“ fehlt in AstrieOS (Werkzeuge/Live2D/bauen.sh).`);
            if (!window.Vosk) await this._skript(`${this.VOSK}vosk.js`);
            u.stream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
                video: false
            });
            if (this._untertitel !== u) { aufraeumen(); return false; }
            // Das Modell bleibt für weitere An/Aus in dieser Sitzung geladen (Vosk speichert es zusätzlich in IndexedDB)
            this._voskModelle ||= {};
            if (!this._voskModelle[k.sprache]) {
                this._untertitelHinweis = window.setTimeout(() => {
                    if (this._untertitel === u && !u.laeuft) window.Popup?.toast?.('Das Sprachmodell lädt (nur beim ersten Mal, ~45 MB) …', { title: 'Live-Untertitel' });
                }, 1500);
                this._voskModelle[k.sprache] = window.Vosk.createModel(url, -1).catch(error => {
                    delete this._voskModelle[k.sprache];
                    throw error;
                });
            }
            u.modell = await this._voskModelle[k.sprache];
            window.clearTimeout(this._untertitelHinweis);
            if (this._untertitel !== u) { aufraeumen(); return false; }
            u.ctx = new AudioContext();
            u.rec = new u.modell.KaldiRecognizer(u.ctx.sampleRate);
            u.rec.on('partialresult', m => this._untertitelText(u, m?.result?.partial, false));
            u.rec.on('result', m => this._untertitelText(u, m?.result?.text, true));
            const quelle = u.ctx.createMediaStreamSource(u.stream);
            // ScriptProcessor ist alt, aber überall da und reicht für 16–48 kHz Mono
            u.proc = u.ctx.createScriptProcessor(4096, 1, 1);
            u.proc.onaudioprocess = event => {
                if (!u.laeuft) return;
                try { u.rec.acceptWaveform(event.inputBuffer); } catch { /* Erkennung kurz weg */ }
            };
            quelle.connect(u.proc);
            u.proc.connect(u.ctx.destination);
            if (u.ctx.state === 'suspended') u.ctx.resume().catch(() => {});
        } catch (error) {
            window.clearTimeout(this._untertitelHinweis);
            if (this._untertitel === u) this._untertitel = null;
            aufraeumen();
            this._anzeige();
            const grund = error?.name === 'NotAllowedError' ? 'Der Mikrofonzugriff wurde nicht erlaubt.'
                : error?.name === 'NotFoundError' ? 'Es wurde kein Mikrofon gefunden.'
                : (error?.message || String(error));
            throw new Error(`Live-Untertitel konnten nicht starten: ${grund}`);
        }
        u.laeuft = true;
        u.aufraeumen = aufraeumen;
        this._anzeige();
        this._melden('avatar.untertitel', { aktiv: true, von });
        return true;
    },

    async _untertitelStoppen(von = 'mod') {
        const u = this._untertitel;
        if (!u) return false;
        this._untertitel = null;
        u.laeuft = false;
        u.aufraeumen?.();
        if (u.zeile) window.Untertitel?.ausblenden?.(u.zeile);
        this._blase(null);
        this._anzeige();
        this._melden('avatar.untertitel', { aktiv: false, von });
        return false;
    },

    /** Sprache gewechselt, während die Untertitel laufen: neu starten. */
    async _untertitelNeuStarten() {
        if (!this._untertitel || this._untertitel.sprache === this.untertitelKonfig().sprache) return;
        await this._untertitelStoppen('person');
        await this._untertitelStarten('person').catch(error => window.Popup?.toast?.(error.message, { title: 'Avatar', type: 'error' }));
    },

    /** Zwischenergebnis (fertig = false) ersetzt die Zeile laufend, das Endergebnis bleibt kurz stehen. */
    _untertitelText(u, roh, fertig) {
        if (this._untertitel !== u) return;
        const text = String(roh || '').trim();
        if (!text) {
            if (fertig && u.zeile) u.zeile = null;
            return;
        }
        if (!fertig && text === u.zuletzt) return;
        u.zuletzt = fertig ? '' : text;
        // Ohne Lip-Sync bewegt sich wenigstens der Mund, solange Text kommt
        if (!this._mikro?.laeuft) this.sprechen(fertig ? 250 : 600);
        const k = this.untertitelKonfig();
        const dauer = fertig ? Math.min(6000, 1800 + text.length * 60) : 8000;
        if (k.anzeige === 'blase') {
            this._blase(text, fertig ? dauer : 0);
            return;
        }
        const U = window.Untertitel;
        if (!U) return;
        if (u.zeile && U.aktualisieren?.(u.zeile, text, dauer)) {
            if (fertig) u.zeile = null;
            return;
        }
        const id = U.zeigen(text, { sprecher: k.name, dauer, quelle: 'avatar' });
        u.zeile = fertig ? null : id;
    },

    /** Sprechblase über dem Avatar. text = null → weg; ms > 0 → nach ms ausblenden. */
    _blase(text, ms = 0) {
        if (!this.ebene) return;
        window.clearTimeout(this._blaseTimer);
        if (text == null) { this._blaseEl?.classList.remove('an'); return; }
        if (!this._blaseEl) {
            this._blaseEl = document.createElement('div');
            this._blaseEl.className = 'Astrie-avatar-blase';
            this._blaseEl.setAttribute('role', 'status');
            this._blaseEl.setAttribute('aria-live', 'polite');
            this.ebene.append(this._blaseEl);
        }
        this._blaseEl.textContent = text.length > 160 ? `…${text.slice(-160)}` : text;
        this._blaseEl.classList.add('an');
        if (ms > 0) this._blaseTimer = window.setTimeout(() => this._blaseEl?.classList.remove('an'), ms);
    }
});
