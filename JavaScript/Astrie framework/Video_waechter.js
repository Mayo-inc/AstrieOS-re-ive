// Astrie framework – Video-Wächter.
//
// Stumme Deko-Videos (Video-Hintergrund, Vorschau in den Einstellungen, Beatmap-Video im Mediaplayer …) laufen oft
// weiter, obwohl man sie gar nicht sieht: Panel zu (0×0 oder außerhalb des Bildschirms), oder eine undurchsichtige
// Ebene liegt darüber (z. B. die Handy-Startseite über dem Desktop-Hintergrund). Jedes davon dekodiert trotzdem
// jedes Bild – gemessen am Galaxy S10+: vier Videos gleichzeitig (2× 1080p, 720p) bei Kiai → 56 FPS mit Rucklern.
//
// Der Wächter schaut zweimal pro Sekunde nach. Unsichtbare stumme Videos pausiert er und merkt sich das
// (data-astrie-pausiert); sind sie wieder zu sehen, laufen sie weiter. Videos mit Ton fasst er nie an.
// Ausnehmen: data-astrie-video="frei" am <video>. Eigene Fortsetzung: AstrieVideoWaechter.FORTSETZEN.
// Startet Code ein Video selbst immer wieder (z. B. bei timeupdate), vorher darfLaufen(video) fragen.
const AstrieVideoWaechter = {
    TAKT_MS: 500,
    // Videos, die beim Weiterlaufen mehr brauchen als play() (z. B. Zeit an die Musik angleichen)
    FORTSETZEN: [
        ['.Mediaplayer-beatmap-video', () => window.Mediaplayer?.syncCoverPlayback?.(!window.Mediaplayer.audio?.paused)],
    ],
    stats: { pausiert: 0, fortgesetzt: 0 },
    _timer: 0,

    init() {
        if (this._timer || typeof document === 'undefined') return;
        // Fängt auch play()-Aufrufe ab, die ein unsichtbares Video gleich wieder starten würden.
        document.addEventListener('play', event => {
            const video = event.target;
            if (video instanceof HTMLVideoElement && this._zustaendig(video) && !this._sichtbar(video)) this._pausieren(video);
        }, true);
        this._timer = window.setInterval(() => this.pruefen(), this.TAKT_MS);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) this.pruefen(); });
    },

    _zustaendig(video) {
        if (video.dataset.astrieVideo === 'frei') return false;
        if (video === window.Mediaplayer?.audio) return false;       // spielt die Musik: soll auch bei Lautstärke 0 weiterlaufen
        return video.muted || video.volume === 0;
    },

    pruefen() {
        if (document.hidden) return;
        for (const video of document.getElementsByTagName('video')) {
            if (!this._zustaendig(video)) continue;
            const gemerkt = video.dataset.astriePausiert === '1';
            if (video.paused && !gemerkt) continue;
            const sichtbar = this._sichtbar(video);
            if (!video.paused && !sichtbar) this._pausieren(video);
            else if (gemerkt && sichtbar) this._fortsetzen(video);
        }
    },

    /** Für Code, der ein Video regelmäßig selbst startet: false = gerade unsichtbar, bleibt pausiert (und wird gemerkt). */
    darfLaufen(video) {
        if (!this._zustaendig(video) || this._sichtbar(video)) return true;
        if (!video.paused || video.dataset.astriePausiert !== '1') this._pausieren(video);
        return false;
    },

    _pausieren(video) {
        video.dataset.astriePausiert = '1';
        video.pause();
        this.stats.pausiert++;
    },

    _fortsetzen(video) {
        delete video.dataset.astriePausiert;
        this.stats.fortgesetzt++;
        const eigen = this.FORTSETZEN.find(([selektor]) => video.matches(selektor));
        if (eigen) eigen[1](video);
        else video.play().catch(() => {});
    },

    /** Sieht man vom Video überhaupt etwas? */
    _sichtbar(video) {
        if (!video.isConnected) return false;
        if (video.checkVisibility && !video.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
        const r = video.getBoundingClientRect();
        const links = Math.max(0, r.left), oben = Math.max(0, r.top);
        const rechts = Math.min(innerWidth, r.right), unten = Math.min(innerHeight, r.bottom);
        if (rechts - links < 2 || unten - oben < 2) return false;
        return !this._zugedeckt(video, { links, oben, rechts, unten });
    },

    /** Liegt über der sichtbaren Fläche des Videos eine undurchsichtige Ebene, die sie ganz abdeckt? */
    _zugedeckt(video, flaeche) {
        const stapel = document.elementsFromPoint((flaeche.links + flaeche.rechts) / 2, (flaeche.oben + flaeche.unten) / 2);
        // Das Video selbst (oder sein erster Vorfahr im Stapel, falls es pointer-events: none hat) markiert die Grenze.
        let grenze = video;
        while (grenze && !stapel.includes(grenze)) grenze = grenze.parentElement;
        const ende = grenze ? stapel.indexOf(grenze) : stapel.length;
        for (let i = 0; i < ende; i++) {
            const el = stapel[i];
            if (el.contains(video)) continue;
            const s = getComputedStyle(el);
            if (Number(s.opacity) < 1 || s.mixBlendMode !== 'normal') continue;
            if (!this._deckend(s.backgroundColor)) continue;
            const r = el.getBoundingClientRect();
            if (r.left <= flaeche.links + 1 && r.top <= flaeche.oben + 1 && r.right >= flaeche.rechts - 1 && r.bottom >= flaeche.unten - 1) return true;
        }
        return false;
    },

    _deckend(farbe) {
        if (!farbe || farbe === 'transparent') return false;
        // rgb(), rgba(), oklch(… / a), color(…): Alpha ist der Wert nach „/“ oder das 4. Komma-Feld
        const schraeg = farbe.match(/\/\s*([\d.]+)(%?)\s*\)$/);
        if (schraeg) return Number(schraeg[1]) / (schraeg[2] ? 100 : 1) >= 0.99;
        const rgba = farbe.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/);
        if (rgba) return Number(rgba[1]) >= 0.99;
        return true;
    },
};

window.AstrieVideoWaechter = AstrieVideoWaechter;
AstrieVideoWaechter.init();
