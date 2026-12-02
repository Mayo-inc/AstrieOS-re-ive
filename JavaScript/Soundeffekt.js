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
        const preload = () => {
            this.preloading = true;
            Object.keys(this.paths).forEach(name => this._load(name));
        };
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

    setVolume(val) {
        this.volume = Math.max(0, Math.min(1, val));
    },

    getVolume() {
        return this.volume;
    }
};

Sound.init();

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
