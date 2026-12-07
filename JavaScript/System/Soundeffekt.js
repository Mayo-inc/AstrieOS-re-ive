const Sound = {
    volume: 0.28, // = Nutzerspeicher.AUDIO_DEFAULTS.effectVolume (gespeicherter Wert kommt mit den Einstellungen)
    sounds: {},
    paths: {},
    preloading: false,

    // Die Sounds werden erst nach dem Start vorgeladen (nicht während des Ladebildschirms).
    // Wird einer vorher gebraucht, lädt play() ihn sofort selbst.
    init() {
        const names = [
            'cursor-tap', 'default-hover', 'default-select', 'menu-close', 'menu-open',
            'notification-default', 'notification-done', 'notification-error', 'notification-cancel',
            'noclick-hover', 'noclick-select', 'notch-tick'
        ];
        const basePath = '/Res/Audio/Soundeffekt/System/';
        names.forEach(name => { this.paths[name] = basePath + name + '.wav'; });
        // Erfolge (osu!-Medaille) und zerbrechende Benachrichtigungen
        this.paths.achievement = '/Res/Audio/Soundeffekt/osu!/fortschirtten/medal-get.mp3';
        this.paths['glass-break-1'] = '/Res/Audio/Soundeffekt/benachrichten/glass-ball-broken.mp3';
        this.paths['glass-break-2'] = '/Res/Audio/Soundeffekt/benachrichten/glass-breaking-ni-lamok.mp3';
        this._standard = { ...this.paths };
        const preload = () => {
            this.preloading = true;
            Object.keys(this.paths).forEach(name => this._load(name));
            this._eigeneLaden();
        };
        window.addEventListener('astrie-account-changed', () => this._eigeneLaden());
        if (window.RenderKern?.nachStart) RenderKern.nachStart(preload);
        else preload();
    },

    _load(name) {
        if (this.sounds[name]) return this.sounds[name];
        const src = this.paths[name];
        if (!src) return null;
        const audio = new Audio();
        audio.preload = 'auto';
        audio.src = src;
        this.sounds[name] = audio;
        return audio;
    },

    // Zusätzliche Sounds aus anderen Ordnern registrieren (z. B. Popup-Sounds).
    register(name, src) {
        if (this.paths[name]) return;
        this.paths[name] = src;
        if (this.preloading) this._load(name);
    },

    play(name, playbackRate = 1, volume = this.volume) {
        const audio = this._load(name);
        if (!audio) return;

        const clone = audio.cloneNode();
        clone.volume = Math.max(0, Math.min(1, volume));
        clone.playbackRate = Math.max(0.75, Math.min(1.25, playbackRate));
        clone.play().catch(() => {});
        return clone;
    },

    // Lange Sounds (z. B. die osu!-Medaille) nach `nachMs` über `fadeMs` sanft ausblenden.
    ausblenden(audio, nachMs, fadeMs = 900) {
        if (!audio) return;
        window.setTimeout(() => {
            const start = audio.volume;
            const beginn = performance.now();
            const schritt = () => {
                const t = Math.min(1, (performance.now() - beginn) / fadeMs);
                audio.volume = Math.max(0, start * (1 - t) * (1 - t));
                if (t < 1 && !audio.paused) window.setTimeout(schritt, 30);
                else audio.pause();
            };
            schritt();
        }, Math.max(0, nachMs));
    },

    playSliderTick(value, min, max) {
        const progress = max > min ? (value - min) / (max - min) : 0.5;
        // Keep the pitch range subtle while still following the slider position.
        this.play('notch-tick', 0.88 + Math.max(0, Math.min(1, progress)) * 0.24);
    },

    // ------------------------------------------------------------------ Eigene Töne
    // Aus dem Klangkasten: ersetzen pro Konto einen System-Sound (z. B. notification-default, achievement).
    // Gespeichert in IndexedDB „astrie-toene“ unter „<Konto>:<Name>“.
    EIGENE: ['notification-default', 'notification-done', 'achievement'],
    eigene: {},

    _toeneDb() {
        this._toeneDbPromise ||= new Promise((resolve, reject) => {
            const anfrage = indexedDB.open('astrie-toene', 1);
            anfrage.onupgradeneeded = () => anfrage.result.createObjectStore('toene');
            anfrage.onsuccess = () => resolve(anfrage.result);
            anfrage.onerror = () => reject(anfrage.error);
        });
        return this._toeneDbPromise;
    },

    _konto() {
        return window.Nutzerspeicher?.getAktiveKontoId?.() || 'gast';
    },

    async _eigeneLaden() {
        try {
            const db = await this._toeneDb();
            const konto = this._konto();
            const toene = await Promise.all(this.EIGENE.map(name => new Promise(resolve => {
                const anfrage = db.transaction('toene').objectStore('toene').get(`${konto}:${name}`);
                anfrage.onsuccess = () => resolve([name, anfrage.result || null]);
                anfrage.onerror = () => resolve([name, null]);
            })));
            toene.forEach(([name, blob]) => this._eigenenSetzen(name, blob));
        } catch (error) {
            console.warn('[Sound] Eigene Töne nicht geladen:', error);
        }
    },

    _eigenenSetzen(name, blob) {
        if (this.eigene[name]) URL.revokeObjectURL(this.paths[name]);
        if (blob) {
            this.eigene[name] = true;
            this.paths[name] = URL.createObjectURL(blob);
        } else {
            delete this.eigene[name];
            this.paths[name] = this._standard[name];
        }
        delete this.sounds[name];
        if (this.preloading) this._load(name);
    },

    /** Eigenen Ton setzen (Blob) oder mit null den Standard zurückholen. */
    async eigenerTon(name, blob) {
        if (!this.EIGENE.includes(name)) throw new Error(`„${name}“ kann nicht ersetzt werden.`);
        const db = await this._toeneDb();
        await new Promise((resolve, reject) => {
            const speicher = db.transaction('toene', 'readwrite').objectStore('toene');
            const anfrage = blob ? speicher.put(blob, `${this._konto()}:${name}`) : speicher.delete(`${this._konto()}:${name}`);
            anfrage.onsuccess = resolve;
            anfrage.onerror = () => reject(anfrage.error);
        });
        this._eigenenSetzen(name, blob);
    },

    setVolume(val) {
        this.volume = Math.max(0, Math.min(1, val));
    },

    getVolume() {
        return this.volume;
    }
};

Sound.init();
// Auch als window.Sound erreichbar (Apps fragen „window.Sound?.play?.(…)“ – ein const allein steht nicht auf window)
window.Sound = Sound;

// Dämpft Musik und Effekte (Mediaplayer, osu!-Hitsounds, Kiai), solange ein Popup offen ist.
// Jeder AudioContext hängt sich mit attach() ein: Quelle → Gain → Tiefpass → Ausgang.
// Die Popup-Sounds selbst laufen nicht darüber und bleiben klar.
window.AudioMuffle = {
    OPEN: 20000,        // Tiefpass ganz offen (Hz)
    MUFFLED: 650,       // gedämpft, wie hinter einer Tür
    MUFFLED_GAIN: 0.72, // etwas leiser zusätzlich
    IN_SECONDS: 0.32,
    OUT_SECONDS: 0.5,
    reasons: new Set(),
    chains: new Map(),  // AudioContext → { input, filter }
    inactive: document.hidden, // Tab versteckt oder andere App im Vordergrund

    // Fenster verlassen/zurück: alle Player (Mediaplayer, Fenster-Player) hören auf „astrie-inactive-change“.
    setInactive(inactive) {
        inactive = Boolean(inactive);
        const changed = inactive !== this.inactive;
        this.inactive = inactive;
        this.syncInactive();
        if (changed) window.dispatchEvent(new CustomEvent('astrie-inactive-change', { detail: { inactive } }));
    },

    // Einstellung „Musik effekt in-aktiv“: 'keine' oder 'gedaempft'.
    syncInactive() {
        const effect = window.Nutzerspeicher?.getSetting?.('inactiveEffect', 'keine') === 'gedaempft';
        this.set('background', this.inactive && effect);
    },

    active() {
        return this.reasons.size > 0;
    },

    // Gibt den Knoten zurück, an den eine Quelle statt an context.destination angeschlossen wird.
    attach(context) {
        if (!context) return null;
        let chain = this.chains.get(context);
        if (chain) return chain.input;
        try {
            const input = context.createGain();
            const filter = context.createBiquadFilter();
            filter.type = 'lowpass';
            filter.Q.value = 0.8;
            filter.frequency.value = this.active() ? this.MUFFLED : this.OPEN;
            input.gain.value = this.active() ? this.MUFFLED_GAIN : 1;
            input.connect(filter).connect(context.destination);
            chain = { input, filter };
            this.chains.set(context, chain);
            return input;
        } catch {
            return context.destination;
        }
    },

    set(reason, on) {
        const before = this.active();
        if (on) this.reasons.add(reason);
        else this.reasons.delete(reason);
        if (before !== this.active()) this._apply();
    },

    _apply() {
        const muffled = this.active();
        const seconds = muffled ? this.IN_SECONDS : this.OUT_SECONDS;
        this.chains.forEach(({ input, filter }, context) => {
            if (context.state === 'closed') {
                this.chains.delete(context);
                return;
            }
            const now = context.currentTime;
            // Exponentiell rampen, damit sich der Filter gleichmäßig (wie ein Drehregler) bewegt.
            const frequency = filter.frequency;
            frequency.cancelScheduledValues(now);
            frequency.setValueAtTime(Math.max(20, frequency.value), now);
            frequency.exponentialRampToValueAtTime(muffled ? this.MUFFLED : this.OPEN, now + seconds);
            const gain = input.gain;
            gain.cancelScheduledValues(now);
            gain.setValueAtTime(gain.value, now);
            gain.linearRampToValueAtTime(muffled ? this.MUFFLED_GAIN : 1, now + seconds);
        });
    }
};

document.addEventListener('visibilitychange', () => AudioMuffle.setInactive(document.hidden || !document.hasFocus()));
window.addEventListener('blur', () => AudioMuffle.setInactive(true));
window.addEventListener('focus', () => AudioMuffle.setInactive(document.hidden));

document.addEventListener('mouseover', (e) => {
    const el = e.target.closest('button, .Topbar-btn, .Taskbar-app, .Placeholder-btn, a, .Benachricht-btn, .Benachricht-clear-btn, .Benachricht-clear, .Hintergrund-nutzer-upload, .Hintergrund-nutzer-wallhaven, .Hintergrund-audio-erlauben, .Mediaplayer-maincore-btn');
    if (el) Sound.play('default-hover');
});

document.addEventListener('click', (e) => {
    // Popups spielen eigene Bestätigen-/Abbrechen-Sounds.
    if (e.target.closest?.('.popup-system')) return;
    const el = e.target.closest('button, .Topbar-btn, .Taskbar-app, .Placeholder-btn, a, .Benachricht-clear-btn, .Benachricht-clear, .Hintergrund-nutzer-upload, .Hintergrund-nutzer-wallhaven, .Hintergrund-audio-erlauben, .Mediaplayer-maincore-btn');
    if (el) Sound.play('default-select');
});
